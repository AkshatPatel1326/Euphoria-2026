import QRCode from "qrcode";
import crypto from "crypto";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus } from "../../../generated/prisma/client";

// Unambiguous base-32 character set (excludes 0, O, 1, I)
const TICKET_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateTicketNumber(): string {
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += TICKET_CHARS[bytes[i] % TICKET_CHARS.length];
  }
  return `EUPH-26-TKT-${code}`;
}

export function generateQrToken(): string {
  // 32 cryptographically secure random bytes = 64 hex characters (zero PII)
  return crypto.randomBytes(32).toString("hex");
}

export interface QrRenderOptions {
  width?: number;
  margin?: number;
  errorCorrectionLevel?: "L" | "M" | "Q" | "H";
}

const DEFAULT_QR_OPTIONS: QrRenderOptions = {
  width: 400,
  margin: 2,
  errorCorrectionLevel: "M",
};

export class PassQrService {
  /**
   * Generates a base64 DataURL representing the QR code for a given qrToken.
   * Encodes strictly the opaque token — zero PII or payment data.
   * Deterministic for identical inputs.
   */
  public static async generateQrDataUrl(
    qrToken: string,
    options?: QrRenderOptions
  ): Promise<string> {
    if (!qrToken || typeof qrToken !== "string" || qrToken.trim() === "") {
      throw new HttpError("A valid QR token is required to generate QR code", 400);
    }

    const merged = { ...DEFAULT_QR_OPTIONS, ...options };
    return await QRCode.toDataURL(qrToken.trim(), {
      width: merged.width,
      margin: merged.margin,
      errorCorrectionLevel: merged.errorCorrectionLevel,
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    });
  }

  /**
   * Generates a PNG Buffer representing the QR code for a given qrToken.
   * Encodes strictly the opaque token — zero PII or payment data.
   */
  public static async generateQrBuffer(
    qrToken: string,
    options?: QrRenderOptions
  ): Promise<Buffer> {
    if (!qrToken || typeof qrToken !== "string" || qrToken.trim() === "") {
      throw new HttpError("A valid QR token is required to generate QR code", 400);
    }

    const merged = { ...DEFAULT_QR_OPTIONS, ...options };
    return await QRCode.toBuffer(qrToken.trim(), {
      width: merged.width,
      margin: merged.margin,
      errorCorrectionLevel: merged.errorCorrectionLevel,
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    });
  }

  /**
   * Safe retrieval and rendering of a QR code for a specific PassHolder.
   * Validates:
   * 1. PassHolder exists.
   * 2. PassPurchase status is strictly CONFIRMED.
   * 3. PassHolder isActive is strictly true.
   * 4. PassHolder has an existing qrToken (does NOT create or modify token).
   *
   * Returns rendered QR representation and safe public holder metadata.
   */
  public static async getPassHolderQr(holderId: string, options?: QrRenderOptions) {
    if (!holderId || typeof holderId !== "string" || holderId.trim() === "") {
      throw new HttpError("Pass holder ID is required", 400);
    }

    const holder = await prisma.passHolder.findUnique({
      where: { id: holderId.trim() },
      include: {
        passPurchase: {
          select: {
            id: true,
            passNumber: true,
            status: true,
          },
        },
      },
    });

    if (!holder) {
      throw new HttpError("Festival pass holder not found", 404);
    }

    // Security Check: Order must be CONFIRMED
    if (holder.passPurchase.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Cannot generate QR: Pass purchase order is not confirmed (Status: ${holder.passPurchase.status})`,
        400
      );
    }

    // Security Check: Holder must be active
    if (!holder.isActive) {
      throw new HttpError("Cannot generate QR: Pass holder is inactive or revoked", 403);
    }

    // Security Check: Holder must have an existing qrToken
    if (!holder.qrToken) {
      throw new HttpError("Pass holder does not have an assigned QR token", 404);
    }

    // Generate QR strictly from the existing qrToken (read-only, no DB changes)
    const qrDataUrl = await this.generateQrDataUrl(holder.qrToken, options);

    return {
      holderId: holder.id,
      ticketNumber: holder.ticketNumber,
      holderIndex: holder.holderIndex,
      fullName: holder.fullName,
      passNumber: holder.passPurchase.passNumber,
      qrDataUrl,
    };
  }

  /**
   * Safe retrieval of a QR PNG image buffer for a specific PassHolder.
   */
  public static async getPassHolderQrBuffer(holderId: string, options?: QrRenderOptions) {
    if (!holderId || typeof holderId !== "string" || holderId.trim() === "") {
      throw new HttpError("Pass holder ID is required", 400);
    }

    const holder = await prisma.passHolder.findUnique({
      where: { id: holderId.trim() },
      include: {
        passPurchase: {
          select: {
            id: true,
            passNumber: true,
            status: true,
          },
        },
      },
    });

    if (!holder) {
      throw new HttpError("Festival pass holder not found", 404);
    }

    if (holder.passPurchase.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Cannot generate QR: Pass purchase order is not confirmed (Status: ${holder.passPurchase.status})`,
        400
      );
    }

    if (!holder.isActive) {
      throw new HttpError("Cannot generate QR: Pass holder is inactive or revoked", 403);
    }

