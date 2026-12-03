// Document tree of a quotation (docs/quotation-document-structure.md) against
// in-memory documents.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");
const structure = require("../src/services/quotation/quotationDocumentStructure.service");
const controller = require("../src/controllers/quotation/quotation.controller");
const { models } = require("../src/models");

const day = (value) => new Date(`${value}T00:00:00Z`);
const contract = (id, data) => ({
  id, id_quotation: 37, id_root_contract: null, id_previous_contract: null, version: 1, is_adendum: false,
  is_active: true, contract_no: `CT-${id}`, contract_adendum_no: null, date: day("2026-12-03"),
  status: "approve by customer", ...data,
});
const invoice = (id, data) => ({
  id, id_contract: 2, id_pre_order: null, id_contract_payment: null, id_pre_order_payment: null, id_debit_note: null,
  invoice_no: `INV-${id}`, date: day("2026-12-05"), currency_type: "idr", sub_total: "100", total: "111",
  payment_amount: null, tax_ppn: false, tax_pph_23: false, pph: "0", tax_pph_4_ayat_2: false, pph_4_ayat_2: "0",
  tax_invoice_status: "none", tax_invoice_no: null, is_final: false, status: "waiting for payment", is_active: true, ...data,
});
const debitNote = (id, data) => ({
  id, id_contract: 2, id_pre_order: null, id_contract_payment: null, id_pre_order_payment: null, debit_note_no: `DN-${id}`,
  date: day("2026-12-05"), currency_type: "idr", sub_total: "50", total: "50", payment_amount: null,
  status: "approved", is_active: true, ...data,
});

const tables = () => ({
  Quotation: [
    { id: 37, quotation_no: "QT-37", quotation_title_indo: "QT", date: day("2026-12-03"), status: "approved", is_history: false },
    { id: 38, quotation_no: "QT-38", is_history: false, status: "approved" },
    { id: 40, quotation_no: "QT-37", is_history: true, id_quotation_parent: 37 },
    { id: 41, quotation_no: "QT-41", is_history: false, status: "pending" },
  ],
  QuotationCategory: [{ id: 1, id_quotation: 37, is_active: true }, { id: 2, id_quotation: 37, is_active: false }],
  QuotationService: [
    { id_quotation_category: 1, total_price_idr: "500", total_price_rmb: "5", is_active: true },
    { id_quotation_category: 1, total_price_idr: "999", total_price_rmb: "0", is_active: false },
    { id_quotation_category: 2, total_price_idr: "999", total_price_rmb: "0", is_active: true },
  ],
  QuotationServiceSupporting: [{ id_quotation_category: 1, total_price_idr: "100", total_price_rmb: null, is_active: true }],
  Contract: [
    // Chain: 2 -> 5 (addendum) -> 6 (addendum from another quotation)
    contract(2, { is_active: false }),
    contract(5, { id_root_contract: 2, id_previous_contract: 2, version: 2, is_adendum: true, is_active: false, contract_adendum_no: "ADD-1" }),
    contract(6, { id_quotation: 38, id_root_contract: 2, id_previous_contract: 5, version: 3, is_adendum: true, contract_adendum_no: "ADD-2", status: "pending" }),
    // A second chain, a deleted contract and a contract of another quotation
    contract(7),
    contract(8, { is_active: false }),
    contract(9, { id_quotation: 99 }),
  ],
  ContractService: [
    { id_contract: 2, total_price_idr: "600", total_price_rmb: "6", is_active: true },
    { id_contract: 6, total_price_idr: "700", total_price_rmb: "7", is_active: true },
  ],
  PreOrder: [
    { id: 10, id_contract: 2, pre_order_no: "PO-10", date: day("2026-12-04"), status: "approved", is_active: true },
    { id: 11, id_contract: 6, pre_order_no: "PO-11", date: day("2026-12-04"), status: "pending", is_active: true },
    { id: 12, id_contract: 2, pre_order_no: "PO-12", date: day("2026-12-04"), status: "pending", is_active: false },
  ],
  PreOrderCategory: [{ id: 3, id_pre_order: 10, is_active: true }],
  PreOrderService: [{ id_pre_order_category: 3, total_price_idr: "200", total_price_rmb: "2", is_active: true }],
  PreOrderServiceSupporting: [{ id_pre_order_category: 3, total_price_idr: "50", total_price_rmb: "0", is_active: true }],
  Invoice: [
    invoice(20, { id_contract_payment: 1, total: "109", payment_amount: "109", tax_ppn: true, tax_invoice_status: "issued",
      tax_invoice_no: "FP-1", tax_pph_23: true, pph: "2", is_final: true, status: "wht verification" }),
    invoice(21, { id_pre_order: 10, id_pre_order_payment: 1, id_debit_note: 31, tax_invoice_status: "issued", payment_amount: "60" }),
    invoice(22, { id_contract: null, id_pre_order: 11 }),
    invoice(23, { id_pre_order: 12, status: "cancelled" }),
    invoice(24, { is_active: false }),
    invoice(25, { id_contract: 9 }),
  ],
  DebitNote: [
    debitNote(30),
    debitNote(31, { id_pre_order: 10, id_pre_order_payment: 1, status: "paid", payment_amount: "50" }),
  ],
  ContractPayment: [{ id: 1, payment_time_indo: "Termin kontrak", payment_time_mandarin: "ZH" }],
  PreOrderPayment: [{ id: 1, payment_time_indo: "Termin PO", payment_time_mandarin: "ZH" }],
  InvoicePayment: [
    { id_invoice: 20, status: "accepted" },
    { id_invoice: 20, status: "rejected" },
    { id_invoice: 21, status: "accepted" },
  ],
  InvoiceWithholdingTax: [
    { id_invoice: 20, tax_type: "pph_23", status: "verification" },
    { id_invoice: 20, tax_type: "pph_4_ayat_2", status: "clear" },
  ],
});

