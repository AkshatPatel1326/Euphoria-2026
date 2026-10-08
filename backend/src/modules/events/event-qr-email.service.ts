import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus } from "../../../generated/prisma/client";
import { isQrEmailDeliveryEnabled } from "../../config/qrEmailConfig";
import { EventQrService, isEventQrSupported, EVENT_QR_SUPPORTED_IDS } from "./event-qr.service";
import nodemailer from "nodemailer";

export type QrDeliveryStatus = "SIMULATED" | "SENT" | "FAILED";
export type QrDeliveryResultCode =
  | "READY_SIMULATED"
  | "SENT"
  | "INVALID_EMAIL"
  | "INELIGIBLE_REGISTRATION"
  | "FAILED";

export interface SingleEventQrDeliveryResult {
  success: boolean;
  status: QrDeliveryStatus;
  result: QrDeliveryResultCode;
  message: string;
  simulated?: boolean;
  realEmailsSent: number;
  registrationId: string;
  registrationNumber: string;
  attendeeName: string;
  eventId: string;
  eventName: string;
  recipient: string;
  email: string;
  isCustomRecipient: boolean;
  isResend: boolean;
  qrEmailSent?: boolean;
  qrEmailSentAt?: Date | null;
  preview?: {
    subject: string;
    recipient: string;
    attendeeName: string;
    registrationNumber: string;
    eventName: string;
  };
}

