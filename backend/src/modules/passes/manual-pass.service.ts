import crypto from "crypto";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, ParticipantCategory, Prisma } from "../../../generated/prisma/client";
import { generateTicketNumber, generateQrToken } from "./pass-qr.service";
import { generateFestivalPassId } from "./pass.service";
import { SponsoredPassService } from "./sponsored-pass.service";
import { PassQrEmailService } from "./pass-qr-email.service";

/**
 * Generates unique Festival Pass Order ID with regular PAS format:
 * EUPH-2026-PAS-XXXXXXXX (8 uppercase alphanumeric characters)
 */
export function generateManualOrderId(): string {
  return generateFestivalPassId();
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ManualPassInput {
  name: string;
  email: string;
  contactNumber: string;
  idempotencyKey?: string;
}

export interface ManualPassValidationResult {
  isValid: boolean;
  errors: string[];
  cleanData?: {
    fullName: string;
    email: string;
    phone: string;
  };
}

export interface ManualPassIssuanceResult {
  success: boolean;
  isDuplicate: boolean;
  message: string;
  pass?: {
    id: string;
    orderId: string;
    orderSource: string;
    status: string;
    createdAt: Date;
  };
  holder?: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    ticketNumber: string;
    isActive: boolean;
  };
  existingPass?: {
    orderId: string;
    ticketNumber?: string | null;
    holderName: string;
    orderSource: string;
  };
  qrStatus: "READY";
  deliveryStatus: "SIMULATED" | "SENT" | "FAILED";
}

export class ManualPassService {
  /**
   * Validates manual pass input fields before database transaction.
   */
  public static validateInput(input: ManualPassInput): ManualPassValidationResult {
    const errors: string[] = [];

    const rawName = String(input?.name || "").trim();
    if (!rawName) {
      errors.push("Recipient Name is required.");
    } else if (rawName.length < 2) {
      errors.push("Recipient Name must be at least 2 characters.");
    } else if (rawName.length > 100) {
      errors.push("Recipient Name cannot exceed 100 characters.");
    }

    const rawEmail = String(input?.email || "").trim().toLowerCase();
    if (!rawEmail) {
      errors.push("Recipient Email is required.");
    } else if (!EMAIL_REGEX.test(rawEmail)) {
      errors.push("Recipient Email address is invalid.");
    }

    const phoneNorm = SponsoredPassService.normalizePhoneNumber(input?.contactNumber);
    if (!phoneNorm.isValid || !phoneNorm.cleanPhone) {
      errors.push("Contact Number must be a valid 10-digit phone number.");
    }

    if (errors.length > 0) {
      return { isValid: false, errors };
    }

    return {
      isValid: true,
      errors: [],
      cleanData: {
        fullName: rawName,
        email: rawEmail,
        phone: phoneNorm.cleanPhone,
      },
    };
  }

  /**
   * Generates a collision-safe unique Manual Order ID.
   */
  private static async generateUniqueManualOrderId(tx: any): Promise<string> {
    for (let attempts = 0; attempts < 10; attempts++) {
      const orderId = generateManualOrderId();
      const existing = await tx.passPurchase.findUnique({
        where: { passNumber: orderId },
        select: { id: true },
      });
      if (!existing) return orderId;
    }
    const fallbackBytes = crypto.randomBytes(4).toString("hex").toUpperCase();
    return `EUPH-2026-PAS-${fallbackBytes}`;
  }

