const jwt = require("jsonwebtoken");
const { errorResponse } = require("../utils/response");
const { models } = require("../models");

// User fields read again on every request (docs/user-employee-link.md, U6).
const freshUserFields = ["id", "email", "is_active", "id_company", "id_department", "id_division", "id_position", "id_employee"];

/**
 * Middleware to verify JWT from cookie
 * Attaches the decoded user payload to req.user. Since 2026-12-01 the placement
 * and active flag are read again from the database, so a change made through the
 * employee applies at once, and a deactivated user is refused (401) without
 * waiting for the token to expire.
 */
const authenticate = async (req, res, next) => {
  const token = req.cookies?.token;

  if (!token) {
    return errorResponse(res, "Unauthorized — no token provided", 401);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return errorResponse(res, "Token expired, please login again", 401);
    }
    return errorResponse(res, "Invalid token", 401);
  }

  let user;
  try {
    user = await models.db1.User.findByPk(decoded.id, { attributes: freshUserFields });
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
  if (!user) return errorResponse(res, "User not found, please login again", 401);
  if (!user.is_active) return errorResponse(res, "Your account is inactive", 401);
  const fresh = Object.fromEntries(freshUserFields.map((field) => [field, user[field] ?? null]));
  req.user = { ...decoded, ...fresh };
  next();
};

/**
 * Middleware to restrict access by role
 * Usage: authorize("admin") or authorize("admin", "manager")
 * Deprecated since 2026-12-01: roles are no longer used (access follows the
 * position) and no route uses this middleware.
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, "Unauthorized", 401);
    }

    if (!roles.includes(req.user.role)) {
      return errorResponse(
        res,
        "Forbidden — you do not have permission to access this resource",
        403
      );
    }

    next();
  };
};

module.exports = { authenticate, authorize };
