# Purchase Request dan GA Purchase Order

`scripts/procurement-schema.sql` dipakai untuk instalasi manual pada database baru. Pada database yang sudah berisi status dengan underscore, jalankan `node scripts/migrate-procurement-status-spaces.js` untuk memperbarui DB1 dan DB2. SQL migrasinya ada di `scripts/procurement-status-spaces.sql`. `server.js` memiliki opsi `syncProcurementModels()` untuk membuat tabel yang belum ada; `sync({ alter: false })` tidak mengubah enum tabel lama.
Semua endpoint memakai autentikasi yang sama dengan modul lain.

## Nomor dokumen

- `GET /api/purchase-requests/no/documents` mengembalikan `no_purchase_request`, contoh `PUR-TYSCG-2026-0001`.
- `GET /api/ga-purchase-orders/no/documents` mengembalikan `no_ga_purchase_order`, contoh `GAPO-TYSCG-10-2026-0001` (bulan-tahun, 4 digit; nomor urut tetap dihitung per perusahaan per tahun).
- Nomor berurut per perusahaan dan tahun berdasarkan dokumen yang sudah dibuat. Kirim nomor tersebut saat create. Kolom nomor memiliki unique constraint.

## Purchase Request

`POST /api/purchase-requests`:

```json
{
  "purchase_request_no": "PUR-TYSCG-2026-0001",
  "id_company": 1,
  "id_department": 2,
  "id_division": 3,
  "request_date": "2026-09-29",
  "purchase_request_category": "Office Equipment",
  "items": [
    {
      "id_master_item": 3,
      "brand": "HP",
      "model_number": "M404dn",
      "size": "A4",
      "material": "Plastic",
      "other": "Laser, duplex",
      "quantity_unit": "unit",
      "quantity": 2,
      "procurement_type": "Pengadaan Baru",
      "item_category": "item",
      "remarks": "For operations",
      "files_product": []
    }
  ]
}
```

`id_master_item` wajib diisi per item (master barang aktif dari `GET /api/master-items`, termasuk untuk `services`). `item_name` item selalu disalin dari master; nilai `item_name` dalam body diabaikan. `model_number` opsional. Response item berisi `master_item: { id, item_code, item_name }`; item lama yang dibuat sebelum master ada berisi `id_master_item: null`. Lihat [master-item-unit-code.md](master-item-unit-code.md).

~~`serial_number`~~ **(dihapus dari item PR)**: diganti `model_number`. Nilai lama dipindah ke `model_number` oleh `npm run db:sync-master-item`. Serial number sekarang diisi per unit saat good receipt GA PO.

`item_category` wajib diisi per item dengan nilai `item` atau `services`. `id_user_request` dan `id_requester` pada setiap item selalu diambil dari user login; nilai keduanya dalam body diabaikan. `id_department` dan `id_division` memakai data user login jika tidak dikirim. `purchase_request_category` item selalu mengikuti header.

- `GET /api/purchase-requests` dan `GET /api/purchase-requests/:id` menampilkan item, file, dan verification progress. Daftar dapat difilter dengan `id_company`, `id_department`, `id_division`, `status`, dan `purchase_request_category`.
- `PUT /api/purchase-requests/:id` mengubah draft `pending` milik pembuat. Jika `items` dikirim, daftar itu menggantikan daftar lama; sertakan `id` item untuk mempertahankannya. Jika `items` tidak dikirim, daftar lama dipertahankan.
- `PATCH /api/purchase-requests/request-manager/:id`: `pending` → `request manager`.
- `PATCH /api/purchase-requests/manager/approve/:id`: `request manager` → `request ga`.
- `PATCH /api/purchase-requests/manager/reject/:id`: body `{ "note": "Alasan" }` → `rejected manager`.
- `PATCH /api/purchase-requests/ga/approve/:id`: semua item harus mendapat keputusan dan `asset_category` (`asset` atau `non asset`); minimal satu disetujui:

```json
{
  "note": "Diperiksa GA",
  "item_decisions": [
    { "id_purchase_request_item": 11, "decision": "approved", "asset_category": "asset" },
    { "id_purchase_request_item": 12, "decision": "rejected", "asset_category": "non asset" }
  ]
}
```

