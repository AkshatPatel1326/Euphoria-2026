/**
 * Self-contained mock-based test suite for EUPHORIA Festival Pass Scanner Security Fix.
 *
 * SAFETY GUARANTEES:
 * - Does NOT connect to the remote production Supabase database.
 * - Does NOT perform any database writes or queries against production.
 * - Does NOT use real attendee QR codes or personal data.
 * - Uses synthetic in-memory fixtures and spied Prisma operations.
 *
 * COVERS ALL REQUIREMENTS:
 * 1. Before October 29: scan rejected (Oct 15, Oct 24: INVALID_DAY; Oct 28: DAY_DISABLED).
 * 2. October 29: first scan accepted, duplicate rejected (ALREADY_USED).
 * 3. October 30: same QR accepted once again, duplicate rejected (ALREADY_USED).
 * 4. After October 30: scan rejected (Oct 31: INVALID_DAY).
 * 5. Client-supplied day override cannot bypass date validation.
 * 6. Both scanner endpoints (Volunteer & Admin) enforce the same authoritative rules.
 * 7. Concurrent duplicate scans allow only one successful entry (P2002 atomic resolution).
 */

import * as fs from "fs";
import * as path from "path";
import { PassEntryService } from "../modules/passes/pass-entry.service";
import {
  setTestDateOverridesEnabled,
  areTestDateOverridesEnabled,
  resetFestivalDayRuntimeState,
  getKolkataDateString,
  getFestivalDaysConfig,
  setDay1Active,
} from "../config/festivalDays";
import { scanPassEntryHandler as volunteerScanHandler } from "../modules/scanner/scanner.controller";
import { scanPassEntryHandler as adminScanHandler } from "../modules/admin/admin.controller";
import { prisma } from "../lib/prisma";
import { Role, RegistrationStatus } from "../../generated/prisma/client";

// ============================================================================
// Synthetic Fixtures & In-Memory Store (Zero Production Database Access)
// ============================================================================

interface SyntheticHolder {
  id: string;
  fullName: string;
  ticketNumber: string;
  qrToken: string;
  holderIndex: number;
  isActive: boolean;
  passPurchase: {
    id: string;
    passNumber: string;
    status: RegistrationStatus;
  };
}

interface SyntheticPassEntry {
  id: string;
  passHolderId: string;
  day: number;
  gate: string;
  scannerId: string;
  scannedBy: string;
  enteredAt: Date;
}

const MOCK_HOLDER_A: SyntheticHolder = {
  id: "mock-holder-001",
  fullName: "Aarav Sharma (Mock Attendee)",
  ticketNumber: "TKT-TEST-99001",
  qrToken: "MOCK_QR_TOKEN_ALPHA_SECURE_99001",
  holderIndex: 1,
  isActive: true,
  passPurchase: {
    id: "mock-purchase-001",
    passNumber: "EUPH-PASS-TEST-001",
    status: RegistrationStatus.CONFIRMED,
  },
};

const MOCK_HOLDER_B: SyntheticHolder = {
  id: "mock-holder-002",
  fullName: "Diya Verma (Mock Attendee)",
  ticketNumber: "TKT-TEST-99002",
  qrToken: "MOCK_QR_TOKEN_BETA_SECURE_99002",
  holderIndex: 1,
  isActive: true,
  passPurchase: {
    id: "mock-purchase-002",
    passNumber: "EUPH-PASS-TEST-002",
    status: RegistrationStatus.CONFIRMED,
  },
};

const syntheticHolders: SyntheticHolder[] = [MOCK_HOLDER_A, MOCK_HOLDER_B];
let syntheticEntries: SyntheticPassEntry[] = [];
let entryIdCounter = 1;

