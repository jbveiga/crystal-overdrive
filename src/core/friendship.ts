/**
 * @fileoverview Friendship gained and lost by levelling up, walking and fainting, pure logic.
 * @module core/friendship
 * @exports FRIENDSHIP_STEP_INTERVAL, HAIRCUT_TIERS, rollHaircutTier, applyHaircutFriendship, gainLevelFriendship, gainLearnMoveFriendship, gainGroomingFriendship, gainVitaminFriendship, gainXItemFriendship, applyGymLeaderFriendship, applyStepFriendship, applyFaintFriendship, applyPoisonFaintFriendship
 * @layer core
 *
 * Follows Pokémon Crystal's data/events/happiness_changes.asm.
 */

import type { PokemonInstance } from '../types/game';

/** The part of a battle event read here. */
type FaintEvent = { type: string; targetId?: string };

/** Change below 100, below 200, and from 200 up. */
type Change = readonly [number, number, number];

const GAINED_LEVEL: Change = [5, 3, 2];
const GAINED_LEVEL_AT_HOME: Change = [10, 6, 4];
const GYM_BATTLE: Change = [3, 2, 1];
const FAINTED: Change = [-1, -1, -1];
const POISON_FAINTED: Change = [-5, -5, -10];
const BEATEN_BY_STRONG_FOE: Change = [-5, -5, -10];
const STRONG_FOE_LEVEL_GAP = 30;

/** Original calls StepHappiness every 256 steps and acts every second call (+1 per 512 steps). */
export const FRIENDSHIP_STEP_INTERVAL = 512;

function change(pokemon: PokemonInstance, by: Change): void {
  if (pokemon.isEgg) return;
  const friendship = pokemon.friendship ?? 70;
  const tier = friendship < 100 ? 0 : friendship < 200 ? 1 : 2;
  pokemon.friendship = Math.max(0, Math.min(255, friendship + by[tier]));
}

/** HAPPINESS_LEARNMOVE: +1, +1, +0. */
export function gainLearnMoveFriendship(pokemon: PokemonInstance): void {
  change(pokemon, [1, 1, 0]);
}

/** HAPPINESS_GROOMING (Daisy): +3, +3, +1. */
export function gainGroomingFriendship(pokemon: PokemonInstance): void {
  change(pokemon, [3, 3, 1]);
}

/** HAPPINESS_USEDITEM (a vitamin): +5, +3, +2. */
export function gainVitaminFriendship(pokemon: PokemonInstance): void {
  change(pokemon, [5, 3, 2]);
}

/** HAPPINESS_USEDXITEM (X Attack, X Defend, X Speed, X Special, X Accuracy, Dire Hit, Guard Spec.): +1, +1, +0. */
export function gainXItemFriendship(pokemon: PokemonInstance): void {
  change(pokemon, [1, 1, 0]);
}

/** HAPPINESS_GYMBATTLE: +3, +2, +1 to every conscious non-egg party member. */
export function applyGymLeaderFriendship(party: PokemonInstance[]): void {
  for (const pokemon of party) {
    if (pokemon.isEgg || pokemon.currentHp <= 0) continue;
    change(pokemon, GYM_BATTLE);
  }
}

/**
 * Once per EXP award that raised the level (or Rare Candy).
 * Uses HAPPINESS_GAINLEVELATHOME (+10, +6, +4) when levelled up in the caught location.
 */
export function gainLevelFriendship(pokemon: PokemonInstance, currentLocation?: string): void {
  const atHome =
    Boolean(currentLocation) &&
    Boolean(pokemon.caughtLocation) &&
    pokemon.caughtLocation === currentLocation;
  change(pokemon, atHome ? GAINED_LEVEL_AT_HOME : GAINED_LEVEL);
}

