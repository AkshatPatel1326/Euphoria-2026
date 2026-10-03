import "dotenv/config";
import { prisma } from "../lib/prisma";
import { AdminService } from "../modules/admin/admin.service";
import { RegistrationStatus, Role } from "../../generated/prisma/client";

async function main() {
  console.log("======================================================================");
  console.log("AUDIT & VERIFICATION: BACKFILL INTEGRITY, UNIQUENESS & QR-READY STATE");
  console.log("======================================================================\n");

  const adminUser = {
    id: "admin-verify-id",
    userId: "admin-verify-id",
    email: "admin@sageuniversity.in",
    role: Role.ADMIN,
  };

  // Pre-cleanup of any orphan test fixtures from automated test scripts
  const orphanTestPurchases = await prisma.passPurchase.findMany({
    where: { passNumber: { startsWith: "TEMP-" } },
    select: { id: true, passNumber: true },
  });
  if (orphanTestPurchases.length > 0) {
    console.log(`Cleaning up ${orphanTestPurchases.length} orphan test fixture(s)...`);
    for (const p of orphanTestPurchases) {
      await prisma.passHolder.deleteMany({ where: { passPurchaseId: p.id } });
      await prisma.passPurchase.delete({ where: { id: p.id } });
    }
  }

  // 1. Confirmed Holders Count
  const confirmedHolders = await prisma.passHolder.findMany({
    where: {
      passPurchase: { status: RegistrationStatus.CONFIRMED },
    },
    include: {
      passPurchase: {
        select: { id: true, passNumber: true, status: true, quantity: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log("1. CONFIRMED HOLDERS COUNTS:");
  console.log(`   Total Confirmed Holders: ${confirmedHolders.length}`);

  let missingTicket = 0;
  let missingToken = 0;
  let inactiveCount = 0;

  for (const h of confirmedHolders) {
    if (!h.ticketNumber || h.ticketNumber.trim() === "") missingTicket++;
    if (!h.qrToken || h.qrToken.trim() === "") missingToken++;
    if (!h.isActive) inactiveCount++;
  }

  console.log(`   Confirmed WITH ticketNumber:    ${confirmedHolders.length - missingTicket}`);
  console.log(`   Confirmed WITHOUT ticketNumber: ${missingTicket}`);
  console.log(`   Confirmed WITH qrToken:         ${confirmedHolders.length - missingToken}`);
  console.log(`   Confirmed WITHOUT qrToken:      ${missingToken}`);
  console.log(`   Confirmed with isActive=true:   ${confirmedHolders.length - inactiveCount}`);

  // 2. Uniqueness Check: Duplicate ticket numbers
  console.log("\n2. GLOBAL UNIQUENESS CHECKS:");
  const allHoldersInDb = await prisma.passHolder.findMany({
    select: { id: true, ticketNumber: true, qrToken: true },
  });

  const ticketCounts = new Map<string, string[]>();
  const tokenCounts = new Map<string, string[]>();

  for (const h of allHoldersInDb) {
    if (h.ticketNumber) {
      const list = ticketCounts.get(h.ticketNumber) || [];
      list.push(h.id);
      ticketCounts.set(h.ticketNumber, list);
    }
    if (h.qrToken) {
      const list = tokenCounts.get(h.qrToken) || [];
      list.push(h.id);
      tokenCounts.set(h.qrToken, list);
    }
  }

  const duplicateTickets = Array.from(ticketCounts.entries()).filter(([_, ids]) => ids.length > 1);
  const duplicateTokens = Array.from(tokenCounts.entries()).filter(([_, ids]) => ids.length > 1);

  console.log(`   Total Unique Tickets in DB: ${ticketCounts.size}`);
  console.log(`   Duplicate Ticket Numbers:   ${duplicateTickets.length}`);
  console.log(`   Total Unique Tokens in DB:  ${tokenCounts.size}`);
  console.log(`   Duplicate QR Tokens:        ${duplicateTokens.length}`);

  if (duplicateTickets.length > 0) {
    console.error("   FAILURE: Found duplicate ticket numbers:", duplicateTickets);
    throw new Error("Duplicate ticket numbers detected!");
  }
  if (duplicateTokens.length > 0) {
    console.error("   FAILURE: Found duplicate QR tokens:", duplicateTokens);
    throw new Error("Duplicate QR tokens detected!");
  }
  console.log("   ✓ ZERO duplicate tickets or QR tokens in database!");

  // 3. Pending/Failed Orders Check: Must NOT have tickets
  console.log("\n3. UNCONFIRMED / PENDING ORDERS PROTECTION CHECK:");
  const pendingHoldersWithTickets = await prisma.passHolder.findMany({
    where: {
      passPurchase: { status: { not: RegistrationStatus.CONFIRMED } },
      OR: [{ ticketNumber: { not: null } }, { qrToken: { not: null } }],
    },
    include: { passPurchase: true },
  });

  console.log(`   Unconfirmed Holders with Ticket/QR: ${pendingHoldersWithTickets.length}`);
  if (pendingHoldersWithTickets.length > 0) {
    console.error("   FAILURE: Unconfirmed holders were provisioned:", pendingHoldersWithTickets);
    throw new Error("Unconfirmed holders must NOT be provisioned!");
  }
  console.log("   ✓ CONFIRMED: Zero pending or unconfirmed holders have ticket/QR data!");

  // 4. Admin QR Delivery API summary check
  console.log("\n4. ADMIN QR DELIVERY API ELIGIBILITY CHECK:");
  const adminRes = await AdminService.getPassHolders(adminUser, { filter: "all", limit: 1 });
  console.log(`   Admin API Total Holders:     ${adminRes.summary.totalHolders}`);
  console.log(`   Admin API Confirmed Count:   ${adminRes.summary.confirmedCount}`);
  console.log(`   Admin API QR Ready Count:    ${adminRes.summary.qrReadyCount}`);
  console.log(`   Admin API Missing Email:     ${adminRes.summary.missingEmailCount}`);

  if (adminRes.summary.qrReadyCount !== 114) {
    throw new Error(`Expected qrReadyCount to be 114, got ${adminRes.summary.qrReadyCount}`);
  }
  if (adminRes.summary.confirmedCount !== 114) {
    throw new Error(`Expected confirmedCount to be 114, got ${adminRes.summary.confirmedCount}`);
  }
  console.log("   ✓ PERFECT: 100% of confirmed pass holders (114 of 114) are now QR Ready!");

  // 5. Inspect the 27 newly backfilled holders
  console.log("\n5. SAMPLE OF NEWLY PROVISIONED HOLDERS:");
  const recent27Holders = confirmedHolders.slice(87);
  console.log(`   Total Newly Provisioned Holders: ${recent27Holders.length}`);
  for (let i = 0; i < Math.min(5, recent27Holders.length); i++) {
    const h = recent27Holders[i];
    console.log(`   [#${i + 1}] Name: ${h.fullName} | Order: ${h.passPurchase.passNumber} | Ticket: ${h.ticketNumber} | QR: ${h.qrToken?.slice(0, 16)}...`);
  }

  console.log("\n======================================================================");
  console.log("ALL BACKFILL & INTEGRITY VERIFICATIONS PASSED WITH ZERO ERRORS!");
  console.log("======================================================================");
}

main()
  .catch((err) => {
    console.error("Verification failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
