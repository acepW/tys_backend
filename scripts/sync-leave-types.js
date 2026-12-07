// Leave type master (2026-12-07). Safe to run more than once, on both databases:
//  1. creates leave_types and adds the initial types (same ids as the
//     frontend's former LEAVE_TYPES constant); existing rows are not changed;
//  2. adds leave_requests.id_leave_type and id_hr_decision_leave_type;
//  3. turns leave_requests.hr_decision_type from a 3-value ENUM into text, so
//     HR can decide on any leave type;
//  4. links old requests whose `type` / `hr_decision_type` text equals a leave
//     type name (case-insensitive). Unmatched values are listed so HR can fix
//     them by hand; they stay NULL and count as "other" leave.
const { models, db1, db2 } = require("../src/models");
const { SEED } = require("../src/models/humanResource/leaveType.model");

async function syncDatabase(name, dbModels) {
  console.log(`[${name}]`);
  const { LeaveType, LeaveRequest } = dbModels;
  const queryInterface = LeaveRequest.sequelize.getQueryInterface();

  await LeaveType.sync();
  for (const row of SEED) {
    const [, created] = await LeaveType.findOrCreate({
      where: { id: row.id },
      defaults: { count_holidays: false, is_paid: true, is_active: true, ...row },
    });
    if (created) console.log(`  + leave_types ${row.id} ${row.name}`);
  }

  const columns = await queryInterface.describeTable("leave_requests");
  for (const column of ["id_leave_type", "id_hr_decision_leave_type"]) {
    if (columns[column]) continue;
    await queryInterface.addColumn("leave_requests", column, LeaveRequest.rawAttributes[column]);
    console.log(`  + leave_requests.${column}`);
  }
  if (columns.hr_decision_type?.type.toLowerCase().startsWith("enum")) {
    const { type, allowNull, comment } = LeaveRequest.rawAttributes.hr_decision_type;
    await queryInterface.changeColumn("leave_requests", "hr_decision_type", { type, allowNull, comment });
    console.log("  ~ leave_requests.hr_decision_type ENUM -> VARCHAR(100)");
  }

  const sequelize = LeaveRequest.sequelize;
  const [linked] = await sequelize.query(`UPDATE leave_requests r
    JOIN leave_types t ON LOWER(TRIM(r.type)) = LOWER(t.name)
    SET r.id_leave_type = t.id, r.type = t.name
    WHERE r.id_leave_type IS NULL`);
  const [linkedHr] = await sequelize.query(`UPDATE leave_requests r
    JOIN leave_types t ON LOWER(TRIM(r.hr_decision_type)) = LOWER(t.name)
    SET r.id_hr_decision_leave_type = t.id, r.hr_decision_type = t.name
    WHERE r.id_hr_decision_leave_type IS NULL AND r.hr_decision_type IS NOT NULL`);
  console.log(`  linked type: ${linked.affectedRows ?? 0}, hr decision: ${linkedHr.affectedRows ?? 0}`);

  const [unmatched] = await sequelize.query(`SELECT type, COUNT(*) AS total
    FROM leave_requests WHERE id_leave_type IS NULL GROUP BY type ORDER BY total DESC`);
  for (const row of unmatched) console.log(`  ! no leave type for "${row.type}" (${row.total} request(s))`);
}

const run = async () => {
  try {
    await syncDatabase("db1", models.db1);
    await syncDatabase("db2", models.db2);
    console.log("Leave types synchronized successfully");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