/** Call with the running step count after each step; allocates nothing. */
export function applyStepFriendship(party: PokemonInstance[], stepCount: number): void {
  if (stepCount % FRIENDSHIP_STEP_INTERVAL !== 0) return;
  for (let i = 0; i < party.length; i++) {
    const pokemon = party[i];
    if (pokemon.isEgg) continue;
    pokemon.friendship = Math.min(255, (pokemon.friendship ?? 70) + 1);
  }
}

/** Applies one loss to each party member that fainted during a battle round. */
export function applyFaintFriendship(party: PokemonInstance[], events: readonly FaintEvent[], foeLevel: number): void {
  for (const pokemon of party) {
    if (!events.some((e) => e.type === 'FAINT' && e.targetId === pokemon.uid)) continue;
    change(pokemon, foeLevel - pokemon.level >= STRONG_FOE_LEVEL_GAP ? BEATEN_BY_STRONG_FOE : FAINTED);
  }
}

/** HAPPINESS_POISONFAINT: -5, -5, -10 when fainting from overworld poison. */
export function applyPoisonFaintFriendship(pokemon: PokemonInstance): void {
  change(pokemon, POISON_FAINTED);
}

export type HaircutBrother = 'older' | 'younger';

/** 1 = slightly happier (wScriptVar 2), 2 = happier (wScriptVar 3), 3 = much happier (wScriptVar 4). */
export type HaircutTier = 1 | 2 | 3;

export interface HaircutTierEntry {
  /** Threshold subtracted in engine/events/haircut.asm `sub [hl] / jr c, .ok` (255 = `-1` catch-all). */
  readonly threshold: number;
  /** Original `wScriptVar` value (2, 3, or 4). */
  readonly scriptVar: 2 | 3 | 4;
  /** Tier index (1, 2, or 3). */
  readonly tier: HaircutTier;
  /** Happiness delta for friendship < 100, < 200, >= 200. */
  readonly change: Change;
}

/**
 * Matches data/events/happiness_probabilities.asm and data/events/happiness_changes.asm.
 * RGBDS `percent` is integer `X * 255 / 100`: 30% -> 76, 50% + 1 -> 128, 60% + 1 -> 154, -1 -> 255.
 */
export const HAIRCUT_TIERS: Record<
  HaircutBrother,
  readonly [HaircutTierEntry, HaircutTierEntry, HaircutTierEntry]
> = {
  older: [
    { threshold: 76, scriptVar: 2, tier: 1, change: [1, 1, 1] },
    { threshold: 128, scriptVar: 3, tier: 2, change: [3, 3, 1] },
    { threshold: 255, scriptVar: 4, tier: 3, change: [5, 5, 2] },
  ],
  younger: [
    { threshold: 154, scriptVar: 2, tier: 1, change: [1, 1, 1] },
    { threshold: 76, scriptVar: 3, tier: 2, change: [3, 3, 1] },
    { threshold: 255, scriptVar: 4, tier: 3, change: [10, 10, 4] },
  ],
};

/**
 * Rolls a haircut tier using the original `Random` + `sub [hl] / jr c, .ok` loop.
 * `rng` returns a float in `[0, 1)`.
 */
export function rollHaircutTier(
  brother: HaircutBrother,
  rng: () => number = Math.random
): HaircutTierEntry {
  const entries = HAIRCUT_TIERS[brother];
  let rem = Math.max(0, Math.min(255, Math.floor(rng() * 256)));
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (rem < entry.threshold) return entry;
    rem -= entry.threshold;
  }
  return entries[entries.length - 1];
}

/**
 * Applies a haircut to a non-egg Pokémon using the rolled tier and friendship bracket.
 * Returns the rolled tier entry, or `null` if the Pokémon is an Egg.
 */
export function applyHaircutFriendship(
  pokemon: PokemonInstance,
  brother: HaircutBrother,
  rng: () => number = Math.random
): HaircutTierEntry | null {
  if (pokemon.isEgg) return null;
  const entry = rollHaircutTier(brother, rng);
  change(pokemon, entry.change);
  return entry;
}
