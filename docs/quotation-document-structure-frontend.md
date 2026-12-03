# Panduan Frontend: Document Structure Quotation

Pohon dokumen dari satu quotation: contract, addendum, PO (Pre Order), invoice, dan debit note.

`GET /api/quotations/document-structure/:id`

- `:id` adalah id quotation. Dari halaman Contract Detail, pakai `id_quotation` milik contract.
- Memakai cookie login yang sama seperti endpoint lain. Tidak ada body dan pagination.
- Id riwayat revisi quotation menghasilkan pohon quotation induknya.
- Quotation tidak ditemukan: `404`. Quotation tanpa contract: `contracts` berupa array kosong.

## Susunan

```text
quotation
├─ summary                       jumlah dokumen (baris atas halaman)
└─ contracts[]                   satu item per rangkaian contract
   ├─ pre_orders[]
   │  ├─ invoices[]
   │  └─ debit_notes[]
   ├─ invoices[]                 langsung dari contract, tanpa PO
   ├─ debit_notes[]              langsung dari contract, tanpa PO
   └─ addendums[]                urut versi; isinya pre_orders, invoices, debit_notes
```

PO, invoice, dan debit note berada di versi contract tempat dibuat. Dokumen yang dibuat sebelum addendum tetap di contract lama, dan setiap dokumen hanya muncul satu kali. Dokumen yang dihapus tidak dikirim; yang `rejected` atau `cancelled` tetap dikirim.

## Field

### Semua dokumen

| Field | Isi |
| --- | --- |
| `type` | `quotation`, `contract`, `addendum`, `pre_order`, `invoice`, `debit_note` |
| `id` | Id dokumen, untuk membuka halaman detailnya |
| `document_no` | Nomor dokumen |
| `title_indo`, `title_mandarin` | Nama dokumen. Invoice dan debit note memakai nama termin pembayaran; bisa `null` |
| `date` | Tanggal dokumen (periode contract belum ada) |
| `status` | Status dokumen, sama seperti di endpoint masing-masing |

### Nilai

| Dokumen | Field |
| --- | --- |
| Quotation, contract, addendum, PO | `amount_idr`, `amount_rmb`: jumlah service (quotation dan PO termasuk service supporting) |
| Invoice, debit note | `amount`: total tersimpan; `sub_total`: sebelum pajak; `currency_type`: `idr` / `rmb` |

### Contract dan addendum

| Field | Isi |
| --- | --- |
| `document_status` | `active`: contract aktif. `effective`: contract aktif hasil addendum. `replaced`: sudah diganti addendum |
| `addendum_no` | Nomor addendum, misalnya `ADD-1`; `null` untuk contract awal |
| `version` | Urutan versi, contract awal = 1 |
| `id_quotation`, `quotation_no` | Quotation versi ini. Addendum bisa memakai quotation lain; tampilkan `quotation_no` kalau `id_quotation` berbeda dengan quotation yang dibuka |

`document_status` tidak melihat approval: addendum yang masih `pending` atau `rejected` juga `effective`. Tampilkan `status` di sampingnya.

### Badge invoice

| Field | Isi |
| --- | --- |
| `tax_invoice` | FP. `required`: invoice memakai PPN. `status`: `none`, `requested`, `issued`, `cancelled`. `tax_invoice_no`: nomor FP |
| `withholding_tax` | Bukti potong. `required`: ada PPh 23 / PPh 4(2). `status`: `none`, `waiting`, `verification`, `rejected`, `clear`. `items`: status per `tax_type` (`pph_23`, `pph_4_ayat_2`) |
| `payment` | `amount`: sudah dibayar. `is_paid_off`: lunas. `proofs`: jumlah bukti bayar yang diterima |

Badge FP hijau kalau `tax_invoice.status` = `issued`, PPh kalau `withholding_tax.status` = `clear`, Paid kalau `payment.is_paid_off`. Sembunyikan badge FP / PPh kalau `required` = `false`. `withholding_tax.status` tetap `none` sampai invoice lunas. Kalau ada dua bukti potong, `status` mengambil yang belum selesai.

