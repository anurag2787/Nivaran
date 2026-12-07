const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");
const Issue = require("../src/models/Issue");
const User = require("../src/models/User");
const Department = require("../src/models/Department");
const { routeIssue } = require("../src/services/routing");
const issueRoutes = require("../src/routes/issueRoutes");
const authRoutes = require("../src/routes/authRoutes");
const errorHandler = require("../src/middleware/errorHandler");

// Never load backend/.env or use the application's database. Every run creates
// its own database and removes only that database on the explicit test server.
const uri = process.env.MONGODB_TEST_URL;
const integration = (name, fn) => test(name, { skip: !uri }, fn);
let server, baseUrl, citizen, officers, department, admin;
const boundary = { type: "Polygon", coordinates: [[[80, 26], [81, 26], [81, 27], [80, 27], [80, 26]]] };
const payload = (extra = {}) => ({ title: "Water leaking from broken pipeline", description: "The pipeline is leaking drinking water continuously", category: "water", location: { address: "Test street", area: "Test area", city: "Test city", coordinates: { lat: 26.5, lng: 80.5 } }, ...extra });
const token = (user) => jwt.sign({ id: String(user._id), role: user.role }, process.env.JWT_SECRET || "nivaran_jwt_secret_phase1_key_2026");
const request = async (path, user, method = "GET", body) => {
  const response = await fetch(`${baseUrl}${path}`, { method, headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${token(user)}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, body: await response.json() };
};
const stored = async (extra = {}) => Issue.create({ ...payload(extra), reporterId: String(citizen._id), routing: { state: "pending", method: "hybrid" }, timeline: [{ status: "submitted" }] });

before(async () => {
  if (!uri) return;
  await mongoose.connect(uri, { dbName: `nivaran_routing_test_${randomUUID().replaceAll("-", "")}`, serverSelectionTimeoutMS: 5000 });
  await Promise.all([Issue.init(), User.init(), Department.init()]);
  const app = express();
  app.use(express.json());
  app.use("/issues", issueRoutes);
  app.use("/auth", authRoutes);
  app.use(errorHandler);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  if (!uri) return;
  await Promise.all([Issue.deleteMany({}), User.deleteMany({}), Department.deleteMany({})]);
  department = await Department.create({ code: "DJB", name: "Water & Sewage", categoriesHandled: ["water"], jurisdictions: [{ code: "W1", name: "Test ward", boundary }] });
  await Department.create({ code: "PWD", name: "Roads", categoriesHandled: ["roads"], jurisdictions: [{ code: "W1", name: "Test ward", boundary }] });
  citizen = await User.create({ name: "Citizen", email: "citizen@test.invalid", password: "unused" });
  admin = await User.create({ name: "Admin", email: "admin@test.invalid", password: "unused", role: "admin" });
  officers = await User.create([1, 2].map((number) => ({ name: `Officer ${number}`, email: `officer${number}@test.invalid`, password: "unused", role: "officer", departmentCode: "DJB", departmentId: department._id, jurisdictionCodes: ["W1"] })));
});

after(async () => {
  if (!uri) return;
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

integration("submission persists, routes, audits and hides internal explanations from citizens", async () => {
  const result = await request("/issues", citizen, "POST", payload({ reporterId: "forged", category: undefined }));
  assert.equal(result.status, 201);
  assert.deepEqual(result.body.data.issue.routing, { state: "assigned" });
  const issue = await Issue.findById(result.body.data.issue.id);
  assert.equal(issue.reporterId, String(citizen._id));
  assert.equal(issue.category, "water");
  assert.equal(issue.status, "assigned");
  assert.equal(issue.assignedDepartment.code, "DJB");
  assert.equal(issue.routing.jurisdiction.code, "W1");
  assert.equal(issue.timeline.length, 2);
  assert.ok(issue.routing.matchedKeywords.length);
  const publicResult = await request(`/issues/${issue._id}`);
  assert.equal(publicResult.body.data.issue.timeline[1].routing, undefined);
  const adminResult = await request(`/issues/${issue._id}`, admin);
  assert.ok(adminResult.body.data.issue.routing.confidence);
});

integration("new complaints infer their category even when an older client supplies a different category", async () => {
  const result = await request("/issues", citizen, "POST", payload({ category: "roads" }));
  assert.equal(result.status, 201);
  const issue = await Issue.findById(result.body.data.issue.id);
  assert.equal(issue.category, "water");
  assert.equal(issue.assignedDepartment.code, "DJB");
  assert.ok(issue.routing.scores.every((score) => !score.categoryAgreement));
});

integration("invalid and missing coordinates preserve the complaint for review", async () => {
  for (const coordinates of [undefined, { lat: 999, lng: 80 }, { lat: "bad", lng: 80 }]) {
    const result = await request("/issues", citizen, "POST", payload({ location: { address: "Test", coordinates } }));
    assert.equal(result.status, 201);
    const issue = await Issue.findById(result.body.data.issue.id);
    assert.equal(issue.routing.state, "manual_review");
    assert.equal(issue.category, "water");
    assert.equal(issue.routing.reviewReason, coordinates ? "invalid_coordinates" : "missing_coordinates");
    assert.equal(issue.assignedOfficer, null);
  }
});

integration("missing, overlapping and out-of-area jurisdictions require review", async () => {
  department.jurisdictions = [];
  await department.save();
  assert.equal((await routeIssue((await stored())._id)).routing.reviewReason, "missing_jurisdiction_data");
  department.jurisdictions = [{ code: "W1", name: "One", boundary }, { code: "W2", name: "Two", boundary }];
  await department.save();
  assert.equal((await routeIssue((await stored())._id)).routing.reviewReason, "overlapping_jurisdictions");
  department.jurisdictions = [{ code: "W1", name: "One", boundary }];
  await department.save();
  assert.equal((await routeIssue((await stored({ location: { address: "Outside", area: "Outside", city: "Outside", coordinates: { lat: 0, lng: 0 } } }))._id)).routing.reviewReason, "outside_department_jurisdiction");
});

integration("inactive, unauthorized and out-of-jurisdiction officers are excluded", async () => {
  await User.updateOne({ _id: officers[0]._id }, { isActive: false });
  await User.updateOne({ _id: officers[1]._id }, { jurisdictionCodes: ["W2"] });
  await User.create({ name: "Citizen with forged department", email: "fake@test.invalid", password: "unused", departmentCode: "DJB", jurisdictionCodes: ["W1"] });
  const issue = await routeIssue((await stored())._id);
  assert.equal(issue.routing.reviewReason, "no_eligible_officer");
  assert.equal(issue.assignedOfficerId, null);
});

integration("concurrent submissions balance workloads and repeated routing is idempotent", async () => {
  const issues = await Promise.all(Array.from({ length: 8 }, () => stored()));
  const results = await Promise.all(issues.map((issue) => routeIssue(issue._id)));
  assert.ok(results.every((issue) => issue.routing.state === "assigned"));
  const counts = await Promise.all(officers.map((officer) => Issue.countDocuments({ assignedOfficerId: officer._id })));
  assert.deepEqual(counts, [4, 4]);
  await Promise.all([routeIssue(issues[0]._id), routeIssue(issues[0]._id)]);
  assert.equal((await Issue.findById(issues[0]._id)).timeline.length, 2);
  const duplicate = await stored();
  await Promise.all([routeIssue(duplicate._id), routeIssue(duplicate._id)]);
  assert.equal((await Issue.findById(duplicate._id)).timeline.length, 2);
});

integration("workload counts legacy IDs and ignores closed complaints", async () => {
  await Issue.create({ ...payload(), status: "in_progress", assignedOfficer: { id: String(officers[0]._id) } });
  await Issue.create({ ...payload(), status: "resolved", assignedOfficerId: officers[1]._id });
  const result = await routeIssue((await stored())._id);
  assert.equal(String(result.assignedOfficerId), String(officers[1]._id));
});

integration("manual overrides and department transfers update real assignments and audit history", async () => {
  const issue = await routeIssue((await stored())._id);
  const override = await request(`/issues/${issue._id}/assign`, admin, "PATCH", { departmentCode: "DJB", officerId: String(officers[1]._id), remarks: "Supervisor correction" });
  assert.equal(override.status, 200);
  assert.equal(override.body.data.issue.assignedOfficer.id, String(officers[1]._id));
  assert.equal(override.body.data.issue.routing.method, "manual_override");
  const invalid = await request(`/issues/${issue._id}/assign`, admin, "PATCH", { departmentCode: "PWD", officerId: String(officers[1]._id), remarks: "Wrong department officer" });
  assert.equal(invalid.status, 400);
  const transfer = await request(`/issues/${issue._id}/assign`, officers[1], "PATCH", { departmentCode: "PWD", remarks: "Road repairs required" });
  assert.equal(transfer.status, 200);
  const updated = await Issue.findById(issue._id);
  assert.equal(updated.routing.method, "department_transfer");
  assert.equal(updated.routing.reviewReason, "no_eligible_officer");
  assert.equal(updated.assignedOfficerId, null);
  assert.equal(updated.timeline.length, 4);
});

integration("roles, current availability, personal queues and profile jurisdiction locks are enforced", async () => {
  const issue = await routeIssue((await stored())._id);
  const owner = officers.find((officer) => String(officer._id) === String(issue.assignedOfficerId));
  const other = officers.find((officer) => String(officer._id) !== String(issue.assignedOfficerId));
  assert.equal((await request(`/issues/${issue._id}/status`, null, "PATCH", { status: "resolved" })).status, 401);
  assert.equal((await request(`/issues/${issue._id}/status`, other, "PATCH", { status: "resolved" })).status, 403);
  assert.equal((await request("/auth/assign-officer", citizen, "POST", { email: citizen.email })).status, 403);
  assert.equal((await request("/issues?assignedTo=me", other)).body.data.count, 0);
  assert.equal((await request("/issues?assignedTo=me", owner)).body.data.count, 1);
  await request("/auth/profile", owner, "PATCH", { departmentCode: "PWD", jurisdictionCodes: ["W2"], isActive: false });
  const unchanged = await User.findById(owner._id);
  assert.equal(unchanged.departmentCode, "DJB");
  assert.deepEqual([...unchanged.jurisdictionCodes], ["W1"]);
  await User.updateOne({ _id: owner._id }, { isActive: false });
  assert.equal((await request(`/issues/${issue._id}/status`, owner, "PATCH", { status: "resolved" })).status, 403);
});

integration("empty text is rejected and unknown text enters review without a fake department", async () => {
  assert.equal((await request("/issues", citizen, "POST", payload({ description: " " }))).status, 400);
  const result = await request("/issues", citizen, "POST", payload({ title: "Unknown anomaly", description: "Unusual phenomenon" }));
  assert.equal(result.status, 201);
  const issue = await Issue.findById(result.body.data.issue.id);
  assert.equal(issue.routing.reviewReason, "insufficient_keyword_evidence");
  assert.equal(issue.category, "other");
  assert.equal(issue.assignedDepartmentId, null);
});

integration("routing transaction failure preserves a durable complaint for administrative review", async (context) => {
  const issue = await stored();
  context.mock.method(mongoose.connection, "transaction", async () => { throw new Error("Test: transactions unavailable"); });
  const result = await routeIssue(issue._id);
  assert.equal(result.routing.state, "manual_review");
  assert.equal(result.routing.reviewReason, "routing_unavailable");
  assert.equal(await Issue.countDocuments({ _id: issue._id }), 1);
  assert.equal(result.timeline.length, 2);
});

integration("failed persistence returns an error instead of a temporary complaint success", async (context) => {
  context.mock.method(Issue.prototype, "save", async () => { throw new Error("Test: storage unavailable"); });
  const result = await request("/issues", citizen, "POST", payload());
  assert.equal(result.status, 503);
  assert.equal(result.body.success, false);
  assert.equal(await Issue.countDocuments({}), 0);
});

integration("legacy complaints retain department management without gaining routing metadata", async () => {
  const issue = await Issue.create({ ...payload(), assignedDepartment: { code: "DJB", name: "Water & Sewage" }, status: "assigned", timeline: [{ status: "assigned" }] });
  const result = await request(`/issues/${issue._id}/status`, officers[0], "PATCH", { status: "in_progress", remarks: "Legacy field inspection" });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.issue.status, "in_progress");
  assert.equal((await Issue.findById(issue._id)).routing, undefined);
});

integration("officer configuration validates coverage and honors current rather than stale JWT roles", async () => {
  const invalid = await request("/auth/assign-officer", admin, "POST", { id: String(officers[0]._id), departmentCode: "DJB", jurisdictionCodes: ["UNKNOWN"] });
  assert.equal(invalid.status, 400);
  const updated = await request("/auth/assign-officer", admin, "POST", { id: String(officers[0]._id), departmentCode: "DJB", jurisdictionCodes: ["W1"], isActive: false });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.officer.isActive, false);
  await User.updateOne({ _id: admin._id }, { role: "citizen" });
  assert.equal((await request("/auth/assign-officer", admin, "POST", { id: String(officers[1]._id), departmentCode: "PWD" })).status, 403);
});

integration("administrators can resolve missing-GPS reviews using a verified configured jurisdiction", async () => {
  const issue = await routeIssue((await stored({ location: { address: "Test", area: "Test", city: "Test" } }))._id);
  assert.equal(issue.routing.reviewReason, "missing_coordinates");
  const invalid = await request(`/issues/${issue._id}/assign`, admin, "PATCH", { departmentCode: "DJB", jurisdictionCode: "UNKNOWN", remarks: "Verified address" });
  assert.equal(invalid.status, 400);
  const result = await request(`/issues/${issue._id}/assign`, admin, "PATCH", { departmentCode: "DJB", jurisdictionCode: "W1", remarks: "Address verified against official ward records" });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.issue.routing.state, "assigned");
  assert.match(result.body.data.issue.routing.explanation, /manually verified jurisdiction W1/);
  assert.equal(result.body.data.issue.routing.reviewReason, undefined);
});

