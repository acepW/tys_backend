# Absensi: Progres dan Keputusan

Dokumen ini mencatat progres pekerjaan absensi yang dimulai 2026-12-07: perbaikan hasil pengecekan fungsi absensi, menit terlambat dan lembur berdasarkan jadwal kerja (work schedule), hari libur, rekap periode, master jenis izin, dan integrasi izin (leave request) ke absensi. Perbarui kolom **Status** setiap kali satu poin selesai.

Dokumen ini sebelumnya bernama `attendance-late-overtime.md` (diganti 2026-12-07 karena isinya meluas).

Integrasi mesin ZKTeco dan daftar endpoint ada di [ZKTECO_ATTENDANCE.md](ZKTECO_ATTENDANCE.md). Kontrak API leave request untuk frontend ada di [leave-request-frontend.md](leave-request-frontend.md).

| Status     | Arti                                                    |
| ---------- | ------------------------------------------------------- |
| Selesai    | Sudah dikerjakan                                        |
| Disepakati | Rencana sudah disetujui, belum dikerjakan               |
| Usulan     | Rekomendasi, belum dikerjakan, menunggu keputusan       |

## Pembagian tahap

| Tahap | Isi | Kondisi |
| ----- | --- | ------- |
| 1 | Perbaikan hasil pengecekan fungsi absensi | Selesai (2026-12-07) |
| 2 | Menit terlambat, pulang cepat, dan lembur berdasarkan work schedule | Selesai (2026-12-07) |
| 3 | Hitung ulang rekap (`POST /api/attendances/recalculate`) | Selesai (2026-12-07) |
| 4 | Hari libur, rekap periode, dan tidak hadir (U1–U3) | Selesai (2026-12-07) |
| 5 | Master jenis izin (`leave_types`) dan perubahan leave request | Selesai (2026-12-07) |
| 6 | Integrasi izin yang disetujui ke absensi (menggantikan U4) | Selesai (2026-12-07) |

Tahap 1–6 belum di-commit.

## Tahap 1: Perbaikan hasil pengecekan

| No | Masalah | Perbaikan | Status |
| -- | ------- | --------- | ------ |
| 1 | `console.log(req)` di `POST /iclock/cdata` mencetak seluruh objek request setiap kali mesin mengirim data | Baris debug dihapus | Selesai (2026-12-07) |
| 2 | `DualDatabaseService.create(data, false)` menyimpan data lalu error 500 (`result2` null). Berlaku untuk semua modul, termasuk tambah device dengan `is_double_database: false` | Mengembalikan `result1` | Selesai (2026-12-07) |
| 3 | Device nonaktif tidak pernah tercatat `last_seen_at` karena update-nya ikut di-rollback oleh error 403 | `last_seen_at` device nonaktif ditulis di luar transaksi | Selesai (2026-12-07) |
| 4 | Punch state kosong terbaca sebagai `check_in` (`Number("")` dan `Number(null)` bernilai 0) | Kosong → `punch_state` null, `punch_type` `unknown` | Selesai (2026-12-07) |
| 5 | Rekap tetap `present` walaupun check-out lebih awal dari check-in | Status `incomplete` bila check-out < check-in | Selesai (2026-12-07) |

## Tahap 2: Menit terlambat dan lembur

Kolom baru di tabel `attendances` (jalankan `npm run db:sync-attendance-late-overtime` di server, lalu hitung ulang rekap lama, lihat Tahap 3):

| Kolom | Isi |
| ----- | --- |
| `id_work_schedule` | Versi jadwal kerja yang dipakai untuk tanggal itu. `NULL` bila tidak ada jadwal yang berlaku, dan semua nilai di bawah menjadi 0 |
| `late_minutes` | Menit check-in pertama melewati `check_in_time` jadwal |
| `early_leave_minutes` | Menit check-out terakhir sebelum `check_out_time` jadwal (hanya bila ada check-in dan check-out yang valid) |
| `overtime_minutes` | Menit mentah dari `check_out_time` jadwal sampai punch keluar terakhir |
| `overtime_hours` | `overtime_minutes` dibulatkan ke bawah per 30 menit, dalam jam |

