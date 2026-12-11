// Deadline escalation defaults. Administrators override deadlines, levels and
// authorities in MongoDB (EscalationPolicy and Department documents).
const numberSetting = (name, fallback, min, max) => {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
};

const PRIORITIES = ["low", "medium", "high", "critical"];
const CATEGORIES = ["roads", "sanitation", "water", "electricity", "education", "other"];

// Ordered authority chain. Level numbers are stored on complaints, so never reorder them.
// Required levels cannot be disabled: every complaint starts with its officer and can
// always reach the municipal administrator.
const LEVELS = [
  { level: 0, key: "assigned_officer", label: "Assigned officer", responseHours: null, required: true },
  { level: 1, key: "department_supervisor", label: "Department supervisor", responseHours: 48 },
  { level: 2, key: "department_head", label: "Department head", responseHours: 48 },
  { level: 3, key: "municipal_administrator", label: "Municipal administrator", responseHours: 72, required: true },
];
const FINAL_LEVEL = LEVELS.length - 1;

// Hours from submission until the assigned officer must resolve the complaint.
const DEFAULT_DEADLINE_HOURS = {
  roads: { critical: 24, high: 72, medium: 120, low: 168 },
  sanitation: { critical: 12, high: 24, medium: 48, low: 72 },
  water: { critical: 12, high: 24, medium: 48, low: 96 },
  electricity: { critical: 6, high: 24, medium: 48, low: 72 },
  education: { critical: 48, high: 96, medium: 168, low: 240 },
  other: { critical: 24, high: 72, medium: 120, low: 168 },
};

const MAX_HOURS = 8760; // One year.

// Closed complaints never escalate. awaiting_verification waits on the citizen, not on
// the authority, so it is paused too; a reopened complaint becomes eligible again.
const EXCLUDED_STATUSES = ["resolved", "rejected", "awaiting_verification"];

const scheduler = {
  enabled: process.env.ESCALATION_SCHEDULER !== "off",
  intervalMinutes: numberSetting("ESCALATION_CHECK_INTERVAL_MINUTES", 15, 1, 1440),
  batchSize: numberSetting("ESCALATION_BATCH_SIZE", 100, 1, 1000),
};

module.exports = { PRIORITIES, CATEGORIES, LEVELS, FINAL_LEVEL, DEFAULT_DEADLINE_HOURS, MAX_HOURS, EXCLUDED_STATUSES, scheduler };
