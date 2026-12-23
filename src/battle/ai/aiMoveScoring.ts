/**
 * @fileoverview Original Pokémon Crystal move scoring AI pipeline (engine/battle/ai/move.asm, scoring.asm, redundant.asm).
 * @module battle/ai/aiMoveScoring
 * @layer battle
 * @sections L1-10: Micro-Header | L11-180: Layer Scorers (Basic/Setup/Types/etc.) | L181-345: Pipeline & Tie-Break
 *
 * Pure TypeScript logic with zero DOM/PixiJS imports.
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import { EffectivenessHelper } from '../EffectivenessHelper';
import {
  CONSTANT_DAMAGE_EFFECTS,
  RECKLESS_EFFECTS,
  RESIDUAL_MOVES,
  RISKY_EFFECTS,
  STALL_MOVES,
  STAT_DOWN_EFFECTS,
  STAT_UP_EFFECTS,
  STATUS_ONLY_EFFECTS,
  getMoveAiEffect,
} from './aiDataTables';
import { applyAiSmartForMove, type AiScoringContext } from './aiSmartScoring';
import {
  AI_AGGRESSIVE,
  AI_BASIC,
  AI_CAUTIOUS,
  AI_OFFENSIVE,
  AI_OPPORTUNIST,
  AI_RISKY,
  AI_SETUP,
  AI_SMART,
  AI_STATUS,
  AI_TYPES,
} from './trainerClassAttributes';

const BASE_SCORE = 20;
const UNUSABLE_SCORE = 80;
const DISCOURAGE_PENALTY = 10;

function hasStatus(pkmn: PokemonInstance): boolean {
  return Boolean(pkmn.status && pkmn.status !== 'NONE');
}

/**
 * Checks if a move effect is redundant in the current battle state (engine/battle/ai/redundant.asm).
 */
export function isMoveRedundant(ctx: AiScoringContext, move: MoveData): boolean {
  const effect = getMoveAiEffect(move.id);
  const { enemy, player, enemyVolatiles, playerVolatiles, sides, weather } = ctx;

  switch (effect) {
    case 'EFFECT_LIGHT_SCREEN':
      return sides.enemy.lightScreenTurns > 0;
    case 'EFFECT_REFLECT':
      return sides.enemy.reflectTurns > 0;
    case 'EFFECT_SAFEGUARD':
      return sides.enemy.safeguardTurns > 0;
    case 'EFFECT_MIST':
      return Boolean(enemyVolatiles?.mist);
    case 'EFFECT_FOCUS_ENERGY':
      return Boolean(enemyVolatiles?.focusEnergy);
    case 'EFFECT_CONFUSE':
      return (playerVolatiles?.confusionTurns ?? 0) > 0 || sides.player.safeguardTurns > 0;
    case 'EFFECT_SWAGGER':
      return (playerVolatiles?.confusionTurns ?? 0) > 0;
    case 'EFFECT_TRANSFORM':
      return Boolean(enemyVolatiles?.transformed);
    case 'EFFECT_SUBSTITUTE':
      return (enemyVolatiles?.substituteHp ?? 0) > 0;
    case 'EFFECT_LEECH_SEED':
      return Boolean(playerVolatiles?.leechSeed);
    case 'EFFECT_DISABLE':
      return Boolean(playerVolatiles?.disabledMoveId && (playerVolatiles.disableTurns ?? 0) > 0);
    case 'EFFECT_ENCORE':
      return Boolean(playerVolatiles?.encoreMoveId && (playerVolatiles.encoreTurns ?? 0) > 0);
    case 'EFFECT_SNORE':
    case 'EFFECT_SLEEP_TALK':
      return enemy.status !== 'SLP';
    case 'EFFECT_MEAN_LOOK':
      return Boolean(player.isTrapped);
    case 'EFFECT_NIGHTMARE':
      // Matches pokecrystal bug note: only discouraged if player has no status or already has Nightmare
      return !hasStatus(player) || Boolean(playerVolatiles?.nightmare);
    case 'EFFECT_SPIKES':
      return Boolean(sides.player.spikes);
    case 'EFFECT_FORESIGHT':
      return Boolean(playerVolatiles?.identified);
    case 'EFFECT_PERISH_SONG':
      return (playerVolatiles?.perishCount ?? 0) > 0;
    case 'EFFECT_SANDSTORM':
      return weather === 'SANDSTORM';
    case 'EFFECT_RAIN_DANCE':
      return weather === 'RAIN';
    case 'EFFECT_SUNNY_DAY':
      return weather === 'SUN';
    case 'EFFECT_ATTRACT':
      return Boolean(playerVolatiles?.infatuated) ||
        !enemy.gender || !player.gender || enemy.gender === 'N' || player.gender === 'N' ||
        enemy.gender === player.gender;
    case 'EFFECT_DREAM_EATER':
      return player.status !== 'SLP';
    case 'EFFECT_HEAL':
    case 'EFFECT_MORNING_SUN':
    case 'EFFECT_SYNTHESIS':
    case 'EFFECT_MOONLIGHT':
      return enemy.currentHp >= enemy.stats.hp;
    case 'EFFECT_TELEPORT':
      return true;
    default:
      return false;
  }
}

