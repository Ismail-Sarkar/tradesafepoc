const tradesafeService = require("../services/tradesafe.service");

/**
 * Create transaction with multiple allocations
 */
exports.createOrder = async (req, res) => {
  try {
    const { buyer, items } = req.body;

    const transaction = await tradesafeService.createTransaction({
      buyer,
      items,
    });

    console.log("Transaction created:", JSON.stringify(transaction, null, 2));

    res.json(transaction);
  } catch (error) {
    console.error("Error creating order:", error);
    res.status(500).json({ error: error.message || "Failed to create order" });
  }
};

/**
 * Start delivery for all allocations
 */
exports.startDelivery = async (req, res) => {
  const { allocationIds } = req.body;

  await Promise.all(
    allocationIds.map((id) => tradesafeService.startDelivery(id)),
  );

  res.json({ status: "DELIVERY_STARTED" });
};

/**
 * Handle refund/return logic
 */
exports.handleRefund = async (req, res) => {
  try {
    const { transactionId, refundType, reason, customAmount } = req.body;

    const result = await tradesafeService.processRefund({
      transactionId,
      refundType, // "FULL" or "PARTIAL"
      reason,
      customAmount, // For partial refunds, specify the new amount
    });

    res.json(result);
  } catch (error) {
    console.error("Error processing refund:", error);
    res
      .status(500)
      .json({ error: error.message || "Failed to process refund" });
  }
};

/**
 * Handle return logic (deprecated - use handleRefund instead)
 */
exports.handleReturn = async (req, res) => {
  const { allocations, reason } = req.body;

  if (reason === "NOT_FIT") {
    // full refund
    await Promise.all(
      allocations.map((id) => tradesafeService.amendAllocation(id, 0)),
    );
  } else {
    // item-only refund
    await tradesafeService.amendAllocation(allocations.item, 0);

    await Promise.all(
      allocations.marketplace.map((id) => tradesafeService.acceptDelivery(id)),
    );
  }

  res.json({ status: "REFUND_PROCESSED" });
};

/**
 * Complete successful order
 */
exports.completeOrder = async (req, res) => {
  const { allocationIds } = req.body;

  await Promise.all(
    allocationIds.map((id) => tradesafeService.acceptDelivery(id)),
  );

  res.json({ status: "PAID_OUT" });
};
