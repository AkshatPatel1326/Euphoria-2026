export interface FestivalDayConfig {
  day: number;
  name: string;
  dateString: string;
  isActive: boolean;
  description: string;
}

/**
 * Euphoria Festival Pass Days Configuration
 * Official Festival Dates:
 * - 28 October 2026 (Day 1) -> ACTIVE
 * - 29 October 2026 (Day 2) -> ACTIVE
 * - 30 October 2026 (Day 3) -> ACTIVE
 *
 * System uses the permanent QR code token across all dates.
 * Backend determines the active date and evaluates entry eligibility per festival date.
 */
export const FESTIVAL_DAYS_CONFIG: Record<number, FestivalDayConfig> = {
  1: {
    day: 1,
    name: "28 OCT 2026",
    dateString: "2026-10-28",
    isActive: true,
    description: "28 Oct 2026 — Inauguration & Competitions (Active)",
  },
  2: {
    day: 2,
    name: "29 OCT 2026",
    dateString: "2026-10-29",
    isActive: true,
    description: "29 Oct 2026 — Competitions & Pro Night (Active)",
  },
  3: {
    day: 3,
    name: "30 OCT 2026",
    dateString: "2026-10-30",
    isActive: true,
    description: "30 Oct 2026 — Grand Finale & Celebrity Night (Active)",
  },
};

export function getActiveFestivalDays(): FestivalDayConfig[] {
  return Object.values(FESTIVAL_DAYS_CONFIG).filter((d) => d.isActive);
}

export function getAllFestivalDays(): FestivalDayConfig[] {
  return Object.values(FESTIVAL_DAYS_CONFIG);
}

export function getFestivalDayConfig(day: number): FestivalDayConfig | undefined {
  return FESTIVAL_DAYS_CONFIG[day];
}

/**
 * Returns the calendar date string (YYYY-MM-DD) in India Standard Time (Asia/Kolkata).
 * Guarantees that late-night operations do not suffer from UTC date rollover bugs.
 */
export function getKolkataDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

export interface ResolveDayOptions {
  date?: Date;
  dayOverride?: number;
  simulatedDate?: string | Date;
}

/**
 * Authoritatively resolves the target festival day.
 *
 * IN PRODUCTION:
 * - The server-side date in Asia/Kolkata is authoritative.
 * - Client overrides are completely ignored.
 * - Dates outside 28-30 Oct 2026 return null (rejected).
 *
 * IN DEVELOPMENT / TESTING:
 * - Allows explicit testing of 28, 29, 30 Oct or outside dates via:
 *   1. simulatedDate (e.g. "2026-10-28", "2026-10-31")
 *   2. dayOverride (1, 2, 3)
 *   3. process.env.FESTIVAL_DATE_OVERRIDE (e.g. "2026-10-28")
 * - If none of these match or if simulated date is outside festival dates, returns null.
 */
export function resolveFestivalDay(
  dateOrOptions?: Date | ResolveDayOptions,
  dayOverrideArg?: number
): { day: number; config: FestivalDayConfig; isOverride: boolean } | null {
  let date: Date = new Date();
  let dayOverride: number | undefined = dayOverrideArg;
  let simulatedDate: string | Date | undefined;

  if (dateOrOptions instanceof Date) {
    date = dateOrOptions;
  } else if (dateOrOptions && typeof dateOrOptions === "object") {
    if (dateOrOptions.date) date = dateOrOptions.date;
    if (dateOrOptions.dayOverride !== undefined) dayOverride = dateOrOptions.dayOverride;
    if (dateOrOptions.simulatedDate) simulatedDate = dateOrOptions.simulatedDate;
  }

  const isProduction = process.env.NODE_ENV === "production";

  // DEVELOPMENT / TEST ONLY: support overrides for safe testing
  if (!isProduction) {
    // 1. Simulated date parameter (e.g. "2026-10-28" or outside date "2026-10-31")
    if (simulatedDate) {
      const simDateObj = typeof simulatedDate === "string" ? new Date(simulatedDate) : simulatedDate;
      const simStr = getKolkataDateString(simDateObj);
      for (const [dayNumStr, cfg] of Object.entries(FESTIVAL_DAYS_CONFIG)) {
        if (cfg.dateString === simStr) {
          return { day: Number(dayNumStr), config: cfg, isOverride: true };
        }
      }
      // Explicitly simulated a date outside festival dates -> reject
      return null;
    }

    // 2. Explicit day override (1, 2, 3) from development station or test script
    if (dayOverride !== undefined && dayOverride !== null && !isNaN(Number(dayOverride))) {
      const overrideNum = Number(dayOverride);
      const config = FESTIVAL_DAYS_CONFIG[overrideNum];
      if (config) {
        return { day: overrideNum, config, isOverride: true };
      }
      return null;
    }

    // 3. Environment variable override (e.g. FESTIVAL_DATE_OVERRIDE="2026-10-28")
    if (process.env.FESTIVAL_DATE_OVERRIDE) {
      const envDateStr = process.env.FESTIVAL_DATE_OVERRIDE.trim();
      for (const [dayNumStr, cfg] of Object.entries(FESTIVAL_DAYS_CONFIG)) {
        if (cfg.dateString === envDateStr) {
          return { day: Number(dayNumStr), config: cfg, isOverride: true };
        }
      }
    }
  }

  // Authoritative server-side check using Asia/Kolkata timezone
  const kolkataDateStr = getKolkataDateString(date);

  for (const [dayNumStr, cfg] of Object.entries(FESTIVAL_DAYS_CONFIG)) {
    if (cfg.dateString === kolkataDateStr) {
      return { day: Number(dayNumStr), config: cfg, isOverride: false };
    }
  }

  // Not an active festival date
  return null;
}
