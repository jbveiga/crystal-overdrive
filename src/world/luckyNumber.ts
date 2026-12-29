/**
 * @fileoverview Lucky Number Show rules (`engine/events/lucky_number.asm`,
 * `engine/overworld/time.asm`, `engine/events/specials.asm`). The week's number, its last day and
 * the claimed prize live in story flags, so they save, load and reset with the game.
 * @layer world
 */

import type { PokemonInstance, StorageBox } from '../types/game';

const NUMBER_FLAG = 'LUCKY_NUMBER:';
const UNTIL_FLAG = 'LUCKY_UNTIL:';
export const LUCKY_WON_FLAG = 'LUCKY_NUMBER_SHOW_WON';

/** OT numbers of the gift and trade Pokémon this game stores by OT name only (`data/events/npc_trades.asm`, gift constants). */
const OT_IDS: Readonly<Record<string, number>> = {
  MIKE: 37460, KYLE: 48926, TIM: 29189, EMY: 283, CHRIS: 15616, KIM: 26491, FOREST: 50082, KIRK: 518, RANDY: 1001,
};

export function luckyIdOf(mon: PokemonInstance, playerName: string, playerTrainerId: number): number {
  if (mon.otId && Number.isFinite(Number(mon.otId))) return Number(mon.otId);
  const ot = mon.originalTrainer;
  return ot && ot !== playerName ? OT_IDS[ot] ?? playerTrainerId : playerTrainerId;
}

/** `.GetDaysUntilNextFriday`: a show heard on a Friday lasts a full week. */
export function daysUntilNextFriday(weekday: number): number {
  return (5 - weekday + 7) % 7 || 7;
}

const localDay = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

function flagNumber(flags: Set<string>, prefix: string): number | undefined {
  for (const flag of flags) if (flag.startsWith(prefix)) return Number(flag.slice(prefix.length));
  return undefined;
}

function setFlagNumber(flags: Set<string>, prefix: string, value: number): void {
  for (const flag of flags) if (flag.startsWith(prefix)) flags.delete(flag);
  flags.add(prefix + value);
}

/** Returns this week's number, drawing a new one (and reopening the prize) once the last has run out. */
export function refreshLuckyNumber(flags: Set<string>, date: Date, weekday: number, random: () => number = Math.random): number {
  const today = localDay(date);
  const until = flagNumber(flags, UNTIL_FLAG);
  const current = flagNumber(flags, NUMBER_FLAG);
  if (current !== undefined && until !== undefined && today < until) return current;
  const next = Math.floor(random() * 65536);
  setFlagNumber(flags, NUMBER_FLAG, next);
  setFlagNumber(flags, UNTIL_FLAG, today + daysUntilNextFriday(weekday));
  flags.delete(LUCKY_WON_FLAG);
  return next;
}

export const formatLuckyNumber = (id: number): string => String(id).padStart(5, '0');

/** Prize place for one ID: 1 all five digits, 2 the last three or four, 3 the last two, else 0. */
export function luckyPlace(lucky: number, id: number): 0 | 1 | 2 | 3 {
  const a = formatLuckyNumber(lucky);
  const b = formatLuckyNumber(id);
  let n = 0;
  while (n < 5 && a[4 - n] === b[4 - n]) n++;
  return n === 5 ? 1 : n >= 3 ? 2 : n === 2 ? 3 : 0;
}

export interface LuckyWinner {
  place: 1 | 2 | 3;
  mon: PokemonInstance;
  inBox: boolean;
}

/** Party first, then the open box, then the rest; only a strictly better place replaces an earlier one. */
export function findLuckyWinner(
  lucky: number,
  party: readonly PokemonInstance[],
  boxes: readonly StorageBox[],
  currentBoxIndex: number,
  idOf: (mon: PokemonInstance) => number,
): LuckyWinner | null {
  const open = boxes[currentBoxIndex];
  const candidates: Array<[PokemonInstance | null, boolean]> = [
    ...party.map((mon): [PokemonInstance, boolean] => [mon, false]),
    ...(open ? [open, ...boxes.filter((box) => box !== open)] : boxes).flatMap((box) =>
      box.pokemon.map((mon): [PokemonInstance | null, boolean] => [mon, true]),
    ),
  ];
  let best: LuckyWinner | null = null;
  for (const [mon, inBox] of candidates) {
    if (!mon || mon.isEgg) continue;
    const place = luckyPlace(lucky, idOf(mon));
    if (place && (!best || place < best.place)) best = { place, mon, inBox };
  }
  return best;
}
