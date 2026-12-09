const {
  models,
  fail,
  withTransactions,
  mirrorCreate,
  mirrorUpdate,
  mirrorDestroy,
  syncFiles,
  deactivateFiles,
  documentNumbers,
} = require("../procurement/shared");
const {
  MAINTENANCE_FACILITY_ITEM_CATEGORIES,
  MAINTENANCE_ITEM_TYPES,
  MAINTENANCE_TYPES,
  ORDER_TYPES,
  isMaintenanceFacility,
  maintenanceItemTypeOf,
} = require("../procurement/maintenanceFacility");
const maintenanceFacilityJobService = require("../procurement/maintenanceFacilityJob.service");

const procurementTypes = ["Pengadaan Rutin", "Pembaruan Stok", "Pengadaan Baru"];
const itemCategories = ["item", "services"];
const specFields = ["brand", "model_number", "size", "material", "other"];

// Checks the items of a purchase request against its header category; returns
// the first problem or null. Other categories keep the rules they always had.
// Maintenance & Facility (docs/procurement-maintenance-facility.md): maintenance
// items are equipment from inventory (id_inventory, quantity, unit,
// specification) or a job (non equipment), both with a maintenance_type; facility
// items are jobs too; every one needs a location. A job is picked from the master
// (id_maintenance_facility_job) or typed (item_name, added to the master, P13).
// The old maintenance_item_type names item / non item are changed to equipment /
// non equipment in place (P11).
function validateItems(items, category) {
  if (!Array.isArray(items) || !items.length)
    return "items must be a non-empty array";
  const maintenanceFacility = isMaintenanceFacility(category);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== "object" || Array.isArray(item))
      return `items[${i}] must be an object`;
    if (item.files_product !== undefined && !Array.isArray(item.files_product))
      return `items[${i}].files_product must be an array`;
    if (!maintenanceFacility) {
      const masterId = Number(item.id_master_item);
      if (!Number.isInteger(masterId) || masterId <= 0)
        return `items[${i}].id_master_item is required`;
      if (item.model_number != null && typeof item.model_number !== "string")
        return `items[${i}].model_number must be a string`;
      if (!item.quantity_unit?.trim())
        return `items[${i}].quantity_unit is required`;
      if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0)
        return `items[${i}].quantity must be positive`;
      if (!procurementTypes.includes(item.procurement_type))
        return `items[${i}].procurement_type is invalid`;
      if (!itemCategories.includes(item.item_category))
        return `items[${i}].item_category must be item or services`;
      continue;
    }
    if (!MAINTENANCE_FACILITY_ITEM_CATEGORIES.includes(item.item_category))
      return `items[${i}].item_category must be maintenance or facility`;
    if (typeof item.location !== "string" || !item.location.trim())
      return `items[${i}].location is required`;
    if (item.maintenance_item_type !== undefined)
      item.maintenance_item_type = maintenanceItemTypeOf(item.maintenance_item_type);
    const isItem = item.item_category === "maintenance" && item.maintenance_item_type === "equipment";
    if (item.item_category === "maintenance") {
      if (!MAINTENANCE_ITEM_TYPES.includes(item.maintenance_item_type))
        return `items[${i}].maintenance_item_type must be ${MAINTENANCE_ITEM_TYPES.join(" or ")}`;
      if (!MAINTENANCE_TYPES.includes(item.maintenance_type))
        return `items[${i}].maintenance_type must be ${MAINTENANCE_TYPES.join(" or ")}`;
    }
    if (isItem) {
      const inventoryId = Number(item.id_inventory);
      if (!Number.isInteger(inventoryId) || inventoryId <= 0)
        return `items[${i}].id_inventory is required`;
      if (item.model_number != null && typeof item.model_number !== "string")
        return `items[${i}].model_number must be a string`;
      if (!item.quantity_unit?.trim())
        return `items[${i}].quantity_unit is required`;
      if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0)
        return `items[${i}].quantity must be positive`;
    } else {
      const picked = item.id_maintenance_facility_job;
      const hasJob = picked !== undefined && picked !== null && picked !== "";
      if (!hasJob && (typeof item.item_name !== "string" || !item.item_name.trim()))
        return `items[${i}].item_name or id_maintenance_facility_job is required`;
    }
  }
  return null;
}

