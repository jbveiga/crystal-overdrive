/**
 * @fileoverview Pure TypeScript loader and roll helper for canonical Bug-Catching Contest encounters.
 * @module world/bugContestPool
 * @role Canonical pokecrystal ContestMons encounter table loader and cumulative-weight selector
 * @exports BUG_CONTEST_POOL, pickContestRow, rollContestMon
 * @layer world
 */

import bugContestJson from '../../public/assets/data/bugContest.json';

export interface BugContestMonEntry {
  weight: number;
  speciesId: string;
  minLevel: number;
  maxLevel: number;
}

export interface BugContestFallbackEntry {
  speciesId: string;
  minLevel: number;
  maxLevel: number;
}

export interface BugContestPoolData {
  rows: BugContestMonEntry[];
  fallback: BugContestFallbackEntry;
}

export interface BugContestRollResult {
  speciesId: string;
  level: number;
}

export const BUG_CONTEST_POOL: BugContestPoolData = bugContestJson as BugContestPoolData;

/**
 * Selects the ContestMons row for a percentage `roll` in [0, 100) using cumulative
 * weights from scripts/pokecrystal_raw/data__wild__bug_contest_mons.asm.
 * Rolls at or above the total weight (100) return the `-1` fallback entry.
 */
export function pickContestRow(
  roll: number,
  pool: BugContestPoolData = BUG_CONTEST_POOL
): BugContestMonEntry | BugContestFallbackEntry {
  let cumulative = 0;
  for (const row of pool.rows) {
    cumulative += row.weight;
    if (roll < cumulative) {
      return row;
    }
  }
  return pool.fallback;
}

/**
 * Rolls a canonical Bug-Catching Contest encounter from `BUG_CONTEST_POOL`.
 * `roll` is on the [0, 100) percentage scale (matching pokecrystal's ContestMons weights);
 * values >= 100 select the `-1` fallback entry.
 * `levelRoll` is in [0, 1) (defaults to `Math.random()`).
 */
export function rollContestMon(
  roll: number,
  levelRoll: number = Math.random(),
  pool: BugContestPoolData = BUG_CONTEST_POOL
): BugContestRollResult {
  const row = pickContestRow(roll, pool);
  const clamped = Math.min(Math.max(levelRoll, 0), 0.999999999);
  const span = row.maxLevel - row.minLevel + 1;
  const level = row.minLevel + Math.floor(clamped * span);
  return {
    speciesId: row.speciesId,
    level,
  };
}
