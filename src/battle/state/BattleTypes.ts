/**
 * @fileoverview Core battle action, event, turn result, and stadium configuration types.
 * @module battle/state/BattleTypes
 * @layer battle
 */

import type { PokemonInstance, PokeballId, PokemonType, MoveCategory, StatId } from '../../types/game';
import type { CatchContext } from '../CatchCalculator';

export type BattleActionType = 'FIGHT' | 'RUN' | 'BAG' | 'SWITCH' | 'USE_ITEM';

export type StadiumWeather = 'NONE' | 'SUN' | 'RAIN' | 'SANDSTORM';

export interface StadiumRuleSet {
  cupId?: string;
  cupName?: string;
  isDoubleBattle?: boolean;
  weather?: StadiumWeather;
  itemClause?: boolean;
  levelCap?: number;
}

export interface DoubleBattleConfig {
  isDoubleBattle?: boolean;
  playerPartner?: PokemonInstance;
  enemyPartner?: PokemonInstance;
  stadiumRules?: StadiumRuleSet;
}

export interface BattleAction {
  type: BattleActionType;
  moveId?: string;
  partnerMoveId?: string;
  targetSlot?: 0 | 1;
  partnerTargetSlot?: 0 | 1;
  ballId?: PokeballId;
  /** World state the ball bonuses depend on, supplied by the battle session on a throw. */
  catchContext?: Pick<CatchContext, 'isNight' | 'isCave' | 'isSpeciesRegistered' | 'isFishing' | 'targetWeightKg' | 'targetWeightTenthsLb'>;
  switchPokemon?: PokemonInstance;
  /** Optional chosen target Pokémon when executing Baton Pass. */
  batonPassTarget?: PokemonInstance;
  itemId?: string;
  targetPokemon?: PokemonInstance;
  /** The move menu chose `moveId` and already spent its PP. */
  ppSpent?: boolean;
}

export interface BattleTurnResult {
  turnNumber: number;
  events: BattleEvent[];
  isBattleOver: boolean;
  winner?: 'PLAYER' | 'ENEMY' | 'NONE';
  caught?: boolean;
}

export type BattleEvent =
  | { type: 'MESSAGE'; text: string }
  | {
      type: 'ATTACK';
      attackerId: string;
      defenderId: string;
      moveName: string;
      moveType?: PokemonType;
      moveCategory?: MoveCategory;
    }
  | { type: 'MISS'; attackerId: string }
  | { type: 'DAMAGE'; targetId: string; damage: number; remainingHp: number; effectiveness: number; isCritical: boolean }
  | { type: 'HEAL'; targetId: string; healedAmount: number; remainingHp: number }
  | { type: 'STAT_CHANGE'; targetId: string; stat: StatId; stages: number }
  | { type: 'RESIDUAL_DAMAGE'; targetId: string; damage: number; remainingHp: number; status: string }
  | { type: 'SWITCH'; newPokemon: PokemonInstance }
  | { type: 'FAINT'; targetId: string }
  | { type: 'FLEE'; runnerId: string; success: boolean }
  | { type: 'STATUS'; targetId: string; status: string }
  | { type: 'THROW_BALL'; ballId: PokeballId }
  | { type: 'SHAKE'; shakes: 0 | 1 | 2 | 3 | 4; caught: boolean }
  | { type: 'CAUGHT'; targetId: string };
