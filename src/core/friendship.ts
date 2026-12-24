/**
 * @fileoverview Friendship gained and lost by levelling up, walking and fainting, pure logic.
 * @module core/friendship
 * @exports FRIENDSHIP_STEP_INTERVAL, gainLevelFriendship, gainVitaminFriendship, applyStepFriendship, applyFaintFriendship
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
const FAINTED: Change = [-1, -1, -1];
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

/** Once per EXP award that raised the level. */
export function gainLevelFriendship(pokemon: PokemonInstance): void {
  change(pokemon, GAINED_LEVEL);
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
