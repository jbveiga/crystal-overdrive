/**
 * @fileoverview Pure TypeScript loader and roll helper for canonical Pokémon Crystal fishing encounters.
 * @module world/fishingData
 * @role Canonical pokecrystal FishGroups / TimeFishGroups encounter table loader and cumulative-threshold selector
 * @exports FISHING_DATA, getFishingGroupForMap, doesFishingBite, resolveFishingEntry, pickFishingEntry, rollFishing
 * @layer world
 */

import fishingJson from '../../public/assets/data/fishing.json';

export type FishingRod = 'old' | 'good' | 'super';

export type FishingTimeOfDay = 'MORNING' | 'DAY' | 'NIGHT';

export interface FishingEncounterResult {
  speciesId: string;
  level: number;
}

export interface FishingDirectEntry {
  upTo: number;
  speciesId: string;
  level: number;
}

export interface FishingTimeGroupRefEntry {
  upTo: number;
  timeGroup: number;
}

export type FishingEntry = FishingDirectEntry | FishingTimeGroupRefEntry;

export interface FishingGroupData {
  chance: number;
  old: FishingEntry[];
  good: FishingEntry[];
  super: FishingEntry[];
}

export interface TimeFishGroupEntry {
  day: FishingEncounterResult;
  night: FishingEncounterResult;
}

export interface FishingData {
  groups: Record<string, FishingGroupData>;
  timeGroups: TimeFishGroupEntry[];
  maps: Record<string, string>;
}

export const FISHING_DATA: FishingData = fishingJson as FishingData;

/**
 * Returns the canonical fishing group id for a map (e.g. 'shore', 'ocean', 'qwilfish', 'none'),
 * or null if the map is not listed in fishing.json.
 */
export function getFishingGroupForMap(mapId: string): string | null {
  return FISHING_DATA.maps[mapId.toLowerCase()] ?? null;
}

/**
 * Returns whether a cast gets a bite using the group's canonical `chance` threshold byte
 * (128 for all standard pokecrystal groups: `50 percent + 1` = `floor(50 * 255 / 100) + 1`).
 * `biteRoll` is a random byte in `[0, 255]`.
 *
 * Verified against `scripts/pokecrystal_raw/engine__events__fish.asm`:
 * `cp [hl]` / `jr nc, .no_bite` misses when `biteRoll >= chance`, so bites hit when `biteRoll < chance`.
 */
export function doesFishingBite(mapId: string, biteRoll: number): boolean {
  const groupName = getFishingGroupForMap(mapId);
  if (!groupName || groupName === 'none') return false;
  const group = FISHING_DATA.groups[groupName];
  if (!group) return false;
  return biteRoll < group.chance;
}

/**
 * Resolves a single fishing table entry (direct species/level or `timeGroup` index)
 * for the given time of day. In pokecrystal, MORNING and DAY use the `day` slot
 * and NIGHT uses the `night` slot of `TimeFishGroups`.
 */
export function resolveFishingEntry(
  entry: FishingEntry,
  timeOfDay: FishingTimeOfDay
): FishingEncounterResult | null {
  if ('timeGroup' in entry) {
    const timeEntry = FISHING_DATA.timeGroups[entry.timeGroup];
    if (!timeEntry) return null;
    const picked = timeOfDay === 'NIGHT' ? timeEntry.night : timeEntry.day;
    return { speciesId: picked.speciesId, level: picked.level };
  }
  return { speciesId: entry.speciesId, level: entry.level };
}

/**
 * Picks an entry from a cumulative-threshold fishing rod list using a random byte `roll` in `[0, 255]`.
 * Threshold bytes (`upTo`) are exact rgbds `percent` byte values (`floor(N * 255 / 100) + offset`),
 * ending at `255` (`100 percent`).
 *
 * Verified against `scripts/pokecrystal_raw/engine__events__fish.asm`:
 * `cp [hl]` / `jr z, .ok` / `jr c, .ok` selects the first entry where `roll <= entry.upTo`.
 */
export function pickFishingEntry(
  entries: readonly FishingEntry[],
  roll: number,
  timeOfDay: FishingTimeOfDay
): FishingEncounterResult | null {
  if (entries.length === 0) return null;

  for (const entry of entries) {
    if (roll <= entry.upTo) {
      return resolveFishingEntry(entry, timeOfDay);
    }
  }

  return resolveFishingEntry(entries[entries.length - 1], timeOfDay);
}

/**
 * Rolls a canonical fishing encounter for the given map, rod, random byte `roll` in `[0, 255]`,
 * and time of day. Returns null if the map has no fishing group (`none` or unlisted).
 *
 * When optional `biteRoll` (a random byte in `[0, 255]`) is provided, it is checked independently
 * against the group's `chance` threshold byte (`50 percent + 1` = `128`) first, returning null on
 * a miss so that high-threshold species entries remain reachable.
 */
export function rollFishing(
  mapId: string,
  rod: FishingRod,
  roll: number,
  timeOfDay: FishingTimeOfDay,
  biteRoll?: number,
  qwilfishSwarm: boolean = false
): FishingEncounterResult | null {
  const mapGroup = getFishingGroupForMap(mapId);
  if (!mapGroup || mapGroup === 'none') return null;
  // GetFishGroupIndex (engine/events/fish.asm): the swarm swaps only FISHGROUP_QWILFISH.
  // FISHSWARM_REMORAID is never set by any script, so that table stays unused.
  const groupName = qwilfishSwarm && mapGroup === 'qwilfish' ? 'qwilfish_swarm' : mapGroup;

  const group = FISHING_DATA.groups[groupName];
  if (!group) return null;

  if (biteRoll !== undefined && biteRoll >= group.chance) {
    return null;
  }

  return pickFishingEntry(group[rod], roll, timeOfDay);
}