`GET /api/attendances` juga menyertakan `work_schedule` (`id`, `schedule_name`, `check_in_time`, `check_out_time`).

### Keputusan yang dipakai

| No | Keputusan |
| -- | --------- |
| 1 | Jadwal diambil dari work schedule default yang aktif dan berlaku di `attendance_date` (sama dengan `GET /api/work-schedules/current?date=`) |
| 2 | Jam jadwal dibaca dalam timezone device yang mencatat check-in (`timezone_offset`), default `+07:00` |
| 3 | Menit dihitung dibulatkan ke bawah per menit penuh: check-in 08:00:59 dengan jadwal 08:00 = terlambat 0 menit. Tidak ada toleransi (grace period) |
| 4 | Lembur dimulai dari `check_out_time` jadwal. Akhir lembur = punch keluar terakhir, yaitu yang paling akhir antara `check_out` dan `overtime_out` |
| 5 | Lembur dihitung per blok 30 menit, dibulatkan ke bawah: 20 menit = 0 jam, 30–59 menit = 0,5 jam, 50 menit = 0,5 jam, 60 menit = 1 jam |
| 6 | Lembur hanya dihitung bila ada check-in. Punch keluar tanpa check-in tidak menghasilkan lembur |
| 7 | Rekap dihitung ulang otomatis setiap ada log baru, dan lewat endpoint hitung ulang (Tahap 3) |

## Tahap 3: Hitung ulang rekap

`POST /api/attendances/recalculate` dengan body `{ "date_from": "2026-11-01", "date_to": "2026-11-30", "id_employee": 12 }` (`id_employee` opsional, rentang maksimal 31 hari). Dipakai untuk:

- mengisi kolom terlambat/lembur pada rekap yang dibuat sebelum 2026-12-07;
- menghitung ulang setelah versi jadwal kerja baru dibuat dengan tanggal berlaku di masa lalu.

Status: Selesai (2026-12-07).

## Tahap 4: Hari libur, rekap periode, dan tidak hadir (U1–U3)

Disetujui 2026-12-07 sesuai usulan default. Status: Selesai (2026-12-07).

### U1: Hari libur

Tanggal yang ada di tabel `holidays` dengan kategori `holiday` (termasuk Sabtu/Minggu setelah `generateYear` dijalankan untuk tahun itu) dihitung sebagai hari libur. Kategori `event` tetap hari kerja biasa.

- Kolom baru `attendances.is_holiday` (ikut ditambahkan oleh `npm run db:sync-attendance-late-overtime`).
- Di hari libur: `late_minutes` dan `early_leave_minutes` = 0.
- `overtime_minutes` = check-in sampai punch keluar terakhir (check-out atau overtime-out), tanpa dikurangi istirahat, sesuai usulan default. `overtime_hours` tetap dibulatkan ke bawah per 30 menit.
- Berlaku walaupun tidak ada work schedule untuk tanggal itu.
- Kalau hari libur ditambah atau dihapus setelah ada absensi, jalankan hitung ulang (Tahap 3) untuk tanggal tersebut.

### U2: Rekap per karyawan per periode

`GET /api/attendances/recap?date_from=2026-11-01&date_to=2026-11-30`. ~~Maksimal 31 hari~~ (dihapus 2026-12-08): rentang tanggal rekap sekarang bebas, misalnya `date_from=2026-01-01&date_to=2026-12-31`; yang dicek hanya format `YYYY-MM-DD` dan `date_from` tidak boleh setelah `date_to`. Batas 31 hari tetap berlaku untuk hitung ulang (`POST /api/attendances/recalculate`). Filter opsional: `id_employee`, `id_company`, `id_department`, `search` (nama, kode karyawan, device user id), `page`, `limit`. Yang ditampilkan adalah semua karyawan yang bekerja di periode itu, termasuk yang `termination_date`-nya jatuh di dalam periode.

