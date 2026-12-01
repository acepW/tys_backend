# Panduan Frontend: Invoice (Approval, Pembayaran, Faktur Pajak, Revisi, Bukti Potong, Pembatalan)

Invoice penjualan dibuat AR & AP dari pembayaran contract/PO yang sudah dibuka (incoming), di-submit, lalu di-approve SPV FAT Internal (tanpa upload file). Setelah itu Sales bisa meminta Faktur Pajak (FP), meminta revisi tax, mengajukan pembatalan atau konversi 50% (selama belum ada pembayaran dan FP belum diminta), atau meng-upload bukti bayar dari klien yang kemudian diverifikasi AR & AP sampai invoice lunas. Invoice yang dipotong PPh 23 / PPh 4(2) baru selesai (`paid & clear`) setelah bukti potongnya diterima AR & AP. Semua endpoint berawalan `/api/invoices` dan memakai cookie login yang sama seperti endpoint lain.

Alur ini mengikuti dokumen kebutuhan "Kebutuhan Sistem - FAT Internal". Progres per poin dokumen ada di [invoice-approval-fat.md](invoice-approval-fat.md).

## Konsep singkat

### Alur status invoice (`status`)

```text
pending ─submit─► on verification ─approve──────────────► waiting for payment ◄──────────────────┐
                         └─reject─► rejected / cancelled       │          │                       │ belum lunas
                                                               │          │ Sales upload bukti bayar
                                                               │          ▼                       │
                                                               │   payment verification ─terima───┤
                                                               │          │ tolak                 │ lunas
                                                               │          ▼                       ▼
                                                               │   payment proof rejected        lunas: ada PPh 23 / PPh 4(2)? ─tidak─► paid & clear
                                                               │     (Sales upload ulang)          │ ya
                                                               │                                   ▼
                                                               │                        paid waiting wht ─Sales upload bukti potong─► wht verification
                                                               │                        (AR & AP tolak ─► wht rejected ─Sales upload ulang─► wht verification)
                                                               │                        (AR & AP terima semua bukti potong ─► paid & clear)
                                                               │
                                                               └─ Sales minta revisi ─► revision requested ─AR & AP revisi pajak─► waiting for revision
                                                                  (AR & AP tolak permintaan ─► waiting for payment)     (SPV tolak ─► revision requested)
                                                                                                                        (SPV approve ─► waiting for payment)

Pembatalan / konversi 50% (dari waiting for payment, belum ada bukti bayar dan FP belum diminta):

waiting for payment ─Sales ajukan─► cancellation requested ─AR & AP approve─► cancellation reviewed ─SPV approve─► cancellation verified ─Direktur approve─► cancelled
                                    (ditolak di tahap mana pun ─► waiting for payment)                                    (konversi: invoice baru 50% dibuat sebagai pending, lalu submit AR & AP ─► on verification ─SPV approve─► waiting for payment)

Pembatalan invoice yang sudah bayar / FP sudah diminta atau terbit (sejak 2026-11-24):

status sebelumnya ─Sales ajukan─► paid cancellation in progress ─(AR & AP, SPV, Wakil Direktur, Direktur, lalu pengalihan / refund)─► cancelled
                                  (pengajuan ditarik ─► status sebelumnya)
```

| Status                   | Arti                                                     | Siapa yang beraksi | Tombol yang tampil                 |
| ------------------------ | -------------------------------------------------------- | ------------------ | ---------------------------------- |
| `pending`                | Draft invoice dibuat AR & AP                             | AR & AP            | Edit, Submit                       |
| `on verification`        | Menunggu SPV FAT Internal / Manager                      | SPV FAT Internal   | Approve, Reject                    |
| `waiting for payment`    | Invoice bisa di-download Sales, menunggu klien membayar  | Sales              | Upload Bukti Bayar, Minta Revisi, Cancel Invoice |
| `payment verification`   | Bukti bayar sedang dicek AR & AP                         | AR & AP            | Terima, Tolak                      |
| `payment proof rejected` | Bukti bayar ditolak AR & AP (alasan di riwayat)          | Sales              | Upload Ulang Bukti Bayar           |
| `revision requested`     | Sales minta revisi tax, menunggu AR & AP                 | AR & AP            | Revisi Pajak, Tolak Permintaan     |
| `waiting for revision`   | Hasil revisi menunggu SPV FAT Internal                   | SPV FAT Internal   | Approve Revisi, Reject Revisi      |
| `paid waiting wht`       | Lunas, menunggu bukti potong PPh dari klien              | Sales              | Upload Bukti Potong                |
| `wht verification`       | Bukti potong sedang dicek AR & AP                        | AR & AP            | Terima, Tolak (per bukti potong)   |
| `wht rejected`           | Bukti potong ditolak AR & AP (alasan dan screenshot di riwayat) | Sales       | Upload Ulang Bukti Potong          |
| `paid & clear`           | Lunas dan bukti potong (kalau ada) sudah diterima        | -                  | Tidak ada                          |
| `rejected`               | Ditolak SPV karena salah PPh/PPN, kembali ke AR & AP     | AR & AP            | Edit, Submit (ulang)               |
| `cancellation requested` | Pembatalan/konversi diajukan Sales, menunggu AR & AP     | AR & AP            | Approve, Reject Pembatalan         |
| `cancellation reviewed`  | Disetujui AR & AP, menunggu SPV FAT Internal             | SPV FAT Internal   | Approve, Reject Pembatalan         |
| `cancellation verified`  | Disetujui SPV, menunggu Direktur                         | Direktur           | Approve, Reject Pembatalan         |
| `paid cancellation in progress` | Invoice yang sudah bayar / FP-nya sudah diminta sedang dibatalkan (sejak 2026-11-24). Semua aksi invoice lain ditolak | Lihat pengajuannya | Tidak ada; tampilkan tautan ke pengajuan ([invoice-cancellation-paid-frontend.md](invoice-cancellation-paid-frontend.md)) |
| `cancelled`              | Ditolak SPV karena CT/PO di-addendum/batal/revisi, atau pembatalan/konversi di-approve Direktur, atau pembatalan invoice yang sudah bayar selesai | - | Tidak ada              |

- `paid & clear` dan `cancelled` adalah status akhir. Status `paid` sudah tidak dipakai; invoice lama yang `paid` dipindahkan ke `paid & clear`.
- SPV memilih jenis reject (`reject_type`): `tax` → `rejected`, AR & AP memperbaiki lalu submit ulang ke `on verification`; `ct/po cancelled` → `cancelled`, Sales membuat request invoice baru dari CT/PO yang sudah diubah. Lihat bagian 5.
- Tombol **Request Faktur Pajak** tidak tergantung status di atas. Lihat bagian berikut.

### Final Invoice dan Faktur Pajak (`tax_invoice_status`)

Saat SPV approve, invoice masih **Proforma** (`is_final === false`). AR & AP menerbitkan **Final Invoice** (`file_final_invoice`) bersama Faktur Pajak (FP). Keduanya punya status sendiri di kolom `tax_invoice_status`, terpisah dari `status`, karena bisa berjalan bersamaan dengan pembayaran. Nomor invoice tidak berubah.

```text
none ─Sales request FP (1x) / bukti bayar pertama diterima─► requested ─AR & AP upload Final Invoice + FP─► issued (is_final = true)
```

| `tax_invoice_status` | Arti                                              | Tombol yang tampil              |
| -------------------- | ------------------------------------------------- | ------------------------------- |
| `none`               | Final Invoice dan FP belum diminta                | Request Faktur Pajak (Sales)    |
| `requested`          | Menunggu AR & AP meng-upload Final Invoice (dan FP) | Upload Final Invoice & Faktur Pajak (AR & AP) |
| `issued`             | Final Invoice (dan FP) sudah terbit, bisa di-download | Download Final Invoice / Faktur Pajak |
| `cancelled`          | FP dibatalkan karena invoice dibatalkan setelah FP terbit (sejak 2026-11-24) | Download FP lama, tandai batal |

- **Hanya invoice dengan PPN** (`tax_ppn === true`) yang butuh FP. Invoice tanpa PPN tetap butuh Final Invoice, tetapi tidak bisa di-request Sales (tombol Request FP disembunyikan).
- Sales bisa request FP **satu kali**, kapan pun setelah invoice di-approve SPV (termasuk saat bukti bayar sedang dicek), selama `tax_invoice_status === "none"`. Final Invoice ikut diterbitkan saat itu, walaupun belum ada pembayaran.
- Kalau belum di-request, `tax_invoice_status` otomatis menjadi `requested` saat bukti bayar pertama **diterima** AR & AP. Ini berlaku untuk invoice ber-PPN (Final Invoice + FP) maupun tanpa PPN (Final Invoice saja).
- Mengubah `status` tidak mengubah `tax_invoice_status`, dan sebaliknya.
- Pengecualian (sejak 2026-11-10): kalau SPV meng-approve revisi ~~PPh~~ pajak pada invoice yang sudah Final, `tax_invoice_status` kembali menjadi `requested` sementara `is_final` tetap `true`, karena total pada file Final Invoice sudah berubah. AR & AP meng-upload ulang Final Invoice; FP tetap berlaku kalau PPN tidak berubah. Selama masa ini tombol yang tampil adalah Upload, bukan Download.
- Revisi PPN (sejak 2026-11-18), berlaku saat SPV approve revisi:
  - PPN dihapus dan FP sudah terbit: `tax_invoice_no`, `tax_invoice_date`, dan `tax_invoice_attachment` dikosongkan. Nomor FP lama tercatat di catatan riwayat `revision approved`. Form upload ulang cukup berisi Final Invoice.
  - PPN dihapus saat FP baru diminta (belum Final): `tax_invoice_status` kembali `none`.
  - PPN ditambahkan ke invoice yang sudah Final: form upload ulang wajib berisi nomor, tanggal, dan file FP baru.

