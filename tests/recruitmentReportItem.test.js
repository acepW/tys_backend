// Master of the interview report form (docs/recruitment-interview-requirement.md,
// fase H-B; templates per position since 2026-12-09, R23), against in-memory
// tables (single database).
const test = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");
const service = require("../src/services/humanResource/recruitment/reportItem.service");
const templates = require("../src/services/humanResource/recruitment/reportTemplate.service");
const { models, db1 } = require("../src/models");

// In-memory tables: report items, templates, template positions, positions and
// candidates. where values that are arrays match any element (IN); { [Op.ne] }
// and { [Op.like] } work as in SQL.
const MOCKED = ["RecruitmentReportItem", "RecruitmentReportTemplate", "RecruitmentReportTemplatePosition", "Position",
  "RecruitmentCandidate"];
const KEYS = ["findAll", "findOne", "findByPk", "count", "max", "create", "update"];

function mockItems(t, rows, extra = {}) {
  const tables = {
    RecruitmentReportItem: rows.map((row) => ({ ...row })),
    RecruitmentReportTemplate: (extra.templates ?? defaultTemplates()).map((row) => ({ ...row })),
    RecruitmentReportTemplatePosition: (extra.links ?? []).map((row) => ({ ...row })),
    Position: extra.positions ?? [{ id: 2, position_name: "Staff Admin", is_active: true },
      { id: 3, position_name: "Staff Finance", is_active: true }, { id: 4, position_name: "Lama", is_active: false }],
    RecruitmentCandidate: extra.candidates ?? [{ id: 1, id_position: 2, is_active: true }],
  };
  const kept = MOCKED.flatMap((name) => KEYS.map((key) => [models.db1[name], key, models.db1[name][key]]));
  const keptTransaction = db1.transaction;
  t.after(() => {
    for (const [model, key, value] of kept) model[key] = value;
    db1.transaction = keptTransaction;
  });
  const likeOf = (pattern) => new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`, "i");
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (Array.isArray(value)) return value.map(Number).includes(Number(row[key])) || value.includes(row[key]);
    if (value && typeof value === "object" && Op.ne in value) return row[key] != value[Op.ne];
    if (value && typeof value === "object" && Op.like in value) return likeOf(value[Op.like]).test(row[key] ?? "");
    return (row[key] ?? null) === value;
  });
  for (const name of MOCKED) {
    const Model = models.db1[name];
    const table = tables[name];
    const sorted = (list) => (name === "RecruitmentReportItem"
      ? list.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id) : list.sort((a, b) => a.id - b.id));
    Model.findAll = async ({ where } = {}) => sorted(table.filter((row) => matches(row, where))).map((row) => ({ ...row }));
    Model.findOne = async ({ where, order } = {}) => {
      const found = sorted(table.filter((row) => matches(row, where)));
      if (order) found.reverse();
      return found[0] ? { ...found[0] } : null;
    };
    Model.findByPk = async (id) => (table.find((row) => row.id == id) ? { ...table.find((row) => row.id == id) } : null);
    Model.count = async ({ where }) => table.filter((row) => matches(row, where)).length;
    Model.max = async (field, { where } = {}) => Math.max(0, ...table.filter((row) => matches(row, where)).map((row) => row[field]));
    Model.create = async (data) => {
      const row = { id: Math.max(0, ...table.map((item) => item.id)) + 1, ...data };
      table.push(row);
      return { ...row };
    };
    Model.update = async (data, { where }) => {
      const list = table.filter((row) => matches(row, where));
      for (const row of list) Object.assign(row, data);
      return [list.length];
    };
  }
  db1.transaction = async () => ({ LOCK: { UPDATE: "UPDATE" }, commit: async () => {}, rollback: async () => {} });
  const table = tables.RecruitmentReportItem;
  table.tables = tables;
  return table;
}

// The default templates made by the migration from the items before 2026-12-09.
const defaultTemplates = () => [
  { id: 1, name: "Umum – HR", interview_type: "hr", description: null, is_default: true, is_active: true },
  { id: 2, name: "Umum – User", interview_type: "user", description: null, is_default: true, is_active: true },
];

const item = (id, section, group, name, data = {}) => ({
  id, id_template: 1, interview_type: "hr", section, group_name: group, group_description: group ? `${group} desc` : null, item_name: name,
  item_description: null, is_optional: false, required_when: null, sort_order: id * 10, is_active: true, ...data,
});
const items = () => [
  item(1, "Gaya Kerja", "Respon terhadap Lingkungan", "Adaptasi"),
  item(2, "Gaya Kerja", "Respon terhadap Lingkungan", "Komunikasi"),
  item(3, "Gaya Kerja", "Respon terhadap Tekanan", "Emosi"),
  item(4, "Pola Kerja", null, "Produktivitas", { is_optional: true, item_description: "Kuantitas" }),
  item(5, "Hasil Interview", "Faktor Utama", "Motivasi"),
  item(6, "Hasil Interview", "Faktor Lain", "Kemampuan Memimpin", { is_optional: true }),
  item(7, "Hasil Interview", "Faktor Utama", "Etika lama", { is_active: false }),
];

const fails = (status, pattern) => (error) => error.statusCode === status && pattern.test(error.message);

test("the form groups active items by section, then group, with the KS–BS scale", async (t) => {
  mockItems(t, items());
  const form = await service.form();
  assert.deepEqual(form.scale.map((option) => option.value), ["KS", "K", "C", "B", "BS"]);
  assert.deepEqual(
    form.sections.map((section) => [section.name, section.groups.map((group) => [group.name, group.items.map((row) => row.name)])]),
    [
      ["Gaya Kerja", [["Respon terhadap Lingkungan", ["Adaptasi", "Komunikasi"]], ["Respon terhadap Tekanan", ["Emosi"]]]],
      ["Pola Kerja", [[null, ["Produktivitas"]]]],
      ["Hasil Interview", [["Faktor Utama", ["Motivasi"]], ["Faktor Lain", ["Kemampuan Memimpin"]]]],
    ],
  );
  assert.deepEqual(form.sections[1].groups[0].items[0],
    { id: 4, name: "Produktivitas", description: "Kuantitas", is_optional: true, required_when: null });
  assert.equal(form.interview_type, "hr");
  // No position: the default template (2026-12-09).
  assert.deepEqual(form.template, { id: 1, name: "Umum – HR", is_default: true });
  assert.deepEqual(form.options, { candidate_levels: ["junior", "senior"] });
  assert.equal(form.sections[0].groups[0].description, "Respon terhadap Lingkungan desc");
  assert.equal((await service.list()).length, 6);
  assert.equal((await service.list({ includeInactive: true })).length, 7);
});

test("HR adds an item; it goes last unless sort_order is given", async (t) => {
  const table = mockItems(t, items());
  const created = await service.create({ section: " Hasil  Interview ", group_name: "Faktor Lain", item_name: "Bahasa Inggris", is_optional: true }, false);
  assert.deepEqual([created.section, created.sort_order, created.is_optional, created.is_active], ["Hasil Interview", 80, true, true]);
  await service.create({ section: "Pola Kerja", item_name: "Ketelitian", sort_order: 45 }, false);
  assert.deepEqual((await service.list()).map((row) => row.item_name).slice(3, 5), ["Produktivitas", "Ketelitian"]);
  assert.equal(table.length, 9);
});

test("an item needs a section and a name, unique within its section and group", async (t) => {
  mockItems(t, items());
  await assert.rejects(service.create({ item_name: "X" }, false), fails(400, /section is required/));
  await assert.rejects(service.create({ section: "Pola Kerja", item_name: " " }, false), fails(400, /item_name is required/));
  await assert.rejects(service.create({ section: "Gaya Kerja", group_name: "Respon terhadap Lingkungan", item_name: "Adaptasi" }, false),
    fails(400, /already exists/));
  // The same name in another group, or as an inactive item, is fine.
  await service.create({ section: "Gaya Kerja", group_name: "Respon terhadap Tekanan", item_name: "Adaptasi" }, false);
  await service.create({ section: "Hasil Interview", group_name: "Faktor Utama", item_name: "Etika lama" }, false);
  await assert.rejects(service.create({ section: "Pola Kerja", item_name: "Y", sort_order: -1 }, false),
    fails(400, /sort_order must be a whole number/));
  await assert.rejects(service.create({ section: "Pola Kerja", item_name: "Y", is_optional: "yes" }, false),
    fails(400, /is_optional must be true or false/));
});

test("HR edits and deactivates an item; reactivating checks the name again", async (t) => {
  const table = mockItems(t, items());
  await service.update(4, { item_description: "Jumlah pekerjaan", is_optional: false }, false);
  assert.deepEqual([table[3].item_description, table[3].is_optional, table[3].item_name], ["Jumlah pekerjaan", false, "Produktivitas"]);
  await assert.rejects(service.update(4, { section: "" }, false), fails(400, /section is required/));
  await assert.rejects(service.update(2, { item_name: "Adaptasi" }, false), fails(400, /already exists/));
  await service.deactivate(1, false);
  assert.equal(table[0].is_active, false);
  assert.ok(!(await service.list()).some((row) => row.id === 1));
  await service.update(2, { item_name: "Adaptasi" }, false); // free now that item 1 is inactive
  await assert.rejects(service.update(1, { is_active: true }, false), fails(400, /already exists/));
  await assert.rejects(service.update(99, {}, false), fails(404, /not found/));
});

// Laporan Interview User (2026-12-01, docs/recruitment-offering-requirement.md R7–R8):
// its own items; Mandarin and leadership items are required only when the user
// interview requires them.
const userItems = () => [
  ...items(),
  item(11, "Kompetensi Inti", null, "Penguasaan teknis jabatan", { id_template: 2, interview_type: "user", sort_order: 10 }),
  item(12, "Uji Bahasa Mandarin", null, "Mandarin Speaking", { id_template: 2, interview_type: "user", sort_order: 20, required_when: "mandarin" }),
  item(13, "Leadership & Management", null, "Delegasi", { id_template: 2, interview_type: "user", sort_order: 30, required_when: "leadership" }),
];

test("each interview type has its own form; the user form lists the choices of its other parts", async (t) => {
  mockItems(t, userItems());
  const form = await service.form("user");
  assert.equal(form.interview_type, "user");
  assert.deepEqual(form.sections.map((section) => section.name), ["Kompetensi Inti", "Uji Bahasa Mandarin", "Leadership & Management"]);
  assert.equal(form.sections[1].groups[0].items[0].required_when, "mandarin");
  assert.deepEqual(form.options.case_assessments, ["problem diagnosis", "risk", "solution accuracy", "communication", "priority"]);
  assert.deepEqual(form.options.technical_requirement_results, ["meets", "needs consideration", "does not meet"]);
  assert.equal((await service.form()).sections.length, 3); // hr by default, without the user items
  assert.equal((await service.list({ interviewType: "user" })).length, 3);
  assert.equal((await service.list()).length, 9);
  await assert.rejects(service.form("director"), fails(400, /interview_type must be one of: hr, user/));
});

test("a user item is unique within its own form and may be required only for Mandarin or leadership", async (t) => {
  const table = mockItems(t, userItems());
  // Same section, group and name as an HR item, but on the user form.
  const created = await service.create({ interview_type: "user", section: "Gaya Kerja", group_name: "Respon terhadap Lingkungan",
    item_name: "Adaptasi", required_when: "leadership" }, false);
  assert.deepEqual([created.interview_type, created.required_when], ["user", "leadership"]);
  await assert.rejects(service.create({ interview_type: "user", section: "Kompetensi Inti", item_name: "Penguasaan teknis jabatan" }, false),
    fails(400, /already exists/));
  await assert.rejects(service.create({ section: "X", item_name: "Y", required_when: "english" }, false),
    fails(400, /required_when must be one of: mandarin, leadership/));
  await service.update(12, { required_when: null }, false);
  assert.equal(table.find((row) => row.id === 12).required_when, null);
  assert.equal(table.find((row) => row.id === 1).interview_type, "hr");
});

test("user scores need the Mandarin and leadership items only when the interview requires them", async (t) => {
  mockItems(t, userItems());
  const scores = (list) => list.map(([id, score]) => ({ id_report_item: id, score }));
  // Neither required: only the core item; the others are stored as optional.
  const rows = await service.buildScores(scores([[11, "B"]]), null, { interviewType: "user" });
  assert.deepEqual(rows.map((row) => [row.item_name, row.is_optional, row.score]),
    [["Penguasaan teknis jabatan", false, "B"], ["Mandarin Speaking", true, null], ["Delegasi", true, null]]);
  await assert.rejects(service.buildScores(scores([[11, "B"]]), null, { interviewType: "user", mandarin: true }),
    fails(400, /needs a score: Mandarin Speaking/));
  await assert.rejects(service.buildScores(scores([[11, "B"], [12, "C"]]), null, { interviewType: "user", mandarin: true, leadership: true }),
    fails(400, /needs a score: Delegasi/));
  // An HR item is not part of the user form, and the other way round.
  await assert.rejects(service.buildScores(scores([[11, "B"], [1, "B"]]), null, { interviewType: "user" }),
    fails(400, /not an active report item/));
  await assert.rejects(service.buildScores(scores([[11, "B"]]), null), fails(400, /not an active report item/));
});

// Templates per position (2026-12-09, R23): one template may serve many positions;
// a position without its own uses the default of the interview type.
const withTemplates = (t) => mockItems(t, [
  ...userItems(),
  item(21, "Teknis Admin", null, "Ketelitian dokumen", { id_template: 3, sort_order: 10 }),
  item(22, "Teknis Admin", null, "Kecepatan input", { id_template: 3, sort_order: 20, is_optional: true }),
], {
  templates: [...defaultTemplates(),
    { id: 3, name: "Staff Admin – HR", interview_type: "hr", description: null, is_default: false, is_active: true }],
  links: [{ id: 1, id_template: 3, id_position: 2, is_active: true }],
});

test("the form and the scores use the template of the candidate's position, else the default", async (t) => {
  withTemplates(t);
  const byPosition = await service.form("hr", { idPosition: 2 });
  assert.deepEqual(byPosition.template, { id: 3, name: "Staff Admin – HR", is_default: false });
  assert.deepEqual(byPosition.sections.map((section) => section.name), ["Teknis Admin"]);
  // By candidate: candidate 1 is a Staff Admin (position 2).
  assert.equal((await service.form("hr", { idCandidate: 1 })).template.id, 3);
  await assert.rejects(service.form("hr", { idCandidate: 9 }), fails(404, /candidate not found/));
  // Position 3 has no HR template, and no position has a user template: the defaults.
  assert.equal((await service.form("hr", { idPosition: 3 })).template.id, 1);
  assert.equal((await service.form("user", { idPosition: 2 })).template.id, 2);
  // A template may be asked for directly, of the right type.
  assert.equal((await service.form("hr", { idTemplate: 1, idPosition: 2 })).template.id, 1);
  await assert.rejects(service.form("user", { idTemplate: 3 }), fails(400, /is a hr template, not user/));

  const rows = await service.buildScores([{ id_report_item: 21, score: "B" }], null, { interviewType: "hr", idPosition: 2 });
  assert.deepEqual(rows.map((row) => [row.item_name, row.is_optional, row.score]),
    [["Ketelitian dokumen", false, "B"], ["Kecepatan input", true, null]]);
  // An item of the default template is not part of the position's template.
  await assert.rejects(service.buildScores([{ id_report_item: 5, score: "B" }], null, { interviewType: "hr", idPosition: 2 }),
    fails(400, /not an active report item of the template "Staff Admin – HR"/));
});

test("an item belongs to a template; without one it goes to the default of its type", async (t) => {
  const table = withTemplates(t);
  const created = await service.create({ id_template: 3, section: "Teknis Admin", item_name: "Arsip" }, false);
  assert.deepEqual([created.id_template, created.interview_type, created.sort_order], [3, "hr", 30]);
  // The same name in another template is fine; in the same one it is not.
  await service.create({ id_template: 1, section: "Teknis Admin", item_name: "Arsip" }, false);
  await assert.rejects(service.create({ id_template: 3, section: "Teknis Admin", item_name: "Arsip" }, false), fails(400, /already exists/));
  await assert.rejects(service.create({ id_template: 3, interview_type: "user", section: "X", item_name: "Y" }, false),
    fails(400, /is a hr template, not user/));
  await assert.rejects(service.create({ id_template: 99, section: "X", item_name: "Y" }, false), fails(404, /template not found/));
  const user = await service.create({ interview_type: "user", section: "Kompetensi Inti", item_name: "Inisiatif" }, false);
  assert.equal(user.id_template, 2);
  // Moving an item moves its interview type with it; the type alone cannot change.
  await service.update(21, { id_template: 1 }, false);
  assert.equal(table.find((row) => row.id === 21).id_template, 1);
  await assert.rejects(service.update(21, { interview_type: "user" }, false), fails(400, /follows the template/));
  await assert.rejects(service.update(21, { id_template: null }, false), fails(400, /id_template is required/));
  assert.equal((await service.list({ idTemplate: 3 })).length, 2);
});

test("HR makes a template for several positions; a position has one active template per type", async (t) => {
  const table = withTemplates(t);
  const { tables } = table;
  for (const [body, pattern, status] of [
    [{ interview_type: "hr" }, /name is required/, 400],
    [{ name: "X", interview_type: "director" }, /interview_type must be one of: hr, user/, 400],
    [{ name: "X", interview_type: "hr", id_positions: "2" }, /id_positions must be an array/, 400],
    [{ name: "X", interview_type: "hr", id_positions: [3, 3] }, /lists a position twice/, 400],
    [{ name: "X", interview_type: "hr", id_positions: [4, 9] }, /Position not found or inactive: 4, 9/, 404],
    [{ name: "X", interview_type: "hr", id_positions: [3, 2] }, /Position 2 already uses the hr template "Staff Admin – HR"/, 409],
    [{ name: "Staff Admin – HR", interview_type: "hr" }, /already exists/, 400],
    [{ name: "X", interview_type: "hr", is_default: true, id_positions: [3] }, /A default template has no positions/, 400],
  ])
    await assert.rejects(templates.create(body, false), fails(status, pattern));

  // The same position may have a user template, and one template serves many positions.
  const user = await templates.create({ name: "Staff – User", interview_type: "user", id_positions: [2, 3] }, false);
  assert.deepEqual([user.interview_type, user.is_default, user.id_positions], ["user", false, [2, 3]]);
  assert.equal((await service.form("user", { idPosition: 3 })).template.id, user.id);

  // id_positions replaces the positions: removed ones are deactivated, then may be used again.
  await templates.update(user.id, { id_positions: [3] }, false);
  assert.deepEqual(tables.RecruitmentReportTemplatePosition.filter((row) => row.id_template === user.id)
    .map((row) => [row.id_position, row.is_active]), [[2, false], [3, true]]);
  await templates.update(user.id, { id_positions: [3, 2] }, false);
  assert.deepEqual((await templates.getById(user.id)).id_positions, [2, 3]);
  await assert.rejects(templates.update(user.id, { interview_type: "hr" }, false), fails(400, /cannot be changed/));

  const list = await templates.list({ interviewType: "hr" });
  assert.deepEqual(list.map((row) => [row.id, row.is_default, row.item_count, row.id_positions]), [[1, true, 6, []], [3, false, 2, [2]]]);
  assert.deepEqual((await templates.list({ idPosition: 2 })).map((row) => row.id), [3, user.id]);
  assert.deepEqual((await templates.list({ search: "admin" })).map((row) => row.id), [3]);

  // Deactivated: the position falls back to the default, and may get another template.
  await templates.deactivate(3, false);
  assert.equal((await service.form("hr", { idPosition: 2 })).template.id, 1);
  await templates.create({ name: "Admin baru", interview_type: "hr", id_positions: [2] }, false);
  await assert.rejects(templates.update(3, { is_active: true }, false), fails(409, /Position 2 already uses/));
  await assert.rejects(templates.getById(99), fails(404, /not found/));
});

test("there is always one default per type; another template may become the default", async (t) => {
  const { tables } = withTemplates(t);
  await assert.rejects(templates.deactivate(1, false), fails(409, /Make another hr template the default first/));
  await assert.rejects(templates.update(1, { is_default: false }, false), fails(409, /default first/));
  await assert.rejects(templates.update(3, { is_default: true }, false), fails(400, /A default template has no positions/));
  await templates.update(3, { is_default: true, id_positions: [] }, false);
  assert.deepEqual(tables.RecruitmentReportTemplate.filter((row) => row.interview_type === "hr").map((row) => [row.id, row.is_default]),
    [[1, false], [3, true]]);
  assert.equal((await service.form("hr", { idPosition: 2 })).template.id, 3);
  // Without any default the form cannot be built.
  tables.RecruitmentReportTemplate.find((row) => row.id === 2).is_active = false;
  await assert.rejects(service.form("user"), fails(409, /There is no default user report template/));
});

test("a template is duplicated with its active items, as a new non-default template", async (t) => {
  const { tables } = withTemplates(t);
  const copy = await templates.duplicate(1, { name: "Staff Finance – HR", id_positions: [3] }, false);
  assert.deepEqual([copy.name, copy.interview_type, copy.is_default, copy.id_positions], ["Staff Finance – HR", "hr", false, [3]]);
  assert.deepEqual(copy.items.map((row) => [row.item_name, row.id_template, row.is_optional]),
    [["Adaptasi", copy.id, false], ["Komunikasi", copy.id, false], ["Emosi", copy.id, false], ["Produktivitas", copy.id, true],
      ["Motivasi", copy.id, false], ["Kemampuan Memimpin", copy.id, true]]);
  assert.equal(tables.RecruitmentReportItem.filter((row) => row.id_template === 1).length, 7); // source unchanged
  const unnamed = await templates.duplicate(3, {}, false);
  assert.equal(unnamed.name, "Staff Admin – HR (copy)");
  await assert.rejects(templates.duplicate(3, { name: "Staff Admin – HR v2", id_positions: [2] }, false), fails(409, /already uses/));
  await assert.rejects(templates.duplicate(3, {}, false), fails(400, /already exists/)); // "(copy)" is taken now
});
