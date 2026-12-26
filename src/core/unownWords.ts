/**
 * @fileoverview Pure data and helpers for Ruins of Alph wall words (DisplayUnownWords).
 * Source of truth: scripts/pokecrystal_raw/engine__events__unown_walls.asm and
 * scripts/pokecrystal_raw/data__events__unown_walls.asm.
 * @module core/unownWords
 * @layer core
 */

export type UnownWordKey = 'ESCAPE' | 'LIGHT' | 'WATER' | 'HO_OH';

export interface UnownWordEntry {
  readonly id: number;
  readonly key: UnownWordKey;
  readonly word: string;
  readonly chamberMapId: string;
  readonly wallFlag: string;
}

/**
 * Entries ordered to match UNOWNWORDS_* constants in pokecrystal data/events/unown_walls.asm.
 */
export const UNOWN_WORDS: readonly UnownWordEntry[] = [
  {
    id: 0,
    key: 'ESCAPE',
    word: 'ESCAPE',
    chamberMapId: 'ruins_of_alph_kabuto_chamber',
    wallFlag: 'EVENT_WALL_OPENED_IN_KABUTO_CHAMBER',
  },
  {
    id: 1,
    key: 'LIGHT',
    word: 'LIGHT',
    chamberMapId: 'ruins_of_alph_aerodactyl_chamber',
    wallFlag: 'EVENT_WALL_OPENED_IN_AERODACTYL_CHAMBER',
  },
  {
    id: 2,
    key: 'WATER',
    word: 'WATER',
    chamberMapId: 'ruins_of_alph_omanyte_chamber',
    wallFlag: 'EVENT_WALL_OPENED_IN_OMANYTE_CHAMBER',
  },
  {
    id: 3,
    key: 'HO_OH',
    word: 'HO-OH',
    chamberMapId: 'ruins_of_alph_ho_oh_chamber',
    wallFlag: 'EVENT_WALL_OPENED_IN_HO_OH_CHAMBER',
  },
];

const BY_CHAMBER = new Map<string, UnownWordEntry>(
  UNOWN_WORDS.map((entry) => [entry.chamberMapId, entry])
);

const BY_KEY = new Map<UnownWordKey, UnownWordEntry>(
  UNOWN_WORDS.map((entry) => [entry.key, entry])
);

export function getUnownWordForChamber(chamberMapId: string): UnownWordEntry | null {
  return BY_CHAMBER.get(chamberMapId) ?? null;
}

export function getUnownWordByKey(key: UnownWordKey): UnownWordEntry {
  return BY_KEY.get(key)!;
}

/**
 * Splits a wall word into glyph characters (each A-Z letter or '-').
 * Matches _DisplayUnownWords_CopyWord in engine/events/unown_walls.asm.
 */
export function splitUnownWordGlyphs(word: string): string[] {
  return word.toUpperCase().split('');
}

/**
 * Returns the original Unown wall box width in tiles (CHARLEN(word) * 2 + 2).
 * Matches MenuHeaders_UnownWalls: menu_coords 9 - n, 4, 10 + n, 9.
 */
export function getUnownWordBoxCoords(word: string): { left: number; top: number; right: number; bottom: number } {
  const n = word.length;
  return {
    left: 9 - n,
    top: 4,
    right: 10 + n,
    bottom: 9,
  };
}
