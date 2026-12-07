const express = require("express");
const { requireVerifiedAuth, requireRole } = require("../middleware/authMiddleware");
const { rateLimit, requireInvestigator, privateUpload } = require("../middleware/corruptionMiddleware");
const { isInvestigator } = require("../services/corruptionSecurity");
const { sendError } = require("../utils/response");
const controller = require("../controllers/corruptionController");
const router = express.Router();
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

router.use((req, res, next) => {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
});

// Tokens are sent in POST bodies, never in URLs, public feeds or account ledgers.
router.post("/track", rateLimit({ max: 20 }), handle(controller.trackReport));
router.use(requireVerifiedAuth, rateLimit({ max: 120 }));
router.post("/", requireRole("citizen"), rateLimit({ max: 5 }), privateUpload("evidence"), handle(controller.createReport));
router.get("/", requireInvestigator, handle(controller.listReports));
router.get("/disclosures", requireRole("admin"), handle(controller.listDisclosures));
router.patch("/disclosures/:requestId", requireRole("admin"), handle(controller.decideDisclosure));
router.post("/disclosures/:requestId/identity", requireInvestigator, rateLimit({ max: 10 }), handle(controller.accessIdentity));
router.get("/disclosures/:requestId/court-order", (req, res, next) => {
  if (req.user.role === "admin" || isInvestigator(req.user)) return next();
  return sendError(res, "Court order access is not authorized.", [], 403);
}, handle(controller.downloadCourtOrder));
router.get("/:caseId", requireInvestigator, handle(controller.getReport));
router.patch("/:caseId", requireInvestigator, handle(controller.updateReport));
router.get("/:caseId/evidence", requireInvestigator, handle(controller.downloadEvidence));
router.post("/:caseId/disclosures", requireInvestigator, rateLimit({ max: 10 }), privateUpload("courtOrder"), handle(controller.requestDisclosure));

// Keep database errors, uploaded bytes and encrypted identities out of logs/responses.
router.use((error, req, res, next) => {
  if (error.code === 11000) return sendError(res, "You already requested disclosure for this case. Each officer can submit one request per case.", [], 409);
  if (error.name === "VersionError") return sendError(res, "This report changed. Refresh and try again.", [], 409);
  return sendError(res, error.statusCode ? error.message : "Corruption reporting is unavailable. Please retry after checking the database and server configuration.", [], error.statusCode || 503);
});

module.exports = router;
