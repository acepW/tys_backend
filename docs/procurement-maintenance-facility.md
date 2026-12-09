# Purchase Request & GA PO: Maintenance & Facility, dan Kode Produk 3 Digit (permintaan 2026-12-01)

Analisis permintaan 2026-12-01 terhadap sistem, beserta rancangan, tahapan, dan pertanyaan. **Status: rancangan disetujui 2026-12-01 (semua default). Fase M-A s.d. M-D selesai di kode (2026-12-01); migrasi database belum dijalankan. Perubahan 2026-12-09 (P11–P13, fase M-E): Equipment / Non Equipment, Installation Maintenance, dan master Maintenance & Facility, selesai di kode.** Alur Purchase Request dan GA PO yang sekarang tidak berubah; ini hanya tambahan. Panduan yang berlaku sekarang: [procurement.md](procurement.md), [ga-purchase-order-status.md](ga-purchase-order-status.md), [master-item-unit-code.md](master-item-unit-code.md).

## 1. Kode produk inventory 3 digit

Sekarang `product_code` = `<item_code>-` + nomor minimal **5 digit** (`LTP-00001`), konstanta `PRODUCT_CODE_DIGITS = 5` di `inventory.service.js`. Permintaan: minimal **3 digit** (`LTP-001`, ..., `LTP-999`, lalu `LTP-1000`).

Hal yang perlu dibereskan sekaligus: nomor berikutnya dicari dari kode **terpanjang** lalu terbesar. Kalau kode lama 5 digit dan kode baru 3 digit bercampur, `LTP-00012` (lebih panjang) selalu terbaca sebagai yang terakhir, sehingga `LTP-013` bisa dibuat berulang. Jadi kode lama perlu diubah ke 3 digit (P1), atau pencarian nomor terakhir diubah menjadi berdasarkan angka.

## 2. Purchase Request kategori Maintenance & Facility

Sekarang `purchase_request_category` di header berupa teks bebas dan disalin ke setiap item. Setiap item wajib punya master barang (`id_master_item`), qty, unit, `procurement_type` (Pengadaan Rutin / Pembaruan Stok / Pengadaan Baru), dan `item_category` (`item` / `services`).

Kalau kategori header **Maintenance & Facility**, isian item berbeda:

| Isian | Barang biasa (sekarang) | Maintenance – Item | Maintenance – Non Item | Facility |
| --- | --- | --- | --- | --- |
| `item_category` | `item` / `services` | `maintenance` | `maintenance` | `facility` |
| Jenis | - | `maintenance_item_type`: `item` | `maintenance_item_type`: `non item` | - |
| Barang | `id_master_item` (master) | `id_inventory`: pilih barang di inventory; nama dan master barang disalin dari inventory | `item_name` diketik manual | `item_name` diketik manual |
| Qty, unit | Wajib | Wajib | Tidak diisi | Tidak diisi |
| Spesifikasi (brand, model, size, material, other) | Opsional | Sama seperti barang biasa | Tidak diisi | Tidak diisi |
| `procurement_type` | Wajib | Diganti `maintenance_type`: `Routine Maintenance` / `Urgent Maintenance` (wajib) | `maintenance_type` (wajib) | Tidak ada |
| `location` | - | Wajib | Wajib | Wajib |
| Remarks, file produk | Opsional | Opsional | Opsional | Opsional |

**Model item: satu tabel `purchase_request_items`, bukan model terpisah (usulan).** Item Maintenance & Facility tetap melewati semua tahap yang sama: approval Manager dan GA per item (`ga_decision`), daftar `to-process-ga-order`, dan disalin ke item GA PO. Model terpisah berarti menggandakan seluruh jalur itu (keputusan GA, relasi ke GA PO, file, progress). Bedanya hanya beberapa kolom dan aturan validasi, jadi cukup:

