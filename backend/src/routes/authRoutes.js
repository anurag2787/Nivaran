const express = require("express");
const router = express.Router();
const {
  register,
  login,
  getMe,
  updateProfile,
  getOfficers,
  assignOfficerDepartment,
  getAllUsers,
} = require("../controllers/authController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

router.post("/register", register);
router.post("/login", login);
router.get("/me", requireAuth, getMe);
router.patch("/profile", requireAuth, updateProfile);
router.get("/officers", requireAuth, requireRole("admin"), getOfficers);
router.get("/users", requireAuth, requireRole("admin"), getAllUsers);
router.post("/assign-officer", requireAuth, requireRole("admin"), assignOfficerDepartment);

module.exports = router;
