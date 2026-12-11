const mongoose = require("mongoose");

const departmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    categoriesHandled: [
      {
        type: String,
        enum: ["roads", "sanitation", "water", "electricity", "education", "other"],
      },
    ],
    headOfficerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    // Escalation authority between the assigned officer and the department head.
    supervisorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    isActive: { type: Boolean, default: true },
    routingKeywords: [{
      _id: false,
      term: { type: String, required: true, trim: true },
      weight: { type: Number, required: true, min: 0.1 },
    }],
    jurisdictions: [{
      _id: false,
      code: { type: String, required: true, trim: true },
      name: { type: String, required: true, trim: true },
      boundary: {
        type: { type: String, enum: ["Polygon", "MultiPolygon"], required: true },
        coordinates: { type: mongoose.Schema.Types.Mixed, required: true, validate: {
          validator(coordinates) {
            const polygons = this.boundary.type === "Polygon" ? [coordinates] : coordinates;
            return Array.isArray(polygons) && polygons.length > 0 && polygons.every((polygon) =>
              Array.isArray(polygon) && polygon.length > 0 && polygon.every((ring) =>
                Array.isArray(ring) && ring.length >= 4 && ring.every((point) =>
                  Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90) &&
                ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]));
          },
          message: "Jurisdictions require closed GeoJSON rings in [longitude, latitude] order",
        } },
      },
    }],
    // Incremented inside assignment transactions to serialize workload decisions.
    routingRevision: { type: Number, default: 0 },
  },
  {
    timestamps: true,
  }
);

departmentSchema.index({ "jurisdictions.boundary": "2dsphere" });
departmentSchema.path("jurisdictions").validate((jurisdictions) =>
  new Set(jurisdictions.map((jurisdiction) => jurisdiction.code)).size === jurisdictions.length,
"Jurisdiction codes must be unique within a department");

module.exports = mongoose.model("Department", departmentSchema);
