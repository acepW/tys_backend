const { DataTypes } = require("sequelize");

// Master of maintenance and facility jobs (since 2026-12-09,
// docs/procurement-maintenance-facility.md P13): the jobs of Maintenance Non
// Equipment (job_type maintenance) and Facility (job_type facility) items. HR/GA
// manage it, and a job typed on a purchase request that is not in it yet is added
// to it. name_key (lower case, single spaces) finds the same name whatever its case.
module.exports = (sequelize) => {
  const MaintenanceFacilityJob = sequelize.define(
    "MaintenanceFacilityJob",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      job_type: {
        type: DataTypes.ENUM("maintenance", "facility"),
        allowNull: false,
        comment: "maintenance: Maintenance Job (non equipment); facility: Facility Job",
      },
      name: { type: DataTypes.STRING(500), allowNull: false, comment: "e.g. Perbaikan atap bocor" },
      name_key: {
        type: DataTypes.STRING(500),
        allowNull: false,
        comment: "name in lower case with single spaces, to find the same job",
      },
      description: { type: DataTypes.TEXT, allowNull: true },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: "maintenance_facility_jobs",
      timestamps: true,
      underscored: true,
      indexes: [{ fields: ["job_type", "name_key"] }, { fields: ["is_active"] }],
    },
  );
  return MaintenanceFacilityJob;
};
