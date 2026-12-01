// Users made from employees (docs/user-employee-link.md), with the services and
// models stubbed (no database).
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const userService = require("../src/services/user.service");
const employeeService = require("../src/services/humanResource/employee.service");
const userController = require("../src/controllers/user.controller");
const org = require("../src/services/orgHierarchy");
const { syncUserOfEmployee } = require("../src/services/userEmployee");
const { authenticate } = require("../src/middleware/auth.middleware");
const { models, db1 } = require("../src/models");

function patcher(t) {
  const kept = [];
  t.after(() => { for (const [target, key, value] of kept.reverse()) target[key] = value; });
  return (target, key, value) => { kept.push([target, key, target[key]]); target[key] = value; };
}

const employees = [
  { id: 1, full_name: "Budi Santoso", office_email: "budi@tys.co.id", email: "budi@gmail.com", id_company: 2,
    id_department: 3, id_division: 4, id_position: 5, is_active: true },
  { id: 2, full_name: "Sari", office_email: null, email: "sari@gmail.com", id_company: 2, id_department: 3,
    id_division: 4, id_position: 5, is_active: true },
  { id: 3, full_name: "Tanpa Email", office_email: "", email: null, id_position: 5, is_active: true },
];

// The user service with in-memory users; placement checks pass through.
function mockUserService(t, { users = [], takenEmails = [] } = {}) {
  const patch = patcher(t);
  const calls = [];
  patch(org, "assertUserPlacement", async (placement) => ({
    id_department: placement.id_department ?? null,
    id_division: placement.id_division ?? null,
    id_position: placement.id_position ?? null,
  }));
  patch(userService, "findEmployeeForUser", async (id) => {
    const employee = employees.find((row) => row.id === Number(id));
    if (!employee) throw Object.assign(new Error("Employee not found or inactive"), { statusCode: 404 });
    return employee;
  });
  patch(userService, "findUserOfEmployee", async (id, excludeUserId) =>
    users.find((user) => user.id_employee === id && user.id !== Number(excludeUserId)) ?? null);
  patch(userService, "checkEmailExists", async (email) => takenEmails.includes(email));
  patch(userService, "findById", async (id) => users.find((user) => user.id === Number(id)) ?? null);
  patch(userService, "createUser", async (data) => { calls.push(["create", data]); return { id: 90, ...data }; });
  patch(userService, "updateUser", async (id, data) => { calls.push(["update", Number(id), data]); return { id, ...data }; });
  return calls;
}

const call = async (method, req) => {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await userController[method]({ params: {}, query: {}, ...req }, res);
  return res;
};

test("A user is made from an employee: only the employee and a password are sent", async (t) => {
  const calls = mockUserService(t);
  // name, email, placement and role in the body are ignored.
  const res = await call("create", { body: { id_employee: 1, password: "secret1", name: "X", email: "x@x.com",
    id_position: 99, role: "admin" } });
  assert.equal(res.statusCode, 201);
  const [, data] = calls[0];
  assert.deepEqual(
    [data.id_employee, data.name, data.email, data.id_company, data.id_department, data.id_division, data.id_position,
      data.is_active, "role" in data],
    [1, "Budi Santoso", "budi@tys.co.id", 2, 3, 4, 5, true, false]);
  // Without an office email the personal one is the login (U1).
  await call("create", { body: { id_employee: 2, password: "secret1" } });
  assert.equal(calls[1][1].email, "sari@gmail.com");
});

test("Making a user checks the employee, its email and the password", async (t) => {
  mockUserService(t, { users: [{ id: 7, id_employee: 2 }], takenEmails: ["budi@tys.co.id"] });
  for (const [body, status, pattern] of [
    [{ password: "secret1" }, 400, /id_employee is required/],
    [{ id_employee: 1 }, 400, /Password is required/],
    [{ id_employee: 1, password: "123" }, 400, /at least 6 characters/],
    [{ id_employee: 99, password: "secret1" }, 404, /Employee not found or inactive/],
    [{ id_employee: 2, password: "secret1" }, 409, /already has a user/],
    [{ id_employee: 3, password: "secret1" }, 400, /no office or personal email/],
    [{ id_employee: 1, password: "secret1" }, 400, /Email budi@tys.co.id is already used by another user/],
  ]) {
    const res = await call("create", { body });
    assert.equal(res.statusCode, status, JSON.stringify(body));
    assert.match(res.body.message, pattern);
  }
});

