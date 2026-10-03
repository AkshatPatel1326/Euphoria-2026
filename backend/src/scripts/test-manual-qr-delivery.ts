import "dotenv/config";
import { prisma } from "../lib/prisma";
import { AdminService } from "../modules/admin/admin.service";
import { isQrEmailDeliveryEnabled } from "../config/qrEmailConfig";
import { Role } from "../../generated/prisma/client";

async function main() {
  console.log("======================================================================");
  console.log("TEST SUITE: MANUAL QR DELIVERY & AUTH ROLE ISOLATION");
  console.log("======================================================================\n");

  const adminUser = {
    id: "test-admin-id",
    userId: "test-admin-id",
    email: "admin@sageuniversity.edu.in",
    role: Role.ADMIN,
  };

  const operatorUser = {
    id: "test-operator-id",
    userId: "test-operator-id",
    email: "scanner@sageuniversity.edu.in",
    role: Role.ENTRY_OPERATOR,
  };

  // ------------------------------------------------------------------
  // 1. VERIFY EMAIL SIMULATION MODE (SAFETY CHECK)
  // ------------------------------------------------------------------
  console.log("CHECK 1: Verifying real email sending is disabled...");
  const emailDeliveryEnabled = isQrEmailDeliveryEnabled();
  console.log(`  ✓ QR Email Delivery Enabled: ${emailDeliveryEnabled}`);
  if (emailDeliveryEnabled) {
    throw new Error("SECURITY FAILURE: QR_PASS_EMAIL_ENABLED must be false during tests!");
  }

  // ------------------------------------------------------------------
  // 2. QUERY A CONFIRMED PASS HOLDER
  // ------------------------------------------------------------------
  console.log("\nCHECK 2: Fetching an existing confirmed Festival Pass holder...");
  const holdersRes = await AdminService.getPassHolders(adminUser, {
    filter: "qr_ready",
    limit: 1,
  });

  if (!holdersRes.holders.length) {
    throw new Error("No qr_ready pass holders found in database for test.");
  }

  const holder = holdersRes.holders[0];
  const originalRegisteredEmail = holder.email;
  console.log(`  ✓ Target Holder: ${holder.fullName}`);
  console.log(`  ✓ Ticket Number: ${holder.ticketNumber}`);
  console.log(`  ✓ Stored Registered Email: ${originalRegisteredEmail}`);

  // ------------------------------------------------------------------
  // 3. TEST MANUAL SEND WITH ALTERNATE RECIPIENT EMAIL
  // ------------------------------------------------------------------
  console.log("\nCHECK 3: Executing Manual Send QR with alternate recipient email...");
  const alternateRecipientEmail = "alternate.recipient.test@gmail.com";

  const manualSendRes = await AdminService.sendPassHolderQr(
    holder.id,
    adminUser,
    {
      recipientEmail: alternateRecipientEmail,
      isResend: true,
    }
  );

  console.log(`  ✓ Send Status: ${manualSendRes.status}`);
  console.log(`  ✓ Simulated: ${manualSendRes.simulated}`);
  console.log(`  ✓ Recipient in Response: ${manualSendRes.recipient}`);
  console.log(`  ✓ Custom Recipient Flag: ${manualSendRes.isCustomRecipient}`);
  console.log(`  ✓ Real Emails Sent: ${manualSendRes.realEmailsSent}`);

  if (manualSendRes.realEmailsSent !== 0) {
    throw new Error("SECURITY FAILURE: Real email was dispatched!");
  }

  if (manualSendRes.recipient !== alternateRecipientEmail) {
    throw new Error(`TEST FAILED: Recipient should be ${alternateRecipientEmail}, got ${manualSendRes.recipient}`);
  }

  if (manualSendRes.isCustomRecipient !== true) {
    throw new Error("TEST FAILED: isCustomRecipient flag should be true for manual alternate send.");
  }

  // ------------------------------------------------------------------
  // 4. CRITICAL DATABASE VERIFICATION: REGISTERED EMAIL MUST NOT CHANGE
  // ------------------------------------------------------------------
  console.log("\nCHECK 4: Verifying database stored registeredEmail was NOT mutated...");
  const holderInDb = await prisma.passHolder.findUnique({
    where: { id: holder.id },
  });

  if (!holderInDb) {
    throw new Error("Could not find holder in DB after send.");
  }

  console.log(`  ✓ Stored Email in DB before: ${originalRegisteredEmail}`);
  console.log(`  ✓ Stored Email in DB after:  ${holderInDb.email}`);

  if (holderInDb.email !== originalRegisteredEmail) {
    throw new Error(
      `DATA INTEGRITY FAILURE: passHolder.email changed from ${originalRegisteredEmail} to ${holderInDb.email}!`
    );
  }
  console.log("  ✓ CONFIRMED: Database registeredEmail was preserved untouched!");

  // ------------------------------------------------------------------
  // 5. TEST STANDARD INDIVIDUAL SEND QR (PRESERVED FUNCTIONALITY)
  // ------------------------------------------------------------------
  console.log("\nCHECK 5: Verifying standard Send QR (without alternate email)...");
  const standardSendRes = await AdminService.sendPassHolderQr(
    holder.id,
    adminUser,
    { isResend: false }
  );

  console.log(`  ✓ Standard Send Status: ${standardSendRes.status}`);
  console.log(`  ✓ Recipient: ${standardSendRes.recipient}`);
  console.log(`  ✓ Custom Recipient Flag: ${standardSendRes.isCustomRecipient}`);

  if (standardSendRes.recipient !== originalRegisteredEmail) {
    throw new Error(`TEST FAILED: Standard send should send to registered email ${originalRegisteredEmail}`);
  }
  if (standardSendRes.isCustomRecipient === true) {
    throw new Error("TEST FAILED: Standard send should not set isCustomRecipient to true.");
  }

  // ------------------------------------------------------------------
  // 6. VERIFY ENTRY_OPERATOR CANNOT INVOKE ADMIN SERVICE METHODS
  // ------------------------------------------------------------------
  console.log("\nCHECK 6: Verifying role enforcement for ENTRY_OPERATOR on Admin routes...");
  let operatorBlocked = false;
  try {
    await AdminService.getPassHolders(operatorUser, {});
  } catch (err: any) {
    operatorBlocked = true;
    console.log(`  ✓ Operator blocked from getPassHolders: ${err.message}`);
  }

  if (!operatorBlocked) {
    throw new Error("SECURITY FAILURE: ENTRY_OPERATOR was allowed to access AdminService.getPassHolders!");
  }

  let operatorSendBlocked = false;
  try {
    await AdminService.sendPassHolderQr(holder.id, operatorUser, {});
  } catch (err: any) {
    operatorSendBlocked = true;
    console.log(`  ✓ Operator blocked from sendPassHolderQr: ${err.message}`);
  }

  if (!operatorSendBlocked) {
    throw new Error("SECURITY FAILURE: ENTRY_OPERATOR was allowed to access AdminService.sendPassHolderQr!");
  }

  console.log("\n======================================================================");
  console.log("ALL MANUAL QR DELIVERY & AUTH ISOLATION TESTS PASSED!");
  console.log("======================================================================");
}

main()
  .catch((err) => {
    console.error("Test Suite Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
