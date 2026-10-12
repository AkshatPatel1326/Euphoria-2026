// ─────────────────────────────────────────────────────────────
// Payment History & Last Payment Attempt Helper Utility
// Parses existing singular Payment record and gateway responses
// ─────────────────────────────────────────────────────────────

import type { AdminPayment } from "@/types/admin";

export interface PaymentAttempt {
  attemptNumber: number;
  timestamp: string;
  status: "SUCCESS" | "PENDING" | "FAILED" | "CANCELLED" | string;
  amount: number;
  transactionId?: string | null;
  gatewayReference?: string | null;
  method?: string | null;
  isLatest: boolean;
  error?: string | null;
  rawError?: string | null;
}

export interface ParsedPaymentInfo {
  lastPaymentAttempt: string | null;
  lastPaymentAttemptDetails: PaymentAttempt | null;
  history: PaymentAttempt[];
}

/**
 * Checks if a transaction ID represents an internal database reservation placeholder
 * (e.g. TXN_INIT_...) rather than a genuine gateway attempt.
 */
export function isInternalPlaceholderTxn(txnid?: string | null): boolean {
  if (!txnid) return false;
  return txnid.startsWith("TXN_INIT_");
}

/**
 * Extracts numeric timestamp from merchant txnid (e.g. EUPH_REG_123456_1790692004986)
 */
export function extractTimestampFromTxnid(txnid?: string | null): string | null {
  if (!txnid) return null;
  const parts = txnid.split("_");
  const lastPart = parts[parts.length - 1];
  if (/^\d{12,14}$/.test(lastPart)) {
    const timeMs = Number(lastPart);
    if (!isNaN(timeMs) && timeMs > 1700000000000 && timeMs < 2500000000000) {
      return new Date(timeMs).toISOString();
    }
  }
  return null;
}

/**
 * Formats ISO date string into readable Indian standard format (e.g. "29 Sep 2026 · 9:52 PM")
 */
export function formatPaymentDateTime(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";

  const datePart = d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return `${datePart} · ${timePart}`;
}

/**
 * Formats a QR delivery ISO date string or Date object into readable format (e.g. "09 Oct 2026 · 11:07 PM")
 */
export function formatDeliveryDateTime(dateStr?: string | Date | null): string | null {
  if (!dateStr) return null;
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (isNaN(d.getTime())) return null;

  const datePart = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  return `${datePart} · ${timePart}`;
}

/**
 * Normalizes payment attempt status strings from Easebuzz / DB
 */
export function normalizeStatus(raw?: string): "SUCCESS" | "PENDING" | "FAILED" | "CANCELLED" {
  if (!raw) return "PENDING";
  const upper = raw.toUpperCase().trim();
  if (upper === "SUCCESS") return "SUCCESS";
  if (upper === "USERCANCELLED" || upper === "USER_CANCELLED" || upper === "DROPPED" || upper === "CANCELLED") {
    return "CANCELLED";
  }
  if (upper === "FAILED" || upper === "FAILURE" || upper === "BOUNCED") {
    return "FAILED";
  }
  return "PENDING";
}

/**
 * Normalizes payment failure/cancellation reasons for admin UI display.
 * Replaces unhelpful gateway placeholders like "NA" / "N/A" with appropriate descriptive explanations,
 * while preserving actual meaningful gateway-provided reasons.
 */
