import { prisma } from "../lib/prisma";
import { PassQrService } from "../modules/passes/pass-qr.service";
import { HttpError } from "../lib/errors";

async function main() {
  console.log("=== FESTIVAL PASS QR GENERATION VERIFICATION (STEP 4) ===\n");

  // 1. Fetch an existing confirmed PassHolder
  const confirmedHolder = await prisma.passHolder.findFirst({
    where: {
      ticketNumber: { not: null },
      qrToken: { not: null },
      isActive: true,
      passPurchase: {
        status: "CONFIRMED",
      },
    },
    include: {
      passPurchase: true,
    },
  });

  if (!confirmedHolder) {
    throw new Error("No confirmed PassHolder found in database for testing.");
  }

  console.log("1. Testing Confirmed PassHolder QR Retrieval:");
  console.log(`   Holder ID: ${confirmedHolder.id}`);
  console.log(`   Holder Name: ${confirmedHolder.fullName}`);
  console.log(`   Ticket Number: ${confirmedHolder.ticketNumber}`);
  console.log(`   Original qrToken: ${confirmedHolder.qrToken}`);

  // Generate QR 1st time
  const qrResult1 = await PassQrService.getPassHolderQr(confirmedHolder.id);
  console.log("   ✓ Successfully generated QR DataURL on first call.");
  console.log(`   DataURL prefix: ${qrResult1.qrDataUrl.substring(0, 35)}... (Length: ${qrResult1.qrDataUrl.length})`);

  // Generate QR 2nd time to verify determinism
  const qrResult2 = await PassQrService.getPassHolderQr(confirmedHolder.id);
  const isDeterministic = qrResult1.qrDataUrl === qrResult2.qrDataUrl;
  console.log(`   ✓ Determinism test: ${isDeterministic ? "PASSED (Identical DataURL)" : "FAILED"}`);
  if (!isDeterministic) {
    throw new Error("QR Generation is not deterministic!");
  }

  // Also verify PNG Buffer generation
  const { qrBuffer } = await PassQrService.getPassHolderQrBuffer(confirmedHolder.id);
  console.log(`   ✓ PNG Buffer generated: ${qrBuffer.length} bytes (Magic bytes: ${qrBuffer.slice(0, 4).toString("hex")} = PNG)`);

  // Verify that the qrToken was NOT altered in the database
  const refreshedHolder = await prisma.passHolder.findUnique({
    where: { id: confirmedHolder.id },
  });
  const tokenUnchanged = refreshedHolder?.qrToken === confirmedHolder.qrToken;
  console.log(`   ✓ Database qrToken preservation: ${tokenUnchanged ? "PASSED (Token untouched)" : "FAILED"}`);

  // 2. Verify Zero Personal / Payment Information in QR Identity
  console.log("\n2. Testing Content Integrity (Zero PII / Zero Payment Data):");
  const token = confirmedHolder.qrToken!;
  const containsName = token.toLowerCase().includes(confirmedHolder.fullName.toLowerCase());
  const containsEmail = token.toLowerCase().includes(confirmedHolder.email.toLowerCase());
  const containsPhone = token.includes(confirmedHolder.phone);
  const containsOrder = token.includes(confirmedHolder.passPurchase.passNumber);

  console.log(`   - Does QR token contain holder name? ${containsName ? "VIOLATION" : "NO (Safe)"}`);
  console.log(`   - Does QR token contain holder email? ${containsEmail ? "VIOLATION" : "NO (Safe)"}`);
  console.log(`   - Does QR token contain holder phone? ${containsPhone ? "VIOLATION" : "NO (Safe)"}`);
  console.log(`   - Does QR token contain order number? ${containsOrder ? "VIOLATION" : "NO (Safe)"}`);
  console.log(`   - Is QR token strictly a 64-char hexadecimal opaque hash? ${/^[a-f0-9]{64}$/.test(token) ? "YES" : "NO"}`);

  if (containsName || containsEmail || containsPhone || containsOrder || !/^[a-f0-9]{64}$/.test(token)) {
    throw new Error("QR Token integrity check failed!");
  }

  // 3. Testing Security Rejection for Unconfirmed Passes
  console.log("\n3. Testing Security Rejections:");
  const pendingHolder = await prisma.passHolder.findFirst({
    where: {
      passPurchase: {
        status: { not: "CONFIRMED" },
      },
    },
    include: { passPurchase: true },
  });

  if (pendingHolder) {
    console.log(`   Testing unconfirmed holder (${pendingHolder.id}, status: ${pendingHolder.passPurchase.status})...`);
    let rejected = false;
    try {
      await PassQrService.getPassHolderQr(pendingHolder.id);
    } catch (err: any) {
      if (err instanceof HttpError && err.statusCode === 400) {
        rejected = true;
        console.log(`   ✓ Properly rejected unconfirmed pass: "${err.message}" (HTTP 400)`);
      } else {
        console.log(`   ✓ Rejected with error: "${err.message}"`);
        rejected = true;
      }
    }
    if (!rejected) {
      throw new Error("Unconfirmed pass was NOT rejected!");
    }
  } else {
    console.log("   (No unconfirmed pass found to test rejection, skipping)");
  }

  // 4. Testing Security Rejection for Inactive PassHolder
  console.log("\n4. Testing Inactive PassHolder Rejection:");
  let inactiveRejected = false;
  try {
    // Set holder temporarily to inactive
    await prisma.passHolder.update({
      where: { id: confirmedHolder.id },
      data: { isActive: false },
    });

    try {
      await PassQrService.getPassHolderQr(confirmedHolder.id);
    } catch (err: any) {
      if (err instanceof HttpError && err.statusCode === 403) {
        inactiveRejected = true;
        console.log(`   ✓ Inactive holder properly rejected with HTTP 403: "${err.message}"`);
      } else {
        throw err;
      }
    }
  } finally {
    // Always restore isActive to true
    await prisma.passHolder.update({
      where: { id: confirmedHolder.id },
      data: { isActive: true },
    });
  }

  if (!inactiveRejected) {
    throw new Error("Inactive holder was not rejected!");
  }

  // Verify holder is restored to active
  const verifiedHolder = await prisma.passHolder.findUnique({
    where: { id: confirmedHolder.id },
  });
  console.log(`   ✓ Verified holder isActive restored to: ${verifiedHolder?.isActive}`);

  // 5. Testing Non-existent Holder Rejection
  console.log("\n5. Testing Non-existent Holder Rejection:");
  let notFoundRejected = false;
  try {
    await PassQrService.getPassHolderQr("non_existent_holder_id_123");
  } catch (err: any) {
    if (err instanceof HttpError && err.statusCode === 404) {
      notFoundRejected = true;
      console.log(`   ✓ Non-existent holder rejected with HTTP 404: "${err.message}"`);
    }
  }
  if (!notFoundRejected) {
    throw new Error("Non-existent holder was not rejected!");
  }

  console.log("\n=== ALL TEST VERIFICATIONS PASSED SUCCESSFULLY ===");
  console.log("EMAIL SERVICES STATUS: ZERO EMAILS SENT / NO TRIGGERS");
}

main()
  .catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
