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
}

export interface ParsedPaymentInfo {
  lastPaymentAttempt: string | null;
  lastPaymentAttemptDetails: PaymentAttempt | null;
  history: PaymentAttempt[];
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
 * Normalizes payment attempt status strings from Easebuzz / DB
 */
function normalizeStatus(raw?: string): "SUCCESS" | "PENDING" | "FAILED" | "CANCELLED" {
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
 * Parses payment history from the singular Payment database record
 */
export function parsePaymentHistory(
  payment?: (AdminPayment & { gatewayResponse?: any }) | null,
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
  const gResp = (payment as any).gatewayResponse;
  const seenTxnids = new Set<string>();

  // 1. Prior historical attempts stored in gatewayResponse.history (accumulated across retries)
  if (gResp && Array.isArray(gResp.history)) {
    gResp.history.forEach((histItem: any) => {
      if (!histItem || typeof histItem !== "object") return;
      const txnid =
        histItem.txnid ||
        histItem.transactionId ||
        histItem.currentAttempt?.txnid ||
        histItem.currentAttempt?.transactionId ||
        null;
      if (txnid && seenTxnids.has(txnid)) return;
      if (txnid) seenTxnids.add(txnid);

      const rawTs =
        histItem.initiatedAt ||
        histItem.addedon ||
        histItem.currentAttempt?.initiatedAt ||
        histItem.timestamp ||
        extractTimestampFromTxnid(txnid) ||
        null;

      const timestamp = rawTs
        ? new Date(rawTs).toISOString()
        : payment.createdAt || fallbackCreatedAt || new Date().toISOString();

      attempts.push({
        attemptNumber: histItem.attemptNumber || 0,
        timestamp,
        status: normalizeStatus(histItem.status),
        amount: Number(histItem.amount) || payment.amount,
        transactionId: txnid,
        gatewayReference:
          histItem.gatewayReference || histItem.easepayid || null,
        method: histItem.method || histItem.mode || histItem.card_type || null,
        isLatest: false,
        error: histItem.error || histItem.error_Message || null,
      });
    });
  }

  // 2. Current / latest attempt represented on the active Payment row
  const currentTxnid =
    payment.transactionId ||
    gResp?.txnid ||
    gResp?.currentAttempt?.txnid ||
    gResp?.currentAttempt?.transactionId ||
    null;

  const currentTs =
    payment.paidAt ||
    gResp?.currentAttempt?.initiatedAt ||
    gResp?.initiatedAt ||
    extractTimestampFromTxnid(currentTxnid) ||
    (gResp?.addedon ? new Date(gResp.addedon).toISOString() : null) ||
    (payment as any).updatedAt ||
    payment.createdAt ||
    fallbackCreatedAt ||
    new Date().toISOString();

  // If currentTxnid was not already recorded in history
  if (!currentTxnid || !seenTxnids.has(currentTxnid)) {
    attempts.push({
      attemptNumber: gResp?.currentAttempt?.attemptNumber || 0,
      timestamp: new Date(currentTs).toISOString(),
      status: normalizeStatus(payment.status),
      amount: payment.amount,
      transactionId: currentTxnid,
      gatewayReference: payment.gatewayReference || gResp?.easepayid || null,
      method: payment.method || gResp?.mode || gResp?.card_type || null,
      isLatest: true,
      error: gResp?.error_Message || gResp?.error || null,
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
