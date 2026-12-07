const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mapPunchType,
  parseAttendancePayload,
  summarizeAttendance,
} = require("../src/utils/zktecoPush");

test("maps ZKTeco attendance states", () => {
  assert.equal(mapPunchType(0), "check_in");
  assert.equal(mapPunchType(1), "check_out");
  assert.equal(mapPunchType(2), "break_out");
  assert.equal(mapPunchType(3), "break_in");
  assert.equal(mapPunchType(4), "overtime_in");
  assert.equal(mapPunchType(5), "overtime_out");
  assert.equal(mapPunchType(99), "unknown");
});

test("parses tab-separated ATTLOG payload and creates stable event keys", () => {
  const body = "1001\t2026-09-16 08:01:02\t0\t15\t0\t0";
  const first = parseAttendancePayload(body, "SF2A001", "+07:00");
  const repeated = parseAttendancePayload(body, "SF2A001", "+07:00");

  assert.equal(first.events.length, 1);
  assert.equal(first.invalidLines.length, 0);
  assert.equal(first.events[0].punchType, "check_in");
  assert.equal(first.events[0].attendanceDate, "2026-09-16");
  assert.equal(first.events[0].eventKey, repeated.events[0].eventKey);
});

test("rebuilds a daily summary when offline logs arrive out of order", () => {
  const logs = [
    { occurred_at: new Date("2026-09-16T17:00:00+07:00"), punch_type: "check_out" },
    { occurred_at: new Date("2026-09-16T12:30:00+07:00"), punch_type: "break_in" },
    { occurred_at: new Date("2026-09-16T08:00:00+07:00"), punch_type: "check_in" },
    { occurred_at: new Date("2026-09-16T12:00:00+07:00"), punch_type: "break_out" },
  ];

  const summary = summarizeAttendance(logs);
  assert.equal(summary.status, "present");
  assert.equal(summary.work_minutes, 510);
  assert.equal(summary.first_punch_at, logs[2].occurred_at);
  assert.equal(summary.last_punch_at, logs[0].occurred_at);
});

test("treats an empty punch state as unknown, not check_in", () => {
  const { events } = parseAttendancePayload(
    "1001\t2026-09-16 08:01:02\t\t15\t0",
    "SF2A001",
    "+07:00",
  );
  assert.equal(events[0].punchState, null);
  assert.equal(events[0].punchType, "unknown");
});

test("a check-out earlier than the check-in is not a present day", () => {
  const summary = summarizeAttendance([
    { occurred_at: new Date("2026-09-16T08:00:00+07:00"), punch_type: "check_out" },
    { occurred_at: new Date("2026-09-16T17:00:00+07:00"), punch_type: "check_in" },
  ]);
  assert.equal(summary.status, "incomplete");
  assert.equal(summary.work_minutes, 0);
});

const schedule = { id: 7, check_in_time: "08:00:00", check_out_time: "17:00:00" };
const at = (time) => new Date(`2026-09-16T${time}+07:00`);
const summarizeDay = (punches) =>
  summarizeAttendance(
    punches.map(([time, punch_type]) => ({ occurred_at: at(time), punch_type })),
    { schedule, attendanceDate: "2026-09-16", timezoneOffset: "+07:00" },
  );

test("counts late minutes against the work schedule", () => {
  const late = summarizeDay([["08:17:40", "check_in"], ["17:00:00", "check_out"]]);
  assert.equal(late.late_minutes, 17);
  assert.equal(late.id_work_schedule, 7);

  const onTime = summarizeDay([["07:55:00", "check_in"], ["17:00:00", "check_out"]]);
  assert.equal(onTime.late_minutes, 0);
});

test("counts early-leave minutes before the scheduled check-out", () => {
  const summary = summarizeDay([["08:00:00", "check_in"], ["16:30:00", "check_out"]]);
  assert.equal(summary.early_leave_minutes, 30);
  assert.equal(summary.overtime_minutes, 0);
  assert.equal(summary.overtime_hours, 0);
});

test("overtime starts at the scheduled check-out, in 30-minute blocks rounded down", () => {
  const cases = [
    ["17:20:00", 20, 0],
    ["17:29:59", 29, 0],
    ["17:30:00", 30, 0.5],
    ["17:50:00", 50, 0.5],
    ["18:00:00", 60, 1],
    ["19:45:00", 165, 2.5],
  ];
  for (const [checkOut, minutes, hours] of cases) {
    const summary = summarizeDay([["08:00:00", "check_in"], [checkOut, "check_out"]]);
    assert.equal(summary.overtime_minutes, minutes, checkOut);
    assert.equal(summary.overtime_hours, hours, checkOut);
  }
});

test("an overtime-out punch after check-out ends the overtime", () => {
  const summary = summarizeDay([
    ["08:00:00", "check_in"],
    ["17:05:00", "check_out"],
    ["17:10:00", "overtime_in"],
    ["19:10:00", "overtime_out"],
  ]);
  assert.equal(summary.overtime_minutes, 130);
  assert.equal(summary.overtime_hours, 2);
});

test("no overtime without a check-in, and no late/overtime without a schedule", () => {
  const lonelyExit = summarizeDay([["20:00:00", "check_out"]]);
  assert.equal(lonelyExit.overtime_minutes, 0);

  const noSchedule = summarizeAttendance([
    { occurred_at: at("09:00:00"), punch_type: "check_in" },
    { occurred_at: at("20:00:00"), punch_type: "check_out" },
  ]);
  assert.equal(noSchedule.late_minutes, 0);
  assert.equal(noSchedule.overtime_hours, 0);
  assert.equal(noSchedule.id_work_schedule, null);
});

