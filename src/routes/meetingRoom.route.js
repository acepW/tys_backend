const router = require("express").Router();
const controller = require("../controllers/meetingRoom.controller");
const { authenticate } = require("../middleware/auth.middleware");

// Master of meeting rooms (chosen for an offline HR or user interview).
router.get("/", authenticate, controller.getAll);
router.get("/:id", authenticate, controller.getById);
router.post("/", authenticate, controller.create);
router.put("/:id", authenticate, controller.update);
router.delete("/:id", authenticate, controller.remove);

module.exports = router;
