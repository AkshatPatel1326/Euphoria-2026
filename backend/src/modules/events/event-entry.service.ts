import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, Role } from "../../../generated/prisma/client";
import { isEventQrSupported } from "./event-qr.service";
import {
  getKolkataDateString,
  areTestDateOverridesEnabled,
} from "../../config/festivalDays";

export type ScanEventEntryStatus =
  | "VALID"
  | "INVALID_EVENT"
  | "ALREADY_USED"
  | "INVALID"
  | "INACTIVE"
  | "UNCONFIRMED"
  | "UNSUPPORTED_GATE_EVENT"
  | "EVENT_DATE_INACTIVE"
  | "EVENT_EXPIRED";

export function parseEventDateToKolkataDateString(
  eventDateStr: string | null | undefined
): string | null {
  if (!eventDateStr) return null;
  const trimmed = eventDateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (match) {
    const day = parseInt(match[1], 10);
    const monthName = match[2].toLowerCase().substring(0, 3);
    const year = match[3];
    const months: Record<string, string> = {
      jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
      jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
    };
    const month = months[monthName];
    if (month && !isNaN(day)) {
      return `${year}-${month}-${String(day).padStart(2, "0")}`;
    }
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return getKolkataDateString(parsed);
  }
  return null;
}

export interface EventScanValidationResult {
  status: ScanEventEntryStatus;
  message: string;
  entryAllowed: boolean;
  registration?: {
    id: string;
    registrationNumber: string;
    fullName: string;
    email: string;
    eventId: string;
    eventName: string;
    eventDate?: string;
    status: string;
    isActive: boolean;
  };
  targetEvent?: {
    id: string;
    name: string;
    date?: string;
    venue?: string;
  };
  entry?: {
    id: string;
    enteredAt: Date;
    gate: string | null;
    scannedBy: string | null;
    scannerId: string | null;
  };
  previousEntry?: {
    enteredAt: Date;
    gate: string | null;
    scannedBy: string | null;
  };
}

export interface ScannerUserContext {
  id: string;
  email: string;
  name?: string;
  role: Role;
}

export class EventEntryService {
  /**
   * Validates and records an Event Entry scan.
   * Atomically checks registration status, event matching, and prevents duplicate entries.
   */
  public static async validateAndRecordEntry(params: {
    tokenOrTicket: string;
    eventId?: string;
    gate?: string;
    date?: Date;
    simulatedDate?: string | Date;
    scannerUser: ScannerUserContext;
  }): Promise<EventScanValidationResult> {
    const { tokenOrTicket, eventId, gate, date, simulatedDate, scannerUser } = params;

    if (!tokenOrTicket || typeof tokenOrTicket !== "string" || tokenOrTicket.trim() === "") {
      return {
        status: "INVALID",
        message: "No QR token or registration number provided.",
        entryAllowed: false,
      };
    }

    const cleanInput = tokenOrTicket.trim();

    // 1. Lookup Registration by qrToken OR registrationNumber (case-insensitive)
    const registration = await prisma.registration.findFirst({
      where: {
        OR: [
          { qrToken: cleanInput },
          { registrationNumber: { equals: cleanInput, mode: "insensitive" } },
        ],
      },
      include: {
        event: true,
        eventEntry: true,
      },
    });

    if (!registration) {
      return {
        status: "INVALID",
        message: "Invalid QR Code / Ticket — No matching event registration found.",
        entryAllowed: false,
      };
    }

    // 2. Determine target event ID
    const effectiveEventId = (eventId && typeof eventId === "string" && eventId.trim() !== "")
      ? eventId.trim()
      : registration.eventId;

    if (!isEventQrSupported(effectiveEventId)) {
      return {
        status: "UNSUPPORTED_GATE_EVENT",
        message: `Event ${effectiveEventId} does not use QR entry scanning.`,
        entryAllowed: false,
      };
    }

    // Lookup gate event details if not included in registration or if different
    const targetEvent = registration.event && registration.event.id === effectiveEventId
      ? registration.event
      : await prisma.event.findUnique({
          where: { id: effectiveEventId },
          select: { id: true, name: true, date: true, venue: true },
        });

    if (!targetEvent) {
      return {
        status: "UNSUPPORTED_GATE_EVENT",
        message: `Target event ${effectiveEventId} not found in database.`,
        entryAllowed: false,
      };
    }

    const regSummary = {
      id: registration.id,
      registrationNumber: registration.registrationNumber,
      fullName: registration.fullName,
      email: registration.email,
      eventId: registration.eventId,
      eventName: registration.event?.name || "Event",
      eventDate: registration.event?.date || "",
      status: registration.status,
      isActive: registration.isActive,
    };

    // 3. Check Event Matching: If caller specified an eventId, ensure this ticket matches that event
    if (registration.eventId !== effectiveEventId) {
      return {
        status: "INVALID_EVENT",
        message: `INVALID EVENT: This ticket is for "${registration.event?.name || registration.eventId}", not "${targetEvent.name}".`,
        entryAllowed: false,
        registration: regSummary,
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
          date: targetEvent.date || undefined,
          venue: targetEvent.venue || undefined,
        },
      };
    }