### Bayar sebagian

Satu invoice boleh dibayar beberapa kali. Setiap bukti bayar diverifikasi satu per satu:

- Kalau bukti bayar **diterima** dan totalnya **belum** menutup tagihan, invoice kembali ke `waiting for payment` supaya Sales bisa upload pembayaran berikutnya.
- Kalau totalnya **sudah** menutup tagihan, invoice menjadi `paid waiting wht` (ada PPh 23 / PPh 4(2), lihat bagian 10) atau `paid & clear`.
- Kalau bukti bayar **ditolak**, invoice menjadi `payment proof rejected`. Bukti yang ditolak tetap tersimpan sebagai riwayat. Upload ulang membuat baris baru.

Angka yang dipakai:

| Field            | Isi                                                                 |
| ---------------- | ------------------------------------------------------------------- |
| `total`          | Total tagihan, sudah dikurangi PPh (`sub_total + ppn − pph − pp_20 − pph_4_ayat_2`) |
| `payment_amount` | Jumlah semua bukti bayar yang sudah **diterima**                    |
| Sisa tagihan     | `total − payment_amount` (hitung di frontend)                       |

Semua angka uang dikirim backend sebagai **string** (`"10000000"`). Ubah ke angka sebelum dihitung atau diformat.

### Revisi tax

Revisi dipakai kalau ada perubahan pajak (PPN atau PPh) yang baru diinfokan klien. Aturannya:

- Hanya bisa diminta saat `waiting for payment` dan **belum ada bukti bayar yang diterima** (`payment_amount` kosong atau 0).
- Sales wajib mengisi alasan dan melampirkan bukti chat klien.
- ~~AR & AP hanya bisa mengubah **PPh** (`tax_pph_23`, `tax_pp_20`, `tax_pph_4_ayat_2`). PPN tidak berubah, jadi nomor invoice dan FP tetap sama.~~ *(Diubah 2026-11-18.)* AR & AP bisa mengubah **semua pajak**: `tax_ppn`, `tax_pph_23`, `tax_pp_20`, dan `tax_pph_4_ayat_2`. Nomor invoice tetap sama. FP tetap berlaku kalau PPN tidak berubah; dampak perubahan PPN ke FP ada di bagian Final Invoice dan Faktur Pajak di atas. Backend menghitung ulang `pph`, `pp_20`, `pph_4_ayat_2`, dan `total`. `ppn` hanya dihitung ulang kalau centang PPN berubah.

### Tombol mana yang tampil: flag dari backend

Setiap invoice di response list dan detail membawa:

| Field                       | Isi                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| `is_can_approve_reject`     | `true` kalau user login boleh melakukan aksi di `status` invoice saat ini (submit, approve, upload bukti bayar, verifikasi, revisi, dst.) |
| `action_label`              | Aksi yang ditunggu di `status` itu, misalnya `Upload Payment Proof Invoice`. `null` kalau tidak menunggu aksi |
| `is_can_upload_tax_invoice` | `true` kalau user login boleh meng-upload Final Invoice dan FP (`tax_invoice_status === "requested"`) |
| `tax_invoice_action_label`  | `Upload Final Invoice & Tax Invoice (FP)` saat diminta, selain itu `null`                     |

**Tampilkan tombol aksi hanya kalau flag-nya `true`**, lalu pilih tombolnya berdasarkan status (lihat bagian 3). Siapa yang boleh beraksi diatur admin di approval flow, jadi frontend tidak perlu mengecek role sendiri.

> Untuk sementara semua aksi invoice di-set ke posisi **Developer** (untuk testing). Login dengan user posisi lain akan mendapat flag `false`.

Tombol **Request Faktur Pajak** dan **Minta Revisi** memakai `is_can_approve_reject` saat `status === "waiting for payment"`. Saat status lain (misalnya `payment verification`), tombol Request FP boleh tetap ditampilkan untuk Sales selama `tax_invoice_status === "none"`. Backend mengecek bahwa user adalah Sales.

### Verification progress

`verification_progress` adalah riwayat aksi untuk timeline. Isinya **aksi yang dilakukan**, bukan status berikutnya:

| `status` di progress        | Kapan                                                    |
| --------------------------- | -------------------------------------------------------- |
| `created`                   | Invoice dibuat                                           |
| `submitted`                 | AR & AP submit                                           |
| `approved`                  | SPV approve (invoice langsung `waiting for payment`)     |
| `rejected`                  | SPV reject karena pajak, kembali ke AR & AP (alasan di `note`) |
| `cancelled`                 | SPV reject karena CT/PO berubah, invoice batal (alasan di `note`) |
| `payment uploaded`          | Sales upload bukti bayar                                 |
| `payment accepted`          | AR & AP menerima bukti bayar                             |
| `payment rejected`          | AR & AP menolak bukti bayar (alasan di `note`)           |
| `tax invoice requested`     | FP diminta Sales, atau otomatis setelah bukti bayar diterima |
| `tax invoice issued`        | AR & AP meng-upload Final Invoice + FP                   |
| `final invoice requested`   | Final Invoice otomatis diminta setelah bukti bayar diterima (invoice tanpa PPN) |
| `final invoice issued`      | AR & AP meng-upload Final Invoice (invoice tanpa PPN)    |
| `revision requested`        | Sales minta revisi (alasan di `note`, bukti chat di `revision_attachment`) |
| `revision request rejected` | AR & AP menolak permintaan revisi (alasan di `note`)     |
| `revised`                   | AR & AP merevisi pajak (PPN/PPh)                         |
| `revision approved`         | SPV approve revisi                                       |
| `revision rejected`         | SPV menolak revisi, kembali ke AR & AP (alasan di `note`) |
| `cancellation requested`    | Sales mengajukan pembatalan atau konversi 50% (jenis dan alasan di `note`) |
| `cancellation reviewed`     | AR & AP approve pembatalan                               |
| `cancellation verified`     | SPV FAT Internal approve pembatalan                      |
| `cancellation rejected`     | Pembatalan ditolak (`note` diawali siapa yang menolak), invoice kembali `waiting for payment` |
| `cancelled`                 | Juga: Direktur approve pembatalan penuh                  |
| `converted`                 | Direktur approve konversi; `note` menyebut nomor invoice baru |

Invoice baru hasil konversi diawali progress `created` yang menyebut nomor invoice lama.

Invoice lama bisa masih punya progress `signing`, `waiting for payment`, atau `paid` dari alur sebelumnya. Tampilkan apa adanya.

Riwayat untuk bukti potong:

| `status` di progress | Kapan                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `wht uploaded`       | Sales upload bukti potong                                                                     |
| `wht accepted`       | AR & AP menerima bukti potong                                                                 |
| `wht rejected`       | AR & AP menolak bukti potong (alasan di `note`, diawali jenis PPh; screenshot di `wht_reject_attachment`) |
| `paid & clear`       | Invoice selesai: lunas tanpa bukti potong, atau semua bukti potong sudah diterima             |

## Endpoint