- kolom baru: `maintenance_item_type`, `maintenance_type`, `location`, `id_inventory`;
- `item_category` ditambah `maintenance` dan `facility`;
- `quantity`, `quantity_unit`, `procurement_type` boleh kosong (hanya untuk item Maintenance & Facility);
- validasi dipilih berdasarkan kategori header.

## 3. GA PO Maintenance & Facility

- **Tidak boleh dicampur** dengan barang biasa: satu GA PO berisi item Maintenance & Facility saja, atau barang biasa saja.
- **Nomor** tetap memakai urutan GA PO yang sama (`GAPO-...`). Nomor Purchase Request juga tetap.
- **Tidak ada receiving** dan **tidak masuk inventory** mana pun. Setelah kasir approve, GA Staff hanya mengisi purchase realization per item.
- **Pembeda di GA PO**: kolom `order_type` di header, `general` atau `maintenance & facility`, diisi otomatis dari item saat dibuat. Dipakai untuk filter list dan untuk membedakan tampilan.

Alur GA PO Maintenance & Facility (usulan):

| Tahap | Sama dengan sekarang? |
| --- | --- |
| GA Staff buat → `request ga manager` → `request director` → `request spv/manager fat` → `request cashier` | Sama |
| Kasir approve → **`request realization`** (status baru), bukan `request receiving` | Baru |
| GA Staff simpan purchase realization per item (`/ga-staff/realization`, endpoint yang sama) | Sama |
| Semua item sudah punya minimal satu realization → `finished` otomatis | Baru |
| Accept, good receipt, return, refund | Ditolak (409) untuk GA PO Maintenance & Facility |

## Tahapan

| Fase | Isi | Status |
| --- | --- | --- |
| M-A | Kode produk minimal 3 digit + perbaikan pencarian nomor terakhir + (P1) ubah kode lama | Selesai di kode (2026-12-01) |
| M-B | Purchase Request: kolom baru, `item_category` maintenance/facility, validasi per jenis, GA approve tanpa `asset_category` untuk item ini | Selesai di kode (2026-12-01) |
| M-C | GA PO: `order_type`, larangan campur, status `request realization`, selesai dari realization, aksi receiving ditolak, filter list | Selesai di kode (2026-12-01) |
| M-D | Migrasi database, test, dan dokumen frontend | Selesai (2026-12-01): [procurement.md](procurement.md), [ga-purchase-order-status.md](ga-purchase-order-status.md), [master-item-unit-code.md](master-item-unit-code.md); test `tests/procurementMaintenance.test.js` |
| M-E | (2026-12-09, P11–P13) Item / Non Item → Equipment / Non Equipment (dengan alias sementara); `Installation Maintenance`; master `maintenance_facility_jobs` + endpoint, job diketik di Purchase Request masuk master, item PR dan GA PO menyimpan `id_maintenance_facility_job`; migrasi + backfill | Selesai di kode (2026-12-09); migrasi belum dijalankan |

## Pertanyaan

Default dipakai kalau tidak dijawab lain.

