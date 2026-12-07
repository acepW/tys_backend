const { Op } = require("sequelize");
const { models, db1, db2 } = require("../../models");
const {
  parseAttendancePayload,
  summarizeAttendance,
} = require("../../utils/zktecoPush");
const { buildEmployeeRecap, listDates } = require("../../utils/attendanceRecap");
const { leaveWindowForDate } = require("../../utils/leavePeriod");

// Local calendar date for a "+07:00"-style offset.
const todayInTimezone = (offset) => {
  const sign = offset.startsWith("-") ? -1 : 1;
  const [hours, minutes] = offset.slice(1).split(":").map(Number);
  const shiftMs = sign * (hours * 60 + minutes) * 60000;
  return new Date(Date.now() + shiftMs).toISOString().slice(0, 10);
};

class AttendanceService {
  constructor() {
    this.useDoubleDatabase = process.env.ATTENDANCE_DOUBLE_DATABASE !== "false";
    this.autoRegisterDevices =
      process.env.ATTENDANCE_AUTO_REGISTER_DEVICES !== "false";
  }

  async _touchDevice(dbModels, transaction, serialNumber, ipAddress) {
    let device = await dbModels.AttendanceDevice.findOne({
      where: { serial_number: serialNumber },
      transaction,
    });

    if (!device && this.autoRegisterDevices) {
      [device] = await dbModels.AttendanceDevice.findOrCreate({
        where: { serial_number: serialNumber },
        defaults: {
          serial_number: serialNumber,
          name: `ZKTeco ${serialNumber}`,
          timezone_offset: process.env.ATTENDANCE_DEFAULT_TIMEZONE_OFFSET || "+07:00",
          is_auto_registered: true,
          is_active: true,
        },
        transaction,
      });
    }

    if (!device) {
      const error = new Error(`Attendance device not registered: ${serialNumber}`);
      error.statusCode = 403;
      throw error;
    }
    const seen = { last_seen_at: new Date(), last_ip_address: ipAddress || null };
    if (!device.is_active) {
      // Written outside the transaction: the 403 below rolls the transaction
      // back, and an inactive device should still show when it last called.
      await dbModels.AttendanceDevice.update(seen, { where: { id: device.id } });
      const error = new Error(`Attendance device is inactive: ${serialNumber}`);
      error.statusCode = 403;
      throw error;
    }
    await device.update(seen, { transaction });
    return device;
  }

  // Per-run lookups shared by every summary rebuilt in one ingest/recalculate.
  _newLookupCache() {
    return { schedules: new Map(), timezones: new Map(), holidays: new Map() };
  }

  // Only category "holiday" counts; "event" entries are ordinary work days.
  async _isHoliday(dbModels, transaction, attendanceDate, cache) {
    if (cache.holidays.has(attendanceDate)) {
      return cache.holidays.get(attendanceDate);
    }
    const holiday = await dbModels.Holiday.findOne({
      where: { holiday_date: attendanceDate, category: "holiday" },
      attributes: ["id"],
      raw: true,
      transaction,
    });
    cache.holidays.set(attendanceDate, Boolean(holiday));
    return Boolean(holiday);
  }

  async _findSchedule(dbModels, transaction, attendanceDate, cache) {
    if (cache.schedules.has(attendanceDate)) {
      return cache.schedules.get(attendanceDate);
    }
    const schedule = await dbModels.WorkSchedule.findOne({
      where: {
        is_default: true,
        is_active: true,
        effective_start_date: { [Op.lte]: attendanceDate },
        [Op.or]: [
          { effective_end_date: null },
          { effective_end_date: { [Op.gte]: attendanceDate } },
        ],
      },
      order: [["effective_start_date", "DESC"]],
      raw: true,
      transaction,
    });
    cache.schedules.set(attendanceDate, schedule || null);
    return schedule || null;
  }

  async _deviceTimezone(dbModels, transaction, deviceId, cache) {
    const fallback = process.env.ATTENDANCE_DEFAULT_TIMEZONE_OFFSET || "+07:00";
    if (!deviceId) return fallback;
    if (cache.timezones.has(deviceId)) return cache.timezones.get(deviceId);
    const device = await dbModels.AttendanceDevice.findByPk(deviceId, {
      attributes: ["timezone_offset"],
      raw: true,
      transaction,
    });
    const timezone = device?.timezone_offset || fallback;
    cache.timezones.set(deviceId, timezone);
    return timezone;
  }