| Aksi                       | Method & endpoint                                 | Syarat                                         |
| -------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| List                       | `GET /api/invoices`                               | Filter: `status`, `id_company`, `id_customer`, `id_contract`, `id_pre_order`, `id_quotation`, `source_type`, `search`, `page`, `limit` |
| Detail                     | `GET /api/invoices/:id`                           |                                                |
| Daftar incoming            | `GET /api/invoices/incoming`                      | Query: `status` (`incoming`/`history`), `source_type` (`all`/`contract`/`pre_order`), `search`, `page`, `limit` |
| Nomor invoice berikutnya   | `GET /api/invoices/no/documents`                  |                                                |
| Buat dari incoming         | `POST /api/invoices/from-incoming`                |                                                |
| Edit draft                 | `PUT /api/invoices/:id`                           | `status` = `pending` / `rejected`              |
| Submit                     | `PATCH /api/invoices/submit/:id`                  | `status` = `pending` / `rejected`              |
| Approve                    | `PATCH /api/invoices/approve/:id`                 | `status` = `on verification`                   |
| Reject                     | `PATCH /api/invoices/reject/:id`                  | `status` = `on verification`                   |
| Upload bukti bayar         | `PATCH /api/invoices/upload-payment/:id`          | `status` = `waiting for payment` / `payment proof rejected` |
| Terima bukti bayar         | `PATCH /api/invoices/payment-accept/:id`          | `status` = `payment verification`              |
| Tolak bukti bayar          | `PATCH /api/invoices/payment-reject/:id`          | `status` = `payment verification`              |
| Request faktur pajak       | `PATCH /api/invoices/tax-invoice-request/:id`     | `tax_ppn`, `tax_invoice_status` = `none`, sudah di-approve SPV |
| Upload Final Invoice + FP  | `PATCH /api/invoices/tax-invoice/:id`             | `tax_invoice_status` = `requested`             |
| Minta revisi               | `PATCH /api/invoices/revision-request/:id`        | `status` = `waiting for payment`, belum ada pembayaran diterima |
| Tolak permintaan revisi    | `PATCH /api/invoices/revision-request-reject/:id` | `status` = `revision requested`                |
| Revisi pajak               | `PATCH /api/invoices/revise/:id`                  | `status` = `revision requested`                |
| Approve revisi             | `PATCH /api/invoices/revision-approve/:id`        | `status` = `waiting for revision`              |
| Reject revisi              | `PATCH /api/invoices/revision-reject/:id`         | `status` = `waiting for revision`              |
| Upload bukti potong        | `PATCH /api/invoices/:id/withholding-taxes/:whtId/upload` | Bukti potong `waiting` / `rejected`, invoice `paid waiting wht` / `wht verification` / `wht rejected` |
| Terima bukti potong        | `PATCH /api/invoices/:id/withholding-taxes/:whtId/accept` | Bukti potong `verification`              |
| Tolak bukti potong         | `PATCH /api/invoices/:id/withholding-taxes/:whtId/reject` | Bukti potong `verification`              |
| Ajukan pembatalan/konversi | `PATCH /api/invoices/cancellation-request/:id`    | `status` = `waiting for payment`, belum ada bukti bayar, `tax_invoice_status` = `none`, bukan invoice hasil konversi |
| Approve pembatalan         | `PATCH /api/invoices/cancellation-approve/:id`    | `status` = `cancellation requested` / `reviewed` / `verified` |
| Reject pembatalan          | `PATCH /api/invoices/cancellation-reject/:id`     | `status` = `cancellation requested` / `reviewed` / `verified` |
| Preview pembatalan invoice yang sudah bayar | `GET /api/invoices/:id/paid-cancellation/preview` | Lihat [invoice-cancellation-paid-frontend.md](invoice-cancellation-paid-frontend.md) |
| Ajukan pembatalan invoice yang sudah bayar | `PATCH /api/invoices/paid-cancellation-request/:id` | Ada pembayaran diterima ≥ 50% total atau FP sudah diminta/terbit; approval lanjut di `/api/invoice-paid-cancellations` |
| Bayar dari deposit Credit Note | `PATCH /api/invoices/credit-note-payment/:id`    | `status` = `waiting for payment` / `payment proof rejected` |

Semua aksi `PATCH` mengembalikan detail invoice terbaru (bentuknya sama dengan `GET /api/invoices/:id`), jadi halaman detail bisa langsung di-refresh dari response.

### Upload file

File di-upload dulu, lalu metadata hasilnya dikirim ke endpoint invoice.

| Endpoint                               | Form-data key     | Response `data`        |
| -------------------------------------- | ----------------- | ---------------------- |
| `POST /api/uploads/invoice/single`     | `file`            | Satu objek file        |
| `POST /api/uploads/invoice/multiple`   | `files` (maks. 5) | Array objek file       |

```json
{
  "success": true,
  "data": {
    "url": "/files/invoice/1761700000000-bukti-transfer.pdf",
    "mime_type": "application/pdf",
    "size": 120345,
    "original_name": "bukti-transfer.pdf",
    "stored_name": "1761700000000-bukti-transfer.pdf"
  }
}
```

Untuk field berbentuk **array file** (`payment_proof`, `tax_invoice_attachment`, `file_final_invoice`, `revision_attachment`, `withholding_tax_receipt`, `wht_reject_attachment`, dan sejak 2026-11-24 `cancellation_attachment`, `refund_letter`, `tax_return_note`, `transfer_proof`, `reject_attachment` di pembatalan invoice yang sudah bayar), kirim objek ini apa adanya.

## 1. Buat dan edit invoice (AR & AP)

1. Tampilkan daftar dari `GET /api/invoices/incoming?status=incoming`.
2. Ambil nomor dari `GET /api/invoices/no/documents`.
3. Kirim `POST /api/invoices/from-incoming`:

```json
{
  "incoming_invoice_ids": [12, 13],
  "invoice_no": "INV-TYSCG-2026-0005",
  "date": "2026-10-29",
  "due_date": "2026-11-29",
  "tax_ppn": true,
  "tax_pph_23": true,
  "tax_pp_20": false,
  "tax_pph_4_ayat_2": false,
  "note": "Termin 1"
}
```

| Field                      | Wajib | Keterangan                                                         |
| -------------------------- | ----- | ------------------------------------------------------------------ |
| `incoming_invoice_ids`     | Ya    | ID dari daftar incoming. Semua harus dari satu pembayaran yang sama |
| `invoice_no`               | Ya    |                                                                    |
| `date`                     | Ya    |                                                                    |
| `due_date`                 | Tidak |                                                                    |
| `tax_ppn`, `tax_pph_23`, `tax_pp_20`, `tax_pph_4_ayat_2` | Tidak | Boolean. Halaman 1 di dokumen FAT: cek tax  |
| `note`                     | Tidak |                                                                    |
| `incoming_debit_note_ids`  | Tidak | Halaman 2 di dokumen FAT: debit note. Kalau diisi, `debit_note_data.debit_note_no` wajib |
| `debit_note_data`          | Tidak | `{ "debit_note_no": "...", "date": "...", "note": "..." }`        |

Hasil: invoice berstatus `pending`.

`PUT /api/invoices/:id` hanya bisa selama `pending`, atau `rejected` (ditolak SPV karena pajak). Setelah di-approve, perubahan tax harus lewat revisi (bagian 9). ~~Field `status`, `tax_invoice_status`, `reject_type`, `is_final`, `final_at`, dan `file_final_invoice` di body `PUT` diabaikan.~~

*(Diubah 2026-11-18.)* Edit draft hanya mengubah field yang diisi user saat create:

```json
{
  "date": "2026-11-01",
  "due_date": "2026-12-01",
  "note": "Termin 1",
  "tax_ppn": true,
  "tax_pph_23": true,
  "tax_pp_20": false,
  "tax_pph_4_ayat_2": false
}
```

Semua field opsional. Field yang tidak dikirim tetap memakai nilai lama.

| Field                                                    | Keterangan                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| `date`                                                   | Tanggal invoice. Kalau dikirim, harus tanggal valid (tidak boleh kosong) |
| `due_date`                                               | Jatuh tempo. `null` atau `""` mengosongkannya                |
| `note`                                                   | Teks. `null` atau `""` mengosongkannya                       |
| `tax_ppn`, `tax_pph_23`, `tax_pp_20`, `tax_pph_4_ayat_2` | Boolean                                                      |

- Backend menghitung ulang `ppn`, `pph`, `pp_20`, `pph_4_ayat_2`, dan `total` dari `sub_total` dengan tarif pajak aktif, sama seperti saat create.
- Field lain di body diabaikan, termasuk `invoice_no`, nominal, dan `invoice_services`. Rincian jasa dan `sub_total` tetap mengikuti termin CT/PO. ~~Sebelumnya hampir semua kolom bisa ditimpa, dan `invoice_services` yang tidak dikirim membuat rincian jasa terhapus.~~
- Debit note yang dibuat bersama invoice tidak ikut berubah.

## 2. List dan detail

`proforma_invoice_no` adalah `invoice_no` dengan sisipan `PRO` setelah nomor urut, misalnya `006/INV/TYS/XI/2026` menjadi `006/PRO/INV/TYS/XI/2026`. ~~Sebelumnya: `invoice_no` dengan awalan `PRO-`.~~ *(Diubah 2026-11-18.)* Nilainya dihitung otomatis di response dan selalu mengikuti `invoice_no`, jadi tidak perlu dikirim saat create atau update.

`GET /api/invoices/:id` (potongan field yang relevan untuk alur ini):

```json
{
  "success": true,
  "code": 200,
  "message": "Invoice retrieved successfully",
  "data": {
    "id": 21,
    "invoice_no": "005/INV/TYSCG/XI/2026",
    "proforma_invoice_no": "005/PRO/INV/TYSCG/XI/2026",
    "status": "waiting for payment",
    "tax_ppn": true,
    "tax_pph_23": true,
    "sub_total": "9174312",
    "ppn": "1009174",
    "pph": "183486",
    "total": "10000000",
    "payment_amount": "6000000",
    "payment_date": "2026-10-29T00:00:00.000Z",
    "payment_method": "transfer",
    "file_invoice": "/files/invoice/1761600000000-inv-0005.pdf",
    "is_final": false,
    "final_at": null,
    "file_final_invoice": [],
    "reject_type": null,
    "tax_invoice_status": "requested",
    "tax_invoice_no": null,
    "tax_invoice_date": null,
    "tax_invoice_attachment": [],
    "is_can_approve_reject": true,
    "action_label": "Upload Payment Proof Invoice",
    "is_can_upload_tax_invoice": false,
    "tax_invoice_action_label": "Upload Final Invoice & Tax Invoice (FP)",
    "payments": [
      {
        "id": 4,
        "amount": "6000000",
        "transfer_date": "2026-10-29T00:00:00.000Z",
        "bank_name": "BCA",
        "payment_method": "transfer",
        "status": "accepted",
        "note": "Termin 1",
        "verification_note": "Sesuai",
        "verified_at": "2026-10-29T05:00:00.000Z",
        "user_create": { "id": 5, "name": "Sales A", "email": "sales@example.com" },
        "user_verify": { "id": 7, "name": "AR AP", "email": "arap@example.com" },
        "payment_proof": [ { "id": 91, "original_name": "bukti-1.pdf", "url": "/files/invoice/...", "mime_type": "application/pdf", "size": 98000 } ]
      }
    ],
    "verification_progress": [
      { "id": 101, "status": "created", "note": "Invoice created from incoming payment list", "user": { "id": 7, "name": "AR AP" }, "revision_attachment": [] },
      { "id": 102, "status": "submitted", "note": "Invoice submitted", "user": { "id": 7, "name": "AR AP" }, "revision_attachment": [] },
      { "id": 103, "status": "approved", "note": "Invoice approved", "user": { "id": 8, "name": "SPV FAT" }, "revision_attachment": [] },
      { "id": 104, "status": "payment uploaded", "note": "Termin 1", "user": { "id": 5, "name": "Sales A" }, "revision_attachment": [],
        "attachments": [ { "id": 140, "category": "payment_proof", "original_name": "bukti-1.pdf", "url": "/files/invoice/...", "mime_type": "application/pdf", "size": 98000 } ] },
      { "id": 105, "status": "payment accepted", "note": "Sesuai", "user": { "id": 7, "name": "AR AP" }, "revision_attachment": [], "attachments": [] },
      { "id": 106, "status": "tax invoice requested", "note": "Tax invoice requested automatically after a payment was accepted", "user": { "id": 7, "name": "AR AP" }, "revision_attachment": [] }
    ]
  }
}
```

