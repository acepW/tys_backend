const jwt = require("jsonwebtoken");
const userService = require("../services/user.service");
const positionMenuService = require("../services/position/positionMenu.service");
const org = require("../services/orgHierarchy");
const { userDataFromEmployee, loginEmailOf } = require("../services/userEmployee");
const { successResponse, errorResponse } = require("../utils/response");

// Cookie config
const COOKIE_NAME = "token";
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "None",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

/**
 * Generate JWT token
 * @param {Object} payload
 * @returns {String} JWT token
 */
const generateToken = (payload) => {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });
};

// The employee's placement checked as a user's (position required; department and
// division unless the position is global); errors say they come from the employee.
async function placementOfEmployee(data) {
  try {
    return await org.assertUserPlacement(data);
  } catch (error) {
    error.message = `Employee placement: ${error.message}`;
    throw error;
  }
}

class UserController {
  // ─────────────────────────────────────────────
  // AUTH
  // ─────────────────────────────────────────────

  /**
   * Login — POST /auth/login
   */
  async login(req, res) {
    try {
      const { email, password, is_double_database } = req.body;
      const isDoubleDatabase = is_double_database !== false;

      if (!email || !password) {
        return errorResponse(res, "Email and password are required", 400);
      }

      // Find user by email (with password field)
      const user = await userService.findByEmail(email, isDoubleDatabase);
      if (!user) {
        return errorResponse(res, "Invalid email or password", 401);
      }

      if (!user.is_active) {
        return errorResponse(res, "Your account is inactive", 403);
      }

      // Verify password
      const isMatch = await userService.comparePassword(
        password,
        user.password
      );
      if (!isMatch) {
        return errorResponse(res, "Invalid email or password", 401);
      }

      // Generate token
      // role is no longer used (2026-12-01). The placement here is refreshed from
      // the database on every request by authenticate (U6).
      const token = generateToken({
        id: user.id,
        email: user.email,
        id_division: user.id_division,
        id_department: user.id_department,
        id_position: user.id_position,
      });

      // Set cookie
      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

      // Return user without password
      const { password: _pw, ...userWithoutPassword } = user.toJSON
        ? user.toJSON()
        : user;

      const userWithAccess = await userService.attachMenuAccess(
        user,
        isDoubleDatabase
      );
      return successResponse(res, { user: userWithAccess }, "Login successful");
    } catch (error) {
      console.log(error);
      return errorResponse(res, error.message);
    }
  }

  /**
   * Logout — POST /auth/logout
   */
  async logout(req, res) {
    try {
      res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: true,
        sameSite: "None",
      });