| Field | Isi |
| ----- | --- |
| `working_days` | Hari kerja yang sudah dinilai = `present_days + incomplete_days + leave_days + absent_days` |
| `present_days` / `incomplete_days` | Hari kerja dengan rekap berstatus `present` / `incomplete` |
| `leave_days` | Hari kerja tanpa punch yang tercakup cuti/izin berstatus `approved`. **Sejak Tahap 6:** hanya izin sehari penuh, dibaca dari baris absensi berstatus `leave`, dan dirinci di `leave_by_type`; izin sebagian hari tanpa punch dihitung tidak hadir |
| `absent_days`, `absent_dates` | Hari kerja tanpa punch dan tanpa cuti (U3) |
| `holiday_work_days` | Hari libur yang ada absensinya |
| `late_days`, `total_late_minutes` | Jumlah hari terlambat dan total menit terlambat |
| `total_early_leave_minutes`, `total_work_minutes` | Total menit pulang cepat dan menit kerja |
| `total_overtime_minutes` | Total menit lembur mentah |
| `total_overtime_hours` | Jumlah `overtime_hours` harian. Pembulatan 30 menit dilakukan per hari, bukan dari total menit |

`period.holiday_count` menunjukkan jumlah hari libur di periode itu. Kalau nilainya 0 untuk periode yang ada weekend-nya, berarti kalender libur tahun itu belum di-generate, sehingga Sabtu/Minggu ikut terhitung tidak hadir.

### U3: Tidak hadir

Dihitung saat rekap, tidak disimpan sebagai baris di `attendances`. Hari kerja dilewati (tidak dihitung tidak hadir) bila:

- sebelum `hire_date` atau sesudah `termination_date`;
- tanggalnya di masa depan;
- hari ini dan belum ada punch. Hari ini baru dihitung tidak hadir besok. Cuti yang mencakup hari ini tetap dihitung `leave_days`.

Kalau ada punch dan juga cuti di hari yang sama, hari itu dihitung hadir. Aturan izin lengkap sejak Tahap 6 ada di bagian Tahap 6.

## Tahap 5: Master jenis izin dan perubahan leave request

Status: Selesai (2026-12-07), kecuali 5.14 (ditunda).

**Latar belakang.** Leave request menggabungkan tiga jenis izin umum (Unpaid Leave, Sick Leave, Annual Leave) dengan izin lain seperti menikah (3 hari) sampai melahirkan (3 bulan). Saat ini daftar jenisnya adalah konstanta `LEAVE_TYPES` di frontend (TYS-ERP, `src/API/leaveRequestApi.ts`). Backend hanya menerima `type` sebagai teks bebas, sehingga tidak tahu aturan durasinya.

**Isi awal master** (sama dengan `LEAVE_TYPES` di frontend, id juga sama):

| id | Nama | Fixed | Libur dihitung | Dibayar |
| -- | ---- | ----- | -------------- | ------- |
| 1 | Unpaid Leave | – | tidak | tidak |
| 2 | Sick Leave | – | tidak | ya |
| 3 | Annual Leave | – | tidak | ya |
| 4 | Maternity Leave (Wife) | 3 bulan | ya | ya |
| 5 | Marriage Leave | 3 hari | tidak | ya |
| 6 | Child's Circumcision Leave | 2 hari | tidak | ya |
| 7 | Child's Baptism Leave | 2 hari | tidak | ya |
| 8 | Paternity Leave (Husband) | 2 hari | tidak | ya |
| 9 | Spouse's Miscarriage Leave (Husband) | 2 hari | tidak | ya |
| 10 | Bereavement Leave (Co-habiting Family Member) | 1 hari | tidak | ya |
| 11 | Bereavement Leave (Immediate Family Member) | 2 hari | tidak | ya |
| 12 | Miscarriage Leave (Wife) | 1 bulan 15 hari | ya | ya |
| 13 | Hajj Pilgrimage Leave | – | ya | ya |
| 14 | Holy Land Leave | 15 hari | ya | ya |
| 15 | Umrah Pilgrimage Leave | 9 hari | ya | ya |