Catatan field:

- `payments` dan `revision_attachment` di riwayat **hanya ada di detail** (`GET /:id`), tidak di list. `payments` diurutkan dari yang paling lama.
- `payments[].status`: `verification` (sedang dicek), `accepted` (diterima), `rejected` (ditolak, alasan di `verification_note`).
- `payment_amount`, `payment_date`, dan `payment_method` di invoice adalah ringkasan: total yang diterima, plus tanggal dan metode pembayaran terakhir yang diterima.
- `file_invoice` tidak lagi diisi, baik saat SPV approve maupun approve revisi. Field ini hanya terisi untuk invoice lama.
- `revision_attachment` berisi bukti chat klien, hanya ada pada riwayat `revision requested`.
- `wht_reject_attachment` berisi screenshot penolakan bukti potong, hanya ada pada riwayat `wht rejected`.
- `attachments` (sejak 2026-12-01, hanya di detail) berisi **semua file milik satu langkah riwayat**, apa pun category-nya. Bedakan jenisnya lewat `category`. Pakai field ini untuk menampilkan file di timeline:

  | Status riwayat                                              | `category` di `attachments`                                    |
  | ----------------------------------------------------------- | -------------------------------------------------------------- |
  | `payment uploaded`                                          | `payment_proof`                                                |
  | `payment accepted` (pembayaran dari credit note/deposit)    | `payment_proof`                                                |
  | `tax invoice issued` / `final invoice issued`               | `file_final_invoice`, `tax_invoice_attachment` (invoice ber-PPN) |
  | `wht uploaded`                                              | `withholding_tax_receipt`                                      |
  | `wht rejected`                                              | `wht_reject_attachment`                                        |
  | `revision requested`                                        | `revision_attachment`                                          |
  | `cancellation requested`                                    | `cancellation_attachment`                                      |
  | `paid cancellation requested` / `paid cancellation resubmitted` | `cancellation_attachment`, `refund_letter`, `tax_return_note` |
  | `paid cancellation rejected`                                | `paid_cancellation_reject_attachment`                          |
  | `paid cancellation completed` (transfer)                    | `transfer_proof`                                               |

  File di riwayat adalah salinan saat langkah itu terjadi. Kalau file aslinya diganti (misalnya bukti potong di-upload ulang setelah ditolak, atau Final Invoice di-upload ulang setelah revisi), file versi lama tetap ada di riwayat langkah sebelumnya. Riwayat yang dibuat sebelum 2026-12-01 tidak punya `attachments`, kecuali tiga lampiran langsung di atas (`revision_attachment`, `wht_reject_attachment`, `paid_cancellation_reject_attachment`). `revision_attachment` dan `wht_reject_attachment` tetap dikirim seperti sebelumnya. Detail paid cancellation (`progress`) juga memuat `attachments`.
- `withholding_taxes` (hanya di detail): satu baris per jenis PPh yang wajib bukti potong. Lihat bagian 10.
- `cancellations`, `converted_from`, dan `converted_to` (hanya di detail): riwayat pengajuan pembatalan/konversi dan invoice asal/hasil konversi. Lihat bagian 11.

## 3. Aturan tombol

Tombol aksi status hanya tampil kalau `is_can_approve_reject === true`:

| `status`                 | Tampilkan                                                 |
| ------------------------ | --------------------------------------------------------- |
| `pending`                | **Edit**, **Submit**                                      |
| `rejected`               | **Edit**, **Submit Ulang**. Tampilkan alasan SPV dari riwayat `rejected` terakhir |
| `on verification`        | **Approve** (modal: catatan) dan **Reject** (modal: jenis reject + alasan) |
| `waiting for payment`    | **Upload Bukti Bayar**. **Minta Revisi** hanya kalau `payment_amount` kosong atau 0. **Cancel Invoice** hanya kalau `payments` kosong, `tax_invoice_status === "none"`, dan `id_invoice_converted_from` kosong (bagian 11) |
| `cancellation requested`, `cancellation reviewed`, `cancellation verified` | **Approve Pembatalan** (modal: catatan) dan **Reject Pembatalan** (modal: alasan). Tampilkan jenis, alasan, bukti, dan pilihan debit note dari `cancellations` terakhir |
| `payment proof rejected` | **Upload Ulang Bukti Bayar**. Tampilkan juga alasan penolakan dari `verification_note` pembayaran terakhir |
| `payment verification`   | **Terima** dan **Tolak** (modal: alasan). Tampilkan pembayaran dengan `status === "verification"` untuk dicek |
| `revision requested`     | **Revisi Pajak** (form bagian 9b) dan **Tolak Permintaan** (modal: alasan). Tampilkan alasan dan bukti chat dari riwayat `revision requested` terakhir |
| `waiting for revision`   | **Approve Revisi** (modal: catatan) dan **Reject Revisi** (modal: alasan) |
| `paid waiting wht`, `wht rejected` | **Upload Bukti Potong** pada setiap baris `withholding_taxes` yang `waiting` / `rejected`. Untuk `rejected`, tampilkan `note_reject` dan screenshot dari riwayat `wht rejected` terakhir |
| `wht verification`       | **Terima** (modal: checklist 14 item + catatan opsional, nomor, masa pajak, tanggal) dan **Tolak** (modal: checklist 14 item + catatan per item, alasan, screenshot) pada setiap baris `withholding_taxes` yang `verification` |

Tombol Faktur Pajak:

| Kondisi                                                                 | Tampilkan                          |
| ----------------------------------------------------------------------- | ---------------------------------- |
| `tax_ppn === true`, `tax_invoice_status === "none"`, `status` bukan `pending` / `on verification` / `rejected` / `cancelled` / `cancellation requested` / `cancellation reviewed` / `cancellation verified`, user Sales | **Request Faktur Pajak** |
| `is_can_upload_tax_invoice === true`                                    | **Upload Final Invoice & Faktur Pajak** (tanpa field FP kalau `tax_ppn === false`) |
| `tax_invoice_status === "issued"`                                       | **Download Final Invoice** (`file_final_invoice`), dan untuk invoice ber-PPN **Download Faktur Pajak** (`tax_invoice_attachment`) beserta nomor/tanggal FP |

Sejak status `waiting for payment`, Sales bisa membuka invoice Proforma. Kalau `file_invoice` terisi (invoice lama), tampilkan tombol download-nya. Setelah `is_final === true`, tampilkan label "Final" dan tombol download `file_final_invoice`.

## 4. Submit (AR & AP)

```http
PATCH /api/invoices/submit/21
```

```json
{ "note": "Tax dan debit note sudah dicek" }
```

`note` opsional. Hasil: `on verification`. Endpoint yang sama dipakai untuk submit ulang invoice `rejected` setelah AR & AP memperbaiki pajaknya.

## 5. Approve dan reject (SPV FAT Internal)

Approve tidak meng-upload file:

```http
PATCH /api/invoices/approve/21
```

```json
{ "note": "Sesuai" }
```

- `note` opsional. `file_invoice` yang dikirim ke endpoint ini diabaikan.
- Hasil: langsung `waiting for payment`.

Reject:

```http
PATCH /api/invoices/reject/21
```

```json
{ "reject_type": "tax", "note": "PPh 23 belum dihitung" }
```

| `reject_type`     | Kapan                                                        | Hasil                                                                 |
| ----------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| `tax` (default)   | Salah PPh / PPN                                              | `rejected`: kembali ke AR & AP untuk diedit dan di-submit ulang        |
| `ct/po cancelled` | CT/PO di-addendum, dibatalkan, atau direvisi sehingga isi invoice berubah | `cancelled` (status akhir): Sales membuat request invoice baru |

`note` opsional tetapi sebaiknya diwajibkan di form. `reject_type` tersimpan di invoice untuk ditampilkan di detail.

## 6. Upload bukti bayar (Sales)

```http
PATCH /api/invoices/upload-payment/21
```

