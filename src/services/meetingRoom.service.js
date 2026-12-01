// Master of meeting rooms (docs/recruitment-offering-requirement.md, R1–R2). HR
// adds, edits and deactivates rooms; an offline interview picks an active one.
const { Op } = require("sequelize");
const { models, fail, withTransactions, mirrorCreate, mirrorUpdate } = require("./procurement/shared");

const text = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean || null;
};
const plain = (row) => (row?.toJSON ? row.toJSON() : row);

class MeetingRoomService {
  /** Rooms by name; inactive ones too with includeInactive; search matches the name or location. */
  async list({ includeInactive = false, search } = {}) {
    const where = includeInactive ? {} : { is_active: true };
    const term = text(search);
    if (term)
      where[Op.or] = [{ name: { [Op.like]: `%${term}%` } }, { location: { [Op.like]: `%${term}%` } }];
    const rows = await models.db1.MeetingRoom.findAll({ where, order: [["name", "ASC"], ["id", "ASC"]] });
    return rows.map(plain);
  }

  async getById(id) {
    const row = await models.db1.MeetingRoom.findByPk(id);
    if (!row) fail("Meeting room not found", 404);
    return plain(row);
  }

  // Body fields to columns; on create the name is required.
  _data(body, existing = null) {
    const data = {};
    for (const field of ["name", "location", "description"]) {
      const value = field === "description"
        ? body.description === undefined ? undefined : String(body.description ?? "").trim() || null
        : text(body[field]);
      if (value !== undefined) data[field] = value;
    }
    if ((!existing || data.name !== undefined) && !data.name) fail("name is required");
    if (body.capacity !== undefined) {
      if (body.capacity === null || body.capacity === "") data.capacity = null;
      else {
        const capacity = Number(body.capacity);
        if (!Number.isInteger(capacity) || capacity <= 0) fail("capacity must be a positive whole number");
        data.capacity = capacity;
      }
    }
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") fail("is_active must be true or false");
      data.is_active = body.is_active;
    }
    return data;
  }

  // The same name may be used once among active rooms.
  async _assertUnique(name, excludeId, t1) {
    const where = { name, is_active: true };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    if (await models.db1.MeetingRoom.count({ where, transaction: t1 }))
      fail("A meeting room with this name already exists");
  }

  async create(body, isDoubleDatabase = true) {
    const data = this._data(body);
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      await this._assertUnique(data.name, null, t1);
      const row = await mirrorCreate("MeetingRoom", { is_active: true, ...data }, t1, t2);
      return row.id;
    });
    return this.getById(id);
  }

  async update(id, body, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const existing = await models.db1.MeetingRoom.findByPk(id, { transaction: t1, lock: t1.LOCK.UPDATE });
      if (!existing) fail("Meeting room not found", 404);
      const data = this._data(body, existing);
      const next = { ...plain(existing), ...data };
      if (next.is_active) await this._assertUnique(next.name, existing.id, t1);
      await mirrorUpdate("MeetingRoom", existing.id, data, t1, t2);
    });
    return this.getById(id);
  }

  /** Deactivates the room: it can no longer be chosen; interviews keep its name. */
  async deactivate(id, isDoubleDatabase = true) {
    return this.update(id, { is_active: false }, isDoubleDatabase);
  }

  /** An active room to schedule an offline interview in (R2). */
  async findActive(id, t1, label = "id_meeting_room") {
    const value = Number(id);
    if (!Number.isInteger(value) || value <= 0) fail(`${label} must be a positive integer`);
    const row = await models.db1.MeetingRoom.findOne({ where: { id: value, is_active: true }, transaction: t1 });
    if (!row) fail("Meeting room not found or inactive", 404);
    return plain(row);
  }
}

module.exports = new MeetingRoomService();
