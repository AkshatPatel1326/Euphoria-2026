import { prisma } from "../lib/prisma";
import { PassEntryService } from "../modules/passes/pass-entry.service";
import { Role, RegistrationStatus } from "../../generated/prisma/client";
import { FESTIVAL_DAYS_CONFIG, getKolkataDateString, resolveFestivalDay } from "../config/festivalDays";

async function main() {
  console.log("================================================================================");
  console.log("EUPHORIA 2026: DATE-BASED FESTIVAL PASS VALIDATION TEST SUITE");
  console.log("Testing SAME permanent QR across 28 Oct, 29 Oct, 30 Oct, and Outside Dates");
  console.log("================================================================================\n");

  const scannerOperator = {
    id: "gate-op-test-1",
    email: "volunteer-gate1@sageuniversity.edu.in",
    name: "Volunteer Gatekeeper",
    role: Role.ENTRY_OPERATOR,
  };

  // Find a confirmed festival pass holder with ticket and QR token
  const testHolder = await prisma.passHolder.findFirst({
    where: {
      passPurchase: { status: RegistrationStatus.CONFIRMED },
      ticketNumber: { not: null },
      qrToken: { not: null },
      isActive: true,
    },
    include: {
      passPurchase: true,
    },
  });

  if (!testHolder || !testHolder.ticketNumber || !testHolder.qrToken) {
    throw new Error("No confirmed festival pass holder found with ticketNumber and qrToken.");
  }

  // Find a second holder for Test E
  const secondHolder = await prisma.passHolder.findFirst({
    where: {
      id: { not: testHolder.id },
      passPurchase: { status: RegistrationStatus.CONFIRMED },
      ticketNumber: { not: null },
      qrToken: { not: null },
      isActive: true,
    },
    include: {
      passPurchase: true,
    },
  });

  if (!secondHolder || !secondHolder.ticketNumber || !secondHolder.qrToken) {
    throw new Error("A second confirmed festival pass holder is required for Test E.");
  }

  console.log(`[Primary Test Holder] ID: ${testHolder.id}`);
  console.log(`- Full Name: ${testHolder.fullName}`);
  console.log(`- Ticket Number: ${testHolder.ticketNumber}`);
  console.log(`- Permanent QR Token: ${testHolder.qrToken.substring(0, 16)}...`);
  console.log(`- Pass Order: ${testHolder.passPurchase.passNumber}`);

  console.log(`\n[Second Test Holder (Test E)] ID: ${secondHolder.id}`);
  console.log(`- Full Name: ${secondHolder.fullName}`);
  console.log(`- Ticket Number: ${secondHolder.ticketNumber}`);
  console.log(`- Permanent QR Token: ${secondHolder.qrToken.substring(0, 16)}...\n`);

  const createdEntryIds: string[] = [];

  try {
    // Clean up any old test entries for these holders to ensure 100% deterministic test
    await prisma.passEntry.deleteMany({
      where: { passHolderId: { in: [testHolder.id, secondHolder.id] } },
    });
    console.log("✓ Pre-test cleanup: Cleared prior entries for test holders.\n");

    // ============================================================================
    // TEST A — 28 OCT 2026
    // ============================================================================
    console.log("--------------------------------------------------------------------------------");
    console.log("TEST A — 28 OCT 2026 (Day 1)");
    console.log("--------------------------------------------------------------------------------");

    // Scan 1: 28 OCT First Scan -> ENTRY ALLOWED
    console.log("Scan 1: First scan on 28 OCT 2026 with permanent QR...");
    const resA1 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-28",
      gate: "Gate 1 (Main Entrance)",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resA1.status}] Message: "${resA1.message}"`);
    console.log(`  Entry Allowed: ${resA1.entryAllowed}`);
    console.log(`  Date Label: ${resA1.dayName}`);
    console.log(`  Holder Name: ${resA1.holder?.fullName}`);
    console.log(`  Ticket: ${resA1.holder?.ticketNumber}`);

    if (resA1.status !== "VALID" || !resA1.entryAllowed || resA1.dayName !== "28 OCT 2026" || !resA1.entry) {
      throw new Error(`TEST A Scan 1 Failed: Expected VALID on 28 OCT 2026, got ${resA1.status}`);
    }
    createdEntryIds.push(resA1.entry.id);
    console.log("  ✓ TEST A1 PASS: First scan on 28 OCT allowed & entry record created.\n");

    // Scan 2: 28 OCT Second Scan -> ALREADY USED
    console.log("Scan 2: Second scan on 28 OCT 2026 with SAME QR...");
    const resA2 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-28",
      gate: "Gate 1 (Main Entrance)",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resA2.status}] Message: "${resA2.message}"`);
    console.log(`  Entry Allowed: ${resA2.entryAllowed}`);
    console.log(`  Date Label: ${resA2.dayName}`);
    console.log(`  Prior Entry Recorded At: ${resA2.previousEntry?.enteredAt}`);

    if (resA2.status !== "ALREADY_USED" || resA2.entryAllowed !== false || resA2.dayName !== "28 OCT 2026") {
      throw new Error(`TEST A Scan 2 Failed: Expected ALREADY_USED on 28 OCT 2026, got ${resA2.status}`);
    }
    console.log("  ✓ TEST A2 PASS: Second scan on 28 OCT blocked with ALREADY USED.\n");

    // ============================================================================
    // TEST B — 29 OCT 2026
    // ============================================================================
    console.log("--------------------------------------------------------------------------------");
    console.log("TEST B — 29 OCT 2026 (Day 2)");
    console.log("--------------------------------------------------------------------------------");

    // Scan 1: 29 OCT First Scan -> ENTRY ALLOWED (Even though 28 OCT was already used!)
    console.log("Scan 1: First scan on 29 OCT 2026 with SAME permanent QR...");
    const resB1 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-29",
      gate: "Gate 2 (North Gate)",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resB1.status}] Message: "${resB1.message}"`);
    console.log(`  Entry Allowed: ${resB1.entryAllowed}`);
    console.log(`  Date Label: ${resB1.dayName}`);
    console.log(`  Holder Name: ${resB1.holder?.fullName}`);
    console.log(`  Ticket: ${resB1.holder?.ticketNumber}`);

    if (resB1.status !== "VALID" || !resB1.entryAllowed || resB1.dayName !== "29 OCT 2026" || !resB1.entry) {
      throw new Error(`TEST B Scan 1 Failed: Expected VALID on 29 OCT 2026, got ${resB1.status}`);
    }
    createdEntryIds.push(resB1.entry.id);
    console.log("  ✓ TEST B1 PASS: First scan on 29 OCT allowed (28 OCT entry did NOT block 29 OCT).\n");

    // Scan 2: 29 OCT Second Scan -> ALREADY USED
    console.log("Scan 2: Second scan on 29 OCT 2026 with SAME QR...");
    const resB2 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-29",
      gate: "Gate 2 (North Gate)",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resB2.status}] Message: "${resB2.message}"`);
    console.log(`  Entry Allowed: ${resB2.entryAllowed}`);
    console.log(`  Date Label: ${resB2.dayName}`);

    if (resB2.status !== "ALREADY_USED" || resB2.entryAllowed !== false || resB2.dayName !== "29 OCT 2026") {
      throw new Error(`TEST B Scan 2 Failed: Expected ALREADY_USED on 29 OCT 2026, got ${resB2.status}`);
    }
    console.log("  ✓ TEST B2 PASS: Second scan on 29 OCT blocked with ALREADY USED.\n");

    // ============================================================================
    // TEST C — 30 OCT 2026
    // ============================================================================
    console.log("--------------------------------------------------------------------------------");
    console.log("TEST C — 30 OCT 2026 (Day 3)");
    console.log("--------------------------------------------------------------------------------");

    // Scan 1: 30 OCT First Scan -> ENTRY ALLOWED (Even though 28 OCT & 29 OCT used!)
    console.log("Scan 1: First scan on 30 OCT 2026 with SAME permanent QR...");
    const resC1 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-30",
      gate: "Gate 3 (VIP / Staff)",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resC1.status}] Message: "${resC1.message}"`);
    console.log(`  Entry Allowed: ${resC1.entryAllowed}`);
    console.log(`  Date Label: ${resC1.dayName}`);
    console.log(`  Holder Name: ${resC1.holder?.fullName}`);
    console.log(`  Ticket: ${resC1.holder?.ticketNumber}`);

    if (resC1.status !== "VALID" || !resC1.entryAllowed || resC1.dayName !== "30 OCT 2026" || !resC1.entry) {
      throw new Error(`TEST C Scan 1 Failed: Expected VALID on 30 OCT 2026, got ${resC1.status}`);
    }
    createdEntryIds.push(resC1.entry.id);
    console.log("  ✓ TEST C1 PASS: First scan on 30 OCT allowed (28/29 OCT entry did NOT block 30 OCT).\n");

    // Scan 2: 30 OCT Second Scan -> ALREADY USED
    console.log("Scan 2: Second scan on 30 OCT 2026 with SAME QR...");
    const resC2 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-30",
      gate: "Gate 3 (VIP / Staff)",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resC2.status}] Message: "${resC2.message}"`);
    console.log(`  Entry Allowed: ${resC2.entryAllowed}`);
    console.log(`  Date Label: ${resC2.dayName}`);

    if (resC2.status !== "ALREADY_USED" || resC2.entryAllowed !== false || resC2.dayName !== "30 OCT 2026") {
      throw new Error(`TEST C Scan 2 Failed: Expected ALREADY_USED on 30 OCT 2026, got ${resC2.status}`);
    }
    console.log("  ✓ TEST C2 PASS: Second scan on 30 OCT blocked with ALREADY USED.\n");

    // ============================================================================
    // TEST D — OUTSIDE FESTIVAL DATES
    // ============================================================================
    console.log("--------------------------------------------------------------------------------");
    console.log("TEST D — OUTSIDE FESTIVAL DATES (e.g. 31 OCT 2026 or 15 OCT 2026)");
    console.log("--------------------------------------------------------------------------------");

    console.log("Attempting scan on simulated date 2026-10-31 (day after festival)...");
    const resD1 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-31",
      gate: "Gate 1",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resD1.status}] Message: "${resD1.message}"`);
    console.log(`  Entry Allowed: ${resD1.entryAllowed}`);

    if (resD1.status !== "INVALID_DAY" || resD1.entryAllowed !== false) {
      throw new Error(`TEST D1 Failed: Expected INVALID_DAY, got ${resD1.status}`);
    }
    console.log("  ✓ TEST D1 PASS: 31 OCT correctly rejected with INVALID_DAY.\n");

    console.log("Attempting scan on simulated date 2026-10-15 (prior to festival)...");
    const resD2 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: testHolder.qrToken,
      simulatedDate: "2026-10-15",
      gate: "Gate 1",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resD2.status}] Message: "${resD2.message}"`);
    console.log(`  Entry Allowed: ${resD2.entryAllowed}`);

    if (resD2.status !== "INVALID_DAY" || resD2.entryAllowed !== false) {
      throw new Error(`TEST D2 Failed: Expected INVALID_DAY, got ${resD2.status}`);
    }
    console.log("  ✓ TEST D2 PASS: 15 OCT correctly rejected with INVALID_DAY.\n");

    // ============================================================================
    // TEST E — QR AND MANUAL TICKET EQUIVALENCE
    // ============================================================================
    console.log("--------------------------------------------------------------------------------");
    console.log("TEST E — QR AND MANUAL TICKET EQUIVALENCE");
    console.log("--------------------------------------------------------------------------------");

    // E1: Manual ticket entry for Holder B on 28 OCT
    console.log(`Step 1: Manual ticket entry for Holder B (${secondHolder.ticketNumber}) on 28 OCT...`);
    const resE1 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: secondHolder.ticketNumber!,
      simulatedDate: "2026-10-28",
      gate: "Gate 1",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resE1.status}] Message: "${resE1.message}" (Allowed: ${resE1.entryAllowed})`);
    if (resE1.status !== "VALID" || !resE1.entryAllowed || !resE1.entry) {
      throw new Error(`TEST E1 Failed: Manual ticket expected VALID, got ${resE1.status}`);
    }
    createdEntryIds.push(resE1.entry.id);
    console.log("  ✓ Manual ticket scan on 28 OCT allowed.\n");

    // E2: Subsequent QR scan for Holder B on 28 OCT -> must be ALREADY USED
    console.log("Step 2: Subsequent QR code scan for Holder B on SAME date (28 OCT)...");
    const resE2 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: secondHolder.qrToken!,
      simulatedDate: "2026-10-28",
      gate: "Gate 1",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resE2.status}] Message: "${resE2.message}" (Allowed: ${resE2.entryAllowed})`);
    if (resE2.status !== "ALREADY_USED" || resE2.entryAllowed !== false) {
      throw new Error(`TEST E2 Failed: Expected ALREADY_USED when scanning QR after manual entry, got ${resE2.status}`);
    }
    console.log("  ✓ Subsequent QR scan detected manual entry and returned ALREADY USED.\n");

    // E3: QR scan for Holder B on 29 OCT
    console.log("Step 3: QR code scan for Holder B on NEXT festival date (29 OCT)...");
    const resE3 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: secondHolder.qrToken!,
      simulatedDate: "2026-10-29",
      gate: "Gate 2",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resE3.status}] Message: "${resE3.message}" (Allowed: ${resE3.entryAllowed})`);
    if (resE3.status !== "VALID" || !resE3.entryAllowed || !resE3.entry) {
      throw new Error(`TEST E3 Failed: QR scan expected VALID on 29 OCT, got ${resE3.status}`);
    }
    createdEntryIds.push(resE3.entry.id);
    console.log("  ✓ QR scan on 29 OCT allowed.\n");

    // E4: Manual ticket scan for Holder B on 29 OCT -> must be ALREADY USED
    console.log("Step 4: Manual ticket scan for Holder B on 29 OCT after QR entry...");
    const resE4 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: secondHolder.ticketNumber!,
      simulatedDate: "2026-10-29",
      gate: "Gate 2",
      scannerUser: scannerOperator,
    });
    console.log(`  Status: [${resE4.status}] Message: "${resE4.message}" (Allowed: ${resE4.entryAllowed})`);
    if (resE4.status !== "ALREADY_USED" || resE4.entryAllowed !== false) {
      throw new Error(`TEST E4 Failed: Expected ALREADY_USED when entering manual ticket after QR entry, got ${resE4.status}`);
    }
    console.log("  ✓ Manual ticket scan detected QR entry and returned ALREADY USED.\n");

    // ============================================================================
    // SUMMARY OF ENTRY RECORDS CREATED IN DATABASE
    // ============================================================================
    console.log("--------------------------------------------------------------------------------");
    console.log("DATABASE ENTRY RECORDS VERIFICATION");
    console.log("--------------------------------------------------------------------------------");

    const holderAEntries = await prisma.passEntry.findMany({
      where: { passHolderId: testHolder.id },
      orderBy: { day: "asc" },
    });

    console.log(`Holder A (${testHolder.fullName}) has ${holderAEntries.length} separate date entry records:`);
    for (const entry of holderAEntries) {
      const config = FESTIVAL_DAYS_CONFIG[entry.day];
      console.log(`  - Day ${entry.day} (${config?.name || "Unknown"}): Gate ${entry.gate}, Entered at ${entry.enteredAt.toISOString()}`);
    }

    if (holderAEntries.length !== 3) {
      throw new Error(`Expected exactly 3 entry records for Holder A, found ${holderAEntries.length}`);
    }
    console.log("  ✓ Exactly 3 date-specific entry records exist for Holder A (28 OCT, 29 OCT, 30 OCT).\n");

    console.log("================================================================================");
    console.log("ALL 5 SCENARIOS (TEST A, TEST B, TEST C, TEST D, TEST E) PASSED PERFECTLY!");
    console.log("================================================================================");
  } finally {
    // Cleanup created test entries
    if (createdEntryIds.length > 0) {
      await prisma.passEntry.deleteMany({
        where: { id: { in: createdEntryIds } },
      });
      console.log(`\n✓ Post-test cleanup: Removed ${createdEntryIds.length} test entry records.`);
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("FATAL ERROR in test execution:", err);
  process.exit(1);
});