```json
{
  "amount": 6000000,
  "transfer_date": "2026-10-29",
  "payment_method": "transfer",
  "bank_name": "BCA",
  "note": "Termin 1",
  "payment_proof": [
    {
      "original_name": "bukti-transfer.pdf",
      "stored_name": "1761700000000-bukti-transfer.pdf",
      "url": "/files/invoice/1761700000000-bukti-transfer.pdf",
      "mime_type": "application/pdf",
      "size": 120345
    }
  ]
}
```

| Field            | Wajib                | Label di form      | Keterangan                                                        |
| ---------------- | -------------------- | ------------------ | ----------------------------------------------------------------- |
| `amount`         | Ya                   | Nominal            | Bilangan bulat > 0, maksimal sisa tagihan                         |
| `transfer_date`  | Ya                   | Tanggal Transfer   | Format `YYYY-MM-DD`                                               |
| `payment_method` | Tidak                | Metode Pembayaran  | `transfer` (default) atau `cash`                                  |
| `bank_name`      | Ya, kalau `transfer` | Nama Bank Penerima | Teks bebas                                                        |
| `note`           | Tidak                | Catatan            |                                                                   |
| `payment_proof`  | Ya                   | Bukti Bayar        | Array file, minimal 1                                             |

Tips form:

- Tampilkan **Total**, **Sudah dibayar** (`payment_amount`), dan **Sisa tagihan** (`total − payment_amount`) di atas form.
- Isi default `amount` dengan sisa tagihan. Sales bisa menguranginya untuk pembayaran sebagian.
- Sembunyikan field bank kalau `payment_method === "cash"`.

Hasil: `payment verification`.

## 7. Verifikasi bukti bayar (AR & AP)

Tampilkan pembayaran yang sedang dicek, yaitu item `payments` dengan `status === "verification"` (hanya ada satu): nominal, tanggal transfer, bank, catatan, dan file `payment_proof`.

Terima (`note` opsional):

```http
PATCH /api/invoices/payment-accept/21
```

```json
{ "note": "Sesuai" }
```

Hasil: `waiting for payment` kalau masih ada sisa tagihan, atau `paid` kalau sudah lunas. Kalau Final Invoice / FP belum diminta, `tax_invoice_status` otomatis menjadi `requested` (invoice ber-PPN: Final Invoice + FP; tanpa PPN: Final Invoice saja). Cek `status` di response untuk menampilkan pesan yang tepat, misalnya "Pembayaran diterima, sisa tagihan Rp 4.000.000" atau "Invoice lunas".

Tolak (`note` **wajib**, tampilkan modal input alasan):

```http
PATCH /api/invoices/payment-reject/21
```

```json
{ "note": "Kurang bayar Rp 400.000" }
```

Hasil: `payment proof rejected`.

Kedua endpoint ini tidak butuh ID pembayaran, karena dalam satu waktu hanya ada satu bukti bayar yang diverifikasi.

## 8. Final Invoice dan Faktur Pajak

### 8a. Request faktur pajak (Sales)

Tampilkan konfirmasi dulu, karena request hanya bisa dilakukan sekali.

```http
PATCH /api/invoices/tax-invoice-request/21
```

```json
{ "note": "Klien minta FP sebelum bayar" }
```

`note` opsional. Hasil: `tax_invoice_status` menjadi `requested`. `status` invoice tidak berubah.

### 8b. Upload Final Invoice dan faktur pajak (AR & AP)

Upload file Final Invoice dan file FP dulu lewat `POST /api/uploads/invoice/single`, lalu:

```http
PATCH /api/invoices/tax-invoice/21
```

```json
{
  "file_final_invoice": [
    {
      "original_name": "inv-0005-final.pdf",
      "stored_name": "1761800000000-inv-0005-final.pdf",
      "url": "/files/invoice/1761800000000-inv-0005-final.pdf",
      "mime_type": "application/pdf",
      "size": 120000
    }
  ],
  "tax_invoice_no": "010.000-26.00000001",
  "tax_invoice_date": "2026-10-30",
  "note": "Final invoice dan FP terbit",
  "tax_invoice_attachment": [
    {
      "original_name": "faktur-pajak.pdf",
      "stored_name": "1761800000000-faktur-pajak.pdf",
      "url": "/files/invoice/1761800000000-faktur-pajak.pdf",
      "mime_type": "application/pdf",
      "size": 88000
    }
  ]
}
```

| Field                    | Wajib | Label di form        |
| ------------------------ | ----- | -------------------- |
| `file_final_invoice`     | Ya    | File Final Invoice, array file minimal 1 |
| `tax_invoice_no`         | Ya, kalau `tax_ppn`. Saat upload ulang setelah revisi boleh dikosongkan (memakai nomor lama), kecuali invoice belum punya nomor FP (PPN baru ditambahkan lewat revisi) | Nomor Faktur Pajak   |
| `tax_invoice_date`       | Ya, kalau `tax_ppn`. Saat upload ulang setelah revisi boleh dikosongkan (memakai tanggal lama), kecuali invoice belum punya tanggal FP | Tanggal Faktur Pajak |
| `tax_invoice_attachment` | Tidak | File Faktur Pajak (sebaiknya diwajibkan di form untuk invoice ber-PPN) |
| `note`                   | Tidak | Catatan              |

Untuk invoice tanpa PPN, cukup kirim `file_final_invoice` (dan `note`); field FP diabaikan.

Hasil: `tax_invoice_status` menjadi `issued`, `is_final` menjadi `true`, dan `final_at` terisi. ~~Setelah itu Final Invoice dan FP tidak bisa di-upload ulang.~~ *(Diubah 2026-11-10: upload ulang terbuka lagi kalau revisi pajak di-approve SPV setelah Final terbit. Di luar kondisi itu tetap tidak bisa. Saat upload ulang, field FP yang tidak dikirim memakai data lama; jangan kirim `tax_invoice_attachment: []` karena akan mengosongkan file FP.)* Sales cukup melihat dan men-download-nya; dokumen yang terbit tidak masuk My Task Sales.

## 9. Revisi tax

### 9a. Minta revisi (Sales)

Upload bukti chat klien dulu lewat `POST /api/uploads/invoice/single` atau `/multiple`, lalu:

```http
PATCH /api/invoices/revision-request/21
```

```json
{
  "note": "Klien baru menginfokan ada potongan PPh 23",
  "revision_attachment": [
    {
      "original_name": "chat-klien.png",
      "stored_name": "1761900000000-chat-klien.png",
      "url": "/files/invoice/1761900000000-chat-klien.png",
      "mime_type": "image/png",
      "size": 54000
    }
  ]
}
```

| Field                 | Wajib | Label di form                 |
| --------------------- | ----- | ----------------------------- |
| `note`                | Ya    | Alasan Revisi                 |
| `revision_attachment` | Ya    | Bukti Chat Klien (minimal 1)  |

Hasil: `revision requested`.

### 9b. Revisi Pajak (AR & AP)

Tampilkan form berisi empat checkbox pajak (PPN, PPh 23, PP 20, PPh 4(2)) dengan nilai awal dari invoice. ~~Tiga checkbox PPh saja; PPN tidak bisa diubah.~~ *(Diubah 2026-11-18.)* Kalau AR & AP mengubah centang PPN pada invoice yang FP-nya sudah diminta atau terbit, tampilkan peringatan bahwa FP akan terdampak (lihat bagian Final Invoice dan Faktur Pajak).

```http
PATCH /api/invoices/revise/21
```

```json
{
  "tax_ppn": true,
  "tax_pph_23": true,
  "tax_pp_20": false,
  "tax_pph_4_ayat_2": false,
  "note": "PPh 23 ditambahkan sesuai permintaan klien"
}
```

| Field              | Wajib | Keterangan                                       |
| ------------------ | ----- | ------------------------------------------------ |
| `tax_ppn`          | Tidak | Boolean. Kalau tidak dikirim, nilai lama dipakai. Baru sejak 2026-11-18 |
| `tax_pph_23`       | Tidak | Boolean. Kalau tidak dikirim, nilai lama dipakai |
| `tax_pp_20`        | Tidak | Boolean. Kalau tidak dikirim, nilai lama dipakai |
| `tax_pph_4_ayat_2` | Tidak | Boolean. Kalau tidak dikirim, nilai lama dipakai |
| `note`             | Tidak | Catatan                                          |

Backend menghitung ulang `pph`, `pp_20`, `pph_4_ayat_2`, dan `total` dari tarif pajak aktif. `ppn` hanya dihitung ulang kalau centang PPN berubah; kalau tidak, nominal lama dipakai supaya tetap sama dengan FP. Hasil: `waiting for revision`.

### 9c. Tolak permintaan revisi (AR & AP)

```http
PATCH /api/invoices/revision-request-reject/21
```

```json
{ "note": "Bukti chat tidak menyebut PPh" }
```

`note` wajib. Hasil: kembali ke `waiting for payment`.

### 9d. Approve atau reject revisi (SPV FAT Internal)

Approve tidak meng-upload file:

```http
PATCH /api/invoices/revision-approve/21
```

```json
{ "note": "Sesuai" }
```

`note` opsional; `file_invoice` yang dikirim diabaikan. Hasil: `waiting for payment`.

Reject (`note` wajib):

```http
PATCH /api/invoices/revision-reject/21
```

```json
{ "note": "Seharusnya PPh 4 ayat 2, bukan PPh 23" }
```

Hasil: kembali ke `revision requested` supaya AR & AP merevisi ulang.

## 10. Bukti potong PPh (Withholding Tax)

