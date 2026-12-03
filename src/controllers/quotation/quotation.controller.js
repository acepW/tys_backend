const quotationService = require("../../services/quotation/quotation.service");
const documentStructureService = require("../../services/quotation/quotationDocumentStructure.service");
const { successResponse, errorResponse } = require("../../utils/response");
const { Op } = require("sequelize");
const approvalAccess = require("../../services/approvalFlow/approvalAccess.service");

/**
 * Validate services_supporting array for a category (shared by create/update/revision)
 * Standalone function (not a class method) so it doesn't depend on `this`,
 * which is unbound when controller methods are passed as route handlers
 * (e.g. router.post("/", quotationController.create)).
 * Returns an error response object if invalid, or null if valid.
 */
function validateServicesSupporting(
  res,
  servicesSupporting,
  categoryIndex,
  requireFields,
) {
  if (!Array.isArray(servicesSupporting)) {
    return errorResponse(
      res,
      `services_supporting must be an array for category at index ${categoryIndex}`,
      400,
    );
  }

  for (let j = 0; j < servicesSupporting.length; j++) {
    const item = servicesSupporting[j];

    if (requireFields) {
      if (!item.id_service_pricing_supporting) {
        return errorResponse(
          res,
          `id_service_pricing_supporting is required for services_supporting at index ${j} in category ${categoryIndex}`,
          400,
        );
      }

      if (!item.product_name_indo) {
        return errorResponse(
          res,
          `product_name_indo is required for services_supporting at index ${j} in category ${categoryIndex}`,
          400,
        );
      }

      if (!item.product_name_mandarin) {
        return errorResponse(
          res,
          `product_name_mandarin is required for services_supporting at index ${j} in category ${categoryIndex}`,
          400,
        );
      }

      if (item.price_idr == null) {
        return errorResponse(
          res,
          `price_idr is required for services_supporting at index ${j} in category ${categoryIndex}`,
          400,
        );
      }

      if (item.price_rmb == null) {
        return errorResponse(
          res,
          `price_rmb is required for services_supporting at index ${j} in category ${categoryIndex}`,
          400,
        );
      }

      if (item.qty == null) {
        return errorResponse(
          res,
          `qty is required for services_supporting at index ${j} in category ${categoryIndex}`,
          400,
        );
      }
    }
  }

  return null;
}

/**
 * Validate a `products` array (product.tables[].fields[]) — shared shape used
 * wherever quotation_category / service products are validated.
 * `pathLabel` is used to build readable error messages, e.g.
 * "product at index 0 in category 0" or "product at index 0 in service 0 in category 0".
 * Returns an error response object if invalid, or null if valid.
 */
function validateProducts(res, products, pathLabel) {
  if (!Array.isArray(products)) {
    return errorResponse(
      res,
      `products must be an array for ${pathLabel}`,
      400,
    );
  }

  for (let j = 0; j < products.length; j++) {
    const product = products[j];

    if (product.index == null || product.index === undefined) {
      return errorResponse(
        res,
        `index is required for product at index ${j} in ${pathLabel}`,
        400,
      );
    }

    // Validate tables array
    if (product.tables !== undefined && !Array.isArray(product.tables)) {
      return errorResponse(
        res,
        `tables must be an array for product at index ${j} in ${pathLabel}`,
        400,
      );
    }

    // Validate fields inside each table
    if (product.tables) {
      for (let k = 0; k < product.tables.length; k++) {
        const table = product.tables[k];

        if (table.fields !== undefined && !Array.isArray(table.fields)) {
          return errorResponse(
            res,
            `fields must be an array for table at index ${k} in product ${j} in ${pathLabel}`,
            400,
          );
        }
      }
    }
  }

  return null;
}

/**
 * Validate a `government_cost` array (government_cost[].tables[].fields[]) —
 * shared shape used wherever quotation service government_cost is validated.
 * `pathLabel` is used to build readable error messages, e.g.
 * "service at index 0 in category 0".
 * `requireFields` controls whether title_indo/title_mandarin/index are
 * required (true on create, false on update/revision where partial updates
 * are allowed).
 * Returns an error response object if invalid, or null if valid.
 */
