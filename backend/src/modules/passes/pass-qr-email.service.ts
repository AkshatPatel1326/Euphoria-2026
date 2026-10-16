import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, QrDeliveryStatus as DbQrDeliveryStatus } from "../../../generated/prisma/client";
import { isQrEmailDeliveryEnabled } from "../../config/qrEmailConfig";
import { PassQrService } from "./pass-qr.service";
import nodemailer from "nodemailer";

export type QrDeliveryStatus = "SIMULATED" | "SENT" | "FAILED";
export type QrDeliveryMethodType =
  | "AUTOMATIC"
  | "MANUAL"
  | "BULK_MANUAL"
  | "RESEND"
  | "HISTORICAL_UNKNOWN";

export type QrDeliveryResultCode =
  | "READY_SIMULATED"
  | "SENT"
  | "INVALID_EMAIL"
  | "INELIGIBLE_PASS"
  | "FAILED";

export interface SingleQrDeliveryResult {
  success: boolean;
  status: QrDeliveryStatus;
  result: QrDeliveryResultCode;
  message: string;
  simulated?: boolean;
  realEmailsSent: number;
  holderId: string;
  holderName: string;
  ticketNumber: string | null;
  passNumber: string;
  recipient: string;
  email: string;
  isCustomRecipient: boolean;
  isResend: boolean;
  deliveryMethod?: QrDeliveryMethodType;
  qrEmailSent?: boolean;
  qrEmailSentAt?: Date | null;
  qrGeneratedAt?: Date | null;
  preview?: {
    subject: string;
    recipient: string;
    holderName: string;
    recipientName?: string;
    ticketNumber: string | null;
    passNumber: string;
    html?: string;
  };
}

