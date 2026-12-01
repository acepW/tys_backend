const service = require("../../services/purchaseRequest/purchaseRequest.service");
const { successResponse, errorResponse } = require("../../utils/response");

const editable = [
  "purchase_request_no",
  "id_company",
  "id_department",
  "id_division",
  "request_date",
  "purchase_request_category",
];

function pick(body) {
  return Object.fromEntries(
    editable
      .filter((key) => body[key] !== undefined)
      .map((key) => [key, body[key]]),
  );
}

function respondError(res, error) {
  return errorResponse(res, error.message, error.statusCode || 500);
}

class PurchaseRequestController {
  async getNo(req, res) {
    try {
      return successResponse(
        res,
        await service.getNo(req.query?.is_double_database !== "false"),
      );
    } catch (error) {
      return respondError(res, error);
    }
  }

  async getAll(req, res) {
    try {
      const where = {};
      for (const key of [
        "id_company",
        "id_department",
        "id_division",
        "status",
        "purchase_request_category",
      ])
        if (req.query?.[key]) where[key] = req.query[key];
      return successResponse(
        res,
        await service.getAll(
          where,
          Number(req.query?.page) || null,
          Number(req.query?.limit) || null,
        ),
      );
    } catch (error) {
      return respondError(res, error);
    }
  }

  async getById(req, res) {
    try {
      const result = await service.getById(req.params.id);
      return result
        ? successResponse(res, result)
        : errorResponse(res, "Purchase request not found", 404);
    } catch (error) {
      return respondError(res, error);
    }
  }

  async getToProcessGaOrder(req, res) {
    try {
      return successResponse(
        res,
        await service.getToProcessGaOrder(req.query?.id_company, req.query?.order_type),
      );
    } catch (error) {
      return respondError(res, error);
    }
  }

  async create(req, res) {
    try {
      const body = req.body || {};
      const data = pick(body);
      if (
        !data.purchase_request_no ||
        !data.id_company ||
        !data.purchase_request_category
      ) {
        return errorResponse(
          res,
          "purchase_request_no, id_company, and purchase_request_category are required",
          400,
        );
      }
      // Item rules depend on the category (Maintenance & Facility, 2026-12-01).
      const invalid = service.validateItems(body.items, data.purchase_request_category);
      if (invalid) return errorResponse(res, invalid, 400);
      data.id_department ??= req.user.id_department ?? null;
      data.id_division ??= req.user.id_division ?? null;
      return successResponse(
        res,
        await service.create(
          data,
          body.items,
          req.user.id,
          body.is_double_database !== false,
        ),
        "Purchase request created",
        201,
      );
    } catch (error) {
      return respondError(res, error);
    }
  }

  async update(req, res) {
    try {
      const body = req.body || {};
      // The service checks the items against the category after the edit (400).
      return successResponse(
        res,
        await service.update(
          req.params.id,
          pick(body),
          body.items,
          req.user.id,
          body.is_double_database !== false,
        ),
        "Purchase request updated",
      );
    } catch (error) {
      return respondError(res, error);
    }
  }

  async action(req, res) {
    try {
      const body = req.body || {};
      return successResponse(
        res,
        await service.action(
          req.params.id,
          req.params.action,
          req.user.id,
          body.note,
          body.item_decisions,
          body.is_double_database !== false,
        ),
        "Purchase request status updated",
      );
    } catch (error) {
      return respondError(res, error);
    }
  }
}

module.exports = new PurchaseRequestController();
