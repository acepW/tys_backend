// Recruitment meeting rooms, strengths/weaknesses, user report, interview summary
// and offering letter without approval (2026-12-01,
// docs/recruitment-offering-requirement.md, fase R-A to R-E), in DB1 and DB2.
// Safe to run more than once:
//   1. R-A: creates meeting_rooms; recruitment_hr_interviews and
//      recruitment_user_interviewers get id_meeting_room. Rooms typed as free text
//      before stay as they are (R2).
//   2. R-B: recruitment_hr_interviews and recruitment_user_interviewers get
//      strengths and weaknesses.
//   3. R-C: recruitment_report_items gets interview_type (existing items → hr) and
//      required_when; when there is no user item yet, the 14 items of the client's
//      "Laporan Interview User" are added. recruitment_user_interviews gets
//      candidate_level, mandarin_required and leadership_required;
//      recruitment_user_interviewers gets the other parts of the user report.
//      Since 2026-12-09 (R21) recruitment_hr_interviews gets the same three
//      columns (filled with the HR report); old HR interviews stay empty.
//      recruitment_offerings gets id_level (R22); old offerings stay empty.
//   4. R-D: recruitment_offerings gets offering_status, offering_status_at and
//      id_user_offering_status; its status gains "issued" (the default). Old
//      offerings (R17): approve → issued + accepted by candidate; pending → issued
//      with no answer yet; reject stays. The "recruitment offering" approval flows
//      are deactivated.
const { models, db1, db2 } = require("../src/models");

const databases = [["db1", models.db1], ["db2", models.db2]];

async function addColumns(name, db, modelName, table, columns) {
  const queryInterface = db[modelName].sequelize.getQueryInterface();
  const existing = await queryInterface.describeTable(table);
  const attributes = db[modelName].rawAttributes;
  for (const column of columns) {
    if (existing[column]) continue;
    await queryInterface.addColumn(table, column, attributes[column]);
    console.log(`[${name}] + ${table}.${column}`);
  }
}

const USER_INTERVIEWER_COLUMNS = [
  "id_meeting_room", "strengths", "weaknesses", "core_competency_note", "mandarin_test_context",
  "mandarin_speaking_test", "mandarin_reading_test", "leadership_note", "case_title", "case_task",
  "case_assessments", "case_result", "technical_requirement", "mandarin_speaking_requirement",
  "mandarin_reading_requirement", "leadership_requirement", "decision_reason", "recommended_salary", "report_date",
];

async function migrateSchema(name, db) {
  await db.MeetingRoom.sync({ alter: false });
  await addColumns(name, db, "RecruitmentHrInterview", "recruitment_hr_interviews",
    ["id_meeting_room", "strengths", "weaknesses", "candidate_level", "mandarin_required", "leadership_required"]);
  await addColumns(name, db, "RecruitmentUserInterviewer", "recruitment_user_interviewers", USER_INTERVIEWER_COLUMNS);
  await addColumns(name, db, "RecruitmentUserInterview", "recruitment_user_interviews",
    ["candidate_level", "mandarin_required", "leadership_required"]);
  await addColumns(name, db, "RecruitmentReportItem", "recruitment_report_items", ["interview_type", "required_when"]);
  await addColumns(name, db, "RecruitmentOffering", "recruitment_offerings",
    ["offering_status", "offering_status_at", "id_user_offering_status", "id_level"]);
  const queryInterface = db.RecruitmentOffering.sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable("recruitment_offerings");
  if (!columns.status.type.toLowerCase().includes("'issued'")) {
    const attribute = db.RecruitmentOffering.rawAttributes.status;
    await queryInterface.changeColumn("recruitment_offerings", "status", {
      type: attribute.type,
      allowNull: attribute.allowNull,
      defaultValue: attribute.defaultValue,
    });
    console.log(`[${name}] ~ recruitment_offerings.status gains issued (default)`);
  }
}