- `PATCH /api/purchase-requests/ga/reject/:id`: body `{ "note": "Alasan" }` menolak seluruh item.
- `GET /api/purchase-requests/to-process-ga-order` menampilkan item yang disetujui GA dan belum masuk order. Bisa difilter dengan `id_company` dan (sejak 2026-12-01) `order_type`: `general` (item `item`/`services`) atau `maintenance & facility` (item `maintenance`/`facility`). Pakai filter ini supaya form GA PO hanya menampilkan satu jenis.

### Kategori Maintenance & Facility (sejak 2026-12-01)

Kalau `purchase_request_category` = **`Maintenance & Facility`** (tanpa membedakan huruf besar/kecil), isian item berbeda. Rancangan dan keputusan: [procurement-maintenance-facility.md](procurement-maintenance-facility.md). Kategori lain tetap memakai aturan di atas dan tidak boleh berisi item `maintenance`/`facility`.

```json
{
  "purchase_request_no": "PUR-TYSCG-2026-0002",
  "id_company": 1,
  "purchase_request_category": "Maintenance & Facility",
  "items": [
    { "item_category": "maintenance", "maintenance_item_type": "equipment", "id_inventory": 15, "brand": "Daikin",
      "quantity_unit": "unit", "quantity": 1, "maintenance_type": "Routine Maintenance", "location": "Lantai 2, Ruang Meeting" },
    { "item_category": "maintenance", "maintenance_item_type": "non equipment", "item_name": "Perbaikan atap bocor",
      "maintenance_type": "Urgent Maintenance", "location": "Gudang belakang" },
    { "item_category": "maintenance", "maintenance_item_type": "non equipment", "id_maintenance_facility_job": 4,
      "maintenance_type": "Installation Maintenance", "location": "Lantai 1" },
    { "item_category": "facility", "item_name": "Pasang partisi ruang HR", "location": "Lantai 3" }
  ]
}
```

| Isian | Maintenance – Equipment (~~Item~~) | Maintenance – Non Equipment (~~Non Item~~) | Facility |
| --- | --- | --- | --- |
| `item_category` | `maintenance` | `maintenance` | `facility` |
| `maintenance_item_type` | `equipment` (~~`item`~~) | `non equipment` (~~`non item`~~) | - |
| Barang | `id_inventory` wajib: baris inventory dengan qty > 0 (barang yang dimaintenance). `item_name` dan `id_master_item` disalin dari inventory | **Maintenance Job**: pilih dari master (`id_maintenance_facility_job`, `job_type: maintenance`) **atau** ketik `item_name` (masuk master otomatis). ~~`item_name` wajib, diketik~~ | **Facility Job**: sama, master `job_type: facility` |
| `quantity`, `quantity_unit` | Wajib | Tidak diisi (`null`) | Tidak diisi (`null`) |
| `brand`, `model_number`, `size`, `material`, `other` | Opsional; default dari inventory | Tidak diisi | Tidak diisi |
| `maintenance_type` (pengganti `procurement_type`) | Wajib: `Routine Maintenance` / `Urgent Maintenance` / `Installation Maintenance` (sejak 2026-12-09) | Wajib, pilihan sama | Tidak ada |
| `location` | Wajib (teks) | Wajib | Wajib |
| `remarks`, `files_product` | Opsional | Opsional | Opsional |

- Satu Purchase Request Maintenance & Facility boleh berisi item maintenance dan facility sekaligus.
- **Equipment / Non Equipment** (sejak 2026-12-09, P11): label baru "Maintenance Equipment" dan "Maintenance Non Equipment". Data lama sudah dimigrasi ke nilai baru. Body dengan nilai lama `item` / `non item` **sementara masih diterima** dan disimpan sebagai nilai baru; segera ganti ke `equipment` / `non equipment`. Response selalu memakai nilai baru.
- **Master Maintenance & Facility** (sejak 2026-12-09, P13): input Maintenance Job dan Facility Job sebaiknya berupa combobox dari `GET /api/maintenance-facility-jobs?job_type=maintenance|facility&search=`.
  - Pilih yang ada → kirim `id_maintenance_facility_job` (harus aktif dan `job_type`-nya sesuai jenis item); `item_name` diisi otomatis dari master.
  - Ketik baru → kirim `item_name` saja. Saat Purchase Request disimpan (create/edit), nama yang belum ada di master (dicocokkan tanpa membedakan huruf besar/kecil dan spasi berlebih, per `job_type`) otomatis **ditambahkan ke master**; yang sudah ada dipakai (yang nonaktif diaktifkan lagi). Item ditautkan ke master tersebut.
  - Response item membawa `id_maintenance_facility_job` dan `maintenance_facility_job` (`id`, `job_type`, `name`, `is_active`). `item_name` tetap salinan, jadi mengganti nama di master tidak mengubah Purchase Request lama. Item GA PO ikut menyalin `id_maintenance_facility_job`.