      return successResponse(res, null, "Logout successful");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Get current authenticated user — GET /auth/me
   * Requires auth middleware to attach req.user
   */
  async getMe(req, res) {
    try {
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      const user = await userService.getByIdWithRelations(
        req.user.id,
        isDoubleDatabase
      );

      if (!user) {
        return errorResponse(res, "User not found", 404);
      }

      const userWithAccess = await userService.attachMenuAccess(
        user,
        isDoubleDatabase
      );
      return successResponse(
        res,
        userWithAccess,
        "User retrieved successfully"
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  // ─────────────────────────────────────────────
  // CRUD
  // ─────────────────────────────────────────────

  /**
   * Get all users — GET /users
   */
  async getAll(req, res) {
    try {
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      const users = await userService.getAllWithRelations(
        { where: { is_active: true } },
        isDoubleDatabase
      );

      return successResponse(res, users, "Users retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Get active users — GET /users/active
   */
  async getActive(req, res) {
    try {
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      const users = await userService.getActiveUsers(isDoubleDatabase);

      return successResponse(res, users, "Active users retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Get user by ID — GET /users/:id
   */
  async getById(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      const user = await userService.getByIdWithRelations(id, isDoubleDatabase);

      if (!user) {
        return errorResponse(res, "User not found", 404);
      }

      const userWithAccess = await userService.attachMenuAccess(
        user,
        isDoubleDatabase
      );
      return successResponse(
        res,
        userWithAccess,
        "User retrieved successfully"
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Create new user — POST /users
   * Since 2026-12-01 a user is made from an employee (docs/user-employee-link.md):
   * the body is only { id_employee, password }. Name, login email (office email,
   * else personal email), company and placement come from the employee. role,
   * name, email and placement sent in the body are ignored.
   */
  async create(req, res) {
    try {
      const { is_double_database, id_employee, password } = req.body || {};
      const isDoubleDatabase = is_double_database !== false;

      if (id_employee == null || id_employee === "")
        return errorResponse(res, "id_employee is required", 400);
      if (!password) return errorResponse(res, "Password is required", 400);
      if (password.length < 6) {
        return errorResponse(
          res,
          "Password must be at least 6 characters",
          400
        );
      }

      const employee = await userService.findEmployeeForUser(id_employee);
      if (await userService.findUserOfEmployee(employee.id))
        return errorResponse(res, "This employee already has a user", 409);
      const email = loginEmailOf(employee);
      if (!email)
        return errorResponse(res, "The employee has no office or personal email; fill it in the employee first", 400);

      // The employee's placement must fit a user: a position, and a department
      // and division unless the position is global (Direktur, ...).
      const fromEmployee = userDataFromEmployee(employee);
      const placement = await placementOfEmployee(fromEmployee);

      const emailExists = await userService.checkEmailExists(
        email,
        null,
        isDoubleDatabase
      );
      if (emailExists) {
        return errorResponse(res, `Email ${email} is already used by another user`, 400);
      }

      const data = {
        ...fromEmployee,
        ...placement,
        id_employee: employee.id,
        email,
        password,
        is_active: true,
      };

      const user = await userService.createUser(data, isDoubleDatabase);

      return successResponse(res, user, "User created successfully", 201);
    } catch (error) {
      return errorResponse(res, error.message, error.statusCode || 500);
    }
  }

  /**
   * Update user — PUT /users/:id
   * A user linked to an employee takes its name, company and placement from the
   * employee: those fields are ignored here (U4); the password, login email and
   * is_active can still change. A user not linked yet is edited as before, and
   * id_employee links it to an employee, copying the employee's data. role is no
   * longer accepted (2026-12-01).
   */
  async update(req, res) {
    try {
      const { id } = req.params;
      const {
        is_double_database,
        id_division,
        id_department,
        id_position,
        id_employee,
        email,
        name,
        password,
        is_active,
      } = req.body || {};
      const isDoubleDatabase = is_double_database !== false;

      // Check if user exists
      const existing = await userService.findById(id, {}, isDoubleDatabase);
      if (!existing) {
        return errorResponse(res, "User not found", 404);
      }

      const data = {};
      const linkTo = id_employee == null || id_employee === "" ? null : Number(id_employee);
      if (existing.id_employee) {
        if (linkTo != null && linkTo !== Number(existing.id_employee))
          return errorResponse(res, "The user is already linked to another employee", 409);
      } else if (linkTo != null) {
        // Linking a user made before 2026-12-01: it takes the employee's data.
        const employee = await userService.findEmployeeForUser(linkTo);
        if (await userService.findUserOfEmployee(employee.id, id))
          return errorResponse(res, "This employee already has a user", 409);
        const fromEmployee = userDataFromEmployee(employee);
        Object.assign(data, fromEmployee, await placementOfEmployee(fromEmployee), { id_employee: employee.id });
      } else {
        // Not linked: department, division and position must fit together once one
        // of them changes; clearing the position, or the department/division of a
        // non-global position, is rejected.
        if (org.changesPlacement(req.body, existing))
          await org.assertUserPlacement(org.mergePlacement(req.body, existing), existing);

        // Sent ids are stored as numbers, an empty value as null.
        for (const [field, value] of Object.entries({ id_division, id_department, id_position }))
          if (value !== undefined) data[field] = org.toId(value, field, { optional: true });
        if (name !== undefined) data.name = name;
      }
      if (is_active !== undefined) data.is_active = is_active;

      if (email !== undefined) {
        const emailExists = await userService.checkEmailExists(
          email,
          id,
          isDoubleDatabase
        );
        if (emailExists) {
          return errorResponse(res, "Email already exists", 400);
        }
        data.email = email;
      }

      if (password !== undefined) {
        if (password.length < 6) {
          return errorResponse(
            res,
            "Password must be at least 6 characters",
            400
          );
        }
        data.password = password; // will be hashed in updateUser
      }

      const user = await userService.updateUser(id, data, isDoubleDatabase);

      return successResponse(res, user, "User updated successfully");
    } catch (error) {
      return errorResponse(res, error.message, error.statusCode || 500);
    }
  }

  /**
   * Delete user — DELETE /users/:id
   */
  async delete(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      // Prevent self-deletion
      if (req.user && String(req.user.id) === String(id)) {
        return errorResponse(res, "You cannot delete your own account", 400);
      }

      const existing = await userService.findById(id, {}, isDoubleDatabase);
      if (!existing) {
        return errorResponse(res, "User not found", 404);
      }

      await userService.update(id, { is_active: false }, isDoubleDatabase);

      return successResponse(res, null, "User deleted successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Change own password — PATCH /auth/change-password
   * Requires auth middleware
   */
  async changePassword(req, res) {
    try {
      const { current_password, new_password, is_double_database } = req.body;
      const isDoubleDatabase = is_double_database !== false;

      if (!current_password || !new_password) {
        return errorResponse(
          res,
          "Current password and new password are required",
          400
        );
      }

      if (new_password.length < 6) {
        return errorResponse(
          res,
          "New password must be at least 6 characters",
          400
        );
      }

      // Fetch user with password
      const user = await userService.findById(
        req.user.id,
        {},
        isDoubleDatabase
      );
      if (!user) {
        return errorResponse(res, "User not found", 404);
      }

      const isMatch = await userService.comparePassword(
        current_password,
        user.password
      );
      if (!isMatch) {
        return errorResponse(res, "Current password is incorrect", 400);
      }

      await userService.updateUser(
        req.user.id,
        { password: new_password },
        isDoubleDatabase
      );

      return successResponse(res, null, "Password changed successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }
}

module.exports = new UserController();
