/**
 * @fileoverview Pure data and helpers for Prof. Oak's PC Pokédex rating (ProfOaksPCBoot).
 * Source of truth: scripts/pokecrystal_raw/engine__events__prof_oaks_pc.asm,
 * scripts/pokecrystal_raw/data__events__pokedex_ratings.asm, and
 * scripts/pokecrystal_raw/data__text__common_2.asm.
 * @module core/profOaksPc
 * @layer core
 */

export type OakRatingSfx =
  | 'SFX_DEX_FANFARE_LESS_THAN_20'
  | 'SFX_DEX_FANFARE_20_49'
  | 'SFX_DEX_FANFARE_50_79'
  | 'SFX_DEX_FANFARE_80_109'
  | 'SFX_CAUGHT_MON'
  | 'SFX_DEX_FANFARE_140_169'
  | 'SFX_DEX_FANFARE_170_199'
  | 'SFX_DEX_FANFARE_200_229'
  | 'SFX_DEX_FANFARE_230_PLUS';

export interface OakRatingEntry {
  readonly maxCaught: number;
  readonly sfx: OakRatingSfx;
  readonly text: string;
}

export const OAK_PC_TEXT = {
  wantRating: 'Want to get your POKéDEX rated?',
  currentLevel: 'Current POKéDEX completion level:',
  closed: "The link to PROF. OAK's PC closed.",
  labDexCheck: "How is your POKéDEX coming? Let's see…",
  labGoodbye: "If you're in the area, I hope you come visit again.",
} as const;

/**
 * Exact 19 rating thresholds, SFX constants, and text from
 * data/events/pokedex_ratings.asm and data/text/common_2.asm.
 */
export const OAK_RATINGS: readonly OakRatingEntry[] = [
  { maxCaught: 9, sfx: 'SFX_DEX_FANFARE_LESS_THAN_20', text: 'Look for POKéMON in grassy areas!' },
  { maxCaught: 19, sfx: 'SFX_DEX_FANFARE_LESS_THAN_20', text: 'Good. I see you understand how to use POKé BALLS.' },
  { maxCaught: 34, sfx: 'SFX_DEX_FANFARE_20_49', text: "You're getting good at this. But you have a long way to go." },
  { maxCaught: 49, sfx: 'SFX_DEX_FANFARE_20_49', text: 'You need to fill up the POKéDEX. Catch different kinds of POKéMON!' },
  { maxCaught: 64, sfx: 'SFX_DEX_FANFARE_50_79', text: "You're trying--I can see that. Your POKéDEX is coming together." },
  { maxCaught: 79, sfx: 'SFX_DEX_FANFARE_50_79', text: 'To evolve, some POKéMON grow, others use the effects of STONES.' },
  { maxCaught: 94, sfx: 'SFX_DEX_FANFARE_80_109', text: 'Have you gotten a fishing ROD? You can catch POKéMON by fishing.' },
  { maxCaught: 109, sfx: 'SFX_DEX_FANFARE_80_109', text: 'Excellent! You seem to like collecting things!' },
  { maxCaught: 124, sfx: 'SFX_CAUGHT_MON', text: 'Some POKéMON only appear during certain times of the day.' },
  { maxCaught: 139, sfx: 'SFX_CAUGHT_MON', text: 'Your POKéDEX is filling up. Keep up the good work!' },
  { maxCaught: 154, sfx: 'SFX_DEX_FANFARE_140_169', text: "I'm impressed. You're evolving POKéMON, not just catching them." },
  { maxCaught: 169, sfx: 'SFX_DEX_FANFARE_140_169', text: 'Have you met KURT? His custom BALLS should help.' },
  { maxCaught: 184, sfx: 'SFX_DEX_FANFARE_170_199', text: "Wow. You've found more POKéMON than the last POKéDEX research project." },
  { maxCaught: 199, sfx: 'SFX_DEX_FANFARE_170_199', text: "Are you trading your POKéMON? It's tough to do this alone!" },
  { maxCaught: 214, sfx: 'SFX_DEX_FANFARE_200_229', text: "Wow! You've hit 200! Your POKéDEX is looking great!" },
  { maxCaught: 229, sfx: 'SFX_DEX_FANFARE_200_229', text: "You've found so many POKéMON! You've really helped my studies!" },
  { maxCaught: 239, sfx: 'SFX_DEX_FANFARE_230_PLUS', text: 'Magnificent! You could become a POKéMON professor right now!' },
  { maxCaught: 248, sfx: 'SFX_DEX_FANFARE_230_PLUS', text: "Your POKéDEX is amazing! You're ready to turn professional!" },
  { maxCaught: 255, sfx: 'SFX_DEX_FANFARE_230_PLUS', text: "Whoa! A perfect POKéDEX! I've dreamt about this! Congratulations!" },
];

/**
 * Matches FindOakRating in engine/events/prof_oaks_pc.asm:
 * returns the first entry where caughtCount <= maxCaught.
 */
export function getOakPokedexRating(caughtCount: number): OakRatingEntry {
  const clamped = Math.max(0, Math.min(255, Math.floor(caughtCount)));
  for (const entry of OAK_RATINGS) {
    if (clamped <= entry.maxCaught) return entry;
  }
  return OAK_RATINGS[OAK_RATINGS.length - 1];
}

/**
 * Formats the exact OakPCText3 seen/owned summary string.
 */
export function formatOakSeenOwnedText(seenCount: number, caughtCount: number): string {
  const seen = Math.max(0, Math.floor(seenCount));
  const caught = Math.max(0, Math.floor(caughtCount));
  return `${seen} POKéMON seen\n${caught} POKéMON owned\nPROF.OAK's Rating:`;
}

/**
 * Builds the dialogue pages and SFX for ProfOaksPCBoot.
 */
export function buildProfOaksPcBootResult(
  seenCount: number,
  caughtCount: number
): { pages: string[]; rating: OakRatingEntry } {
  const rating = getOakPokedexRating(caughtCount);
  return {
    pages: [
      OAK_PC_TEXT.currentLevel,
      formatOakSeenOwnedText(seenCount, caughtCount),
      rating.text,
    ],
    rating,
  };
}
