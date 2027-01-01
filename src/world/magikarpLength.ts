/**
 * @fileoverview Port of CalcMagikarpLength (engine/events/magikarp.asm), bugs included, and the
 * length record the Fishing Guru keeps in story flags.
 * @module world/magikarpLength
 * @layer world
 */
import type { PokemonInstance } from '../types/pokemon';

/** data/events/magikarp_lengths.asm: [threshold, divisor]. */
const TABLE: ReadonlyArray<readonly [number, number]> = [
  [110, 1], [310, 2], [710, 4], [2710, 20], [7710, 50], [17710, 100], [32710, 150],
  [47710, 150], [57710, 100], [62710, 50], [64710, 20], [65210, 5], [65410, 2], [65510, 1],
];

const rotr = (byte: number, by: number): number => ((byte >> by) | (byte << (8 - by))) & 0xff;

/** `dvs` and `trainerId` are the two 16-bit words the original reads. Returns total inches. */
export function magikarpInches(dvs: number, trainerId: number): number {
  const b = rotr(dvs >> 8, 2) ^ rotr(trainerId >> 8, 1);
  const c = rotr(dvs & 0xff, 2) ^ rotr(trainerId & 0xff, 1);
  const bc = (b << 8) | c;

  let mm: number;
  if (b === 0 && c < 10) {
    mm = bc + 190;
  } else {
    // Original bug: only the high bytes are compared (.BCLessThanDE).
    const i = TABLE.findIndex(([threshold]) => b < threshold >> 8);
    mm = i < 0
      ? ((bc - 65510 + 1600) & 0xffff)
      : (i + 2) * 100 + (Math.floor(((bc - TABLE[i][0]) & 0xffff) / TABLE[i][1]) & 0xff);
  }
  return Math.floor(((mm * 10) & 0xffff) / 254);
}

/** DVs from the mon's IVs when it has them, otherwise fixed for good by its uid. */
function dvWord(mon: PokemonInstance): number {
  const ivs = mon.ivs;
  if (ivs) {
    const nibble = (iv: number | undefined) => ((iv ?? 15) >> 1) & 0xf; // IV is twice the DV
    return (nibble(ivs.attack) << 12) | (nibble(ivs.defense) << 8) | (nibble(ivs.speed) << 4) | nibble(ivs.spAttack);
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < mon.uid.length; i++) hash = Math.imul(hash ^ mon.uid.charCodeAt(i), 0x01000193);
  return (hash >>> 8) & 0xffff;
}

/**
 * Writes a 16-bit Gen 2 DV word (atk/def/spe/spa nibbles) back into `ivs`.
 * Preserves `hp`/`spDefense` and existing odd bits on the four mapped stats.
 */
export function dvWordToIvs(
  dvs: number,
  base?: PokemonInstance['ivs']
): NonNullable<PokemonInstance['ivs']> {
  const baseIvs = base ?? { hp: 15, attack: 15, defense: 15, spAttack: 15, spDefense: 15, speed: 15 };
  return {
    ...baseIvs,
    attack: (((dvs >> 12) & 0xf) << 1) | ((baseIvs.attack ?? 0) & 1),
    defense: (((dvs >> 8) & 0xf) << 1) | ((baseIvs.defense ?? 0) & 1),
    speed: (((dvs >> 4) & 0xf) << 1) | ((baseIvs.speed ?? 0) & 1),
    spAttack: ((dvs & 0xf) << 1) | ((baseIvs.spAttack ?? 0) & 1),
  };
}

/**
 * Exact constants from `LoadEnemyMon.Magikarp` (engine/battle/core.asm:6161-6217)
 * and `percent EQUS "* $ff / 100"` (macros/data.asm:23).
 */
