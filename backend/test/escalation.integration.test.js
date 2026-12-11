const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");
const Issue = require("../src/models/Issue");
const User = require("../src/models/User");
const Department = require("../src/models/Department");
const Notification = require("../src/models/Notification");
const EscalationPolicy = require("../src/models/EscalationPolicy");
const { runEscalationCheck, escalateIssue } = require("../src/services/escalation");
const { getPolicy, HOUR_MS } = require("../src/services/escalation/policy");
const { DEFAULT_DEADLINE_HOURS } = require("../src/config/escalation");
const issueRoutes = require("../src/routes/issueRoutes");
const escalationRoutes = require("../src/routes/escalationRoutes");
const notificationRoutes = require("../src/routes/notificationRoutes");
const errorHandler = require("../src/middleware/errorHandler");

// Never load backend/.env or use the application's database. Every run creates
// its own database and removes only that database on the explicit test server.
const uri = process.env.MONGODB_TEST_URL;
const integration = (name, fn) => test(name, { skip: !uri }, fn);
let server, baseUrl, department, citizen, officer, supervisor, head, admin;
const DAY = 24 * HOUR_MS;
const token = (user) => jwt.sign({ id: String(user._id), role: user.role }, process.env.JWT_SECRET || "nivaran_jwt_secret_phase1_key_2026");
const request = async (path, user, method = "GET", body, headers = {}) => {
  const response = await fetch(`${baseUrl}${path}`, { method, headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${token(user)}` } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, body: await response.json() };
};
// An assigned complaint whose officer deadline passed one hour ago.
const overdue = (extra = {}) => Issue.create({
  title: "Water pipeline leaking", description: "Leak", category: "water", status: "in_progress",
  location: { address: "a", area: "a", city: "c" }, reporterId: String(citizen._id),
  assignedDepartment: { id: String(department._id), name: department.name, code: "DJB" }, assignedDepartmentId: department._id,
  assignedOfficer: { id: String(officer._id), name: officer.name }, assignedOfficerId: officer._id, routing: { state: "assigned" },
  escalation: { level: 0, levelKey: "assigned_officer", startedAt: new Date(Date.now() - 3 * DAY), deadlineHours: 48, dueAt: new Date(Date.now() - HOUR_MS),
    currentAuthority: { level: 0, key: "assigned_officer", label: "Assigned officer" }, history: [] },
  timeline: [{ status: "in_progress" }], ...extra });

before(async () => {
  if (!uri) return;
  await mongoose.connect(uri, { dbName: `nivaran_escalation_test_${randomUUID().replaceAll("-", "")}`, serverSelectionTimeoutMS: 5000 });
  await Promise.all([Issue.init(), User.init(), Department.init(), Notification.init(), EscalationPolicy.init()]);
  const app = express();
  app.use(express.json());
  app.use("/issues", issueRoutes);
  app.use("/escalations", escalationRoutes);
  app.use("/notifications", notificationRoutes);
  app.use(errorHandler);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  if (!uri) return;
  await Promise.all([Issue.deleteMany({}), User.deleteMany({}), Department.deleteMany({}), Notification.deleteMany({}), EscalationPolicy.deleteMany({})]);
  department = await Department.create({ code: "DJB", name: "Water & Sewage", categoriesHandled: ["water"] });
  citizen = await User.create({ name: "Citizen", email: "citizen@test.invalid", password: "unused" });
  admin = await User.create({ name: "Admin", email: "admin@test.invalid", password: "unused", role: "admin" });
  [officer, supervisor, head] = await User.create(["Officer", "Supervisor", "Head"].map((name) => ({ name, email: `${name.toLowerCase()}@test.invalid`,
    password: "unused", role: "officer", departmentCode: "DJB", departmentId: department._id, jurisdictionCodes: ["W1"] })));
  await Department.updateOne({ _id: department._id }, { supervisorId: supervisor._id, headOfficerId: head._id });
});

after(async () => {
  if (!uri) return;
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

integration("overdue complaints climb the full chain once per missed deadline, with history and notifications", async () => {
  const issue = await overdue();
  const first = await runEscalationCheck();
  assert.equal(first.escalated, 1);
  let stored = await Issue.findById(issue._id);
  assert.equal(stored.escalation.level, 1);
  assert.equal(String(stored.escalation.currentAuthority.userId), String(supervisor._id));
  assert.equal(stored.escalation.history.length, 1);
  const [event] = stored.escalation.history;
  assert.equal(event.previousAuthority.name, "Officer");
  assert.equal(event.currentAuthority.name, "Supervisor");
  assert.match(event.reason, /Resolution deadline .* passed while the complaint was in progress/);
  assert.ok(stored.escalation.dueAt > new Date(), "the supervisor receives a fresh response window");
  assert.equal(stored.timeline.at(-1).action, "escalation");
  const recipients = (await Notification.find({ issueId: issue._id })).map((n) => [String(n.recipientId), n.data.recipientRole]).sort();
  assert.deepEqual(recipients, [[String(citizen._id), "reporter"], [String(officer._id), "previous_authority"], [String(supervisor._id), "authority"]].sort());

  assert.equal((await runEscalationCheck()).escalated, 0, "a second run before the new deadline does nothing");

  for (const [days, expectedLevel, expectedName] of [[3, 2, "Head"], [6, 3, "Municipal administration"]]) {
    assert.equal((await runEscalationCheck({ now: new Date(Date.now() + days * DAY) })).escalated, 1);
    stored = await Issue.findById(issue._id);
    assert.equal(stored.escalation.level, expectedLevel);
    assert.equal(stored.escalation.currentAuthority.name, expectedName);
  }
  assert.equal((await runEscalationCheck({ now: new Date(Date.now() + 30 * DAY) })).escalated, 0, "nothing escalates beyond the administrator");
  stored = await Issue.findById(issue._id);
  assert.deepEqual(stored.escalation.history.map((entry) => [entry.fromLevel, entry.toLevel]), [[0, 1], [1, 2], [2, 3]]);
  assert.equal(await Notification.countDocuments({ recipientId: admin._id, issueId: issue._id }), 1, "all administrators are notified when none is configured");
});

integration("concurrent workers cannot escalate the same complaint twice", async () => {
  const issue = await overdue();
  const policy = await getPolicy();
  const copies = await Promise.all(Array.from({ length: 5 }, () => Issue.findById(issue._id)));
  const results = await Promise.all(copies.map((copy) => escalateIssue(copy, policy)));
  assert.equal(results.filter(Boolean).length, 1);
  const stored = await Issue.findById(issue._id);
  assert.equal(stored.escalation.level, 1);
  assert.equal(stored.escalation.history.length, 1);
  assert.equal(stored.timeline.filter((entry) => entry.action === "escalation").length, 1);
  assert.equal(await Notification.countDocuments({ issueId: issue._id }), 3);
});

integration("a complaint resolved after it was read is not escalated", async () => {
  const issue = await overdue();
  const snapshot = await Issue.findById(issue._id);
  await Issue.updateOne({ _id: issue._id }, { status: "resolved" });
  assert.equal(await escalateIssue(snapshot, await getPolicy()), null);
  assert.equal((await Issue.findById(issue._id)).escalation.level, 0);
});

integration("resolved, rejected and awaiting-verification complaints are excluded; reopened ones are not", async () => {
  const excluded = await Promise.all(["resolved", "rejected", "awaiting_verification"].map((status) => overdue({ status })));
  const reopened = await overdue({ status: "reopened" });
  const result = await runEscalationCheck();
  assert.equal(result.escalated, 1);
  for (const issue of excluded) assert.equal((await Issue.findById(issue._id)).escalation.level, 0);
  assert.equal((await Issue.findById(reopened._id)).escalation.level, 1);
});

integration("unconfigured supervisors are skipped and recorded; a disabled policy escalates nothing", async () => {
  await Department.updateOne({ _id: department._id }, { supervisorId: null });
  const issue = await overdue();
  await EscalationPolicy.create({ key: "default", enabled: false });
  assert.equal((await runEscalationCheck()).escalated, 0);
  await EscalationPolicy.updateOne({ key: "default" }, { enabled: true });
  assert.equal((await runEscalationCheck()).escalated, 1);
  const stored = await Issue.findById(issue._id);
  assert.equal(stored.escalation.levelKey, "department_head");
  assert.deepEqual(stored.escalation.history[0].skippedLevels.map((entry) => entry.key), ["department_supervisor"]);
  assert.match(stored.escalation.history[0].reason, /Department supervisor skipped/);
});

integration("legacy complaints receive deadlines from their submission time", async () => {
  const createdAt = new Date(Date.now() - 30 * DAY);
  const legacy = await Issue.collection.insertOne({ title: "Old", description: "d", category: "roads", status: "assigned",
    location: { address: "a", area: "a", city: "c" }, timeline: [], createdAt, updatedAt: createdAt });
  const closed = await Issue.collection.insertOne({ title: "Closed", description: "d", category: "roads", status: "resolved",
    location: { address: "a", area: "a", city: "c" }, timeline: [], createdAt, updatedAt: createdAt });
  const result = await runEscalationCheck();
  assert.equal(result.initialized, 1);
  const stored = await Issue.findById(legacy.insertedId);
  assert.equal(stored.escalation.startedAt.getTime(), createdAt.getTime());
  assert.equal(stored.escalation.history[0].missedDueAt.getTime(), createdAt.getTime() + DEFAULT_DEADLINE_HOURS.roads.medium * HOUR_MS);
  assert.equal(stored.escalation.level, 3, "no department or officer: escalates straight to the administrator");
  assert.deepEqual(stored.escalation.history[0].skippedLevels.map((entry) => entry.reason), ["no_department_assigned", "no_department_assigned"]);
  assert.equal((await Issue.findById(closed.insertedId)).escalation, undefined);
});

integration("administrators configure deadlines, levels and department authorities through the API", async () => {
  assert.equal((await request("/escalations/policy", officer)).status, 403);
  const fetched = await request("/escalations/policy", admin);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.data.policy.deadlines.water.medium, DEFAULT_DEADLINE_HOURS.water.medium);
  assert.equal(fetched.body.data.departments.find((entry) => entry.code === "DJB").supervisorId, String(supervisor._id));

  assert.equal((await request("/escalations/policy", admin, "PUT", { deadlines: { water: { medium: 0 } } })).status, 400);
  assert.equal((await request("/escalations/policy", admin, "PUT", { municipalAdministratorId: String(officer._id) })).status, 400);
  const saved = await request("/escalations/policy", admin, "PUT", { deadlines: { water: { medium: 6 } }, municipalAdministratorId: String(admin._id),
    levels: [{ key: "department_head", enabled: false }] });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.policy.deadlines.water.medium, 6);
  assert.equal(saved.body.data.policy.levels[2].enabled, false);

  const otherDepartmentOfficer = await User.create({ name: "Roads", email: "roads@test.invalid", password: "x", role: "officer", departmentCode: "PWD" });
  assert.equal((await request("/escalations/departments/DJB", admin, "PUT", { supervisorId: String(otherDepartmentOfficer._id) })).status, 400);
  const preset = await request("/escalations/departments/PWD", admin, "PUT", { headOfficerId: String(otherDepartmentOfficer._id) });
  assert.equal(preset.status, 200, "preset departments are registered on first configuration");
  assert.equal((await Department.findOne({ code: "PWD" })).headOfficerId.toString(), String(otherDepartmentOfficer._id));
  assert.equal((await request("/escalations/departments/CBI", admin, "PUT", { headOfficerId: null })).status, 404);
});

integration("priority changes recompute the officer deadline and the dashboard lists overdue complaints", async () => {
  const issue = await overdue({ priority: "medium" });
  const changed = await request(`/issues/${issue._id}/priority`, admin, "PATCH", { priority: "low", remarks: "Minor leak" });
  assert.equal(changed.status, 200);
  const stored = await Issue.findById(issue._id);
  assert.equal(stored.priority, "low");
  assert.equal(stored.escalation.dueAt.getTime(), stored.escalation.startedAt.getTime() + DEFAULT_DEADLINE_HOURS.water.low * HOUR_MS);
  assert.equal(stored.timeline.at(-1).action, "priority_change");
  assert.equal((await request(`/issues/${issue._id}/priority`, admin, "PATCH", { priority: "urgent" })).status, 400);
  assert.equal((await request(`/issues/${issue._id}/priority`, officer, "PATCH", { priority: "high" })).status, 403);

  await request(`/issues/${issue._id}/priority`, admin, "PATCH", { priority: "critical" });
  const overview = await request("/escalations/overview", admin);
  assert.equal(overview.status, 200);
  assert.equal(overview.body.data.summary.overdue, 1);
  assert.equal(overview.body.data.overdue[0].priority, "critical");
  assert.equal(overview.body.data.levels[0].overdue, 1);

  const run = await request("/escalations/run", admin, "POST");
  assert.equal(run.body.data.result.escalated, 1);
  assert.equal((await Issue.findById(issue._id)).escalation.history[0].trigger, "manual_run");
  const recent = await request("/escalations/overview", admin);
  assert.equal(recent.body.data.recent[0].toLevel, 1);
  assert.equal(recent.body.data.summary.escalated, 1);
});

integration("escalated authorities see and manage the complaint; citizens see a redacted history", async () => {
  const issue = await overdue();
  await runEscalationCheck();
  const queue = await request("/issues?assignedTo=me", supervisor);
  assert.deepEqual(queue.body.data.issues.map((entry) => entry.id), [String(issue._id)]);
  assert.equal(queue.body.data.issues[0].escalation.currentAuthority.name, "Supervisor");
  assert.equal((await request(`/issues/${issue._id}/status`, supervisor, "PATCH", { status: "awaiting_verification", remarks: "Fixed" })).status, 200);
  assert.equal((await request(`/issues/${issue._id}/status`, head, "PATCH", { status: "in_progress" })).status, 403);
  const publicView = await request(`/issues/${issue._id}`, citizen);
  assert.equal(publicView.body.data.issue.escalation.currentAuthority.name, undefined);
  assert.equal(publicView.body.data.issue.escalation.history[0].currentAuthority.label, "Department supervisor");
});

integration("new submissions receive a deadline from the category and default priority", async () => {
  await EscalationPolicy.create({ key: "default", deadlines: [{ category: "water", priority: "medium", hours: 5 }] });
  const created = await request("/issues", citizen, "POST", { title: "Water pipeline leaking", description: "The water main pipeline is leaking",
    location: { address: "Test street" }, priority: "critical" });
  assert.equal(created.status, 201);
  const stored = await Issue.findById(created.body.data.issue.id);
  assert.equal(stored.priority, "medium", "citizens cannot choose their own priority");
  assert.equal(stored.escalation.deadlineHours, 5);
  assert.equal(stored.escalation.dueAt.getTime() - stored.escalation.startedAt.getTime(), 5 * HOUR_MS);
  assert.ok(created.body.data.issue.escalation.dueAt);
});

integration("users list and mark only their own notifications", async () => {
  await overdue();
  await runEscalationCheck();
  const list = await request("/notifications", supervisor);
  assert.equal(list.body.data.unreadCount, 1);
  const [notification] = list.body.data.notifications;
  assert.match(notification.message, /escalated to you as department supervisor/);
  assert.equal((await request(`/notifications/${notification.id}/read`, citizen, "PATCH")).status, 404);
  assert.equal((await request(`/notifications/${notification.id}/read`, supervisor, "PATCH")).status, 200);
  assert.equal((await request("/notifications", supervisor)).body.data.unreadCount, 0);
  assert.equal((await request("/notifications/read-all", citizen, "PATCH")).body.data.updated, 1);
});

integration("the cron endpoint requires the configured secret", async () => {
  const previous = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    assert.equal((await request("/escalations/cron")).status, 503);
    process.env.CRON_SECRET = "test-secret";
    assert.equal((await request("/escalations/cron", null, "GET", undefined, { Authorization: "Bearer wrong" })).status, 401);
    await overdue();
    const run = await request("/escalations/cron", null, "GET", undefined, { Authorization: "Bearer test-secret" });
    assert.equal(run.status, 200);
    assert.equal(run.body.data.result.escalated, 1);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