| No | Pertanyaan | Default |
| --- | --- | --- |
| P1 | Kode produk lama yang sudah 5 digit (`LTP-00001`) | Diubah ke 3 digit lewat script migrasi (`LTP-001`; angka ≥ 1000 tetap apa adanya). Kalau kode lama sudah tercetak di label barang, jawab "jangan diubah": kode lama dibiarkan dan nomor berikutnya dihitung dari angkanya |
| P2 | Nilai persis kategori header | `Maintenance & Facility` (cocok tanpa membedakan huruf besar/kecil). Kategori lain tetap teks bebas seperti sekarang |
| P3 | Satu Purchase Request Maintenance & Facility boleh berisi item maintenance dan facility sekaligus? | Boleh. Purchase Request kategori lain tidak boleh berisi item maintenance/facility, dan sebaliknya |
| P4 | Maintenance – Item: `id_inventory` itu barang yang dimaintenance (mis. AC yang diservis)? Spesifikasinya? | Ya. `id_inventory` wajib dari inventory dengan qty > 0; `item_name` dan `id_master_item` disalin dari inventory; brand, model, size, material, other default dari inventory dan boleh diubah. Qty tidak dicek terhadap stok |
| P5 | `location` berupa apa? | Teks bebas (mis. "Lantai 2, Ruang Meeting"), bukan master lokasi inventory |
| P6 | Maintenance – Non Item juga wajib `maintenance_type`? | Ya, Routine / Urgent berlaku untuk kedua jenis maintenance |
| P7 | GA approve Purchase Request: `asset_category` untuk item Maintenance & Facility? | Tidak diisi (tidak masuk inventory); hanya keputusan approve/reject |
| P8 | Status GA PO setelah kasir approve | Status baru `request realization`; `finished` otomatis setelah setiap item punya minimal satu purchase realization. Realization tetap bisa ditambah setelah `finished`, seperti sekarang |
| P9 | `receiving_status` item GA PO Maintenance & Facility | Tidak dipakai (tetap `pending`); penanda selesai item = sudah punya realization (`has_realization` di response) |
| P10 | Filter list | `GET /purchase-requests/to-process-ga-order` dan `GET /ga-purchase-orders` mendapat filter `order_type` (`general` / `maintenance & facility`), supaya frontend memisahkan keduanya |
| P11 | (2026-12-09) Maintenance Item / Non Item diganti nama Equipment / Non Equipment: nilai sistem atau label saja? | **Dijawab 2026-12-09 (default):** nilai sistem diganti `equipment` / `non equipment` di item PR dan item GA PO, data lama dimigrasi. Body dengan `item` / `non item` sementara diterima dan disimpan sebagai nilai baru |
| P12 | (2026-12-09) Type Maintenance ditambah Installation Maintenance: berlaku untuk mana? | **Dijawab 2026-12-09 (default):** `Installation Maintenance` untuk Maintenance Equipment dan Non Equipment |
| P13 | (2026-12-09) Maintenance Job (Non Equipment) dan Facility Job disimpan ke master Maintenance & Facility? | **Dijawab 2026-12-09 (semua default):** satu master `maintenance_facility_jobs` dengan `job_type` `maintenance` / `facility`, dikelola semua user login. Item memilih `id_maintenance_facility_job` atau mengetik `item_name`; nama baru masuk master saat Purchase Request disimpan (create/edit). Pencocokan tanpa beda huruf besar/kecil dan spasi; job nonaktif yang cocok diaktifkan lagi. `item_name` tetap salinan. Migrasi mengisi master dari nama job PR lama dan menautkan item PR serta item GA PO-nya |

## Implementasi fase M-A s.d. M-D

Dikerjakan 2026-12-01. Test: `tests/procurementMaintenance.test.js` (baru), `tests/inventoryProductCode.test.js`; test Purchase Request, GA PO, dan inventory yang sudah ada tetap lulus tanpa diubah, kecuali ekspektasi format kode produk dan urutan sync tabel.

**M-A Kode produk**

- `PRODUCT_CODE_DIGITS` 5 → 3. `nextProductCode` membaca semua kode `KODE-%` lalu mengambil angka terbesar (~~kode terpanjang lalu terbesar~~), jadi kode lebar campuran aman.

**M-B Purchase Request**

- Konstanta bersama: `src/services/procurement/maintenanceFacility.js` (`isMaintenanceFacility`, `orderTypeOf`, nilai enum).
- `purchase_request_items`: `item_category` + `maintenance` / `facility`; kolom baru `maintenance_item_type`, `maintenance_type`, `location`, `id_inventory`; `quantity`, `quantity_unit`, `procurement_type` boleh `null`. Relasi `inventory`.
- Validasi item pindah ke service (`validateItems(items, category)`), dipakai controller saat create dan service saat edit (dicek terhadap kategori setelah edit). Aturan kategori lain tidak berubah.
- GA approve: item Maintenance & Facility tanpa `asset_category` (P7).
- `to-process-ga-order?order_type=` (P10).

