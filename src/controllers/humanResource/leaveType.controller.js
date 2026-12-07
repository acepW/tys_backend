const leaveTypeService = require("../../services/humanResource/leaveType.service");
const { successResponse, errorResponse } = require("../../utils/response");

// null or 0 means "no months/days part"; both empty means the type is not fixed.
const optionalCount = (value, field) => {
  if (value === undefined) return { value: undefined };
  if (value === null || value === "" || Number(value) === 0) return { value: null };
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 1000)
    return { error: `${field} must be a whole number from 0 to 1000` };
  return { value: number };
};

const optionalBoolean = (value, field) => {
  if (value === undefined) return { value: undefined };
  if (typeof value !== "boolean") return { error: `${field} must be true or false` };
  return { value };
};

/**
 * Validates the fields sent; `current` is the stored row on update, so the
 * months/holidays rule is checked on the combined result.
 */
function readBody(body, current = null) {
  const data = {};
  if (!current || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { error: "name is required" };
    if (name.length > 100) return { error: "name must not exceed 100 characters" };
    data.name = name;
  }
  for (const field of ["fixed_months", "fixed_days"]) {
    const { value, error } = optionalCount(body[field], field);
    if (error) return { error };
    if (value !== undefined) data[field] = value;
  }
  for (const field of ["count_holidays", "is_paid", "is_active"]) {
    const { value, error } = optionalBoolean(body[field], field);
    if (error) return { error };
    if (value !== undefined) data[field] = value;
  }
  const merged = { count_holidays: false, ...(current || {}), ...data };
  // Months have different lengths, so a duration with months is only
  // meaningful in calendar days.
  if (merged.fixed_months && !merged.count_holidays)
    return { error: "count_holidays must be true when fixed_months is set" };
  return { data };
}

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

class LeaveTypeController {
  async getAll(req, res) {
    try {
      const filters = {};
      if (req.query.is_active !== undefined) filters.is_active = req.query.is_active !== "false";
      if (req.query.search) filters.search = String(req.query.search).trim();
      const types = await leaveTypeService.getAll(filters);
      return successResponse(res, types, "Leave types retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  async getById(req, res) {
    try {
      const id = parseId(req.params.id);
      if (!id) return errorResponse(res, "id must be a positive integer", 400);
      const type = await leaveTypeService.findById(id);
      if (!type) return errorResponse(res, "Leave type not found", 404);
      return successResponse(res, type, "Leave type retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  async create(req, res) {
    try {
      const body = req.body || {};
      const { data, error } = readBody(body);
      if (error) return errorResponse(res, error, 400);
      if (await leaveTypeService.nameTaken(data.name))
        return errorResponse(res, "Leave type name already exists", 409);
      const type = await leaveTypeService.create(
        { is_active: true, ...data },
        body.is_double_database !== false,
      );
      return successResponse(res, type, "Leave type created successfully", 201);
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  // Changing a type does not change requests already made with it.
  async update(req, res) {
    try {
      const id = parseId(req.params.id);
      if (!id) return errorResponse(res, "id must be a positive integer", 400);
      const existing = await leaveTypeService.findById(id);
      if (!existing) return errorResponse(res, "Leave type not found", 404);
      const body = req.body || {};
      const { data, error } = readBody(body, existing);
      if (error) return errorResponse(res, error, 400);
      if (data.name && (await leaveTypeService.nameTaken(data.name, id)))
        return errorResponse(res, "Leave type name already exists", 409);
      const type = await leaveTypeService.update(id, data, body.is_double_database !== false);
      return successResponse(res, type, "Leave type updated successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  // Deactivates; requests that used the type keep it. PUT is_active: true
  // reactivates it.
  async delete(req, res) {
    try {
      const id = parseId(req.params.id);
      if (!id) return errorResponse(res, "id must be a positive integer", 400);
      const existing = await leaveTypeService.findById(id);
      if (!existing) return errorResponse(res, "Leave type not found", 404);
      await leaveTypeService.update(id, { is_active: false });
      return successResponse(res, null, "Leave type deactivated successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }
}

module.exports = new LeaveTypeController();
module.exports.readBody = readBody;
