const express = require("express");
const router = express.Router();
const QuotationController = require("../controllers/quotation/quotation.controller");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const { requireApprover } = require("../middleware/approval.middleware");

// GET routes
router.get("/", authenticate, QuotationController.getAll);
router.get("/:id", authenticate, QuotationController.getById);
router.get("/no/documents", authenticate, QuotationController.getNoQuotation);
router.get("/document-structure/:id", authenticate, QuotationController.getDocumentStructure);

// POST routes
router.post("/", authenticate, QuotationController.create);

// PUT routes
router.put("/:id", authenticate, QuotationController.update);

//PATCH payment
router.patch("/payment/:id", authenticate, QuotationController.syncPayment);

//PUT revision
router.put("/revision/:id", authenticate, QuotationController.revision);

// DELETE routes
router.delete("/:id", authenticate, QuotationController.delete);

//PATCH approve
router.patch("/approve/:id", authenticate, requireApprover("quotation", ["pending"]), QuotationController.approve);

//PATCH reject
router.patch("/reject/:id", authenticate, requireApprover("quotation", ["pending"]), QuotationController.reject);

module.exports = router;
