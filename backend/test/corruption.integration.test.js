const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");

// Never load the application's .env or connect to its database.
const uri = process.env.MONGODB_TEST_URL;
process.env.JWT_SECRET ||= "corruption-integration-test-secret";
process.env.CORRUPTION_IDENTITY_KEY = "ab".repeat(32);
const { CorruptionReport, DisclosureRequest } = require("../src/models/CorruptionReport");
const User = require("../src/models/User");
const Department = require("../src/models/Department");
const Issue = require("../src/models/Issue");
const corruptionRoutes = require("../src/routes/corruptionRoutes");
const authRoutes = require("../src/routes/authRoutes");
const issueRoutes = require("../src/routes/issueRoutes");
const { getRoutingCatalog } = require("../src/services/routing/catalog");
const integration = (name, fn) => test(name, { skip: !uri }, fn);
let server, baseUrl, citizen, investigator, otherInvestigator, municipalOfficer, admin;
const pdf = Buffer.from("%PDF-1.4\nDemonstration document");
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const payload = { title: "Public service bribery", description: "An unofficial payment was demanded for a municipal service.", category: "Bribery", accusedDepartment: "Example department", location: "Example office" };
const token = (user) => jwt.sign({ id: String(user._id), role: user.role, email: user.email }, process.env.JWT_SECRET);
async function request(path, user, method = "GET", body) {
  const multipart = body instanceof FormData;
  const response = await fetch(`${baseUrl}${path}`, { method, headers: {
    ...(multipart ? {} : { "Content-Type": "application/json" }),
    ...(user ? { Authorization: `Bearer ${token(user)}` } : {}),
  }, ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers,
    body: response.headers.get("content-type")?.includes("application/json") ? await response.json() : Buffer.from(await response.arrayBuffer()) };
}
function form(fields, documentField) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  if (documentField) body.set(documentField,
    new Blob([documentField === "evidence" ? png : pdf], { type: documentField === "evidence" ? "image/png" : "application/pdf" }),
    documentField === "evidence" ? "private-person-name.png" : "court-order.pdf");
  return body;
}
async function submit(preference = "anonymous") {
  const result = await request("/corruption", citizen, "POST", form({ ...payload, identityPreference: preference }, "evidence"));
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body.data;
}
async function disclose(caseId, user = investigator) {
  return request(`/corruption/${caseId}/disclosures`, user, "POST", form({ reason: "Identity is needed to investigate the allegation." }, "courtOrder"));
}

before(async () => {
  if (!uri) return;
  await mongoose.connect(uri, { dbName: `nivaran_corruption_test_${randomUUID().replaceAll("-", "")}`, serverSelectionTimeoutMS: 5000 });
  await Promise.all([CorruptionReport.init(), DisclosureRequest.init(), User.init(), Department.init(), Issue.init()]);
  const app = express();
  app.use(express.json());
  app.use("/corruption", corruptionRoutes);
  app.use("/auth", authRoutes);
  app.use("/issues", issueRoutes);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  if (!uri) return;
  await Promise.all([CorruptionReport.deleteMany({}), DisclosureRequest.deleteMany({}), User.deleteMany({}), Department.deleteMany({}), Issue.deleteMany({})]);
  [citizen, investigator, otherInvestigator, municipalOfficer, admin] = await User.create([
    { name: "Private citizen", email: "private@test.invalid", role: "citizen" },
    { name: "Investigator", email: "investigator@test.invalid", role: "officer", departmentCode: "CBI" },
    { name: "Other Investigator", email: "other@test.invalid", role: "officer", departmentCode: "CBI" },
    { name: "Municipal Officer", email: "municipal@test.invalid", role: "officer", departmentCode: "PWD" },
    { name: "Administrator", email: "admin@test.invalid", role: "admin" },
  ].map((user) => ({ ...user, password: "unused-integration-test-password" })));
});