export interface BulkQrDeliveryResult {
  success: boolean;
  status: QrDeliveryStatus;
  result: QrDeliveryResultCode;
  message: string;
  simulated?: boolean;
  realEmailsSent: number;
  summary: {
    totalHolders: number;
    readyCount: number;
    skippedCount: number;
    validEmailCount: number;
    missingEmailCount: number;
    inactiveCount?: number;
    realEmailsSent: number;
  };
  processedHolders: SingleQrDeliveryResult[];
  deliverableHolders: SingleQrDeliveryResult[];
  skippedHolders: Array<{
    holderId: string;
    holderIndex: number;
    fullName: string;
    email?: string | null;
    reason: string;
    code: "INVALID_EMAIL" | "INACTIVE_HOLDER" | "NO_QR_TOKEN" | "ORDER_UNCONFIRMED";
  }>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class PassQrEmailService {
  /**
   * Helper to validate email format
   */
  public static isValidEmail(email: string | null | undefined): boolean {
    if (!email || typeof email !== "string") return false;
    return EMAIL_REGEX.test(email.trim());
  }

  /**
   * Generates the transactional HTML template for a Festival Pass QR email.
   * Renders the unique individual Ticket ID below the QR code (matching the Admin Portal).
   */
  public static generatePassQrEmailHtml(params: {
    holder: {
      fullName: string;
      ticketNumber?: string | null;
      id?: string;
    };
    passTypeName?: string;
    cidQr?: string;
  }): string {
    const passTypeName = params.passTypeName || "ALL ACCESS FESTIVAL PASS";
    const cidQr = params.cidQr || "festival-pass-qr@sage";
    const ticketIdentifier = params.holder.ticketNumber || params.holder.id || "";

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Euphoria 2026 — Festival Pass</title>
</head>
<body style="margin: 0; padding: 24px 12px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #06030a; color: #ffffff;">
  <div style="max-width: 360px; margin: 0 auto; background: #0c0612; background: linear-gradient(180deg, #140b1e 0%, #0c0612 100%); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 20px; padding: 22px 18px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6); text-align: center;">

    <!-- TOP BRANDING -->
    <div style="font-size: 22px; font-weight: 900; letter-spacing: 0.14em; color: #ffffff; text-transform: uppercase; margin: 0 0 2px 0;">
      EUPHORIA 2026
    </div>
    <div style="font-size: 9px; font-weight: 600; letter-spacing: 0.22em; color: #CBD5E1; text-transform: uppercase; margin-bottom: 8px;">
      THE CELEBRATION BEYOND BOUNDARIES
    </div>

    <!-- DIVIDER -->
    <div style="width: 36px; height: 1.5px; background: rgba(245, 158, 11, 0.5); margin: 0 auto 8px auto; border-radius: 9999px;"></div>

    <!-- BADGE TITLE -->
    <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.18em; color: #F59E0B; text-transform: uppercase; margin-bottom: 14px;">
      FESTIVAL PASS
    </div>

    <!-- HOLDER INFO -->
    <div style="margin-bottom: 12px;">
      <div style="font-size: 9px; letter-spacing: 0.15em; font-weight: 600; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">
        PASS HOLDER
      </div>
      <div style="font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: -0.01em; text-transform: capitalize; margin-bottom: 2px;">
        ${params.holder.fullName}
      </div>
      <div style="font-size: 12px; font-weight: 600; color: #D8B4FE;">
        ${passTypeName}
      </div>
    </div>

    <!-- QR CODE — PRIMARY FUNCTIONAL ELEMENT -->
    <div style="margin: 12px 0; text-align: center;">
      <div style="display: inline-block; background-color: #ffffff; padding: 10px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 4px 12px rgba(0,0,0,0.3);">
        <img src="cid:${cidQr}" alt="Entry QR" width="220" height="220" style="display: block; width: 220px; height: 220px; image-rendering: pixelated; margin: 0 auto;" />
      </div>
      <div style="margin-top: 10px;">
        <span style="display: inline-block; padding: 4px 14px; border-radius: 9999px; background: rgba(16, 185, 129, 0.15); border: 1px solid #10B981; font-size: 11px; font-weight: 700; color: #34D399; letter-spacing: 0.03em;">
          Show this QR at entry
        </span>
      </div>
    </div>

    <!-- TICKET ID -->
    <div style="background: #181126; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; padding: 8px 14px; margin: 12px 0;">
      <div style="font-size: 8.5px; font-weight: 600; letter-spacing: 0.12em; color: #94A3B8; text-transform: uppercase;">
        TICKET ID
      </div>
      <div style="font-family: monospace; font-size: 13px; font-weight: 800; color: #F8FAFC; letter-spacing: 0.08em; margin-top: 2px;">
        ${ticketIdentifier}
      </div>
    </div>

    <!-- FESTIVAL PASS VALIDITY -->
    <div style="border-top: 1px solid rgba(255, 255, 255, 0.08); padding-top: 10px; margin-bottom: 12px;">
      <div style="font-size: 8.5px; font-weight: 600; letter-spacing: 0.15em; color: #94A3B8; text-transform: uppercase; margin-bottom: 6px;">
        FESTIVAL PASS VALIDITY
      </div>
      <table width="100%" cellpadding="0" cellspacing="4" style="text-align: center;">
        <tr>
          <td width="33%" style="background: rgba(18, 13, 28, 0.6); border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 8px; padding: 6px 4px; color: #64748B; text-decoration: line-through;">
            <div style="font-size: 9.5px; font-weight: 700;">28 OCT 2026</div>
            <div style="font-size: 7.5px; color: #64748B; text-transform: uppercase;">Disabled</div>
          </td>
          <td width="33%" style="background: #181126; border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 8px; padding: 6px 4px; color: #ffffff;">
            <div style="font-size: 9.5px; font-weight: 800;">29 OCT 2026</div>
            <div style="font-size: 7.5px; font-weight: 700; color: #34D399; text-transform: uppercase;">Active</div>
          </td>
          <td width="33%" style="background: #181126; border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 8px; padding: 6px 4px; color: #ffffff;">
            <div style="font-size: 9.5px; font-weight: 800;">30 OCT 2026</div>
            <div style="font-size: 7.5px; font-weight: 700; color: #34D399; text-transform: uppercase;">Active</div>
          </td>
        </tr>
      </table>
    </div>

    <!-- FOOTER: UNIVERSITY BRANDING -->
    <div style="border-top: 1px solid rgba(255, 255, 255, 0.08); padding-top: 8px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.18em; color: #94A3B8; text-transform: uppercase;">
      SAGE UNIVERSITY INDORE
    </div>
  </div>
</body>
</html>
    `.trim();
  }

  /**
   * Prepares and dispatches (or simulates) QR email delivery for an individual PassHolder.
   *
   * Eligibility Rules:
   * - Order must be CONFIRMED
   * - Holder must be active (isActive === true)
   * - Holder must have a valid ticketNumber & qrToken
   *
   * Optional Custom Recipient:
   * - Allows Admin to specify a custom target email for this send operation.
   * - DOES NOT modify PassHolder.email in the database.
   */
  public static async deliverPassHolderQrEmail(
    holderId: string,
    options?: {
      customRecipientEmail?: string;
      isResend?: boolean;
      deliveryMethod?: "AUTOMATIC" | "MANUAL" | "BULK_MANUAL" | "RESEND";
    }
  ): Promise<SingleQrDeliveryResult> {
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
            pass: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    if (!holder) {
      throw new HttpError("Festival pass holder not found", 404);
    }

    // Eligibility check 1: PassPurchase status must be CONFIRMED
    if (holder.passPurchase.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Cannot deliver QR: Pass purchase order is not confirmed (Status: ${holder.passPurchase.status})`,
        400
      );
    }

