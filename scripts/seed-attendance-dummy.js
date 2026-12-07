// Dummy attendance and leave data for the frontend (2026-12-07): one existing
// employee per condition in November 2026, on both databases.
//
//   node scripts/seed-attendance-dummy.js          add the data
//   node scripts/seed-attendance-dummy.js --clean  remove it again
//
// Employees are only referenced, never changed. Punches go through the real
// ZKTeco ingest path (work_code "DUMMY"); leave requests are written as already
// decided (reason starts with "[DUMMY]") with their approval history. The
// device's last_seen_at / last_ip_address are restored after the ingest.
const { models, db1, db2 } = require("../src/models");
const attendanceService = require("../src/services/humanResource/attendance.service");
const leaveRequestService = require("../src/services/humanResource/leaveRequest.service");
const { listDates } = require("../src/utils/attendanceRecap");
const { scheduleForDate } = require("../src/utils/leavePeriod");

const MARK = "DUMMY";
const REASON = `[${MARK}]`;
const SERIAL = "NYU7255002167";
const MONTH_FROM = "2026-11-01";
const MONTH_TO = "2026-11-30";
// Recalculate far enough to cover the maternity leave that runs into 2027.
const RECALC_TO = "2027-03-31";
const REQUESTER = 1;

const IN = 0;
const OUT = 1;
const OT_IN = 4;
const OT_OUT = 5;

const APPROVED = [
  "approved supervisor",
  "approved hr",
  "approved spv hr",
  "approved manager hr",
  "approved director",
];
const SKD = ["doctor letter submitted", "verified hr"];

