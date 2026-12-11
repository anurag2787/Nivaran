const crypto = require("crypto");
const mongoose = require("mongoose");
const Issue = require("../models/Issue");
const User = require("../models/User");
const Department = require("../models/Department");
const { getRoutingCatalog, registerDepartment } = require("../services/routing/catalog");
const { getPolicy, buildPolicyUpdate, savePolicy, HOUR_MS } = require("../services/escalation/policy");
const { runEscalationCheck, getEscalationStatus } = require("../services/escalation");
const { PRIORITIES, CATEGORIES, EXCLUDED_STATUSES, FINAL_LEVEL } = require("../config/escalation");
const { sendSuccess, sendError } = require("../utils/response");

const staffFilter = { role: { $in: ["officer", "admin"] }, isActive: { $ne: false } };
const idOrNull = (value) => (value ? String(value) : null);

const presentDepartment = (department) => ({ code: department.code, name: department.name,
  supervisorId: idOrNull(department.supervisorId), headOfficerId: idOrNull(department.headOfficerId) });

const getEscalationPolicy = async (req, res, next) => {
  try {
    const [policy, catalog, staff] = await Promise.all([getPolicy(), getRoutingCatalog(),
      User.find(staffFilter).select("name email role departmentCode").sort({ name: 1 }).lean()]);
    return sendSuccess(res, "Escalation policy fetched", {
      policy,
      departments: catalog.map(presentDepartment),
      staff: staff.map((user) => ({ id: String(user._id), name: user.name, email: user.email, role: user.role, departmentCode: user.departmentCode || "" })),
      priorities: PRIORITIES,
      categories: CATEGORIES,
      scheduler: getEscalationStatus(),
    });
  } catch (error) { next(error); }
};

const updateEscalationPolicy = async (req, res, next) => {
  try {
    const update = buildPolicyUpdate(await getPolicy(), req.body);
    if (update.municipalAdministratorId) {
      const administrator = await User.findOne({ _id: update.municipalAdministratorId, role: "admin", isActive: { $ne: false } }).lean();
      if (!administrator) return sendError(res, "The municipal administrator must be an active administrator account", [], 400);
    }
    const policy = await savePolicy(update, req.user.id);
    return sendSuccess(res, "Escalation policy updated. New deadlines apply to complaints filed from now on.", { policy });
  } catch (error) {
    if (error.statusCode === 400) return sendError(res, error.message, [], 400);
    next(error);
  }
};

// Supervisors and heads must be active officers of the same department, or administrators.
const updateDepartmentAuthorities = async (req, res, next) => {
  try {
    const code = String(req.params.code || "").trim().toUpperCase();
    const department = (await getRoutingCatalog()).find((entry) => entry.code === code);
    if (!department) return sendError(res, "Select an active municipal department", [], 404);
    const set = {};
    for (const field of ["supervisorId", "headOfficerId"]) {
      if (req.body[field] === undefined) continue;
      const id = req.body[field];
      if (id === null || id === "") {
        set[field] = null;
        continue;
      }
      if (!mongoose.isValidObjectId(id)) return sendError(res, `Invalid ${field}`, [], 400);
      const user = await User.findOne({ _id: id, ...staffFilter }).lean();
      if (!user || (user.role === "officer" && user.departmentCode !== code)) {
        return sendError(res, `The selected person must be an active ${department.name} officer or an administrator`, [], 400);
      }
      set[field] = user._id;
    }
    if (!Object.keys(set).length) return sendError(res, "Provide supervisorId and/or headOfficerId", [], 400);
    const registered = await registerDepartment(department);
    const updated = await Department.findByIdAndUpdate(registered._id, { $set: set }, { returnDocument: "after", runValidators: true }).lean();
    return sendSuccess(res, "Department escalation authorities updated", { department: presentDepartment(updated) });
  } catch (error) {
    if (error.statusCode) return sendError(res, error.message, [], error.statusCode);
    next(error);
  }
};

