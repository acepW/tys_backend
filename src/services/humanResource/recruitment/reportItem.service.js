// Master of the interview report forms (docs/recruitment-interview-requirement.md,
// fase H-B; per interview type since 2026-12-01, docs/recruitment-offering-requirement.md
// R7–R8; per template since 2026-12-09, R23). HR adds, edits and deactivates items;
// each item belongs to a template (reportTemplate.service), and an interview rates
// every active item of the template of the candidate's position (else the default
// template of its type).
const { Op } = require("sequelize");
const {
  models,
  fail,
  withTransactions,
  mirrorCreate,
  mirrorUpdate,
} = require("../../procurement/shared");
const {
  REPORT_SCALE,
  REPORT_INTERVIEW_TYPES,
  REQUIRED_WHEN,
} = require("../../../models/humanResource/recruitment/recruitmentReportItem.model");
const {
  TECHNICAL_REQUIREMENT_RESULTS,
  REQUIREMENT_RESULTS,
  TEST_RESULTS,
  CASE_ASSESSMENTS,
} = require("../../../models/humanResource/recruitment/recruitmentUserInterviewer.model");
const { CANDIDATE_LEVELS } = require("../../../models/humanResource/recruitment/recruitmentUserInterview.model");
const templateService = require("./reportTemplate.service");

// Choices of the parts of the user report that are not rated on the master items.
const USER_REPORT_OPTIONS = {
  candidate_levels: CANDIDATE_LEVELS,
  test_results: TEST_RESULTS,
  case_assessments: CASE_ASSESSMENTS,
  technical_requirement_results: TECHNICAL_REQUIREMENT_RESULTS,
  requirement_results: REQUIREMENT_RESULTS,
};
// Choices of the HR report header (since 2026-12-09, R21): Level kandidat (not id_level).
const HR_REPORT_OPTIONS = { candidate_levels: CANDIDATE_LEVELS };

const interviewTypeOf = (value, fallback = "hr") => {
  const type = value === undefined || value === null || value === "" ? fallback : value;
  if (!REPORT_INTERVIEW_TYPES.includes(type))
    fail(`interview_type must be one of: ${REPORT_INTERVIEW_TYPES.join(", ")}`);
  return type;
};

const given = (value) => value !== undefined && value !== null && value !== "";
const text = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean || null;
};
const plain = (row) => (row?.toJSON ? row.toJSON() : row);
const order = [["sort_order", "ASC"], ["id", "ASC"]];

class ReportItemService {
  /**
   * Items in form order; inactive ones too with includeInactive; one type with
   * interviewType; one template with idTemplate.
   */
  async list({ includeInactive = false, interviewType, idTemplate } = {}) {
    const where = includeInactive ? {} : { is_active: true };
    if (given(interviewType)) where.interview_type = interviewTypeOf(interviewType);
    if (given(idTemplate)) where.id_template = Number(idTemplate);
    return (await models.db1.RecruitmentReportItem.findAll({ where, order })).map(plain);
  }

  // An active template; its type must match interviewType when that is given.
  async _activeTemplate(idTemplate, interviewType, t1) {
    const row = await models.db1.RecruitmentReportTemplate.findOne({
      where: { id: Number(idTemplate), is_active: true },
      transaction: t1,
    });
    if (!row) fail("Report template not found or inactive", 404);
    if (given(interviewType) && interviewTypeOf(interviewType) !== row.interview_type)
      fail(`The template is a ${row.interview_type} template, not ${interviewType}`);
    return plain(row);
  }

  /**
   * The template an interview uses (R23): the one given (idTemplate), else the one
   * of the position (idPosition, or the position of idCandidate), else the default
   * of the interview type.
   */
  async template(interviewType = "hr", { idTemplate, idPosition, idCandidate } = {}, t1 = undefined) {
    const type = interviewTypeOf(interviewType);
    if (given(idTemplate)) return this._activeTemplate(idTemplate, type, t1);
    let position = idPosition;
    if (!given(position) && given(idCandidate)) {
      const candidate = await models.db1.RecruitmentCandidate.findOne({
        where: { id: Number(idCandidate), is_active: true },
        transaction: t1,
      });
      if (!candidate) fail("Recruitment candidate not found", 404);
      position = candidate.id_position;
    }
    return templateService.resolve(type, position, t1);
  }

