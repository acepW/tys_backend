# GA Purchase Order: Daftar Status dan Aksi

Semua endpoint berawalan `/api/ga-purchase-orders`. Setiap aksi memakai `PATCH` dan mengembalikan detail order terbaru.

## Daftar status order

| Status                      | Arti / menunggu siapa                                                                     | Tombol yang tampil                         |
| --------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------ |
| `request ga manager`        | Menunggu approval HRGA SPV/Manager. Order masih bisa diedit oleh pembuatnya (`PUT /:id`). | Approve / Reject (GA Manager)              |
| `request director`          | Menunggu approval Direktur                                                                | Approve / Reject (Direktur)                |
| `request spv/manager fat`   | Menunggu approval Internal FAT SPV/Manager                                                | Approve / Reject (FAT)                     |
| `request cashier`           | Menunggu kasir melakukan pembayaran                                                       | Approve + form pembayaran / Reject (Kasir) |
| `request receiving`         | Menunggu GA Staff memproses setiap item (realisasi, penerimaan, return, refund)           | Lihat [Aksi per item](#aksi-per-item)      |
| `request realization`       | **Hanya GA PO Maintenance & Facility** (sejak 2026-12-01): menunggu GA Staff mengisi purchase realization setiap item. Tidak ada penerimaan barang | Simpan purchase realization per item       |
| `finished`                  | Selesai, semua item `accepted` atau `refunded` (Maintenance & Facility: semua item sudah punya realization) | Simpan purchase realization tetap bisa     |
| `rejected ga manager`       | Ditolak HRGA SPV/Manager                                                                  | Tidak ada                                  |
| `rejected director`         | Ditolak Direktur                                                                          | Tidak ada                                  |
| `rejected spv/manager fat`  | Ditolak FAT                                                                               | Tidak ada                                  |
| `rejected cashier`          | Ditolak kasir                                                                             | Tidak ada                                  |
| `return request ga manager` | Alur return lama (hanya order lama): menunggu approval HRGA SPV/Manager                   | Approve / Reject (GA Manager)              |
| `return request cashier`    | Alur return lama (hanya order lama): menunggu approval kasir                              | Approve / Reject (Kasir)                   |

Status `rejected ...` dan `finished` adalah status akhir. Status `return request ...` tidak lagi dibuat; keduanya hanya untuk order lama yang sudah terlanjur masuk alur return lama, dan akan kembali ke `request receiving`.

## Alur utama

```
request ga manager → request director → request spv/manager fat → request cashier
  → request receiving → finished (otomatis setelah semua item accepted / refunded)
```

### GA PO Maintenance & Facility (`order_type: "maintenance & facility"`, sejak 2026-12-01)

```
request ga manager → request director → request spv/manager fat → request cashier
  → request realization → finished (otomatis setelah setiap item punya minimal satu purchase realization)
```

- Approval sampai kasir sama persis dengan GA PO biasa.
- Setelah kasir approve, status menjadi `request realization`. GA Staff hanya memakai **Simpan purchase realization** (`PATCH /ga-staff/realization/:id/items/:itemId`, body sama). Realization hanya bisa diisi setelah kasir approve.
- **Tidak ada penerimaan barang**: accept, good receipt (simpan/hapus/accept draft), return, refund, dan approval refund ditolak 409 `A maintenance & facility order has no goods receiving; only purchase realizations are saved`. `receiving_status` item tetap `pending` dan tidak dipakai; item dianggap selesai kalau `realizations[]` tidak kosong.
- Item Maintenance & Facility **tidak pernah masuk inventory**.
- Setelah `finished`, realization tetap bisa ditambah, sama seperti GA PO biasa.
- Frontend memisahkan tampilan berdasarkan `order_type` (filter list `?order_type=`).

## Total order

Order menyimpan `sub_total`, `ppn`, `pph` (PPh 23), `pp_20`, `pph_4_ayat_2`, dan `total`. Nilainya adalah **jumlah dari field yang sama di semua item**, dihitung ulang otomatis setiap order dibuat atau item-nya diubah lewat `PUT /:id`. Frontend tidak perlu mengirim field ini.

## Status penerimaan per item (`receiving_status`)

| Status             | Arti                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `pending`          | Barang belum diterima                                                                                     |
| `returned`         | Sebagian/seluruh qty dikirim balik ke vendor (`quantity_returned`), menunggu barang pengganti atau refund |
| `refund requested` | GA Staff mengajukan refund untuk qty yang di-return, menunggu approval FAT SPV/Manager                    |
| `accepted`         | Selesai: semua qty diterima dalam kondisi baik. Status akhir                                              |
| `refunded`         | Selesai: qty yang di-return diganti dengan refund yang sudah di-approve. Status akhir                     |

Aksi per item tidak mengubah status order. Order tetap `request receiving` sampai semua item `accepted` atau `refunded`, lalu otomatis `finished`.

Qty item:

| Field               | Isi                                                            |
| ------------------- | -------------------------------------------------------------- |
| `quantity`          | Qty yang dibeli                                                |
| `quantity_good`     | Total qty yang diterima (masuk stok) dari semua goods receipt = jumlah `quantity_received - quantity_returned` |
| `quantity_returned` | Qty yang sedang dikembalikan ke vendor                         |
| `quantity_refunded` | Qty yang diselesaikan dengan refund                            |

**Qty tersisa** (yang harus diterima di penerimaan berikutnya) = `quantity - quantity_good - quantity_refunded`.

## Aksi per item

| Aksi                                 | Endpoint                                        | `receiving_status` yang diizinkan        | Hasil                                          |
| ------------------------------------ | ----------------------------------------------- | ---------------------------------------- | ---------------------------------------------- |
| GA Staff simpan purchase realization | `PATCH /ga-staff/realization/:id/items/:itemId` | semua (selama order `request receiving` atau `finished`) | Realisasi baru ditambahkan ke `realizations[]`; status tidak berubah |
| GA Staff Accepted (langsung)         | `PATCH /ga-staff/accept/:id/items/:itemId`      | `pending`, `returned`, tanpa draft receipt | `accepted`                                   |
| GA Staff simpan / edit good receipt (draft) | `PATCH /ga-staff/receipt/:id/items/:itemId` | `pending`, `returned`                  | Draft receipt dibuat atau diubah; status tidak berubah, belum masuk inventory |
| GA Staff hapus draft good receipt    | `DELETE /ga-staff/receipt/:id/items/:itemId`    | `pending`, `returned`, ada draft         | Draft dihapus; status tidak berubah            |
| GA Staff Accepted semua dari draft   | `PATCH /ga-staff/receipt/accept/:id/items/:itemId` | `pending`, `returned`, ada draft      | `accepted`                                     |
| GA Staff Returned (dari draft)       | `PATCH /ga-staff/return/:id/items/:itemId`      | `pending`, `returned`, ada draft         | `returned`                                     |
| GA Staff ajukan refund               | `PATCH /ga-staff/refund/:id/items/:itemId`      | `returned`                               | `refund requested`                             |
| FAT SPV/Manager approve refund       | `PATCH /fat/refund/approve/:id/items/:itemId`   | `refund requested`                       | `refunded`                                     |
| FAT SPV/Manager reject refund        | `PATCH /fat/refund/reject/:id/items/:itemId`    | `refund requested`                       | kembali `returned`                             |

`:itemId` adalah `id` item GA Purchase Order (`items[].id`). Semua aksi hanya bisa saat order berstatus `request receiving`, kecuali simpan purchase realization yang juga bisa saat order `finished` (misalnya realisasi diisi lagi setelah refund menyelesaikan order). Kalau dipanggil dari status yang tidak sesuai, API mengembalikan error 409.

**Accept, simpan good receipt, dan return hanya bisa dilakukan setelah item tersebut punya minimal satu purchase realization.**

**Return dilakukan 2 langkah**: simpan good receipt dulu sebagai draft (qty tersisa, serial per unit jika ada, tanggal, status, file), lalu dari draft itu pilih **Accepted semua** atau **Returned**. Selama item punya draft, Accepted langsung dan ajukan refund untuk item itu ditolak (409) sampai draft di-accept, di-return, atau dihapus.

### Contoh skenario

Beli 5 unit, datang 3 bagus dan 2 rusak:

1. Simpan purchase realization item.
2. **Simpan good receipt** (draft) untuk 5 unit. Belum ada yang masuk inventory.
3. **Returned** dari draft: tanpa serial isi `quantity_returned: 2`; dengan serial pilih 2 unit di `returned_unit_ids`. 5 - 2 = 3 unit masuk inventory, status `returned`.
4. Pilih salah satu:
   - Barang pengganti datang → **Accepted** langsung → seluruh qty tersisa (2 unit) masuk inventory, status `accepted`. Kalau pengganti masih ada yang rusak, simpan good receipt lagi lalu **Returned**.
   - Vendor tidak mengganti → **Ajukan refund**, lalu FAT approve → status `refunded`.

Stok masuk ke company GA PO di lokasi default company tersebut (`companies.id_inventory_location`). Kalau company belum punya lokasi default, Accepted/Returned item `item_category` = `item` ditolak (409); isi dulu lokasinya di master company.

Beli 12 unit, semuanya harus dikembalikan: simpan good receipt, lalu **Returned** dengan `quantity_returned: 12` (atau semua unit dipilih) → tidak ada yang masuk inventory, status `returned`.

## Endpoint persetujuan order

| Aksi                        | Endpoint                                                        | Status order yang diizinkan                       |
| --------------------------- | --------------------------------------------------------------- | ------------------------------------------------- |
| GA Manager approve / reject | `PATCH /ga-manager/approve/:id`, `PATCH /ga-manager/reject/:id` | `request ga manager`, `return request ga manager` |
| Direktur approve / reject   | `PATCH /director/approve/:id`, `PATCH /director/reject/:id`     | `request director`                                |
| FAT approve / reject        | `PATCH /fat/approve/:id`, `PATCH /fat/reject/:id`               | `request spv/manager fat`                         |
| Kasir approve / reject      | `PATCH /cashier/approve/:id`, `PATCH /cashier/reject/:id`       | `request cashier`, `return request cashier`       |

## Body request

**Approve biasa** (opsional):

```json
{ "note": "Catatan" }
```

**Reject** (order maupun refund): `note` wajib diisi.

```json
{ "note": "Alasan penolakan" }
```

**Kasir approve saat `request cashier`**: `payment_amount`, `payment_date`, `payment_method`, dan minimal satu file di `files_payment` wajib diisi.

- `payment_method`: `petty cash` atau `bank`.
- `petty_cash_method`: `cash` atau `transfer`. Wajib jika `payment_method` = `petty cash`. Untuk `bank`, nilainya disimpan `null`.

```json
{
  "payment_amount": 6660000,
  "payment_date": "2026-10-06",
  "payment_method": "petty cash",
  "petty_cash_method": "cash",
  "payment_note": "Catatan",
  "files_payment": []
}
```

**GA Staff simpan purchase realization**: semua field wajib kecuali `note`. `files_purchase_proof` dan `files_invoice` wajib berisi minimal satu file. Setiap pemanggilan **menambah** satu baris baru ke `items[].realizations[]`; data sebelumnya tidak ditimpa (misalnya realisasi diisi lagi setelah ada refund).

```json
{
  "purchase_realization_date": "2026-10-10",
  "purchase_realization_amount": 3330000,
  "note": "Catatan (opsional)",
  "files_purchase_proof": [],
  "files_invoice": []
}
```

**GA Staff Accepted**: semua field wajib kecuali `note`. Accepted selalu menerima **seluruh qty tersisa**; frontend menampilkan qty tersisa sebagai qty (tidak bisa diubah). Kalau ada yang harus dikirim balik, pakai Returned. Ada 2 mode, dipilih per penerimaan dengan `has_serial_number`:

- **Tanpa serial** (`has_serial_number: false` atau tidak dikirim): seperti alur sebelumnya. Qty tersisa masuk inventory sebagai satu qty dengan satu kode produk (atau ditambahkan ke baris yang cocok).
- **Dengan serial** (`has_serial_number: true`): `units` wajib berisi tepat satu `serial_number` per unit qty tersisa. Setiap unit masuk inventory sebagai baris sendiri (qty 1) dengan kode produk sendiri. Hanya untuk `item_category` = `item`, dan qty tersisa harus bilangan bulat. Serial number harus unik per master barang (lihat [master-item-unit-code.md](master-item-unit-code.md)).

```json
{
  "has_serial_number": true,
  "units": [{ "serial_number": "SN-001" }, { "serial_number": "SN-002" }],
  "goods_in_date": "2026-10-12",
  "goods_status": "Good Without Exception",
  "note": "Catatan (opsional)",
  "files_goods_in": [],
  "files_goods_receipt": []
}
```

~~`quantity_good`~~ di body Accepted **dihapus**: nilainya diabaikan, dan goods receipt mencatat `quantity_good` = qty tersisa.

**GA Staff simpan / edit good receipt (draft)** `PATCH /ga-staff/receipt/:id/items/:itemId`: body sama seperti Accepted (`has_serial_number`, `units`, `goods_in_date`, `goods_status`, `note`, `files_goods_in`, `files_goods_receipt`), untuk seluruh qty tersisa. Belum ada yang masuk inventory. Memanggil lagi saat draft sudah ada akan **mengubah draft itu**: semua `units` diganti dengan yang baru dikirim, dan untuk file sertakan `id` file lama yang ingin dipertahankan. Serial di draft juga tidak boleh dipakai draft lain untuk master barang yang sama.

**GA Staff hapus draft** `DELETE /ga-staff/receipt/:id/items/:itemId`: tanpa body. Draft, unit, dan filenya dihapus.

**GA Staff Accepted semua dari draft** `PATCH /ga-staff/receipt/accept/:id/items/:itemId`: tanpa body. Seluruh qty draft (atau semua unitnya) masuk inventory, status `accepted`.

**GA Staff Returned** `PATCH /ga-staff/return/:id/items/:itemId`: harus ada draft good receipt. Semua field wajib. Unit/qty yang tidak di-return masuk inventory.

- Draft **dengan serial**: `returned_unit_ids` wajib berisi minimal satu `id` dari `receipts[].units[]` draft itu. `quantity_returned` = jumlah unit yang dipilih (field `quantity_returned` diabaikan).
- Draft **tanpa serial**: `quantity_returned` harus lebih dari 0 dan **tidak boleh melebihi qty draft**.

```json
{
  "returned_unit_ids": [305],
  "quantity_returned": 2,
  "note": "2 unit rusak, dikirim balik",
  "return_delivery_date": "2026-10-13",
  "return_shipping_cost": 25000,
  "files_return_delivery_proof": [],
  "files_return_waybill": []
}
```

| Field                         | Isi                                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `returned_unit_ids`           | Unit draft yang dikirim balik (draft dengan serial saja)                                 |
| `quantity_returned`           | Qty yang dikirim balik ke vendor (draft tanpa serial saja); qty draft dikurangi nilai ini masuk inventory jika `item_category` = `item` |
| `note`                        | Alasan return, disimpan di `return_note` receipt                                         |
| `return_delivery_date`        | Tanggal pengiriman balik ke vendor                                                       |
| `return_shipping_cost`        | Biaya pengiriman balik, boleh 0                                                          |
| `files_return_delivery_proof` | Bukti pengiriman balik / proof of return delivery                                        |
| `files_return_waybill`        | File resi pengiriman balik                                                               |

~~Returned satu langkah~~ (`goods_in_date`, `goods_status`, file goods receipt, dan `quantity_good` dikirim bersama data return) **dihapus**: data penerimaan sekarang disimpan lewat good receipt draft. ~~`quantity_good`~~ di body Returned **dihapus**; receipt mencatat `quantity_good` = qty yang masuk inventory.

**GA Staff ajukan refund**: refund selalu menutup seluruh `quantity_returned` item. `refund_amount` harus lebih dari 0 dan `files_refund_proof` wajib berisi minimal satu file.

```json
{
  "refund_date": "2026-10-20",
  "refund_amount": 1332000,
  "note": "Catatan (opsional)",
  "files_refund_proof": []
}
```

**FAT approve refund**: `refund_received_date` (tanggal uang refund diterima) wajib, dan `files_refund_received_proof` (bukti penerimaan uang refund) wajib berisi minimal satu file. `note` opsional.

```json
{
  "refund_received_date": "2026-10-22",
  "note": "Catatan (opsional)",
  "files_refund_received_proof": []
}
```

**FAT reject refund**: `note` wajib; item kembali `returned` dan GA Staff bisa mengajukan refund ulang (data refund sebelumnya tetap tersimpan untuk diedit) atau menerima barang pengganti.

## List item yang di-return

`GET /returned-items` mengembalikan item yang pernah di-return minimal sekali (`return_count` > 0), beserta order induknya (`ga_purchase_order`: no, status, company), vendor, file, data refund, dan semua `receipts`.

Query opsional:

| Query                  | Isi                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `search`               | Cari berdasarkan nama barang (`item_name`) atau no GAPO (`ga_purchase_order_no`), sebagian kata juga cocok |
| `receiving_status`     | Mis. `returned` (masih di vendor), `refund requested` (menunggu FAT), `refunded`, `accepted` |
| `id_ga_purchase_order` | Filter per order                                                                             |
| `id_vendor`            | Filter per vendor                                                                            |
| `id_company`           | Filter per perusahaan (dari order)                                                           |
| `page`, `limit`        | Pagination, format sama dengan `GET /`                                                       |

## Field di response `GET /:id`

Order:

| Field                                                                                   | Isi                                                                                                                                      |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `sub_total`, `ppn`, `pph`, `pp_20`, `pph_4_ayat_2`, `total`                             | Jumlah dari semua item                                                                                                                   |
| `payment_amount`, `payment_date`, `payment_method`, `petty_cash_method`, `payment_note` | Data pembayaran dari kasir                                                                                                               |
| `files_payment`                                                                         | Bukti bayar dari kasir                                                                                                                   |
| `verification_progress`                                                                 | Riwayat semua aksi (status, user, note, waktu). Aksi per item berisi `id_ga_purchase_order_item` dan `ga_purchase_order_item.item_name`. |

Setiap item (`items[]`):

| Field                                                                                   | Isi                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `receiving_status`                                                                      | Lihat tabel status per item                      |
| `quantity_good`, `quantity_returned`, `quantity_refunded`                               | Rekap qty                                        |
| `realizations[]`                                                                        | Semua purchase realization item, urut dari yang pertama |
| `refund_date`, `refund_amount`, `refund_note`, `files_refund_proof`                     | Data refund dari GA Staff                        |
| `refund_received_date`, `files_refund_received_proof`                                    | Penerimaan uang refund, diisi FAT saat approve   |
| `receiving_note`                                                                        | Note accept/return terakhir                      |
| `return_count`                                                                          | Berapa kali item sudah di-return                 |
| `receipts[]`                                                                            | Semua goods receipt item, urut dari yang pertama |

Setiap purchase realization (`items[].realizations[]`): `purchase_realization_date`, `purchase_realization_amount`, `note`, `user`, dan file `files_purchase_proof`, `files_invoice`.

Setiap goods receipt (`items[].receipts[]`): `type` (`draft` = good receipt tersimpan yang belum di-accept/return dan belum masuk inventory, `accept`, `return`), `has_serial_number`, `units[]` (hanya untuk receipt dengan serial: `id`, `serial_number`, `is_returned`, `id_inventory`, `inventory: { id, product_code }`), `quantity_received` (qty tersisa saat itu), `quantity_good` (receipt baru: qty yang masuk inventory; receipt return lama: riwayat pemeriksaan), `quantity_returned` (qty dikirim balik; qty masuk inventory = `quantity_received - quantity_returned`), `goods_in_date`, `goods_status`, `return_delivery_date`, `return_shipping_cost`, `note`, `return_note` (alasan return), `user`, dan file `files_goods_in`, `files_goods_receipt`, `files_return_delivery_proof`, `files_return_waybill`.

Format setiap file sama dengan file lain: `original_name`, `stored_name`, `url`, `mime_type`, `size`. `indonesian_name` dan `mandarin_name` opsional. Saat update (refund), sertakan `id` file lama yang ingin dipertahankan. File yang tidak dikirim akan dihapus.

## Verification progress per item

| `status`                          | Dari aksi                |
| --------------------------------- | ------------------------ |
| `purchase realization saved`      | Tambah realisasi         |
| `purchase realization updated`    | Koreksi realisasi (data lama, sebelum realisasi berupa array) |
| `goods receipt saved`             | Simpan good receipt (draft) |
| `goods receipt updated`           | Edit draft good receipt  |
| `goods receipt deleted`           | Hapus draft good receipt |
| `goods accepted`                  | Accepted (langsung atau dari draft) |
| `goods returned`                  | Returned (dari draft)    |
| `refund requested`                | Ajukan refund            |
| `refund approved spv/manager fat` | FAT approve refund       |
| `refund rejected spv/manager fat` | FAT reject refund        |
| `finished`                        | Order selesai (otomatis) |

## Catatan untuk frontend

- API belum membatasi role. Frontend yang perlu menampilkan tombol sesuai role user.
- Saat order `request receiving`, per item:
  - Tampilkan riwayat `realizations[]` dan form tambah purchase realization. Tombol Accepted / Returned baru aktif setelah `realizations[]` tidak kosong.
  - Accepted / Returned tampil jika `receiving_status` = `pending` atau `returned`. Form Accepted menampilkan qty tersisa (tidak bisa diubah) dan pilihan "punya serial number". Jika dipilih, tampilkan input serial sebanyak qty tersisa dan kirim `has_serial_number: true` + `units`. Untuk return, tombol **Simpan good receipt** memakai form yang sama dengan Accepted (dikirim ke `/ga-staff/receipt`). Setelah ada draft (`receipts[]` dengan `type` = `draft`), tampilkan draft itu dengan tombol **Edit**, **Hapus**, **Accepted semua**, dan **Returned**, dan sembunyikan Accepted langsung serta ajukan refund. Form Returned: draft dengan serial menampilkan daftar unit (`receipts[].units[]`) untuk dipilih (`returned_unit_ids`); draft tanpa serial punya input `quantity_returned`.
  - Ajukan refund tampil jika `receiving_status` = `returned`.
  - Approve / Reject refund (FAT) tampil jika `receiving_status` = `refund requested`.
- Saat order `finished`, form tambah purchase realization tetap ditampilkan per item.
- Belum ada notifikasi otomatis. Untuk menampilkan riwayat gunakan `verification_progress`.

## Migrasi database

Untuk master barang, serial number per unit, draft good receipt, dan kode produk, jalankan juga `npm run db:sync-master-item` (lihat [master-item-unit-code.md](master-item-unit-code.md#setup)).

Jalankan sekali setelah deploy: `npm run db:sync-ga-purchase-order`. Script ini aman dijalankan ulang. Isinya: membuat tabel `ga_purchase_order_item_receipts` dan `ga_purchase_order_item_realizations`, menambah kolom baru, memperluas enum `receiving_status`, mengubah index `inventory_histories` agar satu item bisa punya beberapa riwayat stok, lalu mengisi total order, qty item, dan satu goods receipt untuk item yang di-accept dengan alur lama (file `files_goods_in` / `files_goods_receipt` item lama dipindah ke receipt tersebut), serta satu realization untuk item yang realisasinya tersimpan di kolom item lama (file `files_purchase_proof` / `files_invoice` ikut dipindah).
