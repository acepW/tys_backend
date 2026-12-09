const test = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");
const recruitment = require("../src/services/humanResource/recruitment/recruitment.service");
const approvalAccess = require("../src/services/approvalFlow/approvalAccess.service");
const fileService = require("../src/services/file.service");
const { models, db1 } = require("../src/models");

const modelNames = [
  "RecruitmentRequest", "RecruitmentRequestRevision", "RecruitmentCandidate", "RecruitmentHrInterview",
  "RecruitmentUserInterview", "RecruitmentOffering", "RecruitmentContract", "RecruitmentPsychotest",
  "RecruitmentInterviewScore", "RecruitmentReportItem", "RecruitmentUserInterviewer", "MeetingRoom",
  "RecruitmentReportTemplate", "RecruitmentReportTemplatePosition",
];

// Users by id; 5 and 8 are outside HR, 7 and 9 are in the HR division.
const users = {
  5: { id: 5, id_division: 1, division: { division_code: "SLM", division_name: "Sales & Marketing" } },
  7: { id: 7, id_division: 2, division: { division_code: "HR", division_name: "Human Resources" } },
  8: { id: 8, id_division: 3, division: { division_code: "GA", division_name: "General Affairs" } },
  9: { id: 9, id_division: 2, division: { division_code: "HR", division_name: "Human Resources" } },
};
const companies = { 1: { initial_company: "tys" }, 2: { initial_company: "TYSCS" } };
const orgMasters = {
  Department: { 3: { id: 3, department_name: "Sales & Marketing", is_active: true } },
  Division: { 1: { id: 1, division_name: "Sales & Marketing", id_department: 3, is_active: true } },
  Position: {
    2: { id: 2, position_name: "Staff", id_department: null, id_division: null, is_active: true },
    7: { id: 7, position_name: "Internal FAT Staff", id_department: 2, id_division: 5, is_active: true },
  },
};

// LIKE pattern as a regular expression: _ is one character, % any characters.
const likePattern = (pattern) =>
  new RegExp(`^${pattern.split("").map((char) =>
    char === "%" ? ".*" : char === "_" ? "." : char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("")}$`);

// In-memory tables for the recruitment models (DB1 only). `where` values that are
// arrays match any element, like Sequelize's IN; { [Op.like]: pattern } matches a
// LIKE pattern. authorizations records the approval flow checks of request edits.
function mockStore(t) {
  const tables = Object.fromEntries(modelNames.map((name) => [name, []]));
  const progress = [];
  const authorizations = [];
  // File syncs: [fileable_type, fileable_id, category, files].
  const fileSyncs = [];
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (Array.isArray(value)) return value.includes(row[key]);
    if (value && typeof value === "object" && value[Op.like] !== undefined)
      return likePattern(value[Op.like]).test(row[key] ?? "");
    return row[key] === (key === "id" ? Number(value) : value);
  });
  const instance = (row) => ({ ...row, toJSON: () => ({ ...row }) });
  const replaced = [[db1, "transaction", async () => ({ LOCK: { UPDATE: "UPDATE" }, commit: async () => {}, rollback: async () => {} })]];
  for (const name of modelNames) {
    const model = models.db1[name];
    const rows = tables[name];
    replaced.push(
      [model, "findOne", async ({ where, order }) => {
        const found = rows.filter((row) => matches(row, where));
        if (order) found.reverse();
        return found[0] ? instance(found[0]) : null;
      }],
      [model, "findAll", async ({ where }) => rows.filter((row) => matches(row, where)).map(instance)],
      [model, "create", async (data) => {
        const row = { id: rows.length + 1, is_active: true, ...data };
        rows.push(row);
        return instance(row);
      }],
      [model, "update", async (data, { where }) => {
        Object.assign(rows.find((row) => row.id === where.id), data);
        return [1];
      }],
      [model, "max", async (column, { where }) => {
        const values = rows.filter((row) => matches(row, where)).map((row) => row[column]);
        return values.length ? Math.max(...values) : null;
      }],
    );
  }
  replaced.push([models.db1.RecruitmentVerificationProgress, "create", async (data) => {
    progress.push([data.module, data.id_document, data.status, data.note]);
    return data;
  }]);
  replaced.push([models.db1.User, "findByPk", async (id) => users[id] ?? null]);
  replaced.push([models.db1.User, "findOne", async ({ where }) => users[where.id] ?? null]);
  // Report master: the HR form has one required and one optional (*) item; the
  // user form (2026-12-01) a core item, a Mandarin item and a leadership item.
  // Since 2026-12-09 every item belongs to a template; these are the defaults (R23).
  tables.RecruitmentReportTemplate.push(
    { id: 1, name: "Umum – HR", interview_type: "hr", is_default: true, is_active: true },
    { id: 2, name: "Umum – User", interview_type: "user", is_default: true, is_active: true },
  );
  const reportItem = (id, interviewType, section, name, data = {}) => ({
    id, id_template: interviewType === "hr" ? 1 : 2, interview_type: interviewType, section, group_name: null, item_name: name, is_optional: false,
    required_when: null, sort_order: id * 10, is_active: true, ...data,
  });
  tables.RecruitmentReportItem.push(
    reportItem(1, "hr", "Hasil Interview", "Motivasi", { group_name: "Faktor Utama" }),
    reportItem(2, "hr", "Hasil Interview", "Kemampuan Memimpin", { group_name: "Faktor Lain", is_optional: true }),
    reportItem(3, "user", "Kompetensi Inti", "Penguasaan teknis jabatan"),
    reportItem(4, "user", "Uji Bahasa Mandarin", "Mandarin Speaking", { required_when: "mandarin" }),
    reportItem(5, "user", "Leadership & Management", "Delegasi & Pengaturan Kapasitas", { required_when: "leadership" }),
  );
  // Meeting room master (2026-12-01): two active rooms and an inactive one.
  tables.MeetingRoom.push(
    { id: 1, name: "Ruang Meeting 2", is_active: true },
    { id: 2, name: "Ruang Direksi", is_active: true },
    { id: 3, name: "Gudang Lama", is_active: false },
  );
  replaced.push([models.db1.Company, "findOne", async ({ where }) => companies[where.id] ?? null]);
  // Department -> division -> position masters checked on a request (orgHierarchy).
  for (const [name, rows] of Object.entries(orgMasters))
    replaced.push([models.db1[name], "findByPk", async (id) => rows[id] ?? null]);
  replaced.push([approvalAccess, "authorize", async (...args) => { authorizations.push(args); }]);
  replaced.push([fileService, "syncFiles", async (type, id, files, opts) => { fileSyncs.push([type, id, opts.category, files]); }]);
  for (const service of Object.values(recruitment.services))
    replaced.push([service, "getById", async (id) => tables[service.config.modelName].find((row) => row.id === Number(id))]);
  const originals = replaced.map(([target, key]) => [target, key, target[key]]);
  t.after(() => { for (const [target, key, value] of originals) target[key] = value; });
  for (const [target, key, value] of replaced) target[key] = value;
  return { tables, progress, authorizations, fileSyncs };
}

const requestBody = {
  id_company: 1, id_department: 3, id_division: 1, id_position: 2, id_level: 1, number_of_people: 2,
  current_division_member: 4, hard_skill: "Excel", soft_skill: "Teliti", other_requirement: "Pengalaman 1 tahun",
  job_description: "Admin gudang", request_type: "replacement", reason: "Karyawan resign",
  hiring_deadline: "2026-12-01",
};
const requestProgress = (progress) => progress.filter(([module]) => module === "request").map(([, , status]) => status);
const approve = (by) => recruitment.request.decide(1, "approve", by, null, false);
const reject = (by, rejectTo, note = "Perlu diperbaiki") =>
  recruitment.request.decide(1, "reject", by, note, false, rejectTo);

