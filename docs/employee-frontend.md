# Panduan Frontend: Master Employee

Endpoint data karyawan (employee). Semua endpoint berawalan `/api/employees` dan wajib login (cookie `token`). Dokumen ini ditulis dari kode per 2026-11-30.

Dokumen terkait:

- [org-hierarchy-frontend.md](org-hierarchy-frontend.md): dropdown berantai department → divisi → posisi.
- [ZKTECO_ATTENDANCE.md](ZKTECO_ATTENDANCE.md): hubungan `device_user_id` dengan mesin absensi.

## Ringkasan endpoint

| Aksi | Method & endpoint | Keterangan |
| --- | --- | --- |
| List | `GET /api/employees` | Paginasi, pencarian, filter. **Tanpa filter `is_active`, employee nonaktif ikut tampil** |
| Detail | `GET /api/employees/:id` | Dengan semua relasi dan file |
| Device user ID berikutnya | `GET /api/employees/next-device-user-id` | Saran nilai `device_user_id` untuk form create |
| Kode employee berikutnya | `GET /api/employees/next-employee-code` | Saran `employee_code` per company |
| Buat | `POST /api/employees` | |
| Ubah | `PUT /api/employees/:id` | Hanya field yang dikirim yang berubah |
| Hapus | `DELETE /api/employees/:id` | **Soft delete** (`is_active` = false), data tidak dihapus |

## List

`GET /api/employees?page=1&limit=20&search=budi&is_active=true&id_company=1`

| Query | Keterangan |
| --- | --- |
| `page` | Default 1 |
| `limit` | Default 20, maksimal 100 |
| `search` | Mencari (mengandung teks) di `employee_code`, `device_user_id`, `full_name`, `email`, `office_email` |
| `is_active` | `true` hanya aktif, `false` hanya nonaktif. **Tidak dikirim: aktif dan nonaktif** |
| `id_company` | Filter company |

Urut berdasarkan `full_name` A–Z. Untuk dropdown pilih karyawan (mis. atasan di kontrak recruitment, karyawan di cuti), kirim `is_active=true`.

```json
{
  "success": true,
  "code": 200,
  "message": "Employees retrieved successfully",
  "pagination": { "total": 42, "page": 1, "limit": 20, "total_pages": 3 },
  "data": [ { "id": 1, "employee_code": "TYS26110001", "full_name": "...", "...": "..." } ]
}
```

Setiap baris berisi field yang sama dengan detail.

## Detail

`GET /api/employees/:id`. Kalau tidak ada: 404 `Employee not found`.

Selain field employee (lihat tabel field di bawah), response membawa:

| Key | Isi |
| --- | --- |
| `company`, `division`, `department`, `position` | Objek master, `null` kalau kosong |
| `emergency_contacts`, `allowances`, `family_data`, `education_history` | Array, lihat bagian "Data list" |
| `contract_documents`, `employee_photos`, `files_ktp`, `files_npwp`, `files_bpjs_kesehatan`, `files_bpjs_ketenagakerjaan`, `files_sim`, `files_stnk` | Array file aktif |
| `contract_reminder_date` | Dihitung backend (lihat "Kontrak"), hanya dibaca |

## Saran kode dan device user ID

Dipakai untuk mengisi otomatis form create. Nilainya hanya saran; frontend tetap mengirim nilainya di `POST`, dan backend tetap mengecek duplikat.

`GET /api/employees/next-device-user-id`:

```json
{ "data": { "next_device_user_id": "1006" } }
```

Angka terbesar dari semua `device_user_id` yang berupa angka, ditambah 1 (employee nonaktif ikut dihitung).

`GET /api/employees/next-employee-code`: satu baris per company.

```json
{
  "data": [
    {
      "id_company": 1,
      "company_name": "PT Contoh",
      "initial_company": "TYS",
      "next_number": "0007",
      "employee_code": "TYS26110007"
    }
  ]
}
```

Format kode: `initial_company` + tahun 2 digit + bulan 2 digit (waktu Jakarta) + nomor urut 4 digit. Nomor urut melanjutkan nomor terbesar company itu, tidak reset per bulan. Company tanpa `initial_company` memakai `-`. Ambil baris sesuai company yang dipilih di form.

## Create dan update

`POST /api/employees` dan `PUT /api/employees/:id`, body JSON.

### Field wajib

Hanya tiga, wajib di create (spasi di awal/akhir dibuang):

