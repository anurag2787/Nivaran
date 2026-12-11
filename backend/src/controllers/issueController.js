const Issue = require("../models/Issue");
const mongoose = require("mongoose");
const { routeIssue } = require("../services/routing");
const { classifyComplaint, classificationDetails } = require("../services/routing/classification");
const { getRoutingCatalog, registerDepartment, publicDepartment } = require("../services/routing/catalog");
const { validCoordinates } = require("../services/routing/geography");
const { canManageIssue, presentIssue } = require("../services/routing/permissions");
const { getPolicy, normalizePolicy, initialEscalation, deadlineHours, HOUR_MS } = require("../services/escalation/policy");
const { PRIORITIES, EXCLUDED_STATUSES } = require("../config/escalation");
const { sendSuccess, sendError } = require("../utils/response");

// Initial mock issues with full Phase 2 details
const INITIAL_MOCK_ISSUES = [
  {
    _id: "issue-101",
    id: "issue-101",
    title: "Deep pothole causing accidents near Hazratganj crossing",
    description: "Large 2-foot pothole on the main road right before the traffic light. Two two-wheelers have slipped today.",
    category: "roads",
    status: "in_progress",
    location: {
      address: "MG Marg, near Hazratganj Metro Station",
      area: "Hazratganj",
      city: "Lucknow",
      pincode: "226001",
    },
    reporterId: "user-101",
    reporter: {
      id: "user-101",
      name: "Aarav Sharma",
      phone: "+91 98765 43210",
    },
    assignedDepartment: {
      id: "dept-pwd",
      name: "Public Works Department",
      code: "PWD",
    },
    assignedOfficer: {
      id: "user-102",
      name: "Er. Rajesh Verma",
    },
    images: ["https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&auto=format&fit=crop&q=60"],
    resolutionImages: [],
    supportCount: 24,
    supporters: ["user-101"],
    timeline: [
      { status: "submitted", remarks: "Issue submitted by citizen via web portal", timestamp: "2026-10-01T08:30:00.000Z" },
      { status: "assigned", remarks: "Assigned to Public Works Department (PWD)", timestamp: "2026-10-02T11:00:00.000Z" },
      { status: "in_progress", remarks: "Road repair crew dispatched with asphalt mixer", timestamp: "2026-10-03T09:15:00.000Z" },
    ],
    createdAt: "2026-10-01T08:30:00.000Z",
    updatedAt: "2026-10-03T09:15:00.000Z",
  },
  {
    _id: "issue-102",
    id: "issue-102",
    title: "Broken water main flooding residential street",
    description: "Continuous potable water leakage from underground pipe for 48 hours. Water pressure is lost in Sector 4.",
    category: "water",
    status: "submitted",
    location: {
      address: "Street 7, Sector 4, Vikas Nagar",
      area: "Vikas Nagar",
      city: "Lucknow",
      pincode: "226022",
    },
    reporterId: "user-101",
    reporter: {
      id: "user-101",
      name: "Aarav Sharma",
    },
    assignedDepartment: {
      id: "dept-jal",
      name: "Jal Sansthan",
      code: "DJB",
    },
    images: ["https://images.unsplash.com/photo-1541888946425-d0fbb18086f6?w=800&auto=format&fit=crop&q=60"],
    resolutionImages: [],
    supportCount: 15,
    supporters: [],
    timeline: [
      { status: "submitted", remarks: "Issue logged with Jal Sansthan", timestamp: "2026-10-08T14:20:00.000Z" },
    ],
    createdAt: "2026-10-08T14:20:00.000Z",
    updatedAt: "2026-10-08T14:20:00.000Z",
  },
  {
    _id: "issue-103",
    id: "issue-103",
    title: "Streetlight blackout on entire school corridor",
    description: "Dark stretch of 800m posing security hazard for children and evening pedestrians.",
    category: "electricity",
    status: "resolved",
    location: {
      address: "Opposite Kendriya Vidyalaya, Aliganj",
      area: "Aliganj",
      city: "Lucknow",
      pincode: "226024",
    },
    reporterId: "user-104",
    reporter: {
      id: "user-104",
      name: "Ramesh Pandey",
    },
    assignedDepartment: {
      id: "dept-mvvnl",
      name: "Madhyanchal Vidyut Vitran Nigam",
      code: "MVVNL",
    },
    assignedOfficer: {
      id: "user-102",
      name: "Er. Rajesh Verma",
    },
    images: ["https://images.unsplash.com/photo-1509114397022-ed747cca3f65?w=800&auto=format&fit=crop&q=60"],
    resolutionImages: ["https://images.unsplash.com/photo-1513694203232-719a280e022f?w=800&auto=format&fit=crop&q=60"],
    supportCount: 39,
    supporters: ["user-101"],
    timeline: [
      { status: "submitted", remarks: "Submitted by citizen", timestamp: "2026-09-25T19:00:00.000Z" },
      { status: "assigned", remarks: "Assigned to Madhyanchal Vidyut Vitran Nigam", timestamp: "2026-09-26T10:00:00.000Z" },
      { status: "in_progress", remarks: "Transformer fuse replaced", timestamp: "2026-09-27T16:00:00.000Z" },
      { status: "awaiting_verification", remarks: "LED luminaires re-energized", timestamp: "2026-09-28T18:00:00.000Z" },
      { status: "resolved", remarks: "Citizen verified fix with satisfaction score 5/5", timestamp: "2026-09-29T10:00:00.000Z" },
    ],
    createdAt: "2026-09-25T19:00:00.000Z",
    updatedAt: "2026-09-29T10:00:00.000Z",
  },
];