integration("routing administration requires valid stored credentials and preserves named demo logins", async () => {
  const bcrypt = require("bcryptjs");
  await User.updateOne({ _id: admin._id }, { password: await bcrypt.hash("test-admin-password", 4) });
  assert.equal((await request("/auth/login", null, "POST", { email: admin.email, password: "password123" })).status, 401);
  assert.equal((await request("/auth/login", null, "POST", { email: admin.email, password: "test-admin-password" })).status, 200);
  assert.equal((await request("/auth/login", null, "POST", { email: "unregistered.admin@test.invalid", password: "password123" })).status, 401);
  assert.equal((await request("/auth/login", null, "POST", { email: "admin@example.com", password: "password123" })).status, 200);
});

integration("department preview works with an empty department collection and writes no data", async () => {
  await Department.deleteMany({});
  for (const [text, code] of [
    ["Water leaking from broken pipeline", "DJB"], ["The road is broken and needs road repair", "PWD"],
    ["Garbage not collected and overflowing bins", "LMC"], ["Streetlight not working", "MVVNL"],
    ["School building needs classroom repairs", "EDU"], ["Illegal construction and encroachment", "CIVIC"],
  ]) {
    const preview = await request("/issues/preview-routing", citizen, "POST", payload({ title: text, description: text }));
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.department.code, code);
    assert.equal(preview.body.data.departments.length, 6);
    assert.equal(preview.body.data.confidence, undefined);
  }
  assert.equal(await Department.countDocuments({}), 0);
  assert.equal(await Issue.countDocuments({}), 0);
  assert.ok((await User.find({ role: "officer" })).every((officer) => !officer.lastAssignedAt));
});