test("reads schedule times in the device timezone", () => {
  const summary = summarizeAttendance(
    [
      { occurred_at: new Date("2026-09-16T08:10:00+08:00"), punch_type: "check_in" },
      { occurred_at: new Date("2026-09-16T17:00:00+08:00"), punch_type: "check_out" },
    ],
    { schedule, attendanceDate: "2026-09-16", timezoneOffset: "+08:00" },
  );
  assert.equal(summary.late_minutes, 10);
  assert.equal(summary.overtime_minutes, 0);
});

test("on a holiday all worked time is overtime, with no late or early leave", () => {
  const summary = summarizeAttendance(
    [
      { occurred_at: at("09:30:00"), punch_type: "check_in" },
      { occurred_at: at("13:10:00"), punch_type: "check_out" },
    ],
    { schedule, attendanceDate: "2026-09-16", timezoneOffset: "+07:00", isHoliday: true },
  );
  assert.equal(summary.is_holiday, true);
  assert.equal(summary.late_minutes, 0);
  assert.equal(summary.early_leave_minutes, 0);
  assert.equal(summary.overtime_minutes, 220);
  assert.equal(summary.overtime_hours, 3.5);

  const noSchedule = summarizeAttendance(
    [
      { occurred_at: at("09:00:00"), punch_type: "check_in" },
      { occurred_at: at("09:20:00"), punch_type: "check_out" },
    ],
    { attendanceDate: "2026-09-16", isHoliday: true },
  );
  assert.equal(noSchedule.overtime_minutes, 20);
  assert.equal(noSchedule.overtime_hours, 0);
});

const withLeave = (punches, leaveWindows) =>
  summarizeAttendance(
    punches.map(([time, punch_type]) => ({ occurred_at: at(time), punch_type })),
    { schedule, attendanceDate: "2026-09-16", timezoneOffset: "+07:00", leaveWindows },
  );

test("a full-day leave without punches is a leave day", () => {
  const summary = withLeave([], [{ start: "08:00:00", end: "17:00:00" }]);
  assert.equal(summary.status, "leave");
  assert.equal(summary.is_full_day_leave, true);
  assert.equal(summary.leave_minutes, 540);
  assert.equal(summary.late_minutes, 0);
  assert.equal(summary.work_minutes, 0);
});

test("overlapping leaves on the same hours count once", () => {
  const duplicate = withLeave([], [
    { start: "08:00:00", end: "17:00:00" },
    { start: "08:00:00", end: "17:00:00" },
  ]);
  assert.equal(duplicate.leave_minutes, 540);

  const halves = withLeave([], [
    { start: "12:00:00", end: "17:00:00" },
    { start: "08:00:00", end: "13:00:00" },
  ]);
  assert.equal(halves.leave_minutes, 540);
  assert.equal(halves.is_full_day_leave, true);
});

test("leave covering the morning is not late", () => {
  const summary = withLeave([["10:10:00", "check_in"], ["17:00:00", "check_out"]], [{ start: "08:00:00", end: "10:00:00" }]);
  assert.equal(summary.late_minutes, 10);
  assert.equal(summary.is_full_day_leave, false);
  assert.equal(summary.status, "present");
});

test("leave covering the afternoon is not early leave", () => {
  const summary = withLeave([["07:58:00", "check_in"], ["12:55:00", "check_out"]], [{ start: "13:00:00", end: "17:00:00" }]);
  assert.equal(summary.early_leave_minutes, 5);
  assert.equal(summary.status, "present");
});

test("check-in then leave until the end of the day without check-out is present", () => {
  const summary = withLeave([["07:58:00", "check_in"]], [{ start: "13:00:00", end: "17:00:00" }]);
  assert.equal(summary.status, "present");
  assert.equal(summary.early_leave_minutes, 0);
  assert.equal(summary.work_minutes, 302); // 07:58–13:00
  // Leave that ends before the scheduled check-out does not excuse a missing check-out.
  assert.equal(withLeave([["07:58:00", "check_in"]], [{ start: "13:00:00", end: "15:00:00" }]).status, "incomplete");
});

test("leave hours between check-in and check-out are not work; overtime ignores leave", () => {
  const summary = withLeave([["08:00:00", "check_in"], ["18:00:00", "check_out"]], [{ start: "13:00:00", end: "15:00:00" }]);
  assert.equal(summary.leave_minutes, 120);
  assert.equal(summary.work_minutes, 600 - 120);
  assert.equal(summary.overtime_minutes, 60);
  assert.equal(summary.overtime_hours, 1);
});

test("a full-day leave with punches counts the punches", () => {
  const summary = withLeave([["08:30:00", "check_in"], ["16:00:00", "check_out"]], [{ start: "08:00:00", end: "17:00:00" }]);
  assert.equal(summary.status, "present");
  assert.equal(summary.is_full_day_leave, true);
  assert.equal(summary.late_minutes, 0);
  assert.equal(summary.early_leave_minutes, 0);
  // The punches count as work: 08:30–16:00.
  assert.equal(summary.work_minutes, 450);
});
