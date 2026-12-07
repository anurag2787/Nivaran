const multer = require("multer");
const { hash, isInvestigator } = require("../services/corruptionSecurity");
const { sendError } = require("../utils/response");

function rateLimit({ max, windowMs = 15 * 60 * 1000 }) {
  const buckets = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, value] of buckets) if (value.resetAt <= now) buckets.delete(key);
    const key = hash(String(req.user?.id || req.ip || "unknown"));
    const bucket = buckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (bucket.count >= max || (!buckets.has(key) && buckets.size >= 10000)) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return sendError(res, "Too many requests. Please try again later.", [], 429);
    }
    bucket.count += 1;
    buckets.set(key, bucket);
    next();
  };
}

const requireInvestigator = (req, res, next) => isInvestigator(req.user)
  ? next() : sendError(res, "Crime Branch Investigation officer access required", [], 403);

function privateUpload(field) {
  const upload = multer({ storage: multer.memoryStorage(), limits: {
    fileSize: 5 * 1024 * 1024, files: 1, fields: 8, fieldSize: 16000, parts: 9,
  } }).single(field);
  return (req, res, next) => upload(req, res, (error) => {
    if (error) return sendError(res, field === "evidence"
      ? "Upload one JPG, PNG or WebP image, maximum 5 MB, with valid form fields."
      : "Upload one PDF, PNG or JPEG court order document, maximum 5 MB, with valid form fields.", [], 400);
    next();
  });
}

module.exports = { rateLimit, requireInvestigator, privateUpload };
