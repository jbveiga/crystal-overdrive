/**
 * @fileoverview World effects of the tuned radio station and house radio show mapping
 * (`ApplyMusicEffectOnEncounterRate` in `engine/overworld/wildmons.asm`,
 * `StartPokemonMusicChannel` in `engine/pokegear/radio.asm`,
 * `SnorlaxAwake` in `engine/events/specials.asm`,
 * `Radio1Script` / `Radio2Script` in `engine/events/std_scripts.asm`).
 * @layer world
 */

import { playShow } from './radioShows';
import { stationAt, type RadioContext, type StationId } from './radioStations';

/**
 * Encounter-rate multiplier while `station` is tuned:
 * - Pokémon March (`music` or `sing` on Sun/Tue/Thu/Sat, `weekday % 2 === 0`): 2×
 * - Pokémon Lullaby (`music` or `sing` on Mon/Wed/Fri, `weekday % 2 === 1`): 0.5×
 * - Ruins of Alph signal (`unown`): 2×
 * - All other stations (including Rocket Radio takeover) or static (`null`): 1×
 */
export function getRadioEncounterMultiplier(station: StationId | null, weekday: number): number {
  if (station === 'unown') return 2;
  if (station === 'music' || station === 'sing') {
    return weekday % 2 === 0 ? 2 : 0.5;
  }
  return 1;
}

/** Whether `station` is the Poké Flute channel that wakes sleeping Snorlax. */
export function isPokeFlutePlaying(station: StationId | null): boolean {
  return station === 'flute';
}

/**
 * Stations whose music keeps playing after closing the Pokégear radio
 * (`RadioMusicRestartDE` in `engine/pokegear/pokegear.asm`).
 */
export function isPersistentRadioMusic(station: StationId | null): boolean {
  return station === 'music' || station === 'sing' || station === 'unown' || station === 'flute';
}

/**
 * Original `SnorlaxAwake` proximity coordinates in Vermilion City
 * (`engine/events/specials.asm`), plus tiles adjacent to the single-tile
 * `vermilion_city_snorlax` NPC at `(34, 8)`.
 */
const SNORLAX_PROXIMITY_COORDS: readonly (readonly [number, number])[] = [
  [33, 8],
  [34, 10],
  [35, 10],
  [36, 8],
  [36, 9],
];

export function isNearSleepingSnorlax(
  mapId: string,
  playerX: number,
  playerY: number,
  snorlax?: { x: number; y: number }
): boolean {
  if (mapId !== 'vermilion_city') return false;
  if (snorlax && Math.abs(playerX - snorlax.x) + Math.abs(playerY - snorlax.y) <= 1) {
    return true;
  }
  return SNORLAX_PROXIMITY_COORDS.some(([x, y]) => playerX === x && playerY === y);
}

/**
 * House radios wired to `Radio1Script` (`MAPRADIO_POKEMON_CHANNEL`, knob 16)
 * or `Radio2Script` (`MAPRADIO_LUCKY_CHANNEL`, knob 32) in `engine/events/std_scripts.asm`.
 * Note: `GoldenrodFlowerShop.asm`'s `FlowerShopRadio` is marked `; unreferenced` in pokecrystal.
 */
export type HouseRadioKind = 'pokemon_channel' | 'lucky_channel';

export const HOUSE_RADIO_MAPS: Readonly<Record<string, HouseRadioKind>> = {
  // Radio1Script -> MAPRADIO_POKEMON_CHANNEL
  players_house_2f: 'pokemon_channel',
  players_neighbors_house: 'pokemon_channel',
  // Radio2Script -> MAPRADIO_LUCKY_CHANNEL
  kurts_house: 'lucky_channel',
  charcoal_kiln: 'lucky_channel',
  goldenrod_bill_house: 'lucky_channel',
  goldenrod_happiness_rater: 'lucky_channel',
  goldenrod_name_rater: 'lucky_channel',
  goldenrod_pp_speech_house: 'lucky_channel',
  ecruteak_itemfinder_house: 'lucky_channel',
  ecruteak_lugia_speech_house: 'lucky_channel',
};

const HOUSE_RADIO_MAX_LINES: Record<StationId, number> = {
  oak: 9,      // 3 intro + 1 route/species/comment segment
  pokedex: 12,
  music: 8,
  sing: 8,
  lucky: 13,   // LC_Text1..LC_Text11 with repeated number
  buena: 8,
  places: 8,
  rocket: 10,  // RocketRadioText1..10
  unown: 0,
  flute: 0,
  evolution: 0,
};

/**
 * Resolves the station ID played by a house radio on `mapId` for the current `ctx`.
 * Returns `null` if `mapId` has no registered house radio or no station airs.
 */
export function getHouseRadioStation(mapId: string, ctx: RadioContext): StationId | null {
  const kind = HOUSE_RADIO_MAPS[mapId];
  if (!kind) return null;
  const knob = kind === 'pokemon_channel' ? 16 : 32;
  return stationAt(knob, ctx)?.id ?? null;
}

/**
 * Collects one broadcast segment of dialogue lines from a house radio on `mapId`.
 * Returns an empty array if the station produces no spoken lines (e.g. Pokédex Show with 0 caught).
 */
export function getHouseRadioLines(
  mapId: string,
  ctx: RadioContext,
  random: () => number = Math.random
): string[] {
  const stationId = getHouseRadioStation(mapId, ctx);
  if (!stationId) return [];
  const show = playShow(stationId, () => ctx, random);
  if (!show) return [];
  const maxLines = HOUSE_RADIO_MAX_LINES[stationId] || 10;
  const lines: string[] = [];
  for (let i = 0; i < maxLines; i++) {
    const next = show.next();
    if (next.done || !next.value) break;
    if (next.value.text) lines.push(next.value.text);
  }
  return lines;
}
