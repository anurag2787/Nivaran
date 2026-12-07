const express = require("express");
const router = express.Router();
const {
  getAllIssues,
  getMyIssues,
  getIssueById,
  createIssue,
  previewRouting,
  updateStatus,
  assignDepartment,
  attachEvidence,
  supportIssue,
} = require("../controllers/issueController");
const { requireAuth, requireRole, optionalAuth } = require("../middleware/authMiddleware");

// Public issue explorer & details
router.get("/", optionalAuth, getAllIssues);
router.get("/mine", optionalAuth, getMyIssues);
router.get("/:id", optionalAuth, getIssueById);

// Reporting & interactions
router.post("/preview-routing", requireAuth, previewRouting);
router.post("/", requireAuth, createIssue);
router.patch("/:id/status", requireAuth, updateStatus);
router.put("/:id/status", requireAuth, updateStatus);
router.patch("/:id/assign", requireAuth, requireRole("officer", "admin"), assignDepartment);
router.put("/:id/assign", requireAuth, requireRole("officer", "admin"), assignDepartment);
router.post("/:id/evidence", requireAuth, requireRole("officer", "admin"), attachEvidence);
router.post("/:id/support", supportIssue);

module.exports = router;
