import { prisma } from "../../lib/prisma";
import {
  Role,
  RegistrationStatus,
  PaymentStatus,
  Prisma,
  type Event,
  type Pass,
} from "../../../generated/prisma/client";
import { HttpError } from "../../lib/errors";
import { PassQrService } from "../passes/pass-qr.service";
import { PassQrEmailService } from "../passes/pass-qr-email.service";
import { EventQrService, isEventQrSupported, EVENT_QR_SUPPORTED_IDS } from "../events/event-qr.service";
import { EventQrEmailService } from "../events/event-qr-email.service";
import { EventEntryService } from "../events/event-entry.service";
import { isQrEmailDeliveryEnabled } from "../../config/qrEmailConfig";
import { emailService } from "../verification/email.service";
import {
  buildUnifiedRegistrationStatusFilter,
  buildUnifiedPassStatusFilter,
} from "./admin-status";
import { EasebuzzService } from "../payments/easebuzz.service";
import type {
  JwtUserPayload,
  AdminOverviewStats,
  AdminRegistrationQuery,
  AdminPassPurchaseQuery,
  PaginatedResult,
  RegistrationDetail,
  PassPurchaseDetail,
  ApplyPassDiscountInput,
  PassDiscountResult,
  BulkDiscountRuleConfig,
  UpdateBulkDiscountRuleInput,
} from "../../types";


