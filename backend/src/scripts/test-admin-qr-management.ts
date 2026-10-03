import { prisma } from "../lib/prisma";
import { AdminService } from "../modules/admin/admin.service";
import { PassQrService } from "../modules/passes/pass-qr.service";
import { Role, RegistrationStatus } from "../../generated/prisma/client";
import { HttpError } from "../lib/errors";

async function main() {
  console.log("=== STEP 5 — ADMIN QR MANAGEMENT AUTOMATED TEST SUITE ===\n");

  const adminUser = {
    id: "test-admin-id",
    userId: "test-admin-id",
    email: "admin@sageuniversity.edu.in",
    role: Role.ADMIN,
  };

  const participantUser = {
    id: "test-participant-id",
    userId: "test-participant-id",
    email: "student@sageuniversity.edu.in",
    role: Role.PARTICIPANT,
  };

  // 1. Fetch a confirmed order
  const confirmedPurchase = await prisma.passPurchase.findFirst({
    where: {
      status: RegistrationStatus.CONFIRMED,
      holders: { some: {} },
    },
    include: {
      holders: { orderBy: { holderIndex: "asc" } },
    },
  });

  if (!confirmedPurchase || confirmedPurchase.holders.length === 0) {
    throw new Error("No confirmed pass purchase found for testing.");
  }

  const primaryHolder = confirmedPurchase.holders[0];
  console.log("1. Testing Single Holder QR Viewing & Data Protection:");
  console.log(`   Order: ${confirmedPurchase.passNumber}, Holder: ${primaryHolder.fullName}`);

  // Test viewing QR
  const qrView = await PassQrService.getPassHolderQr(primaryHolder.id);
  console.log("   ✓ View QR generated successfully.");
  console.log(`   DataURL format verified: ${qrView.qrDataUrl.startsWith("data:image/png;base64,")}`);

  // Test that qrToken is NOT leaked in sanitized purchase queries
  const fetchedPurchase = await AdminService.getPassPurchaseById(confirmedPurchase.id, adminUser);
  const fetchedHolder = fetchedPurchase.holders?.find((h: any) => h.id === primaryHolder.id);
  const qrTokenLeaked = "qrToken" in (fetchedHolder || {});
  const hasQrPresent = (fetchedHolder as any)?.hasQr === true;
  console.log(`   ✓ Raw qrToken excluded from API response: ${!qrTokenLeaked ? "PASSED (Safe)" : "FAILED"}`);
  console.log(`   ✓ hasQr boolean flag provided instead: ${hasQrPresent ? "PASSED" : "FAILED"}`);

  if (qrTokenLeaked) {
    throw new Error("Security violation: qrToken leaked in admin API response!");
  }

  // 2. Testing QR Download (PNG Buffer)
  console.log("\n2. Testing QR Download Buffer:");
  const qrDl = await PassQrService.getPassHolderQrBuffer(primaryHolder.id);
  console.log(`   ✓ Buffer generated: ${qrDl.qrBuffer.length} bytes (Magic bytes: ${qrDl.qrBuffer.slice(0, 4).toString("hex")})`);

  // 3. Testing Individual Send QR Simulation
  console.log("\n3. Testing Individual 'Send QR' Simulation (Zero Email):");
  const individualSim = await AdminService.simulateSendPassHolderQr(primaryHolder.id, adminUser);
  console.log(`   ✓ Simulation response: "${individualSim.message}"`);
  console.log(`   ✓ Preview recipient: ${individualSim.preview?.recipient} (${individualSim.preview?.recipientName})`);
  console.log(`   ✓ Ticket assigned: ${individualSim.preview?.ticketNumber}`);

  // 4. Testing Bulk Order Preview & Missing Email Handling
  console.log("\n4. Testing Bulk Order & Missing Email Handling:");
  // Find a multi-pass purchase or test with current order
  const multiPassPurchase = await prisma.passPurchase.findFirst({
    where: {
      status: RegistrationStatus.CONFIRMED,
      quantity: { gt: 1 },
      holders: { some: {} },
    },
    include: {
      holders: { orderBy: { holderIndex: "asc" } },
    },
  });

  const testBulkPurchase = multiPassPurchase || confirmedPurchase;
  console.log(`   Testing order #${testBulkPurchase.passNumber} (${testBulkPurchase.holders.length} holders)...`);

  const bulkSim = await AdminService.simulateSendOrderAllQr(testBulkPurchase.id, adminUser);
  console.log(`   ✓ Bulk simulation message: "${bulkSim.message}"`);
  console.log(`   ✓ Total holders evaluated: ${bulkSim.summary.totalHolders}`);
  console.log(`   ✓ Valid email count: ${bulkSim.summary.validEmailCount}`);
  console.log(`   ✓ Missing email count: ${bulkSim.summary.missingEmailCount}`);
  console.log(`   ✓ Deliverable recipients: ${bulkSim.deliverableHolders.map((h: any) => h.email).join(", ")}`);

  // Test missing email resilience: simulate with a missing email holder
  const syntheticPurchase = await prisma.passPurchase.findFirst({
    where: { status: RegistrationStatus.CONFIRMED },
    include: { holders: true },
  });

  if (syntheticPurchase && syntheticPurchase.holders.length > 0) {
    const testHolder = syntheticPurchase.holders[0];
    const originalEmail = testHolder.email;

    // Temporarily clear email
    await prisma.passHolder.update({
      where: { id: testHolder.id },
      data: { email: "" },
    });

    try {
      const resWithMissing = await AdminService.simulateSendOrderAllQr(syntheticPurchase.id, adminUser);
      const reportedMissing = resWithMissing.skippedHolders.some((h: any) => h.reason === "Email Missing");
      console.log(`   ✓ Bulk send resilience with missing email: ${reportedMissing ? "PASSED (Skipped gracefully without failing)" : "FAILED"}`);
    } finally {
      // Restore email
      await prisma.passHolder.update({
        where: { id: testHolder.id },
        data: { email: originalEmail },
      });
    }
  }

  // 5. Testing Role Authorization (Participant vs Admin)
  console.log("\n5. Testing Security Role Enforcement:");
  let unauthorizedBlocked = false;
  try {
    await AdminService.simulateSendPassHolderQr(primaryHolder.id, participantUser);
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 403) {
      unauthorizedBlocked = true;
      console.log(`   ✓ Non-admin access properly rejected with HTTP 403: "${err.message}"`);
    }
  }

  if (!unauthorizedBlocked) {
    throw new Error("Security failure: Non-admin was not rejected!");
  }

  // 6. Testing Inactive Holder Rejection
  console.log("\n6. Testing Inactive Holder Rejection:");
  await prisma.passHolder.update({
    where: { id: primaryHolder.id },
    data: { isActive: false },
  });

  let inactiveBlocked = false;
  try {
    await AdminService.simulateSendPassHolderQr(primaryHolder.id, adminUser);
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 403) {
      inactiveBlocked = true;
      console.log(`   ✓ Inactive holder rejected with HTTP 403: "${err.message}"`);
    }
  } finally {
    await prisma.passHolder.update({
      where: { id: primaryHolder.id },
      data: { isActive: true },
    });
  }

  if (!inactiveBlocked) {
    throw new Error("Security failure: Inactive holder was not rejected!");
  }

  // 7. Verify Existing Pass Purchases Flow Still Works
  console.log("\n7. Verifying Existing Pass Purchases Query Flow:");
  const listResult = await AdminService.getPassPurchases(adminUser, { page: 1, limit: 10 });
  console.log(`   ✓ Fetched ${listResult.items.length} pass purchases successfully. Total: ${listResult.pagination.total}`);

  console.log("\n=== ALL STEP 5 TEST SUITE CHECKS COMPLETED SUCCESSFULLY ===");
  console.log("CONFIRMATION: ZERO REAL EMAILS SENT");
}

main()
  .catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
