# Document Structure Quotation (permintaan 2026-12-03)

Rancangan endpoint yang menampilkan pohon dokumen dari satu quotation: Quotation → Contract / Addendum → Purchase Order (Pre Order) → Invoice / Debit Note. **Status (2026-12-03): disetujui (semua default, D3 diperjelas). Fase 1, fase 2, dan T1 selesai di kode.** Panduan frontend: [quotation-document-structure-frontend.md](quotation-document-structure-frontend.md). Test: `tests/quotationDocumentStructure.test.js`.

## Kondisi sekarang

| Relasi | Di database | Catatan |
| --- | --- | --- |
| Quotation → Contract | `contracts.id_quotation` | Satu quotation bisa punya lebih dari satu contract (rangkaian terpisah) |
| Contract → Addendum | `id_previous_contract`, `id_root_contract`, `version`, `is_adendum` | Dibuat lewat `POST /contracts` dengan `replace_contract_id`. Contract lama langsung `is_active = false` |
| Contract → Pre Order | `pre_orders.id_contract` (wajib) | PO tetap menunjuk versi contract saat PO dibuat; tidak ikut pindah ke addendum |
| Contract → Invoice / Debit Note | `id_contract` terisi, `id_pre_order` kosong | `source_type = contract` |
| Pre Order → Invoice / Debit Note | `id_pre_order` terisi | `id_contract` **juga** terisi, jadi tidak boleh dihitung dua kali di contract |
| Debit Note lama / manual | `source_type` kosong | Ditempatkan langsung di contract |

Yang **tidak ada** di database: periode contract (tanggal mulai–akhir), nama invoice, nama debit note, total nilai quotation / contract / PO (hanya ada per service), dan status `active` / `effective`.

## Rancangan

### R1. Endpoint

`GET /quotations/document-structure/:id` (login saja, sama seperti GET quotation lain; `is_double_database` sama seperti GET lain). 404 kalau quotation tidak ada. Kalau `id` adalah riwayat revisi (`is_history`), yang dipakai quotation induknya.

### R2. Bentuk pohon

```text
Quotation
├─ contracts[]                  satu item per rangkaian contract
│   ├─ versi awal (Contract)
│   │   ├─ pre_orders[]
│   │   │   ├─ invoices[]
│   │   │   └─ debit_notes[]
│   │   ├─ invoices[]           langsung dari contract
│   │   └─ debit_notes[]        langsung dari contract
│   └─ addendums[]              urut versi, isinya sama dengan versi awal
└─ (PO, invoice, dan debit note selalu di bawah versi contract asalnya)
```

### R3. Status contract

`document_status` dihitung, sedangkan `status` tetap status approval yang tersimpan.

| `document_status` | Aturan |
| --- | --- |
| `active` | `is_active = true` dan bukan addendum |
| `effective` | `is_active = true` dan hasil addendum |
| `replaced` | `is_active = false` dan sudah ada versi penggantinya |

Contract `is_active = false` tanpa pengganti berarti dihapus, jadi tidak ditampilkan. PO, invoice, dan debit note `is_active = false` juga tidak ditampilkan. Dokumen `rejected` dan `cancelled` tetap ditampilkan dengan statusnya.

### R4. Field setiap dokumen

| Field | Quotation | Contract / Addendum | Pre Order | Invoice | Debit Note |
| --- | --- | --- | --- | --- | --- |
| `document_no` | `quotation_no` | `contract_no` (+ `addendum_no`) | `pre_order_no` | `invoice_no` (+ `proforma_invoice_no`) | `debit_note_no` |
| `title_indo`, `title_mandarin` | judul | judul | judul | termin pembayaran (D4) | termin pembayaran (D4) |
| `date` | `date` | `date` | `date` | `date` | `date` |
| Nilai | jumlah service (D3) | jumlah service (D3) | jumlah service (D3) | `total` | `total` |
| `status` | status | status + `document_status` | status | status | status |

Nilai quotation, contract, dan PO dikirim sebagai `amount_idr` dan `amount_rmb`. Nilai invoice dan debit note dikirim sebagai `amount` (`total` tersimpan), `sub_total`, dan `currency_type`.

Invoice dan debit note yang PO-nya sudah dihapus tetap tampil, langsung di bawah contract.

### R5. Contoh response

