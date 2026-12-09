// Master of maintenance and facility jobs (since 2026-12-09,
// docs/procurement-maintenance-facility.md P13). HR/GA add, edit and deactivate
// jobs; a Maintenance Non Equipment or Facility item of a purchase request picks
// one (id_maintenance_facility_job) or types a name, which is added to the master
// when it is not there yet (resolveItems).
const { Op } = require("sequelize");
const { models, fail, withTransactions, mirrorCreate, mirrorUpdate } = require("./shared");
const { JOB_TYPES, jobTypeOf } = require("./maintenanceFacility");

const text = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean || null;
};
// The same job whatever its case and spacing (P13 question 4).
const nameKey = (name) => text(name)?.toLowerCase() ?? null;
const plain = (row) => (row?.toJSON ? row.toJSON() : row);

const jobTypeCheck = (value) => {
  if (!JOB_TYPES.includes(value)) fail(`job_type must be one of: ${JOB_TYPES.join(", ")}`);
  return value;
};

class MaintenanceFacilityJobService {
  /** Jobs by name; filters: job_type, search (name), include_inactive. */
  async list({ jobType, search, includeInactive = false } = {}) {
    const where = includeInactive ? {} : { is_active: true };
    if (jobType !== undefined && jobType !== null && jobType !== "") where.job_type = jobTypeCheck(jobType);
    const term = text(search);
    if (term) where.name = { [Op.like]: `%${term}%` };
    const rows = await models.db1.MaintenanceFacilityJob.findAll({ where, order: [["name", "ASC"], ["id", "ASC"]] });
    return rows.map(plain);
  }

  async getById(id) {
    const row = await models.db1.MaintenanceFacilityJob.findByPk(id);
    if (!row) fail("Maintenance & facility job not found", 404);
    return plain(row);
  }

  // Body fields to columns; on create the job type and name are required.
  _data(body, existing = null) {
    const data = {};
    if (!existing || body.job_type !== undefined) data.job_type = jobTypeCheck(body.job_type);
    const name = text(body.name);
    if (name !== undefined) {
      data.name = name;
      data.name_key = nameKey(name);
    }
    if ((!existing || name !== undefined) && !name) fail("name is required");
    if (body.description !== undefined) data.description = String(body.description ?? "").trim() || null;
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") fail("is_active must be true or false");
      data.is_active = body.is_active;
    }
    return data;
  }

  // The same name may be used once per job type among active jobs.
  async _assertUnique(next, excludeId, t1) {
    const where = { job_type: next.job_type, name_key: next.name_key, is_active: true };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    if (await models.db1.MaintenanceFacilityJob.count({ where, transaction: t1 }))
      fail(`A ${next.job_type} job with this name already exists`);
  }

  /** @param {Object} body - { job_type, name, description } */
  async create(body, isDoubleDatabase = true) {
    const data = this._data(body);
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      await this._assertUnique(data, null, t1);
      const row = await mirrorCreate("MaintenanceFacilityJob", { is_active: true, ...data }, t1, t2);
      return row.id;
    });
    return this.getById(id);
  }

  async update(id, body, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const existing = await models.db1.MaintenanceFacilityJob.findByPk(id, { transaction: t1, lock: t1.LOCK.UPDATE });
      if (!existing) fail("Maintenance & facility job not found", 404);
      const data = this._data(body, existing);
      const next = { ...plain(existing), ...data };
      if (next.is_active) await this._assertUnique(next, existing.id, t1);
      await mirrorUpdate("MaintenanceFacilityJob", existing.id, data, t1, t2);
    });
    return this.getById(id);
  }

  /** Deactivates the job: it is no longer offered; purchase requests keep their copy of the name. */
  async deactivate(id, isDoubleDatabase = true) {
    return this.update(id, { is_active: false }, isDoubleDatabase);
  }

  /**
   * Links the typed jobs of purchase request items to the master (P13), in
   * place: an item with id_maintenance_facility_job takes the active job's name
   * (of the item's job type); an item with only item_name uses the job of that
   * name and type, which is added when missing and reactivated when inactive.
   * Other items get no job. Jobs typed twice in one request are added once.
   */
  async resolveItems(items, t1, t2) {
    const db = models.db1;
    for (const [index, item] of items.entries()) {
      const jobType = jobTypeOf(item);
      if (!jobType) {
        item.id_maintenance_facility_job = null;
        continue;
      }
      const picked = item.id_maintenance_facility_job;
      if (picked !== undefined && picked !== null && picked !== "") {
        const id = Number(picked);
        if (!Number.isInteger(id) || id <= 0) fail(`items[${index}].id_maintenance_facility_job must be a positive integer`);
        const row = await db.MaintenanceFacilityJob.findOne({ where: { id, is_active: true }, transaction: t1 });
        if (!row) fail(`Maintenance & facility job ${id} not found or inactive`, 404);
        if (row.job_type !== jobType) fail(`items[${index}]: job ${id} is a ${row.job_type} job, not ${jobType}`);
        item.id_maintenance_facility_job = row.id;
        item.item_name = row.name;
        continue;
      }
      const key = nameKey(item.item_name);
      const rows = await db.MaintenanceFacilityJob.findAll({
        where: { job_type: jobType, name_key: key },
        order: [["id", "ASC"]],
        transaction: t1,
      });
      let row = rows.find((candidate) => candidate.is_active) ?? rows[0];
      if (!row) {
        row = await mirrorCreate(
          "MaintenanceFacilityJob",
          { job_type: jobType, name: text(item.item_name), name_key: key, description: null, is_active: true },
          t1,
          t2,
        );
      } else if (!row.is_active) {
        await mirrorUpdate("MaintenanceFacilityJob", row.id, { is_active: true }, t1, t2);
      }
      item.id_maintenance_facility_job = row.id;
    }
    return items;
  }
}

module.exports = new MaintenanceFacilityJobService();
module.exports.nameKey = nameKey;
