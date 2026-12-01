// Users linked to employees (2026-12-01, docs/user-employee-link.md), in DB1 and
// DB2. Safe to run more than once:
//   1. users gets id_employee (unique) and id_company; role becomes nullable
//      (no longer used).
//   2. Users not linked yet are linked when their email matches, without case,
//      the office or personal email of exactly one active employee that has no
//      user yet and has a position (U3). The user then takes the employee's name,
//      company and placement. Every link and every user left unlinked is printed.
// With --dry-run, step 2 only prints what it would do.
const { models, db1, db2 } = require("../src/models");

const databases = [["db1", models.db1], ["db2", models.db2]];
const dryRun = process.argv.includes("--dry-run");

async function migrateSchema(name, db) {
  const queryInterface = db.User.sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable("users");
  for (const column of ["id_employee", "id_company"]) {
    if (columns[column]) continue;
    await queryInterface.addColumn("users", column, db.User.rawAttributes[column]);
    console.log(`[${name}] + users.${column}`);
  }
  if (!columns.role.allowNull) {
    await queryInterface.changeColumn("users", "role", {
      type: db.User.rawAttributes.role.type,
      allowNull: true,
      comment: db.User.rawAttributes.role.comment,
    });
    console.log(`[${name}] ~ users.role is nullable (no longer used)`);
  }
}

const lower = (value) => String(value ?? "").trim().toLowerCase();

async function linkUsers() {
  // A dry run may come before the schema step: without the column, nobody is linked yet.
  const columns = await models.db1.User.sequelize.getQueryInterface().describeTable("users");
  const users = await models.db1.User.findAll({
    attributes: ["id", "email", "name", "id_position", ...(columns.id_employee ? ["id_employee"] : [])],
    raw: true,
  });
  const employees = await models.db1.Employee.findAll({
    where: { is_active: true },
    attributes: ["id", "full_name", "email", "office_email", "id_company", "id_department", "id_division", "id_position"],
    raw: true,
  });
  const linked = new Set(users.filter((user) => user.id_employee).map((user) => user.id_employee));
  let done = 0;
  const left = [];
  for (const user of users) {
    if (user.id_employee) continue;
    const email = lower(user.email);
    const matches = employees.filter((employee) => email && [employee.office_email, employee.email].some((value) => lower(value) === email));
    const reason =
      matches.length === 0 ? "no employee with this email"
        : matches.length > 1 ? `${matches.length} employees with this email`
          : linked.has(matches[0].id) ? `employee ${matches[0].id} already has a user`
            : !matches[0].id_position ? `employee ${matches[0].id} has no position` : null;
    if (reason) {
      left.push(`  user ${user.id} ${user.email}: ${reason}`);
      continue;
    }
    const employee = matches[0];
    const data = {
      id_employee: employee.id,
      name: employee.full_name,
      id_company: employee.id_company,
      id_department: employee.id_department,
      id_division: employee.id_division,
      id_position: employee.id_position,
    };
    console.log(`${dryRun ? "[dry run] would link" : "[db1/db2] link"} user ${user.id} ${user.email} → employee ${employee.id} ${employee.full_name}${
      Number(user.id_position) !== Number(employee.id_position) ? ` (position ${user.id_position} → ${employee.id_position})` : ""}`);
    linked.add(employee.id);
    done++;
    if (dryRun) continue;
    for (const [, db] of databases) await db.User.update(data, { where: { id: user.id } });
  }
  console.log(`${done} user(s) ${dryRun ? "would be" : ""} linked; ${left.length} left to link by hand (PUT /api/users/:id with id_employee):`);
  for (const line of left) console.log(line);
}

const run = async () => {
  try {
    if (!dryRun) for (const [name, db] of databases) await migrateSchema(name, db);
    await linkUsers();
    console.log("User employee sync finished");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