after(async () => {
  if (!uri) return;
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

integration("authenticated anonymous reports persist privately, track by token and reject disclosure", async () => {
  assert.equal((await request("/corruption", null, "POST", payload)).status, 401);
  assert.equal((await request("/corruption", municipalOfficer, "POST", payload)).status, 403);
  const receipt = await submit();
  const raw = await CorruptionReport.collection.findOne({ caseId: receipt.caseId });
  assert.equal(raw.encryptedIdentity, undefined);
  assert.equal(raw.reporterId, undefined);
  assert.ok(!JSON.stringify(raw).includes(citizen.email));
  assert.ok(!JSON.stringify(raw).includes(String(citizen._id)));
  assert.equal(raw.evidence.name, "document.png");
  assert.notEqual(raw.trackingTokenHash, receipt.trackingToken);
  assert.equal(await Issue.countDocuments(), 0);
  const publicFeed = await request("/issues");
  assert.ok(!JSON.stringify(publicFeed.body).includes(receipt.caseId));
  assert.equal((await request(`/corruption/${receipt.caseId}`, municipalOfficer)).status, 403);
  assert.equal((await request(`/corruption/${receipt.caseId}`, admin)).status, 403);
  const tracked = await request("/corruption/track", null, "POST", { caseId: receipt.caseId, trackingToken: receipt.trackingToken });
  assert.equal(tracked.status, 200);
  assert.equal(tracked.headers.get("cache-control"), "no-store");
  assert.equal(tracked.body.data.report.status, "submitted");
  assert.equal(tracked.body.data.report.description, undefined);
  assert.equal((await request("/corruption/track", null, "POST", { caseId: receipt.caseId, trackingToken: "0".repeat(64) })).status, 404);
  assert.equal((await disclose(receipt.caseId)).status, 403);
  assert.equal(await DisclosureRequest.countDocuments(), 0);
});

integration("investigators follow the lifecycle, save remarks and download hash-verified private evidence", async () => {
  const receipt = await submit();
  const path = `/corruption/${receipt.caseId}`;
  assert.equal((await request(path, investigator, "PATCH", { status: "closed", remarks: "Skipped steps" })).status, 400);
  for (const status of ["under_investigation", "evidence_review", "closed"]) {
    const update = await request(path, investigator, "PATCH", { status, remarks: `Public progress: ${status}` });
    assert.equal(update.status, 200, JSON.stringify(update.body));
  }
  assert.equal((await request(path, investigator, "PATCH", { status: "closed", remarks: "Further change" })).status, 400);
  const detail = await request(path, investigator);
  assert.equal(detail.body.data.report.progress.length, 4);
  assert.equal(detail.body.data.report.encryptedIdentity, undefined);
  assert.equal(detail.body.data.report.evidence.data, undefined);
  const evidence = await request(`${path}/evidence`, investigator);
  assert.equal(evidence.status, 200);
  assert.deepEqual(evidence.body, png);
  assert.ok(evidence.headers.get("x-content-sha256"));
  assert.equal((await request(`${path}/evidence`, municipalOfficer)).status, 403);
  await CorruptionReport.updateOne({ caseId: receipt.caseId }, { $set: { "evidence.data": Buffer.from("tampered") } });
  assert.equal((await request(`${path}/evidence`, investigator)).status, 409);
});

integration("citizen report uploads reject PDF evidence at the API boundary", async () => {
  const body = form(payload);
  body.set("evidence", new Blob([pdf], { type: "image/png" }), "pretend-image.png");
  const result = await request("/corruption", citizen, "POST", body);
  assert.equal(result.status, 400);
  assert.match(result.body.message, /image/);
  assert.equal(await CorruptionReport.countDocuments(), 0);
});

integration("court-authorized disclosure requires documents and approval; only its requester can decrypt", async () => {
  const receipt = await submit("court_authorized");
  const normal = await CorruptionReport.findOne({ caseId: receipt.caseId });
  assert.equal(normal.encryptedIdentity, undefined);
  assert.equal(normal.evidence.data, undefined);
  const raw = await CorruptionReport.collection.findOne({ caseId: receipt.caseId });
  assert.ok(raw.encryptedIdentity);
  assert.ok(!JSON.stringify(raw).includes(citizen.email));
  const withoutFile = await request(`/corruption/${receipt.caseId}/disclosures`, investigator, "POST", { reason: "Reason requiring identity" });
  assert.equal(withoutFile.status, 400);
  const requested = await disclose(receipt.caseId);
  assert.equal(requested.status, 201);
  const disclosure = requested.body.data.disclosure;
  assert.equal(disclosure.courtOrder.data, undefined);
  assert.equal((await disclose(receipt.caseId)).status, 409);
  const path = `/corruption/disclosures/${disclosure.id}`;
  assert.equal((await request(`${path}/identity`, investigator, "POST")).status, 403);
  assert.equal((await request(path, investigator, "PATCH", { status: "approved", remarks: "Not admin" })).status, 403);
  assert.equal((await request(`${path}/court-order`, otherInvestigator)).status, 403);
  assert.equal((await request(`${path}/court-order`, admin)).status, 200);
  const approved = await request(path, admin, "PATCH", { status: "approved", remarks: "Demonstration court order reviewed; simulated approval." });
  assert.equal(approved.status, 200);
  assert.equal((await request(`${path}/identity`, admin, "POST")).status, 403);
  assert.equal((await request(`${path}/identity`, otherInvestigator, "POST")).status, 403);
  const identity = await request(`${path}/identity`, investigator, "POST");
  assert.equal(identity.status, 200);
  assert.equal(identity.body.data.identity.email, citizen.email);
  const audit = await DisclosureRequest.findById(disclosure.id);
  assert.deepEqual(audit.audit.map((event) => event.action), ["disclosure_requested", "disclosure_approved", "identity_accessed"]);
  assert.equal((await request(path, admin, "PATCH", { status: "rejected", remarks: "Second decision" })).status, 409);
  await User.updateOne({ _id: investigator._id }, { $set: { departmentCode: "PWD" } });
  assert.equal((await request(`${path}/identity`, investigator, "POST")).status, 403);
});

integration("rejected requests never reveal identity and inactive officers lose access", async () => {
  const receipt = await submit("court_authorized");
  const requested = await disclose(receipt.caseId);
  const path = `/corruption/disclosures/${requested.body.data.disclosure.id}`;
  assert.equal((await request(path, admin, "PATCH", { status: "rejected", remarks: "Court order is insufficient for the simulated workflow." })).status, 200);
  assert.equal((await request(`${path}/identity`, investigator, "POST")).status, 403);
  const audit = await DisclosureRequest.findById(requested.body.data.disclosure.id);
  assert.equal(audit.audit.at(-1).action, "disclosure_rejected");
  await User.updateOne({ _id: investigator._id }, { $set: { isActive: false } });
  assert.equal((await request("/corruption", investigator)).status, 403);
});

integration("existing admin appointments create CBI officers without changing grievance routing", async () => {
  const appointed = await request("/auth/assign-officer", admin, "POST", { id: String(municipalOfficer._id), departmentCode: "CBI" });
  assert.equal(appointed.status, 200, JSON.stringify(appointed.body));
  assert.equal(appointed.body.data.officer.departmentCode, "CBI");
  assert.equal(appointed.body.data.officer.departmentName, "Crime Branch Investigation");
  assert.ok(appointed.body.data.officer.departmentId);
  assert.deepEqual(appointed.body.data.officer.jurisdictionCodes, []);
  assert.equal((await request("/corruption", municipalOfficer)).status, 200);
  assert.ok((await Department.findOne({ code: "CBI" })).isActive);
  assert.ok(!(await getRoutingCatalog()).some((department) => department.code === "CBI"));
});
