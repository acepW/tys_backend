# Recruitment: Meeting Room, Kelebihan/Kekurangan, Laporan Interview User, Interview Summary, dan Offering Letter (perubahan klien 2026-12-01)

Analisis permintaan klien 2026-12-01 terhadap sistem, beserta rancangan, tahapan, dan pertanyaan. **Status: rancangan disetujui 2026-12-01 (semua default, kecuali R6 dan R13 dijawab lain). Fase R-A s.d. R-F selesai di kode (2026-12-01); migrasi database belum dijalankan. Perubahan 2026-12-09 (R21, fase R-G): header Level Kandidat / Mandarin / Leadership pindah ke laporan Interview HR, selesai di kode. Perubahan 2026-12-09 (R22, fase R-H): Level di Offering, data Offering ikut mengubah data sebelumnya, dokumen diunggah saat kandidat menyetujui, selesai di kode. Perubahan 2026-12-09 (R23, fase R-I): Master Laporan Interview per posisi lewat template, selesai di kode.** Kelanjutan dari [recruitment-interview-requirement.md](recruitment-interview-requirement.md) (fase H-A s.d. H-E); panduan endpoint yang berlaku sekarang: [recruitment-frontend.md](recruitment-frontend.md).

Dokumen klien:

- Permintaan lisan: master meeting room untuk Interview HR dan User; kelebihan dan kekurangan (rich text) di hasil Interview HR dan User; Offering Letter tanpa approval dengan aksi offering status.
- Template Interview User (Laporan Interview User, 3 halaman): form laporan User yang **berbeda** dari Laporan Interview HR.
- MOCK UP ERP - Interview Summary: kolom list Interview Summary.
- MOCK UP ERP - Offering Letter: isian Offering Letter.

## 1. Master Meeting Room

Sekarang ruangan interview offline berupa teks bebas (`meeting_room`) di Interview HR dan di setiap interviewer Interview User (keputusan H12). Klien minta master ruangan yang dipilih di kedua form.

| Bagian | Rancangan (usulan) |
| --- | --- |
| Tabel | `meeting_rooms`: `name`, `location` (opsional), `capacity` (opsional), `description` (opsional), `is_active`. Generik (tidak khusus recruitment), jadi bisa dipakai modul lain nanti (R1) |
| Endpoint | `/api/meeting-rooms`: list (filter aktif, cari nama), detail, tambah, ubah, nonaktifkan. Nama unik di antara ruangan aktif |
| Interview HR dan interviewer User | Kolom baru `id_meeting_room`. Offline: wajib memilih ruangan aktif. `meeting_room` (teks) diisi salinan nama ruangan, supaya data lama dan nama saat dijadwalkan tetap terbaca (R2) |

## 2. Kelebihan dan Kekurangan

Setingkat dengan rekomendasi/keputusan, diisi dengan rich text.

| Form | Rancangan (usulan) |
| --- | --- |
| Hasil Interview HR (`PATCH /hr-interviews/result/:id`) | Kolom baru `strengths` (Kelebihan) dan `weaknesses` (Kekurangan), `TEXT('long')`, berisi HTML |
| Keputusan interviewer User (`.../decision`) | Kolom yang sama di `recruitment_user_interviewers`. Di template User, "Kekuatan utama" dan "Gap / risiko & rencana onboarding" memakai kolom ini (R5) |

## 3. Laporan Interview User

Sekarang Interview HR dan User memakai satu master item yang sama (keputusan H7). Template klien untuk User ternyata berbeda:

