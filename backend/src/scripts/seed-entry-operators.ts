import "dotenv/config";
import { prisma } from "../lib/prisma";
import { Role } from "../../generated/prisma/client";
import bcrypt from "bcryptjs";

async function main() {
  console.log("Syncing volunteer ENTRY_OPERATOR account from .env configuration...");
  const email = (process.env.ENTRY_OPERATOR_EMAIL || "scanner@sageuniversity.in").trim().toLowerCase();
  const password = process.env.ENTRY_OPERATOR_PASSWORD || "VolunteerPass$2026";
  const name = (process.env.ENTRY_OPERATOR_NAME || "Euphoria Gate Volunteer").trim();

  const passwordHash = await bcrypt.hash(password, 10);

  const op = await prisma.user.upsert({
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
    },
  });

  console.log("✓ Synchronized ENTRY_OPERATOR:", op.email, `(${op.role})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

