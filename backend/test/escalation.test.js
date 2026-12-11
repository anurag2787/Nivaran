const { test } = require("node:test");
const assert = require("node:assert/strict");
const { normalizePolicy, buildPolicyUpdate, initialEscalation, deadlineHours, HOUR_MS } = require("../src/services/escalation/policy");
const { resolveNextAuthority, previousAuthority, escalateIssue } = require("../src/services/escalation");
const { canManageIssue, presentIssue } = require("../src/services/routing/permissions");
const { DEFAULT_DEADLINE_HOURS, FINAL_LEVEL } = require("../src/config/escalation");
const Issue = require("../src/models/Issue");

const ids = { officer: "65a000000000000000000001", supervisor: "65a000000000000000000002", head: "65a000000000000000000003", admin: "65a000000000000000000004" };
const users = {
  [ids.supervisor]: { _id: ids.supervisor, name: "Supervisor", role: "officer", departmentCode: "DJB" },
  [ids.head]: { _id: ids.head, name: "Head", role: "officer", departmentCode: "DJB" },
  [ids.admin]: { _id: ids.admin, name: "Admin", role: "admin" },
};
const context = (department = { code: "DJB", supervisorId: ids.supervisor, headOfficerId: ids.head }) => ({
  administrators: async () => [users[ids.admin]],
  department: async () => department,
  activeUser: async (id, roles) => (users[id] && roles.includes(users[id].role) ? users[id] : null),
});
const issueAt = (level, extra = {}) => ({ _id: "65a0000000000000000000aa", title: "Leak", status: "in_progress", category: "water",
  assignedOfficerId: ids.officer, assignedOfficer: { id: ids.officer, name: "Officer" }, assignedDepartment: { code: "DJB" },
  escalation: { level, dueAt: new Date(Date.now() - HOUR_MS), currentAuthority: level ? { level, key: "department_supervisor", label: "Department supervisor", userId: ids.supervisor, name: "Supervisor" } : {} },
  ...extra });

test("default policy covers every category and priority and keeps required levels on", () => {
  const policy = normalizePolicy({ levels: [{ key: "assigned_officer", enabled: false }, { key: "municipal_administrator", enabled: false }, { key: "department_head", enabled: false, responseHours: 12 }] });
  assert.deepEqual(policy.deadlines, DEFAULT_DEADLINE_HOURS);
  assert.equal(policy.levels[0].enabled, true);
  assert.equal(policy.levels[FINAL_LEVEL].enabled, true);
  assert.equal(policy.levels[2].enabled, false);
  assert.equal(policy.levels[2].responseHours, 12);
  assert.equal(policy.enabled, true);
});

test("stored deadlines override defaults and invalid stored values fall back", () => {
  const policy = normalizePolicy({ deadlines: [{ category: "water", priority: "critical", hours: 3 }, { category: "roads", priority: "low", hours: -5 }] });
  assert.equal(deadlineHours(policy, "water", "critical"), 3);
  assert.equal(deadlineHours(policy, "roads", "low"), DEFAULT_DEADLINE_HOURS.roads.low);
  assert.equal(deadlineHours(policy, "unknown", "high"), DEFAULT_DEADLINE_HOURS.other.high);
  assert.equal(deadlineHours(policy, "water", undefined), DEFAULT_DEADLINE_HOURS.water.medium);
});

test("initial deadline is measured from submission using category and priority", () => {
  const startedAt = new Date("2026-01-01T00:00:00Z");
  const escalation = initialEscalation({ category: "electricity", priority: "critical" }, normalizePolicy(), startedAt);
  assert.equal(escalation.level, 0);
  assert.equal(escalation.deadlineHours, DEFAULT_DEADLINE_HOURS.electricity.critical);
  assert.equal(escalation.dueAt.getTime(), startedAt.getTime() + DEFAULT_DEADLINE_HOURS.electricity.critical * HOUR_MS);
  assert.deepEqual(escalation.history, []);
});

test("policy updates are validated before they are saved", () => {
  const current = normalizePolicy();
  for (const body of [
    { unexpected: true },
    { enabled: "yes" },
    { deadlines: { roads: { urgent: 4 } } },
    { deadlines: { parks: { low: 4 } } },
    { deadlines: { roads: { low: 0 } } },
    { deadlines: { roads: { low: 1.5 } } },
    { levels: [{ key: "municipal_administrator", enabled: false }] },
    { levels: [{ key: "assigned_officer", responseHours: 4 }] },
    { levels: [{ key: "mayor", enabled: true }] },
    { municipalAdministratorId: "not-an-id" },
  ]) assert.throws(() => buildPolicyUpdate(current, body), { statusCode: 400 }, JSON.stringify(body));
  const next = buildPolicyUpdate(current, { enabled: false, deadlines: { roads: { critical: 6 } }, levels: [{ key: "department_supervisor", enabled: false, responseHours: 10 }] });
  assert.equal(next.enabled, false);
  assert.equal(next.deadlines.roads.critical, 6);
  assert.equal(next.deadlines.roads.low, DEFAULT_DEADLINE_HOURS.roads.low);
  assert.equal(next.levels[1].enabled, false);
  assert.equal(next.levels[1].responseHours, 10);
  assert.equal(current.deadlines.roads.critical, DEFAULT_DEADLINE_HOURS.roads.critical, "the current policy is not mutated");
});