| Bagian template | Isi | Rancangan (usulan) |
| --- | --- | --- |
| Header | Nama Kandidat, Posisi yang dilamar, Level (Junior / Senior), Tanggal Interview, Interviewer, Persyaratan Mandarin (Wajib / Tidak wajib), Leadership (Wajib / Tidak wajib) | Nama, posisi, tanggal, interviewer sudah ada. **Baru** di Interview User: `candidate_level` (junior/senior), `mandarin_required`, `leadership_required` (R9). **Sejak 2026-12-09 diisi di laporan Interview HR (R21)** |
| A. Kompetensi Inti (semua posisi) | 7 item KS–BS: Penguasaan teknis jabatan; Pengalaman aplikatif & hasil; Analisis & problem solving; Akurasi & quality control; Perencanaan, prioritas & SLA; Komunikasi profesional & koordinasi; Ownership & judgment. + Bukti / catatan kompetensi inti | Item di master (tipe `user`), selalu wajib. Catatan: kolom tetap (R10) |
| B. Uji Bahasa Mandarin | 2 item KS–BS: Mandarin Speaking; Mandarin Reading. + Materi tes / konteks; Speaking Lulus / Tidak lulus; Reading Lulus / Tidak lulus | Item di master, wajib kalau Mandarin wajib (R8). Materi tes dan Lulus/Tidak lulus: kolom tetap |
| C. Leadership & Management (SPV ke atas) | 5 item KS–BS: Delegasi & Pengaturan Kapasitas; Coaching & Performance Management; Decision Making & Escalation; Pengendalian Tim & Proses; Konflik & Stakeholder Management. + Bukti kepemimpinan / jumlah anggota tim | Item di master, wajib kalau Leadership wajib (R8). Bukti kepemimpinan: kolom tetap |
| D. Studi Kasus / Practical Test | Judul kasus, Tugas kandidat, Penilaian (centang: Diagnosis masalah, Risiko, Akurasi solusi, Komunikasi, Prioritas), Hasil & bukti | Kolom tetap, opsional (R10) |
| E. Rekapitulasi & Keputusan | Pemeriksaan persyaratan wajib: Kompetensi teknis utama (Memenuhi / Perlu dipertimbangkan / Tidak memenuhi), Mandarin Speaking, Mandarin Reading, Leadership (Memenuhi / Tidak memenuhi, jika wajib); Kekuatan utama; Gap / risiko & rencana onboarding; Keputusan User (Direkomendasikan / Dipertimbangkan / Tidak direkomendasikan); Alasan keputusan; Tanggal pelaporan | Kolom tetap. Kekuatan/Gap = Kelebihan/Kekurangan (bagian 2). Keputusan memakai nilai yang ada (R11) |

Master: `recruitment_report_items` mendapat kolom `interview_type` (`hr` / `user`). 29 item yang ada menjadi `hr`; 14 item User (A, B, C) diisi lewat script. Nilai tetap disimpan dengan salinan nama per interview, seperti sekarang.

## 4. Interview Summary

List baru (mock up klien), satu baris per kandidat:

| Kolom klien | Sumber (usulan) |
| --- | --- |
| No | Urutan |
| Posisi | Kandidat (`job_title`, posisi) |
| Target Tanggal Hiring | Recruitment Request `hiring_deadline` |
| Hiring Status | Recruitment Request `hiring_status` (open / close) |
| Nama Kandidat | Kandidat |
| Summary Hasil Interview HR: Kelebihan, Kekurangan | Interview HR terakhir yang `completed` |
| Summary Hasil Interview User: Kelebihan, Kekurangan | Interview User terakhir: per interviewer (nama, kelebihan, kekurangan) (R19) |
| Lampiran: CV, Application Form | File kandidat (`files_cv`, `files_application_form`) |
| Lampiran: Laporan Interview HR | Id Interview HR terakhir, untuk membuka detail laporannya (bukan file) |
| Status Kandidat | Kandidat `hiring_status` |
| Status Offering | Offering terakhir `offering_status` |

## 5. Offering Letter

Dibandingkan dengan mock up klien:

| No | Isian klien | Sekarang | Rancangan (usulan) |
| --- | --- | --- | --- |
| Bagian 1 | Company, Departemen, Divisi, Level, Position (dari Recruitment Request) | Tidak ditampilkan | Read-only dari kandidat/request (sudah bisa lewat include, ditambah di detail) |
| Bagian 1 | PIC HR, PIC User | Tidak ada | Read-only: PIC HR = pewawancara Interview HR terakhir yang Direkomendasikan; PIC User = user yang menginterview kandidat (interviewer yang hadir di Interview User terakhir yang Diterima) (R13) |
| 1 | Name (otomatis) | `candidate_name` | Sama |
| 2–4 | Tempat Lahir, Tanggal Lahir, Alamat | Ada, diisi manual | Default dari kandidat (diisi sejak H-A), bisa diubah |
| 5–6 | Jabatan, Departemen (otomatis, bisa diedit) | Default dari kandidat | Sama |
| 7 | Tanggal Efektif Bekerja | Wajib | Sama |
| 8 | Gaji (otomatis dari hasil interview user) | Default dari `recommended_salary` Interview User (tidak diisi sejak H-D) | Default dari rekomendasi gaji interviewer (R14), bisa diubah |
| 9 | Benefit | Ada | Sama, diisi manual |
| - | Melalui Approval | Pakai approval `recruitment offering` | Klien: **tanpa approval**. Setelah dibuat, ada aksi mengisi **offering status** (R15) |

