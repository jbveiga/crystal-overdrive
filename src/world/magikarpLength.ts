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