Invoice yang dipotong **PPh 23** atau **PPh 4(2)** (`tax_pph_23` / `tax_pph_4_ayat_2` dengan nilai > 0) butuh bukti potong dari klien setelah lunas. PP 20 tidak butuh bukti potong.

Saat bukti bayar terakhir diterima, backend membuat satu baris di `withholding_taxes` per jenis PPh, dan invoice menjadi `paid waiting wht`. Sales menagih bukti potong ke klien, upload, lalu AR & AP memverifikasi. Setiap jenis PPh di-upload dan diverifikasi sendiri-sendiri.

```json
"withholding_taxes": [
  {
    "id": 51,
    "tax_type": "pph_23",
    "dpp": "9174312",
    "rate": "2.00",
    "amount": "183486",
    "status": "verification",
    "receipt_no": null,
    "tax_period": null,
    "receipt_date": null,
    "checklist": null,
    "note": "Bukti potong dari klien",
    "note_reject": null,
    "uploaded_at": "2026-11-03T02:00:00.000Z",
    "verified_at": null,
    "user_upload": { "id": 5, "name": "Sales A" },
    "user_verify": null,
    "withholding_tax_receipt": [{ "original_name": "bukti-potong.pdf", "url": "/files/invoice/...", "mime_type": "application/pdf" }]
  }
]
```

| Field | Isi |
| ----- | --- |
| `tax_type` | `pph_23` (PPh 23) atau `pph_4_ayat_2` (PPh 4(2)) |
| `dpp`, `rate`, `amount` | Diambil dari invoice: DPP = `sub_total`, tarif (%) dari master tax saat lunas, nilai = `pph` / `pph_4_ayat_2` |
| `status` | `waiting` (belum di-upload), `verification` (sedang dicek), `rejected` (ditolak), `clear` (diterima) |
| `receipt_no`, `tax_period`, `receipt_date` | Diisi AR & AP saat menerima |
| `checklist` | Hasil checklist AR & AP terakhir, `null` kalau belum pernah diverifikasi. Setiap item `{ "checked": boolean, "note": "teks" }` (lihat 10b). Saat status `rejected`, tampilkan item yang `checked: false` beserta `note`-nya ke Sales |
| `note_reject` | Alasan penolakan terakhir |

Status invoice mengikuti semua bukti potongnya: ada yang `verification` → `wht verification`; ada yang `rejected` → `wht rejected`; semua `clear` → `paid & clear`; selain itu `paid waiting wht`.

### 10a. Upload bukti potong (Sales)

Upload file dulu lewat `POST /api/uploads/invoice/single`, lalu:

```http
PATCH /api/invoices/21/withholding-taxes/51/upload
```

```json
{
  "note": "Bukti potong dari klien",
  "withholding_tax_receipt": [
    {
      "original_name": "bukti-potong.pdf",
      "stored_name": "1762100000000-bukti-potong.pdf",
      "url": "/files/invoice/1762100000000-bukti-potong.pdf",
      "mime_type": "application/pdf",
      "size": 50000
    }
  ]
}
```

- `withholding_tax_receipt` wajib, minimal 1 file. Upload ulang setelah ditolak **mengganti** file lama.
- Bisa untuk bukti potong `waiting` atau `rejected`, termasuk saat bukti potong jenis PPh lain sedang dicek.
- Hasil: bukti potong menjadi `verification`.

### 10b. Terima bukti potong (AR & AP)

```http
PATCH /api/invoices/21/withholding-taxes/51/accept
```

```json
{
  "checklist": {
    "receipt_no": { "checked": true, "note": "" },
    "tax_period": { "checked": true, "note": "" },
    "recipient_npwp": { "checked": true, "note": "" },
    "facility_type": { "checked": true, "note": "" },
    "pph_type": { "checked": true, "note": "" },
    "tax_object_code": { "checked": true, "note": "" },
    "tax_object": { "checked": true, "note": "" },
    "dpp": { "checked": true, "note": "Sesuai invoice" },
    "rate": { "checked": true, "note": "" },
    "amount": { "checked": true, "note": "" },
    "reference_date": { "checked": true, "note": "" },
    "reference_no": { "checked": true, "note": "" },
    "withholder_npwp": { "checked": true, "note": "" },
    "receipt_date": { "checked": true, "note": "" }
  },
  "receipt_no": "BP-2026-000123",
  "tax_period": "11-2026",
  "receipt_date": "2026-11-03",
  "note": "Sesuai"
}
```

| Checklist key       | Label di form                                       |
| ------------------- | --------------------------------------------------- |
| `receipt_no`        | Nomor bukti potong                                  |
| `tax_period`        | Masa pajak bukti potong                             |
| `recipient_npwp`    | Identitas NPWP penerima penghasilan                 |
| `facility_type`     | Jenis fasilitas *(baru 2026-12-01)*                 |
| `pph_type`          | Jenis PPh *(baru 2026-12-01)*                       |
| `tax_object_code`   | Kode objek pajak *(baru 2026-12-01)*                |
| `tax_object`        | Objek pajak *(baru 2026-12-01)*                     |
| `dpp`               | Dasar pengenaan pajak (DPP)                         |
| `rate`              | Tarif pajak                                         |
| `amount`            | Nilai PPh dipotong                                  |
| `reference_date`    | Tanggal dokumen referensi                           |
| `reference_no`      | Nomor dokumen referensi                             |
| `withholder_npwp`   | Identitas NPWP pemotong pajak                       |
| `receipt_date`      | Tanggal bukti potong                                |

- *(Diubah 2026-12-01.)* Checklist sekarang **14 item** dengan urutan seperti tabel di atas, sesuai dokumen kebutuhan FAT Internal. Tampilkan checklist dengan urutan ini. ~~Sebelumnya 10 item, tanpa `facility_type`, `pph_type`, `tax_object_code`, dan `tax_object`.~~ Request yang masih mengirim 10 item ditolak `400` (`checklist must contain every item (missing: facility_type, pph_type, tax_object_code, tax_object)`). Bukti potong yang diverifikasi sebelum 2026-12-01 hanya punya 10 item di `checklist`; tampilkan 4 item baru sebagai kosong.
- *(Diubah 2026-11-18.)* Setiap item checklist berbentuk `{ "checked": boolean, "note": "teks" }`. Ke-14 item wajib dikirim (~~ke-10~~, diubah 2026-12-01). ~~Setiap item hanya boolean (`"dpp": true`).~~ Format boolean lama masih diterima dan disimpan sebagai `{ "checked": true, "note": "" }`, tapi sebaiknya frontend memakai format baru.
- **Semua 14 item wajib `checked: true`** (~~10 item~~, diubah 2026-12-01). `note` per item opsional. Kalau ada yang tidak sesuai, tombol Terima dinonaktifkan dan AR & AP memakai Tolak.
- `receipt_no` wajib, `tax_period` format `MM-YYYY`, `receipt_date` tanggal valid.
- Hasil: bukti potong menjadi `clear`. Kalau semua bukti potong sudah `clear`, invoice menjadi `paid & clear` dan datanya masuk Withholding Tax List.

### 10c. Tolak bukti potong (AR & AP)

```http
PATCH /api/invoices/21/withholding-taxes/51/reject
```

```json
{
  "note": "NPWP pemotong tidak sesuai",
  "checklist": {
    "receipt_no": { "checked": true, "note": "" },
    "tax_period": { "checked": true, "note": "" },
    "recipient_npwp": { "checked": true, "note": "" },
    "facility_type": { "checked": true, "note": "" },
    "pph_type": { "checked": true, "note": "" },
    "tax_object_code": { "checked": true, "note": "" },
    "tax_object": { "checked": true, "note": "" },
    "dpp": { "checked": true, "note": "" },
    "rate": { "checked": true, "note": "" },
    "amount": { "checked": true, "note": "" },
    "reference_date": { "checked": true, "note": "" },
    "reference_no": { "checked": true, "note": "" },
    "withholder_npwp": { "checked": false, "note": "NPWP pemotong beda dengan data klien" },
    "receipt_date": { "checked": true, "note": "" }
  },
  "wht_reject_attachment": [
    {
      "original_name": "npwp-salah.png",
      "stored_name": "1762100000000-npwp-salah.png",
      "url": "/files/invoice/1762100000000-npwp-salah.png",
      "mime_type": "image/png",
      "size": 30000
    }
  ]
}
```

- `note` dan `wht_reject_attachment` (minimal 1 screenshot) **wajib**.
- ~~`checklist` opsional; kalau dikirim, item yang tidak `true` tersimpan sebagai `false` untuk menunjukkan apa yang salah.~~ *(Diubah 2026-11-18.)* `checklist` **wajib**, dengan ke-14 item (~~ke-10~~, diubah 2026-12-01) dalam format yang sama seperti di 10b:
  - Setiap item wajib punya `checked` boolean, baik `true` maupun `false`.
  - `note` **wajib** untuk item yang `checked: false`, opsional untuk yang `true`.
  - Minimal satu item harus `checked: false`. Kalau semua sesuai, pakai Terima.
- Hasil: bukti potong menjadi `rejected`. Alasan ada di `note_reject`, screenshot di riwayat `wht rejected`. Sales meminta perbaikan ke klien lalu upload ulang.

## 11. Cancel dan konversi Proforma Invoice