Offering status dan pengaruhnya:

| Offering status | Nilai sistem | Hiring status kandidat |
| --- | --- | --- |
| (kosong, baru dibuat) | `null` | Tetap `offering letter` |
| Ditolak oleh kandidat | `rejected by candidate` | `rejected by candidate` (no. 11) |
| Negosiasi | `negotiation` | `negotiation` (no. 12) |
| Diterima oleh kandidat | `accepted by candidate` | `work contract` (no. 13) |

Offering status juga tampil di Interview Summary dan di list Candidate Database (R20).

## Perbedaan dengan sistem sekarang

| Area | Sekarang | Perubahan |
| --- | --- | --- |
| Ruangan interview | Teks bebas | Pilih dari master `meeting_rooms` |
| Hasil Interview HR | Kehadiran, psikotes, nilai laporan, deskripsi, rekomendasi | + Kelebihan, Kekurangan (rich text) |
| Laporan Interview User | Sama dengan form HR (H7) | Master terpisah per tipe + bagian non-nilai template User |
| Keputusan interviewer User | Nilai laporan, deskripsi, keputusan | + header Mandarin/Leadership/Level, catatan per bagian, uji Mandarin, studi kasus, rekapitulasi, Kelebihan/Kekurangan, alasan, rekomendasi gaji |
| Interview Summary | Tidak ada | List baru |
| Offering Letter | Pakai approval; isian manual | Tanpa approval; default dari kandidat dan Interview User; aksi offering status → hiring status 11–13 |
| Syarat Contract | Offering `approve` | Offering `accepted by candidate` |

## Tahapan

| Fase | Isi | Status |
| --- | --- | --- |
| R-A | Master Meeting Room + dipakai di Interview HR dan interviewer User; migrasi | Selesai di kode (2026-12-01) |
| R-B | Kelebihan/Kekurangan (rich text) di Interview HR dan interviewer User | Selesai di kode (2026-12-01) |
| R-C | Master Laporan Interview per tipe + isi 14 item User + bagian non-nilai template User + validasi | Selesai di kode (2026-12-01) |
| R-D | Offering Letter tanpa approval, default dari kandidat/Interview User, aksi offering status → hiring status; Contract syarat offering diterima; migrasi | Selesai di kode (2026-12-01) |
| R-E | Interview Summary + offering status di Candidate Database | Selesai di kode (2026-12-01) |
| R-F | Dokumen frontend dan test (ikut per fase) | Selesai (2026-12-01): [recruitment-frontend.md](recruitment-frontend.md) bagian 3, 4, 5, 8, 9, 10; test di `tests/recruitment.test.js`, `tests/recruitmentReportItem.test.js`, `tests/meetingRoom.test.js` |
| R-G | (2026-12-09, R21) Header Level Kandidat / Mandarin / Leadership pindah ke laporan Interview HR; `candidate_level` bisa diubah dari Interview User dan ikut mengubah Interview HR; migrasi kolom | Selesai di kode (2026-12-09); migrasi belum dijalankan |
| R-H | (2026-12-09, R22) Offering: `id_level`; Jabatan/Departemen/Level/Gaji ikut mengubah kandidat dan rekomendasi gaji; dokumen diunggah dengan status Diterima oleh kandidat + endpoint perbaiki dokumen; migrasi kolom | Selesai di kode (2026-12-09); migrasi belum dijalankan |
| R-I | (2026-12-09, R23) Template Laporan Interview per posisi: tabel template + posisi, item milik template, form/nilai memakai template posisi kandidat (else default), duplikat template; migrasi | Selesai di kode (2026-12-09); migrasi belum dijalankan |

## Pertanyaan

