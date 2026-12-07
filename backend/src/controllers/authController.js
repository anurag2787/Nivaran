const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Department = require("../models/Department");
const mongoose = require("mongoose");
const { sendSuccess, sendError } = require("../utils/response");
const { DEPARTMENT_CODE, DEPARTMENT_NAME } = require("../config/corruption");

const JWT_SECRET = process.env.JWT_SECRET || "nivaran_jwt_secret_phase1_key_2026";

// Demo in-memory fallback user store
let inMemoryUsers = [
  {
    id: "user-101",
    _id: "user-101",
    name: "Aarav Sharma",
    email: "citizen@example.com",
    role: "citizen",
    phone: "+91 98765 43210",
    avatarUrl: "",
    passwordHash: "",
  },
  {
    id: "user-102",
    _id: "user-102",
    name: "Er. Rajesh Verma",
    email: "officer@example.com",
    role: "officer",
    phone: "+91 98111 22334",
    departmentName: "Public Works Department (PWD)",
    departmentCode: "PWD",
    avatarUrl: "",
    passwordHash: "",
  },
  {
    id: "user-104",
    _id: "user-104",
    name: "Smt. Vandana Singh",
    email: "water.officer@example.com",
    role: "officer",
    phone: "+91 98222 33445",
    departmentName: "Jal Sansthan (Water & Sewage)",
    departmentCode: "DJB",
    avatarUrl: "",
    passwordHash: "",
  },
  {
    id: "user-105",
    _id: "user-105",
    name: "Er. Alok Tripathi",
    email: "power.officer@example.com",
    role: "officer",
    phone: "+91 98333 44556",
    departmentName: "Madhyanchal Vidyut Vitran (MVVNL)",
    departmentCode: "MVVNL",
    avatarUrl: "",
    passwordHash: "",
  },
  {
    id: "user-106",
    _id: "user-106",
    name: "Dr. Pradeep Mishra",
    email: "sanitation.officer@example.com",
    role: "officer",
    phone: "+91 98444 55667",
    departmentName: "Nagar Nigam (Sanitation & Waste)",
    departmentCode: "LMC",
    avatarUrl: "",
    passwordHash: "",
  },
  {
    id: "user-103",
    _id: "user-103",
    name: "Dr. K. S. Rao",
    email: "admin@example.com",
    role: "admin",
    phone: "+91 99000 11223",
    avatarUrl: "",
    passwordHash: "",
  },
];

const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id ? user._id.toString() : user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
};

const register = async (req, res, next) => {
  try {
    const { name, email, password, phone = "" } = req.body;
    if (!name || !email || !password) {
      return sendError(res, "Name, email, and password are required", [], 400);
    }

    if (password.length < 6) {
      return sendError(res, "Password must be at least 6 characters long", [], 400);
    }

    // Role is strictly citizen for public registration (Workstream A requirement)
    const role = "citizen";
    const hashedPassword = await bcrypt.hash(password, 10);

    let user;
    try {
      const existing = await User.findOne({ email: email.toLowerCase() });
      if (existing) {
        return sendError(res, "An account with this email already exists", [], 409);
      }
      user = await User.create({
        name,
        email: email.toLowerCase(),
        password: hashedPassword,
        role,
        phone,
      });
    } catch {
      // Fallback in-memory
      const existing = inMemoryUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (existing) {
        return sendError(res, "An account with this email already exists", [], 409);
      }
      user = {
        id: `user-${Date.now()}`,
        _id: `user-${Date.now()}`,
        name,
        email: email.toLowerCase(),
        role,
        phone,
        passwordHash: hashedPassword,
      };
      inMemoryUsers.push(user);
    }

    const token = generateToken(user);
    const userPayload = {
      id: user._id || user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
    };

    return sendSuccess(
      res,
      "Account registered successfully",
      { user: userPayload, token },
      201
    );
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return sendError(res, "Email and password are required", [], 400);
    }

    const cleanEmail = email.toLowerCase().trim();
    let user;
    let passwordMatches = false;

    try {
      user = await User.findOne({ email: cleanEmail });
      if (user && user.password) {
        passwordMatches = await bcrypt.compare(password, user.password);
      }
    } catch {
      // DB offline / fallback
    }

    if (!user) {
      user = inMemoryUsers.find((u) => u.email.toLowerCase() === cleanEmail);
      if (user) {
        if (user.passwordHash) {
          passwordMatches = await bcrypt.compare(password, user.passwordHash);
        } else {
          passwordMatches = ["password123", "demo123", "officer123"].includes(password); // Existing named demo accounts only
        }
      }
    }

    if (!user || !passwordMatches) {
      return sendError(res, "Invalid email or password", [], 401);
    }

    // Ensure citizen@example.com always has citizen role
    if (cleanEmail === "citizen@example.com" && user.role !== "citizen") {
      user.role = "citizen";
    }

    const token = generateToken(user);
    const userPayload = {
      id: user._id || user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone || "",
      departmentId: user.departmentId || null,
      departmentName: user.departmentName || (user.role === "officer" ? "Public Works Department (PWD)" : ""),
      departmentCode: user.departmentCode || (user.role === "officer" ? "PWD" : ""),
    };

    return sendSuccess(res, "Login successful", { user: userPayload, token });
  } catch (error) {
    next(error);
  }
};