test("Recruitment request gets a number and goes HR Staff -> SPV HR -> Manager HR -> Director -> approve", async (t) => {
  const { tables, progress } = mockStore(t);
  for (const [body, message] of [
    [{ id_level: undefined }, /id_level is required/],
    [{ current_division_member: undefined }, /current_division_member is required/],
    [{ current_division_member: -1 }, /current_division_member must be a whole number of 0 or more/],
    [{ number_of_people: 0 }, /number_of_people must be a positive integer/],
    [{ request_type: "new" }, /request_type must be one of: replacement, additional member/],
    [{ hiring_deadline: "01-12-2026" }, /hiring_deadline must use YYYY-MM-DD/],
    [{ salary_min: 9000000, salary_max: 5000000 }, /salary_min cannot be more than salary_max/],
    [{ id_company: 3 }, /Company not found/],
  ])
    await assert.rejects(recruitment.request.create({ ...requestBody, ...body }, 5, false), message);

  const request = await recruitment.request.create(
    { ...requestBody, salary_min: 5000000, salary_max: 6000000, job_requirement: "ignored", request_no: "X" }, 5, false);
  assert.match(request.request_no, /^REC-TYS-\d{2}-\d{4}-0001$/);
  assert.deepEqual([request.status, request.id_user_request, request.current_division_member, request.salary_min,
    request.job_requirement], ["request hr staff", 5, 4, 5000000, undefined]);
  const second = await recruitment.request.create(requestBody, 5, false);
  assert.match(second.request_no, /^REC-TYS-\d{2}-\d{4}-0002$/);
  assert.match((await recruitment.request.create({ ...requestBody, id_company: 2 }, 5, false)).request_no,
    /^REC-TYSCS-\d{2}-\d{4}-0001$/);
  assert.equal(tables.RecruitmentRequest.length, 3);

  await assert.rejects(recruitment.request.decide(1, "reject", 7, " ", false), /note is required/);
  for (const next of ["request spv hr", "request manager hr", "request director", "approve"]) {
    await approve(7);
    assert.equal(request.status, next);
  }
  await assert.rejects(reject(7, "requester"), /already approve/);
  await assert.rejects(recruitment.request.update(1, { reason: "x" }, 5, false), /cannot be edited while it is approve/);
  assert.deepEqual(requestProgress(progress).slice(-5),
    ["created", "approve hr staff", "approve spv hr", "approve manager hr", "approve director"]);
});

test("A rejection returns the request to an earlier stage or to the requester, who resubmits it", async (t) => {
  const { progress } = mockStore(t);
  const request = await recruitment.request.create(requestBody, 5, false);
  // HR Staff can only return it to the requester.
  await assert.rejects(reject(7, "spv hr"), /reject_to must be one of: requester/);
  await reject(7);
  assert.equal(request.status, "returned to requester");
  await assert.rejects(approve(7), /already returned to requester/);
  await assert.rejects(recruitment.request.resubmit(1, 8, null, false), /Only the requester can resubmit/);
  await recruitment.request.resubmit(1, 5, "Sudah diperbaiki", false);
  assert.equal(request.status, "request hr staff");
  await assert.rejects(recruitment.request.resubmit(1, 5, null, false), /not request hr staff/);

  await approve(7);
  await assert.rejects(reject(8), /reject_to must be one of: hr staff, requester/);
  await reject(8, "hr staff");
  assert.equal(request.status, "request hr staff");
  await approve(7);
  await approve(8);
  assert.equal(request.status, "request manager hr");
  await assert.rejects(reject(9, "hr staff"), /reject_to must be one of: spv hr, requester/);
  await reject(9, "spv hr", "Salary range terlalu tinggi");
  assert.equal(request.status, "request spv hr");
  // From SPV HR it goes up through Manager HR and Director again.
  await approve(8);
  await approve(9);
  await reject(9, "requester");
  assert.equal(request.status, "returned to requester");
  assert.deepEqual(requestProgress(progress), [
    "created", "reject hr staff to requester", "resubmitted", "approve hr staff", "reject spv hr to hr staff",
    "approve hr staff", "approve spv hr", "reject manager hr to spv hr", "approve spv hr", "approve manager hr",
    "reject director to requester",
  ]);
  assert.deepEqual(progress.find(([, , status]) => status === "reject manager hr to spv hr")[3], "Salary range terlalu tinggi");
});

test("A request from the HR division starts, and is resubmitted, at SPV HR", async (t) => {
  mockStore(t);
  const request = await recruitment.request.create(requestBody, 9, false);
  assert.equal(request.status, "request spv hr");
  await reject(7, "requester");
  await recruitment.request.resubmit(1, 9, null, false);
  assert.equal(request.status, "request spv hr");
  await approve(7);
  assert.equal(request.status, "request manager hr");

  const hr = (division_code, division_name) => recruitment.isHrDivision({ division_code, division_name });
  for (const [code, name] of [["HR", "Human Resources"], ["hrd", "Personalia"], ["HRGA", "HR & GA"],
    ["PSN", "Human Resource Development"], ["X", "HR Department"]])
    assert.equal(hr(code, name), true, `${code} / ${name}`);
  for (const [code, name] of [["SLM", "Sales & Marketing"], ["GA", "General Affairs"], ["IFAT", "Internal FAT"]])
    assert.equal(hr(code, name), false, `${code} / ${name}`);
  assert.equal(recruitment.isHrDivision(null), false);
});

test("Each stage edits only its own fields, and every change is kept as a revision", async (t) => {
  const { tables, progress, authorizations } = mockStore(t);
  const request = await recruitment.request.create(requestBody, 5, false);

  // HR Staff: job requirement and job description. Other fields sent unchanged are dropped.
  await recruitment.request.update(1, { hard_skill: "Excel, SAP", job_description: "Admin gudang & stok",
    reason: "Karyawan resign", number_of_people: "2" }, 7, false);
  await assert.rejects(recruitment.request.update(1, { reason: "Tambah shift" }, 7, false),
    /Only hard_skill, soft_skill, other_requirement, job_description can be edited while the request is request hr staff \(changed: reason\)/);
  await approve(7);

  // SPV HR: salary range.
  await assert.rejects(recruitment.request.update(1, { hard_skill: "x" }, 8, false), /changed: hard_skill/);
  await assert.rejects(recruitment.request.update(1, { salary_min: 7000000, salary_max: 6000000 }, 8, false),
    /salary_min cannot be more than salary_max/);
  await recruitment.request.update(1, { salary_min: 5000000, salary_max: "6000000" }, 8, false);
  await approve(8);

  // Manager HR and Director change nothing.
  await assert.rejects(recruitment.request.update(1, { salary_max: 7000000 }, 9, false),
    /cannot be edited while it is request manager hr/);

  // The requester changes everything once it is returned, and only they can.
  await reject(9, "requester");
  await assert.rejects(recruitment.request.update(1, { number_of_people: 3 }, 7, false),
    /Only the requester can edit a request returned to them/);
  await recruitment.request.update(1, { number_of_people: 3, reason: "Tambah shift malam" }, 5, false);
  assert.deepEqual([request.number_of_people, request.reason, request.hard_skill],
    [3, "Tambah shift malam", "Excel, SAP"]);

  assert.deepEqual(tables.RecruitmentRequestRevision.map((row) =>
    [row.revision_no, row.id_user, row.field, row.old_value, row.new_value]), [
    [1, 7, "hard_skill", "Excel", "Excel, SAP"],
    [1, 7, "job_description", "Admin gudang", "Admin gudang & stok"],
    [2, 8, "salary_min", null, "5000000"],
    [2, 8, "salary_max", null, "6000000"],
    [3, 5, "number_of_people", "2", "3"],
    [3, 5, "reason", "Karyawan resign", "Tambah shift malam"],
  ]);
  assert.deepEqual(progress.filter(([, , status]) => status === "revised").map(([, , , note]) => note), [
    "Recruitment request revised: hard_skill, job_description",
    "Recruitment request revised: salary_min, salary_max",
    "Recruitment request revised: number_of_people, reason",
  ]);
  // Stage edits are checked against that stage's approval flow (also the SPV HR edit
  // refused for its salary range, which is validated after); the requester's are not.
  assert.deepEqual(authorizations.map(([approvalFor, id, userId, statuses]) => [approvalFor, id, userId, statuses]), [
    ["recruitment request", 1, 7, ["request hr staff"]],
    ["recruitment request", 1, 8, ["request spv hr"]],
    ["recruitment request", 1, 8, ["request spv hr"]],
  ]);
});

