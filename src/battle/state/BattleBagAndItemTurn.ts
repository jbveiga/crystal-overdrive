/**
 * @fileoverview Pure battle turn handlers for BAG (Pokéball throw) and USE_ITEM actions.
 * @module battle/state/BattleBagAndItemTurn
 * @role Battle Bag & Item Turn Executor
 * @exports executeBagCatchRound, executeUseItemRound
 * @layer battle
 */

import type { PokemonInstance, MoveData } from '../../types/game';
import { CatchCalculator } from '../CatchCalculator';
import { PokemonFactory } from '../PokemonFactory';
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
  const enemyMoves = enemyPokemon.moves;
  const enemyMoveId = enemyMoves[Math.floor(Math.random() * enemyMoves.length)].moveId;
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
  const enemyMoves = enemyPokemon.moves;
  const enemyMoveId = enemyMoves[Math.floor(Math.random() * enemyMoves.length)].moveId;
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