// Each condition: employee id, what it shows, punch changes and leave.
// days: date → punches ([] = no punches that day); skip: dates without the
// normal punches; extra: punches on non-working days.
const CONDITIONS = [
  { id: 7, label: "Hadir tepat waktu sebulan penuh (pembanding)" },
  {
    id: 8,
    label: "Terlambat",
    days: {
      "2026-11-03": [["08:15", IN], ["17:04", OUT]],
      "2026-11-10": [["09:25", IN], ["17:06", OUT]],
      "2026-11-17": [["09:47", IN], ["17:03", OUT]],
      "2026-11-24": [["10:05", IN], ["17:08", OUT]],
    },
  },
  {
    id: 9,
    label: "Pulang cepat",
    days: {
      "2026-11-12": [["08:54", IN], ["16:30", OUT]],
      "2026-11-19": [["08:51", IN], ["15:45", OUT]],
    },
  },
  {
    id: 10,
    label: "Lembur (blok 30 menit, dibulatkan ke bawah)",
    days: {
      "2026-11-11": [["08:53", IN], ["18:50", OUT]],
      "2026-11-13": [["08:55", IN], ["17:20", OUT]],
      "2026-11-18": [["08:52", IN], ["17:02", OUT], ["17:30", OT_IN], ["20:10", OT_OUT]],
    },
  },
  {
    id: 11,
    label: "Tidak lengkap (lupa check-out / lupa check-in)",
    days: {
      "2026-11-16": [["08:56", IN]],
      "2026-11-25": [["17:07", OUT]],
    },
  },
  {
    id: 12,
    label: "Tidak hadir tanpa keterangan",
    days: { "2026-11-09": [], "2026-11-10": [], "2026-11-20": [] },
  },
  {
    id: 13,
    label: "Masuk di hari libur (Sabtu dan Minggu)",
    extra: {
      "2026-11-21": [["09:00", IN], ["13:10", OUT]],
      "2026-11-29": [["08:58", IN], ["11:40", OUT]],
    },
  },
  {
    id: 14,
    label: "Sick Leave 3 hari penuh, melewati akhir pekan",
    leave: {
      id_leave_type: 2,
      start_date: "2026-11-12",
      end_date: "2026-11-16",
      start_time: "09:00:00",
      end_time: "17:00:00",
      sick_letter_status: "doctor letter",
    },
  },
  {
    id: 15,
    label: "Izin pagi 09:00–11:00, check-in 11:05",
    days: { "2026-11-18": [["11:05", IN], ["17:04", OUT]] },
    leave: {
      id_leave_type: 3,
      start_date: "2026-11-18",
      end_date: "2026-11-18",
      start_time: "09:00:00",
      end_time: "11:00:00",
    },
  },
  {
    id: 16,
    label: "Izin siang 13:00–17:00, check-in lalu pergi tanpa check-out",
    days: { "2026-11-19": [["08:55", IN]] },
    leave: {
      id_leave_type: 3,
      start_date: "2026-11-19",
      end_date: "2026-11-19",
      start_time: "13:00:00",
      end_time: "17:00:00",
    },
  },
  {
    id: 17,
    label: "Izin sebagian hari tanpa punch sama sekali",
    days: { "2026-11-20": [] },
    leave: {
      id_leave_type: 3,
      start_date: "2026-11-20",
      end_date: "2026-11-20",
      start_time: "13:00:00",
      end_time: "17:00:00",
    },
  },
  {
    id: 18,
    label: "Unpaid Leave 2 hari",
    leave: {
      id_leave_type: 1,
      start_date: "2026-11-23",
      end_date: "2026-11-24",
      start_time: "09:00:00",
      end_time: "17:00:00",
    },
  },
  {
    id: 19,
    label: "Izin menikah (jenis tetap 3 hari), tanggal selesai otomatis",
    leave: {
      id_leave_type: 5,
      start_date: "2026-11-26",
      start_time: "09:00:00",
      end_time: "17:00:00",
    },
  },
  {
    id: 20,
    label: "Cuti melahirkan 3 bulan, berlanjut sampai 2027",
    leave: {
      id_leave_type: 4,
      start_date: "2026-11-16",
      start_time: "09:00:00",
      end_time: "17:00:00",
    },
  },
  {
    id: 22,
    label: "Izin sehari penuh tapi ternyata masuk",
    days: { "2026-11-10": [["08:57", IN], ["17:03", OUT]] },
    leave: {
      id_leave_type: 3,
      start_date: "2026-11-10",
      end_date: "2026-11-10",
      start_time: "09:00:00",
      end_time: "17:00:00",
    },
  },
  {
    id: 23,
    label: "Alur SKD: ajukan Sick Leave, HR putuskan Annual Leave",
    leave: {
      id_leave_type: 2,
      start_date: "2026-11-05",
      end_date: "2026-11-06",
      start_time: "09:00:00",
      end_time: "17:00:00",
      sick_letter_status: "referral letter",
      id_hr_decision_leave_type: 3,
    },
  },
  {
    id: 24,
    label: "Izin masih menunggu persetujuan (tidak masuk absensi)",
    days: { "2026-11-26": [], "2026-11-27": [] },
    leave: {
      id_leave_type: 3,
      start_date: "2026-11-26",
      end_date: "2026-11-27",
      start_time: "09:00:00",
      end_time: "17:00:00",
      status: "request supervisor",
    },
  },
  { id: 6, label: "Karyawan baru (mulai kerja 2026-11-23)" },
];

const pad = (value) => String(value).padStart(2, "0");
const minutesOf = (time) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};
const timeOf = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
// Small, repeatable variation so normal days don't all look the same.
const jitter = (employeeId, date, salt) =>
  (employeeId * 31 + Number(date.slice(8)) * 17 + salt * 7) % 9;

const normalDay = (employeeId, date, schedule) => [
  [timeOf(minutesOf(schedule.check_in_time) - 10 + jitter(employeeId, date, 1)), IN],
  [timeOf(minutesOf(schedule.check_out_time) + 2 + jitter(employeeId, date, 2)), OUT],
];

const closeAll = () => Promise.all([db1.close(), db2.close()]);

async function loadContext() {
  const [employees, holidays, schedules] = await Promise.all([
    models.db1.Employee.findAll({
      where: { id: CONDITIONS.map((condition) => condition.id) },
      attributes: ["id", "full_name", "device_user_id", "hire_date", "id_department", "is_active"],
      raw: true,
    }),
    models.db1.Holiday.findAll({
      where: { category: "holiday" },
      attributes: ["holiday_date"],
      raw: true,
    }),
    models.db1.WorkSchedule.findAll({
      where: { is_default: true, is_active: true },
      raw: true,
    }),
  ]);
  return {
    employees: new Map(employees.map((employee) => [employee.id, employee])),
    holidays: new Set(holidays.map((holiday) => holiday.holiday_date)),
    schedules,
  };
}

