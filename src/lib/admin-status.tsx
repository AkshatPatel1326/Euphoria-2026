import React from "react";
import { CheckCircle, Clock, XCircle } from "lucide-react";

export type AdminUnifiedStatus = "CONFIRMED" | "PENDING" | "FAILED_CANCELLED";

export const ADMIN_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Statuses" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "PENDING", label: "Pending" },
  { value: "FAILED_CANCELLED", label: "Failed / Cancelled" },
] as const;

export const ADMIN_STATUS_LABELS: Record<AdminUnifiedStatus, string> = {
  CONFIRMED: "Confirmed",
  PENDING: "Pending",
  FAILED_CANCELLED: "Failed / Cancelled",
};

/**
 * Authoritative centralized classification for Admin-facing status.
 * Reused identically across summary cards, status filters, tables, and exports.
 *
 * Rules:
 * 1. FAILED / CANCELLED:
 *    Any record that has reached a definitive negative final state:
 *    - Order/Registration status is CANCELLED or REJECTED
 *    - OR Payment status is FAILED or CANCELLED
 *
 * 2. CONFIRMED:
 *    Successfully completed/confirmed record:
 *    - Order/Registration status is CONFIRMED
 *    - AND payment has not failed or been cancelled
 *
 * 3. PENDING:
 *    Active record that has not reached a final confirmed or failed/cancelled state:
 *    - Order/Registration status is PENDING
 *    - AND payment is pending (or null / awaiting payment initiation)
 */
export function getAdminUnifiedStatus(record?: {
  status?: string | null;
  payment?: { status?: string | null } | null;
} | null): AdminUnifiedStatus {
  if (!record) return "PENDING";

  const regStatus = (record.status || "").toUpperCase();
  const payStatus = (record.payment?.status || "").toUpperCase();

  if (
    regStatus === "CANCELLED" ||
    regStatus === "REJECTED" ||
    payStatus === "FAILED" ||
    payStatus === "CANCELLED"
  ) {
    return "FAILED_CANCELLED";
  }

  if (regStatus === "CONFIRMED") {
    return "CONFIRMED";
  }

  return "PENDING";
}

interface AdminStatusBadgeProps {
  status?: AdminUnifiedStatus;
  record?: {
    status?: string | null;
    payment?: { status?: string | null } | null;
  } | null;
  className?: string;
  showIcon?: boolean;
}

export function AdminStatusBadge({
  status,
  record,
  className = "",
  showIcon = true,
}: AdminStatusBadgeProps) {
  const resolvedStatus: AdminUnifiedStatus =
    status || (record ? getAdminUnifiedStatus(record) : "PENDING");

  switch (resolvedStatus) {
    case "CONFIRMED":
      return (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 tracking-tight ${className}`}
        >
          {showIcon && <CheckCircle className="size-3 mr-1 shrink-0" />}
          CONFIRMED
        </span>
      );
    case "PENDING":
      return (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30 tracking-tight ${className}`}
        >
          {showIcon && <Clock className="size-3 mr-1 shrink-0" />}
          PENDING
        </span>
      );
    case "FAILED_CANCELLED":
      return (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30 tracking-tight ${className}`}
        >
          {showIcon && <XCircle className="size-3 mr-1 shrink-0" />}
          FAILED / CANCELLED
        </span>
      );
  }
}
