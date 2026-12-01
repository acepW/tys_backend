const service = require("../../services/gaPurchaseOrder/gaPurchaseOrder.service");
const { successResponse, errorResponse } = require("../../utils/response");

function respondError(res, error) {
  return errorResponse(res, error.message, error.statusCode || 500);
}

function validateItems(items) {
  if (!Array.isArray(items) || !items.length) return "items must be a non-empty array";
  const seen = new Set();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || !Number.isInteger(Number(item.id_purchase_request_item)) || Number(item.id_purchase_request_item) <= 0)
      return `items[${i}].id_purchase_request_item must be a positive integer`;
    if (seen.has(Number(item.id_purchase_request_item))) return "items contains duplicate purchase request items";
    seen.add(Number(item.id_purchase_request_item));
    for (const key of ["files_product", "files_attachment"])
      if (item[key] !== undefined && !Array.isArray(item[key])) return `items[${i}].${key} must be an array`;
  }
  return null;
}

function validateFileArrays(body) {
  for (const key of ["files_payment", "files_purchase_proof", "files_invoice", "files_goods_in", "files_goods_receipt",
    "files_return_delivery_proof", "files_return_waybill", "files_refund_proof",
    "files_refund_received_proof"])
    if (body[key] !== undefined && !Array.isArray(body[key])) return `${key} must be an array`;
  return null;
}

class GaPurchaseOrderController {
  async getNo(req, res) {
    try { return successResponse(res, await service.getNo(req.query?.is_double_database !== "false")); }
    catch (error) { return respondError(res, error); }
  }

  async getAll(req, res) {
    try {
      const where = {};
      for (const key of ["id_company", "status", "order_type"]) if (req.query?.[key]) where[key] = req.query[key];
      return successResponse(res, await service.getAll(where, Number(req.query?.page) || null, Number(req.query?.limit) || null));
    } catch (error) { return respondError(res, error); }
  }

  async getReturnedItems(req, res) {
    try {
      const itemWhere = {};
      const orderWhere = {};
      for (const key of ["id_ga_purchase_order", "id_vendor", "receiving_status"])
        if (req.query?.[key]) itemWhere[key] = req.query[key];
      if (req.query?.id_company) orderWhere.id_company = req.query.id_company;
      return successResponse(res, await service.getReturnedItems(itemWhere, orderWhere,
        Number(req.query?.page) || null, Number(req.query?.limit) || null, req.query?.search?.trim()));
    } catch (error) { return respondError(res, error); }
  }

  async getById(req, res) {
    try {
      const result = await service.getById(req.params.id);
      return result ? successResponse(res, result) : errorResponse(res, "GA purchase order not found", 404);
    } catch (error) { return respondError(res, error); }
  }

  async create(req, res) {
    try {
      const body = req.body || {};
      if (!body.ga_purchase_order_no) return errorResponse(res, "ga_purchase_order_no is required", 400);
      const invalid = validateItems(body.items);
      if (invalid) return errorResponse(res, invalid, 400);
      if (body.file_attachment !== undefined && !Array.isArray(body.file_attachment))
        return errorResponse(res, "file_attachment must be an array", 400);
      return successResponse(res, await service.create(body, body.items, req.user.id,
        body.is_double_database !== false), "GA purchase order created", 201);
    } catch (error) { return respondError(res, error); }
  }

  async update(req, res) {
    try {
      const body = req.body || {};
      if (body.items !== undefined) {
        const invalid = validateItems(body.items);
        if (invalid) return errorResponse(res, invalid, 400);
      }
      if (body.file_attachment !== undefined && !Array.isArray(body.file_attachment))
        return errorResponse(res, "file_attachment must be an array", 400);
      return successResponse(res, await service.update(req.params.id, body, body.items,
        req.user.id, body.is_double_database !== false), "GA purchase order updated");
    } catch (error) { return respondError(res, error); }
  }

  // Builds a per-item receiving handler; call receives (id, itemId, userId, body, isDoubleDatabase).
  itemAction(call, message) {
    return async (req, res) => {
      try {
        const body = req.body || {};
        const invalid = validateFileArrays(body);
        if (invalid) return errorResponse(res, invalid, 400);
        return successResponse(res, await call(req.params.id, req.params.itemId, req.user.id,
          body, body.is_double_database !== false), message);
      } catch (error) { return respondError(res, error); }
    };
  }

  saveRealization = this.itemAction((...args) => service.saveRealization(...args),
    "GA purchase order item realization saved");
  acceptItem = this.itemAction((...args) => service.acceptItem(...args), "GA purchase order item accepted");
  saveReceipt = this.itemAction((...args) => service.saveReceipt(...args), "GA purchase order goods receipt saved");
  acceptReceipt = this.itemAction((...args) => service.acceptReceipt(...args),
    "GA purchase order goods receipt accepted");
  returnItem = this.itemAction((...args) => service.returnItem(...args), "GA purchase order item returned");

  async deleteReceipt(req, res) {
    try {
      return successResponse(res, await service.deleteReceipt(req.params.id, req.params.itemId, req.user.id,
        req.query?.is_double_database !== "false"), "GA purchase order goods receipt deleted");
    } catch (error) { return respondError(res, error); }
  }
  requestRefund = this.itemAction((...args) => service.requestRefund(...args),
    "GA purchase order item refund requested");
  approveRefund = this.itemAction((id, itemId, userId, body, isDouble) =>
    service.refundDecision(id, itemId, userId, true, body, isDouble), "GA purchase order item refund approved");
  rejectRefund = this.itemAction((id, itemId, userId, body, isDouble) =>
    service.refundDecision(id, itemId, userId, false, body, isDouble), "GA purchase order item refund rejected");

  async action(req, res) {
    try {
      const body = req.body || {};
      const invalid = validateFileArrays(body);
      if (invalid) return errorResponse(res, invalid, 400);
      return successResponse(res, await service.action(req.params.id, req.params.action,
        req.user.id, body, body.is_double_database !== false), "GA purchase order status updated");
    } catch (error) { return respondError(res, error); }
  }
}

module.exports = new GaPurchaseOrderController();