function matches(row, where = {}) {
  return (
    Object.entries(where).every(([key, value]) => (Array.isArray(value) ? value.includes(row[key]) : row[key] == value)) &&
    (!where[Op.or] || where[Op.or].some((part) => matches(row, part)))
  );
}

function mockDb(t, data = tables()) {
  const kept = [];
  let queries = 0;
  for (const [name, rows] of Object.entries(data)) {
    const Model = models.db1[name];
    for (const [key, fn] of [
      ["findAll", async ({ where } = {}) => { queries += 1; return rows.filter((row) => matches(row, where)); }],
      ["findByPk", async (id) => rows.find((row) => row.id == id) ?? null],
    ]) {
      kept.push([Model, key, Model[key]]);
      Model[key] = fn;
    }
  }
  t.after(() => { for (const [Model, key, value] of kept.reverse()) Model[key] = value; });
  return { queries: () => queries };
}

const numbers = (nodes) => nodes.map((node) => node.document_no);

test("contracts are grouped per chain with their document status", async (t) => {
  mockDb(t);
  const tree = await structure.get(37);
  assert.deepEqual(
    tree.contracts.map((head) => [head.document_no, head.type, head.document_status, head.addendums.map((row) => [
      row.document_no, row.type, row.addendum_no, row.document_status, row.status, row.quotation_no,
    ])]),
    [
      ["CT-2", "contract", "replaced", [
        ["CT-5", "addendum", "ADD-1", "replaced", "approve by customer", "QT-37"],
        ["CT-6", "addendum", "ADD-2", "effective", "pending", "QT-38"],
      ]],
      ["CT-7", "contract", "active", []],
    ],
  );
  assert.deepEqual(tree.summary, {
    contract: 2, addendum: 2, pre_order: 2, invoice: 4, debit_note: 2, tax_invoice: 1, withholding_tax: 1, payment: 2,
  });
});

