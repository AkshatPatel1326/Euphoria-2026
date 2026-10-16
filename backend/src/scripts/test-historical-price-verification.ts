import { EasebuzzService } from "../modules/payments/easebuzz.service";
import { resolvePassOrderFinance } from "../../../src/lib/pass-csv-export";
import { RegistrationStatus, PaymentStatus } from "../../generated/prisma/client";

async function runTests() {
  console.log("==================================================================");
  console.log("TEST SUITE: Historical Festival Pass Price Verification & Safeguards");
  console.log("==================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`✗ FAIL: ${testName}${detail ? ` -> ${detail}` : ""}`);
      failed++;
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST 1: An order purchased at ₹799 passes amount validation
  // when current catalogue price is ₹899, provided saved order and
  // verified gateway evidence both establish ₹799.
  // ─────────────────────────────────────────────────────────────────
  console.log("--- TEST 1: Historical Order Purchased at ₹799 (Current Catalog = ₹899) ---");
  {
    const mockOrder1Id = "mock_hist_799_order";
    const mockPayment = {
      id: "pay_mock_1",
      passPurchaseId: mockOrder1Id,
      amount: 899, // Overwritten by attempt 3
      transactionId: "EUPH_PASS_xapi5o_1792040534662",
      status: PaymentStatus.PENDING,
      gatewayResponse: {
        history: [
          {
            attemptNumber: 1,
            txnid: "EUPH_PASS_xapi5o_1791912964929",
            transactionId: "EUPH_PASS_xapi5o_1791912964929",
            amount: 799,
            status: "PENDING",
            initiatedAt: "2026-10-13T17:36:05.132Z",
          },
          {
            attemptNumber: 2,
            txnid: "EUPH_PASS_xapi5o_1791975352748",
            transactionId: "EUPH_PASS_xapi5o_1791975352748",
            amount: 799,
            status: "CANCELLED",
            easepayid: "E26101418A2YSD",
          },
        ],
        currentAttempt: {
          attemptNumber: 3,
          txnid: "EUPH_PASS_xapi5o_1792040534662",
          transactionId: "EUPH_PASS_xapi5o_1792040534662",
          amount: 899,
          status: "PENDING",
        },
      },
    };

    // Expected amount should be resolved to 799 based on initial attempt in history
    const history = mockPayment.gatewayResponse.history;
    const firstAttempt = history.find((h: any) => h.attemptNumber === 1);
    const expectedAmount = firstAttempt ? firstAttempt.amount : mockPayment.amount;

    // Mock S2S verification provider
    const mockProvider = async (txnid: string) => {
      if (txnid === "EUPH_PASS_xapi5o_1791912964929") {
        return {
          verified: true,
          status: "success",
          amount: 799.0,
          easepayid: "E261013188NIVH",
          rawResponse: {
            status: "success",
            amount: "799.00",
            easepayid: "E261013188NIVH",
            udf1: "PASS",
            udf2: mockOrder1Id,
            bank_ref_num: "230736238852",
          },
        };
      } else if (txnid === "EUPH_PASS_xapi5o_1791975352748") {
        return {
          verified: true,
          status: "userCancelled",
          amount: 799.0,
          easepayid: "E26101418A2YSD",
        };
      } else {
        return {
          verified: false,
          status: "pending",
          amount: 899.0,
          easepayid: null,
        };
      }
    };

    const res = await (EasebuzzService as any).evaluatePaymentAttempts(
      mockOrder1Id,
      "PASS",
      expectedAmount,
      mockPayment,
      mockProvider
    );

    assert(res.eligible === true, "Historical order is eligible for confirmation");
    assert(res.decision === "VERIFIED_SUCCESS", "Decision is VERIFIED_SUCCESS");
    assert(res.expectedAmount === 799, "Expected amount is ₹799");
    assert(res.verifiedAmount === 799, "Verified amount is ₹799");
    assert(res.winningAttempt?.transactionId === "EUPH_PASS_xapi5o_1791912964929", "Winning attempt is Attempt 1");
    assert(res.winningAttempt?.easepayid === "E261013188NIVH", "Winning reference is E261013188NIVH");
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST 2: An order purchased at ₹899 is still checked against ₹899
  // ─────────────────────────────────────────────────────────────────
  console.log("\n--- TEST 2: Order Purchased at ₹899 Checked Against ₹899 ---");
  {
    const mockOrder2Id = "mock_new_899_order";
    const mockPayment = {
      id: "pay_mock_2",
      passPurchaseId: mockOrder2Id,
      amount: 899,
      transactionId: "EUPH_PASS_899_TXN",
      status: PaymentStatus.PENDING,
      gatewayResponse: {
        currentAttempt: {
          attemptNumber: 1,
          txnid: "EUPH_PASS_899_TXN",
          amount: 899,
          status: "PENDING",
        },
        history: [],
      },
    };

    const expectedAmount = 899; // From immutable snapshot finalAmount

    const mockProvider = async (txnid: string) => ({
      verified: true,
      status: "success",
      amount: 899.0,
      easepayid: "E261016899SUCCESS",
      rawResponse: {
        status: "success",
        amount: "899.00",
        easepayid: "E261016899SUCCESS",
        udf1: "PASS",
        udf2: mockOrder2Id,
      },
    });

    const res = await (EasebuzzService as any).evaluatePaymentAttempts(
      mockOrder2Id,
      "PASS",
      expectedAmount,
      mockPayment,
      mockProvider
    );

    assert(res.eligible === true, "₹899 order is eligible");
    assert(res.decision === "VERIFIED_SUCCESS", "Decision is VERIFIED_SUCCESS for ₹899");
    assert(res.verifiedAmount === 899, "Verified amount is ₹899");
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST 3: A genuine amount mismatch is rejected
  // ─────────────────────────────────────────────────────────────────
  console.log("\n--- TEST 3: Genuine Amount Mismatch Rejected ---");
  {
    const mockOrder3Id = "mock_mismatch_order";
    const mockPayment = {
      id: "pay_mock_3",
      passPurchaseId: mockOrder3Id,
      amount: 799,
      transactionId: "EUPH_PASS_UNDERPAID",
      status: PaymentStatus.PENDING,
      gatewayResponse: {},
    };

    const expectedAmount = 799;

    // Gateway reports underpaid amount ₹500
    const mockProvider = async (txnid: string) => ({
      verified: true,
      status: "success",
      amount: 500.0,
      easepayid: "E_UNDERPAY_500",
      rawResponse: {
        status: "success",
        amount: "500.00",
        udf1: "PASS",
        udf2: mockOrder3Id,
      },
    });

    const res = await (EasebuzzService as any).evaluatePaymentAttempts(
      mockOrder3Id,
      "PASS",
      expectedAmount,
      mockPayment,
      mockProvider
    );

    assert(res.eligible === false, "Mismatched payment is NOT eligible");
    assert(res.decision === "AMOUNT_MISMATCH", "Decision is AMOUNT_MISMATCH");
    assert(res.message.includes("Payment amount mismatch"), "Returns exact mismatch message");
    assert(res.verifiedAmount === 500, "Reports gateway amount ₹500");
    assert(res.expectedAmount === 799, "Reports order total ₹799");
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST 4: Historical order without reliable price evidence remains pending
  // ─────────────────────────────────────────────────────────────────
  console.log("\n--- TEST 4: Historical Order Without Price Evidence Stays Pending ---");
  {
    const mockOrder4Id = "mock_no_evidence_order";
    const mockPaymentWithoutEvidence = {
      id: "pay_mock_4",
      passPurchaseId: mockOrder4Id,
      amount: 0,
      transactionId: null,
      status: PaymentStatus.PENDING,
      gatewayResponse: null,
    };

    const res = await (EasebuzzService as any).evaluatePaymentAttempts(
      mockOrder4Id,
      "PASS",
      0,
      mockPaymentWithoutEvidence
    );

    assert(res.eligible === false, "Missing transaction ID order is NOT eligible");
    assert(res.decision === "UNVERIFIABLE", "Decision is UNVERIFIABLE");
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST 5: Protections Intact: Association Mismatch & Already Confirmed
  // ─────────────────────────────────────────────────────────────────
  console.log("\n--- TEST 5: Association Mismatch & Duplicate Safeguards ---");
  {
    // 5a. Association Mismatch: udf2 does not match orderId
    const mockOrder5Id = "mock_order_5";
    const mockPayment5 = {
      id: "pay_mock_5",
      passPurchaseId: mockOrder5Id,
      amount: 799,
      transactionId: "EUPH_PASS_WRONG_ORDER",
      status: PaymentStatus.PENDING,
      gatewayResponse: {},
    };

    const mockProviderWrongOrder = async (txnid: string) => ({
      verified: true,
      status: "success",
      amount: 799.0,
      easepayid: "E_WRONG_UDF2",
      rawResponse: {
        status: "success",
        amount: "799.00",
        udf1: "PASS",
        udf2: "DIFFERENT_ORDER_ID_999",
      },
    });

    const resWrongUdf = await (EasebuzzService as any).evaluatePaymentAttempts(
      mockOrder5Id,
      "PASS",
      799,
      mockPayment5,
      mockProviderWrongOrder
    );

    assert(resWrongUdf.eligible === false, "Cross-order transaction is NOT eligible");
    assert(resWrongUdf.decision === "ASSOCIATION_MISMATCH", "Decision is ASSOCIATION_MISMATCH");

    // 5b. Already Confirmed Guard
    const confirmedResult = await EasebuzzService.verifyOrderPayment("non_existent_id", "PASS");
    assert(confirmedResult.eligible === false, "Non-existent order is UNVERIFIABLE");
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST 6: Admin displays and exports use historical financial values
  // ─────────────────────────────────────────────────────────────────
  console.log("\n--- TEST 6: Admin Displays & Exports Use Historical Values ---");
  {
    // 6a. Historical order where attempt 3 overwrote payment.amount to 899, but attempt 1 was 799
    const mockHistAdminPurchase: any = {
      id: "cmv6ypmr9000406l42yxapi5o",
      passNumber: "EUPH-2026-PAS-GLR45JM6",
      status: "PENDING",
      quantity: 1,
      unitPrice: null,
      subtotal: null,
      finalAmount: null,
      orderSource: "STANDARD",
      payment: {
        id: "pay_1",
        amount: 899, // Overwritten by attempt 3
        status: "PENDING",
        gatewayResponse: {
          history: [
            {
              attemptNumber: 1,
              txnid: "EUPH_PASS_xapi5o_1791912964929",
              amount: 799,
              status: "PENDING",
            },
            {
              attemptNumber: 2,
              txnid: "EUPH_PASS_xapi5o_1791975352748",
              amount: 799,
              status: "CANCELLED",
            },
          ],
          currentAttempt: {
            attemptNumber: 3,
            amount: 899,
          },
        },
      },
    };

    const finance1 = resolvePassOrderFinance(mockHistAdminPurchase);
    assert(finance1.amount === 799, "resolvePassOrderFinance returns ₹799 for historical order with Attempt 1 history");
    assert(finance1.unitPrice === 799, "resolvePassOrderFinance returns unitPrice ₹799");
    assert(finance1.requiresReview === false, "requiresReview is false when historical attempt establishes price");

    // 6b. New order with snapshot finalAmount: 899
    const mockNewAdminPurchase: any = {
      id: "ord_new_899",
      passNumber: "EUPH-2026-PAS-NEW899",
      status: "PENDING",
      quantity: 2,
      unitPrice: 899,
      subtotal: 1798,
      finalAmount: 1798,
      payment: { amount: 1798, status: "PENDING" },
    };

    const finance2 = resolvePassOrderFinance(mockNewAdminPurchase);
    assert(finance2.amount === 1798, "resolvePassOrderFinance uses snapshot finalAmount: ₹1798");
    assert(finance2.unitPrice === 899, "resolvePassOrderFinance uses snapshot unitPrice: ₹899");

    // 6c. Order without any financial evidence
    const mockBlankAdminPurchase: any = {
      id: "ord_blank",
      passNumber: "EUPH-2026-PAS-BLANK",
      status: "PENDING",
      quantity: 1,
      unitPrice: null,
      finalAmount: null,
      payment: null,
    };

    const finance3 = resolvePassOrderFinance(mockBlankAdminPurchase);
    assert(finance3.amount === "Requires Review", "Unverifiable order shows Requires Review");
    assert(finance3.requiresReview === true, "Unverifiable order has requiresReview: true");
    assert(finance3.amount !== 899, "Does NOT fall back to catalog price 899");
  }

  console.log("\n==================================================================");
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
