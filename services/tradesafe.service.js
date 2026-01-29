const { gql } = require("@apollo/client/core");
const { getSecureClient } = require("../utils/graphqlClient");

exports.createTransaction = async ({ buyer, items }) => {
  const mutation = gql`
    mutation CreateTransaction($input: CreateTransactionInput!) {
      transactionCreate(input: $input) {
        id
        allocations {
          id
          title
          value
        }
      }
    }
  `;

  // Simple approach - one item, one seller
  const item = items[0]; // Use first item only

  const allocations = [
    {
      title: `Item ${item.id} price`,
      description: `Price for item ${item.id}`,
      value: item.price + item.comission,
      daysToDeliver: 7,
      daysToInspect: 7,
    },
  ];

  const parties = [
    {
      token: process.env.BUYER_TOKEN,
      role: "BUYER",
    },
    {
      token: process.env.SELLER_TOKEN_1,
      role: "SELLER",
    },
    {
      token: process.env.AGENT_TOKEN,
      role: "AGENT",
      fee: item.comission,
      feeType: "FLAT",
      feeAllocation: "SELLER",
    },
  ];

  console.log("Creating transaction with:");
  console.log("Parties:", JSON.stringify(parties, null, 2));
  console.log("Allocations:", JSON.stringify(allocations, null, 2));

  const client = await getSecureClient();
  const result = await client.mutate({
    mutation,
    variables: {
      input: {
        title: "Marketplace Order",
        description: "Multi-item marketplace transaction",
        industry: "GENERAL_GOODS_SERVICES",
        currency: "ZAR",
        feeAllocation: "AGENT",
        parties: {
          create: parties,
        },
        allocations: {
          create: allocations,
        },
      },
    },
  });

  if (result.errors || result.error) {
    const errors = result.errors || result.error?.errors || [];
    const validationErrors = errors.find((e) => e.extensions?.validation);

    if (validationErrors) {
      console.error(
        "Validation errors:",
        JSON.stringify(validationErrors.extensions.validation, null, 2),
      );
      throw new Error(
        `Validation failed: ${JSON.stringify(validationErrors.extensions.validation)}`,
      );
    }

    throw errors;
  }

  const transaction = result.data?.transactionCreate;

  // Generate checkout link
  if (transaction?.id) {
    const checkoutMutation = gql`
      mutation CheckoutLink($id: ID!) {
        checkoutLink(transactionId: $id)
      }
    `;

    const checkoutResult = await client.mutate({
      mutation: checkoutMutation,
      variables: { id: transaction.id },
    });

    const checkoutLink = checkoutResult.data?.checkoutLink;
    console.log("Checkout link:", checkoutLink);

    return {
      ...transaction,
      checkoutLink,
    };
  }

  return transaction;
};

exports.startDelivery = async (allocationId) => {
  const mutation = gql`
    mutation ($id: ID!) {
      allocationStartDelivery(id: $id) {
        id
      }
    }
  `;

  const client = await getSecureClient();
  const result = await client.mutate({
    mutation,
    variables: { id: allocationId },
  });

  return result.data.allocationStartDelivery;
};

exports.amendAllocation = async (allocationId, value) => {
  const mutation = gql`
    mutation ($allocationId: ID!, $value: Float!) {
      amendmentCreate(allocationId: $allocationId, input: { value: $value }) {
        id
        state
        value
      }
    }
  `;

  const client = await getSecureClient();
  const result = await client.mutate({
    mutation,
    variables: { allocationId, value },
  });

  if (result.errors || result.error) {
    console.error("Amendment error:", result.errors || result.error);
    throw new Error("Failed to create amendment");
  }

  const amendment = result.data?.amendmentCreate;
  if (!amendment?.id) {
    throw new Error("Failed to create amendment (no id returned)");
  }

  // Important: an amendment may be created in a PENDING state.
  // If we finalize delivery before accepting the amendment, TradeSafe can
  // release funds using the previous allocation value.
  try {
    const accepted = await exports.acceptAmendment(amendment.id);
    return accepted || amendment;
  } catch (error) {
    console.warn(
      `Amendment ${amendment.id} could not be accepted automatically: ${error.message}`,
    );
    return amendment;
  }
};

