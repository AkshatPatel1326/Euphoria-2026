import type { Response, NextFunction } from "express";
import { AdminService } from "./admin.service";
import type {
  AuthenticatedRequest,
  AdminRegistrationQuery,
  AdminPassPurchaseQuery,
} from "../../types";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, Role } from "../../../generated/prisma/client";
import { PassQrService } from "../passes/pass-qr.service";
import { PassEntryService } from "../passes/pass-entry.service";
import { SponsoredPassService } from "../passes/sponsored-pass.service";
import { SponsoredPassQueueService } from "../passes/sponsored-pass-queue.service";
import { ManualPassService } from "../passes/manual-pass.service";
import { prisma } from "../../lib/prisma";
import bcrypt from "bcryptjs";

/**
 * Controller retrieving aggregated admin metrics
 * GET /api/admin/overview
 */
export const getOverviewStatsHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const stats = await AdminService.getOverviewStats(req.user);

    res.status(200).json({
      status: "success",
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving paginated, filtered event registrations
 * GET /api/admin/registrations
 */
export const getRegistrationsHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const query: AdminRegistrationQuery = {
      search: req.query.search as string | undefined,
      eventId: req.query.eventId as string | undefined,
      categoryId: req.query.categoryId as string | undefined,
      status: req.query.status as any,
      paymentStatus: req.query.paymentStatus as any,
      participantCategory: req.query.participantCategory as any,
      page: req.query.page ? parseInt(req.query.page as string, 10) : 1,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 20,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    };

    const result = await AdminService.getRegistrations(req.user, query);

    res.status(200).json({
      status: "success",
      data: {
        registrations: result.items,
        pagination: result.pagination,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving full filtered registrations dataset for CSV export
 * GET /api/admin/registrations/export
 */
export const exportRegistrationsHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const query: AdminRegistrationQuery = {
      search: req.query.search as string | undefined,
      eventId: req.query.eventId as string | undefined,
      categoryId: req.query.categoryId as string | undefined,
      status: req.query.status as any,
      paymentStatus: req.query.paymentStatus as any,
      participantCategory: req.query.participantCategory as any,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    };

    const registrations = await AdminService.getRegistrationsForExport(
      req.user,
      query
    );

    res.status(200).json({
      status: "success",
      count: registrations.length,
      data: { registrations },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller permanently deleting a registration (Admin-only, guarded)
 * DELETE /api/admin/registrations/:id
 */
export const deleteRegistrationHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const registrationId = req.params.id as string;
    const result = await AdminService.deleteRegistration(
      registrationId,
      req.user
    );

    res.status(200).json({
      status: "success",
      message: `Registration ${result.registrationNumber} permanently deleted.`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving paginated, filtered festival pass purchases (Admin-only)
 * GET /api/admin/pass-purchases
 */
export const getPassPurchasesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const query: AdminPassPurchaseQuery = {
      search: req.query.search as string | undefined,
      passId: req.query.passId as string | undefined,
      status: req.query.status as any,
      paymentStatus: req.query.paymentStatus as any,
      participantCategory: req.query.participantCategory as any,
      page: req.query.page ? parseInt(req.query.page as string, 10) : 1,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 20,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    };

    const result = await AdminService.getPassPurchases(req.user, query);

    res.status(200).json({
      status: "success",
      data: {
        passPurchases: result.items,
        pagination: result.pagination,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving full filtered pass purchases dataset for CSV export (Admin-only)
 * GET /api/admin/pass-purchases/export
 */
export const exportPassPurchasesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const query: AdminPassPurchaseQuery = {
      search: req.query.search as string | undefined,
      passId: req.query.passId as string | undefined,
      status: req.query.status as any,
      paymentStatus: req.query.paymentStatus as any,
      participantCategory: req.query.participantCategory as any,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    };

    const passPurchases = await AdminService.getPassPurchasesForExport(
      req.user,
      query
    );

    res.status(200).json({
      status: "success",
      count: passPurchases.length,
      data: { passPurchases },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving single pass purchase by ID (Admin-only)
 * GET /api/admin/pass-purchases/:id
 */
export const getPassPurchaseByIdHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const purchase = await AdminService.getPassPurchaseById(
      req.params.id as string,
      req.user
    );

    res.status(200).json({
      status: "success",
      data: { passPurchase: purchase },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller updating pass purchase status (Admin-only)
 * PATCH /api/admin/pass-purchases/:id/status
 */
export const updatePassPurchaseStatusHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { status } = req.body;
    if (!status || !Object.values(RegistrationStatus).includes(status)) {
      throw new HttpError(
        `Invalid status. Allowed values: ${Object.values(RegistrationStatus).join(", ")}`,
        400
      );
    }

    const updated = await AdminService.updatePassPurchaseStatus(
      req.params.id as string,
      status,
      req.user
    );

    res.status(200).json({
      status: "success",
      message:
        status === RegistrationStatus.CONFIRMED
          ? "Payment verified and pass purchase confirmed successfully."
          : `Pass purchase status updated to ${status.toLowerCase()}.`,
      data: { passPurchase: updated },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving the active festival pass bulk discount rule (Admin-only)
 * GET /api/admin/passes/discount-rule
 */
export const getBulkDiscountRuleHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const rule = await AdminService.getBulkDiscountRule(req.user);

    res.status(200).json({
      status: "success",
      data: { rule },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller updating or activating the festival pass bulk discount rule (Admin-only)
 * PUT /api/admin/passes/discount-rule
 */
export const updateBulkDiscountRuleHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { isEnabled, minQuantity, discountPercentage } = req.body;

    const rule = await AdminService.updateBulkDiscountRule(
      {
        isEnabled,
        minQuantity,
        discountPercentage,
      },
      req.user
    );

    res.status(200).json({
      status: "success",
      message: rule.isEnabled
        ? `Bulk discount rule saved: ${rule.discountPercentage}% off for ${rule.minQuantity}+ passes.`
        : "Bulk discount rule saved (disabled).",
      data: { rule },
    });
  } catch (error) {
    next(error);
  }
};


/**
 * Controller permanently deleting a pass purchase (Admin-only, guarded)
 * DELETE /api/admin/pass-purchases/:id
 */
export const deletePassPurchaseHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const result = await AdminService.deletePassPurchase(
      req.params.id as string,
      req.user
    );

    res.status(200).json({
      status: "success",
      message: `Pass purchase ${result.passNumber} permanently deleted.`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller updating event price / fee (Admin ONLY)
 * PATCH /api/admin/events/:id/price
 */
export const updateEventPriceHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const id = req.params.id as string;
    const { fee } = req.body;

    if (fee === undefined || fee === null) {
      throw new HttpError("Field 'fee' is required.", 400);
    }

    const parsedFee = typeof fee === "string" ? parseFloat(fee) : fee;

    const updatedEvent = await AdminService.updateEventPrice(
      id,
      parsedFee,
      req.user
    );

    res.status(200).json({
      status: "success",
      message: `Event price updated to ₹${updatedEvent.fee}.`,
      data: { event: updatedEvent },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller updating festival pass price (Admin ONLY)
 * PATCH /api/admin/passes/:id/price
 */
export const updatePassPriceHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const id = req.params.id as string;
    const { price } = req.body;

    let parsedPrice: number | null;
    if (price === null || price === "null" || price === "") {
      parsedPrice = null;
    } else if (typeof price === "string") {
      parsedPrice = parseFloat(price);
    } else {
      parsedPrice = price;
    }

    const updatedPass = await AdminService.updatePassPrice(
      id,
      parsedPrice,
      req.user
    );

    res.status(200).json({
      status: "success",
      message:
        updatedPass.price !== null
          ? `Festival pass price updated to ₹${updatedPass.price}.`
          : "Festival pass price cleared (Price to be announced).",
      data: { pass: updatedPass },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving QR representation for a specific confirmed PassHolder
 * GET /api/admin/pass-holders/:holderId/qr
 * Supports JSON dataUrl response or ?format=image for direct PNG viewing
 */
export const getPassHolderQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const holderId = String(req.params.holderId || "");
    const format = req.query.format as string;

    if (format === "image" || format === "png") {
      const { qrBuffer, holder } = await PassQrService.getPassHolderQrBuffer(holderId);
      res.setHeader("Content-Type", "image/png");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="pass-qr-${holder.ticketNumber || holder.id}.png"`
      );
      res.status(200).send(qrBuffer);
      return;
    }

    const qrResult = await PassQrService.getPassHolderQr(holderId);

    res.status(200).json({
      status: "success",
      data: qrResult,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller for individual PassHolder QR sending.
 * POST /api/admin/pass-holders/:holderId/send-qr
 * Safe simulation when QR_PASS_EMAIL_ENABLED=false.
 */
export const sendPassHolderQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const holderId = String(req.params.holderId || "");
    const { recipientEmail, isResend } = req.body || {};

    const result = await AdminService.sendPassHolderQr(holderId, req.user, {
      customRecipientEmail: recipientEmail,
      isResend: Boolean(isResend),
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
export const simulateSendPassHolderQrHandler = sendPassHolderQrHandler;

/**
 * Controller for bulk order QR sending to all holders.
 * POST /api/admin/pass-purchases/:id/send-all-qr
 * Safe simulation when QR_PASS_EMAIL_ENABLED=false.
 */
export const sendOrderAllQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const purchaseId = String(req.params.id || "");
    const result = await AdminService.sendOrderAllQr(purchaseId, req.user);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
export const simulateSendOrderAllQrHandler = sendOrderAllQrHandler;

/**
 * Controller retrieving paginated, filtered PassHolders for QR delivery management.
 * GET /api/admin/pass-holders
 */
export const getPassHoldersHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { page, limit, search, filter, status, emailSentFrom, emailSentTo } = req.query;

    const result = await AdminService.getPassHolders(req.user, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      search: typeof search === "string" ? search : undefined,
      filter: typeof filter === "string" ? filter : undefined,
      status: typeof status === "string" ? status : undefined,
      emailSentFrom: typeof emailSentFrom === "string" ? emailSentFrom : undefined,
      emailSentTo: typeof emailSentTo === "string" ? emailSentTo : undefined,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller delivering QR emails to multiple selected PassHolders.
 * POST /api/admin/pass-holders/bulk-send-qr
 */
export const bulkSendPassHoldersQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { holderIds } = req.body || {};
    if (!Array.isArray(holderIds) || holderIds.length === 0) {
      throw new HttpError("Please provide an array of holder IDs to process.", 400);
    }

    const result = await AdminService.bulkSendPassHoldersQr(req.user, holderIds);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * Controller delivering QR emails to ALL eligible confirmed PassHolders.
 * POST /api/admin/pass-holders/send-all-eligible-qr
 */
export const sendAllEligiblePassHoldersQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const result = await AdminService.sendAllEligiblePassHoldersQr(req.user);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving scanner configuration, active days, and entry stats
 * GET /api/admin/passes/scanner-config
 */
export const getScannerConfigHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const config = await PassEntryService.getScannerConfig();

    res.status(200).json({
      status: "success",
      data: config,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller for validating and recording a pass entry
 * POST /api/admin/passes/scan-entry
 */
export const scanPassEntryHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { tokenOrTicket, gate } = req.body || {};

    // Client-supplied day and simulatedDate are explicitly ignored.
    // Server-side Asia/Kolkata calendar date is authoritative for all scanner entries.
    const result = await PassEntryService.validateAndRecordEntry({
      tokenOrTicket: String(tokenOrTicket || "").trim(),
      gate: gate ? String(gate).trim() : undefined,
      scannerUser: req.user,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller retrieving live recent pass entries for gate monitoring
 * GET /api/admin/passes/recent-entries
 */
export const getRecentPassEntriesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const day = req.query.day ? Number(req.query.day) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 20;

    const entries = await PassEntryService.getRecentEntries(day, limit);

    res.status(200).json({
      status: "success",
      data: entries,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/operators
 * Lists all ENTRY_OPERATOR accounts
 */
export const listOperatorsHandler = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const operators = await prisma.user.findMany({
      where: { role: Role.ENTRY_OPERATOR },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({
      status: "success",
      data: { operators },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/operators
 * Creates a new volunteer account with ENTRY_OPERATOR role
 */
export const createOperatorHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !name.trim()) {
      throw new HttpError("Operator name is required", 400);
    }
    if (!email || !email.trim()) {
      throw new HttpError("Operator email is required", 400);
    }
    if (!password || password.length < 6) {
      throw new HttpError("Password must be at least 6 characters long", 400);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      throw new HttpError("A user with this email address already exists", 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const operator = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        phone: phone ? phone.trim() : null,
        role: Role.ENTRY_OPERATOR,
        isEmailVerified: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });

    res.status(201).json({
      status: "success",
      message: "Volunteer operator account created successfully",
      data: { operator },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/pass-entries
 * Paginated, filtered list of all festival pass entries for Admin Monitoring.
 * Strictly Role.ADMIN only.
 */
export const getPassEntriesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 25;
    const day =
      req.query.day !== undefined && req.query.day !== "" && req.query.day !== "all"
        ? parseInt(req.query.day as string, 10)
        : undefined;
    const gate =
      typeof req.query.gate === "string" && req.query.gate.trim() && req.query.gate !== "all"
        ? req.query.gate.trim()
        : undefined;
    const search =
      typeof req.query.search === "string" && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const startDate =
      typeof req.query.startDate === "string" && req.query.startDate.trim()
        ? req.query.startDate.trim()
        : undefined;
    const endDate =
      typeof req.query.endDate === "string" && req.query.endDate.trim()
        ? req.query.endDate.trim()
        : undefined;
    const entryType =
      typeof req.query.entryType === "string" && req.query.entryType.trim() && req.query.entryType !== "all"
        ? req.query.entryType.trim()
        : undefined;

    const result = await AdminService.getPassEntries(req.user, {
      page,
      limit,
      day,
      gate,
      search,
      startDate,
      endDate,
      entryType,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsored-passes/validate
 * Validates uploaded Excel file (or rows) before issuance.
 * Checks required headers, formats, in-file duplicates, and DB duplicates.
 * Strictly Role.ADMIN only.
 */
export const validateSponsoredPassExcelHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { fileBase64, rows } = req.body;
    let buffer: Buffer | undefined;

    if (fileBase64 && typeof fileBase64 === "string") {
      const base64Data = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
      buffer = Buffer.from(base64Data, "base64");
    }

    const result = await SponsoredPassService.validateExcel({ buffer, rows });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsored-passes/issue
 * Atomically issues confirmed sponsored passes for validated rows.
 * Prevents race-condition duplicate issuance and generates unique BTR Order IDs.
 * Strictly Role.ADMIN only.
 */
export const issueSponsoredPassesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { rows } = req.body;
    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      throw new HttpError("No recipient rows provided for pass issuance.", 400);
    }

    const result = await SponsoredPassService.issueSponsoredPasses({
      rows,
      adminUser: { id: req.user.id, email: req.user.email },
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sponsored-passes
 * Retrieves paginated list of all issued sponsored/barter passes.
 * Strictly Role.ADMIN only.
 */
export const getSponsoredPassesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;

    const result = await SponsoredPassService.getSponsoredPasses({
      page,
      limit,
      search,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/manual-passes/validate
 * Validates recipient name, email, and contact number before confirmation.
 * Strictly Role.ADMIN only.
 */
export const validateManualPassHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { name, email, contactNumber } = req.body || {};
    const validation = ManualPassService.validateInput({
      name,
      email,
      contactNumber,
    });

    if (!validation.isValid) {
      res.status(400).json({
        status: "fail",
        message: validation.errors.join(" "),
        errors: validation.errors,
      });
      return;
    }

    res.status(200).json({
      status: "success",
      data: validation,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/manual-passes/issue
 * Atomically issues ONE confirmed Manual Individual Festival Pass.
 * Enforces server-side duplicate check and generates unique EUPH-2026-PAS-XXXXXX Order ID.
 * Strictly Role.ADMIN only.
 */
export const issueManualPassHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { name, email, contactNumber } = req.body || {};

    const result = await ManualPassService.issueManualPass({
      name,
      email,
      contactNumber,
      adminUser: { id: req.user.id, email: req.user.email },
    });

    if (result.isDuplicate) {
      res.status(409).json({
        status: "fail",
        message: result.message,
        data: result,
      });
      return;
    }

    res.status(201).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/manual-passes
 * Retrieves paginated list of all issued manual individual festival passes.
 * Strictly Role.ADMIN only.
 */
export const getManualPassesHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;

    const result = await ManualPassService.getManualPasses({
      page,
      limit,
      search,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/pass-qr/recover
 * Recovers/Finds an existing confirmed pass by Order ID.
 * Feature #7: Reuses the SAME existing pass and QR credentials.
 * Strictly Role.ADMIN only.
 */
export const recoverPassByOrderIdHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const orderId = String(req.query.orderId || req.params.orderId || "").trim();
    const result = await AdminService.recoverPassByOrderId(orderId, req.user);

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/* ═══════════════════════════════════════════════════════════════
   EVENT QR CONTROLLER HANDLERS (Standup & Magic Show)
   ═══════════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/event-qr/registrations
 * List/search registrations for Standup Comedy & Magic Show
 */
export const getEventRegistrationsForQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { page, limit, search, eventId, status } = req.query;

    const result = await AdminService.getEventRegistrationsForQr(req.user, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      search: typeof search === "string" ? search : undefined,
      eventId: typeof eventId === "string" ? eventId : undefined,
      status: typeof status === "string" ? status : undefined,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/event-qr/:registrationId/qr
 * Retrieve rendered QR code for an event registration
 */
export const getEventRegistrationQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const registrationId = String(req.params.registrationId || "").trim();
    const result = await AdminService.getEventRegistrationQr(registrationId, req.user);

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/event-qr/:registrationId/send
 * Dispatch individual Event QR email
 */
export const sendEventRegistrationQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const registrationId = String(req.params.registrationId || "").trim();
    const { customRecipientEmail, isResend } = req.body || {};

    const result = await AdminService.sendEventRegistrationQr(registrationId, req.user, {
      customRecipientEmail: typeof customRecipientEmail === "string" ? customRecipientEmail : undefined,
      isResend: Boolean(isResend),
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/event-qr/bulk-send
 * Dispatch bulk Event QR emails (Standup, Magic, or both)
 */
export const bulkSendEventQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { eventIds } = req.body || {};
    const result = await AdminService.bulkSendEventQr(req.user, {
      eventIds: Array.isArray(eventIds) ? eventIds : undefined,
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/event-qr/backfill
 * Run idempotent backfill for existing confirmed registrations
 */
export const backfillEventQrHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { eventIds } = req.body || {};
    const result = await AdminService.backfillEventQr(req.user, {
      eventIds: Array.isArray(eventIds) ? eventIds : undefined,
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/event-scanner/scan
 * Admin Event Ticket Scanner endpoint
 */
export const scanEventTicketAdminHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const { tokenOrTicket, eventId, gate } = req.body || {};
    if (!tokenOrTicket) {
      throw new HttpError("tokenOrTicket is required", 400);
    }
    if (!eventId) {
      throw new HttpError("eventId is required", 400);
    }

    const result = await AdminService.scanEventTicket(req.user, {
      tokenOrTicket: String(tokenOrTicket).trim(),
      eventId: String(eventId).trim(),
      gate: typeof gate === "string" ? gate.trim() : undefined,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/event-scanner/stats
 * Admin Event Scanner Stats
 */
export const getEventScannerStatsAdminHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) {
      throw new HttpError("Authentication required.", 401);
    }

    const eventId = String(req.query.eventId || "").trim();
    if (!eventId) {
      throw new HttpError("eventId query param is required", 400);
    }

    const result = await AdminService.getEventScannerStats(req.user, eventId);

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};




/**
 * POST /api/admin/sponsored-passes/jobs/create
 * Creates durable bulk pass issuance job
 */
export const createSponsoredPassJobHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const { fileName, fileBase64, rows, batchSize } = req.body;
    let fileBuffer: Buffer | undefined;

    if (fileBase64 && typeof fileBase64 === "string") {
      const base64Data = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
      fileBuffer = Buffer.from(base64Data, "base64");
    }

    const result = await SponsoredPassQueueService.createJob({
      fileName: fileName || "sponsored_passes.xlsx",
      fileBuffer,
      rows,
      adminUser: { id: req.user.id, email: req.user.email },
      batchSize: batchSize ? parseInt(batchSize, 10) : undefined,
    });

    res.status(201).json({
      status: "success",
      data: result.job,
      validation: result.validation,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsored-passes/jobs/:id/start
 * Starts batch issuance and initiates email delivery
 */
export const startSponsoredPassJobHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);
    const existing = await prisma.sponsoredPassJob.findUnique({ where: { id } });
    if (!existing) throw new HttpError(`Job not found: ${id}`, 404);
    if (existing.status === "CANCELLED") {
      throw new HttpError("Cannot start a cancelled bulk job.", 400);
    }

    // 1. Process pass creation in bounded batches (up to 20 batches / 300 rows committed in ~1s)
    await SponsoredPassQueueService.processJobBatches(id, {
      maxBatches: 20,
      processEmailsImmediately: false,
    });

    // 2. Decouple email dispatch: trigger in background without delaying HTTP response or risking timeout
    setImmediate(() => {
      SponsoredPassQueueService.processNextQueuedEmailsBatch(10, id).catch((err) => {
        console.error(`[SPONSORED PASS QUEUE: BACKGROUND EMAIL START ERROR] Job ${id}:`, err);
      });
    });

    const summary = await SponsoredPassQueueService.getJobSummary(id);
    res.status(200).json({
      status: "success",
      message: "Bulk job processing started. Passes committed and email queue active.",
      data: summary,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sponsored-passes/jobs/:id
 * Retrieves current job summary and metrics.
 * While admin keeps the portal open, active polling pumps pass batches and micro-batches of emails.
 */
export const getSponsoredPassJobHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);

    // Active polling pumper:
    // If browser is active, help advance pass generation and email dispatch.
    // If browser closes, Vercel Cron scheduled worker (/api/cron/process-email-queue) continues.
    const currentJob = await prisma.sponsoredPassJob.findUnique({
      where: { id },
      select: { status: true, emailQueuedCount: true },
    });

    if (currentJob && currentJob.status === "PROCESSING") {
      // 1. If any pending passes remain, advance 1 batch of pass issuance
      const pendingPasses = await prisma.sponsoredPassJobItem.count({
        where: { jobId: id, issuanceStatus: "PENDING", validationStatus: "VALID" },
      });
      if (pendingPasses > 0) {
        await SponsoredPassQueueService.processJobBatches(id, {
          maxBatches: 1,
          processEmailsImmediately: false,
        }).catch(() => null);
      }

      // 2. Pump a micro-batch of queued emails (up to 5) during active poll
      await SponsoredPassQueueService.processNextQueuedEmailsBatch(5, id).catch(() => null);
    } else if (currentJob && currentJob.emailQueuedCount > 0) {
      await SponsoredPassQueueService.processNextQueuedEmailsBatch(5, id).catch(() => null);
    }

    const summary = await SponsoredPassQueueService.getJobSummary(id);
    res.status(200).json({
      status: "success",
      data: summary,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sponsored-passes/jobs/:id/items
 * Retrieves paginated job recipient items
 */
export const getSponsoredPassJobItemsHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    const filter = (req.query.status as any) || "ALL";
    const search = req.query.search ? String(req.query.search).trim() : undefined;

    const result = await SponsoredPassQueueService.getJobItems({
      jobId: id,
      page,
      limit,
      filter,
      search,
    });

    res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsored-passes/jobs/:id/resume
 * Resumes an interrupted or incomplete job
 */
export const resumeSponsoredPassJobHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);
    const existing = await prisma.sponsoredPassJob.findUnique({ where: { id } });
    if (!existing) throw new HttpError(`Job not found: ${id}`, 404);
    if (existing.status === "CANCELLED") {
      throw new HttpError("Cannot resume a cancelled bulk job.", 400);
    }
    if (existing.status === "COMPLETED" || existing.status === "COMPLETED_WITH_FAILURES") {
      throw new HttpError("Cannot resume an already completed bulk job.", 400);
    }

    SponsoredPassQueueService.processJobBatches(id).catch((err) => {
      console.error(`[SPONSORED PASS QUEUE: RESUME ERROR] Job ${id}:`, err);
    });

    res.status(200).json({
      status: "success",
      message: "Job resumed in background.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsored-passes/jobs/:id/cancel
 * Safely cancels an active or pending bulk job. Unprocessed items marked CANCELLED.
 */
export const cancelSponsoredPassJobHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);
    const summary = await SponsoredPassQueueService.cancelJob(id, {
      id: req.user.id,
      email: req.user.email,
    });

    res.status(200).json({
      status: "success",
      message: "Job cancelled successfully. Unprocessed recipients marked as CANCELLED.",
      data: summary,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsored-passes/jobs/:id/retry-emails
 * Re-queues failed emails for already-issued passes
 */
export const retrySponsoredPassJobEmailsHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);
    const { retriedCount } = await SponsoredPassQueueService.retryFailedEmails(id);

    res.status(200).json({
      status: "success",
      message: `Queued ${retriedCount} email(s) for retry.`,
      count: retriedCount,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sponsored-passes/jobs/:id/export-failures
 * Exports failure and review spreadsheet
 */
export const exportSponsoredPassJobFailuresHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const id = String(req.params.id);
    const buffer = await SponsoredPassQueueService.exportJobFailuresBuffer(id);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename=Sponsored_Pass_Failures_${id.substring(0, 8)}.xlsx`);
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sponsored-passes/jobs
 * Lists recent bulk jobs
 */
export const listSponsoredPassJobsHandler = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.user) throw new HttpError("Authentication required.", 401);

    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 15;

    const result = await SponsoredPassQueueService.listJobs({ page, limit });

    res.status(200).json({
      status: "success",
      data: result.jobs,
      pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      },
    });
  } catch (error) {
    next(error);
  }
};
