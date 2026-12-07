const User = require("../../models/User");
const Issue = require("../../models/Issue");

function rankOfficers(officers, workloads) {
  return [...officers].sort((a, b) =>
    (workloads.get(String(a._id)) || 0) - (workloads.get(String(b._id)) || 0) ||
    new Date(a.lastAssignedAt || 0).getTime() - new Date(b.lastAssignedAt || 0).getTime() ||
    String(a._id).localeCompare(String(b._id)));
}

async function selectOfficer(department, jurisdiction, session, officerId) {
  const filter = { role: "officer", isActive: { $ne: false }, departmentCode: department.code, jurisdictionCodes: jurisdiction.code };
  // departmentId is optional on legacy accounts, but a conflicting ID is never eligible.
  filter.$or = [{ departmentId: department._id }, { departmentId: null }];
  if (officerId) filter._id = officerId;
  const officers = await User.find(filter).session(session).lean();
  if (!officers.length) return null;
  const ids = officers.map((officer) => String(officer._id));
  const counts = await Issue.aggregate([
    { $match: { status: { $nin: ["resolved", "rejected"] } } },
    { $project: { officerId: { $convert: { input: { $ifNull: ["$assignedOfficerId", { $ifNull: ["$assignedOfficer.id", "$assignedOfficer._id"] }] }, to: "string", onError: null, onNull: null } } } },
    { $match: { officerId: { $in: ids } } },
    { $group: { _id: "$officerId", count: { $sum: 1 } } },
  ]).session(session);
  const workloads = new Map(counts.map((item) => [item._id, item.count]));
  const officer = rankOfficers(officers, workloads)[0];
  // Recheck eligibility and lock the selected officer against concurrent deactivation.
  const selected = await User.findOneAndUpdate({ ...filter, _id: officer._id }, { $set: { lastAssignedAt: new Date() } }, { returnDocument: "after", session });
  return selected ? { officer: selected, workload: workloads.get(String(officer._id)) || 0 } : null;
}

module.exports = { rankOfficers, selectOfficer };
