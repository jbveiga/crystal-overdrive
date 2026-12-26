/**
 * @fileoverview Coordinates trainer AI move scoring, switching, and item usage for BattleStateMachine.
 * @module battle/ai/enemyAiTurn
 * @layer battle
 * @sections L1-10: Micro-Header | L11-110: State View & Options Helpers | L111-260: Move Choice & Switch/Item Dispatch
 *
 * Pure TypeScript logic with zero DOM/PixiJS imports.
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import { DamageCalculator } from '../DamageCalculator';
import { PokemonFactory } from '../PokemonFactory';
import type { BattleEvent, StadiumWeather } from '../state/BattleTypes';
import type { BattleSidesState } from '../state/FieldAndSupportMoves';
import { applySpikesOnSwitch } from '../state/ResidualAndHazardMoves';
import {
  getVolatile,
  resetVolatile,
  type VolatileState,
} from '../state/VolatileStatus';
import { tryEnemyItem } from './aiItems';
import { scoreAndChooseEnemyMove } from './aiMoveScoring';
import { evaluateEnemySwitch } from './aiSwitching';
import {
  getTrainerClassAttributes,
  NO_AI,
  resolveTrainerClass,
  type TrainerClassId,
} from './trainerClassAttributes';

export interface TrainerAIOptions {
  trainerClass?: string;
  trainerName?: string;
  trainerId?: string;
  isGymLeader?: boolean;
  inBattleTower?: boolean;
  items?: [string | null, string | null];
}

export interface TrainerAIStateTarget {
  trainerClass?: TrainerClassId;
  trainerName: string;
  trainerItems: [string | null, string | null];
  inBattleTower: boolean;
}

export function applyTrainerAIOptions(target: TrainerAIStateTarget, opts: TrainerAIOptions): void {
  target.inBattleTower = Boolean(opts.inBattleTower);
  if (opts.trainerName) target.trainerName = opts.trainerName;
  const resolved = resolveTrainerClass(opts);
  if (resolved) {
    target.trainerClass = resolved;
    const attrs = getTrainerClassAttributes(resolved);
    target.trainerItems = opts.items
      ? [opts.items[0], opts.items[1]]
      : target.inBattleTower
      ? [null, null]
      : [attrs.items[0], attrs.items[1]];
  } else if (opts.items) {
    target.trainerItems = [opts.items[0], opts.items[1]];
  }
}

export function createEnemyAiView(state: {
  playerPokemon: PokemonInstance;
  enemyPokemon: PokemonInstance;
  enemyParty?: PokemonInstance[];
  trainerClass?: TrainerClassId;
  trainerName: string;
  trainerItems: [string | null, string | null];
  inBattleTower: boolean;
  enemyTurnsTaken: number;
  playerTurnsTaken: number;
  lastPlayerMoveId: string | null;
  playerUsedMoves: Set<string>;
  volatiles: Map<string, VolatileState>;
  sides: BattleSidesState;
  weatherState: { weather: StadiumWeather };
  rng: () => number;
  getEffectiveSpeed: (pkmn: PokemonInstance) => number;
  getWeatherDamageMultiplier: (moveType: MoveData['type'], moveId?: string) => number;
}): EnemyAiStateView {
  return {
    playerPokemon: state.playerPokemon,
    enemyPokemon: state.enemyPokemon,
    enemyParty: state.enemyParty,
    trainerClass: state.trainerClass,
    trainerName: state.trainerName,
    trainerItems: state.trainerItems,
    inBattleTower: state.inBattleTower,
    enemyTurnsTaken: state.enemyTurnsTaken,
    playerTurnsTaken: state.playerTurnsTaken,
    lastPlayerMoveId: state.lastPlayerMoveId,
    playerUsedMoves: state.playerUsedMoves,
    volatiles: state.volatiles,
    sides: state.sides,
    weather: state.weatherState.weather,
    rng: state.rng,
    getEffectiveSpeed: (p) => state.getEffectiveSpeed(p),
    getWeatherDamageMultiplier: (t, id) => state.getWeatherDamageMultiplier(t, id),
  };
}

export interface EnemyAiStateView {
  playerPokemon: PokemonInstance;
  enemyPokemon: PokemonInstance;
  enemyParty?: PokemonInstance[];
  /** Who may be switched in, when narrower than the whole team (Double Battles). */
  switchParty?: PokemonInstance[];
  trainerClass?: TrainerClassId;
  trainerName: string;
  trainerItems: [string | null, string | null];
  inBattleTower: boolean;
  enemyTurnsTaken: number;
  playerTurnsTaken: number;
  lastPlayerMoveId: string | null;
  playerUsedMoves: Set<string>;
  volatiles: Map<string, VolatileState>;
  sides: BattleSidesState;
  weather: StadiumWeather;
  rng: () => number;
  getEffectiveSpeed: (pkmn: PokemonInstance) => number;
  getWeatherDamageMultiplier: (moveType: MoveData['type'], moveId?: string) => number;
}

function resolveEffectiveClass(state: EnemyAiStateView): TrainerClassId | null {
  if (state.inBattleTower) return 'FALKNER';
  return state.trainerClass ?? null;
}

