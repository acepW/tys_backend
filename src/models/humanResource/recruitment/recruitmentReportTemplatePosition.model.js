const { DataTypes } = require("sequelize");

// Positions that use a report template (since 2026-12-09, R23). A row removed from
// the template is deactivated, not deleted.
module.exports = (sequelize) => {
  const RecruitmentReportTemplatePosition = sequelize.define(
    "RecruitmentReportTemplatePosition",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      id_template: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "recruitment_report_templates", key: "id" },
      },
      id_position: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "positions", key: "id" },
      },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: "recruitment_report_template_positions",
      timestamps: true,
      underscored: true,
      indexes: [{ fields: ["id_template", "is_active"] }, { fields: ["id_position", "is_active"] }],
    },
  );
  RecruitmentReportTemplatePosition.associate = (models) => {
    RecruitmentReportTemplatePosition.belongsTo(models.RecruitmentReportTemplate, { foreignKey: "id_template", as: "template" });
    RecruitmentReportTemplatePosition.belongsTo(models.Position, { foreignKey: "id_position", as: "position" });
  };
  return RecruitmentReportTemplatePosition;
};