test("A linked user takes name and placement from the employee; password, email and status still change", async (t) => {
  const calls = mockUserService(t, { users: [{ id: 7, id_employee: 1, name: "Budi Santoso", id_position: 5 }] });
  const res = await call("update", { params: { id: 7 }, body: { name: "Lain", id_position: 9, role: "admin",
    email: "budi.baru@tys.co.id", password: "secret2", is_active: false } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls[0], ["update", 7, { is_active: false, email: "budi.baru@tys.co.id", password: "secret2" }]);
  const relink = await call("update", { params: { id: 7 }, body: { id_employee: 2 } });
  assert.equal(relink.statusCode, 409);
  assert.match(relink.body.message, /already linked to another employee/);
});

test("A user from before is linked to an employee and takes its data", async (t) => {
  const calls = mockUserService(t, { users: [{ id: 8, id_employee: null, name: "budi", id_position: 1 },
    { id: 9, id_employee: 2 }] });
  const res = await call("update", { params: { id: 8 }, body: { id_employee: 1 } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls[0], ["update", 8, { name: "Budi Santoso", id_company: 2, id_department: 3, id_division: 4,
    id_position: 5, id_employee: 1 }]);
  const taken = await call("update", { params: { id: 8 }, body: { id_employee: 2 } });
  assert.equal(taken.statusCode, 409);
  // Without a link it is edited as before.
  await call("update", { params: { id: 8 }, body: { name: "Budi Lama" } });
  assert.deepEqual(calls[1], ["update", 8, { name: "Budi Lama" }]);
});

// In-memory users and employees for the sync.
function mockRows(t, users, employeeRows) {
  const patch = patcher(t);
  const writes = [];
  const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
  patch(models.db1.User, "findOne", async ({ where }) => users.find((row) => matches(row, where)) ?? null);
  patch(models.db1.Employee, "findOne", async ({ where }) => employeeRows.find((row) => matches(row, where)) ?? null);
  patch(models.db1.User, "update", async (data, { where }) => {
    writes.push(["user", where.id, data]);
    Object.assign(users.find((row) => row.id === where.id), data);
    return [1];
  });
  patch(models.db1.Employee, "update", async (data, { where }) => {
    writes.push(["employee", where.id, data]);
    Object.assign(employeeRows.find((row) => row.id === where.id), data);
    return [1];
  });
  patch(db1, "transaction", async () => ({ LOCK: { UPDATE: "UPDATE" }, commit: async () => {}, rollback: async () => {} }));
  return writes;
}

test("A change to the employee is copied to its user; a deactivated employee deactivates it", async (t) => {
  const users = [{ id: 7, id_employee: 1, is_active: true }];
  const employeeRows = [{ ...employees[0], full_name: "Budi S.", id_position: 6, id_division: 8 }, { ...employees[1] }];
  const writes = mockRows(t, users, employeeRows);
  assert.equal(await syncUserOfEmployee(1, {}, null), 7);
  assert.deepEqual(writes[0], ["user", 7, { name: "Budi S.", id_company: 2, id_department: 3, id_division: 8, id_position: 6 }]);
  assert.equal(await syncUserOfEmployee(2, {}, null), null); // no user

  await employeeService.deactivate(1, false);
  assert.deepEqual(writes.slice(1).map(([table, id, data]) => [table, id, data.is_active]),
    [["employee", 1, false], ["user", 7, false]]);
  assert.equal(users[0].is_active, false);
});

test("Every request reads the user's placement and status again", async (t) => {
  const patch = patcher(t);
  process.env.JWT_SECRET ||= "test-secret";
  const users = { 7: { id: 7, email: "budi@tys.co.id", is_active: true, id_company: 2, id_department: 3, id_division: 8,
    id_position: 6, id_employee: 1 } };
  patch(models.db1.User, "findByPk", async (id) => users[id] ?? null);
  const run = async (payload) => {
    const token = jwt.sign(payload, process.env.JWT_SECRET);
    const req = { cookies: { token } };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    let passed = false;
    await authenticate(req, res, () => { passed = true; });
    return { req, res, passed };
  };
  // The token still holds the old placement and a role; the database wins.
  const ok = await run({ id: 7, email: "budi@tys.co.id", role: "admin", id_department: 1, id_division: 1, id_position: 1 });
  assert.equal(ok.passed, true);
  assert.deepEqual([ok.req.user.id_department, ok.req.user.id_division, ok.req.user.id_position, ok.req.user.id_company],
    [3, 8, 6, 2]);
  users[7].is_active = false;
  const inactive = await run({ id: 7 });
  assert.deepEqual([inactive.passed, inactive.res.statusCode, inactive.res.body.message], [false, 401, "Your account is inactive"]);
  const missing = await run({ id: 99 });
  assert.deepEqual([missing.passed, missing.res.statusCode], [false, 401]);
});