// Laporan Interview User (client template, 2026-12-01). B is required only when
// the interview requires Mandarin, C only when it requires leadership (R8).
const USER_REPORT_ITEMS = [
  ...[
    ["Penguasaan teknis jabatan", "Jelaskan alur pekerjaan, regulasi, alat, dan standar output yang relevan."],
    ["Pengalaman aplikatif & hasil", "Minta contoh proyek, peran pribadi, hasil terukur, dan bukti kontribusi."],
    ["Analisis & problem solving", "Berikan studi kasus terkait pekerjaan; nilai diagnosis, opsi, dan mitigasi."],
    ["Akurasi & quality control", "Uji pemeriksaan dokumen, identifikasi kesalahan, dan pencegahan rework."],
    ["Perencanaan, prioritas & SLA", "Simulasikan beberapa proyek dengan deadline, dependensi, dan eskalasi."],
    ["Komunikasi profesional & koordinasi", "Role-play penjelasan masalah teknis kepada klien/tim/vendor."],
    ["Ownership & judgment", "Nilai tindak lanjut, keputusan sesuai kewenangan, dan eskalasi risiko."],
  ].map(([item, description]) => ({ section: "Kompetensi Inti", item_name: item, item_description: description })),
  ...[
    ["Mandarin Speaking", "Percakapan 5–10 menit: perkenalan profesional, penjelasan layanan, simulasi pertanyaan/keluhan klien Mandarin."],
    ["Mandarin Reading", "Baca dokumen bisnis/teknis 150–300 karakter Mandarin sesuai posisi; jelaskan isi, istilah, dan implikasinya."],
  ].map(([item, description]) => ({
    section: "Uji Bahasa Mandarin", item_name: item, item_description: description, required_when: "mandarin",
  })),
  ...[
    ["Delegasi & Pengaturan Kapasitas", "Kasus pembagian pekerjaan, penetapan PIC, dan pemantauan beban tim."],
    ["Coaching & Performance Management", "Contoh feedback, pembinaan staf, evaluasi KPI, dan perbaikan kinerja."],
    ["Decision Making & Escalation", "Kasus proyek kritis; keputusan, batas otorisasi, mitigasi, dan pelaporan."],
    ["Pengendalian Tim & Proses", "Penggunaan SOP, checklist, QC, SLA, audit trail, dan tindakan korektif."],
    ["Konflik & Stakeholder Management", "Simulasi konflik tim/klien; penyelesaian dan komunikasi lintas fungsi."],
  ].map(([item, description]) => ({
    section: "Leadership & Management", item_name: item, item_description: description, required_when: "leadership",
  })),
];

// Creates a row in DB1, then the same row with the same id in DB2.
async function mirrorCreate(modelName, data) {
  const row = await models.db1[modelName].create(data);
  await models.db2[modelName].create({ ...data, id: row.id });
  return row;
}

async function seedUserReportItems() {
  if (await models.db1.RecruitmentReportItem.count({ where: { interview_type: "user" } }))
    return console.log("[db1/db2] user report items already filled, skipped");
  for (const [index, item] of USER_REPORT_ITEMS.entries())
    await mirrorCreate("RecruitmentReportItem", {
      interview_type: "user",
      group_name: null,
      group_description: null,
      is_optional: false,
      required_when: null,
      ...item,
      sort_order: (index + 1) * 10,
      is_active: true,
    });
  console.log(`[db1/db2] + ${USER_REPORT_ITEMS.length} report items from Laporan Interview User`);
}

async function migrateOldOfferings() {
  const rows = await models.db1.RecruitmentOffering.findAll({ where: { status: ["pending", "approve"] }, raw: true });
  for (const row of rows) {
    const accepted = row.status === "approve";
    const data = accepted
      ? {
          status: "issued",
          offering_status: "accepted by candidate",
          offering_status_at: row.updatedAt,
          id_user_offering_status: row.id_user_request,
        }
      : { status: "issued" };
    for (const [, db] of databases) await db.RecruitmentOffering.update(data, { where: { id: row.id } });
    await mirrorCreate("RecruitmentVerificationProgress", {
      module: "offering",
      id_document: row.id,
      id_user: row.id_user_request,
      status: "migrated",
      note: `Offering letter without approval: ${row.status} → issued${accepted ? " (accepted by candidate)" : ", waiting for the candidate's answer"}`,
    });
  }
  if (rows.length) console.log(`[db1/db2] ${rows.length} old offering letter(s) moved to issued`);
  for (const [name, db] of databases) {
    const [result] = await db.RecruitmentOffering.sequelize.query(
      "UPDATE approval_flows SET is_active = 0 WHERE approval_for = 'recruitment offering' AND is_active = 1",
    );
    if (result.affectedRows) console.log(`[${name}] ~ approval_flows: recruitment offering deactivated (${result.affectedRows})`);
  }
}

const run = async () => {
  try {
    // Schema first: the models read every column.
    for (const [name, db] of databases) await migrateSchema(name, db);
    await seedUserReportItems();
    await migrateOldOfferings();
    console.log("Recruitment offering sync finished");
  } finally {
    await Promise.allSettled([db1.close(), db2.close()]);
  }
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
