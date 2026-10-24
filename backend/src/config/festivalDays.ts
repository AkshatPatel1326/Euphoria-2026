export interface FestivalDayConfig {
  day: number;
  name: string;
  dateString: string;
  isActive: boolean;
  description: string;
}

/**
 * Standard festival day identifiers preserving internal DAY_1, DAY_2, DAY_3 compatibility.
 */
export enum FestivalDayEnum {
  DAY_1 = 1,
  DAY_2 = 2,
  DAY_3 = 3,
}

export const FESTIVAL_DAY_IDENTIFIERS = {
  DAY_1: 1,
  DAY_2: 2,
  DAY_3: 3,
} as const;

/**
 * Default fallback dates for Euphoria 2026.
 * Authoritative timezone: Asia/Kolkata.
 */
export const DEFAULT_FESTIVAL_DATES: Record<number, string> = {
  1: "2026-10-28",
  2: "2026-10-29",
  3: "2026-10-30",
};

// Runtime overrides for testing and dynamic configuration
let runtimeDay1ActiveOverride: boolean | null = null;
let runtimeFestivalDatesOverride: Record<number, string> | null = null;

// Security-critical flag: test date overrides are strictly forbidden in any running server
// (production, staging, preview, development). Only automated tests may explicitly enable this.
let runtimeTestOverridesAllowed = false;

/**
 * Programmatically enables or disables test date overrides (e.g. simulatedDate or dayOverride).
 * MUST ONLY be called within automated test suites.
 */
export function setTestDateOverridesEnabled(enabled: boolean = true): void {
  runtimeTestOverridesAllowed = enabled;
}

/**
 * Checks whether test date overrides are currently enabled in memory.
 */
export function areTestDateOverridesEnabled(): boolean {
  return runtimeTestOverridesAllowed;
}

/**
 * Resets all runtime festival configuration overrides.
 */
export function resetFestivalDayRuntimeState(): void {
  runtimeDay1ActiveOverride = null;
  runtimeFestivalDatesOverride = null;
  runtimeTestOverridesAllowed = false;
}

/**
 * Retrieves the configured calendar date string (YYYY-MM-DD) for a given festival day.
 * Precedence:
 * 1. Runtime override (for automated testing without env mutation)
 * 2. Environment variables:
 *    DAY_1 -> FESTIVAL_DAY_1_DATE
 *    DAY_2 -> FESTIVAL_DAY_2_DATE
 *    DAY_3 -> FESTIVAL_DAY_3_DATE
 * 3. Default date:
 *    DAY_1 -> "2026-10-28"
 *    DAY_2 -> "2026-10-29"
 *    DAY_3 -> "2026-10-30"
 */
export function getFestivalDateString(day: number): string {
  if (runtimeFestivalDatesOverride && runtimeFestivalDatesOverride[day]) {
    return runtimeFestivalDatesOverride[day];
  }
  if (day === 1) {
    return (
      process.env.FESTIVAL_DAY_1_DATE?.trim() ||
      DEFAULT_FESTIVAL_DATES[1]
    );
  }
  if (day === 2) {
    return (
      process.env.FESTIVAL_DAY_2_DATE?.trim() ||
      DEFAULT_FESTIVAL_DATES[2]
    );
  }
  if (day === 3) {
    return (
      process.env.FESTIVAL_DAY_3_DATE?.trim() ||
      DEFAULT_FESTIVAL_DATES[3]
    );
  }
  return DEFAULT_FESTIVAL_DATES[day] || "";
}

/**
 * Programmatically overrides configured festival dates (used in tests or dynamic runtime reload).
 * Pass null to clear overrides.
 */
export function setFestivalDatesOverride(
  dates: {
    1?: string;
    2?: string;
    3?: string;
    day1?: string;
    day2?: string;
    day3?: string;
  } | null
): void {
  if (!dates) {
    runtimeFestivalDatesOverride = null;
    return;
  }
  runtimeFestivalDatesOverride = {
    1: dates[1] || dates.day1 || getFestivalDateString(1),
    2: dates[2] || dates.day2 || getFestivalDateString(2),
    3: dates[3] || dates.day3 || getFestivalDateString(3),
  };
}

/**
 * Converts a YYYY-MM-DD date string into an authoritative display name (e.g. "28 OCT 2026", "27 OCT 2026").
 * Safe against UTC date shifts; uses explicit integer calendar components.
 */
export function formatFestivalDayName(dateString: string): string {
  const parts = dateString.split("-");
  if (parts.length === 3) {
    const y = parts[0];
    const mNum = parseInt(parts[1], 10);
    const dNum = parseInt(parts[2], 10);
    const months = [
      "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
      "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
    ];
    if (mNum >= 1 && mNum <= 12 && !isNaN(dNum)) {
      return `${dNum} ${months[mNum - 1]} ${y}`;
    }
  }
  return dateString;
}

/**
 * Checks whether Day 1 entry is actively enabled.
 * Day 1 is inactive by default unless explicitly enabled via:
 * 1. Runtime override: setDay1Active(true) / setOct28Active(true)
 * 2. Environment variable: ENABLE_DAY_1_PASS_ENTRY="true", ENABLE_OCT_28_PASS_ENTRY="true", or EUPHORIA_OCT_28_ACTIVE="true"
 */
export function isDay1PassEntryActive(): boolean {
  if (runtimeDay1ActiveOverride !== null) {
    return runtimeDay1ActiveOverride;
  }
  return (
    process.env.ENABLE_DAY_1_PASS_ENTRY === "true" ||
    process.env.ENABLE_OCT_28_PASS_ENTRY === "true" ||
    process.env.EUPHORIA_OCT_28_ACTIVE === "true"
  );
}

