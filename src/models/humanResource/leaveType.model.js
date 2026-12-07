const { DataTypes } = require("sequelize");

// Master of leave types (izin). A type with fixed_months/fixed_days has a fixed
// duration (e.g. marriage leave 3 days, maternity leave 3 months): the backend
// sets the end date. count_holidays says whether holidays and weekends inside
// the leave count as leave days (calendar days) or are skipped (working days).
module.exports = (sequelize) => {
  const LeaveType = sequelize.define(
    "LeaveType",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true,
        comment: "Shown in the form and copied to leave_requests.type",
      },
      fixed_months: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        comment: "Fixed duration, months part; NULL with fixed_days NULL = not fixed",
      },
      fixed_days: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        comment: "Fixed duration, days part",
      },
      count_holidays: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment:
          "true: holidays/weekends inside the leave count as leave days; false: they are skipped",
      },
      is_paid: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        comment: "false for unpaid leave (payroll)",
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        comment: "Inactive types cannot be chosen on new requests",
      },
    },
    {
      tableName: "leave_types",
      timestamps: true,
      underscored: true,
      indexes: [{ name: "idx_leave_type_active", fields: ["is_active"] }],
    },
  );

  LeaveType.associate = (models) => {
    LeaveType.hasMany(models.LeaveRequest, {
      foreignKey: "id_leave_type",
      as: "leave_requests",
    });
  };

  return LeaveType;
};

// Initial rows, same ids and rules as the frontend's former LEAVE_TYPES constant.
module.exports.SEED = [
  { id: 1, name: "Unpaid Leave", is_paid: false },
  { id: 2, name: "Sick Leave" },
  { id: 3, name: "Annual Leave" },
  { id: 4, name: "Maternity Leave (Wife)", fixed_months: 3, count_holidays: true },
  { id: 5, name: "Marriage Leave", fixed_days: 3 },
  { id: 6, name: "Child's Circumcision Leave", fixed_days: 2 },
  { id: 7, name: "Child's Baptism Leave", fixed_days: 2 },
  { id: 8, name: "Paternity Leave (Husband)", fixed_days: 2 },
  { id: 9, name: "Spouse's Miscarriage Leave (Husband)", fixed_days: 2 },
  { id: 10, name: "Bereavement Leave (Co-habiting Family Member)", fixed_days: 1 },
  { id: 11, name: "Bereavement Leave (Immediate Family Member)", fixed_days: 2 },
  { id: 12, name: "Miscarriage Leave (Wife)", fixed_months: 1, fixed_days: 15, count_holidays: true },
  { id: 13, name: "Hajj Pilgrimage Leave", count_holidays: true },
  { id: 14, name: "Holy Land Leave", fixed_days: 15, count_holidays: true },
  { id: 15, name: "Umrah Pilgrimage Leave", fixed_days: 9, count_holidays: true },
];
