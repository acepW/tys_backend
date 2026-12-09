// Templates of the interview report forms per position (since 2026-12-09,
// docs/recruitment-offering-requirement.md R23). A template belongs to one
// interview type (hr / user) and may serve many positions; a position has at most
// one active template per type. Each type has one active default template, without
// positions, for positions that have none. The items are managed by
// reportItem.service (each item has id_template).
const { Op } = require("sequelize");
const { models, fail, withTransactions, mirrorCreate, mirrorUpdate } = require("../../procurement/shared");
const { REPORT_INTERVIEW_TYPES } = require("../../../models/humanResource/recruitment/recruitmentReportItem.model");

const plain = (row) => (row?.toJSON ? row.toJSON() : row);
const text = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean || null;
};
const itemOrder = [["sort_order", "ASC"], ["id", "ASC"]];

const interviewTypeOf = (value) => {
  if (!REPORT_INTERVIEW_TYPES.includes(value)) fail(`interview_type must be one of: ${REPORT_INTERVIEW_TYPES.join(", ")}`);
  return value;
};

// id_positions: unique whole numbers.
function positionIdsOf(value) {
  if (!Array.isArray(value)) fail("id_positions must be an array of position ids");
  const ids = value.map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) fail("id_positions must be an array of position ids");
  if (new Set(ids).size !== ids.length) fail("id_positions lists a position twice");
  return ids;
}

class ReportTemplateService {
  // Body fields to columns. interview_type is set on create only.
  _data(body, existing = null) {
    const data = {};
    if (!existing) data.interview_type = interviewTypeOf(body.interview_type);
    else if (body.interview_type !== undefined && body.interview_type !== existing.interview_type)
      fail("interview_type of a template cannot be changed");
    for (const field of ["name", "description"]) {
      const value = text(body[field]);
      if (value !== undefined) data[field] = value;
    }
    if ((!existing || data.name !== undefined) && !data.name) fail("name is required");
    for (const field of ["is_default", "is_active"]) {
      if (body[field] === undefined) continue;
      if (typeof body[field] !== "boolean") fail(`${field} must be true or false`);
      data[field] = body[field];
    }
    return data;
  }

  // Active default template of an interview type.
  async defaultTemplate(interviewType, t1) {
    return models.db1.RecruitmentReportTemplate.findOne({
      where: { interview_type: interviewTypeOf(interviewType), is_default: true, is_active: true },
      order: [["id", "DESC"]],
      transaction: t1,
    });
  }

  /**
   * The template a position's interview uses: the active template of that type
   * linked to the position, else the type's default.
   */
  async resolve(interviewType, idPosition, t1) {
    const type = interviewTypeOf(interviewType);
    if (idPosition !== undefined && idPosition !== null && idPosition !== "") {
      const links = await models.db1.RecruitmentReportTemplatePosition.findAll({
        where: { id_position: Number(idPosition), is_active: true },
        transaction: t1,
      });
      if (links.length) {
        const template = await models.db1.RecruitmentReportTemplate.findOne({
          where: { id: links.map((link) => link.id_template), interview_type: type, is_active: true },
          transaction: t1,
        });
        if (template) return plain(template);
      }
    }
    const template = await this.defaultTemplate(type, t1);
    if (!template) fail(`There is no default ${type} report template`, 409);
    return plain(template);
  }

  // Active templates of the same type that already use one of the positions.
  async _assertPositionsFree(ids, interviewType, excludeId, t1) {
    if (!ids.length) return;
    const positions = await models.db1.Position.findAll({ where: { id: ids, is_active: true }, transaction: t1 });
    const missing = ids.filter((id) => !positions.some((row) => Number(row.id) === id));
    if (missing.length) fail(`Position not found or inactive: ${missing.join(", ")}`, 404);
    const links = await models.db1.RecruitmentReportTemplatePosition.findAll({
      where: { id_position: ids, is_active: true },
      transaction: t1,
    });
    const others = links.filter((link) => Number(link.id_template) !== Number(excludeId));
    if (!others.length) return;
    const templates = await models.db1.RecruitmentReportTemplate.findAll({
      where: { id: [...new Set(others.map((link) => link.id_template))], interview_type: interviewType, is_active: true },
      transaction: t1,
    });
    for (const template of templates) {
      const used = others.filter((link) => Number(link.id_template) === Number(template.id)).map((link) => link.id_position);
      fail(`Position ${used.join(", ")} already uses the ${interviewType} template "${template.name}"`, 409);
    }
  }