let inMemoryIssues = [...INITIAL_MOCK_ISSUES];

const getAllIssues = async (req, res, next) => {
  try {
    const { status, category, search, sortBy } = req.query;

    let issues = [];
    try {
      const query = {};
      if (status) query.status = status;
      if (category) query.category = category;
      if (search) query.title = { $regex: search, $options: "i" };

      let sortOptions = { createdAt: -1 };
      if (sortBy === "support") sortOptions = { supportCount: -1 };
      if (sortBy === "oldest") sortOptions = { createdAt: 1 };

      issues = await Issue.find(query).sort(sortOptions);
    } catch {
      // In-memory fallback
      issues = inMemoryIssues.filter((item) => {
        if (status && item.status !== status) return false;
        if (category && item.category !== category) return false;
        if (search && !item.title.toLowerCase().includes(search.toLowerCase()) && !item.description.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      });

      if (sortBy === "support") {
        issues.sort((a, b) => (b.supportCount || 0) - (a.supportCount || 0));
      } else if (sortBy === "oldest") {
        issues.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      } else {
        issues.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      }
    }

    if (req.query.assignedTo === "me") {
      if (req.user?.role !== "officer") return sendError(res, "Officer access required", [], 403);
      issues = issues.filter((issue) => canManageIssue(req.user, issue));
    }
    if (req.query.routingState) {
      if (req.user?.role !== "admin") return sendError(res, "Administrator access required", [], 403);
      issues = issues.filter((issue) => issue.routing?.state === req.query.routingState);
    }
    return sendSuccess(res, "Issues fetched successfully", { issues: issues.map((issue) => presentIssue(issue, req.user)), count: issues.length });
  } catch (error) {
    next(error);
  }
};

const getMyIssues = async (req, res, next) => {
  try {
    const currentUserId = req.user?.id || req.user?._id || req.query.userId || req.query.reporterId || "";
    const currentUserEmail = req.user?.email || req.query.email || "";

    let myIssues = [];
    try {
      const orConditions = [];
      if (currentUserId) {
        orConditions.push({ reporterId: currentUserId });
        orConditions.push({ "reporter.id": currentUserId });
        orConditions.push({ "reporter._id": currentUserId });
      }
      if (currentUserEmail) {
        orConditions.push({ "reporter.email": currentUserEmail.toLowerCase() });
      }

      if (orConditions.length > 0) {
        myIssues = await Issue.find({ $or: orConditions }).sort({ createdAt: -1 });
      }
    } catch (e) {
      console.error("DB getMyIssues error:", e);
    }

    if (!myIssues || myIssues.length === 0) {
      myIssues = inMemoryIssues.filter((i) => {
        const idMatch = currentUserId && (i.reporterId === currentUserId || i.reporter?.id === currentUserId || i.reporter?._id === currentUserId);
        const emailMatch = currentUserEmail && i.reporter?.email && i.reporter.email.toLowerCase() === currentUserEmail.toLowerCase();
        return idMatch || emailMatch;
      });
    }

    // Default seed fallback for demo citizen / initial exploration if no personal issues yet
    if (myIssues.length === 0 && (!currentUserId || currentUserId === "user-101" || currentUserEmail.includes("citizen") || currentUserId === "6acc79fdf480824bf533621c")) {
      myIssues = inMemoryIssues.filter((i) => i.reporterId === "user-101" || i.reporter?.id === "user-101");
      if (myIssues.length === 0) myIssues = inMemoryIssues.slice(0, 2);
    }

    return sendSuccess(res, "My issues fetched successfully", { issues: myIssues.map((issue) => presentIssue(issue, req.user)), count: myIssues.length });
  } catch (error) {
    next(error);
  }
};

const getIssueById = async (req, res, next) => {
  try {
    const { id } = req.params;
    let issue;
    try {
      issue = await Issue.findById(id);
    } catch {}

    if (!issue) {
      issue = inMemoryIssues.find((item) => item.id === id || item._id === id);
    }

    if (!issue) {
      return sendError(res, "Issue not found", [], 404);
    }

    return sendSuccess(res, "Issue details fetched successfully", { issue: presentIssue(issue, req.user) });
  } catch (error) {
    next(error);
  }
};

// Database-backed issues are never silently replaced by a temporary memory write.
const loadIssue = async (id) => mongoose.isValidObjectId(id)
  ? Issue.findById(id)
  : inMemoryIssues.find((issue) => issue.id === id || issue._id === id);
const saveIssue = async (issue) => { if (issue.save) await issue.save(); };
const actorId = (user) => mongoose.isValidObjectId(user?.id) ? user.id : undefined;

const validReport = ({ title, description, location }) => typeof title === "string" && title.trim() && title.length <= 240 &&
  typeof description === "string" && description.trim() && description.length <= 10000 &&
  typeof location?.address === "string" && location.address.trim();
const reportValidationMessage = "Title (1–240 characters), description (1–10000 characters) and location.address are required";

const previewRouting = async (req, res, next) => {
  try {
    if (!validReport(req.body)) return sendError(res, reportValidationMessage, [], 400);
    const catalog = await getRoutingCatalog();
    const classification = classifyComplaint({ title: req.body.title, description: req.body.description }, catalog);
    const detected = !classification.reviewReason && catalog.find((department) => department.code === classification.departmentCode);
    return sendSuccess(res, "Department checked", {
      department: detected ? publicDepartment(detected) : null,
      departments: catalog.map(publicDepartment),
      requiresReview: Boolean(classification.reviewReason),
      message: detected ? "Check the suggested department. You can choose a different department before submitting."
        : "We could not confidently identify a department. Choose one below or request administrative review.",
    });
  } catch (error) { next(error); }
};

const createIssue = async (req, res, next) => {
  try {
    const { title, description, location, images = [], imageDetails = [] } = req.body;
    if (!validReport(req.body)) return sendError(res, reportValidationMessage, [], 400);
    const hasSelection = Object.prototype.hasOwnProperty.call(req.body, "departmentCode");
    if (hasSelection && req.body.departmentConfirmed !== true) return sendError(res, "Check and confirm the department before submitting", [], 400);
    if (hasSelection && req.body.departmentCode !== null && typeof req.body.departmentCode !== "string") return sendError(res, "Invalid department code", [], 400);
    const catalog = await getRoutingCatalog();
    const classification = classifyComplaint({ title, description }, catalog);
    const selectedCode = hasSelection ? req.body.departmentCode?.trim().toUpperCase() : (!classification.reviewReason ? classification.departmentCode : null);
    const selected = selectedCode ? catalog.find((department) => department.code === selectedCode) : null;
    if (selectedCode && !selected) return sendError(res, "Select an active department from the checked list", [], 400);
    if (hasSelection && req.body.departmentCode !== null && !selectedCode) return sendError(res, "Select a department or request administrative review", [], 400);
    const registered = selected ? await registerDepartment(selected) : null;
    const overridden = Boolean(hasSelection && selected && (classification.reviewReason || selected.code !== classification.departmentCode));
    const registrationReview = !selected ? (hasSelection ? "citizen_requested_review" : classification.reviewReason) : null;
    const routing = { ...classificationDetails(classification),
      state: registrationReview ? "manual_review" : "pending",
      method: overridden ? "citizen_override" : "hybrid",
      requestedDepartmentCode: selected?.code,
      reviewReason: registrationReview || undefined,
      explanation: overridden ? `${classification.explanation} Citizen selected ${selected.name} before submission.` : classification.explanation,
    };
    const locationError = location.coordinates != null && !validCoordinates(location.coordinates) ? "invalid_coordinates" : undefined;
    const reporterId = String(req.user.id || req.user._id);
    const issue = new Issue({
      title, description, category: selected ? publicDepartment(selected).category : classification.category,
      assignedDepartment: registered ? { id: String(registered._id), name: registered.name, code: registered.code } : null,
      assignedDepartmentId: registered?._id || null,
      location: { address: location.address, area: location.area || "Not provided", city: location.city || "Not provided",
        pincode: location.pincode || "", coordinates: validCoordinates(location.coordinates) ? location.coordinates : undefined },
      reporterId,
      reporter: { id: reporterId, name: req.user.name, email: req.user.email, phone: req.user.phone || "" },
      images, imageDetails: Array.isArray(imageDetails) ? imageDetails : [],
      supportCount: 1, supporters: [reporterId],
      routing: { ...routing, locationError },
      timeline: [{ status: "submitted", action: routing.method,
        remarks: registered ? `Grievance registered with ${registered.name}${overridden ? " (citizen selection)" : ""}` : "Grievance registered for administrative review",
        routing, updatedBy: actorId(req.user) }],
    });
    // A policy read failure must not block submission; defaults still give a deadline.
    issue.escalation = initialEscalation(issue, await getPolicy().catch(() => normalizePolicy()), new Date());
    try {
      await issue.validate();
    } catch (error) {
      return sendError(res, error.message, [], 400);
    }
    try {
      await issue.save();
    } catch (error) {
      return sendError(res, "Complaint could not be saved. Please retry; your form has not been submitted.", [], 503);
    }
    let routed = issue;
    try {
      if (issue.routing.state === "pending") routed = await routeIssue(issue._id) || issue;
    } catch (error) {
      // The original persisted pending complaint remains visible to administrators.
      console.warn("Saved complaint is awaiting routing review:", error.message);
    }
    return sendSuccess(res, "Issue reported successfully", { issue: presentIssue(routed, req.user) }, 201);
  } catch (error) { next(error); }
};

const updateStatus = async (req, res, next) => {
  try {
    const { status, remarks = "", evidenceUrl = "", evidenceDetails = null } = req.body;
    if (!["submitted", "assigned", "in_progress", "awaiting_verification", "resolved", "rejected", "reopened"].includes(status)) {
      return sendError(res, "Invalid issue status", [], 400);
    }
    const issue = await loadIssue(req.params.id);
    if (!issue) return sendError(res, "Issue not found", [], 404);
    const citizenVerification = req.user.role === "citizen" && String(issue.reporterId) === req.user.id &&
      issue.status === "awaiting_verification" && ["resolved", "reopened"].includes(status);
    if (!canManageIssue(req.user, issue) && !citizenVerification) return sendError(res, "You cannot update this complaint", [], 403);
    if (req.user.role !== "admin" && ["submitted", "assigned", "rejected"].includes(status)) return sendError(res, "Administrator access required for this status", [], 403);
    issue.status = status;
    issue.timeline.push({ status, remarks: remarks || `Status updated to ${status}`, updatedBy: actorId(req.user), timestamp: new Date() });
    if (evidenceUrl) {
      issue.resolutionImages.push(evidenceUrl);
      if (evidenceDetails) issue.resolutionImageDetails.push(evidenceDetails);
    }
    await saveIssue(issue);
    return sendSuccess(res, "Issue status updated successfully", { issue: presentIssue(issue, req.user) });
  } catch (error) { next(error); }
};

const assignDepartment = async (req, res, next) => {
  try {
    const { departmentCode, officerId, jurisdictionCode, remarks } = req.body;
    if (typeof departmentCode !== "string" || !departmentCode.trim() || typeof remarks !== "string" || !remarks.trim()) {
      return sendError(res, "Department code and assignment remarks are required", [], 400);
    }
    if (officerId && (req.user.role !== "admin" || !mongoose.isValidObjectId(officerId))) {
      return sendError(res, "Only administrators may select a valid officer ID", [], 400);
    }
    if (jurisdictionCode !== undefined && (req.user.role !== "admin" || typeof jurisdictionCode !== "string")) {
      return sendError(res, "Only administrators may specify a verified jurisdiction code", [], 400);
    }
    const issue = await loadIssue(req.params.id);
    if (!issue) return sendError(res, "Issue not found", [], 404);
    if (!canManageIssue(req.user, issue)) return sendError(res, "You cannot transfer this complaint", [], 403);
    if (!mongoose.isValidObjectId(req.params.id)) return sendError(res, "Demo complaints cannot be automatically routed. Submit a stored complaint first.", [], 400);
    const updated = await routeIssue(issue._id, { departmentCode: departmentCode.trim().toUpperCase(), officerId, jurisdictionCode: jurisdictionCode?.trim(),
      remarks: remarks.trim(), actor: req.user });
    return sendSuccess(res, "Department assignment updated", { issue: presentIssue(updated, req.user) });
  } catch (error) { next(error); }
};

// Priority changes recompute the officer's deadline from the original start time while
// the complaint is still at level 0. After escalation, the current authority keeps its
// response window. The conditional update refuses to overwrite a concurrent escalation.
const updatePriority = async (req, res, next) => {
  try {
    const { priority, remarks = "" } = req.body;
    if (!PRIORITIES.includes(priority)) return sendError(res, `Priority must be one of: ${PRIORITIES.join(", ")}`, [], 400);
    if (typeof remarks !== "string" || remarks.length > 1000) return sendError(res, "Remarks must be text up to 1000 characters", [], 400);
    if (!mongoose.isValidObjectId(req.params.id)) return sendError(res, "Demo complaints cannot be reprioritised. Submit a stored complaint first.", [], 400);
    const issue = await Issue.findById(req.params.id);
    if (!issue) return sendError(res, "Issue not found", [], 404);

    const escalation = issue.escalation;
    const set = { priority };
    if (!EXCLUDED_STATUSES.includes(issue.status)) {
      const policy = await getPolicy();
      if (!escalation?.dueAt) {
        set.escalation = initialEscalation({ category: issue.category, priority }, policy, issue.createdAt || new Date());
      } else if (escalation.level === 0) {
        const hours = deadlineHours(policy, issue.category, priority);
        const startedAt = escalation.startedAt || issue.createdAt;
        Object.assign(set, { "escalation.deadlineHours": hours, "escalation.startedAt": startedAt,
          "escalation.dueAt": new Date(new Date(startedAt).getTime() + hours * HOUR_MS) });
      }
    }
    const updated = await Issue.findOneAndUpdate(
      { _id: issue._id, "escalation.level": escalation?.level ?? { $exists: false }, "escalation.dueAt": escalation?.dueAt ?? { $exists: false } },
      { $set: set, $push: { timeline: { status: issue.status, action: "priority_change", updatedBy: actorId(req.user), timestamp: new Date(),
        remarks: `Priority set to ${priority}.${remarks.trim() ? ` ${remarks.trim()}` : ""}` } } },
      { returnDocument: "after", runValidators: true }
    );
    if (!updated) return sendError(res, "This complaint was escalated or updated meanwhile. Refresh and try again.", [], 409);
    return sendSuccess(res, "Issue priority updated", { issue: presentIssue(updated, req.user) });
  } catch (error) { next(error); }
};

const attachEvidence = async (req, res, next) => {
  try {
    const { evidenceUrl, remarks = "Official resolution photo evidence attached", evidenceDetails } = req.body;
    if (!evidenceUrl) return sendError(res, "evidenceUrl is required", [], 400);
    const issue = await loadIssue(req.params.id);
    if (!issue) return sendError(res, "Issue not found", [], 404);
    if (!canManageIssue(req.user, issue)) return sendError(res, "You cannot update this complaint", [], 403);
    issue.resolutionImages = [...(issue.resolutionImages || []), evidenceUrl];
    if (evidenceDetails) issue.resolutionImageDetails = [...(issue.resolutionImageDetails || []), evidenceDetails];
    issue.status = "awaiting_verification";
    issue.timeline.push({ status: issue.status, remarks, updatedBy: actorId(req.user), timestamp: new Date() });
    await saveIssue(issue);
    return sendSuccess(res, "Resolution evidence attached", { issue: presentIssue(issue, req.user) });
  } catch (error) { next(error); }
};

const supportIssue = async (req, res, next) => {
  try {
    const { id } = req.params;
    const currentUserId = req.user?.id || req.user?._id || `user-anon-${Date.now()}`;

    // Try MongoDB first
    let dbIssue = null;
    try {
      dbIssue = await Issue.findById(id);
    } catch {}

    if (dbIssue) {
      dbIssue.supporters = dbIssue.supporters || [];
      const hasAlready = dbIssue.supporters.includes(currentUserId);
      if (hasAlready) {
        dbIssue.supporters = dbIssue.supporters.filter((uid) => uid !== currentUserId);
        dbIssue.supportCount = Math.max(0, (dbIssue.supportCount || 1) - 1);
        await dbIssue.save();
        return sendSuccess(res, "Support removed", {
          issueId: id,
          supportCount: dbIssue.supportCount,
          hasSupported: false,
        });
      } else {
        dbIssue.supporters.push(currentUserId);
        dbIssue.supportCount = (dbIssue.supportCount || 0) + 1;
        await dbIssue.save();
        return sendSuccess(res, "Issue supported successfully", {
          issueId: id,
          supportCount: dbIssue.supportCount,
          hasSupported: true,
        });
      }
    }

    let found = inMemoryIssues.find((item) => item.id === id || item._id === id);
    if (found) {
      found.supporters = found.supporters || [];
      const hasAlready = found.supporters.includes(currentUserId);
      if (hasAlready) {
        // Toggle off support
        found.supporters = found.supporters.filter((uid) => uid !== currentUserId);
        found.supportCount = Math.max(0, (found.supportCount || 1) - 1);
        return sendSuccess(res, "Support removed", {
          issueId: id,
          supportCount: found.supportCount,
          hasSupported: false,
        });
      } else {
        found.supporters.push(currentUserId);
        found.supportCount = (found.supportCount || 0) + 1;
        return sendSuccess(res, "Issue supported successfully", {
          issueId: id,
          supportCount: found.supportCount,
          hasSupported: true,
        });
      }
    }

    return sendError(res, "Issue not found", [], 404);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllIssues,
  getMyIssues,
  getIssueById,
  createIssue,
  previewRouting,
  updateStatus,
  assignDepartment,
  updatePriority,
  attachEvidence,
  supportIssue,
};
