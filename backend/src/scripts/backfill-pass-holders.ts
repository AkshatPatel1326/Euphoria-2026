import crypto from "crypto";
import { prisma } from "../lib/prisma";

// Unambiguous base-32 character set (excludes 0, O, 1, I)
const TICKET_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateTicketNumber(): string {
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += TICKET_CHARS[bytes[i] % TICKET_CHARS.length];
  }
  return `EUPH-26-TKT-${code}`;
}

function generateQrToken(): string {
  // 32 cryptographically secure random bytes = 64 hex characters (zero PII)
  return crypto.randomBytes(32).toString("hex");
}

export async function runBackfill() {
  console.log("=== FESTIVAL PASS QR BACKFILL (STEP 3) ===");
  console.log("EMAIL SERVICES STATUS: STRICTLY DISABLED / NOT IMPORTED");

  // 1. Fetch all PassHolder records belonging to CONFIRMED PassPurchases
  const confirmedHolders = await prisma.passHolder.findMany({
    where: {
      passPurchase: {
        status: "CONFIRMED",
      },
    },
    include: {
      passPurchase: {
        select: {
          id: true,
          passNumber: true,
          status: true,
          quantity: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log(`Total confirmed PassHolders found: ${confirmedHolders.length}`);

  // Fetch existing assigned ticket numbers and qr tokens to ensure global uniqueness
  const existingTickets = new Set<string>();
  const existingTokens = new Set<string>();

  const allDbHolders = await prisma.passHolder.findMany({
    select: {
      ticketNumber: true,
      qrToken: true,
    },
  });

  for (const h of allDbHolders) {
    if (h.ticketNumber) existingTickets.add(h.ticketNumber);
    if (h.qrToken) existingTokens.add(h.qrToken);
  }

  const generatedBatchTickets = new Set<string>();
  const generatedBatchTokens = new Set<string>();

  let updatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  const updatesToApply: Array<{
    id: string;
    ticketNumber: string;
    qrToken: string;
    isActive: boolean;
    holderName: string;
    email: string;
    passNumber: string;
    holderIndex: number;
  }> = [];

  for (const holder of confirmedHolders) {
    const needsTicket = !holder.ticketNumber;
    const needsToken = !holder.qrToken;
    const needsActive = !holder.isActive;

    if (!needsTicket && !needsToken && !needsActive) {
      skippedCount++;
      continue;
    }

    let ticketNumber = holder.ticketNumber;
    if (!ticketNumber) {
      let candidate = generateTicketNumber();
      while (existingTickets.has(candidate) || generatedBatchTickets.has(candidate)) {
        candidate = generateTicketNumber();
      }
      ticketNumber = candidate;
      generatedBatchTickets.add(candidate);
    }

    let qrToken = holder.qrToken;
    if (!qrToken) {
      let candidate = generateQrToken();
      while (existingTokens.has(candidate) || generatedBatchTokens.has(candidate)) {
        candidate = generateQrToken();
      }
      qrToken = candidate;
      generatedBatchTokens.add(candidate);
    }

    updatesToApply.push({
      id: holder.id,
      ticketNumber,
      qrToken,
      isActive: true,
      holderName: holder.fullName,
      email: holder.email,
      passNumber: holder.passPurchase.passNumber,
      holderIndex: holder.holderIndex,
    });
  }

  console.log(`Holders requiring updates: ${updatesToApply.length}`);
  console.log(`Holders already populated / skipped: ${skippedCount}`);

  if (updatesToApply.length === 0) {
    console.log("No records need updating. Backfill is already complete.");
    return;
  }

  // Preview first 3 updates
  console.log("\nSample preview of updates to be committed:");
  updatesToApply.slice(0, 3).forEach((u, i) => {
    console.log(`[Preview ${i + 1}] ID: ${u.id}`);
    console.log(`  Order: ${u.passNumber} (Holder #${u.holderIndex})`);
    console.log(`  Name: ${u.holderName}`);
    console.log(`  Email: ${u.email}`);
    console.log(`  Assigned Ticket Number: ${u.ticketNumber}`);
    console.log(`  Assigned QR Token: ${u.qrToken.substring(0, 16)}... (length: ${u.qrToken.length})`);
    console.log(`  Is Active: ${u.isActive}`);
  });

  // Execute updates sequentially inside individual safe updates
  console.log("\nExecuting updates...");
  for (const update of updatesToApply) {
    try {
      await prisma.passHolder.update({
        where: { id: update.id },
        data: {
          ticketNumber: update.ticketNumber,
          qrToken: update.qrToken,
          isActive: update.isActive,
        },
      });
      updatedCount++;
    } catch (err) {
      console.error(`Failed to update holder ${update.id}:`, err);
      failedCount++;
    }
  }

  console.log(`\nBackfill execution complete! Updated: ${updatedCount}, Failed: ${failedCount}`);
}

async function verify() {
  console.log("\n=== POST-BACKFILL VERIFICATION ===");

  const confirmedHolders = await prisma.passHolder.findMany({
    where: {
      passPurchase: {
        status: "CONFIRMED",
      },
    },
    include: {
      passPurchase: {
        select: {
          passNumber: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const totalConfirmed = confirmedHolders.length;
  const withTicket = confirmedHolders.filter((h) => !!h.ticketNumber && h.ticketNumber.trim() !== "");
  const withQrToken = confirmedHolders.filter((h) => !!h.qrToken && h.qrToken.trim() !== "");
  const withActive = confirmedHolders.filter((h) => h.isActive === true);
  const missingEmail = confirmedHolders.filter((h) => !h.email || h.email.trim() === "");

  // Uniqueness check
  const ticketSet = new Set<string>();
  const duplicateTickets: string[] = [];
  for (const h of withTicket) {
    if (ticketSet.has(h.ticketNumber!)) {
      duplicateTickets.push(h.ticketNumber!);
    }
    ticketSet.add(h.ticketNumber!);
  }

  const tokenSet = new Set<string>();
  const duplicateTokens: string[] = [];
  for (const h of withQrToken) {
    if (tokenSet.has(h.qrToken!)) {
      duplicateTokens.push(h.qrToken!);
    }
    tokenSet.add(h.qrToken!);
  }

  const missingValues = confirmedHolders.filter((h) => !h.ticketNumber || !h.qrToken || h.isActive !== true);

  // Unconfirmed check (must remain untouched)
  const unconfirmedHolders = await prisma.passHolder.findMany({
    where: {
      passPurchase: {
        status: { not: "CONFIRMED" },
      },
    },
  });
  const unconfirmedWithTicket = unconfirmedHolders.filter((h) => !!h.ticketNumber);

  console.log("Verification Summary:");
  console.log(`- Number of confirmed PassHolders: ${totalConfirmed}`);
  console.log(`- Number with ticketNumber: ${withTicket.length}`);
  console.log(`- Number with qrToken: ${withQrToken.length}`);
  console.log(`- Number with isActive=true: ${withActive.length}`);
  console.log(`- Duplicate ticketNumbers: ${duplicateTickets.length}`);
  console.log(`- Duplicate qrTokens: ${duplicateTokens.length}`);
  console.log(`- Missing values (ticket, token, or active): ${missingValues.length}`);
  console.log(`- Number of holders with missing email addresses: ${missingEmail.length}`);
  console.log(`- Unconfirmed holders untouched: ${unconfirmedHolders.length} total, ${unconfirmedWithTicket.length} modified`);

  if (
    withTicket.length === totalConfirmed &&
    withQrToken.length === totalConfirmed &&
    withActive.length === totalConfirmed &&
    duplicateTickets.length === 0 &&
    duplicateTokens.length === 0 &&
    missingValues.length === 0 &&
    unconfirmedWithTicket.length === 0
  ) {
    console.log("\nALL VERIFICATION CHECKS PASSED!");
  } else {
    console.warn("\nWARNING: Some verification checks failed!");
  }
}

async function main() {
  await runBackfill();
  await verify();
}

main()
  .catch((e) => {
    console.error("Backfill error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
