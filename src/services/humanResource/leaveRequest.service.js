const {
  models,
  fail,
  withTransactions,
  mirrorCreate,
  mirrorUpdate,
  syncFiles,
} = require("../procurement/shared");
const { Op } = require("sequelize");
const { STAGES } = require("../../models/humanResource/leaveRequest.model");
const attendanceService = require("./attendance.service");
const { addDays } = require("../../utils/attendanceRecap");
const {
  leaveTotalHours,
  minutesOfTime,
  planLeavePeriod,
} = require("../../utils/leavePeriod");

// `type` is not taken from the client: it is copied from the leave type master.
const FIELDS = [
  "id_employee",
  "start_date",
  "end_date",
  "duration",
  "start_time",
  "end_time",
  "total_hours",
  "reason",
  "health_facility_name",
  "clinic_phone",
  "clinic_address",
  "doctor_name",
  "sick_letter_status",
];

// Approval chain: supervisor -> hr -> spv hr -> manager hr -> director -> approved.
// With a referral letter the director's approval goes to "request doctor letter"
// (requester uploads the SKD) and then "request verification hr".
// Approval positions are not wired to approval_flows yet, so any user can act;
// only the status order is enforced.
const NEXT_STATUS = Object.fromEntries(
  STAGES.map((stage, index) => [
    stage,
    STAGES[index + 1] ? `request ${STAGES[index + 1]}` : "approved",
  ]),
);

function pick(input) {
  return Object.fromEntries(
    FIELDS.filter((field) => input[field] !== undefined).map((field) => [
      field,
      input[field],
    ]),
  );
}

// Inclusive number of calendar days between two YYYY-MM-DD dates.
function dayCount(startDate, endDate) {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  return Math.round((end - start) / 86400000) + 1;
}

// Both times are required. start_time is on the first day and end_time on the
// last day, so end_time only has to be later on a one-day leave.
function checkTimes(startDate, endDate, startTime, endTime) {
  if (startTime == null || endTime == null)
    fail("start_time and end_time are required");
  if (startDate === endDate && minutesOfTime(endTime) <= minutesOfTime(startTime))
    fail("end_time must be after start_time");
}

// Holidays and work schedules looked up for a leave starting on startDate.
// The window reaches far enough for the longest fixed leave (months).
const LOOKAHEAD_DAYS = 400;

class LeaveRequestService {
  includes() {
    const db = models.db1;
    return [
      {
        model: db.Employee,
        as: "employee",
        attributes: ["id", "employee_code", "full_name"],
      },
      { model: db.LeaveType, as: "leave_type", required: false },
      { model: db.LeaveType, as: "hr_decision_leave_type", required: false },
      { model: db.Department, as: "department", required: false },
      {
        model: db.User,
        as: "user_request",
        attributes: ["id", "name", "email"],
      },
      {
        model: db.File,
        as: "files_attachment",
        required: false,
        where: { is_active: true },
      },
      {
        model: db.LeaveRequestVerificationProgress,
        as: "verification_progress",
        separate: true,
        order: [["createdAt", "ASC"]],
        include: [{ model: db.User, as: "user", attributes: ["id", "name"] }],
      },
    ];
  }

  async getById(id) {
    const row = await models.db1.LeaveRequest.findOne({
      where: { id, is_active: true },
      include: this.includes(),
    });
    return row?.toJSON() || null;
  }

  async getAll(where = {}, page, limit) {
    const options = {
      where: { ...where, is_active: true },
      include: this.includes(),
      order: [["createdAt", "DESC"]],
      distinct: true,
    };
    if (page && limit) {
      options.limit = limit;
      options.offset = (page - 1) * limit;
      const { count, rows } =
        await models.db1.LeaveRequest.findAndCountAll(options);
      return {
        data: rows.map((row) => row.toJSON()),
        pagination: {
          total_data: count,
          total_page: Math.ceil(count / limit),
          current_page: page,
          per_page: limit,
        },
      };
    }
    return (await models.db1.LeaveRequest.findAll(options)).map((row) =>
      row.toJSON(),
    );
  }

  async addProgress(id, userId, status, note, t1, t2) {
    await mirrorCreate(
      "LeaveRequestVerificationProgress",
      { id_leave_request: id, id_user: userId, status, note: note || null },
      t1,
      t2,
    );
  }

  async syncAttachments(id, input, userId, t1, t2) {
    await syncFiles("leave_requests", id, "files_attachment", input.files_attachment, userId, t1, t2);
  }

  async lock(id, t1) {
    const request = await models.db1.LeaveRequest.findOne({
      where: { id, is_active: true },
      transaction: t1,
      lock: t1.LOCK.UPDATE,
    });
    if (!request) fail("Leave request not found", 404);
    return request;
  }

  async employeeDepartment(idEmployee, t1) {
    const employee = await models.db1.Employee.findByPk(idEmployee, {
      attributes: ["id", "id_department"],
      transaction: t1,
    });
    if (!employee) fail(`Employee ${idEmployee} not found`);
    return employee.id_department ?? null;
  }