export interface BulkEventQrDeliveryResult {
  success: boolean;
  status: QrDeliveryStatus;
  result: QrDeliveryResultCode;
  message: string;
  simulated?: boolean;
  realEmailsSent: number;
  summary: {
    totalRegistrations: number;
    readyCount: number;
    skippedCount: number;
    validEmailCount: number;
    missingEmailCount: number;
    realEmailsSent: number;
  };
  processedRegistrations: SingleEventQrDeliveryResult[];
  deliverableRegistrations: SingleEventQrDeliveryResult[];
  skippedRegistrations: Array<{
    registrationId: string;
    registrationNumber: string;
    fullName: string;
    email?: string | null;
    eventId: string;
    eventName: string;
    reason: string;
    code: "INVALID_EMAIL" | "INACTIVE_REGISTRATION" | "UNCONFIRMED" | "UNSUPPORTED_EVENT";
  }>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class EventQrEmailService {
  public static isValidEmail(email: string | null | undefined): boolean {
    if (!email || typeof email !== "string") return false;
    return EMAIL_REGEX.test(email.trim());
  }

  /**
   * Prepares and dispatches (or simulates) Event QR email delivery for an individual registration.
   */
  public static async deliverEventRegistrationQrEmail(
    registrationId: string,
    options?: {
      customRecipientEmail?: string;
      isResend?: boolean;
    }
  ): Promise<SingleEventQrDeliveryResult> {
    if (!registrationId || typeof registrationId !== "string" || registrationId.trim() === "") {
      throw new HttpError("Registration ID is required", 400);
    }

    const reg = await prisma.registration.findUnique({
      where: { id: registrationId.trim() },
      include: {
        event: true,
        user: true,
      },
    });

    if (!reg) {
      throw new HttpError("Registration not found", 404);
    }

    if (!isEventQrSupported(reg.eventId)) {
      throw new HttpError(
        `Event QR delivery is only supported for Standup Comedy and Magic Show.`,
        400
      );
    }

    if (reg.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Cannot deliver QR email. Registration status is ${reg.status}. Only CONFIRMED registrations are eligible.`,
        400
      );
    }

    const recipientEmail = (options?.customRecipientEmail || reg.email || "").trim();
    const isCustomRecipient = Boolean(
      options?.customRecipientEmail &&
      options.customRecipientEmail.trim().toLowerCase() !== (reg.email || "").trim().toLowerCase()
    );

    if (!this.isValidEmail(recipientEmail)) {
      return {
        success: false,
        status: "FAILED",
        result: "INVALID_EMAIL",
        message: `Invalid or missing recipient email address: "${recipientEmail}"`,
        realEmailsSent: 0,
        registrationId: reg.id,
        registrationNumber: reg.registrationNumber,
        attendeeName: reg.fullName || "Attendee",
        eventId: reg.eventId,
        eventName: reg.event?.name || "Festival Event",
        recipient: recipientEmail,
        email: reg.email || "",
        isCustomRecipient,
        isResend: Boolean(options?.isResend),
      };
    }

    // Ensure QR token exists
    let qrToken = reg.qrToken;
    if (!qrToken) {
      qrToken = await EventQrService.provisionEventRegistrationQr(reg.id);
    }

    if (!qrToken) {
      throw new HttpError("Failed to generate QR token for event registration", 500);
    }

    const qrPngBuffer = await EventQrService.generateQrBuffer(qrToken, { width: 500 });
    const isLiveEnabled = isQrEmailDeliveryEnabled();
    const isResend = Boolean(options?.isResend);
    const eventName = reg.event?.name || "Festival Event";
    const subject = isResend
      ? `[RESEND] Your Event QR Entry Pass — ${eventName} | SAGE Euphoria 2026`
      : `Your Event QR Entry Pass — ${eventName} | SAGE Euphoria 2026`;

    if (!isLiveEnabled) {
      console.log(
        `[EventQrEmailService] SIMULATED delivery for ${recipientEmail} (${reg.registrationNumber}) [${eventName}]. (QR_PASS_EMAIL_ENABLED is disabled)`
      );

      const now = new Date();
      await prisma.registration.update({
        where: { id: reg.id },
        data: {
          qrEmailSent: true,
          qrEmailSentAt: now,
        },
      });

      return {
        success: true,
        status: "SIMULATED",
        result: "READY_SIMULATED",
        message: `Simulation Mode: Event QR email prepared for ${recipientEmail}. Real delivery skipped because QR_PASS_EMAIL_ENABLED is false.`,
        simulated: true,
        realEmailsSent: 0,
        registrationId: reg.id,
        registrationNumber: reg.registrationNumber,
        attendeeName: reg.fullName || "Attendee",
        eventId: reg.eventId,
        eventName,
        recipient: recipientEmail,
        email: reg.email || "",
        isCustomRecipient,
        isResend,
        qrEmailSent: true,
        qrEmailSentAt: now,
        preview: {
          subject,
          recipient: recipientEmail,
          attendeeName: reg.fullName || "Attendee",
          registrationNumber: reg.registrationNumber,
          eventName,
        },
      };
    }

    // Live SMTP Delivery
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: parseInt(process.env.SMTP_PORT || "587", 10),
        secure: process.env.SMTP_SECURE === "true",
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD || process.env.SMTP_PASS,
        },
      });

      const htmlContent = this.renderEventEmailHtml({
        attendeeName: reg.fullName || "Attendee",
        registrationNumber: reg.registrationNumber,
        eventName: reg.event?.name || "Festival Event",
        eventDate: reg.event?.date || "",
        eventTime: reg.event?.time || "",
        eventVenue: reg.event?.venue || "Kalpvriksha Auditorium",
        isResend,
      });

      await transporter.sendMail({
        from: `"${process.env.EMAIL_FROM_NAME || "SAGE Euphoria 2026"}" <${process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_USER}>`,
        to: recipientEmail,
        subject,
        html: htmlContent,
        attachments: [
          {
            filename: `event-qr-${reg.registrationNumber}.png`,
            content: qrPngBuffer,
            cid: "event-qr-code",
          },
        ],
      });

      console.log(
        `[EventQrEmailService] LIVE email sent successfully to ${recipientEmail} (${reg.registrationNumber}) [${eventName}]`
      );

      const now = new Date();
      await prisma.registration.update({
        where: { id: reg.id },
        data: {
          qrEmailSent: true,
          qrEmailSentAt: now,
        },
      });

      return {
        success: true,
        status: "SENT",
        result: "SENT",
        message: `Event QR email sent successfully to ${recipientEmail}.`,
        simulated: false,
        realEmailsSent: 1,
        registrationId: reg.id,
        registrationNumber: reg.registrationNumber,
        attendeeName: reg.fullName || "Attendee",
        eventId: reg.eventId,
        eventName,
        recipient: recipientEmail,
        email: reg.email || "",
        isCustomRecipient,
        isResend,
        qrEmailSent: true,
        qrEmailSentAt: now,
      };
    } catch (err: any) {
      console.error(
        `[EventQrEmailService] Delivery failed for ${recipientEmail} (${reg.registrationNumber}):`,
        err?.message
      );
      return {
        success: false,
        status: "FAILED",
        result: "FAILED",
        message: `Failed to deliver email to ${recipientEmail}: ${err?.message || "SMTP error"}`,
        realEmailsSent: 0,
        registrationId: reg.id,
        registrationNumber: reg.registrationNumber,
        attendeeName: reg.fullName || "Attendee",
        eventId: reg.eventId,
        eventName,
        recipient: recipientEmail,
        email: reg.email || "",
        isCustomRecipient,
        isResend,
      };
    }
  }

  /**
   * Bulk Event QR Email Delivery with independent recipient processing.
   */
  public static async deliverBulkEventQrEmails(
    eventIds?: string[]
  ): Promise<BulkEventQrDeliveryResult> {
    const targetEventIds = eventIds && eventIds.length > 0
      ? eventIds.filter((id) => isEventQrSupported(id))
      : [...EVENT_QR_SUPPORTED_IDS];

    const registrations = await prisma.registration.findMany({
      where: {
        eventId: { in: targetEventIds },
      },
      include: {
        event: true,
        user: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const isLive = isQrEmailDeliveryEnabled();
    const processed: SingleEventQrDeliveryResult[] = [];
    const deliverable: SingleEventQrDeliveryResult[] = [];
    const skipped: BulkEventQrDeliveryResult["skippedRegistrations"] = [];
    let totalRealEmailsSent = 0;

    for (const reg of registrations) {
      const eventName = reg.event?.name || "Festival Event";

      if (reg.status !== RegistrationStatus.CONFIRMED) {
        skipped.push({
          registrationId: reg.id,
          registrationNumber: reg.registrationNumber,
          fullName: reg.fullName || "Attendee",
          email: reg.email,
          eventId: reg.eventId,
          eventName,
          reason: `Registration status is ${reg.status} (only CONFIRMED eligible).`,
          code: "UNCONFIRMED",
        });
        continue;
      }

      if (!reg.isActive) {
        skipped.push({
          registrationId: reg.id,
          registrationNumber: reg.registrationNumber,
          fullName: reg.fullName || "Attendee",
          email: reg.email,
          eventId: reg.eventId,
          eventName,
          reason: `Registration is inactive/revoked.`,
          code: "INACTIVE_REGISTRATION",
        });
        continue;
      }

      if (!this.isValidEmail(reg.email)) {
        skipped.push({
          registrationId: reg.id,
          registrationNumber: reg.registrationNumber,
          fullName: reg.fullName || "Attendee",
          email: reg.email,
          eventId: reg.eventId,
          eventName,
          reason: `Invalid or missing attendee email address.`,
          code: "INVALID_EMAIL",
        });
        continue;
      }

      // Process delivery independently
      const res = await this.deliverEventRegistrationQrEmail(reg.id, {
        isResend: false,
      });

      processed.push(res);
      totalRealEmailsSent += res.realEmailsSent;

      if (res.success) {
        deliverable.push(res);
      }
    }

    return {
      success: true,
      status: isLive ? "SENT" : "SIMULATED",
      result: isLive ? "SENT" : "READY_SIMULATED",
      message: isLive
        ? `Bulk dispatch complete: ${deliverable.length} sent, ${skipped.length} skipped, ${processed.length - deliverable.length} failed.`
        : `Bulk simulation complete: ${deliverable.length} ready, ${skipped.length} skipped.`,
      simulated: !isLive,
      realEmailsSent: totalRealEmailsSent,
      summary: {
        totalRegistrations: registrations.length,
        readyCount: deliverable.length,
        skippedCount: skipped.length,
        validEmailCount: deliverable.length,
        missingEmailCount: skipped.filter((s) => s.code === "INVALID_EMAIL").length,
        realEmailsSent: totalRealEmailsSent,
      },
      processedRegistrations: processed,
      deliverableRegistrations: deliverable,
      skippedRegistrations: skipped,
    };
  }

  /**
   * Automatic background delivery hook triggered post-payment confirmation.
   * Safe: Never throws or interrupts payment flow.
   */
  public static async automaticDeliveryHook(registrationId: string): Promise<void> {
    try {
      const reg = await prisma.registration.findUnique({
        where: { id: registrationId },
        select: { id: true, eventId: true, status: true },
      });

      if (!reg || !isEventQrSupported(reg.eventId) || reg.status !== RegistrationStatus.CONFIRMED) {
        return;
      }

      console.log(`[EventQrEmailService] Triggering automatic QR email hook for registration=${registrationId}`);
      await this.deliverEventRegistrationQrEmail(registrationId);
    } catch (err: any) {
      console.error(
        `[EventQrEmailService] Non-fatal error in automatic QR email hook for registration=${registrationId}:`,
        err?.message
      );
    }
  }

  /**
   * Renders the branded HTML email template for Event QR passes.
   */
  private static renderEventEmailHtml(params: {
    attendeeName: string;
    registrationNumber: string;
    eventName: string;
    eventDate: string;
    eventTime: string;
    eventVenue: string;
    isResend: boolean;
  }): string {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${params.eventName} — Entry QR Pass</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0d0714; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #ffffff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #0d0714; padding: 30px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background: linear-gradient(180deg, #1f1130 0%, #12091c 100%); border: 1px solid #ffaa00; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
          <!-- Header Banner -->
          <tr>
            <td style="padding: 30px 25px 20px; text-align: center; background: linear-gradient(135deg, #2b1442 0%, #150a21 100%); border-bottom: 1px solid rgba(255, 170, 0, 0.2);">
              <p style="margin: 0; color: #ffc107; font-size: 13px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase;">SAGE University Indore • Euphoria 2026</p>
              <h1 style="margin: 10px 0 5px; color: #ffffff; font-size: 24px; font-weight: 800; letter-spacing: 0.5px;">${params.eventName}</h1>
              <p style="margin: 0; color: #d1c4e9; font-size: 14px;">Official Event Admission Pass</p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 25px;">
              <p style="margin: 0 0 15px; color: #e0e0e0; font-size: 15px; line-height: 1.5;">
                Hello <strong style="color: #ffffff;">${params.attendeeName}</strong>,
              </p>
              <p style="margin: 0 0 20px; color: #b39ddb; font-size: 14px; line-height: 1.5;">
                Your entry credential for <strong>${params.eventName}</strong> is confirmed. Please present the QR code below at the venue entrance gate for entry scanning.
              </p>

              <!-- Event Details Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 170, 0, 0.15); border-radius: 10px; margin-bottom: 25px;">
                <tr>
                  <td style="padding: 15px 20px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="4">
                      <tr>
                        <td style="color: #9e9e9e; font-size: 13px; width: 40%;">Registration No:</td>
                        <td style="color: #ffca28; font-size: 13px; font-weight: 700; font-family: monospace;">${params.registrationNumber}</td>
                      </tr>
                      <tr>
                        <td style="color: #9e9e9e; font-size: 13px;">Date:</td>
                        <td style="color: #ffffff; font-size: 13px; font-weight: 600;">${params.eventDate}</td>
                      </tr>
                      <tr>
                        <td style="color: #9e9e9e; font-size: 13px;">Time:</td>
                        <td style="color: #ffffff; font-size: 13px; font-weight: 600;">${params.eventTime}</td>
                      </tr>
                      <tr>
                        <td style="color: #9e9e9e; font-size: 13px;">Venue:</td>
                        <td style="color: #ffffff; font-size: 13px; font-weight: 600;">${params.eventVenue}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- QR Code Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: #ffffff; border-radius: 12px; margin-bottom: 25px; box-shadow: 0 4px 15px rgba(0,0,0,0.3);">
                <tr>
                  <td align="center" style="padding: 25px 20px;">
                    <p style="margin: 0 0 15px; color: #1a1a1a; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">
                      Single-Use Event QR Code
                    </p>
                    <img src="cid:event-qr-code" alt="Event Entry QR Code" width="240" height="240" style="display: block; border: 4px solid #1a1a1a; border-radius: 8px; margin: 0 auto;" />
                    <p style="margin: 15px 0 0; color: #555555; font-size: 12px; font-family: monospace;">
                      ${params.registrationNumber}
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Entry Rules -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: rgba(255, 170, 0, 0.08); border-left: 3px solid #ffaa00; border-radius: 4px; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 12px 15px;">
                    <p style="margin: 0; color: #ffecb3; font-size: 12px; line-height: 1.5;">
                      <strong>⚠️ Entry Guidelines:</strong><br>
                      • This QR code allows strictly <strong>1 admission</strong> for the registered attendee.<br>
                      • Once scanned at the auditorium gate, the QR code becomes inactive.<br>
                      • Please carry a valid Student / Government Photo ID alongside this pass.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 25px; background-color: #0a0410; border-top: 1px solid rgba(255, 255, 255, 0.08); text-align: center;">
              <p style="margin: 0 0 5px; color: #85749c; font-size: 12px;">
                SAGE Euphoria 2026 • Annual Cultural & Technical Festival
              </p>
              <p style="margin: 0; color: #5a4a70; font-size: 11px;">
                For queries or gate assistance, visit the Helpdesk or contact euphoria@sageuniversity.in
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
  }
}
