const attendanceService = require("../../services/humanResource/attendance.service");
const employeeService = require("../../services/humanResource/employee.service");
const { successResponse, errorResponse } = require("../../utils/response");
const { isValidDateOnly } = require("../../utils/holidayCalendar");
const { daysInRange } = require("../../utils/attendanceRecap");

// One payroll month: keeps a recalculation inside a single, reasonably short
// transaction. The recap only reads, so its range is free.
const MAX_RECALCULATE_DAYS = 31;

const validateDateRange = (dateFrom, dateTo, maxDays = null) => {
  if (!isValidDateOnly(dateFrom) || !isValidDateOnly(dateTo)) {
    return "date_from and date_to must use YYYY-MM-DD format";
  }
  if (dateFrom > dateTo) return "date_from must not be after date_to";
  if (maxDays && daysInRange(dateFrom, dateTo) > maxDays) {
    return `date range must not exceed ${maxDays} days`;
  }
  return null;
};

const optionalPositiveInteger = (raw, field) => {
  if (raw === undefined || raw === null || raw === "") return { value: null };
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    return { error: `${field} must be a positive integer` };
  }
  return { value };
};

const pagination = (query) => ({
  page: Math.max(Number.parseInt(query.page, 10) || 1, 1),
  limit: Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100),
});

class AttendanceController {
  async getLogs(req, res) {
    try {
      const { page, limit } = pagination(req.query);
      const result = await attendanceService.getLogs(req.query, page, limit);
      return successResponse(res, result, "Attendance logs retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  async getSummaries(req, res) {
    try {
      const { page, limit } = pagination(req.query);
      const result = await attendanceService.getSummaries(req.query, page, limit);
      return successResponse(res, result, "Attendances retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  async getRecap(req, res) {
    try {
      const { date_from: dateFrom, date_to: dateTo } = req.query;
      const rangeError = validateDateRange(dateFrom, dateTo);
      if (rangeError) return errorResponse(res, rangeError, 400);
      const ids = {};
      for (const field of ["id_employee", "id_company", "id_department"]) {
        const { value, error } = optionalPositiveInteger(req.query[field], field);
        if (error) return errorResponse(res, error, 400);
        if (value) ids[field] = value;
      }
      const { page, limit } = pagination(req.query);
      const result = await attendanceService.getRecap(
        {
          date_from: dateFrom,
          date_to: dateTo,
          search: String(req.query.search || "").trim() || null,
          ...ids,
        },
        page,
        limit,
      );
      return successResponse(res, result, "Attendance recap retrieved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  async recalculate(req, res) {
    try {
      const { date_from: dateFrom, date_to: dateTo, id_employee } = req.body || {};
      const rangeError = validateDateRange(dateFrom, dateTo, MAX_RECALCULATE_DAYS);
      if (rangeError) return errorResponse(res, rangeError, 400);
      const { value: employeeId, error } = optionalPositiveInteger(
        id_employee,
        "id_employee",
      );
      if (error) return errorResponse(res, error, 400);
      const result = await attendanceService.recalculate(
        { dateFrom, dateTo, employeeId },
        req.body?.is_double_database !== false,
      );
      return successResponse(
        res,
        result,
        "Attendance summaries recalculated successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  async reprocessEmployee(req, res) {
    try {
      const employee = await employeeService.findById(req.params.employee_id);
      if (!employee) return errorResponse(res, "Employee not found", 404);
      const result = await attendanceService.reprocessEmployee(
        employee.id,
        employee.device_user_id,
        req.body?.is_double_database !== false,
      );
      return successResponse(
        res,
        result,
        "Unmatched attendance logs reprocessed successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }
}

module.exports = new AttendanceController();
