const crypto = require("crypto");
const { DEFAULT_SCHEDULE } = require("./leavePeriod");

const PUNCH_TYPES = {
  0: "check_in",
  1: "check_out",
  2: "break_out",
  3: "break_in",
  4: "overtime_in",
  5: "overtime_out",
};

// Number(null) and Number("") are 0 (check_in), so a missing state is checked first.
const mapPunchType = (state) =>
  state === null || state === undefined || String(state).trim() === ""
    ? "unknown"
    : PUNCH_TYPES[Number(state)] || "unknown";

const normalizeBody = (body) => {
  if (Buffer.isBuffer(body)) return body.toString("utf8");
  if (typeof body === "string") return body;
  if (!body || typeof body !== "object") return "";
  return Object.entries(body)
    .map(([key, value]) => (value === "" ? key : `${key}=${value}`))
    .join("\n");
};

const parseTimestamp = (value, timezoneOffset = "+07:00") => {
  const normalized = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(normalized)) {
    return null;
  }

  const date = new Date(`${normalized.replace(" ", "T")}${timezoneOffset}`);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Number("") and Number(" ") are 0, which would turn an empty punch state
// into check_in; an empty field means the device sent no value.
const toIntegerOrNull = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isInteger(number) ? number : null;
};

const parseAttendanceLine = (
  line,
  serialNumber,
  timezoneOffset = "+07:00",
) => {
  const rawPayload = String(line || "").trim();
  if (!rawPayload) return null;

  const usesTabs = rawPayload.includes("\t");
  const fields = usesTabs ? rawPayload.split("\t") : rawPayload.split(/\s+/);
  if (fields.length < 3) return null;

  const deviceUserId = String(fields[0] || "").trim();
  const timestamp = usesTabs ? fields[1] : `${fields[1]} ${fields[2]}`;
  const punchStateIndex = usesTabs ? 2 : 3;
  const verifyModeIndex = usesTabs ? 3 : 4;
  const workCodeIndex = usesTabs ? 4 : 5;
  const occurredAt = parseTimestamp(timestamp, timezoneOffset);
  if (!deviceUserId || !occurredAt) return null;

  const punchState = toIntegerOrNull(fields[punchStateIndex]);
  const verifyMode = toIntegerOrNull(fields[verifyModeIndex]);
  const workCode = fields[workCodeIndex]
    ? String(fields[workCodeIndex]).trim()
    : null;
  const attendanceDate = timestamp.slice(0, 10);
  const normalizedEvent = [
    serialNumber,
    deviceUserId,
    timestamp,
    punchState ?? "",
    verifyMode ?? "",
    workCode || "",
  ].join("|");

  return {
    deviceUserId,
    attendanceDate,
    occurredAt,
    punchState,
    punchType: mapPunchType(punchState),
    verifyMode,
    workCode,
    rawPayload,
    eventKey: crypto.createHash("sha256").update(normalizedEvent).digest("hex"),
  };
};

const parseAttendancePayload = (
  body,
  serialNumber,
  timezoneOffset = "+07:00",
) => {
  const text = normalizeBody(body).replace(/^ATTLOG\s*/i, "");
  const events = [];
  const invalidLines = [];

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const event = parseAttendanceLine(line, serialNumber, timezoneOffset);
    if (event) events.push(event);
    else invalidLines.push(line);
  }

  return { events, invalidLines };
};

// Overtime is paid in 30-minute blocks, rounded down: 20 minutes is nothing,
// 50 minutes is 0.5 hour.
const OVERTIME_BLOCK_MINUTES = 30;

const minutesBetween = (from, to) =>
  Math.floor((new Date(to) - new Date(from)) / 60000);

const overtimeHoursFromMinutes = (minutes) =>
  (Math.floor(Math.max(minutes, 0) / OVERTIME_BLOCK_MINUTES) *
    OVERTIME_BLOCK_MINUTES) /
  60;

