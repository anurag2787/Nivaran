const Department = require("../../models/Department");

function validCoordinates(coordinates) {
  return coordinates && typeof coordinates.lat === "number" && typeof coordinates.lng === "number" &&
    Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng) &&
    Math.abs(coordinates.lat) <= 90 && Math.abs(coordinates.lng) <= 180;
}

async function resolveJurisdiction(department, location, session) {
  if (!location?.coordinates || (location.coordinates.lat == null && location.coordinates.lng == null)) return { reviewReason: "missing_coordinates" };
  if (!validCoordinates(location.coordinates)) return { reviewReason: "invalid_coordinates" };
  if (!department.jurisdictions?.length) return { reviewReason: "missing_jurisdiction_data" };
  const { lat, lng } = location.coordinates;
  const query = Department.aggregate([
    { $match: { _id: department._id } },
    { $unwind: "$jurisdictions" },
    { $match: { "jurisdictions.boundary": { $geoIntersects: { $geometry: { type: "Point", coordinates: [lng, lat] } } } } },
    { $project: { _id: 0, code: "$jurisdictions.code", name: "$jurisdictions.name" } },
  ]);
  if (session) query.session(session);
  const matches = await query;
  if (!matches.length) return { reviewReason: "outside_department_jurisdiction" };
  if (matches.length > 1) return { reviewReason: "overlapping_jurisdictions" };
  return { jurisdiction: matches[0] };
}

module.exports = { validCoordinates, resolveJurisdiction };
