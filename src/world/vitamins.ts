/**
 * @fileoverview The five vitamins (VitaminEffect, engine/items/item_effects.asm).
 * @module world/vitamins
 * @exports VITAMIN_STATS, useVitamin, VITAMIN_NO_EFFECT, VITAMIN_EGG
 * @layer world
 */

import type { BaseStats, PokemonInstance } from '../types/pokemon';
import { gainVitaminFriendship } from '../core/friendship';
import { statExpToEv } from '../core/pokerus';
import { EvolutionManager } from './EvolutionManager';

/** StatExpItemPointerOffsets and StatStrings; both special stats share `spAttack`. */
export const VITAMIN_STATS: Partial<Record<string, { key: keyof BaseStats; label: string }>> = {
  'hp-up': { key: 'hp', label: 'HEALTH' },
  protein: { key: 'attack', label: 'ATTACK' },
  iron: { key: 'defense', label: 'DEFENSE' },
  carbos: { key: 'speed', label: 'SPEED' },
  calcium: { key: 'spAttack', label: 'SPECIAL' },
};

export const VITAMIN_NO_EFFECT = "It won't have any effect.";
export const VITAMIN_EGG = "That can't be used on an EGG.";

// The original adds 10 to the high byte of the 16-bit stat experience and refuses from 100 up.
const GAIN = 10 * 256;
const LIMIT = 100 * 256;

/**
 * Adds the stat experience and recalculates the stats from the Pokémon's own base stats.
 * Current HP does not rise with max HP (UpdateStatsAfterItem). Nothing changes when refused.
 */
export function useVitamin(pokemon: PokemonInstance, itemId: string): { ok: boolean; message: string } {
  const stat = VITAMIN_STATS[itemId];
  if (!stat) return { ok: false, message: VITAMIN_NO_EFFECT };
  if (pokemon.isEgg) return { ok: false, message: VITAMIN_EGG };
  const before = pokemon.statExp?.[stat.key] ?? 0;
  if (before >= LIMIT) return { ok: false, message: VITAMIN_NO_EFFECT };

  const total = before + GAIN;
  const statExp: Partial<BaseStats> = { ...pokemon.statExp, [stat.key]: total };
  const evs: Partial<BaseStats> = { ...pokemon.evs, [stat.key]: statExpToEv(total) };
  if (stat.key === 'spAttack') evs.spDefense = evs.spAttack;
  pokemon.statExp = statExp;
  pokemon.evs = evs;
  pokemon.stats = EvolutionManager.calculateStats(pokemon.baseStats, pokemon.level, pokemon.ivs, evs);
  pokemon.currentHp = Math.min(pokemon.currentHp, pokemon.stats.hp);
  gainVitaminFriendship(pokemon);
  return { ok: true, message: `${pokemon.nickname}'s ${stat.label} rose.` };
}
