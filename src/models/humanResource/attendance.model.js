const { DataTypes } = require("sequelize");

module.exports = (sequelize) => {
  const Attendance = sequelize.define(
    "Attendance",
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      id_employee: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "employees", key: "id" },
      },
      attendance_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
      check_in_at: { type: DataTypes.DATE, allowNull: true },
      check_out_at: { type: DataTypes.DATE, allowNull: true },
      break_out_at: { type: DataTypes.DATE, allowNull: true },
      break_in_at: { type: DataTypes.DATE, allowNull: true },
      overtime_in_at: { type: DataTypes.DATE, allowNull: true },
      overtime_out_at: { type: DataTypes.DATE, allowNull: true },
      first_punch_at: { type: DataTypes.DATE, allowNull: true },
      last_punch_at: { type: DataTypes.DATE, allowNull: true },
      work_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      id_work_schedule: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment:
          "Work schedule version used for late/overtime; NULL when no schedule covers the date",
      },
      is_holiday: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment:
          "Date is in holidays (category holiday): no late/early leave, all worked time is overtime",
      },
      late_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: "Minutes the first check-in is after the scheduled check-in time",
      },
      early_leave_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: "Minutes the last check-out is before the scheduled check-out time",
      },
      overtime_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: "Raw minutes from the scheduled check-out time to the last exit punch",
      },
      overtime_hours: {
        type: DataTypes.DECIMAL(5, 1),
        allowNull: false,
        defaultValue: 0,
        comment: "overtime_minutes rounded down to 30-minute blocks, in hours",
      },
      id_leave_request: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment: "Approved leave request covering this date (the earliest when there are several)",
      },
      id_leave_type: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment: "Leave type used for attendance: HR's decision, else the requested type",
      },
      leave_start_time: {
        type: DataTypes.TIME,
        allowNull: true,
        comment: "Local start of the leave on this date",
      },
      leave_end_time: {
        type: DataTypes.TIME,
        allowNull: true,
        comment: "Local end of the leave on this date",
      },
      leave_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: "Leave minutes on this date",
      },
      is_full_day_leave: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: "Leave covers the whole scheduled working day",
      },
      status: {
        // leave: approved leave and no punches (since 2026-12-07)
        type: DataTypes.ENUM("present", "incomplete", "leave"),
        allowNull: false,
        defaultValue: "incomplete",
      },
    },
    {
      tableName: "attendances",
      timestamps: true,
      underscored: true,
      indexes: [
        {
          name: "uq_attendance_employee_date",
          unique: true,
          fields: ["id_employee", "attendance_date"],
        },
        { name: "idx_attendance_date", fields: ["attendance_date"] },
      ],
    },
  );

  Attendance.associate = (models) => {
    Attendance.belongsTo(models.Employee, {
      foreignKey: "id_employee",
      as: "employee",
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    });
    Attendance.belongsTo(models.WorkSchedule, {
      foreignKey: "id_work_schedule",
      as: "work_schedule",
      constraints: false,
    });
    Attendance.belongsTo(models.LeaveRequest, {
      foreignKey: "id_leave_request",
      as: "leave_request",
      constraints: false,
    });
    Attendance.belongsTo(models.LeaveType, {
      foreignKey: "id_leave_type",
      as: "leave_type",
      constraints: false,
    });
  };

  return Attendance;
};