function applyAiBasic(ctx: AiScoringContext, scores: number[]): void {
  const playerHasStatus = hasStatus(ctx.player);
  const playerSafeguarded = ctx.sides.player.safeguardTurns > 0;
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    const move = ctx.enemyMoves[i];
    if (isMoveRedundant(ctx, move)) {
      scores[i] += DISCOURAGE_PENALTY;
      continue;
    }
    const effect = getMoveAiEffect(move.id);
    if (STATUS_ONLY_EFFECTS.has(effect) && (playerHasStatus || playerSafeguarded)) {
      scores[i] += DISCOURAGE_PENALTY;
    }
  }
}

function applyAiSetup(ctx: AiScoringContext, scores: number[]): void {
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    const effect = getMoveAiEffect(ctx.enemyMoves[i].id);
    if (STAT_UP_EFFECTS.has(effect)) {
      if (ctx.enemyTurnsTaken === 0) {
        if (ctx.rng() < 0.5) scores[i] -= 2;
      } else {
        if (ctx.rng() >= 0.12) scores[i] += 2;
      }
    } else if (STAT_DOWN_EFFECTS.has(effect)) {
      if (ctx.playerTurnsTaken === 0) {
        if (ctx.rng() < 0.5) scores[i] -= 2;
      } else {
        if (ctx.rng() >= 0.12) scores[i] += 2;
      }
    }
  }
}

function applyAiTypes(ctx: AiScoringContext, scores: number[]): void {
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    const move = ctx.enemyMoves[i];
    const mult = EffectivenessHelper.calculateMultiplier(move.type, ctx.player.types);
    if (mult === 0) {
      scores[i] += DISCOURAGE_PENALTY;
    } else if (mult > 1 && move.power > 0) {
      scores[i] -= 1;
    } else if (mult < 1) {
      const hasOtherTypeDamaging = ctx.enemyMoves.some(
        (other) => other.power > 0 && other.type !== move.type
      );
      if (hasOtherTypeDamaging) {
        scores[i] += 1;
      }
    }
  }
}

function applyAiOffensive(ctx: AiScoringContext, scores: number[]): void {
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    if (ctx.enemyMoves[i].power === 0) {
      scores[i] += 2;
    }
  }
}

function applyAiSmart(ctx: AiScoringContext, scores: number[]): void {
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    applyAiSmartForMove(ctx, ctx.enemyMoves[i], scores, i);
  }
}

function applyAiOpportunist(ctx: AiScoringContext, scores: number[]): void {
  if (ctx.enemy.stats.hp <= 0) return;
  const ratio = ctx.enemy.currentHp / ctx.enemy.stats.hp;
  if (ratio > 0.5) return;
  if (ratio >= 0.25 && ctx.rng() < 0.5) return;
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    if (STALL_MOVES.has(ctx.enemyMoves[i].id)) {
      scores[i] += 1;
    }
  }
}

function estimateAiMoveDamage(ctx: AiScoringContext, move: MoveData): number {
  const effect = getMoveAiEffect(move.id);
  if (CONSTANT_DAMAGE_EFFECTS.has(effect)) {
    if (move.id === 'superfang') return Math.max(1, Math.floor(ctx.player.currentHp / 2));
    if (move.id === 'dragonrage') return 40;
    if (move.id === 'sonicboom') return 20;
    if (move.id === 'seismictoss' || move.id === 'nightshade') return ctx.enemy.level;
    return ctx.enemy.level;
  }
  return ctx.estimateDamage(move);
}

function applyAiAggressive(ctx: AiScoringContext, scores: number[]): void {
  let bestIdx = -1;
  let bestDamage = 0;
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    const move = ctx.enemyMoves[i];
    if (move.power <= 0) continue;
    const dmg = estimateAiMoveDamage(ctx, move);
    if (dmg >= bestDamage && dmg > 0) {
      bestDamage = dmg;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return;
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    if (i === bestIdx) continue;
    const move = ctx.enemyMoves[i];
    if (move.power < 2) continue;
    if (RECKLESS_EFFECTS.has(getMoveAiEffect(move.id))) continue;
    scores[i] += 1;
  }
}

