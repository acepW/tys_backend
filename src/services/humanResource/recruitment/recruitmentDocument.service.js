const {
  models,
  fail,
  withTransactions,
  mirrorCreate,
  mirrorUpdate,
  syncFiles,
} = require("../../procurement/shared");
const { isValidDateOnly } = require("../../../utils/holidayCalendar");

async function findPage(model, options, page, limit) {
  if (!page || !limit)
    return (await model.findAll(options)).map((row) => row.toJSON());
  const { count, rows } = await model.findAndCountAll({
    ...options,
    limit,
    offset: (page - 1) * limit,
  });
  return {
    data: rows.map((row) => row.toJSON()),
    pagination: {
      total_data: count,
      total_page: Math.ceil(count / limit),
      current_page: page,
      per_page: limit,
    },
  };
}

// Field checks shared by the module configs; each throws a 400 on bad input.
const check = {
  required(data, key) {
    if (data[key] == null || String(data[key]).trim() === "") fail(`${key} is required`);
  },
  date(data, key) {
    if (data[key] != null && data[key] !== "" && !isValidDateOnly(data[key]))
      fail(`${key} must use YYYY-MM-DD format`);
  },
  time(data, key) {
    if (data[key] != null && data[key] !== "" && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(data[key]))
      fail(`${key} must use HH:MM format`);
  },
  id(data, key) {
    if (data[key] == null || data[key] === "") return;
    const id = Number(data[key]);
    if (!Number.isInteger(id) || id <= 0) fail(`${key} must be a positive integer`);
  },
  positiveInteger(data, key) {
    if (data[key] == null || data[key] === "") return;
    const value = Number(data[key]);
    if (!Number.isInteger(value) || value <= 0) fail(`${key} must be a positive integer`);
  },
  nonNegativeInteger(data, key) {
    if (data[key] == null || data[key] === "") return;
    const value = Number(data[key]);
    if (!Number.isInteger(value) || value < 0) fail(`${key} must be a whole number of 0 or more`);
  },
  amount(data, key) {
    if (data[key] == null || data[key] === "") return;
    const amount = Number(data[key]);
    if (!Number.isFinite(amount) || amount < 0) fail(`${key} must be a non-negative number`);
  },
  oneOf(data, key, values) {
    if (!values.includes(data[key])) fail(`${key} must be one of: ${values.join(", ")}`);
  },
};

// Empty strings from forms are stored as NULL.
const blankToNull = (data) =>
  Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value === "" ? null : value]));

// Values compared and stored as text in revisions, so 3 and "3" are the same value.
const revisionValue = (value) => (value == null || value === "" ? null : String(value));

/**
 * One recruitment module: a document created as "pending", edited while pending
 * (or always, with editableStatuses null) and approved or rejected once, or through
 * several approval stages.
 * config:
 *   module        name stored in recruitment_verification_progress.module
 *   modelName     Sequelize model
 *   label         used in error messages
 *   fields        columns accepted from the request body
 *   createOnly    fields accepted on create but not on edit
 *   fileableType, fileCategories   file arrays synced from the body
 *   filesOnSave        false: the files are shown but not taken on create/edit (the
 *                      service syncs them in its own action, e.g. the offering's answer)
 *   includes()    extra includes for list/detail
 *   prepare(data, existing, t1, userId)    validates and completes data before it is saved
 *   afterSave(doc, input, userId, t1, t2)   side effects after create/edit
 *   editableStatuses   statuses that may be edited (null = any)
 *   withoutApproval    the document has no status and is never approved or rejected
 *   validateInput(input, existing)   checks the raw body (e.g. required files)
 *   checkEdit(existing, data, userId)   per-status edit rules; may drop fields from data
 *   initialStatus(data, userId, t1)   status on create (default "pending")
 *   approvalStages     { status: { by, next, rejectTo } }: each status waiting for an
 *                      approver, who acts as `by`; approve moves to `next`. reject moves
 *                      to "reject", or with rejectTo ({ target: status }) to the status
 *                      of the chosen target (reject_to). Without approvalStages, only
 *                      "pending" can be approved or rejected.
 *   decorate(row, isDetail)   adds computed data to each list row and to the detail
 *   revisions          { modelName, foreignKey }: every edit is a revision: its changed
 *                      fields (old and new value) are stored in that model and the
 *                      progress says "revised" instead of "edited"
 */