  /**
   * Active leave type chosen by id. While the frontend moves to ids, a `type`
   * equal to a type's name is still accepted when no id is sent.
   */
  async resolveLeaveType({ idLeaveType, name, field = "id_leave_type" }, t1) {
    let leaveType = null;
    if (idLeaveType !== undefined && idLeaveType !== null) {
      leaveType = await models.db1.LeaveType.findByPk(idLeaveType, { transaction: t1 });
      if (!leaveType) fail(`Leave type ${idLeaveType} not found`);
    } else if (name !== undefined && name !== null && String(name).trim()) {
      leaveType = await models.db1.LeaveType.findOne({
        where: { name: String(name).trim() },
        transaction: t1,
      });
      if (!leaveType) fail(`Leave type "${String(name).trim()}" not found; send ${field}`);
    } else {
      fail(`${field} is required`);
    }
    if (!leaveType.is_active) fail(`Leave type "${leaveType.name}" is inactive`);
    return leaveType;
  }

  // Holidays (category "holiday") and work schedules from startDate onward.
  async periodContext(startDate, endDate, t1) {
    const lookahead = addDays(startDate, LOOKAHEAD_DAYS);
    const until = endDate && endDate > lookahead ? endDate : lookahead;
    const holidays = await models.db1.Holiday.findAll({
      where: { category: "holiday", holiday_date: { [Op.between]: [startDate, until] } },
      attributes: ["holiday_date"],
      raw: true,
      transaction: t1,
    });
    const schedules = await models.db1.WorkSchedule.findAll({
      where: {
        is_default: true,
        is_active: true,
        effective_start_date: { [Op.lte]: until },
        [Op.or]: [
          { effective_end_date: null },
          { effective_end_date: { [Op.gte]: startDate } },
        ],
      },
      raw: true,
      transaction: t1,
    });
    return {
      holidays: new Set(holidays.map((holiday) => holiday.holiday_date)),
      schedules,
    };
  }

  /**
   * End date, duration and total hours of a leave. A fixed type sets the end
   * date and duration itself. total_hours is the sent value, or counted from
   * the work schedule when not sent.
   */
  async planPeriod(leaveType, values, t1) {
    if (!values.start_date) fail("start_date is required");
    if (!values.end_date && !(leaveType?.fixed_months || leaveType?.fixed_days))
      fail("end_date is required");
    const { holidays, schedules } = await this.periodContext(
      values.start_date,
      values.end_date,
      t1,
    );
    const period = planLeavePeriod({
      leaveType,
      startDate: values.start_date,
      endDate: values.end_date,
      duration: values.duration,
      holidays,
    });
    if (period.error) fail(period.error);
    checkTimes(values.start_date, period.end_date, values.start_time, values.end_time);
    const totalHours =
      values.total_hours ??
      leaveTotalHours(
        {
          start_date: values.start_date,
          end_date: period.end_date,
          start_time: values.start_time,
          end_time: values.end_time,
        },
        schedules,
        holidays,
      );
    return { end_date: period.end_date, duration: period.duration, total_hours: totalHours };
  }

