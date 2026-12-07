// Per-employee attendance recap for a period (payroll input).
//
// A working day is a date that is not in the holiday calendar (holidays with
// category "holiday", weekends included once generated for the year). On a
// working day an employee is present/incomplete when a daily summary with
// punches exists, on leave when the summary is a full-day leave (written when
// the leave request is approved), and otherwise absent; a partial-day leave
// without punches is absent too. Days before hire_date or after
// termination_date are skipped, and so are future dates; today only becomes
// absent tomorrow, since the day is not over.

const addDays = (dateOnly, days) => {
  const date = new Date(`${dateOnly}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const listDates = (dateFrom, dateTo) => {
  const dates = [];
  for (let date = dateFrom; date <= dateTo; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
};

const daysInRange = (dateFrom, dateTo) =>
  (Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) /
    86400000 +
  1;

const OTHER_LEAVE_TYPE = "Other";

const buildEmployeeRecap = ({
  employee,
  dateFrom,
  dateTo,
  today,
  holidayDates,
  attendances,
  leaveTypesById = new Map(),
}) => {
  const attendanceByDate = new Map(
    attendances.map((attendance) => [attendance.attendance_date, attendance]),
  );
  const counts = {
    present_days: 0,
    incomplete_days: 0,
    leave_days: 0,
    unpaid_leave_days: 0,
    partial_leave_days: 0,
    absent_days: 0,
    holiday_work_days: 0,
  };
  let totalLeaveMinutes = 0;
  const leaveByType = new Map();
  const absentDates = [];
  const markAbsent = (date) => {
    counts.absent_days += 1;
    absentDates.push(date);
  };

  for (const date of listDates(dateFrom, dateTo)) {
    // Future dates are not judged yet, planned leave included.
    if (date > today) continue;
    const attendance = attendanceByDate.get(date);
    if (holidayDates.has(date)) {
      if (attendance?.first_punch_at) counts.holiday_work_days += 1;
      continue;
    }
    if (attendance) {
      const leaveMinutes = Number(attendance.leave_minutes) || 0;
      totalLeaveMinutes += leaveMinutes;
      if (leaveMinutes > 0 && !attendance.is_full_day_leave) counts.partial_leave_days += 1;
      if (attendance.status === "present") counts.present_days += 1;
      else if (attendance.status === "incomplete") counts.incomplete_days += 1;
      else if (attendance.is_full_day_leave) {
        counts.leave_days += 1;
        const type = leaveTypesById.get(attendance.id_leave_type);
        if (type && !type.is_paid) counts.unpaid_leave_days += 1;
        const key = attendance.id_leave_type ?? null;
        if (!leaveByType.has(key)) {
          leaveByType.set(key, {
            id_leave_type: key,
            name: type?.name ?? OTHER_LEAVE_TYPE,
            is_paid: type ? Boolean(type.is_paid) : null,
            days: 0,
          });
        }
        leaveByType.get(key).days += 1;
      } else if (date !== today) {
        // Partial-day leave and no punches: absent outside the leave hours
        // (today only once the day is over).
        markAbsent(date);
      }
      continue;
    }
    if (employee.hire_date && date < employee.hire_date) continue;
    if (employee.termination_date && date > employee.termination_date) continue;
    if (date === today) continue;
    markAbsent(date);
  }

  const totals = {
    late_days: 0,
    total_late_minutes: 0,
    total_early_leave_minutes: 0,
    total_work_minutes: 0,
    total_overtime_minutes: 0,
    total_overtime_hours: 0,
  };
  for (const attendance of attendances) {
    const lateMinutes = Number(attendance.late_minutes) || 0;
    if (lateMinutes > 0) totals.late_days += 1;
    totals.total_late_minutes += lateMinutes;
    totals.total_early_leave_minutes += Number(attendance.early_leave_minutes) || 0;
    totals.total_work_minutes += Number(attendance.work_minutes) || 0;
    totals.total_overtime_minutes += Number(attendance.overtime_minutes) || 0;
    // Daily hours are already rounded per 30-minute block; the period total
    // is their sum, not a re-rounding of the summed minutes.
    totals.total_overtime_hours += Number(attendance.overtime_hours) || 0;
  }

  return {
    employee: {
      id: employee.id,
      employee_code: employee.employee_code,
      full_name: employee.full_name,
      device_user_id: employee.device_user_id,
    },
    working_days:
      counts.present_days +
      counts.incomplete_days +
      counts.leave_days +
      counts.absent_days,
    ...counts,
    leave_by_type: [...leaveByType.values()],
    total_leave_minutes: totalLeaveMinutes,
    absent_dates: absentDates,
    ...totals,
  };
};

module.exports = { addDays, listDates, daysInRange, buildEmployeeRecap };