  async registerHeartbeat(serialNumber, ipAddress) {
    let transaction1;
    let transaction2;
    try {
      transaction1 = await db1.transaction();
      const device1 = await this._touchDevice(
        models.db1,
        transaction1,
        serialNumber,
        ipAddress,
      );

      if (this.useDoubleDatabase) {
        transaction2 = await db2.transaction();
        await this._touchDevice(
          models.db2,
          transaction2,
          serialNumber,
          ipAddress,
        );
      }

      await transaction1.commit();
      if (transaction2) await transaction2.commit();
      return device1.toJSON();
    } catch (error) {
      if (transaction1 && !transaction1.finished) await transaction1.rollback();
      if (transaction2 && !transaction2.finished) await transaction2.rollback();
      throw error;
    }
  }

  // Approved leave requests of an employee covering a date.
  async _approvedLeaves(dbModels, transaction, employeeId, attendanceDate) {
    return dbModels.LeaveRequest.findAll({
      where: {
        id_employee: employeeId,
        status: "approved",
        is_active: true,
        start_date: { [Op.lte]: attendanceDate },
        end_date: { [Op.gte]: attendanceDate },
      },
      attributes: [
        "id",
        "id_leave_type",
        "id_hr_decision_leave_type",
        "start_date",
        "end_date",
        "start_time",
        "end_time",
      ],
      order: [["start_date", "ASC"], ["id", "ASC"]],
      raw: true,
      transaction,
    });
  }

  /**
   * Rebuilds one employee's summary for one date from the stored punches and
   * the approved leave covering it. Without punches and leave the summary is
   * removed; a holiday never carries leave.
   */
  async _rebuildSummary(
    dbModels,
    transaction,
    employeeId,
    attendanceDate,
    cache = this._newLookupCache(),
  ) {
    const logs = await dbModels.AttendanceLog.findAll({
      where: {
        id_employee: employeeId,
        attendance_date: attendanceDate,
        processing_status: "processed",
      },
      order: [["occurred_at", "ASC"]],
      raw: true,
      transaction,
    });
    const schedule = await this._findSchedule(
      dbModels,
      transaction,
      attendanceDate,
      cache,
    );
    const isHoliday = await this._isHoliday(
      dbModels,
      transaction,
      attendanceDate,
      cache,
    );
    const holidays = new Set(isHoliday ? [attendanceDate] : []);
    const leaves = (
      await this._approvedLeaves(dbModels, transaction, employeeId, attendanceDate)
    )
      .map((leave) => ({
        leave,
        window: leaveWindowForDate(leave, attendanceDate, schedule, holidays),
      }))
      .filter(({ window }) => window);

    const existing = await dbModels.Attendance.findOne({
      where: { id_employee: employeeId, attendance_date: attendanceDate },
      transaction,
    });
    if (logs.length === 0 && leaves.length === 0) {
      if (existing) await existing.destroy({ transaction });
      return;
    }

    // Schedule times are local; read them in the timezone of the device that
    // recorded the check-in (or the first punch; the default without punches).
    const referenceLog =
      logs.find((log) => log.punch_type === "check_in") || logs[0];
    const timezoneOffset = await this._deviceTimezone(
      dbModels,
      transaction,
      referenceLog?.id_attendance_device,
      cache,
    );
    const summary = summarizeAttendance(logs, {
      schedule,
      attendanceDate,
      timezoneOffset,
      isHoliday,
      leaveWindows: leaves.map(({ window }) => window),
    });
    const first = leaves[0];
    Object.assign(summary, {
      id_leave_request: first?.leave.id ?? null,
      id_leave_type: first
        ? first.leave.id_hr_decision_leave_type ?? first.leave.id_leave_type
        : null,
      leave_start_time: first
        ? leaves.map(({ window }) => window.start).sort()[0]
        : null,
      leave_end_time: first
        ? leaves.map(({ window }) => window.end).sort().at(-1)
        : null,
    });

    if (existing) {
      await existing.update(summary, { transaction });
    } else {
      await dbModels.Attendance.create(
        { id_employee: employeeId, attendance_date: attendanceDate, ...summary },
        { transaction },
      );
    }
  }

  /**
   * Writes an approved leave into attendance, date by date, inside the
   * transactions that approve it (t2 is the second database, if mirrored).
   */
  async applyLeave(leaveRequest, t1, t2 = null) {
    const targets = [[models.db1, t1]];
    if (t2) targets.push([models.db2, t2]);
    for (const [dbModels, transaction] of targets) {
      const cache = this._newLookupCache();
      for (const date of listDates(leaveRequest.start_date, leaveRequest.end_date)) {
        await this._rebuildSummary(
          dbModels,
          transaction,
          leaveRequest.id_employee,
          date,
          cache,
        );
      }
    }
  }