  // The name may appear once among the active templates of a type.
  async _assertNameFree(name, interviewType, excludeId, t1) {
    const where = { name, interview_type: interviewType, is_active: true };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    if (await models.db1.RecruitmentReportTemplate.count({ where, transaction: t1 }))
      fail(`A ${interviewType} template named "${name}" already exists`);
  }

  // Links exactly these positions to the template; removed links are deactivated.
  async _syncPositions(idTemplate, ids, t1, t2) {
    const rows = await models.db1.RecruitmentReportTemplatePosition.findAll({ where: { id_template: idTemplate }, transaction: t1 });
    for (const row of rows) {
      const keep = ids.includes(Number(row.id_position));
      if (Boolean(row.is_active) !== keep)
        await mirrorUpdate("RecruitmentReportTemplatePosition", row.id, { is_active: keep }, t1, t2);
    }
    for (const id of ids)
      if (!rows.some((row) => Number(row.id_position) === id))
        await mirrorCreate("RecruitmentReportTemplatePosition", { id_template: idTemplate, id_position: id, is_active: true }, t1, t2);
  }

  // Other active defaults of the type stop being the default.
  async _unsetOtherDefaults(interviewType, keepId, t1, t2) {
    const rows = await models.db1.RecruitmentReportTemplate.findAll({
      where: { interview_type: interviewType, is_default: true, is_active: true },
      transaction: t1,
    });
    for (const row of rows)
      if (Number(row.id) !== Number(keepId)) await mirrorUpdate("RecruitmentReportTemplate", row.id, { is_default: false }, t1, t2);
  }

  /**
   * Checks the template that results from the change: a default has no
   * positions and stays the active default until another template becomes the
   * default; the name is unique per type; a position is used by one active
   * template per type.
   */
  async _check(next, ids, existing, t1) {
    if (next.is_default && ids.length) fail("A default template has no positions: it is used for positions without a template");
    if (existing?.is_default && existing.is_active && (!next.is_default || !next.is_active))
      fail(`Make another ${existing.interview_type} template the default first`, 409);
    if (!next.is_active) return;
    await this._assertNameFree(next.name, next.interview_type, existing?.id, t1);
    await this._assertPositionsFree(ids, next.interview_type, existing?.id, t1);
  }

