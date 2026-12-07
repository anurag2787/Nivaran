const { sendError } = require("../utils/response");

const errorHandler = (err, req, res, next) => {
  // Body-parser errors can contain private request bodies; never log them here.
  if (req.path.startsWith("/api/v1/corruption")) {
    res.set("Cache-Control", "no-store");
    return sendError(res, "Unable to process the private request.", [], err.status || 500);
  }
  console.error("Unhandled error:", err);
  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal Server Error";
  return sendError(res, message, err.errors || [err.message], statusCode);
};

module.exports = errorHandler;
