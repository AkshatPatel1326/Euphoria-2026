import "dotenv/config";
import { prisma } from "../lib/prisma";
import { Role } from "../../generated/prisma/client";
import bcrypt from "bcryptjs";

/**
 * Utility script to configure or change the Volunteer Entry Operator account.
 *
 * Usage:
 *   1. From .env variables (ENTRY_OPERATOR_EMAIL, ENTRY_OPERATOR_PASSWORD, ENTRY_OPERATOR_NAME):
 *      npx tsx src/scripts/set-operator-credentials.ts
 *
 *   2. Or via command-line arguments:
 *      npx tsx src/scripts/set-operator-credentials.ts <email> <password> [name]
 */
async function main() {
  console.log("=== CONFIGURE VOLUNTEER ENTRY OPERATOR CREDENTIALS ===");

  const args = process.argv.slice(2);
  const email = (args[0] || process.env.ENTRY_OPERATOR_EMAIL || "scanner@sageuniversity.in").trim().toLowerCase();
  const password = args[1] || process.env.ENTRY_OPERATOR_PASSWORD || "VolunteerPass$2026";
  const name = (args[2] || process.env.ENTRY_OPERATOR_NAME || "Euphoria Gate Volunteer").trim();

  if (!email || !email.includes("@")) {
    throw new Error("Invalid operator email provided.");
  }
  if (!password || password.length < 8) {
    throw new Error("Operator password must be at least 8 characters long.");
  }

  // 1. Remove previous test accounts to prevent stale credentials
  const deletedOld = await prisma.user.deleteMany({
    where: {
      email: { in: ["operator_gate1@euphoria.test", "operator_gate2@euphoria.test"] },
    },
  });
  if (deletedOld.count > 0) {
    console.log(`✓ Purged ${deletedOld.count} legacy test operator account(s).`);
  }

  // 2. Hash new operator password securely
  const passwordHash = await bcrypt.hash(password, 10);

  // 3. Upsert configured ENTRY_OPERATOR account
  const operator = await prisma.user.upsert({
    where: { email },
    update: {
      role: Role.ENTRY_OPERATOR,
      name,
      passwordHash,
      isEmailVerified: true,
    },
    create: {
      email,
      name,
      passwordHash,
      role: Role.ENTRY_OPERATOR,
      isEmailVerified: true,
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  console.log("\n✓ Volunteer Entry Operator Account Configured Successfully:");
  console.log(`  - ID: ${operator.id}`);
  console.log(`  - Name: ${operator.name}`);
  console.log(`  - Email: ${operator.email}`);
  console.log(`  - Role: ${operator.role}`);
  console.log(`  - Status: Active & Email Verified`);
  console.log(`  - Updated At: ${operator.updatedAt.toISOString()}`);
  console.log("\nRole Restrictions Enforced:");
  console.log("  ✓ Permitted: /entry (QR Scan, Ticket Number Validation, Entry Recording)");
  console.log("  ✗ Denied (403): /admin (Overview, Pricing, Registrations, Pass Orders, Entry Records)");
}

main()
  .catch((err) => {
    console.error("Configuration failed:", err.message || err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