- Item ini tidak punya `id_master_item` dari body dan `procurement_type` selalu `null`. Response item membawa `inventory` (`id`, `product_code`, `item_name`, `serial_number`, `id_inventory_location`, `id_company`) untuk Maintenance – Item.
- Edit (`PUT`): item dicek terhadap kategori **setelah** edit. Mengganti kategori dari/ke Maintenance & Facility wajib mengirim `items` lagi (400 `items must be sent when the category changes to or from Maintenance & Facility`).
- GA approve: item Maintenance & Facility **tidak** memakai `asset_category` (tidak masuk inventory); nilai yang dikirim diabaikan dan disimpan `null`. Item lain tetap wajib `asset_category`.

| HTTP | Pesan | Kapan |
| --- | --- | --- |
| 400 | `items[i].item_category must be maintenance or facility` | Kategori Maintenance & Facility dengan item lain |
| 400 | `items[i].location is required`, `items[i].maintenance_item_type must be equipment or non equipment` (~~`must be item or non item`~~), `items[i].maintenance_type must be Routine Maintenance or Urgent Maintenance or Installation Maintenance`, `items[i].id_inventory is required`, `items[i].item_name or id_maintenance_facility_job is required` (~~`items[i].item_name is required`~~) | Isian Maintenance & Facility |
| 400 | `items[i]: job <id> is a facility job, not maintenance` (atau sebaliknya), `items[i].id_maintenance_facility_job must be a positive integer` | Pilihan master job tidak sesuai jenis item (sejak 2026-12-09) |
| 404 | `Inventory <id> not found or out of stock` | `id_inventory` tidak ada atau qty 0 |
| 404 | `Maintenance & facility job <id> not found or inactive` | `id_maintenance_facility_job` tidak ada atau nonaktif (sejak 2026-12-09) |

### Master Maintenance & Facility (`/api/maintenance-facility-jobs`, sejak 2026-12-09)

Daftar Maintenance Job dan Facility Job. Diisi HR/GA lewat endpoint ini, dan otomatis dari nama yang diketik di Purchase Request.

```json
POST /api/maintenance-facility-jobs
{ "job_type": "maintenance", "name": "Perbaikan atap bocor", "description": "Opsional" }
```

| Aksi | Method & endpoint | Keterangan |
| --- | --- | --- |
| List | `GET /api/maintenance-facility-jobs` | Urut nama. Filter: `job_type` (`maintenance` / `facility`), `search` (nama), `include_inactive=true` |
| Detail | `GET /api/maintenance-facility-jobs/:id` | |
| Tambah | `POST /api/maintenance-facility-jobs` | `job_type` dan `name` wajib; `description` opsional |
| Ubah | `PUT /api/maintenance-facility-jobs/:id` | `job_type`, `name`, `description`, `is_active` |
| Nonaktifkan | `DELETE /api/maintenance-facility-jobs/:id` | Tidak ditawarkan lagi; Purchase Request lama tetap menyimpan namanya. Kalau nama yang sama diketik lagi di Purchase Request, job ini diaktifkan lagi |

- `job_type`: `maintenance` = Maintenance Job (untuk Maintenance Non Equipment), `facility` = Facility Job.
- Nama unik per `job_type` di antara job aktif, tanpa membedakan huruf besar/kecil dan spasi berlebih (400 `A maintenance job with this name already exists`). Nama yang sama boleh ada di `maintenance` dan `facility`.
- Response membawa `name_key` (nama huruf kecil untuk pencocokan); tidak perlu ditampilkan.

## GA Purchase Order

`POST /api/ga-purchase-orders` memakai item yang tersedia pada endpoint `to-process-ga-order`. Detail barang (termasuk `id_master_item`, `item_name`, dan `model_number`), pemohon, kategori, pengadaan, `item_category`, dan `asset_category` disalin dari Purchase Request. Response item GA PO juga berisi `master_item: { id, item_code, item_name }`. ~~`serial_number`~~ item GA PO **dihapus**, diganti `model_number`. `id_company` diturunkan dari item sumber; semua item dalam satu order harus berasal dari perusahaan yang sama.