// Schedule times are local wall-clock times ("08:00:00") on attendanceDate.
const scheduleMoment = (attendanceDate, time, timezoneOffset) =>
  new Date(`${attendanceDate}T${time}${timezoneOffset}`);

// Sorted, non-overlapping [start, end] intervals: two approved leaves on the
// same hours (e.g. a duplicate request) count once.
const mergeIntervals = (intervals) => {
  const merged = [];
  for (const [start, end] of [...intervals].sort((x, y) => x[0] - y[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      if (end > last[1]) last[1] = end;
    } else if (end > start) {
      merged.push([start, end]);
    }
  }
  return merged;
};

// Minutes of [from, to) covered by the leave intervals (merged, no overlap).
const leaveOverlapMinutes = (from, to, intervals) => {
  if (!from || !to) return 0;
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();
  let ms = 0;
  for (const [leaveStart, leaveEnd] of intervals) {
    ms += Math.max(0, Math.min(end, leaveEnd.getTime()) - Math.max(start, leaveStart.getTime()));
  }
  return Math.floor(ms / 60000);
};

/**
 * Builds the daily summary from one employee's punches on one date.
 * With a work schedule it also computes late, early-leave and overtime
 * minutes against the schedule's check-in/check-out time. On a holiday there
 * is no late or early leave, and all time from check-in to the last exit
 * punch is overtime, with or without a schedule.
 *
 * leaveWindows are the approved leave hours on this (non-holiday) date, as
 * local { start, end } times. Late and early-leave minutes covered by leave do
 * not count, leave hours between check-in and check-out are not work, and a
 * check-in followed by leave until the scheduled check-out is a present day.
 * Without punches the day is a "leave" day. Overtime ignores leave.
 */
const summarizeAttendance = (
  logs,
  {
    schedule = null,
    attendanceDate = null,
    timezoneOffset = "+07:00",
    isHoliday = false,
    leaveWindows = [],
  } = {},
) => {
  const sorted = [...logs].sort(
    (left, right) => new Date(left.occurred_at) - new Date(right.occurred_at),
  );
  const firstOf = (type) => sorted.find((log) => log.punch_type === type)?.occurred_at || null;
  const lastOf = (type) => {
    const matching = sorted.filter((log) => log.punch_type === type);
    return matching.length > 0 ? matching[matching.length - 1].occurred_at : null;
  };

  // Leave windows as instants, read against the schedule (or the default
  // working hours when no schedule covers the date).
  const windows = isHoliday || !attendanceDate ? [] : leaveWindows;
  const leaveHours = schedule || DEFAULT_SCHEDULE;
  const intervals = mergeIntervals(
    windows.map((window) => [
      scheduleMoment(attendanceDate, window.start, timezoneOffset),
      scheduleMoment(attendanceDate, window.end, timezoneOffset),
    ]),
  );
  const dayStart = windows.length
    ? scheduleMoment(attendanceDate, leaveHours.check_in_time, timezoneOffset)
    : null;
  const dayEnd = windows.length
    ? scheduleMoment(attendanceDate, leaveHours.check_out_time, timezoneOffset)
    : null;
  const leaveMinutes = intervals.reduce(
    (total, [start, end]) => total + minutesBetween(start, end),
    0,
  );
  const isFullDayLeave = intervals.some(
    ([start, end]) => start <= dayStart && end >= dayEnd,
  );
  const leaveFields = {
    leave_minutes: leaveMinutes,
    is_full_day_leave: isFullDayLeave,
  };

  const checkInAt = firstOf("check_in");
  const checkOutAt = lastOf("check_out");
  const breakOutAt = firstOf("break_out");
  const breakInAt = lastOf("break_in");
  const overtimeOutAt = lastOf("overtime_out");
  const hasWorkPeriod = Boolean(
    checkInAt && checkOutAt && new Date(checkOutAt) >= new Date(checkInAt),
  );
  // Checked in, no valid check-out, and on leave from after the check-in to
  // the end of the working day: the employee came in and then left on leave.
  const leftOnLeave =
    !hasWorkPeriod && checkInAt
      ? intervals
          .filter(([start, end]) => start >= new Date(checkInAt) && end >= dayEnd)
          .map(([start]) => start)
          .sort((left, right) => left - right)[0] || null
      : null;
  const workUntil = hasWorkPeriod ? checkOutAt : leftOnLeave;
  let workMinutes = 0;

  if (workUntil) {
    workMinutes = minutesBetween(checkInAt, workUntil);
    if (
      breakOutAt &&
      breakInAt &&
      new Date(breakInAt) >= new Date(breakOutAt) &&
      new Date(breakInAt) <= new Date(workUntil)
    ) {
      workMinutes -= minutesBetween(breakOutAt, breakInAt);
    }
    // Partial leave between check-in and check-out is not work. A full-day
    // leave with punches means the employee came in anyway: count the punches.
    if (!isFullDayLeave) {
      workMinutes -= leaveOverlapMinutes(checkInAt, workUntil, intervals);
    }
    workMinutes = Math.max(workMinutes, 0);
  }

  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let overtimeMinutes = 0;

  // The last exit punch (check-out or overtime-out). Overtime needs a
  // check-in, so a lone exit punch does not produce overtime.
  const exitPunches = [checkOutAt, overtimeOutAt].filter(
    (value) => value && checkInAt && new Date(value) >= new Date(checkInAt),
  );
  const workEndAt =
    exitPunches.length > 0
      ? exitPunches.reduce((latest, value) =>
          new Date(value) > new Date(latest) ? value : latest,
        )
      : null;

  if (isHoliday) {
    if (workEndAt) overtimeMinutes = minutesBetween(checkInAt, workEndAt);
  } else if (schedule && attendanceDate) {
    const scheduledIn = scheduleMoment(
      attendanceDate,
      schedule.check_in_time,
      timezoneOffset,
    );
    const scheduledOut = scheduleMoment(
      attendanceDate,
      schedule.check_out_time,
      timezoneOffset,
    );

    if (checkInAt && new Date(checkInAt) > scheduledIn) {
      lateMinutes = Math.max(
        minutesBetween(scheduledIn, checkInAt) -
          leaveOverlapMinutes(scheduledIn, checkInAt, intervals),
        0,
      );
    }
    if (hasWorkPeriod && new Date(checkOutAt) < scheduledOut) {
      earlyLeaveMinutes = Math.max(
        minutesBetween(checkOutAt, scheduledOut) -
          leaveOverlapMinutes(checkOutAt, scheduledOut, intervals),
        0,
      );
    }
    // Overtime runs from the scheduled check-out time to the last exit punch.
    if (workEndAt) {
      overtimeMinutes = Math.max(minutesBetween(scheduledOut, workEndAt), 0);
    }
  }

  let status = "incomplete";
  // A check-out earlier than the check-in is a wrong punch, not a full day.
  if (hasWorkPeriod || leftOnLeave) status = "present";
  else if (sorted.length === 0 && intervals.length > 0) status = "leave";

  return {
    check_in_at: checkInAt,
    check_out_at: checkOutAt,
    break_out_at: breakOutAt,
    break_in_at: breakInAt,
    overtime_in_at: firstOf("overtime_in"),
    overtime_out_at: overtimeOutAt,
    first_punch_at: sorted[0]?.occurred_at || null,
    last_punch_at: sorted[sorted.length - 1]?.occurred_at || null,
    work_minutes: workMinutes,
    id_work_schedule: schedule?.id ?? null,
    is_holiday: Boolean(isHoliday),
    late_minutes: lateMinutes,
    early_leave_minutes: earlyLeaveMinutes,
    overtime_minutes: overtimeMinutes,
    overtime_hours: overtimeHoursFromMinutes(overtimeMinutes),
    ...leaveFields,
    status,
  };
};

module.exports = {
  OVERTIME_BLOCK_MINUTES,
  mapPunchType,
  overtimeHoursFromMinutes,
  parseAttendanceLine,
  parseAttendancePayload,
  summarizeAttendance,
};
