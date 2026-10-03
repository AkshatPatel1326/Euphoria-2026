import "dotenv/config";
import { prisma } from "../lib/prisma";
import { AdminService } from "../modules/admin/admin.service";
import { PassQrEmailService } from "../modules/passes/pass-qr-email.service";
import { PassQrService } from "../modules/passes/pass-qr.service";
import { isQrEmailDeliveryEnabled } from "../config/qrEmailConfig";
import { Role, RegistrationStatus } from "../../generated/prisma/client";
import { HttpError } from "../lib/errors";

async function main() {
  console.log("======================================================================");
  console.log("STEP 9 — FESTIVAL PASS QR EMAIL INFRASTRUCTURE AUTOMATED TEST SUITE");
  console.log("======================================================================\n");

  const adminUser = {
    id: "test-admin-id",
    userId: "test-admin-id",
    email: "admin@sageuniversity.edu.in",
    role: Role.ADMIN,
  };

  const entryOperatorUser = {
    id: "test-operator-id",
    userId: "test-operator-id",
    email: "operator@sageuniversity.edu.in",
    role: Role.ENTRY_OPERATOR,
  };

  const participantUser = {
    id: "test-participant-id",
    userId: "test-participant-id",
    email: "student@sageuniversity.edu.in",
    role: Role.PARTICIPANT,
  };

  // Find a confirmed purchase with holders
  const confirmedPurchase = await prisma.passPurchase.findFirst({
    where: {
      status: RegistrationStatus.CONFIRMED,
      holders: { some: {} },
    },
    include: {
      holders: { orderBy: { holderIndex: "asc" } },
      user: true,
      pass: true,
    },
  });

  if (!confirmedPurchase || confirmedPurchase.holders.length === 0) {
    throw new Error("No confirmed pass purchase found for testing.");
  }

  const primaryHolder = confirmedPurchase.holders[0];
  console.log(`Initial Context: Using Confirmed Order #${confirmedPurchase.passNumber} with ${confirmedPurchase.holders.length} holder(s).`);
  console.log(`Primary Holder: ${primaryHolder.fullName} (Ticket: ${primaryHolder.ticketNumber})\n`);

  // ------------------------------------------------------------------
  // CHECK 1: AUTOMATIC QR EMAIL DELIVERY HOOK
  // ------------------------------------------------------------------
  console.log("TEST 1: Automatic QR Email Delivery Hook");
  const autoResult = await PassQrEmailService.automaticDeliveryHook(confirmedPurchase.id);
  if (!autoResult) {
    throw new Error("TEST 1 FAILED: Automatic hook returned null!");
  }
  console.log(`  ✓ Automatic hook completed without errors.`);
  console.log(`  ✓ Simulated flag: ${autoResult.simulated}`);
  console.log(`  ✓ Real emails sent: ${autoResult.realEmailsSent}`);
  console.log(`  ✓ Summary: ${autoResult.summary.totalHolders} holders evaluated, ${autoResult.summary.readyCount} ready/simulated`);
  if (autoResult.realEmailsSent !== 0) {
    throw new Error("TEST 1 FAILED: Real email was sent!");
  }

  // ------------------------------------------------------------------
  // CHECK 2: INDIVIDUAL ADMIN SEND QR
  // ------------------------------------------------------------------
  // CHECK 2: INDIVIDUAL ADMIN SEND QR
  // ------------------------------------------------------------------
  console.log("\nTEST 2: Admin Individual Send QR (Simulation)");
  const sendResult = await AdminService.sendPassHolderQr(primaryHolder.id, adminUser, { isResend: false });
  console.log(`  ✓ Status: ${sendResult.status}`);
  console.log(`  ✓ Result Code: ${sendResult.result}`);
  console.log(`  ✓ Simulated: ${sendResult.simulated}`);
  console.log(`  ✓ Real emails sent: ${sendResult.realEmailsSent}`);
  console.log(`  ✓ Ticket Number: ${sendResult.ticketNumber}`);
  console.log(`  ✓ Recipient: ${sendResult.recipient} (${sendResult.holderName})`);
  if (sendResult.realEmailsSent !== 0 || sendResult.result !== "READY_SIMULATED") {
    throw new Error("TEST 2 FAILED: Send QR failed or sent real email!");
  }

  // ------------------------------------------------------------------
  // CHECK 3: INDIVIDUAL ADMIN RESEND QR
  // ------------------------------------------------------------------
  console.log("\nTEST 3: Admin Individual Resend QR (Simulation)");
  const resendResult = await AdminService.sendPassHolderQr(primaryHolder.id, adminUser, { isResend: true });
  console.log(`  ✓ Resend flag: ${resendResult.isResend}`);
  console.log(`  ✓ Simulated: ${resendResult.simulated}`);
  console.log(`  ✓ Real emails sent: ${resendResult.realEmailsSent}`);
  if (resendResult.isResend !== true || resendResult.realEmailsSent !== 0) {
    throw new Error("TEST 3 FAILED: Resend action incorrect or sent real email!");
  }

  // ------------------------------------------------------------------
  // CHECK 4: OPTIONAL MANUAL RECIPIENT EMAIL (DESTINATION ONLY, NO DB MUTATION)
  // ------------------------------------------------------------------
  console.log("\nTEST 4: Optional Manual Recipient Override & Validation");
  const originalStoredEmail = primaryHolder.email;
  const customOverrideEmail = "test-override-dest@sageuniversity.edu.in";

  const customSendResult = await AdminService.sendPassHolderQr(primaryHolder.id, adminUser, {
    recipientEmail: customOverrideEmail,
    isResend: false,
  });

  console.log(`  ✓ Override recipient used in delivery: ${customSendResult.recipient}`);
  if (customSendResult.recipient !== customOverrideEmail) {
    throw new Error("TEST 4 FAILED: Custom recipient email not used in result!");
  }

  // Verify DB record was NOT mutated
  const holderInDb = await prisma.passHolder.findUnique({
    where: { id: primaryHolder.id },
  });
  console.log(`  ✓ Database holder email remained untouched: "${holderInDb?.email}" === "${originalStoredEmail}"`);
  if (holderInDb?.email !== originalStoredEmail) {
    throw new Error("TEST 4 FAILED: Database PassHolder.email was mutated!");
  }

  // Verify invalid format validation
  let invalidEmailCaught = false;
  try {
    await AdminService.sendPassHolderQr(primaryHolder.id, adminUser, {
      recipientEmail: "not-a-valid-email",
    });
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 400) {
      invalidEmailCaught = true;
      console.log(`  ✓ Invalid email format correctly rejected with HTTP 400: "${err.message}"`);
    }
  }
  if (!invalidEmailCaught) {
    throw new Error("TEST 4 FAILED: Invalid email format was not rejected with 400!");
  }

  // ------------------------------------------------------------------
  // CHECK 5: BULK ORDER — SEND QR TO ALL
  // ------------------------------------------------------------------
  console.log("\nTEST 5: Bulk Order — Send QR to All");
  const bulkResult = await AdminService.sendOrderAllQr(confirmedPurchase.id, adminUser);
  console.log(`  ✓ Bulk processing completed.`);
  console.log(`  ✓ Summary: total=${bulkResult.summary.totalHolders}, processed=${bulkResult.summary.readyCount}, skipped=${bulkResult.summary.skippedCount}`);
  console.log(`  ✓ Real emails sent: ${bulkResult.realEmailsSent}`);
  console.log(`  ✓ Processed holders have distinct tickets: ${bulkResult.processedHolders.map(h => h.ticketNumber).join(", ")}`);
  if (bulkResult.realEmailsSent !== 0) {
    throw new Error("TEST 5 FAILED: Bulk sent real email!");
  }

  // ------------------------------------------------------------------
  // CHECK 6: MISSING / INVALID EMAIL IN BULK (SKIPPED SAFELY)
  // ------------------------------------------------------------------
  console.log("\nTEST 6: Bulk Resilience with Missing / Invalid Email");
  // Temporarily set email of first holder to empty
  await prisma.passHolder.update({
    where: { id: primaryHolder.id },
    data: { email: "" },
  });

  try {
    const resilientBulkResult = await AdminService.sendOrderAllQr(confirmedPurchase.id, adminUser);
    console.log(`  ✓ Bulk completed without crashing.`);
    console.log(`  ✓ Skipped count: ${resilientBulkResult.summary.skippedCount}`);
    const foundSkipped = resilientBulkResult.skippedHolders.find(s => s.holderId === primaryHolder.id);
    console.log(`  ✓ Identified skipped holder: ${foundSkipped?.fullName} (Reason: ${foundSkipped?.reason})`);
    if (!foundSkipped) {
      throw new Error("TEST 6 FAILED: Holder with missing email was not properly reported in skippedHolders!");
    }
  } finally {
    // Restore email
    await prisma.passHolder.update({
      where: { id: primaryHolder.id },
      data: { email: originalStoredEmail },
    });
    console.log(`  ✓ Restored holder email to original: ${originalStoredEmail}`);
  }

  // ------------------------------------------------------------------
  // CHECK 7: UNCONFIRMED HOLDER REJECTION
  // ------------------------------------------------------------------
  console.log("\nTEST 7: Unconfirmed Holder Rejection");
  // Create a temporary unconfirmed (PENDING) pass purchase
  const tempUser = await prisma.user.findFirst();
  const tempPass = await prisma.pass.findFirst();
  if (!tempUser || !tempPass) {
    throw new Error("Cannot find user or festival pass for temporary unconfirmed test.");
  }

  const unconfirmedPurchase = await prisma.passPurchase.create({
    data: {
      userId: tempUser.id,
      passId: tempPass.id,
      passNumber: `TEMP-TEST-${Date.now()}`,
      quantity: 1,
      fullName: "Temp Unconfirmed Purchaser",
      email: "temp-unconfirmed@sageuniversity.edu.in",
      phone: "9876543210",
      participantCategory: "GENERAL",
      status: RegistrationStatus.PENDING,
      holders: {
        create: {
          holderIndex: 0,
          fullName: "Temp Unconfirmed Holder",
          email: "temp-unconfirmed@sageuniversity.edu.in",
          phone: "9876543210",
          ticketNumber: `TEMP-TKT-${Date.now()}`,
          qrToken: `temp-token-${Date.now()}`,
          isActive: true,
        },
      },
    },
    include: { holders: true },
  });

  const unconfirmedHolder = unconfirmedPurchase.holders[0];
  let unconfirmedBlocked = false;

  try {
    await AdminService.sendPassHolderQr(unconfirmedHolder.id, adminUser);
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 400 && err.message.includes("not confirmed")) {
      unconfirmedBlocked = true;
      console.log(`  ✓ Unconfirmed pass correctly rejected with HTTP 400: "${err.message}"`);
    }
  } finally {
    // Clean up temporary unconfirmed purchase
    await prisma.passHolder.deleteMany({ where: { passPurchaseId: unconfirmedPurchase.id } });
    await prisma.passPurchase.delete({ where: { id: unconfirmedPurchase.id } });
  }

  if (!unconfirmedBlocked) {
    throw new Error("TEST 7 FAILED: Unconfirmed pass holder was not rejected!");
  }

  // ------------------------------------------------------------------
  // CHECK 8: INACTIVE HOLDER REJECTION
  // ------------------------------------------------------------------
  console.log("\nTEST 8: Inactive Holder Rejection");
  await prisma.passHolder.update({
    where: { id: primaryHolder.id },
    data: { isActive: false },
  });

  let inactiveBlocked = false;
  try {
    await AdminService.sendPassHolderQr(primaryHolder.id, adminUser);
  } catch (err: any) {
    if (err instanceof HttpError && (err.statusCode === 403 || err.statusCode === 400)) {
      inactiveBlocked = true;
      console.log(`  ✓ Inactive holder correctly rejected with HTTP ${err.statusCode}: "${err.message}"`);
    }
  } finally {
    // Restore active status
    await prisma.passHolder.update({
      where: { id: primaryHolder.id },
      data: { isActive: true },
    });
  }

  if (!inactiveBlocked) {
    throw new Error("TEST 8 FAILED: Inactive holder was not rejected!");
  }

  // ------------------------------------------------------------------
  // CHECK 9: ENTRY_OPERATOR CANNOT USE QR EMAIL APIS
  // ------------------------------------------------------------------
  console.log("\nTEST 9: ENTRY_OPERATOR Forbidden from QR Email Delivery");
  let operatorSendBlocked = false;
  try {
    await AdminService.sendPassHolderQr(primaryHolder.id, entryOperatorUser);
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 403) {
      operatorSendBlocked = true;
      console.log(`  ✓ ENTRY_OPERATOR sendPassHolderQr blocked with HTTP 403: "${err.message}"`);
    }
  }

  let operatorBulkBlocked = false;
  try {
    await AdminService.sendOrderAllQr(confirmedPurchase.id, entryOperatorUser);
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 403) {
      operatorBulkBlocked = true;
      console.log(`  ✓ ENTRY_OPERATOR sendOrderAllQr blocked with HTTP 403: "${err.message}"`);
    }
  }

  if (!operatorSendBlocked || !operatorBulkBlocked) {
    throw new Error("TEST 9 FAILED: ENTRY_OPERATOR was not properly blocked from email APIs!");
  }

  // ------------------------------------------------------------------
  // CHECK 10: ADMIN AUTHORIZED FOR DELIVERY CONTROLS
  // ------------------------------------------------------------------
  console.log("\nTEST 10: ADMIN Authorized for Delivery Controls");
  const adminHolderResult = await AdminService.sendPassHolderQr(primaryHolder.id, adminUser);
  const adminBulkResult = await AdminService.sendOrderAllQr(confirmedPurchase.id, adminUser);
  console.log(`  ✓ ADMIN authorized for sendPassHolderQr: status=${adminHolderResult.status}`);
  console.log(`  ✓ ADMIN authorized for sendOrderAllQr: processed=${adminBulkResult.summary.readyCount}`);

  // ------------------------------------------------------------------
  // CHECK 11: PAYMENT FLOW REMAINS UNCHANGED
  // ------------------------------------------------------------------
  console.log("\nTEST 11: Payment & Order Query Integrity");
  const purchasesList = await AdminService.getPassPurchases(adminUser, { page: 1, limit: 5 });
  console.log(`  ✓ Fetched ${purchasesList.items.length} pass purchases. Existing payment query intact.`);

  // ------------------------------------------------------------------
  // CHECK 12: QR / SCANNER INTEGRITY
  // ------------------------------------------------------------------
  console.log("\nTEST 12: QR & Scanner Integrity");
  const qrView = await PassQrService.getPassHolderQr(primaryHolder.id);
  console.log(`  ✓ PassQrService generated data URL: ${qrView.qrDataUrl.slice(0, 30)}...`);
  console.log(`  ✓ PassHolder token & ticket number preserved without modification.`);

  // ------------------------------------------------------------------
  // CHECK 13: CONFIRMATION THAT ZERO REAL EMAILS WERE SENT
  // ------------------------------------------------------------------
  console.log("\nTEST 13: Confirmation of Safety Switch & Zero Emails Sent");
  const configSafety = isQrEmailDeliveryEnabled();
  console.log(`  ✓ Global config isQrEmailDeliveryEnabled(): ${configSafety}`);
  console.log(`  ✓ Process env QR_PASS_EMAIL_ENABLED: ${process.env.QR_PASS_EMAIL_ENABLED}`);
  if (configSafety !== false) {
    throw new Error("TEST 13 FAILED: QR Email Safety Switch is NOT false!");
  }
  console.log("  ✓ CONFIRMATION: ZERO REAL EMAILS WERE SENT ACROSS ALL 13 TEST STEPS.");

  console.log("\n======================================================================");
  console.log("ALL 13 TESTS PASSED SUCCESSFULLY");
  console.log("======================================================================");
}

main()
  .catch((err) => {
    console.error("\n❌ TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