exports.acceptAmendment = async (amendmentId) => {
  const mutation = gql`
    mutation ($id: ID!) {
      amendmentAccept(id: $id) {
        id
        state
        value
      }
    }
  `;

  const client = await getSecureClient();
  const result = await client.mutate({
    mutation,
    variables: { id: amendmentId },
  });

  if (result.errors || result.error) {
    console.error("Amendment accept error:", result.errors || result.error);
    throw new Error("Failed to accept amendment");
  }

  return result.data?.amendmentAccept;
};

exports.acceptDelivery = async (allocationId) => {
  const mutation = gql`
    mutation ($id: ID!) {
      allocationAcceptDelivery(id: $id) {
        id
        state
      }
    }
  `;

  const client = await getSecureClient();
  const result = await client.mutate({
    mutation,
    variables: { id: allocationId },
  });

  if (result.errors || result.error) {
    console.error("Accept delivery error:", result.errors || result.error);
    throw new Error("Failed to accept delivery");
  }

  return result.data.allocationAcceptDelivery;
};

exports.completeDelivery = async (allocationId) => {
  const mutation = gql`
    mutation ($id: ID!) {
      allocationCompleteDelivery(id: $id) {
        id
        state
      }
    }
  `;

  const client = await getSecureClient();
  const result = await client.mutate({
    mutation,
    variables: { id: allocationId },
  });

  if (result.errors || result.error) {
    console.error("Complete delivery error:", result.errors || result.error);
    throw new Error("Failed to complete delivery");
  }

  return result.data.allocationCompleteDelivery;
};

exports.createRequestApproveDrawdown = async ({
  transactionId,
  value,
  title,
  description,
}) => {
  const createMutation = gql`
    mutation ($input: DrawdownInput!) {
      drawdownCreate(input: $input) {
        id
        state
        value
      }
    }
  `;

  const requestMutation = gql`
    mutation ($id: ID!) {
      drawdownRequest(id: $id) {
        id
        state
        value
      }
    }
  `;

  const approveMutation = gql`
    mutation ($id: ID!) {
      drawdownApprove(id: $id) {
        id
        state
        value
      }
    }
  `;

  const client = await getSecureClient();
  const created = await client.mutate({
    mutation: createMutation,
    variables: {
      input: {
        transactionId,
        value,
        title: title || "Settlement",
        description: description || "Finalize settlement",
      },
    },
  });

  if (created.errors || created.error) {
    console.error("Drawdown create error:", created.errors || created.error);
    throw new Error("Failed to create drawdown");
  }

  const drawdownId = created.data?.drawdownCreate?.id;
  if (!drawdownId) {
    throw new Error("Failed to create drawdown (no id returned)");
  }

  const requested = await client.mutate({
    mutation: requestMutation,
    variables: { id: drawdownId },
  });
  if (requested.errors || requested.error) {
    console.error(
      "Drawdown request error:",
      requested.errors || requested.error,
    );
    throw new Error("Failed to request drawdown");
  }

  const approved = await client.mutate({
    mutation: approveMutation,
    variables: { id: drawdownId },
  });
  if (approved.errors || approved.error) {
    console.error("Drawdown approve error:", approved.errors || approved.error);
    throw new Error("Failed to approve drawdown");
  }

  return {
    created: created.data?.drawdownCreate,
    requested: requested.data?.drawdownRequest,
    approved: approved.data?.drawdownApprove,
  };
};

