const mongoose = require("mongoose");
const EscalationPolicy = require("../../models/EscalationPolicy");
const { PRIORITIES, CATEGORIES, LEVELS, DEFAULT_DEADLINE_HOURS, MAX_HOURS } = require("../../config/escalation");

const HOUR_MS = 60 * 60 * 1000;
const POLICY_KEY = "default";

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });
const validHours = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_HOURS;
const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// Stored values are merged over the defaults, so every category, priority and level
// always resolves to a number even after new ones are added to the configuration.
function normalizePolicy(stored = {}) {
  const deadlines = Object.fromEntries(CATEGORIES.map((category) => [category, { ...DEFAULT_DEADLINE_HOURS[category] }]));
  for (const entry of stored.deadlines || []) {
    if (deadlines[entry.category] && PRIORITIES.includes(entry.priority) && validHours(entry.hours)) {
      deadlines[entry.category][entry.priority] = entry.hours;
    }
  }
  const levels = LEVELS.map((level) => {
    const saved = (stored.levels || []).find((entry) => entry.key === level.key);
    return {
      ...level,
      required: Boolean(level.required),
      enabled: level.required ? true : saved?.enabled !== false,
      responseHours: level.responseHours === null ? null : (validHours(saved?.responseHours) ? saved.responseHours : level.responseHours),
    };
  });
  return {
    enabled: stored.enabled !== false,
    deadlines,
    levels,
    municipalAdministratorId: stored.municipalAdministratorId ? String(stored.municipalAdministratorId) : null,
    updatedAt: stored.updatedAt || null,
  };
}

async function getPolicy() {
  return normalizePolicy(await EscalationPolicy.findOne({ key: POLICY_KEY }).lean() || {});
}

const deadlineHours = (policy, category, priority = "medium") =>
  (policy.deadlines[category] || policy.deadlines.other)[PRIORITIES.includes(priority) ? priority : "medium"];

// The officer's deadline runs from submission (or the supplied start) using the
// category × priority matrix in force when the complaint was filed.
function initialEscalation(issue, policy, startedAt = new Date()) {
  const hours = deadlineHours(policy, issue.category, issue.priority);
  const level = LEVELS[0];
  return {
    level: level.level,
    levelKey: level.key,
    startedAt,
    deadlineHours: hours,
    dueAt: new Date(startedAt.getTime() + hours * HOUR_MS),
    currentAuthority: { level: level.level, key: level.key, label: level.label, userId: null, name: "" },
    history: [],
  };
}

// Validates an administrator's partial update and returns the full document to store.
function buildPolicyUpdate(current, body) {
  if (!isPlainObject(body)) throw badRequest("Policy update must be an object");
  const allowed = ["enabled", "deadlines", "levels", "municipalAdministratorId"];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw badRequest(`Unknown policy fields: ${unknown.join(", ")}`);

  const next = { enabled: current.enabled, deadlines: structuredClone(current.deadlines),
    levels: current.levels.map((level) => ({ ...level })), municipalAdministratorId: current.municipalAdministratorId };

  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") throw badRequest("enabled must be true or false");
    next.enabled = body.enabled;
  }
  if (body.deadlines !== undefined) {
    if (!isPlainObject(body.deadlines)) throw badRequest("deadlines must map categories to priority hours");
    for (const [category, hoursByPriority] of Object.entries(body.deadlines)) {
      if (!CATEGORIES.includes(category) || !isPlainObject(hoursByPriority)) throw badRequest(`Unknown category: ${category}`);
      for (const [priority, hours] of Object.entries(hoursByPriority)) {
        if (!PRIORITIES.includes(priority)) throw badRequest(`Unknown priority: ${priority}`);
        if (!validHours(hours)) throw badRequest(`Deadline for ${category}/${priority} must be a whole number of hours between 1 and ${MAX_HOURS}`);
        next.deadlines[category][priority] = hours;
      }
    }
  }
  if (body.levels !== undefined) {
    if (!Array.isArray(body.levels)) throw badRequest("levels must be a list");
    for (const entry of body.levels) {
      const level = next.levels.find((item) => item.key === entry?.key);
      if (!level) throw badRequest(`Unknown escalation level: ${entry?.key}`);
      if (entry.enabled !== undefined) {
        if (typeof entry.enabled !== "boolean") throw badRequest(`${level.label}: enabled must be true or false`);
        if (level.required && !entry.enabled) throw badRequest(`${level.label} cannot be disabled`);
        level.enabled = entry.enabled;
      }
      if (entry.responseHours !== undefined) {
        if (level.responseHours === null) throw badRequest(`${level.label} uses the category and priority deadlines`);
        if (!validHours(entry.responseHours)) throw badRequest(`${level.label}: response window must be a whole number of hours between 1 and ${MAX_HOURS}`);
        level.responseHours = entry.responseHours;
      }
    }
  }
  if (body.municipalAdministratorId !== undefined) {
    if (body.municipalAdministratorId !== null && !mongoose.isValidObjectId(body.municipalAdministratorId)) {
      throw badRequest("Select a valid administrator");
    }
    next.municipalAdministratorId = body.municipalAdministratorId;
  }
  return next;
}

async function savePolicy(next, actorId) {
  const document = {
    enabled: next.enabled,
    deadlines: CATEGORIES.flatMap((category) => PRIORITIES.map((priority) => ({ category, priority, hours: next.deadlines[category][priority] }))),
    levels: next.levels.map(({ key, enabled, responseHours }) => ({ key, enabled, ...(responseHours === null ? {} : { responseHours }) })),
    municipalAdministratorId: next.municipalAdministratorId || null,
    updatedBy: mongoose.isValidObjectId(actorId) ? actorId : null,
  };
  const saved = await EscalationPolicy.findOneAndUpdate({ key: POLICY_KEY }, { $set: document },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }).lean();
  return normalizePolicy(saved);
}

module.exports = { HOUR_MS, normalizePolicy, getPolicy, deadlineHours, initialEscalation, buildPolicyUpdate, savePolicy };