// item_name is not taken from the input; it is copied from the master item.
const itemFields = [
  "brand",
  "model_number",
  "size",
  "material",
  "other",
  "quantity_unit",
  "quantity",
  "procurement_type",
  "item_category",
  "remarks",
];
const assetCategories = ["asset", "non asset"];

// Master item of a purchase request or GA purchase order item.
const masterItemInclude = () => ({
  model: models.db1.MasterItem,
  as: "master_item",
  attributes: ["id", "item_code", "item_name"],
});

// Master job of a maintenance non equipment / facility item (P13).
const maintenanceFacilityJobInclude = () => ({
  model: models.db1.MaintenanceFacilityJob,
  as: "maintenance_facility_job",
  attributes: ["id", "job_type", "name", "is_active"],
});

// Inventory row a maintenance item maintains.
const inventoryInclude = () => ({
  model: models.db1.Inventory,
  as: "inventory",
  attributes: ["id", "product_code", "item_name", "serial_number", "id_inventory_location", "id_company"],
});

function itemPayload(item, parent, master, userId) {
  const data = {
    id_purchase_request: parent.id,
    purchase_request_category: parent.purchase_request_category,
    id_master_item: master.id,
    item_name: master.item_name,
  };
  for (const field of itemFields)
    if (item[field] !== undefined) data[field] = item[field];
  data.id_requester = userId;
  return data;
}

// A Maintenance & Facility item. Every column is set, so an item switched from
// one kind to another keeps nothing of the old one. A maintenance item copies its
// name and master item from the inventory row; the specification defaults to the
// row's and may be changed (P4). Jobs (non equipment, facility) have no master
// item, quantity or specification; they point at the master job (P13), already
// resolved by maintenanceFacilityJobService.resolveItems.
function maintenanceFacilityPayload(item, parent, inventory, userId) {
  const isMaintenance = item.item_category === "maintenance";
  const isItem = isMaintenance && item.maintenance_item_type === "equipment";
  const data = {
    id_purchase_request: parent.id,
    purchase_request_category: parent.purchase_request_category,
    item_category: item.item_category,
    maintenance_item_type: isMaintenance ? item.maintenance_item_type : null,
    maintenance_type: isMaintenance ? item.maintenance_type : null,
    location: item.location.trim(),
    id_inventory: isItem ? inventory.id : null,
    id_maintenance_facility_job: isItem ? null : item.id_maintenance_facility_job ?? null,
    id_master_item: isItem ? inventory.id_master_item ?? null : null,
    item_name: isItem ? inventory.item_name : item.item_name.trim(),
    quantity_unit: isItem ? item.quantity_unit : null,
    quantity: isItem ? item.quantity : null,
    procurement_type: null,
    remarks: item.remarks ?? null,
    id_requester: userId,
  };
  for (const field of specFields)
    data[field] = isItem ? (item[field] !== undefined ? item[field] : inventory[field] ?? null) : null;
  return data;
}

class PurchaseRequestService {
  validateItems(items, category) {
    return validateItems(items, category);
  }

  // Inventory rows still in stock, by id; fails when one is missing or empty (P4).
  async stockedInventories(ids, t1) {
    const unique = [...new Set(ids.map(Number))];
    if (!unique.length) return new Map();
    const rows = await models.db1.Inventory.findAll({
      where: { id: unique },
      attributes: ["id", "id_master_item", "item_name", ...specFields, "quantity"],
      transaction: t1,
    });
    const byId = new Map(rows.map((row) => [Number(row.id), row]));
    for (const id of unique)
      if (!byId.has(id) || !(Number(byId.get(id).quantity) > 0))
        fail(`Inventory ${id} not found or out of stock`, 404);
    return byId;
  }

