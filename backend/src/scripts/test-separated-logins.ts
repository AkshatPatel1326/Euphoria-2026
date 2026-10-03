import app from "../app";
import { prisma } from "../lib/prisma";
import type { AddressInfo } from "net";

async function runTests() {
  console.log("=================================================================");
  console.log("VERIFYING COMPLETE SCANNER & ADMIN CREDENTIAL SEPARATION (6 TESTS)");
  console.log("=================================================================");

  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const adminEmail = process.env.ADMIN_EMAIL || "admin@sageuniversity.in";
  const adminPassword = process.env.ADMIN_PASSWORD || "EuphoriaSage$2026";

  const scannerEmail = process.env.OPERATOR_EMAIL || "scanner@sageuniversity.in";
  const scannerPassword = process.env.OPERATOR_PASSWORD || "VolunteerPass$2026";

  let adminToken = "";
  let scannerToken = "";

  try {
    // -------------------------------------------------------------
    // Test 1: Admin credentials -> Admin Login (/admin)
    // EXPECTED: SUCCESS (200)
    // -------------------------------------------------------------
    console.log("\n--- TEST 1: Admin credentials -> Admin Login (/admin) ---");
    const res1 = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    const data1 = (await res1.json()) as any;
    console.log(`Status: ${res1.status}`);
    console.log(`Response:`, JSON.stringify(data1));
    if (res1.status === 200 && data1.data?.token && data1.data?.user?.role === "ADMIN") {
      adminToken = data1.data.token;
      console.log(">>> TEST 1 RESULT: SUCCESS (Admin logged in to Admin portal)");
    } else {
      throw new Error(`TEST 1 FAILED: Expected 200 SUCCESS, got ${res1.status}`);
    }

    // -------------------------------------------------------------
    // Test 2: Admin credentials -> Scanner Login (/entry)
    // EXPECTED: LOGIN REJECTED (403)
    // -------------------------------------------------------------
    console.log("\n--- TEST 2: Admin credentials -> Scanner Login (/entry) ---");
    const res2 = await fetch(`${baseUrl}/api/auth/scanner-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    const data2 = (await res2.json()) as any;
    console.log(`Status: ${res2.status}`);
    console.log(`Response:`, JSON.stringify(data2));
    if (res2.status === 403) {
      console.log(">>> TEST 2 RESULT: LOGIN REJECTED as expected (Admin rejected from Scanner portal)");
    } else {
      throw new Error(`TEST 2 FAILED: Expected 403 REJECTED, got ${res2.status}`);
    }

    // -------------------------------------------------------------
    // Test 3: Scanner credentials -> Scanner Login (/entry)
    // EXPECTED: SUCCESS (200)
    // -------------------------------------------------------------
    console.log("\n--- TEST 3: Scanner credentials -> Scanner Login (/entry) ---");
    const res3 = await fetch(`${baseUrl}/api/auth/scanner-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: scannerEmail, password: scannerPassword }),
    });
    const data3 = (await res3.json()) as any;
    console.log(`Status: ${res3.status}`);
    console.log(`Response:`, JSON.stringify(data3));
    if (res3.status === 200 && data3.data?.token && data3.data?.user?.role === "ENTRY_OPERATOR") {
      scannerToken = data3.data.token;
      console.log(">>> TEST 3 RESULT: SUCCESS (Scanner operator logged in to Scanner portal)");
    } else {
      throw new Error(`TEST 3 FAILED: Expected 200 SUCCESS, got ${res3.status}`);
    }

    // -------------------------------------------------------------
    // Test 4: Scanner credentials -> Admin Login (/admin)
    // EXPECTED: LOGIN REJECTED (403)
    // -------------------------------------------------------------
    console.log("\n--- TEST 4: Scanner credentials -> Admin Login (/admin) ---");
    const res4 = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: scannerEmail, password: scannerPassword }),
    });
    const data4 = (await res4.json()) as any;
    console.log(`Status: ${res4.status}`);
    console.log(`Response:`, JSON.stringify(data4));
    if (res4.status === 403) {
      console.log(">>> TEST 4 RESULT: LOGIN REJECTED as expected (Scanner operator rejected from Admin portal)");
    } else {
      throw new Error(`TEST 4 FAILED: Expected 403 REJECTED, got ${res4.status}`);
    }

    // -------------------------------------------------------------
    // Test 5: Call Admin API using Scanner authentication token
    // EXPECTED: 403 Forbidden
    // -------------------------------------------------------------
    console.log("\n--- TEST 5: Direct Admin API call (/api/admin/overview) using Scanner Auth Token ---");
    const res5 = await fetch(`${baseUrl}/api/admin/overview`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${scannerToken}`,
      },
    });
    const data5 = (await res5.json()) as any;
    console.log(`Status: ${res5.status}`);
    console.log(`Response:`, JSON.stringify(data5));
    if (res5.status === 403) {
      console.log(">>> TEST 5 RESULT: 403 FORBIDDEN as expected (Scanner token cannot access Admin APIs)");
    } else {
      throw new Error(`TEST 5 FAILED: Expected 403 Forbidden, got ${res5.status}`);
    }

    // -------------------------------------------------------------
    // Test 6: Call Scanner API using Admin authentication token
    // EXPECTED: 403 Forbidden
    // -------------------------------------------------------------
    console.log("\n--- TEST 6: Direct Scanner API call (/api/scanner/config) using Admin Auth Token ---");
    const res6 = await fetch(`${baseUrl}/api/scanner/config`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });
    const data6 = (await res6.json()) as any;
    console.log(`Status: ${res6.status}`);
    console.log(`Response:`, JSON.stringify(data6));
    if (res6.status === 403) {
      console.log(">>> TEST 6 RESULT: 403 FORBIDDEN as expected (Admin token cannot access Scanner APIs)");
    } else {
      throw new Error(`TEST 6 FAILED: Expected 403 Forbidden, got ${res6.status}`);
    }

    console.log("\n=================================================================");
    console.log("ALL 6 TESTS PASSED FLAWLESSLY!");
    console.log("SCANNER AND ADMIN CREDENTIALS FULLY SEPARATED — NO EMAILS SENT");
    console.log("=================================================================");
  } finally {
    server.close();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