// Install in-memory Prisma intercepts
function setupInDiskMock() {
  (prisma as any).passHolder = {
    findFirst: async (args: any) => {
      const orConditions = args?.where?.OR || [];
      for (const cond of orConditions) {
        if (cond.qrToken) {
          const match = syntheticHolders.find((h) => h.qrToken === cond.qrToken);
          if (match) return match;
        }
        if (cond.ticketNumber) {
          const q = (cond.ticketNumber.equals || cond.ticketNumber).toUpperCase();
          const match = syntheticHolders.find((h) => h.ticketNumber.toUpperCase() === q);
          if (match) return match;
        }
      }
      return null;
    },
  };

  (prisma as any).passEntry = {
    count: async (args: any) => {
      const targetDay = args?.where?.day;
      return syntheticEntries.filter((e) => e.day === targetDay).length;
    },
    findUnique: async (args: any) => {
      const { passHolderId, day } = args?.where?.passHolderId_day || {};
      const found = syntheticEntries.find((e) => e.passHolderId === passHolderId && e.day === day);
      return found || null;
    },
    create: async (args: any) => {
      const { passHolderId, day, gate, scannerId, scannedBy, enteredAt } = args.data;
      const existing = syntheticEntries.find((e) => e.passHolderId === passHolderId && e.day === day);
      if (existing) {
        const error: any = new Error("Unique constraint failed on the fields: (`passHolderId`,`day`)");
        error.code = "P2002";
        throw error;
      }
      const newEntry: SyntheticPassEntry = {
        id: `mock-entry-${entryIdCounter++}`,
        passHolderId,
        day,
        gate,
        scannerId,
        scannedBy,
        enteredAt: enteredAt || new Date(),
      };
      syntheticEntries.push(newEntry);
      return newEntry;
    },
  };

  (prisma as any).$transaction = async (callback: any) => {
    const tx = {
      passEntry: {
        findUnique: async (args: any) => {
          const { passHolderId, day } = args?.where?.passHolderId_day || {};
          const found = syntheticEntries.find((e) => e.passHolderId === passHolderId && e.day === day);
          return found || null;
        },
        create: async (args: any) => {
          const { passHolderId, day, gate, scannerId, scannedBy, enteredAt } = args.data;
          const existing = syntheticEntries.find((e) => e.passHolderId === passHolderId && e.day === day);
          if (existing) {
            const error: any = new Error("Unique constraint failed on the fields: (`passHolderId`,`day`)");
            error.code = "P2002";
            throw error;
          }
          const newEntry: SyntheticPassEntry = {
            id: `mock-entry-${entryIdCounter++}`,
            passHolderId,
            day,
            gate,
            scannerId,
            scannedBy,
            enteredAt: enteredAt || new Date(),
          };
          syntheticEntries.push(newEntry);
          return newEntry;
        },
      },
    };
    return callback(tx);
  };
}

function resetMockEntries() {
  syntheticEntries = [];
  entryIdCounter = 1;
}

// Helper to create mock Express requests/responses
function createMockReqRes(body: any, user: any, scannerId?: string) {
  const req: any = {
    body,
    user,
    scannerId,
  };
  let responseData: any = null;
  let statusCode: number = 200;

  const res: any = {
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (data: any) => {
      responseData = data;
      return res;
    },
  };

  const next = (err?: any) => {
    if (err) {
      statusCode = err.statusCode || 500;
      responseData = { status: "error", message: err.message };
    }
  };

  return {
    req,
    res,
    next,
    getResponse: () => ({ statusCode, data: responseData }),
  };
}

// ============================================================================
// Test Suite Runner
// ============================================================================