| Field | Keterangan |
| --- | --- |
| `employee_code` | Unik |
| `device_user_id` | Unik, harus sama dengan PIN/User ID di mesin absensi |
| `full_name` | |

Kosong: 400 `employee_code, device_user_id, and full_name are required`.

`employee_code` dan `device_user_id` tidak boleh sama dengan employee lain, **termasuk yang sudah nonaktif**: 409 `Employee code or device user ID already exists`. Ini disengaja karena `device_user_id` terhubung ke riwayat absensi; kalau dipakai ulang, absensi karyawan lama dan baru tercampur. Karyawan yang kembali bekerja diaktifkan lagi, bukan dibuat baru (lihat "Hapus dan aktifkan lagi").

### Field lain (semua opsional)

| Field | Tipe | Catatan |
| --- | --- | --- |
| `gender` | teks | |
| `address` | teks | |
| `email`, `office_email` | email | Harus format email yang valid. Kirim `null` kalau kosong, **jangan `""`** (string kosong gagal validasi email) |
| `phone` | teks | |
| `ktp`, `npwp`, `name_npwp`, `tax_status` | teks | |
| `level` | teks | Teks bebas, **bukan** master level (`/api/levels` dipakai recruitment) |
| `employee_status`, `payment_type` | teks | |
| `contract_duration` | angka bulat | |
| `base_salary`, `bonus_salary` | angka | Tidak negatif, maksimal 2 desimal (mis. `"5000000.50"`) |
| `bank_name`, `bank_account_no` | teks | |
| `bpjs_kesehatan_no`, `bpjs_ketenagakerjaan_no`, `sim_no`, `stnk_no`, `plate_number` | teks | |
| `id_company` | id | |
| `id_department`, `id_division`, `id_position` | id | Lihat "Department, divisi, posisi" |
| `hire_date`, `termination_date`, `contract_start_date`, `contract_end_date` | tanggal | Format `YYYY-MM-DD`; kosong kirim `null` |
| `contract_reminder_days` | angka bulat ≥ 0 | Default 60 |
| `is_active` | boolean | Create: default `true` |

Di `PUT`, field yang tidak dikirim tidak berubah.

### Department, divisi, posisi

Ketiganya boleh kosong. Kalau diisi, kombinasinya harus cocok (pakai dropdown berantai di [org-hierarchy-frontend.md](org-hierarchy-frontend.md)):

| Posisi | Department | Divisi |
| --- | --- | --- |
| Kosong | Boleh kosong | Boleh kosong |
| Global (Direktur, Vice Director, Developer, Staff, ...) | Boleh kosong | Boleh kosong; kalau diisi, department wajib |
| Level department (mis. HRGA Supervisor) | Wajib, department posisi itu | Boleh kosong |
| Divisi (mis. HR Staff) | Wajib, department posisi itu | Wajib, divisi posisi itu |

Tidak cocok: 400, mis. `Position HR Staff belongs to department 1, not (none)`. Id tidak ada: 404. Id yang baru dipilih sudah nonaktif: 409.

Di `PUT`, kombinasi hanya dicek kalau salah satu dari ketiganya berubah, jadi data lama yang belum dirapikan tetap bisa diedit field lainnya.

Catatan: aturan **user** (`/api/users`) lebih ketat (posisi wajib; department dan divisi wajib kecuali posisi global). Employee tidak mengikuti aturan itu, **kecuali** employee yang sudah punya user (sejak 2026-12-01): mengubah penempatannya harus tetap memenuhi aturan user (400 `The employee has a user: ...`), karena user ikut employee. Mengubah nama, company, department, divisi, atau posisi employee ikut mengubah user-nya; menonaktifkan employee ikut menonaktifkan user-nya. Detail: [user-employee-link.md](user-employee-link.md).

### Kontrak

- `contract_end_date` tidak boleh sebelum `contract_start_date`: 400 `contract_end_date must be on or after contract_start_date`.
- `contract_reminder_date` = `contract_end_date` dikurangi `contract_reminder_days` hari, dihitung ulang setiap create/update. Tidak perlu dikirim. Kosong kalau `contract_end_date` kosong.
- Format tanggal salah: 400 `<field> must use YYYY-MM-DD format`.

### Data list

Dikirim sebagai array di body yang sama.