function validateGovernmentCost(res, governmentCost, pathLabel, requireFields) {
  if (!Array.isArray(governmentCost)) {
    return errorResponse(
      res,
      `government_cost must be an array for ${pathLabel}`,
      400,
    );
  }

  for (let j = 0; j < governmentCost.length; j++) {
    const gov = governmentCost[j];

    if (requireFields) {
      if (!gov.title_indo) {
        return errorResponse(
          res,
          `title_indo is required for government_cost at index ${j} in ${pathLabel}`,
          400,
        );
      }

      if (!gov.title_mandarin) {
        return errorResponse(
          res,
          `title_mandarin is required for government_cost at index ${j} in ${pathLabel}`,
          400,
        );
      }

      if (gov.index == null) {
        return errorResponse(
          res,
          `index is required for government_cost at index ${j} in ${pathLabel}`,
          400,
        );
      }
    }

    // Validate tables array
    if (gov.tables !== undefined && !Array.isArray(gov.tables)) {
      return errorResponse(
        res,
        `tables must be an array for government_cost at index ${j} in ${pathLabel}`,
        400,
      );
    }

    // Validate fields inside each table
    if (gov.tables) {
      for (let k = 0; k < gov.tables.length; k++) {
        const table = gov.tables[k];

        if (table.fields !== undefined && !Array.isArray(table.fields)) {
          return errorResponse(
            res,
            `fields must be an array for table at index ${k} in government_cost ${j} in ${pathLabel}`,
            400,
          );
        }
      }
    }
  }

  return null;
}

