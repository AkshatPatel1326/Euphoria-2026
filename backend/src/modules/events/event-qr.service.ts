import QRCode from "qrcode";
import crypto from "crypto";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus } from "../../../generated/prisma/client";

export const EVENT_QR_SUPPORTED_IDS = ["cultural-11", "cultural-12"] as const;
export type EventQrSupportedId = typeof EVENT_QR_SUPPORTED_IDS[number];

export function isEventQrSupported(eventId: string | null | undefined): boolean {
  if (!eventId) return false;
  return EVENT_QR_SUPPORTED_IDS.includes(eventId.trim() as EventQrSupportedId);
}

export function generateEventQrToken(): string {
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

export class EventQrService {
  /**
   * Generates a base64 DataURL representing the QR code for a given qrToken.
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
   * Ensures an event registration has a secure qrToken if it belongs to a supported event.
   * Strictly IDEMPOTENT: If a token already exists, it is preserved.
   */
  public static async provisionEventRegistrationQr(
    registrationId: string,
    txClient?: any
  ): Promise<string | null> {
    const db = txClient || prisma;

    const reg = await db.registration.findUnique({
      where: { id: registrationId },
      select: {
        id: true,
        eventId: true,
        status: true,
        qrToken: true,
      },
    });

    if (!reg) return null;
    if (!isEventQrSupported(reg.eventId)) return null;
    if (reg.status !== RegistrationStatus.CONFIRMED) return null;

    if (reg.qrToken) {
      return reg.qrToken;
    }

    const token = generateEventQrToken();
    await db.registration.update({
      where: { id: reg.id },
      data: { qrToken: token },
    });

    return token;
  }

  /**
   * Safe retrieval and rendering of a QR code for a specific event registration.
   */
  public static async getEventRegistrationQr(
    registrationId: string,
    options?: QrRenderOptions
  ) {
    if (!registrationId || typeof registrationId !== "string" || registrationId.trim() === "") {
      throw new HttpError("Registration ID is required", 400);
    }

    const registration = await prisma.registration.findUnique({
      where: { id: registrationId.trim() },
      include: {
        event: true,
        user: true,
        payment: true,
        eventEntry: true,
      },
    });

    if (!registration) {
      throw new HttpError("Event registration not found", 404);
    }

    if (!isEventQrSupported(registration.eventId)) {
      throw new HttpError(
        `QR-based entry is only available for Standup Comedy (cultural-12) and Magic Show (cultural-11). Event "${registration.event?.name}" uses standard entry.`,
        400
      );
    }

    if (registration.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `QR code cannot be generated for registration with status ${registration.status}. Only CONFIRMED registrations are eligible.`,
        400
      );
    }

    let qrToken = registration.qrToken;
    if (!qrToken) {
      // Auto-provision if missing
      qrToken = await this.provisionEventRegistrationQr(registration.id);
    }

    if (!qrToken) {
      throw new HttpError("Failed to provision QR token for this registration.", 500);
    }

    const [qrDataUrl, qrPngBuffer] = await Promise.all([
      this.generateQrDataUrl(qrToken, options),
      this.generateQrBuffer(qrToken, options),
    ]);

    return {
      qrDataUrl,
      qrPngBuffer,
      registration: {
        id: registration.id,
        registrationNumber: registration.registrationNumber,
        fullName: registration.fullName,
        email: registration.email,
        phone: registration.phone,
        status: registration.status,
        isActive: registration.isActive,
        eventId: registration.eventId,
        eventName: registration.event?.name || "Festival Event",
        eventDate: registration.event?.date || "",
        eventTime: registration.event?.time || "",
        eventVenue: registration.event?.venue || "",
        hasEntered: Boolean(registration.eventEntry),
        enteredAt: registration.eventEntry?.enteredAt || null,
        paymentStatus: registration.payment?.status || null,
        qrToken,
      },
    };
  }

  /**
   * Idempotent backfill of QR tokens for existing CONFIRMED registrations
   * for Standup Comedy (cultural-12) and Magic Show (cultural-11).
   */
  public static async backfillEventQrTokens(eventIds?: string[]) {
    const targetEventIds = eventIds && eventIds.length > 0
      ? eventIds.filter((id) => isEventQrSupported(id))
      : [...EVENT_QR_SUPPORTED_IDS];

    if (targetEventIds.length === 0) {
      return {
        success: true,
        message: "No eligible event IDs specified for QR backfill.",
        totalFound: 0,
        alreadyHadToken: 0,
        newlyProvisioned: 0,
        skippedUnconfirmed: 0,
      };
    }

    const registrations = await prisma.registration.findMany({
      where: {
        eventId: { in: targetEventIds },
      },
      select: {
        id: true,
        registrationNumber: true,
        eventId: true,
        status: true,
        qrToken: true,
        fullName: true,
        email: true,
      },
    });

    let alreadyHadToken = 0;
    let newlyProvisioned = 0;
    let skippedUnconfirmed = 0;

    for (const reg of registrations) {
      if (reg.status !== RegistrationStatus.CONFIRMED) {
        skippedUnconfirmed++;
        continue;
      }

      if (reg.qrToken) {
        alreadyHadToken++;
        continue;
      }

      const token = generateEventQrToken();
      await prisma.registration.update({
        where: { id: reg.id },
        data: { qrToken: token },
      });
      newlyProvisioned++;
    }

    return {
      success: true,
      message: `Backfill completed: ${newlyProvisioned} provisioned, ${alreadyHadToken} already existed, ${skippedUnconfirmed} skipped (unconfirmed/pending).`,
      totalFound: registrations.length,
      alreadyHadToken,
      newlyProvisioned,
      skippedUnconfirmed,
    };
  }
}
