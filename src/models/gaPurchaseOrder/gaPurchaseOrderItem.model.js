const { DataTypes } = require("sequelize");

module.exports = (sequelize) => {
  const GaPurchaseOrderItem = sequelize.define(
    "GaPurchaseOrderItem",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      id_ga_purchase_order: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "ga_purchase_orders", key: "id" },
      },
      id_purchase_request: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "purchase_requests", key: "id" },
      },
      id_purchase_request_item: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: "purchase_request_items", key: "id" },
      },
      id_vendor: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "vendors", key: "id" },
      },
      id_master_item: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "master_items", key: "id" },
        comment: "Copied from purchase request item",
      },
      item_name: { type: DataTypes.STRING(500), allowNull: false },
      brand: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "Brand (merk) of the item",
      },
      model_number: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "Model number, copied from purchase request item (replaces the old serial_number column)",
      },
      size: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "Size (ukuran) of the item",
      },
      material: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "Material (bahan) of the item",
      },
      other: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: "Other specification (lainnya) of the item",
      },
      purchase_request_category: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      // Empty only for maintenance (non item) and facility items (2026-12-01).
      quantity_unit: { type: DataTypes.STRING(100), allowNull: true },
      quantity: { type: DataTypes.DECIMAL(15, 2), allowNull: true },
      id_requester: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "users", key: "id" },
      },
      procurement_type: {
        type: DataTypes.ENUM(
          "Pengadaan Rutin",
          "Pembaruan Stok",
          "Pengadaan Baru",
        ),
        allowNull: true,
        comment: "Empty for maintenance and facility items",
      },
      item_category: {
        type: DataTypes.ENUM("item", "services", "maintenance", "facility"),
        allowNull: false,
        defaultValue: "item",
        comment: "Copied from purchase request item",
      },
      // Maintenance & Facility items, copied from the purchase request item.
      // equipment / non equipment since 2026-12-09 (item / non item before).
      maintenance_item_type: { type: DataTypes.ENUM("equipment", "non equipment"), allowNull: true },
      maintenance_type: {
        type: DataTypes.ENUM("Routine Maintenance", "Urgent Maintenance", "Installation Maintenance"),
        allowNull: true,
      },
      id_maintenance_facility_job: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "maintenance_facility_jobs", key: "id" },
        comment: "Maintenance non equipment / facility: the master job (since 2026-12-09); item_name keeps its name",
      },

      location: { type: DataTypes.STRING(500), allowNull: true },
      id_inventory: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "inventories", key: "id" },
        comment: "Maintenance item: the inventory row being maintained",
      },
      asset_category: {
        type: DataTypes.ENUM("asset", "non asset"),
        allowNull: true,
        comment: "Copied from purchase request item (set by GA on approval)",
      },
      average_usage: { type: DataTypes.STRING(255), allowNull: true },
      remarks: { type: DataTypes.TEXT, allowNull: true },
      product_link: { type: DataTypes.STRING(1000), allowNull: true },
      estimated_unit_price: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      estimated_total_price: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      sub_total: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      tax_ppn: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tax_pph_23: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tax_pp_20: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tax_pph_4_ayat_2: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      ppn: {
        type: DataTypes.DECIMAL(15, 0),
        allowNull: false,
        defaultValue: 0,
      },
      pph: {
        type: DataTypes.DECIMAL(15, 0),
        allowNull: false,
        defaultValue: 0,
      },
      pp_20: {
        type: DataTypes.DECIMAL(15, 0),
        allowNull: false,
        defaultValue: 0,
      },
      pph_4_ayat_2: {
        type: DataTypes.DECIMAL(15, 0),
        allowNull: false,
        defaultValue: 0,
      },
      total: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      receiving_status: {
        type: DataTypes.ENUM(
          "pending",
          "returned",
          "refund requested",
          "accepted",
          "refunded",
        ),
        allowNull: false,
        defaultValue: "pending",
        comment:
          "Per-item receiving status; accepted and refunded are final (refunded = settled with a refund)",
      },
      quantity_good: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
        comment: "Total quantity stocked from every goods receipt (received minus returned)",
      },
      quantity_returned: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
        comment: "Quantity currently returned to the vendor, awaiting replacement or refund",
      },
      quantity_refunded: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
        comment: "Quantity settled by an approved refund",
      },
      receiving_note: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: "Latest accept/return note from GA staff",
      },
      return_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      refund_date: { type: DataTypes.DATE, allowNull: true },
      refund_amount: { type: DataTypes.DECIMAL(15, 2), allowNull: true },
      refund_note: { type: DataTypes.TEXT, allowNull: true },
      refund_received_date: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: "Date the refund money was received, recorded by FAT on approval",
      },
    },
    {
      tableName: "ga_purchase_order_items",
      timestamps: true,
      underscored: true,
      indexes: [
        { fields: ["id_ga_purchase_order"] },
        { fields: ["id_purchase_request"] },
      ],
    },
  );
  GaPurchaseOrderItem.associate = (models) => {
    GaPurchaseOrderItem.belongsTo(models.GaPurchaseOrder, {
      foreignKey: "id_ga_purchase_order",
      as: "ga_purchase_order",
    });
    GaPurchaseOrderItem.belongsTo(models.PurchaseRequest, {
      foreignKey: "id_purchase_request",
      as: "purchase_request",
    });
    GaPurchaseOrderItem.belongsTo(models.PurchaseRequestItem, {
      foreignKey: "id_purchase_request_item",
      as: "purchase_request_item",
    });
    GaPurchaseOrderItem.belongsTo(models.Vendor, {
      foreignKey: "id_vendor",
      as: "vendor",
    });
    GaPurchaseOrderItem.belongsTo(models.User, {
      foreignKey: "id_requester",
      as: "requester",
    });
    GaPurchaseOrderItem.belongsTo(models.MasterItem, {
      foreignKey: "id_master_item",
      as: "master_item",
    });
    GaPurchaseOrderItem.belongsTo(models.MaintenanceFacilityJob, {
      foreignKey: "id_maintenance_facility_job",
      as: "maintenance_facility_job",
      constraints: false,
    });
    GaPurchaseOrderItem.belongsTo(models.Inventory, {
      foreignKey: "id_inventory",
      as: "inventory",
      constraints: false,
    });
    GaPurchaseOrderItem.hasMany(models.GaPurchaseOrderItemReceipt, {
      foreignKey: "id_ga_purchase_order_item",
      as: "receipts",
    });
    GaPurchaseOrderItem.hasMany(models.GaPurchaseOrderItemRealization, {
      foreignKey: "id_ga_purchase_order_item",
      as: "realizations",
    });
    for (const category of [
      "files_product",
      "files_attachment",
      "files_refund_proof",
      "files_refund_received_proof",
    ]) {
      GaPurchaseOrderItem.hasMany(models.File, {
        foreignKey: "fileable_id",
        constraints: false,
        scope: { fileable_type: "ga_purchase_order_items", category },
        as: category,
      });
    }
  };
  return GaPurchaseOrderItem;
};