| No | Poin | Status |
| -- | ---- | ------ |
| 5.1 | Tabel `leave_types`: `id`, `name`, `fixed_months`, `fixed_days` (keduanya kosong = tidak fixed), `count_holidays`, `is_paid`, `is_active`. Isi awal seperti tabel di atas | Selesai (2026-12-07) |
| 5.2 | Endpoint `/api/leave-types`: list (filter `is_active`), detail, tambah, ubah, nonaktifkan (tanpa hapus permanen) | Selesai (2026-12-07) |
| 5.3 | Validasi master: kalau ada `fixed_months`, `count_holidays` wajib `true` (bulan hanya masuk akal dihitung kalender) | Selesai (2026-12-07) |
| 5.4 | Leave request: kolom baru `id_leave_type`, wajib saat create. Backend mengisi `type` dengan nama dari master; `type` kiriman frontend tidak dipakai lagi (ditandai *deprecated* di dokumen frontend) | Selesai (2026-12-07) |
| 5.5 | Jenis fixed: backend menghitung `end_date` dan `duration` dari `start_date`, durasi harus persis sesuai master. Ada bulan → kalender (`start + bulan + hari − 1`); hanya hari dan tidak menghitung libur → hari kerja (tabel `holidays`); hanya hari dan menghitung libur → kalender | Selesai (2026-12-07) |
| 5.6 | Jenis tidak fixed: `duration` boleh diisi manual (misalnya setengah hari). Kalau tidak dikirim, dihitung dari tanggal sesuai `count_holidays` (sekarang selalu kalender) | Selesai (2026-12-07) |
| 5.7 | `start_time` dan `end_time` wajib. Jam mulai = hari pertama, jam selesai = hari terakhir (periode bersambung, sama dengan form frontend) | Selesai (2026-12-07) |
| 5.8 | Perbaikan bug: `end_time > start_time` hanya dicek untuk izin satu hari. Sekarang izin beberapa hari seperti Senin 13:00 s/d Rabu 12:00 ditolak 400 | Selesai (2026-12-07) |
| 5.9 | `total_hours` dihitung backend dengan rumus frontend (`(jam pulang − jam mulai) + (hari − 2) × jam kerja per hari + (jam selesai − jam masuk)`), tetapi jam kerja diambil dari work schedule, bukan 09:00–17:00 tetap. Hari libur tidak diberi jam. Nilai kiriman frontend tetap boleh menimpa | Selesai (2026-12-07) |
| 5.10 | HR verify memakai `id_hr_decision_leave_type` (merujuk master, boleh jenis aktif apa pun). `hr_decision_type` tetap diisi nama jenisnya supaya kompatibel | Selesai (2026-12-07) |
| 5.11 | Alur SKD/surat rujukan tidak berubah (`sick_letter_status` tetap opsional, tidak diikat ke master) | Selesai (2026-12-07) |
| 5.12 | Script migrasi: buat tabel dan isi awal, tambah kolom, cocokkan `type` dan `hr_decision_type` lama ke master berdasarkan nama. Yang tidak cocok dibiarkan kosong dan dihitung "Lainnya" di rekap | Selesai (2026-12-07) |
| 5.13 | Perbarui [leave-request-frontend.md](leave-request-frontend.md), termasuk daftar perubahan untuk TYS-ERP: ganti konstanta `LEAVE_TYPES` dengan `GET /api/leave-types`, kirim `id_leave_type`, jam wajib, jam kerja dari `GET /api/work-schedules/current`, HR verify memakai id | Selesai (2026-12-07) |
| 5.14 | Kuota cuti tahunan (sisa cuti per karyawan) | Ditunda, dibahas terpisah |

### Catatan pengerjaan Tahap 5

