const test = require("node:test");
const assert = require("node:assert/strict");
const attendanceService = require("../src/services/humanResource/attendance.service");

// In-memory stand-ins for one database's models, enough for _rebuildSummary.
function fakeModels({ logs = [], leaves = [], holidays = [], summary = null }) {
  const state = { summary, destroyed: false };
  const row = (data) => ({
    ...data,
    update: async (values) => { Object.assign(state.summary, values); },
    destroy: async () => { state.destroyed = true; state.summary = null; },
  });
  return {
    state,
    AttendanceLog: { findAll: async () => logs },
    WorkSchedule: {
      findOne: async () => ({ id: 1, check_in_time: "08:00:00", check_out_time: "17:00:00" }),
    },
    Holiday: { findOne: async ({ where }) => (holidays.includes(where.holiday_date) ? { id: 9 } : null) },
    AttendanceDevice: { findByPk: async () => ({ timezone_offset: "+07:00" }) },
    LeaveRequest: { findAll: async () => leaves },
    Attendance: {
      findOne: async () => (state.summary ? row(state.summary) : null),
      create: async (data) => { state.summary = { ...data }; return data; },
    },
  };
}

const leave = {
  id: 21, id_leave_type: 3, id_hr_decision_leave_type: null,
  start_date: "2026-12-10", end_date: "2026-12-14", start_time: "13:00:00", end_time: "12:00:00",
};

test("an approved leave becomes a leave row on each working day", async () => {
  const first = fakeModels({ leaves: [leave] });
  await attendanceService._rebuildSummary(first, null, 7, "2026-12-10");
  assert.equal(first.state.summary.status, "leave");
  assert.deepEqual(
    [first.state.summary.id_leave_request, first.state.summary.id_leave_type,
      first.state.summary.leave_start_time, first.state.summary.leave_end_time,
      first.state.summary.leave_minutes, first.state.summary.is_full_day_leave],
    [21, 3, "13:00:00", "17:00:00", 240, false],
  );

  const middle = fakeModels({ leaves: [leave] });
  await attendanceService._rebuildSummary(middle, null, 7, "2026-12-11");
  assert.equal(middle.state.summary.is_full_day_leave, true);

  // No row on a holiday inside the leave.
  const weekend = fakeModels({ leaves: [leave], holidays: ["2026-12-12"] });
  await attendanceService._rebuildSummary(weekend, null, 7, "2026-12-12");
  assert.equal(weekend.state.summary, null);
});

test("HR's decided type is used, and a day without punches or leave loses its row", async () => {
  const decided = fakeModels({ leaves: [{ ...leave, id_hr_decision_leave_type: 1 }] });
  await attendanceService._rebuildSummary(decided, null, 7, "2026-12-11");
  assert.equal(decided.state.summary.id_leave_type, 1);

  const stale = fakeModels({ summary: { status: "leave" } });
  await attendanceService._rebuildSummary(stale, null, 7, "2026-12-11");
  assert.equal(stale.state.destroyed, true);
});

test("punches and leave on the same day are combined", async () => {
  const models = fakeModels({
    leaves: [leave],
    logs: [{ occurred_at: new Date("2026-12-10T07:58:00+07:00"), punch_type: "check_in", id_attendance_device: 1 }],
  });
  await attendanceService._rebuildSummary(models, null, 7, "2026-12-10");
  assert.equal(models.state.summary.status, "present");
  assert.equal(models.state.summary.id_leave_request, 21);
  assert.equal(models.state.summary.work_minutes, 302);
});