const getMe = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    let user;
    try {
      if (userId) {
        user = await User.findById(userId).select("-password");
      }
    } catch {}

    if (!user) {
      user = inMemoryUsers.find((u) => u.id === userId || u._id === userId) || req.user;
    }

    return sendSuccess(res, "User profile fetched", { user: publicUser(user) });
  } catch (error) {
    next(error);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const { name, phone, avatarUrl } = req.body;

    let updated;
    try {
      if (userId) {
        updated = await User.findByIdAndUpdate(
          userId,
          {
            ...(name && { name }),
            ...(phone && { phone }),
            ...(avatarUrl && { avatarUrl }),
          },
          { new: true }
        ).select("-password");
      }
    } catch {}

    if (!updated) {
      const found = inMemoryUsers.find((u) => u.id === userId || u._id === userId);
      if (found) {
        if (name) found.name = name;
        if (phone) found.phone = phone;
        if (avatarUrl) found.avatarUrl = avatarUrl;
        updated = found;
      }
    }

    return sendSuccess(res, "Profile updated successfully", { user: updated || req.user });
  } catch (error) {
    next(error);
  }
};

const publicUser = (user) => {
  const { password, passwordHash, ...result } = user.toObject ? user.toObject() : user;
  return { ...result, id: String(result._id || result.id) };
};

const getOfficers = async (req, res, next) => {
  try {
    let officers = [];
    try {
      officers = await User.find({ role: "officer" }).select("-password");
    } catch {}

    if (!officers || officers.length === 0) {
      officers = inMemoryUsers.filter((u) => u.role === "officer");
    }

    return sendSuccess(res, "Officers list fetched", { officers: officers.map(publicUser) });
  } catch (error) {
    next(error);
  }
};

const assignOfficerDepartment = async (req, res, next) => {
  try {
    const { id, email, name, phone, departmentName, departmentCode, role = "officer", isActive, jurisdictionCodes } = req.body;
    if ((!email && !id) || !["citizen", "officer", "admin"].includes(role)) {
      return sendError(res, "Valid email or ID and role are required", [], 400);
    }
    if (isActive !== undefined && typeof isActive !== "boolean") return sendError(res, "isActive must be a boolean", [], 400);
    if (jurisdictionCodes !== undefined && (!Array.isArray(jurisdictionCodes) || jurisdictionCodes.some((code) => typeof code !== "string" || !code.trim()))) {
      return sendError(res, "jurisdictionCodes must be an array of non-empty codes", [], 400);
    }
    const cleanEmail = typeof email === "string" ? email.toLowerCase().trim() : "";
    let user = id && mongoose.isValidObjectId(id) ? await User.findById(id) : null;
    if (!user && cleanEmail) user = await User.findOne({ email: cleanEmail });
    if (!user && !cleanEmail) return sendError(res, "User not found", [], 404);
    const code = String(departmentCode ?? user?.departmentCode ?? "PWD").trim().toUpperCase();
    const department = code === DEPARTMENT_CODE
      ? await Department.findOneAndUpdate({ code }, {
        $setOnInsert: { name: DEPARTMENT_NAME, categoriesHandled: [], isActive: true },
      }, { upsert: true, returnDocument: "after", runValidators: true })
      : await Department.findOne({ code, isActive: { $ne: false } });
    if (code === DEPARTMENT_CODE && department.isActive === false) return sendError(res, "Crime Branch Investigation department is inactive", [], 400);
    const changedDepartment = user && user.departmentCode !== code;
    const codes = jurisdictionCodes === undefined ? (changedDepartment ? [] : user?.jurisdictionCodes || []) : [...new Set(jurisdictionCodes.map((value) => value.trim()))];
    if (codes.length && (!department || codes.some((value) => !department.jurisdictions.some((jurisdiction) => jurisdiction.code === value)))) {
      return sendError(res, "Jurisdiction codes must belong to the configured department", [], 400);
    }
    if (!user) {
      user = new User({ email: cleanEmail, name: name || cleanEmail.split("@")[0], password: await bcrypt.hash("officer123", 10) });
    }
    user.role = role;
    if (cleanEmail) user.email = cleanEmail;
    if (name !== undefined) user.name = name;
    if (phone !== undefined) user.phone = phone;
    user.departmentCode = code;
    user.departmentName = departmentName ?? department?.name ?? user.departmentName;
    user.departmentId = department?._id || null;
    user.jurisdictionCodes = codes;
    if (isActive !== undefined) user.isActive = isActive;
    await user.save();
    return sendSuccess(res, `Officer ${user.name} details updated successfully`, { officer: publicUser(user) });
  } catch (error) {
    if (error.name === "ValidationError" || error.code === 11000) return sendError(res, "Invalid or duplicate officer details", [], 400);
    next(error);
  }
};

const getAllUsers = async (req, res, next) => {
  try {
    let users = [];
    try {
      users = await User.find().select("-password");
    } catch {}

    if (!users || users.length === 0) {
      users = inMemoryUsers;
    }

    return sendSuccess(res, "All users fetched", { users: users.map(publicUser) });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  getOfficers,
  assignOfficerDepartment,
  getAllUsers,
  getFallbackUser: (id) => inMemoryUsers.find((user) => user.id === id || user._id === id),
};
