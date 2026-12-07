const { test, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { CorruptionReport, DisclosureRequest } = require("../src/models/CorruptionReport");
const User = require("../src/models/User");
const { requireVerifiedAuth } = require("../src/middleware/authMiddleware");
const { rateLimit, requireInvestigator } = require("../src/middleware/corruptionMiddleware");
const security = require("../src/services/corruptionSecurity");
const controller = require("../src/controllers/corruptionController");

const originalKey = process.env.CORRUPTION_IDENTITY_KEY;
const originalSecret = process.env.JWT_SECRET;
afterEach(() => {
  mock.restoreAll();
  if (originalKey === undefined) delete process.env.CORRUPTION_IDENTITY_KEY;
  else process.env.CORRUPTION_IDENTITY_KEY = originalKey;
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

const citizen = { id: "citizen-id", name: "Private Citizen", email: "private@example.invalid", phone: "12345", role: "citizen" };
const officer = { id: "officer-id", role: "officer", departmentCode: "CBI", isActive: true };
const caseId = `COR-${"A".repeat(24)}`;
const validBody = { title: "Bribery allegation", description: "A bribe was requested for a public service.", category: "Bribery", accusedDepartment: "Example office", location: "Example location" };
const file = { originalname: "Private Citizen.png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]) };
const query = (value) => ({ select: async () => value });
function response() {
  return { statusCode: 200, headers: {}, status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; }, set(key, value) { if (typeof key === "object") Object.assign(this.headers, key); else this.headers[key] = value; return this; },
    send(value) { this.body = value; return this; } };
}

test("AES-GCM uses random IVs, authenticates the case and fails on tampering or a wrong key", () => {
  process.env.CORRUPTION_IDENTITY_KEY = "ab".repeat(32);
  const encrypted = security.encryptIdentity(citizen, caseId);
  assert.notEqual(encrypted, security.encryptIdentity(citizen, caseId));
  assert.ok(!encrypted.includes(citizen.email));
  assert.deepEqual(security.decryptIdentity(encrypted, caseId), { id: citizen.id, name: citizen.name, email: citizen.email, phone: citizen.phone });
  assert.throws(() => security.decryptIdentity(encrypted, `${caseId}wrong`));
  const pieces = encrypted.split(".");
  const bytes = Buffer.from(pieces[2], "base64");
  bytes[0] ^= 1;
  pieces[2] = bytes.toString("base64");
  assert.throws(() => security.decryptIdentity(pieces.join("."), caseId));
  process.env.CORRUPTION_IDENTITY_KEY = "cd".repeat(32);
  assert.throws(() => security.decryptIdentity(encrypted, caseId));
});

test("encrypted mode fails safely without a valid key", () => {
  for (const key of ["", "too-short", "z".repeat(64)]) {
    process.env.CORRUPTION_IDENTITY_KEY = key;
    assert.throws(() => security.encryptIdentity(citizen, caseId), { statusCode: 503 });
  }
});

test("anonymous submission ignores forged account fields and stores only a token hash", async () => {
  let saved;
  mock.method(CorruptionReport, "create", async (data) => {
    saved = new CorruptionReport(data);
    await saved.validate();
    return saved;
  });
  const res = response();
  await controller.createReport({ user: citizen, body: { ...validBody, reporterId: citizen.id, reporter: citizen, encryptedIdentity: "forged" }, file }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(saved.identityPreference, "anonymous");
  assert.equal(saved.encryptedIdentity, undefined);
  const serialized = JSON.stringify(saved.toObject());
  for (const value of [citizen.id, citizen.name, citizen.email, file.originalname]) assert.ok(!serialized.includes(value));
  assert.equal(saved.trackingTokenHash, security.hash(res.body.data.trackingToken));
  assert.notEqual(saved.trackingTokenHash, res.body.data.trackingToken);
  assert.equal(saved.audit[0].actorId, undefined);
  assert.equal(saved.departmentCode, "CBI");
  assert.equal(res.body.data.report.evidence, undefined);
  assert.equal(res.body.data.report.trackingTokenHash, undefined);
  assert.match(res.body.data.caseId, /^COR-[A-F0-9]{24}$/);
});

test("court-authorized submission encrypts only the authenticated account identity", async () => {
  process.env.CORRUPTION_IDENTITY_KEY = "ab".repeat(32);
  let saved;
  mock.method(CorruptionReport, "create", async (data) => { saved = new CorruptionReport(data); await saved.validate(); return saved; });
  const res = response();
  await controller.createReport({ user: citizen, body: { ...validBody, identityPreference: "court_authorized", reporter: { name: "Forged" } } }, res);
  assert.equal(security.decryptIdentity(saved.encryptedIdentity, saved.caseId).name, citizen.name);
  assert.equal(res.body.data.report.encryptedIdentity, undefined);
  const investigatorView = security.presentReport(saved, true);
  for (const field of ["encryptedIdentity", "trackingTokenHash", "reporterId", "reporter"]) assert.equal(investigatorView[field], undefined);
  assert.equal(CorruptionReport.schema.path("encryptedIdentity").options.select, false);
  assert.equal(CorruptionReport.schema.path("trackingTokenHash").options.select, false);
});

test("anonymous schema rejects an identity and court-authorized schema requires encryption", async () => {
  await assert.rejects(new CorruptionReport({ ...validBody, caseId, trackingTokenHash: "hash", encryptedIdentity: "identity" }).validate());
  await assert.rejects(new CorruptionReport({ ...validBody, caseId, trackingTokenHash: "hash", identityPreference: "court_authorized" }).validate());
});

test("private evidence uses SHA-256 and generic names; downloads reject altered bytes", async () => {
  const evidence = security.privateDocument(file, { imagesOnly: true });
  assert.equal(evidence.name, "document.png");
  assert.equal(evidence.sha256, security.hash(file.buffer));
  assert.throws(() => security.privateDocument({ buffer: Buffer.from("not a document") }));
  assert.throws(() => security.privateDocument({ buffer: Buffer.alloc(0) }));
  mock.method(CorruptionReport, "findOne", () => query({ evidence }));
  const res = response();
  await controller.downloadEvidence({ params: { caseId } }, res);
  assert.deepEqual(res.body, file.buffer);
  assert.equal(res.headers["X-Content-SHA256"], evidence.sha256);
  evidence.data = Buffer.from("changed");
  await assert.rejects(controller.downloadEvidence({ params: { caseId } }, response()), { statusCode: 409 });
});

test("citizen evidence accepts supported images and rejects PDFs even with a forged image MIME type", () => {
  const pdf = { buffer: Buffer.from("%PDF-1.4\nCourt order"), mimetype: "image/png" };
  assert.throws(() => security.privateDocument(pdf, { imagesOnly: true }), { statusCode: 400 });
  assert.equal(security.privateDocument(pdf).mimeType, "application/pdf");
  for (const [buffer, mimeType] of [
    [file.buffer, "image/png"],
    [Buffer.from([255, 216, 255, 224, 1, 2, 3]), "image/jpeg"],
    [Buffer.from("RIFF0000WEBPtest"), "image/webp"],
  ]) assert.equal(security.privateDocument({ buffer }, { imagesOnly: true }).mimeType, mimeType);
});

test("tracking needs both private credentials and excludes investigation details", async () => {
  const token = "ab".repeat(32);
  const report = new CorruptionReport({ ...validBody, caseId, trackingTokenHash: security.hash(token) });
  mock.method(CorruptionReport, "findOne", () => query(report));
  await assert.rejects(controller.trackReport({ body: { caseId, trackingToken: "cd".repeat(32) } }, response()), { statusCode: 404 });
  await assert.rejects(controller.trackReport({ body: { caseId, trackingToken: { $ne: "" } } }, response()));
  const res = response();
  await controller.trackReport({ body: { caseId, trackingToken: token } }, res);
  for (const field of ["trackingTokenHash", "encryptedIdentity", "description", "evidence", "audit"]) assert.equal(res.body.data.report[field], undefined);
});

test("lifecycle permits one step or a same-status remark, and rejects skips/reversals", () => {
  assert.ok(security.validTransition("submitted", "under_investigation"));
  assert.ok(security.validTransition("under_investigation", "under_investigation"));
  assert.ok(security.validTransition("evidence_review", "closed"));
  assert.ok(!security.validTransition("submitted", "closed"));
  assert.ok(!security.validTransition("under_investigation", "submitted"));
  assert.ok(!security.validTransition("unknown", "submitted"));
});

test("only an active approved requesting investigator can access an eligible identity", () => {
  const report = { caseId, identityPreference: "court_authorized" };
  const request = { caseId, requestingOfficerId: officer.id, status: "approved" };
  assert.ok(security.canAccessIdentity(officer, report, request));
  for (const user of [{ ...officer, id: "other" }, { ...officer, role: "admin" }, { ...officer, role: "citizen" }, { ...officer, departmentCode: "PWD" }, { ...officer, isActive: false }]) assert.ok(!security.canAccessIdentity(user, report, request));
  for (const status of ["pending", "rejected"]) assert.ok(!security.canAccessIdentity(officer, report, { ...request, status }));
  assert.ok(!security.canAccessIdentity(officer, { ...report, identityPreference: "anonymous" }, request));
});

test("anonymous reports reject disclosure requests before creating any request", async () => {
  mock.method(CorruptionReport, "findOne", async () => ({ caseId, identityPreference: "anonymous" }));
  const create = mock.method(DisclosureRequest, "create", async () => { throw new Error("Should not save"); });
  await assert.rejects(controller.requestDisclosure({ user: officer, params: { caseId }, body: { reason: "Reason for disclosure" }, file }, response()), { statusCode: 403 });
  assert.equal(create.mock.callCount(), 0);
});

test("identity access must be audited successfully before returning any personal information", async () => {
  process.env.CORRUPTION_IDENTITY_KEY = "ab".repeat(32);
  const report = { caseId, identityPreference: "court_authorized", encryptedIdentity: security.encryptIdentity(citizen, caseId) };
  mock.method(CorruptionReport, "findOne", () => query(report));
  mock.method(DisclosureRequest, "findById", async () => ({ _id: "123456789012345678901234", caseId, requestingOfficerId: officer.id, status: "approved" }));
  const audit = mock.method(DisclosureRequest, "updateOne", async (filter, update) => {
    assert.equal(update.$push.audit.action, "identity_accessed");
    assert.equal(update.$push.audit.actorId, officer.id);
    return { matchedCount: 1 };
  });
  const req = { user: officer, params: { requestId: "123456789012345678901234" } };
  const res = response();
  await controller.accessIdentity(req, res);
  assert.equal(res.body.data.identity.email, citizen.email);
  assert.equal(audit.mock.callCount(), 1);
  audit.mock.mockImplementation(async () => ({ matchedCount: 0 }));
  const denied = response();
  await assert.rejects(controller.accessIdentity(req, denied), { statusCode: 409 });
  assert.equal(denied.body, undefined);
});

test("sensitive authentication rejects legacy mock tokens and uses current database roles", async () => {
  process.env.JWT_SECRET = "corruption-test-secret";
  const rejected = response();
  await requireVerifiedAuth({ headers: { authorization: "Bearer mock-jwt-token-nivaran-phase1" } }, rejected, () => assert.fail("Mock token accepted"));
  assert.equal(rejected.statusCode, 401);
  const token = jwt.sign({ id: "123456789012345678901234", role: "officer", departmentCode: "CBI" }, process.env.JWT_SECRET);
  mock.method(User, "findById", () => ({ select: async () => ({ _id: "123456789012345678901234", toObject: () => ({ role: "officer", departmentCode: "PWD", isActive: true }) }) }));
  const req = { headers: { authorization: `Bearer ${token}` } };
  let authenticated = false;
  await requireVerifiedAuth(req, response(), () => { authenticated = true; });
  assert.ok(authenticated);
  const forbidden = response();
  requireInvestigator(req, forbidden, () => assert.fail("Stale CBI appointment accepted"));
  assert.equal(forbidden.statusCode, 403);
});

test("rate limiting rejects excess attempts and provides a retry delay", () => {
  const limit = rateLimit({ max: 2 });
  const req = { ip: "127.0.0.1" };
  let allowed = 0;
  limit(req, response(), () => allowed++);
  limit(req, response(), () => allowed++);
  const res = response();
  limit(req, res, () => allowed++);
  assert.equal(allowed, 2);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers["Retry-After"]) > 0);
});