// Dates on which an approved leave keeps the employee home (no normal punches).
function leaveDates(leave, holidays) {
  if (!leave || (leave.status && leave.status !== "approved")) return new Set();
  return new Set(
    listDates(leave.start_date, leave.end_date).filter((date) => !holidays.has(date)),
  );
}

function buildPunches(context, plannedLeaves) {
  const lines = [];
  for (const condition of CONDITIONS) {
    const employee = context.employees.get(condition.id);
    const away = leaveDates(plannedLeaves.get(condition.id), context.holidays);
    for (const date of listDates(MONTH_FROM, MONTH_TO)) {
      if (employee.hire_date && date < employee.hire_date) continue;
      let punches;
      if (condition.days && condition.days[date]) punches = condition.days[date];
      else if (condition.extra && condition.extra[date]) punches = condition.extra[date];
      else if (context.holidays.has(date) || away.has(date)) punches = [];
      else {
        const schedule = scheduleForDate(context.schedules, date);
        punches = schedule ? normalDay(condition.id, date, schedule) : [];
      }
      for (const [time, state] of punches) {
        lines.push(`${employee.device_user_id}\t${date} ${time}:00\t${state}\t1\t${MARK}`);
      }
    }
  }
  return lines;
}

async function createLeaves(context) {
  const planned = new Map();
  const t1 = await db1.transaction();
  const t2 = await db2.transaction();
  try {
    for (const condition of CONDITIONS) {
      if (!condition.leave) continue;
      const { status = "approved", id_hr_decision_leave_type: hrTypeId, ...input } =
        condition.leave;
      const employee = context.employees.get(condition.id);
      const leaveType = await leaveRequestService.resolveLeaveType(
        { idLeaveType: input.id_leave_type },
        t1,
      );
      const period = await leaveRequestService.planPeriod(leaveType, { ...input }, t1);
      const hrType = hrTypeId
        ? await leaveRequestService.resolveLeaveType({ idLeaveType: hrTypeId }, t1)
        : null;
      const values = {
        ...input,
        ...period,
        id_employee: employee.id,
        id_department: employee.id_department,
        id_user_request: REQUESTER,
        type: leaveType.name,
        reason: `${REASON} ${condition.label}`,
        status,
        id_hr_decision_leave_type: hrType ? hrType.id : null,
        hr_decision_type: hrType ? hrType.name : null,
        is_active: true,
      };
      const row = await models.db1.LeaveRequest.create(values, { transaction: t1 });
      await models.db2.LeaveRequest.create({ ...values, id: row.id }, { transaction: t2 });

      const steps = ["created"];
      if (status === "approved") {
        steps.push(...APPROVED);
        if (values.sick_letter_status === "referral letter") steps.push(...SKD);
      }
      // History dated a week before the leave, one step per hour.
      const base = new Date(`${values.start_date}T09:00:00+07:00`).getTime() - 7 * 86400000;
      for (const [index, step] of steps.entries()) {
        const at = new Date(base + index * 3600000);
        const progress = {
          id_leave_request: row.id,
          id_user: REQUESTER,
          status: step,
          note: step === "created" ? "Leave request created" : `${REASON} ${step}`,
          created_at: at,
          updated_at: at,
        };
        const saved = await models.db1.LeaveRequestVerificationProgress.create(progress, {
          transaction: t1,
        });
        await models.db2.LeaveRequestVerificationProgress.create(
          { ...progress, id: saved.id },
          { transaction: t2 },
        );
      }
      planned.set(condition.id, { ...values, id: row.id });
      console.log(
        `  leave ${row.id} emp ${employee.id} ${leaveType.name} ${values.start_date}..${values.end_date} (${values.duration} hari, ${values.total_hours} jam, ${status})`,
      );
    }
    await t1.commit();
    await t2.commit();
  } catch (error) {
    await t1.rollback();
    await t2.rollback();
    throw error;
  }
  return planned;
}

