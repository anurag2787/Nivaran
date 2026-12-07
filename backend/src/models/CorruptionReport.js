const mongoose = require("mongoose");
const { CATEGORIES, STATUSES, DEPARTMENT_CODE } = require("../config/corruption");

// Private bytes are served only by authorized download endpoints, never public URLs.
const documentSchema = new mongoose.Schema({
  name: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  sha256: { type: String, required: true },
  data: { type: Buffer, required: true, select: false },
}, { _id: false });

const auditSchema = new mongoose.Schema({
  action: { type: String, required: true },
  actorId: String, // Staff only. Submission events deliberately have no actor.
  timestamp: { type: Date, default: Date.now },
}, { _id: false });

const reportSchema = new mongoose.Schema({
  caseId: { type: String, required: true, unique: true },
  title: { type: String, required: true, maxlength: 160 },
  description: { type: String, required: true, maxlength: 10000 },
  category: { type: String, enum: CATEGORIES, required: true },
  accusedDepartment: { type: String, required: true, maxlength: 200 },
  location: { type: String, required: true, maxlength: 300 },
  departmentCode: { type: String, enum: [DEPARTMENT_CODE], default: DEPARTMENT_CODE },
  identityPreference: { type: String, enum: ["anonymous", "court_authorized"], default: "anonymous" },
  encryptedIdentity: { type: String, select: false },
  trackingTokenHash: { type: String, required: true, select: false },
  evidence: documentSchema,
  status: { type: String, enum: STATUSES, default: "submitted" },
  progress: [{
    _id: false,
    status: { type: String, enum: STATUSES, required: true },
    remarks: { type: String, maxlength: 2000 },
    timestamp: { type: Date, default: Date.now },
  }],
  audit: [auditSchema],
}, { timestamps: true, optimisticConcurrency: true });

reportSchema.pre("validate", function () {
  if (this.identityPreference === "anonymous" && this.encryptedIdentity) {
    this.invalidate("encryptedIdentity", "Anonymous reports cannot contain an identity");
  }
  if (this.isNew && this.identityPreference === "court_authorized" && !this.encryptedIdentity) {
    this.invalidate("encryptedIdentity", "An encrypted identity is required");
  }
});

reportSchema.index({ departmentCode: 1, createdAt: -1 });

const disclosureSchema = new mongoose.Schema({
  caseId: { type: String, required: true, index: true },
  requestingOfficerId: { type: String, required: true },
  reason: { type: String, required: true, maxlength: 2000 },
  courtOrder: { type: documentSchema, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  decisionRemarks: { type: String, maxlength: 2000 },
  decidedBy: String,
  decidedAt: Date,
  audit: [auditSchema],
}, { timestamps: true });

// One decision per officer/case keeps this demonstration workflow small.
disclosureSchema.index({ caseId: 1, requestingOfficerId: 1 }, { unique: true });

module.exports = {
  CorruptionReport: mongoose.model("CorruptionReport", reportSchema),
  DisclosureRequest: mongoose.model("DisclosureRequest", disclosureSchema),
};
