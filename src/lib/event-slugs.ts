import {
  events as staticEvents,
  type EuphoriaEvent,
  type EventCategory,
} from "../data/events.ts";

/**
 * Valid event categories supported in Euphoria 2026.
 */
export const VALID_CATEGORIES: EventCategory[] = [
  "cultural",
  "literary-management",
  "science-tech",
  "sports",
  "festival",
];

const CATEGORY_ALIASES: Record<string, EventCategory> = {
  cultural: "cultural",
  "literary-management": "literary-management",
  "literary-and-management": "literary-management",
  "science-tech": "science-tech",
  "science-technology": "science-tech",
  "science-and-technology": "science-tech",
  sports: "sports",
  sport: "sports",
  festival: "festival",
};

/**
 * Extra static fallback events (e.g. ProNight special events and test event)
 * to guarantee 100% synchronous resolution for any valid event.
 */
export const EXTRA_FALLBACK_EVENTS: EuphoriaEvent[] = [
  {
    id: "cultural-11",
    name: "Magic Show — By Sagar Kumar",
    category: "festival",
    description:
      "An enchanting live magic performance by Sagar Kumar celebrating illusion, wonder, and mystery.",
    poster: "/assets/Magic show.jpeg",
    registrationFee: "₹49",
    fee: 49,
    registrationType: "individual",
    minTeamSize: 1,
    maxTeamSize: 1,
    registrationOpen: true,
    date: "30 October 2026",
    day: "Friday",
    time: "10:30 AM - 12:00 PM",
    venue: "Kalpvriksha Auditorium",
    teamSize: "Individual",
    prizes: "NA",
    rules: "Open to all students and attendees with valid registration.",
  },
  {
    id: "cultural-12",
    name: "Standup Comedy — By Pankaj Upadhyay",
    category: "festival",
    description:
      "A high-energy live standup comedy performance by Pankaj Upadhyay bringing humor and joy to Euphoria.",
    poster: "/assets/Standup Comedy.jpeg",
    registrationFee: "₹199",
    fee: 199,
    registrationType: "individual",
    minTeamSize: 1,
    maxTeamSize: 1,
    registrationOpen: true,
    date: "28 October 2026",
    day: "Wednesday",
    time: "02:00 PM - 3:00 PM",
    venue: "Kalpvriksha Auditorium",
    teamSize: "Individual",
    prizes: "NA",
    rules: "Open to all students and attendees with valid registration.",
  },
  {
    id: "cultural-15",
    name: "Swara Fiesta — Singing Audition",
    category: "cultural",
    description:
      "Singing audition for vocalists seeking to qualify for the Swara Fiesta showcase.",
    poster: "/assets/Swar Fiesta Audition.jpg",
    registrationFee: "₹99",
    fee: 99,
    registrationType: "individual",
    minTeamSize: 1,
    maxTeamSize: 1,
    registrationOpen: true,
    date: "16-10-2026",
    day: "Friday",
    time: "10:00 AM to 4:00 PM",
    venue: "Kalpvriksha Auditorium",
    teamSize: "Individual",
    prizes: "Advancement to Competition Round",
    rules: "Solo vocalists only. Two rounds: elimination and finale.",
    facultyCoordinator: "Prof. Pranjali Shukla - 9179276626, Prof. Surbhi Sudame - 9713742310",
    studentCoordinator: "Ms. Yogeshwari Agrawal - 8085184206, Ms. Himashi Bhola - 9630843077",
    eventFamily: "Swara Fiesta",
    stage: "audition",
  },
  {
    id: "cultural-red-bull-dj-night",
    name: "Red Bull DJ Night",
    category: "cultural",
    description:
      "An electrifying night of high-octane electronic beats, festival anthems, and sensory soundscapes at the Euphoria Arena Grounds.",
    poster: null,
    registrationFee: "Included with Pass",
    fee: 0,
    registrationType: "individual",
    minTeamSize: 1,
    maxTeamSize: 1,
    registrationOpen: false,
    date: "29 October 2026",
    day: "Thursday",
    time: "06:00 PM Onwards",
    venue: "Euphoria Arena Grounds",
    teamSize: "Open Access",
    prizes: "NA",
    rules: "Access included with valid Euphoria 2026 Festival Pass. Lineup announcement coming soon.",
  },
  {
    id: "sci-11",
    name: "Junkyard Wars",
    category: "science-tech",
    description:
      "A creative engineering challenge where participants design and assemble working prototypes using scrap and recycled materials.",
    poster: "/assets/Junkyard wars.jpg",
    registrationFee: "₹149",
    fee: 149,
    registrationType: "individual",
    minTeamSize: 1,
    maxTeamSize: 1,
    registrationOpen: true,
    date: "29 October 2026",
    day: "Thursday",
    time: "10:30 AM- 2:30 PM",
    venue: "M Block",
    teamSize: "Individual",
    prizes: "1st: ₹2,100 | 2nd: ₹1,100",
    rules:
      "Teams or individuals must construct a working mechanical model using only the provided scrap and repurposed materials. Judged on creativity, functionality, and structural stability.",
    facultyCoordinator: "Dr. Gautam Singh - 9643988540",
    studentCoordinator: "Mr. Nitish Kumar - 8092133245, Mr. Abhishek Singh - 7724017524",
  },
];