- **Masa transisi frontend.** Supaya pembuatan izin tidak langsung gagal saat backend di-deploy sebelum frontend berubah, backend masih menerima `type` (create/edit) dan `hr_decision_type` (verify) **kalau teksnya sama dengan nama di master** (huruf besar/kecil tidak berpengaruh). Ditandai *deprecated* di dokumen frontend; bisa dihapus setelah frontend memakai id.
- **Tanpa work schedule** untuk sebuah tanggal, jam kerja dianggap 09:00–17:00 (sama dengan default form lama).
- **Durasi manual** (jenis tidak fixed) tetap dipakai saat edit selama tanggal dan jenis tidak berubah.
- **Request lama tanpa jam** tetap bisa diedit, tetapi kalau tanggal/jam/durasi diubah, jam wajib diisi.
- `hr_decision_type` diubah dari ENUM tiga nilai menjadi teks (VARCHAR 100) oleh script migrasi, supaya HR bisa memilih jenis apa pun.
- Migrasi: `npm run db:sync-leave-types` (DB1 dan DB2, aman diulang). Nilai `type` lama yang tidak cocok dengan master dicetak di output script.

## Tahap 6: Integrasi izin ke absensi

Status: Selesai (2026-12-07). Menggantikan usulan U4.

| No | Poin | Status |
| -- | ---- | ------ |
| 6.1 | Hanya izin `approved` (dan `is_active`) yang masuk absensi. Absensi diperbarui saat izin menjadi approved, yaitu saat Direktur approve atau HR verify (alur SKD). Izin approved tidak bisa diedit/dibatalkan, jadi dua titik ini cukup | Selesai (2026-12-07) |
| 6.2 | Izin disimpan sebagai baris di `attendances`: status baru `leave`, kolom baru `id_leave_request`, `id_leave_type`, jam mulai/selesai izin di hari itu, dan `leave_minutes` | Selesai (2026-12-07) |
| 6.3 | Hari libur di dalam rentang izin dilewati (tidak dibuat baris izin), termasuk untuk jenis yang menghitung libur | Selesai (2026-12-07) |
| 6.4 | Izin sehari penuh tanpa punch → status `leave`. Kalau ternyata ada punch, dihitung hadir sesuai punch dan info izin tetap ditampilkan | Selesai (2026-12-07) |
| 6.5 | Izin sebagian hari: menit terlambat dan pulang cepat dikurangi bagian yang tertutup izin; izin sampai jam pulang tanpa check-out tetap `present`; `work_minutes` dikurangi jam izin yang jatuh di antara check-in dan check-out; lembur tidak terpengaruh | Selesai (2026-12-07) |
| 6.6 | Izin sebagian hari tanpa punch sama sekali: baris tampil sebagai izin, tetapi di rekap dihitung tidak hadir | Selesai (2026-12-07) |
| 6.7 | `GET /api/attendances` menyertakan data leave request dan jenisnya, bisa difilter `status=leave` | Selesai (2026-12-07) |
| 6.8 | Rekap periode: `leave_days` dipecah per jenis (daftar dinamis dari master, dengan `is_paid`), ditambah `partial_leave_days` dan `total_leave_minutes`. Sumber data pindah dari `leave_requests` ke baris absensi | Selesai (2026-12-07) |
| 6.9 | `POST /api/attendances/recalculate` juga mengisi baris izin approved yang sudah ada (untuk data lama) | Selesai (2026-12-07) |

Contoh dengan jadwal 08:00–17:00:

| Kasus | Hasil |
| ----- | ----- |
| Izin sehari penuh, tidak ada punch | Status `leave`, tidak terlambat, tidak dihitung tidak hadir |
| Izin 08:00–10:00, check-in 10:10 | Terlambat 10 menit (bukan 130) |
| Izin 13:00–17:00, check-in 07:58, check-out 12:55 | Pulang cepat 5 menit (bukan 245) |
| Izin 13:00–17:00, check-in lalu pergi tanpa check-out | Status `present` |
| Izin 13:00–15:00, check-in 08:00, check-out 17:00 | `work_minutes` dikurangi 120, `leave_minutes` = 120 |

### Catatan pengerjaan Tahap 6