  /** @param {Object} body - { name, interview_type, description, is_default, id_positions } */
  async create(body, isDoubleDatabase = true) {
    const data = { is_default: false, is_active: true, ...this._data(body) };
    const ids = body.id_positions === undefined ? [] : positionIdsOf(body.id_positions);
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      await this._check(data, ids, null, t1);
      const row = await mirrorCreate("RecruitmentReportTemplate", data, t1, t2);
      if (data.is_default) await this._unsetOtherDefaults(data.interview_type, row.id, t1, t2);
      await this._syncPositions(row.id, ids, t1, t2);
      return row.id;
    });
    return this.getById(id);
  }

  /** id_positions, when sent, replaces the template's positions. */
  async update(id, body, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const existing = await models.db1.RecruitmentReportTemplate.findByPk(id, { transaction: t1, lock: t1.LOCK.UPDATE });
      if (!existing) fail("Report template not found", 404);
      const current = plain(existing);
      const data = this._data(body, current);
      const ids = body.id_positions !== undefined
        ? positionIdsOf(body.id_positions)
        : (await models.db1.RecruitmentReportTemplatePosition.findAll({
          where: { id_template: current.id, is_active: true },
          transaction: t1,
        })).map((row) => Number(row.id_position));
      const next = { ...current, ...data };
      await this._check(next, ids, current, t1);
      await mirrorUpdate("RecruitmentReportTemplate", current.id, data, t1, t2);
      if (next.is_default && next.is_active) await this._unsetOtherDefaults(next.interview_type, current.id, t1, t2);
      if (body.id_positions !== undefined) await this._syncPositions(current.id, ids, t1, t2);
    });
    return this.getById(id);
  }

  /** Deactivates the template: its positions use the default again; past reports keep their copy. */
  async deactivate(id, isDoubleDatabase = true) {
    return this.update(id, { is_active: false }, isDoubleDatabase);
  }

  /**
   * Copies a template with its active items into a new, non-default template,
   * e.g. to start the form of another position from it.
   * @param {Object} body - { name, description, id_positions }
   */
  async duplicate(id, body = {}, isDoubleDatabase = true) {
    const source = await this.getById(id);
    const newId = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const data = {
        ...this._data({ name: body.name ?? `${source.name} (copy)`, interview_type: source.interview_type }),
        description: text(body.description) ?? source.description ?? null,
        is_default: false,
        is_active: true,
      };
      const ids = body.id_positions === undefined ? [] : positionIdsOf(body.id_positions);
      await this._check(data, ids, null, t1);
      const row = await mirrorCreate("RecruitmentReportTemplate", data, t1, t2);
      await this._syncPositions(row.id, ids, t1, t2);
      for (const item of source.items) {
        const { id: itemId, createdAt, updatedAt, created_at: createdAt2, updated_at: updatedAt2, ...copy } = item;
        await mirrorCreate("RecruitmentReportItem", { ...copy, id_template: row.id, is_active: true }, t1, t2);
      }
      return row.id;
    });
    return this.getById(newId);
  }

  /** Detail: the template, its active positions (with names) and its active items in form order. */
  async getById(id) {
    const db = models.db1;
    const row = await db.RecruitmentReportTemplate.findByPk(id);
    if (!row) fail("Report template not found", 404);
    const template = plain(row);
    const links = await db.RecruitmentReportTemplatePosition.findAll({
      where: { id_template: template.id, is_active: true },
      include: [{ model: db.Position, as: "position", attributes: ["id", "position_name"] }],
    });
    const items = await db.RecruitmentReportItem.findAll({ where: { id_template: template.id, is_active: true }, order: itemOrder });
    return {
      ...template,
      id_positions: links.map((link) => Number(link.id_position)),
      positions: links.map((link) => plain(link).position ?? { id: Number(link.id_position) }),
      items: items.map(plain),
    };
  }

  /**
   * Templates (newest first within each type), each with its active positions and
   * number of active items. Filters: interview_type, id_position (templates linked
   * to it), search (name), include_inactive.
   */
  async list({ interviewType, idPosition, search, includeInactive = false } = {}) {
    const db = models.db1;
    const where = includeInactive ? {} : { is_active: true };
    if (interviewType !== undefined && interviewType !== null && interviewType !== "")
      where.interview_type = interviewTypeOf(interviewType);
    if (search) where.name = { [Op.like]: `%${String(search).trim()}%` };
    if (idPosition !== undefined && idPosition !== null && idPosition !== "") {
      const links = await db.RecruitmentReportTemplatePosition.findAll({ where: { id_position: Number(idPosition), is_active: true } });
      where.id = links.map((link) => link.id_template);
    }
    const rows = (await db.RecruitmentReportTemplate.findAll({
      where,
      order: [["interview_type", "ASC"], ["is_default", "DESC"], ["id", "DESC"]],
    })).map(plain);
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const links = await db.RecruitmentReportTemplatePosition.findAll({
      where: { id_template: ids, is_active: true },
      include: [{ model: db.Position, as: "position", attributes: ["id", "position_name"] }],
    });
    const items = await db.RecruitmentReportItem.findAll({ where: { id_template: ids, is_active: true }, attributes: ["id", "id_template"] });
    return rows.map((row) => {
      const own = links.filter((link) => Number(link.id_template) === Number(row.id));
      return {
        ...row,
        id_positions: own.map((link) => Number(link.id_position)),
        positions: own.map((link) => plain(link).position ?? { id: Number(link.id_position) }),
        item_count: items.filter((item) => Number(item.id_template) === Number(row.id)).length,
      };
    });
  }
}

module.exports = new ReportTemplateService();
