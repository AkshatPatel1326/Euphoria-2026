import type { AdminPassPurchase } from "../types/admin";
import { getAdminUnifiedStatus } from "./admin-status";

export const PASS_CSV_HEADERS = [
  "Order ID",
  "Pass ID",
  "Pass Number",
  "Buyer Name",
  "Buyer Email",
  "Buyer Phone",
  "Recipient Name",
  "Recipient Email",
  "Recipient Phone",
  "Category",
  "College",
  "Institute",
  "Course",
  "Year",
  "Semester",
  "Graduation Year",
  "Reference Type",
  "Reference Name",
  "Pass Name",
  "Quantity",
  "Admin Status",
  "Order Status",
  "Payment Status",
  "Amount",
  "Transaction ID",
  "Gateway Reference",
  "Purchased At",
] as const;

export interface PassCsvRow {
  orderId: string;
  passId: string;
  passNumber: number;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  category: string;
  college: string;
  institute: string;
  course: string;
  year: string;
  semester: string;
  graduationYear: string;
  referenceType: string;
  referenceName: string;
  passName: string;
  quantity: number;
  adminStatus: string;
  orderStatus: string;
  paymentStatus: string;
  amount: number | string;
  transactionId: string;
  gatewayReference: string;
  purchasedAt: string;
}

export function escapeCsvValue(val: unknown): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Expands a single AdminPassPurchase order into 1 row per individual pass/recipient.
 * - Quantity = 1 -> 1 row
 * - Quantity = 2 -> 2 rows
 * - Quantity = 10 -> 10 rows
 *
 * Buyer details remain constant across all rows for the order.
 * Recipient details reflect each individual pass holder.
 */
export function expandPassPurchaseToRows(purchase: AdminPassPurchase): PassCsvRow[] {
  const totalPasses = Math.max(1, Number(purchase.quantity) || 1);
  const rawHolders = Array.isArray(purchase.holders) ? [...purchase.holders] : [];
  rawHolders.sort((a, b) => (a.holderIndex || 0) - (b.holderIndex || 0));

  const rows: PassCsvRow[] = [];

  const orderAmount =
    purchase.payment?.amount ??
    (purchase.pass?.price || 0) * purchase.quantity;

  const purchasedAtStr = purchase.createdAt
    ? new Date(purchase.createdAt).toISOString()
    : "";

  for (let i = 0; i < totalPasses; i++) {
    const passSeqNumber = i + 1;

    // Look for matching holder by holderIndex, or fallback to index position
    let holder = rawHolders.find((h) => h.holderIndex === passSeqNumber);
    if (!holder && rawHolders[i]) {
      holder = rawHolders[i];
    }

    let recipientName = "";
    let recipientEmail = "";
    let recipientPhone = "";
    let passId = "";

    if (holder) {
      recipientName = holder.fullName || "";
      recipientEmail = holder.email || "";
      recipientPhone = holder.phone || "";
      passId = holder.id || "";
    } else if (i === 0) {
      // For the first pass if no holder record exists, purchaser is recipient
      recipientName = purchase.fullName || "";
      recipientEmail = purchase.email || "";
      recipientPhone = purchase.phone || "";
      passId = purchase.id || "";
    } else {
      // For additional passes with missing holder data:
      // Leave recipient fields blank as instructed (do NOT duplicate buyer, do NOT invent data)
      recipientName = "";
      recipientEmail = "";
      recipientPhone = "";
      passId = "";
    }

    rows.push({
      orderId: purchase.passNumber || purchase.id || "",
      passId,
      passNumber: passSeqNumber,
      buyerName: purchase.fullName || "",
      buyerEmail: purchase.email || "",
      buyerPhone: purchase.phone || "",
      recipientName,
      recipientEmail,
      recipientPhone,
      category: purchase.participantCategory || "",
      college: purchase.collegeName || "",
      institute: purchase.institute || "",
      course: purchase.course || "",
      year: purchase.year || "",
      semester: purchase.semester || "",
      graduationYear: purchase.graduationYear || "",
      referenceType: purchase.referenceType || "",
      referenceName: purchase.referenceName || "",
      passName: purchase.pass?.name || "",
      quantity: purchase.quantity,
      adminStatus:
        getAdminUnifiedStatus(purchase) === "FAILED_CANCELLED"
          ? "FAILED / CANCELLED"
          : getAdminUnifiedStatus(purchase),
      orderStatus: purchase.status || "",
      paymentStatus: purchase.payment?.status || "UNPAID",
      amount: orderAmount,
      transactionId: purchase.payment?.transactionId || "",
      gatewayReference: purchase.payment?.gatewayReference || "",
      purchasedAt: purchasedAtStr,
    });
  }

  return rows;
}

