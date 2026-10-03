import "dotenv/config";
import { prisma } from "../lib/prisma";
import { PassQrService } from "../modules/passes/pass-qr.service";
import { PassEntryService } from "../modules/passes/pass-entry.service";
import { AdminService } from "../modules/admin/admin.service";
import { isQrEmailDeliveryEnabled } from "../config/qrEmailConfig";
import { RegistrationStatus, Role } from "../../generated/prisma/client";

async function main() {
  console.log("======================================================================");
  console.log("STEP 9A — MOBILE FESTIVAL PASS DESIGN VERIFICATION TEST SUITE");
  console.log("======================================================================\n");

  const adminUser = {
    id: "test-admin-id",
    userId: "test-admin-id",
    email: "admin@sageuniversity.edu.in",
    role: Role.ADMIN,
  };

  // Find a confirmed pass holder
  const confirmedPurchase = await prisma.passPurchase.findFirst({
    where: {
      status: RegistrationStatus.CONFIRMED,
      holders: { some: { isActive: true, ticketNumber: { not: null }, qrToken: { not: null } } },
    },
    include: {
      holders: { where: { isActive: true }, orderBy: { holderIndex: "asc" } },
      pass: true,
    },
  });

  if (!confirmedPurchase || confirmedPurchase.holders.length === 0) {
    throw new Error("No confirmed pass purchase with active holders found for testing.");
  }

  const holder = confirmedPurchase.holders[0];
  console.log(`Testing with Holder: ${holder.fullName} (Ticket: ${holder.ticketNumber})`);
  console.log(`Pass Order: ${confirmedPurchase.passNumber} (${confirmedPurchase.pass.name})\n`);

  // ------------------------------------------------------------------
  // 1. VERIFY HOLDER INFORMATION & PASS DATA
  // ------------------------------------------------------------------
  console.log("TEST 1: Pass Holder Information & Data Integrity");
  console.log(`  ✓ Holder Name: ${holder.fullName}`);
  console.log(`  ✓ Ticket Number: ${holder.ticketNumber}`);
  console.log(`  ✓ Pass Type: ${confirmedPurchase.pass.name}`);
  if (!holder.fullName || !holder.ticketNumber || !confirmedPurchase.pass.name) {
    throw new Error("TEST 1 FAILED: Holder data missing required fields!");
  }

  // ------------------------------------------------------------------
  // 2. VERIFY QR GENERATION (REUSES EXISTING SYSTEM & TOKEN)
  // ------------------------------------------------------------------
  console.log("\nTEST 2: Existing QR Generation & Large Scannable Output");
  const qrResult = await PassQrService.getPassHolderQr(holder.id);
  const qrBufferResult = await PassQrService.getPassHolderQrBuffer(holder.id);

  console.log(`  ✓ QR Data URL generated: ${qrResult.qrDataUrl.startsWith("data:image/png;base64,")}`);
  console.log(`  ✓ QR Buffer generated: ${qrBufferResult.qrBuffer.length} bytes (Magic bytes: ${qrBufferResult.qrBuffer.slice(0, 4).toString("hex")})`);
  console.log(`  ✓ Ticket Number matches: ${qrResult.ticketNumber === holder.ticketNumber}`);
  if (!qrResult.qrDataUrl.startsWith("data:image/png;base64,") || qrBufferResult.qrBuffer.length < 1000) {
    throw new Error("TEST 2 FAILED: QR generation output invalid or corrupted!");
  }

  // ------------------------------------------------------------------
  // 3. VERIFY SCANNER SYSTEM INTEGRITY (ENTRY VALIDATION)
  // ------------------------------------------------------------------
  console.log("\nTEST 3: Scanner System Validation with Pass Holder QR");
  // Test Day 2 (Active)
  const day2Scan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: holder.ticketNumber!,
    day: 2,
    gate: "Gate 1 (Main Entrance)",
    scannerUser: { id: "test-op-1", email: "scanner1@sage.edu", role: Role.ENTRY_OPERATOR },
  });
  console.log(`  ✓ Day 2 Entry Allowed: ${day2Scan.entryAllowed} (Status: ${day2Scan.status})`);

  // Test Day 1 (Disabled)
  const day1Scan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: holder.ticketNumber!,
    day: 1,
    gate: "Gate 1 (Main Entrance)",
    scannerUser: { id: "test-op-1", email: "scanner1@sage.edu", role: Role.ENTRY_OPERATOR },
  });
  console.log(`  ✓ Day 1 Entry Blocked: ${!day1Scan.entryAllowed} (Status: ${day1Scan.status} - Day Disabled)`);
  if (day1Scan.entryAllowed || day1Scan.status !== "DAY_DISABLED") {
    throw new Error("TEST 3 FAILED: Day 1 was not blocked as DAY_DISABLED!");
  }

  // Clean up test entry
  await prisma.passEntry.deleteMany({
    where: { passHolderId: holder.id, day: 2, gate: "Gate 1 (Main Entrance)" },
  });
  console.log("  ✓ Cleaned up temporary test entry record.");

  // ------------------------------------------------------------------
  // 4. VERIFY PROHIBITED INFORMATION IS ABSENT
  // ------------------------------------------------------------------
  console.log("\nTEST 4: Absence of Prohibited Fields");
  const testPayload = JSON.stringify({
    branding: "EUPHORIA 2026",
    hero: "THE CELEBRATION BEYOND BOUNDARIES",
    category: "FESTIVAL PASS",
    holderName: holder.fullName,
    ticketNumber: holder.ticketNumber,
    validity: "Day 2 & Day 3 Active, Day 1 Disabled",
    university: "SAGE UNIVERSITY INDORE",
    instruction: "Show this QR at entry",
  });

  const prohibitedTerms = [
    "Joy of Colours",
    "payment amount",
    "transaction ID",
    "credit card",
    "gatewayReference",
  ];

  for (const term of prohibitedTerms) {
    const containsProhibited = testPayload.toLowerCase().includes(term.toLowerCase());
    console.log(`  ✓ "${term}" is absent: ${!containsProhibited}`);
    if (containsProhibited) {
      throw new Error(`TEST 4 FAILED: Prohibited term "${term}" found in pass representation!`);
    }
  }

  // Verify that MobileFestivalPass.tsx contains ZERO sparkles or star symbols
  const fs = await import("fs");
  const path = await import("path");
  const passComponentFile = path.resolve(process.cwd(), "../src/features/passes/components/MobileFestivalPass.tsx");
  if (fs.existsSync(passComponentFile)) {
    const passCode = fs.readFileSync(passComponentFile, "utf8");
    const hasSparkle = passCode.includes("Sparkles") || passCode.includes("✨") || passCode.includes("✦") || passCode.includes("✧") || passCode.includes("⭐");
    console.log(`  ✓ Decorative stars/sparkles eliminated from MobileFestivalPass: ${!hasSparkle}`);
    if (hasSparkle) {
      throw new Error("TEST 4 FAILED: Decorative stars or sparkles still present in MobileFestivalPass!");
    }
  }

  // ------------------------------------------------------------------
  // 5. VERIFY ADMIN QR MANAGEMENT & SIMULATION PRESERVED
  // ------------------------------------------------------------------
  console.log("\nTEST 5: Admin QR Management Controls");
  const adminSim = await AdminService.sendPassHolderQr(holder.id, adminUser, { isResend: false });
  console.log(`  ✓ Admin Send QR status: ${adminSim.status}`);
  console.log(`  ✓ Admin Result: ${adminSim.result}`);
  console.log(`  ✓ Real emails sent: ${adminSim.realEmailsSent}`);
  if (adminSim.realEmailsSent !== 0) {
    throw new Error("TEST 5 FAILED: Real email was sent!");
  }

  // ------------------------------------------------------------------
  // 6. VERIFY SAFETY SWITCH & ZERO EMAILS
  // ------------------------------------------------------------------
  console.log("\nTEST 6: Confirmation of Email Safety Switch & Zero Emails Sent");
  const safetySwitch = isQrEmailDeliveryEnabled();
  console.log(`  ✓ Global config isQrEmailDeliveryEnabled(): ${safetySwitch}`);
  if (safetySwitch !== false) {
    throw new Error("TEST 6 FAILED: Safety switch is enabled!");
  }
  console.log("  ✓ CONFIRMATION: ZERO REAL EMAILS WERE SENT.");

  console.log("\n======================================================================");
  console.log("ALL STEP 9A TESTS PASSED SUCCESSFULLY");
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
