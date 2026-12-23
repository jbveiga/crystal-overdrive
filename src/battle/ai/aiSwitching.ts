/**
 * @fileoverview Original Pokémon Crystal trainer AI switching logic (engine/battle/ai/items.asm & switch.asm).
 * @module battle/ai/aiSwitching
 * @layer battle
 * @sections L1-10: Micro-Header | L11-110: Bench Candidate Scoring | L111-235: Switch Decision Rules
 *
 * Pure TypeScript logic with zero DOM/PixiJS imports.
 */

import type { PokemonInstance } from '../../types/game';
import { EffectivenessHelper } from '../EffectivenessHelper';
import { PokemonFactory } from '../PokemonFactory';
import type { VolatileState } from '../state/VolatileStatus';
import {
  SWITCH_OFTEN,
  SWITCH_RARELY,
  SWITCH_SOMETIMES,
} from './trainerClassAttributes';

const BASE_AI_SWITCH_SCORE = 10;

export interface EvaluateEnemySwitchParams {
  enemy: PokemonInstance;
  player: PokemonInstance;
  enemyParty: PokemonInstance[];
  itemSwitchFlags: number;
  enemyVolatiles?: VolatileState;
  playerUsedMoves: Set<string>;
  lastPlayerMoveId: string | null;
  rng: () => number;
}

export interface SwitchCandidateResult {
  shouldSwitch: boolean;
  target?: PokemonInstance;
  tier?: 0x10 | 0x20 | 0x30;
}

function getAliveBench(enemy: PokemonInstance, party: PokemonInstance[]): PokemonInstance[] {
  return party.filter((mon) => mon !== enemy && mon.currentHp > 0);
}

function checkPlayerMoveTypeMatchups(
  enemy: PokemonInstance,
  player: PokemonInstance,
  playerUsedMoves: Set<string>
): number {
  let score = BASE_AI_SWITCH_SCORE;
  const knownMoves = Array.from(playerUsedMoves);

  if (knownMoves.length > 0) {
    let bestBucket = 0; // 0: none/immune, 1: resisted, 2: neutral
    let hitSuperEffective = false;
    for (const moveId of knownMoves) {
      const data = PokemonFactory.getMoveData(moveId);
      if (data.power <= 0) continue;
      const mult = EffectivenessHelper.calculateMultiplier(data.type, enemy.types);
      if (mult > 1) {
        score -= 1;
        hitSuperEffective = true;
        break;
      }
      if (mult === 0) continue;
      if (mult >= 1) {
        bestBucket = 2;
      } else if (bestBucket < 1) {
        bestBucket = 1;
      }
    }
    if (!hitSuperEffective && bestBucket !== 2) {
      score += 1;
      if (bestBucket === 0) score += 1;
    }
  } else {
    const checked = new Set<string>();
    for (const pType of player.types) {
      if (checked.has(pType)) continue;
      checked.add(pType);
      const mult = EffectivenessHelper.calculateMultiplier(pType, enemy.types);
      if (mult > 1) score -= 1;
    }
  }

  // CheckEnemyMoveMatchups
  let enemyBest = 0;
  for (const slot of enemy.moves) {
    const data = PokemonFactory.getMoveData(slot.moveId);
    if (data.power <= 0) continue;
    const mult = EffectivenessHelper.calculateMultiplier(data.type, player.types);
    if (mult === 0) continue;
    if (mult < 1) enemyBest += 1;
    else if (mult === 1) enemyBest += 6;
    else enemyBest = 100;
  }

  if (enemyBest === 0) score -= 2;
  else if (enemyBest < 5) score -= 1;
  else if (enemyBest >= 100) score += 1;

  return score;
}

function findImmuneToLastMove(
  candidates: PokemonInstance[],
  lastPlayerMoveId: string | null
): PokemonInstance[] {
  if (!lastPlayerMoveId) return [];
  const data = PokemonFactory.getMoveData(lastPlayerMoveId);
  if (data.power <= 0) return [];
  return candidates.filter(
    (mon) => EffectivenessHelper.calculateMultiplier(data.type, mon.types) === 0
  );
}

function findResistingPlayer(
  candidates: PokemonInstance[],
  player: PokemonInstance,
  lastPlayerMoveId: string | null
): PokemonInstance[] {
  const lastMove = lastPlayerMoveId ? PokemonFactory.getMoveData(lastPlayerMoveId) : null;
  const checkTypes = lastMove && lastMove.power > 0 ? [lastMove.type] : player.types;
  return candidates.filter((mon) =>
    checkTypes.every((t) => EffectivenessHelper.calculateMultiplier(t, mon.types) <= 1)
  );
}

