const { DataTypes } = require("sequelize");

module.exports = (sequelize) => {
  const Users = sequelize.define(
    "Users",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        comment: "Primary key for Users",
      },
      // Since 2026-12-01 a user is made from an employee: its name, company and
      // placement follow the employee (docs/user-employee-link.md). Null for users
      // not linked yet.
      id_employee: {
        type: DataTypes.INTEGER,
        allowNull: true,
        unique: true,
        references: {
          model: "employees",
          key: "id",
        },
        comment: "Employee of the user; one user per employee",
      },
      id_company: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: "companies",
          key: "id",
        },
        comment: "Company, from the employee",
      },
      // Empty for a user with a global position (Direktur, ...), like id_department.
      id_division: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: "divisions",
          key: "id",
        },
        comment: "Id division from divisions",
      },
      id_department: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: "departments",
          key: "id",
        },
        comment: "Id department from departments",
      },
      id_position: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: "positions",
          key: "id",
        },
        comment: "Id position from positions",
      },
      email: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
        },
        comment: "Users name",
      },
      name: {
        type: DataTypes.STRING(200),
        allowNull: false,
        comment: "Users name",
      },
      password: {
        type: DataTypes.STRING(200),
        allowNull: false,
        comment: "Users password",
      },
      // No longer used since 2026-12-01 (access follows the position); kept for old rows.
      role: {
        type: DataTypes.STRING(200),
        allowNull: true,
        comment: "Users role (no longer used)",
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
        comment: "Status of Users (active/inactive)",
      },
    },
    {
      tableName: "users",
      timestamps: true,
      underscored: true,
      indexes: [
        {
          name: "idx_id_division",
          fields: ["id_division"],
        },
        {
          name: "idx_id_department",
          fields: ["id_department"],
        },
        {
          name: "idx_id_position",
          fields: ["id_position"],
        },
        {
          name: "idx_email",
          fields: ["email"],
        },
        {
          name: "idx_role",
          fields: ["role"],
        },
        {
          name: "idx_is_active",
          fields: ["is_active"],
        },
      ],
    }
  );

  // Define associations (untuk future development)
  Users.associate = (models) => {
    // Contoh: Users dapat memiliki relasi dengan Order, dll
    // Users.hasMany(models.Order, { ... });

    //Users belongs to Division
    Users.belongsTo(models.Division, {
      foreignKey: "id_division",
      as: "division",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users belongs to Department
    Users.belongsTo(models.Department, {
      foreignKey: "id_department",
      as: "department",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users belongs to Position
    Users.belongsTo(models.Position, {
      foreignKey: "id_position",
      as: "position",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    // The employee the user was made from, and its company (2026-12-01).
    Users.belongsTo(models.Employee, {
      foreignKey: "id_employee",
      as: "employee",
      constraints: false,
    });
    Users.belongsTo(models.Company, {
      foreignKey: "id_company",
      as: "company",
      constraints: false,
    });

    //Users has many Service Pricing
    Users.hasMany(models.ServicePricing, {
      foreignKey: "id_user_create",
      as: "created_service_pricing",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Service Pricing
    Users.hasMany(models.ServicePricing, {
      foreignKey: "id_user_approve",
      as: "approved_service_pricing",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Service Pricing
    Users.hasMany(models.ServicePricing, {
      foreignKey: "id_user_reject",
      as: "rejected_service_pricing",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Quotation
    Users.hasMany(models.Quotation, {
      foreignKey: "id_user_create",
      as: "created_quotation",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Quotation
    Users.hasMany(models.Quotation, {
      foreignKey: "id_user_approve",
      as: "approved_quotation",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Quotation
    Users.hasMany(models.Quotation, {
      foreignKey: "id_user_reject",
      as: "rejected_quotation",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Contract Verification Progress
    Users.hasMany(models.ContractVerificationProgress, {
      foreignKey: "id_user",
      as: "verification_progress",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Invoice
    Users.hasMany(models.Invoice, {
      foreignKey: "id_user_create",
      as: "created_invoice",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Invoice
    Users.hasMany(models.Invoice, {
      foreignKey: "id_user_approve",
      as: "approved_invoice",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Invoice
    Users.hasMany(models.Invoice, {
      foreignKey: "id_user_reject",
      as: "rejected_invoice",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Invoice Verification Progress
    Users.hasMany(models.InvoiceVerificationProgress, {
      foreignKey: "id_user",
      as: "invoice_verification_progress",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Debit Note
    Users.hasMany(models.DebitNote, {
      foreignKey: "id_user_create",
      as: "created_debit_note",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Debit Note
    Users.hasMany(models.DebitNote, {
      foreignKey: "id_user_approve",
      as: "approved_debit_note",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Debit Note
    Users.hasMany(models.DebitNote, {
      foreignKey: "id_user_reject",
      as: "rejected_debit_note",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Debit Note
    Users.hasMany(models.DebitNote, {
      foreignKey: "id_user_paid",
      as: "paid_debit_note",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    Users.hasMany(models.DebitNoteVerificationProgress, {
      foreignKey: "id_user",
      as: "debit_note_verification_progress",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many contract plan (started)
    Users.hasMany(models.ContractProjectPlan, {
      foreignKey: "id_user_started",
      as: "started_contract_plans",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many contract plan (stopped)
    Users.hasMany(models.ContractProjectPlan, {
      foreignKey: "id_user_stopped",
      as: "stopped_contract_plans",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many contract plan point
    Users.hasMany(models.ContractProjectPlanPoint, {
      foreignKey: "id_user",
      as: "contract_plan_points",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many contract plan cost
    Users.hasMany(models.ContractProjectPlanCost, {
      foreignKey: "id_user",
      as: "contract_plan_costs",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Payment Request Verification Progress
    Users.hasMany(models.PaymentRequestVerificationProgress, {
      foreignKey: "id_user",
      as: "payment_request_verification_progress",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Vendor Verification Progress
    Users.hasMany(models.VendorVerificationProgress, {
      foreignKey: "id_user",
      as: "vendor_verification_progress",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });

    //Users has many Vendor
    Users.hasMany(models.Vendor, {
      foreignKey: "id_user_request",
      as: "vendor_request",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });
  };

  return Users;
};