const getEscalationOverview = async (req, res, next) => {
  try {
    const now = new Date();
    const open = { status: { $nin: EXCLUDED_STATUSES }, "escalation.dueAt": { $exists: true } };
    const [policy, levelCounts, dueSoon, overdue, recent] = await Promise.all([
      getPolicy(),
      Issue.aggregate([{ $match: open }, { $group: { _id: "$escalation.level", count: { $sum: 1 },
        overdue: { $sum: { $cond: [{ $lte: ["$escalation.dueAt", now] }, 1, 0] } } } }]),
      Issue.countDocuments({ ...open, "escalation.dueAt": { $gt: now, $lte: new Date(now.getTime() + 24 * HOUR_MS) } }),
      Issue.find({ ...open, "escalation.dueAt": { $lte: now } }).sort({ "escalation.dueAt": 1 }).limit(100)
        .select("title category priority status assignedDepartment assignedOfficer escalation.level escalation.levelKey escalation.dueAt escalation.currentAuthority escalation.lastEscalatedAt")
        .lean(),
      Issue.aggregate([{ $match: { "escalation.history.0": { $exists: true } } }, { $unwind: "$escalation.history" },
        { $sort: { "escalation.history.escalatedAt": -1 } }, { $limit: 25 },
        { $project: { title: 1, category: 1, status: 1, event: "$escalation.history" } }]),
    ]);
    const counts = new Map(levelCounts.map((entry) => [entry._id, entry]));
    const levels = policy.levels.map((level) => ({ ...level, count: counts.get(level.level)?.count || 0, overdue: counts.get(level.level)?.overdue || 0 }));
    const sum = (key, predicate = () => true) => levels.filter(predicate).reduce((total, level) => total + level[key], 0);
    return sendSuccess(res, "Escalation overview fetched", {
      summary: {
        tracked: sum("count"),
        overdue: sum("overdue"),
        dueSoon,
        escalated: sum("count", (level) => level.level > 0),
        atFinalLevel: sum("count", (level) => level.level === FINAL_LEVEL),
      },
      levels,
      overdue: overdue.map((issue) => ({
        id: String(issue._id), title: issue.title, category: issue.category, priority: issue.priority || "medium", status: issue.status,
        department: issue.assignedDepartment?.code || null, officer: issue.assignedOfficer?.name || null,
        level: issue.escalation.level, levelKey: issue.escalation.levelKey, currentAuthority: issue.escalation.currentAuthority,
        dueAt: issue.escalation.dueAt, lastEscalatedAt: issue.escalation.lastEscalatedAt || null,
        overdueHours: Math.floor((now - issue.escalation.dueAt) / HOUR_MS),
      })),
      recent: recent.map((entry) => ({ issueId: String(entry._id), title: entry.title, category: entry.category, status: entry.status, ...entry.event })),
      policyEnabled: policy.enabled,
      scheduler: getEscalationStatus(),
    });
  } catch (error) { next(error); }
};

const runEscalationsNow = async (req, res, next) => {
  try {
    const result = await runEscalationCheck({ trigger: "manual_run" });
    if (result.skipped) return sendError(res, result.reason, [], 409);
    return sendSuccess(res, `Escalation check complete: ${result.escalated} escalated`, { result, scheduler: getEscalationStatus() });
  } catch (error) { next(error); }
};

const secretMatches = (provided, expected) => {
  const a = Buffer.from(provided || "");
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Entry point for serverless cron jobs (e.g. Vercel Cron sends "Authorization: Bearer <CRON_SECRET>").
const runEscalationsFromCron = async (req, res, next) => {
  try {
    if (!process.env.CRON_SECRET) return sendError(res, "Configure CRON_SECRET on the server to enable scheduled escalations", [], 503);
    if (!secretMatches(req.headers.authorization, `Bearer ${process.env.CRON_SECRET}`)) return sendError(res, "Invalid cron credentials", [], 401);
    const result = await runEscalationCheck();
    return sendSuccess(res, result.skipped ? result.reason : "Escalation check complete", { result });
  } catch (error) { next(error); }
};

module.exports = {
  getEscalationPolicy,
  updateEscalationPolicy,
  updateDepartmentAuthorities,
  getEscalationOverview,
  runEscalationsNow,
  runEscalationsFromCron,
};