Default dipakai kalau tidak dijawab lain.

| No | Pertanyaan | Default |
| --- | --- | --- |
| R1 | Master ruangan khusus recruitment atau generik? Field apa saja? | Generik `meeting_rooms`: nama (unik di antara yang aktif), lokasi, kapasitas, deskripsi (opsional), aktif. Tanpa company |
| R2 | Ruangan offline wajib dari master? Data lama? | Ya, offline wajib `id_meeting_room` aktif; teks bebas tidak diterima lagi. `meeting_room` tetap diisi salinan nama. Data lama (teks) tidak diubah |
| R3 | Cek bentrok ruangan (ruangan, tanggal, jam sama)? | Belum, karena interview hanya punya jam mulai tanpa durasi |
| R4 | Kelebihan/Kekurangan wajib? | Wajib saat kandidat hadir (bersama rekomendasi HR / keputusan interviewer); tidak diisi untuk No Show |
| R5 | "Kekuatan utama" dan "Gap / risiko & rencana onboarding" di template User sama dengan Kelebihan/Kekurangan? | Ya, satu kolom yang sama (`strengths`, `weaknesses`) |
| R6 | Rich text (HTML) disanitasi di backend? | ~~Ya: tambah library `sanitize-html`, hanya tag format dasar yang disimpan.~~ **Dijawab 2026-12-01: sanitasi di frontend saja.** Backend menyimpan HTML apa adanya; frontend wajib menyanitasi saat menampilkan |
| R7 | Master Laporan Interview dipisah per tipe? | Ya, kolom `interview_type` (`hr` / `user`) di `recruitment_report_items`; 29 item lama → `hr`; 14 item User diisi script. Menggantikan H7 |
| R8 | Kapan item B (Mandarin) dan C (Leadership) wajib dinilai? | B wajib kalau Persyaratan Mandarin Wajib, C wajib kalau Leadership Wajib, A selalu wajib. Master User memakai `required_when`: `always` / `mandarin` / `leadership` (pengganti `is_optional` untuk item User) |
| R9 | Siapa mengisi Level (Junior/Senior), Persyaratan Mandarin, dan Leadership? | ~~HR saat menjadwalkan Interview User (berlaku untuk semua interviewer), bisa diubah selama `scheduled`~~ **Diubah 2026-12-09, lihat R21** |
| R10 | Bagian non-nilai template User disimpan di mana dan mana yang wajib? | Kolom tetap di baris interviewer (bukan master). Wajib: rekap Kompetensi teknis utama, alasan keputusan; rekap Mandarin Speaking/Reading dan Speaking/Reading Lulus kalau Mandarin wajib; rekap Leadership kalau Leadership wajib. Opsional: catatan per bagian, materi tes, studi kasus. Tanggal pelaporan otomatis = saat keputusan diisi |
| R11 | Label keputusan User berubah (Direkomendasikan / Dipertimbangkan / Tidak direkomendasikan)? | Ya, label di frontend saja; nilai sistem tetap `accepted` / `considered` / `not accepted`, aturan H5 dan H6 tetap |
| R12 | Laporan Interview HR berubah? | Tidak, selain ruangan dan Kelebihan/Kekurangan |
| R13 | PIC HR dan PIC User di Offering | Read-only: PIC HR = pewawancara Interview HR terakhir yang Direkomendasikan; ~~PIC User = interviewer Interview User terakhir yang Diterima~~ **Dijawab 2026-12-01: PIC User = user yang menginterview kandidat**, yaitu semua interviewer yang hadir di Interview User terakhir yang hasilnya Diterima |
| R14 | "Gaji otomatis dari hasil interview user", padahal template User tidak punya isian gaji | Interviewer boleh mengisi `recommended_salary` (opsional) di keputusannya. Default gaji Offering = rekomendasi terakhir dari interviewer yang memilih Diterima. Gaji Offering tetap bisa diubah (mis. hasil negosiasi) |
| R15 | Offering tanpa approval: aturan aksi offering status | `PATCH /offerings/status/:id` dengan `offering_status` dan `note`. Dari kosong atau `negotiation` boleh ke nilai mana pun; `accepted by candidate` dan `rejected by candidate` final. Offering bisa diedit selama status kosong atau `negotiation`. Setiap perubahan tercatat di riwayat Offering dan kandidat |
| R16 | Pengaruh offering status ke hiring status | Ditolak → `rejected by candidate`; Negosiasi → `negotiation`; Diterima → `work contract` |
| R17 | Approval Offering lama | Flow `recruitment offering` dinonaktifkan, endpoint approve/reject Offering dihapus. Data lama: `approve` → `accepted by candidate`; `pending` → status kosong; `reject` dibiarkan sebagai data lama (kandidat boleh dibuat Offering baru). Contract mensyaratkan Offering `accepted by candidate` |
| R18 | Setelah kandidat menolak, boleh dibuat Offering baru? | Tidak; kandidat selesai di `rejected by candidate`. HR tetap bisa mengubah hiring status manual (H1) |
| R19 | Baris dan isi Interview Summary | Satu baris per kandidat aktif yang punya minimal satu Interview HR. Kelebihan/Kekurangan User per interviewer. Filter: Recruitment Request, posisi, hiring status kandidat, offering status, cari nama; dengan paging |
| R20 | Candidate Database menampilkan offering status? | Ya, dari Offering terakhir kandidat |
| R21 | (2026-12-09) Level Kandidat, Persyaratan Mandarin, dan Leadership pindah dari Interview User ke Interview HR? | **Dijawab 2026-12-09:** diisi HR saat mengisi laporan Interview HR (wajib kalau kandidat hadir, kosong kalau No Show). Interview User mengambilnya dari Interview HR terakhir yang Direkomendasikan. `candidate_level` bisa diubah saat membuat Interview User (dan selama `scheduled`), dan perubahan itu ikut mengubah `candidate_level` Interview HR. `candidate_level` (junior/senior) **terpisah** dari Level master `id_level` (request/kandidat), yang tidak terpengaruh; dokumentasi frontend membedakan keduanya. Default yang dipakai: Mandarin/Leadership read-only di Interview User (nilai yang dikirim diabaikan); untuk Interview HR lama yang belum punya header, HR mengisi ketiganya di Interview User seperti sebelumnya dan `candidate_level`-nya ikut disimpan ke Interview HR; tidak ada item penilaian Mandarin/Leadership di laporan HR |
| R22 | (2026-12-09) Offering: tambah Level (`id_level`); Jabatan, Departemen, Level, Gaji dari data sebelumnya dan bisa diubah, dan data sebelumnya ikut berubah; dokumen (Offering Letter bertanda tangan, KTP, NPWP) tidak diisi saat create, tapi saat kandidat menyetujui | **Dijawab 2026-12-09, semua default:** (1) Download Dokumen Offering Letter dibuat di frontend dari detail Offering; backend tidak membuat file. (2) Gaji yang diubah menulis balik ke sumber default-nya: interviewer Diterima terbaru yang mengisi `recommended_salary`, kalau tidak ada ke `recommended_salary` Interview User. Jabatan/Departemen/Level ke kandidat; Recruitment Request tidak berubah. (3) Saat `accepted by candidate` ketiga dokumen wajib, minimal 1 file masing-masing. (4) Dokumen bisa diperbaiki lewat `PATCH /offerings/documents/:id` selama Diterima dan Kontrak belum dibuat. (5) Offering lama yang dokumennya diunggah saat create dibiarkan. (6) Level belum ditambahkan ke Kontrak Kerja |
| R23 | (2026-12-09) Master Laporan Interview per posisi (template untuk setiap posisi)? | **Dijawab 2026-12-09: Opsi A, semua default.** Tabel `recruitment_report_templates` (`name`, `interview_type`, `description`, `is_default`, `is_active`); posisi di tabel penghubung `recruitment_report_template_positions`, diinput sebagai `id_positions` di body template (satu template bisa banyak posisi). (1) HR dan User sama-sama bisa per posisi. (2) Satu posisi maksimal satu template aktif per tipe. (3) Posisi tanpa template memakai template default tipe itu. (4) Template ditentukan saat laporan diisi. (5) Bagian non-nilai laporan User dan `required_when` tetap untuk semua posisi. (6) Endpoint `/report-items` tetap; tanpa `id_template` item masuk template default. Item lama dipindah ke template default "Umum – HR" / "Umum – User". Ditambah endpoint duplikat template |

