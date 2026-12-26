/**
 * @fileoverview Pure data and helpers for the Pokédex completion Diploma (Diploma / CeladonMansion3F).
 * Source of truth: scripts/pokecrystal_raw/engine__events__diploma.asm and
 * scripts/pokecrystal_raw/maps__CeladonMansion3F.asm.
 * @module core/diploma
 * @layer core
 */

/**
 * Original condition: `ifgreater NUM_POKEMON - 2 - 1, .CompletedPokedex` (251 - 2 - 1 = 248 -> >= 249).
 * Ignores Mew and Celebi.
 */
export const DIPLOMA_REQUIRED_CAUGHT = 249;

export const DIPLOMA_EVENT_FLAG = 'EVENT_ENABLE_DIPLOMA_PRINTING';

export const DIPLOMA_TEXT = {
  designerDefault: "Is that right? I'm the GAME DESIGNER! Filling up your POKéDEX is tough, but don't give up!",
  designerCompleted: 'Wow! Excellent! You completed your POKéDEX! Congratulations!',
  designerPause: '…',
  designerAfter: 'The GRAPHIC ARTIST will print out a DIPLOMA for you. You should go show it off.',
  artistDefault: "I'm the GRAPHIC ARTIST. I drew you!",
  artistPrompt: "I'm the GRAPHIC ARTIST. Oh, you completed your POKéDEX? Want me to print out your DIPLOMA?",
  artistRefused: 'Give me a shout if you want your DIPLOMA printed.',
  certification: 'This certifies that you have completed the new POKéDEX. Congratulations!',
  gameFreak: 'GAME FREAK',
  playTimeLabel: 'PLAY TIME',
} as const;

export function isPokedexCompleteForDiploma(caughtCount: number): boolean {
  return Math.max(0, Math.floor(caughtCount)) >= DIPLOMA_REQUIRED_CAUGHT;
}

/**
 * Formats play time as `H:MM` (leading zero on minutes), matching PrintDiplomaPage2 in diploma.asm.
 */
export function formatDiplomaPlayTime(playTimeSeconds: number = 0): string {
  const totalSec = Math.max(0, Math.floor(playTimeSeconds));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  return `${hours}:${String(minutes).padStart(2, '0')}`;
}
