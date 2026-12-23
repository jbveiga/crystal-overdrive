/**
 * @fileoverview Context-specific AI_Smart move scoring layer matching engine/battle/ai/scoring.asm.
 * @module battle/ai/aiSmartScoring
 * @layer battle
 * @sections L1-10: Micro-Header | L11-190: Status & Healing Effects | L191-360: Combat & Utility Effects
 *
 * Pure TypeScript logic with zero DOM/PixiJS imports.
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import { EffectivenessHelper } from '../EffectivenessHelper';
import type { BattleSidesState } from '../state/FieldAndSupportMoves';
import type { VolatileState } from '../state/VolatileStatus';
import type { StadiumWeather } from '../state/BattleTypes';
import {
  ENCORE_MOVES,
  RAIN_DANCE_MOVES,
  SUNNY_DAY_MOVES,
  USEFUL_MOVES,
  getMoveAiEffect,
} from './aiDataTables';

export interface AiScoringContext {
  enemy: PokemonInstance;
  player: PokemonInstance;
  enemyParty?: PokemonInstance[];
  enemyMoves: MoveData[];
  enemyVolatiles?: VolatileState;
  playerVolatiles?: VolatileState;
  sides: BattleSidesState;
  weather: StadiumWeather;
  enemyTurnsTaken: number;
  playerTurnsTaken: number;
  lastPlayerMoveId: string | null;
  playerUsedMoves: Set<string>;
  getEffectiveSpeed: (pkmn: PokemonInstance) => number;
  estimateDamage: (move: MoveData) => number;
  rng: () => number;
}

const ai50 = (rng: () => number): boolean => rng() < 0.5;
const ai80 = (rng: () => number): boolean => rng() < 0.8;
const ai20 = (rng: () => number): boolean => rng() < 0.2;

function hasEffect(ctx: AiScoringContext, effect: string): boolean {
  return ctx.enemyMoves.some((m) => getMoveAiEffect(m.id) === effect);
}

function getEffectiveness(move: MoveData, defender: PokemonInstance): number {
  return EffectivenessHelper.calculateMultiplier(move.type, defender.types);
}

function enemyFaster(ctx: AiScoringContext): boolean {
  return ctx.getEffectiveSpeed(ctx.enemy) > ctx.getEffectiveSpeed(ctx.player);
}

function playerHpRatio(ctx: AiScoringContext): number {
  return ctx.player.stats.hp > 0 ? ctx.player.currentHp / ctx.player.stats.hp : 0;
}

function enemyHpRatio(ctx: AiScoringContext): number {
  return ctx.enemy.stats.hp > 0 ? ctx.enemy.currentHp / ctx.enemy.stats.hp : 0;
}

/**
 * Applies AI_Smart adjustments to `scores[i]` for a single move (engine/battle/ai/scoring.asm:261).
 */