    if (!holder.qrToken) {
      throw new HttpError("Pass holder does not have an assigned QR token", 404);
    }

    const qrBuffer = await this.generateQrBuffer(holder.qrToken, options);

    return {
      holder,
      qrBuffer,
    };
  }

  /**
   * Automatically provisions missing ticket numbers and secure QR tokens for
   * all PassHolders belonging to a confirmed PassPurchase.
   *
   * Idempotent & Non-destructive:
   * - Never overwrites an existing ticketNumber.
   * - Never overwrites an existing qrToken.
   * - Ensures isActive = true.
   * - Guarantees global uniqueness.
   * - Does NOT send any emails.
   */
  public static async provisionPassHolders(
    passPurchaseId: string,
    txClient?: any
  ): Promise<number> {
    const db = txClient || prisma;

    const purchase = await db.passPurchase.findUnique({
      where: { id: passPurchaseId },
      include: { holders: true },
    });

    if (!purchase || purchase.status !== RegistrationStatus.CONFIRMED) {
      return 0;
    }

    let provisionedCount = 0;

    for (const holder of purchase.holders) {
      const needsTicket = !holder.ticketNumber || holder.ticketNumber.trim() === "";
      const needsToken = !holder.qrToken || holder.qrToken.trim() === "";
      const needsActive = !holder.isActive;

      if (!needsTicket && !needsToken && !needsActive) {
        continue;
      }

      let ticketNumber = holder.ticketNumber;
      if (needsTicket) {
        let candidate = generateTicketNumber();
        let exists = await db.passHolder.findUnique({ where: { ticketNumber: candidate } });
        while (exists) {
          candidate = generateTicketNumber();
          exists = await db.passHolder.findUnique({ where: { ticketNumber: candidate } });
        }
        ticketNumber = candidate;
      }

      let qrGeneratedAt = holder.qrGeneratedAt;
      let qrToken = holder.qrToken;
      if (needsToken) {
        let candidate = generateQrToken();
        let exists = await db.passHolder.findUnique({ where: { qrToken: candidate } });
        while (exists) {
          candidate = generateQrToken();
          exists = await db.passHolder.findUnique({ where: { qrToken: candidate } });
        }
        qrToken = candidate;
        qrGeneratedAt = new Date();
      }

      await db.passHolder.update({
        where: { id: holder.id },
        data: {
          ticketNumber,
          qrToken,
          qrGeneratedAt: qrGeneratedAt || (qrToken ? new Date() : null),
          isActive: true,
        },
      });

      provisionedCount++;
    }

    return provisionedCount;
  }

  /**
   * Scans and provisions any confirmed PassHolders that are currently missing
   * a ticketNumber or qrToken across all confirmed orders.
   * Idempotent and non-destructive.
   */
  public static async provisionAllConfirmedHolders(): Promise<{
    evaluated: number;
    fixed: number;
    alreadyComplete: number;
    affectedHolders: Array<{
      holderId: string;
      passPurchaseId: string;
      passNumber: string;
      fullName: string;
      assignedTicketNumber: string;
    }>;
  }> {
    const confirmedHolders = await prisma.passHolder.findMany({
      where: {
        passPurchase: {
          status: RegistrationStatus.CONFIRMED,
        },
      },
      include: {
        passPurchase: {
          select: { id: true, passNumber: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    let fixed = 0;
    let alreadyComplete = 0;
    const affectedHolders: Array<{
      holderId: string;
      passPurchaseId: string;
      passNumber: string;
      fullName: string;
      assignedTicketNumber: string;
    }> = [];

    for (const holder of confirmedHolders) {
      const needsTicket = !holder.ticketNumber || holder.ticketNumber.trim() === "";
      const needsToken = !holder.qrToken || holder.qrToken.trim() === "";
      const needsActive = !holder.isActive;

      if (!needsTicket && !needsToken && !needsActive) {
        alreadyComplete++;
        continue;
      }

      let ticketNumber = holder.ticketNumber;
      if (needsTicket) {
        let candidate = generateTicketNumber();
        while (await prisma.passHolder.findUnique({ where: { ticketNumber: candidate } })) {
          candidate = generateTicketNumber();
        }
        ticketNumber = candidate;
      }

      let qrGeneratedAt = holder.qrGeneratedAt;
      let qrToken = holder.qrToken;
      if (needsToken) {
        let candidate = generateQrToken();
        while (await prisma.passHolder.findUnique({ where: { qrToken: candidate } })) {
          candidate = generateQrToken();
        }
        qrToken = candidate;
        qrGeneratedAt = new Date();
      }

      await prisma.passHolder.update({
        where: { id: holder.id },
        data: {
          ticketNumber,
          qrToken,
          qrGeneratedAt: qrGeneratedAt || (qrToken ? new Date() : null),
          isActive: true,
        },
      });

      fixed++;
      affectedHolders.push({
        holderId: holder.id,
        passPurchaseId: holder.passPurchase.id,
        passNumber: holder.passPurchase.passNumber,
        fullName: holder.fullName,
        assignedTicketNumber: ticketNumber!,
      });
    }

    return {
      evaluated: confirmedHolders.length,
      fixed,
      alreadyComplete,
      affectedHolders,
    };
  }
}