class RecruitmentDocumentService {
  constructor(config) {
    this.config = { createOnly: [], fileCategories: [], editableStatuses: ["pending"], ...config };
  }

  get model() {
    return models.db1[this.config.modelName];
  }

  includes() {
    const db = models.db1;
    return [
      { model: db.User, as: "user_request", attributes: ["id", "name", "email"] },
      ...this.config.fileCategories.map((category) => ({
        model: db.File,
        as: category,
        required: false,
        where: { is_active: true },
      })),
      ...(this.config.includes?.() || []),
    ];
  }

  async getById(id) {
    const row = await this.model.findOne({
      where: { id, is_active: true },
      include: this.includes(),
    });
    if (!row) return null;
    const progress = await models.db1.RecruitmentVerificationProgress.findAll({
      where: { module: this.config.module, id_document: row.id },
      include: [{ model: models.db1.User, as: "user", attributes: ["id", "name"] }],
      order: [["createdAt", "ASC"]],
    });
    const data = { ...row.toJSON(), verification_progress: progress.map((item) => item.toJSON()) };
    return this.config.decorate ? this.config.decorate(data, true) : data;
  }

  async getAll(where = {}, page, limit) {
    const result = await findPage(
      this.model,
      {
        where: { ...where, is_active: true },
        include: this.includes(),
        order: [["createdAt", "DESC"]],
        distinct: true,
      },
      page,
      limit,
    );
    const { decorate } = this.config;
    if (!decorate) return result;
    if (Array.isArray(result)) return Promise.all(result.map((row) => decorate(row, false)));
    return { ...result, data: await Promise.all(result.data.map((row) => decorate(row, false))) };
  }

  pick(input, isCreate) {
    const keys = isCreate ? [...this.config.fields, ...this.config.createOnly] : this.config.fields;
    return blankToNull(
      Object.fromEntries(keys.filter((key) => input[key] !== undefined).map((key) => [key, input[key]])),
    );
  }

  async addProgress(id, userId, status, note, t1, t2) {
    await mirrorCreate(
      "RecruitmentVerificationProgress",
      { module: this.config.module, id_document: id, id_user: userId, status, note: note || null },
      t1,
      t2,
    );
  }

  async syncAllFiles(id, input, userId, t1, t2) {
    if (this.config.filesOnSave === false) return;
    for (const category of this.config.fileCategories)
      await syncFiles(this.config.fileableType, id, category, input[category], userId, t1, t2);
  }

  async lock(id, t1) {
    const doc = await this.model.findOne({
      where: { id, is_active: true },
      transaction: t1,
      lock: t1.LOCK.UPDATE,
    });
    if (!doc) fail(`${this.config.label} not found`, 404);
    return doc;
  }

