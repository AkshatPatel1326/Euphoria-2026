import { prisma } from "../lib/prisma";
import { AdminService } from "../modules/admin/admin.service";
import { Role } from "../../generated/prisma/client";

async function reconcile() {
  console.log("=======================================================================");
  console.log("READ-ONLY FESTIVAL PASS DATA RECONCILIATION");
  console.log("=======================================================================\n");

  const adminCtx = {
    id: "admin-reconciliation-runner",
    email: "admin@sageuniversity.in",
    role: Role.ADMIN,
  };

  // 1. Fetch all records via Admin Service (as seen by Admin Portal / Export)
  const adminExportOrders = await AdminService.getPassPurchasesForExport(adminCtx, {});

  // 2. Fetch paginated records page by page to verify the exact pagination mechanism of /api/admin/passes
  const pageSize = 20;
  let adminPaginatedOrders: any[] = [];
  let page = 1;
  while (true) {
    const res = await AdminService.getPassPurchases(adminCtx, { page, limit: pageSize });
    adminPaginatedOrders.push(...res.items);
    if (page >= res.pagination.totalPages) break;
    page++;
  }

  // 3. Fetch all raw records directly from PostgreSQL / Prisma (Supabase PassPurchase table)
  const dbPassPurchases = await prisma.passPurchase.findMany({
    include: {
      pass: true,
      payment: true,
      holders: { orderBy: { holderIndex: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  // Also fetch by default primary key ordering (which Supabase Studio defaults to if un-sorted)
  const dbPassPurchasesById = await prisma.passPurchase.findMany({
    include: {
      pass: true,
      payment: true,
      holders: { orderBy: { holderIndex: "asc" } },
    },
    orderBy: { id: "asc" },
  });

  console.log("--- 1. RECORD COUNTS ---");
  console.log(`- Total Admin Export Orders:              ${adminExportOrders.length}`);
  console.log(`- Total Admin Paginated Orders:           ${adminPaginatedOrders.length}`);
  console.log(`- Total Database PassPurchase Records:    ${dbPassPurchases.length}`);

  // 4. Check for duplicate IDs
  const adminIdCounts = new Map<string, number>();
  for (const o of adminExportOrders) {
    adminIdCounts.set(o.id, (adminIdCounts.get(o.id) || 0) + 1);
  }
  const duplicateAdminIds = Array.from(adminIdCounts.entries()).filter(([_, count]) => count > 1);

  const dbIdCounts = new Map<string, number>();
  for (const o of dbPassPurchases) {
    dbIdCounts.set(o.id, (dbIdCounts.get(o.id) || 0) + 1);
  }
  const duplicateDbIds = Array.from(dbIdCounts.entries()).filter(([_, count]) => count > 1);

  console.log(`- Duplicate IDs in Admin data:            ${duplicateAdminIds.length}`);
  console.log(`- Duplicate IDs in Database data:         ${duplicateDbIds.length}`);

  // 5. Compare IDs present in Admin vs Database
  const adminIdSet = new Set(adminExportOrders.map((o) => o.id));
  const dbIdSet = new Set(dbPassPurchases.map((o) => o.id));

  const missingInDb = adminExportOrders.filter((o) => !dbIdSet.has(o.id)).map((o) => ({ id: o.id, passNumber: o.passNumber }));
  const missingInAdmin = dbPassPurchases.filter((o) => !adminIdSet.has(o.id)).map((o) => ({ id: o.id, passNumber: o.passNumber }));

  console.log(`- IDs present in Admin but missing in DB: ${missingInDb.length}`);
  console.log(`- IDs present in DB but missing in Admin: ${missingInAdmin.length}`);

  // 6. 1-to-1 Field Comparison for every order by ID
  const dbMap = new Map(dbPassPurchases.map((p) => [p.id, p]));

  const statusMismatches: any[] = [];
  const amountMismatches: any[] = [];
  const paymentStatusMismatches: any[] = [];
  const holderCountMismatches: any[] = [];
  const otherMismatches: any[] = [];

  for (const adminOrder of adminExportOrders) {
    const dbRecord = dbMap.get(adminOrder.id);
    if (!dbRecord) continue;

    // Compare Order Status
    if (adminOrder.status !== dbRecord.status) {
      statusMismatches.push({
        id: adminOrder.id,
        passNumber: adminOrder.passNumber,
        adminStatus: adminOrder.status,
        dbStatus: dbRecord.status,
      });
    }

    // Compare Total Amount
    const adminAmount = (adminOrder as any).totalAmount ?? (adminOrder as any).amount ?? adminOrder.payment?.amount;
    const dbAmount = (dbRecord as any).totalAmount ?? (dbRecord as any).amount ?? dbRecord.payment?.amount;
    if (adminAmount !== dbAmount) {
      amountMismatches.push({
        id: adminOrder.id,
        passNumber: adminOrder.passNumber,
        adminAmount,
        dbAmount,
      });
    }

    // Compare Payment Status
    const adminPayStatus = adminOrder.payment?.status ?? "NO_PAYMENT";
    const dbPayStatus = dbRecord.payment?.status ?? "NO_PAYMENT";
    if (adminPayStatus !== dbPayStatus) {
      paymentStatusMismatches.push({
        id: adminOrder.id,
        passNumber: adminOrder.passNumber,
        adminPayStatus,
        dbPayStatus,
      });
    }

    // Compare Holder Count
    const adminHoldersCount = adminOrder.holders?.length ?? 0;
    const dbHoldersCount = dbRecord.holders?.length ?? 0;
    if (adminHoldersCount !== dbHoldersCount) {
      holderCountMismatches.push({
        id: adminOrder.id,
        passNumber: adminOrder.passNumber,
        adminHolders: adminHoldersCount,
        dbHolders: dbHoldersCount,
      });
    }

    // Compare Pass Number & Contact Info
    if (
      adminOrder.passNumber !== dbRecord.passNumber ||
      adminOrder.email !== dbRecord.email ||
      adminOrder.fullName !== dbRecord.fullName ||
      adminOrder.quantity !== dbRecord.quantity
    ) {
      otherMismatches.push({
        id: adminOrder.id,
        adminOrder,
        dbRecord,
      });
    }
  }

  console.log("\n--- 2. DETAILED FIELD MISMATCH AUDIT ---");
  console.log(`- Status mismatches:                     ${statusMismatches.length}`);
  console.log(`- Amount mismatches:                     ${amountMismatches.length}`);
  console.log(`- Payment-status mismatches:             ${paymentStatusMismatches.length}`);
  console.log(`- Holder count mismatches:               ${holderCountMismatches.length}`);
  console.log(`- Other meaningful data mismatches:      ${otherMismatches.length}`);

  // 7. Visual / Sorting Discrepancy Investigation
  console.log("\n--- 3. VISUAL / SORTING DISCREPANCY ANALYSIS ---");
  console.log("\nTop 5 orders in Admin Portal (sorted by createdAt DESC):");
  for (let i = 0; i < Math.min(5, adminPaginatedOrders.length); i++) {
    const o = adminPaginatedOrders[i];
    console.log(`  [${i + 1}] ID: ${o.id.padEnd(26)} | Pass#: ${o.passNumber.padEnd(24)} | Status: ${o.status.padEnd(9)} | Name: ${o.fullName.padEnd(20)} | Created: ${new Date(o.createdAt).toISOString()}`);
  }

  console.log("\nTop 5 orders in Supabase Table View if sorted by id ASC (default primary key order):");
  for (let i = 0; i < Math.min(5, dbPassPurchasesById.length); i++) {
    const o = dbPassPurchasesById[i];
    console.log(`  [${i + 1}] ID: ${o.id.padEnd(26)} | Pass#: ${o.passNumber.padEnd(24)} | Status: ${o.status.padEnd(9)} | Name: ${o.fullName.padEnd(20)} | Created: ${new Date(o.createdAt).toISOString()}`);
  }

  console.log("\nTop 5 orders in Supabase Table View if sorted by created_at ASC (insertion/oldest-first order):");
  const dbPassPurchasesByCreatedAsc = [...dbPassPurchases].reverse();
  for (let i = 0; i < Math.min(5, dbPassPurchasesByCreatedAsc.length); i++) {
    const o = dbPassPurchasesByCreatedAsc[i];
    console.log(`  [${i + 1}] ID: ${o.id.padEnd(26)} | Pass#: ${o.passNumber.padEnd(24)} | Status: ${o.status.padEnd(9)} | Name: ${o.fullName.padEnd(20)} | Created: ${new Date(o.createdAt).toISOString()}`);
  }

  console.log("\n--- 4. STATUS BREAKDOWN COMPARISON ---");
  const adminStatusBreakdown: Record<string, number> = {};
  for (const o of adminExportOrders) {
    adminStatusBreakdown[o.status] = (adminStatusBreakdown[o.status] || 0) + 1;
  }
  const dbStatusBreakdown: Record<string, number> = {};
  for (const o of dbPassPurchases) {
    dbStatusBreakdown[o.status] = (dbStatusBreakdown[o.status] || 0) + 1;
  }
  console.log("Admin Status Breakdown:", adminStatusBreakdown);
  console.log("DB Status Breakdown:   ", dbStatusBreakdown);

  console.log("\n=======================================================================");
  console.log("RECONCILIATION COMPLETE — NO DATA MODIFIED");
  console.log("=======================================================================");
}

reconcile()
  .catch((err) => {
    console.error("Reconciliation error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
