const { DataTypes } = require("sequelize");
const { approvalColumns, candidateColumns, associate, tableOptions } = require("./common");

// Offering letter (docs/recruitment-offering-requirement.md bagian 5). No approval
// since 2026-12-01 (R15): it is created "issued", then HR records the candidate's
// answer in offering_status; negotiation may still change, the other two are
// final. Each answer sets the candidate's hiring status (R16). job_title,
// id_department, birth data and address default to the candidate's; the salary to
// the user interview's recommendation (R14).
// Since 2026-12-09 (R22): id_level too (default the candidate's); job_title,
// id_department and id_level changed here change the candidate's, and the salary
// the recommendation it came from. The documents (signed offering letter, KTP,
// NPWP) are uploaded with the "accepted by candidate" answer, not on create/edit.
// pending / approve / reject are kept for offerings made before; the migration
// moved them (R17).
const OFFERING_DOCUMENT_STATUSES = ["issued", "pending", "approve", "reject"];
const OFFERING_STATUSES = ["rejected by candidate", "negotiation", "accepted by candidate"];
const FINAL_OFFERING_STATUSES = ["rejected by candidate", "accepted by candidate"];

module.exports = (sequelize) => {
  const RecruitmentOffering = sequelize.define(
    "RecruitmentOffering",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      ...candidateColumns(),
      offering_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        comment: "Tanggal offering letter",
      },
      birth_place: { type: DataTypes.STRING(255), allowNull: true },
      birth_date: { type: DataTypes.DATEONLY, allowNull: true },
      address: { type: DataTypes.TEXT, allowNull: true },
      job_title: { type: DataTypes.STRING(255), allowNull: true },
      id_department: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "departments", key: "id" },
      },
      id_level: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "levels", key: "id" },
        comment: "Level (master levels), default the candidate's; since 2026-12-09",
      },
      effective_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        comment: "Tanggal efektif bekerja",
      },
      salary: { type: DataTypes.DECIMAL(15, 2), allowNull: true },
      benefit: { type: DataTypes.TEXT, allowNull: true },
      offering_status: {
        type: DataTypes.ENUM(...OFFERING_STATUSES),
        allowNull: true,
        comment: "Candidate's answer: null while waiting; rejected / accepted are final",
      },
      offering_status_at: { type: DataTypes.DATE, allowNull: true },
      id_user_offering_status: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "users", key: "id" },
        comment: "Who recorded the last offering status",
      },
      ...approvalColumns(OFFERING_DOCUMENT_STATUSES),
    },
    tableOptions("recruitment_offerings", [{ fields: ["id_recruitment_candidate"] }]),
  );
  RecruitmentOffering.associate = (models) => {
    associate(RecruitmentOffering, models, {
      fileableType: "recruitment_offerings",
      fileCategories: ["files_offering_letter", "files_ktp", "files_npwp"],
      withCandidate: true,
    });
    RecruitmentOffering.belongsTo(models.Department, {
      foreignKey: "id_department",
      as: "department",
    });
    RecruitmentOffering.belongsTo(models.Level, { foreignKey: "id_level", as: "level" });
    RecruitmentOffering.belongsTo(models.User, {
      foreignKey: "id_user_offering_status",
      as: "user_offering_status",
    });
  };
  return RecruitmentOffering;
};

module.exports.OFFERING_DOCUMENT_STATUSES = OFFERING_DOCUMENT_STATUSES;
module.exports.OFFERING_STATUSES = OFFERING_STATUSES;
module.exports.FINAL_OFFERING_STATUSES = FINAL_OFFERING_STATUSES;
