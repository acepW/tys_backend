// Maintenance & Facility purchases (docs/procurement-maintenance-facility.md),
// against in-memory rows (single database).
const test = require("node:test");
const assert = require("node:assert/strict");
const purchaseRequestService = require("../src/services/purchaseRequest/purchaseRequest.service");
const gaOrderService = require("../src/services/gaPurchaseOrder/gaPurchaseOrder.service");
const fileService = require("../src/services/file.service");
const { models, db1 } = require("../src/models");

const MF = "Maintenance & Facility";
const fails = (status, pattern) => (error) => (error.statusCode ?? 400) === status && pattern.test(error.message);

// Replaces target[key] for the test only.
function patcher(t) {
  const kept = [];
  t.after(() => { for (const [target, key, value] of kept.reverse()) target[key] = value; });
  return (target, key, value) => { kept.push([target, key, target[key]]); target[key] = value; };
}
const transaction = async () => ({ LOCK: { UPDATE: "UPDATE" }, commit: async () => {}, rollback: async () => {} });

const maintenanceItem = (data = {}) => ({ item_category: "maintenance", maintenance_item_type: "item", id_inventory: 5,
  quantity_unit: "unit", quantity: 1, maintenance_type: "Routine Maintenance", location: "Lantai 2", ...data });
const maintenanceJob = (data = {}) => ({ item_category: "maintenance", maintenance_item_type: "non item",
  item_name: "Servis AC", maintenance_type: "Urgent Maintenance", location: "Ruang Meeting", ...data });
const facilityJob = (data = {}) => ({ item_category: "facility", item_name: "Pasang partisi", location: "Lantai 3", ...data });

test("Maintenance & Facility items follow their own rules; other categories keep theirs", () => {
  const check = (items, category = MF) => purchaseRequestService.validateItems(items, category);
  assert.equal(check([maintenanceItem(), maintenanceJob(), facilityJob()]), null);
  // The category is matched without case or surrounding spaces.
  assert.equal(check([facilityJob()], "  maintenance & FACILITY "), null);
  for (const [item, message] of [
    [maintenanceItem({ item_category: "item" }), /item_category must be maintenance or facility/],
    [facilityJob({ location: " " }), /location is required/],
    [maintenanceJob({ maintenance_item_type: "part" }), /maintenance_item_type must be item or non item/],
    [maintenanceJob({ maintenance_type: "Pengadaan Rutin" }), /maintenance_type must be Routine Maintenance or Urgent Maintenance/],
    [maintenanceItem({ id_inventory: undefined }), /id_inventory is required/],
    [maintenanceItem({ quantity: 0 }), /quantity must be positive/],
    [maintenanceItem({ quantity_unit: "" }), /quantity_unit is required/],
    [maintenanceJob({ item_name: " " }), /item_name is required/],
    [facilityJob({ item_name: undefined }), /item_name is required/],
  ])
    assert.match(check([item]), message);
  // Facility has no maintenance type; it is not asked for.
  assert.equal(check([facilityJob({ maintenance_type: undefined })]), null);
  // Other categories: unchanged rules, and no maintenance or facility items.
  assert.match(check([maintenanceJob()], "Office Equipment"), /id_master_item is required/);
  assert.match(check([{ id_master_item: 3, quantity_unit: "unit", quantity: 1, procurement_type: "Pengadaan Baru",
    item_category: "maintenance" }], "Office Equipment"), /item_category must be item or services/);
  assert.equal(check([{ id_master_item: 3, quantity_unit: "unit", quantity: 1, procurement_type: "Pengadaan Baru",
    item_category: "item" }], "Office Equipment"), null);
});

