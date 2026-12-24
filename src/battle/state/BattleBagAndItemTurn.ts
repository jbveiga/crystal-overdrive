/**
 * @fileoverview Pure battle turn handlers for BAG (Pokéball throw), USE_ITEM, and RUN actions.
 * @module battle/state/BattleBagAndItemTurn
 * @role Battle Bag & Item Turn Executor
 * @exports executeBagCatchRound, executeUseItemRound, executeRunRound
 * @layer battle
 * @sections L1-32: Header & Types | L33-112: Bag Catch | L113-173: Use Item | L174-243: Run Escape
 */

import type { PokemonInstance, MoveData } from '../../types/game';
import { CatchCalculator } from '../CatchCalculator';
import { PokemonFactory } from '../PokemonFactory';
import { isSpecialBattleBlockingEscape, type BattleSpecialType } from './ForceSwitchAndTeleportMoves';
import { hasSmokeBall } from './HeldItemEffects';
import { pickRandomEnemyMoveId } from './SpecialOutcomeMoves';
import type { VolatileState } from './VolatileStatus';
import type {
  BattleAction,
  BattleEvent,
  BattleTurnResult,
  StadiumRuleSet,
} from './BattleTypes';

export interface BagAndItemTurnCallbacks {
  executeMove: (
    attacker: PokemonInstance,
    defender: PokemonInstance,
    move: MoveData,
    events: BattleEvent[]
  ) => void;
  checkFaints: (events: BattleEvent[]) => BattleTurnResult | null;
  applyEndOfTurnResiduals: (events: BattleEvent[]) => void;
  /** The foe's volatile state, so a disabled move is not picked. */
  enemyVolatiles?: VolatileState;
}

export interface BagCatchRoundParams extends BagAndItemTurnCallbacks {
  turnCount: number;
  isRoamer: boolean;
  playerPokemon: PokemonInstance;
  enemyPokemon: PokemonInstance;
  playerAction: BattleAction;
  events: BattleEvent[];
  onBattleEnd: () => void;
}

export function executeBagCatchRound(params: BagCatchRoundParams): BattleTurnResult {
  const {
    turnCount,
    isRoamer,
    playerPokemon,
    enemyPokemon,
    playerAction,
    events,
    executeMove,
    checkFaints,
    applyEndOfTurnResiduals,
    onBattleEnd,
  } = params;

  const ballId = playerAction.ballId || 'poke-ball';
  events.push({ type: 'THROW_BALL', ballId });
  events.push({ type: 'MESSAGE', text: `You threw a ${ballId.replace('-', ' ').toUpperCase()}!` });

  const catchResult = CatchCalculator.attemptCatch(ballId, enemyPokemon, {
    turnNumber: turnCount,
    isRoamer,
    playerPokemon,
    ...playerAction.catchContext,
  });

  events.push({ type: 'SHAKE', shakes: catchResult.shakes, caught: catchResult.caught });

  if (catchResult.caught) {
    events.push({ type: 'CAUGHT', targetId: enemyPokemon.uid });
    events.push({ type: 'MESSAGE', text: `Gotcha! ${enemyPokemon.nickname} was caught!` });
    onBattleEnd();
    return {
      turnNumber: turnCount,
      events,
      isBattleOver: true,
      winner: 'PLAYER',
      caught: true,
    };
  }

  const shakeMessages = [
    'Oh no! The Pokémon broke free!',
    'Aww! It appeared to be caught!',
    'Aargh! Almost had it!',
    'Shoot! It was so close, too!',
  ];
  events.push({ type: 'MESSAGE', text: shakeMessages[catchResult.shakes] || shakeMessages[0] });

  // Enemy gets to attack after failed catch
  const enemyMoveId = pickRandomEnemyMoveId(enemyPokemon, params.enemyVolatiles, Math.random);
  const enemyMove = PokemonFactory.getMoveData(enemyMoveId);
  executeMove(enemyPokemon, playerPokemon, enemyMove, events);

  const faintResult = checkFaints(events);
  if (faintResult) return faintResult;

  applyEndOfTurnResiduals(events);
  const residualFaintResult = checkFaints(events);
  if (residualFaintResult) return residualFaintResult;

  return {
    turnNumber: turnCount,
    events,
    isBattleOver: false,
  };
}

