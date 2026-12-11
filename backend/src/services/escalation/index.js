const mongoose = require("mongoose");
const Issue = require("../../models/Issue");
const User = require("../../models/User");
const Department = require("../../models/Department");
const { LEVELS, FINAL_LEVEL, EXCLUDED_STATUSES, scheduler } = require("../../config/escalation");
const { HOUR_MS, getPolicy, initialEscalation } = require("./policy");
const { notify } = require("../notifications");

const status = { running: false, lastRunAt: null, lastResult: null, lastError: null };

const DEPARTMENT_FIELDS = { department_supervisor: "supervisorId", department_head: "headOfficerId" };

const formatTime = (date) => `${date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST`;
const authority = (level, user) => ({ level: level.level, key: level.key, label: level.label,
  userId: user?._id || null, name: user?.name || (level.key === "municipal_administrator" ? "Municipal administration" : "") });

// Complaints at level 0 are owned by whoever is assigned now, so the officer is
// read from the complaint at escalation time rather than stored in advance.
function previousAuthority(issue) {
  const escalation = issue.escalation;
  if (escalation.level > 0 && escalation.currentAuthority?.key) {
    const { level, key, label, userId, name } = escalation.currentAuthority;
    return { level, key, label, userId: userId || null, name: name || "" };
  }
  const officerId = issue.assignedOfficerId || issue.assignedOfficer?.id || null;
  return { level: 0, key: LEVELS[0].key, label: LEVELS[0].label, userId: officerId,
    name: issue.assignedOfficer?.name || (officerId ? "" : "No officer assigned") };
}

// Loads lookups once per run and caches them across complaints.
function createContext() {
  let administrators;
  const departments = new Map();
  const users = new Map();
  return {
    async administrators() {
      administrators ??= await User.find({ role: "admin", isActive: { $ne: false } }).select("name role").lean();
      return administrators;
    },
    async department(issue) {
      const code = issue.assignedDepartment?.code;
      const key = String(issue.assignedDepartmentId || code || "");
      if (!key) return null;
      if (!departments.has(key)) {
        let department = mongoose.isValidObjectId(issue.assignedDepartmentId) ? await Department.findById(issue.assignedDepartmentId).lean() : null;
        if (!department && code) department = await Department.findOne({ code }).lean();
        departments.set(key, department);
      }
      return departments.get(key);
    },
    async activeUser(id, roles) {
      if (!id || !mongoose.isValidObjectId(id)) return null;
      const key = `${id}:${roles.join(",")}`;
      if (!users.has(key)) users.set(key, await User.findOne({ _id: id, role: { $in: roles }, isActive: { $ne: false } }).select("name role departmentCode").lean());
      return users.get(key);
    },
  };
}

// Walks up the chain from the complaint's current level. Disabled levels and
// departmental levels without an active appointee are skipped (and recorded).
// The municipal administrator level is always reachable, so this only returns
// null when the complaint is already at the final level.
async function resolveNextAuthority(issue, policy, context) {
  const skippedLevels = [];
  for (const level of policy.levels.slice(issue.escalation.level + 1)) {
    if (!level.enabled) {
      skippedLevels.push({ key: level.key, reason: "level_disabled" });
      continue;
    }
    if (level.key === "municipal_administrator") {
      const configured = await context.activeUser(policy.municipalAdministratorId, ["admin"]);
      return { level, authority: authority(level, configured), recipients: configured ? [configured] : await context.administrators(), skippedLevels };
    }
    const department = await context.department(issue);
    const user = department ? await context.activeUser(department[DEPARTMENT_FIELDS[level.key]], ["officer", "admin"]) : null;
    // Appointees must still belong to the department; a transferred officer is skipped.
    if (user && (user.role === "admin" || user.departmentCode === department.code)) {
      return { level, authority: authority(level, user), recipients: [user], skippedLevels };
    }
    skippedLevels.push({ key: level.key, reason: department ? "no_active_appointee" : "no_department_assigned" });
  }
  return null;
}

const SKIP_REASONS = {
  level_disabled: "disabled by the administrator",
  no_active_appointee: "no active appointee configured",
  no_department_assigned: "complaint has no department",
};

function escalationReason(issue, from, next, missedDueAt) {
  const skipped = next.skippedLevels.map(({ key, reason }) =>
    `${LEVELS.find((level) => level.key === key).label} skipped (${SKIP_REASONS[reason]}).`);
  return [`Resolution deadline of ${formatTime(missedDueAt)} passed while the complaint was ${issue.status.replaceAll("_", " ")} with the ${from.label.toLowerCase()}.`,
    ...skipped].join(" ");
}