- Ditambah kolom `is_full_day_leave` (izin menutupi seluruh jam kerja terjadwal) untuk membedakan izin penuh dan sebagian hari di rekap. Kolom ditambahkan oleh `npm run db:sync-attendance-late-overtime`, bersama status `leave`.
- Absensi ditulis **di transaksi yang sama** dengan approval leave request (DB1 dan DB2), jadi tidak ada izin approved yang tidak masuk absensi.
- `id_leave_type` di absensi = jenis keputusan HR (`id_hr_decision_leave_type`) kalau ada, selain itu jenis yang diajukan.
- Kalau beberapa izin approved menutupi tanggal yang sama, semua rentangnya dipakai untuk perhitungan; `id_leave_request` merujuk ke izin yang paling awal. Rentang yang tumpang tindih digabung dulu, jadi jam yang sama dihitung sekali (ditemukan saat uji data: izin dobel id 1 dan 8 sempat menghasilkan `leave_minutes` 1080).
- Izin approved lama yang tidak punya jam dianggap sehari penuh mengikuti jadwal.
- Izin sehari penuh dengan punch tetap `is_full_day_leave: true`; menit terlambat dan pulang cepatnya 0 karena seluruh hari tertutup izin.
- Rekap: tanggal di masa depan tidak dihitung, termasuk izin yang sudah direncanakan. `partial_leave_days` menghitung semua hari kerja dengan izin sebagian (dengan atau tanpa punch). `unpaid_leave_days` = izin penuh yang jenisnya `is_paid: false`. Izin lama tanpa jenis masuk `leave_by_type` dengan nama `Other`.
- `POST /api/attendances/recalculate` sekarang membangun ulang setiap hari karyawan yang punya punch, izin approved, **atau** baris absensi; baris yang sudah tidak punya keduanya dihapus.
- **Wajib setelah deploy:** jalankan hitung ulang untuk periode yang ada izin approved-nya, karena rekap sekarang membaca izin dari baris absensi (sebelumnya langsung dari `leave_requests`).

### Uji data di server bersama (2026-12-07)

- Migrasi `db:sync-leave-types` dan `db:sync-attendance-late-overtime` sudah terpasang di kedua DB.
- Hitung ulang 2026-09-01..2026-11-30 di DB1 dan DB2: 32 hari karyawan, hasil kedua DB sama. 3 baris absensi lama diperbarui, dan 19 baris izin baru terbentuk dari 10 izin approved. Akhir pekan dan libur di dalam rentang izin dilewati.
- Karyawan 1, 2026-11-30: check-in 09:58 dengan jadwal id 3 (09:00) menghasilkan terlambat 58 menit.
- Tanggal 2026-09-16 dan 2026-09-18 belum punya jadwal kerja (jadwal pertama berlaku 2026-09-23), jadi terlambat dan lembur 0.
- Izin 15 (11-05..11-09, 12:00–17:00): hari pertama izin sebagian (300 menit), sisanya sehari penuh (480 menit). Di rekap, 11-05 dihitung tidak hadir karena tidak ada punch (sesuai 6.6).
- Perhitungan periode dengan libur asli (transaksi di-rollback, tidak menulis data):
  - Marriage 3 hari mulai Kamis 12-24 → 12-29 (melewati Natal dan akhir pekan).
  - Maternity 3 bulan mulai 2027-01-04 → 2027-04-03.
  - Miscarriage 1 bulan 15 hari → 2027-02-18.
  - Umrah 9 hari (libur dihitung) → 2027-01-01.
- Data di server masih dummy (fitur belum dipakai), jadi data yang tidak rapi tidak dianggap temuan. Contohnya karyawan nonaktif tanpa `termination_date`, izin dobel, dan tipe lama `Sick`.
- ~~Temuan logika yang belum diputuskan: jam mulai izin sebelum jam masuk jadwal (misalnya 08:00 dengan jadwal 09:00) tidak dipotong ke jadwal. Akibatnya `total_hours` dan `leave_minutes` hari pertama lebih 1 jam.~~ **Selesai 2026-12-07:** jam izin dipotong ke jam kerja jadwal di hari itu (`leaveWindowForDate`). Izin yang seluruhnya di luar jam kerja tidak menghasilkan jam izin.
- Izin sehari penuh yang ternyata ada punch: `work_minutes` sekarang dihitung dari punch dan tidak dikurangi jam izin. Sebelumnya hanya tersisa beberapa menit (ditemukan saat data dummy, karyawan 22).

