const test = require("node:test");
const assert = require("node:assert/strict");
const { buildEmployeeRecap, daysInRange, listDates } = require("../src/utils/attendanceRecap");

const employee = {
  id: 1,
  employee_code: "EMP-001",
  full_name: "Example",
  device_user_id: "1001",
  hire_date: null,
  termination_date: null,
};
// 2026-11-02 (Mon) .. 2026-11-08 (Sun); Sat/Sun are in the holiday calendar.
const holidayDates = new Set(["2026-11-07", "2026-11-08"]);
const base = {
  employee,
  dateFrom: "2026-11-02",
  dateTo: "2026-11-08",
  today: "2026-12-07",
  holidayDates,
  attendances: [],
  leaves: [],
};
const day = (attendance_date, extra = {}) => ({
  attendance_date,
  status: "present",
  late_minutes: 0,
  early_leave_minutes: 0,
  work_minutes: 480,
  overtime_minutes: 0,
  overtime_hours: 0,
  ...extra,
});

test("lists dates and counts range days", () => {
  assert.deepEqual(listDates("2026-02-27", "2026-03-01"), ["2026-02-27", "2026-02-28", "2026-03-01"]);
  assert.equal(daysInRange("2026-11-01", "2026-11-30"), 30);
});

const leaveTypesById = new Map([
  [1, { id: 1, name: "Unpaid Leave", is_paid: false }],
  [3, { id: 3, name: "Annual Leave", is_paid: true }],
]);
const leaveDay = (attendance_date, extra = {}) => ({
  attendance_date, status: "leave", first_punch_at: null, late_minutes: 0, early_leave_minutes: 0,
  work_minutes: 0, overtime_minutes: 0, overtime_hours: 0, leave_minutes: 540, is_full_day_leave: true,
  id_leave_type: 3, ...extra,
});

test("classifies working days as present, incomplete, leave or absent", () => {
  const recap = buildEmployeeRecap({
    ...base,
    leaveTypesById,
    attendances: [
      day("2026-11-02", { first_punch_at: "x", late_minutes: 12, overtime_minutes: 50, overtime_hours: 0.5 }),
      day("2026-11-03", { first_punch_at: "x", status: "incomplete" }),
      leaveDay("2026-11-04"),
      day("2026-11-07", { first_punch_at: "x", overtime_minutes: 240, overtime_hours: 4 }),
    ],
  });
  assert.equal(recap.present_days, 1);
  assert.equal(recap.incomplete_days, 1);
  assert.equal(recap.leave_days, 1);
  assert.deepEqual(recap.leave_by_type, [{ id_leave_type: 3, name: "Annual Leave", is_paid: true, days: 1 }]);
  assert.equal(recap.absent_days, 2);
  assert.deepEqual(recap.absent_dates, ["2026-11-05", "2026-11-06"]);
  assert.equal(recap.working_days, 5);
  assert.equal(recap.holiday_work_days, 1);
  assert.equal(recap.late_days, 1);
  assert.equal(recap.total_late_minutes, 12);
  assert.equal(recap.total_overtime_minutes, 290);
  assert.equal(recap.total_overtime_hours, 4.5);
});

test("skips dates outside employment and dates not over yet", () => {
  const recap = buildEmployeeRecap({
    ...base,
    employee: { ...employee, hire_date: "2026-11-04", termination_date: "2026-11-06" },
    today: "2026-11-05",
  });
  // 11-04 absent; 11-05 is today (not absent yet); 11-06 is in the future.
  assert.deepEqual(recap.absent_dates, ["2026-11-04"]);
  assert.equal(recap.working_days, 1);
});

test("leave days by type: unpaid, partial-day leave, today and future", () => {
  const recap = buildEmployeeRecap({
    ...base,
    today: "2026-11-05",
    leaveTypesById,
    attendances: [
      leaveDay("2026-11-02", { id_leave_type: 1 }),
      leaveDay("2026-11-03", { id_leave_type: null }),
      // Partial-day leave with punches: present, and counted as partial leave.
      day("2026-11-04", { first_punch_at: "x", leave_minutes: 240, is_full_day_leave: false }),
      // Partial-day leave today without punches: not judged yet.
      leaveDay("2026-11-05", { leave_minutes: 120, is_full_day_leave: false }),
      // Planned leave in the future is not counted.
      leaveDay("2026-11-06"),
    ],
  });
  assert.equal(recap.leave_days, 2);
  assert.equal(recap.unpaid_leave_days, 1);
  assert.deepEqual(recap.leave_by_type, [
    { id_leave_type: 1, name: "Unpaid Leave", is_paid: false, days: 1 },
    { id_leave_type: null, name: "Other", is_paid: null, days: 1 },
  ]);
  assert.equal(recap.present_days, 1);
  assert.equal(recap.partial_leave_days, 2);
  assert.equal(recap.total_leave_minutes, 540 + 540 + 240 + 120);
  assert.deepEqual(recap.absent_dates, []);
  assert.equal(recap.working_days, 3);
});

test("a partial-day leave without any punch is absent once the day is over", () => {
  const recap = buildEmployeeRecap({
    ...base,
    leaveTypesById,
    attendances: [leaveDay("2026-11-02", { leave_minutes: 240, is_full_day_leave: false })],
  });
  assert.equal(recap.leave_days, 0);
  assert.equal(recap.partial_leave_days, 1);
  assert.equal(recap.absent_dates[0], "2026-11-02");
});