async function runTests() {
  console.log("================================================================================");
  console.log("EUPHORIA 2026: SCANNER SECURITY FIX TEST SUITE");
  console.log("Testing Server-Side Authoritative Date Validation & Vulnerability Mitigation");
  console.log("================================================================================\n");

  setupInDiskMock();
  resetMockEntries();
  resetFestivalDayRuntimeState();

  const mockVolunteer = {
    id: "VOLUNTEER-GATE-1",
    email: "volunteer1@sageuniversity.edu.in",
    name: "Volunteer Gate 1",
    role: Role.ENTRY_OPERATOR,
  };

  const mockAdmin = {
    id: "ADMIN-OP-1",
    email: "admin@sageuniversity.edu.in",
    name: "Admin Supervisor",
    role: Role.ADMIN,
  };

  let passedTests = 0;
  let failedTests = 0;

  function assert(condition: boolean, testName: string, details?: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passedTests++;
    } else {
      console.error(`  ✗ FAIL: ${testName}${details ? ` — ${details}` : ""}`);
      failedTests++;
    }
  }

  // --------------------------------------------------------------------------
  // TEST 1: Before October 29 (e.g. October 15, October 24, October 28)
  // --------------------------------------------------------------------------
  console.log("--------------------------------------------------------------------------------");
  console.log("TEST 1: DATES BEFORE OCTOBER 29 (Scan must be rejected)");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(true);

    // 1a. Off-festival date (e.g. October 15, 2026)
    const resOct15 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-15T10:00:00+05:30"),
      scannerUser: mockVolunteer,
    });
    assert(
      resOct15.status === "INVALID_DAY" && resOct15.entryAllowed === false,
      "Off-date scan on October 15 rejected with INVALID_DAY",
      `Got status: ${resOct15.status}, allowed: ${resOct15.entryAllowed}`
    );

    // 1b. Current date (e.g. October 24, 2026)
    const resOct24 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-24T10:00:00+05:30"),
      scannerUser: mockVolunteer,
    });
    assert(
      resOct24.status === "INVALID_DAY" && resOct24.entryAllowed === false,
      "Pre-festival scan on October 24 rejected with INVALID_DAY",
      `Got status: ${resOct24.status}, allowed: ${resOct24.entryAllowed}`
    );

    // 1c. October 28, 2026 (Day 1 is configured inactive for pass entry)
    setDay1Active(false);
    const resOct28 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-28T10:00:00+05:30"),
      scannerUser: mockVolunteer,
    });
    assert(
      resOct28.status === "DAY_DISABLED" && resOct28.entryAllowed === false,
      "October 28 scan rejected with DAY_DISABLED (Pass entry disabled for Day 1)",
      `Got status: ${resOct28.status}, allowed: ${resOct28.entryAllowed}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 2: October 29, 2026 (Day 2 - First Active Festival Date)
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 2: OCTOBER 29, 2026 (First Scan Valid, Duplicate Scan Rejected)");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(true);
    resetMockEntries();

    // 2a. First scan on October 29 -> Accepted
    const resDay2_First = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-29T10:00:00+05:30"),
      gate: "Gate 1 (Main Entrance)",
      scannerUser: mockVolunteer,
    });
    assert(
      resDay2_First.status === "VALID" &&
        resDay2_First.entryAllowed === true &&
        resDay2_First.day === 2 &&
        resDay2_First.entry?.gate === "Gate 1 (Main Entrance)",
      "First scan on October 29 accepted with status VALID",
      `Got status: ${resDay2_First.status}, allowed: ${resDay2_First.entryAllowed}`
    );

    // 2b. Second scan on October 29 with SAME QR -> Rejected as duplicate
    const resDay2_Duplicate = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-29T11:30:00+05:30"),
      gate: "Gate 2 (North)",
      scannerUser: mockVolunteer,
    });
    assert(
      resDay2_Duplicate.status === "ALREADY_USED" &&
        resDay2_Duplicate.entryAllowed === false &&
        resDay2_Duplicate.day === 2 &&
        resDay2_Duplicate.previousEntry !== undefined,
      "Duplicate scan on October 29 rejected with ALREADY_USED",
      `Got status: ${resDay2_Duplicate.status}, allowed: ${resDay2_Duplicate.entryAllowed}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 3: October 30, 2026 (Day 3 - Same Permanent QR Valid Again)
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 3: OCTOBER 30, 2026 (Same QR Accepted Once Again, Duplicate Rejected)");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(true);

    // 3a. First scan on October 30 with SAME QR from Day 2 -> Accepted
    const resDay3_First = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-30T10:15:00+05:30"),
      gate: "Gate 1 (Main Entrance)",
      scannerUser: mockVolunteer,
    });
    assert(
      resDay3_First.status === "VALID" &&
        resDay3_First.entryAllowed === true &&
        resDay3_First.day === 3,
      "Same permanent QR accepted once again on October 30 (Day 3)",
      `Got status: ${resDay3_First.status}, allowed: ${resDay3_First.entryAllowed}`
    );

    // 3b. Duplicate scan on October 30 -> Rejected
    const resDay3_Duplicate = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-30T14:00:00+05:30"),
      gate: "Gate 3 (VIP / Staff)",
      scannerUser: mockVolunteer,
    });
    assert(
      resDay3_Duplicate.status === "ALREADY_USED" &&
        resDay3_Duplicate.entryAllowed === false &&
        resDay3_Duplicate.day === 3,
      "Duplicate scan on October 30 rejected with ALREADY_USED",
      `Got status: ${resDay3_Duplicate.status}, allowed: ${resDay3_Duplicate.entryAllowed}`
    );

    // Verify holder A now has exactly 2 entry records: one for Day 2, one for Day 3
    const holderAEntries = syntheticEntries.filter((e) => e.passHolderId === MOCK_HOLDER_A.id);
    assert(
      holderAEntries.length === 2 &&
        holderAEntries.some((e) => e.day === 2) &&
        holderAEntries.some((e) => e.day === 3),
      "Holder has exactly 2 entry records across festival: Day 2 and Day 3",
      `Found ${holderAEntries.length} entries`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 4: After October 30 (e.g. October 31, November 1)
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 4: DATES AFTER OCTOBER 30 (Scan must be rejected)");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(true);

    const resOct31 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-10-31T09:00:00+05:30"),
      scannerUser: mockVolunteer,
    });
    assert(
      resOct31.status === "INVALID_DAY" && resOct31.entryAllowed === false,
      "Post-festival scan on October 31 rejected with INVALID_DAY",
      `Got status: ${resOct31.status}, allowed: ${resOct31.entryAllowed}`
    );

    const resNov1 = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_A.qrToken,
      date: new Date("2026-11-01T12:00:00+05:30"),
      scannerUser: mockVolunteer,
    });
    assert(
      resNov1.status === "INVALID_DAY" && resNov1.entryAllowed === false,
      "Post-festival scan on November 1 rejected with INVALID_DAY",
      `Got status: ${resNov1.status}, allowed: ${resNov1.entryAllowed}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 5: Client-Supplied Day Override CANNOT Bypass Date Validation
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 5: CLIENT-SUPPLIED DAY OVERRIDE BYPASS VULNERABILITY MITIGATION");
  console.log("--------------------------------------------------------------------------------");
  {
    // Ensure test overrides are disabled (simulating live server state)
    setTestDateOverridesEnabled(false);
    assert(
      areTestDateOverridesEnabled() === false,
      "Runtime test overrides confirmed disabled (server runtime state)"
    );

    // Client sends day: 2 and simulatedDate: '2026-10-29' while live date is not a festival date
    const maliciousClientScan = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_B.qrToken,
      day: 2, // Client attempts to override to Day 2
      simulatedDate: "2026-10-29", // Client attempts to simulate festival date
      date: new Date("2026-10-24T10:00:00+05:30"), // Server evaluates actual date
      scannerUser: mockVolunteer,
    });

    assert(
      maliciousClientScan.status === "INVALID_DAY" &&
        maliciousClientScan.entryAllowed === false &&
        maliciousClientScan.day === 0,
      "Client day override (day: 2) on off-date is completely ignored and rejected",
      `Got status: ${maliciousClientScan.status}, allowed: ${maliciousClientScan.entryAllowed}, day: ${maliciousClientScan.day}`
    );

    // Verify zero entries recorded for Holder B
    const holderBEntries = syntheticEntries.filter((e) => e.passHolderId === MOCK_HOLDER_B.id);
    assert(
      holderBEntries.length === 0,
      "Zero entry records written to database when client attempts day override",
      `Found ${holderBEntries.length} entries`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 6: Both Scanner Endpoints (Volunteer & Admin) Enforce Server Date
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 6: BOTH SCANNER ENDPOINTS ENFORCE AUTHORITATIVE SERVER DATE RULES");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(false);

    // 6a. Volunteer Scanner: POST /api/scanner/scan with client day: 2 on off-date
    const { req: volReq, res: volRes, getResponse: getVolResponse } = createMockReqRes(
      {
        tokenOrTicket: MOCK_HOLDER_B.qrToken,
        day: 2, // Client tries to override
        simulatedDate: "2026-10-29",
        gate: "Gate 1",
      },
      mockVolunteer,
      "SCANNER-01"
    );

    await volunteerScanHandler(volReq, volRes);
    const volResult = getVolResponse();
    assert(
      volResult.statusCode === 200 &&
        volResult.data?.status === "success" &&
        volResult.data?.data?.status === "INVALID_DAY" &&
        volResult.data?.data?.entryAllowed === false,
      "Volunteer scanner endpoint rejects client-supplied day on off-date",
      `Got status: ${volResult.data?.data?.status}, entryAllowed: ${volResult.data?.data?.entryAllowed}`
    );

    // 6b. Admin Scanner: POST /api/admin/passes/scan-entry with client day: 2 on off-date
    const { req: adminReq, res: adminRes, next: adminNext, getResponse: getAdminResponse } = createMockReqRes(
      {
        tokenOrTicket: MOCK_HOLDER_B.qrToken,
        day: 2, // Client tries to override
        simulatedDate: "2026-10-29",
        gate: "Gate 1",
      },
      mockAdmin
    );

    await adminScanHandler(adminReq, adminRes, adminNext);
    const adminResult = getAdminResponse();
    assert(
      adminResult.statusCode === 200 &&
        adminResult.data?.status === "success" &&
        adminResult.data?.data?.status === "INVALID_DAY" &&
        adminResult.data?.data?.entryAllowed === false,
      "Admin scanner endpoint rejects client-supplied day on off-date",
      `Got status: ${adminResult.data?.data?.status}, entryAllowed: ${adminResult.data?.data?.entryAllowed}`
    );

    // Verify consistency: both endpoints returned identical validation results
    assert(
      volResult.data?.data?.status === adminResult.data?.data?.status &&
        volResult.data?.data?.entryAllowed === adminResult.data?.data?.entryAllowed,
      "Both Volunteer and Admin scanner endpoints enforce identical validation behavior"
    );
  }

  // --------------------------------------------------------------------------
  // TEST 7: Concurrent Duplicate Scans Allow ONLY ONE Successful Entry
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 7: CONCURRENT DUPLICATE SCANS ALLOW ONLY ONE SUCCESSFUL ENTRY");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(true);
    resetMockEntries();

    // Simulate two scanners simultaneously scanning the same pass at two different gates on Day 2
    const scanPromise1 = PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_B.qrToken,
      date: new Date("2026-10-29T10:00:00.000+05:30"),
      gate: "Gate 1 (North)",
      scannerUser: mockVolunteer,
    });

    const scanPromise2 = PassEntryService.validateAndRecordEntry({
      tokenOrTicket: MOCK_HOLDER_B.qrToken,
      date: new Date("2026-10-29T10:00:00.002+05:30"),
      gate: "Gate 2 (South)",
      scannerUser: {
        id: "VOLUNTEER-GATE-2",
        email: "volunteer2@sageuniversity.edu.in",
        name: "Volunteer Gate 2",
        role: Role.ENTRY_OPERATOR,
      },
    });

    const [result1, result2] = await Promise.all([scanPromise1, scanPromise2]);

    const validCount = [result1, result2].filter((r) => r.status === "VALID" && r.entryAllowed === true).length;
    const alreadyUsedCount = [result1, result2].filter((r) => r.status === "ALREADY_USED" && r.entryAllowed === false).length;

    assert(
      validCount === 1 && alreadyUsedCount === 1,
      "Exactly one scan succeeded (VALID) and exactly one scan was blocked (ALREADY_USED)",
      `Valid: ${validCount}, Already Used: ${alreadyUsedCount}`
    );

    const holderBEntries = syntheticEntries.filter((e) => e.passHolderId === MOCK_HOLDER_B.id);
    assert(
      holderBEntries.length === 1,
      "Database contains exactly 1 PassEntry record despite concurrent requests",
      `Total records: ${holderBEntries.length}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 8: Server Scanner Config Returns Authoritative Date & Active Status
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 8: SCANNER CONFIG RETURNS AUTHORITATIVE DATE & STATUS");
  console.log("--------------------------------------------------------------------------------");
  {
    setTestDateOverridesEnabled(false);
    const config = await PassEntryService.getScannerConfig();

    assert(
      typeof config.currentDateString === "string" && config.currentDateString.length > 0,
      "Scanner config returns currentDateString (YYYY-MM-DD in Asia/Kolkata)",
      `Got: ${config.currentDateString}`
    );

    assert(
      typeof config.currentDateFormatted === "string" && config.currentDateFormatted.length > 0,
      "Scanner config returns currentDateFormatted (e.g. '24 OCT 2026')",
      `Got: ${config.currentDateFormatted}`
    );

    assert(
      typeof config.isDayActive === "boolean",
      "Scanner config returns authoritative isDayActive boolean",
      `isDayActive: ${config.isDayActive}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 9: UI Contract - No Manual Festival-Date Selector for Pass Mode
  // --------------------------------------------------------------------------
  console.log("\n--------------------------------------------------------------------------------");
  console.log("TEST 9: UI CONTRACT - MANUAL FESTIVAL-DAY SELECTOR REMOVED FROM PASS ADMISSION");
  console.log("--------------------------------------------------------------------------------");
  {
    const volunteerPagePath = path.resolve(__dirname, "../../../src/pages/VolunteerScannerPage.tsx");
    const adminTabPath = path.resolve(__dirname, "../../../src/features/admin/tabs/AdminScannerTab.tsx");

    const volunteerSrc = fs.readFileSync(volunteerPagePath, "utf-8");
    const adminSrc = fs.readFileSync(adminTabPath, "utf-8");

    // 9a. Verify VolunteerScannerPage does not offer manual festival day selector buttons
    const hasVolunteerDayButtons = volunteerSrc.includes("setSelectedDay(d.day)") || volunteerSrc.includes("selectedDay === d.day");
    assert(
      !hasVolunteerDayButtons,
      "VolunteerScannerPage removed manual festival-day selection buttons",
      "Found day selection button click handlers in source"
    );

    // 9b. Verify VolunteerScannerPage displays read-only authoritative date and scanner status
    const hasVolunteerReadOnlyDate = volunteerSrc.includes("Server Date (Asia/Kolkata)") && volunteerSrc.includes("Authoritative · Read-Only");
    assert(
      hasVolunteerReadOnlyDate,
      "VolunteerScannerPage displays read-only authoritative Server Date (Asia/Kolkata)"
    );

    // 9c. Verify VolunteerScannerPage does not send client-supplied 'day' in /scanner/scan payload
    const volunteerScanBodyMatches = volunteerSrc.match(/\/scanner\/scan",\s*\{[^}]*\}/s);
    const volunteerSendsDay = volunteerScanBodyMatches ? volunteerScanBodyMatches[0].includes("day:") : false;
    assert(
      !volunteerSendsDay,
      "VolunteerScannerPage does not send client-supplied 'day' in /scanner/scan API call"
    );

    // 9d. Verify AdminScannerTab does not render manual festival day <Select> dropdown
    const hasAdminDaySelect = adminSrc.includes("placeholder=\"Select Festival Day\"");
    assert(
      !hasAdminDaySelect,
      "AdminScannerTab removed manual festival-day <Select> dropdown",
      "Found 'Select Festival Day' dropdown placeholder in source"
    );

    // 9e. Verify AdminScannerTab displays read-only authoritative date and status
    const hasAdminReadOnlyDate = adminSrc.includes("Server Date (Asia/Kolkata)") && adminSrc.includes("Authoritative");
    assert(
      hasAdminReadOnlyDate,
      "AdminScannerTab displays read-only authoritative Server Date (Asia/Kolkata)"
    );

    // 9f. Verify AdminScannerTab does not send client-supplied 'day' in /admin/passes/scan-entry payload
    const adminScanBodyMatches = adminSrc.match(/\/admin\/passes\/scan-entry",\s*\{[^}]*\}/s);
    const adminSendsDay = adminScanBodyMatches ? adminScanBodyMatches[0].includes("day:") : false;
    assert(
      !adminSendsDay,
      "AdminScannerTab does not send client-supplied 'day' in /admin/passes/scan-entry API call"
    );
  }

  // --------------------------------------------------------------------------
  // Clean up & final report
  // --------------------------------------------------------------------------
  resetFestivalDayRuntimeState();
  console.log("\n================================================================================");
  console.log(`TEST RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
  console.log("================================================================================");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed with error:", err);
  process.exit(1);
});
