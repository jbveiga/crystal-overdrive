/**
 * @fileoverview Single stat calculation routine matching CalcMonStats / CalcMonStatC
 * (scripts/pokecrystal_raw/engine__pokemon__move_mon.asm).
 * @module core/stats
 * @exports DEFAULT_MON_IV, MAX_STAT_VALUE, calcMonStats, recalculateMonStats
 * @layer core
 */

import type { BaseStats, PokemonInstance } from '../types/pokemon';
import { statExpToEv } from './pokerus';

/** Default doubled-DV value when a Pokémon has no custom `ivs` (balanced average). */
export const DEFAULT_MON_IV = 15;

/** MAX_STAT_VALUE in pokecrystal (CalcMonStatC clamps stats at 999). */
export const MAX_STAT_VALUE = 999;

const STAT_KEYS: readonly (keyof BaseStats)[] = [
  'hp',
  'attack',
  'defense',
  'spAttack',
  'spDefense',
  'speed',
];

/**
 * Computes all 6 stats for a Pokémon using the Gen 2 CalcMonStats / CalcMonStatC formula:
 *   stat = min(999, floor(((2 * base + iv + floor(ev / 4)) * level) / 100) + (HP ? level + 10 : 5))
 *
 * - `ivs` stores `2 * DV` (matching `MAGGIE_IVS` and the default `15`). For `spDefense`, falls
 *   back to `ivs.spAttack` (Gen 2 shares a single Special DV).
 * - Effort comes from `statExp` via `statExpToEv` (`Math.min(252, Math.ceil(Math.sqrt(statExp)))`,
 *   matching `GetSquareRoot` in pokecrystal), where `spDefense` shares `spAttack`'s stat EXP.
 *   When `evs` is also present (e.g. legacy saves), the higher of the two is used.
 */
export function calcMonStats(
  baseStats: BaseStats,
  level: number,
  ivs?: Partial<BaseStats>,
  evs?: Partial<BaseStats>,
  statExp?: Partial<BaseStats>
): BaseStats {
  const result = {} as BaseStats;
  for (const key of STAT_KEYS) {
    const iv = ivs?.[key] ?? (key === 'spDefense' ? ivs?.spAttack : undefined) ?? DEFAULT_MON_IV;
    const statExpKey: keyof BaseStats = key === 'spDefense' ? 'spAttack' : key;
    const evFromStatExp = statExp ? statExpToEv(statExp[statExpKey] ?? 0) : 0;
    const evFromField = evs?.[key] ?? 0;
    const ev = statExp ? Math.max(evFromStatExp, evFromField) : evFromField;
    const effort = Math.floor(ev / 4);
    const scaled = Math.floor(((2 * baseStats[key] + iv + effort) * level) / 100);
    const raw = scaled + (key === 'hp' ? level + 10 : 5);
    result[key] = Math.min(MAX_STAT_VALUE, raw);
  }
  return result;
}

/**
 * Recomputes a Pokémon's 6 stats from its own `baseStats`, `level`, `ivs`, `evs`, and `statExp`.
 */
export function recalculateMonStats(pokemon: PokemonInstance): BaseStats {
  return calcMonStats(
    pokemon.baseStats,
    pokemon.level,
    pokemon.ivs,
    pokemon.evs,
    pokemon.statExp
  );
}