    // 4. Date Validation (Asia/Kolkata timezone authoritative)
    const testOverridesAllowed = areTestDateOverridesEnabled();
    const effectiveDate = (testOverridesAllowed && date) ? date : new Date();
    const todayKolkata = (testOverridesAllowed && simulatedDate)
      ? (typeof simulatedDate === "string" ? simulatedDate : getKolkataDateString(simulatedDate))
      : getKolkataDateString(effectiveDate);

    const eventDateKolkata = parseEventDateToKolkataDateString(targetEvent.date);
    if (eventDateKolkata && todayKolkata !== eventDateKolkata) {
      const isExpired = todayKolkata > eventDateKolkata;
      return {
        status: isExpired ? "EVENT_EXPIRED" : "EVENT_DATE_INACTIVE",
        message: isExpired
          ? `ENTRY DENIED: This event took place on ${targetEvent.date || eventDateKolkata} and has concluded.`
          : `ENTRY DENIED: This event is scheduled for ${targetEvent.date || eventDateKolkata}. Entry is not permitted today.`,
        entryAllowed: false,
        registration: regSummary,
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
          date: targetEvent.date || undefined,
          venue: targetEvent.venue || undefined,
        },
      };
    }

    // 5. Check Registration Confirmation Status
    if (registration.status !== RegistrationStatus.CONFIRMED) {
      return {
        status: "UNCONFIRMED",
        message: `REGISTRATION NOT CONFIRMED: Status is ${registration.status}. Entry rejected.`,
        entryAllowed: false,
        registration: regSummary,
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
        },
      };
    }

    // 6. Check Active Status
    if (!registration.isActive) {
      return {
        status: "INACTIVE",
        message: "REGISTRATION INACTIVE: This ticket has been cancelled or revoked.",
        entryAllowed: false,
        registration: regSummary,
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
        },
      };
    }

    // 7. Check If Already Used
    if (registration.eventEntry) {
      return {
        status: "ALREADY_USED",
        message: `ALREADY USED: This ticket entered on ${registration.eventEntry.enteredAt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} at ${registration.eventEntry.gate || "Gate"}.`,
        entryAllowed: false,
        registration: regSummary,
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
        },
        previousEntry: {
          enteredAt: registration.eventEntry.enteredAt,
          gate: registration.eventEntry.gate,
          scannedBy: registration.eventEntry.scannedBy,
        },
      };
    }

    // 8. Atomic Recording inside Prisma Transaction with Duplicate Protection
    try {
      const newEntry = await prisma.$transaction(async (tx) => {
        // Double check within transaction
        const existing = await tx.eventEntry.findUnique({
          where: { registrationId: registration.id },
        });

        if (existing) {
          throw new HttpError("ALREADY_USED_CONFLICT", 409);
        }

        return await tx.eventEntry.create({
          data: {
            registrationId: registration.id,
            eventId: effectiveEventId,
            gate: gate || "Main Gate",
            scannerId: scannerUser.id,
            scannedBy: scannerUser.name || scannerUser.email,
          },
        });
      });

      return {
        status: "VALID",
        message: "ENTRY ALLOWED: Valid ticket verified.",
        entryAllowed: true,
        registration: regSummary,
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
          date: targetEvent.date || undefined,
          venue: targetEvent.venue || undefined,
        },
        entry: {
          id: newEntry.id,
          enteredAt: newEntry.enteredAt,
          gate: newEntry.gate,
          scannedBy: newEntry.scannedBy,
          scannerId: newEntry.scannerId,
        },
      };
    } catch (err: any) {
      // Catch duplicate conflict (P2002 or custom conflict)
      if (err.code === "P2002" || err.message === "ALREADY_USED_CONFLICT" || err.statusCode === 409) {
        const existingEntry = await prisma.eventEntry.findUnique({
          where: { registrationId: registration.id },
        });

        return {
          status: "ALREADY_USED",
          message: `ALREADY USED: Entry already logged for this ticket.`,
          entryAllowed: false,
          registration: regSummary,
          targetEvent: {
            id: targetEvent.id,
            name: targetEvent.name,
          },
          previousEntry: existingEntry
            ? {
                enteredAt: existingEntry.enteredAt,
                gate: existingEntry.gate,
                scannedBy: existingEntry.scannedBy,
              }
            : undefined,
        };
      }

      throw err;
    }
  }

  /**
   * Retrieves summary statistics for event gates.
   */
  public static async getEventScannerStats(eventId: string) {
    if (!isEventQrSupported(eventId)) {
      throw new HttpError("Event is not configured for QR scanning", 400);
    }

    const [totalConfirmed, totalEntered] = await Promise.all([
      prisma.registration.count({
        where: { eventId, status: RegistrationStatus.CONFIRMED },
      }),
      prisma.eventEntry.count({
        where: { eventId },
      }),
    ]);

    return {
      eventId,
      totalConfirmed,
      totalEntered,
      remaining: Math.max(0, totalConfirmed - totalEntered),
    };
  }
}