```json
{
  "type": "quotation",
  "id": 37,
  "document_no": "037/QT/TYSCG/XII/2026",
  "title_indo": "Nama QT",
  "title_mandarin": "...",
  "date": "2026-12-03",
  "amount_idr": 600000000,
  "amount_rmb": 0,
  "status": "approved",
  "summary": { "contract": 1, "addendum": 1, "pre_order": 3, "invoice": 2, "debit_note": 0 },
  "contracts": [
    {
      "type": "contract",
      "id": 2,
      "document_no": "002/KPJ/TYSCG/XII/2026",
      "addendum_no": null,
      "version": 1,
      "id_quotation": 37,
      "amount_idr": 600000000,
      "status": "approve by customer",
      "document_status": "replaced",
      "pre_orders": [],
      "invoices": [],
      "debit_notes": [],
      "addendums": [
        {
          "type": "addendum",
          "id": 5,
          "document_no": "002/KPJ/TYSCG/XII/2026",
          "addendum_no": "ADD-1",
          "version": 2,
          "document_status": "effective",
          "pre_orders": [
            {
              "type": "pre_order",
              "id": 8,
              "document_no": "008/PO/TYSCG/XII/2026",
              "status": "approved",
              "invoices": [
                { "type": "invoice", "id": 15, "document_no": "015/INV/TYSCG/XII/2026", "amount": 100000000, "currency_type": "idr", "status": "waiting for payment" }
              ],
              "debit_notes": []
            }
          ],
          "invoices": [],
          "debit_notes": []
        }
      ]
    }
  ]
}
```

### R6. Cara mengambil data

Setiap jenis dokumen diambil dengan satu query datar, lalu pohon disusun di memori. Jadi jumlah query tetap walau dokumennya banyak, dan baris tidak berlipat karena join. Tidak perlu perubahan tabel untuk fase 1 dan 2.

## Tahapan

| Fase | Isi | Status |
| --- | --- | --- |
| 1 | Endpoint pohon (R1–R6), `document_status`, `summary` jumlah dokumen, test, panduan frontend | Selesai (2026-12-03) |
| 2 | Badge invoice: FP, bukti potong (PPh), bayar; `summary` FP / bukti potong / bukti bayar seperti header gambar 1 | Selesai (2026-12-03) |
| 3 | Perbaikan alur addendum | T1 selesai (2026-12-03); T2 dan T3 tidak diubah (D7) |

## Temuan di alur addendum yang sudah ada

| No | Temuan | Dampak ke pohon |
| --- | --- | --- |
| T1 | Nomor addendum dihitung dari `version - 1` contract lama, jadi addendum pertama bernomor `ADD-0` | Nomor tampil mulai dari 0. **Diperbaiki 2026-12-03:** addendum baru mulai dari `ADD-1`. Nomor lama tidak diubah, jadi rangkaian yang sudah punya `ADD-0` berlanjut ke `ADD-2` |
| T2 | Contract lama langsung nonaktif saat addendum **dibuat**, belum saat disetujui. Addendum yang ditolak juga tidak mengaktifkan kembali contract lama | Addendum yang masih `pending` atau `rejected` sudah tampil `effective` |
| T3 | Menghapus addendum tidak mengaktifkan kembali contract lama | Quotation bisa tidak punya contract `active` / `effective` sama sekali |

## Pertanyaan

Dijawab 2026-12-03: semua memakai default. D3 diperjelas: dokumen yang menyimpan total memakai nilai tersimpan itu.

| No | Pertanyaan | Default |
| --- | --- | --- |
| D1 | PO, invoice, dan debit note yang dibuat sebelum addendum ditaruh di mana? | Tetap di bawah versi contract asalnya (contract lama). Tidak dipindah ke addendum, karena termin pembayarannya milik versi itu |
| D2 | Apakah addendum yang belum disetujui customer boleh berstatus `effective`? | Ya, mengikuti permintaan: contract aktif hasil addendum = `effective`. Status approval-nya tetap terlihat di `status` |
| D3 | Nilai quotation, contract, dan PO dihitung dari mana? | Jumlah service aktif. Untuk quotation dan PO ditambah service supporting. Government cost tidak dihitung. **Jawaban:** ikut default, tapi dokumen yang punya total (invoice, debit note) memakai `total` tersimpan |
| D4 | Invoice dan debit note tidak punya nama. Kolom "Nama INV" diisi apa? | Nama termin pembayarannya (`payment_time_indo` / `payment_time_mandarin`); kosong kalau tidak ada termin |
| D5 | Contract tidak punya periode (contoh: 03/12/2026–02/12/2027). Perlu kolom baru? | Tidak di fase ini, yang dikirim `date`. Kalau perlu, ditambah `start_date` dan `end_date` di create / update contract |
| D6 | Addendum bisa dibuat dengan quotation baru. Apakah versi dari quotation lain ikut tampil? | Ya, seluruh rangkaian tampil. Versi dari quotation lain ditandai lewat `id_quotation` dan `quotation_no` |
| D7 | Apakah T1–T3 diperbaiki? | T1 diperbaiki untuk addendum baru. T2 dan T3 tidak diubah dulu karena mengubah alur contract |
| D8 | Perlu endpoint yang sama dari contract (gambar 1 adalah Contract Detail)? | Tidak. Frontend memakai `id_quotation` milik contract |