> Bagian ini untuk invoice yang **belum** dibayar dan FP-nya belum diminta. Invoice yang sudah punya pembayaran diterima, atau FP-nya sudah diminta/terbit, dibatalkan lewat alur terpisah: [invoice-cancellation-paid-frontend.md](invoice-cancellation-paid-frontend.md).

Untuk invoice yang **belum dibayar** dan **FP-nya belum diminta**. Sales klik **Cancel Invoice**, lalu frontend menampilkan:

- **(A) Peringatan**: ketentuannya, klien wajib membayar 50% dari nominal Proforma Invoice sebelum dibatalkan.
- **(B) Konversi 50%**: pilihan normal. Invoice ini dibatalkan dan diganti invoice baru bernilai 50% yang ditagih seperti biasa.
- **(C) Batal penuh**: kalau klien tetap tidak mengikuti ketentuan.

B dan C sama-sama wajib alasan dan bukti, lalu melewati AR & AP, SPV FAT Internal, dan Direktur. Frontend hanya mengirim jenis permintaan; nominal 50% dihitung backend.

Syarat tombol **Cancel Invoice** (backend juga mengeceknya):

- `status === "waiting for payment"`.
- ~~`payments` kosong, termasuk bukti bayar yang ditolak.~~ Sejak 2026-11-24: tidak ada `payments` berstatus `verification` atau `accepted`; bukti bayar yang ditolak tidak lagi menghalangi. Invoice yang sudah punya pembayaran diterima, atau FP-nya sudah diminta, dibatalkan lewat alur pembatalan invoice yang sudah bayar ([invoice-cancellation-paid.md](invoice-cancellation-paid.md)).
- `tax_invoice_status === "none"`.
- `id_invoice_converted_from` kosong. Invoice hasil konversi tidak bisa dibatalkan atau dikonversi lagi.

### 11a. Ajukan pembatalan atau konversi (Sales)

Upload bukti dulu lewat `POST /api/uploads/invoice/single` atau `/multiple`, lalu:

```http
PATCH /api/invoices/cancellation-request/21
```

```json
{
  "type": "convert",
  "reason": "Klien membatalkan proyek, setuju membayar 50%",
  "cancel_debit_note": false,
  "cancellation_attachment": [
    {
      "original_name": "persetujuan-klien.pdf",
      "stored_name": "1763400000000-persetujuan-klien.pdf",
      "url": "/files/invoice/1763400000000-persetujuan-klien.pdf",
      "mime_type": "application/pdf",
      "size": 64000
    }
  ]
}
```

| Field                     | Wajib | Keterangan |
| ------------------------- | ----- | ---------- |
| `type`                    | Ya    | `convert` (B, konversi 50%) atau `cancel` (C, batal penuh) |
| `reason`                  | Ya    | Alasan pembatalan |
| `cancellation_attachment` | Ya    | Bukti permintaan/persetujuan klien, array file minimal 1 |
| `cancel_debit_note`       | Ya, kalau invoice punya debit note aktif (`debit_note` terisi dan statusnya bukan `cancelled`) | Boolean. Tampilkan pertanyaan: "Invoice ini memiliki Debit Note terkait. Apakah Debit Note juga dibatalkan?" Kalau debit note sudah `paid`, hanya boleh `false`. Diabaikan kalau invoice tidak punya debit note |

Hasil: `cancellation requested`, masuk My Task AR & AP. Selama proses ini Sales tidak bisa upload bukti bayar, minta revisi, atau request FP.

### 11b. Approve atau reject pembatalan (AR & AP, SPV FAT Internal, Direktur)

Satu endpoint approve dan satu endpoint reject untuk ketiga tahap. Backend menentukan tahapnya dari `status` invoice.

```http
PATCH /api/invoices/cancellation-approve/21
```

```json
{ "note": "Bukti persetujuan klien sesuai" }
```

```http
PATCH /api/invoices/cancellation-reject/21
```

```json
{ "note": "Bukti persetujuan klien belum ada tanda tangan" }
```

| `status` sekarang         | Siapa            | Approve →                | Reject → |
| ------------------------- | ---------------- | ------------------------ | -------- |
| `cancellation requested`  | AR & AP          | `cancellation reviewed`  | `waiting for payment` |
| `cancellation reviewed`   | SPV FAT Internal | `cancellation verified`  | `waiting for payment` |
| `cancellation verified`   | Direktur         | `cancelled` (lihat di bawah) | `waiting for payment` |

- `note` opsional saat approve, **wajib** saat reject.
- Pengajuan yang ditolak tetap tersimpan di `cancellations`. Sales boleh mengajukan lagi; pengajuan baru menjadi baris baru.

Saat **Direktur approve**:

- Invoice ini menjadi `cancelled`.
- **Konversi (`convert`)**: backend membuat invoice baru berstatus **`pending`** (draft Proforma) yang masuk My Task AR & AP. Alurnya sama dengan invoice biasa: AR & AP boleh edit draft (tanggal, jatuh tempo, note, centang pajak; `sub_total` 50% tidak berubah), lalu submit → `on verification` → SPV FAT Internal approve → `waiting for payment` (`id_user_approve` diisi SPV). ~~Sebelumnya invoice baru langsung `waiting for payment` tanpa submit/approve SPV dan masuk My Task Sales.~~ Diubah 2026-12-01. Isi invoice baru:
  - `invoice_no` melanjutkan nomor terakhir company yang sama, misalnya `006/INV/TYS/XI/2026` diganti `012/INV/TYS/XI/2026`.
  - `sub_total` = 50% dari invoice lama (dibulatkan). PPN, PPh, dan `total` dihitung ulang dengan tarif aktif; centang pajak sama dengan invoice lama.
  - Rincian jasa (`invoice_services`) juga 50% per baris; selisih pembulatan masuk ke baris terakhir.
  - `date` = tanggal approve Direktur. `due_date` mempertahankan selisih hari dari invoice lama (kosong kalau di invoice lama kosong).
  - `id_invoice_converted_from` berisi id invoice lama.
- **Debit note**: kalau `cancel_debit_note` `true`, debit note menjadi `cancelled` (status akhir). Kalau `false`, debit note tetap berlaku; pada konversi, debit note ikut terhubung ke invoice baru.

Response approve/reject adalah detail invoice yang dibatalkan. Untuk membuka invoice baru, pakai `cancellations[].invoice_new.id` atau `converted_to.id`.

### 11c. Data di detail invoice

```json
"cancellations": [
  {
    "id": 3,
    "type": "convert",
    "reason": "Klien membatalkan proyek, setuju membayar 50%",
    "cancel_debit_note": false,
    "status": "approved",
    "reject_note": null,
    "id_invoice_new": 35,
    "reviewed_at": "2026-11-18T03:00:00.000Z",
    "verified_at": "2026-11-18T04:00:00.000Z",
    "approved_at": "2026-11-18T05:00:00.000Z",
    "rejected_at": null,
    "user_request": { "id": 5, "name": "Sales A" },
    "user_review": { "id": 7, "name": "AR AP" },
    "user_verify": { "id": 8, "name": "SPV FAT" },
    "user_approve": { "id": 9, "name": "Direktur" },
    "user_reject": null,
    "invoice_new": { "id": 35, "invoice_no": "012/INV/TYS/XI/2026", "status": "pending" },
    "cancellation_attachment": [{ "original_name": "persetujuan-klien.pdf", "url": "/files/invoice/..." }]
  }
],
"converted_from": null,
"converted_to": { "id": 35, "invoice_no": "012/INV/TYS/XI/2026", "status": "pending", "sub_total": "500000", "total": "545000" }
```

| Field | Isi |
| ----- | --- |
| `cancellations[].status` | `requested` (menunggu AR & AP), `reviewed` (menunggu SPV), `verified` (menunggu Direktur), `approved`, `rejected` (alasan di `reject_note`) |
| `converted_from` | Di invoice hasil konversi: invoice lama yang digantikan. Tampilkan label "Konversi 50% dari …" |
| `converted_to` | Di invoice yang dikonversi: invoice penggantinya |

### 11d. Debit note yang dibatalkan

Debit note dengan status `cancelled` adalah status akhir. Edit, hapus, submit, approve, reject, dan input pembayaran ditolak dengan 409 `Debit note is cancelled`. Selama pengajuan pembatalan invoice yang memilih `cancel_debit_note: true` masih berjalan, input pembayaran debit note (`PATCH /api/debit-notes/paid/:id`) juga ditolak 409.

## 12. Pesan error yang perlu ditangani