export function applyAiSmartForMove(
  ctx: AiScoringContext,
  move: MoveData,
  scores: number[],
  index: number
): void {
  const effect = getMoveAiEffect(move.id);
  const { enemy, player, rng } = ctx;
  const eRatio = enemyHpRatio(ctx);
  const pRatio = playerHpRatio(ctx);
  const eff = getEffectiveness(move, player);

  switch (effect) {
    case 'EFFECT_SLEEP':
      if (hasEffect(ctx, 'EFFECT_DREAM_EATER') || hasEffect(ctx, 'EFFECT_NIGHTMARE')) {
        if (ai50(rng)) scores[index] -= 2;
      }
      break;

    case 'EFFECT_LEECH_HIT':
      if (eff < 1) {
        if (rng() >= 0.4) scores[index] += 1;
      } else if (eff > 1 && enemy.currentHp < enemy.stats.hp) {
        if (ai80(rng)) scores[index] -= 1;
      }
      break;

    case 'EFFECT_SELFDESTRUCT':
      if (ctx.enemyParty && ctx.enemyParty.filter((p) => p.currentHp > 0).length <= 1) {
        if (ctx.player.currentHp > 0 && ai50(rng)) scores[index] += 4;
      }
      if (eRatio > 0.5) {
        scores[index] += 4;
      } else if (eRatio >= 0.25 && ai80(rng)) {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_DREAM_EATER':
      if (ai80(rng)) scores[index] -= 2;
      break;

    case 'EFFECT_MIRROR_MOVE':
      if (ctx.lastPlayerMoveId && USEFUL_MOVES.has(ctx.lastPlayerMoveId)) {
        if (ai50(rng)) scores[index] -= 1;
      } else {
        if (enemyFaster(ctx) && ai80(rng)) scores[index] += 2;
      }
      break;

    case 'EFFECT_EVASION_UP':
      if (eRatio >= 0.5 && (enemy.statStages?.eva ?? 0) < 2 && ai50(rng)) {
        scores[index] -= 1;
      } else if (eRatio < 0.25) {
        scores[index] += 2;
      }
      break;

    case 'EFFECT_ACCURACY_DOWN':
      if (eRatio < 0.25 || pRatio < 0.25) {
        scores[index] += 2;
      } else if ((player.statStages?.acc ?? 0) <= -3) {
        if (ai80(rng)) scores[index] += 1;
      }
      break;

    case 'EFFECT_ALWAYS_HIT':
      if ((player.statStages?.eva ?? 0) >= 2 || (enemy.statStages?.acc ?? 0) <= -2) {
        if (ai80(rng)) scores[index] -= 1;
      }
      break;

    case 'EFFECT_RESET_STATS': {
      const enemyBad = Object.values(enemy.statStages ?? {}).some((v) => (v ?? 0) <= -2);
      const playerGood = Object.values(player.statStages ?? {}).some((v) => (v ?? 0) >= 2);
      if (enemyBad || playerGood) {
        if (ai80(rng)) scores[index] -= 1;
      } else {
        scores[index] += 2;
      }
      break;
    }

    case 'EFFECT_FORCE_SWITCH':
      if (ctx.sides.player.spikes && ai50(rng)) {
        scores[index] -= 1;
      }
      break;

    case 'EFFECT_HEAL':
    case 'EFFECT_MORNING_SUN':
    case 'EFFECT_SYNTHESIS':
    case 'EFFECT_MOONLIGHT':
      if (eRatio < 0.25) {
        if (ai80(rng)) scores[index] -= 2;
      } else if (eRatio >= 0.5) {
        if (ai80(rng)) scores[index] += 1;
      }
      break;

    case 'EFFECT_TOXIC':
    case 'EFFECT_LEECH_SEED':
      if (pRatio < 0.5 && ai80(rng)) scores[index] += 1;
      break;

    case 'EFFECT_LIGHT_SCREEN':
    case 'EFFECT_REFLECT':
      if (ai20(rng)) scores[index] -= 1;
      break;

    case 'EFFECT_OHKO':
      if (player.level > enemy.level || pRatio < 0.5) {
        scores[index] += 10;
      }
      break;

    case 'EFFECT_SUPER_FANG':
      if (pRatio < 0.25) scores[index] += 1;
      break;

    case 'EFFECT_CONFUSE':
    case 'EFFECT_SWAGGER':
      if (pRatio < 0.5 && ai80(rng)) scores[index] += 1;
      break;

    case 'EFFECT_PARALYZE':
      if (!enemyFaster(ctx) && ai80(rng)) {
        scores[index] -= 1;
      } else if (eRatio < 0.25) {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_SPEED_DOWN_HIT':
      if (!enemyFaster(ctx) && ai50(rng)) scores[index] -= 1;
      break;

    case 'EFFECT_SUBSTITUTE':
      if (eRatio < 0.5) scores[index] += 1;
      break;

    case 'EFFECT_HYPER_BEAM':
      if (eRatio < 0.25 && ai50(rng)) {
        scores[index] -= 1;
      } else if (eRatio >= 0.5 && ai80(rng)) {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_DISABLE':
      if (enemyFaster(ctx) && ctx.lastPlayerMoveId && USEFUL_MOVES.has(ctx.lastPlayerMoveId)) {
        if (ai50(rng)) scores[index] -= 1;
      } else if (ai80(rng)) {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_ENCORE':
      if (enemyFaster(ctx) && ctx.lastPlayerMoveId && ENCORE_MOVES.has(ctx.lastPlayerMoveId)) {
        if (ai50(rng)) scores[index] -= 2;
      } else {
        scores[index] += 2;
      }
      break;

    case 'EFFECT_PAIN_SPLIT':
      if (enemy.currentHp < player.currentHp * 0.7 && ai80(rng)) {
        scores[index] -= 1;
      } else {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_SNORE':
    case 'EFFECT_SLEEP_TALK':
      if (enemy.status === 'SLP') {
        scores[index] -= 1;
      } else {
        scores[index] += 5;
      }
      break;

    case 'EFFECT_PROTECT':
      if ((ctx.enemyVolatiles?.protectCount ?? 0) > 0) {
        scores[index] += 2;
      } else if (player.status === 'BRN' || player.status === 'PSN' || player.status === 'TOX') {
        if (ai50(rng)) scores[index] -= 1;
      } else if (ai80(rng)) {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_ENDURE':
      if ((ctx.enemyVolatiles?.protectCount ?? 0) > 0) {
        scores[index] += 1;
      } else if (eRatio < 0.25 && hasEffect(ctx, 'EFFECT_REVERSAL')) {
        if (ai80(rng)) scores[index] -= 2;
      }
      break;

    case 'EFFECT_PRIORITY_HIT':
      if (!enemyFaster(ctx) && ctx.estimateDamage(move) >= player.currentHp) {
        scores[index] -= 1;
      }
      break;

    case 'EFFECT_DESTINY_BOND':
      if (eRatio < 0.25 && ai80(rng)) scores[index] -= 1;
      break;

    case 'EFFECT_REVERSAL':
      if (eRatio < 0.25) {
        scores[index] -= 1;
      } else if (eRatio >= 0.5) {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_BELLY_DRUM':
      if (eRatio < 0.5) scores[index] += 5;
      break;

    case 'EFFECT_RAIN_DANCE':
      if (ctx.enemyMoves.some((m) => RAIN_DANCE_MOVES.has(m.id)) && ai50(rng)) {
        scores[index] -= 1;
      }
      break;

    case 'EFFECT_SUNNY_DAY':
      if (ctx.enemyMoves.some((m) => SUNNY_DAY_MOVES.has(m.id)) && ai50(rng)) {
        scores[index] -= 1;
      }
      break;

    case 'EFFECT_THUNDER':
      if (ctx.weather === 'RAIN') scores[index] -= 1;
      break;

    case 'EFFECT_SOLARBEAM':
      if (ctx.weather === 'SUN') scores[index] -= 1;
      break;

    case 'EFFECT_FLY':
    case 'EFFECT_RAZOR_WIND':
    case 'EFFECT_SKULL_BASH':
      if (eRatio < 0.25 && ai50(rng)) scores[index] += 1;
      break;

    case 'EFFECT_BATON_PASS':
      if (Object.values(enemy.statStages ?? {}).some((v) => (v ?? 0) >= 2)) {
        if (ai50(rng)) scores[index] -= 1;
      } else {
        scores[index] += 1;
      }
      break;

    case 'EFFECT_PURSUIT':
      if (pRatio < 0.25 && ai80(rng)) scores[index] -= 1;
      break;

    case 'EFFECT_THIEF':
      if (!enemy.heldItem && player.heldItem && ai50(rng)) scores[index] -= 1;
      else scores[index] += 1;
      break;

    case 'EFFECT_HEAL_BELL':
      if (enemy.status && enemy.status !== 'NONE') {
        if (ai50(rng)) scores[index] -= 1;
      } else {
        scores[index] += 2;
      }
      break;

    case 'EFFECT_FUTURE_SIGHT':
      if (pRatio < 0.25) scores[index] += 1;
      break;

    case 'EFFECT_ATTRACT':
      if (ctx.playerVolatiles?.infatuated) scores[index] += 5;
      break;

    case 'EFFECT_FORESIGHT':
      if (player.types.includes('Ghost') && !ctx.playerVolatiles?.identified) {
        if (ai80(rng)) scores[index] -= 2;
      }
      break;

    default:
      break;
  }
}