test("Maintenance & Facility items copy the inventory row or are typed, without a master item", async (t) => {
  const patch = patcher(t);
  const db = models.db1;
  const saved = [];
  patch(db.PurchaseRequestItem, "findAll", async () => []);
  patch(db.PurchaseRequestItem, "create", async (data) => { saved.push(data); return { id: saved.length }; });
  patch(db.MasterItem, "findAll", async () => { throw new Error("no master lookup expected"); });
  patch(db.Inventory, "findAll", async ({ where }) => [
    { id: 5, id_master_item: 9, item_name: "AC Daikin", brand: "Daikin", model_number: "FTV25", size: "1 PK",
      material: null, other: null, quantity: "1.00" },
    { id: 6, id_master_item: 9, item_name: "AC Lama", quantity: "0.00" },
  ].filter((row) => where.id.includes(row.id)));
  patch(fileService, "syncFiles", async () => {});
  const parent = { id: 20, purchase_request_category: MF };
  await purchaseRequestService.syncItems(parent,
    [maintenanceItem({ brand: "Daikin Inverter" }), maintenanceJob(), facilityJob()], 7, {}, null);

  const [item, job, facility] = saved;
  // The item: name and master from the inventory row; the specification defaults to it.
  assert.deepEqual([item.id_inventory, item.id_master_item, item.item_name, item.brand, item.model_number, item.size,
    item.quantity, item.quantity_unit, item.maintenance_type, item.location, item.procurement_type],
  [5, 9, "AC Daikin", "Daikin Inverter", "FTV25", "1 PK", 1, "unit", "Routine Maintenance", "Lantai 2", null]);
  // Typed jobs: no master, inventory, quantity or specification.
  assert.deepEqual([job.item_name, job.id_master_item, job.id_inventory, job.quantity, job.quantity_unit, job.brand,
    job.maintenance_item_type, job.maintenance_type], ["Servis AC", null, null, null, null, null, "non item", "Urgent Maintenance"]);
  assert.deepEqual([facility.item_category, facility.maintenance_item_type, facility.maintenance_type, facility.location,
    facility.id_requester, facility.purchase_request_category], ["facility", null, null, "Lantai 3", 7, MF]);

  // Only an inventory row still in stock may be maintained (P4).
  await assert.rejects(purchaseRequestService.syncItems(parent, [maintenanceItem({ id_inventory: 6 })], 7, {}, null),
    fails(404, /Inventory 6 not found or out of stock/));
  await assert.rejects(purchaseRequestService.syncItems(parent, [maintenanceItem({ id_inventory: 7 })], 7, {}, null),
    fails(404, /Inventory 7 not found or out of stock/));
});

// A pending purchase request of user 7 in the given category.
function mockRequest(t, category, items = []) {
  const patch = patcher(t);
  const db = models.db1;
  const request = { id: 1, status: "pending", id_user_request: 7, purchase_request_category: category };
  const writes = [];
  patch(db1, "transaction", transaction);
  patch(db.PurchaseRequest, "findByPk", async () => ({ ...request, toJSON: () => ({ ...request }) }));
  patch(db.PurchaseRequest, "update", async (data) => { Object.assign(request, data); return [1]; });
  patch(db.PurchaseRequestItem, "findAll", async () => items);
  patch(db.PurchaseRequestItem, "update", async (data, { where }) => { writes.push([where.id, data]); return [1]; });
  patch(db.PurchaseRequestVerificationProgress, "create", async (data) => data);
  patch(purchaseRequestService, "getById", async () => request);
  return { request, writes };
}

test("Editing checks the items against the category after the edit", async (t) => {
  const { request } = mockRequest(t, "Office Equipment");
  // Switching to or from Maintenance & Facility needs the items again.
  await assert.rejects(purchaseRequestService.update(1, { purchase_request_category: MF }, undefined, 7, false),
    fails(400, /items must be sent when the category changes to or from Maintenance & Facility/));
  await assert.rejects(purchaseRequestService.update(1, { purchase_request_category: MF },
    [{ id_master_item: 3, quantity_unit: "unit", quantity: 1, procurement_type: "Pengadaan Baru", item_category: "item" }], 7, false),
  fails(400, /item_category must be maintenance or facility/));
  assert.equal(request.purchase_request_category, "Office Equipment"); // nothing saved
});