/**
 * Mapping of canonical and human-friendly aliases to real database event IDs.
 */
export const CANONICAL_ALIASES: Record<string, string> = {
  // Cultural
  "battle-of-bands": "cultural-4",
  "battle-of-the-bands": "cultural-4",
  "battle-of-band": "cultural-4",
  "cultural-4": "cultural-4",
  "swara-fiesta": "cultural-3",
  "swar-fiesta": "cultural-3",
  "swara-fiesta-main": "cultural-3",
  "swar-fiesta-main": "cultural-3",
  "swara-fiesta-audition": "cultural-15",
  "swar-fiesta-audition": "cultural-15",
  "swara-fiesta-singing-audition": "cultural-15",

  // Move & Groove
  "move-and-groove-solo-audition": "cultural-13",
  "move-and-groove-solo": "cultural-13",
  "move-and-groove-solo-dance-audition": "cultural-13",
  "move-and-groove-solo-main": "cultural-1",
  "move-and-groove-solo-competition": "cultural-1",
  "move-and-groove-solo-dance-competition": "cultural-1",
  "move-and-groove-group-audition": "cultural-14",
  "move-and-groove-group": "cultural-14",
  "move-and-groove-group-dance-audition": "cultural-14",
  "move-and-groove-group-main": "cultural-2",
  "move-and-groove-group-competition": "cultural-2",
  "move-and-groove-group-dance-competition": "cultural-2",

  // Fashion Fiesta
  "fashion-fiesta-single-dress": "cultural-5",
  "fashion-fiesta-1-dress": "cultural-5",
  "fashion-fiesta-max-6-dress": "cultural-7",
  "fashion-fiesta-6-dress": "cultural-7",

  // Model Hunt
  "model-hunt-audition": "cultural-8",
  "model-hunt-finalist": "cultural-9",

  // Media / Entertainment
  "reel-and-photography": "cultural-10",
  "reel-and-photography-competition": "cultural-10",
  "magic-show": "cultural-11",
  "magic-show-by-sagar-kumar": "cultural-11",
  "standup-comedy": "cultural-12",
  "standup-comedy-by-pankaj-upadhyay": "cultural-12",
  "red-bull-dj-night": "cultural-red-bull-dj-night",
  "redbull-dj-night": "cultural-red-bull-dj-night",

  // Literary & Management
  "crack-the-clue": "lit-1",
  "crack-the-clue-treasure-hunt": "lit-1",
  "bid-to-win": "lit-2",
  "bid-to-win-ipl-auction": "lit-2",
  "meme-battle": "lit-3",
  "meme-battle-the-marketing-war": "lit-3",
  "battle-of-brands": "lit-4",
  "idea-verse": "lit-5",
  "the-great-debate": "lit-6",
  "the-great-debate-debate-competition": "lit-6",
  "vocal-ink": "lit-7",
  "vocal-ink-slam-poetry": "lit-7",

  // Science & Tech
  "idea-spark-single": "sci-1",
  "ideaspark-single": "sci-1",
  "idea-spark-group": "sci-2",
  "ideaspark-group": "sci-2",
  "bgmi-powered-by-krafton-open-qualifiers": "sci-6",
  "bgmi-open-qualifiers": "sci-6",
  "bgmi": "sci-6",
  "lan-gaming": "sci-6",
  "lan-gamming": "sci-6",
  "robo-race": "sci-7",
  "coding-mania": "sci-8",
  "para-coding": "sci-8",
  "para-coading": "sci-8",
  "decoder-spyder": "sci-9",
  "bridge-making": "sci-10",
  "birdge-making": "sci-10",
  "junkyard-wars": "sci-11",

  // Sports
  "cricket": "sport-1",
  "football": "sport-2",
  "football-7-a-side": "sport-2",
  "basketball": "sport-3",
  "basketball-3-vs-3": "sport-3",
  "basketball-3-v-3": "sport-3",
  "kabaddi": "sport-4",
  "carrom": "sport-5",
  "chess": "sport-6",
  "volleyball": "sport-7",
  "table-tennis": "sport-8",
  "badminton-male-solo": "sport-9",
  "badminton-solo-men": "sport-9",
  "badminton-male-single": "sport-9",
  "badminton-male-double": "sport-10",
  "badminton-doubles-men": "sport-10",
  "badminton-male-doubles": "sport-10",
  "badminton-female": "sport-11",
  "badminton-doubles-women": "sport-12",
  "power-lifting": "sport-13",
  "weight-lifting": "sport-14",
  "arm-wrestling": "sport-15",
  "snooker": "sport-16",
};

/**
 * Converts any event name into a deterministic, clean, lowercase slug.
 */