integration("new installations retain the real category and registration department without fake ward assignments", async () => {
  await Department.deleteMany({});
  for (const [text, code, category] of [
    ["Water leaking from broken pipeline", "DJB", "water"],
    ["Broken road needs road repair", "PWD", "roads"],
    ["Garbage not collected from overflowing bins", "LMC", "sanitation"],
    ["Streetlight not working and power failure", "MVVNL", "electricity"],
  ]) {
    const result = await request("/issues", citizen, "POST", payload({ title: text, description: text, departmentCode: code, departmentConfirmed: true }));
    assert.equal(result.status, 201);
    const issue = await Issue.findById(result.body.data.issue.id);
    assert.equal(issue.category, category);
    assert.equal(issue.assignedDepartment.code, code);
    assert.ok(await Department.exists({ _id: issue.assignedDepartmentId, code }));
    assert.equal(issue.routing.reviewReason, "missing_jurisdiction_data");
    assert.equal(issue.assignedOfficerId, null);
  }
});

integration("citizens can change the suggested department before submission and the choice is audited", async () => {
  const roads = await Department.findOne({ code: "PWD" });
  const roadOfficer = await User.create({ name: "Road officer", email: "roads@test.invalid", password: "unused", role: "officer", departmentCode: "PWD", departmentId: roads._id, jurisdictionCodes: ["W1"] });
  const preview = await request("/issues/preview-routing", citizen, "POST", payload());
  assert.equal(preview.body.data.department.code, "DJB");
  const result = await request("/issues", citizen, "POST", payload({ departmentCode: "PWD", departmentConfirmed: true }));
  assert.equal(result.status, 201);
  const issue = await Issue.findById(result.body.data.issue.id);
  assert.equal(issue.category, "roads");
  assert.equal(issue.assignedDepartment.code, "PWD");
  assert.equal(String(issue.assignedOfficerId), String(roadOfficer._id));
  assert.equal(issue.routing.method, "citizen_override");
  assert.equal(issue.routing.detectedDepartmentCode, "DJB");
  assert.equal(issue.routing.requestedDepartmentCode, "PWD");
  assert.match(issue.timeline[0].remarks, /citizen selection/);
  assert.match(issue.timeline[1].routing.explanation, /Citizen selected/);
});