  async getNo(isDoubleDatabase = true) {
    return (
      await documentNumbers("PurchaseRequest", "PUR", isDoubleDatabase)
    ).map((row) => ({
      ...row,
      no_purchase_request: row.document_no,
    }));
  }

  includes() {
    const db = models.db1;
    return [
      {
        model: db.User,
        as: "user_request",
        attributes: ["id", "name", "email"],
      },
      {
        model: db.Company,
        as: "company",
        attributes: ["id", "company_name", "initial_company"],
      },
      { model: db.Department, as: "department" },
      { model: db.Division, as: "division" },
      {
        model: db.PurchaseRequestItem,
        as: "items",
        separate: true,
        order: [["id", "ASC"]],
        include: [
          {
            model: db.User,
            as: "requester",
            attributes: ["id", "name", "email"],
          },
          masterItemInclude(),
          inventoryInclude(),
          maintenanceFacilityJobInclude(),
          {
            model: db.File,
            as: "files_product",
            required: false,
            where: { is_active: true },
          },
        ],
      },
      {
        model: db.PurchaseRequestVerificationProgress,
        as: "verification_progress",
        separate: true,
        order: [["createdAt", "ASC"]],
        include: [{ model: db.User, as: "user", attributes: ["id", "name"] }],
      },
    ];
  }

  async getById(id) {
    const row = await models.db1.PurchaseRequest.findByPk(id, {
      include: this.includes(),
    });
    return row?.toJSON() || null;
  }