```json
{
  "ga_purchase_order_no": "GAPO-TYSCG-10-2026-0001",
  "request_date": "2026-09-29",
  "planned_purchase_date": "2026-10-10",
  "remarks": "Pembelian printer",
  "file_attachment": [],
  "items": [
    {
      "id_purchase_request": 1,
      "id_purchase_request_item": 11,
      "id_vendor": 4,
      "estimated_unit_price": 3000000,
      "estimated_total_price": 6000000,
      "sub_total": 6000000,
      "tax_ppn": true,
      "tax_pph_23": false,
      "tax_pp_20": false,
      "tax_pph_4_ayat_2": false,
      "ppn": 660000,
      "pph": 0,
      "pp_20": 0,
      "pph_4_ayat_2": 0,
      "total": 6660000,
      "files_product": [],
      "files_attachment": []
    }
  ]
}
```

Jika `files_product` item tidak dikirim saat create, file produk dari Purchase Request disalin. Jika `estimated_total_price`, `sub_total`, atau `total` tidak dikirim, nilainya dihitung dari quantity, harga satuan, dan nominal pajak yang dikirim. Item sumber langsung ditandai sudah masuk order dalam transaksi yang sama.

- `GET /api/ga-purchase-orders` dan `GET /api/ga-purchase-orders/:id` menampilkan item, file, dan verification progress. Daftar dapat difilter dengan `id_company`, `status`, dan (sejak 2026-12-01) `order_type`.

**GA PO Maintenance & Facility (sejak 2026-12-01).** Kolom `order_type` di header: `general` atau `maintenance & facility`, diisi otomatis dari item saat create (GA PO lama: `general`). Satu GA PO tidak boleh mencampur item Maintenance & Facility dengan item lain (400 `... maintenance & facility items cannot be mixed with other items in one GA purchase order`). Nomor GA PO tetap memakai urutan `GAPO-...` yang sama. Item tanpa qty (maintenance non item, facility) dihitung sebagai qty 1 untuk `estimated_total_price`. Item GA PO ikut membawa `maintenance_item_type`, `maintenance_type`, `location`, `id_inventory`, dan `inventory`. Alurnya ada di [ga-purchase-order-status.md](ga-purchase-order-status.md): setelah kasir approve statusnya `request realization` (bukan `request receiving`), hanya purchase realization, dan **tidak pernah masuk inventory**.
- `PUT /api/ga-purchase-orders/:id` hanya dapat dilakukan pembuat selama status `request ga manager`. `items` yang dikirim menggantikan daftar lama; item yang dihapus dari draft dilepas kembali agar dapat masuk order lain.
### Alur approval GA Purchase Order

| Tahap | Endpoint approve | Status awal → status berikutnya |
|---|---|---|
| 1. GA Staff | `POST /api/ga-purchase-orders` | → `request ga manager` |
| 2. HRGA SPV/Manager | `PATCH /ga-manager/approve/:id` | `request ga manager` → `request director` |
| 3. Direktur | `PATCH /director/approve/:id` | `request director` → `request spv/manager fat` |
| 4. Internal FAT SPV/Manager | `PATCH /fat/approve/:id` | `request spv/manager fat` → `request cashier` |
| 5. Cashier | `PATCH /cashier/approve/:id` | `request cashier` → `request receiving` (GA PO Maintenance & Facility: → `request realization`) |
| 6. GA Staff (per item) | `/ga-staff/realization`, `/ga-staff/accept`, `/ga-staff/receipt` (draft good receipt), `/ga-staff/receipt/accept`, `/ga-staff/return`, `/ga-staff/refund` (`/:id/items/:itemId`); refund di-approve FAT lewat `/fat/refund/approve/:id/items/:itemId` | `request receiving` → `finished` setelah semua item accepted / refunded |

Semua endpoint di atas berawalan `/api/ga-purchase-orders`. Penolakan memakai `/ga-manager/reject/:id`, `/director/reject/:id`, `/fat/reject/:id`, atau `/cashier/reject/:id` dengan body `{ "note": "Alasan" }`, dan mengubah status menjadi `rejected ga manager`, `rejected director`, `rejected spv/manager fat`, atau `rejected cashier`.

Pada tahap 5, kasir wajib mengirim data dan bukti pembayaran:

```json
{
  "payment_amount": 6660000,
  "payment_date": "2026-10-06",
  "payment_method": "petty cash",
  "petty_cash_method": "transfer",
  "payment_note": "Transfer BCA",
  "files_payment": []
}
```

