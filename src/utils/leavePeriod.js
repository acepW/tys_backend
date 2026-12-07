// Leave period rules shared by leave requests and attendance.
//
// A leave runs from start_date at start_time (first day) to end_date at
// end_time (last day); the days in between are whole working days. Dates in
// `holidays` (a Set of YYYY-MM-DD from the holiday calendar, weekends
// included) are skipped when the leave type does not count holidays, and they
// never carry leave hours.

const { addDays, listDates } = require("./attendanceRecap");

// Working hours used when no work schedule covers a date; the same default the
// leave form used before it read the work schedule.
const DEFAULT_SCHEDULE = { check_in_time: "09:00:00", check_out_time: "17:00:00" };

const isFixedType = (leaveType) =>
  Boolean(leaveType && (leaveType.fixed_months || leaveType.fixed_days));

const minutesOfTime = (time) => {
  const [hours, minutes, seconds = 0] = String(time).split(":").map(Number);
  return hours * 60 + minutes + seconds / 60;
};

// start + months + days − 1 (calendar), e.g. 2026-01-01 + 1 month 15 days =
// 2026-02-15. Same arithmetic as the form, including month overflow.
const fixedEndDate = (startDate, months = 0, days = 0) => {
  const [year, month, day] = startDate.split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1 + (months || 0), day + (days || 0)));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
};

// Date of the Nth day from startDate (included) that is not a holiday.
const workingEndDate = (startDate, days, holidays) => {
  let counted = 0;
  let date = startDate;
  for (let guard = 0; guard < 1000; guard += 1, date = addDays(date, 1)) {
    if (holidays.has(date)) continue;
    counted += 1;
    if (counted === days) return date;
  }
  return null;
};

// Inclusive day count; holidays are left out when skipHolidays is true.
const countLeaveDays = (startDate, endDate, holidays, skipHolidays) =>
  listDates(startDate, endDate).filter(
    (date) => !(skipHolidays && holidays.has(date)),
  ).length;

/**
 * End date and duration of a leave. A fixed type sets both from startDate (the
 * sent end date and duration are ignored); otherwise the sent end date is kept
 * and the duration is the sent one or the day count.
 * Returns { end_date, duration } or { error }.
 */
const planLeavePeriod = ({ leaveType, startDate, endDate, duration, holidays }) => {
  const skipHolidays = !leaveType?.count_holidays;

  if (isFixedType(leaveType)) {
    const months = leaveType.fixed_months || 0;
    const days = leaveType.fixed_days || 0;
    const end =
      skipHolidays && !months
        ? workingEndDate(startDate, days, holidays)
        : fixedEndDate(startDate, months, days);
    if (!end) return { error: "Could not determine the end date of this leave" };
    return {
      end_date: end,
      duration: countLeaveDays(startDate, end, holidays, skipHolidays),
    };
  }

  if (endDate < startDate) return { error: "end_date must not be before start_date" };
  if (duration !== undefined && duration !== null) {
    return { end_date: endDate, duration: Number(duration) };
  }
  const counted = countLeaveDays(startDate, endDate, holidays, skipHolidays);
  if (counted === 0) {
    return {
      error:
        "The selected dates contain no countable days (all are holidays/weekends in the calendar)",
    };
  }
  return { end_date: endDate, duration: counted };
};

// Work schedule version covering a date, from rows of work_schedules.
const scheduleForDate = (schedules, date) =>
  schedules
    .filter(
      (schedule) =>
        schedule.effective_start_date <= date &&
        (!schedule.effective_end_date || schedule.effective_end_date >= date),
    )
    .sort((left, right) =>
      right.effective_start_date.localeCompare(left.effective_start_date),
    )[0] || null;

/**
 * Leave window on one date, in local HH:mm:ss: the first day starts at
 * start_time, the last day ends at end_time, other days follow the schedule.
 * Old requests without times cover whole scheduled days. The window is
 * clipped to the scheduled hours: leave outside working hours is not leave.
 * Null on a holiday or when nothing is left.
 */
const leaveWindowForDate = (leave, date, schedule, holidays) => {
  if (date < leave.start_date || date > leave.end_date || holidays.has(date)) return null;
  const hours = schedule || DEFAULT_SCHEDULE;
  const later = (left, right) => (minutesOfTime(left) >= minutesOfTime(right) ? left : right);
  const earlier = (left, right) => (minutesOfTime(left) <= minutesOfTime(right) ? left : right);
  const start =
    date === leave.start_date && leave.start_time
      ? later(leave.start_time, hours.check_in_time)
      : hours.check_in_time;
  const end =
    date === leave.end_date && leave.end_time
      ? earlier(leave.end_time, hours.check_out_time)
      : hours.check_out_time;
  if (minutesOfTime(end) <= minutesOfTime(start)) return null;
  return { start, end };
};

/**
 * Leave hours: the sum of each non-holiday day's window, within the
 * scheduled hours. One day is end_time − start_time; on more days the first day runs to the scheduled
 * check-out, the middle days are whole scheduled days and the last day runs
 * from the scheduled check-in.
 */
const leaveTotalHours = (leave, schedules, holidays) => {
  let minutes = 0;
  for (const date of listDates(leave.start_date, leave.end_date)) {
    const window = leaveWindowForDate(
      leave,
      date,
      scheduleForDate(schedules, date),
      holidays,
    );
    if (window) minutes += minutesOfTime(window.end) - minutesOfTime(window.start);
  }
  return Math.round((minutes / 60) * 100) / 100;
};

module.exports = {
  DEFAULT_SCHEDULE,
  countLeaveDays,
  fixedEndDate,
  isFixedType,
  leaveTotalHours,
  leaveWindowForDate,
  minutesOfTime,
  planLeavePeriod,
  scheduleForDate,
  workingEndDate,
};