test("Hiring can be closed and reopened once the request is approved", async (t) => {
  const { progress } = mockStore(t);
  const request = await recruitment.request.create(requestBody, 5, false);
  request.hiring_status = "open";
  await assert.rejects(recruitment.request.setHiringStatus(1, "close", 7, null, false),
    /only be changed on an approved request, not request hr staff/);
  for (let i = 0; i < 4; i++) await approve(7);
  await assert.rejects(recruitment.request.setHiringStatus(1, "closed", 7, null, false),
    /hiring_status must be one of: open, close/);
  await assert.rejects(recruitment.request.setHiringStatus(1, "open", 7, null, false), /already open/);
  await recruitment.request.setHiringStatus(1, "close", 7, "Posisi sudah terisi", false);
  assert.equal(request.hiring_status, "close");
  await recruitment.request.setHiringStatus(1, "open", 7, null, false);
  assert.equal(request.hiring_status, "open");
  assert.deepEqual(requestProgress(progress).slice(-2), ["hiring close", "hiring open"]);
});

// An approved recruitment request that is still hiring, for candidates to apply to.
function addOpenRequest(tables, extra = {}) {
  const row = {
    id: tables.RecruitmentRequest.length + 1, is_active: true, status: "approve", hiring_status: "open",
    id_company: 1, id_department: 3, id_division: 1, id_position: 2, id_level: 1, ...extra,
  };
  tables.RecruitmentRequest.push(row);
  return row;
}

const cv = [{ original_name: "cv.pdf", stored_name: "cv.pdf", url: "/files/recruitment/cv.pdf", mime_type: "application/pdf", size: 1 }];
const candidateBody = (data = {}) => ({ id_recruitment_request: 1, name: "Budi", files_cv: cv,
  has_professional_license: false, ...data });

test("A candidate applies to an approved, open request and copies its company, department, division, position and level", async (t) => {
  const { tables } = mockStore(t);
  addOpenRequest(tables);
  addOpenRequest(tables, { hiring_status: "close" });
  addOpenRequest(tables, { status: "request director" });
  addOpenRequest(tables, { id_company: 2, id_department: 4, id_division: 5, id_position: 7, id_level: 2 });

  await assert.rejects(recruitment.candidate.create(candidateBody({ id_recruitment_request: undefined }), 5, false),
    /id_recruitment_request is required/);
  await assert.rejects(recruitment.candidate.create(candidateBody({ id_recruitment_request: 99 }), 5, false),
    /Recruitment request not found/);
  await assert.rejects(recruitment.candidate.create(candidateBody({ id_recruitment_request: 2 }), 5, false),
    /hiring is closed/);
  await assert.rejects(recruitment.candidate.create(candidateBody({ id_recruitment_request: 3 }), 5, false),
    /is request director, not approved yet/);
  await assert.rejects(recruitment.candidate.create(candidateBody({ email: "budi@" }), 5, false),
    /email must be a valid email address/);

  const candidate = await recruitment.candidate.create(candidateBody({
    phone_number: "0812-3456-7890", email: "budi@example.com",
    hr_interview_meeting_room: "Ruang Meeting 2", hr_interview_meeting_room_link: "https://meet.google.com/abc-defg-hij",
    // Ignored: these always come from the request.
    id_company: 9, id_position: 9,
  }), 5, false);
  const masters = (row) => [row.id_company, row.id_department, row.id_division, row.id_position, row.id_level];
  assert.deepEqual(masters(candidate), [1, 3, 1, 2, 1]);
  assert.deepEqual([candidate.phone_number, candidate.email, candidate.hr_interview_meeting_room,
    candidate.hr_interview_meeting_room_link],
  ["0812-3456-7890", "budi@example.com", "Ruang Meeting 2", "https://meet.google.com/abc-defg-hij"]);

  await recruitment.candidate.update(1, { phone_number: "0813", id_department: 8 }, 5, false);
  assert.deepEqual(masters(candidate), [1, 3, 1, 2, 1]);
  await recruitment.candidate.update(1, { id_recruitment_request: 4 }, 5, false);
  assert.deepEqual([candidate.id_recruitment_request, ...masters(candidate)], [4, 2, 4, 5, 7, 2]);
  await assert.rejects(recruitment.candidate.update(1, { id_recruitment_request: null }, 5, false),
    /id_recruitment_request is required/);
});

test("A candidate is saved without approval, needs a CV and a professional license answer", async (t) => {
  const { tables, progress } = mockStore(t);
  addOpenRequest(tables);
  await assert.rejects(recruitment.candidate.create(candidateBody({ files_cv: undefined }), 5, false),
    /files_cv must be a non-empty array/);
  await assert.rejects(recruitment.candidate.create(candidateBody({ files_cv: [] }), 5, false),
    /files_cv must be a non-empty array/);
  for (const [data, message] of [
    [{ has_professional_license: undefined }, /has_professional_license must be true or false/],
    [{ has_professional_license: "yes" }, /has_professional_license must be true or false/],
    [{ has_professional_license: true }, /license_type must be one of: pharmacist, healthcare professional/],
    [{ has_professional_license: true, license_type: "pilot" }, /license_type must be one of/],
    [{ has_professional_license: true, license_type: "other", license_type_other: " " },
      /license_type_other is required when license_type is other/],
  ])
    await assert.rejects(recruitment.candidate.create(candidateBody(data), 5, false), message);

  const candidate = await recruitment.candidate.create(candidateBody({
    has_professional_license: true, license_type: "pharmacist", license_type_other: "ignored" }), 5, false);
  assert.deepEqual([candidate.status, candidate.id_user_request, candidate.license_type, candidate.license_type_other],
    [undefined, 5, "pharmacist", null]);
  await recruitment.candidate.update(1, { license_type: "other", license_type_other: "Ahli gizi" }, 5, false);
  assert.deepEqual([candidate.license_type, candidate.license_type_other], ["other", "Ahli gizi"]);
  await recruitment.candidate.update(1, { has_professional_license: false }, 5, false);
  assert.deepEqual([candidate.license_type, candidate.license_type_other], [null, null]);
  // Hiring status (2026-11-24): a new candidate is "contacting"; edits ignore it and
  // HR changes it with setHiringStatus to any of the 15 values, kept in the history.
  assert.equal(candidate.hiring_status, "contacting");
  await recruitment.candidate.update(1, { hiring_status: "onboarding" }, 5, false);
  assert.equal(candidate.hiring_status, "contacting");
  await assert.rejects(recruitment.candidate.setHiringStatus(1, "Menunggu jadwal", 5, null, false),
    /hiring_status must be one of: contacting, no response/);
  await recruitment.candidate.setHiringStatus(1, "no response", 5, "Tidak mengangkat telepon", false);
  assert.equal(candidate.hiring_status, "no response");
  assert.ok(candidate.hiring_status_updated_at instanceof Date);
  assert.deepEqual(progress.at(-1), ["candidate", 1, "hiring status no response",
    "Hiring status contacting → no response: Tidak mengangkat telepon"]);
  await assert.rejects(recruitment.candidate.setHiringStatus(1, "no response", 5, null, false),
    (error) => error.statusCode === 409 && /already no response/.test(error.message));
  await recruitment.candidate.setHiringStatus(1, "contacting", 5, null, false); // back again (H1)
  assert.equal(candidate.hiring_status, "contacting");
  await assert.rejects(recruitment.candidate.update(1, { files_cv: [] }, 5, false), /files_cv cannot be emptied/);
  // A candidate from before the license fields can be edited without answering it.
  tables.RecruitmentCandidate.push({ id: 2, is_active: true, id_recruitment_request: 1, name: "Lama",
    has_professional_license: null });
  await recruitment.candidate.update(2, { phone_number: "0812" }, 5, false);
  await assert.rejects(recruitment.candidate.update(2, { license_type: "pharmacist" }, 5, false),
    /has_professional_license is required to set a license type/);

  // No approval at all.
  await assert.rejects(recruitment.candidate.decide(1, "approve", 7, null, false), /has no approval/);
  assert.deepEqual(progress.filter(([module]) => module === "candidate").map(([, , status]) => status),
    ["created", "edited", "edited", "edited", "hiring status no response", "hiring status contacting", "edited"]);
});

