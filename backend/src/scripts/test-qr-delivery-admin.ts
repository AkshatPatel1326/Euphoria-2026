import "dotenv/config";
import { prisma } from "../lib/prisma";
import { AdminService } from "../modules/admin/admin.service";
import { isQrEmailDeliveryEnabled } from "../config/qrEmailConfig";
import { RegistrationStatus, Role } from "../../generated/prisma/client";

async function main() {
  console.log("======================================================================");
  console.log("TEST SUITE: ADMIN QR DELIVERY MANAGEMENT (INDIVIDUAL & BULK)");
  console.log("======================================================================\n");

  const adminUser = {
    id: "test-admin-id",
    userId: "test-admin-id",
    email: "admin@sageuniversity.edu.in",
    role: Role.ADMIN,
  };

  // ------------------------------------------------------------------
  // 1. TEST GET PASS HOLDERS & FILTERING
  // ------------------------------------------------------------------
  console.log("TEST 1: Query Pass Holders with Search and Filters");
  const allHoldersRes = await AdminService.getPassHolders(adminUser, {
    page: 1,
    limit: 10,
    filter: "all",
  });

  console.log(`  ✓ Total Holders count in DB: ${allHoldersRes.summary.totalHolders}`);
  console.log(`  ✓ QR Ready Holders count: ${allHoldersRes.summary.qrReadyCount}`);
  console.log(`  ✓ Missing Email count: ${allHoldersRes.summary.missingEmailCount}`);
  console.log(`  ✓ Confirmed Order Holders: ${allHoldersRes.summary.confirmedCount}`);
  console.log(`  ✓ Returned page items: ${allHoldersRes.holders.length}`);

  if (allHoldersRes.holders.length === 0) {
    throw new Error("TEST 1 FAILED: No pass holders found in database.");
  }

  const sampleHolder = allHoldersRes.holders[0];
  console.log(`  ✓ Sample Holder: ${sampleHolder.fullName} (Ticket: ${sampleHolder.ticketNumber || "N/A"}, HasQR: ${sampleHolder.hasQr}, QRReady: ${sampleHolder.isQrReady})`);

  // Test Search
  const searchRes = await AdminService.getPassHolders(adminUser, {
    search: sampleHolder.fullName.slice(0, 4),
  });
  console.log(`  ✓ Search for '${sampleHolder.fullName.slice(0, 4)}' returned ${searchRes.holders.length} match(es)`);
  if (!searchRes.holders.some((h) => h.id === sampleHolder.id)) {
    throw new Error("TEST 1 FAILED: Search did not return sample holder.");
  }

  // ------------------------------------------------------------------
  // 2. TEST INDIVIDUAL SEND QR (REUSING EXISTING ENDPOINT LOGIC)
  // ------------------------------------------------------------------
  console.log("\nTEST 2: Individual Send QR (Preserving existing single send)");
  const qrReadyRes = await AdminService.getPassHolders(adminUser, {
    filter: "qr_ready",
    limit: 5,
  });

  const eligibleHolder = qrReadyRes.holders[0];
  if (!eligibleHolder) {
    throw new Error("No eligible confirmed holder with ticketNumber found for test.");
  }

  const individualSendRes = await AdminService.sendPassHolderQr(
    eligibleHolder.id,
    adminUser,
    { isResend: false }
  );

  console.log(`  ✓ Individual Send Status: ${individualSendRes.status} (Simulated: ${individualSendRes.simulated})`);
  console.log(`  ✓ Result Code: ${individualSendRes.result}`);
  console.log(`  ✓ Real Emails Sent: ${individualSendRes.realEmailsSent}`);
  if (individualSendRes.realEmailsSent !== 0) {
    throw new Error("SECURITY FAILURE: Real email was sent during test!");
  }

  // ------------------------------------------------------------------
  // 3. TEST MULTI-SELECT BULK SEND (SEND SELECTED)
  // ------------------------------------------------------------------
  console.log("\nTEST 3: Multi-Select Bulk Send (Send Selected)");
  const targetIds = qrReadyRes.holders.slice(0, 2).map((h) => h.id);

  console.log(`  Targeting ${targetIds.length} selected holders...`);
  const bulkSelectedRes = await AdminService.bulkSendPassHoldersQr(adminUser, targetIds);

  console.log(`  ✓ Bulk Selected Status: Total=${bulkSelectedRes.total}, Sent=${bulkSelectedRes.sent}, Failed=${bulkSelectedRes.failed}`);
  console.log(`  ✓ Resilient execution details count: ${bulkSelectedRes.details.length}`);
  if (bulkSelectedRes.sent !== targetIds.length) {
    throw new Error("TEST 3 FAILED: Expected all valid selected holders to succeed in simulation.");
  }

  // ------------------------------------------------------------------
  // 4. TEST SEND QR TO ALL (ELIGIBLE HOLDERS ONLY)
  // ------------------------------------------------------------------
  console.log("\nTEST 4: Send QR to All (Eligible Confirmed Holders Only)");
  const sendAllRes = await AdminService.sendAllEligiblePassHoldersQr(adminUser);

  console.log(`  ✓ Send All Eligible Result: TotalEligible=${sendAllRes.totalEligible}, Sent=${sendAllRes.sent}, Failed=${sendAllRes.failed}, Skipped=${sendAllRes.skipped}`);
  console.log(`  ✓ Confirmation of simulated mode: ${sendAllRes.simulated === true}`);
  if (sendAllRes.totalEligible === 0) {
    console.warn("  ⚠ Notice: 0 eligible holders currently in database.");
  } else {
    console.log(`  ✓ Successfully processed ${sendAllRes.sent} eligible holders without crashing.`);
  }

  // ------------------------------------------------------------------
  // 5. VERIFY ZERO REAL EMAILS SENT & SAFETY SWITCH
  // ------------------------------------------------------------------
  console.log("\nTEST 5: Email Delivery Safety Check");
  const isEnabled = isQrEmailDeliveryEnabled();
  console.log(`  ✓ Global config isQrEmailDeliveryEnabled(): ${isEnabled}`);
  if (isEnabled) {
    throw new Error("SECURITY FAILURE: Email delivery is enabled in environment!");
  }
  console.log("  ✓ CONFIRMATION: ZERO REAL EMAILS SENT TO ATTENDEES.");

  console.log("\n======================================================================");
  console.log("ALL ADMIN QR DELIVERY TESTS PASSED SUCCESSFULLY");
  console.log("======================================================================\n");
}

main()
  .catch((err) => {
    console.error("TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