test("each invoice and debit note appears once, under its pre order or its contract", async (t) => {
  mockDb(t);
  const [head] = (await structure.get(37)).contracts;
  // INV-23 is on the contract because its pre order was deleted.
  assert.deepEqual(numbers(head.invoices), ["INV-20", "INV-23"]);
  assert.deepEqual(numbers(head.debit_notes), ["DN-30"]);
  assert.deepEqual(numbers(head.pre_orders), ["PO-10"]);
  assert.deepEqual(numbers(head.pre_orders[0].invoices), ["INV-21"]);
  assert.deepEqual(numbers(head.pre_orders[0].debit_notes), ["DN-31"]);
  const [, effective] = head.addendums;
  assert.deepEqual(numbers(effective.pre_orders), ["PO-11"]);
  assert.deepEqual(numbers(effective.pre_orders[0].invoices), ["INV-22"]);
});

test("amounts come from the active services, or from the stored total", async (t) => {
  mockDb(t);
  const tree = await structure.get(37);
  const [head] = tree.contracts;
  const amounts = (node) => [node.amount_idr, node.amount_rmb];
  assert.deepEqual(amounts(tree), [600, 5]);
  assert.deepEqual(amounts(head), [600, 6]);
  assert.deepEqual(amounts(head.addendums[1]), [700, 7]);
  assert.deepEqual(amounts(head.pre_orders[0]), [250, 2]);
  assert.deepEqual(amounts(tree.contracts[1]), [0, 0]);
  const [inv] = head.invoices;
  assert.deepEqual([inv.sub_total, inv.amount, inv.currency_type, inv.title_indo], [100, 109, "idr", "Termin kontrak"]);
  assert.equal(head.pre_orders[0].debit_notes[0].title_indo, "Termin PO");
  assert.equal(head.debit_notes[0].title_indo, null);
});

test("invoice badges: tax invoice, withholding tax and payment", async (t) => {
  mockDb(t);
  const [head] = (await structure.get(37)).contracts;
  const badges = ({ tax_invoice, withholding_tax, payment }) => ({ tax_invoice, withholding_tax, payment });
  assert.deepEqual(badges(head.invoices[0]), {
    tax_invoice: { required: true, status: "issued", tax_invoice_no: "FP-1" },
    withholding_tax: {
      required: true,
      status: "verification",
      items: [{ tax_type: "pph_23", status: "verification" }, { tax_type: "pph_4_ayat_2", status: "clear" }],
    },
    payment: { amount: 109, is_paid_off: true, proofs: 1 },
  });
  // Without PPN there is no tax invoice, also when the final invoice was issued.
  assert.deepEqual(badges(head.pre_orders[0].invoices[0]), {
    tax_invoice: { required: false, status: "none", tax_invoice_no: null },
    withholding_tax: { required: false, status: "none", items: [] },
    payment: { amount: 60, is_paid_off: false, proofs: 1 },
  });
  assert.deepEqual(head.pre_orders[0].debit_notes[0].payment, { amount: 50, is_paid_off: true });
});

test("a chain is shown from every quotation in it, a history row as its quotation", async (t) => {
  mockDb(t);
  assert.deepEqual(numbers((await structure.get(38)).contracts), ["CT-2"]);
  const history = await structure.get(40);
  assert.equal(history.id, 37);
  assert.equal(history.contracts.length, 2);
});

test("a quotation without contracts has an empty tree, an unknown one is 404", async (t) => {
  mockDb(t);
  const tree = await structure.get(41);
  assert.deepEqual(tree.contracts, []);
  assert.equal(tree.summary.invoice, 0);
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await controller.getDocumentStructure({ params: { id: 999 }, query: {} }, res);
  assert.equal(res.code, 404);
});

test("the number of queries does not grow with the documents", async (t) => {
  const data = tables();
  for (let id = 100; id < 200; id += 1) data.Invoice.push(invoice(id, { id_pre_order: 10 }));
  const db = mockDb(t, data);
  await structure.get(37);
  assert.ok(db.queries() <= 20, `${db.queries()} queries`);
});