// HR interview (2026-11-24): scheduled, then its result; no approval. The room
// comes from the meeting room master since 2026-12-01.
const schedule = (data = {}) => ({
  id_recruitment_candidate: 1, interview_date: "2026-11-25", interview_time: "09:00", method: "offline",
  id_meeting_room: 1, ...data,
});
// User interview (2026-11-24): one or more interviewers, each with a schedule. The
// header of the user report (level, Mandarin, leadership) since 2026-12-01 comes
// from the HR interview report since 2026-12-09 (R21).
const interviewerRow = (idUser, data = {}) => ({
  id_user: idUser, interview_date: "2026-11-28", interview_time: "10:00", method: "online",
  meeting_link: "https://meet.google.com/xyz", ...data,
});
const userSchedule = (data = {}) => ({ id_recruitment_candidate: 1, interviewers: [interviewerRow(7)], ...data });
// Laporan Interview User: scores on the user items and the other parts (2026-12-01).
const decision = (value, data = {}) => ({
  decision: value, scores: [{ id_report_item: 3, score: "B" }], description: "Cocok",
  technical_requirement: "meets", strengths: "<p>Teliti</p>", weaknesses: "<p>Belum pernah memimpin tim</p>",
  decision_reason: "Sesuai kebutuhan tim", ...data,
});
const recommended = (data = {}) => ({
  attendance: "attended", recommendation: "recommended", description: "Komunikatif",
  candidate_level: "junior", mandarin_required: false, leadership_required: false,
  strengths: "<p><b>Komunikatif</b></p>", weaknesses: "<p>Kurang pengalaman</p>",
  scores: [{ id_report_item: 1, score: "B" }, { id_report_item: 2, score: null }],
  psychotests: [{ tool_name: "DISC", description: "Dominan", files_result: [] }], ...data,
});

test("HR schedules an HR interview, then fills its result, which moves the hiring status", async (t) => {
  const { tables, progress } = mockStore(t);
  addOpenRequest(tables);
  const candidate = await recruitment.candidate.create(candidateBody(), 5, false);
  for (const [data, message] of [
    [{ interview_time: undefined }, /interview_time is required/],
    [{ method: "hybrid" }, /method must be one of: online, offline/],
    // The room comes from the master (2026-12-01): free text is not enough, and an inactive room cannot be chosen.
    [{ id_meeting_room: undefined, meeting_room: "Ruang Meeting 2" }, /id_meeting_room is required for an offline interview/],
    [{ id_meeting_room: 3 }, /Meeting room not found or inactive/],
    [{ id_meeting_room: 99 }, /Meeting room not found or inactive/],
    [{ method: "online" }, /meeting_link is required for an online interview/],
    [{ interview_date: "25-11-2026" }, /YYYY-MM-DD/],
    [{ id_user_interviewer: 99 }, /Interviewer not found/],
  ])
    await assert.rejects(recruitment.hrInterview.create(schedule(data), 5, false), message);

  const interview = await recruitment.hrInterview.create(schedule({ meeting_link: "ignored", meeting_room: "ignored" }), 5, false);
  assert.deepEqual([interview.status, interview.id_user_interviewer, interview.meeting_link, interview.candidate_name],
    ["scheduled", 5, null, "Budi"]);
  // The room's name is copied, so the interview keeps it if the master changes.
  assert.deepEqual([interview.id_meeting_room, interview.meeting_room], [1, "Ruang Meeting 2"]);
  assert.equal(candidate.hiring_status, "hr interview");
  await assert.rejects(recruitment.hrInterview.create(schedule(), 5, false), /already has a scheduled hr interview/);

  // Rescheduled while scheduled; online needs a link and clears the room.
  await recruitment.hrInterview.update(1, { method: "online", meeting_link: "https://meet.google.com/abc", id_user_interviewer: 7 }, 5, false);
  assert.deepEqual([interview.method, interview.id_meeting_room, interview.meeting_room, interview.id_user_interviewer],
    ["online", null, null, 7]);

  // Result: every required report item needs a score.
  for (const [data, message] of [
    [{ attendance: "late" }, /attendance must be one of: attended, no show/],
    [{ recommendation: "maybe" }, /recommendation must be one of: recommended, not recommended/],
    [{ scores: [{ id_report_item: 2, score: "B" }] }, /Every required report item needs a score: Motivasi/],
    [{ scores: [{ id_report_item: 1, score: "A" }] }, /score must be one of: KS, K, C, B, BS/],
    [{ scores: [{ id_report_item: 9, score: "B" }] }, /not an active report item/],
    [{ psychotests: [{ description: "x" }] }, /psychotests\[0\].tool_name is required/],
    // Kelebihan / Kekurangan (rich text, 2026-12-01): required when the candidate came.
    [{ strengths: undefined }, /strengths is required/],
    [{ weaknesses: "<p> &nbsp;</p>" }, /weaknesses is required/],
    [{ strengths: 5 }, /strengths must be a string/],
    // Header of the reports (2026-12-09, R21): filled with the HR report.
    [{ candidate_level: undefined }, /candidate_level must be one of: junior, senior/],
    [{ candidate_level: 3 }, /candidate_level must be one of: junior, senior/],
    [{ mandarin_required: "ya" }, /mandarin_required must be true or false/],
    [{ leadership_required: undefined }, /leadership_required must be true or false/],
  ])
    await assert.rejects(recruitment.hrInterview.submitResult(1, recommended(data), 7, false), message);

  await recruitment.hrInterview.submitResult(1, recommended({ candidate_level: "senior", mandarin_required: true }), 7, false);
  assert.deepEqual([interview.status, interview.attendance, interview.recommendation, interview.description, interview.id_user_result],
    ["completed", "attended", "recommended", "Komunikatif", 7]);
  assert.deepEqual([interview.candidate_level, interview.mandarin_required, interview.leadership_required], ["senior", true, false]);
  // Stored as sent: the frontend sanitizes the HTML when it shows it (R6).
  assert.deepEqual([interview.strengths, interview.weaknesses], ["<p><b>Komunikatif</b></p>", "<p>Kurang pengalaman</p>"]);
  assert.deepEqual(tables.RecruitmentInterviewScore.map((row) => [row.interview_type, row.id_interview, row.item_name, row.score]),
    [["hr", 1, "Motivasi", "B"], ["hr", 1, "Kemampuan Memimpin", null]]);
  assert.deepEqual(tables.RecruitmentPsychotest.map((row) => [row.id_recruitment_hr_interview, row.tool_name]), [[1, "DISC"]]);
  assert.equal(candidate.hiring_status, "user interview");
  assert.ok(progress.some(([module, , status]) => module === "hr interview" && status === "recommended"));
  await assert.rejects(recruitment.hrInterview.submitResult(1, recommended(), 7, false), /filled once/);
  await assert.rejects(recruitment.hrInterview.update(1, { interview_time: "10:00" }, 5, false), /cannot be edited while it is completed/);
  await assert.rejects(recruitment.hrInterview.decide(1, "approve", 7, null, false), /HR interview is already completed/);
});

test("The HR report uses the template of the candidate's position (R23)", async (t) => {
  const { tables } = mockStore(t);
  addOpenRequest(tables);
  // Position 2 (the candidate's, from the request) has its own HR template.
  tables.RecruitmentReportTemplate.push({ id: 3, name: "Staff – HR", interview_type: "hr", is_default: false, is_active: true });
  tables.RecruitmentReportTemplatePosition.push({ id: 1, id_template: 3, id_position: 2, is_active: true });
  tables.RecruitmentReportItem.push({ id: 6, id_template: 3, interview_type: "hr", section: "Teknis", group_name: null,
    item_name: "Ketelitian", is_optional: false, required_when: null, sort_order: 10, is_active: true });
  await recruitment.candidate.create(candidateBody(), 5, false);
  await recruitment.hrInterview.create(schedule(), 5, false);
  await assert.rejects(recruitment.hrInterview.submitResult(1, recommended(), 5, false),
    /not an active report item of the template "Staff – HR"/);
  await recruitment.hrInterview.submitResult(1, recommended({ scores: [{ id_report_item: 6, score: "BS" }] }), 5, false);
  assert.deepEqual(tables.RecruitmentInterviewScore.map((row) => [row.item_name, row.score]), [["Ketelitian", "BS"]]);
});

