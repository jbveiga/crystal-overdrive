/**
 * @fileoverview Pure TypeScript loader and roll helper for canonical Headbutt tree & Rock Smash encounters.
 * @module world/headbuttData
 * @role Canonical pokecrystal TreeMon / RockMon encounter table loader and cumulative-weight selector
 * @exports HEADBUTT_DATA, getHeadbuttSetForMap, getRockSmashSetForMap, pickEncounterByRoll, getHeadbuttEncounter, getRockSmashEncounter
 * @layer world
 */

import headbuttJson from '../../public/assets/data/headbutt.json';

export interface HeadbuttEncounterEntry {
  weight: number;
  speciesId: string;
  level: number;
}

export interface HeadbuttEncounterTable {
  common: HeadbuttEncounterEntry[];
  rare: HeadbuttEncounterEntry[];
}

export interface HeadbuttData {
  sets: Record<string, HeadbuttEncounterTable>;
  maps: Record<string, string>;
  rockMaps: Record<string, string>;
}

export interface HeadbuttEncounterResult {
  speciesId: string;
  level: number;
}

export const HEADBUTT_DATA: HeadbuttData = headbuttJson as HeadbuttData;

/**
 * Returns the canonical Headbutt tree encounter set id for a map (e.g. 'route', 'forest', 'none'),
 * or null if the map is not listed in TreeMonMaps.
 */
export function getHeadbuttSetForMap(mapId: string): string | null {
  return HEADBUTT_DATA.maps[mapId.toLowerCase()] ?? null;
}

/**
 * Returns the canonical Rock Smash encounter set id for a map (e.g. 'rock'),
 * or null if the map is not listed in RockMonMaps.
 */
export function getRockSmashSetForMap(mapId: string): string | null {
  return HEADBUTT_DATA.rockMaps[mapId.toLowerCase()] ?? null;
}

/**
 * Picks an encounter entry using cumulative percentage thresholds over absolute `db %` weights
 * from scripts/pokecrystal_raw/data__wild__treemons.asm (where each non-empty table sums to 100).
 *
 * `roll` is on the 0..100 percentage scale (matching pokecrystal's Random 0..99 check):
 * - For weights [50, 15, 15, 10, 5, 5], thresholds are 50, 65, 80, 90, 95, 100:
 *   roll in [0, 50) -> slot 0, [50, 65) -> slot 1, ..., [95, 100) -> slot 5.
 */
export function pickEncounterByRoll(
  entries: readonly HeadbuttEncounterEntry[],
  roll: number
): HeadbuttEncounterResult | null {
  if (entries.length === 0) return null;

  let cumulative = 0;
  for (const entry of entries) {
    cumulative += entry.weight;
    if (roll < cumulative) {
      return { speciesId: entry.speciesId, level: entry.level };
    }
  }

  const last = entries[entries.length - 1];
  return { speciesId: last.speciesId, level: last.level };
}

/**
 * Looks up a canonical Headbutt tree encounter for the given map, table rarity, and roll in [0, 100).
 * Returns null if the map has no Headbutt tree set (`none` or unlisted).
 */
export function getHeadbuttEncounter(
  mapId: string,
  rare: boolean,
  roll: number
): HeadbuttEncounterResult | null {
  const setName = getHeadbuttSetForMap(mapId);
  if (!setName || setName === 'none') return null;
  const table = HEADBUTT_DATA.sets[setName];
  if (!table) return null;
  return pickEncounterByRoll(rare ? table.rare : table.common, roll);
}

/**
 * Looks up a canonical Rock Smash encounter for the given map and roll in [0, 100).
 * Returns null if the map has no Rock Smash set.
 */
export function getRockSmashEncounter(
  mapId: string,
  roll: number
): HeadbuttEncounterResult | null {
  const setName = getRockSmashSetForMap(mapId);
  if (!setName || setName === 'none') return null;
  const table = HEADBUTT_DATA.sets[setName];
  if (!table) return null;
  return pickEncounterByRoll(table.common, roll);
}