  async getAll(where = {}, page, limit) {
    const options = {
      where,
      include: this.includes(),
      order: [["createdAt", "DESC"]],
      distinct: true,
    };
    if (page && limit) {
      options.limit = limit;
      options.offset = (page - 1) * limit;
      const { count, rows } =
        await models.db1.PurchaseRequest.findAndCountAll(options);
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
    return (await models.db1.PurchaseRequest.findAll(options)).map((row) =>
      row.toJSON(),
    );
  }

  // Active master items by id; fails when one of ids is missing or inactive.
  async activeMasters(ids, t1) {
    const unique = [...new Set(ids.map(Number))];
    const rows = await models.db1.MasterItem.findAll({
      where: { id: unique, is_active: true },
      attributes: ["id", "item_code", "item_name"],
      transaction: t1,
    });
    const byId = new Map(rows.map((row) => [Number(row.id), row]));
    for (const id of unique)
      if (!byId.has(id)) fail(`Master item ${id} not found`, 404);
    return byId;
  }

  async syncItems(parent, items, userId, t1, t2) {
    const existing = await models.db1.PurchaseRequestItem.findAll({
      where: { id_purchase_request: parent.id },
      transaction: t1,
    });
    const existingIds = new Set(existing.map((row) => row.id));
    const kept = new Set();
    // Maintenance & Facility items have no master item; a maintenance item
    // points at an inventory row instead.
    const maintenanceFacility = isMaintenanceFacility(parent.purchase_request_category);
    const masters = maintenanceFacility
      ? new Map()
      : await this.activeMasters(
          items.map((item) => item.id_master_item),
          t1,
        );
    const inventories = maintenanceFacility
      ? await this.stockedInventories(
          items
            .filter((item) => item.item_category === "maintenance" && item.maintenance_item_type === "equipment")
            .map((item) => item.id_inventory),
          t1,
        )
      : new Map();
    // Typed jobs go to the master; picked ones take its name (P13).
    if (maintenanceFacility) await maintenanceFacilityJobService.resolveItems(items, t1, t2);
    for (const item of items) {
      const data = maintenanceFacility
        ? maintenanceFacilityPayload(item, parent, inventories.get(Number(item.id_inventory)), userId)
        : itemPayload(item, parent, masters.get(Number(item.id_master_item)), userId);
      let id;
      if (item.id != null) {
        id = Number(item.id);
        if (!existingIds.has(id) || kept.has(id))
          fail(`Invalid or duplicate purchase request item id ${item.id}`);
        kept.add(id);
        await mirrorUpdate("PurchaseRequestItem", id, data, t1, t2);
      } else {
        id = (await mirrorCreate("PurchaseRequestItem", data, t1, t2)).id;
      }
      await syncFiles(
        "purchase_request_items",
        id,
        "files_product",
        item.files_product,
        userId,
        t1,
        t2,
      );
    }
    for (const row of existing) {
      if (kept.has(row.id)) continue;
      await deactivateFiles("purchase_request_items", row.id, t1, t2);
      await mirrorDestroy("PurchaseRequestItem", row.id, t1, t2);
    }
  }

  async create(data, items, userId, isDoubleDatabase = true) {
    const id = await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const parent = await mirrorCreate(
        "PurchaseRequest",
        {
          ...data,
          id_user_request: userId,
          status: "pending",
          request_date: data.request_date || new Date(),
        },
        t1,
        t2,
      );
      await this.syncItems(parent, items, userId, t1, t2);
      await mirrorCreate(
        "PurchaseRequestVerificationProgress",
        {
          id_purchase_request: parent.id,
          id_user: userId,
          status: "pending",
          note: "Purchase request created",
        },
        t1,
        t2,
      );
      return parent.id;
    });
    return this.getById(id);
  }

  async update(id, data, items, userId, isDoubleDatabase = true) {
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const parent = await models.db1.PurchaseRequest.findByPk(id, {
        transaction: t1,
        lock: t1.LOCK.UPDATE,
      });
      if (!parent) fail("Purchase request not found", 404);
      if (parent.status !== "pending")
        fail("Only pending purchase requests can be edited", 409);
      if (parent.id_user_request !== userId)
        fail("Only the creator can edit this purchase request", 403);
      const updated = { ...parent.toJSON(), ...data };
      // Items are checked against the category after the edit.
      if (items !== undefined) {
        const invalid = validateItems(items, updated.purchase_request_category);
        if (invalid) fail(invalid);
      } else if (
        isMaintenanceFacility(updated.purchase_request_category) !==
        isMaintenanceFacility(parent.purchase_request_category)
      ) {
        fail("items must be sent when the category changes to or from Maintenance & Facility");
      }
      await mirrorUpdate("PurchaseRequest", id, data, t1, t2);
      if (items !== undefined)
        await this.syncItems(updated, items, userId, t1, t2);
      else if (data.purchase_request_category !== undefined) {
        const currentItems = await models.db1.PurchaseRequestItem.findAll({
          where: { id_purchase_request: id },
          transaction: t1,
        });
        for (const item of currentItems) {
          await mirrorUpdate(
            "PurchaseRequestItem",
            item.id,
            { purchase_request_category: data.purchase_request_category },
            t1,
            t2,
          );
        }
      }
      await mirrorCreate(
        "PurchaseRequestVerificationProgress",
        {
          id_purchase_request: id,
          id_user: userId,
          status: "pending",
          note: "Purchase request edited",
        },
        t1,
        t2,
      );
    });
    return this.getById(id);
  }

  async action(id, action, userId, note, decisions, isDoubleDatabase = true) {
    // [from status, to status, verification progress status]
    const transitions = {
      request_manager: ["pending", "request manager", "request manager"],
      approve_manager: ["request manager", "request ga", "approved manager"],
      reject_manager: ["request manager", "rejected manager", "rejected manager"],
      approve_ga: ["request ga", "approved ga", "approved ga"],
      reject_ga: ["request ga", "rejected ga", "rejected ga"],
    };
    const transition = transitions[action];
    if (!transition) fail("Invalid action");
    if (action.startsWith("reject") && !note?.trim())
      fail("note is required for rejection");
    await withTransactions(isDoubleDatabase, async (t1, t2) => {
      const parent = await models.db1.PurchaseRequest.findByPk(id, {
        transaction: t1,
        lock: t1.LOCK.UPDATE,
      });
      if (!parent) fail("Purchase request not found", 404);
      if (parent.status !== transition[0])
        fail(`Action ${action} is not allowed from ${parent.status}`, 409);
      if (action === "request_manager" && parent.id_user_request !== userId)
        fail("Only the creator can submit this purchase request", 403);
      const items = await models.db1.PurchaseRequestItem.findAll({
        where: { id_purchase_request: id },
        transaction: t1,
      });
      if (action === "request_manager" && !items.length)
        fail("At least one item is required");
      if (action === "approve_ga") {
        if (!Array.isArray(decisions) || decisions.length !== items.length)
          fail("item_decisions must cover every item");
        const validIds = new Set(items.map((item) => item.id));
        const seen = new Set();
        let approved = 0;
        for (const decision of decisions) {
          const itemId = Number(decision.id_purchase_request_item);
          if (
            !validIds.has(itemId) ||
            seen.has(itemId) ||
            !["approved", "rejected"].includes(decision.decision)
          ) {
            fail("item_decisions contains an invalid item or decision");
          }
          // Maintenance & Facility items never reach inventory, so they have no
          // asset category (P7).
          const item = items.find((row) => row.id === itemId);
          const needsAssetCategory = !MAINTENANCE_FACILITY_ITEM_CATEGORIES.includes(item.item_category);
          if (needsAssetCategory && !assetCategories.includes(decision.asset_category))
            fail("item_decisions asset_category must be asset or non asset");
          seen.add(itemId);
          if (decision.decision === "approved") approved++;
          await mirrorUpdate(
            "PurchaseRequestItem",
            itemId,
            {
              ga_decision: decision.decision,
              asset_category: needsAssetCategory ? decision.asset_category : null,
            },
            t1,
            t2,
          );
        }
        if (!approved)
          fail(
            "At least one item must be approved; use reject_ga to reject the whole request",
          );
      }
      if (action === "reject_ga") {
        for (const item of items)
          await mirrorUpdate(
            "PurchaseRequestItem",
            item.id,
            { ga_decision: "rejected" },
            t1,
            t2,
          );
      }
      await mirrorUpdate(
        "PurchaseRequest",
        id,
        { status: transition[1] },
        t1,
        t2,
      );
      await mirrorCreate(
        "PurchaseRequestVerificationProgress",
        {
          id_purchase_request: id,
          id_user: userId,
          status: transition[2],
          note: note || null,
        },
        t1,
        t2,
      );
    });
    return this.getById(id);
  }

  // orderType (P10): general or maintenance & facility items only, since one GA
  // purchase order never mixes them.
  async getToProcessGaOrder(idCompany, orderType) {
    const db = models.db1;
    const parentWhere = { status: "approved ga" };
    if (idCompany) parentWhere.id_company = idCompany;
    const where = { ga_decision: "approved", id_ga_purchase_order: null };
    if (orderType) {
      if (!ORDER_TYPES.includes(orderType)) fail(`order_type must be one of: ${ORDER_TYPES.join(", ")}`);
      where.item_category = orderType === "general" ? itemCategories : MAINTENANCE_FACILITY_ITEM_CATEGORIES;
    }
    return (
      await db.PurchaseRequestItem.findAll({
        where,
        include: [
          {
            model: db.PurchaseRequest,
            as: "purchase_request",
            required: true,
            where: parentWhere,
          },
          {
            model: db.User,
            as: "requester",
            attributes: ["id", "name", "email"],
          },
          masterItemInclude(),
          inventoryInclude(),
          maintenanceFacilityJobInclude(),
          {
            model: db.File,
            as: "files_product",
            required: false,
            where: { is_active: true },
          },
        ],
        order: [["createdAt", "ASC"]],
      })
    ).map((row) => row.toJSON());
  }
}

module.exports = new PurchaseRequestService();
