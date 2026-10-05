/**
 * Festival Pass Validity & Days Configuration (Client-side)
 *
 * Source of truth for Festival Pass active dates:
 * - 28 October 2026 (Day 1) -> Supported, configurable/inactive unless explicitly enabled
 * - 29 October 2026 (Day 2) -> ENABLED (Competitions & Pro Night)
 * - 30 October 2026 (Day 3) -> ENABLED (Grand Finale & Celebrity Night)
 *
 * Designed to be data-driven and easily configurable if 28 Oct is enabled later.
 */

export interface FestivalPassValidityDay {
  day: number;
  name: string;
  shortDate: string;
  fullDate: string;
  isActive: boolean;
  statusLabel: string;
}

export const DEFAULT_CLIENT_FESTIVAL_DATES: Record<number, string> = {
  1: "2026-10-28",
  2: "2026-10-29",
  3: "2026-10-30",
};

let runtimeDay1ActiveOverride: boolean | null = null;
let runtimeClientDatesOverride: Record<number, string> | null = null;

/**
 * Retrieves configured date string for a festival day on the client.
 */
export function getClientFestivalDateString(day: number): string {
  if (runtimeClientDatesOverride && runtimeClientDatesOverride[day]) {
    return runtimeClientDatesOverride[day];
  }
  if (typeof import.meta !== "undefined" && import.meta.env) {
    if (day === 1 && import.meta.env.VITE_FESTIVAL_DAY_1_DATE) {
      return import.meta.env.VITE_FESTIVAL_DAY_1_DATE.trim();
    }
    if (day === 2 && import.meta.env.VITE_FESTIVAL_DAY_2_DATE) {
      return import.meta.env.VITE_FESTIVAL_DAY_2_DATE.trim();
    }
    if (day === 3 && import.meta.env.VITE_FESTIVAL_DAY_3_DATE) {
      return import.meta.env.VITE_FESTIVAL_DAY_3_DATE.trim();
    }
  }
  return DEFAULT_CLIENT_FESTIVAL_DATES[day] || "";
}

/**
 * Programmatically overrides configured festival dates on client (for testing or runtime updates).
 */
export function setClientFestivalDatesOverride(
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
    runtimeClientDatesOverride = null;
    return;
  }
  runtimeClientDatesOverride = {
    1: dates[1] || dates.day1 || getClientFestivalDateString(1),
    2: dates[2] || dates.day2 || getClientFestivalDateString(2),
    3: dates[3] || dates.day3 || getClientFestivalDateString(3),
  };
}

export function formatFestivalDayName(dateStr: string): string {
  const parts = dateStr.split("-");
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
  return dateStr;
}

export function formatFestivalShortDate(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    const mNum = parseInt(parts[1], 10);
    const dNum = parseInt(parts[2], 10);
    const months = [
      "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
      "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
    ];
    if (mNum >= 1 && mNum <= 12 && !isNaN(dNum)) {
      return `${dNum} ${months[mNum - 1]}`;
    }
  }
  return dateStr;
}

export function formatFestivalFullDate(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    const y = parts[0];
    const mNum = parseInt(parts[1], 10);
    const dNum = parseInt(parts[2], 10);
    const fullMonths = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    if (mNum >= 1 && mNum <= 12 && !isNaN(dNum)) {
      return `${dNum} ${fullMonths[mNum - 1]} ${y}`;
    }
  }
  return dateStr;
}

/**
 * Checks whether Day 1 is active on the client.
 * Defaults to FALSE unless activated via:
 * 1. Runtime override: setDay1ClientActive(true) / setOct28ClientActive(true)
 * 2. Vite environment variable: VITE_ENABLE_DAY_1_PASS_ENTRY="true", VITE_ENABLE_OCT_28_PASS_ENTRY="true", or VITE_EUPHORIA_OCT_28_ACTIVE="true"
 */
export function isDay1PassActive(): boolean {
  if (runtimeDay1ActiveOverride !== null) {
    return runtimeDay1ActiveOverride;
  }
  return (
    typeof import.meta !== "undefined" &&
    (import.meta.env?.VITE_ENABLE_DAY_1_PASS_ENTRY === "true" ||
      import.meta.env?.VITE_ENABLE_OCT_28_PASS_ENTRY === "true" ||
      import.meta.env?.VITE_EUPHORIA_OCT_28_ACTIVE === "true")
  );
}

// Backwards-compatible alias
export const isOct28PassActive = isDay1PassActive;

/**
 * Programmatically activates or deactivates Day 1 on client.
 */
export function setDay1ClientActive(active: boolean | null): void {
  runtimeDay1ActiveOverride = active;
}

// Backwards-compatible alias
export const setOct28ClientActive = setDay1ClientActive;

export function getFestivalPassValidityDays(): FestivalPassValidityDay[] {
  const is1Active = isDay1PassActive();
  const d1 = getClientFestivalDateString(1);
  const d2 = getClientFestivalDateString(2);
  const d3 = getClientFestivalDateString(3);

  return [
    {
      day: 1,
      name: formatFestivalDayName(d1),
      shortDate: formatFestivalShortDate(d1),
      fullDate: formatFestivalFullDate(d1),
      isActive: is1Active,
      statusLabel: is1Active ? "Active" : "Pending Decision",
    },
    {
      day: 2,
      name: formatFestivalDayName(d2),
      shortDate: formatFestivalShortDate(d2),
      fullDate: formatFestivalFullDate(d2),
      isActive: true,
      statusLabel: "Active",
    },
    {
      day: 3,
      name: formatFestivalDayName(d3),
      shortDate: formatFestivalShortDate(d3),
      fullDate: formatFestivalFullDate(d3),
      isActive: true,
      statusLabel: "Active",
    },
  ];
}

/**
 * Proxy maintaining backwards compatibility with direct array indexing/iterations
 */
export const FESTIVAL_PASS_VALIDITY_DAYS: FestivalPassValidityDay[] = new Proxy(
  [] as FestivalPassValidityDay[],
  {
    get(_target, prop) {
      const days = getFestivalPassValidityDays();
      return (days as any)[prop];
    },
  }
);

export const FESTIVAL_NAME = "EUPHORIA 2026";
export const FESTIVAL_HERO_LINE = "THE CELEBRATION BEYOND BOUNDARIES";
export const FESTIVAL_UNIVERSITY = "SAGE UNIVERSITY INDORE";
export const FESTIVAL_PASS_BADGE = "FESTIVAL PASS";
export const FESTIVAL_ENTRY_INSTRUCTION = "Show this QR at entry";
