import "dotenv/config";
import { prisma } from "../lib/prisma";
import { PassQrService } from "../modules/passes/pass-qr.service";
import { isQrEmailDeliveryEnabled } from "../config/qrEmailConfig";
import { RegistrationStatus, PaymentStatus, PaymentMethod, ParticipantCategory } from "../../generated/prisma/client";

async function main() {
  console.log("======================================================================");
  console.log("PHASE 4 TEST: FESTIVAL PASS AUTO-PROVISIONING & IDEMPOTENCY VERIFICATION");
  console.log("======================================================================\n");

  // Safety Check
  if (isQrEmailDeliveryEnabled()) {
    throw new Error("SAFETY ABORT: Real email delivery must be disabled!");
  }
  console.log("✓ Safety Verified: Real email sending is DISABLED (QR_PASS_EMAIL_ENABLED=false)");

  // 1. Get a pass type for test
  const pass = await prisma.pass.findFirst({ where: { status: "AVAILABLE" } }) || await prisma.pass.findFirst();
  if (!pass) {
    throw new Error("No pass type found in database.");
  }

  const testPassNumber = `TEST-PROV-${Date.now()}`;
  let createdPurchaseId: string | null = null;

  try {
    // 2. Simulate User Pass Checkout (PENDING state)
    console.log("\n1. Simulating initial pass checkout initiation (PENDING)...");
    const testPurchase = await prisma.passPurchase.create({
      data: {
        passNumber: testPassNumber,
        passId: pass.id,
        fullName: "Auto Provision Test User",
        email: "autoprovision.test@example.com",
        phone: "9876543210",
        participantCategory: ParticipantCategory.SAGE,
        quantity: 1,
        status: RegistrationStatus.PENDING,
        holders: {
          create: [
            {
              holderIndex: 1,
              fullName: "Auto Provision Test User",
              email: "autoprovision.test@example.com",
              phone: "9876543210",
              ticketNumber: null,
              qrToken: null,
              isActive: true,
            },
          ],
        },
      },
      include: { holders: true },
    });

    createdPurchaseId = testPurchase.id;
    const initialHolder = testPurchase.holders[0];
    console.log(`   ✓ Created test purchase ${testPurchase.passNumber} (Status: ${testPurchase.status})`);
    console.log(`   ✓ Initial Holder ticketNumber: ${initialHolder.ticketNumber ?? "NULL"} (Expected: NULL)`);
    console.log(`   ✓ Initial Holder qrToken:      ${initialHolder.qrToken ?? "NULL"} (Expected: NULL)`);

    if (initialHolder.ticketNumber !== null || initialHolder.qrToken !== null) {
      throw new Error("Assertion failed: Initial holder should have null ticket and qrToken!");
    }

    // 3. Simulate Payment Confirmation & Webhook Auto-Provisioning
    console.log("\n2. Simulating payment confirmation and auto-provisioning trigger...");
    await prisma.$transaction(async (tx) => {
      await tx.passPurchase.update({
        where: { id: testPurchase.id },
        data: { status: RegistrationStatus.CONFIRMED },
      });
      // This is the EXACT line in easebuzz.service.ts line 886
      const provisioned = await PassQrService.provisionPassHolders(testPurchase.id, tx);
      console.log(`   ✓ PassQrService.provisionPassHolders returned: ${provisioned} holder(s) provisioned.`);
    });

    // 4. Verify Provisioned State in DB
    const provisionedHolder = await prisma.passHolder.findUnique({
      where: { id: initialHolder.id },
      include: { passPurchase: true },
    });

    if (!provisionedHolder) {
      throw new Error("Could not find holder after provisioning!");
    }

    console.log("\n3. Verifying provisioned identity in database:");
    console.log(`   ✓ Holder ID:      ${provisionedHolder.id}`);
    console.log(`   ✓ Ticket Number:  ${provisionedHolder.ticketNumber}`);
    console.log(`   ✓ QR Token:       ${provisionedHolder.qrToken?.slice(0, 16)}... (Length: ${provisionedHolder.qrToken?.length})`);
    console.log(`   ✓ Is Active:      ${provisionedHolder.isActive}`);
    console.log(`   ✓ Order Status:   ${provisionedHolder.passPurchase.status}`);

    if (!provisionedHolder.ticketNumber || !provisionedHolder.ticketNumber.startsWith("EUPH-26-TKT-")) {
      throw new Error(`Assertion failed: Invalid ticketNumber format: ${provisionedHolder.ticketNumber}`);
    }
    if (!provisionedHolder.qrToken || provisionedHolder.qrToken.length !== 64) {
      throw new Error(`Assertion failed: Invalid qrToken length: ${provisionedHolder.qrToken}`);
    }

    // 5. Test IDEMPOTENCY
    console.log("\n4. Testing IDEMPOTENCY — Running provisionPassHolders a SECOND time on same order...");
    const originalTicket = provisionedHolder.ticketNumber;
    const originalToken = provisionedHolder.qrToken;

    const secondRunCount = await PassQrService.provisionPassHolders(testPurchase.id);
    console.log(`   ✓ Second run provisionPassHolders returned: ${secondRunCount} (Expected: 0)`);

    const holderAfterSecondRun = await prisma.passHolder.findUnique({
      where: { id: initialHolder.id },
    });

    console.log(`   ✓ Ticket before: ${originalTicket} | after: ${holderAfterSecondRun?.ticketNumber}`);
    console.log(`   ✓ Token before:  ${originalToken?.slice(0, 16)}... | after: ${holderAfterSecondRun?.qrToken?.slice(0, 16)}...`);

    if (holderAfterSecondRun?.ticketNumber !== originalTicket) {
      throw new Error("IDEMPOTENCY FAILURE: ticketNumber was mutated on second run!");
    }
    if (holderAfterSecondRun?.qrToken !== originalToken) {
      throw new Error("IDEMPOTENCY FAILURE: qrToken was mutated on second run!");
    }
    console.log("   ✓ IDEMPOTENCY VERIFIED: Existing ticketNumber and qrToken remained 100% UNCHANGED.");

    // 6. Test IDEMPOTENCY on bulk provisionAllConfirmedHolders
    console.log("\n5. Testing IDEMPOTENCY against provisionAllConfirmedHolders()...");
    const batchResult = await PassQrService.provisionAllConfirmedHolders();
    console.log(`   ✓ Evaluated: ${batchResult.evaluated}`);
    console.log(`   ✓ Already Complete: ${batchResult.alreadyComplete}`);
    console.log(`   ✓ Fixed in this batch: ${batchResult.fixed}`);

    const holderAfterBatch = await prisma.passHolder.findUnique({
      where: { id: initialHolder.id },
    });

    if (holderAfterBatch?.ticketNumber !== originalTicket || holderAfterBatch?.qrToken !== originalToken) {
      throw new Error("IDEMPOTENCY FAILURE: Batch run altered test holder identity!");
    }
    console.log("   ✓ BATCH IDEMPOTENCY VERIFIED: Holder identity preserved across batch evaluation.");

    console.log("\n======================================================================");
    console.log("ALL PHASE 4 TESTS PASSED PERFECTLY!");
    console.log("======================================================================");
  } finally {
    // Clean up test purchase
    if (createdPurchaseId) {
      console.log("\nCleaning up test records...");
      await prisma.passHolder.deleteMany({ where: { passPurchaseId: createdPurchaseId } });
      await prisma.passPurchase.delete({ where: { id: createdPurchaseId } });
      console.log("✓ Test cleanup completed.");
    }
  }
}

main()
  .catch((err) => {
    console.error("Test Suite Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
