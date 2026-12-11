const mongoose = require("mongoose");
const { PRIORITIES, LEVELS, FINAL_LEVEL } = require("../config/escalation");

const LEVEL_KEYS = LEVELS.map((level) => level.key);

// Snapshot of the person accountable at a level. userId is null when the level is
// held collectively (e.g. all administrators) or the complaint had no officer yet.
const escalationAuthoritySchema = new mongoose.Schema(
  {
    level: { type: Number, min: 0, max: FINAL_LEVEL },
    key: { type: String, enum: LEVEL_KEYS },
    label: String,
    userId: { type: mongoose.Schema.Types.Mixed, default: null },
    name: { type: String, default: "" },
  },
  { _id: false }
);

const escalationEventSchema = new mongoose.Schema(
  {
    fromLevel: { type: Number, required: true },
    toLevel: { type: Number, required: true },
    previousAuthority: escalationAuthoritySchema,
    currentAuthority: escalationAuthoritySchema,
    reason: { type: String, required: true },
    missedDueAt: Date,
    nextDueAt: Date,
    skippedLevels: [{ _id: false, key: String, reason: String }],
    trigger: { type: String, enum: ["scheduler", "manual_run"], default: "scheduler" },
    escalatedAt: { type: Date, required: true },
  },
  { _id: false }
);

const issueTimelineSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      required: true,
      enum: [
        "submitted",
        "assigned",
        "in_progress",
        "awaiting_verification",
        "resolved",
        "rejected",
        "reopened",
      ],
    },
    remarks: {
      type: String,
      default: "",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    action: { type: String },
    routing: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: false }
);

const issueSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: ["roads", "sanitation", "water", "electricity", "education", "other"],
    },
    status: {
      type: String,
      required: true,
      enum: [
        "submitted",
        "assigned",
        "in_progress",
        "awaiting_verification",
        "resolved",
        "rejected",
        "reopened",
      ],
      default: "submitted",
    },
    location: {
      address: { type: String, required: true },
      area: { type: String, required: true },
      city: { type: String, required: true },
      pincode: { type: String, default: "" },
      coordinates: {
        lat: { type: Number },
        lng: { type: Number },
      },
    },
    reporterId: {
      type: String,
      required: false,
    },
    reporter: {
      type: Object,
      default: {},
    },
    assignedDepartment: {
      type: Object,
      default: null,
    },
    assignedDepartmentId: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    assignedOfficer: {
      type: Object,
      default: null,
    },
    assignedOfficerId: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    routing: {
      type: new mongoose.Schema({
        state: { type: String, enum: ["pending", "assigned", "manual_review"], default: "pending" },
        method: { type: String, enum: ["hybrid", "citizen_override", "manual_override", "department_transfer"], default: "hybrid" },
        requestedDepartmentCode: String,
        detectedDepartmentCode: String,
        classificationScore: Number,
        confidence: Number,
        margin: Number,
        matchedKeywords: [mongoose.Schema.Types.Mixed],
        scores: [mongoose.Schema.Types.Mixed],
        jurisdiction: { code: String, name: String },
        assignedAt: Date,
        explanation: String,
        reviewReason: String,
        locationError: String,
      }, { _id: false }),
      default: undefined, // Existing complaints keep their existing workflow.
    },
    images: [{ type: String }],
    imageDetails: [
      {
        url: { type: String },
        secureUrl: { type: String },
        publicId: { type: String },
        format: { type: String },
        bytes: { type: Number },
        width: { type: Number },
        height: { type: Number },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    resolutionImages: [{ type: String }],
    resolutionImageDetails: [
      {
        url: { type: String },
        secureUrl: { type: String },
        publicId: { type: String },
        format: { type: String },
        bytes: { type: Number },
        width: { type: Number },
        height: { type: Number },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    supportCount: {
      type: Number,
      default: 0,
    },
    supporters: [{ type: String }],
    timeline: [issueTimelineSchema],
    priority: {
      type: String,
      enum: PRIORITIES,
      default: "medium",
    },
    escalation: {
      type: new mongoose.Schema({
        level: { type: Number, min: 0, max: FINAL_LEVEL, default: 0 },
        levelKey: { type: String, enum: LEVEL_KEYS, default: LEVEL_KEYS[0] },
        startedAt: Date,
        deadlineHours: Number,
        dueAt: Date,
        lastEscalatedAt: Date,
        currentAuthority: escalationAuthoritySchema,
        history: [escalationEventSchema],
      }, { _id: false }),
      default: undefined, // Legacy complaints are backfilled by the escalation scheduler.
    },
  },
  {
    timestamps: true,
    strict: false,
  }
);

issueSchema.index({ assignedOfficerId: 1, status: 1 });
issueSchema.index({ "routing.state": 1, createdAt: -1 });
issueSchema.index({ status: 1, "escalation.dueAt": 1 });
issueSchema.index({ "escalation.currentAuthority.userId": 1, status: 1 });

module.exports = mongoose.model("Issue", issueSchema);