  async _ingestIntoDatabase(
    dbModels,
    transaction,
    serialNumber,
    body,
    ipAddress,
  ) {
    const device = await this._touchDevice(
      dbModels,
      transaction,
      serialNumber,
      ipAddress,
    );
    const { events, invalidLines } = parseAttendancePayload(
      body,
      serialNumber,
      device.timezone_offset,
    );
    const userIds = [...new Set(events.map((event) => event.deviceUserId))];
    const employees = userIds.length
      ? await dbModels.Employee.findAll({
          where: { device_user_id: { [Op.in]: userIds }, is_active: true },
          transaction,
        })
      : [];
    const employeesByDeviceId = new Map(
      employees.map((employee) => [employee.device_user_id, employee]),
    );
    const affectedSummaries = new Set();
    let createdCount = 0;
    let duplicateCount = 0;
    let unmatchedCount = 0;

    for (const event of events) {
      const employee = employeesByDeviceId.get(event.deviceUserId) || null;
      const [log, created] = await dbModels.AttendanceLog.findOrCreate({
        where: { event_key: event.eventKey },
        defaults: {
          id_attendance_device: device.id,
          id_employee: employee?.id || null,
          device_user_id: event.deviceUserId,
          attendance_date: event.attendanceDate,
          occurred_at: event.occurredAt,
          punch_state: event.punchState,
          punch_type: event.punchType,
          verify_mode: event.verifyMode,
          work_code: event.workCode,
          event_key: event.eventKey,
          processing_status: employee ? "processed" : "unmatched",
          raw_payload: event.rawPayload,
          received_at: new Date(),
        },
        transaction,
      });

      if (created) createdCount += 1;
      else duplicateCount += 1;
      if (!employee && created) unmatchedCount += 1;
      if (employee) affectedSummaries.add(`${employee.id}|${event.attendanceDate}`);

      // A previously unmatched log may become matchable after employee setup.
      if (!created && employee && !log.id_employee) {
        await log.update(
          { id_employee: employee.id, processing_status: "processed" },
          { transaction },
        );
      }
    }

    const cache = this._newLookupCache();
    cache.timezones.set(device.id, device.timezone_offset);
    for (const key of affectedSummaries) {
      const [employeeId, attendanceDate] = key.split("|");
      await this._rebuildSummary(
        dbModels,
        transaction,
        Number(employeeId),
        attendanceDate,
        cache,
      );
    }

    return {
      received_count: events.length,
      created_count: createdCount,
      duplicate_count: duplicateCount,
      unmatched_count: unmatchedCount,
      invalid_count: invalidLines.length,
    };
  }

  async ingest(serialNumber, body, ipAddress) {
    let transaction1;
    let transaction2;
    try {
      transaction1 = await db1.transaction();
      const primaryResult = await this._ingestIntoDatabase(
        models.db1,
        transaction1,
        serialNumber,
        body,
        ipAddress,
      );

      if (this.useDoubleDatabase) {
        transaction2 = await db2.transaction();
        await this._ingestIntoDatabase(
          models.db2,
          transaction2,
          serialNumber,
          body,
          ipAddress,
        );
      }

      await transaction1.commit();
      if (transaction2) await transaction2.commit();
      return primaryResult;
    } catch (error) {
      if (transaction1 && !transaction1.finished) await transaction1.rollback();
      if (transaction2 && !transaction2.finished) await transaction2.rollback();
      throw error;
    }
  }

  async reprocessEmployee(employeeId, deviceUserId, isDoubleDatabase = true) {
    const targets = [{ db: db1, models: models.db1 }];
    if (isDoubleDatabase) targets.push({ db: db2, models: models.db2 });
    let total = 0;

    for (const target of targets) {
      const transaction = await target.db.transaction();
      try {
        const logs = await target.models.AttendanceLog.findAll({
          where: {
            device_user_id: deviceUserId,
            id_employee: null,
            processing_status: "unmatched",
          },
          transaction,
        });
        const dates = [...new Set(logs.map((log) => log.attendance_date))];
        const cache = this._newLookupCache();
        if (logs.length > 0) {
          await target.models.AttendanceLog.update(
            { id_employee: employeeId, processing_status: "processed" },
            {
              where: {
                device_user_id: deviceUserId,
                id_employee: null,
                processing_status: "unmatched",
              },
              transaction,
            },
          );
        }
        for (const date of dates) {
          await this._rebuildSummary(
            target.models,
            transaction,
            employeeId,
            date,
            cache,
          );
        }
        await transaction.commit();
        if (target.models === models.db1) total = logs.length;
      } catch (error) {
        if (!transaction.finished) await transaction.rollback();
        throw error;
      }
    }
    return { processed_count: total };
  }