async function notifyEscalation(issue, event, recipients) {
  const issueId = String(issue._id);
  const label = event.currentAuthority.label.toLowerCase();
  const notifications = [];
  const add = (recipientId, role, message) => {
    if (!recipientId || !mongoose.isValidObjectId(recipientId)) return;
    notifications.push({ recipientId, type: "escalation", title: `Complaint escalated to ${event.currentAuthority.label}`, message,
      issueId: issue._id, data: { level: event.toLevel, levelKey: event.currentAuthority.key, recipientRole: role, dueAt: event.nextDueAt },
      dedupeKey: `escalation:${issueId}:${event.toLevel}:${recipientId}` });
  };
  // Order matters: a person holding two roles receives the most actionable message.
  for (const recipient of recipients) {
    add(recipient._id, "authority", `"${issue.title}" missed its resolution deadline and is now escalated to you as ${label}. Please act by ${formatTime(event.nextDueAt)}.`);
  }
  add(event.previousAuthority.userId, "previous_authority", `"${issue.title}" was escalated to the ${label} because it was not resolved by ${formatTime(event.missedDueAt)}.`);
  add(issue.reporterId, "reporter", `Your complaint "${issue.title}" was not resolved on time and has been escalated to the ${label}.`);
  return notify(notifications);
}

// Escalates one overdue complaint by exactly one step. The update only matches if
// the complaint still has the level, deadline and status that were read, so a
// concurrent worker, a resolution or a priority change in between makes it a no-op.
async function escalateIssue(issue, policy, context = createContext(), { now = new Date(), trigger = "scheduler" } = {}) {
  if (!issue.escalation?.dueAt || issue.escalation.level >= FINAL_LEVEL || EXCLUDED_STATUSES.includes(issue.status)) return null;
  if (issue.escalation.dueAt > now) return null;
  const next = await resolveNextAuthority(issue, policy, context);
  if (!next) return null;
  const from = previousAuthority(issue);
  const missedDueAt = issue.escalation.dueAt;
  const nextDueAt = new Date(now.getTime() + next.level.responseHours * HOUR_MS);
  const event = { fromLevel: from.level, toLevel: next.level.level, previousAuthority: from, currentAuthority: next.authority,
    reason: escalationReason(issue, from, next, missedDueAt), missedDueAt, nextDueAt, skippedLevels: next.skippedLevels, trigger, escalatedAt: now };

  const updated = await Issue.findOneAndUpdate(
    { _id: issue._id, status: issue.status, "escalation.level": issue.escalation.level, "escalation.dueAt": missedDueAt },
    {
      $set: { "escalation.level": next.level.level, "escalation.levelKey": next.level.key, "escalation.dueAt": nextDueAt,
        "escalation.currentAuthority": next.authority, "escalation.lastEscalatedAt": now },
      $push: {
        "escalation.history": event,
        timeline: { status: issue.status, action: "escalation", timestamp: now,
          remarks: `Resolution deadline missed. Escalated to the ${next.level.label.toLowerCase()}.` },
      },
    },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) return null;
  const notified = await notifyEscalation(updated, event, next.recipients);
  return { issue: updated, event, notified };
}

// Complaints filed before this feature existed get a deadline measured from their
// original submission time, so genuinely late complaints climb one level per run.
async function initializeMissingDeadlines(policy, limit) {
  const legacy = await Issue.find({ status: { $nin: EXCLUDED_STATUSES }, "escalation.dueAt": { $exists: false } })
    .select("category priority createdAt").limit(limit).lean();
  let initialized = 0;
  for (const issue of legacy) {
    const escalation = initialEscalation(issue, policy, new Date(issue.createdAt || Date.now()));
    const result = await Issue.updateOne({ _id: issue._id, "escalation.dueAt": { $exists: false } }, { $set: { escalation } });
    initialized += result.modifiedCount;
  }
  return initialized;
}

async function runEscalationCheck({ now = new Date(), limit = scheduler.batchSize, trigger = "scheduler" } = {}) {
  if (status.running) return { skipped: true, reason: "A check is already running" };
  if (mongoose.connection.readyState !== 1) return { skipped: true, reason: "Database is not connected" };
  status.running = true;
  try {
    const policy = await getPolicy();
    const result = { enabled: policy.enabled, initialized: await initializeMissingDeadlines(policy, limit), checked: 0, escalated: 0, unchanged: 0, failed: 0, notified: 0 };
    if (policy.enabled) {
      const overdue = await Issue.find({ status: { $nin: EXCLUDED_STATUSES }, "escalation.dueAt": { $lte: now }, "escalation.level": { $lt: FINAL_LEVEL } })
        .sort({ "escalation.dueAt": 1 }).limit(limit);
      const context = createContext();
      for (const issue of overdue) {
        result.checked += 1;
        try {
          const escalated = await escalateIssue(issue, policy, context, { now, trigger });
          if (escalated) {
            result.escalated += 1;
            result.notified += escalated.notified;
          } else {
            result.unchanged += 1;
          }
        } catch (error) {
          result.failed += 1;
          console.error(`Escalation failed for complaint ${issue._id}:`, error.message);
        }
      }
    }
    status.lastResult = result;
    status.lastError = null;
    return result;
  } catch (error) {
    status.lastError = error.message;
    throw error;
  } finally {
    status.running = false;
    status.lastRunAt = new Date();
  }
}

const getEscalationStatus = () => ({ enabled: scheduler.enabled, intervalMinutes: scheduler.intervalMinutes, ...status });

module.exports = { runEscalationCheck, escalateIssue, resolveNextAuthority, previousAuthority, createContext, getEscalationStatus };
