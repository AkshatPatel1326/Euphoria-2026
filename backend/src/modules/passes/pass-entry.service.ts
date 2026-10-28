import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, Role } from "../../../generated/prisma/client";
import { isEventQrSupported } from "../events/event-qr.service";
import { EventEntryService } from "../events/event-entry.service";
import {
  resolveFestivalDay,
  getAllFestivalDays,
  getActiveFestivalDays,
  FESTIVAL_DAYS_CONFIG,
  setTestDateOverridesEnabled,
  areTestDateOverridesEnabled,
  resetFestivalDayRuntimeState,
  getKolkataDateString,
  formatFestivalDayName,
} from "../../config/festivalDays";

export type ScanEntryStatus =
  | "VALID"
  | "ALREADY_USED"
  | "INVALID"
  | "INACTIVE"
  | "UNCONFIRMED"
  | "DAY_DISABLED"
  | "INVALID_DAY"
  | "INVALID_EVENT"
  | "EVENT_DATE_INACTIVE"
  | "EVENT_EXPIRED"
  | "UNSUPPORTED_GATE_EVENT";

export interface ScanValidationResult {
  status: ScanEntryStatus;
  message: string;
  entryAllowed: boolean;
  holder?: {
    id: string;
    fullName: string;
    ticketNumber: string | null;
    holderIndex: number;
    passNumber: string;
    isActive: boolean;
    orderStatus: string;
  };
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
  day: number;
  dayName: string;
  gate?: string;
  entry?: {
    id: string;
    enteredAt: Date;
    gate: string | null;
    scannedBy: string | null;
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

export class PassEntryService {
  public static setTestDateOverridesEnabled = setTestDateOverridesEnabled;
  public static areTestDateOverridesEnabled = areTestDateOverridesEnabled;
  public static resetFestivalDayRuntimeState = resetFestivalDayRuntimeState;

  /**
   * Retrieves scanner settings, active days, and entry statistics for the Admin Scanner UI.
   */
  public static async getScannerConfig() {
    const days = getAllFestivalDays();
    const activeDays = getActiveFestivalDays();
    const resolved = resolveFestivalDay();

    // Suggested gates
    const defaultGates = ["Gate 1 (Main Entrance)", "Gate 2 (North)", "Gate 3 (VIP / Staff)"];

    // Count today's entries for the resolved active day
    // If today is resolved and active, use it; otherwise default to the first active festival day
    const currentDayNum = (resolved && resolved.config.isActive)
      ? resolved.day
      : (activeDays.length > 0 ? activeDays[0].day : 2);

    const entriesCount = await prisma.passEntry.count({
      where: { day: currentDayNum },
    });

    const kolkataDateStr = getKolkataDateString();
    const currentDateFormatted = formatFestivalDayName(kolkataDateStr);

    return {
      festivalDays: days,
      activeDays,
      currentDay: currentDayNum,
      currentDayName: FESTIVAL_DAYS_CONFIG[currentDayNum]?.name || FESTIVAL_DAYS_CONFIG[2]?.name || "Festival Day",
      currentDateString: kolkataDateStr,
      currentDateFormatted,
      isDayActive: Boolean(resolved && resolved.config.isActive),
      suggestedGates: defaultGates,
      totalDayEntries: entriesCount,
    };
  }

  /**
   * Core Entry Validation & Recording Engine.
   * Atomically validates pass identity (via QR token or Ticket Number)
   * and records a single PassEntry per holder per festival day.
   */
  public static async validateAndRecordEntry(params: {
    tokenOrTicket: string;
    day?: number;
    gate?: string;
    simulatedDate?: string | Date;
    date?: Date;
    scannerUser: ScannerUserContext;
  }): Promise<ScanValidationResult> {
    const { tokenOrTicket, day, gate, simulatedDate, date, scannerUser } = params;

    // 1. Sanitize raw input
    const queryStr = (tokenOrTicket || "").trim();
    if (!queryStr) {
      return {
        status: "INVALID",
        message: "INVALID PASS",
        entryAllowed: false,
        day: 0,
        dayName: "Festival Pass",
        gate,
      };
    }

    // 1b. Check if this is an Event Registration Pass (e.g., Standup Comedy, Magic Show)
    // Individual cultural events (such as Standup Comedy on Oct 28) have distinct validity schedules
    // and are tracked in the Registration table rather than the PassHolder table.
    const eventReg = await prisma.registration.findFirst({
      where: {
        OR: [
          { qrToken: queryStr },
          { registrationNumber: { equals: queryStr, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        eventId: true,
      },
    });

    if (eventReg) {
      const eventResult = await EventEntryService.validateAndRecordEntry({
        tokenOrTicket: queryStr,
        eventId: eventReg.eventId,
        gate,
        date,
        simulatedDate,
        scannerUser,
      });

      return {
        status: eventResult.status,
        message: eventResult.message,
        entryAllowed: eventResult.entryAllowed,
        registration: eventResult.registration,
        targetEvent: eventResult.targetEvent,
        day: 1,
        dayName: eventResult.targetEvent?.name || "Event Pass",
        gate: eventResult.entry?.gate || gate,
        entry: eventResult.entry
          ? {
              id: eventResult.entry.id,
              enteredAt: eventResult.entry.enteredAt,
              gate: eventResult.entry.gate,
              scannedBy: eventResult.entry.scannedBy,
            }
          : undefined,
        previousEntry: eventResult.previousEntry
          ? {
              enteredAt: eventResult.previousEntry.enteredAt,
              gate: eventResult.previousEntry.gate,
              scannedBy: eventResult.previousEntry.scannedBy,
            }
          : undefined,
      };
    }

    // 2. PassHolder Lookup (Unified lookup: QR token OR Ticket Number)
    // Supports case-insensitive ticket number input for manual entry fallback
    let holder = await prisma.passHolder.findFirst({
      where: {
        OR: [
          { qrToken: queryStr },
          { ticketNumber: { equals: queryStr, mode: "insensitive" } },
        ],
      },
      include: {
        passPurchase: {
          select: {
            id: true,
            passNumber: true,
            status: true,
            referenceType: true,
            referenceName: true,
          },
        },
      },
    });

    // Check if this pass holder was superseded by reconciliation and aliased to a canonical holder
    if (
      holder &&
      holder.passPurchase?.referenceType === "CANONICAL_HOLDER_ID" &&
      holder.passPurchase.referenceName
    ) {
      const canonicalHolder = await prisma.passHolder.findUnique({
        where: { id: holder.passPurchase.referenceName },
        include: {
          passPurchase: {
            select: {
              id: true,
              passNumber: true,
              status: true,
              referenceType: true,
              referenceName: true,
            },
          },
        },
      });
      if (canonicalHolder) {
        holder = canonicalHolder;
      }
    }

    if (!holder) {
      return {
        status: "INVALID",
        message: "INVALID PASS",
        entryAllowed: false,
        day: 0,
        dayName: "Festival Pass",
        gate,
      };
    }

    // 3. Resolve Festival Day (authoritatively via Asia/Kolkata server time)
    // Client-supplied day/simulatedDate are ignored unless test overrides are explicitly enabled in memory
    const testOverridesAllowed = areTestDateOverridesEnabled();
    const resolved = resolveFestivalDay({
      date: (testOverridesAllowed && date) ? date : new Date(),
      dayOverride: testOverridesAllowed ? day : undefined,
      simulatedDate: testOverridesAllowed ? simulatedDate : undefined,
    });

    if (!resolved) {
      return {
        status: "INVALID_DAY",
        message: "CURRENT DATE IS NOT AN ACTIVE FESTIVAL DATE",
        entryAllowed: false,
        day: 0,
        dayName: "Outside Festival Dates",
        gate,
      };
    }

    const { day: targetDay, config: dayConfig } = resolved;

    // 4. Active Festival Date Guard
    if (!dayConfig.isActive) {
      return {
        status: "DAY_DISABLED",
        message: `${dayConfig.name} IS CURRENTLY NOT ACTIVE FOR ENTRY`,
        entryAllowed: false,
        day: targetDay,
        dayName: dayConfig.name,
        gate,
      };
    }

    const safeHolder = {
      id: holder.id,
      fullName: holder.fullName,
      ticketNumber: holder.ticketNumber,
      holderIndex: holder.holderIndex,
      passNumber: holder.passPurchase.passNumber,
      isActive: holder.isActive,
      orderStatus: holder.passPurchase.status,
    };

    // 5. Order Status Validation
    if (holder.passPurchase.status !== RegistrationStatus.CONFIRMED) {
      return {
        status: "UNCONFIRMED",
        message: "PASS NOT CONFIRMED",
        entryAllowed: false,
        holder: safeHolder,
        day: targetDay,
        dayName: dayConfig.name,
        gate,
      };
    }

    // 6. Holder Active Status Validation
    if (holder.isActive === false) {
      return {
        status: "INACTIVE",
        message: "PASS INACTIVE",
        entryAllowed: false,
        holder: safeHolder,
        day: targetDay,
        dayName: dayConfig.name,
        gate,
      };
    }

    // 7. Atomic Database Transaction: Duplicate Check & PassEntry Record
    try {
      return await prisma.$transaction(async (tx) => {
        // Check if an entry already exists for this holder on this day
        const existingEntry = await tx.passEntry.findUnique({
          where: {
            passHolderId_day: {
              passHolderId: holder.id,
              day: targetDay,
            },
          },
        });

        if (existingEntry) {
          return {
            status: "ALREADY_USED",
            message: "ALREADY USED",
            entryAllowed: false,
            holder: safeHolder,
            day: targetDay,
            dayName: dayConfig.name,
            gate: existingEntry.gate || gate,
            previousEntry: {
              enteredAt: existingEntry.enteredAt,
              gate: existingEntry.gate,
              scannedBy: existingEntry.scannedBy,
            },
          };
        }

        // Create the new entry record
        const newEntry = await tx.passEntry.create({
          data: {
            passHolderId: holder.id,
            day: targetDay,
            gate: (gate || "Gate 1").trim(),
            scannerId: scannerUser.id,
            scannedBy: scannerUser.name || scannerUser.email,
            enteredAt: new Date(),
          },
        });

        return {
          status: "VALID",
          message: "ENTRY ALLOWED",
          entryAllowed: true,
          holder: safeHolder,
          day: targetDay,
          dayName: dayConfig.name,
          gate: newEntry.gate || undefined,
          entry: {
            id: newEntry.id,
            enteredAt: newEntry.enteredAt,
            gate: newEntry.gate,
            scannedBy: newEntry.scannedBy,
          },
        };
      });
    } catch (err: any) {
      // Prisma P2002 (unique constraint violation) or P2034 (transaction write conflict) on [passHolderId, day]
      // This guarantees absolute atomicity when multiple scanners attempt simultaneous entry
      const isUniqueConflict =
        err?.code === "P2002" ||
        err?.code === "P2034" ||
        (typeof err?.message === "string" &&
          (err.message.includes("P2002") ||
            err.message.includes("Unique constraint failed") ||
            err.message.includes("PassEntry_passHolderId_day_key")));

      if (isUniqueConflict) {
        let raceEntry = null;
        try {
          raceEntry = await prisma.passEntry.findUnique({
            where: {
              passHolderId_day: {
                passHolderId: holder.id,
                day: targetDay,
              },
            },
          });
        } catch {
          // Gracefully continue; entryAllowed: false is already guaranteed
        }

        return {
          status: "ALREADY_USED",
          message: "ALREADY USED",
          entryAllowed: false,
          holder: safeHolder,
          day: targetDay,
          dayName: dayConfig.name,
          gate: raceEntry?.gate || gate,
          previousEntry: raceEntry
            ? {
                enteredAt: raceEntry.enteredAt,
                gate: raceEntry.gate,
                scannedBy: raceEntry.scannedBy,
              }
            : undefined,
        };
      }

      throw err;
    }
  }

  /**
   * Retrieves recent pass entries for live gate monitoring.
   */
  public static async getRecentEntries(day?: number, limit: number = 20) {
    const resolved = resolveFestivalDay();
    const targetDay = (typeof day === "number" && day >= 1 && day <= 3)
      ? day
      : (resolved?.day || 2);

    const entries = await prisma.passEntry.findMany({
      where: { day: targetDay },
      include: {
        passHolder: {
          select: {
            id: true,
            fullName: true,
            ticketNumber: true,
            holderIndex: true,
            passPurchase: {
              select: {
                passNumber: true,
              },
            },
          },
        },
      },
      orderBy: { enteredAt: "desc" },
      take: Math.min(100, Math.max(1, limit)),
    });

    return entries.map((e) => ({
      id: e.id,
      day: e.day,
      enteredAt: e.enteredAt,
      gate: e.gate,
      scannedBy: e.scannedBy,
      holder: {
        id: e.passHolder.id,
        fullName: e.passHolder.fullName,
        ticketNumber: e.passHolder.ticketNumber,
        holderIndex: e.passHolder.holderIndex,
        passNumber: e.passHolder.passPurchase.passNumber,
      },
    }));
  }
}
