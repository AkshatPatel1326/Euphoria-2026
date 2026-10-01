import { prisma } from "../lib/prisma";

export async function seedPowerLiftingOptions() {
  console.log("Seeding Power Lifting (sport-13) discipline options...");

  const powerLifting = await prisma.event.findFirst({
    where: {
      OR: [{ id: "sport-13" }, { name: { equals: "Power Lifting", mode: "insensitive" } }],
    },
  });

  if (!powerLifting) {
    console.error("Power Lifting event (sport-13) not found in database.");
    return;
  }

  // Ensure allowMultipleOptions is true for Power Lifting
  await prisma.event.update({
    where: { id: powerLifting.id },
    data: { allowMultipleOptions: true },
  });

  const disciplines = [
    { name: "Bench Press", price: 300, isActive: true, displayOrder: 1 },
    { name: "Squat", price: 300, isActive: true, displayOrder: 2 },
    { name: "Deadlift", price: 300, isActive: true, displayOrder: 3 },
  ];

  for (const disc of disciplines) {
    const existing = await prisma.eventOption.findFirst({
      where: {
        eventId: powerLifting.id,
        name: { equals: disc.name, mode: "insensitive" },
      },
    });

    if (existing) {
      await prisma.eventOption.update({
        where: { id: existing.id },
        data: {
          price: disc.price,
          isActive: disc.isActive,
          displayOrder: disc.displayOrder,
        },
      });
      console.log(`Updated discipline: ${disc.name} (${existing.id}) -> ₹${disc.price}`);
    } else {
      const created = await prisma.eventOption.create({
        data: {
          eventId: powerLifting.id,
          name: disc.name,
          price: disc.price,
          isActive: disc.isActive,
          displayOrder: disc.displayOrder,
        },
      });
      console.log(`Created discipline: ${disc.name} (${created.id}) -> ₹${disc.price}`);
    }
  }

  console.log("✓ Power Lifting discipline options seeded successfully!");
}

if (process.argv[1]?.includes("seed-power-lifting-options")) {
  seedPowerLiftingOptions()
    .catch((err) => {
      console.error("Error seeding power lifting options:", err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