### Data dummy untuk frontend (2026-12-07)

Data uji sebelumnya sudah dibersihkan: 19 baris izin dihapus, dan 3 baris absensi lama dikembalikan persis dari backup.

Script `npm run db:seed-attendance-dummy` membuat data November 2026 di DB1 dan DB2, satu karyawan aktif per kondisi. Untuk menghapusnya: `npm run db:seed-attendance-dummy -- --clean`.
- Data karyawan tidak diubah, hanya dirujuk.
- Punch masuk lewat jalur ingest mesin, ditandai `work_code = DUMMY`. Waktu terakhir mesin terlihat dan IP-nya dikembalikan setelah ingest.
- Leave request dibuat dengan alasan berawalan `[DUMMY]` dan riwayat approval-nya ikut dibuat.
- Di hari selain kondisinya, setiap karyawan hadir normal: masuk sekitar 10 menit sebelum jadwal, pulang beberapa menit setelah jadwal.
- Mesin absen tidak punya punch istirahat, jadi kondisi istirahat tidak dibuat.

| Karyawan | Kondisi | Hasil yang terlihat |
| -------- | ------- | ------------------- |
| 7 | Hadir tepat waktu sebulan penuh | Pembanding, 21 hari hadir |
| 8 | Terlambat 11-03 (jadwal lama 08:00), 11-10, 11-17, 11-24 | 15, 25, 47, 65 menit; `late_days` 4, total 152 |
| 9 | Pulang 16:30 dan 15:45 | Pulang cepat 30 dan 75 menit |
| 10 | Pulang 18:50; pulang 17:20; check-out 17:02 lalu lembur 17:30–20:10 | 1,5 jam; 0 jam (20 menit); 3 jam |
| 11 | Hanya check-in (11-16), hanya check-out (11-25) | `incomplete` |
| 12 | Tidak ada punch 11-09, 11-10, 11-20 | `absent_dates` |
| 13 | Masuk Sabtu 11-21 09:00–13:10 dan Minggu 11-29 08:58–11:40 | `holiday_work_days` 2, lembur 4 jam dan 2,5 jam |
| 14 | Sick Leave 11-12 s/d 11-16 | 3 hari `leave`, akhir pekan dilewati |
| 15 | Izin 09:00–11:00, check-in 11:05 | Terlambat 5 menit, `leave_minutes` 120 |
| 16 | Izin 13:00–17:00, check-in tanpa check-out | `present`, kerja 08:55–13:00 |
| 17 | Izin 13:00–17:00 tanpa punch | Baris `leave`, di rekap tidak hadir |
| 18 | Unpaid Leave 11-23 s/d 11-24 | `unpaid_leave_days` 2 |
| 19 | Marriage Leave mulai 11-26 tanpa tanggal selesai | Selesai otomatis 11-30, 3 hari |
| 20 | Maternity Leave mulai 11-16 | Sampai 2027-02-15; 11 hari izin di rekap November |
| 22 | Izin sehari penuh 11-10 tapi masuk | `present`, info izin tetap ada |
| 23 | Sick Leave (surat rujukan), HR putuskan Annual Leave | `id_leave_type` 3 di absensi |
| 24 | Annual Leave masih `request supervisor` | Tidak masuk absensi; 11-26 dan 11-27 tidak hadir |
| 6 | Mulai kerja 2026-11-23 | Hanya 6 hari kerja dihitung |

## Riwayat keputusan diskusi izin (2026-12-07)