| HTTP | Pesan                                                                 | Kapan                                                  |
| ---- | --------------------------------------------------------------------- | ------------------------------------------------------ |
| 400  | `amount must be a positive whole number`                              | Nominal kosong, 0, negatif, atau desimal               |
| 400  | `amount exceeds the remaining invoice balance (<sisa>)`               | Nominal melebihi sisa tagihan                          |
| 400  | `transfer_date is required`                                           | Tanggal transfer kosong                                |
| 400  | `payment_method must be transfer or cash`                             | Metode tidak valid                                     |
| 400  | `bank_name is required for transfer payments`                         | Transfer tanpa nama bank                               |
| 400  | `payment_proof must be a non-empty array`                             | Bukti bayar kosong                                     |
| 400  | `note is required for rejection`                                      | Tolak bukti bayar / permintaan revisi / revisi tanpa alasan |
| 400  | `Tax invoice is not needed for an invoice without PPN`                | Request FP untuk invoice tanpa PPN                     |
| 400  | `file_final_invoice must be a non-empty array`                        | Upload tanpa file Final Invoice                        |
| 400  | `tax_invoice_no is required`, `tax_invoice_date is required`          | Upload FP invoice ber-PPN tidak lengkap                |
| 400  | `reject_type must be one of: tax, ct/po cancelled`                    | Jenis reject tidak valid                               |
| 400  | `withholding_tax_receipt must be a non-empty array`                   | Upload bukti potong tanpa file                         |
| 400  | `checklist must be an object`, `Every checklist item must be checked to accept; reject the receipt instead (unchecked: ...)` | Terima bukti potong dengan checklist tidak lengkap |
| 400  | `checklist must contain every item (missing: ...)`, `checklist.<item>.checked must be a boolean`, `checklist.<item>.note must be a string` | Terima/tolak bukti potong dengan item checklist kurang atau salah format |
| 400  | `checklist.<item>.note is required when the item is not checked`       | Tolak bukti potong, item `false` tanpa catatan         |
| 400  | `At least one checklist item must be unchecked to reject; accept the receipt instead` | Tolak bukti potong padahal semua item sesuai |
| 400  | `receipt_no is required`, `tax_period must use MM-YYYY format`, `receipt_date must be a valid date` | Data bukti potong tidak lengkap |
| 400  | `wht_reject_attachment must be a non-empty array`                     | Tolak bukti potong tanpa screenshot                    |
| 404  | `Withholding tax not found`                                           | `whtId` bukan milik invoice ini                        |
| 409  | `Withholding tax receipt <aksi> is not allowed while the invoice is <status>` | Aksi bukti potong di status invoice yang salah |
| 409  | `Withholding tax receipt cannot be <aksi> while it is <status>`       | Aksi di status bukti potong yang salah (misalnya upload saat masih dicek) |
| 400  | `date must be a valid date`, `due_date must be a valid date`, `note must be a string` | Edit draft dengan data tidak valid |
| 400  | `revision_attachment must be a non-empty array`                       | Minta revisi tanpa bukti chat                          |
| 400  | `tax_ppn must be a boolean` (atau `tax_pph_23`, `tax_pp_20`, `tax_pph_4_ayat_2`) | Nilai checkbox revisi bukan boolean                    |
| 403  | `You are not allowed to act on <fitur> with status "<status>"`        | User tidak terdaftar di approval flow status itu       |
| 404  | `Invoice not found`                                                   | ID tidak ada                                           |
| 409  | `Only a pending or rejected invoice can be edited; use the revision request after approval` | `PUT` saat invoice tidak `pending` / `rejected` |
| 400  | `date must be a valid date`                                           | Edit draft dengan tanggal tidak valid                  |
| 409  | `Submit is not allowed while the invoice is <status>`, `Reject is not allowed while the invoice is <status>` | Submit/reject di status yang salah (misalnya invoice `cancelled`) |
| 409  | `Payment proof cannot be uploaded while the invoice is <status>`      | Upload bukti bayar di status yang salah (misalnya masih ada bukti yang sedang dicek) |
| 409  | `Payment proof cannot be verified while the invoice is <status>`      | Terima/tolak di status yang salah                      |
| 409  | `Tax invoice request is not allowed while the invoice is <status>`    | Request FP sebelum invoice di-approve                  |
| 409  | `Tax invoice has already been requested` / `... issued`               | Request FP kedua kali                                  |
| 409  | `Final invoice and tax invoice can only be uploaded after they are requested` | Upload sebelum diminta                         |
| 409  | `Final invoice and tax invoice have already been issued`              | Upload kedua kali                                      |
| 409  | `Invoice cannot be revised after a payment has been accepted`         | Minta revisi setelah ada pembayaran diterima           |
| 409  | `<aksi> is not allowed while the invoice is <status>`                 | Aksi revisi di status yang salah                       |
| 400  | `type must be one of: cancel, convert`, `reason is required`, `cancellation_attachment must be a non-empty array` | Pengajuan pembatalan tidak lengkap |
| 400  | `cancel_debit_note must be a boolean: the invoice has a debit note`  | Pengajuan pembatalan tanpa pilihan debit note          |
| 409  | ~~`Invoice cannot be cancelled after a payment proof was uploaded`~~ `Invoice cannot be cancelled here after a payment was accepted: use the paid invoice cancellation` (sejak 2026-11-24), `Invoice cannot be cancelled after its tax invoice was requested`, `An invoice converted to 50% cannot be cancelled or converted again` | Syarat pengajuan pembatalan tidak terpenuhi |
| 409  | `A paid debit note cannot be cancelled with the invoice`, `The debit note has been paid; it cannot be cancelled with the invoice` | Debit note sudah dibayar (saat mengajukan, atau dibayar sebelum Direktur approve) |
| 409  | `Cancellation request is not allowed while the invoice is <status>`, `Approving the cancellation is not allowed ...`, `Rejecting the cancellation is not allowed ...` | Aksi pembatalan di status yang salah |
| 409  | `Debit note is cancelled`, `Debit note cannot be paid while the cancellation of its invoice, which cancels the debit note too, is in process` | Aksi pada debit note yang dibatalkan / sedang diajukan batal |
| 409  | `Action is not allowed from status "<status>"`                        | Aksi di status yang salah (pengecekan approval flow)   |

Pesan error ada di field `message` pada response. Error 403 dan 409 dengan pesan `Action is not allowed ...` / `You are not allowed ...` berasal dari pengecekan approval flow dan baru memblokir setelah backend mengaktifkan `APPROVAL_ENFORCE`. Selama itu belum aktif, gunakan flag dari backend untuk menyembunyikan tombol.

## Perubahan dari versi sebelumnya

| Sebelumnya                                                            | Sekarang                                                              |
| --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `approve` → `approved` → `PATCH /signing/:id` → `signing` → `PATCH /waiting-for-payment/:id` (upload `file_invoice`) → `waiting for payment` | `PATCH /approve/:id` tanpa upload file → langsung `waiting for payment` |
| `PATCH /pay/:id`: AR & AP mengisi data bayar → `paid`                 | Sales `PATCH /upload-payment/:id` → AR & AP `PATCH /payment-accept/:id` atau `/payment-reject/:id` |
| Satu kali pembayaran per invoice                                      | Boleh bayar sebagian, riwayat di `payments`                           |
| Upload FP hanya saat `paid`, tanpa status                             | FP punya `tax_invoice_status`: request (Sales atau otomatis) → upload (AR & AP) |
| `PUT /:id` bisa mengedit invoice di status apa pun, termasuk `status` | `PUT /:id` hanya saat `pending`; perubahan tax setelah approve lewat revisi |
| Status `approved`, `signing`                                          | Dihapus                                                               |
| Lunas → `paid` (status akhir)                                         | Lunas → `paid waiting wht` (ada PPh 23 / PPh 4(2)) atau `paid & clear`; bukti potong lewat `withholding_taxes`. Status `paid` dihapus |
| Reject SPV selalu `rejected` (status akhir)                           | `reject_type`: `tax` → `rejected` (AR & AP edit + submit ulang), `ct/po cancelled` → `cancelled` (status akhir) |
| Upload FP hanya nomor, tanggal, dan file FP                           | Wajib `file_final_invoice`; invoice menjadi Final (`is_final`, `final_at`). Invoice tanpa PPN juga diminta Final Invoice setelah bukti bayar diterima |
| -                                                                     | Status baru `payment verification`, `payment proof rejected`, `revision requested`, `waiting for revision` |
| `PUT /:id` (edit draft) menimpa hampir semua kolom yang dikirim, termasuk `invoice_services` | `PUT /:id` hanya mengubah `date`, `due_date`, `note`, dan 4 checkbox pajak; pajak dan `total` dihitung ulang backend (2026-11-18) |
| Checklist bukti potong: tiap item boolean (`"dpp": true`); saat tolak opsional | Tiap item `{ "checked", "note" }`; saat tolak wajib 10 item, catatan wajib di item `false`, minimal satu `false` (2026-11-18). Sejak 2026-12-01 checklist menjadi 14 item |
| Tidak ada pembatalan invoice | `PATCH /cancellation-request/:id`, `/cancellation-approve/:id`, `/cancellation-reject/:id`: cancel atau konversi 50% lewat AR & AP, SPV, Direktur; status baru `cancellation requested` / `reviewed` / `verified`; debit note bisa ikut `cancelled` (2026-11-18) |
| Invoice yang sudah bayar / FP terbit tidak bisa dibatalkan | Alur pembatalan invoice yang sudah bayar (2026-11-24): status `paid cancellation in progress`, `tax_invoice_status` `cancelled`, pembayaran bermetode `credit note` (`payments[].credit_note`), detail memuat `paid_cancellations`. Panduan: [invoice-cancellation-paid-frontend.md](invoice-cancellation-paid-frontend.md) |
| Revisi hanya mengubah PPh (`tax_pph_23`, `tax_pp_20`, `tax_pph_4_ayat_2`) | Revisi mengubah semua pajak, termasuk `tax_ppn` (2026-11-18). PPN dihapus → data FP dikosongkan; PPN ditambahkan ke invoice Final → upload ulang wajib membawa FP baru |

Endpoint `/signing/:id`, `/waiting-for-payment/:id`, dan `/pay/:id` sudah dihapus dan akan mengembalikan 404.