    // Eligibility check 2: Holder must be active
    if (!holder.isActive) {
      throw new HttpError("Cannot deliver QR: Pass holder is inactive or revoked", 403);
    }

    // Eligibility check 3: Holder must have QR identity token
    if (!holder.qrToken) {
      throw new HttpError("Pass holder does not have an assigned QR token", 404);
    }

    // Determine target recipient email
    let targetEmail: string;
    let isCustomRecipient = false;

    if (options?.customRecipientEmail && options.customRecipientEmail.trim() !== "") {
      const custom = options.customRecipientEmail.trim().toLowerCase();
      if (!this.isValidEmail(custom)) {
        throw new HttpError("Invalid custom recipient email address format", 400);
      }
      targetEmail = custom;
      isCustomRecipient = true;
    } else {
      if (!holder.email || !this.isValidEmail(holder.email)) {
        throw new HttpError("Cannot deliver QR: Pass holder has no valid email address on file", 400);
      }
      targetEmail = holder.email.trim().toLowerCase();
    }

    const isResend = Boolean(options?.isResend);
    const deliveryMethod: "AUTOMATIC" | "MANUAL" | "BULK_MANUAL" | "RESEND" =
      options?.deliveryMethod || (isResend ? "RESEND" : "MANUAL");

    // Guard: Prevent automatic delivery from resending if holder has already been sent their email
    if (deliveryMethod === "AUTOMATIC" && holder.qrEmailSent && !isResend) {
      console.log(
        `[QR EMAIL DELIVERY: SKIPPED] Holder ${holder.fullName} (${holder.ticketNumber || holder.id}) already received QR email. Skipping automatic dispatch.`
      );
      return {
        success: true,
        status: (holder.qrEmailStatus as any) || "SENT",
        result: "SENT",
        message: "QR email has already been delivered to this pass holder.",
        simulated: false,
        realEmailsSent: 0,
        holderId: holder.id,
        holderName: holder.fullName,
        ticketNumber: holder.ticketNumber,
        passNumber: holder.passPurchase.passNumber,
        recipient: targetEmail,
        email: targetEmail,
        isCustomRecipient,
        isResend: false,
        deliveryMethod,
        qrEmailSent: true,
        qrEmailSentAt: holder.qrEmailSentAt,
        qrGeneratedAt: holder.qrGeneratedAt,
      };
    }

    const orderIdentifier = holder.passPurchase.passNumber || holder.ticketNumber || holder.id;
    const subject = isResend
      ? `Euphoria 2026 — [Resend] Your Festival Pass Entry QR (${orderIdentifier})`
      : `Euphoria 2026 — Your Festival Pass Entry QR (${orderIdentifier})`;

    // Check server-side safety switch:
    const deliveryEnabled = isQrEmailDeliveryEnabled();

    const now = new Date();
    const existingLogs = Array.isArray(holder.qrDeliveryLogs)
      ? (holder.qrDeliveryLogs as any[])
      : [];

    const newLogEntry = {
      timestamp: now.toISOString(),
      method: deliveryMethod,
      recipient: targetEmail,
      isCustomRecipient,
      isResend,
      status: deliveryEnabled ? "SENT" : "SIMULATED",
    };

