const { DataTypes } = require("sequelize");
const { approvalColumns, candidateColumns, associate, tableOptions } = require("./common");

// User interview (2026-11-24, docs/recruitment-interview-requirement.md bagian 4):
// HR schedules it with one or more interviewers (recruitment_user_interviewers),
// each with their own schedule. HR fills each interviewer's attendance; each
// interviewer fills a report and a decision. The candidate's result (H5): a no
// show ends it (no show); once every interviewer decided, any not accepted →
// not accepted, else any considered → considered (kept 14 days, H6), else
// accepted (completed). No approval since 2026-11-24 (H14).
// pending / approve / reject and decision, assessment are kept for interviews made
// before; the migration moved them to the new columns and an interviewer row.
const USER_INTERVIEW_STATUSES = ["scheduled", "no show", "completed", "pending", "approve", "reject"];
const USER_DECISIONS = ["accepted", "considered", "not accepted"];
// Header of the "Laporan Interview User" (since 2026-12-01, R9): Level Junior / Senior.
// Since 2026-12-09 (R21) it is filled with the HR interview report; not id_level.
const CANDIDATE_LEVELS = ["junior", "senior"];

module.exports = (sequelize) => {
  const RecruitmentUserInterview = sequelize.define(
    "RecruitmentUserInterview",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      ...candidateColumns(),
      // For every interviewer; null before 2026-12-01. Since 2026-12-09 (R21) copied
      // from the HR interview that recommended the candidate: candidate_level may be
      // changed while scheduled (and changes the HR interview's too); Mandarin and
      // leadership come from the HR interview only (set here only when an HR
      // interview made before 2026-12-09 has none).
      candidate_level: {
        type: DataTypes.ENUM(...CANDIDATE_LEVELS),
        allowNull: true,
        comment: "Level kandidat: Junior / Senior (not id_level)",
      },
      mandarin_required: {
        type: DataTypes.BOOLEAN,
        allowNull: true,
        comment: "Persyaratan Mandarin: Wajib; the Mandarin items and recap are then required",
      },
      leadership_required: {
        type: DataTypes.BOOLEAN,
        allowNull: true,
        comment: "Leadership: Wajib; the leadership items and recap are then required",
      },
      result: {
        type: DataTypes.ENUM(...USER_DECISIONS),
        allowNull: true,
        comment: "Candidate's result once every interviewer decided (H5); considered may still change",
      },
      consideration_due_date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        comment: "End of the 14 days a considered candidate is kept (H6)",
      },
      result_at: { type: DataTypes.DATE, allowNull: true },
      assessment: { type: DataTypes.TEXT, allowNull: true, comment: "Penilaian user (old interviews only)" },
      decision: {
        type: DataTypes.ENUM("accepted", "not accepted"),
        allowNull: true,
        comment: "Diterima / Ditolak (old interviews only; now result)",
      },
      recommended_salary: { type: DataTypes.DECIMAL(15, 2), allowNull: true },
      recommended_benefit: { type: DataTypes.TEXT, allowNull: true },
      active_work_date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        comment: "Tanggal aktif kerja, default of the offering",
      },
      ...approvalColumns(USER_INTERVIEW_STATUSES),
    },
    tableOptions("recruitment_user_interviews", [{ fields: ["id_recruitment_candidate"] }]),
  );
  RecruitmentUserInterview.associate = (models) => {
    associate(RecruitmentUserInterview, models, { withCandidate: true });
    RecruitmentUserInterview.hasMany(models.RecruitmentUserInterviewer, {
      foreignKey: "id_recruitment_user_interview",
      as: "interviewers",
    });
  };
  return RecruitmentUserInterview;
};

module.exports.USER_INTERVIEW_STATUSES = USER_INTERVIEW_STATUSES;
module.exports.USER_DECISIONS = USER_DECISIONS;
module.exports.CANDIDATE_LEVELS = CANDIDATE_LEVELS;