Field invoice lain: `proforma_invoice_no`, `is_final`, `id_debit_note`, `id_contract`, `id_pre_order`. Debit note punya `payment` berisi `amount` dan `is_paid_off`.

### `summary`

| Field | Jumlah |
| --- | --- |
| `contract`, `addendum`, `pre_order`, `invoice`, `debit_note` | Dokumen di pohon, termasuk yang `replaced`, `rejected`, dan `cancelled` |
| `tax_invoice` | FP yang sudah terbit |
| `withholding_tax` | Bukti potong yang sudah diterima |
| `payment` | Bukti bayar invoice yang sudah diterima |

## Contoh response

```json
{
  "success": true,
  "code": 200,
  "message": "Quotation document structure retrieved successfully",
  "data": {
    "type": "quotation",
    "id": 37,
    "document_no": "037/QT/TYSCG/XII/2026",
    "title_indo": "Nama QT",
    "title_mandarin": "Nama QT",
    "date": "2026-12-03T00:00:00.000Z",
    "amount_idr": 600000000,
    "amount_rmb": 0,
    "status": "approved",
    "summary": {
      "contract": 1, "addendum": 1, "pre_order": 1, "invoice": 1, "debit_note": 0,
      "tax_invoice": 1, "withholding_tax": 0, "payment": 1
    },
    "contracts": [
      {
        "type": "contract",
        "id": 2,
        "id_previous_contract": null,
        "id_quotation": 37,
        "quotation_no": "037/QT/TYSCG/XII/2026",
        "document_no": "002/KPJ/TYSCG/XII/2026",
        "addendum_no": null,
        "version": 1,
        "title_indo": "Nama CT",
        "title_mandarin": "Nama CT",
        "date": "2026-12-03T00:00:00.000Z",
        "amount_idr": 600000000,
        "amount_rmb": 0,
        "status": "approve by customer",
        "document_status": "replaced",
        "pre_orders": [],
        "invoices": [],
        "debit_notes": [],
        "addendums": [
          {
            "type": "addendum",
            "id": 5,
            "id_previous_contract": 2,
            "id_quotation": 37,
            "quotation_no": "037/QT/TYSCG/XII/2026",
            "document_no": "002/KPJ/TYSCG/XII/2026",
            "addendum_no": "ADD-1",
            "version": 2,
            "title_indo": "Nama Addendum",
            "title_mandarin": "Nama Addendum",
            "date": "2026-12-03T00:00:00.000Z",
            "amount_idr": 600000000,
            "amount_rmb": 0,
            "status": "approve by customer",
            "document_status": "effective",
            "pre_orders": [
              {
                "type": "pre_order",
                "id": 8,
                "id_contract": 5,
                "document_no": "008/PO/TYSCG/XII/2026",
                "title_indo": "Nama PO",
                "title_mandarin": "Nama PO",
                "date": "2026-12-03T00:00:00.000Z",
                "amount_idr": 200000000,
                "amount_rmb": 0,
                "status": "approved",
                "invoices": [
                  {
                    "type": "invoice",
                    "id": 15,
                    "document_no": "015/INV/TYSCG/XII/2026",
                    "proforma_invoice_no": "015/PRO/INV/TYSCG/XII/2026",
                    "is_final": true,
                    "id_debit_note": null,
                    "id_contract": 5,
                    "id_pre_order": 8,
                    "title_indo": "Termin 1",
                    "title_mandarin": "Termin 1",
                    "date": "2026-12-03T00:00:00.000Z",
                    "currency_type": "idr",
                    "sub_total": 100000000,
                    "amount": 109000000,
                    "status": "paid waiting wht",
                    "tax_invoice": { "required": true, "status": "issued", "tax_invoice_no": "0100012612345678" },
                    "withholding_tax": {
                      "required": true,
                      "status": "waiting",
                      "items": [{ "tax_type": "pph_23", "status": "waiting" }]
                    },
                    "payment": { "amount": 109000000, "is_paid_off": true, "proofs": 1 }
                  }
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
}
```
