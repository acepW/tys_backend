# User Terhubung ke Employee (permintaan 2026-12-01)

Analisis permintaan 2026-12-01 terhadap sistem, beserta rancangan, tahapan, dan pertanyaan. **Status: rancangan disetujui 2026-12-01 (semua default). Fase U-A s.d. U-C selesai di kode (2026-12-01); migrasi database belum dijalankan.**

Permintaan: saat membuat user cukup memilih employee dan mengisi password; data lain (posisi, departemen, divisi, dan sebagainya) diambil dari employee. `role` dihapus karena tidak dipakai. Kalau posisi, departemen, atau divisi employee diubah, user ikut berubah supaya datanya sama.

## Kondisi sekarang

| Area | Sekarang |
| --- | --- |
| User (`users`) | `email` (login, unik, wajib), `name`, `password`, `role` (wajib, teks bebas), `id_department`, `id_division`, `id_position`, `is_active`. Tidak ada hubungan ke employee, dan tidak punya company |
| Employee (`employees`) | `full_name`, `email` (pribadi), `office_email`, `id_company`, `id_department`, `id_division`, `id_position`, `is_active`, dan data HR lain. Tidak ada hubungan ke user |
| `role` | Hanya disimpan dan dimasukkan ke token login. Middleware `authorize(role)` ada, tapi **tidak dipakai di route mana pun** (di `user.route.js` dikomentari). Hak akses sebenarnya memakai **posisi** (menu per posisi dan approval flow). Jadi aman dihapus dari input |
| Token login (JWT) | Berisi `id_department`, `id_division`, `id_position` saat login. Dipakai sebagai default departemen di Purchase Request, Payment Request, dan Vendor. Kalau posisi berubah, token lama tetap membawa data lama sampai login ulang |

## Rancangan (usulan)

1. **Relasi:** kolom baru `users.id_employee` (unik, satu employee hanya satu user).
2. **Buat user:** `POST /users` cukup `id_employee` + `password`. Backend mengisi dari employee: `name` = `full_name`, `email` = email login (U1), `id_company`, `id_department`, `id_division`, `id_position`. Employee harus aktif, punya posisi, dan belum punya user.
3. **`role` dihapus dari input** create/update dan dari token. Kolom di database dibiarkan (boleh kosong) untuk data lama.
4. **Sinkron dari employee:** setiap create/update employee yang mengubah nama, company, departemen, divisi, atau posisi ikut mengubah user-nya dalam transaksi yang sama. Employee dinonaktifkan → user ikut nonaktif (U5).
5. **Edit user:** untuk user yang terhubung ke employee, nama dan penempatan tidak bisa diubah dari user (ikut employee). Yang bisa diubah dari user: password, `is_active`, dan email login (U1).
6. **User lama:** dihubungkan otomatis lewat script kalau email user sama persis dengan `office_email` / `email` tepat satu employee; sisanya dilaporkan dan dihubungkan manual (U3).

## Tahapan

| Fase | Isi | Status |
| --- | --- | --- |
| U-A | Kolom `id_employee` dan `id_company` di user; buat user dari employee; `role` dihapus dari input dan token | Selesai di kode (2026-12-01) |
| U-B | Sinkron employee → user saat create/update/nonaktif employee; edit user terbatas untuk user yang terhubung | Selesai di kode (2026-12-01) |
| U-C | Script migrasi + penghubungan user lama; test dan dokumen frontend | Selesai (2026-12-01): panduan di bawah; test `tests/userEmployee.test.js` |

## Pertanyaan

Default dipakai kalau tidak dijawab lain.

| No | Pertanyaan | Default |
| --- | --- | --- |
| U1 | Email login user diambil dari mana? | `office_email` employee; kalau kosong, `email` pribadi; kalau dua-duanya kosong, user tidak bisa dibuat (isi email employee dulu). Setelah itu email login **tidak** ikut berubah otomatis saat email employee diubah (supaya login tidak berubah diam-diam); bisa diubah dari user |
| U2 | Field apa saja yang ikut employee? | `name` (`full_name`), `id_company`, `id_department`, `id_division`, `id_position`. User mendapat kolom baru `id_company` (sekaligus menjawab "user belum punya company" di recruitment) |
| U3 | User lama yang belum terhubung | Script menghubungkan otomatis kalau email cocok dengan tepat satu employee, lalu menyalin data employee ke user. Sisanya tetap bisa login seperti biasa dan dihubungkan manual lewat `PUT /users/:id` dengan `id_employee` |
| U4 | Edit nama/penempatan dari halaman user | Untuk user yang terhubung: diabaikan (selalu ikut employee). User lama yang belum terhubung tetap bisa diedit seperti sekarang |
| U5 | Employee dinonaktifkan | User ikut nonaktif (tidak bisa login). Mengaktifkan employee lagi **tidak** otomatis mengaktifkan user |
| U6 | Token login berisi penempatan lama setelah employee berubah | Middleware login mengambil ulang penempatan dan status aktif user dari database di setiap request, jadi perubahan langsung berlaku tanpa login ulang, dan user nonaktif langsung tidak bisa memakai token lamanya. Biayanya satu query ringan per request |
| U7 | Kolom `role` | Tidak diterima lagi dan tidak dikembalikan di token; kolom di database dibiarkan (boleh kosong) untuk data lama. Middleware `authorize(role)` yang tidak dipakai ditandai usang |