export function chooseEnemyMoveId(state: EnemyAiStateView): string {
  const moves = state.enemyPokemon.moves;
  if (moves.length === 0) return 'struggle';

  const isTrainer = Boolean(state.enemyParty);
  const classId = resolveEffectiveClass(state);
  const aiFlags = isTrainer && classId ? getTrainerClassAttributes(classId).aiFlags : NO_AI;

  const enemyMoves = moves.map((slot) => PokemonFactory.getMoveData(slot.moveId));
  const result = scoreAndChooseEnemyMove(
    {
      enemy: state.enemyPokemon,
      player: state.playerPokemon,
      enemyParty: state.enemyParty,
      enemyMoves,
      enemyVolatiles: state.volatiles.get(state.enemyPokemon.uid),
      playerVolatiles: state.volatiles.get(state.playerPokemon.uid),
      sides: state.sides,
      weather: state.weather,
      enemyTurnsTaken: state.enemyTurnsTaken,
      playerTurnsTaken: state.playerTurnsTaken,
      lastPlayerMoveId: state.lastPlayerMoveId,
      playerUsedMoves: state.playerUsedMoves,
      getEffectiveSpeed: state.getEffectiveSpeed,
      estimateDamage: (move) => {
        if (move.power <= 0) return 0;
        const calc = DamageCalculator.calculate(
          state.enemyPokemon,
          state.playerPokemon,
          move,
          {
            rng: () => 0.5,
            reflectActive: state.sides.player.reflectTurns > 0,
            lightScreenActive: state.sides.player.lightScreenTurns > 0,
            defenderIdentified: Boolean(state.volatiles.get(state.playerPokemon.uid)?.identified),
          }
        );
        return Math.floor(calc.damage * state.getWeatherDamageMultiplier(move.type, move.id));
      },
      rng: state.rng,
    },
    aiFlags
  );
  return result.chosenMoveId;
}

export interface EnemyPreActionResult {
  actionTaken: 'NONE' | 'SWITCH' | 'ITEM';
  switchedOutPokemon?: PokemonInstance;
  switchedInPokemon?: PokemonInstance;
  itemId?: string;
}

/**
 * Runs AI_SwitchOrTryItem before enemy move selection (engine/battle/ai/items.asm).
 */
export function tryEnemySwitchOrItem(
  state: EnemyAiStateView,
  events: BattleEvent[],
  onSwapEnemy: (incoming: PokemonInstance) => void
): EnemyPreActionResult {
  if (!state.enemyParty) return { actionTaken: 'NONE' };
  const classId = resolveEffectiveClass(state);
  if (!classId) return { actionTaken: 'NONE' };

  const attrs = getTrainerClassAttributes(classId);
  const enemyVolatiles = state.volatiles.get(state.enemyPokemon.uid);

  // CheckEnemyLockedIn (engine/battle/ai/items.asm:12 & core.asm:5945):
  // Never switch or use an item while recharging, charging, rampaging, rolling out, or using Bide.
  if (
    enemyVolatiles &&
    (enemyVolatiles.mustRecharge ||
      enemyVolatiles.chargingMoveId ||
      enemyVolatiles.rampageMoveId ||
      enemyVolatiles.rolloutMoveId ||
      enemyVolatiles.bideTurns > 0)
  ) {
    return { actionTaken: 'NONE' };
  }

  // 1. Check Switch (AI_SwitchOrTryItem -> SwitchOften / SwitchRarely / SwitchSometimes)
  const switchDecision = evaluateEnemySwitch({
    enemy: state.enemyPokemon,
    player: state.playerPokemon,
    enemyParty: state.switchParty ?? state.enemyParty,
    itemSwitchFlags: attrs.itemSwitchFlags,
    enemyVolatiles,
    playerUsedMoves: state.playerUsedMoves,
    lastPlayerMoveId: state.lastPlayerMoveId,
    rng: state.rng,
  });

  if (switchDecision.shouldSwitch && switchDecision.target) {
    const outgoing = state.enemyPokemon;
    const incoming = switchDecision.target;
    resetVolatile(state.volatiles, outgoing.uid);
    outgoing.statStages = PokemonFactory.createDefaultStatStages();
    outgoing.isTrapped = false;
    incoming.statStages = PokemonFactory.createDefaultStatStages();
    incoming.isTrapped = false;
    onSwapEnemy(incoming);
    events.push({
      type: 'MESSAGE',
      text: `${state.trainerName} withdrew ${outgoing.nickname}!`,
    });
    events.push({ type: 'SWITCH', newPokemon: incoming });
    events.push({
      type: 'MESSAGE',
      text: `${state.trainerName} sent out ${incoming.nickname}!`,
    });
    applySpikesOnSwitch(incoming, state.sides.enemy, events);
    return {
      actionTaken: 'SWITCH',
      switchedOutPokemon: outgoing,
      switchedInPokemon: incoming,
    };
  }

  // 2. Fall through to AI_TryItem
  const itemResult = tryEnemyItem({
    enemy: state.enemyPokemon,
    enemyParty: state.enemyParty,
    trainerItems: state.trainerItems,
    itemSwitchFlags: attrs.itemSwitchFlags,
    inBattleTower: state.inBattleTower,
    enemyTurnsTaken: state.enemyTurnsTaken,
    enemyVolatiles,
    getOrCreateEnemyVolatiles: () => getVolatile(state.volatiles, state.enemyPokemon.uid),
    trainerName: state.trainerName,
    events,
    rng: state.rng,
  });

  if (itemResult.used) {
    return { actionTaken: 'ITEM', itemId: itemResult.itemId };
  }

  return { actionTaken: 'NONE' };
}