export function normalizePaymentReason(
  rawError?: string | null,
  rawStatus?: string | null,
  normalizedStatus?: "SUCCESS" | "PENDING" | "FAILED" | "CANCELLED" | string
): string | null {
  if (normalizedStatus === "SUCCESS" || normalizedStatus === "PENDING") {
    return null;
  }

  const cleanError = (rawError || "").trim();
  const upperError = cleanError.toUpperCase();
  const isNa =
    !cleanError ||
    upperError === "NA" ||
    upperError === "N/A" ||
    upperError === "NULL" ||
    upperError === "UNDEFINED" ||
    upperError === "NONE";

  const statusUpper = (rawStatus || normalizedStatus || "").toUpperCase().trim();

  // ─────────────────────────────────────────────────────────────
  // 1. EXPLICIT USER CANCELLATION (HIGHEST PRIORITY)
  // Must take priority over generic timeout/failure fallback logic.
  // ─────────────────────────────────────────────────────────────
  const isUserCancelled =
    normalizedStatus === "CANCELLED" ||
    statusUpper === "USERCANCELLED" ||
    statusUpper === "USER_CANCELLED" ||
    statusUpper === "CANCELLED" ||
    statusUpper === "USER_CANCEL" ||
    statusUpper === "USERCANCEL" ||
    statusUpper === "DROPPED" ||
    (!isNa &&
      (upperError.includes("USER CANCELLED") ||
        upperError.includes("USER CANCEL") ||
        upperError.includes("CANCELLED BY USER") ||
        upperError.includes("CANCELLED TRANSACTION") ||
        upperError.includes("TRANSACTION CANCELLED") ||
        upperError === "CANCELLED" ||
        upperError === "CANCEL"));

  if (isUserCancelled) {
    // If gateway provided a specific reason beyond standard cancellation phrasing
    if (
      !isNa &&
      !upperError.includes("USER CANCELLED") &&
      !upperError.includes("USER CANCEL") &&
      !upperError.includes("CANCELLED BY USER") &&
      !upperError.includes("CANCELLED TRANSACTION") &&
      !upperError.includes("TRANSACTION CANCELLED") &&
      upperError !== "CANCELLED" &&
      upperError !== "CANCEL" &&
      upperError !== "DROPPED"
    ) {
      return cleanError;
    }
    return "User cancelled payment";
  }

  // ─────────────────────────────────────────────────────────────
  // 2. ACTUAL TIMEOUT / EXPIRED SESSION
  // Only when system has reliable evidence of timeout/expiry.
  // ─────────────────────────────────────────────────────────────
  const isTimeout =
    statusUpper === "TIMEDOUT" ||
    statusUpper === "TIMEOUT" ||
    statusUpper === "EXPIRED" ||
    (!isNa &&
      (upperError.includes("TIMED OUT") ||
        upperError.includes("TIMEOUT") ||
        upperError.includes("SESSION EXPIRED") ||
        upperError.includes("EXPIRED SESSION") ||
        upperError.includes("TRANSACTION TIMED OUT") ||
        upperError.includes("PAYMENT TIMED OUT")));

  if (isTimeout) {
    return "Payment session expired / timed out";
  }

  // ─────────────────────────────────────────────────────────────
  // 3. REAL GATEWAY ERROR (MEANINGFUL ERROR PROVIDED BY GATEWAY)
  // ─────────────────────────────────────────────────────────────
  if (!isNa) {
    // If it's a generic placeholder, map to clean message
    if (
      upperError === "TRANSACTION FAILED" ||
      upperError === "TRANSACTION_FAILED" ||
      upperError === "FAILURE" ||
      upperError === "FAILED" ||
      upperError === "ERROR OCCURRED"
    ) {
      return "Payment failed — reason not provided by gateway";
    }
    return cleanError;
  }

  // ─────────────────────────────────────────────────────────────
  // 4. FAILED WITH NO GATEWAY REASON (NA / N/A)
  // ─────────────────────────────────────────────────────────────
  if (
    normalizedStatus === "FAILED" ||
    statusUpper === "FAILED" ||
    statusUpper === "FAILURE" ||
    statusUpper === "BOUNCED"
  ) {
    return "Payment failed — reason not provided by gateway";
  }

  // ─────────────────────────────────────────────────────────────
  // 5. UNKNOWN / NO REASON
  // ─────────────────────────────────────────────────────────────
  return "Reason not provided by gateway";
}

/**
 * Parses payment history from the singular Payment database record
 */
