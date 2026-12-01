const { DataTypes } = require("sequelize");

// One interviewer of a user interview (User #1, #2, ...), with their own schedule.
// HR fills the attendance; the interviewer fills the report (scores with
// interview_type "user") and the decision. Since 2026-12-01 the report follows the
// client's "Laporan Interview User" (docs/recruitment-offering-requirement.md
// bagian 3): notes per section, the Mandarin test, the case study and the recap.

// Rekapitulasi: Kompetensi teknis utama, and Mandarin / Leadership (jika wajib).
const TECHNICAL_REQUIREMENT_RESULTS = ["meets", "needs consideration", "does not meet"];
const REQUIREMENT_RESULTS = ["meets", "does not meet"];
// Uji Bahasa Mandarin: Lulus / Tidak lulus.
const TEST_RESULTS = ["passed", "not passed"];
// Studi kasus, Penilaian: Diagnosis masalah, Risiko, Akurasi solusi, Komunikasi, Prioritas.
const CASE_ASSESSMENTS = ["problem diagnosis", "risk", "solution accuracy", "communication", "priority"];

module.exports = (sequelize) => {
  const RecruitmentUserInterviewer = sequelize.define(
    "RecruitmentUserInterviewer",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      id_recruitment_user_interview: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "recruitment_user_interviews", key: "id" },
      },
      id_user: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "users", key: "id" },
        comment: "Interviewer (direct leader: SPV, Manager, Director)",
      },
      position_name: {
        type: DataTypes.STRING(200),
        allowNull: true,
        comment: "Interviewer's position when scheduled",
      },
      interview_date: { type: DataTypes.DATEONLY, allowNull: true },
      interview_time: { type: DataTypes.TIME, allowNull: true },
      method: { type: DataTypes.ENUM("online", "offline"), allowNull: true },
      id_meeting_room: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "meeting_rooms", key: "id" },
        comment: "Room of an offline interview, from the meeting room master (since 2026-12-01)",
      },
      meeting_room: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: "Name of the room when scheduled (a copy of the master's; free text before 2026-12-01)",
      },
      meeting_link: { type: DataTypes.STRING(1000), allowNull: true },
      attendance: { type: DataTypes.ENUM("attended", "no show"), allowNull: true, comment: "Filled by HR" },
      id_user_attendance: { type: DataTypes.INTEGER, allowNull: true, references: { model: "users", key: "id" } },
      attendance_at: { type: DataTypes.DATE, allowNull: true },
      decision: {
        type: DataTypes.ENUM("accepted", "considered", "not accepted"),
        allowNull: true,
        comment: "Diterima / Dipertimbangkan / Tidak Diterima, by the interviewer",
      },
      description: { type: DataTypes.TEXT, allowNull: true, comment: "Deskripsi of the report" },
      // Laporan Interview User (since 2026-12-01); filled with the first decision.
      core_competency_note: { type: DataTypes.TEXT, allowNull: true, comment: "A. Bukti / catatan kompetensi inti" },
      mandarin_test_context: { type: DataTypes.TEXT, allowNull: true, comment: "B. Materi tes / konteks" },
      mandarin_speaking_test: { type: DataTypes.ENUM(...TEST_RESULTS), allowNull: true, comment: "B. Speaking: Lulus / Tidak lulus" },
      mandarin_reading_test: { type: DataTypes.ENUM(...TEST_RESULTS), allowNull: true, comment: "B. Reading: Lulus / Tidak lulus" },
      leadership_note: { type: DataTypes.TEXT, allowNull: true, comment: "C. Bukti kepemimpinan / jumlah anggota tim pernah dikelola" },
      case_title: { type: DataTypes.STRING(255), allowNull: true, comment: "D. Judul kasus" },
      case_task: { type: DataTypes.TEXT, allowNull: true, comment: "D. Tugas kandidat" },
      case_assessments: { type: DataTypes.JSON, allowNull: true, comment: "D. Penilaian: CASE_ASSESSMENTS that were checked" },
      case_result: { type: DataTypes.TEXT, allowNull: true, comment: "D. Hasil & bukti" },
      technical_requirement: {
        type: DataTypes.ENUM(...TECHNICAL_REQUIREMENT_RESULTS),
        allowNull: true,
        comment: "E. Kompetensi teknis utama: Memenuhi / Perlu dipertimbangkan / Tidak memenuhi",
      },
      mandarin_speaking_requirement: { type: DataTypes.ENUM(...REQUIREMENT_RESULTS), allowNull: true, comment: "E. Mandarin Speaking (jika wajib)" },
      mandarin_reading_requirement: { type: DataTypes.ENUM(...REQUIREMENT_RESULTS), allowNull: true, comment: "E. Mandarin Reading (jika wajib)" },
      leadership_requirement: { type: DataTypes.ENUM(...REQUIREMENT_RESULTS), allowNull: true, comment: "E. Leadership (jika wajib)" },
      strengths: { type: DataTypes.TEXT("long"), allowNull: true, comment: "Kelebihan / Kekuatan utama (rich text HTML)" },
      weaknesses: { type: DataTypes.TEXT("long"), allowNull: true, comment: "Kekurangan / Gap, risiko & rencana onboarding (rich text HTML)" },
      decision_reason: { type: DataTypes.TEXT, allowNull: true, comment: "E. Alasan keputusan" },
      recommended_salary: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: true,
        comment: "Gaji the interviewer recommends; default of the offering letter (R14)",
      },
      report_date: { type: DataTypes.DATEONLY, allowNull: true, comment: "E. Tanggal pelaporan: when the report was filled" },
      decided_at: { type: DataTypes.DATE, allowNull: true },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: "recruitment_user_interviewers",
      timestamps: true,
      underscored: true,
      indexes: [{ fields: ["id_recruitment_user_interview"] }, { fields: ["id_user"] }],
    },
  );
  RecruitmentUserInterviewer.associate = (models) => {
    RecruitmentUserInterviewer.belongsTo(models.RecruitmentUserInterview, {
      foreignKey: "id_recruitment_user_interview",
      as: "user_interview",
    });
    RecruitmentUserInterviewer.belongsTo(models.User, { foreignKey: "id_user", as: "user" });
    RecruitmentUserInterviewer.belongsTo(models.User, { foreignKey: "id_user_attendance", as: "user_attendance" });
    RecruitmentUserInterviewer.belongsTo(models.MeetingRoom, { foreignKey: "id_meeting_room", as: "room", constraints: false });
    RecruitmentUserInterviewer.hasMany(models.RecruitmentInterviewScore, {
      foreignKey: "id_interview",
      constraints: false,
      scope: { interview_type: "user" },
      as: "scores",
    });
  };
  return RecruitmentUserInterviewer;
};

module.exports.TECHNICAL_REQUIREMENT_RESULTS = TECHNICAL_REQUIREMENT_RESULTS;
module.exports.REQUIREMENT_RESULTS = REQUIREMENT_RESULTS;
module.exports.TEST_RESULTS = TEST_RESULTS;
module.exports.CASE_ASSESSMENTS = CASE_ASSESSMENTS;
