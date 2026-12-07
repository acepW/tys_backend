// Adds the attendances columns of 2026-12-07 and is safe to run more than once
// (existing columns are left untouched):
//  - late/overtime: id_work_schedule, is_holiday, late_minutes,
//    early_leave_minutes, overtime_minutes, overtime_hours;
//  - leave: id_leave_request, id_leave_type, leave_start_time, leave_end_time,
//    leave_minutes, is_full_day_leave, and the "leave" status.
// Summaries made before this keep 0 / NULL until they are rebuilt with
// POST /api/attendances/recalculate, which also writes approved leave.
const { models, db1, db2 } = require("../src/models");

const COLUMNS = [
  "id_work_schedule",
  "is_holiday",
  "late_minutes",
  "early_leave_minutes",
  "overtime_minutes",
  "overtime_hours",
  "id_leave_request",
  "id_leave_type",
  "leave_start_time",
  "leave_end_time",
  "leave_minutes",
  "is_full_day_leave",
];

async function syncDatabase(name, model) {
  console.log(`[${name}]`);
  const queryInterface = model.sequelize.getQueryInterface();
  const table = model.getTableName();
  const existing = await queryInterface.describeTable(table);
  for (const column of COLUMNS) {
    if (existing[column]) continue;
    await queryInterface.addColumn(table, column, model.rawAttributes[column]);
    console.log(`  + ${table}.${column}`);
  }
  if (!existing.status.type.toLowerCase().includes("'leave'")) {
    const { type, allowNull, defaultValue } = model.rawAttributes.status;
    await queryInterface.changeColumn(table, "status", { type, allowNull, defaultValue });
    console.log(`  ~ ${table}.status adds "leave"`);
  }
}

const run = async () => {
  try {
    await syncDatabase("db1", models.db1.Attendance);
    await syncDatabase("db2", models.db2.Attendance);
    console.log("Attendance fields synchronized successfully");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
