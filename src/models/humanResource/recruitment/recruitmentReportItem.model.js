const { DataTypes } = require("sequelize");

// Master of the interview report forms (Laporan Interview). Since 2026-12-01 the HR
// and the user interview each have their own items (interview_type, R7; before,
// one list for both, H7). Items are shown in sort_order, grouped by section, then
// by group when the item has one. Each item is rated on REPORT_SCALE. Interviews
// keep a copy of the section, group and item names, so a past report does not
// change when the master does.
// An item is required unless is_optional; an item with required_when is required
// only when the user interview requires Mandarin or leadership (R8).
// Since 2026-12-09 (R23) each item belongs to a template (id_template), which may
// serve several positions; interview_type follows the template's.
const REPORT_INTERVIEW_TYPES = ["hr", "user"];
const REQUIRED_WHEN = ["mandarin", "leadership"];
const REPORT_SCALE = [
  { value: "KS", label: "Kurang Sekali" },
  { value: "K", label: "Kurang" },
  { value: "C", label: "Cukup" },
  { value: "B", label: "Baik" },
  { value: "BS", label: "Baik Sekali" },
];

module.exports = (sequelize) => {
  const RecruitmentReportItem = sequelize.define(
    "RecruitmentReportItem",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      id_template: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "recruitment_report_templates", key: "id" },
        comment: "Template of the item (since 2026-12-09); null only before the migration",
      },
      interview_type: {
        type: DataTypes.ENUM(...REPORT_INTERVIEW_TYPES),
        allowNull: false,
        defaultValue: "hr",
        comment: "Form the item belongs to: hr (Laporan Interview HR) / user (Laporan Interview User)",
      },
      section: {
        type: DataTypes.STRING(255),
        allowNull: false,
        comment: "e.g. Gaya Kerja, Pola Kerja, Hasil Interview",
      },
      group_name: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "e.g. Respon terhadap Lingkungan dan Jobdesk (Grafik I), Faktor Utama; null when the item stands alone",
      },
      group_description: { type: DataTypes.TEXT, allowNull: true },
      item_name: { type: DataTypes.STRING(255), allowNull: false },
      item_description: { type: DataTypes.TEXT, allowNull: true, comment: "Uraian of the item" },
      is_optional: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: "Marked * in the client's form: may be left unrated",
      },
      required_when: {
        type: DataTypes.ENUM(...REQUIRED_WHEN),
        allowNull: true,
        comment: "Required only when the user interview requires Mandarin / leadership; null: always (unless optional)",
      },
      sort_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: "recruitment_report_items",
      timestamps: true,
      underscored: true,
      indexes: [{ fields: ["interview_type", "is_active", "sort_order"] }, { fields: ["id_template", "is_active"] }],
    },
  );
  RecruitmentReportItem.associate = (models) => {
    RecruitmentReportItem.belongsTo(models.RecruitmentReportTemplate, { foreignKey: "id_template", as: "template" });
  };
  return RecruitmentReportItem;
};

module.exports.REPORT_SCALE = REPORT_SCALE;
module.exports.REPORT_INTERVIEW_TYPES = REPORT_INTERVIEW_TYPES;
module.exports.REQUIRED_WHEN = REQUIRED_WHEN;
