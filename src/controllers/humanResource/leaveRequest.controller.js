const { Op } = require("sequelize");
const service = require("../../services/humanResource/leaveRequest.service");
const { successResponse, errorResponse } = require("../../utils/response");
const { isValidDateOnly } = require("../../utils/holidayCalendar");
const { SICK_LETTER_STATUSES } = require("../../models/humanResource/leaveRequest.model");

const OPTIONAL_TEXT = {
  health_facility_name: 255,
  clinic_phone: 50,
  clinic_address: null,
  doctor_name: 255,
};

// HH:mm, optionally with seconds.
const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function respondError(res, error) {
  return errorResponse(res, error.message, error.statusCode || 500);
}

// partial: only validate the fields that were sent (edit).
function validate(body, partial = false) {
  const has = (key) => !partial || body[key] !== undefined;
  if (has("id_employee")) {
    const id = Number(body.id_employee);
    if (!Number.isInteger(id) || id <= 0) return "id_employee must be a positive integer";
  }
  // id_leave_type is required on create. Until the frontend sends ids, a `type`
  // equal to a leave type's name is accepted instead (deprecated).
  if (body.id_leave_type !== undefined && body.id_leave_type !== null) {
    const id = Number(body.id_leave_type);
    if (!Number.isInteger(id) || id <= 0) return "id_leave_type must be a positive integer";
  } else if (!partial && !String(body.type ?? "").trim()) {
    return "id_leave_type is required";
  }
  if (body.type !== undefined && body.type !== null) {
    if (typeof body.type !== "string") return "type must be a string";
    if (body.type.length > 100) return "type must not exceed 100 characters";
  }
  // end_date is optional for fixed leave types: the backend sets it.
  if (has("start_date") && !isValidDateOnly(body.start_date)) return "start_date must use YYYY-MM-DD format";
  if (body.end_date !== undefined && body.end_date !== null && !isValidDateOnly(body.end_date))
    return "end_date must use YYYY-MM-DD format";
  if (body.start_date && body.end_date && body.end_date < body.start_date)
    return "end_date must not be before start_date";
  if (body.duration !== undefined && body.duration !== null) {
    const duration = Number(body.duration);
    if (body.duration === "" || !Number.isFinite(duration) || duration <= 0)
      return "duration must be a positive number";
  }
  // Times are required: start_time on the first day, end_time on the last day.
  for (const field of ["start_time", "end_time"]) {
    if (!has(field)) continue;
    if (body[field] == null || body[field] === "") return "start_time and end_time are required";
    if (!TIME_FORMAT.test(body[field])) return `${field} must use HH:mm format`;
  }
  if (body.total_hours !== undefined && body.total_hours !== null) {
    const hours = Number(body.total_hours);
    if (body.total_hours === "" || !Number.isFinite(hours) || hours <= 0)
      return "total_hours must be a positive number";
  }
  if (has("reason") && !String(body.reason ?? "").trim()) return "reason is required";
  for (const [field, max] of Object.entries(OPTIONAL_TEXT)) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") return `${field} must be a string`;
    if (max && value.length > max) return `${field} must not exceed ${max} characters`;
  }
  // Optional: leave requests are not only for sick leave.
  if (body.sick_letter_status != null && !SICK_LETTER_STATUSES.includes(body.sick_letter_status))
    return `sick_letter_status must be one of: ${SICK_LETTER_STATUSES.join(", ")}`;
  if (body.files_attachment !== undefined && !Array.isArray(body.files_attachment))
    return "files_attachment must be an array";
  return null;
}

class LeaveRequestController {
  async getAll(req, res) {
    try {
      const query = req.query || {};
      const where = {};
      for (const key of ["id_employee", "id_department", "id_leave_type", "status", "type"])
        if (query[key]) where[key] = query[key];
      if (query.search) where.reason = { [Op.like]: `%${query.search}%` };
      return successResponse(res, await service.getAll(where, Number(query.page) || null, Number(query.limit) || null),
        "Leave requests retrieved successfully");
    } catch (error) { return respondError(res, error); }
  }

  async getById(req, res) {
    try {
      const result = await service.getById(req.params.id);
      return result
        ? successResponse(res, result, "Leave request retrieved successfully")
        : errorResponse(res, "Leave request not found", 404);
    } catch (error) { return respondError(res, error); }
  }

  async create(req, res) {
    try {
      const body = req.body || {};
      const invalid = validate(body);
      if (invalid) return errorResponse(res, invalid, 400);
      return successResponse(res, await service.create(body, req.user.id, body.is_double_database !== false),
        "Leave request created successfully", 201);
    } catch (error) { return respondError(res, error); }
  }

  async update(req, res) {
    try {
      const body = req.body || {};
      const invalid = validate(body, true);
      if (invalid) return errorResponse(res, invalid, 400);
      return successResponse(res, await service.update(req.params.id, body, req.user.id, body.is_double_database !== false),
        "Leave request updated successfully");
    } catch (error) { return respondError(res, error); }
  }

  /** Route factory: approve/reject at one stage of the chain. */
  decide(stage, decision) {
    return async (req, res) => {
      try {
        const body = req.body || {};
        return successResponse(res,
          await service.decide(req.params.id, stage, decision, req.user.id, body, body.is_double_database !== false),
          `Leave request ${decision === "approve" ? "approved" : "rejected"} successfully`);
      } catch (error) { return respondError(res, error); }
    };
  }

  async submitDoctorLetter(req, res) {
    try {
      const body = req.body || {};
      const files = body.files_attachment;
      if (!Array.isArray(files) || !files.length)
        return errorResponse(res, "files_attachment must contain the doctor's letter (SKD)", 400);
      for (let i = 0; i < files.length; i++)
        if (!files[i]?.original_name || !files[i]?.stored_name || !files[i]?.url)
          return errorResponse(res, `files_attachment[${i}] must have original_name, stored_name and url`, 400);
      return successResponse(res, await service.submitDoctorLetter(req.params.id, req.user.id, body,
        body.is_double_database !== false), "Doctor's letter submitted successfully");
    } catch (error) { return respondError(res, error); }
  }

  async verifyHr(req, res) {
    try {
      const body = req.body || {};
      return successResponse(res, await service.verifyHr(req.params.id, req.user.id, body, body.is_double_database !== false),
        "Leave request verified successfully");
    } catch (error) { return respondError(res, error); }
  }
}

module.exports = new LeaveRequestController();