| Field | Isi setiap item (semua wajib) |
| --- | --- |
| `emergency_contacts` | `name`, `address`, `contact_number` |
| `allowances` | `allowance`, `amount` (tidak negatif, maks. 2 desimal), `status` (`fixed` / `non-fixed`) |
| `family_data` | `name`, `relationship`, `contact_number`, `address` |
| `education_history` | `level`, `institution`, `major`, `from`, `to` (tahun 4 digit, `to` ≥ `from`) |

Cara kerja di `PUT` (dan create):

- Field tidak dikirim: list tidak berubah.
- Field dikirim: **list diganti seluruhnya** dengan isi array.
  - Item dengan `id` (dari detail): diperbarui.
  - Item tanpa `id`: dibuat baru.
  - Item lama yang tidak ada di array: **dihapus permanen**.
  - Kirim `[]` untuk mengosongkan list.
- `id` milik employee lain, atau dikirim dua kali: 400 `... item id 5 does not belong to employee 3 or is duplicated`. Di create, item belum boleh punya `id`.

Contoh error validasi: `emergency_contacts[0] requires name, address, and contact_number`, `allowances[1].status must be fixed or non-fixed`, `education_history[0].from must be a four-digit year`.

### File

Kategori: `contract_documents`, `employee_photos`, `files_ktp`, `files_npwp`, `files_bpjs_kesehatan`, `files_bpjs_ketenagakerjaan`, `files_sim`, `files_stnk`. Masing-masing array file dengan format yang sama seperti modul lain:

```json
{
  "original_name": "ktp.jpg",
  "stored_name": "1760000000000-ktp.jpg",
  "url": "/uploads/...",
  "mime_type": "image/jpeg",
  "size": 102400
}
```

`indonesian_name` dan `mandarin_name` opsional (default `original_name`). Cara kerjanya per kategori, sama dengan data list: kategori yang tidak dikirim tidak berubah; kalau dikirim, file lama yang ingin dipertahankan harus ikut dikirim dengan `id`-nya (kirim ulang objek dari detail), file tanpa `id` ditambahkan, dan file lama yang tidak dikirim dinonaktifkan (tidak tampil lagi di detail).

### Contoh create

```json
{
  "employee_code": "TYS26110007",
  "device_user_id": "1006",
  "full_name": "Budi Santoso",
  "id_company": 1,
  "id_department": 1,
  "id_division": 2,
  "id_position": 11,
  "email": "budi@example.com",
  "hire_date": "2026-12-01",
  "contract_start_date": "2026-12-01",
  "contract_end_date": "2027-11-30",
  "base_salary": "6000000",
  "emergency_contacts": [
    { "name": "Siti", "address": "Jakarta", "contact_number": "08123456789" }
  ],
  "employee_photos": [
    { "original_name": "budi.jpg", "stored_name": "1760000000000-budi.jpg", "url": "/uploads/...", "mime_type": "image/jpeg", "size": 51200 }
  ]
}
```

Sukses: 201 `Employee created successfully` (update: 200 `Employee updated successfully`), `data` berisi detail lengkap seperti `GET /:id`.

## Hapus dan aktifkan lagi

`DELETE /api/employees/:id` hanya **menonaktifkan** employee (`is_active` = false):

- Response: 200 `Employee deactivated successfully`, `data: null`. Id tidak ada: 404.
- Data, relasi, dan file tetap tersimpan. Riwayat absensi, cuti, evaluasi, dan payment request yang memakai employee ini tetap aman.
- Tidak ada endpoint hapus permanen.
- Employee nonaktif tetap muncul di list kalau `is_active` tidak dikirim, jadi tampilkan statusnya (badge aktif/nonaktif) atau filter `is_active=true`.

Mengaktifkan lagi: `PUT /api/employees/:id` dengan `{ "is_active": true }`. Gunakan ini untuk karyawan yang kembali bekerja, karena `employee_code` dan `device_user_id` lama tidak bisa dipakai untuk employee baru.

## Ringkasan error

| Status | Kapan |
| --- | --- |
| 400 | Field wajib kosong, format tanggal/nominal/list salah, kombinasi department/divisi/posisi tidak cocok |
| 404 | Employee, atau department/divisi/posisi yang dipilih, tidak ada |
| 409 | `employee_code` / `device_user_id` sudah dipakai (termasuk employee nonaktif); department/divisi/posisi yang baru dipilih nonaktif |
| 500 | Error lain, termasuk email dengan format salah (pesan dari validasi database, mis. `Validation isEmail on email failed`). Validasi format email di frontend |

Tampilkan `message` dari response ke user.