test("A no show can be scheduled again; not recommended rejects the candidate", async (t) => {
  const { tables } = mockStore(t);
  addOpenRequest(tables);
  const candidate = await recruitment.candidate.create(candidateBody({ name: "Sari" }), 5, false);
  await recruitment.hrInterview.create(schedule(), 5, false);
  await recruitment.hrInterview.submitResult(1, { attendance: "no show", scores: [{ id_report_item: 1, score: "B" }],
    strengths: "<p>ignored</p>", candidate_level: "senior", mandarin_required: true }, 5, false);
  assert.deepEqual([tables.RecruitmentHrInterview[0].status, tables.RecruitmentHrInterview[0].recommendation,
    tables.RecruitmentHrInterview[0].strengths], ["no show", null, null]);
  // No report, so no header either (R21).
  assert.deepEqual([tables.RecruitmentHrInterview[0].candidate_level, tables.RecruitmentHrInterview[0].mandarin_required],
    [null, null]);
  assert.equal(tables.RecruitmentInterviewScore.length, 0);
  assert.equal(candidate.hiring_status, "hr interview no show");
  await assert.rejects(recruitment.userInterview.create(userSchedule(), 5, false),
    /needs an HR interview that recommended the candidate/);

  await recruitment.hrInterview.create(schedule({ interview_date: "2026-11-27" }), 5, false);
  assert.equal(candidate.hiring_status, "hr interview");
  await recruitment.hrInterview.submitResult(2, recommended({ recommendation: "not recommended" }), 5, false);
  assert.equal(candidate.hiring_status, "hr interview rejected");
  await assert.rejects(recruitment.userInterview.create(userSchedule(), 5, false),
    /needs an HR interview that recommended the candidate/);
  await assert.rejects(recruitment.hrInterview.create(schedule(), 5, false), /already has a completed hr interview/);
});

// A candidate recommended at the HR interview, ready for the user interview;
// hrResult changes the HR report (e.g. its header, R21).
async function recommendedCandidate(t, data = {}, hrResult = {}) {
  const store = mockStore(t);
  addOpenRequest(store.tables);
  const candidate = await recruitment.candidate.create(candidateBody({ job_title: "Staff", source: "JobStreet", ...data }), 5, false);
  await recruitment.hrInterview.create(schedule(), 5, false);
  await recruitment.hrInterview.submitResult(1, recommended(hrResult), 5, false);
  return { ...store, candidate };
}

