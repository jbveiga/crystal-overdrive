/**
 * @fileoverview Roar, Whirlwind, and Teleport battle move effects.
 * @module battle/state/ForceSwitchAndTeleportMoves
 * @layer battle
 * @sections L1-28: Header & Constants | L29-115: Helpers | L116-220: Executors
 *
 * Follows pokecrystal:
 * - engine/battle/effect_commands.asm:4957-5195 (BattleCommand_ForceSwitch)
 * - engine/battle/move_effects/teleport.asm (BattleCommand_Teleport)
 * - data/moves/effects.asm:834 (ForceSwitch: checkhit -> forceswitch), :2034 (Teleport: no checkhit)
 * - data/text/battle.asm:748-761, 912-915 (FledFromBattleText, FledInFearText, BlownAwayText, DraggedOutText)
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent, BattleStateMachine } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { resetVolatile, restoreVolatileBackups } from './VolatileStatus';
import { applySpikesOnSwitch } from './ResidualAndHazardMoves';

/** Forced-switch moves (Roar, Whirlwind) that perform accuracy/Protect/semi-invulnerability checks. */
export const FORCE_SWITCH_MOVE_IDS: ReadonlySet<string> = new Set(['roar', 'whirlwind']);

/** Teleport move ID. */
export const TELEPORT_MOVE_ID = 'teleport';

/** All moves handled by this module. */
export const FORCE_SWITCH_OR_TELEPORT_MOVE_IDS: ReadonlySet<string> = new Set([
  'roar',
  'whirlwind',
  'teleport',
]);

/** Self-targeting status moves in this module that bypass Protect, accuracy, and semi-invulnerability. */
export const FORCE_SWITCH_SELF_STATUS_IDS: ReadonlySet<string> = new Set(['teleport']);

/**
 * Special Crystal battle types that block Roar, Whirlwind, and Teleport:
 * BATTLETYPE_FORCESHINY, BATTLETYPE_TRAP, BATTLETYPE_CELEBI, BATTLETYPE_SUICUNE.
 * Note: roaming beasts use BATTLETYPE_ROAMING and are NOT blocked.
 */
export type BattleSpecialType = 'NORMAL' | 'FORCESHINY' | 'TRAP' | 'CELEBI' | 'SUICUNE';

const BLOCKED_SPECIAL_BATTLE_TYPES: ReadonlySet<BattleSpecialType> = new Set([
  'FORCESHINY',
  'TRAP',
  'CELEBI',
  'SUICUNE',
]);

/** Returns true if a special battle type prevents Roar, Whirlwind, and Teleport from succeeding. */
export function isSpecialBattleBlockingEscape(battleType?: BattleSpecialType): boolean {
  return battleType !== undefined && BLOCKED_SPECIAL_BATTLE_TYPES.has(battleType);
}

/**
 * Authentic Gen 2 level-based flee/force-switch formula used by both
 * BattleCommand_ForceSwitch and BattleCommand_Teleport:
 * - Succeeds if attacker.level >= defender.level
 * - Otherwise picks r in [0, attacker.level + defender.level] and succeeds if r >= floor(defender.level / 4)
 *
 * Note: Original pokecrystal teleport.asm:66 has a documented bug where wild Pokémon
 * always flee on Teleport because `jr nc, .run_away` falls through to `.run_away`.
 * This implementation applies the intended failure branch (`r < floor(defender.level / 4)` -> fail).
 */
export function rollLevelEscapeSuccess(
  attackerLevel: number,
  defenderLevel: number,
  rng: () => number = Math.random
): boolean {
  if (attackerLevel >= defenderLevel) return true;
  const range = attackerLevel + defenderLevel + 1;
  const roll = Math.floor(rng() * range);
  const threshold = Math.floor(defenderLevel / 4);
  return roll >= threshold;
}

/**
 * Picks a random conscious, non-egg Pokémon from `party` other than `defender`.
 * Returns null if no valid switch-in candidate exists.
 */
export function pickRandomForcedSwitchTarget(
  defender: PokemonInstance,
  party: PokemonInstance[] | undefined,
  rng: () => number = Math.random
): PokemonInstance | null {
  if (!party) return null;
  // A Stadium partner is a copy, so `party` may hold one benched Pokémon and not `defender` itself
  const candidates = party.filter((p) => p !== defender && !p.isEgg && p.currentHp > 0);
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}

export interface ExecuteForceSwitchOrTeleportParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  isTrainerBattle: boolean;
  battleType?: BattleSpecialType;
  wentFirst: boolean;
  defenderParty?: PokemonInstance[];
  onWildFlee?: (runnerId: string) => void;
  onForcedSwitch?: (incoming: PokemonInstance) => void;
  rng?: () => number;
}

/**
 * Executes Roar, Whirlwind, or Teleport.
 * Returns true if the move was handled by this module.
 */
export function executeForceSwitchOrTeleport({
  attacker,
  defender,
  move,
  events,
  isTrainerBattle,
  battleType,
  wentFirst,
  defenderParty,
  onWildFlee,
  onForcedSwitch,
  rng = Math.random,
}: ExecuteForceSwitchOrTeleportParams): boolean {
  if (!FORCE_SWITCH_OR_TELEPORT_MOVE_IDS.has(move.id)) {
    return false;
  }

  // Special battle types block all three moves (effect_commands.asm:4958-4966, teleport.asm:2-10)
  if (isSpecialBattleBlockingEscape(battleType)) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return true;
  }

  if (move.id === TELEPORT_MOVE_ID) {
    // Teleport fails if user is trapped by Mean Look / Spider Web / Block (SUBSTATUS_CANT_RUN)
    if (attacker.isTrapped) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    // Teleport always fails in trainer battles (teleport.asm:21-23, 50-52)
    if (isTrainerBattle) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    if (!rollLevelEscapeSuccess(attacker.level, defender.level, rng)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} fled from battle!` });
    if (onWildFlee) {
      onWildFlee(attacker.uid);
    } else {
      events.push({ type: 'FLEE', runnerId: attacker.uid, success: true });
    }
    return true;
  }

  // Roar & Whirlwind (BattleCommand_ForceSwitch)
  if (!isTrainerBattle) {
    if (!rollLevelEscapeSuccess(attacker.level, defender.level, rng)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const text =
      move.id === 'roar'
        ? `${defender.nickname} fled in fear!`
        : `${defender.nickname} was blown away!`;
    events.push({ type: 'MESSAGE', text });
    if (onWildFlee) {
      onWildFlee(defender.uid);
    } else {
      events.push({ type: 'FLEE', runnerId: defender.uid, success: true });
    }
    return true;
  }

  // Trainer battle: fails if the target has no other alive Pokémon, or if the user moved first
  // (effect_commands.asm:5006-5011 for player, 5106-5111 for enemy)
  const incoming = pickRandomForcedSwitchTarget(defender, defenderParty, rng);
  if (!incoming || wentFirst) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return true;
  }

  if (onForcedSwitch) {
    onForcedSwitch(incoming);
  }
  return true;
}

export interface ForcedSwitchSwapParams {
  state: BattleStateMachine;
  defender: PokemonInstance;
  incoming: PokemonInstance;
  isDefenderPlayerSide: boolean;
  events: BattleEvent[];
}

/**
 * Performs the forced switch state reset, slot swap, DraggedOutText message,
 * and Spikes entry hazard damage (effect_commands.asm:5044-5051, 5142-5149).
 */
export function executeForcedSwitchSwap({
  state,
  defender,
  incoming,
  isDefenderPlayerSide,
  events,
}: ForcedSwitchSwapParams): void {
  // Restore outgoing Pokémon's Transform/Mimic/Conversion backups and clear stages/traps/volatiles
  restoreVolatileBackups(defender, state.volatiles.get(defender.uid));
  defender.statStages = PokemonFactory.createDefaultStatStages();
  defender.isTrapped = false;
  resetVolatile(state.volatiles, defender.uid);

  incoming.statStages = PokemonFactory.createDefaultStatStages();
  incoming.isTrapped = false;
  resetVolatile(state.volatiles, incoming.uid);

  if (isDefenderPlayerSide) {
    if (defender === state.playerPokemon) {
      state.playerPokemon = incoming;
    } else {
      state.playerPartner = incoming;
    }
  } else {
    if (defender === state.enemyPokemon) {
      state.enemyPokemon = incoming;
    } else {
      state.enemyPartner = incoming;
    }
  }

  events.push({ type: 'SWITCH', newPokemon: incoming });
  events.push({ type: 'MESSAGE', text: `${incoming.nickname} was dragged out!` });
  applySpikesOnSwitch(
    incoming,
    isDefenderPlayerSide ? state.sides.player : state.sides.enemy,
    events
  );
}
