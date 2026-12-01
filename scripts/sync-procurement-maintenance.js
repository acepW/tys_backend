// Maintenance & Facility purchases and 3-digit product codes (2026-12-01,
// docs/procurement-maintenance-facility.md), in DB1 and DB2. Safe to run more than
// once:
//   1. purchase_request_items and ga_purchase_order_items: quantity, quantity_unit
//      and procurement_type become nullable, item_category gains maintenance and
//      facility, and maintenance_item_type, maintenance_type, location and
//      id_inventory are added.
//   2. ga_purchase_orders gets order_type (existing orders: general) and its status
//      gains "request realization".
//   3. Product codes of 4 digits or more are shortened to at least 3 (LTP-00001 →
//      LTP-001) in inventories and in the copies kept by inventory_opname_items (P1).
//   4. Reports the purchase requests whose category is already "Maintenance &
//      Facility": pending ones must follow the new item rules when edited.
const { models, db1, db2 } = require("../src/models");

const databases = [["db1", models.db1], ["db2", models.db2]];
const ITEM_COLUMNS = ["maintenance_item_type", "maintenance_type", "location", "id_inventory"];
const NULLABLE_COLUMNS = ["quantity_unit", "quantity", "procurement_type"];

async function migrateItemTable(name, model, table) {
  const queryInterface = model.sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable(table);
  const attributes = model.rawAttributes;
  for (const column of NULLABLE_COLUMNS) {
    if (columns[column].allowNull) continue;
    await queryInterface.changeColumn(table, column, {
      type: attributes[column].type,
      allowNull: true,
      comment: attributes[column].comment,
    });
    console.log(`[${name}] ~ ${table}.${column} is nullable`);
  }
  if (!columns.item_category.type.toLowerCase().includes("'maintenance'")) {
    await queryInterface.changeColumn(table, "item_category", {
      type: attributes.item_category.type,
      allowNull: false,
      defaultValue: attributes.item_category.defaultValue,
      comment: attributes.item_category.comment,
    });
    console.log(`[${name}] ~ ${table}.item_category gains maintenance / facility`);
  }
  for (const column of ITEM_COLUMNS) {
    if (columns[column]) continue;
    await queryInterface.addColumn(table, column, attributes[column]);
    console.log(`[${name}] + ${table}.${column}`);
  }
}

async function migrateOrderTable(name, db) {
  const model = db.GaPurchaseOrder;
  const queryInterface = model.sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable("ga_purchase_orders");
  if (!columns.order_type) {
    await queryInterface.addColumn("ga_purchase_orders", "order_type", model.rawAttributes.order_type);
    console.log(`[${name}] + ga_purchase_orders.order_type (existing orders: general)`);
  }
  if (!columns.status.type.toLowerCase().includes("'request realization'")) {
    await queryInterface.changeColumn("ga_purchase_orders", "status", {
      type: model.rawAttributes.status.type,
      allowNull: false,
      defaultValue: model.rawAttributes.status.defaultValue,
    });
    console.log(`[${name}] ~ ga_purchase_orders.status gains request realization`);
  }
}

// LTP-00012 → LTP-012; LTP-01000 → LTP-1000. Codes already 3 digits are kept.
const shorten = (code) => {
  const match = /^(.*-)(\d{4,})$/.exec(code ?? "");
  if (!match) return code;
  return `${match[1]}${String(Number(match[2])).padStart(3, "0")}`;
};

async function shortenProductCodes(name, db) {
  const sequelize = db.Inventory.sequelize;
  for (const table of ["inventories", "inventory_opname_items"]) {
    const rows = await sequelize.query(
      `SELECT DISTINCT product_code FROM ${table} WHERE product_code REGEXP '-[0-9]{4,}$'`,
      { type: "SELECT" },
    );
    let changed = 0;
    for (const { product_code: code } of rows) {
      const next = shorten(code);
      if (next === code) continue;
      const [result] = await sequelize.query(`UPDATE ${table} SET product_code = ? WHERE product_code = ?`, {
        replacements: [next, code],
      });
      changed += result.affectedRows ?? 0;
    }
    if (rows.length) console.log(`[${name}] ~ ${table}: ${rows.length} product code(s) shortened (${changed} row(s))`);
  }
}

async function reportCategory() {
  const [rows] = await models.db1.PurchaseRequest.sequelize.query(
    `SELECT status, COUNT(*) AS total FROM purchase_requests
     WHERE LOWER(TRIM(purchase_request_category)) = 'maintenance & facility' GROUP BY status`,
  );
  if (!rows.length) return console.log("[db1] no purchase request uses the Maintenance & Facility category yet");
  for (const row of rows)
    console.log(`[db1] ! ${row.total} purchase request(s) with category Maintenance & Facility are ${row.status}${
      row.status === "pending" ? " (must follow the new item rules when edited)" : ""}`);
}

const run = async () => {
  try {
    for (const [name, db] of databases) {
      await migrateItemTable(name, db.PurchaseRequestItem, "purchase_request_items");
      await migrateItemTable(name, db.GaPurchaseOrderItem, "ga_purchase_order_items");
      await migrateOrderTable(name, db);
      await shortenProductCodes(name, db);
    }
    await reportCategory();
    console.log("Procurement maintenance & facility sync finished");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
