// Master of meeting rooms (docs/recruitment-offering-requirement.md, R1–R2),
// against an in-memory table (single database).
const test = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");
const service = require("../src/services/meetingRoom.service");
const { models, db1 } = require("../src/models");

function mockRooms(t, rows) {
  const Model = models.db1.MeetingRoom;
  const kept = ["findAll", "findByPk", "findOne", "count", "create", "update"].map((key) => [key, Model[key]]);
  const keptTransaction = db1.transaction;
  t.after(() => {
    for (const [key, value] of kept) Model[key] = value;
    db1.transaction = keptTransaction;
  });
  const table = rows.map((row) => ({ ...row }));
  const like = (pattern, value) => new RegExp(pattern.replace(/%/g, ".*"), "i").test(value ?? "");
  const matches = (row, where = {}) => {
    if (where[Op.or] && !where[Op.or].some((part) => matches(row, part))) return false;
    return Object.entries(where).every(([key, value]) => {
      if (value && typeof value === "object" && Op.ne in value) return row[key] != value[Op.ne];
      if (value && typeof value === "object" && Op.like in value) return like(value[Op.like], row[key]);
      return (row[key] ?? null) === value;
    });
  };
  Model.findAll = async ({ where }) =>
    table.filter((row) => matches(row, where)).sort((a, b) => a.name.localeCompare(b.name)).map((row) => ({ ...row }));
  Model.findByPk = async (id) => (table.find((row) => row.id == id) ? { ...table.find((row) => row.id == id) } : null);
  Model.findOne = async ({ where }) => table.find((row) => matches(row, where)) ?? null;
  Model.count = async ({ where }) => table.filter((row) => matches(row, where)).length;
  Model.create = async (data) => {
    const row = { id: Math.max(0, ...table.map((item) => item.id)) + 1, ...data };
    table.push(row);
    return { ...row };
  };
  Model.update = async (data, { where }) => {
    const found = table.filter((row) => matches(row, where));
    for (const row of found) Object.assign(row, data);
    return [found.length];
  };
  db1.transaction = async () => ({ LOCK: { UPDATE: "UPDATE" }, commit: async () => {}, rollback: async () => {} });
  return table;
}

const rooms = () => [
  { id: 1, name: "Ruang Meeting 2", location: "Lantai 2", capacity: 8, description: null, is_active: true },
  { id: 2, name: "Ruang Direksi", location: "Lantai 3", capacity: 12, description: null, is_active: true },
  { id: 3, name: "Gudang Lama", location: "Lantai 1", capacity: null, description: null, is_active: false },
];
const fails = (status, pattern) => (error) => error.statusCode === status && pattern.test(error.message);

test("rooms are listed by name; inactive ones only on request; search matches name or location", async (t) => {
  mockRooms(t, rooms());
  assert.deepEqual((await service.list()).map((row) => row.name), ["Ruang Direksi", "Ruang Meeting 2"]);
  assert.equal((await service.list({ includeInactive: true })).length, 3);
  assert.deepEqual((await service.list({ search: "lantai 3" })).map((row) => row.id), [2]);
  assert.deepEqual((await service.list({ search: "meeting" })).map((row) => row.id), [1]);
});

test("HR adds, edits and deactivates a room; the name is unique among active rooms", async (t) => {
  const table = mockRooms(t, rooms());
  const created = await service.create({ name: "  Ruang   Interview ", capacity: "4", location: "Lantai 2" }, false);
  assert.deepEqual([created.name, created.capacity, created.is_active], ["Ruang Interview", 4, true]);
  await assert.rejects(service.create({ location: "Lantai 1" }, false), fails(400, /name is required/));
  await assert.rejects(service.create({ name: "Ruang Direksi" }, false), fails(400, /already exists/));
  await assert.rejects(service.create({ name: "Ruang Baru", capacity: 0 }, false), fails(400, /capacity must be a positive whole number/));
  await service.create({ name: "Gudang Lama" }, false); // the inactive one does not block the name
  await service.update(1, { capacity: null, description: "Proyektor rusak" }, false);
  assert.deepEqual([table[0].capacity, table[0].description, table[0].name], [null, "Proyektor rusak", "Ruang Meeting 2"]);
  await assert.rejects(service.update(1, { name: "Ruang Direksi" }, false), fails(400, /already exists/));
  await service.deactivate(2, false);
  assert.equal(table[1].is_active, false);
  await assert.rejects(service.update(3, { is_active: true }, false), fails(400, /already exists/));
  await assert.rejects(service.update(99, {}, false), fails(404, /not found/));
});

test("only an active room can be chosen for an interview", async (t) => {
  mockRooms(t, rooms());
  assert.equal((await service.findActive("1", null)).name, "Ruang Meeting 2");
  await assert.rejects(service.findActive(3, null), fails(404, /not found or inactive/));
  await assert.rejects(service.findActive("abc", null), fails(400, /id_meeting_room must be a positive integer/));
});