/**
 * Generates the full CSV content (with UTF-8 BOM) for an array of pass purchases,
 * expanding each order into recipient-centric rows.
 */
export function generatePassPurchasesCsv(purchases: AdminPassPurchase[]): {
  csvContent: string;
  totalPassesCount: number;
} {
  const allRows: PassCsvRow[] = [];
  for (const purchase of purchases) {
    const rows = expandPassPurchaseToRows(purchase);
    allRows.push(...rows);
  }

  const headerLine = PASS_CSV_HEADERS.map(escapeCsvValue).join(",");
  const dataLines = allRows.map((row) =>
    [
      escapeCsvValue(row.orderId),
      escapeCsvValue(row.passId),
      escapeCsvValue(row.passNumber),
      escapeCsvValue(row.buyerName),
      escapeCsvValue(row.buyerEmail),
      escapeCsvValue(row.buyerPhone),
      escapeCsvValue(row.recipientName),
      escapeCsvValue(row.recipientEmail),
      escapeCsvValue(row.recipientPhone),
      escapeCsvValue(row.category),
      escapeCsvValue(row.college),
      escapeCsvValue(row.institute),
      escapeCsvValue(row.course),
      escapeCsvValue(row.year),
      escapeCsvValue(row.semester),
      escapeCsvValue(row.graduationYear),
      escapeCsvValue(row.referenceType),
      escapeCsvValue(row.referenceName),
      escapeCsvValue(row.passName),
      escapeCsvValue(row.quantity),
      escapeCsvValue(row.adminStatus),
      escapeCsvValue(row.orderStatus),
      escapeCsvValue(row.paymentStatus),
      escapeCsvValue(row.amount),
      escapeCsvValue(row.transactionId),
      escapeCsvValue(row.gatewayReference),
      escapeCsvValue(row.purchasedAt),
    ].join(",")
  );

  const csvContent = "\uFEFF" + [headerLine, ...dataLines].join("\r\n");
  return {
    csvContent,
    totalPassesCount: allRows.length,
  };
}

export const REFERRAL_CSV_HEADERS = [
  "User Name",
  "User Email",
  "User Phone",
  "Institute",
  "Department",
  "Referred By Type",
  "Referred By Name",
  "Pass Category",
  "Purchased At",
] as const;

export interface ReferralCsvRow {
  userName: string;
  userEmail: string;
  userPhone: string;
  institute: string;
  department: string;
  referredByType: string;
  referredByName: string;
  passCategory: string;
  purchasedAt: string;
}

function formatPassCategory(cat?: string | null): string {
  if (!cat) return "";
  switch (cat) {
    case "SAGE":
      return "SAGE University";
    case "ALUMNI":
      return "Alumni";
    case "OTHER_COLLEGE":
      return "Other College";
    case "GENERAL":
      return "General";
    default:
      return cat;
  }
}

/**
 * Generates the dedicated Referral CSV content for orders that contain referral info.
 * Includes only records where referenceType exists and/or referenceName exists.
 */
export function generateReferralCsv(purchases: AdminPassPurchase[]): {
  csvContent: string;
  referralCount: number;
} {
  const referralPurchases = purchases.filter(
    (p) =>
      Boolean(p.referenceType && p.referenceType.trim() !== "") ||
      Boolean(p.referenceName && p.referenceName.trim() !== "")
  );

  const rows: ReferralCsvRow[] = referralPurchases.map((purchase) => ({
    userName: purchase.fullName || "",
    userEmail: purchase.email || "",
    userPhone: purchase.phone || "",
    institute: purchase.institute || purchase.collegeName || "",
    department: purchase.course || "",
    referredByType:
      purchase.referenceType === "FACULTY"
        ? "Faculty"
        : purchase.referenceType === "STUDENT"
        ? "Student"
        : purchase.referenceType || "",
    referredByName: purchase.referenceName || "",
    passCategory: formatPassCategory(purchase.participantCategory),
    purchasedAt: purchase.createdAt
      ? new Date(purchase.createdAt).toISOString()
      : "",
  }));

  const headerLine = REFERRAL_CSV_HEADERS.map(escapeCsvValue).join(",");
  const dataLines = rows.map((row) =>
    [
      escapeCsvValue(row.userName),
      escapeCsvValue(row.userEmail),
      escapeCsvValue(row.userPhone),
      escapeCsvValue(row.institute),
      escapeCsvValue(row.department),
      escapeCsvValue(row.referredByType),
      escapeCsvValue(row.referredByName),
      escapeCsvValue(row.passCategory),
      escapeCsvValue(row.purchasedAt),
    ].join(",")
  );

  const csvContent = "\uFEFF" + [headerLine, ...dataLines].join("\r\n");
  return {
    csvContent,
    referralCount: rows.length,
  };
}