    const updatedLogs = [...existingLogs, newLogEntry];
    const initialDeliveryMethod =
      holder.qrDeliveryMethod || (deliveryMethod === "RESEND" ? "MANUAL" : deliveryMethod);

    if (!deliveryEnabled) {
      // ─────────────────────────────────────────────────────────────
      // SAFE SIMULATION MODE (Default / Current)
      // ZERO real emails sent.
      // ─────────────────────────────────────────────────────────────
      console.log(
        `[QR EMAIL DELIVERY: SIMULATED] Recipient: ${targetEmail} | Holder: ${holder.fullName} | Ticket: ${holder.ticketNumber} | Order: ${holder.passPurchase.passNumber} | Method: ${deliveryMethod} | Custom: ${isCustomRecipient} | Resend: ${isResend} | (Real emails disabled: QR_PASS_EMAIL_ENABLED=false)`
      );

      await prisma.passHolder.update({
        where: { id: holder.id },
        data: {
          qrEmailSent: false,
          qrEmailSentAt: null,
          qrDeliveryMethod: initialDeliveryMethod,
          qrDeliveryLogs: updatedLogs,
          qrEmailStatus: DbQrDeliveryStatus.NOT_SENT,
        },
      });

      return {
        success: true,
        status: "SIMULATED",
        result: "READY_SIMULATED",
        message: isResend
          ? "QR email re-delivery preview prepared successfully (Delivery is globally disabled)."
          : "QR email delivery preview prepared successfully (Delivery is globally disabled).",
        simulated: true,
        realEmailsSent: 0,
        holderId: holder.id,
        holderName: holder.fullName,
        ticketNumber: holder.ticketNumber,
        passNumber: holder.passPurchase.passNumber,
        recipient: targetEmail,
        email: targetEmail,
        isCustomRecipient,
        isResend,
        deliveryMethod,
        qrEmailSent: false,
        qrEmailSentAt: null,
        qrGeneratedAt: holder.qrGeneratedAt,
        preview: {
          subject,
          recipient: targetEmail,
          recipientName: holder.fullName,
          holderName: holder.fullName,
          ticketNumber: holder.ticketNumber,
          passNumber: holder.passPurchase.passNumber,
          html: PassQrEmailService.generatePassQrEmailHtml({
            holder,
            passTypeName: holder.passPurchase.pass?.name,
          }),
        },
      };
    }