test("escalation walks the configured chain one level at a time", async () => {
  const policy = normalizePolicy();
  assert.equal((await resolveNextAuthority(issueAt(0), policy, context())).authority.name, "Supervisor");
  assert.equal((await resolveNextAuthority(issueAt(1), policy, context())).authority.name, "Head");
  const final = await resolveNextAuthority(issueAt(2), policy, context());
  assert.equal(final.level.key, "municipal_administrator");
  assert.equal(final.authority.userId, null, "no configured administrator: the level is held collectively");
  assert.deepEqual(final.recipients.map((user) => user.name), ["Admin"]);
  assert.equal(await resolveNextAuthority(issueAt(FINAL_LEVEL), policy, context()), null);
});

test("disabled levels, missing appointees and transferred officers are skipped and recorded", async () => {
  const disabled = normalizePolicy({ levels: [{ key: "department_supervisor", enabled: false }] });
  const viaHead = await resolveNextAuthority(issueAt(0), disabled, context());
  assert.equal(viaHead.level.key, "department_head");
  assert.deepEqual(viaHead.skippedLevels, [{ key: "department_supervisor", reason: "level_disabled" }]);

  const missing = await resolveNextAuthority(issueAt(0), normalizePolicy(), context({ code: "DJB", supervisorId: null, headOfficerId: null }));
  assert.equal(missing.level.key, "municipal_administrator");
  assert.deepEqual(missing.skippedLevels.map((entry) => entry.reason), ["no_active_appointee", "no_active_appointee"]);

  users.transferred = { _id: "transferred", name: "Moved", role: "officer", departmentCode: "PWD" };
  const transferred = await resolveNextAuthority(issueAt(0), normalizePolicy(), context({ code: "DJB", supervisorId: "transferred", headOfficerId: ids.head }));
  assert.equal(transferred.authority.name, "Head");

  const noDepartment = await resolveNextAuthority(issueAt(0, { assignedDepartment: null }), normalizePolicy(), context(null));
  assert.equal(noDepartment.skippedLevels[0].reason, "no_department_assigned");

  const configured = normalizePolicy({ municipalAdministratorId: ids.admin });
  const named = await resolveNextAuthority(issueAt(2), configured, context());
  assert.equal(String(named.authority.userId), ids.admin);
});

test("the previous authority is the assigned officer at level 0 and the stored authority afterwards", () => {
  assert.deepEqual(previousAuthority(issueAt(0)), { level: 0, key: "assigned_officer", label: "Assigned officer", userId: ids.officer, name: "Officer" });
  assert.equal(previousAuthority(issueAt(0, { assignedOfficerId: null, assignedOfficer: null })).name, "No officer assigned");
  assert.equal(previousAuthority(issueAt(1)).name, "Supervisor");
});

test("closed, paused, final-level and not-yet-due complaints are never escalated", async () => {
  const policy = normalizePolicy();
  for (const issue of [
    issueAt(0, { status: "resolved" }),
    issueAt(0, { status: "rejected" }),
    issueAt(0, { status: "awaiting_verification" }),
    issueAt(FINAL_LEVEL),
    issueAt(0, { escalation: { level: 0, dueAt: new Date(Date.now() + HOUR_MS) } }),
    issueAt(0, { escalation: undefined }),
  ]) assert.equal(await escalateIssue(issue, policy, context()), null);
});

test("current escalation authority may manage the complaint; others may not", () => {
  const issue = issueAt(1, { routing: { state: "assigned" } });
  assert.equal(canManageIssue({ id: ids.supervisor, role: "officer", departmentCode: "DJB" }, issue), true);
  assert.equal(canManageIssue({ id: ids.head, role: "officer", departmentCode: "DJB" }, issue), false);
  assert.equal(canManageIssue({ id: ids.supervisor, role: "officer", isActive: false }, issue), false);
  assert.equal(canManageIssue({ id: ids.supervisor, role: "citizen" }, issue), false);
});

test("citizens see escalation level and history without official names or IDs", () => {
  const issue = issueAt(1, { routing: { state: "assigned" } });
  issue.escalation.history = [{ fromLevel: 0, toLevel: 1, reason: "Deadline passed", escalatedAt: new Date(),
    previousAuthority: { level: 0, key: "assigned_officer", label: "Assigned officer", userId: ids.officer, name: "Officer" },
    currentAuthority: { level: 1, key: "department_supervisor", label: "Department supervisor", userId: ids.supervisor, name: "Supervisor" } }];
  const citizen = presentIssue(issue, { id: "citizen", role: "citizen" }).escalation;
  assert.equal(citizen.level, 1);
  assert.deepEqual(citizen.currentAuthority, { level: 1, key: "department_supervisor", label: "Department supervisor" });
  assert.equal(JSON.stringify(citizen).includes(ids.officer), false);
  assert.equal(JSON.stringify(citizen).includes("Supervisor\""), false);
  const supervisor = presentIssue(issue, { id: ids.supervisor, role: "officer", departmentCode: "DJB" }).escalation;
  assert.equal(supervisor.history[0].currentAuthority.name, "Supervisor");
  assert.equal(presentIssue(issue, { id: "a", role: "admin" }).escalation.history[0].previousAuthority.userId, ids.officer);
});

test("issue schema accepts priority and escalation history and rejects unknown values", async () => {
  const base = { title: "t", description: "d", category: "water", location: { address: "a", area: "a", city: "c" } };
  await new Issue({ ...base, escalation: { level: 1, levelKey: "department_supervisor", dueAt: new Date(),
    history: [{ fromLevel: 0, toLevel: 1, reason: "late", escalatedAt: new Date() }] } }).validate();
  assert.equal(new Issue(base).priority, "medium");
  await assert.rejects(new Issue({ ...base, priority: "urgent" }).validate());
  await assert.rejects(new Issue({ ...base, escalation: { level: 9 } }).validate());
});