`payment_method` wajib: `petty cash` atau `bank`. `petty_cash_method` (`cash` atau `transfer`) wajib jika `payment_method` = `petty cash`; untuk `bank` nilainya disimpan `null`.

Pada tahap 6, GA Staff memproses **setiap item** secara terpisah: simpan purchase realization dulu, lalu Accepted / Returned dengan goods receipt (qty tersisa dikurangi `quantity_returned` masuk inventory; `quantity_good` hanya riwayat). Accepted bisa dengan serial number per unit (`has_serial_number` + `units`), sehingga setiap unit menjadi baris inventory sendiri dengan kode produk sendiri. Return dilakukan 2 langkah: simpan good receipt sebagai draft (belum masuk inventory, bisa diedit/dihapus), lalu Accepted semua atau Returned dengan memilih unit (dengan serial) atau mengisi `quantity_returned` (tanpa serial); sisanya masuk inventory. Qty yang di-return menunggu barang pengganti (Accepted lagi) atau diselesaikan dengan refund yang di-approve FAT SPV/Manager per item. Begitu semua item `accepted` atau `refunded`, status order otomatis menjadi `finished`. Detail body, status item, list item yang di-return (`GET /returned-items`), dan total order (`sub_total`, `ppn`, `pph`, `pp_20`, `pph_4_ayat_2`, `total` = jumlah semua item) ada di [ga-purchase-order-status.md](ga-purchase-order-status.md).

Aksi per item tercatat di verification progress dengan `id_ga_purchase_order_item` (beserta `ga_purchase_order_item.item_name`).

Order lama yang masih berstatus `return request ga manager` / `return request cashier` (alur return lama) tetap bisa diselesaikan lewat endpoint approve/reject GA Manager dan kasir, lalu kembali ke `request receiving`.

Setiap create, update, submit, approve, reject, realization, accept, return, dan refund membuat verification progress. Nilai `procurement_type` yang diterima: `Pengadaan Rutin`, `Pembaruan Stok`, `Pengadaan Baru`.

Untuk setiap array file (`files_product`, `files_attachment`, `file_attachment`, `files_payment`, `files_purchase_proof`, `files_invoice`, `files_goods_in`, `files_goods_receipt`, `files_return_delivery_proof`, `files_return_waybill`, `files_refund_proof`), item baru mengikuti format file proyek ini: `original_name`, `stored_name`, `url`, `mime_type`, dan `size`. Nama `indonesian_name` dan `mandarin_name` opsional; keduanya memakai `original_name` jika tidak diisi. Saat update, sertakan `id` file lama yang ingin dipertahankan.

## Inventory

Saat GA Staff menekan **Accepted** atau **Returned** pada sebuah item (`PATCH /api/ga-purchase-orders/ga-staff/accept|return/:id/items/:itemId`), `quantity_received - quantity_returned` dari goods receipt tersebut otomatis masuk ke inventory dalam transaksi yang sama, **hanya jika** `item_category` = `item` dan hasilnya > 0. Accepted selalu memasukkan seluruh qty tersisa. `quantity_good` hanya riwayat pemeriksaan dan tidak memengaruhi stok.

- Stok masuk ke company GA PO (`id_company`) di **lokasi default company tersebut** (`companies.id_inventory_location`, master `GET /api/inventory-locations`). Jika company belum punya lokasi default, Accepted/Returned ditolak (409) `Company ... has no default inventory location; set it in master company first`.
- Jika sudah ada inventory dengan barang yang sama (`id_master_item`; untuk barang tanpa master: `item_name` dan `id_master_item` kosong), `brand`, `model_number`, `serial_number`, `size`, `material`, `other`, `id_company`, dan `id_inventory_location` yang sama persis, qty receipt tersebut ditambahkan ke inventory tersebut. Field kosong (`null` atau string kosong) dianggap sama. Serial number yang berbeda selalu menjadi baris terpisah. Detail dan kode produk: [master-item-unit-code.md](master-item-unit-code.md).
- Jika ada satu saja yang berbeda, dibuat data inventory baru. `received_date` (tanggal penerimaan) inventory baru diisi dari `goods_in_date` goods receipt; inventory yang sudah ada tidak diubah tanggalnya.
- `asset_category` item GA PO disimpan di inventory baru. Untuk inventory yang sudah ada, `asset_category` hanya diisi jika masih kosong.
- `files_product` dari item GA PO disalin ke inventory. File dengan `stored_name` yang sudah ada di inventory tersebut tidak disalin ulang.
- Setiap penambahan dicatat di `histories` (inventory, GA PO, item GA PO, goods receipt, user, quantity, `received_date` = `goods_in_date` goods receipt). History dari stock opname tidak punya `received_date` (`null`). Kolom `received_date` di `inventories`, `inventory_requests`, dan `inventory_histories` dibuat dengan `npm run db:sync-inventory-received-date`; data lama berisi `null`. Satu item GA PO bisa menambah stok beberapa kali (sekali per goods receipt).

