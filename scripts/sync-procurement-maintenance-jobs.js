// Maintenance Equipment / Non Equipment, Installation Maintenance and the master of
// maintenance and facility jobs (2026-12-09, docs/procurement-maintenance-facility.md
// P11–P13), in DB1 and DB2. Safe to run more than once; run after
// db:sync-procurement-maintenance.
//   1. creates maintenance_facility_jobs.
//   2. purchase_request_items and ga_purchase_order_items: maintenance_item_type
//      item / non item → equipment / non equipment (P11); maintenance_type gains
//      Installation Maintenance (P12); id_maintenance_facility_job is added.
//   3. the jobs typed on purchase request items before (maintenance non equipment,
//      facility) fill the master, one job per type and name whatever its case, and
//      those items and their GA purchase order items point at it (P13).
const { models, db1, db2 } = require("../src/models");

const databases = [["db1", models.db1], ["db2", models.db2]];
const TABLES = [["PurchaseRequestItem", "purchase_request_items"], ["GaPurchaseOrderItem", "ga_purchase_order_items"]];
const OLD_TYPES = { item: "equipment", "non item": "non equipment" };

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const nameKey = (value) => text(value).toLowerCase();

async function migrateItemTable(name, model, table) {
  const queryInterface = model.sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable(table);
  const attributes = model.rawAttributes;
  if (!columns.maintenance_item_type.type.toLowerCase().includes("'equipment'")) {
    // Old and new values side by side while the rows are moved, then only the new ones.
    const { DataTypes } = model.sequelize.Sequelize;
    await queryInterface.changeColumn(table, "maintenance_item_type", {
      type: DataTypes.ENUM("item", "non item", "equipment", "non equipment"),
      allowNull: true,
    });
    for (const [from, to] of Object.entries(OLD_TYPES)) {
      const [result] = await model.sequelize.query(
        `UPDATE ${table} SET maintenance_item_type = ? WHERE maintenance_item_type = ?`,
        { replacements: [to, from] },
      );
      if (result.affectedRows) console.log(`[${name}] ~ ${table}: ${result.affectedRows} ${from} → ${to}`);
    }
    await queryInterface.changeColumn(table, "maintenance_item_type", {
      type: attributes.maintenance_item_type.type,
      allowNull: true,
      comment: attributes.maintenance_item_type.comment,
    });
    console.log(`[${name}] ~ ${table}.maintenance_item_type is equipment / non equipment`);
  }
  if (!columns.maintenance_type.type.includes("'Installation Maintenance'")) {
    await queryInterface.changeColumn(table, "maintenance_type", {
      type: attributes.maintenance_type.type,
      allowNull: true,
      comment: attributes.maintenance_type.comment,
    });
    console.log(`[${name}] ~ ${table}.maintenance_type gains Installation Maintenance`);
  }
  if (!columns.id_maintenance_facility_job) {
    await queryInterface.addColumn(table, "id_maintenance_facility_job", attributes.id_maintenance_facility_job);
    console.log(`[${name}] + ${table}.id_maintenance_facility_job`);
  }
}

// Fills the master from the typed jobs of DB1 and links the items in both databases.
async function backfillJobs() {
  const sequelize = models.db1.PurchaseRequestItem.sequelize;
  const rows = await sequelize.query(
    `SELECT id, item_category, item_name FROM purchase_request_items
     WHERE id_maintenance_facility_job IS NULL
       AND (item_category = 'facility' OR (item_category = 'maintenance' AND maintenance_item_type = 'non equipment'))`,
    { type: "SELECT" },
  );
  let created = 0;
  let linked = 0;
  const jobs = new Map();
  for (const row of rows) {
    const jobType = row.item_category === "facility" ? "facility" : "maintenance";
    const key = nameKey(row.item_name);
    if (!key) continue;
    const mapKey = `${jobType}|${key}`;
    let jobId = jobs.get(mapKey);
    if (!jobId) {
      const found = await models.db1.MaintenanceFacilityJob.findOne({
        where: { job_type: jobType, name_key: key },
        order: [["is_active", "DESC"], ["id", "ASC"]],
      });
      if (found) jobId = found.id;
      else {
        const data = { job_type: jobType, name: text(row.item_name), name_key: key, description: null, is_active: true };
        const job = await models.db1.MaintenanceFacilityJob.create(data);
        await models.db2.MaintenanceFacilityJob.create({ ...data, id: job.id });
        jobId = job.id;
        created += 1;
      }
      jobs.set(mapKey, jobId);
    }
    for (const [, db] of databases) {
      await db.PurchaseRequestItem.update({ id_maintenance_facility_job: jobId }, { where: { id: row.id } });
      await db.GaPurchaseOrderItem.update({ id_maintenance_facility_job: jobId }, { where: { id_purchase_request_item: row.id } });
    }
    linked += 1;
  }
  console.log(`[db1/db2] maintenance & facility jobs: ${created} added to the master, ${linked} purchase request item(s) linked`);
}

const run = async () => {
  try {
    for (const [name, db] of databases) {
      await db.MaintenanceFacilityJob.sync({ alter: false });
      for (const [modelName, table] of TABLES) await migrateItemTable(name, db[modelName], table);
    }
    await backfillJobs();
    console.log("Procurement maintenance jobs sync finished");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