  async create(input, userId, isDoubleDatabase = true) {
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const data = pick(input);
      const leaveType = await this.resolveLeaveType(
        { idLeaveType: input.id_leave_type, name: input.type },
        t1,
      );
      Object.assign(data, await this.planPeriod(leaveType, data, t1));
      const request = await mirrorCreate(
        "LeaveRequest",
        {
          ...data,
          id_leave_type: leaveType.id,
          type: leaveType.name,
          id_department: await this.employeeDepartment(data.id_employee, t1),
          id_user_request: userId,
          status: "request supervisor",
        },
        t1,
        t2,
      );
      await this.syncAttachments(request.id, input, userId, t1, t2);
      await this.addProgress(request.id, userId, "created", "Leave request created", t1, t2);
      return request.id;
    });
    return this.getById(id);
  }

  // Editable by the creator until the supervisor acts on it.
  async update(id, input, userId, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const request = await this.lock(id, t1);
      if (request.status !== "request supervisor")
        fail("Only leave requests awaiting the supervisor can be edited", 409);
      if (request.id_user_request !== userId)
        fail("Only the creator can edit this leave request", 403);
      const data = pick(input);
      const typeChanged =
        input.id_leave_type !== undefined || input.type !== undefined;
      let leaveType = null;
      if (typeChanged) {
        leaveType = await this.resolveLeaveType(
          { idLeaveType: input.id_leave_type, name: input.type },
          t1,
        );
        data.id_leave_type = leaveType.id;
        data.type = leaveType.name;
      } else if (request.id_leave_type) {
        leaveType = await models.db1.LeaveType.findByPk(request.id_leave_type, {
          transaction: t1,
        });
      }

      const sent = (field) => data[field] !== undefined;
      const datesChanged = typeChanged || sent("start_date") || sent("end_date");
      const hoursChanged = datesChanged || sent("start_time") || sent("end_time");
      if (hoursChanged || sent("duration") || sent("total_hours")) {
        const current = (field) => (sent(field) ? data[field] : request[field]);
        const period = await this.planPeriod(
          leaveType,
          {
            start_date: current("start_date"),
            end_date: current("end_date"),
            // A manual duration survives edits that keep the dates.
            duration: sent("duration")
              ? data.duration
              : datesChanged
                ? undefined
                : request.duration,
            start_time: current("start_time"),
            end_time: current("end_time"),
            // Hours are counted again when dates or times change, unless sent.
            total_hours: sent("total_hours")
              ? data.total_hours
              : hoursChanged
                ? undefined
                : request.total_hours,
          },
          t1,
        );
        Object.assign(data, period);
      }
      if (data.id_employee !== undefined)
        data.id_department = await this.employeeDepartment(data.id_employee, t1);
      await mirrorUpdate("LeaveRequest", id, data, t1, t2);
      await this.syncAttachments(id, input, userId, t1, t2);
      await this.addProgress(id, userId, "edited", "Leave request edited", t1, t2);
    });
    return this.getById(id);
  }

  // Adds files to files_attachment, keeping the ones already there (syncFiles would
  // drop every file not sent again).
  async appendAttachments(id, files, userId, t1, t2) {
    for (const file of files)
      await mirrorCreate(
        "File",
        {
          fileable_type: "leave_requests",
          fileable_id: id,
          category: "files_attachment",
          original_name: file.original_name,
          indonesian_name: file.indonesian_name ?? file.original_name,
          mandarin_name: file.mandarin_name ?? file.original_name,
          stored_name: file.stored_name,
          url: file.url,
          mime_type: file.mime_type,
          size: file.size,
          uploaded_by: userId,
          is_active: true,
        },
        t1,
        t2,
      );
  }

  // decision: "approve" or "reject"; stage: one of STAGES. data: { note }. For a
  // request created with a referral letter, the director's approval sends it back
  // to the requester for the doctor's letter instead of approving it.
  async decide(id, stage, decision, userId, data, isDoubleDatabase = true) {
    const { note } = data ?? {};
    if (!STAGES.includes(stage)) fail("Invalid stage");
    if (!["approve", "reject"].includes(decision)) fail("Invalid decision");
    if (decision === "reject" && !note?.trim())
      fail("note is required for rejection");
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const request = await this.lock(id, t1);
      if (request.status !== `request ${stage}`)
        fail(`Action is not allowed from status "${request.status}"`, 409);
      const update = {
        status: decision === "approve" ? NEXT_STATUS[stage] : `rejected ${stage}`,
      };
      if (
        decision === "approve" &&
        stage === "director" &&
        request.sick_letter_status === "referral letter"
      )
        update.status = "request doctor letter";
      await mirrorUpdate("LeaveRequest", id, update, t1, t2);
      // An approved leave goes into attendance in the same transactions.
      if (update.status === "approved") await attendanceService.applyLeave(request, t1, t2);
      const action = decision === "approve" ? "approved" : "rejected";
      await this.addProgress(id, userId, `${action} ${stage}`, note, t1, t2);
    });
    return this.getById(id);
  }

  // The requester uploads the doctor's letter (SKD) for a request created with a
  // referral letter. The files are added to files_attachment and the request goes
  // to HR verification.
  async submitDoctorLetter(id, userId, data = {}, isDoubleDatabase = true) {
    if (!Array.isArray(data.files_attachment) || !data.files_attachment.length)
      fail("files_attachment must contain the doctor's letter (SKD)");
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const request = await this.lock(id, t1);
      if (request.status !== "request doctor letter")
        fail(`Action is not allowed from status "${request.status}"`, 409);
      if (request.id_user_request !== userId)
        fail("Only the creator can submit the doctor's letter", 403);
      await this.appendAttachments(id, data.files_attachment, userId, t1, t2);
      await mirrorUpdate(
        "LeaveRequest",
        id,
        { status: "request verification hr" },
        t1,
        t2,
      );
      await this.addProgress(id, userId, "doctor letter submitted", data.note, t1, t2);
    });
    return this.getById(id);
  }

  // Admin/SPV HR verifies the doctor's letter the requester uploaded; nothing is
  // uploaded here. HR also records the leave type it settles on
  // (id_hr_decision_leave_type, any active type of the master), since it can
  // differ from the requested type, which is kept. The request becomes approved.
  async verifyHr(id, userId, data = {}, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const request = await this.lock(id, t1);
      if (request.status !== "request verification hr")
        fail(`Action is not allowed from status "${request.status}"`, 409);
      const decided = await this.resolveLeaveType(
        {
          idLeaveType: data.id_hr_decision_leave_type,
          name: data.hr_decision_type,
          field: "id_hr_decision_leave_type",
        },
        t1,
      );
      await mirrorUpdate(
        "LeaveRequest",
        id,
        {
          status: "approved",
          id_hr_decision_leave_type: decided.id,
          hr_decision_type: decided.name,
        },
        t1,
        t2,
      );
      await attendanceService.applyLeave(request, t1, t2);
      await this.addProgress(id, userId, "verified hr", data.note, t1, t2);
    });
    return this.getById(id);
  }
}

module.exports = new LeaveRequestService();
module.exports.dayCount = dayCount;
