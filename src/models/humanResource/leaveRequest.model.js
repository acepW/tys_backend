const { DataTypes } = require("sequelize");

// Approval chain, in order. Each stage approves to the next; the director approves to
// "approved", or, for a request created with a referral letter, back to the
// requester to upload the doctor's letter (SKD) and then to HR verification. Those
// last two steps can only be submitted and verified.
const STAGES = ["supervisor", "hr", "spv hr", "manager hr", "director"];
const STATUSES = [
  ...STAGES.map((stage) => `request ${stage}`),
  "request doctor letter",
  "request verification hr",
  "approved",
  ...STAGES.map((stage) => `rejected ${stage}`),
];
// doctor letter = surat keterangan dokter (SKD), referral letter = surat rujukan.
const SICK_LETTER_STATUSES = ["doctor letter", "referral letter"];
// Removed 2026-12-07: HR now picks any active leave type from the leave_types
// master (id_hr_decision_leave_type). Kept for scripts that read old data.
const HR_DECISION_TYPES = ["Sick Leave", "Unpaid Leave", "Annual Leave"];

module.exports = (sequelize) => {
  const LeaveRequest = sequelize.define(
    "LeaveRequest",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      id_employee: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "employees", key: "id" },
        comment: "Employee taking the leave",
      },
      id_department: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "departments", key: "id" },
        comment: "Employee department at request time",
      },
      id_user_request: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "users", key: "id" },
        comment: "User who submitted the request",
      },
      id_leave_type: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "leave_types", key: "id" },
        comment:
          "Requested leave type; required on new requests, NULL on old ones that matched no type",
      },
      type: {
        type: DataTypes.STRING(100),
        allowNull: false,
        comment: "Requested leave type name, copied from leave_types.name (free text before 2026-12-07)",
      },
      start_date: { type: DataTypes.DATEONLY, allowNull: false },
      end_date: { type: DataTypes.DATEONLY, allowNull: false },
      duration: {
        type: DataTypes.DECIMAL(5, 1),
        allowNull: false,
        comment: "Duration in days; defaults to the inclusive day count",
      },
      start_time: {
        type: DataTypes.TIME,
        allowNull: true,
        comment: "Daily leave start time (HH:mm); sent together with end_time",
      },
      end_time: {
        type: DataTypes.TIME,
        allowNull: true,
        comment: "Daily leave end time (HH:mm), after start_time",
      },
      total_hours: {
        type: DataTypes.DECIMAL(6, 2),
        allowNull: true,
        comment: "Total leave hours as sent by the frontend (not calculated here)",
      },
      reason: { type: DataTypes.TEXT, allowNull: false },
      health_facility_name: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "Health facility name (nama fasilitas kesehatan)",
      },
      clinic_phone: {
        type: DataTypes.STRING(50),
        allowNull: true,
        comment: "Clinic phone number",
      },
      clinic_address: { type: DataTypes.TEXT, allowNull: true },
      doctor_name: { type: DataTypes.STRING(255), allowNull: true },
      sick_letter_status: {
        type: DataTypes.ENUM(...SICK_LETTER_STATUSES),
        allowNull: true,
        comment:
          "Optional letter chosen on create: doctor letter (SKD) or referral letter; a referral letter needs the SKD after the director",
      },
      id_hr_decision_leave_type: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "leave_types", key: "id" },
        comment: "Leave type decided by HR at verification (referral letter flow)",
      },
      hr_decision_type: {
        type: DataTypes.STRING(100),
        allowNull: true,
        comment:
          "Name of the leave type decided by HR at verification; type keeps what was requested",
      },
      status: {
        type: DataTypes.ENUM(...STATUSES),
        allowNull: false,
        defaultValue: "request supervisor",
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      tableName: "leave_requests",
      timestamps: true,
      underscored: true,
      indexes: [
        { name: "idx_leave_request_employee", fields: ["id_employee"] },
        { name: "idx_leave_request_status", fields: ["status"] },
      ],
    },
  );

  LeaveRequest.associate = (models) => {
    LeaveRequest.belongsTo(models.Employee, {
      foreignKey: "id_employee",
      as: "employee",
    });
    LeaveRequest.belongsTo(models.LeaveType, {
      foreignKey: "id_leave_type",
      as: "leave_type",
    });
    LeaveRequest.belongsTo(models.LeaveType, {
      foreignKey: "id_hr_decision_leave_type",
      as: "hr_decision_leave_type",
    });
    LeaveRequest.belongsTo(models.Department, {
      foreignKey: "id_department",
      as: "department",
    });
    LeaveRequest.belongsTo(models.User, {
      foreignKey: "id_user_request",
      as: "user_request",
    });
    LeaveRequest.hasMany(models.LeaveRequestVerificationProgress, {
      foreignKey: "id_leave_request",
      as: "verification_progress",
    });
    LeaveRequest.hasMany(models.File, {
      foreignKey: "fileable_id",
      constraints: false,
      scope: { fileable_type: "leave_requests", category: "files_attachment" },
      as: "files_attachment",
    });
  };

  return LeaveRequest;
};

module.exports.STAGES = STAGES;
module.exports.STATUSES = STATUSES;
module.exports.SICK_LETTER_STATUSES = SICK_LETTER_STATUSES;
module.exports.HR_DECISION_TYPES = HR_DECISION_TYPES;