async function seed() {
  const existing = await models.db1.LeaveRequest.count({
    where: { reason: { [require("sequelize").Op.like]: `${REASON}%` } },
  });
  const existingLogs = await models.db1.AttendanceLog.count({ where: { work_code: MARK } });
  if (existing || existingLogs) {
    throw new Error("Dummy data already exists: run with --clean first");
  }

  const context = await loadContext();
  for (const condition of CONDITIONS) {
    const employee = context.employees.get(condition.id);
    if (!employee || !employee.is_active || !employee.device_user_id) {
      throw new Error(`Employee ${condition.id} is missing, inactive or has no device user id`);
    }
  }

  const devices = {
    db1: await models.db1.AttendanceDevice.findOne({ where: { serial_number: SERIAL }, raw: true }),
    db2: await models.db2.AttendanceDevice.findOne({ where: { serial_number: SERIAL }, raw: true }),
  };
  if (!devices.db1) throw new Error(`Device ${SERIAL} not found`);

  console.log("Leave requests:");
  const plannedLeaves = await createLeaves(context);

  const lines = buildPunches(context, plannedLeaves);
  console.log(`Punches: ${lines.length} lines through the ingest path`);
  const byDate = new Map();
  for (const line of lines) {
    const date = line.split("\t")[1].slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(line);
  }
  try {
    for (const [, dayLines] of byDate) {
      await attendanceService.ingest(SERIAL, `ATTLOG\n${dayLines.join("\n")}`, "127.0.0.1");
    }
  } finally {
    for (const [name, device] of Object.entries(devices)) {
      if (!device) continue;
      await models[name].AttendanceDevice.update(
        { last_seen_at: device.last_seen_at, last_ip_address: device.last_ip_address },
        { where: { id: device.id } },
      );
    }
  }

  await recalculate(CONDITIONS.map((condition) => condition.id));
  console.log("\nConditions:");
  for (const condition of CONDITIONS) {
    const employee = context.employees.get(condition.id);
    console.log(`  emp ${condition.id} ${employee.full_name}: ${condition.label}`);
  }
}

async function recalculate(employeeIds) {
  let total = 0;
  for (const employeeId of employeeIds) {
    const result = await attendanceService.recalculate(
      { dateFrom: MONTH_FROM, dateTo: RECALC_TO, employeeId },
      true,
    );
    total += result.recalculated_count;
  }
  console.log(`Recalculated ${total} employee-days`);
}

async function clean() {
  const { Op } = require("sequelize");
  const leaves = await models.db1.LeaveRequest.findAll({
    where: { reason: { [Op.like]: `${REASON}%` } },
    attributes: ["id", "id_employee"],
    raw: true,
  });
  const logEmployees = await models.db1.AttendanceLog.findAll({
    where: { work_code: MARK },
    attributes: ["id_employee"],
    group: ["id_employee"],
    raw: true,
  });
  const leaveIds = leaves.map((leave) => leave.id);
  const employeeIds = [
    ...new Set([...leaves, ...logEmployees].map((row) => row.id_employee).filter(Boolean)),
  ];

  for (const [name, dbModels] of [["db1", models.db1], ["db2", models.db2]]) {
    const progress = leaveIds.length
      ? await dbModels.LeaveRequestVerificationProgress.destroy({
          where: { id_leave_request: leaveIds },
        })
      : 0;
    const requests = leaveIds.length
      ? await dbModels.LeaveRequest.destroy({ where: { id: leaveIds } })
      : 0;
    const logs = await dbModels.AttendanceLog.destroy({ where: { work_code: MARK } });
    console.log(`[${name}] removed ${requests} leave requests, ${progress} progress rows, ${logs} logs`);
  }
  // Rebuilding removes the summaries that no longer have punches or leave.
  if (employeeIds.length) await recalculate(employeeIds);
}

(async () => {
  try {
    if (process.argv.includes("--clean")) await clean();
    else await seed();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await closeAll();
  }
})();