| Kode | Pertanyaan | Keputusan |
| ---- | ---------- | --------- |
| P1 | `type` dibatasi tiga jenis? | Diganti master jenis izin (L1/F1), bukan pembatasan tiga nilai |
| P2 | Izin sehari penuh tapi ada punch | Dihitung hadir, info izin tetap tampil (6.4) |
| P3 | Izin sebagian hari tanpa punch | Tidak hadir di rekap (6.6) |
| P4 | Durasi 0,5 tanpa jam | Tidak berlaku lagi karena jam wajib (5.7) |
| P5 | Izin yang masih diproses ikut absensi? | Tidak, hanya `approved` (6.1) |
| P6 / L5 | Kuota cuti tahunan | Ditunda (5.14) |
| L1 / F1 | Buat master jenis izin? | Ya, dipindah dari konstanta frontend ke database (5.1–5.3) |
| L2 | Arti jam pada izin beberapa hari | Periode bersambung (5.7), sama dengan form frontend |
| L3 / F6 | Data lama `type` teks bebas | Dicocokkan berdasarkan nama, sisanya "Lainnya" (5.12) |
| L4 | Batas hari per pengajuan | Diganti durasi fixed dari master (5.5) |
| M2 / M3 | Tanggal selesai jenis fixed | Dihitung backend, harus persis (5.5) |
| M4 | Komponen bulan | Wajib menghitung libur (5.3) |
| M5 / F4 | `total_hours` | Dihitung backend dari work schedule, boleh ditimpa (5.9) |
| M6 | Field payroll | `is_paid` ditambahkan; `deducts_annual_leave` ditunda bersama kuota |
| M7 | `hr_decision_type` | Merujuk master (5.10) |
| M8 | Alur SKD | Tidak berubah (5.11) |
| F2 | Bug jam izin beberapa hari | Diperbaiki (5.8) |
| F3 | Jam wajib | Ya (5.7) |
| F5 | Durasi jenis tidak fixed diisi manual | Boleh (5.6) |

## Usulan lanjutan

Setiap pertanyaan punya usulan default. Cukup jawab yang tidak setuju.

| No | Usulan | Pertanyaan | Usulan default |
| -- | ------ | ---------- | -------------- |
| U1 | Hari libur (tabel `holidays`, termasuk Sabtu/Minggu) | Bagaimana absensi di hari libur dihitung? | **Disetujui 2026-12-07, selesai (Tahap 4).** Tidak ada terlambat/pulang cepat; seluruh jam kerja (check-in s/d punch keluar terakhir) dihitung lembur, tetap per blok 30 menit |
| U2 | Rekap per karyawan per periode | Perlu endpoint total per periode (hari hadir, tidak lengkap, total menit terlambat, total jam lembur) untuk payroll? | **Disetujui 2026-12-07, selesai (Tahap 4).** Ya, `GET /api/attendances/recap?date_from&date_to`, per karyawan |
| U3 | Hari tidak hadir (`absent`) | Hari kerja tanpa punch sama sekali perlu dicatat sebagai `absent`? | **Disetujui 2026-12-07, selesai (Tahap 4).** Ya, dihitung saat rekap (U2) dari hari kerja (bukan libur) dikurangi hari hadir dan cuti yang disetujui, tanpa membuat baris baru di `attendances` |
| U4 | Integrasi cuti/izin (`leave_requests`) | Cuti/izin yang disetujui menghapus status terlambat/pulang cepat di hari itu? | **Digantikan Tahap 5–6 (disepakati 2026-12-07).** Usulan awal: ya untuk cuti sehari penuh; untuk izin per jam (`start_time`/`end_time`), menit terlambat/pulang cepat dikurangi rentang izin |
| U5 | Toleransi terlambat | Perlu toleransi (misal 5 menit) sebelum dihitung terlambat? | Tidak (0 menit), bisa ditambah sebagai kolom di work schedule bila dibutuhkan |
| U6 | Lembur perlu persetujuan | Apakah lembur baru dihitung kalau ada pengajuan lembur yang disetujui? | Belum; sementara lembur dihitung otomatis dari punch, persetujuan dibahas terpisah |
| U7 | Hitung ulang otomatis saat jadwal berubah | Saat versi jadwal baru dibuat dengan tanggal mundur, rekap dihitung ulang otomatis? | Tidak otomatis; HR memanggil endpoint hitung ulang (Tahap 3) |
| U8 | Shift malam (lewat tengah malam) | Ada shift yang melewati tengah malam? | Tidak ada; work schedule saat ini hanya untuk jam kerja di hari yang sama |