## Implementasi fase R-A s.d. R-F

Dikerjakan 2026-12-01. Panduan endpoint: [recruitment-frontend.md](recruitment-frontend.md). Test: `tests/recruitment.test.js`, `tests/recruitmentReportItem.test.js`, `tests/meetingRoom.test.js`.

**R-A Meeting Room**

- Model `MeetingRoom` (`meeting_rooms`), service `src/services/meetingRoom.service.js`, endpoint `/api/meeting-rooms` (list, detail, tambah, ubah, nonaktifkan).
- `recruitment_hr_interviews.id_meeting_room` dan `recruitment_user_interviewers.id_meeting_room`; relasi `room`. Jadwal offline wajib ruangan aktif; nama disalin ke `meeting_room`. `meeting_room` dari body diabaikan (~~teks bebas, H12~~).

**R-B Kelebihan/Kekurangan**

- `strengths` dan `weaknesses` (`TEXT long`) di Interview HR dan interviewer User, wajib saat kandidat hadir, disimpan apa adanya (R6). Teks dianggap kosong kalau tidak ada isi setelah tag HTML dibuang.

**R-C Laporan Interview User**

- `recruitment_report_items.interview_type` (`hr` / `user`) dan `required_when` (`mandarin` / `leadership`). `buildScores` hanya memakai item tipe interview itu; item `required_when` wajib hanya kalau Interview User mewajibkan Mandarin/Leadership (salinan nilai mencatat `is_optional: true` kalau tidak wajib). Form `GET /report-items/form?interview_type=user` membawa `options` untuk bagian bukan nilai.
- `recruitment_user_interviews`: `candidate_level`, `mandarin_required`, `leadership_required` (~~wajib saat create~~ sejak 2026-12-09 diambil dari Interview HR, lihat R-G).
- `recruitment_user_interviewers`: catatan per bagian, uji Mandarin, studi kasus, rekapitulasi, `decision_reason`, `recommended_salary`, `report_date`. Divalidasi dengan keputusan pertama; saat keputusan Dipertimbangkan diubah, `decision_reason` dan `recommended_salary` boleh diperbarui.
- Keputusan H7 (satu master untuk HR dan User) digantikan R7.