  async create(input, userId, isDoubleDatabase = true) {
    this.config.validateInput?.(input, null);
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const data = await this.config.prepare(this.pick(input, true), null, t1, userId);
      const status = this.config.withoutApproval
        ? undefined
        : ((await this.config.initialStatus?.(data, userId, t1)) ?? "pending");
      const doc = await mirrorCreate(
        this.config.modelName,
        { ...data, id_user_request: userId, ...(status && { status }) },
        t1,
        t2,
      );
      await this.syncAllFiles(doc.id, input, userId, t1, t2);
      await this.config.afterSave?.({ ...data, id: doc.id }, input, userId, t1, t2);
      await this.addProgress(doc.id, userId, "created", `${this.config.label} created`, t1, t2);
      return doc.id;
    });
    return this.getById(id);
  }

  async update(id, input, userId, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const existing = await this.lock(id, t1);
      const { editableStatuses } = this.config;
      if (editableStatuses && !editableStatuses.includes(existing.status))
        fail(`${this.config.label} cannot be edited while it is ${existing.status}`, 409);
      this.config.validateInput?.(input, existing);
      const picked = this.pick(input, false);
      await this.config.checkEdit?.(existing, picked, userId);
      const data = await this.config.prepare(picked, existing, t1, userId);
      const isRevision = Boolean(this.config.revisions);
      const changed = isRevision ? await this.addRevisions(existing, data, userId, t1, t2) : [];
      await mirrorUpdate(this.config.modelName, existing.id, data, t1, t2);
      await this.syncAllFiles(existing.id, input, userId, t1, t2);
      await this.config.afterSave?.(
        { ...existing.toJSON(), ...data },
        input,
        userId,
        t1,
        t2,
        existing,
      );
      const action = isRevision ? "revised" : "edited";
      const note = changed.length
        ? `${this.config.label} ${action}: ${changed.join(", ")}`
        : `${this.config.label} ${action}`;
      await this.addProgress(existing.id, userId, action, note, t1, t2);
    });
    return this.getById(id);
  }

  // Stores one revision row per field whose value changes, all under the next
  // revision_no of the document; returns the changed field names.
  async addRevisions(existing, data, userId, t1, t2) {
    const { modelName, foreignKey } = this.config.revisions;
    const changed = Object.keys(data).filter(
      (key) => revisionValue(existing[key]) !== revisionValue(data[key]),
    );
    if (!changed.length) return changed;
    const last = await models.db1[modelName].max("revision_no", {
      where: { [foreignKey]: existing.id },
      transaction: t1,
    });
    const revisionNo = (Number(last) || 0) + 1;
    for (const field of changed)
      await mirrorCreate(
        modelName,
        {
          [foreignKey]: existing.id,
          revision_no: revisionNo,
          id_user: userId,
          field,
          old_value: revisionValue(existing[field]),
          new_value: revisionValue(data[field]),
        },
        t1,
        t2,
      );
    return changed;
  }

  // decision: "approve" or "reject"; a rejection needs a note. With approvalStages
  // the document moves stage by stage and the progress names who acted (e.g.
  // "approve hr staff"); without it only a pending document is decided, once.
  async decide(id, decision, userId, note, isDoubleDatabase = true, rejectTo = null) {
    if (this.config.withoutApproval) fail(`${this.config.label} has no approval`, 404);
    if (!["approve", "reject"].includes(decision)) fail("Invalid decision");
    if (decision === "reject" && !note?.trim()) fail("note is required for rejection");
    const { approvalStages } = this.config;
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const doc = await this.lock(id, t1);
      const stage = approvalStages ? approvalStages[doc.status] : doc.status === "pending" && { next: "approve" };
      if (!stage) fail(`${this.config.label} is already ${doc.status}`, 409);
      let status = decision === "approve" ? stage.next : "reject";
      let progressStatus = stage.by ? `${decision} ${stage.by}` : decision;
      if (decision === "reject" && stage.rejectTo) {
        const targets = Object.keys(stage.rejectTo);
        const target = rejectTo ?? (targets.length === 1 ? targets[0] : null);
        if (!targets.includes(target)) fail(`reject_to must be one of: ${targets.join(", ")}`);
        status = stage.rejectTo[target];
        progressStatus = `reject ${stage.by} to ${target}`;
      }
      await mirrorUpdate(this.config.modelName, doc.id, { status }, t1, t2);
      await this.addProgress(doc.id, userId, progressStatus, note, t1, t2);
    });
    return this.getById(id);
  }
}

module.exports = { RecruitmentDocumentService, check, findPage, revisionValue };