export class AdminService {
  /**
   * Retrieves aggregated metrics and recent activity for Admin Dashboard.
   * Admins see festival-wide metrics; Organizers see metrics scoped to their events.
   */
  public static async getOverviewStats(
    currentUser: JwtUserPayload
  ): Promise<AdminOverviewStats> {
    const isAdmin = currentUser.role === Role.ADMIN;
    const isOrganizer = currentUser.role === Role.ORGANIZER;

    if (!isAdmin && !isOrganizer) {
      throw new HttpError("Access denied. Admin or Organizer privileges required.", 403);
    }

    const registrationWhere: Prisma.RegistrationWhereInput = isAdmin
      ? {}
      : { event: { organizerId: currentUser.id } };

    // Parallel aggregate queries for speed and efficiency using authoritative unified classification
    const [
      totalRegistrations,
      regConfirmed,
      regPending,
      regFailedCancelled,
      recentRegistrations,
      categories,
    ] = await Promise.all([
      prisma.registration.count({ where: registrationWhere }),
      prisma.registration.count({
        where: {
          ...registrationWhere,
          ...(buildUnifiedRegistrationStatusFilter("CONFIRMED") || {}),
        },
      }),
      prisma.registration.count({
        where: {
          ...registrationWhere,
          ...(buildUnifiedRegistrationStatusFilter("PENDING") || {}),
        },
      }),
      prisma.registration.count({
        where: {
          ...registrationWhere,
          ...(buildUnifiedRegistrationStatusFilter("FAILED_CANCELLED") || {}),
        },
      }),
      prisma.registration.findMany({
        where: registrationWhere,
        include: {
          event: { include: { category: true } },
          team: { include: { members: true } },
          payment: true,
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.category.findMany({
        include: {
          events: {
            select: {
              id: true,
              registrations: {
                where: registrationWhere,
                select: { id: true },
              },
            },
          },
        },
      }),
    ]);

    // Calculate category breakdown
    const registrationsByCategory = categories.map((cat) => {
      const count = cat.events.reduce(
        (sum, ev) => sum + ev.registrations.length,
        0
      );
      return {
        id: cat.id,
        name: cat.name,
        count,
      };
    });

    // Pass metrics and global revenue (Admin-only)
    let totalPassPurchases = 0; // Canonical Total Passes = SUM(quantity)
    let totalPassOrders = 0; // Total Orders = COUNT(id)
    let passesConfirmed = 0; // Confirmed Passes = SUM(quantity)
    let passesPending = 0; // Pending Passes = SUM(quantity)
    let passesFailedCancelled = 0; // Failed/Cancelled Passes = SUM(quantity)
    let ordersConfirmed = 0;
    let ordersPending = 0;
    let ordersFailedCancelled = 0;
    let recentPassPurchases: PassPurchaseDetail[] = [];
    let totalRevenue = 0;

    if (isAdmin) {
      const [
        totalOrders,
        totalPassesSum,
        confirmedPassesSum,
        pendingPassesSum,
        failedCancelledPassesSum,
        confirmedOrdersCount,
        pendingOrdersCount,
        failedCancelledOrdersCount,
        recentPasses,
        revenueSum,
      ] = await Promise.all([
        prisma.passPurchase.count(),
        prisma.passPurchase.aggregate({
          _sum: { quantity: true },
        }),
        prisma.passPurchase.aggregate({
          where: buildUnifiedPassStatusFilter("CONFIRMED") || {},
          _sum: { quantity: true },
        }),
        prisma.passPurchase.aggregate({
          where: buildUnifiedPassStatusFilter("PENDING") || {},
          _sum: { quantity: true },
        }),
        prisma.passPurchase.aggregate({
          where: buildUnifiedPassStatusFilter("FAILED_CANCELLED") || {},
          _sum: { quantity: true },
        }),
        prisma.passPurchase.count({
          where: buildUnifiedPassStatusFilter("CONFIRMED") || {},
        }),
        prisma.passPurchase.count({
          where: buildUnifiedPassStatusFilter("PENDING") || {},
        }),
        prisma.passPurchase.count({
          where: buildUnifiedPassStatusFilter("FAILED_CANCELLED") || {},
        }),
        prisma.passPurchase.findMany({
          include: { pass: true, payment: true, holders: { orderBy: { holderIndex: "asc" } } },
          orderBy: { createdAt: "desc" },
          take: 6,
        }),
        prisma.payment.aggregate({
          where: { status: PaymentStatus.SUCCESS },
          _sum: { amount: true },
        }),
      ]);

      totalPassOrders = totalOrders;
      totalPassPurchases = totalPassesSum._sum?.quantity || 0;
      passesConfirmed = confirmedPassesSum._sum?.quantity || 0;
      passesPending = pendingPassesSum._sum?.quantity || 0;
      passesFailedCancelled = failedCancelledPassesSum._sum?.quantity || 0;
      ordersConfirmed = confirmedOrdersCount;
      ordersPending = pendingOrdersCount;
      ordersFailedCancelled = failedCancelledOrdersCount;
      recentPassPurchases = recentPasses.map((p) => this.sanitizePurchase(p)) as unknown as PassPurchaseDetail[];
      totalRevenue = revenueSum._sum.amount || 0;
    } else {
      // For Organizer, sum revenue only from successful payments for their events
      const organizerRevenue = await prisma.payment.aggregate({
        where: {
          status: PaymentStatus.SUCCESS,
          registration: {
            event: { organizerId: currentUser.id },
          },
        },
        _sum: { amount: true },
      });
      totalRevenue = organizerRevenue._sum.amount || 0;
    }

    return {
      totalRegistrations,
      registrationsByStatus: {
        confirmed: regConfirmed,
        pending: regPending,
        failedCancelled: regFailedCancelled,
        cancelled: regFailedCancelled,
        rejected: 0,
      },
      totalPassPurchases,
      totalPassOrders,
      totalPasses: totalPassPurchases,
      passesByStatus: {
        confirmed: passesConfirmed,
        pending: passesPending,
        failedCancelled: passesFailedCancelled,
        cancelled: passesFailedCancelled,
        rejected: 0,
      },
      ordersByStatus: {
        confirmed: ordersConfirmed,
        pending: ordersPending,
        failedCancelled: ordersFailedCancelled,
        cancelled: ordersFailedCancelled,
        rejected: 0,
      },
      totalRevenue,
      registrationsByCategory,
      recentRegistrations: recentRegistrations as unknown as RegistrationDetail[],
      recentPassPurchases,
    };
  }

  /**
   * Converts input date strings (e.g. YYYY-MM-DD) in Asia/Kolkata timezone (UTC+05:30)
   * into UTC Date boundaries for database comparison:
   * - startDate: Beginning of day in Asia/Kolkata (00:00:00.000 IST).
   * - endDate: Beginning of the following day in Asia/Kolkata (exclusive upper bound).
   *
   * Throws HttpError(400) if a date string is malformed or if endDate is earlier than startDate.
   */
  public static parseKolkataDateRange(
    startDateStr?: string,
    endDateStr?: string
  ): { gte?: Date; lt?: Date } | null {
    if (!startDateStr && !endDateStr) {
      return null;
    }

    const parseKolkataDayBoundary = (str: string, isEnd: boolean): Date => {
      const trimmed = str.trim();
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (match) {
        const year = parseInt(match[1], 10);
        const month = parseInt(match[2], 10);
        const day = parseInt(match[3], 10);

        if (month < 1 || month > 12 || day < 1 || day > 31) {
          throw new HttpError(`Invalid calendar date: "${trimmed}". Expected valid YYYY-MM-DD.`, 400);
        }

        const dayOffset = isEnd ? 1 : 0;
        // In Asia/Kolkata (UTC+5:30), 00:00:00 IST is UTC - 330 minutes
        const utcTimestamp = Date.UTC(year, month - 1, day + dayOffset, 0, 0, 0, 0) - (330 * 60 * 1000);
        const d = new Date(utcTimestamp);
        if (isNaN(d.getTime())) {
          throw new HttpError(`Invalid date: "${trimmed}".`, 400);
        }
        return d;
      }

      const parsed = new Date(trimmed);
      if (isNaN(parsed.getTime())) {
        throw new HttpError(`Invalid date format: "${trimmed}". Expected YYYY-MM-DD format.`, 400);
      }
      return parsed;
    };

    let gte: Date | undefined;
    let lt: Date | undefined;

    if (startDateStr && startDateStr.trim()) {
      gte = parseKolkataDayBoundary(startDateStr, false);
    }

    if (endDateStr && endDateStr.trim()) {
      lt = parseKolkataDayBoundary(endDateStr, true);
    }

    if (gte && lt && lt <= gte) {
      throw new HttpError("End date must not be earlier than start date.", 400);
    }

    const result: { gte?: Date; lt?: Date } = {};
    if (gte) result.gte = gte;
    if (lt) result.lt = lt;
    return result;
  }

  /**
   * Builds Prisma where input for registration queries.
   */
  private static buildRegistrationWhere(
    currentUser: JwtUserPayload,
    query: AdminRegistrationQuery
  ): Prisma.RegistrationWhereInput {
    const isAdmin = currentUser.role === Role.ADMIN;
    const isOrganizer = currentUser.role === Role.ORGANIZER;

    if (!isAdmin && !isOrganizer) {
      throw new HttpError("Access denied.", 403);
    }

    const where: Prisma.RegistrationWhereInput = {};

    if (isOrganizer) {
      where.event = { organizerId: currentUser.id };
    }

    if (query.eventId && query.eventId.trim() !== "") {
      where.eventId = query.eventId.trim();
    }

    if (query.categoryId && query.categoryId.trim() !== "") {
      where.event = {
        ...((where.event as Prisma.EventWhereInput) || {}),
        categoryId: query.categoryId.trim(),
      };
    }

    if (query.participantCategory) {
      where.participantCategory = query.participantCategory;
    }

    const conditions: Prisma.RegistrationWhereInput[] = [];

    if (query.status) {
      const statusFilter = buildUnifiedRegistrationStatusFilter(query.status);
      if (statusFilter) {
        conditions.push(statusFilter);
      }
    }

    if (query.paymentStatus) {
      conditions.push({ payment: { status: query.paymentStatus } });
    }

    if (query.startDate || query.endDate) {
      const dateRange = this.parseKolkataDateRange(query.startDate, query.endDate);
      if (dateRange) {
        conditions.push({ createdAt: dateRange });
      }
    }

    if (query.search && query.search.trim() !== "") {
      const s = query.search.trim();
      conditions.push({
        OR: [
          { fullName: { contains: s, mode: "insensitive" } },
          { email: { contains: s, mode: "insensitive" } },
          { phone: { contains: s, mode: "insensitive" } },
          { registrationNumber: { contains: s, mode: "insensitive" } },
          { scholarNumber: { contains: s, mode: "insensitive" } },
          { enrollmentNumber: { contains: s, mode: "insensitive" } },
          { collegeName: { contains: s, mode: "insensitive" } },
          { institute: { contains: s, mode: "insensitive" } },
          { team: { name: { contains: s, mode: "insensitive" } } },
          {
            team: {
              members: {
                some: {
                  OR: [
                    { fullName: { contains: s, mode: "insensitive" } },
                    { email: { contains: s, mode: "insensitive" } },
                    { phone: { contains: s, mode: "insensitive" } },
                  ],
                },
              },
            },
          },
        ],
      });
    }

    if (conditions.length > 0) {
      where.AND = conditions;
    }

    return where;
  }

  /**
   * Retrieves paginated, filtered registrations.
   */
  public static async getRegistrations(
    currentUser: JwtUserPayload,
    query: AdminRegistrationQuery
  ): Promise<PaginatedResult<RegistrationDetail>> {
    const where = this.buildRegistrationWhere(currentUser, query);

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      prisma.registration.count({ where }),
      prisma.registration.findMany({
        where,
        include: {
          event: { include: { category: true } },
          team: { include: { members: true } },
          payment: true,
          selectedOptions: true,
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: items as unknown as RegistrationDetail[],
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Retrieves all matching registrations for CSV export without pagination truncation.
   */
  public static async getRegistrationsForExport(
    currentUser: JwtUserPayload,
    query: AdminRegistrationQuery
  ): Promise<RegistrationDetail[]> {
    const where = this.buildRegistrationWhere(currentUser, query);

    const items = await prisma.registration.findMany({
      where,
      include: {
        event: { include: { category: true } },
        team: { include: { members: true } },
        payment: true,
        selectedOptions: true,
      },
      orderBy: { createdAt: "desc" },
      take: 5000, // Safety cap to prevent memory exhaustion
    });

    return items as unknown as RegistrationDetail[];
  }

  /**
   * Protected permanent deletion of a registration.
   * Strictly Role.ADMIN only.
   * Guard: Cannot delete CONFIRMED or paid registration unless Cancelled/Rejected first.
   */
  public static async deleteRegistration(
    registrationId: string,
    currentUser: JwtUserPayload
  ): Promise<{ id: string; registrationNumber: string }> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError(
        "Access denied. Only Admins can permanently delete registrations.",
        403
      );
    }

    const reg = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: { team: true, payment: true },
    });

    if (!reg) {
      throw new HttpError("Registration not found.", 404);
    }

    if (
      reg.status === RegistrationStatus.CONFIRMED ||
      reg.payment?.status === PaymentStatus.SUCCESS
    ) {
      throw new HttpError(
        "Cannot delete an active or paid registration. Please Cancel or Reject it first.",
        400
      );
    }

    return await prisma.$transaction(async (tx) => {
      // If group registration with team, delete team (members cascade from team)
      if (reg.teamId) {
        await tx.registration.update({
          where: { id: registrationId },
          data: { teamId: null },
        });
        await tx.team.delete({ where: { id: reg.teamId } }).catch(() => null);
      }

      await tx.registration.delete({
        where: { id: registrationId },
      });

      return {
        id: reg.id,
        registrationNumber: reg.registrationNumber,
      };
    });
  }

  /**
   * Builds Prisma where input for pass purchases.
   */
  private static buildPassWhere(
    currentUser: JwtUserPayload,
    query: AdminPassPurchaseQuery
  ): Prisma.PassPurchaseWhereInput {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Pass management is Admin-only.", 403);
    }

    const where: Prisma.PassPurchaseWhereInput = {};

    if (query.passId && query.passId.trim() !== "") {
      where.passId = query.passId.trim();
    }

    if (query.participantCategory) {
      where.participantCategory = query.participantCategory;
    }

    const conditions: Prisma.PassPurchaseWhereInput[] = [];

    if (query.status) {
      const statusFilter = buildUnifiedPassStatusFilter(query.status);
      if (statusFilter) {
        conditions.push(statusFilter);
      }
    }

    if (query.paymentStatus) {
      conditions.push({ payment: { status: query.paymentStatus } });
    }

    if (query.startDate || query.endDate) {
      const dateRange = this.parseKolkataDateRange(query.startDate, query.endDate);
      if (dateRange) {
        conditions.push({ createdAt: dateRange });
      }
    }

    if (query.search && query.search.trim() !== "") {
      const s = query.search.trim();
      conditions.push({
        OR: [
          { fullName: { contains: s, mode: "insensitive" } },
          { email: { contains: s, mode: "insensitive" } },
          { phone: { contains: s, mode: "insensitive" } },
          { passNumber: { contains: s, mode: "insensitive" } },
          { collegeName: { contains: s, mode: "insensitive" } },
          { institute: { contains: s, mode: "insensitive" } },
          { course: { contains: s, mode: "insensitive" } },
          { referenceName: { contains: s, mode: "insensitive" } },
          {
            holders: {
              some: {
                OR: [
                  { fullName: { contains: s, mode: "insensitive" } },
                  { email: { contains: s, mode: "insensitive" } },
                  { phone: { contains: s, mode: "insensitive" } },
                ],
              },
            },
          },
        ],
      });
    }

    if (conditions.length > 0) {
      where.AND = conditions;
    }

    return where;
  }

  /**
   * Retrieves paginated, filtered pass purchases (Admin-only).
   */
  public static async getPassPurchases(
    currentUser: JwtUserPayload,
    query: AdminPassPurchaseQuery
  ): Promise<PaginatedResult<PassPurchaseDetail>> {
    const where = this.buildPassWhere(currentUser, query);

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      prisma.passPurchase.count({ where }),
      prisma.passPurchase.findMany({
        where,
        include: { pass: true, payment: true, holders: { orderBy: { holderIndex: "asc" } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: items.map((p) => this.sanitizePurchase(p)) as unknown as PassPurchaseDetail[],
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Retrieves all matching pass purchases for CSV export without pagination truncation.
   */
  public static async getPassPurchasesForExport(
    currentUser: JwtUserPayload,
    query: AdminPassPurchaseQuery
  ): Promise<PassPurchaseDetail[]> {
    const where = this.buildPassWhere(currentUser, query);

    const items = await prisma.passPurchase.findMany({
      where,
      include: { pass: true, payment: true, holders: { orderBy: { holderIndex: "asc" } } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    return items.map((p) => this.sanitizePurchase(p)) as unknown as PassPurchaseDetail[];
  }

  /**
   * Retrieves a single pass purchase by ID (Admin-only).
   */
  public static async getPassPurchaseById(
    id: string,
    currentUser: JwtUserPayload
  ): Promise<PassPurchaseDetail> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    const purchase = await prisma.passPurchase.findUnique({
      where: { id },
      include: { pass: true, payment: true, holders: { orderBy: { holderIndex: "asc" } } },
    });

    if (!purchase) {
      throw new HttpError("Pass purchase not found.", 404);
    }

    return this.sanitizePurchase(purchase) as unknown as PassPurchaseDetail;
  }

  /**
   * Updates pass purchase status (Admin-only).
   * Verified payment is strictly required before setting status to CONFIRMED.
   */
  public static async updatePassPurchaseStatus(
    id: string,
    newStatus: RegistrationStatus,
    currentUser: JwtUserPayload,
    providerVerificationFn?: (txnid: string) => Promise<{
      verified: boolean;
      status: string;
      amount: number;
      easepayid: string | null;
      rawResponse?: Record<string, any>;
      errorMessage?: string;
    }>
  ): Promise<PassPurchaseDetail> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    const purchase = await prisma.passPurchase.findUnique({
      where: { id },
      include: {
        pass: true,
        payment: true,
        holders: { orderBy: { holderIndex: "asc" } },
      },
    });

    if (!purchase) {
      throw new HttpError("Pass purchase not found.", 404);
    }

    // If attempting to confirm, perform authoritative payment verification
    let winningAttempt: any = null;
    if (newStatus === RegistrationStatus.CONFIRMED) {
      // 1. If already confirmed and payment is SUCCESS, return idempotently
      if (
        purchase.status === RegistrationStatus.CONFIRMED &&
        purchase.payment?.status === PaymentStatus.SUCCESS
      ) {
        return this.sanitizePurchase(purchase) as unknown as PassPurchaseDetail;
      }

      // 2. Perform authoritative multi-attempt verification
      const verification = await EasebuzzService.verifyOrderPayment(id, "PASS", providerVerificationFn);

      if (verification.decision === "ALREADY_CONFIRMED") {
        return this.sanitizePurchase(purchase) as unknown as PassPurchaseDetail;
      }

      if (!verification.eligible) {
        throw new HttpError(verification.message, 422);
      }

      winningAttempt = verification.winningAttempt;
    }

    await prisma.$transaction(async (tx) => {
      // 1. Update PassPurchase status
      const passPurchaseUpdateData: Prisma.PassPurchaseUpdateInput = {
        status: newStatus,
      };

      if (
        newStatus === RegistrationStatus.CONFIRMED &&
        winningAttempt &&
        purchase.finalAmount === null
      ) {
        passPurchaseUpdateData.finalAmount = winningAttempt.amount;
        passPurchaseUpdateData.unitPrice = winningAttempt.amount / Math.max(1, purchase.quantity || 1);
        passPurchaseUpdateData.subtotal = winningAttempt.amount;
        passPurchaseUpdateData.currency = "INR";
      }

      await tx.passPurchase.update({
        where: { id },
        data: passPurchaseUpdateData,
      });

      // 2. If CONFIRMED and winning attempt verified, reconcile Payment record
      if (newStatus === RegistrationStatus.CONFIRMED && winningAttempt && purchase.payment) {
        const priorHistory = Array.isArray((purchase.payment.gatewayResponse as any)?.history)
          ? (purchase.payment.gatewayResponse as any).history
          : [];

        const paymentUpdateData: Prisma.PaymentUpdateInput = {
          status: PaymentStatus.SUCCESS,
          amount: winningAttempt.amount,
          transactionId: winningAttempt.transactionId,
          gatewayReference: winningAttempt.easepayid || purchase.payment.gatewayReference,
          paidAt: winningAttempt.verifiedAt ? new Date(winningAttempt.verifiedAt) : new Date(),
          gatewayResponse: {
            ...(typeof purchase.payment.gatewayResponse === "object"
              ? (purchase.payment.gatewayResponse as any)
              : {}),
            history: priorHistory,
            manualVerificationAudit: {
              verifiedAt: new Date().toISOString(),
              adminId: currentUser.id,
              adminEmail: currentUser.email,
              winningTxnid: winningAttempt.transactionId,
              easepayid: winningAttempt.easepayid,
            },
          },
        };

        await tx.payment.update({
          where: { id: purchase.payment.id },
          data: paymentUpdateData,
        });
      }

      // 3. Provision QR tokens and ticket numbers for holders if CONFIRMED
      if (newStatus === RegistrationStatus.CONFIRMED) {
        await PassQrService.provisionPassHolders(id, tx);
      }
    });

    if (newStatus === RegistrationStatus.CONFIRMED) {
      const refreshed = await prisma.passPurchase.findUnique({
        where: { id },
        include: {
          pass: true,
          payment: true,
          holders: { orderBy: { holderIndex: "asc" } },
        },
      });

      // 1. Send Buyer Confirmation Email (if not already sent and payment is verified SUCCESS)
      if (
        refreshed &&
        !refreshed.confirmationEmailSent &&
        refreshed.payment?.status === PaymentStatus.SUCCESS
      ) {
        try {
          await emailService.sendPassConfirmation(refreshed.email, {
            ...refreshed,
            payment: {
              amount: refreshed.payment.amount,
              status: "SUCCESS",
              transactionId: refreshed.payment.transactionId,
              gatewayReference: refreshed.payment.gatewayReference,
              method: refreshed.payment.method,
              paidAt: refreshed.payment.paidAt,
            },
          });

          await prisma.passPurchase.update({
            where: { id: refreshed.id },
            data: {
              confirmationEmailSent: true,
              confirmationEmailSentAt: new Date(),
            },
          });
          console.log(`[AdminService] Buyer pass confirmation email sent for ${refreshed.passNumber}`);
        } catch (emailErr: any) {
          console.error(
            `[AdminService] Non-fatal: Buyer pass confirmation email failed for ${refreshed.passNumber}:`,
            emailErr?.message
          );
        }
      }

      // 2. Automatic Festival Pass QR Email Delivery Hook (Safe / Simulated when disabled)
      // Only trigger if any holder in this purchase has not yet received their QR email
      const unnotifiedHolders = (refreshed?.holders || []).filter((h) => !h.qrEmailSent);
      if (unnotifiedHolders.length > 0) {
        await PassQrEmailService.automaticDeliveryHook(id);
      }
    }

    return this.getPassPurchaseById(id, currentUser);
  }

  /**
   * Helper to determine whether an order has had any genuine payment attempt initiated.
   * An order has zero attempts if and only if it still possesses the initial reservation placeholder.
   */
  public static hasGenuinePaymentAttempt(payment: any): boolean {
    if (!payment) return false;

    const txnid = payment.transactionId || "";
    // 1. Transaction ID check: A genuine attempt replaces the TXN_INIT_ placeholder
    if (txnid && !txnid.startsWith("TXN_INIT_")) {
      return true;
    }

    // 2. Gateway reference check: Any gateway identifier indicates gateway interaction
    if (payment.gatewayReference !== null && payment.gatewayReference !== undefined && payment.gatewayReference !== "") {
      return true;
    }

    // 3. Status check: Any resolved non-PENDING status indicates an attempt was completed/failed
    if (payment.status !== PaymentStatus.PENDING) {
      return true;
    }

    // 4. Paid timestamp check
    if (payment.paidAt !== null && payment.paidAt !== undefined) {
      return true;
    }

    // 5. Gateway response inspection: Checks for currentAttempt or historical attempt records
    if (payment.gatewayResponse && typeof payment.gatewayResponse === "object") {
      const gw = payment.gatewayResponse;
      if (gw.currentAttempt !== null && gw.currentAttempt !== undefined) {
        return true;
      }
      if (Array.isArray(gw.history) && gw.history.length > 0) {
        return true;
      }
      if (gw.txnid && typeof gw.txnid === "string" && !gw.txnid.startsWith("TXN_INIT_")) {
        return true;
      }
      if (gw.easepayid) {
        return true;
      }
    }

    return false;
  }

  /**
   * Retrieves the active festival pass bulk discount rule (Admin-only).
   */
  public static async getBulkDiscountRule(
    currentUser: JwtUserPayload
  ): Promise<BulkDiscountRuleConfig> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    const rule = await prisma.passBulkDiscountRule.findUnique({
      where: { id: "active_bulk_discount" },
    });

    if (!rule) {
      return {
        id: "active_bulk_discount",
        isEnabled: false,
        minQuantity: 10,
        discountPercentage: 0,
        updatedBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    return {
      id: rule.id,
      isEnabled: rule.isEnabled,
      minQuantity: rule.minQuantity,
      discountPercentage: Number(rule.discountPercentage),
      updatedBy: rule.updatedBy,
      createdAt: rule.createdAt,
      updatedAt: rule.updatedAt,
    };
  }

  /**
   * Updates or activates the festival pass bulk discount rule (Admin-only).
   * Validates:
   * 1. Admin privileges required.
   * 2. isEnabled must be boolean.
   * 3. minQuantity must be integer between 2 and 10.
   * 4. discountPercentage must be greater than 0% and at most 90% (if isEnabled is true).
   */
  public static async updateBulkDiscountRule(
    input: UpdateBulkDiscountRuleInput,
    currentUser: JwtUserPayload
  ): Promise<BulkDiscountRuleConfig> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    if (typeof input.isEnabled !== "boolean") {
      throw new HttpError("isEnabled must be a boolean.", 400);
    }

    const minQty = input.minQuantity !== undefined ? Number(input.minQuantity) : 10;
    if (isNaN(minQty) || !Number.isInteger(minQty) || minQty < 2 || minQty > 10) {
      throw new HttpError("Minimum quantity must be an integer between 2 and 10.", 400);
    }

    const discountPct = input.discountPercentage !== undefined ? Number(input.discountPercentage) : 0;
    if (isNaN(discountPct) || !isFinite(discountPct)) {
      throw new HttpError("Discount percentage must be a valid number.", 400);
    }

    if (input.isEnabled) {
      if (discountPct <= 0 || discountPct > 90) {
        throw new HttpError("Discount percentage must be greater than 0% and at most 90%.", 400);
      }
    } else {
      if (discountPct < 0 || discountPct > 90) {
        throw new HttpError("Discount percentage must be between 0% and 90%.", 400);
      }
    }

    const updated = await prisma.passBulkDiscountRule.upsert({
      where: { id: "active_bulk_discount" },
      update: {
        isEnabled: input.isEnabled,
        minQuantity: minQty,
        discountPercentage: new Prisma.Decimal(discountPct),
        updatedBy: currentUser.email || currentUser.id || "ADMIN",
      },
      create: {
        id: "active_bulk_discount",
        isEnabled: input.isEnabled,
        minQuantity: minQty,
        discountPercentage: new Prisma.Decimal(discountPct),
        updatedBy: currentUser.email || currentUser.id || "ADMIN",
      },
    });

    return {
      id: updated.id,
      isEnabled: updated.isEnabled,
      minQuantity: updated.minQuantity,
      discountPercentage: Number(updated.discountPercentage),
      updatedBy: updated.updatedBy,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  /**
   * Protected permanent deletion of a pass purchase (Admin-only).
   * Guard: Cannot delete CONFIRMED or paid purchase unless Cancelled/Rejected first.
   */
  public static async deletePassPurchase(
    id: string,
    currentUser: JwtUserPayload
  ): Promise<{ id: string; passNumber: string }> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError(
        "Access denied. Only Admins can permanently delete pass purchases.",
        403
      );
    }

    const purchase = await prisma.passPurchase.findUnique({
      where: { id },
      include: { payment: true },
    });

    if (!purchase) {
      throw new HttpError("Pass purchase not found.", 404);
    }

    if (
      purchase.status === RegistrationStatus.CONFIRMED ||
      purchase.payment?.status === PaymentStatus.SUCCESS
    ) {
      throw new HttpError(
        "Cannot delete an active or paid pass purchase. Please Cancel or Reject it first.",
        400
      );
    }

    await prisma.passPurchase.delete({
      where: { id },
    });

    return {
      id: purchase.id,
      passNumber: purchase.passNumber,
    };
  }

  /**
   * Update the fee for an event (Admin ONLY)
   */
  public static async updateEventPrice(
    eventId: string,
    fee: number,
    currentUser: JwtUserPayload
  ): Promise<Event> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError(
        "Access denied. Only Administrators can update event prices.",
        403
      );
    }

    if (!eventId || typeof eventId !== "string" || eventId.trim() === "") {
      throw new HttpError("Event ID is required.", 400);
    }

    if (
      fee === undefined ||
      fee === null ||
      typeof fee !== "number" ||
      isNaN(fee) ||
      !isFinite(fee) ||
      fee < 0
    ) {
      throw new HttpError(
        "Invalid fee amount. Price must be a valid non-negative number.",
        400
      );
    }

    if (fee > 100000) {
      throw new HttpError(
        "Fee exceeds maximum permissible amount (₹1,00,000).",
        400
      );
    }

    const trimmedId = eventId.trim();
    const event = await prisma.event.findFirst({
      where: {
        OR: [{ id: trimmedId }, { slug: trimmedId }],
      },
    });

    if (!event) {
      throw new HttpError("Event not found.", 404);
    }

    const sanitizedFee = Math.round(fee * 100) / 100;

    const updatedEvent = await prisma.event.update({
      where: { id: event.id },
      data: { fee: sanitizedFee },
      include: {
        category: true,
      },
    });

    return updatedEvent;
  }

  /**
   * Update the price for a festival pass (Admin ONLY)
   */
  public static async updatePassPrice(
    passId: string,
    price: number | null,
    currentUser: JwtUserPayload
  ): Promise<Pass> {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError(
        "Access denied. Only Administrators can update festival pass prices.",
        403
      );
    }

    if (!passId || typeof passId !== "string" || passId.trim() === "") {
      throw new HttpError("Pass ID is required.", 400);
    }

    if (price !== null) {
      if (
        typeof price !== "number" ||
        isNaN(price) ||
        !isFinite(price) ||
        price < 0
      ) {
        throw new HttpError(
          "Invalid pass price. Price must be a valid non-negative number or null.",
          400
        );
      }

      if (price > 100000) {
        throw new HttpError(
          "Pass price exceeds maximum permissible amount (₹1,00,000).",
          400
        );
      }
    }

    const trimmedId = passId.trim();
    const pass = await prisma.pass.findFirst({
      where: {
        OR: [{ id: trimmedId }, { slug: trimmedId }],
      },
    });

    if (!pass) {
      throw new HttpError("Festival pass not found.", 404);
    }

    const sanitizedPrice = price !== null ? Math.round(price * 100) / 100 : null;

    const updatedPass = await prisma.pass.update({
      where: { id: pass.id },
      data: { price: sanitizedPrice },
    });

    return updatedPass;
  }

  /**
   * Helper to strip raw qrToken from PassHolder objects before returning to admin clients.
   * Exposes hasQr boolean instead to protect raw qrToken.
   */
  public static sanitizePurchase<T extends { holders?: any[] }>(purchase: T): T {
    if (!purchase || !purchase.holders) return purchase;
    return {
      ...purchase,
      holders: purchase.holders.map((h: any) => {
        const { qrToken, ...rest } = h;
        return {
          ...rest,
          hasQr: !!qrToken,
        };
      }),
    };
  }

  /**
   * Dispatches (or simulates) QR delivery for an individual PassHolder.
   * Strictly Role.ADMIN only.
   * Supports optional custom recipient override and isResend flag.
   */
  public static async sendPassHolderQr(
    holderId: string,
    currentUser: JwtUserPayload,
    options?: {
      customRecipientEmail?: string;
      recipientEmail?: string;
      isResend?: boolean;
    }
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }
    const isResend = Boolean(options?.isResend);
    const resolvedCustomEmail = options?.customRecipientEmail || options?.recipientEmail;
    return await PassQrEmailService.deliverPassHolderQrEmail(holderId, {
      customRecipientEmail: resolvedCustomEmail,
      isResend,
      deliveryMethod: isResend ? "RESEND" : "MANUAL",
    });
  }

  // Alias for backward compatibility
  public static async simulateSendPassHolderQr(
    holderId: string,
    currentUser: JwtUserPayload,
    options?: {
      customRecipientEmail?: string;
      recipientEmail?: string;
      isResend?: boolean;
    }
  ) {
    return await this.sendPassHolderQr(holderId, currentUser, options);
  }

  /**
   * Bulk order delivery: Dispatches (or simulates) QR delivery for all PassHolders
   * in a given order.
   * Strictly Role.ADMIN only.
   */
  public static async sendOrderAllQr(
    purchaseId: string,
    currentUser: JwtUserPayload
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }
    return await PassQrEmailService.deliverOrderAllQrEmails(purchaseId, {
      deliveryMethod: "MANUAL",
    });
  }

  // Alias for backward compatibility
  public static async simulateSendOrderAllQr(
    purchaseId: string,
    currentUser: JwtUserPayload
  ) {
    return await this.sendOrderAllQr(purchaseId, currentUser);
  }

  /**
   * Retrieves paginated, filtered Festival Pass entry records for Admin Monitoring.
   * Strictly Role.ADMIN only.
   */
  public static async getPassEntries(
    currentUser: JwtUserPayload,
    query: {
      page?: number;
      limit?: number;
      day?: number;
      gate?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
      entryType?: string;
    }
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));

    const cleanType = (query.entryType || "").trim().toLowerCase();
    const includePass = !cleanType || cleanType === "all" || cleanType === "festival" || cleanType === "festival_pass";
    const includeEvent =
      !cleanType ||
      cleanType === "all" ||
      cleanType === "event" ||
      cleanType === "event_entry" ||
      cleanType === "cultural-12" ||
      cleanType === "cultural-11" ||
      cleanType === "standup" ||
      cleanType === "magic";

    const passWhere: Prisma.PassEntryWhereInput = {};
    const eventWhere: Prisma.EventEntryWhereInput = {};

    // 1. Date Range Filter (Asia/Kolkata timezone)
    if (query.startDate || query.endDate) {
      const entryRange = this.parseKolkataDateRange(query.startDate, query.endDate);
      if (entryRange) {
        passWhere.enteredAt = entryRange;
        eventWhere.enteredAt = entryRange;
      }
    }

    // 2. Specific Event Filter (from entryType)
    if (cleanType === "cultural-12" || cleanType === "standup") {
      eventWhere.eventId = "cultural-12";
    } else if (cleanType === "cultural-11" || cleanType === "magic") {
      eventWhere.eventId = "cultural-11";
    }

    // 3. Day Filter
    if (typeof query.day === "number" && !isNaN(query.day)) {
      passWhere.day = query.day;
      if (query.day === 1) {
        // Day 1 has Standup Comedy (28 Oct 2026)
        if (!eventWhere.eventId) {
          eventWhere.eventId = "cultural-12";
        }
      } else if (query.day === 3) {
        // Day 3 has Magic Show (30 Oct 2026)
        if (!eventWhere.eventId) {
          eventWhere.eventId = "cultural-11";
        }
      } else {
        // Day 2 or any other day: no event entries
        eventWhere.id = "NONE";
      }
    }

    // 4. Gate Filter
    if (query.gate && query.gate.trim() && query.gate !== "all") {
      const gateStr = query.gate.trim();
      passWhere.gate = gateStr;
      eventWhere.gate = gateStr;
    }

    // 5. Search Filter
    if (query.search && query.search.trim()) {
      const search = query.search.trim();
      passWhere.passHolder = {
        OR: [
          { fullName: { contains: search, mode: "insensitive" } },
          { ticketNumber: { contains: search, mode: "insensitive" } },
          { passPurchase: { passNumber: { contains: search, mode: "insensitive" } } },
        ],
      };

      eventWhere.OR = [
        { registration: { fullName: { contains: search, mode: "insensitive" } } },
        { registration: { registrationNumber: { contains: search, mode: "insensitive" } } },
        { registration: { email: { contains: search, mode: "insensitive" } } },
        { event: { name: { contains: search, mode: "insensitive" } } },
        { gate: { contains: search, mode: "insensitive" } },
        { scannedBy: { contains: search, mode: "insensitive" } },
        { scannerId: { contains: search, mode: "insensitive" } },
      ];
    }

    // Query counts, summary totals, and paginated records in parallel
    const [
      passTotal,
      eventTotal,
      passTotalAll,
      passDay1Count,
      passDay2Count,
      passDay3Count,
      eventTotalAll,
      eventStandupCount,
      eventMagicCount,
      passGatesGroup,
      eventGatesGroup,
      passItems,
      eventItems,
    ] = await Promise.all([
      includePass ? prisma.passEntry.count({ where: passWhere }) : 0,
      includeEvent ? prisma.eventEntry.count({ where: eventWhere }) : 0,
      prisma.passEntry.count(),
      prisma.passEntry.count({ where: { day: 1 } }),
      prisma.passEntry.count({ where: { day: 2 } }),
      prisma.passEntry.count({ where: { day: 3 } }),
      prisma.eventEntry.count(),
      prisma.eventEntry.count({ where: { eventId: "cultural-12" } }),
      prisma.eventEntry.count({ where: { eventId: "cultural-11" } }),
      prisma.passEntry.groupBy({
        by: ["gate"],
        _count: { id: true },
      }),
      prisma.eventEntry.groupBy({
        by: ["gate"],
        _count: { id: true },
      }),
      includePass
        ? prisma.passEntry.findMany({
            where: passWhere,
            take: page * limit,
            orderBy: { enteredAt: "desc" },
            select: {
              id: true,
              day: true,
              enteredAt: true,
              gate: true,
              scannerId: true,
              scannedBy: true,
              passHolder: {
                select: {
                  id: true,
                  fullName: true,
                  ticketNumber: true,
                  passPurchase: {
                    select: {
                      id: true,
                      passNumber: true,
                      status: true,
                    },
                  },
                },
              },
            },
          })
        : [],
      includeEvent
        ? prisma.eventEntry.findMany({
            where: eventWhere,
            take: page * limit,
            orderBy: { enteredAt: "desc" },
            select: {
              id: true,
              eventId: true,
              enteredAt: true,
              gate: true,
              scannerId: true,
              scannedBy: true,
              event: {
                select: {
                  id: true,
                  name: true,
                  date: true,
                  venue: true,
                },
              },
              registration: {
                select: {
                  id: true,
                  registrationNumber: true,
                  fullName: true,
                  email: true,
                  status: true,
                },
              },
            },
          })
        : [],
    ]);

    // Map PassEntry items to unified schema
    const mappedPassEntries = passItems.map((p) => ({
      id: p.id,
      entryType: "FESTIVAL_PASS" as const,
      day: p.day,
      enteredAt: p.enteredAt.toISOString(),
      gate: p.gate,
      scannerId: p.scannerId,
      scannedBy: p.scannedBy,
      eventName: "Festival Pass",
      passHolder: {
        id: p.passHolder.id,
        fullName: p.passHolder.fullName,
        ticketNumber: p.passHolder.ticketNumber,
        passPurchase: {
          id: p.passHolder.passPurchase.id,
          passNumber: p.passHolder.passPurchase.passNumber,
          status: p.passHolder.passPurchase.status,
        },
      },
    }));

    // Map EventEntry items to unified schema
    const mappedEventEntries = eventItems.map((e) => {
      const eventDay = e.eventId === "cultural-12" ? 1 : e.eventId === "cultural-11" ? 3 : 1;
      const isStandup = e.eventId === "cultural-12";
      const displayName = isStandup ? "Standup Comedy Pass" : "Magic Show Pass";

      return {
        id: e.id,
        entryType: "EVENT_ENTRY" as const,
        day: eventDay,
        enteredAt: e.enteredAt.toISOString(),
        gate: e.gate,
        scannerId: e.scannerId,
        scannedBy: e.scannedBy,
        eventName: e.event?.name || displayName,
        eventRegistration: {
          id: e.registration.id,
          registrationNumber: e.registration.registrationNumber,
          fullName: e.registration.fullName,
          email: e.registration.email,
          eventId: e.eventId,
          eventName: e.event?.name || displayName,
          eventDate: e.event?.date || "",
          eventVenue: e.event?.venue || "",
          status: e.registration.status,
        },
        passHolder: {
          id: e.registration.id,
          fullName: e.registration.fullName,
          ticketNumber: e.registration.registrationNumber,
          passPurchase: {
            id: e.registration.id,
            passNumber: displayName,
            status: e.registration.status,
          },
        },
      };
    });

    // Merge and sort combined records strictly by enteredAt descending
    const combined = [...mappedPassEntries, ...mappedEventEntries].sort((a, b) => {
      return new Date(b.enteredAt).getTime() - new Date(a.enteredAt).getTime();
    });

    const startIndex = (page - 1) * limit;
    const paginatedEntries = combined.slice(startIndex, startIndex + limit);
    const total = passTotal + eventTotal;

    // Combined Gate Breakdown (combining PassEntry and EventEntry gates without double-counting)
    const gateMap = new Map<string, number>();
    for (const g of passGatesGroup) {
      if (g.gate) gateMap.set(g.gate, (gateMap.get(g.gate) || 0) + g._count.id);
    }
    for (const g of eventGatesGroup) {
      if (g.gate) gateMap.set(g.gate, (gateMap.get(g.gate) || 0) + g._count.id);
    }
    const gateBreakdown = Array.from(gateMap.entries()).map(([gate, count]) => ({
      gate,
      count,
    }));

    return {
      entries: paginatedEntries,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
      summary: {
        totalAll: passTotalAll + eventTotalAll,
        day1Count: passDay1Count + eventStandupCount,
        day2Count: passDay2Count,
        day3Count: passDay3Count + eventMagicCount,
        festivalPassCount: passTotalAll,
        eventEntryCount: eventTotalAll,
        standupCount: eventStandupCount,
        magicCount: eventMagicCount,
        gates: gateBreakdown,
      },
    };
  }

  /**
   * Retrieves paginated, filtered PassHolders for Admin QR Delivery management.
   * Strictly Role.ADMIN only.
   */
  public static async getPassHolders(
    currentUser: JwtUserPayload,
    query: {
      page?: number;
      limit?: number;
      search?: string;
      filter?: string; // "all" | "qr_ready" | "missing_email" | "confirmed" | "unconfirmed"
      status?: string; // pass purchase status filter
      emailSentFrom?: string;
      emailSentTo?: string;
    }
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.PassHolderWhereInput = {};

    if (query.emailSentFrom || query.emailSentTo) {
      const emailRange = this.parseKolkataDateRange(query.emailSentFrom, query.emailSentTo);
      if (emailRange) {
        where.qrEmailSent = true;
        where.qrEmailSentAt = {
          not: null,
          ...emailRange,
        };
      }
    }

    const passPurchaseWhere: Prisma.PassPurchaseWhereInput = {};

    if (query.status && query.status.trim() !== "all") {
      passPurchaseWhere.status = query.status.trim() as RegistrationStatus;
    }

    if (query.filter && query.filter !== "all") {
      switch (query.filter) {
        case "qr_pending":
          where.isActive = true;
          where.ticketNumber = { not: null };
          where.qrToken = { not: null };
          where.email = { contains: "@" };
          where.qrEmailSent = false;
          passPurchaseWhere.status = RegistrationStatus.CONFIRMED;
          break;
        case "qr_sent":
          where.qrEmailSent = true;
          break;
        case "qr_ready":
          where.isActive = true;
          where.ticketNumber = { not: null };
          where.qrToken = { not: null };
          where.email = { contains: "@" };
          passPurchaseWhere.status = RegistrationStatus.CONFIRMED;
          break;
        case "not_eligible":
        case "missing_email":
          where.OR = [
            { email: "" },
            { NOT: { email: { contains: "@" } } },
            { isActive: false },
            { ticketNumber: null },
            { qrToken: null },
            { passPurchase: { status: { not: RegistrationStatus.CONFIRMED } } },
          ];
          break;
        case "confirmed":
          passPurchaseWhere.status = RegistrationStatus.CONFIRMED;
          break;
        case "unconfirmed":
          passPurchaseWhere.status = { not: RegistrationStatus.CONFIRMED };
          break;
        default:
          break;
      }
    }

    if (Object.keys(passPurchaseWhere).length > 0) {
      where.passPurchase = passPurchaseWhere;
    }

    if (query.search && query.search.trim() !== "") {
      const s = query.search.trim();
      const searchConditions: Prisma.PassHolderWhereInput[] = [
        { fullName: { contains: s, mode: "insensitive" } },
        { email: { contains: s, mode: "insensitive" } },
        { phone: { contains: s, mode: "insensitive" } },
        { ticketNumber: { contains: s, mode: "insensitive" } },
        { passPurchase: { passNumber: { contains: s, mode: "insensitive" } } },
      ];

      if (where.OR) {
        where.AND = [{ OR: searchConditions }, { OR: where.OR }];
        delete where.OR;
      } else {
        where.OR = searchConditions;
      }
    }

    const [
      total,
      holders,
      totalHolders,
      qrReadyCount,
      qrEmailsSentCount,
      qrPendingCount,
      missingEmailCount,
      confirmedCount,
    ] = await Promise.all([
      prisma.passHolder.count({ where }),
      prisma.passHolder.findMany({
        where,
        include: {
          passPurchase: {
            select: {
              id: true,
              passNumber: true,
              status: true,
              createdAt: true,
              pass: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { holderIndex: "asc" }],
        skip,
        take: limit,
      }),
      prisma.passHolder.count(),
      prisma.passHolder.count({
        where: {
          isActive: true,
          ticketNumber: { not: null },
          qrToken: { not: null },
          email: { contains: "@" },
          passPurchase: { status: RegistrationStatus.CONFIRMED },
        },
      }),
      prisma.passHolder.count({
        where: {
          qrEmailSent: true,
        },
      }),
      prisma.passHolder.count({
        where: {
          isActive: true,
          ticketNumber: { not: null },
          qrToken: { not: null },
          email: { contains: "@" },
          qrEmailSent: false,
          passPurchase: { status: RegistrationStatus.CONFIRMED },
        },
      }),
      prisma.passHolder.count({
        where: {
          OR: [
            { email: "" },
            { NOT: { email: { contains: "@" } } },
          ],
        },
      }),
      prisma.passHolder.count({
        where: {
          passPurchase: { status: RegistrationStatus.CONFIRMED },
        },
      }),
    ]);

    const sanitizedHolders = holders.map((h) => {
      const { qrToken, ...rest } = h;
      const isValidEmail = PassQrEmailService.isValidEmail(h.email);
      const isQrReady = Boolean(
        h.passPurchase.status === RegistrationStatus.CONFIRMED &&
          h.isActive &&
          h.ticketNumber &&
          qrToken &&
          isValidEmail
      );
      return {
        ...rest,
        hasQr: Boolean(qrToken),
        isQrReady,
      };
    });

    return {
      holders: sanitizedHolders,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      summary: {
        totalHolders,
        qrReadyCount,
        qrEmailsSentCount,
        qrPendingCount,
        missingEmailCount,
        confirmedCount,
      },
    };
  }

  /**
   * Bulk delivers QR emails to selected PassHolders by ID.
   * Strictly Role.ADMIN only.
   */
  public static async bulkSendPassHoldersQr(
    currentUser: JwtUserPayload,
    holderIds: string[]
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }
    if (!Array.isArray(holderIds) || holderIds.length === 0) {
      throw new HttpError("No pass holders selected.", 400);
    }

    const results: Array<{
      holderId: string;
      holderName?: string;
      email?: string;
      ticketNumber?: string | null;
      success: boolean;
      status: string;
      message: string;
    }> = [];

    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const id of holderIds) {
      try {
        const res = await PassQrEmailService.deliverPassHolderQrEmail(id, {
          deliveryMethod: "BULK_MANUAL",
        });
        if (res.success) {
          sent++;
          results.push({
            holderId: id,
            holderName: res.holderName,
            email: res.recipient,
            ticketNumber: res.ticketNumber,
            success: true,
            status: res.status,
            message: res.message,
          });
        } else {
          failed++;
          results.push({
            holderId: id,
            holderName: res.holderName,
            email: res.recipient,
            ticketNumber: res.ticketNumber,
            success: false,
            status: res.status,
            message: res.message,
          });
        }
      } catch (err: any) {
        failed++;
        results.push({
          holderId: id,
          success: false,
          status: "FAILED",
          message: err.message || "Failed to process QR email",
        });
      }
    }

    const deliveryEnabled = isQrEmailDeliveryEnabled();

    return {
      success: true,
      simulated: !deliveryEnabled,
      total: holderIds.length,
      sent,
      failed,
      skipped,
      message: deliveryEnabled
        ? `Bulk dispatch completed: ${sent} sent, ${failed} failed.`
        : `Email delivery disabled. Simulated dispatch completed for ${sent} holder(s), ${failed} failed.`,
      details: results,
    };
  }

  /**
   * Bulk delivers QR emails to ALL eligible confirmed PassHolders.
   * Strictly Role.ADMIN only.
   */
  public static async sendAllEligiblePassHoldersQr(currentUser: JwtUserPayload) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }

    const candidates = await prisma.passHolder.findMany({
      where: {
        isActive: true,
        ticketNumber: { not: null },
        qrToken: { not: null },
        passPurchase: {
          status: RegistrationStatus.CONFIRMED,
        },
      },
      include: {
        passPurchase: {
          select: {
            id: true,
            passNumber: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const eligibleHolders = candidates.filter((h) =>
      PassQrEmailService.isValidEmail(h.email)
    );

    if (eligibleHolders.length === 0) {
      return {
        success: true,
        totalEligible: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        simulated: !isQrEmailDeliveryEnabled(),
        message: "No eligible confirmed pass holders found for QR delivery.",
        details: [],
      };
    }

    const results: Array<{
      holderId: string;
      holderName: string;
      email: string;
      ticketNumber: string | null;
      success: boolean;
      status: string;
      message: string;
    }> = [];

    let sent = 0;
    let failed = 0;

    for (const h of eligibleHolders) {
      try {
        const res = await PassQrEmailService.deliverPassHolderQrEmail(h.id, {
          deliveryMethod: "BULK_MANUAL",
        });
        if (res.success) {
          sent++;
          results.push({
            holderId: h.id,
            holderName: res.holderName,
            email: res.recipient,
            ticketNumber: res.ticketNumber,
            success: true,
            status: res.status,
            message: res.message,
          });
        } else {
          failed++;
          results.push({
            holderId: h.id,
            holderName: res.holderName,
            email: res.recipient,
            ticketNumber: res.ticketNumber,
            success: false,
            status: res.status,
            message: res.message,
          });
        }
      } catch (err: any) {
        failed++;
        results.push({
          holderId: h.id,
          holderName: h.fullName,
          email: h.email,
          ticketNumber: h.ticketNumber,
          success: false,
          status: "FAILED",
          message: err.message || "Failed to process QR email",
        });
      }
    }

    const deliveryEnabled = isQrEmailDeliveryEnabled();

    return {
      success: true,
      simulated: !deliveryEnabled,
      totalEligible: eligibleHolders.length,
      sent,
      failed,
      skipped: candidates.length - eligibleHolders.length,
      message: deliveryEnabled
        ? `Delivered QR emails to ${sent} eligible holder(s). ${failed} failed.`
        : `Email delivery disabled. Simulated QR delivery to ${sent} eligible holder(s). ${failed} failed.`,
      details: results,
    };
  }

  /**
   * Recovers/Finds an existing confirmed Festival Pass by Order ID (passNumber).
   * Feature #7: Reuses the EXISTING pass, holder, and qrToken without regenerating anything.
   * Strictly Role.ADMIN only.
   */
  public static async recoverPassByOrderId(
    orderId: string,
    currentUser: JwtUserPayload
  ) {
    if (currentUser.role !== "ADMIN") {
      throw new HttpError("Access Denied: Only administrators can recover pass QR credentials.", 403);
    }

    const cleanOrderId = String(orderId || "").trim().toUpperCase();
    if (!cleanOrderId) {
      throw new HttpError("Please provide a valid Order ID to look up.", 400);
    }

    const purchase = await prisma.passPurchase.findFirst({
      where: {
        OR: [
          { passNumber: cleanOrderId },
          { passNumber: { equals: cleanOrderId, mode: "insensitive" } },
        ],
      },
      include: {
        pass: true,
        holders: {
          orderBy: { holderIndex: "asc" },
        },
        payment: true,
      },
    });

    if (!purchase) {
      throw new HttpError(`No pass found with Order ID "${cleanOrderId}". Please verify the Order ID.`, 404);
    }

    if (purchase.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Pass purchase with Order ID "${purchase.passNumber}" is ${purchase.status}. QR recovery is only permitted for CONFIRMED passes.`,
        400
      );
    }

    if (!purchase.holders || purchase.holders.length === 0) {
      throw new HttpError(`No pass holders found associated with Order ID "${purchase.passNumber}".`, 404);
    }

    const validHolders = purchase.holders.filter((h) => Boolean(h.qrToken));
    if (validHolders.length === 0) {
      throw new HttpError(
        `Pass with Order ID "${purchase.passNumber}" does not have a provisioned QR token.`,
        400
      );
    }

    return {
      id: purchase.id,
      orderId: purchase.passNumber,
      orderSource: purchase.orderSource,
      status: purchase.status,
      fullName: purchase.fullName,
      email: purchase.email,
      phone: purchase.phone,
      participantCategory: purchase.participantCategory,
      collegeName: purchase.collegeName,
      passName: purchase.pass?.name || "Festival Pass",
      createdAt: purchase.createdAt,
      holders: purchase.holders.map((h) => {
        const { qrToken, ...rest } = h;
        const isValidEmail = PassQrEmailService.isValidEmail(h.email);
        const isQrReady = Boolean(qrToken && h.isActive && isValidEmail);
        return {
          ...rest,
          hasQr: Boolean(qrToken),
          isQrReady,
          isValidEmail,
        };
      }),
    };
  }

  /* ═══════════════════════════════════════════════════════════════
     EVENT QR DELIVERY & ENTRY MANAGEMENT (Standup & Magic Show)
     ═══════════════════════════════════════════════════════════════ */

  /**
   * Retrieves paginated, searchable registrations for Standup Comedy & Magic Show
   * with QR availability and entry status.
   */
  public static async getEventRegistrationsForQr(
    currentUser: JwtUserPayload,
    query: {
      page?: number;
      limit?: number;
      search?: string;
      eventId?: string;
      status?: string;
    }
  ) {
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ORGANIZER) {
      throw new HttpError("Access denied. Admin or Organizer privileges required.", 403);
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const skip = (page - 1) * limit;

    // Filter restricted strictly to supported events
    let targetEventIds: string[] = [...EVENT_QR_SUPPORTED_IDS];
    if (query.eventId && query.eventId.trim()) {
      const cleanEventId = query.eventId.trim();
      if (isEventQrSupported(cleanEventId)) {
        targetEventIds = [cleanEventId];
      }
    }

    const where: Prisma.RegistrationWhereInput = {
      eventId: { in: targetEventIds },
    };

    if (query.status && query.status.trim()) {
      const s = query.status.trim().toUpperCase();
      if (["CONFIRMED", "PENDING", "CANCELLED", "REJECTED"].includes(s)) {
        where.status = s as RegistrationStatus;
      }
    }

    if (query.search && query.search.trim()) {
      const search = query.search.trim();
      where.OR = [
        { registrationNumber: { contains: search, mode: "insensitive" } },
        { fullName: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ];
    }

    const [items, total, standupCount, magicCount, confirmedCount, withQrCount, enteredCount] =
      await Promise.all([
        prisma.registration.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            event: { select: { id: true, name: true, date: true, time: true, venue: true } },
            payment: { select: { id: true, amount: true, status: true, transactionId: true } },
            eventEntry: { select: { id: true, enteredAt: true, gate: true, scannedBy: true } },
          },
        }),
        prisma.registration.count({ where }),
        prisma.registration.count({ where: { eventId: "cultural-12" } }),
        prisma.registration.count({ where: { eventId: "cultural-11" } }),
        prisma.registration.count({ where: { eventId: { in: targetEventIds }, status: RegistrationStatus.CONFIRMED } }),
        prisma.registration.count({ where: { eventId: { in: targetEventIds }, qrToken: { not: null } } }),
        prisma.eventEntry.count({ where: { eventId: { in: targetEventIds } } }),
      ]);

    const sanitizedItems = items.map((r) => {
      const isValidEmail = EventQrEmailService.isValidEmail(r.email);
      const hasQr = Boolean(r.qrToken);
      const isQrReady = Boolean(hasQr && r.isActive && r.status === RegistrationStatus.CONFIRMED && isValidEmail);

      return {
        id: r.id,
        registrationNumber: r.registrationNumber,
        fullName: r.fullName,
        email: r.email,
        phone: r.phone,
        participantCategory: r.participantCategory,
        collegeName: r.collegeName,
        status: r.status,
        isActive: r.isActive,
        eventId: r.eventId,
        eventName: r.event?.name || "Festival Event",
        eventDate: r.event?.date || "",
        eventTime: r.event?.time || "",
        eventVenue: r.event?.venue || "",
        hasQr,
        isQrReady,
        isValidEmail,
        hasEntered: Boolean(r.eventEntry),
        enteredAt: r.eventEntry?.enteredAt || null,
        entryGate: r.eventEntry?.gate || null,
        scannedBy: r.eventEntry?.scannedBy || null,
        paymentStatus: r.payment?.status || null,
        qrEmailSent: r.qrEmailSent,
        qrEmailSentAt: r.qrEmailSentAt,
        createdAt: r.createdAt,
      };
    });

    return {
      items: sanitizedItems,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
      stats: {
        totalRegistrations: total,
        standupCount,
        magicCount,
        confirmedCount,
        withQrCount,
        enteredCount,
      },
    };
  }

  /**
   * Retrieves rendered QR code for an event registration.
   */
  public static async getEventRegistrationQr(
    registrationId: string,
    currentUser: JwtUserPayload
  ) {
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ORGANIZER) {
      throw new HttpError("Access denied. Admin or Organizer privileges required.", 403);
    }
    return await EventQrService.getEventRegistrationQr(registrationId);
  }

  /**
   * Dispatches individual Event QR email.
   */
  public static async sendEventRegistrationQr(
    registrationId: string,
    currentUser: JwtUserPayload,
    options?: {
      customRecipientEmail?: string;
      isResend?: boolean;
    }
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }
    return await EventQrEmailService.deliverEventRegistrationQrEmail(registrationId, options);
  }

  /**
   * Dispatches bulk Event QR emails for Standup Comedy, Magic Show, or both.
   */
  public static async bulkSendEventQr(
    currentUser: JwtUserPayload,
    options?: {
      eventIds?: string[];
    }
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }
    return await EventQrEmailService.deliverBulkEventQrEmails(options?.eventIds);
  }

  /**
   * Runs idempotent backfill for existing confirmed registrations.
   */
  public static async backfillEventQr(
    currentUser: JwtUserPayload,
    options?: {
      eventIds?: string[];
    }
  ) {
    if (currentUser.role !== Role.ADMIN) {
      throw new HttpError("Access denied. Admin privileges required.", 403);
    }
    return await EventQrService.backfillEventQrTokens(options?.eventIds);
  }

  /**
   * Validates and records event entry for Admin Scanner.
   */
  public static async scanEventTicket(
    currentUser: JwtUserPayload,
    params: {
      tokenOrTicket: string;
      eventId: string;
      gate?: string;
    }
  ) {
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ORGANIZER) {
      throw new HttpError("Access denied. Admin or Organizer privileges required.", 403);
    }
    return await EventEntryService.validateAndRecordEntry({
      tokenOrTicket: params.tokenOrTicket,
      eventId: params.eventId,
      gate: params.gate,
      scannerUser: {
        id: currentUser.id,
        email: currentUser.email,
        name: currentUser.email.split("@")[0],
        role: currentUser.role,
      },
    });
  }

  /**
   * Retrieves entry statistics for an event gate.
   */
  public static async getEventScannerStats(
    currentUser: JwtUserPayload,
    eventId: string
  ) {
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ORGANIZER) {
      throw new HttpError("Access denied. Admin or Organizer privileges required.", 403);
    }
    return await EventEntryService.getEventScannerStats(eventId);
  }
}
