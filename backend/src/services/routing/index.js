const mongoose = require("mongoose");
const Department = require("../../models/Department");
const Issue = require("../../models/Issue");
const { classifyComplaint, classificationDetails } = require("./classification");
const { getRoutingCatalog, publicDepartment } = require("./catalog");
const { resolveJurisdiction } = require("./geography");
const { selectOfficer } = require("./officerAssignment");

function reviewUpdate(routing, reviewReason) {
  return { ...routing, state: "manual_review", assignedAt: undefined, reviewReason,
    explanation: `${routing.explanation || "Routing could not complete."} Administrative review required: ${reviewReason}.` };
}

function routingEvent(issue, routing, actor, remarks) {
  return { status: issue.status, action: routing.method, timestamp: new Date(),
    ...(actor && mongoose.isValidObjectId(actor.id) ? { updatedBy: actor.id } : {}),
    remarks: remarks || (routing.state === "assigned" ? `Assigned to ${issue.assignedDepartment.name}.` : "Awaiting administrative review."),
    routing: { ...routing, assignedDepartment: issue.assignedDepartment, assignedOfficer: issue.assignedOfficer } };
}

// The complaint is saved before routing begins. All assignment changes then commit
// together. A failed routing transaction leaves a durable complaint in the admin queue.
async function routeIssue(issueId, { departmentCode, officerId, jurisdictionCode, actor, remarks } = {}) {
  const manual = Boolean(departmentCode);
  let classification;
  try {
    return await mongoose.connection.transaction(async (session) => {
      const departments = await getRoutingCatalog(session);
      const initial = await Issue.findById(issueId).session(session);
      if (!initial) throw Object.assign(new Error("Issue not found"), { statusCode: 404 });
      if (!manual && (initial.routing?.state !== "pending" || initial.status !== "submitted")) return initial;
      classification = manual ? {
        classificationScore: initial.routing?.classificationScore,
        confidence: initial.routing?.confidence,
        margin: initial.routing?.margin,
        matchedKeywords: initial.routing?.matchedKeywords || [],
        scores: initial.routing?.scores || [],
        explanation: `Department selected by ${actor?.role === "officer" ? "transferring officer" : "administrator"}: ${remarks}`,
      } : classifyComplaint(initial.routing?.requestedDepartmentCode ? { title: initial.title, description: initial.description } : initial, departments);
      const confirmedByCitizen = !manual && Boolean(initial.routing?.requestedDepartmentCode);
      const code = manual ? departmentCode : (initial.routing?.requestedDepartmentCode || classification.departmentCode);
      let department = departments.find((entry) => entry.code === code);
      if (manual && !department?._id) throw Object.assign(new Error("Select an active, configured department"), { statusCode: 400 });
      const selectedCategory = department ? publicDepartment(department).category : initial.category;
      if (confirmedByCitizen) {
        classification.reviewReason = undefined;
        classification.explanation = initial.routing.explanation;
      }
      let routing = { ...classificationDetails(classification), state: "pending",
        method: manual ? (actor?.role === "officer" ? "department_transfer" : "manual_override") : (initial.routing?.method || "hybrid"),
        requestedDepartmentCode: confirmedByCitizen ? code : undefined,
        detectedDepartmentCode: confirmedByCitizen ? initial.routing.detectedDepartmentCode : classificationDetails(classification).detectedDepartmentCode,
        locationError: initial.routing?.locationError };

      if (!classification.reviewReason && department) {
        // A real write to the department forces competing routing transactions to
        // retry with a fresh snapshot before counting workloads (also on Vercel).
        department = department._id ? await Department.findOneAndUpdate({ _id: department._id, isActive: { $ne: false } },
          { $inc: { routingRevision: 1 } }, { returnDocument: "after", session }) : null;
      }
      const issue = await Issue.findById(issueId).session(session);
      if (!manual && (issue.routing?.state !== "pending" || issue.status !== "submitted")) return issue;
      if (manual && actor?.role === "officer") {
        const { canManageIssue } = require("./permissions");
        if (!canManageIssue(actor, issue)) throw Object.assign(new Error("This complaint is not assigned to you"), { statusCode: 403 });
      }
      issue.category = manual || confirmedByCitizen ? selectedCategory : classification.category;
      issue.assignedOfficer = null;
      issue.assignedOfficerId = null;
      issue.assignedDepartment = department && !classification.reviewReason ? { id: String(department._id), name: department.name, code: department.code } : null;
      issue.assignedDepartmentId = issue.assignedDepartment ? department._id : null;
      let failure = classification.reviewReason || (!department ? "department_unavailable" : null);
      let jurisdiction;
      if (!failure) {
        let geography;
        if (manual && jurisdictionCode && actor?.role === "admin") {
          const verified = department.jurisdictions.find((entry) => entry.code === jurisdictionCode);
          if (!verified) throw Object.assign(new Error("Select a configured jurisdiction in this department"), { statusCode: 400 });
          geography = { jurisdiction: { code: verified.code, name: verified.name } };
          routing.explanation += ` Administrator manually verified jurisdiction ${verified.code}.`;
        } else {
          geography = routing.locationError ? { reviewReason: routing.locationError } : await resolveJurisdiction(department, issue.location, session);
        }
        failure = geography.reviewReason;
        jurisdiction = geography.jurisdiction;
      }
      if (jurisdiction) routing.jurisdiction = jurisdiction;
      if (!failure) {
        const selection = await selectOfficer(department, jurisdiction, session, officerId);
        if (!selection) {
          if (officerId) throw Object.assign(new Error("Selected officer is inactive or outside this department/jurisdiction"), { statusCode: 400 });
          failure = "no_eligible_officer";
        } else {
          const { officer, workload } = selection;
          issue.assignedOfficer = { id: String(officer._id), name: officer.name };
          issue.assignedOfficerId = officer._id;
          routing = { ...routing, state: "assigned", assignedAt: new Date(), reviewReason: undefined,
            explanation: `${routing.explanation} Jurisdiction: ${jurisdiction.name} (${jurisdiction.code}). ${officerId ? "Administrator selected an eligible officer" : "Lowest active workload; ties use least-recently-assigned order"} (${workload} unresolved complaints before assignment).` };
        }
      }
      if (failure) {
        if (officerId) throw Object.assign(new Error(`Cannot assign this officer: ${failure}`), { statusCode: 400 });
        routing = reviewUpdate(routing, failure);
      }
      issue.routing = routing;
      issue.status = routing.state === "assigned" ? "assigned" : "submitted";
      issue.timeline.push(routingEvent(issue, routing, actor, manual ? `${actor?.role === "officer" ? "Department transfer" : "Manual override"}: ${remarks}` : undefined));
      await issue.save({ session });
      return issue;
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, maxCommitTimeMS: 10000 });
  } catch (error) {
    // Manual failures leave the previous assignment intact and are surfaced to the user.
    if (manual) throw error;
    console.warn("Automatic routing deferred:", error.message);
    const existing = await Issue.findById(issueId);
    if (!existing || existing.routing?.state !== "pending" || existing.status !== "submitted") return existing;
    const routing = reviewUpdate({ ...classificationDetails(classification || {}),
      ...existing.routing.toObject(), explanation: existing.routing.explanation || classification?.explanation,
      method: existing.routing.method || "hybrid" }, "routing_unavailable");
    const issue = await Issue.findOneAndUpdate({ _id: issueId, "routing.state": "pending", status: "submitted" }, {
      $set: { routing, status: "submitted" },
      $push: { timeline: { status: "submitted", action: "hybrid", remarks: "Awaiting administrative review.", timestamp: new Date(), routing } },
    }, { returnDocument: "after", runValidators: true });
    return issue || await Issue.findById(issueId);
  }
}

module.exports = { routeIssue, reviewUpdate };
