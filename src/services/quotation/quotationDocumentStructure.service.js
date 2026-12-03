const { Op } = require("sequelize");
const { models } = require("../../models");

const plain = (row) => (row?.toJSON ? row.toJSON() : row);
const ids = (rows, field = "id") => [...new Set(rows.map((row) => row[field]).filter((id) => id != null))];

const groupBy = (rows, key) => {
  const groups = new Map();
  for (const row of rows) {
    const id = typeof key === "function" ? key(row) : row[key];
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups;
};

// Rows of a model where field is one of values, without a query when there are none.
const findIn = async (Model, field, values, options = {}) => {
  if (!values.length) return [];
  const rows = await Model.findAll({ ...options, where: { [field]: values, ...options.where } });
  return rows.map(plain);
};

const PRICES = ["total_price_idr", "total_price_rmb"];
const BY_DATE = [["date", "ASC"], ["id", "ASC"]];

// The PPh types the client withholds (and sends a receipt for), as in invoice.service.
const WHT_SOURCES = { pph_23: ["tax_pph_23", "pph"], pph_4_ayat_2: ["tax_pph_4_ayat_2", "pph_4_ayat_2"] };
// The status that still needs work wins over the ones that are done.
const WHT_ORDER = ["rejected", "verification", "waiting", "clear"];

/**
 * Document tree of a quotation: contract chains (original contract and its
 * addendums) -> pre orders -> invoices and debit notes. Every document type is
 * read with a flat query and the tree is built in memory.
 * Design: docs/quotation-document-structure.md
 */
class QuotationDocumentStructureService {
  async get(id, isDoubleDatabase = true) {
    const db = isDoubleDatabase ? models.db1 : models.db2;
    const quotation = await this._findQuotation(id, db);

    const contracts = await this._findContracts(quotation.id, db);
    const contractIds = ids(contracts);
    const preOrders = await findIn(db.PreOrder, "id_contract", contractIds, {
      where: { is_active: true },
      order: BY_DATE,
    });
    const preOrderIds = ids(preOrders);
    const [invoices, debitNotes] = await Promise.all([
      this._findBilling(db.Invoice, contractIds, preOrderIds),
      this._findBilling(db.DebitNote, contractIds, preOrderIds),
    ]);
    const billing = [...invoices, ...debitNotes];

    const [
      quotationAmount,
      contractServices,
      preOrderAmounts,
      contractPayments,
      preOrderPayments,
      payments,
      withholdingTaxes,
      chainQuotations,
    ] = await Promise.all([
      this._categoryAmounts(db.QuotationCategory, "id_quotation", [quotation.id], "id_quotation_category", [
        db.QuotationService,
        db.QuotationServiceSupporting,
      ]),
      findIn(db.ContractService, "id_contract", contractIds, {
        attributes: ["id_contract", ...PRICES],
        where: { is_active: true },
      }),
      this._categoryAmounts(db.PreOrderCategory, "id_pre_order", preOrderIds, "id_pre_order_category", [
        db.PreOrderService,
        db.PreOrderServiceSupporting,
      ]),
      this._findTerms(db.ContractPayment, ids(billing, "id_contract_payment")),
      this._findTerms(db.PreOrderPayment, ids(billing, "id_pre_order_payment")),
      findIn(db.InvoicePayment, "id_invoice", ids(invoices), { attributes: ["id_invoice", "status"] }),
      findIn(db.InvoiceWithholdingTax, "id_invoice", ids(invoices), {
        attributes: ["id_invoice", "tax_type", "status"],
      }),
      findIn(db.Quotation, "id", ids(contracts, "id_quotation"), { attributes: ["id", "quotation_no"] }),
    ]);

    const contractAmounts = this._sumPrices(groupBy(contractServices, "id_contract"));
    const quotationNos = new Map(chainQuotations.map((row) => [row.id, row.quotation_no]));
    const paymentsByInvoice = groupBy(payments, "id_invoice");
    const taxesByInvoice = groupBy(withholdingTaxes, "id_invoice");

    const term = (row) =>
      row.id_pre_order_payment != null
        ? preOrderPayments.get(row.id_pre_order_payment)
        : contractPayments.get(row.id_contract_payment);
    const invoiceNodes = invoices.map((row) =>
      this._invoiceNode(row, term(row), paymentsByInvoice.get(row.id) || [], taxesByInvoice.get(row.id) || []),
    );
    const debitNoteNodes = debitNotes.map((row) => this._debitNoteNode(row, term(row)));

    // A document from a pre order also carries the contract of that pre order, so
    // it belongs to the pre order first. When its pre order was deleted it stays
    // visible on the contract.
    const shownPreOrders = new Set(preOrderIds);
    const parent = (row) =>
      shownPreOrders.has(row.id_pre_order) ? `pre_order:${row.id_pre_order}` : `contract:${row.id_contract}`;
    const invoicesByParent = groupBy(invoiceNodes, parent);
    const debitNotesByParent = groupBy(debitNoteNodes, parent);
    const billingOf = (key) => ({
      invoices: invoicesByParent.get(key) || [],
      debit_notes: debitNotesByParent.get(key) || [],
    });

    const preOrdersByContract = groupBy(
      preOrders.map((row) => ({
        type: "pre_order",
        id: row.id,
        id_contract: row.id_contract,
        document_no: row.pre_order_no,
        title_indo: row.pre_order_title_indo,
        title_mandarin: row.pre_order_title_mandarin,
        date: row.date,
        ...this._amounts(preOrderAmounts, row.id),
        status: row.status,
        ...billingOf(`pre_order:${row.id}`),
      })),
      "id_contract",
    );

    const contractNode = (row, isHead) => ({
      type: row.is_adendum ? "addendum" : "contract",
      id: row.id,
      id_previous_contract: row.id_previous_contract,
      id_quotation: row.id_quotation,
      quotation_no: quotationNos.get(row.id_quotation) || null,
      document_no: row.contract_no,
      addendum_no: row.contract_adendum_no || null,
      version: row.version,
      title_indo: row.contract_title_indo,
      title_mandarin: row.contract_title_mandarin,
      date: row.date,
      ...this._amounts(contractAmounts, row.id),
      status: row.status,
      document_status: row.is_active === false ? "replaced" : row.is_adendum ? "effective" : "active",
      pre_orders: preOrdersByContract.get(row.id) || [],
      ...billingOf(`contract:${row.id}`),
      ...(isHead && { addendums: [] }),
    });

    // One entry per chain: its original contract, with the addendums under it.
    const chains = [...groupBy(contracts, (row) => row.id_root_contract || row.id).values()].map((versions) => {
      const [head, ...rest] = [...versions].sort((a, b) => a.version - b.version || a.id - b.id);
      return { ...contractNode(head, true), addendums: rest.map((row) => contractNode(row, false)) };
    });

    return {
      type: "quotation",
      id: quotation.id,
      document_no: quotation.quotation_no,
      title_indo: quotation.quotation_title_indo,
      title_mandarin: quotation.quotation_title_mandarin,
      date: quotation.date,
      ...this._amounts(quotationAmount, quotation.id),
      status: quotation.status,
      summary: {
        contract: contracts.filter((row) => !row.is_adendum).length,
        addendum: contracts.filter((row) => row.is_adendum).length,
        pre_order: preOrders.length,
        invoice: invoices.length,
        debit_note: debitNotes.length,
        tax_invoice: invoices.filter((row) => row.tax_invoice_no && row.tax_invoice_status === "issued").length,
        withholding_tax: withholdingTaxes.filter((row) => row.status === "clear").length,
        payment: payments.filter((row) => row.status === "accepted").length,
      },
      contracts: chains,
    };
  }

  // A revision history row stands for the quotation it was cloned from.
  async _findQuotation(id, db) {
    let quotation = plain(await db.Quotation.findByPk(id));
    if (quotation?.is_history && quotation.id_quotation_parent)
      quotation = plain(await db.Quotation.findByPk(quotation.id_quotation_parent));
    if (!quotation) {
      const error = new Error("Quotation not found");
      error.statusCode = 404;
      throw error;
    }
    return quotation;
  }

  // Every version of the chains the quotation is part of, also the versions made
  // from another quotation. Inactive means replaced by a next version, or deleted
  // when there is none; deleted ones are left out.
  async _findContracts(idQuotation, db) {
    const own = (
      await db.Contract.findAll({ attributes: ["id", "id_root_contract"], where: { id_quotation: idQuotation } })
    ).map(plain);
    if (!own.length) return [];
    const rootIds = [...new Set(own.map((row) => row.id_root_contract || row.id))];
    const versions = (
      await db.Contract.findAll({
        where: { [Op.or]: [{ id: rootIds }, { id_root_contract: rootIds }] },
        order: BY_DATE,
      })
    ).map(plain);
    const replaced = new Set(ids(versions, "id_previous_contract"));
    return versions.filter((row) => row.is_active !== false || replaced.has(row.id));
  }

  async _findBilling(Model, contractIds, preOrderIds) {
    if (!contractIds.length) return [];
    const rows = await Model.findAll({
      where: {
        is_active: true,
        [Op.or]: [{ id_contract: contractIds }, ...(preOrderIds.length ? [{ id_pre_order: preOrderIds }] : [])],
      },
      order: BY_DATE,
    });
    return rows.map(plain);
  }

  async _findTerms(Model, paymentIds) {
    const rows = await findIn(Model, "id", paymentIds, {
      attributes: ["id", "payment_time_indo", "payment_time_mandarin"],
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  // Services (and supporting services) of a document, through its categories.
  async _categoryAmounts(Category, documentField, documentIds, categoryField, serviceModels) {
    const categories = await findIn(Category, documentField, documentIds, {
      attributes: ["id", documentField],
      where: { is_active: true },
    });
    const documentOf = new Map(categories.map((row) => [row.id, row[documentField]]));
    const services = await Promise.all(
      serviceModels.map((Model) =>
        findIn(Model, categoryField, ids(categories), {
          attributes: [categoryField, ...PRICES],
          where: { is_active: true },
        }),
      ),
    );
    return this._sumPrices(groupBy(services.flat(), (row) => documentOf.get(row[categoryField])));
  }

  _sumPrices(groups) {
    return new Map(
      [...groups].map(([id, rows]) => [
        id,
        {
          amount_idr: rows.reduce((sum, row) => sum + Number(row.total_price_idr || 0), 0),
          amount_rmb: rows.reduce((sum, row) => sum + Number(row.total_price_rmb || 0), 0),
        },
      ]),
    );
  }

  _amounts(amounts, id) {
    return amounts.get(id) || { amount_idr: 0, amount_rmb: 0 };
  }

  // Invoices and debit notes have no title of their own, so the payment term is used.
  _billingFields(row, term) {
    return {
      id_contract: row.id_contract,
      id_pre_order: row.id_pre_order,
      title_indo: term?.payment_time_indo || null,
      title_mandarin: term?.payment_time_mandarin || null,
      date: row.date,
      currency_type: row.currency_type,
      sub_total: Number(row.sub_total || 0),
      amount: Number(row.total || 0),
      status: row.status,
    };
  }

  _invoiceNode(row, term, payments, taxes) {
    const total = Number(row.total || 0);
    const paid = Number(row.payment_amount || 0);
    return {
      type: "invoice",
      id: row.id,
      document_no: row.invoice_no,
      proforma_invoice_no: row.proforma_invoice_no || null,
      is_final: row.is_final === true,
      id_debit_note: row.id_debit_note,
      ...this._billingFields(row, term),
      tax_invoice: {
        required: row.tax_ppn === true,
        // tax_invoice_status also runs for a final invoice without PPN, which has
        // no tax invoice.
        status: row.tax_ppn === true ? row.tax_invoice_status : "none",
        tax_invoice_no: row.tax_invoice_no || null,
      },
      withholding_tax: {
        required: Object.values(WHT_SOURCES).some(([flag, amount]) => row[flag] === true && Number(row[amount]) > 0),
        status: WHT_ORDER.find((status) => taxes.some((tax) => tax.status === status)) || "none",
        items: taxes.map(({ tax_type, status }) => ({ tax_type, status })),
      },
      payment: {
        amount: paid,
        is_paid_off: total > 0 && paid >= total,
        proofs: payments.filter((payment) => payment.status === "accepted").length,
      },
    };
  }

  _debitNoteNode(row, term) {
    return {
      type: "debit_note",
      id: row.id,
      document_no: row.debit_note_no,
      ...this._billingFields(row, term),
      payment: { amount: Number(row.payment_amount || 0), is_paid_off: row.status === "paid" },
    };
  }
}

module.exports = new QuotationDocumentStructureService();
