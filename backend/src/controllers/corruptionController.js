const crypto = require("node:crypto");
const mongoose = require("mongoose");
const { CorruptionReport, DisclosureRequest } = require("../models/CorruptionReport");
const { CATEGORIES } = require("../config/corruption");
const { hash, fail, encryptIdentity, decryptIdentity, canAccessIdentity, validTransition,
  privateDocument, presentReport, presentDisclosure } = require("../services/corruptionSecurity");
const { sendSuccess } = require("../utils/response");

function text(value, label, max, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
    throw fail(`${label} must contain ${min}–${max} characters.`);
  }
  return value.trim();
}

function caseId(value) {
  if (typeof value !== "string" || !/^COR-[A-F0-9]{24}$/.test(value)) throw fail("Invalid case ID.");
  return value;
}

async function findReport(id) {
  const report = await CorruptionReport.findOne({ caseId: caseId(id) });
  if (!report) throw fail("Report not found.", 404);
  return report;
}

async function findDisclosure(id) {
  if (!mongoose.isValidObjectId(id)) throw fail("Disclosure request not found.", 404);
  const request = await DisclosureRequest.findById(id);
  if (!request) throw fail("Disclosure request not found.", 404);
  return request;
}

async function createReport(req, res) {
  const title = text(req.body.title, "Title", 160, 5);
  const description = text(req.body.description, "Description", 10000, 20);
  const accusedDepartment = text(req.body.accusedDepartment, "Accused department or organization", 200);
  const location = text(req.body.location, "Location", 300);
  const { category, identityPreference = "anonymous" } = req.body;
  if (!CATEGORIES.includes(category)) throw fail("Choose a valid corruption category.");
  if (!["anonymous", "court_authorized"].includes(identityPreference)) throw fail("Choose a valid identity preference.");
  const id = `COR-${crypto.randomBytes(12).toString("hex").toUpperCase()}`;
  const trackingToken = crypto.randomBytes(32).toString("hex");
  const report = await CorruptionReport.create({
    caseId: id, title, description, category, accusedDepartment, location, identityPreference,
    ...(identityPreference === "court_authorized" && { encryptedIdentity: encryptIdentity(req.user, id) }),
    trackingTokenHash: hash(trackingToken),
    ...(req.file && { evidence: privateDocument(req.file, { imagesOnly: true }) }),
    progress: [{ status: "submitted", remarks: "Report received by Crime Branch Investigation." }],
    audit: [{ action: "report_submitted" }],
  });
  return sendSuccess(res, "Report submitted. Save the private tracking credentials now.", {
    report: presentReport(report), caseId: id, trackingToken,
  }, 201);
}

async function trackReport(req, res) {
  const id = caseId(req.body.caseId);
  const token = req.body.trackingToken;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw fail("Invalid case ID or tracking token.", 404);
  const report = await CorruptionReport.findOne({ caseId: id }).select("+trackingTokenHash");
  if (!report || !crypto.timingSafeEqual(Buffer.from(report.trackingTokenHash, "hex"), Buffer.from(hash(token), "hex"))) {
    throw fail("Invalid case ID or tracking token.", 404);
  }
  return sendSuccess(res, "Report progress fetched", { report: presentReport(report) });
}

async function listReports(req, res) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
  const reports = await CorruptionReport.find().sort({ createdAt: -1 }).skip((page - 1) * 20).limit(21);
  return sendSuccess(res, "Investigation reports fetched", {
    reports: reports.slice(0, 20).map((report) => presentReport(report, true)), hasMore: reports.length > 20,
  });
}

async function getReport(req, res) {
  const report = await findReport(req.params.caseId);
  const disclosures = await DisclosureRequest.find({ caseId: report.caseId }).sort({ createdAt: -1 });
  return sendSuccess(res, "Investigation report fetched", {
    report: presentReport(report, true), disclosures: disclosures.map(presentDisclosure),
  });
}

async function updateReport(req, res) {
  const report = await findReport(req.params.caseId);
  const remarks = text(req.body.remarks, "Public investigation remarks", 2000);
  const status = req.body.status;
  if (!validTransition(report.status, status)) throw fail("Follow Submitted → Under Investigation → Evidence Review → Closed.");
  if (report.status === "closed") throw fail("This investigation is closed.");
  report.status = status;
  report.progress.push({ status, remarks });
  report.audit.push({ action: "investigation_updated", actorId: req.user.id });
  // Optimistic concurrency prevents concurrent officers from skipping lifecycle steps.
  await report.save();
  return sendSuccess(res, "Investigation updated", { report: presentReport(report, true) });
}