**R-D Offering Letter**

- `recruitment_offerings.status` mendapat `issued` (default); `offering_status`, `offering_status_at`, `id_user_offering_status` baru. Target approval `recruitment offering` dihapus, route approve/reject Offering hilang.
- Default create: tempat/tanggal lahir dan alamat dari kandidat; gaji dari `recommended_salary` interviewer yang Diterima (terbaru), lalu `recommended_salary` Interview User lama.
- Detail Offering membawa `pic_hr` dan `pic_user` (R13) dan data kandidat lengkap (Bagian 1).
- `PATCH /offerings/status/:id` (R15, R16); edit hanya selama status kosong atau `negotiation`; satu Offering per kandidat (R18).
- Contract mensyaratkan Offering `accepted by candidate`.

**R-E Interview Summary**

- `GET /api/recruitment/interview-summary` (R19), dengan filter dan paging (paging dilakukan setelah filter `offering_status`, di memori).
- List/detail kandidat membawa `offering_status` dari Offering terakhir (R20).

**R-G Header laporan di Interview HR (2026-12-09, R21)**

- `recruitment_hr_interviews`: kolom baru `candidate_level` (junior/senior), `mandarin_required`, `leadership_required`. Diisi di `PATCH /hr-interviews/result/:id`, wajib kalau `attendance: attended`; No Show menyimpan `null`.
- Interview User (`resolveUserInterviewHeader`): `candidate_level` dari body kalau dikirim, kalau tidak dari Interview HR terakhir yang Direkomendasikan; `mandarin_required` / `leadership_required` disalin dari Interview HR dan nilai body diabaikan. Kalau Interview HR belum punya nilainya (data lama), nilai body dipakai dan wajib seperti R9.
- Kalau `candidate_level` Interview User berbeda dari Interview HR (saat create atau edit selama `scheduled`), Interview HR ikut diubah dan riwayatnya tercatat (`candidate level changed`). `id_level` kandidat dan Recruitment Request tidak disentuh.
- `buildUserReport` dan `buildScores` tidak berubah: tetap membaca kolom di Interview User.
- `GET /report-items/form?interview_type=hr` membawa `options: { candidate_levels }`.
- Migrasi: kolom baru ditambahkan di `scripts/sync-recruitment-offering.js` (`npm run db:sync-recruitment-offering`, aman dijalankan ulang).
- Test: `tests/recruitment.test.js` (hasil HR, jadwal User, Interview HR lama), `tests/recruitmentReportItem.test.js` (options form HR).

