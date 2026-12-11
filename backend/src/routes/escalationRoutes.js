const express = require("express");
const router = express.Router();
const {
  getEscalationPolicy,
  updateEscalationPolicy,
  updateDepartmentAuthorities,
  getEscalationOverview,
  runEscalationsNow,
  runEscalationsFromCron,
} = require("../controllers/escalationController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

// Serverless scheduler entry point, authenticated with CRON_SECRET instead of a JWT.
router.get("/cron", runEscalationsFromCron);

router.use(requireAuth, requireRole("admin"));
router.get("/overview", getEscalationOverview);
router.get("/policy", getEscalationPolicy);
router.put("/policy", updateEscalationPolicy);
router.put("/departments/:code", updateDepartmentAuthorities);
router.post("/run", runEscalationsNow);

module.exports = router;