    // ─────────────────────────────────────────────────────────────
    // REAL EMAIL DISPATCH MODE (Only when QR_PASS_EMAIL_ENABLED=true)
    // Minimal temporary internal email layout for pipeline testing.
    // ─────────────────────────────────────────────────────────────
    try {
      const { qrBuffer } = await PassQrService.getPassHolderQrBuffer(holder.id);

      const host = process.env.SMTP_HOST || "smtp.gmail.com";
      const port = parseInt(process.env.SMTP_PORT || "465", 10);
      const secure =
        process.env.SMTP_SECURE !== undefined
          ? process.env.SMTP_SECURE === "true"
          : port === 465;
      const user = process.env.SMTP_USER;
      const pass = process.env.SMTP_PASS ? process.env.SMTP_PASS.replace(/\s+/g, "") : undefined;
      const rawFrom = process.env.SMTP_FROM || process.env.EMAIL_FROM || user;
      const from = rawFrom
        ? rawFrom.includes("<")
          ? rawFrom
          : `"SAGE Euphoria 2026" <${rawFrom}>`
        : `"SAGE Euphoria 2026" <no-reply@sageuniversity.in>`;

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user && pass ? { user, pass } : undefined,
      });

      const passTypeName = holder.passPurchase.pass?.name || "ALL ACCESS FESTIVAL PASS";
      const cidQr = "festival-pass-qr@sage";
      const passHtml = PassQrEmailService.generatePassQrEmailHtml({
        holder,
        passTypeName,
        cidQr,
      });

      await transporter.sendMail({
        from,
        to: targetEmail,
        subject,
        html: passHtml,
        attachments: [
          {
            filename: `pass-qr-${orderIdentifier}.png`,
            content: qrBuffer,
            contentType: "image/png",
            cid: cidQr,
          },
        ],
      });

      console.log(
        `[QR EMAIL DELIVERY: DISPATCHED] Real email successfully sent to ${targetEmail} for order ${orderIdentifier} (Method: ${deliveryMethod})`
      );

      await prisma.passHolder.update({
        where: { id: holder.id },
        data: {
          qrEmailSent: true,
          qrEmailSentAt: now,
          qrDeliveryMethod: initialDeliveryMethod,
          qrDeliveryLogs: updatedLogs,
          qrEmailStatus: DbQrDeliveryStatus.SENT,
          qrEmailSendCount: (holder.qrEmailSendCount || 0) + 1,
        },
      });

      return {
        success: true,
        status: "SENT",
        result: "SENT",
        message: `QR email dispatched successfully to ${targetEmail}.`,
        realEmailsSent: 1,
        holderId: holder.id,
        holderName: holder.fullName,
        ticketNumber: holder.ticketNumber,
        passNumber: holder.passPurchase.passNumber,
        recipient: targetEmail,
        email: targetEmail,
        isCustomRecipient,
        isResend,
        deliveryMethod,
        qrEmailSent: true,
        qrEmailSentAt: now,
        qrGeneratedAt: holder.qrGeneratedAt,
      };
    } catch (err: any) {
      console.error(
        `[QR EMAIL DELIVERY: ERROR] Failed to send real email to ${targetEmail}:`,
        err?.message
      );

      const failedLogEntry = {
        timestamp: new Date().toISOString(),
        method: deliveryMethod,
        recipient: targetEmail,
        isCustomRecipient,
        isResend,
        status: "FAILED",
        error: err?.message || "SMTP error",
      };

      await prisma.passHolder.update({
        where: { id: holder.id },
        data: {
          qrDeliveryLogs: [...existingLogs, failedLogEntry],
          qrEmailStatus: DbQrDeliveryStatus.FAILED,
        },
      }).catch(() => {});

      throw new HttpError(`Failed to send QR email: ${err?.message || "SMTP error"}`, 500);
    }
  }

  /**
   * Bulk order delivery: Dispatches (or simulates) QR email delivery for all PassHolders
   * in a given PassPurchase order.
   *
   * Resilient execution:
   * - Processes each holder independently.
   * - If one holder has a missing/invalid email or is inactive, skips that holder safely.
   * - Continues processing all other holders.
   * - Never fails the whole bulk operation due to one faulty holder.
   */
  public static async deliverOrderAllQrEmails(
    purchaseId: string,
    options?: {
      deliveryMethod?: "AUTOMATIC" | "MANUAL" | "BULK_MANUAL" | "RESEND";
    }
  ): Promise<BulkQrDeliveryResult> {
    if (!purchaseId || typeof purchaseId !== "string" || purchaseId.trim() === "") {
      throw new HttpError("Pass purchase ID is required", 400);
    }

    const purchase = await prisma.passPurchase.findUnique({
      where: { id: purchaseId.trim() },
      include: {
        holders: {
          orderBy: { holderIndex: "asc" },
        },
      },
    });

    if (!purchase) {
      throw new HttpError("Pass purchase not found", 404);
    }

    if (purchase.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Cannot deliver QR: Pass purchase order is not confirmed (Status: ${purchase.status})`,
        400
      );
    }

    const processedHolders: SingleQrDeliveryResult[] = [];
    const skippedHolders: Array<{
      holderId: string;
      holderIndex: number;
      fullName: string;
      email?: string | null;
      reason: string;
      code: "INVALID_EMAIL" | "INACTIVE_HOLDER" | "NO_QR_TOKEN" | "ORDER_UNCONFIRMED";
    }> = [];

    let totalRealEmailsSent = 0;
    const batchMethod = options?.deliveryMethod || "AUTOMATIC";

    for (const h of purchase.holders) {
      // Check 0: Prevent duplicate emails during automatic order delivery
      if (batchMethod === "AUTOMATIC" && h.qrEmailSent) {
        continue;
      }

      // Check 1: Email validity
      if (!h.email || h.email.trim() === "") {
        skippedHolders.push({
          holderId: h.id,
          holderIndex: h.holderIndex,
          fullName: h.fullName,
          email: h.email,
          reason: "Email Missing",
          code: "INVALID_EMAIL",
        });
        continue;
      }

      if (!this.isValidEmail(h.email)) {
        skippedHolders.push({
          holderId: h.id,
          holderIndex: h.holderIndex,
          fullName: h.fullName,
          email: h.email,
          reason: "Invalid email address",
          code: "INVALID_EMAIL",
        });
        continue;
      }

      // Check 2: Active status
      if (!h.isActive) {
        skippedHolders.push({
          holderId: h.id,
          holderIndex: h.holderIndex,
          fullName: h.fullName,
          email: h.email,
          reason: "Pass holder is inactive or revoked",
          code: "INACTIVE_HOLDER",
        });
        continue;
      }

      // Check 3: QR Token exists
      if (!h.qrToken) {
        skippedHolders.push({
          holderId: h.id,
          holderIndex: h.holderIndex,
          fullName: h.fullName,
          email: h.email,
          reason: "Pass holder has no QR identity token",
          code: "NO_QR_TOKEN",
        });
        continue;
      }

      // Process eligible holder
      try {
        const result = await this.deliverPassHolderQrEmail(h.id, {
          deliveryMethod: batchMethod,
        });
        totalRealEmailsSent += result.realEmailsSent;
        processedHolders.push(result);
      } catch (err: any) {
        skippedHolders.push({
          holderId: h.id,
          holderIndex: h.holderIndex,
          fullName: h.fullName,
          email: h.email,
          reason: err.message || "Failed to process holder",
          code: "INVALID_EMAIL",
        });
      }
    }

    const deliveryEnabled = isQrEmailDeliveryEnabled();

    console.log(
      `[QR BULK DELIVERY: ${deliveryEnabled ? "DISPATCHED" : "SIMULATED"}] Order ${purchase.passNumber} | Total: ${purchase.holders.length} | Processed: ${processedHolders.length} | Skipped: ${skippedHolders.length} | Real emails: ${totalRealEmailsSent} | Method: ${batchMethod}`
    );

    return {
      success: true,
      status: deliveryEnabled ? "SENT" : "SIMULATED",
      result: deliveryEnabled ? "SENT" : "READY_SIMULATED",
      simulated: !deliveryEnabled,
      message: deliveryEnabled
        ? `Bulk QR emails dispatched for ${processedHolders.length} holder(s). Skipped ${skippedHolders.length} holder(s).`
        : `Email delivery disabled. Bulk QR dispatch preview prepared for ${processedHolders.length} holder(s). Skipped ${skippedHolders.length} holder(s).`,
      realEmailsSent: totalRealEmailsSent,
      summary: {
        totalHolders: purchase.holders.length,
        readyCount: processedHolders.length,
        skippedCount: skippedHolders.length,
        validEmailCount: processedHolders.length,
        missingEmailCount: skippedHolders.filter((s) => s.code === "INVALID_EMAIL").length,
        inactiveCount: skippedHolders.filter((s) => s.code === "INACTIVE_HOLDER" || s.code === "NO_QR_TOKEN").length,
        realEmailsSent: totalRealEmailsSent,
      },
      processedHolders,
      deliverableHolders: processedHolders,
      skippedHolders,
    };
  }

  /**
   * Automatic delivery hook invoked AFTER payment confirmation.
   *
   * STRICT SAFETY GUARANTEE:
   * Any error inside this hook is safely caught and logged.
   * QR email preparation failures NEVER reverse successful payment, NEVER modify
   * payment status, and NEVER break Easebuzz webhook callbacks.
   */
  public static async automaticDeliveryHook(purchaseId: string): Promise<BulkQrDeliveryResult | null> {
    try {
      console.log(`[QR EMAIL HOOK] Automatic QR email delivery hook triggered for order: ${purchaseId}`);
      const result = await this.deliverOrderAllQrEmails(purchaseId, {
        deliveryMethod: "AUTOMATIC",
      });
      console.log(`[QR EMAIL HOOK] Hook finished with status: ${result.status} (realEmailsSent: ${result.realEmailsSent})`);
      return result;
    } catch (err: any) {
      console.error(
        `[QR EMAIL HOOK] Non-fatal error during automatic QR email hook for order ${purchaseId}:`,
        err?.message || err
      );
      return null;
    }
  }
}