**R-H Offering: Level, data ke belakang, dokumen (2026-12-09, R22)**

- `recruitment_offerings.id_level` (relasi `level`), default `candidate.id_level`, divalidasi `check.id`.
- `syncOfferingBack` (afterSave create/edit): `job_title`, `id_department`, `id_level` yang dikirim dan berbeda → `recruitment_candidates` (riwayat kandidat `updated from offering`); `salary` yang dikirim dan berbeda → `recommended_salary` sumber default (`salarySource`, pengganti `recommendedSalary`), riwayat Interview User `salary changed`. Nilai kosong tidak ditulis balik. Recruitment Request tidak disentuh.
- `RecruitmentDocumentService` opsi baru `filesOnSave: false`: file tetap ikut di detail, tapi tidak disinkron saat create/edit Offering.
- `setStatus(..., documents)`: `accepted by candidate` wajib `files_offering_letter`, `files_ktp`, `files_npwp` (dicek setelah cek status). Status lain mengabaikan file.
- `PATCH /offerings/documents/:id` (`offering.updateDocuments`): saat Diterima dan belum ada Kontrak `pending`/`approve`; hanya kategori yang dikirim, tidak boleh kosong; riwayat `documents updated`.
- Migrasi: `id_level` ditambahkan di `scripts/sync-recruitment-offering.js`.
- Test: `tests/recruitment.test.js` (data ke belakang, alur dokumen).

**R-I Template Laporan Interview per posisi (2026-12-09, R23)**

- Model `RecruitmentReportTemplate` (`recruitment_report_templates`) dan `RecruitmentReportTemplatePosition` (`recruitment_report_template_positions`, baris yang dilepas dinonaktifkan); `recruitment_report_items.id_template`.
- `src/services/humanResource/recruitment/reportTemplate.service.js`: list, detail (posisi + item), tambah, ubah (`id_positions` mengganti), duplikat (salin item aktif), nonaktifkan; `resolve(type, idPosition)` = template aktif posisi, else default (409 kalau tidak ada default). Aturan: nama unik per tipe, posisi aktif dan hanya satu template aktif per tipe, satu default aktif per tipe tanpa posisi (default baru mencabut yang lama; default tidak bisa dinonaktifkan langsung).
- `reportItem.service`: item wajib punya template (tanpa `id_template` → default `interview_type`), tipe mengikuti template, nama unik per template, `sort_order` default per template. `form(type, { idTemplate, idPosition, idCandidate })` membawa `template`. `buildScores` memakai template posisi kandidat (`candidatePosition` di Interview HR dan keputusan User).
- Endpoint `/api/recruitment/report-templates` (GET list/detail, POST, POST `/:id/duplicate`, PUT, DELETE); `GET /report-items?id_template=`; `GET /report-items/form?id_template=&id_position=&id_recruitment_candidate=`.
- Migrasi: `scripts/sync-recruitment-report-templates.js` (`npm run db:sync-recruitment-report-templates`), setelah `db:sync-recruitment-offering`.
- Test: `tests/recruitmentReportItem.test.js` (template, resolve, default, duplikat), `tests/recruitment.test.js` (laporan HR memakai template posisi).

**Deploy — belum dijalankan**

1. `npm run db:sync-recruitment-offering` (DB1 dan DB2): tabel `meeting_rooms`, kolom baru Interview HR / Interview User / interviewer / master laporan / Offering, ENUM `status` Offering mendapat `issued`, isi 14 item User, pindahkan Offering lama (R17), nonaktifkan flow `recruitment offering`. **Wajib sebelum kode ini jalan**, karena model membaca kolom baru. Aman dijalankan ulang.
2. Isi master ruangan lewat `POST /api/meeting-rooms` sebelum menjadwalkan interview offline.
