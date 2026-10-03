import { prisma } from "../lib/prisma";
import { PassQrService } from "../modules/passes/pass-qr.service";
import { RegistrationStatus, PaymentStatus, PaymentMethod, ParticipantCategory } from "../../generated/prisma/client";

async function main() {
  console.log("=======================================================================");
  console.log("STEP 8A — FIX MISSING QR IDENTITIES + FUTURE AUTO-PROVISIONING");
  console.log("=======================================================================\n");

  // ===========================================================================
  // PART 1 — AUDIT BEFORE ANY CHANGES
  // ===========================================================================
  console.log("--- PART 1: PRE-BACKFILL AUDIT ---");

  // Snapshot existing unaffected holders to ensure they are NEVER touched
  const unaffectedHoldersBefore = await prisma.passHolder.findMany({
    where: {
      passPurchase: { status: RegistrationStatus.CONFIRMED },
      ticketNumber: { not: null },
      qrToken: { not: null },
    },
    select: {
      id: true,
      ticketNumber: true,
      qrToken: true,
      fullName: true,
      email: true,
    },
  });

  const unaffectedMap = new Map(unaffectedHoldersBefore.map((h) => [h.id, h]));

  // Find all affected confirmed holders missing ticketNumber OR qrToken
  const affectedHolders = await prisma.passHolder.findMany({
    where: {
      passPurchase: { status: RegistrationStatus.CONFIRMED },
      OR: [{ ticketNumber: null }, { qrToken: null }],
    },
    include: {
      passPurchase: {
        select: {
          id: true,
          passNumber: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log(`Exact number of affected holders found: ${affectedHolders.length}`);
  console.log("\nAffected Holder Details:");
  for (let i = 0; i < affectedHolders.length; i++) {
    const h = affectedHolders[i];
    const missingFields: string[] = [];
    if (!h.ticketNumber) missingFields.push("ticketNumber");
    if (!h.qrToken) missingFields.push("qrToken");

    console.log(`[${i + 1}] Holder ID:        ${h.id}`);
    console.log(`    Order ID:         ${h.passPurchase.id} (${h.passPurchase.passNumber})`);
    console.log(`    Customer Name:    ${h.fullName}`);
    console.log(`    Customer Email:   ${h.email}`);
    console.log(`    Missing Field(s): ${missingFields.join(", ")}`);
    console.log(`    Active Status:    ${h.isActive}`);
  }

  // ===========================================================================
  // PART 1 — EXECUTE SAFE BACKFILL
  // ===========================================================================
  console.log("\n--- EXECUTING SAFE IDEMPOTENT BACKFILL ---");
  const backfillResult = await PassQrService.provisionAllConfirmedHolders();
  console.log(`- Evaluated Confirmed Holders: ${backfillResult.evaluated}`);
  console.log(`- Holders Fixed & Provisioned: ${backfillResult.fixed}`);
  console.log(`- Already Complete & Skipped:  ${backfillResult.alreadyComplete}`);

  for (const aff of backfillResult.affectedHolders) {
    console.log(`  ✓ Assigned Ticket: ${aff.assignedTicketNumber} to ${aff.fullName} (Order: ${aff.passNumber})`);
  }

  // ===========================================================================
  // PART 1 — POST-BACKFILL VERIFICATION
  // ===========================================================================
  console.log("\n--- POST-BACKFILL VERIFICATION ---");
  const confirmedHoldersAfter = await prisma.passHolder.findMany({
    where: {
      passPurchase: { status: RegistrationStatus.CONFIRMED },
    },
  });

  let missingTicketsAfter = 0;
  let missingTokensAfter = 0;
  const ticketSet = new Set<string>();
  const tokenSet = new Set<string>();
  let duplicateTickets = 0;
  let duplicateTokens = 0;

  for (const h of confirmedHoldersAfter) {
    if (!h.ticketNumber || h.ticketNumber.trim() === "") missingTicketsAfter++;
    if (!h.qrToken || h.qrToken.trim() === "") missingTokensAfter++;

    if (h.ticketNumber) {
      if (ticketSet.has(h.ticketNumber)) duplicateTickets++;
      ticketSet.add(h.ticketNumber);
    }
    if (h.qrToken) {
      if (tokenSet.has(h.qrToken)) duplicateTokens++;
      tokenSet.add(h.qrToken);
    }
  }

  console.log(`- Total Confirmed PassHolders in DB:   ${confirmedHoldersAfter.length}`);
  console.log(`- Confirmed Holders Missing Ticket:     ${missingTicketsAfter}`);
  console.log(`- Confirmed Holders Missing QR Token:   ${missingTokensAfter}`);
  console.log(`- Duplicate Ticket Numbers:             ${duplicateTickets}`);
  console.log(`- Duplicate QR Tokens:                 ${duplicateTokens}`);

  if (missingTicketsAfter > 0 || missingTokensAfter > 0 || duplicateTickets > 0 || duplicateTokens > 0) {
    throw new Error("Post-backfill validation failed!");
  }

  // Verify that unaffected holders were NOT modified
  let unaffectedModified = 0;
  for (const hAfter of confirmedHoldersAfter) {
    const before = unaffectedMap.get(hAfter.id);
    if (before) {
      if (before.ticketNumber !== hAfter.ticketNumber || before.qrToken !== hAfter.qrToken) {
        unaffectedModified++;
      }
    }
  }
  console.log(`- Unaffected Holders Inadvertently Modified: ${unaffectedModified}`);
  if (unaffectedModified > 0) {
    throw new Error("CRITICAL ERROR: Existing unaffected holder was modified!");
  }

  // ===========================================================================
  // PART 2 & 3 — TEST FUTURE AUTO-PROVISIONING & IDEMPOTENCY
  // ===========================================================================
  console.log("\n--- PART 2 & 3: TESTING FUTURE AUTO-PROVISIONING ---");
  let tempPassPurchaseId: string | null = null;
  let tempHolderId: string | null = null;

  try {
    // 1. Create a temporary test PassPurchase + PassHolder in PENDING status
    const tempPass = await prisma.pass.findFirst();
    if (!tempPass) throw new Error("No active pass found for testing");

    const tempPurchase = await prisma.passPurchase.create({
      data: {
        passNumber: `TEMP-TEST-PURCHASE-${Date.now()}`,
        passId: tempPass.id,
        fullName: "Auto Provisioning Test Customer",
        email: "auto-provision-test@euphoria.test",
        phone: "9999988888",
        participantCategory: ParticipantCategory.OTHER_COLLEGE,
        collegeName: "Test Institute",
        quantity: 1,
        status: RegistrationStatus.PENDING,
        holders: {
          create: [
            {
              holderIndex: 1,
              fullName: "Auto Provisioning Test Holder",
              email: "auto-provision-holder@euphoria.test",
              phone: "9999988888",
              // Initial state: no ticket number, no qr token, not active
              ticketNumber: null,
              qrToken: null,
              isActive: false,
            },
          ],
        },
      },
      include: { holders: true },
    });

    tempPassPurchaseId = tempPurchase.id;
    tempHolderId = tempPurchase.holders[0].id;

    console.log(`- Created temporary PENDING order: ${tempPurchase.passNumber}`);
    console.log(`  Initial ticketNumber: ${tempPurchase.holders[0].ticketNumber} (Expected: null)`);
    console.log(`  Initial qrToken:      ${tempPurchase.holders[0].qrToken} (Expected: null)`);
    console.log(`  Initial isActive:     ${tempPurchase.holders[0].isActive} (Expected: false)`);

    // 2. Simulate confirmation of the purchase
    await prisma.passPurchase.update({
      where: { id: tempPurchase.id },
      data: { status: RegistrationStatus.CONFIRMED },
    });

    // 3. Trigger auto-provisioning
    const provisionedCount = await PassQrService.provisionPassHolders(tempPurchase.id);
    console.log(`- Triggered PassQrService.provisionPassHolders: Provisioned ${provisionedCount} holder(s)`);

    const holderAfterProvision = await prisma.passHolder.findUnique({
      where: { id: tempHolderId },
    });

    if (!holderAfterProvision) throw new Error("Temp holder not found after provisioning");

    console.log(`  Provisioned ticketNumber: ${holderAfterProvision.ticketNumber}`);
    console.log(`  Provisioned qrToken:      ${holderAfterProvision.qrToken?.substring(0, 16)}... (length: ${holderAfterProvision.qrToken?.length})`);
    console.log(`  Provisioned isActive:     ${holderAfterProvision.isActive}`);

    if (
      !holderAfterProvision.ticketNumber ||
      !holderAfterProvision.ticketNumber.startsWith("EUPH-26-TKT-") ||
      !holderAfterProvision.qrToken ||
      holderAfterProvision.qrToken.length < 32 ||
      holderAfterProvision.isActive !== true
    ) {
      throw new Error("Auto-provisioning failed to populate valid fields!");
    }

    // 4. Test Idempotency: Re-running provisioning logic MUST NOT overwrite or duplicate
    console.log("\n- Testing Idempotency (Re-running provisioning logic):");
    const reProvisionedCount = await PassQrService.provisionPassHolders(tempPurchase.id);
    console.log(`  Re-provisioning returned: ${reProvisionedCount} (Expected: 0, since already provisioned)`);

    const holderAfterReRun = await prisma.passHolder.findUnique({
      where: { id: tempHolderId },
    });

    if (!holderAfterReRun) throw new Error("Temp holder missing after re-run");

    if (
      holderAfterReRun.ticketNumber !== holderAfterProvision.ticketNumber ||
      holderAfterReRun.qrToken !== holderAfterProvision.qrToken
    ) {
      throw new Error("IDEMPOTENCY FAILED: Values were modified on re-run!");
    }
    console.log("  ✓ Idempotency verified: Existing ticketNumber and qrToken remained perfectly identical.");
  } finally {
    // Clean up temporary test records completely
    if (tempPassPurchaseId) {
      console.log("\n- Cleaning up temporary test purchase & holder...");
      await prisma.passHolder.deleteMany({ where: { passPurchaseId: tempPassPurchaseId } });
      await prisma.passPurchase.deleteMany({ where: { id: tempPassPurchaseId } });
      console.log("  ✓ Cleaned up test records.");
    }
  }

  console.log("\n=======================================================================");
  console.log("STEP 8A COMPLETE — ALL CONFIRMED HOLDERS HAVE QR IDENTITY — FUTURE AUTO-PROVISIONING ENABLED — NO EMAILS SENT");
  console.log("=======================================================================");
}

main()
  .catch((err) => {
    console.error("Step 8A Execution Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