export const MAGIKARP_FILTER_CONSTANTS = {
  HIGH_1536: 6,
  LOW_1616: 80,
  LOW_1600: 64,
  HIGH_1024: 4,
  SKIP_BOTH_UPPER: 12,   // 5 percent = floor(5 * 255 / 100)
  SKIP_SECOND_UPPER: 50, // 20 percent - 1 = floor(20 * 255 / 100) - 1
  SKIP_FLOOR: 100,       // 39 percent + 1 = floor(39 * 255 / 100) + 1
  MAX_REROLLS: 64,
} as const;

/**
 * Port of `LoadEnemyMon.Magikarp` (scripts/pokecrystal_raw/engine__battle__core.asm:6161-6217),
 * including the original unit-conversion bugs (comparing ft/in against HIGH/LOW mm thresholds,
 * and skipping the floor on `lake_of_rage` so Lake of Rage Magikarp end up shorter).
 */
export function shouldRerollMagikarpLength(
  feet: number,
  inches: number,
  mapId: string,
  rng: () => number = Math.random
): boolean {
  const C = MAGIKARP_FILTER_CONSTANTS;
  if (feet === C.HIGH_1536) {
    const r1 = Math.floor(rng() * 256);
    if (r1 >= C.SKIP_BOTH_UPPER) {
      if (inches >= C.LOW_1616) return true;
      const r2 = Math.floor(rng() * 256);
      if (r2 >= C.SKIP_SECOND_UPPER && inches >= C.LOW_1600) return true;
    }
  }
  if (mapId === 'lake_of_rage') return false;
  const r3 = Math.floor(rng() * 256);
  if (r3 < C.SKIP_FLOOR) return false;
  return feet < C.HIGH_1024;
}

/**
 * Applies `LoadEnemyMon.Magikarp` DV filtering to a freshly created wild Magikarp.
 * Non-Magikarp encounters are returned untouched.
 */
export function applyWildMagikarpLengthFilter(
  pokemon: PokemonInstance,
  mapId: string | undefined,
  playerTrainerId: number,
  rng: () => number = Math.random
): PokemonInstance {
  if (pokemon.speciesId.toLowerCase() !== 'magikarp') return pokemon;
  const mapKey = (mapId ?? '').toLowerCase();
  const tid = Number.isFinite(playerTrainerId) ? playerTrainerId : 0;
  let dvs = dvWord(pokemon);
  for (let attempt = 0; attempt < MAGIKARP_FILTER_CONSTANTS.MAX_REROLLS; attempt++) {
    const totalInches = magikarpInches(dvs, tid);
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    if (!shouldRerollMagikarpLength(feet, inches, mapKey, rng)) break;
    dvs = Math.floor(rng() * 0x10000) & 0xffff;
    pokemon.ivs = dvWordToIvs(dvs, pokemon.ivs);
  }
  return pokemon;
}

export function magikarpLengthOf(mon: PokemonInstance, playerTrainerId: number): number {
  const otId = Number(mon.otId);
  return magikarpInches(dvWord(mon), mon.otId && Number.isFinite(otId) ? otId : playerTrainerId);
}

export const formatLength = (inches: number): string => `${Math.floor(inches / 12)}′${inches % 12}″`;

const RECORD_PREFIX = 'magikarp_record:';

/** InitializeMagikarpHouse: 3′6″ by RALPH. */
export function magikarpRecord(flags: ReadonlySet<string>): { inches: number; holder: string } {
  for (const flag of flags) {
    if (flag.startsWith(RECORD_PREFIX)) {
      const [inches, ...holder] = flag.slice(RECORD_PREFIX.length).split(':');
      return { inches: Number(inches), holder: holder.join(':') };
    }
  }
  return { inches: 42, holder: 'RALPH' };
}

export function setMagikarpRecord(flags: Set<string>, inches: number, holder: string): void {
  for (const flag of flags) {
    if (flag.startsWith(RECORD_PREFIX)) flags.delete(flag);
  }
  flags.add(`${RECORD_PREFIX}${inches}:${holder}`);
}
