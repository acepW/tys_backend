const { DataTypes } = require("sequelize");
const { REPORT_INTERVIEW_TYPES } = require("./recruitmentReportItem.model");

// Template of an interview report form (since 2026-12-09, R23): the items rated
// in the HR or the user interview of the positions linked to it
// (recruitment_report_template_positions; one template may serve many positions,
// a position has at most one active template per interview type). Each interview
// type has one default template, used for positions without their own; it has no
// positions. The items made before 2026-12-09 moved to the default templates.
module.exports = (sequelize) => {
  const RecruitmentReportTemplate = sequelize.define(
    "RecruitmentReportTemplate",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      name: { type: DataTypes.STRING(255), allowNull: false, comment: "e.g. Staff Admin & Finance – HR" },
      interview_type: {
        type: DataTypes.ENUM(...REPORT_INTERVIEW_TYPES),
        allowNull: false,
        comment: "Form of the template: hr (Laporan Interview HR) / user (Laporan Interview User); not changed later",
      },
      description: { type: DataTypes.TEXT, allowNull: true },
      is_default: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: "Used for positions without a template; one active default per interview type, without positions",
      },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: "recruitment_report_templates",
      timestamps: true,
      underscored: true,
      indexes: [{ fields: ["interview_type", "is_active", "is_default"] }],
    },
  );
  RecruitmentReportTemplate.associate = (models) => {
    RecruitmentReportTemplate.hasMany(models.RecruitmentReportTemplatePosition, {
      foreignKey: "id_template",
      as: "positions",
    });
    RecruitmentReportTemplate.hasMany(models.RecruitmentReportItem, { foreignKey: "id_template", as: "items" });
  };
  return RecruitmentReportTemplate;
};