function findWithAtLeastQuarterHp(candidates: PokemonInstance[]): PokemonInstance[] {
  return candidates.filter((mon) => mon.currentHp * 4 >= mon.stats.hp);
}

function findWithSuperEffectiveMove(
  candidates: PokemonInstance[],
  player: PokemonInstance
): { target: PokemonInstance | null; level: 0 | 1 | 2 } {
  const neutralCandidates: PokemonInstance[] = [];
  for (const mon of candidates) {
    let hasNeutral = false;
    for (const slot of mon.moves) {
      const data = PokemonFactory.getMoveData(slot.moveId);
      if (data.power <= 0) continue;
      const mult = EffectivenessHelper.calculateMultiplier(data.type, player.types);
      if (mult > 1) return { target: mon, level: 2 };
      if (mult >= 1) hasNeutral = true;
    }
    if (hasNeutral) neutralCandidates.push(mon);
  }
  if (neutralCandidates.length > 0) {
    return { target: neutralCandidates[0], level: 1 };
  }
  return { target: null, level: 0 };
}

function checkAbleToSwitch(params: EvaluateEnemySwitchParams): { target: PokemonInstance; tier: 0x10 | 0x20 | 0x30 } | null {
  const alive = getAliveBench(params.enemy, params.enemyParty);
  if (alive.length === 0) return null;

  // Perish count == 1: urgent switch (tier 0x30)
  if ((params.enemyVolatiles?.perishCount ?? 0) === 1) {
    const healthy = findWithAtLeastQuarterHp(alive);
    const resistant = findResistingPlayer(healthy, params.player, params.lastPlayerMoveId);
    const se = findWithSuperEffectiveMove(resistant, params.player);
    return {
      target: se.level === 2 && se.target ? se.target : alive[0],
      tier: 0x30,
    };
  }

  const matchupScore = checkPlayerMoveTypeMatchups(params.enemy, params.player, params.playerUsedMoves);
  if (matchupScore >= 11) return null;

  // Prefer bench Pokémon immune to player's last damaging move
  const immune = findImmuneToLastMove(alive, params.lastPlayerMoveId);
  if (immune.length > 0) {
    const se = findWithSuperEffectiveMove(immune, params.player);
    if (se.target) {
      if (se.level === 2) {
        return {
          target: se.target,
          tier: matchupScore >= BASE_AI_SWITCH_SCORE ? 0x10 : 0x20,
        };
      }
      if (matchupScore < BASE_AI_SWITCH_SCORE) {
        return { target: se.target, tier: 0x10 };
      }
    }
  }

  if (matchupScore >= BASE_AI_SWITCH_SCORE) return null;

  const healthy = findWithAtLeastQuarterHp(alive);
  const resistant = findResistingPlayer(healthy, params.player, params.lastPlayerMoveId);
  const se = findWithSuperEffectiveMove(resistant, params.player);
  if (se.level === 2 && se.target) {
    return { target: se.target, tier: 0x10 };
  }

  return null;
}

/**
 * Computes whether a trainer AI decides to switch out and which Pokémon to send in.
 * Matches SwitchOften / SwitchRarely / SwitchSometimes in engine/battle/ai/items.asm.
 */
export function evaluateEnemySwitch(params: EvaluateEnemySwitchParams): SwitchCandidateResult {
  const { enemy, itemSwitchFlags, rng } = params;
  if (enemy.isTrapped) return { shouldSwitch: false };

  const hasSwitchBehavior =
    (itemSwitchFlags & (SWITCH_OFTEN | SWITCH_RARELY | SWITCH_SOMETIMES)) !== 0;
  if (!hasSwitchBehavior) return { shouldSwitch: false };

  const candidate = checkAbleToSwitch(params);
  if (!candidate) return { shouldSwitch: false };

  const roll = rng();
  let doSwitch = false;
  if (itemSwitchFlags & SWITCH_OFTEN) {
    if (candidate.tier === 0x10) doSwitch = roll < 0.504;
    else if (candidate.tier === 0x20) doSwitch = roll < 0.785;
    else doSwitch = roll >= 0.039;
  } else if (itemSwitchFlags & SWITCH_RARELY) {
    if (candidate.tier === 0x10) doSwitch = roll < 0.078;
    else if (candidate.tier === 0x20) doSwitch = roll < 0.117;
    else doSwitch = roll >= 0.785;
  } else if (itemSwitchFlags & SWITCH_SOMETIMES) {
    if (candidate.tier === 0x10) doSwitch = roll < 0.195;
    else if (candidate.tier === 0x20) doSwitch = roll < 0.504;
    else doSwitch = roll < 0.195; // Matches items.asm:154
  }

  if (!doSwitch) return { shouldSwitch: false };
  return { shouldSwitch: true, target: candidate.target, tier: candidate.tier };
}
