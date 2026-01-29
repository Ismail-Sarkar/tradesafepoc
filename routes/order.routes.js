const express = require("express");
const router = express.Router();
const orderController = require("../controllers/order.controller");

router.post("/create", orderController.createOrder);
router.post("/start-delivery", orderController.startDelivery);
router.post("/refund", orderController.handleRefund);
router.post("/return", orderController.handleReturn); // deprecated
router.post("/complete", orderController.completeOrder);

module.exports = router;