class QuotationController {
  /**
   * Get all quotations
   */
  async getAll(req, res) {
    try {
      const {
        is_double_database,
        id_company,
        id_customer,
        status,
        search,
        date_from,
        date_to,
        quotation_type,
        page,
        limit,
      } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      let obj = {};

      // Search by quotation number or title
      if (search) {
        obj = {
          [Op.or]: [
            { quotation_no: { [Op.like]: `%${search}%` } },
            { quotation_title_indo: { [Op.like]: `%${search}%` } },
            { quotation_title_mandarin: { [Op.like]: `%${search}%` } },
          ],
        };
      }

      // Filter by company
      if (id_company) obj.id_company = id_company;

      // Filter by customer
      if (id_customer) obj.id_customer = id_customer;

      if (quotation_type) obj.quotation_type = quotation_type;

      // Filter by status
      if (status) obj.status = status;

      // Filter by date range
      if (date_from || date_to) {
        obj.date = {};
        if (date_from) obj.date[Op.gte] = date_from;
        if (date_to) obj.date[Op.lte] = date_to;
      }

      obj.is_active = true;

      const quotations = await quotationService.getAllWithRelations(
        { where: obj },
        parseInt(page),
        parseInt(limit),
        isDoubleDatabase,
      );

      return successResponse(
        res,
        await approvalAccess.attachActionFlags("quotation", quotations, req.user?.id),
        "Quotations retrieved successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Get quotation by ID
   */
  async getById(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      const quotation = await quotationService.getById(
        id,
        {},
        isDoubleDatabase,
      );

      if (!quotation) {
        return errorResponse(res, "Quotation not found", 404);
      }

      return successResponse(
        res,
        await approvalAccess.attachActionFlags("quotation", quotation, req.user?.id),
        "Quotation retrieved successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Get the document tree of a quotation (contract, addendum, pre order,
   * invoice, debit note)
   */
  async getDocumentStructure(req, res) {
    try {
      const isDoubleDatabase = req.query.is_double_database !== "false";
      const structure = await documentStructureService.get(
        req.params.id,
        isDoubleDatabase,
      );

      return successResponse(
        res,
        structure,
        "Quotation document structure retrieved successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message, error.statusCode || 500);
    }
  }

  /**
   * Get no quotation
   */
  async getNoQuotation(req, res) {
    try {
      const { is_double_database = true } = req.query || {};
      const isDoubleDatabase = is_double_database;

      const quotation = await quotationService.getNoQuotation(isDoubleDatabase);

      if (!quotation) {
        return errorResponse(res, "Quotation not found", 404);
      }

      return successResponse(
        res,
        quotation,
        "Quotation retrieved successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Create quotation with nested categories, services, products, tables, fields,
   * government_cost, and services_supporting
   */
  async create(req, res) {
    try {
      const { is_double_database, quotation_category, ...quotationData } =
        req.body;
      const isDoubleDatabase = is_double_database !== false;

      // Validation for quotation data
      if (!quotationData.id_company) {
        return errorResponse(res, "id_company is required", 400);
      }

      if (!quotationData.id_customer) {
        return errorResponse(res, "id_customer is required", 400);
      }

      if (!quotationData.date) {
        return errorResponse(res, "date is required", 400);
      }

      if (!quotationData.quotation_no) {
        return errorResponse(res, "quotation_no is required", 400);
      }

      if (!quotationData.quotation_title_indo) {
        return errorResponse(res, "quotation_title_indo is required", 400);
      }

      if (!quotationData.quotation_title_mandarin) {
        return errorResponse(res, "quotation_title_mandarin is required", 400);
      }

      // Validate quotation_category is an array
      if (quotation_category && !Array.isArray(quotation_category)) {
        return errorResponse(res, "quotation_category must be an array", 400);
      }

      // Validate each category
      if (quotation_category && quotation_category.length > 0) {
        for (let i = 0; i < quotation_category.length; i++) {
          const category = quotation_category[i];

          if (!category.id_category) {
            return errorResponse(
              res,
              `id_category is required for category at index ${i}`,
              400,
            );
          }

          if (!category.foot_note) {
            return errorResponse(
              res,
              `foot_note is required for category at index ${i}`,
              400,
            );
          }

          // Validate services array
          if (category.services && !Array.isArray(category.services)) {
            return errorResponse(
              res,
              `services must be an array for category at index ${i}`,
              400,
            );
          }

          // Validate each service
          if (category.services) {
            for (let j = 0; j < category.services.length; j++) {
              const service = category.services[j];

              if (!service.id_service_pricing) {
                return errorResponse(
                  res,
                  `id_service_pricing is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              if (!service.id_service_pricing_variant) {
                return errorResponse(
                  res,
                  `id_service_pricing_variant is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              if (!service.product_name_indo) {
                return errorResponse(
                  res,
                  `product_name_indo is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              if (!service.product_name_mandarin) {
                return errorResponse(
                  res,
                  `product_name_mandarin is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              if (
                service.price_idr == null ||
                service.price_idr === undefined
              ) {
                return errorResponse(
                  res,
                  `price_idr is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              if (
                service.price_rmb == null ||
                service.price_rmb === undefined
              ) {
                return errorResponse(
                  res,
                  `price_rmb is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              if (service.qty == null || service.qty === undefined) {
                return errorResponse(
                  res,
                  `qty is required for service at index ${j} in category ${i}`,
                  400,
                );
              }

              // Validate products (-> tables -> fields) nested under this service
              if (service.products !== undefined) {
                const validationError = validateProducts(
                  res,
                  service.products,
                  `service at index ${j} in category ${i}`,
                );
                if (validationError) return validationError;
              }

              // Validate government_cost (-> tables -> fields) nested under this service
              if (service.government_cost !== undefined) {
                const validationError = validateGovernmentCost(
                  res,
                  service.government_cost,
                  `service at index ${j} in category ${i}`,
                  true, // wajib title_indo/title_mandarin/index saat create
                );
                if (validationError) return validationError;
              }
            }
          }

          // NOTE: `products` also used to be (incorrectly) validated directly
          // on `category` here, even though products actually live under
          // `category.services[].products` in the payload. That dead
          // validation block has been removed; products are now validated
          // above, nested under each service.

          // Validate services_supporting array (with required fields on create)
          if (category.services_supporting !== undefined) {
            const validationError = validateServicesSupporting(
              res,
              category.services_supporting,
              i,
              true,
            );
            if (validationError) return validationError;
          }
        }
      }

      // Set default values
      const preparedQuotationData = {
        ...quotationData,
        status: quotationData.status || "pending",
        id_user_create: req.user.id,
        is_active:
          quotationData.is_active !== undefined
            ? quotationData.is_active
            : true,
      };

      const result = await quotationService.createWithNested(
        preparedQuotationData,
        quotation_category || [],
        req.user.id,
        isDoubleDatabase,
      );

      return successResponse(
        res,
        result,
        "Quotation created successfully",
        201,
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Update quotation with nested categories, services, products, tables, fields,
   * government_cost, and services_supporting
   */
  async update(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database, quotation_category, ...quotationData } =
        req.body;
      const isDoubleDatabase = is_double_database !== false;

      // Check if quotation exists
      const existing = await quotationService.findById(
        id,
        {},
        isDoubleDatabase,
      );
      if (!existing) {
        return errorResponse(res, "Quotation not found", 404);
      }

      // Validate quotation_category is an array if provided
      if (quotation_category && !Array.isArray(quotation_category)) {
        return errorResponse(res, "quotation_category must be an array", 400);
      }

      // Validate each category if provided
      if (quotation_category && quotation_category.length > 0) {
        for (let i = 0; i < quotation_category.length; i++) {
          const category = quotation_category[i];

          // Validate services array
          if (category.services && !Array.isArray(category.services)) {
            return errorResponse(
              res,
              `services must be an array for category at index ${i}`,
              400,
            );
          }

          // Validate products (-> tables -> fields) and government_cost
          // (-> tables -> fields) nested under each service
          if (category.services) {
            for (let j = 0; j < category.services.length; j++) {
              const service = category.services[j];

              if (service.products !== undefined) {
                const validationError = validateProducts(
                  res,
                  service.products,
                  `service at index ${j} in category ${i}`,
                );
                if (validationError) return validationError;
              }

              if (service.government_cost !== undefined) {
                const validationError = validateGovernmentCost(
                  res,
                  service.government_cost,
                  `service at index ${j} in category ${i}`,
                  false,
                );
                if (validationError) return validationError;
              }
            }
          }

          // Validate services_supporting array if provided
          if (category.services_supporting !== undefined) {
            const validationError = validateServicesSupporting(
              res,
              category.services_supporting,
              i,
              false,
            );
            if (validationError) return validationError;
          }
        }
      }

      const result = await quotationService.updateWithNested(
        id,
        quotationData,
        quotation_category || [],
        isDoubleDatabase,
      );

      return successResponse(res, result, "Quotation updated successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Sync payments for a quotation
   * Body: { payments: [{ ...header, id?, payment_list: [{ ...list, id?, services: [{ ...svc, id? }] }] }] }
   */
  async syncPayment(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database, payments } = req.body;
      const isDoubleDatabase = is_double_database !== false;

      // Validasi quotation
      const quotation = await quotationService.findById(
        id,
        {},
        isDoubleDatabase,
      );
      if (!quotation) {
        return errorResponse(res, "Quotation not found", 404);
      }

      // Validasi payments array
      if (!payments || !Array.isArray(payments)) {
        return errorResponse(res, "payments must be an array", 400);
      }

      const requiredPaymentFields = [
        "payment_time_indo",
        "payment_time_mandarin",
        "total_payment_idr",
        "total_payment_rmb",
        "currency_type",
        "payment_to",
      ];

      for (let i = 0; i < payments.length; i++) {
        const payment = payments[i];

        for (const field of requiredPaymentFields) {
          if (payment[field] == null || payment[field] === "") {
            return errorResponse(
              res,
              `${field} is required for payment at index ${i}`,
              400,
            );
          }
        }

        if (!["idr", "rmb"].includes(payment.currency_type)) {
          return errorResponse(
            res,
            `currency_type must be 'idr' or 'rmb' for payment at index ${i}`,
            400,
          );
        }

        if (
          payment.payment_list !== undefined &&
          !Array.isArray(payment.payment_list)
        ) {
          return errorResponse(
            res,
            `payment_list must be an array for payment at index ${i}`,
            400,
          );
        }

        if (payment.payment_list) {
          for (let j = 0; j < payment.payment_list.length; j++) {
            const list = payment.payment_list[j];
            const requiredListFields = [
              "service_name_indo",
              "service_name_mandarin",
              "price_idr",
              "price_rmb",
              "payment_type",
            ];

            for (const field of requiredListFields) {
              if (list[field] == null || list[field] === "") {
                return errorResponse(
                  res,
                  `${field} is required for payment_list at index ${j} in payment ${i}`,
                  400,
                );
              }
            }

            if (list.services !== undefined && !Array.isArray(list.services)) {
              return errorResponse(
                res,
                `services must be an array for payment_list at index ${j} in payment ${i}`,
                400,
              );
            }

            if (list.services) {
              for (let k = 0; k < list.services.length; k++) {
                if (!list.services[k].id_quotation_service) {
                  return errorResponse(
                    res,
                    `id_quotation_service is required for service at index ${k} in payment_list ${j} in payment ${i}`,
                    400,
                  );
                }
              }
            }
          }
        }
      }

      const result = await quotationService.syncPayment(
        id,
        payments,
        isDoubleDatabase,
      );

      return successResponse(
        res,
        result,
        "Quotation payments synced successfully",
      );
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * revision quotation: simpan snapshot lama sebagai history, lalu update
   * data aktif (quotation + category/service/product/table/field/services_supporting
   * + government_cost/table/field + payment)
   * Body: {
   *   is_double_database,
   *   quotation_category: [...],
   *   payments: [...],
   *   ...quotationData
   * }
   */
  async revision(req, res) {
    try {
      const { id } = req.params;
      const {
        is_double_database,
        quotation_category,
        quotation_payment,
        ...quotationData
      } = req.body;
      const isDoubleDatabase = is_double_database !== false;

      // Check if quotation exists
      const existing = await quotationService.findById(
        id,
        {},
        isDoubleDatabase,
      );
      if (!existing) {
        return errorResponse(res, "Quotation not found", 404);
      }

      // ── Validasi quotation_category (sama seperti create) ──────────
      if (quotation_category && !Array.isArray(quotation_category)) {
        return errorResponse(res, "quotation_category must be an array", 400);
      }

      if (quotation_category && quotation_category.length > 0) {
        for (let i = 0; i < quotation_category.length; i++) {
          const category = quotation_category[i];

          if (category.services && !Array.isArray(category.services)) {
            return errorResponse(
              res,
              `services must be an array for category at index ${i}`,
              400,
            );
          }

          if (category.services) {
            for (let j = 0; j < category.services.length; j++) {
              const service = category.services[j];

              // Validate products (-> tables -> fields) nested under this service
              if (service.products !== undefined) {
                const validationError = validateProducts(
                  res,
                  service.products,
                  `service at index ${j} in category ${i}`,
                );
                if (validationError) return validationError;
              }

              // Validate government_cost (-> tables -> fields) nested under this service
              if (service.government_cost !== undefined) {
                const validationError = validateGovernmentCost(
                  res,
                  service.government_cost,
                  `service at index ${j} in category ${i}`,
                  false,
                );
                if (validationError) return validationError;
              }
            }
          }

          // Validate services_supporting array if provided
          if (category.services_supporting !== undefined) {
            const validationError = validateServicesSupporting(
              res,
              category.services_supporting,
              i,
              false,
            );
            if (validationError) return validationError;
          }
        }
      }

      // ── Validasi quotation_payment (sama seperti syncPayment) ────────────────
      if (
        quotation_payment !== undefined &&
        !Array.isArray(quotation_payment)
      ) {
        return errorResponse(res, "quotation_payment must be an array", 400);
      }

      const requiredPaymentFields = [
        "payment_time_indo",
        "payment_time_mandarin",
        "total_payment_idr",
        "total_payment_rmb",
        "currency_type",
        "payment_to",
      ];

      if (quotation_payment && quotation_payment.length > 0) {
        for (let i = 0; i < quotation_payment.length; i++) {
          const payment = quotation_payment[i];

          for (const field of requiredPaymentFields) {
            if (payment[field] == null || payment[field] === "") {
              return errorResponse(
                res,
                `${field} is required for payment at index ${i}`,
                400,
              );
            }
          }

          if (!["idr", "rmb"].includes(payment.currency_type)) {
            return errorResponse(
              res,
              `currency_type must be 'idr' or 'rmb' for payment at index ${i}`,
              400,
            );
          }

          if (
            payment.payment_list !== undefined &&
            !Array.isArray(payment.payment_list)
          ) {
            return errorResponse(
              res,
              `payment_list must be an array for payment at index ${i}`,
              400,
            );
          }

          if (payment.payment_list) {
            for (let j = 0; j < payment.payment_list.length; j++) {
              const list = payment.payment_list[j];
              const requiredListFields = [
                "service_name_indo",
                "service_name_mandarin",
                "price_idr",
                "price_rmb",
                "payment_type",
              ];

              for (const field of requiredListFields) {
                if (list[field] == null || list[field] === "") {
                  return errorResponse(
                    res,
                    `${field} is required for payment_list at index ${j} in payment ${i}`,
                    400,
                  );
                }
              }

              if (
                list.services !== undefined &&
                !Array.isArray(list.services)
              ) {
                return errorResponse(
                  res,
                  `services must be an array for payment_list at index ${j} in payment ${i}`,
                  400,
                );
              }

              if (list.services) {
                for (let k = 0; k < list.services.length; k++) {
                  if (!list.services[k].id_quotation_service) {
                    return errorResponse(
                      res,
                      `id_quotation_service is required for service at index ${k} in payment_list ${j} in payment ${i}`,
                      400,
                    );
                  }
                }
              }
            }
          }
        }
      }

      const result = await quotationService.reviseWithNested(
        id,
        quotationData,
        quotation_category || [],
        quotation_payment || [],
        req.user.id,
        isDoubleDatabase,
      );

      return successResponse(res, result, "Quotation revised successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Approve quotation
   */
  async approve(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database = true } = req.body || {};
      const isDoubleDatabase = is_double_database;

      // Check if quotation exists
      const existing = await quotationService.findById(
        id,
        {},
        isDoubleDatabase,
      );
      if (!existing) {
        return errorResponse(res, "Quotation not found", 404);
      }

      const result = await quotationService.approve(
        id,
        req.user.id,
        isDoubleDatabase,
      );

      return successResponse(res, result, "Quotation approved successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Reject quotation
   */
  async reject(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database = true } = req.body || {};
      const isDoubleDatabase = is_double_database;

      // Check if quotation exists
      const existing = await quotationService.findById(
        id,
        {},
        isDoubleDatabase,
      );
      if (!existing) {
        return errorResponse(res, "Quotation not found", 404);
      }

      const result = await quotationService.reject(
        id,
        req.user.id,
        isDoubleDatabase,
      );

      return successResponse(res, result, "Quotation rejected successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }

  /**
   * Delete quotation
   */
  async delete(req, res) {
    try {
      const { id } = req.params;
      const { is_double_database } = req.query;
      const isDoubleDatabase = is_double_database !== "false";

      // Check if quotation exists
      const existing = await quotationService.findById(
        id,
        {},
        isDoubleDatabase,
      );
      if (!existing) {
        return errorResponse(res, "Quotation not found", 404);
      }

      await quotationService.update(id, { is_active: false }, isDoubleDatabase);

      return successResponse(res, null, "Quotation deleted successfully");
    } catch (error) {
      return errorResponse(res, error.message);
    }
  }
}

module.exports = new QuotationController();
