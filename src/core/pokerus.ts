/**
 * @fileoverview Pokérus and Gen 2 stat experience (engine/events/pokerus/*.asm, GiveExperiencePoints).
 * @module core/pokerus
 * @exports hasPokerus, isPokerusImmune, tickPokerus, convertBerriesToBerryJuice, givePokerusAfterBattle, gainStatExp, statExpToEv, pokerus day state
 * @layer core
 */

import type { BaseStats, PokemonInstance } from '../types/pokemon';

/**
 * `pokemon.pokerus` is the original byte: strain in the high nybble, days left in the low one.
 * Missing (older saves) means never infected.
 */
export const hasPokerus = (p: PokemonInstance): boolean => ((p.pokerus ?? 0) & 0x0f) !== 0;
/** Cured: a strain is left but no days. */
export const isPokerusImmune = (p: PokemonInstance): boolean => !hasPokerus(p) && (p.pokerus ?? 0) !== 0;

/** ENGINE_REACHED_GOLDENROD: no new case before it. Set from the visited maps when the game saves. */
export const REACHED_GOLDENROD_FLAG = 'REACHED_GOLDENROD';
export const CAUGHT_POKERUS_FLAG = 'CAUGHT_POKERUS';
export const ELM_CALLED_POKERUS_FLAG = 'ELM_CALLED_POKERUS';

/** NursePokerusText (data/text/std_text.asm). */
export const NURSE_POKERUS_PAGES = [
  'Your POKéMON appear to be infected by tiny life forms.',
  'Your POKéMON are healthy and seem to be fine.',
  "But we can't tell you anything more at a POKéMON CENTER.",
];

// The last local calendar day the counters were advanced (wTimerEventStartDay).
let lastDay: number | null = null;
export const getPokerusDay = (): number | null => lastDay;
export function setPokerusDay(day: number | null | undefined): void {
  lastDay = typeof day === 'number' && Number.isFinite(day) ? day : null;
}

const localDay = (date: Date): number =>
  Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);

/**
 * CheckPokerusTick + ApplyPokerusTick: every day passed takes one day off each party member's
 * counter. The first call only records the day, as does a clock set back. Boxed Pokémon are frozen.
 */
export function tickPokerus(party: PokemonInstance[], now: Date = new Date()): void {
  const today = localDay(now);
  const days = lastDay === null ? 0 : today - lastDay;
  lastDay = today;
  if (days <= 0) return;
  for (const p of party) {
    const value = p.pokerus ?? 0;
    if ((value & 0x0f) === 0) continue;
    p.pokerus = (value & 0xf0) | Math.max(0, (value & 0x0f) - days);
  }
}

const randomByte = (): number => Math.floor(Math.random() * 256);
/** A new infection of the same strain: `(strain & 3) + 1` days. */
const infection = (value: number): number => (value & 0xf0) + (((value >> 4) & 3) + 1);

/** `.TrySpreadPokerus`: from the first infected member to one neighbour, up or down the party. */
function spreadPokerus(party: PokemonInstance[], from: number, random: () => number): void {
  if (random() >= 85) return; // 33 percent + 1
  if (party.length === 1) return;
  const backwards = from === party.length - 1 || random() < 128; // 50 percent + 1
  const step = backwards ? -1 : 1;
  let source = party[from].pokerus ?? 0;
  for (let i = from + step; i >= 0 && i < party.length; i += step) {
    const value = party[i].pokerus ?? 0;
    if (value === 0) {
      party[i].pokerus = infection(source);
      return;
    }
    source = value;
    if ((value & 3) === 0) return; // the original stops here (cured, or 4 days left)
  }
}

/**
 * ConvertBerriesToBerryJuice (engine/events/pokerus/pokerus.asm):
 * Once Goldenrod City has been reached, after a won battle there is a 1-in-16 (16/256, 6.25%)
 * chance that the first Shuckle in the party holding a Berry turns it into a Berry Juice.
 * Runs before Pokérus spread/contraction and silently (no message in the original).
 *
 * Checking for an eligible Shuckle before rolling is mathematically identical to rolling first
 * when none is present, and avoids consuming RNG bytes from callers that have no Shuckle holding a Berry.
 */
export function convertBerriesToBerryJuice(
  party: PokemonInstance[],
  reachedGoldenrod: boolean,
  random: () => number = randomByte
): boolean {
  if (!reachedGoldenrod) return false;
  const target = party.find(
    (p) => !p.isEgg && p.speciesId.toLowerCase() === 'shuckle' && p.heldItem?.toLowerCase() === 'berry'
  );
  if (!target) return false;
  if (random() >= 16) return false; // 1 out_of 16 (6.25% chance)
  target.heldItem = 'berry-juice';
  return true;
}

/**
 * GivePokerusAndConvertBerries (the Pokérus half), run after a won battle. A party with an active
 * case can only spread it; otherwise, once Goldenrod has been reached, there is a 3 in 65536
 * chance of a new case.
 */
export function givePokerusAfterBattle(
  party: PokemonInstance[],
  reachedGoldenrod: boolean,
  random: () => number = randomByte
): void {
  const infected = party.findIndex(hasPokerus);
  if (infected >= 0) {
    spreadPokerus(party, infected, random);
    return;
  }
  if (!reachedGoldenrod || party.length === 0) return;
  if (random() !== 0 || random() >= 3) return;
  let slot = random() & 7;
  while (slot >= party.length) slot = random() & 7;
  if (((party[slot].pokerus ?? 0) & 0xf0) !== 0) return;
  let roll = random();
  while (roll === 0) roll = random();
  // With a high nybble of 0 the original ends up with 1 (strain 0, 1 day).
  const strain = (roll & 0xf0) === 0 ? 0 : (roll & 7) + 1;
  party[slot].pokerus = (strain << 4) + ((strain & 3) + 1);
}

const STAT_EXP_KEYS = ['hp', 'attack', 'defense', 'speed', 'spAttack'] as const;

/** floor(ev / 4) equals the original's floor(ceil(sqrt(statExp)) / 4). */
export const statExpToEv = (statExp: number): number => Math.min(252, Math.ceil(Math.sqrt(statExp)));

/**
 * Gen 2 stat experience: the defeated Pokémon's base stats are added (one Special for both
 * special stats), twice with any Pokérus byte, cured included. `divisor` mirrors the Exp. Share
 * half. It reaches the modern formulas through `evs` (statExpToEv). Like the original, stats
 * change at the next recalculation.
 */
export function gainStatExp(pokemon: PokemonInstance, defeated: BaseStats, divisor: number = 1): void {
  const times = pokemon.pokerus ? 2 : 1;
  const statExp: Partial<BaseStats> = { ...pokemon.statExp };
  const evs: Partial<BaseStats> = { ...pokemon.evs };
  for (const key of STAT_EXP_KEYS) {
    const total = Math.min(65535, (statExp[key] ?? 0) + Math.floor(defeated[key] / divisor) * times);
    statExp[key] = total;
    evs[key] = statExpToEv(total);
  }
  evs.spDefense = evs.spAttack;
  pokemon.statExp = statExp;
  pokemon.evs = evs;
}