test("HR schedules a user interview with several interviewers, each with a schedule", async (t) => {
  const { tables, progress, candidate } = await recommendedCandidate(t);
  for (const [data, message] of [
    [{ interviewers: [] }, /interviewers must be a non-empty array/],
    [{ interviewers: [interviewerRow(7, { meeting_link: "" })] }, /interviewers\[0\]: meeting_link is required for an online interview/],
    [{ interviewers: [interviewerRow(7), interviewerRow(7)] }, /interviewers\[1\]: the same user is listed twice/],
    [{ interviewers: [interviewerRow(99)] }, /interviewers\[0\]: user not found/],
    [{ interviewers: [interviewerRow(9, { method: "offline", meeting_room: "Ruang Direksi" })] },
      /interviewers\[0\]: id_meeting_room is required for an offline interview/],
    [{ interviewers: [interviewerRow(9, { method: "offline", id_meeting_room: 3 })] },
      /interviewers\[0\]: Meeting room not found or inactive/],
    // Header of the user report: the level may be changed from the HR report's (R21).
    [{ candidate_level: "expert" }, /candidate_level must be one of: junior, senior/],
  ])
    await assert.rejects(recruitment.userInterview.create(userSchedule(data), 5, false), message);

  // Without a level the HR report's is used; Mandarin and leadership always come from it.
  const hr = tables.RecruitmentHrInterview[0];
  const doc = await recruitment.userInterview.create(userSchedule({
    mandarin_required: true, leadership_required: "ignored",
    interviewers: [interviewerRow(7), interviewerRow(9, { interview_date: "2026-11-29", method: "offline", id_meeting_room: 2 })],
  }), 5, false);
  assert.deepEqual([doc.status, doc.candidate_level, doc.mandarin_required, doc.leadership_required],
    ["scheduled", "junior", false, false]);
  // Changing the level changes the HR report's too; id_level (master level) is not touched.
  await recruitment.userInterview.update(1, { candidate_level: "senior", mandarin_required: true }, 5, false);
  assert.deepEqual([doc.candidate_level, doc.mandarin_required, hr.candidate_level, hr.mandarin_required],
    ["senior", false, "senior", false]);
  assert.equal(candidate.id_level, 1);
  assert.ok(progress.some(([module, id, status, note]) => module === "hr interview" && id === 1
    && status === "candidate level changed" && /junior → senior from user interview #1/.test(note)));
  assert.deepEqual(tables.RecruitmentUserInterviewer.map((row) => [row.id_user, row.interview_date, row.method,
    row.id_meeting_room, row.meeting_room, row.meeting_link]),
  [[7, "2026-11-28", "online", null, null, "https://meet.google.com/xyz"], [9, "2026-11-29", "offline", 2, "Ruang Direksi", null]]);
  assert.equal(candidate.hiring_status, "user interview");
  await assert.rejects(recruitment.userInterview.create(userSchedule(), 5, false), /already has a scheduled user interview/);

  // Reschedule: update one, drop the other, add a new one.
  await recruitment.userInterview.update(1, { interviewers: [{ id: 1, ...interviewerRow(7, { interview_time: "14:00" }) }, interviewerRow(8)] }, 5, false);
  const active = tables.RecruitmentUserInterviewer.filter((row) => row.is_active);
  assert.deepEqual(active.map((row) => [row.id_user, row.interview_time]), [[7, "14:00"], [8, "10:00"]]);

  // Once attended, an interviewer cannot be changed or removed.
  await recruitment.userInterview.setAttendance(1, 1, "attended", 5, false);
  await assert.rejects(recruitment.userInterview.update(1, { interviewers: [interviewerRow(8)] }, 5, false),
    /already has an attendance and cannot be removed/);
});

test("Every interviewer decides; any considered keeps the candidate 14 days, then the decision is final", async (t) => {
  const { tables, candidate } = await recommendedCandidate(t);
  await recruitment.userInterview.create(userSchedule({ interviewers: [interviewerRow(7), interviewerRow(9)] }), 5, false);
  const doc = tables.RecruitmentUserInterview[0];

  await assert.rejects(recruitment.userInterview.submitDecision(1, 1, decision("accepted"), 7, false), /attended first/);
  await recruitment.userInterview.setAttendance(1, 1, "attended", 5, false);
  await assert.rejects(recruitment.userInterview.setAttendance(1, 1, "no show", 5, false), /already attended/);
  await assert.rejects(recruitment.userInterview.submitDecision(1, 1, decision("maybe"), 7, false), /decision must be one of: accepted, considered, not accepted/);
  // Laporan Interview User (2026-12-01): the user items and the parts not rated.
  for (const [data, message] of [
    [{ scores: [] }, /Every required report item needs a score: Penguasaan teknis jabatan/],
    [{ scores: [{ id_report_item: 1, score: "B" }] }, /not an active report item/], // an HR item
    [{ technical_requirement: undefined }, /technical_requirement is required/],
    [{ technical_requirement: "ok" }, /technical_requirement must be one of: meets, needs consideration, does not meet/],
    [{ strengths: "<p></p>" }, /strengths is required/],
    [{ weaknesses: undefined }, /weaknesses is required/],
    [{ decision_reason: " " }, /decision_reason is required/],
    [{ case_assessments: ["risk", "luck"] }, /case_assessments may only contain/],
    [{ mandarin_speaking_test: "maybe" }, /mandarin_speaking_test must be one of: passed, not passed/],
    [{ recommended_salary: -1 }, /recommended_salary must be a non-negative number/],
  ])
    await assert.rejects(recruitment.userInterview.submitDecision(1, 1, decision("accepted", data), 7, false), message);
  await recruitment.userInterview.submitDecision(1, 1, decision("accepted", {
    core_competency_note: "Paham regulasi", case_title: "Audit dokumen", case_assessments: ["risk", "problem diagnosis"],
    recommended_salary: 6500000,
  }), 7, false);
  assert.equal(doc.status, "scheduled"); // waiting for the second interviewer
  // Without Mandarin or leadership required, those items are stored as optional and unrated.
  assert.deepEqual(tables.RecruitmentInterviewScore.filter((row) => row.interview_type === "user")
    .map((row) => [row.id_interview, row.item_name, row.is_optional, row.score]),
  [[1, "Penguasaan teknis jabatan", false, "B"], [1, "Mandarin Speaking", true, null], [1, "Delegasi & Pengaturan Kapasitas", true, null]]);
  const first = tables.RecruitmentUserInterviewer[0];
  assert.deepEqual([first.technical_requirement, first.strengths, first.decision_reason, first.case_title, first.recommended_salary,
    first.mandarin_speaking_requirement, first.report_date],
  ["meets", "<p>Teliti</p>", "Sesuai kebutuhan tim", "Audit dokumen", 6500000, null, new Date().toISOString().slice(0, 10)]);
  // Kept in the master's order.
  assert.deepEqual(first.case_assessments, ["problem diagnosis", "risk"]);

  await recruitment.userInterview.setAttendance(1, 2, "attended", 5, false);
  await recruitment.userInterview.submitDecision(1, 2, decision("considered"), 9, false);
  const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  assert.deepEqual([doc.status, doc.result, doc.consideration_due_date], ["completed", "considered", due]);
  assert.equal(candidate.hiring_status, "user interview consideration");
  await assert.rejects(recruitment.offering.create({ id_recruitment_candidate: 1 }, 5, false), /needs a user interview that accepted/);

  // Only the considering interviewer may change, and only to a final decision.
  await assert.rejects(recruitment.userInterview.submitDecision(1, 1, decision("not accepted"), 7, false),
    /can only change while the candidate is considered/);
  await assert.rejects(recruitment.userInterview.submitDecision(1, 2, decision("considered"), 9, false), /already considered/);
  // A new reason and salary may come with the final decision; the report stays.
  await recruitment.userInterview.submitDecision(1, 2, { decision: "accepted", decision_reason: "Setelah diskusi tim",
    recommended_salary: 7000000 }, 9, false);
  assert.deepEqual([doc.result, doc.consideration_due_date], ["accepted", null]);
  assert.equal(candidate.hiring_status, "offering letter");
  assert.equal(tables.RecruitmentInterviewScore.filter((row) => row.id_interview === 2).length, 3); // report kept
  assert.deepEqual([tables.RecruitmentUserInterviewer[1].decision_reason, tables.RecruitmentUserInterviewer[1].strengths],
    ["Setelah diskusi tim", "<p>Teliti</p>"]);

  await assert.rejects(recruitment.userInterview.update(1, { recommended_salary: 6000000 }, 5, false),
    /cannot be edited while it is completed/);
  // The new user interview form has no start date, so the offering needs its own (H15).
  await assert.rejects(recruitment.offering.create({ id_recruitment_candidate: 1 }, 5, false), /effective_date is required/);
  candidate.birth_place = "Bogor";
  candidate.address = "Jl. Melati 1";
  const offering = await recruitment.offering.create({ id_recruitment_candidate: 1, birth_place: "Bandung",
    effective_date: "2026-12-01" }, 5, false);
  // Defaults (2026-12-01): job and department from the candidate, birth data and
  // address from the candidate unless sent, the salary from the newest accepting
  // interviewer's recommendation; issued without approval.
  assert.deepEqual([offering.job_title, offering.id_department, offering.effective_date, offering.birth_place, offering.address,
    offering.salary, offering.status, offering.offering_status], ["Staff", 3, "2026-12-01", "Bandung", "Jl. Melati 1", 7000000, "issued", undefined]);
  // No approval any more (2026-12-01): the approve route is gone and an issued letter cannot be approved.
  await assert.rejects(recruitment.offering.decide(1, "approve", 7, null, false), /Offering letter is already issued/);
  await assert.rejects(recruitment.contract.create({ id_recruitment_candidate: 1 }, 5, false),
    /needs an offering letter accepted by the candidate/);
  await recruitment.offering.setStatus(1, "accepted by candidate", 5, "Tanda tangan besok", false, offeringDocuments());
  assert.equal(candidate.hiring_status, "work contract");
  const contract = await recruitment.contract.create({ id_recruitment_candidate: 1, nik: "3201", gender: "Male",
    contract_type: "PKWT", end_date: "2027-11-01" }, 5, false);
  assert.deepEqual([contract.candidate_name, contract.birth_place], ["Budi", "Bandung"]);
});

test("An HR interview made before 2026-12-09 has no header: HR fills it when scheduling the user interview", async (t) => {
  const { tables } = await recommendedCandidate(t);
  const hr = tables.RecruitmentHrInterview[0];
  Object.assign(hr, { candidate_level: null, mandarin_required: null, leadership_required: null });
  for (const [data, message] of [
    [{}, /candidate_level is required: the HR interview has none/],
    [{ candidate_level: "junior", mandarin_required: "ya" }, /mandarin_required must be true or false: the HR interview has none/],
    [{ candidate_level: "junior", mandarin_required: true }, /leadership_required must be true or false: the HR interview has none/],
  ])
    await assert.rejects(recruitment.userInterview.create(userSchedule(data), 5, false), message);
  const doc = await recruitment.userInterview.create(userSchedule({
    candidate_level: "senior", mandarin_required: true, leadership_required: false,
  }), 5, false);
  assert.deepEqual([doc.candidate_level, doc.mandarin_required, doc.leadership_required], ["senior", true, false]);
  // The level goes back to the HR interview; Mandarin and leadership stay on the user interview.
  assert.deepEqual([hr.candidate_level, hr.mandarin_required], ["senior", null]);
  await recruitment.userInterview.update(1, { leadership_required: true }, 5, false);
  assert.equal(doc.leadership_required, true);
});

test("Mandarin and leadership parts of the user report are required only when the interview requires them", async (t) => {
  const { tables } = await recommendedCandidate(t, {}, { mandarin_required: true, leadership_required: true });
  await recruitment.userInterview.create(userSchedule(), 5, false);
  await recruitment.userInterview.setAttendance(1, 1, "attended", 5, false);
  const full = {
    scores: [{ id_report_item: 3, score: "B" }, { id_report_item: 4, score: "C" }, { id_report_item: 5, score: "BS" }],
    mandarin_speaking_test: "passed", mandarin_reading_test: "not passed",
    mandarin_speaking_requirement: "meets", mandarin_reading_requirement: "does not meet", leadership_requirement: "meets",
  };
  const without = (key) => Object.fromEntries(Object.entries(full).filter(([name]) => name !== key));
  for (const [data, message] of [
    [{ ...full, scores: full.scores.slice(0, 2) }, /needs a score: Delegasi & Pengaturan Kapasitas/],
    [without("mandarin_speaking_test"), /mandarin_speaking_test is required when Mandarin is required/],
    [without("mandarin_reading_requirement"), /mandarin_reading_requirement is required when Mandarin is required/],
    [without("leadership_requirement"), /leadership_requirement is required when leadership is required/],
  ])
    await assert.rejects(recruitment.userInterview.submitDecision(1, 1, decision("accepted", data), 7, false), message);
  await recruitment.userInterview.submitDecision(1, 1, decision("accepted", full), 7, false);
  const row = tables.RecruitmentUserInterviewer[0];
  assert.deepEqual([row.mandarin_speaking_test, row.mandarin_reading_requirement, row.leadership_requirement],
    ["passed", "does not meet", "meets"]);
  assert.deepEqual(tables.RecruitmentInterviewScore.filter((item) => item.interview_type === "user").map((item) => item.is_optional),
    [false, false, false]);
});

// Documents of an accepted offering letter (2026-12-09, R22).
const offeringDocuments = (data = {}) => ({
  files_offering_letter: [{ file_name: "offering-signed.pdf" }], files_ktp: [{ file_name: "ktp.jpg" }],
  files_npwp: [{ file_name: "npwp.jpg" }], ...data,
});

// A candidate whose user interview accepted them, ready for the offering letter.
async function acceptedCandidate(t) {
  const store = await recommendedCandidate(t);
  await recruitment.userInterview.create(userSchedule({ interviewers: [interviewerRow(7), interviewerRow(9)] }), 5, false);
  for (const id of [1, 2]) await recruitment.userInterview.setAttendance(1, id, "attended", 5, false);
  await recruitment.userInterview.submitDecision(1, 1, decision("accepted"), 7, false);
  await recruitment.userInterview.submitDecision(1, 2, decision("accepted", { recommended_salary: 5500000 }), 9, false);
  await recruitment.offering.create({ id_recruitment_candidate: 1, effective_date: "2026-12-15" }, 5, false);
  return store;
}

test("HR records the candidate's answer to the offering letter, which moves the hiring status", async (t) => {
  const { tables, progress, candidate } = await acceptedCandidate(t);
  const offering = tables.RecruitmentOffering[0];
  assert.deepEqual([offering.status, offering.salary], ["issued", 5500000]);
  // Only one offering letter per candidate, whatever the candidate answers (R18).
  await assert.rejects(recruitment.offering.create({ id_recruitment_candidate: 1, effective_date: "2026-12-15" }, 5, false),
    /already has a issued offering/);
  await assert.rejects(recruitment.offering.setStatus(1, "thinking", 5, null, false),
    /offering_status must be one of: rejected by candidate, negotiation, accepted by candidate/);

  // Negotiation: the offering may still be edited and answered again.
  await recruitment.offering.setStatus(1, "negotiation", 5, "Minta gaji 6 juta", false);
  assert.deepEqual([offering.offering_status, offering.id_user_offering_status, candidate.hiring_status],
    ["negotiation", 5, "negotiation"]);
  assert.ok(offering.offering_status_at instanceof Date);
  await assert.rejects(recruitment.offering.setStatus(1, "negotiation", 5, null, false), /already negotiation/);
  await recruitment.offering.update(1, { salary: 6000000 }, 5, false);
  assert.equal(offering.salary, 6000000);

  // Rejected is final: no edit, no other answer, no contract.
  await recruitment.offering.setStatus(1, "rejected by candidate", 5, null, false);
  assert.equal(candidate.hiring_status, "rejected by candidate");
  await assert.rejects(recruitment.offering.update(1, { salary: 6500000 }, 5, false),
    (error) => error.statusCode === 409 && /cannot be edited once it is rejected by candidate/.test(error.message));
  await assert.rejects(recruitment.offering.setStatus(1, "accepted by candidate", 5, null, false),
    /already rejected by candidate/);
  await assert.rejects(recruitment.contract.create({ id_recruitment_candidate: 1 }, 5, false),
    /needs an offering letter accepted by the candidate/);
  assert.deepEqual(progress.filter(([module]) => module === "offering").map(([, , status, note]) => [status, note]), [
    ["created", "Offering letter created"],
    ["offering negotiation", "Minta gaji 6 juta"],
    ["edited", "Offering letter edited"],
    ["offering rejected by candidate", null],
  ]);
  assert.deepEqual(progress.filter(([module, , status]) => module === "candidate" && status.startsWith("hiring status")).slice(-2)
    .map(([, , , note]) => note), [
    "Hiring status offering letter → negotiation: Offering letter negotiation: Minta gaji 6 juta",
    "Hiring status negotiation → rejected by candidate: Offering letter rejected by candidate",
  ]);
});

test("Jabatan, Departemen, Level and Gaji changed on the offering change where they came from", async (t) => {
  const { tables, progress, candidate } = await acceptedCandidate(t);
  const offering = tables.RecruitmentOffering[0];
  const interviewer = tables.RecruitmentUserInterviewer[1];
  // Level (id_level, 2026-12-09) defaults to the candidate's, like Jabatan and Departemen.
  assert.deepEqual([offering.job_title, offering.id_department, offering.id_level, offering.salary], ["Staff", 3, 1, 5500000]);
  await assert.rejects(recruitment.offering.update(1, { id_level: "x" }, 5, false), /id_level/);

  await recruitment.offering.update(1, { job_title: "Senior Staff", id_department: 4, id_level: 2, salary: 6000000 }, 5, false);
  assert.deepEqual([candidate.job_title, candidate.id_department, candidate.id_level], ["Senior Staff", 4, 2]);
  // The salary goes back to the recommendation it came from: the newest accepting interviewer's.
  assert.deepEqual([interviewer.recommended_salary, tables.RecruitmentUserInterviewer[0].recommended_salary], [6000000, null]);
  // The recruitment request is not touched.
  assert.deepEqual([tables.RecruitmentRequest[0].id_department, tables.RecruitmentRequest[0].id_level], [3, 1]);
  assert.ok(progress.some(([module, id, status, note]) => module === "candidate" && id === 1 && status === "updated from offering"
    && note === "Offering letter #1: job_title: Staff → Senior Staff, id_department: 3 → 4, id_level: 1 → 2"));
  assert.ok(progress.some(([module, id, status, note]) => module === "user interview" && id === 1 && status === "salary changed"
    && note === "Rekomendasi gaji (interviewer #2) 5500000 → 6000000 from offering letter #1"));

  // Unchanged values change nothing; fields not sent are not written back.
  const before = progress.length;
  candidate.job_title = "Staff Ahli";
  await recruitment.offering.update(1, { id_level: 2, salary: 6000000, benefit: "BPJS" }, 5, false);
  assert.equal(candidate.job_title, "Staff Ahli");
  assert.equal(progress.filter(([module]) => module !== "offering").length, progress.slice(0, before).filter(([module]) => module !== "offering").length);
});

test("The offering documents are uploaded with the candidate's acceptance, not on create or edit", async (t) => {
  const { tables, progress, fileSyncs: allSyncs } = await acceptedCandidate(t);
  const offering = tables.RecruitmentOffering[0];
  const fileSyncs = { get list() { return allSyncs.filter(([type]) => type === "recruitment_offerings"); } };
  await recruitment.offering.update(1, { salary: 5500000, files_ktp: [{ file_name: "ktp.jpg" }] }, 5, false);
  assert.deepEqual(fileSyncs.list, []);
  await assert.rejects(recruitment.offering.updateDocuments(1, offeringDocuments(), 5, false),
    (error) => error.statusCode === 409 && /once the candidate accepted/.test(error.message));

  for (const [data, message] of [
    [{ files_offering_letter: undefined }, /files_offering_letter is required: upload at least one file/],
    [{ files_ktp: [] }, /files_ktp is required/],
    [{ files_npwp: "npwp.jpg" }, /files_npwp is required/],
  ])
    await assert.rejects(recruitment.offering.setStatus(1, "accepted by candidate", 5, null, false, offeringDocuments(data)), message);
  // Negotiation and rejection need no documents.
  await recruitment.offering.setStatus(1, "negotiation", 5, null, false);
  assert.deepEqual(fileSyncs.list, []);
  await recruitment.offering.setStatus(1, "accepted by candidate", 5, null, false, offeringDocuments());
  assert.equal(offering.offering_status, "accepted by candidate");
  assert.deepEqual(fileSyncs.list.map(([type, id, category]) => [type, id, category]), [
    ["recruitment_offerings", 1, "files_offering_letter"], ["recruitment_offerings", 1, "files_ktp"], ["recruitment_offerings", 1, "files_npwp"],
  ]);

  // A wrong file may be replaced until the contract exists; only the categories sent change.
  await assert.rejects(recruitment.offering.updateDocuments(1, {}, 5, false), /Send at least one of/);
  await assert.rejects(recruitment.offering.updateDocuments(1, { files_ktp: [] }, 5, false), /files_ktp is required/);
  await recruitment.offering.updateDocuments(1, { files_ktp: [{ id: 2 }, { file_name: "ktp-2.jpg" }] }, 5, false);
  assert.deepEqual(fileSyncs.list.at(-1), ["recruitment_offerings", 1, "files_ktp", [{ id: 2 }, { file_name: "ktp-2.jpg" }]]);
  assert.ok(progress.some(([module, , status, note]) => module === "offering" && status === "documents updated" && note === "files_ktp"));
  await recruitment.contract.create({ id_recruitment_candidate: 1, nik: "3201", gender: "Male",
    contract_type: "PKWT", end_date: "2027-11-01" }, 5, false);
  await assert.rejects(recruitment.offering.updateDocuments(1, { files_ktp: [{ id: 2 }] }, 5, false),
    (error) => error.statusCode === 409 && /once the candidate has an employment contract/.test(error.message));
});

test("The offering letter shows PIC HR and the users who interviewed the candidate", async (t) => {
  await acceptedCandidate(t);
  // The in-memory store does not join, so the users are found without names.
  const { pic_hr: picHr, pic_user: picUser } = await recruitment.offering.config.decorate(
    { id: 1, id_recruitment_candidate: 1 }, true);
  assert.deepEqual(picHr, { id: 5, name: null });
  assert.deepEqual(picUser.map((row) => row.id), [7, 9]);
  assert.deepEqual(await recruitment.offering.config.decorate({ id: 1 }, false), { id: 1 });
});

test("Interview Summary: one row per candidate with an HR interview, up to the offering status", async (t) => {
  const { tables } = await acceptedCandidate(t);
  tables.RecruitmentRequest[0].request_no = "REC-TYS-12-2026-0001";
  tables.RecruitmentRequest[0].hiring_deadline = "2026-12-31";
  // A second candidate without an HR interview is left out.
  await recruitment.candidate.create(candidateBody({ name: "Tanpa Interview" }), 5, false);
  const [summary] = await recruitment.interviewSummary();
  assert.deepEqual([summary.no, summary.candidate_name, summary.hiring_status, summary.offering_status],
    [1, "Budi", "offering letter", null]);
  assert.deepEqual(summary.recruitment_request,
    { id: 1, request_no: "REC-TYS-12-2026-0001", hiring_deadline: "2026-12-31", hiring_status: "open" });
  assert.deepEqual([summary.hr_interview.id, summary.hr_interview.strengths, summary.hr_interview.weaknesses],
    [1, "<p><b>Komunikatif</b></p>", "<p>Kurang pengalaman</p>"]);
  assert.deepEqual(summary.user_interview.interviewers.map((row) => [row.id_user, row.decision, row.strengths]),
    [[7, "accepted", "<p>Teliti</p>"], [9, "accepted", "<p>Teliti</p>"]]);
  assert.equal((await recruitment.interviewSummary()).length, 1);

  await recruitment.offering.setStatus(1, "accepted by candidate", 5, null, false, offeringDocuments());
  assert.equal((await recruitment.interviewSummary({ offering_status: "accepted by candidate" }))[0].offering_status,
    "accepted by candidate");
  assert.deepEqual(await recruitment.interviewSummary({ offering_status: "negotiation" }), []);
  assert.deepEqual(await recruitment.interviewSummary({ hiring_status: "contacting" }), []);
  const paged = await recruitment.interviewSummary({ page: 1, limit: 10 });
  assert.deepEqual([paged.data.length, paged.pagination.total_data], [1, 1]);
  // Candidate Database shows the latest offering status (R20).
  assert.equal(recruitment.candidate.config.decorate({ offerings: [{ offering_status: "negotiation" }] }).offering_status, "negotiation");
  assert.equal(recruitment.candidate.config.decorate({}).offering_status, null);
});

test("Any not accepted rejects; a no show ends the user interview at once and can be rescheduled", async (t) => {
  const { tables, candidate } = await recommendedCandidate(t);
  await recruitment.userInterview.create(userSchedule({ interviewers: [interviewerRow(7), interviewerRow(9)] }), 5, false);
  await recruitment.userInterview.setAttendance(1, 1, "attended", 5, false);
  await recruitment.userInterview.setAttendance(1, 2, "no show", 5, false);
  assert.equal(tables.RecruitmentUserInterview[0].status, "no show");
  assert.equal(candidate.hiring_status, "user interview no show");
  await assert.rejects(recruitment.userInterview.submitDecision(1, 1, decision("accepted"), 7, false), /The user interview is no show/);

  await recruitment.userInterview.create(userSchedule({ interviewers: [interviewerRow(7), interviewerRow(9)] }), 5, false);
  assert.equal(candidate.hiring_status, "user interview");
  for (const id of [3, 4]) await recruitment.userInterview.setAttendance(2, id, "attended", 5, false);
  await recruitment.userInterview.submitDecision(2, 3, decision("considered"), 7, false);
  await recruitment.userInterview.submitDecision(2, 4, decision("not accepted"), 9, false);
  assert.deepEqual([tables.RecruitmentUserInterview[1].result, candidate.hiring_status], ["not accepted", "user interview rejected"]);
});

test("Interview saya lists what each interviewer waits for, with the reminder 3 days before the end", async (t) => {
  const { tables } = await recommendedCandidate(t);
  await recruitment.userInterview.create(userSchedule({ interviewers: [interviewerRow(7), interviewerRow(9)] }), 5, false);
  const { RecruitmentUserInterviewer } = models.db1;
  const kept = RecruitmentUserInterviewer.findAll;
  t.after(() => { RecruitmentUserInterviewer.findAll = kept; });
  // The in-memory store does not join: attach the user interview by hand.
  RecruitmentUserInterviewer.findAll = async (options) => options.where.id_user === undefined
    ? kept(options)
    : tables.RecruitmentUserInterviewer
      .filter((row) => row.id_user === options.where.id_user && row.is_active)
      .map((row) => ({ toJSON: () => ({ ...row, user_interview: { ...tables.RecruitmentUserInterview.find((doc) => doc.id === row.id_recruitment_user_interview) } }) }));

  assert.deepEqual((await recruitment.userInterview.mine(7)).map((row) => [row.waits_for_attendance, row.needs_report]), [[true, false]]);
  await recruitment.userInterview.setAttendance(1, 1, "attended", 5, false);
  await recruitment.userInterview.setAttendance(1, 2, "attended", 5, false);
  assert.deepEqual((await recruitment.userInterview.mine(7, { pending: true })).map((row) => row.needs_report), [true]);
  await recruitment.userInterview.submitDecision(1, 1, decision("considered"), 7, false);
  await recruitment.userInterview.submitDecision(1, 2, decision("accepted"), 9, false);
  assert.deepEqual((await recruitment.userInterview.mine(9, { pending: true })), []);
  const [mine] = await recruitment.userInterview.mine(7, { pending: true });
  assert.deepEqual([mine.needs_final_decision, mine.needs_decision_reminder], [true, false]);
  // Three days before the end the reminder is on; after it, it is overdue.
  tables.RecruitmentUserInterview[0].consideration_due_date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  assert.equal((await recruitment.userInterview.mine(7))[0].needs_decision_reminder, true);
  tables.RecruitmentUserInterview[0].consideration_due_date = "2020-01-01";
  assert.equal((await recruitment.userInterview.mine(7))[0].is_consideration_overdue, true);
});

test("A request's department, division and position must fit together", async (t) => {
  const { tables } = mockStore(t);
  // Internal FAT Staff belongs to Internal FAT, not to Sales & Marketing.
  await assert.rejects(recruitment.request.create({ ...requestBody, id_position: 7 }, 5, false),
    (error) => error.statusCode === 400 && /Internal FAT Staff belongs to department 2, not 3/.test(error.message));
  await assert.rejects(recruitment.request.create({ ...requestBody, id_department: 4 }, 5, false),
    (error) => error.statusCode === 404 && /Department not found/.test(error.message));
  assert.equal(tables.RecruitmentRequest.length, 0);
});
