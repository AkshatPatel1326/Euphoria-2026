/**
 * Festival Pass Validity & Days Configuration (Client-side)
 *
 * Source of truth for Festival Pass active dates:
 * - 28 October 2026 (Day 1) -> Currently DISABLED for Festival Pass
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

export const FESTIVAL_PASS_VALIDITY_DAYS: FestivalPassValidityDay[] = [
  {
    day: 1,
    name: "28 OCT 2026",
    shortDate: "28 OCT",
    fullDate: "28 October 2026",
    isActive: true, // 28 Oct is active
    statusLabel: "Active",
  },
  {
    day: 2,
    name: "29 OCT 2026",
    shortDate: "29 OCT",
    fullDate: "29 October 2026",
    isActive: true, // 29 Oct is ENABLED
    statusLabel: "Active",
  },
  {
    day: 3,
    name: "30 OCT 2026",
    shortDate: "30 OCT",
    fullDate: "30 October 2026",
    isActive: true, // 30 Oct is ENABLED
    statusLabel: "Active",
  },
];

export const FESTIVAL_NAME = "EUPHORIA 2026";
export const FESTIVAL_HERO_LINE = "THE CELEBRATION BEYOND BOUNDARIES";
export const FESTIVAL_UNIVERSITY = "SAGE UNIVERSITY INDORE";
export const FESTIVAL_PASS_BADGE = "FESTIVAL PASS";
export const FESTIVAL_ENTRY_INSTRUCTION = "Show this QR at entry";