  /**
   * Generates a collision-safe unique Ticket Number.
   */
  private static async generateUniqueTicketNumber(tx: any): Promise<string> {
    for (let attempts = 0; attempts < 10; attempts++) {
      const ticketNumber = generateTicketNumber();
      const existing = await tx.passHolder.findUnique({
        where: { ticketNumber },
        select: { id: true },
      });
      if (!existing) return ticketNumber;
    }
    const fallback = `EUPH-26-TKT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    return fallback;
  }

  /**
   * Generates a collision-safe unique QR Token.
   */
  private static async generateUniqueQrToken(tx: any): Promise<string> {
    for (let attempts = 0; attempts < 10; attempts++) {
      const qrToken = generateQrToken();
      const existing = await tx.passHolder.findUnique({
        where: { qrToken },
        select: { id: true },
      });
      if (!existing) return qrToken;
    }
    return generateQrToken();
  }

  /**
   * Atomically issues ONE confirmed Manual Individual Festival Pass.
   * - Enforces server-side duplicate check against existing confirmed passes for same email/phone.
   * - Creates confirmed PassPurchase with orderSource "MANUAL" (zero fake payment / Easebuzz simulation).
   * - Generates unique Order ID (EUPH-2026-PAS-XXXXXXXX), unique Ticket Number, and secure QR token.
   * - Strictly ADMIN ONLY.
   */
  public static async issueManualPass(params: {
    name: string;
    email: string;
    contactNumber: string;
    adminUser: { id: string; email: string };
  }): Promise<ManualPassIssuanceResult> {
    // 1. Validate Input
    const validation = this.validateInput(params);
    if (!validation.isValid || !validation.cleanData) {
      throw new HttpError(validation.errors.join(" "), 400);
    }

    const { fullName, email, phone } = validation.cleanData;

    // 2. Fetch or resolve Festival Pass catalog item
    const festivalPass = await prisma.pass.findFirst({
      where: {
        OR: [
          { slug: "euphoria-2026-general" },
          { name: { contains: "EUPHORIA", mode: "insensitive" } },
        ],
      },
    });

    if (!festivalPass) {
      throw new HttpError("Festival Pass catalog item not found. Please ensure Pass catalog is seeded.", 500);
    }

    // 3. Execute atomic transaction with duplicate protection
    const result = await prisma.$transaction(async (tx) => {
      // Duplicate check: Look for any confirmed pass holder with matching email or phone
      const existing = await tx.passHolder.findFirst({
        where: {
          passPurchase: {
            status: RegistrationStatus.CONFIRMED,
          },
          OR: [
            { email: { equals: email, mode: "insensitive" } },
            { phone: phone },
          ],
        },
        include: {
          passPurchase: true,
        },
      });

      if (existing) {
        return {
          isDuplicate: true,
          existingPass: {
            orderId: existing.passPurchase.passNumber,
            ticketNumber: existing.ticketNumber,
            holderName: existing.fullName,
            orderSource: existing.passPurchase.orderSource,
          },
        };
      }

      // Generate unique credentials
      const orderId = await this.generateUniqueManualOrderId(tx);
      const ticketNumber = await this.generateUniqueTicketNumber(tx);
      const qrToken = await this.generateUniqueQrToken(tx);

      // Create Confirmed PassPurchase with orderSource "MANUAL"
      const purchase = await tx.passPurchase.create({
        data: {
          passNumber: orderId,
          passId: festivalPass.id,
          userId: null,
          fullName: fullName,
          email: email,
          phone: phone,
          participantCategory: ParticipantCategory.OTHER_COLLEGE,
          collegeName: "Special Guest / Manual Pass",
          quantity: 1,
          unitPrice: new Prisma.Decimal(0),
          subtotal: new Prisma.Decimal(0),
          discountAmount: new Prisma.Decimal(0),
          finalAmount: new Prisma.Decimal(0),
          currency: "INR",
          pricingPhaseId: null,
          pricingPhaseName: "Complimentary VIP",
          status: RegistrationStatus.CONFIRMED,
          orderSource: "MANUAL",
          isEmailVerified: true,
          emailVerifiedAt: new Date(),
          confirmationEmailSent: false,
          confirmationEmailSentAt: null,
        },
      });

      const now = new Date();

      // Create active PassHolder with secure QR credentials
      const holder = await tx.passHolder.create({
        data: {
          passPurchaseId: purchase.id,
          holderIndex: 1,
          fullName: fullName,
          email: email,
          phone: phone,
          ticketNumber: ticketNumber,
          qrToken: qrToken,
          qrGeneratedAt: now,
          isActive: true,
        },
      });

      return {
        isDuplicate: false,
        purchase,
        holder,
      };
    });

    // 4. Handle Duplicate response
    if (result.isDuplicate && result.existingPass) {
      return {
        success: false,
        isDuplicate: true,
        message: `Pass already issued to ${email} / ${phone} with Order ID: ${result.existingPass.orderId} (${result.existingPass.orderSource})`,
        existingPass: result.existingPass,
        qrStatus: "READY",
        deliveryStatus: "SIMULATED",
      };
    }

    const { purchase, holder } = result as { purchase: any; holder: any };

    // Trigger QR delivery via existing PassQrEmailService (safely handled if email fails or if QR_PASS_EMAIL_ENABLED is false)
    let deliveryStatus: "SIMULATED" | "SENT" | "FAILED" = "SIMULATED";
    try {
      if (holder && holder.id && holder.email && PassQrEmailService.isValidEmail(holder.email)) {
        const deliveryRes = await PassQrEmailService.deliverPassHolderQrEmail(holder.id, {
          deliveryMethod: "MANUAL",
        });
        deliveryStatus = deliveryRes.status;
      }
    } catch (emailErr: any) {
      // Non-blocking: Pass creation is confirmed and valid even if email dispatch encounters an issue
      console.error(
        "[ManualPassService] Non-fatal error dispatching QR email for manual pass:",
        emailErr?.message || emailErr
      );
      deliveryStatus = "FAILED";
    }

    return {
      success: true,
      isDuplicate: false,
      message: "Manual Individual Festival Pass issued successfully.",
      pass: {
        id: purchase.id,
        orderId: purchase.passNumber,
        orderSource: purchase.orderSource,
        status: purchase.status,
        createdAt: purchase.createdAt,
      },
      holder: {
        id: holder.id,
        fullName: holder.fullName,
        email: holder.email,
        phone: holder.phone,
        ticketNumber: holder.ticketNumber,
        isActive: holder.isActive,
      },
      qrStatus: "READY",
      deliveryStatus,
    };
  }

  /**
   * Retrieves paginated list of all issued Manual Individual Passes.
   */
  public static async getManualPasses(params: {
    page?: number;
    limit?: number;
    search?: string;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = {
      orderSource: "MANUAL",
    };

    if (params.search && params.search.trim()) {
      const q = params.search.trim();
      where.OR = [
        { passNumber: { contains: q, mode: "insensitive" } },
        { fullName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        {
          holders: {
            some: {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                { ticketNumber: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    const [total, purchases] = await Promise.all([
      prisma.passPurchase.count({ where }),
      prisma.passPurchase.findMany({
        where,
        include: {
          holders: {
            orderBy: { holderIndex: "asc" },
            include: {
              entries: {
                orderBy: { enteredAt: "desc" },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    const passes = purchases.map((p) => {
      const primaryHolder = p.holders[0] || null;
      return {
        id: p.id,
        orderId: p.passNumber,
        fullName: p.fullName,
        email: p.email,
        phone: p.phone,
        status: p.status,
        orderSource: p.orderSource,
        createdAt: p.createdAt,
        holder: primaryHolder
          ? {
              id: primaryHolder.id,
              fullName: primaryHolder.fullName,
              email: primaryHolder.email,
              phone: primaryHolder.phone,
              ticketNumber: primaryHolder.ticketNumber,
              qrToken: primaryHolder.qrToken,
              isActive: primaryHolder.isActive,
              entriesCount: primaryHolder.entries.length,
            }
          : null,
      };
    });

    return {
      passes,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}