test("GA approves Maintenance & Facility items without an asset category", async (t) => {
  const { writes } = mockRequest(t, MF, []);
  const items = [{ id: 1, item_category: "maintenance" }, { id: 2, item_category: "facility" }];
  models.db1.PurchaseRequest.findByPk = async () => ({ id: 1, status: "request ga", id_user_request: 7 });
  models.db1.PurchaseRequestItem.findAll = async () => items;
  await purchaseRequestService.action(1, "approve_ga", 9, "OK", [
    { id_purchase_request_item: 1, decision: "approved", asset_category: "asset" },
    { id_purchase_request_item: 2, decision: "rejected" },
  ], false);
  assert.deepEqual(writes.slice(0, 2), [
    [1, { ga_decision: "approved", asset_category: null }],
    [2, { ga_decision: "rejected", asset_category: null }],
  ]);
  // Other items still need one.
  items.push({ id: 3, item_category: "item" });
  models.db1.PurchaseRequest.findByPk = async () => ({ id: 1, status: "request ga", id_user_request: 7 });
  await assert.rejects(purchaseRequestService.action(1, "approve_ga", 9, null, [
    { id_purchase_request_item: 1, decision: "approved" }, { id_purchase_request_item: 2, decision: "approved" },
    { id_purchase_request_item: 3, decision: "approved" },
  ], false), /asset_category must be asset or non asset/);
});

test("Items to order are listed per order type", async (t) => {
  const patch = patcher(t);
  const wheres = [];
  patch(models.db1.PurchaseRequestItem, "findAll", async ({ where }) => { wheres.push(where); return []; });
  await purchaseRequestService.getToProcessGaOrder(2, "maintenance & facility");
  await purchaseRequestService.getToProcessGaOrder(null, "general");
  await purchaseRequestService.getToProcessGaOrder();
  assert.deepEqual(wheres.map((where) => where.item_category), [["maintenance", "facility"], ["item", "services"], undefined]);
  await assert.rejects(purchaseRequestService.getToProcessGaOrder(null, "urgent"), /order_type must be one of: general, maintenance & facility/);
});

test("A GA purchase order never mixes Maintenance & Facility items with others; jobs are priced as one", async (t) => {
  const patch = patcher(t);
  const db = models.db1;
  let created;
  patch(db.GaPurchaseOrderItem, "findAll", async () => []);
  patch(db.GaPurchaseOrderItem, "create", async (data) => { created = data; return { id: 50 }; });
  patch(db.PurchaseRequestItem, "update", async () => [1]);
  patch(db.File, "findAll", async () => []);
  patch(fileService, "syncFiles", async () => {});
  patch(gaOrderService, "sourceItem", async () => ({
    id: 11, id_purchase_request: 1, id_master_item: null, item_name: "Servis AC", purchase_request_category: MF,
    quantity_unit: null, quantity: null, id_requester: 7, procurement_type: null, item_category: "maintenance",
    maintenance_item_type: "non item", maintenance_type: "Urgent Maintenance", location: "Ruang Meeting", id_inventory: null,
  }));
  await assert.rejects(gaOrderService.syncItems(9, 1, [{ id_purchase_request_item: 11 }], 5, {}, null),
    /is a maintenance & facility item; maintenance & facility items cannot be mixed/);
  await gaOrderService.syncItems(9, 1, [{ id_purchase_request_item: 11, estimated_unit_price: 750000 }], 5, {}, null,
    "maintenance & facility");
  assert.deepEqual([created.estimated_total_price, created.sub_total, created.total, created.quantity, created.maintenance_type,
    created.location, created.item_category], [750000, 750000, 750000, null, "Urgent Maintenance", "Ruang Meeting", "maintenance"]);
  await assert.rejects(gaOrderService.syncItems(9, 1, [{ id_purchase_request_item: 11 }], 5, {}, null, "general"),
    /cannot be mixed/);
});