## Panduan frontend (sejak 2026-12-01)

Semua endpoint berawalan `/api/users` dan butuh login.

### Buat user — `POST /api/users`

```json
{ "id_employee": 12, "password": "rahasia1" }
```

- Form cukup **pilih employee** + **password** (minimal 6 karakter). Dropdown: employee aktif yang belum punya user, dari `GET /api/employees` dengan `user` = `null` (setiap employee sekarang membawa `user`: `id`, `email`, `is_active`).
- Diisi otomatis dari employee: `name` (`full_name`), `email` login (`office_email`, kalau kosong `email` pribadi), `id_company`, `id_department`, `id_division`, `id_position`. ~~`name`, `email`, `role`, `id_department`, `id_division`, `id_position` di body~~ diabaikan.
- Penempatan employee harus memenuhi aturan user: posisi wajib, department dan divisi wajib kecuali posisi global.

| HTTP | Pesan | Kapan |
| --- | --- | --- |
| 400 | `id_employee is required`, `Password is required`, `Password must be at least 6 characters` | Form tidak lengkap |
| 404 | `Employee not found or inactive` | Employee tidak ada / nonaktif |
| 409 | `This employee already has a user` | Satu employee hanya satu user |
| 400 | `The employee has no office or personal email; fill it in the employee first` | Employee tanpa email |
| 400 | `Email <email> is already used by another user` | Email employee sudah dipakai user lain |
| 400 / 404 | `Employee placement: Position is required`, `Employee placement: Department is required`, ... | Penempatan employee belum lengkap untuk user |

### Ubah user — `PUT /api/users/:id`

| User | Yang bisa diubah |
| --- | --- |
| Terhubung ke employee (`id_employee` terisi) | `password`, `email` (login), `is_active`. **Nama dan penempatan read-only** (ikut employee; nilai yang dikirim diabaikan). Ganti ke employee lain ditolak 409 |
| Belum terhubung (user lama) | Seperti sebelumnya (`name`, `email`, `password`, `is_active`, penempatan). Kirim `id_employee` untuk menghubungkan: nama, company, dan penempatan langsung diambil dari employee |

`role` tidak diterima lagi di create maupun update.

### Response

List/detail user dan `GET /api/auth/me` membawa `id_employee`, `id_company`, `employee` (`id`, `employee_code`, `full_name`, `office_email`, `email`, `is_active`), dan `company`. Tampilkan nama dan penempatan read-only kalau `id_employee` terisi. Token login tidak lagi berisi `role`.

### Perilaku yang berubah

- Mengubah nama, company, department, divisi, atau posisi **employee** langsung mengubah user-nya. Menonaktifkan employee menonaktifkan user-nya; mengaktifkan employee lagi tidak mengaktifkan user otomatis.
- Setiap request membaca ulang penempatan dan status aktif user dari database (U6). Frontend tidak perlu berubah; user yang dinonaktifkan mendapat **401** `Your account is inactive` di request berikutnya, sama seperti token kedaluwarsa. Menu per posisi tetap dari `GET /api/auth/me`: panggil ulang saat halaman dimuat supaya menu ikut posisi terbaru.

## Implementasi

- Model: `users.id_employee` (unik), `users.id_company`, `users.role` boleh kosong; relasi `User.employee`, `User.company`, `Employee.user`.
- `src/services/userEmployee.js`: data user dari employee, email login, employee aktif, sinkron employee → user.
- `user.controller.js`: create dari employee; update mengikuti U4; token tanpa `role`.
- `auth.middleware.js`: `authenticate` membaca ulang user dari DB1 (U6); `authorize(role)` ditandai usang.
- Employee: `updateWithRelations` menyinkronkan user saat nama/company/penempatan/aktif dikirim; `DELETE /api/employees/:id` memakai `deactivate` (employee + user dalam satu transaksi); ubah penempatan employee yang punya user dicek dengan aturan user.

**Deploy — belum dijalankan**

1. `npm run db:sync-user-employee -- --dry-run` (opsional): melihat user mana yang akan dihubungkan ke employee mana, termasuk perubahan posisinya, tanpa menulis apa pun.
2. `npm run db:sync-user-employee` (DB1 dan DB2, aman dijalankan ulang), **wajib sebelum kode ini jalan**: kolom `id_employee` dan `id_company`, `role` boleh kosong, lalu menghubungkan user lama yang email-nya cocok dengan tepat satu employee aktif yang punya posisi (U3). User yang tidak cocok dicetak untuk dihubungkan manual lewat `PUT /api/users/:id` dengan `id_employee`.