  /**
   * The form to render: the rating scale and the active items of the template
   * (see template()) grouped by section, then by group (null group = items without
   * one), in sort_order. The user form also lists the choices of its parts that
   * are not rated (level, Mandarin test, case study, recap); the HR form the
   * choices of its header (level, since 2026-12-09).
   */
  async form(interviewType = "hr", options = {}) {
    const type = interviewTypeOf(interviewType);
    const template = await this.template(type, options);
    const sections = [];
    for (const item of await this.list({ idTemplate: template.id })) {
      let section = sections.at(-1);
      if (section?.name !== item.section) sections.push((section = { name: item.section, groups: [] }));
      let group = section.groups.at(-1);
      if (!group || group.name !== item.group_name)
        section.groups.push((group = { name: item.group_name, description: item.group_description, items: [] }));
      group.items.push({
        id: item.id,
        name: item.item_name,
        description: item.item_description,
        is_optional: item.is_optional,
        required_when: item.required_when ?? null,
      });
    }
    const choices = type === "user" ? USER_REPORT_OPTIONS : HR_REPORT_OPTIONS;
    return {
      interview_type: type,
      template: { id: template.id, name: template.name, is_default: Boolean(template.is_default) },
      scale: REPORT_SCALE,
      sections,
      options: choices,
    };
  }

