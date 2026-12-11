const mongoose = require("mongoose");
const { PRIORITIES, CATEGORIES, LEVELS, MAX_HOURS } = require("../config/escalation");

// A single administrator-managed document (key "default"). Missing entries fall back
// to config/escalation.js, so an empty collection still yields a complete policy.
const escalationPolicySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    enabled: { type: Boolean, default: true },
    deadlines: [{
      _id: false,
      category: { type: String, enum: CATEGORIES, required: true },
      priority: { type: String, enum: PRIORITIES, required: true },
      hours: { type: Number, required: true, min: 1, max: MAX_HOURS },
    }],
    levels: [{
      _id: false,
      key: { type: String, enum: LEVELS.map((level) => level.key), required: true },
      enabled: { type: Boolean, default: true },
      responseHours: { type: Number, min: 1, max: MAX_HOURS },
    }],
    municipalAdministratorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("EscalationPolicy", escalationPolicySchema);
