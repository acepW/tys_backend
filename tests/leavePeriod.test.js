const test = require("node:test");
const assert = require("node:assert/strict");
const {
  fixedEndDate,
  workingEndDate,
  planLeavePeriod,
  leaveTotalHours,
  leaveWindowForDate,
  scheduleForDate,
} = require("../src/utils/leavePeriod");
const { SEED } = require("../src/models/humanResource/leaveType.model");

const type = (name) => SEED.find((row) => row.name === name);
// Weekend of 2026-12-12/13 and 2026-12-19/20 in the holiday calendar.
const holidays = new Set(["2026-12-12", "2026-12-13", "2026-12-19", "2026-12-20"]);
const schedule = {
  id: 1,
  check_in_time: "08:00:00",
  check_out_time: "17:00:00",
  effective_start_date: "2026-01-01",
  effective_end_date: null,
};

test("fixed end date counts months and days in calendar days, like the form", () => {
  assert.equal(fixedEndDate("2026-01-01", 3, 0), "2026-03-31");
  assert.equal(fixedEndDate("2026-01-01", 1, 15), "2026-02-15");
  assert.equal(fixedEndDate("2026-12-10", 0, 15), "2026-12-24");
});

test("working end date skips holidays", () => {
  // Thu 10, Fri 11, (weekend), Mon 14.
  assert.equal(workingEndDate("2026-12-10", 3, holidays), "2026-12-14");
});

test("a fixed type sets the end date and duration, ignoring what was sent", () => {
  assert.deepEqual(
    planLeavePeriod({ leaveType: type("Marriage Leave"), startDate: "2026-12-10", endDate: "2026-12-30", duration: 9, holidays }),
    { end_date: "2026-12-14", duration: 3 },
  );
  // Counts holidays: calendar days.
  assert.deepEqual(
    planLeavePeriod({ leaveType: type("Umrah Pilgrimage Leave"), startDate: "2026-12-10", holidays }),
    { end_date: "2026-12-18", duration: 9 },
  );
  assert.deepEqual(
    planLeavePeriod({ leaveType: type("Maternity Leave (Wife)"), startDate: "2026-01-01", holidays }),
    { end_date: "2026-03-31", duration: 90 },
  );
});

test("a non-fixed type keeps the sent end date; duration is sent or counted", () => {
  const annual = type("Annual Leave");
  assert.deepEqual(
    planLeavePeriod({ leaveType: annual, startDate: "2026-12-10", endDate: "2026-12-15", holidays }),
    { end_date: "2026-12-15", duration: 4 },
  );
  assert.deepEqual(
    planLeavePeriod({ leaveType: annual, startDate: "2026-12-10", endDate: "2026-12-10", duration: 0.5, holidays }),
    { end_date: "2026-12-10", duration: 0.5 },
  );
  assert.deepEqual(
    planLeavePeriod({ leaveType: type("Hajj Pilgrimage Leave"), startDate: "2026-12-10", endDate: "2026-12-15", holidays }),
    { end_date: "2026-12-15", duration: 6 },
  );
  assert.match(
    planLeavePeriod({ leaveType: annual, startDate: "2026-12-12", endDate: "2026-12-13", holidays }).error,
    /no countable days/,
  );
  // Old requests without a leave type behave like a non-fixed type.
  assert.deepEqual(
    planLeavePeriod({ leaveType: null, startDate: "2026-12-10", endDate: "2026-12-11", holidays }),
    { end_date: "2026-12-11", duration: 2 },
  );
});

test("leave hours follow the work schedule and give holidays no hours", () => {
  const leave = (start_date, end_date, start_time, end_time) => ({ start_date, end_date, start_time, end_time });
  // One day: end − start.
  assert.equal(leaveTotalHours(leave("2026-12-10", "2026-12-10", "13:00", "15:30"), [schedule], holidays), 2.5);
  // Thu 13:00–17:00 (4) + Fri 08:00–17:00 (9) + Mon 08:00–12:00 (4); weekend has no hours.
  assert.equal(leaveTotalHours(leave("2026-12-10", "2026-12-14", "13:00", "12:00"), [schedule], holidays), 17);
  // Without a schedule the form's default 09:00–17:00 applies.
  assert.equal(leaveTotalHours(leave("2026-12-10", "2026-12-11", "09:00", "12:00"), [], holidays), 11);
});

test("leave window per date", () => {
  const leave = { start_date: "2026-12-10", end_date: "2026-12-14", start_time: "13:00:00", end_time: "12:00:00" };
  assert.deepEqual(leaveWindowForDate(leave, "2026-12-10", schedule, holidays), { start: "13:00:00", end: "17:00:00" });
  assert.deepEqual(leaveWindowForDate(leave, "2026-12-11", schedule, holidays), { start: "08:00:00", end: "17:00:00" });
  assert.equal(leaveWindowForDate(leave, "2026-12-12", schedule, holidays), null);
  assert.deepEqual(leaveWindowForDate(leave, "2026-12-14", schedule, holidays), { start: "08:00:00", end: "12:00:00" });
  assert.equal(leaveWindowForDate(leave, "2026-12-15", schedule, holidays), null);
});

test("leave outside the scheduled hours is clipped to them", () => {
  const leave = (start_date, end_date, start_time, end_time) => ({ start_date, end_date, start_time, end_time });
  const late = { ...schedule, check_in_time: "09:00:00", check_out_time: "17:00:00" };
  // 07:00–18:00 on a 09:00–17:00 day is 8 hours of leave.
  assert.deepEqual(
    leaveWindowForDate(leave("2026-12-10", "2026-12-10", "07:00:00", "18:00:00"), "2026-12-10", late, holidays),
    { start: "09:00:00", end: "17:00:00" },
  );
  // Thu 08:00 (→ 09:00) to Fri 17:30 (→ 17:00): 8 + 8.
  assert.equal(leaveTotalHours(leave("2026-12-10", "2026-12-11", "08:00:00", "17:30:00"), [late], holidays), 16);
  // Leave wholly outside working hours has no window.
  assert.equal(
    leaveWindowForDate(leave("2026-12-10", "2026-12-10", "17:30:00", "19:00:00"), "2026-12-10", late, holidays),
    null,
  );
});

test("picks the schedule version covering a date", () => {
  const older = { ...schedule, id: 1, effective_end_date: "2026-06-30" };
  const newer = { ...schedule, id: 2, effective_start_date: "2026-07-01", check_in_time: "09:00:00" };
  assert.equal(scheduleForDate([older, newer], "2026-06-30").id, 1);
  assert.equal(scheduleForDate([older, newer], "2026-07-01").id, 2);
  assert.equal(scheduleForDate([newer], "2026-01-01"), null);
});