// Backwards-compatible alias for existing callers
export const isOct28PassEntryActive = isDay1PassEntryActive;

/**
 * Programmatically activates or deactivates Day 1 for Festival Pass entry.
 * Pass null to revert to environment variable evaluation.
 */
export function setDay1Active(active: boolean | null): void {
  runtimeDay1ActiveOverride = active;
}

// Backwards-compatible alias for existing callers
export const setOct28Active = setDay1Active;

/**
 * Returns the centralized, authoritative configuration for all Euphoria 2026 festival days.
 * Dynamically resolves dates and names from configuration.
 * Authoritative timezone: Asia/Kolkata.
 */
export function getFestivalDaysConfig(): Record<number, FestivalDayConfig> {
  const isDay1Active = isDay1PassEntryActive();
  const d1Date = getFestivalDateString(1);
  const d2Date = getFestivalDateString(2);
  const d3Date = getFestivalDateString(3);

  const d1Name = formatFestivalDayName(d1Date);
  const d2Name = formatFestivalDayName(d2Date);
  const d3Name = formatFestivalDayName(d3Date);

  return {
    1: {
      day: 1,
      name: d1Name,
      dateString: d1Date,
      isActive: isDay1Active,
      description: isDay1Active
        ? `${d1Name} — Inauguration & Competitions (Active)`
        : `${d1Name} — Inauguration & Day 1 (Supported, Currently Inactive / Decision Pending)`,
    },
    2: {
      day: 2,
      name: d2Name,
      dateString: d2Date,
      isActive: true,
      description: `${d2Name} — Competitions & Pro Night (Active)`,
    },
    3: {
      day: 3,
      name: d3Name,
      dateString: d3Date,
      isActive: true,
      description: `${d3Name} — Grand Finale & Celebrity Night (Active)`,
    },
  };
}

/**
 * Proxy object preserving backwards-compatible access (FESTIVAL_DAYS_CONFIG[1], Object.values, etc.)
 * Dynamically resolves current day active status so changes to 28 Oct take effect immediately.
 */
export const FESTIVAL_DAYS_CONFIG: Record<number, FestivalDayConfig> = new Proxy(
  {} as Record<number, FestivalDayConfig>,
  {
    get(_target, prop) {
      const cfg = getFestivalDaysConfig();
      return (cfg as any)[prop];
    },
    ownKeys() {
      return ["1", "2", "3"];
    },
    getOwnPropertyDescriptor(_target, prop) {
      return {
        enumerable: true,
        configurable: true,
        value: (getFestivalDaysConfig() as any)[prop],
      };
    },
  }
);

export function getActiveFestivalDays(): FestivalDayConfig[] {
  return Object.values(getFestivalDaysConfig()).filter((d) => d.isActive);
}

export function getAllFestivalDays(): FestivalDayConfig[] {
  return Object.values(getFestivalDaysConfig());
}

export function getFestivalDayConfig(day: number): FestivalDayConfig | undefined {
  return getFestivalDaysConfig()[day];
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
 * SERVER-SIDE AUTHORITATIVE VALIDATION:
 * - The server-side calendar date in Asia/Kolkata is strictly authoritative.
 * - Client overrides (day, simulatedDate) are NEVER accepted in deployed or running servers.
 * - Under NO circumstances does NODE_ENV determine whether overrides are permitted.
 * - Overrides are ONLY permitted when explicitly enabled programmatically in test suites
 *   via setTestDateOverridesEnabled(true).
 * - Dates outside the configured active festival dates (October 29 and October 30, 2026) return null (rejected).
 *   (October 28 is configured as inactive for pass entry).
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

  const daysConfig = getFestivalDaysConfig();

  // Overrides are ONLY evaluated when explicitly enabled in memory by automated test harnesses.
  // NODE_ENV is NEVER used to permit overrides. In all deployed and running server environments,
  // runtimeTestOverridesAllowed is false.
  if (runtimeTestOverridesAllowed) {
    // 1. Simulated date parameter (e.g. "2026-10-28" or outside date "2026-10-31")
    if (simulatedDate) {
      const simDateObj = typeof simulatedDate === "string" ? new Date(simulatedDate) : simulatedDate;
      const simStr = getKolkataDateString(simDateObj);
      for (const [dayNumStr, cfg] of Object.entries(daysConfig)) {
        if (cfg.dateString === simStr) {
          return { day: Number(dayNumStr), config: cfg, isOverride: true };
        }
      }
      // Explicitly simulated a date outside festival dates -> reject
      return null;
    }

    // 2. Explicit day override (1, 2, 3) from explicit test runner
    if (dayOverride !== undefined && dayOverride !== null && !isNaN(Number(dayOverride))) {
      const overrideNum = Number(dayOverride);
      const config = daysConfig[overrideNum];
      if (config) {
        return { day: overrideNum, config, isOverride: true };
      }
      return null;
    }

    // 3. Environment variable override (e.g. FESTIVAL_DATE_OVERRIDE="2026-10-28")
    if (process.env.FESTIVAL_DATE_OVERRIDE) {
      const envDateStr = process.env.FESTIVAL_DATE_OVERRIDE.trim();
      for (const [dayNumStr, cfg] of Object.entries(daysConfig)) {
        if (cfg.dateString === envDateStr) {
          return { day: Number(dayNumStr), config: cfg, isOverride: true };
        }
      }
    }
  }

  // Authoritative server-side check using Asia/Kolkata timezone
  const kolkataDateStr = getKolkataDateString(date);

  for (const [dayNumStr, cfg] of Object.entries(daysConfig)) {
    if (cfg.dateString === kolkataDateStr) {
      return { day: Number(dayNumStr), config: cfg, isOverride: false };
    }
  }

  // Not an active festival date
  return null;
}