integration("invalid, inactive and unconfirmed citizen selections cannot save a complaint", async () => {
  for (const change of [
    { departmentCode: "PWD" }, { departmentCode: "PWD", departmentConfirmed: false },
    { departmentCode: "UNKNOWN", departmentConfirmed: true }, { departmentCode: "", departmentConfirmed: true },
    { departmentCode: { code: "PWD" }, departmentConfirmed: true },
  ]) assert.equal((await request("/issues", citizen, "POST", payload(change))).status, 400);
  await Department.updateOne({ code: "PWD" }, { isActive: false });
  const preview = await request("/issues/preview-routing", citizen, "POST", payload());
  assert.ok(preview.body.data.departments.every((entry) => entry.code !== "PWD"));
  assert.equal((await request("/issues", citizen, "POST", payload({ departmentCode: "PWD", departmentConfirmed: true }))).status, 400);
  assert.equal(await Issue.countDocuments({}), 0);
});

integration("uncertain previews permit an explicit department choice or administrative review", async () => {
  const ambiguous = payload({ title: "Pothole and pipeline", description: "Broken road and broken water main" });
  const preview = await request("/issues/preview-routing", citizen, "POST", ambiguous);
  assert.equal(preview.body.data.department, null);
  assert.equal(preview.body.data.requiresReview, true);
  const selected = await request("/issues", citizen, "POST", { ...ambiguous, departmentCode: "DJB", departmentConfirmed: true });
  assert.equal(selected.status, 201);
  assert.equal(selected.body.data.issue.category, "water");
  assert.equal(selected.body.data.issue.routing.state, "assigned");
  const reviewed = await request("/issues", citizen, "POST", payload({ departmentCode: null, departmentConfirmed: true }));
  assert.equal(reviewed.status, 201);
  const issue = await Issue.findById(reviewed.body.data.issue.id);
  assert.equal(issue.routing.reviewReason, "citizen_requested_review");
  assert.equal(issue.assignedOfficerId, null);
});

integration("registration category and citizen department choice survive a routing transaction failure", async (context) => {
  context.mock.method(mongoose.connection, "transaction", async () => { throw new Error("Test: assignment unavailable"); });
  const result = await request("/issues", citizen, "POST", payload({ departmentCode: "PWD", departmentConfirmed: true }));
  assert.equal(result.status, 201);
  const issue = await Issue.findById(result.body.data.issue.id);
  assert.equal(issue.category, "roads");
  assert.equal(issue.assignedDepartment.code, "PWD");
  assert.equal(issue.routing.method, "citizen_override");
  assert.equal(issue.routing.requestedDepartmentCode, "PWD");
  assert.equal(issue.routing.reviewReason, "routing_unavailable");
});
