const router = require("express").Router();
const controller = require("../controllers/purchaseRequest/maintenanceFacilityJob.controller");
const { authenticate } = require("../middleware/auth.middleware");

// Master of maintenance and facility jobs (since 2026-12-09), picked or typed on
// Maintenance Non Equipment and Facility items of a purchase request.
router.get("/", authenticate, controller.getAll);
router.get("/:id", authenticate, controller.getById);
router.post("/", authenticate, controller.create);
router.put("/:id", authenticate, controller.update);
router.delete("/:id", authenticate, controller.remove);

module.exports = router;