async function requestDisclosure(req, res) {
  const report = await findReport(req.params.caseId);
  if (report.identityPreference !== "court_authorized") throw fail("Anonymous reports never allow identity disclosure.", 403);
  const reason = text(req.body.reason, "Disclosure reason", 2000, 10);
  if (!req.file) throw fail("A court order document is required for simulated authorization.");
  const request = await DisclosureRequest.create({
    caseId: report.caseId, requestingOfficerId: req.user.id, reason, courtOrder: privateDocument(req.file),
    audit: [{ action: "disclosure_requested", actorId: req.user.id }],
  });
  return sendSuccess(res, "Simulated legal authorization requested", { disclosure: presentDisclosure(request) }, 201);
}

async function listDisclosures(req, res) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
  const disclosures = await DisclosureRequest.find().sort({ createdAt: -1 }).skip((page - 1) * 20).limit(21);
  return sendSuccess(res, "Simulated authorization requests fetched", {
    disclosures: disclosures.slice(0, 20).map(presentDisclosure), hasMore: disclosures.length > 20,
  });
}

async function decideDisclosure(req, res) {
  const request = await findDisclosure(req.params.requestId);
  const report = await findReport(request.caseId);
  if (report.identityPreference !== "court_authorized") throw fail("Anonymous reports never allow identity disclosure.", 403);
  if (!["approved", "rejected"].includes(req.body.status)) throw fail("Choose approve or reject.");
  if (request.requestingOfficerId === req.user.id) throw fail("The requesting officer cannot approve their own request.", 403);
  const decisionRemarks = text(req.body.remarks, "Decision remarks", 2000);
  const updated = await DisclosureRequest.findOneAndUpdate({ _id: request._id, status: "pending" }, {
    $set: { status: req.body.status, decisionRemarks, decidedBy: req.user.id, decidedAt: new Date() },
    $push: { audit: { action: `disclosure_${req.body.status}`, actorId: req.user.id } },
  }, { returnDocument: "after", runValidators: true });
  if (!updated) throw fail("This request has already been decided.", 409);
  return sendSuccess(res, "Simulated legal authorization decision recorded", { disclosure: presentDisclosure(updated) });
}

async function accessIdentity(req, res) {
  const request = await findDisclosure(req.params.requestId);
  const report = await CorruptionReport.findOne({ caseId: request.caseId }).select("+encryptedIdentity");
  if (!report || !canAccessIdentity(req.user, report, request)) throw fail("Identity access is not authorized.", 403);
  const identity = decryptIdentity(report.encryptedIdentity, report.caseId);
  // Persist the access event before sending any personal information.
  const recorded = await DisclosureRequest.updateOne({ _id: request._id, status: "approved" }, {
    $push: { audit: { action: "identity_accessed", actorId: req.user.id } },
  });
  if (recorded.matchedCount !== 1) throw fail("Unable to record identity access.", 409);
  return sendSuccess(res, "Identity accessed under simulated authorization", { identity });
}

function sendDocument(res, document) {
  if (!document?.data) throw fail("Document not found.", 404);
  const bytes = Buffer.from(document.data);
  if (hash(bytes) !== document.sha256) throw fail("Document integrity verification failed.", 409);
  res.set({ "Content-Type": document.mimeType, "Content-Disposition": `attachment; filename="${document.name}"`,
    "X-Content-Type-Options": "nosniff", "X-Content-SHA256": document.sha256 });
  return res.send(bytes);
}

async function downloadEvidence(req, res) {
  const report = await CorruptionReport.findOne({ caseId: caseId(req.params.caseId) }).select("+evidence.data");
  if (!report) throw fail("Report not found.", 404);
  return sendDocument(res, report.evidence);
}

async function downloadCourtOrder(req, res) {
  const request = await findDisclosure(req.params.requestId);
  if (req.user.role !== "admin" && request.requestingOfficerId !== req.user.id) throw fail("Court order access is not authorized.", 403);
  const withDocument = await DisclosureRequest.findById(request._id).select("+courtOrder.data");
  return sendDocument(res, withDocument.courtOrder);
}

module.exports = { createReport, trackReport, listReports, getReport, updateReport, requestDisclosure,
  listDisclosures, decideDisclosure, accessIdentity, downloadEvidence, downloadCourtOrder };