function applyAiCautious(ctx: AiScoringContext, scores: number[]): void {
  if (ctx.enemyTurnsTaken === 0) return;
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    if (RESIDUAL_MOVES.has(ctx.enemyMoves[i].id) && ctx.rng() < 0.9) {
      scores[i] += 1;
    }
  }
}

function applyAiStatus(ctx: AiScoringContext, scores: number[]): void {
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    const move = ctx.enemyMoves[i];
    const effect = getMoveAiEffect(move.id);
    if (effect === 'EFFECT_TOXIC' || effect === 'EFFECT_POISON') {
      if (ctx.player.types.includes('Poison')) {
        scores[i] += DISCOURAGE_PENALTY;
        continue;
      }
      if (EffectivenessHelper.calculateMultiplier(move.type, ctx.player.types) === 0) {
        scores[i] += DISCOURAGE_PENALTY;
      }
    } else if (effect === 'EFFECT_SLEEP' || effect === 'EFFECT_PARALYZE' || move.power > 0) {
      if (EffectivenessHelper.calculateMultiplier(move.type, ctx.player.types) === 0) {
        scores[i] += DISCOURAGE_PENALTY;
      }
    }
  }
}

function applyAiRisky(ctx: AiScoringContext, scores: number[]): void {
  for (let i = 0; i < ctx.enemyMoves.length; i++) {
    const move = ctx.enemyMoves[i];
    if (move.power <= 0) continue;
    const effect = getMoveAiEffect(move.id);
    if (RISKY_EFFECTS.has(effect)) {
      if (ctx.enemy.currentHp >= ctx.enemy.stats.hp) continue;
      if (ctx.rng() < 0.79) continue;
    }
    const dmg = estimateAiMoveDamage(ctx, move);
    if (dmg >= ctx.player.currentHp) {
      scores[i] -= 5;
    }
  }
}

export interface MoveScoreResult {
  chosenMoveId: string;
  chosenIndex: number;
  scores: number[];
}

/**
 * Scores all moves according to `aiFlags` and selects uniformly among tied lowest scores.
 * Matches `AIChooseMove` in engine/battle/ai/move.asm.
 */
export function scoreAndChooseEnemyMove(
  ctx: AiScoringContext,
  aiFlags: number
): MoveScoreResult {
  const moves = ctx.enemy.moves;
  if (moves.length === 0) {
    return { chosenMoveId: 'struggle', chosenIndex: 0, scores: [] };
  }

  // Wild / NO_AI: pick uniformly at random among usable moves
  if (aiFlags === 0) {
    const usableIndices: number[] = [];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const disabled = ctx.enemyVolatiles?.disabledMoveId === m.moveId && (ctx.enemyVolatiles.disableTurns ?? 0) > 0;
      if (!disabled && m.currentPp > 0) usableIndices.push(i);
    }
    const pool = usableIndices.length > 0 ? usableIndices : moves.map((_, i) => i);
    const pick = pool[Math.floor(ctx.rng() * pool.length) % pool.length];
    return {
      chosenMoveId: moves[pick].moveId,
      chosenIndex: pick,
      scores: moves.map(() => BASE_SCORE),
    };
  }

  const scores = moves.map((m) => {
    const disabled = ctx.enemyVolatiles?.disabledMoveId === m.moveId && (ctx.enemyVolatiles.disableTurns ?? 0) > 0;
    if (disabled || m.currentPp <= 0) return UNUSABLE_SCORE;
    return BASE_SCORE;
  });

  if (aiFlags & AI_BASIC) applyAiBasic(ctx, scores);
  if (aiFlags & AI_SETUP) applyAiSetup(ctx, scores);
  if (aiFlags & AI_TYPES) applyAiTypes(ctx, scores);
  if (aiFlags & AI_OFFENSIVE) applyAiOffensive(ctx, scores);
  if (aiFlags & AI_SMART) applyAiSmart(ctx, scores);
  if (aiFlags & AI_OPPORTUNIST) applyAiOpportunist(ctx, scores);
  if (aiFlags & AI_AGGRESSIVE) applyAiAggressive(ctx, scores);
  if (aiFlags & AI_CAUTIOUS) applyAiCautious(ctx, scores);
  if (aiFlags & AI_STATUS) applyAiStatus(ctx, scores);
  if (aiFlags & AI_RISKY) applyAiRisky(ctx, scores);

  // Pick uniformly among the moves sharing the minimum score (no slot bias).
  let minScore = Infinity;
  for (const s of scores) {
    if (s < minScore) minScore = s;
  }
  const bestIndices: number[] = [];
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] === minScore) bestIndices.push(i);
  }
  const pick = bestIndices[Math.floor(ctx.rng() * bestIndices.length) % bestIndices.length];
  return {
    chosenMoveId: moves[pick].moveId,
    chosenIndex: pick,
    scores,
  };
}
