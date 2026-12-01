// A user is made from an employee and follows it (docs/user-employee-link.md):
// its name, company and placement come from the employee and change with it; a
// deactivated employee deactivates its user (U5). The login email is taken from
// the employee once, when the user is made (U1).
const { models, fail, mirrorUpdate } = require("./procurement/shared");

// User fields that always follow the employee (U2).
function userDataFromEmployee(employee) {
  return {
    name: employee.full_name,
    id_company: employee.id_company ?? null,
    id_department: employee.id_department ?? null,
    id_division: employee.id_division ?? null,
    id_position: employee.id_position ?? null,
  };
}

// Login email of a new user: the office email, else the personal one (U1).
function loginEmailOf(employee) {
  return String(employee.office_email || employee.email || "").trim() || null;
}

// An active employee a user can be made from or linked to.
async function activeEmployee(idEmployee, t1 = null) {
  const id = Number(idEmployee);
  if (!Number.isInteger(id) || id <= 0) fail("id_employee must be a positive integer");
  const employee = await models.db1.Employee.findOne({ where: { id, is_active: true }, transaction: t1 });
  if (!employee) fail("Employee not found or inactive", 404);
  return employee.toJSON ? employee.toJSON() : employee;
}

// The user of an employee, if any (other than excludeUserId).
async function userOfEmployee(idEmployee, excludeUserId = null, t1 = null) {
  const user = await models.db1.User.findOne({
    where: { id_employee: idEmployee },
    attributes: ["id", "name", "email", "is_active"],
    transaction: t1,
  });
  if (!user || (excludeUserId != null && Number(user.id) === Number(excludeUserId))) return null;
  return user;
}

/**
 * Copies the employee's name, company and placement to its user, inside the
 * employee's own transaction; a deactivated employee deactivates the user.
 * Nothing happens when the employee has no user.
 */
async function syncUserOfEmployee(idEmployee, t1, t2) {
  const user = await models.db1.User.findOne({
    where: { id_employee: idEmployee },
    attributes: ["id", "is_active"],
    transaction: t1,
  });
  if (!user) return null;
  const employee = await models.db1.Employee.findOne({ where: { id: idEmployee }, transaction: t1 });
  if (!employee) return null;
  const data = userDataFromEmployee(employee);
  if (employee.is_active === false && user.is_active) data.is_active = false;
  await mirrorUpdate("User", user.id, data, t1, t2);
  return user.id;
}

module.exports = { userDataFromEmployee, loginEmailOf, activeEmployee, userOfEmployee, syncUserOfEmployee };
