# Panduan Frontend: Leave Request (Perizinan)

Leave request dipakai karyawan untuk mengajukan izin (misalnya sakit atau keperluan pribadi). Request harus disetujui berurutan oleh atasan, HR, SPV HR, Manager HR, lalu Direktur. Semua endpoint berawalan `/api/leave-requests` dan memakai cookie login yang sama seperti endpoint lain.

Sejak 2026-12-07 jenis izin diambil dari master **leave type** (`/api/leave-types`, bagian 0), menggantikan konstanta `LEAVE_TYPES` di frontend. Daftar perubahan yang perlu dilakukan di frontend ada di bagian [Perubahan 2026-12-07 untuk frontend](#perubahan-2026-12-07-untuk-frontend). Progres dan keputusan ada di [attendance.md](attendance.md) (Tahap 5).

## Perubahan 2026-12-07 untuk frontend

| No | Perubahan | Bagian |
| -- | --------- | ------ |
| 1 | Ganti konstanta `LEAVE_TYPES` dengan `GET /api/leave-types?is_active=true`. Id 1–15 sama dengan konstanta lama. Field: `name` (dulu `label`), `fixed_months`/`fixed_days` (dulu `fixed.months`/`fixed.days`), `count_holidays` (dulu `countHolidays`), `is_paid` (baru) | 0 |
| 2 | Kirim `id_leave_type` saat create/edit. `type` tidak perlu dikirim lagi; backend mengisinya dari nama master | 1 |
| 3 | `start_time` dan `end_time` **wajib**. Hapus opsi mengosongkan jam | 1, 4 |
| 4 | Izin beberapa hari: `end_time` boleh lebih awal dari `start_time` (jam selesai ada di hari terakhir). Sebelumnya backend menolak dengan 400 | 1 |
| 5 | Jenis fixed: `end_date` dan `duration` dihitung backend. Nilai yang dikirim diabaikan, jadi tampilkan nilai dari response | 1 |
| 6 | `total_hours` dihitung backend dari jam kerja di work schedule (bukan 09:00–17:00 tetap). Untuk menampilkan perkiraan di form, ambil jam kerja dari `GET /api/work-schedules/current?date=`. Jam di luar jam kerja tidak dihitung: jam mulai sebelum jam masuk dianggap jam masuk, jam selesai setelah jam pulang dianggap jam pulang (misalnya 08:00–17:00 dengan jadwal 09:00–17:00 = 8 jam). Kirim `total_hours` hanya kalau user mengubahnya | 1 |
| 7 | Verify SKD: kirim `id_hr_decision_leave_type` (pilihan dari master, semua jenis aktif), bukan `hr_decision_type` | 5c |
| 8 | Halaman master jenis izin untuk HR (list, tambah, ubah, nonaktifkan) | 0 |

Selama frontend belum pindah, backend masih menerima `type` (create/edit) dan `hr_decision_type` (verify) **asalkan teksnya sama dengan nama di master** (huruf besar/kecil tidak berpengaruh). Ini hanya untuk masa transisi.

## 0. Master jenis izin (leave type)

| Aksi | Method & endpoint | Keterangan |
| ---- | ----------------- | ---------- |
| List | `GET /api/leave-types` | Filter: `is_active` (`true`/`false`), `search` (nama). Urut berdasarkan `id` |
| Detail | `GET /api/leave-types/:id` | |
| Tambah | `POST /api/leave-types` | |
| Ubah | `PUT /api/leave-types/:id` | Kirim hanya field yang diubah. `is_active: true` untuk mengaktifkan lagi |
| Nonaktifkan | `DELETE /api/leave-types/:id` | Tidak menghapus data. Jenis nonaktif tidak bisa dipilih di request baru; request lama tetap memakainya |

```json
{
  "name": "Marriage Leave",
  "fixed_months": null,
  "fixed_days": 3,
  "count_holidays": false,
  "is_paid": true,
  "is_active": true
}
```

| Field | Wajib | Keterangan |
| ----- | ----- | ---------- |
| `name` | Ya | Maks. 100 karakter, unik. Disalin ke `type` pada leave request |
| `fixed_months`, `fixed_days` | Tidak | Durasi tetap (bulan + hari). Keduanya kosong/`null`/`0` = **tidak fixed**: tanggal selesai dan durasi diisi user |
| `count_holidays` | Tidak (default `false`) | `true`: hari libur dan Sabtu/Minggu di dalam izin ikut dihitung sebagai hari izin (hari kalender). `false`: dilewati (hari kerja, dari kalender libur HR). Wajib `true` kalau ada `fixed_months` |
| `is_paid` | Tidak (default `true`) | `false` untuk izin tidak dibayar (Unpaid Leave), dipakai payroll |
| `is_active` | Tidak (default `true`) | |

Mengubah jenis izin tidak mengubah request yang sudah dibuat. Isi awal (dari script migrasi):

| id | Nama | Fixed | `count_holidays` | `is_paid` |
| -- | ---- | ----- | ---------------- | --------- |
| 1 | Unpaid Leave | – | false | false |
| 2 | Sick Leave | – | false | true |
| 3 | Annual Leave | – | false | true |
| 4 | Maternity Leave (Wife) | 3 bulan | true | true |
| 5 | Marriage Leave | 3 hari | false | true |
| 6 | Child's Circumcision Leave | 2 hari | false | true |
| 7 | Child's Baptism Leave | 2 hari | false | true |
| 8 | Paternity Leave (Husband) | 2 hari | false | true |
| 9 | Spouse's Miscarriage Leave (Husband) | 2 hari | false | true |
| 10 | Bereavement Leave (Co-habiting Family Member) | 1 hari | false | true |
| 11 | Bereavement Leave (Immediate Family Member) | 2 hari | false | true |
| 12 | Miscarriage Leave (Wife) | 1 bulan 15 hari | true | true |
| 13 | Hajj Pilgrimage Leave | – | true | true |
| 14 | Holy Land Leave | 15 hari | true | true |
| 15 | Umrah Pilgrimage Leave | 9 hari | true | true |

Error: `name is required`, `name must not exceed 100 characters`, `fixed_months must be a whole number from 0 to 1000` (juga `fixed_days`), `<field> must be true or false`, `count_holidays must be true when fixed_months is set` (400); `Leave type name already exists` (409); `Leave type not found` (404).

## Konsep singkat

### Alur status

```
request supervisor → request hr → request spv hr → request manager hr → request director → approved
```

Khusus request yang dibuat dengan `sick_letter_status` = `referral letter` (surat rujukan):

```
... → request director → request doctor letter → request verification hr → approved
```

| Status               | Arti                                  | Tombol yang tampil                        |
| -------------------- | ------------------------------------- | ----------------------------------------- |
| `request supervisor` | Menunggu atasan                       | Edit (pembuat), Approve / Reject (Atasan) |
| `request hr`         | Menunggu HR                           | Approve / Reject (HR)                     |
| `request spv hr`     | Menunggu SPV HR                       | Approve / Reject (SPV HR)                 |
| `request manager hr` | Menunggu Manager HR                   | Approve / Reject (Manager HR)             |
| `request director`   | Menunggu Direktur                     | Approve / Reject (Direktur)               |
| `request doctor letter` | Surat rujukan: dikembalikan ke pembuat untuk upload surat keterangan dokter (SKD) | Upload SKD (pembuat) |
| `request verification hr` | SKD sudah di-upload pembuat, menunggu Admin/SPV HR memverifikasi | Verify (Admin/SPV HR) |
| `approved`           | Disetujui semua tahap                 | Tidak ada                                 |
| `rejected supervisor`, `rejected hr`, `rejected spv hr`, `rejected manager hr`, `rejected director` | Ditolak di tahap tersebut | Tidak ada |

`approved` dan semua `rejected ...` adalah status akhir. Reject di tahap mana pun langsung menghentikan request. Step `request doctor letter` dan `request verification hr` tidak punya reject.

### Surat sakit (`sick_letter_status`)

`sick_letter_status` dipilih **saat membuat request** (bisa diubah saat edit) dan **tidak wajib**, karena leave request tidak hanya untuk izin sakit. Nilainya:

| Nilai             | Label di form              | Alur setelah Direktur approve |
| ----------------- | -------------------------- | ----------------------------- |
| `doctor letter`   | Surat Keterangan Dokter    | Langsung `approved` (sama seperti alur biasa) |
| `referral letter` | Surat Rujukan              | `request doctor letter`: pembuat upload SKD (bagian 5b) → `request verification hr`: Admin/SPV HR hanya memverifikasi (bagian 5c) → `approved` |
| kosong (`null`)   | —                          | Langsung `approved` |

- HR **tidak lagi** memilih `sick_letter_status` saat approve. Kalau field ini dikirim ke endpoint approve, nilainya diabaikan.
- Upload SKD dipindah dari Admin/SPV HR ke **pembuat request**. Admin/SPV HR hanya memverifikasi, tanpa upload.
- `sick_letter_status` ada di response list/detail dan tidak berubah setelah verify.

> **Penting:** fitur ini **belum terhubung ke approval flow**, jadi response belum membawa `is_can_approve_reject` / `action_label`. Backend hanya mengecek urutan status, bukan siapa yang menekan tombol. **Frontend yang perlu menampilkan tombol Approve/Reject hanya ke role yang sesuai** dengan status saat ini (lihat tabel di atas).

### Verification progress

`verification_progress` adalah riwayat aksi untuk ditampilkan sebagai timeline. Isinya **aksi yang dilakukan**, bukan status berikutnya:

| `status` di progress  | Kapan                       |
| --------------------- | --------------------------- |
| `created`             | Request dibuat              |
| `edited`              | Request diedit pembuat      |
| `approved supervisor` / `approved hr` / `approved spv hr` / `approved manager hr` / `approved director` | Tahap tersebut approve |
| `rejected supervisor` / `rejected hr` / `rejected spv hr` / `rejected manager hr` / `rejected director` | Tahap tersebut reject (alasan ada di `note`) |
| `doctor letter submitted` | Pembuat meng-upload SKD (surat rujukan) |
| `verified hr`         | Admin/SPV HR memverifikasi SKD |

## Endpoint

| Aksi              | Method & endpoint                                  | Keterangan                                        |
| ----------------- | -------------------------------------------------- | ------------------------------------------------- |
| List              | `GET /api/leave-requests`                          | Filter: `id_employee`, `id_department`, `id_leave_type` (sejak 2026-12-07), `status`, `type`, `search` (cari di `reason`), `page`, `limit` |
| Detail            | `GET /api/leave-requests/:id`                      |                                                   |
| Buat              | `POST /api/leave-requests`                         |                                                   |
| Edit              | `PUT /api/leave-requests/:id`                      | Hanya pembuat, hanya saat `request supervisor`    |
| Approve / Reject  | `PATCH /api/leave-requests/{tahap}/approve/:id`, `PATCH /api/leave-requests/{tahap}/reject/:id` | `{tahap}` lihat tabel di bawah |
| Upload SKD        | `PATCH /api/leave-requests/doctor-letter/submit/:id` | Hanya pembuat, hanya saat `request doctor letter`, lihat bagian 5b |
| Verify SKD        | `PATCH /api/leave-requests/verification-hr/verify/:id` | Hanya saat `request verification hr`, lihat bagian 5c |

| Status saat ini      | `{tahap}` di URL |
| -------------------- | ---------------- |
| `request supervisor` | `supervisor`     |
| `request hr`         | `hr`             |
| `request spv hr`     | `spv-hr`         |
| `request manager hr` | `manager-hr`     |
| `request director`   | `director`       |

Contoh: request berstatus `request spv hr` di-approve lewat `PATCH /api/leave-requests/spv-hr/approve/12`.

## 1. Form buat request

`POST /api/leave-requests`

```json
{
  "id_employee": 3,
  "id_leave_type": 2,
  "start_date": "2026-10-14",
  "end_date": "2026-10-16",
  "start_time": "08:00",
  "end_time": "17:00",
  "reason": "Demam tinggi, disarankan istirahat oleh dokter",
  "health_facility_name": "Klinik Sehat Sentosa",
  "clinic_phone": "021-5551234",
  "clinic_address": "Jl. Merdeka No. 10, Jakarta",
  "doctor_name": "dr. Andi Wijaya",
  "sick_letter_status": "doctor letter",
  "files_attachment": [
    {
      "original_name": "surat-dokter.pdf",
      "stored_name": "1760400000000-surat-dokter.pdf",
      "url": "/uploads/leave/1760400000000-surat-dokter.pdf",
      "mime_type": "application/pdf",
      "size": 204800
    }
  ]
}
```

| Field                  | Wajib | Label di form              | Keterangan                                                    |
| ---------------------- | ----- | -------------------------- | ------------------------------------------------------------- |
| `id_employee`          | Ya    | Karyawan                   | ID dari `/api/employees`                                      |
| `id_leave_type`        | Ya    | Jenis Izin                 | ID dari `GET /api/leave-types` (jenis aktif). Sejak 2026-12-07 |
| ~~`type`~~             | –     | –                          | **Deprecated sejak 2026-12-07.** Dulu teks bebas wajib (misalnya `Sick`). Sekarang diisi backend dari nama master; nilai kiriman diabaikan. Masa transisi: kalau `id_leave_type` tidak dikirim, `type` yang sama dengan nama master masih diterima |
| `start_date`           | Ya    | Tanggal Mulai              | Format `YYYY-MM-DD`                                           |
| `end_date`             | Ya, kecuali jenis fixed | Tanggal Selesai | Format `YYYY-MM-DD`, tidak boleh sebelum `start_date`. **Jenis fixed:** dihitung backend dari `start_date` dan durasi master; nilai kiriman diabaikan |
| `duration`             | Tidak | Durasi (hari)              | Angka > 0, boleh desimal (`0.5`). **Jenis fixed:** dihitung backend, nilai kiriman diabaikan. **Tidak fixed:** jika kosong, dihitung dari tanggal (inklusif); hari libur dilewati kalau `count_holidays` jenisnya `false` (sebelum 2026-12-07 selalu hari kalender) |
| `start_time`           | **Ya** (sejak 2026-12-07) | Jam Mulai (hari pertama) | Format `HH:mm`. Jam mulai di **hari pertama** |
| `end_time`             | **Ya** (sejak 2026-12-07) | Jam Selesai (hari terakhir) | Format `HH:mm`. Jam selesai di **hari terakhir**. Harus setelah `start_time` **hanya untuk izin satu hari** (sebelum 2026-12-07 selalu dicek, sehingga izin seperti Senin 13:00 s/d Rabu 12:00 ditolak) |
| `total_hours`          | Tidak | Total Jam                  | Angka > 0. Jika kosong, **dihitung backend** (sejak 2026-12-07; dulu hanya disimpan apa adanya). Kirim hanya kalau user mengubahnya |
| `reason`               | Ya    | Alasan                     |                                                               |
| `health_facility_name` | Tidak | Nama Fasilitas Kesehatan   | Maks. 255 karakter                                            |
| `clinic_phone`         | Tidak | No. Telp Klinik            | **String**, maks. 50 karakter (jangan kirim sebagai angka)    |
| `clinic_address`       | Tidak | Alamat Klinik              |                                                               |
| `doctor_name`          | Tidak | Nama Dokter                | Maks. 255 karakter                                            |
| `sick_letter_status`   | Tidak | Surat Sakit                | `doctor letter` (Surat Keterangan Dokter) atau `referral letter` (Surat Rujukan). Kosongkan / `null` untuk izin selain sakit. Lihat "Surat sakit" di atas |
| `files_attachment`     | Tidak | Lampiran (surat dokter, dll.) | Bisa lebih dari satu file. Upload dulu lewat `/api/uploads/...`, lalu kirim metadata hasil upload |

Tips form:

- Data klinik dan dokter biasanya hanya relevan untuk izin sakit. Frontend boleh menyembunyikan field tersebut untuk jenis izin lain. Backend tidak mewajibkannya.
- Hitung dan tampilkan durasi otomatis saat tanggal dipilih. Kirim `duration` hanya jika user mengubahnya, misalnya setengah hari (jenis tidak fixed).
- ~~Jam bersifat opsional, misalnya untuk izin beberapa jam. Frontend menghitung total jam dan mengirimnya di `total_hours`; backend tidak menghitungnya.~~ **Diganti 2026-12-07:** jam wajib, dan backend menghitung `total_hours`.

Cara backend menghitung (sama dengan form, tetapi memakai jam kerja dari work schedule yang berlaku di tiap tanggal; tanpa jadwal dipakai 09:00–17:00):

- **Tanggal selesai jenis fixed:** ada bulan → `start_date + bulan + hari − 1` (hari kalender, contoh 1 Jan + 1 bulan 15 hari = 15 Feb). Hanya hari dan `count_holidays: false` → hari ke-N yang bukan hari libur (Marriage Leave 3 hari mulai Kamis → Kamis, Jumat, Senin). Hanya hari dan `count_holidays: true` → hari kalender.
- **Total jam:** satu hari = `end_time − start_time`. Lebih dari satu hari = (jam pulang − `start_time`) di hari pertama + jam kerja penuh di hari tengah + (`end_time` − jam masuk) di hari terakhir. Hari libur tidak diberi jam, juga untuk jenis yang `count_holidays: true`. Contoh jadwal 08:00–17:00, Rabu 13:00 s/d Jumat 12:00 = 4 + 9 + 4 = 17 jam.

Response sukses (`201`) berisi detail request seperti di bagian 2.

## 2. List dan detail

`GET /api/leave-requests?status=request%20hr&page=1&limit=10`

```json
{
  "success": true,
  "code": 200,
  "message": "Leave requests retrieved successfully",
  "pagination": { "total_data": 1, "total_page": 1, "current_page": 1, "per_page": 10 },
  "data": [
    {
      "id": 12,
      "id_employee": 3,
      "id_department": 4,
      "id_user_request": 5,
      "id_leave_type": 2,
      "type": "Sick Leave",
      "start_date": "2026-10-14",
      "end_date": "2026-10-16",
      "duration": "3.0",
      "start_time": "08:00:00",
      "end_time": "17:00:00",
      "total_hours": "27.00",
      "reason": "Demam tinggi, disarankan istirahat oleh dokter",
      "health_facility_name": "Klinik Sehat Sentosa",
      "clinic_phone": "021-5551234",
      "clinic_address": "Jl. Merdeka No. 10, Jakarta",
      "doctor_name": "dr. Andi Wijaya",
      "sick_letter_status": "doctor letter",
      "id_hr_decision_leave_type": null,
      "hr_decision_type": null,
      "status": "request hr",
      "is_active": true,
      "createdAt": "2026-10-14T02:00:00.000Z",
      "updatedAt": "2026-10-14T03:00:00.000Z",
      "employee": { "id": 3, "employee_code": "EMP-003", "full_name": "Budi Santoso" },
      "leave_type": { "id": 2, "name": "Sick Leave", "fixed_months": null, "fixed_days": null, "count_holidays": false, "is_paid": true, "is_active": true },
      "hr_decision_leave_type": null,
      "department": { "id": 4, "department_name": "Operations" },
      "user_request": { "id": 5, "name": "Budi", "email": "budi@example.com" },
      "files_attachment": [
        {
          "id": 41,
          "original_name": "surat-dokter.pdf",
          "url": "/uploads/leave/1760400000000-surat-dokter.pdf",
          "mime_type": "application/pdf",
          "size": 204800
        }
      ],
      "verification_progress": [
        { "status": "created", "note": "Leave request created", "createdAt": "2026-10-14T02:00:00.000Z", "user": { "id": 5, "name": "Budi" } },
        { "status": "approved supervisor", "note": null, "createdAt": "2026-10-14T03:00:00.000Z", "user": { "id": 7, "name": "Sari" } }
      ]
    }
  ]
}
```

Tanpa `page` dan `limit`, `data` berisi semua request tanpa `pagination`.

Catatan field:

- `duration` dikirim sebagai string desimal (`"3.0"`). Ubah ke angka sebelum ditampilkan.
- `start_date` dan `end_date` berformat `YYYY-MM-DD` tanpa jam.
- `hr_decision_type` terisi saat HR verify (alur surat rujukan); selain itu `null`. Sejak 2026-12-07 nilainya bisa nama jenis apa pun dari master, dan `id_hr_decision_leave_type` / `hr_decision_leave_type` ikut terisi.
- `leave_type` berisi jenis izin dari master (sejak 2026-12-07). Request lama yang `type`-nya tidak cocok dengan nama master punya `id_leave_type` dan `leave_type` `null`; tampilkan `type`.
- `start_time` dan `end_time` dikembalikan dengan detik (`"08:00:00"`); `total_hours` berupa string desimal (`"27.00"`). Ketiganya `null` hanya pada request lama yang dibuat tanpa jam (sebelum 2026-12-07).
- Isi objek `department` mengikuti tabel department. Contoh di atas hanya ilustrasi.

## 3. Aturan tombol

| Kondisi                                                                  | Tampilkan                         |
| ------------------------------------------------------------------------ | --------------------------------- |
| `status === "request supervisor"` dan user login = pembuat (`id_user_request`) | Tombol **Edit**             |
| `status` diawali `request ` (selain `request doctor letter` dan `request verification hr`) dan role user sesuai tahap (lihat tabel Konsep singkat) | Tombol **Approve** dan **Reject** |
| `status === "request doctor letter"` dan user login = pembuat (`id_user_request`) | Tombol **Upload SKD** |
| `status === "request verification hr"` dan role Admin/SPV HR | Tombol **Verify** (tanpa upload; tampilkan `files_attachment` untuk dicek) |
| `status === "approved"` atau diawali `rejected `                         | Tanpa tombol                      |

Untuk badge "Menunggu ...", ambil nama tahap dari status, misalnya `request spv hr` → "Menunggu SPV HR".

## 4. Edit request

`PUT /api/leave-requests/:id`

Kirim **hanya field yang diubah**. Field yang tidak dikirim tetap seperti semula.

```json
{
  "end_date": "2026-10-17",
  "reason": "Demam belum turun, istirahat diperpanjang 1 hari",
  "files_attachment": [
    { "id": 41 },
    {
      "original_name": "surat-dokter-perpanjangan.pdf",
      "stored_name": "1760500000000-surat-dokter-perpanjangan.pdf",
      "url": "/uploads/leave/1760500000000-surat-dokter-perpanjangan.pdf",
      "mime_type": "application/pdf",
      "size": 180000
    }
  ]
}
```

- Jika `start_date` atau `end_date` diubah tanpa mengirim `duration`, durasi dihitung ulang otomatis (contoh di atas menjadi 4). Durasi manual (misalnya `0.5`) tetap dipakai selama tanggal dan jenis tidak berubah.
- Jenis izin bisa diganti dengan mengirim `id_leave_type`. Untuk jenis fixed, `end_date` dan `duration` dihitung ulang dari `start_date`.
- ~~`total_hours` tidak dihitung ulang saat jam atau tanggal diubah. Kirim `total_hours` baru bersama perubahan jam/tanggal. Kirim `start_time: null` dan `end_time: null` (keduanya) untuk menghapus jam.~~ **Diganti 2026-12-07:** `total_hours` dihitung ulang saat jenis, tanggal, atau jam berubah, kecuali `total_hours` ikut dikirim. Jam tidak bisa dihapus (`start_time and end_time are required`). Request lama tanpa jam perlu diisi jamnya kalau tanggal/jam/durasinya diedit.
- `files_attachment`: jika array dikirim, isinya **menggantikan** daftar lama. Sertakan `{ "id": ... }` untuk file lama yang ingin dipertahankan; file lama yang tidak disertakan akan dihapus. Jika `files_attachment` tidak dikirim, file tidak berubah.
- `status` dan `id_user_request` tidak bisa diubah lewat endpoint ini.

## 5. Approve dan reject

Approve (`note` opsional):

```http
PATCH /api/leave-requests/supervisor/approve/12
```

```json
{ "note": "Disetujui" }
```

Reject (`note` **wajib**, tampilkan modal input alasan):

```http
PATCH /api/leave-requests/hr/reject/12
```

```json
{ "note": "Surat dokter tidak terbaca, mohon ajukan ulang" }
```

Keduanya mengembalikan detail request terbaru. Request yang ditolak tidak bisa diedit atau dibuka lagi; karyawan perlu membuat request baru.

## 5b. Upload SKD (pembuat request, surat rujukan)

Setelah Direktur approve request dengan `sick_letter_status` = `referral letter`, status menjadi `request doctor letter` dan request kembali ke pembuatnya.

```http
PATCH /api/leave-requests/doctor-letter/submit/12
```

```json
{
  "note": "SKD dari rumah sakit (opsional)",
  "files_attachment": [
    {
      "original_name": "skd-budi.pdf",
      "stored_name": "1760600000000-skd-budi.pdf",
      "url": "/uploads/leave/1760600000000-skd-budi.pdf",
      "mime_type": "application/pdf",
      "size": 150000
    }
  ]
}
```

- Hanya pembuat request (`id_user_request`) yang bisa upload.
- `files_attachment` wajib berisi minimal satu file baru (SKD). Upload dulu lewat endpoint upload, lalu kirim hasilnya.
- File **ditambahkan** ke `files_attachment` yang sudah ada; lampiran sebelumnya tidak dihapus. Jadi kirim file baru saja, tidak perlu menyertakan `id` file lama.
- Status menjadi `request verification hr`.

## 5c. Verify SKD (Admin/SPV HR)

```http
PATCH /api/leave-requests/verification-hr/verify/12
```

```json
{ "id_hr_decision_leave_type": 1, "note": "SKD valid (opsional)" }
```

| Field              | Wajib | Label di form    | Keterangan                                                   |
| ------------------ | ----- | ---------------- | ------------------------------------------------------------ |
| `id_hr_decision_leave_type` | Ya (sejak 2026-12-07) | HR Decision Type | ID jenis izin aktif dari `GET /api/leave-types`. Semua jenis boleh dipilih |
| ~~`hr_decision_type`~~ | – | – | **Deprecated sejak 2026-12-07.** Dulu wajib, hanya `Sick Leave`, `Unpaid Leave`, atau `Annual Leave`. Masa transisi: kalau `id_hr_decision_leave_type` tidak dikirim, nama yang sama dengan master masih diterima |
| `note`             | Tidak | Catatan          |                                                              |

- HR menentukan jenis izin yang sebenarnya di `id_hr_decision_leave_type`, karena bisa berbeda dari yang diajukan. Backend mengisi `hr_decision_type` dengan namanya. `type` / `id_leave_type` (jenis yang diajukan) **tidak diubah**. Tampilkan keduanya di detail.
- Hanya verifikasi, **tidak ada upload**. `files_attachment` yang dikirim ke endpoint ini diabaikan.
- Status menjadi `approved`.

## 6. Pesan error yang perlu ditangani

| HTTP | Pesan                                                         | Kapan                                                   |
| ---- | ------------------------------------------------------------- | ------------------------------------------------------- |
| 400  | `id_employee must be a positive integer`, `reason is required` | Validasi form             |
| 400  | ~~`type is required`~~                                        | **Dihapus 2026-12-07**, diganti `id_leave_type is required` |
| 400  | `id_leave_type is required`, `id_leave_type must be a positive integer` | Jenis izin tidak dikirim / salah format (sejak 2026-12-07) |
| 400  | `Leave type <id> not found`, `Leave type "<nama>" not found; send id_leave_type`, `Leave type "<nama>" is inactive` | Jenis izin tidak ada atau nonaktif (sejak 2026-12-07) |
| 400  | `start_date is required`, `end_date is required`              | Tanggal kosong (`end_date` tidak wajib untuk jenis fixed) |
| 400  | `The selected dates contain no countable days (all are holidays/weekends in the calendar)` | Semua tanggal adalah hari libur dan jenisnya tidak menghitung libur |
| 400  | `start_time and end_time are required`                        | Jam kosong (sejak 2026-12-07)                           |
| 400  | `start_date must use YYYY-MM-DD format`, `end_date must use YYYY-MM-DD format` | Format tanggal salah         |
| 400  | `end_date must not be before start_date`                      | Tanggal selesai sebelum tanggal mulai                   |
| 400  | `duration must be a positive number`                          | Durasi 0, negatif, atau bukan angka                     |
| 400  | `start_time must use HH:mm format`, `end_time must use HH:mm format` | Format jam salah                                 |
| 400  | ~~`start_time and end_time must be sent together`~~           | **Dihapus 2026-12-07**, diganti `start_time and end_time are required` |
| 400  | `end_time must be after start_time`                           | Izin **satu hari** dengan jam terbalik. Sejak 2026-12-07 tidak dicek untuk izin beberapa hari |
| 400  | `total_hours must be a positive number`                       | Total jam 0, negatif, atau bukan angka                  |
| 400  | `type must not exceed 100 characters`, `<field> must not exceed <n> characters`, `<field> must be a string` | Field teks tidak valid |
| 400  | `files_attachment must be an array`                           | `files_attachment` bukan array                          |
| 400  | `Employee <id> not found`                                     | `id_employee` tidak ada                                 |
| 400  | `note is required for rejection`                              | Reject tanpa note                                       |
| 400  | ~~`hr_decision_type must be one of: Sick Leave, Unpaid Leave, Annual Leave`~~ | **Dihapus 2026-12-07**, diganti pesan di bawah |
| 400  | `id_hr_decision_leave_type is required`, `Leave type <id> not found`, `Leave type "<nama>" is inactive` | Verify tanpa / dengan HR Decision Type yang salah (sejak 2026-12-07) |
| 400  | `sick_letter_status must be one of: doctor letter, referral letter` | Nilai `sick_letter_status` tidak valid saat create/edit |
| 400  | `files_attachment must contain the doctor's letter (SKD)`, `files_attachment[i] must have original_name, stored_name and url` | Upload SKD tanpa file |
| 403  | `Only the creator can edit this leave request`                | Edit oleh user selain pembuat                           |
| 403  | `Only the creator can submit the doctor's letter`             | Upload SKD oleh user selain pembuat                     |
| 404  | `Leave request not found`                                     | ID tidak ada                                            |
| 409  | `Only leave requests awaiting the supervisor can be edited`   | Edit setelah atasan memproses                           |
| 409  | `Action is not allowed from status "<status>"`                | Approve/reject di tahap yang salah, atau request sudah selesai |

Pesan error ada di field `message` pada response.

## Migrasi database

Sejak 2026-12-07, jalankan juga `npm run db:sync-leave-types` (aman dijalankan ulang, di DB1 dan DB2): membuat tabel `leave_types` dengan 15 jenis awal, menambah `id_leave_type` dan `id_hr_decision_leave_type` di `leave_requests`, mengubah `hr_decision_type` dari ENUM menjadi teks, lalu menghubungkan request lama yang `type` / `hr_decision_type`-nya sama dengan nama master. Nilai `type` yang tidak cocok ditampilkan di output script supaya HR bisa memperbaikinya.

Jalankan sekali setelah deploy: `npm run db:sync-leave-request-fields` untuk menambah kolom `start_time`, `end_time`, `total_hours`, dan `hr_decision_type` (request lama berisi `null`), dan `npm run db:sync-leave-request-sick-letter` (aman dijalankan ulang). Script ini menambah status `request doctor letter`, mengganti nilai lama `sick_letter_status` (`attached` → `doctor letter`, `not attached` → `referral letter`), dan mengembalikan request yang masih `request verification hr` dari alur lama ke `request doctor letter`, karena SKD-nya belum pernah di-upload.
