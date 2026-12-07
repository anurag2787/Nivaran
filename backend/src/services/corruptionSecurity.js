const crypto = require("node:crypto");
const { DEPARTMENT_CODE, STATUSES } = require("../config/corruption");

const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

function encryptionKey() {
  const value = process.env.CORRUPTION_IDENTITY_KEY;
  if (!/^[a-f0-9]{64}$/i.test(value || "")) {
    throw fail("Identity encryption is unavailable. CORRUPTION_IDENTITY_KEY must contain exactly 64 hexadecimal characters (32 random bytes).", 503);
  }
  return Buffer.from(value, "hex");
}

function encryptIdentity(user, caseId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(caseId));
  const identity = { id: String(user.id), name: user.name, email: user.email, phone: user.phone || "" };
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(identity), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64")).join(".");
}

function decryptIdentity(encrypted, caseId) {
  const [iv, tag, ciphertext] = encrypted.split(".").map((part) => Buffer.from(part, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(Buffer.from(caseId));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8"));
}

const isInvestigator = (user) => user?.role === "officer" && user.departmentCode === DEPARTMENT_CODE && user.isActive !== false;
const canAccessIdentity = (user, report, request) => isInvestigator(user) &&
  report.identityPreference === "court_authorized" && request.status === "approved" &&
  request.caseId === report.caseId && request.requestingOfficerId === String(user.id);

function validTransition(from, to) {
  return STATUSES.includes(from) && (from === to || STATUSES.indexOf(to) === STATUSES.indexOf(from) + 1);
}

function privateDocument(file, { imagesOnly = false } = {}) {
  if (!file?.buffer?.length) throw fail("Choose a non-empty document.");
  const bytes = file.buffer;
  let mimeType, extension;
  if (bytes.subarray(0, 5).toString() === "%PDF-") [mimeType, extension] = ["application/pdf", "pdf"];
  else if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) [mimeType, extension] = ["image/png", "png"];
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) [mimeType, extension] = ["image/jpeg", "jpg"];
  else if (bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") [mimeType, extension] = ["image/webp", "webp"];
  else throw fail(imagesOnly ? "Evidence must be a JPG, PNG or WebP image." : "Only PDF, PNG, JPEG and WebP documents are supported.");
  if (imagesOnly && !mimeType.startsWith("image/")) throw fail("Evidence must be a JPG, PNG or WebP image.");
  // Do not preserve original filenames, which can contain a citizen's name.
  return { name: `document.${extension}`, mimeType, size: bytes.length, sha256: hash(bytes), data: bytes };
}

const documentMetadata = (doc) => doc ? { name: doc.name, mimeType: doc.mimeType, size: doc.size, sha256: doc.sha256 } : undefined;

// Explicit allowlists also protect responses when a private field was selected internally.
function presentReport(report, staff = false) {
  const result = {
    caseId: report.caseId, title: report.title, status: report.status,
    departmentCode: report.departmentCode, identityPreference: report.identityPreference,
    progress: report.progress.map((event) => ({ status: event.status, remarks: event.remarks, timestamp: event.timestamp })),
    createdAt: report.createdAt, updatedAt: report.updatedAt,
  };
  if (staff) Object.assign(result, {
    description: report.description, category: report.category, accusedDepartment: report.accusedDepartment,
    location: report.location, evidence: documentMetadata(report.evidence), audit: report.audit,
  });
  return result;
}

function presentDisclosure(request) {
  return {
    id: String(request._id), caseId: request.caseId, requestingOfficerId: request.requestingOfficerId,
    reason: request.reason, courtOrder: documentMetadata(request.courtOrder), status: request.status,
    decisionRemarks: request.decisionRemarks, decidedBy: request.decidedBy, decidedAt: request.decidedAt,
    createdAt: request.createdAt, audit: request.audit,
  };
}

module.exports = { hash, fail, encryptIdentity, decryptIdentity, isInvestigator, canAccessIdentity,
  validTransition, privateDocument, presentReport, presentDisclosure };
