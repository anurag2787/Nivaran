const jwt = require("jsonwebtoken");
const { sendError } = require("../utils/response");
const User = require("../models/User");
const mongoose = require("mongoose");

// Routing permissions must reflect current appointments, not a stale JWT role.
const currentIdentity = async (decoded) => {
  if (!mongoose.isValidObjectId(decoded.id)) {
    const user = require("../controllers/authController").getFallbackUser(decoded.id);
    return user && user.email === decoded.email && user.isActive !== false ? { ...user, id: user.id || user._id } : null;
  }
  const user = await User.findById(decoded.id).select("-password");
  if (!user || user.isActive === false) return null;
  return { ...user.toObject(), id: String(user._id) };
};

const requireAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(res, "Authentication required. Missing Bearer token.", [], 401);
    }

    const token = authHeader.split(" ")[1];
    const secret = process.env.JWT_SECRET || "nivaran_jwt_secret_phase1_key_2026";

    try {
      const decoded = jwt.verify(token, secret);
      req.user = await currentIdentity(decoded);
      if (!req.user) return sendError(res, "Account is inactive or unavailable", [], 403);
      return next();
    } catch {
      // In case of prototype testing with demo token
      if (!req.requireVerifiedJWT && (token === "mock-jwt-token-nivaran-phase1" || token.startsWith("mock-"))) {
        req.user = {
          id: "user-101",
          email: "aarav@example.com",
          role: "citizen",
          name: "Aarav Sharma",
        };
        return next();
      }
      return sendError(res, "Invalid or expired authentication token", [], 401);
    }
  } catch (error) {
    return sendError(res, "Authentication error", [error.message], 401);
  }
};

// Sensitive workflows reuse JWT/account checks but never accept the legacy mock bypass.
const requireVerifiedAuth = (req, res, next) => {
  if (!process.env.JWT_SECRET) return sendError(res, "Configure JWT_SECRET on the server before using corruption reporting", [], 503);
  req.requireVerifiedJWT = true;
  return requireAuth(req, res, next);
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        `Forbidden: Role '${req.user?.role || "anonymous"}' does not have access to this resource`,
        [],
        403
      );
    }
    next();
  };
};

const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const secret = process.env.JWT_SECRET || "nivaran_jwt_secret_phase1_key_2026";
      try {
        const decoded = jwt.verify(token, secret);
        req.user = await currentIdentity(decoded);
      } catch {
        if (token === "mock-jwt-token-nivaran-phase1" || token.startsWith("mock-")) {
          req.user = {
            id: "user-101",
            email: "citizen@example.com",
            role: "citizen",
            name: "Aarav Sharma",
          };
        }
      }
    }
    next();
  } catch {
    next();
  }
};

module.exports = {
  requireAuth,
  requireVerifiedAuth,
  requireRole,
  optionalAuth,
};
