const mongoose = require("mongoose");

// In-app notifications. dedupeKey makes repeated or concurrent deliveries idempotent.
const notificationSchema = new mongoose.Schema(
  {
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["escalation"], required: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    issueId: { type: mongoose.Schema.Types.ObjectId, ref: "Issue", default: null },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, readAt: 1 });

module.exports = mongoose.model("Notification", notificationSchema);