  /**
   * Rebuilds daily summaries from the stored punches for a date range, e.g.
   * after a work schedule version changes or to fill late/overtime values on
   * summaries made before those columns existed.
   */
  async recalculate({ dateFrom, dateTo, employeeId = null }, isDoubleDatabase = true) {
    const targets = [{ db: db1, models: models.db1 }];
    if (isDoubleDatabase && this.useDoubleDatabase) {
      targets.push({ db: db2, models: models.db2 });
    }
    let total = 0;

    for (const target of targets) {
      const transaction = await target.db.transaction();
      try {
        const employeeWhere = employeeId ? employeeId : { [Op.ne]: null };
        const inRange = { [Op.between]: [dateFrom, dateTo] };
        // Every employee-day that has punches, approved leave, or a summary
        // already (so a summary that no longer has either is removed).
        const keys = new Map();
        const add = (idEmployee, date) =>
          keys.set(`${idEmployee}|${date}`, { id_employee: idEmployee, attendance_date: date });
        const logPairs = await target.models.AttendanceLog.findAll({
          attributes: ["id_employee", "attendance_date"],
          where: {
            processing_status: "processed",
            id_employee: employeeWhere,
            attendance_date: inRange,
          },
          group: ["id_employee", "attendance_date"],
          raw: true,
          transaction,
        });
        const summaryPairs = await target.models.Attendance.findAll({
          attributes: ["id_employee", "attendance_date"],
          where: { id_employee: employeeWhere, attendance_date: inRange },
          raw: true,
          transaction,
        });
        for (const pair of [...logPairs, ...summaryPairs]) {
          add(pair.id_employee, pair.attendance_date);
        }
        const leaves = await target.models.LeaveRequest.findAll({
          attributes: ["id_employee", "start_date", "end_date"],
          where: {
            id_employee: employeeWhere,
            status: "approved",
            is_active: true,
            start_date: { [Op.lte]: dateTo },
            end_date: { [Op.gte]: dateFrom },
          },
          raw: true,
          transaction,
        });
        for (const leave of leaves) {
          const from = leave.start_date > dateFrom ? leave.start_date : dateFrom;
          const to = leave.end_date < dateTo ? leave.end_date : dateTo;
          for (const date of listDates(from, to)) add(leave.id_employee, date);
        }
        const pairs = [...keys.values()];

        const cache = this._newLookupCache();
        for (const pair of pairs) {
          await this._rebuildSummary(
            target.models,
            transaction,
            pair.id_employee,
            pair.attendance_date,
            cache,
          );
        }
        await transaction.commit();
        if (target.models === models.db1) total = pairs.length;
      } catch (error) {
        if (!transaction.finished) await transaction.rollback();
        throw error;
      }
    }
    return { recalculated_count: total };
  }

  async getLogs(filters = {}, page = 1, limit = 20) {
    const where = {};
    if (filters.id_employee) where.id_employee = filters.id_employee;
    if (filters.id_attendance_device) {
      where.id_attendance_device = filters.id_attendance_device;
    }
    if (filters.device_user_id) where.device_user_id = filters.device_user_id;
    if (filters.punch_type) where.punch_type = filters.punch_type;
    if (filters.processing_status) {
      where.processing_status = filters.processing_status;
    }
    if (filters.date_from || filters.date_to) {
      where.attendance_date = {};
      if (filters.date_from) where.attendance_date[Op.gte] = filters.date_from;
      if (filters.date_to) where.attendance_date[Op.lte] = filters.date_to;
    }

    const result = await models.db1.AttendanceLog.findAndCountAll({
      where,
      include: [
        { model: models.db1.Employee, as: "employee", required: false },
        {
          model: models.db1.AttendanceDevice,
          as: "attendance_device",
          required: true,
        },
      ],
      order: [["occurred_at", "DESC"]],
      limit,
      offset: (page - 1) * limit,
      distinct: true,
    });
    return this._paginated(result, page, limit);
  }

