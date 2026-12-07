const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ["citizen", "officer", "admin"],
      default: "citizen",
    },
    phone: {
      type: String,
      default: "",
    },
    avatarUrl: {
      type: String,
      default: "",
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      default: null,
    },
    departmentName: {
      type: String,
      default: "",
    },
    departmentCode: {
      type: String,
      default: "",
    },
    isActive: { type: Boolean, default: true },
    jurisdictionCodes: [{ type: String, trim: true }],
    lastAssignedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ role: 1, departmentCode: 1, jurisdictionCodes: 1, isActive: 1 });

userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model("User", userSchema);
