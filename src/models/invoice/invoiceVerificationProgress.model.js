const { DataTypes } = require("sequelize");

module.exports = (sequelize) => {
  const InvoiceVerificationProgress = sequelize.define(
    "InvoiceVerificationProgress",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        comment: "Primary key for Invoice Verification Progress",
      },
      id_invoice: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: "invoices",
          key: "id",
        },
        comment: "Foreign key to invoices table",
      },
      id_user: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: "users",
          key: "id",
        },
        comment: "Foreign key to users table",
      },
      note: {
        type: DataTypes.TEXT("long"),
        allowNull: true,
        comment: "Description",
      },
      status: {
        type: DataTypes.ENUM(
          "created",
          "submitted",
          "on verification",
          "rejected",
          "approved",
          "signing",
          "waiting for payment",
          "payment uploaded",
          "payment accepted",
          "payment rejected",
          "tax invoice requested",
          "tax invoice issued",
          "final invoice requested",
          "final invoice issued",
          "cancelled",
          "wht uploaded",
          "wht accepted",
          "wht rejected",
          "paid & clear",
          "revision requested",
          "revision request rejected",
          "revised",
          "revision approved",
          "revision rejected",
          "paid",
          "cancellation requested",
          "cancellation reviewed",
          "cancellation verified",
          "cancellation rejected",
          "converted",
          "paid cancellation requested",
          "paid cancellation resubmitted",
          "paid cancellation approved",
          "paid cancellation held",
          "paid cancellation rejected",
          "paid cancellation withdrawn",
          "paid cancellation completed",
          "paid cancellation refund requested",
        ),
        allowNull: false,
        comment: "Status of Invoice Progress",
      },

      is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
        comment: "Status of InvoiceVerificationProgress (active/inactive)",
      },
    },
    {
      tableName: "invoice_verification_progress",
      timestamps: true,
      underscored: true,
      indexes: [
        {
          name: "idx_id_invoice",
          fields: ["id_invoice"],
        },
        {
          name: "idx_id_user",
          fields: ["id_user"],
        },
      ],
    },
  );

  // Define associations (untuk future development)
  InvoiceVerificationProgress.associate = (models) => {
    // Contoh: InvoiceVerificationProgress dapat memiliki relasi dengan Order, dll
    // InvoiceVerificationProgress.hasMany(models.Order, { ... });

    //Invoice Verification Progress belongs to Invoice
    InvoiceVerificationProgress.belongsTo(models.Invoice, {
      foreignKey: "id_invoice",
      as: "invoice",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Invoice Verification Progress belongs to User
    InvoiceVerificationProgress.belongsTo(models.User, {
      foreignKey: "id_user",
      as: "user",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    // Every file of the step, whatever its category: files sent with the step
    // itself (revision, rejections) and snapshots of the files the step stored
    // on another record (payment proof, tax/final invoice, withholding tax
    // receipt, cancellation files, transfer proof).
    InvoiceVerificationProgress.hasMany(models.File, {
      foreignKey: "fileable_id",
      constraints: false,
      scope: { fileable_type: "invoice_verification_progress" },
      as: "attachments",
    });

    // Client chat proof attached to a revision request
    InvoiceVerificationProgress.hasMany(models.File, {
      foreignKey: "fileable_id",
      constraints: false,
      scope: {
        fileable_type: "invoice_verification_progress",
        category: "revision_attachment",
      },
      as: "revision_attachment",
    });

    // Screenshots of what is wrong with a rejected withholding tax receipt
    InvoiceVerificationProgress.hasMany(models.File, {
      foreignKey: "fileable_id",
      constraints: false,
      scope: {
        fileable_type: "invoice_verification_progress",
        category: "wht_reject_attachment",
      },
      as: "wht_reject_attachment",
    });

    // Optional files of an AR & AP rejection of a paid invoice cancellation
    InvoiceVerificationProgress.hasMany(models.File, {
      foreignKey: "fileable_id",
      constraints: false,
      scope: {
        fileable_type: "invoice_verification_progress",
        category: "paid_cancellation_reject_attachment",
      },
      as: "paid_cancellation_reject_attachment",
    });
  };

  return InvoiceVerificationProgress;
};