// A GA purchase order of the given type and status with items 11 and 12;
// realized: ids of the items that already have a purchase realization.
function mockOrder(t, order, realized = new Set()) {
  const patch = patcher(t);
  const db = models.db1;
  const items = [{ id: 11, id_ga_purchase_order: 1, receiving_status: "pending", item_category: "maintenance" },
    { id: 12, id_ga_purchase_order: 1, receiving_status: "pending", item_category: "facility" }];
  const progress = [];
  patch(db1, "transaction", transaction);
  patch(db.GaPurchaseOrder, "findByPk", async () => order);
  patch(db.GaPurchaseOrder, "update", async (data) => { Object.assign(order, data); return [1]; });
  patch(db.GaPurchaseOrderVerificationProgress, "create", async (data) => { progress.push(data.status); return data; });
  patch(db.GaPurchaseOrderItem, "findOne", async ({ where }) => items.find((item) => item.id === Number(where.id)) ?? null);
  patch(db.GaPurchaseOrderItem, "findAll", async () => items.map(({ id }) => ({ id })));
  patch(db.GaPurchaseOrderItemRealization, "create", async (data) => { realized.add(data.id_ga_purchase_order_item); return { id: 70 }; });
  patch(db.GaPurchaseOrderItemRealization, "count", async ({ where }) => (realized.has(where.id_ga_purchase_order_item) ? 1 : 0));
  patch(db.File, "count", async () => 1);
  patch(fileService, "syncFiles", async () => {});
  patch(gaOrderService, "getById", async () => order);
  return { order, progress };
}
const realization = { purchase_realization_date: "2026-12-02", purchase_realization_amount: 750000 };

test("A paid Maintenance & Facility order waits for purchase realizations and finishes with them", async (t) => {
  const { order, progress } = mockOrder(t, { id: 1, status: "request cashier", order_type: "maintenance & facility" });
  await gaOrderService.action(1, "approve_cashier", 6, { payment_amount: 750000, payment_date: "2026-12-01",
    payment_method: "bank", files_payment: [] }, false);
  assert.equal(order.status, "request realization");

  // No goods receiving at all: accept, receipt, return and refund are refused.
  await assert.rejects(gaOrderService.acceptItem(1, 11, 5, { goods_in_date: "2026-12-02", goods_status: "Good Without Exception" }, false),
    fails(409, /has no goods receiving; only purchase realizations are saved/));
  await assert.rejects(gaOrderService.deleteReceipt(1, 11, 5, false), fails(409, /has no goods receiving/));

  await gaOrderService.saveRealization(1, 11, 5, realization, false);
  assert.equal(order.status, "request realization"); // item 12 has none yet
  await gaOrderService.saveRealization(1, 12, 5, realization, false);
  assert.equal(order.status, "finished");
  assert.deepEqual(progress, ["approved cashier", "purchase realization saved", "purchase realization saved", "finished"]);
  // Realizations may still be added once finished, as for other orders.
  await gaOrderService.saveRealization(1, 12, 5, realization, false);
  assert.equal(order.status, "finished");
});

test("Realizations wait for the cashier on a Maintenance & Facility order; other orders are unchanged", async (t) => {
  mockOrder(t, { id: 1, status: "request director", order_type: "maintenance & facility" });
  await assert.rejects(gaOrderService.saveRealization(1, 11, 5, realization, false),
    fails(409, /once the cashier has paid the order/));

  // A general order still goes to receiving and does not finish on realizations.
  const { order } = mockOrder(t, { id: 1, status: "request cashier", order_type: "general" });
  await gaOrderService.action(1, "approve_cashier", 6, { payment_amount: 1, payment_date: "2026-12-01",
    payment_method: "bank", files_payment: [] }, false);
  assert.equal(order.status, "request receiving");
  await gaOrderService.saveRealization(1, 11, 5, realization, false);
  await gaOrderService.saveRealization(1, 12, 5, realization, false);
  assert.equal(order.status, "request receiving");
});