export function parsePaymentHistory(
  payment?: (AdminPayment & { gatewayResponse?: Record<string, unknown> | null }) | null,
  fallbackCreatedAt?: string
): ParsedPaymentInfo {
  if (!payment) {
    return {
      lastPaymentAttempt: null,
      lastPaymentAttemptDetails: null,
      history: [],
    };
  }

  const attempts: PaymentAttempt[] = [];
  const gResp = (payment.gatewayResponse || {}) as Record<string, unknown>;
  const seenTxnids = new Set<string>();

  // 1. Prior historical attempts stored in gatewayResponse.history (accumulated across retries)
  if (gResp && Array.isArray(gResp.history)) {
    const historyList = gResp.history as Record<string, unknown>[];
    historyList.forEach((histItem) => {
      if (!histItem || typeof histItem !== "object") return;
      const currentAttemptObj = histItem.currentAttempt as Record<string, unknown> | undefined;
      const txnid =
        (histItem.txnid as string) ||
        (histItem.transactionId as string) ||
        (currentAttemptObj?.txnid as string) ||
        (currentAttemptObj?.transactionId as string) ||
        null;
      if (txnid && seenTxnids.has(txnid)) return;
      if (txnid) seenTxnids.add(txnid);

      // Exclude internal placeholder records from user-visible payment history
      if (isInternalPlaceholderTxn(txnid)) return;

      const rawTs =
        (histItem.initiatedAt as string) ||
        (histItem.addedon as string) ||
        (currentAttemptObj?.initiatedAt as string) ||
        (histItem.timestamp as string) ||
        extractTimestampFromTxnid(txnid) ||
        null;

      const timestamp = rawTs
        ? new Date(rawTs).toISOString()
        : payment.createdAt || fallbackCreatedAt || new Date().toISOString();

      const normalizedStatus = normalizeStatus(histItem.status as string);
      const rawError = (histItem.error as string) || (histItem.error_Message as string) || null;
      const displayError = normalizePaymentReason(rawError, histItem.status as string, normalizedStatus);

      attempts.push({
        attemptNumber: (histItem.attemptNumber as number) || 0,
        timestamp,
        status: normalizedStatus,
        amount: Number(histItem.amount) || payment.amount,
        transactionId: txnid,
        gatewayReference:
          (histItem.gatewayReference as string) || (histItem.easepayid as string) || null,
        method: (histItem.method as string) || (histItem.mode as string) || (histItem.card_type as string) || null,
        isLatest: false,
        error: displayError,
        rawError,
      });
    });
  }

  // 2. Current / latest attempt represented on the active Payment row
  const activeAttemptObj = gResp?.currentAttempt as Record<string, unknown> | undefined;
  const currentTxnid =
    payment.transactionId ||
    (gResp?.txnid as string) ||
    (activeAttemptObj?.txnid as string) ||
    (activeAttemptObj?.transactionId as string) ||
    null;

  const currentTs =
    payment.paidAt ||
    (activeAttemptObj?.initiatedAt as string) ||
    (gResp?.initiatedAt as string) ||
    extractTimestampFromTxnid(currentTxnid) ||
    (gResp?.addedon ? new Date(gResp.addedon as string).toISOString() : null) ||
    payment.updatedAt ||
    payment.createdAt ||
    fallbackCreatedAt ||
    new Date().toISOString();

  // If currentTxnid was not already recorded in history and is NOT an internal placeholder
  if (
    currentTxnid &&
    !seenTxnids.has(currentTxnid) &&
    !isInternalPlaceholderTxn(currentTxnid)
  ) {
    const normalizedStatus = normalizeStatus(payment.status);
    const rawError =
      (gResp.error_Message as string) || (gResp.error as string) || null;
    const displayError = normalizePaymentReason(
      rawError,
      (gResp.status as string) || payment.status,
      normalizedStatus
    );

    attempts.push({
      attemptNumber: (activeAttemptObj?.attemptNumber as number) || 0,
      timestamp: new Date(currentTs).toISOString(),
      status: normalizedStatus,
      amount: payment.amount,
      transactionId: currentTxnid,
      gatewayReference:
        payment.gatewayReference || (gResp.easepayid as string) || null,
      method:
        payment.method ||
        (gResp.mode as string) ||
        (gResp.card_type as string) ||
        null,
      isLatest: true,
      error: displayError,
      rawError,
    });
  }

  // Sort chronological: oldest to newest to assign correct 1-indexed attempt numbers
  attempts.sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  // Assign 1-indexed chronological attempt numbers
  attempts.forEach((att, idx) => {
    att.attemptNumber = idx + 1;
    att.isLatest = false;
  });

  const latest = attempts.length > 0 ? attempts[attempts.length - 1] : null;
  if (latest) {
    latest.isLatest = true;
  }

  // Requirement: Sort newest attempt first (#3, #2, #1)
  const historySortedNewestFirst = [...attempts].sort(
    (a, b) => b.attemptNumber - a.attemptNumber
  );

  return {
    lastPaymentAttempt: latest ? latest.timestamp : null,
    lastPaymentAttemptDetails: latest ? { ...latest } : null,
    history: historySortedNewestFirst,
  };
}