export interface UseItemRoundParams extends BagAndItemTurnCallbacks {
  turnCount: number;
  stadiumRules?: StadiumRuleSet;
  playerPokemon: PokemonInstance;
  enemyPokemon: PokemonInstance;
  playerAction: BattleAction;
  events: BattleEvent[];
  applyBattleItemEffect: (
    itemId: string,
    target: PokemonInstance,
    events: BattleEvent[]
  ) => void;
}

export function executeUseItemRound(params: UseItemRoundParams): BattleTurnResult {
  const {
    turnCount,
    stadiumRules,
    playerPokemon,
    enemyPokemon,
    playerAction,
    events,
    executeMove,
    checkFaints,
    applyEndOfTurnResiduals,
    applyBattleItemEffect,
  } = params;

  if (stadiumRules?.itemClause) {
    events.push({
      type: 'MESSAGE',
      text: '🚫 Stadium Item Clause is active! Bag items are prohibited in this Cup!',
    });
    return {
      turnNumber: turnCount,
      events,
      isBattleOver: false,
    };
  }

  const target = playerAction.targetPokemon || playerPokemon;
  applyBattleItemEffect(playerAction.itemId!, target, events);

  // Enemy acts after player uses an item
  const enemyMoveId = pickRandomEnemyMoveId(enemyPokemon, params.enemyVolatiles, Math.random);
  const enemyMove = PokemonFactory.getMoveData(enemyMoveId);
  executeMove(enemyPokemon, playerPokemon, enemyMove, events);

  const faintResult = checkFaints(events);
  if (faintResult) return faintResult;

  applyEndOfTurnResiduals(events);
  const residualFaintResult = checkFaints(events);
  if (residualFaintResult) return residualFaintResult;

  return {
    turnNumber: turnCount,
    events,
    isBattleOver: false,
  };
}

export interface RunRoundParams extends BagAndItemTurnCallbacks {
  turnCount: number;
  battleType?: BattleSpecialType;
  isTrainerBattle: boolean;
  playerPokemon: PokemonInstance;
  enemyPokemon: PokemonInstance;
  playerVolatiles?: VolatileState;
  rng: () => number;
  events: BattleEvent[];
  calculateEscapeSuccess: (rng: () => number) => boolean;
  onBattleEnd: () => void;
}

/**
 * Resolves a RUN action matching engine/battle/core.asm TryToRunAwayFromBattle.
 */
export function executeRunRound(params: RunRoundParams): BattleTurnResult {
  const {
    turnCount,
    battleType,
    isTrainerBattle,
    playerPokemon,
    enemyPokemon,
    playerVolatiles,
    rng,
    events,
    calculateEscapeSuccess,
    executeMove,
    checkFaints,
    applyEndOfTurnResiduals,
    onBattleEnd,
  } = params;

  const cantEscape = (text: string): BattleTurnResult => {
    events.push({ type: 'FLEE', runnerId: playerPokemon.uid, success: false });
    events.push({ type: 'MESSAGE', text });
    return { turnNumber: turnCount, events, isBattleOver: false };
  };
  if (isSpecialBattleBlockingEscape(battleType)) return cantEscape("Can't escape!");
  if (isTrainerBattle) return cantEscape("No! There's no running from a Trainer battle!");
  if (playerPokemon.isTrapped || (playerVolatiles?.wrapTurns ?? 0) > 0) {
    return cantEscape("Can't escape!");
  }
  const usedSmokeBall = hasSmokeBall(playerPokemon);
  if (calculateEscapeSuccess(rng)) {
    events.push({ type: 'FLEE', runnerId: playerPokemon.uid, success: true });
    events.push({
      type: 'MESSAGE',
      text: usedSmokeBall
        ? `${playerPokemon.nickname} fled using a SMOKE BALL!`
        : 'Got away safely!',
    });
    onBattleEnd();
    return { turnNumber: turnCount, events, isBattleOver: true, winner: 'NONE' };
  }
  events.push({ type: 'FLEE', runnerId: playerPokemon.uid, success: false });
  events.push({ type: 'MESSAGE', text: "Can't escape!" });
  if (enemyPokemon.moves.length > 0) {
    const enemyMoveId = pickRandomEnemyMoveId(enemyPokemon, params.enemyVolatiles, rng);
    executeMove(enemyPokemon, playerPokemon, PokemonFactory.getMoveData(enemyMoveId), events);
  }
  const faintResult = checkFaints(events);
  if (faintResult) return faintResult;
  applyEndOfTurnResiduals(events);
  const residualFaintResult = checkFaints(events);
  if (residualFaintResult) return residualFaintResult;
  return { turnNumber: turnCount, events, isBattleOver: false };
}
