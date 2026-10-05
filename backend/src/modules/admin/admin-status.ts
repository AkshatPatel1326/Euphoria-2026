import {
  RegistrationStatus,
  PaymentStatus,
  type Prisma,
} from "../../../generated/prisma/client";

export type AdminUnifiedStatus = "CONFIRMED" | "PENDING" | "FAILED_CANCELLED";

/**
 * Authoritative centralized classification for Admin-facing status.
 * Reused identically across summary counts, filters, tables, and exports.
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
export function getAdminUnifiedStatus(record: {
  status?: string | null;
  payment?: { status?: string | null } | null;
}): AdminUnifiedStatus {
  const regStatus = (record?.status || "").toUpperCase();
  const payStatus = (record?.payment?.status || "").toUpperCase();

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

/**
 * Builds Prisma where filter for Event Registrations matching the authoritative unified status.
 */
export function buildUnifiedRegistrationStatusFilter(
  status: string | undefined
): Prisma.RegistrationWhereInput | null {
  if (!status || status === "all") return null;

  const s = status.toUpperCase();
  if (s === "CONFIRMED") {
    return {
      status: RegistrationStatus.CONFIRMED,
      NOT: {
        payment: { status: { in: [PaymentStatus.FAILED, PaymentStatus.CANCELLED] } },
      },
    };
  }

  if (s === "PENDING") {
    return {
      status: RegistrationStatus.PENDING,
      OR: [
        { payment: null },
        { payment: { status: PaymentStatus.PENDING } },
      ],
    };
  }

  if (s === "FAILED_CANCELLED" || s === "FAILED" || s === "CANCELLED" || s === "REJECTED") {
    return {
      OR: [
        { status: { in: [RegistrationStatus.CANCELLED, RegistrationStatus.REJECTED] } },
        { payment: { status: { in: [PaymentStatus.FAILED, PaymentStatus.CANCELLED] } } },
      ],
    };
  }

  return null;
}

/**
 * Builds Prisma where filter for Festival Pass Purchases matching the authoritative unified status.
 */
export function buildUnifiedPassStatusFilter(
  status: string | undefined
): Prisma.PassPurchaseWhereInput | null {
  if (!status || status === "all") return null;

  const s = status.toUpperCase();
  if (s === "CONFIRMED") {
    return {
      status: RegistrationStatus.CONFIRMED,
      NOT: {
        payment: { status: { in: [PaymentStatus.FAILED, PaymentStatus.CANCELLED] } },
      },
    };
  }

  if (s === "PENDING") {
    return {
      status: RegistrationStatus.PENDING,
      OR: [
        { payment: null },
        { payment: { status: PaymentStatus.PENDING } },
      ],
    };
  }

  if (s === "FAILED_CANCELLED" || s === "FAILED" || s === "CANCELLED" || s === "REJECTED") {
    return {
      OR: [
        { status: { in: [RegistrationStatus.CANCELLED, RegistrationStatus.REJECTED] } },
        { payment: { status: { in: [PaymentStatus.FAILED, PaymentStatus.CANCELLED] } } },
      ],
    };
  }

  return null;
}
