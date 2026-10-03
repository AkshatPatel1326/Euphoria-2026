import http from "http";
import app from "../app";
import { prisma } from "../lib/prisma";
import { Role } from "../../generated/prisma/client";
import { AuthService } from "../modules/auth/auth.service";

async function main() {
  console.log("=== HTTP ROLE & PERMISSION AUTHORIZATION VERIFICATION ===");

  // 1. Start server on dynamic port
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}/api`;
  console.log(`Test server running on port ${port}`);

  try {
    // 2. Fetch test accounts
    const adminUser = await prisma.user.findFirst({
      where: { role: Role.ADMIN },
    });
    const operatorUser = await prisma.user.findFirst({
      where: { role: Role.ENTRY_OPERATOR },
    });
    if (!adminUser || !operatorUser) {
      throw new Error("Missing admin or operator in DB");
    }

    const adminToken = AuthService.generateToken({
      id: adminUser.id,
      email: adminUser.email,
      role: adminUser.role,
    });

    const operatorToken = AuthService.generateToken({
      id: operatorUser.id,
      email: operatorUser.email,
      role: operatorUser.role,
    });

    const participantToken = AuthService.generateToken({
      id: "part_123",
      email: "student@sageuniversity.in",
      role: Role.PARTICIPANT,
    });

    // Helper fetcher
    const apiCall = async (url: string, token?: string, method = "GET", body?: any) => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${baseUrl}${url}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => null);
      return { status: res.status, data };
    };

    // Test A: Admin can access /api/admin/overview
    console.log("\n1. Testing ADMIN access to /api/admin/overview:");
    const adminOverview = await apiCall("/admin/overview", adminToken);
    console.log(`   Status: ${adminOverview.status} (Expected: 200)`);
    if (adminOverview.status !== 200) throw new Error("Admin overview failed");
    console.log("   ✓ ADMIN successfully accessed Admin Portal overview");

    // Test B: ENTRY_OPERATOR blocked from /api/admin/overview
    console.log("\n2. Testing ENTRY_OPERATOR access to /api/admin/overview (Must be 403 Forbidden):");
    const opAdminOverview = await apiCall("/admin/overview", operatorToken);
    console.log(`   Status: ${opAdminOverview.status} (Expected: 403), Message: "${opAdminOverview.data?.message}"`);
    if (opAdminOverview.status !== 403) throw new Error("ENTRY_OPERATOR was not blocked from admin overview!");
    console.log("   ✓ ENTRY_OPERATOR strictly blocked from Admin overview");

    // Test C: ENTRY_OPERATOR blocked from /api/admin/pass-purchases
    console.log("\n3. Testing ENTRY_OPERATOR access to /api/admin/pass-purchases (Must be 403 Forbidden):");
    const opPasses = await apiCall("/admin/pass-purchases", operatorToken);
    console.log(`   Status: ${opPasses.status} (Expected: 403), Message: "${opPasses.data?.message}"`);
    if (opPasses.status !== 403) throw new Error("ENTRY_OPERATOR was not blocked from admin pass-purchases!");
    console.log("   ✓ ENTRY_OPERATOR strictly blocked from Admin pass orders");

    // Test D: ENTRY_OPERATOR blocked from /api/admin/registrations
    console.log("\n4. Testing ENTRY_OPERATOR access to /api/admin/registrations (Must be 403 Forbidden):");
    const opRegs = await apiCall("/admin/registrations", operatorToken);
    console.log(`   Status: ${opRegs.status} (Expected: 403), Message: "${opRegs.data?.message}"`);
    if (opRegs.status !== 403) throw new Error("ENTRY_OPERATOR was not blocked from registrations!");
    console.log("   ✓ ENTRY_OPERATOR strictly blocked from event registrations");

    // Test E: ENTRY_OPERATOR can access /api/scanner/config
    console.log("\n5. Testing ENTRY_OPERATOR access to /api/scanner/config:");
    const opScannerConfig = await apiCall("/scanner/config", operatorToken);
    console.log(`   Status: ${opScannerConfig.status} (Expected: 200)`);
    if (opScannerConfig.status !== 200) throw new Error("ENTRY_OPERATOR scanner config failed");
    console.log("   ✓ ENTRY_OPERATOR successfully accessed scanner config");

    // Test F: PARTICIPANT blocked from /api/scanner/config
    console.log("\n6. Testing PARTICIPANT access to /api/scanner/config (Must be 403 Forbidden):");
    const partScannerConfig = await apiCall("/scanner/config", participantToken);
    console.log(`   Status: ${partScannerConfig.status} (Expected: 403), Message: "${partScannerConfig.data?.message}"`);
    if (partScannerConfig.status !== 403) throw new Error("PARTICIPANT was not blocked from scanner config!");
    console.log("   ✓ PARTICIPANT strictly blocked from scanner portal");

    // Test G: ADMIN can also access /api/scanner/config
    console.log("\n7. Testing ADMIN access to /api/scanner/config:");
    const adminScannerConfig = await apiCall("/scanner/config", adminToken);
    console.log(`   Status: ${adminScannerConfig.status} (Expected: 200)`);
    if (adminScannerConfig.status !== 200) throw new Error("ADMIN scanner config failed");
    console.log("   ✓ ADMIN successfully accessed scanner config");

    // Test H: Unauthenticated request to /api/scanner/config (Must be 401 Unauthorized)
    console.log("\n8. Testing Unauthenticated access to /api/scanner/config (Must be 401):");
    const unauthScannerConfig = await apiCall("/scanner/config");
    console.log(`   Status: ${unauthScannerConfig.status} (Expected: 401)`);
    if (unauthScannerConfig.status !== 401) throw new Error("Unauthenticated request was not blocked!");
    console.log("   ✓ Unauthenticated request strictly blocked with 401");

    console.log("\n=== ALL HTTP SECURITY & ROLE TESTS PASSED PERFECTLY ===");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("HTTP role test failed:", err);
  process.exit(1);
});