exports.processRefund = async ({
  transactionId,
  refundType,
  reason,
  customAmount,
}) => {
  // First, get transaction details to find allocations
  const query = gql`
    query GetTransaction($id: ID!) {
      transaction(id: $id) {
        id
        state
        parties {
          id
          role
          fee
          feeType
          feeAllocation
        }
        allocations {
          id
          title
          value
          state
        }
        drawdowns {
          id
          state
          value
        }
      }
    }
  `;

  const client = await getSecureClient();
  const transactionResult = await client.query({
    query,
    variables: { id: transactionId },
    fetchPolicy: "network-only",
  });

  const transaction = transactionResult.data?.transaction;
  const allocations = transaction?.allocations || [];
  const parties = transaction?.parties || [];
  const drawdowns = transaction?.drawdowns || [];

  console.log("Transaction ID:", transaction?.id);
  console.log("Transaction state:", transaction?.state);
  console.log("Allocations:", allocations);
  console.log("Drawdowns:", drawdowns);

  if (!transaction) {
    throw new Error(`Transaction not found: ${transactionId}`);
  }

  const sellerFee = parties
    .filter((p) => p.role === "AGENT" && p.feeAllocation === "SELLER")
    .reduce((sum, p) => sum + (Number(p.fee ?? 0) || 0), 0);

  // Check transaction state (not allocation state, as there may be timing delays)
  if (transaction.state === "CREATED") {
    throw new Error(
      `Transaction ${transactionId} is in CREATED state. Buyer must complete payment first.`,
    );
  }

  if (
    transaction.state === "FUNDS_RELEASED" ||
    transaction.state === "COMPLETE"
  ) {
    throw new Error(
      `Transaction ${transactionId} is already completed with state ${transaction.state}. Cannot refund after funds have been released to the seller. Check the TradeSafe dashboard - this transaction appears to have been already finalized.`,
    );
  }

  // Check if any allocation is already in a final state
  const completedAllocations = allocations.filter(
    (a) =>
      a.state === "DELIVERED" ||
      a.state === "ACCEPTED" ||
      a.state === "REFUNDED",
  );

  if (completedAllocations.length > 0) {
    throw new Error(
      `Cannot refund - ${completedAllocations.length} allocation(s) already completed. States: ${completedAllocations.map((a) => `${a.title}: ${a.state}`).join(", ")}. Transaction may have been finalized through the dashboard.`,
    );
  }

  console.log(
    `Transaction is in ${transaction.state} state, proceeding with refund...`,
  );

  // Step 1: Start delivery for all allocations
  try {
    await Promise.all(
      allocations.map((allocation) => exports.startDelivery(allocation.id)),
    );
  } catch (error) {
    console.error("Failed to start delivery:", error);
    throw new Error(
      `Failed to initiate refund process. The transaction may have already been completed. Original error: ${error.message}`,
    );
  }

  if (refundType === "FULL") {
    // IMPORTANT:
    // With AGENT feeAllocation=SELLER, reducing an allocation below the seller fee can lead
    // to a negative seller payout (as seen in the dashboard). TradeSafe doesn't let us amend fees.
    // So a "FULL" refund here means: refund the entire *seller portion* (value - sellerFee).
    // Any remaining amount (usually the marketplace fee) must be refunded outside TradeSafe.
    const totalOriginal = allocations.reduce(
      (sum, a) => sum + (Number(a.value ?? 0) || 0),
      0,
    );
    const maxRefund = Math.max(0, totalOriginal - sellerFee);

    // Set the allocation value so seller payout becomes 0: allocationValue = sellerFee
    // (for a single allocation setup). If multiple allocations exist, we keep it simple and
    // apply the adjustment proportionally across allocations.
    if (allocations.length === 1) {
      const amendedValue = Math.max(0, sellerFee);
      await exports.amendAllocation(allocations[0].id, amendedValue);
    } else {
      const total = totalOriginal || 1;
      await Promise.all(
        allocations.map((a) => {
          const share = (Number(a.value ?? 0) || 0) / total;
          const amendedValue = Math.max(0, sellerFee * share);
          return exports.amendAllocation(a.id, amendedValue);
        }),
      );
    }

    // Step 3: Complete delivery then accept delivery (correct lifecycle ordering)
    console.log("Completing delivery...");
    const completeResults = await Promise.allSettled(
      allocations.map((allocation) => exports.completeDelivery(allocation.id)),
    );
    const completeErrors = completeResults
      .filter((r) => r.status === "rejected")
      .map((r) => r.reason?.message || String(r.reason));
    if (completeErrors.length > 0) {
      console.warn(
        `One or more allocations could not be completed: ${completeErrors.join(" | ")}`,
      );
    }

    console.log(
      "Accepting delivery to finalize (moves dashboard toward Funds Released)...",
    );
    const acceptResults = await Promise.allSettled(
      allocations.map((allocation) => exports.acceptDelivery(allocation.id)),
    );
    const acceptErrors = acceptResults
      .filter((r) => r.status === "rejected")
      .map((r) => r.reason?.message || String(r.reason));

    if (acceptErrors.length > 0) {
      console.warn(
        `One or more allocations could not be accepted: ${acceptErrors.join(" | ")}`,
      );
    }

    // If still stuck, trigger drawdown settlement.
    // Use the amended (post-refund) total. For FULL refunds we set allocations down to sellerFee,
    // which equals (totalOriginal - maxRefund).
    const settleValue = Math.max(0, totalOriginal - maxRefund);
    const hasReleasedDrawdown = drawdowns.some(
      (d) => d.state === "FUNDS_RELEASED",
    );
    if (!hasReleasedDrawdown) {
      try {
        console.log("Requesting/approving drawdown to finalize settlement...");
        await exports.createRequestApproveDrawdown({
          transactionId,
          value: settleValue,
          title: "Refund settlement",
          description: "Finalize settlement after refund",
        });
      } catch (error) {
        console.warn(`Drawdown finalize skipped/failed: ${error.message}`);
      }
    }

    return {
      status: "FULL_REFUND_PROCESSED",
      reason,
      refundedAllocations: allocations.length,
      sellerFee,
      escrowRefund: maxRefund,
      marketplaceRefund: Math.max(0, totalOriginal - maxRefund),
      acceptErrors,
    };
  } else if (refundType === "PARTIAL") {
    // Step 2: Partial refund - only amend the price allocation
    const priceAllocation = allocations.find((a) => a.title.includes("price"));

    if (priceAllocation) {
      // `customAmount` is treated as the TOTAL refund amount the marketplace wants the buyer to receive.
      // With seller-fee allocation, TradeSafe can only refund up to (allocation.value - sellerFee)
      // without making seller payout negative.
      const requestedRefund = Number(customAmount ?? 0);
      if (!Number.isFinite(requestedRefund) || requestedRefund < 0) {
        throw new Error(
          `Invalid customAmount (refund amount): ${customAmount}`,
        );
      }

      const originalAmount = Number(priceAllocation.value ?? 0);
      const maxRefund = Math.max(0, originalAmount - sellerFee);
      const escrowRefund = Math.min(requestedRefund, maxRefund);
      const marketplaceRefund = Math.max(0, requestedRefund - escrowRefund);
      const amendedValue = Math.max(0, originalAmount - escrowRefund);

      if (marketplaceRefund > 0) {
        console.warn(
          `Requested refund ${requestedRefund} exceeds max escrow refund ${maxRefund}. ` +
            `Escrow will refund ${escrowRefund}; marketplace must refund ${marketplaceRefund} separately.`,
        );
      }

      await exports.amendAllocation(priceAllocation.id, amendedValue);

      // Step 3: Complete delivery then accept delivery (correct lifecycle ordering)
      console.log("Completing delivery...");
      const completeResults = await Promise.allSettled(
        allocations.map((allocation) =>
          exports.completeDelivery(allocation.id),
        ),
      );
      const completeErrors = completeResults
        .filter((r) => r.status === "rejected")
        .map((r) => r.reason?.message || String(r.reason));
      if (completeErrors.length > 0) {
        console.warn(
          `One or more allocations could not be completed: ${completeErrors.join(" | ")}`,
        );
      }

      console.log(
        "Accepting delivery to finalize (moves dashboard toward Funds Released)...",
      );
      const acceptResults = await Promise.allSettled(
        allocations.map((allocation) => exports.acceptDelivery(allocation.id)),
      );
      const acceptErrors = acceptResults
        .filter((r) => r.status === "rejected")
        .map((r) => r.reason?.message || String(r.reason));

      if (acceptErrors.length > 0) {
        console.warn(
          `One or more allocations could not be accepted: ${acceptErrors.join(" | ")}`,
        );
      }

      // If still stuck, trigger drawdown settlement.
      // Use the amended (post-refund) total: original allocations total minus the escrow refund.
      const totalBefore = allocations.reduce(
        (sum, a) => sum + (Number(a.value ?? 0) || 0),
        0,
      );
      const settleValue = Math.max(0, totalBefore - escrowRefund);
      const hasReleasedDrawdown = drawdowns.some(
        (d) => d.state === "FUNDS_RELEASED",
      );
      if (!hasReleasedDrawdown) {
        try {
          console.log(
            "Requesting/approving drawdown to finalize settlement...",
          );
          await exports.createRequestApproveDrawdown({
            transactionId,
            value: settleValue,
            title: "Partial refund settlement",
            description: "Finalize settlement after partial refund",
          });
        } catch (error) {
          console.warn(`Drawdown finalize skipped/failed: ${error.message}`);
        }
      }

      return {
        status: "PARTIAL_REFUND_PROCESSED",
        reason,
        originalAmount,
        requestedRefund,
        escrowRefund,
        marketplaceRefund,
        sellerFee,
        amendedValue,
        acceptErrors,
      };
    }
  }

  throw new Error("Invalid refund type or allocation not found");
};
