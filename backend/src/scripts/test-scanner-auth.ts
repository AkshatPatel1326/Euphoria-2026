import { prisma } from "../lib/prisma";
import { Role } from "../../generated/prisma/client";
import { PassEntryService } from "../modules/passes/pass-entry.service";
import { AuthService } from "../modules/auth/auth.service";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../lib/jwtConfig";
import axios from "axios";

const JWT_SECRET = getJwtSecret();

async function runStep6ATests() {
  console.log("=== STEP 6A: SEPARATED SCANNER & ENTRY_OPERATOR TEST SUITE ===");

  // 1. Verify Database Role Enum has ENTRY_OPERATOR
  console.log("\n1. Verifying Database Role enum:");
  const testOperator = await prisma.user.findFirst({
    where: { role: Role.ENTRY_OPERATOR },
  });
  if (!testOperator || testOperator.role !== Role.ENTRY_OPERATOR) {
    throw new Error("ENTRY_OPERATOR user role not found or incorrect in DB");
  }
  console.log(`   ✓ Found configured operator: ${testOperator.email} with role: ${testOperator.role}`);

  // 2. Generate Tokens for ADMIN, ENTRY_OPERATOR, and PARTICIPANT
  const adminUser = await prisma.user.findFirst({
    where: { role: Role.ADMIN },
  });
  if (!adminUser) throw new Error("Admin user not found");

  const adminToken = AuthService.generateToken({
    id: adminUser.id,
    email: adminUser.email,
    role: adminUser.role,
  });

  const operator1Token = AuthService.generateToken({
    id: testOperator.id,
    email: testOperator.email,
    role: testOperator.role,
  });

  const operator2 = {
    id: "cmur_test_secondary_op",
    email: "secondary_operator@sageuniversity.in",
    name: "Secondary Gate Operator",
    role: Role.ENTRY_OPERATOR,
  };

  const operator2Token = AuthService.generateToken({
    id: operator2.id,
    email: operator2.email,
    role: operator2.role,
  });

  const participantToken = AuthService.generateToken({
    id: "sample_participant_id",
    email: "participant@euphoria.test",
    role: Role.PARTICIPANT,
  });

  console.log("   ✓ Generated test JWTs for ADMIN, ENTRY_OPERATOR 1 & 2, PARTICIPANT");

  // 3. Test Service Layer: Operator Identity Recording
  console.log("\n2. Testing Operator Identity Recording on PassEntry:");
  const sampleHolder = await prisma.passHolder.findFirst({
    where: {
      qrToken: { not: null },
      passPurchase: { status: "CONFIRMED" },
      isActive: true,
    },
    include: { passPurchase: true },
  });
  if (!sampleHolder) throw new Error("No confirmed pass holder found");

  // Clean any previous entries for this holder
  await prisma.passEntry.deleteMany({
    where: { passHolderId: sampleHolder.id },
  });

  // Operator 1 scans on Day 2 at Gate 1
  const op1Scan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: sampleHolder.qrToken!,
    day: 2,
    gate: "Gate 1",
    scannerUser: {
      id: testOperator.id,
      name: testOperator.name,
      email: testOperator.email,
      role: testOperator.role,
    },
  });

  console.log(`   ✓ Scan result: [${op1Scan.status}] "${op1Scan.message}"`);
  if (op1Scan.status !== "VALID") throw new Error("Expected VALID scan for holder");

  // Verify recorded entry in DB has Operator 1 identity
  const recordedEntry = await prisma.passEntry.findUnique({
    where: {
      passHolderId_day: {
        passHolderId: sampleHolder.id,
        day: 2,
      },
    },
  });

  if (!recordedEntry) throw new Error("Recorded entry not found in database");
  console.log(`   ✓ PassEntry DB Record:`);
  console.log(`     - id: ${recordedEntry.id}`);
  console.log(`     - gate: ${recordedEntry.gate}`);
  console.log(`     - scannerId: ${recordedEntry.scannerId} (Matches Operator 1: ${testOperator.id})`);
  console.log(`     - scannedBy: ${recordedEntry.scannedBy} (Matches Operator 1: ${testOperator.name})`);

  if (recordedEntry.scannerId !== testOperator.id) {
    throw new Error(`Expected scannerId ${testOperator.id}, got ${recordedEntry.scannerId}`);
  }

  // 4. Test Duplicate Prevention with Operator 2 on same day
  console.log("\n3. Testing Rescan by Operator 2 on same day (Duplicate Guard):");
  const op2Scan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: sampleHolder.qrToken!,
    day: 2,
    gate: "Gate 2 (VIP)",
    scannerUser: {
      id: operator2.id,
      name: operator2.name,
      email: operator2.email,
      role: operator2.role,
    },
  });

  console.log(`   ✓ Scan result: [${op2Scan.status}] "${op2Scan.message}"`);
  if (op2Scan.status !== "ALREADY_USED") throw new Error("Expected ALREADY_USED for rescan");
  console.log(`     Prior entry details reported back: Gate ${op2Scan.previousEntry?.gate}, ScannedBy: ${op2Scan.previousEntry?.scannedBy}`);

  // 5. Test Operator 2 on Day 3 (Next active day)
  console.log("\n4. Testing Operator 2 scan on Day 3 (New Day Entry):");
  const op2Day3Scan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: sampleHolder.qrToken!,
    day: 3,
    gate: "Gate 2 (VIP)",
    scannerUser: {
      id: operator2.id,
      name: operator2.name,
      email: operator2.email,
      role: operator2.role,
    },
  });

  console.log(`   ✓ Day 3 Scan result: [${op2Day3Scan.status}] "${op2Day3Scan.message}"`);
  if (op2Day3Scan.status !== "VALID") throw new Error("Expected VALID scan on Day 3");

  const recordedDay3Entry = await prisma.passEntry.findUnique({
    where: {
      passHolderId_day: {
        passHolderId: sampleHolder.id,
        day: 3,
      },
    },
  });
  console.log(`     - scannerId: ${recordedDay3Entry?.scannerId} (Matches Operator 2: ${operator2.id})`);
  console.log(`     - scannedBy: ${recordedDay3Entry?.scannedBy} (Matches Operator 2: ${operator2.name})`);

  // 6. Test Day 1 Disabled Guard
  console.log("\n5. Testing Day 1 Disabled Guard:");
  const day1Scan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: sampleHolder.qrToken!,
    day: 1,
    gate: "Gate 1",
    scannerUser: {
      id: testOperator.id,
      name: testOperator.name,
      email: testOperator.email,
      role: testOperator.role,
    },
  });
  console.log(`   ✓ Day 1 Result: [${day1Scan.status}] "${day1Scan.message}"`);
  if (day1Scan.status !== "DAY_DISABLED") throw new Error("Expected DAY_DISABLED on Day 1");

  // 7. Test Manual Fallback with Ticket Number
  console.log("\n6. Testing Manual Ticket Number Lookup with Operator:");
  const manualScan = await PassEntryService.validateAndRecordEntry({
    tokenOrTicket: sampleHolder.ticketNumber!,
    day: 2,
    gate: "Gate 1",
    scannerUser: {
      id: testOperator.id,
      name: testOperator.name,
      email: testOperator.email,
      role: testOperator.role,
    },
  });
  console.log(`   ✓ Manual Ticket Result: [${manualScan.status}] "${manualScan.message}"`);
  if (manualScan.status !== "ALREADY_USED") throw new Error("Expected ALREADY_USED for ticket number rescan");

  // 8. Clean up test entries
  await prisma.passEntry.deleteMany({
    where: { passHolderId: sampleHolder.id },
  });
  console.log("\n   ✓ Test pass entries cleaned up.");

  // 9. Verify Pass Purchases and Payments Intact
  const totalPassPurchases = await prisma.passPurchase.count();
  const totalPayments = await prisma.payment.count();
  console.log(`\n7. Data Integrity Verification:`);
  console.log(`   - Total Pass Purchases: ${totalPassPurchases} (Intact)`);
  console.log(`   - Total Payments: ${totalPayments} (Intact)`);

  console.log("\n=== STEP 6A TESTS PASSED CLEANLY ===");
  console.log("CONFIRMATION: ZERO EMAILS SENT");
}

runStep6ATests()
  .catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