  /**
   * Body fields to columns. The item belongs to id_template; without it (on
   * create) to the default template of interview_type (hr by default), so old
   * clients keep working. interview_type always follows the template.
   */
  async _data(body, existing, t1) {
    const data = {};
    if (!existing || body.id_template !== undefined) {
      const template = given(body.id_template)
        ? await this._activeTemplate(body.id_template, body.interview_type, t1)
        : existing
          ? fail("id_template is required")
          : await templateService.resolve(interviewTypeOf(body.interview_type), null, t1);
      data.id_template = template.id;
      data.interview_type = template.interview_type;
    } else if (body.interview_type !== undefined && body.interview_type !== existing.interview_type) {
      fail("interview_type follows the template: move the item with id_template");
    }
    for (const [field, column] of [
      ["section", "section"],
      ["group_name", "group_name"],
      ["group_description", "group_description"],
      ["item_name", "item_name"],
      ["item_description", "item_description"],
    ]) {
      const value = text(body[field]);
      if (value !== undefined) data[column] = value;
    }
    for (const field of ["section", "item_name"])
      if ((!existing || data[field] !== undefined) && !data[field]) fail(`${field} is required`);
    if (body.is_optional !== undefined) {
      if (typeof body.is_optional !== "boolean") fail("is_optional must be true or false");
      data.is_optional = body.is_optional;
    }
    if (body.required_when !== undefined) {
      const value = body.required_when === "" ? null : body.required_when;
      if (value !== null && !REQUIRED_WHEN.includes(value))
        fail(`required_when must be one of: ${REQUIRED_WHEN.join(", ")} (or null)`);
      data.required_when = value;
    }
    if (body.sort_order !== undefined && body.sort_order !== null && body.sort_order !== "") {
      const sortOrder = Number(body.sort_order);
      if (!Number.isInteger(sortOrder) || sortOrder < 0) fail("sort_order must be a whole number of 0 or more");
      data.sort_order = sortOrder;
    }
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") fail("is_active must be true or false");
      data.is_active = body.is_active;
    }
    return data;
  }

  // The same item name may appear once per template, section and group among active items.
  async _assertUnique(data, excludeId, t1) {
    const where = {
      id_template: data.id_template,
      section: data.section,
      group_name: data.group_name ?? null,
      item_name: data.item_name,
      is_active: true,
    };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    if (await models.db1.RecruitmentReportItem.count({ where, transaction: t1 }))
      fail("The item already exists in this section and group");
  }

  /** @param {Object} body - { id_template, section, group_name, item_name, ..., sort_order } */
  async create(body, isDoubleDatabase = true) {
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const data = await this._data(body, null, t1);
      await this._assertUnique(data, null, t1);
      // Without sort_order the item goes last in its template.
      if (data.sort_order === undefined)
        data.sort_order = (Number(await models.db1.RecruitmentReportItem.max("sort_order", {
          where: { id_template: data.id_template },
          transaction: t1,
        })) || 0) + 10;
      const row = await mirrorCreate(
        "RecruitmentReportItem",
        { is_optional: false, required_when: null, is_active: true, ...data },
        t1,
        t2,
      );
      return row.id;
    });
    return this.getById(id);
  }

  async update(id, body, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const existing = await models.db1.RecruitmentReportItem.findByPk(id, { transaction: t1, lock: t1.LOCK.UPDATE });
      if (!existing) fail("Report item not found", 404);
      const data = await this._data(body, plain(existing), t1);
      const next = { ...plain(existing), ...data };
      if (next.is_active) await this._assertUnique(next, existing.id, t1);
      await mirrorUpdate("RecruitmentReportItem", existing.id, data, t1, t2);
    });
    return this.getById(id);
  }

  /** Deactivates the item: new reports no longer show it; past reports keep their copy. */
  async deactivate(id, isDoubleDatabase = true) {
    return this.update(id, { is_active: false }, isDoubleDatabase);
  }

  async getById(id) {
    const row = await models.db1.RecruitmentReportItem.findByPk(id);
    if (!row) fail("Report item not found", 404);
    return plain(row);
  }

  /**
   * Checks a filled report against the active items of the interview's template
   * (H8, R8, R23) and returns the score rows to store, with a copy of each item's
   * names: every active item may be rated once; required items need a score,
   * optional ones may be null. An item with required_when is required only when
   * the user interview requires Mandarin / leadership; the copy's is_optional
   * records whether the item was optional for this report.
   * @param {Array} scores - [{ id_report_item, score }]
   * @param {Object} options - { interviewType: hr|user, idPosition, mandarin, leadership }
   */
  async buildScores(scores, t1, { interviewType = "hr", idPosition, mandarin = false, leadership = false } = {}) {
    if (!Array.isArray(scores)) fail("scores must be an array of { id_report_item, score }");
    const template = await this.template(interviewType, { idPosition }, t1);
    const items = await models.db1.RecruitmentReportItem.findAll({
      where: { is_active: true, id_template: template.id },
      order,
      transaction: t1,
    });
    const required = { mandarin: Boolean(mandarin), leadership: Boolean(leadership) };
    const isOptional = (item) => item.is_optional || (item.required_when ? !required[item.required_when] : false);
    const byId = new Map(items.map((item) => [item.id, plain(item)]));
    const values = REPORT_SCALE.map((option) => option.value);
    const sent = new Map();
    scores.forEach((entry, index) => {
      const id = Number(entry?.id_report_item);
      if (!byId.has(id)) fail(`scores[${index}].id_report_item is not an active report item of the template "${template.name}"`);
      if (sent.has(id)) fail(`scores[${index}] rates item ${id} twice`);
      const score = entry.score === "" || entry.score === undefined ? null : entry.score;
      if (score !== null && !values.includes(score)) fail(`scores[${index}].score must be one of: ${values.join(", ")}`);
      sent.set(id, score);
    });
    const missing = items.filter((item) => !isOptional(item) && !sent.get(item.id));
    if (missing.length) fail(`Every required report item needs a score: ${missing.map((item) => item.item_name).join(", ")}`);
    return items.map((item) => ({
      id_report_item: item.id,
      section: item.section,
      group_name: item.group_name,
      item_name: item.item_name,
      is_optional: isOptional(item),
      sort_order: item.sort_order,
      score: sent.get(item.id) ?? null,
    }));
  }
}

module.exports = new ReportItemService();