export function toEventSlug(name: string): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/[—–]/g, "-") // Em and En dashes
    .replace(/&/g, "and") // Ampersand
    .replace(/[():;,.!?'"/\\+]/g, " ") // Punctuation and brackets
    .trim()
    .replace(/\s+/g, "-") // Whitespace to single hyphen
    .replace(/-+/g, "-") // Collapse multiple hyphens
    .replace(/^-|-$/g, ""); // Trim leading and trailing hyphens
}

/**
 * Returns the authoritative public URL slug for a given EuphoriaEvent.
 */
export function getEventSlug(event: EuphoriaEvent): string {
  if (!event) return "";

  // If the event has an authoritative custom slug, prefer it
  if (event.slug && event.slug.trim()) {
    return event.slug.trim().toLowerCase();
  }

  // Canonical overrides for clean, shareable URLs
  if (event.id === "cultural-4") return "battle-of-bands";
  if (event.id === "sci-1") return "ideaspark-single";
  if (event.id === "sci-2") return "ideaspark-group";
  if (event.id === "sport-9") return "badminton-male-solo";
  if (event.id === "sport-10") return "badminton-male-double";
  if (event.id === "cultural-15") return "swara-fiesta-singing-audition";
  if (event.id === "cultural-3") return "swar-fiesta-solo-singing-competition";
  if (event.id === "cultural-13") return "move-and-groove-solo-dance-audition";
  if (event.id === "cultural-1") return "move-and-groove-solo-dance-competition";
  if (event.id === "cultural-14") return "move-and-groove-group-dance-audition";
  if (event.id === "cultural-2") return "move-and-groove-group-dance-competition";
  if (event.id === "cultural-11") return "magic-show";
  if (event.id === "cultural-12") return "standup-comedy";
  if (event.id === "cultural-red-bull-dj-night") return "red-bull-dj-night";
  if (event.id === "sci-8") return "coding-mania";
  if (event.id === "sci-11") return "junkyard-wars";
  if (event.id === "sport-2") return "football-7-a-side";
  if (event.id === "sport-3") return "basketball-3-vs-3";

  return toEventSlug(event.name);
}

/**
 * Checks if a string matches one of the category routes.
 */
export function isCategorySlug(slug: string): boolean {
  if (!slug) return false;
  const normalized = slug.toLowerCase().trim();
  return Boolean(CATEGORY_ALIASES[normalized]);
}

/**
 * Normalizes a category slug or alias into an authoritative EventCategory.
 */
export function normalizeCategorySlug(slug: string): EventCategory | null {
  if (!slug) return null;
  const normalized = slug.toLowerCase().trim();
  return CATEGORY_ALIASES[normalized] || null;
}

/**
 * Resolves an event by its slug, alias, or database ID.
 * Returns the exact EuphoriaEvent object, or null if not found.
 */
export function findEventBySlugOrId(
  slugOrId: string,
  extraEvents: EuphoriaEvent[] = []
): EuphoriaEvent | null {
  if (!slugOrId) return null;
  const q = slugOrId.toLowerCase().trim();

  // Combine dynamic live events with static fallbacks
  // Live dynamic events take precedence to ensure live capacity/pricing are used
  const pool = [...extraEvents, ...EXTRA_FALLBACK_EVENTS, ...staticEvents];

  // 1. Direct ID match (e.g. "cultural-4", "sport-9", "sci-1")
  const byId = pool.find((e) => e.id.toLowerCase() === q);
  if (byId) return byId;

  // 2. Canonical alias match (e.g. "battle-of-bands" -> "cultural-4", "lan-gaming" -> "sci-6")
  const aliasId = CANONICAL_ALIASES[q];
  if (aliasId) {
    const byAlias = pool.find((e) => e.id.toLowerCase() === aliasId.toLowerCase());
    if (byAlias) return byAlias;
  }

  // 3. Explicit slug property match if present
  const byExplicitSlug = pool.find((e) => e.slug && e.slug.toLowerCase().trim() === q);
  if (byExplicitSlug) return byExplicitSlug;

  // 4. getEventSlug match
  const byGetEventSlug = pool.find((e) => getEventSlug(e) === q);
  if (byGetEventSlug) return byGetEventSlug;

  // 5. Deterministic generated slug match (e.g. toEventSlug(e.name) === q)
  const bySlug = pool.find((e) => toEventSlug(e.name) === q);
  if (bySlug) return bySlug;

  // 6. Normalized alphanumeric match (ignores hyphens and punctuation)
  const cleanQ = q.replace(/[^a-z0-9]/g, "");
  if (cleanQ) {
    const byFuzzy = pool.find((e) => {
      const genSlug = getEventSlug(e).replace(/[^a-z0-9]/g, "");
      const nameSlug = toEventSlug(e.name).replace(/[^a-z0-9]/g, "");
      const explicit = (e.slug || "").replace(/[^a-z0-9]/g, "");
      return genSlug === cleanQ || nameSlug === cleanQ || (explicit.length > 0 && explicit === cleanQ);
    });
    if (byFuzzy) return byFuzzy;
  }

  return null;
}