  async getSummaries(filters = {}, page = 1, limit = 20) {
    const where = {};
    if (filters.id_employee) where.id_employee = filters.id_employee;
    if (filters.status) where.status = filters.status;
    if (filters.date_from || filters.date_to) {
      where.attendance_date = {};
      if (filters.date_from) where.attendance_date[Op.gte] = filters.date_from;
      if (filters.date_to) where.attendance_date[Op.lte] = filters.date_to;
    }
    const result = await models.db1.Attendance.findAndCountAll({
      where,
      include: [
        { model: models.db1.Employee, as: "employee", required: true },
        {
          model: models.db1.WorkSchedule,
          as: "work_schedule",
          required: false,
          attributes: ["id", "schedule_name", "check_in_time", "check_out_time"],
        },
        {
          model: models.db1.LeaveRequest,
          as: "leave_request",
          required: false,
          attributes: [
            "id",
            "id_leave_type",
            "type",
            "id_hr_decision_leave_type",
            "hr_decision_type",
            "start_date",
            "end_date",
            "start_time",
            "end_time",
            "duration",
            "total_hours",
            "reason",
          ],
        },
        {
          model: models.db1.LeaveType,
          as: "leave_type",
          required: false,
          attributes: ["id", "name", "is_paid"],
        },
      ],
      order: [
        ["attendance_date", "DESC"],
        ["id_employee", "ASC"],
      ],
      limit,
      offset: (page - 1) * limit,
      distinct: true,
    });
    return this._paginated(result, page, limit);
  }

  /**
   * Per-employee totals for a period: present/incomplete/leave/absent days,
   * late minutes and overtime hours. Employees are paginated; everyone
   * employed during the period is listed, including those terminated in it.
   */
  async getRecap(filters, page = 1, limit = 20) {
    const { date_from: dateFrom, date_to: dateTo } = filters;
    const conditions = [
      {
        [Op.or]: [
          { is_active: true },
          { termination_date: { [Op.gte]: dateFrom } },
        ],
      },
      { [Op.or]: [{ hire_date: null }, { hire_date: { [Op.lte]: dateTo } }] },
    ];
    if (filters.id_employee) conditions.push({ id: filters.id_employee });
    if (filters.id_company) conditions.push({ id_company: filters.id_company });
    if (filters.id_department) {
      conditions.push({ id_department: filters.id_department });
    }
    if (filters.search) {
      const pattern = `%${filters.search}%`;
      conditions.push({
        [Op.or]: [
          { full_name: { [Op.like]: pattern } },
          { employee_code: { [Op.like]: pattern } },
          { device_user_id: { [Op.like]: pattern } },
        ],
      });
    }

    const employees = await models.db1.Employee.findAndCountAll({
      where: { [Op.and]: conditions },
      attributes: [
        "id",
        "employee_code",
        "full_name",
        "device_user_id",
        "hire_date",
        "termination_date",
      ],
      order: [["full_name", "ASC"]],
      limit,
      offset: (page - 1) * limit,
      raw: true,
    });
    const employeeIds = employees.rows.map((employee) => employee.id);

    // Leave comes from the attendance rows (status "leave" or leave fields),
    // written when a leave request is approved.
    const [attendances, holidays, leaveTypes] = employeeIds.length
      ? await Promise.all([
          models.db1.Attendance.findAll({
            where: {
              id_employee: { [Op.in]: employeeIds },
              attendance_date: { [Op.between]: [dateFrom, dateTo] },
            },
            raw: true,
          }),
          models.db1.Holiday.findAll({
            where: {
              category: "holiday",
              holiday_date: { [Op.between]: [dateFrom, dateTo] },
            },
            attributes: ["holiday_date"],
            raw: true,
          }),
          models.db1.LeaveType.findAll({
            attributes: ["id", "name", "is_paid"],
            raw: true,
          }),
        ])
      : [[], [], []];

    const holidayDates = new Set(holidays.map((holiday) => holiday.holiday_date));
    const byEmployee = (rows) => {
      const grouped = new Map();
      for (const row of rows) {
        if (!grouped.has(row.id_employee)) grouped.set(row.id_employee, []);
        grouped.get(row.id_employee).push(row);
      }
      return grouped;
    };
    const attendancesByEmployee = byEmployee(attendances);
    const leaveTypesById = new Map(leaveTypes.map((type) => [type.id, type]));
    const today = todayInTimezone(
      process.env.ATTENDANCE_DEFAULT_TIMEZONE_OFFSET || "+07:00",
    );

    return {
      period: {
        date_from: dateFrom,
        date_to: dateTo,
        holiday_count: holidayDates.size,
      },
      data: employees.rows.map((employee) =>
        buildEmployeeRecap({
          employee,
          dateFrom,
          dateTo,
          today,
          holidayDates,
          attendances: attendancesByEmployee.get(employee.id) || [],
          leaveTypesById,
        }),
      ),
      pagination: {
        total: employees.count,
        page,
        limit,
        total_pages: Math.ceil(employees.count / limit),
      },
    };
  }

  _paginated(result, page, limit) {
    return {
      data: result.rows.map((row) => row.toJSON()),
      pagination: {
        total: result.count,
        page,
        limit,
        total_pages: Math.ceil(result.count / limit),
      },
    };
  }
}

module.exports = new AttendanceService();
