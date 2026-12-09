// Interview report templates per position (2026-12-09,
// docs/recruitment-offering-requirement.md R23), in DB1 and DB2. Safe to run more
// than once:
//   1. creates recruitment_report_templates and recruitment_report_template_positions;
//      recruitment_report_items gets id_template.
//   2. for hr and user: when there is no active default template, creates one
//      ("Umum – HR" / "Umum – User") with the same id in both databases.
//   3. items without a template move to the default template of their type.
// Run after db:sync-recruitment-offering (the items need interview_type).
const { models, db1, db2 } = require("../src/models");

const databases = [["db1", models.db1], ["db2", models.db2]];
const DEFAULT_NAMES = { hr: "Umum – HR", user: "Umum – User" };

async function migrateSchema(name, db) {
  await db.RecruitmentReportTemplate.sync({ alter: false });
  await db.RecruitmentReportTemplatePosition.sync({ alter: false });
  const queryInterface = db.RecruitmentReportItem.sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable("recruitment_report_items");
  if (!columns.id_template) {
    await queryInterface.addColumn("recruitment_report_items", "id_template", db.RecruitmentReportItem.rawAttributes.id_template);
    console.log(`[${name}] + recruitment_report_items.id_template`);
  }
}

// The active default template of a type, created in both databases when missing.
async function defaultTemplate(type) {
  const found = await models.db1.RecruitmentReportTemplate.findOne({
    where: { interview_type: type, is_default: true, is_active: true },
    order: [["id", "DESC"]],
  });
  if (found) return found;
  const data = {
    name: DEFAULT_NAMES[type],
    interview_type: type,
    description: "Template default: dipakai posisi yang belum punya template sendiri",
    is_default: true,
    is_active: true,
  };
  const row = await models.db1.RecruitmentReportTemplate.create(data);
  await models.db2.RecruitmentReportTemplate.create({ ...data, id: row.id });
  console.log(`[db1/db2] + report template "${data.name}" (#${row.id}, default ${type})`);
  return row;
}

async function moveItems() {
  for (const type of ["hr", "user"]) {
    const template = await defaultTemplate(type);
    for (const [name, db] of databases) {
      const [count] = await db.RecruitmentReportItem.update(
        { id_template: template.id },
        { where: { interview_type: type, id_template: null } },
      );
      if (count) console.log(`[${name}] ~ ${count} ${type} report item(s) → template #${template.id}`);
    }
  }
}

const run = async () => {
  try {
    for (const [name, db] of databases) await migrateSchema(name, db);
    await moveItems();
    console.log("Recruitment report templates sync finished");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