Endpoint:

- `GET /api/inventories` dengan filter `search` (nama barang, `product_code`, `serial_number`, atau `model_number`), `id_master_item`, `in_stock=true` (hanya baris dengan qty > 0), `purchase_request_category`, `asset_category`, `page`, dan `limit`. Response daftar hanya berisi `files_product`, tanpa `histories`.
- `GET /api/inventories/:id` menampilkan inventory beserta `files_product` dan `histories`.
Inventory hanya bertambah lewat dua jalur: goods receipt item GA PO (di atas), dan inventory request yang sudah di-approve (di bawah). Tidak ada lagi endpoint `POST /api/inventories` untuk menambah stok langsung.

- `GET /api/inventories/check-stock?item_name=Printer&brand=HP&serial_number=M404dn&size=&material=&other=` mengembalikan stok inventory yang `item_name`, `brand`, `serial_number`, `size`, `material`, dan `other`-nya sama persis (field kosong atau tidak dikirim dianggap kosong). `item_name` wajib. Jika tidak ada yang cocok, response `{ "id_inventory": null, "quantity": 0, "quantity_unit": null }`. **Belum disesuaikan** dengan master barang dan `model_number`: tetap mencocokkan field lama di atas, lihat [master-item-unit-code.md](master-item-unit-code.md).

## Inventory Request (input stok manual dengan approval)

Input stok manual dibuat sebagai request satu barang per request, lalu di-approve satu kali. Siapa yang boleh approve diatur di approval flow dengan `approval_for` = `inventory request` dan status `pending`. Status request: `pending` → `approve` atau `reject`.

`POST /api/inventory-requests`:

```json
{
  "id_master_item": 3,
  "brand": "HP",
  "model_number": "M404dn",
  "size": "A4",
  "material": "Plastic",
  "other": "Laser",
  "purchase_request_category": "Office Equipment",
  "asset_category": "asset",
  "quantity_unit": "unit",
  "quantity": 2,
  "has_serial_number": true,
  "units": [{ "serial_number": "SN-001" }, { "serial_number": "SN-002" }],
  "received_date": "2026-10-20",
  "id_company": 2,
  "note": "Stok awal",
  "files_product": []
}
```

`id_master_item`, `quantity_unit`, `quantity` (> 0), `received_date` (tanggal penerimaan), dan `id_company` wajib. `item_name` disalin dari master barang. `asset_category` opsional (`asset` / `non asset`). `has_serial_number` + `units` opsional: satu serial per unit, sama seperti good receipt GA PO. ~~`serial_number`~~ request **dihapus**, diganti `model_number`. Detail: [inventory-request-frontend.md](inventory-request-frontend.md) dan [master-item-unit-code.md](master-item-unit-code.md).

- `GET /api/inventory-requests` (filter `search`, `status`, `page`, `limit`) dan `GET /api/inventory-requests/:id` menampilkan request, `files_product`, `inventory` (setelah approve), dan `verification_progress`, plus `is_can_approve_reject` dan `action_label` seperti fitur approval lain.
- `PUT /api/inventory-requests/:id`: hanya pembuat, hanya selama `pending`. Kirim field yang ingin diubah saja. Untuk `files_product`, sertakan `id` file lama yang ingin dipertahankan.
- `PATCH /api/inventory-requests/approve/:id` (body `{ "note": "..." }` opsional): stok ditambahkan ke inventory dengan aturan pencocokan yang sama seperti GA PO, `files_product` disalin, history dicatat dengan `id_inventory_request`, dan `id_inventory` request diisi. Request dengan serial: setiap unit menjadi baris inventory sendiri, `units[].id_inventory` terisi, dan `id_inventory` request tetap `null`.
- `PATCH /api/inventory-requests/reject/:id`: body `{ "note": "Alasan" }` wajib. Stok tidak berubah.
- Request yang sudah `approve` atau `reject` tidak bisa diedit, di-approve, atau di-reject lagi (409).
