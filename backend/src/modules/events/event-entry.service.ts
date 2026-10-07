import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, Role } from "../../../generated/prisma/client";
import { isEventQrSupported } from "./event-qr.service";

export type ScanEventEntryStatus =
  | "VALID"
  | "INVALID_EVENT"
  | "ALREADY_USED"
  | "INVALID"
  | "INACTIVE"
  | "UNCONFIRMED"
  | "UNSUPPORTED_GATE_EVENT";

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
    eventId: string;
    gate?: string;
    scannerUser: ScannerUserContext;
  }): Promise<EventScanValidationResult> {
    const { tokenOrTicket, eventId, gate, scannerUser } = params;

    if (!tokenOrTicket || typeof tokenOrTicket !== "string" || tokenOrTicket.trim() === "") {
      return {
        status: "INVALID",
        message: "No QR token or registration number provided.",
        entryAllowed: false,
      };
    }

    if (!eventId || typeof eventId !== "string" || eventId.trim() === "") {
      return {
        status: "UNSUPPORTED_GATE_EVENT",
        message: "Scanner must select an event gate before scanning.",
        entryAllowed: false,
      };
    }

    const cleanInput = tokenOrTicket.trim();
    const cleanEventId = eventId.trim();

    if (!isEventQrSupported(cleanEventId)) {
      return {
        status: "UNSUPPORTED_GATE_EVENT",
        message: `Event ${cleanEventId} does not use QR entry scanning.`,
        entryAllowed: false,
      };
    }

    // Lookup gate event details
    const targetEvent = await prisma.event.findUnique({
      where: { id: cleanEventId },
      select: { id: true, name: true, date: true, venue: true },
    });

    if (!targetEvent) {
      return {
        status: "UNSUPPORTED_GATE_EVENT",
        message: `Target event ${cleanEventId} not found in database.`,
        entryAllowed: false,
      };
    }

    // Lookup Registration by qrToken OR registrationNumber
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
        targetEvent: {
          id: targetEvent.id,
          name: targetEvent.name,
          date: targetEvent.date || undefined,
          venue: targetEvent.venue || undefined,
        },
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

    // 1. Check Event Matching: Is this ticket for the gate currently being scanned?
    if (registration.eventId !== cleanEventId) {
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

    // 2. Check Registration Confirmation Status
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

    // 3. Check Active Status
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

    // 4. Check If Already Used
    if (registration.eventEntry) {
      return {
        status: "ALREADY_USED",
        message: `ALREADY USED: This ticket entered on ${registration.eventEntry.enteredAt.toLocaleTimeString()} at ${registration.eventEntry.gate || "Gate"}.`,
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

    // 5. Atomic Recording inside Prisma Transaction with Duplicate Protection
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
            eventId: cleanEventId,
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