**M-C GA PO**

- `ga_purchase_orders.order_type` (`general` / `maintenance & facility`), status baru `request realization`. Item GA PO menyalin kolom Maintenance & Facility.
- Tipe order dari item pertama; item lain harus sama (P3). Item tanpa qty dihitung qty 1 untuk harga.
- Kasir approve → `request realization`; semua aksi penerimaan barang ditolak di `receivingItem` (satu titik untuk semua aksi item); `finishIfRealized` menyelesaikan order setelah setiap item punya realization (P8, P9).
- Filter list `?order_type=`.
- Urutan `syncProcurementModels`: `InventoryLocation` dan `Inventory` dipindah sebelum Purchase Request / GA PO, karena `id_inventory` di item merujuk ke `inventories` (tanpa ini, instalasi database baru gagal).

**Deploy — belum dijalankan**

1. `npm run db:sync-procurement-maintenance` (DB1 dan DB2, aman dijalankan ulang), **wajib sebelum kode ini jalan**:
   - kolom baru dan enum item Purchase Request / GA PO;
   - `order_type` (GA PO lama: `general`) dan status `request realization`;
   - kode produk 4 digit ke atas dipendekkan di `inventories` dan `inventory_opname_items` (P1);
   - melaporkan Purchase Request yang sudah berkategori "Maintenance & Facility" (yang `pending` harus mengikuti isian baru saat diedit).
2. (2026-12-09) `npm run db:sync-procurement-maintenance-jobs` (DB1 dan DB2, aman dijalankan ulang), setelah langkah 1, **wajib sebelum kode fase M-E jalan**:
   - tabel `maintenance_facility_jobs`;
   - `maintenance_item_type` `item`/`non item` → `equipment`/`non equipment` dan `maintenance_type` + `Installation Maintenance` di item PR dan item GA PO;
   - kolom `id_maintenance_facility_job`, lalu master diisi dari nama job item PR lama dan item PR + GA PO ditautkan.

## Implementasi fase M-E (2026-12-09, P11–P13)

- `maintenanceFacility.js`: `MAINTENANCE_ITEM_TYPES` = `equipment` / `non equipment`, alias `item` / `non item` (`maintenanceItemTypeOf`); `MAINTENANCE_TYPES` + `Installation Maintenance`; `JOB_TYPES`, `jobTypeOf`.
- `purchase_request_items` dan `ga_purchase_order_items`: ENUM `maintenance_item_type` dan `maintenance_type` baru, kolom `id_maintenance_facility_job` (relasi `maintenance_facility_job`).
- Model `MaintenanceFacilityJob` (`maintenance_facility_jobs`: `job_type`, `name`, `name_key`, `description`, `is_active`), service `src/services/procurement/maintenanceFacilityJob.service.js`, endpoint `/api/maintenance-facility-jobs`.
- Purchase Request: `validateItems` mengganti alias di tempat dan menerima `id_maintenance_facility_job` sebagai pengganti `item_name`; `syncItems` memanggil `resolveItems` (pilih master atau tambah/aktifkan job dari nama yang diketik) sebelum menyimpan. GA PO menyalin `id_maintenance_facility_job`.
- Migrasi: `scripts/sync-procurement-maintenance-jobs.js` (`npm run db:sync-procurement-maintenance-jobs`), setelah `db:sync-procurement-maintenance`: tabel master, ENUM baru (data `item`/`non item` dipindah), kolom job, backfill master dari item PR lama dan tautkan item PR + GA PO.
- `syncProcurementModels`: `MaintenanceFacilityJob` disinkron sebelum Purchase Request / GA PO (FK dari item).
- Test: `tests/procurementMaintenance.test.js` (validasi + alias, Installation, resolve job, master CRUD, salinan ke GA PO), `tests/procurement.test.js` (urutan sync).
