/**
 * Canonical Event Poster Resolver
 * 
 * Ensures all event posters across Event Cards, Event Detail Modals, and
 * Registration Flow Event Summaries point consistently to existing, on-disk assets.
 */

export const CANONICAL_POSTER_FALLBACKS: Record<string, string> = {
  /* ── Sports fallbacks (target = exact on-disk name in public/assets) ── */
  "/assets/Arm_Wrestling_2.jpg": "/assets/Arm wresteling.jpg",
  "/assets/Arm_Wresteling_2.jpg": "/assets/Arm wresteling.jpg",
  "/assets/Arm_Wresteling.jpg": "/assets/Arm wresteling.jpg",
  "/assets/Arm_Wrestling.jpg": "/assets/Arm wresteling.jpg",
  "/assets/Arm Wrestling.png": "/assets/Arm wresteling.jpg",
  "/assets/Arm Wresteling.png": "/assets/Arm wresteling.jpg",
  "/assets/Arm Wrestling.jpg": "/assets/Arm wresteling.jpg",
  "/assets/Badminton_Female_2.jpg": "/assets/Badminton Female.png",
  "/assets/Badminton_Female.jpg": "/assets/Badminton Female.png",
  "/assets/Badminton Female.jpg": "/assets/Badminton Female.png",
  "/assets/Badminton_Womens.jpg": "/assets/Badminton Female.png",
  "/assets/Badminton FM.png": "/assets/Badminton Female.png",
  "/assets/Badminton Female.png": "/assets/Badminton Female.png",
  "/assets/Badminton_Male_2.jpg": "/assets/Badminton Male.png",
  "/assets/Badminton_Male.jpg": "/assets/Badminton Male.png",
  "/assets/Badminton_Mens.jpg": "/assets/Badminton Male.png",
  "/assets/Badminton M.png": "/assets/Badminton Male.png",
  "/assets/badminton male.jpg": "/assets/Badminton Male.png",
  "/assets/Badminton Male.jpg": "/assets/Badminton Male.png",
  "/assets/Badminton Male.png": "/assets/Badminton Male.png",
  "/assets/Carrom_2.jpg": "/assets/Carrom.jpg",
  "/assets/Carrom.png": "/assets/Carrom.jpg",
  "/assets/Chess_2.jpg": "/assets/Chess.jpg",
  "/assets/Chess.png": "/assets/Chess.jpg",
  "/assets/Cricket_2.jpg": "/assets/Cricket.jpg",
  "/assets/Cricket.png": "/assets/Cricket.jpg",
  "/assets/Football_2.jpg": "/assets/Footaball.jpg",
  "/assets/Footbal.png": "/assets/Footaball.jpg",
  "/assets/Football.png": "/assets/Footaball.jpg",
  "/assets/Football.jpg": "/assets/Footaball.jpg",
  "/assets/Kabaddi_2.jpg": "/assets/Kabbadi.jpg",
  "/assets/Kabbadi_2.jpg": "/assets/Kabbadi.jpg",
  "/assets/Kabaddi.jpg": "/assets/Kabbadi.jpg",
  "/assets/Kabaddi.png": "/assets/Kabbadi.jpg",
  "/assets/Kabbadi.png": "/assets/Kabbadi.jpg",
  "/assets/Power_Lifting_2.jpg": "/assets/Power lifting.jpg",
  "/assets/Power_Lifting.jpg": "/assets/Power lifting.jpg",
  "/assets/Power Lifting.png": "/assets/Power lifting.jpg",
  "/assets/Power Lifting.jpg": "/assets/Power lifting.jpg",
  "/assets/Tabble_Tennis_2.jpg": "/assets/Table tennis.jpg",
  "/assets/Table_Tennis_2.jpg": "/assets/Table tennis.jpg",
  "/assets/Table_Tennis.jpg": "/assets/Table tennis.jpg",
  "/assets/Table Tennis.png": "/assets/Table tennis.jpg",
  "/assets/Table Tennis.jpg": "/assets/Table tennis.jpg",
  "/assets/Volleyball_2.jpg": "/assets/Volleyball.jpg",
  "/assets/Volleyball.png": "/assets/Volleyball.jpg",
  "/assets/Basketball.jpg": "/assets/Basketball.jpeg",
  "/assets/BBasketball.jpg": "/assets/Basketball.jpeg",
  "/assets/Basketball.png": "/assets/Basketball.jpeg",

  /* ── Cultural fallbacks ── */
  "/assets/Move___Groove_Solo.jpg": "/assets/Move n groove Final.jpg",
  "/assets/Move n Groove Solo.jpg": "/assets/Move n groove Final.jpg",
  "/assets/Move___Groove_Group.jpg": "/assets/Move n groove Final.jpg",
  "/assets/Move n Groove Group.jpg": "/assets/Move n groove Final.jpg",
  "/assets/Move n Groove Final.jpg": "/assets/Move n groove Final.jpg",
  "/assets/Move & Groove Final.jpg": "/assets/Move n groove Final.jpg",
  "/assets/Move n Groove solo Audition.png": "/assets/Move n groove audition.jpg",
  "/assets/Move n Groove group Audition.png": "/assets/Move n groove audition.jpg",
  "/assets/Move n Groove Audition.jpg": "/assets/Move n groove audition.jpg",
  "/assets/Move n Groove Group Audition.jpg": "/assets/Move n groove audition.jpg",
  "/assets/Move & Groove Group Audition.jpg": "/assets/Move n groove audition.jpg",
  "/assets/Move & Groove Solo Audition.jpg": "/assets/Move n groove audition.jpg",
  "/assets/Move & Groove Solo Audition - Copy.jpg": "/assets/Move n groove audition.jpg",
  "/assets/Fashion_Fiesta.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion Fiesta.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion fiesta 1 dress.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion fiesta 6 dress.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion_Fiesta_1_Designer.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion_Fiesta_6_Designer.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion Fiesta 1.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Fashion Fiesta 6.jpg": "/assets/Fashion Fiesta.jpeg",
  "/assets/Model_Hunt.jpg": "/assets/Model hunt audition.jpg",
  "/assets/Model Hunt.jpg": "/assets/Model hunt audition.jpg",
  "/assets/Model Hunt Audition.jpg": "/assets/Model hunt audition.jpg",
  "/assets/Model_Hunt_Audition.jpg": "/assets/Model hunt audition.jpg",
  "/assets/Model_Hunt_Finalist.jpeg": "/assets/Model Hun Finalist.jpg",
  "/assets/Model_Hunt_Finalist.jpg": "/assets/Model Hun Finalist.jpg",
  "/assets/Model Hunt Finalist.jpg": "/assets/Model Hun Finalist.jpg",
  "/assets/Model Hunt Finalist.jpeg": "/assets/Model Hun Finalist.jpg",
  "/assets/Singing.jpg": "/assets/Swar Fiesta Final.jpg",
  "/assets/Swar Fiesta.jpg": "/assets/Swar Fiesta Final.jpg",
  "/assets/Swar fiesta.jpg": "/assets/Swar Fiesta Final.jpg",
  "/assets/Swar Fiesta Audition.png": "/assets/Swar Fiesta Audition.jpg",
  "/assets/Battle of bands.jpg": "/assets/Battle of Bands.jpg",
  "/assets/Battle_of_bands.jpg": "/assets/Battle of Bands.jpg",
  "/assets/Reel_Making.jpg": "/assets/Reel and photography.jpg",
  "/assets/Reel & Photography.jpg": "/assets/Reel and photography.jpg",
  "/assets/Reel and Photography.jpg": "/assets/Reel and photography.jpg",
  "/assets/Magic Show.jpeg": "/assets/Magic show.jpeg",

  /* ── Category fallbacks ── */
  "/assets/Cultural_.jpeg": "/assets/Cultural Category.jpg",
  "/assets/Literary___Management.jpeg": "/assets/Literary & Management Category.jpg",
  "/assets/Science_and_Technology.jpeg": "/assets/Science & Technology Category.jpg",
  "/assets/Sports_.jpeg": "/assets/Sport Category.jpg",
  "/assets/Sports Category.jpg": "/assets/Sport Category.jpg",

  /* ── Literary & Management fallbacks ── */
  "/assets/Crack_the_Clue.jpg": "/assets/Crack the clue.jpg",
  "/assets/Crack the Clue.jpg": "/assets/Crack the clue.jpg",
  "/assets/Bid_to_win.jpg": "/assets/Bid to win.jpg",
  "/assets/Bid to Win.jpg": "/assets/Bid to win.jpg",
  "/assets/Battle_of_brands.jpg.jpeg": "/assets/battle of Brands.jpg",
  "/assets/Battle_of_brands.jpg": "/assets/battle of Brands.jpg",
  "/assets/Battle of Brands.jpg": "/assets/battle of Brands.jpg",
  "/assets/The_great_debate.jpg": "/assets/The great Debate.png",
  "/assets/The great debate.jpg": "/assets/The great Debate.png",
  "/assets/The great Debate.jpg": "/assets/The great Debate.png",
  "/assets/Ther gerat Debate.jpg": "/assets/The great Debate.png",
  "/assets/The great Debate.png": "/assets/The great Debate.png",
  "/assets/VI.jpg": "/assets/Vocal Ink.png",
  "/assets/Vocal ink.jpg": "/assets/Vocal Ink.png",
  "/assets/Vocal Ink.jpg": "/assets/Vocal Ink.png",
  "/assets/Vocal Ink.png": "/assets/Vocal Ink.png",

  /* ── Science & Technology fallbacks ── */
  "/assets/Idea_spark.jpg": "/assets/Idea Spark.jpg",
  "/assets/Idea spark.jpg": "/assets/Idea Spark.jpg",
  "/assets/AI_Prompt.jpg": "/assets/AI Prompt.jpg",
  "/assets/Model_Product_Making.jpeg": "/assets/Model Product Makin.jpeg",
  "/assets/Model Product Making presentation.jpg": "/assets/Model Product Makin.jpeg",
  "/assets/Model Product making.jpg": "/assets/Model Product Makin.jpeg",
  "/assets/Model and product making presentation.jpg": "/assets/Model Product Makin.jpeg",
  "/assets/Model Product Making.png": "/assets/Model Product Makin.jpeg",
  "/assets/Model Product Makin.jpeg": "/assets/Model Product Makin.jpeg",
  "/assets/Oral_Poster_Presentation.jpeg": "/assets/Oral Poster Making.jpeg",
  "/assets/Oral Poster Presentation.jpg": "/assets/Oral Poster Making.jpeg",
  "/assets/Oral poster presentation.jpg": "/assets/Oral Poster Making.jpeg",
  "/assets/Oral and postyer presentation.jpg": "/assets/Oral Poster Making.jpeg",
  "/assets/Oral Poster Presentation.png": "/assets/Oral Poster Making.jpeg",
  "/assets/Oral Poster Making.jpeg": "/assets/Oral Poster Making.jpeg",
  "/assets/BGMI.jpeg": "/assets/BGMI.jpeg",
  "/assets/BGMI.jpg": "/assets/BGMI.jpeg",
  "/assets/bgmi.jpeg": "/assets/BGMI.jpeg",
  "/assets/bgmi.jpg": "/assets/BGMI.jpeg",
  "/assets/Lan_Gaming.jpeg": "/assets/Lan Gaming.jpeg",
  "/assets/Lan Gaming.jpg": "/assets/Lan Gaming.jpeg",
  "/assets/lan gaming.jpg": "/assets/Lan Gaming.jpeg",
  "/assets/Lan gaming.jpg": "/assets/Lan Gaming.jpeg",
  "/assets/Lan Gaming.jpeg": "/assets/Lan Gaming.jpeg",
  "/assets/Robo_Race.jpeg": "/assets/Robo race.jpg",
  "/assets/Robo Race.jpg": "/assets/Robo race.jpg",
  "/assets/Para_Coding.jpeg": "/assets/Coding Mania.jpg",
  "/assets/Coding mania.jpg": "/assets/Coding Mania.jpg",
  "/assets/Decoder_Spyder.jpeg": "/assets/Decoder spyder.jpg",
  "/assets/Decoder Spyder.jpg": "/assets/Decoder spyder.jpg",
  "/assets/decode Spyder.jpg": "/assets/Decoder spyder.jpg",
  "/assets/Junkyard Wars.jpg": "/assets/Junkyard wars.jpg",
  "/assets/Junkyard wards.jpg": "/assets/Junkyard wars.jpg",
  "/assets/Bridge_Making.jpeg": "/assets/Bridge making.jpeg",
  "/assets/Bridge Making.jpg": "/assets/Bridge making.jpeg",
  "/assets/Bridge making.jpg": "/assets/Bridge making.jpeg",
  "/assets/Bridge making.jpeg": "/assets/Bridge making.jpeg",
};

/**
 * Resolves any raw, legacy, or database poster URL to its verified on-disk asset URL.
 */
export function resolveEventPoster(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const decoded = decodeURIComponent(trimmed);

  if (CANONICAL_POSTER_FALLBACKS[trimmed]) {
    return CANONICAL_POSTER_FALLBACKS[trimmed];
  }
  if (CANONICAL_POSTER_FALLBACKS[decoded]) {
    return CANONICAL_POSTER_FALLBACKS[decoded];
  }

  return trimmed;
}

/**
 * React image onError fallback handler to recover gracefully if an image fails to load.
 */
export function handlePosterError(e: React.SyntheticEvent<HTMLImageElement>) {
  const current = e.currentTarget.getAttribute("src") || "";
  const decoded = decodeURIComponent(current);
  const fallback = CANONICAL_POSTER_FALLBACKS[current] || CANONICAL_POSTER_FALLBACKS[decoded];
  if (fallback && e.currentTarget.src !== fallback) {
    e.currentTarget.src = fallback;
  }
}
