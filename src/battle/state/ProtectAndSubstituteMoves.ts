/**
 * @fileoverview Protect, Detect, Endure, and Substitute mechanics, pure logic.
 * @module battle/state/ProtectAndSubstituteMoves
 * @layer battle
 * @sections L1-32: Constants | L33-96: Protect & Endure Helpers | L97-170: Move Executor | L171-225: Substitute/Endure Damage
 *
 * Follows pokecrystal:
 * - engine/battle/move_effects/protect.asm (BattleCommand_Protect, ProtectChance)
 * - engine/battle/move_effects/endure.asm (BattleCommand_Endure)
 * - engine/battle/move_effects/substitute.asm (BattleCommand_Substitute)
 * - engine/battle/effect_commands.asm (.Protect, BattleCommand_ApplyDamage, DoSubstituteDamage, CheckSubstituteOpp)
 * - engine/battle/core.asm (EndOpponentProtectEndureDestinyBond)
 * - data/moves/effects_priorities.asm (EFFECT_PROTECT = 3, EFFECT_ENDURE = 3)
 * - data/text/battle.asm (ProtectedItselfText, ProtectingItselfText, BracedItselfText, EnduredText,
 *   MadeSubstituteText, HasSubstituteText, TooWeakSubText, SubTookDamageText, SubFadedText)
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import type { VolatileState } from './VolatileStatus';
import { rollFocusBand } from './HeldItemEffects';

/** Moves that share the Gen 2 Protect consecutive-use counter. */
export const PROTECT_COUNTER_MOVE_IDS: ReadonlySet<string> = new Set([
  'protect',
  'detect',
  'endure',
]);

/** Moves handled by executeProtectEndureOrSubstitute. */
export const PROTECT_ENDURE_SUBSTITUTE_MOVE_IDS: ReadonlySet<string> = new Set([
  'protect',
  'detect',
  'endure',
  'substitute',
]);

/**
 * Computes the Gen 2 Protect/Detect/Endure success threshold `b` out of 255
 * (`ld b, $ff`, then `srl b` once per consecutive use; fails outright if `b` hits 0).
 */
export function getProtectThreshold(protectCount: number): number {
  if (protectCount < 0) return 255;
  if (protectCount >= 8) return 0;
  return 255 >>> protectCount;
}

/**
 * Rolls Gen 2 `ProtectChance` (engine/battle/move_effects/protect.asm):
 * - Fails if opponent already acted this turn (`!wentFirst`).
 * - Fails if user has an active Substitute (`SUBSTATUS_SUBSTITUTE`).
 * - Halves success threshold each consecutive use (`255 >>> protectCount`).
 * - Rolls `a` in `[1..255]` and succeeds when `(a - 1) < b`.
 * - Increments `protectCount` on success, resets to 0 on failure.
 */
export function rollProtectChance(
  userVolatile: VolatileState,
  wentFirst: boolean,
  rng: () => number = Math.random
): boolean {
  if (!wentFirst) {
    userVolatile.protectCount = 0;
    return false;
  }
  if (userVolatile.substituteHp > 0) {
    userVolatile.protectCount = 0;
    return false;
  }
  const threshold = getProtectThreshold(userVolatile.protectCount);
  if (threshold === 0) {
    userVolatile.protectCount = 0;
    return false;
  }
  // BattleRandom; and a; jr z, .rand -> uniform integer in [1, 255]
  const roll = 1 + Math.floor(rng() * 255);
  if (roll - 1 < threshold) {
    userVolatile.protectCount++;
    return true;
  }
  userVolatile.protectCount = 0;
  return false;
}

/**
 * Resets `protectCount` when the combatant selects any move other than Protect, Detect, or Endure.
 */
export function resetProtectCountIfOtherMove(
  userVolatile: VolatileState | undefined,
  moveId: string
): void {
  if (userVolatile && !PROTECT_COUNTER_MOVE_IDS.has(moveId)) {
    userVolatile.protectCount = 0;
  }
}

/**
 * Clears SUBSTATUS_PROTECT and SUBSTATUS_ENDURE for all combatants
 * (matches EndOpponentProtectEndureDestinyBond in engine/battle/core.asm).
 */
export function clearEndOfTurnProtectAndEndure(volatiles: Map<string, VolatileState>): void {
  for (const state of volatiles.values()) {
    state.protecting = false;
    state.enduring = false;
  }
}

/**
 * Checks whether the defender is protected (`SUBSTATUS_PROTECT`) against an incoming move.
 * Matches `.Protect` in engine/battle/effect_commands.asm.
 */
export function checkDefenderProtected(
  defender: PokemonInstance,
  defenderVolatile: VolatileState | undefined,
  events: BattleEvent[]
): boolean {
  if (!defenderVolatile?.protecting) return false;
  events.push({
    type: 'MESSAGE',
    text: `${defender.nickname}'s PROTECTING itself!`,
  });
  return true;
}

/**
 * Returns true if the combatant currently has an active Substitute (`SUBSTATUS_SUBSTITUTE`).
 */
export function hasActiveSubstitute(volatile: VolatileState | undefined): boolean {
  return Boolean(volatile && volatile.substituteHp > 0);
}

export interface ExecuteProtectEndureSubstituteParams {
  attacker: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  attackerVolatile?: VolatileState;
  wentFirst: boolean;
  rng?: () => number;
}

/**
 * Executes Protect, Detect, Endure, or Substitute. Returns true if the move was handled.
 */
export function executeProtectEndureOrSubstitute({
  attacker,
  move,
  events,
  attackerVolatile,
  wentFirst,
  rng = Math.random,
}: ExecuteProtectEndureSubstituteParams): boolean {
  if (!attackerVolatile) return false;

  switch (move.id) {
    case 'protect':
    case 'detect': {
      if (!rollProtectChance(attackerVolatile, wentFirst, rng)) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerVolatile.protecting = true;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} PROTECTED itself!` });
      return true;
    }

    case 'endure': {
      if (!rollProtectChance(attackerVolatile, wentFirst, rng)) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerVolatile.enduring = true;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} braced itself!` });
      return true;
    }

    case 'substitute': {
      if (attackerVolatile.substituteHp > 0) {
        events.push({ type: 'MESSAGE', text: `${attacker.nickname} has a SUBSTITUTE!` });
        return true;
      }
      // Gen 2 cost is floor(MaxHP / 4); fails if currentHP <= cost (leaving 0 HP is disallowed).
      const cost = Math.floor(attacker.stats.hp / 4);
      if (attacker.currentHp <= cost) {
        events.push({ type: 'MESSAGE', text: 'Too weak to make a SUBSTITUTE!' });
        return true;
      }
      attacker.currentHp -= cost;
      attackerVolatile.substituteHp = cost;
      // Creating a Substitute releases trapping (clears wPlayerWrapCount / wEnemyWrapCount).
      attacker.isTrapped = false;
      events.push({
        type: 'DAMAGE',
        targetId: attacker.uid,
        damage: cost,
        remainingHp: attacker.currentHp,
        effectiveness: 1,
        isCritical: false,
      });
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} made a SUBSTITUTE!` });
      return true;
    }

    default:
      return false;
  }
}

export interface ApplyDamageOutcome {
  /** Damage actually dealt to the defender's real HP (0 when absorbed by a Substitute). */
  appliedDamage: number;
  /** True when an active Substitute absorbed the hit. */
  hitSubstitute: boolean;
  /** True when the hit broke the Substitute. */
  subBroke: boolean;
  /** True when Endure prevented a KO, leaving the defender at 1 HP. */
  endured: boolean;
  /** True when Focus Band prevented a KO, leaving the defender at 1 HP. */
  focusBandTriggered?: boolean;
}

/**
 * Applies incoming direct damage to a defender's Substitute or HP, enforcing Endure.
 * Matches DoSubstituteDamage and BattleCommand_ApplyDamage in engine/battle/effect_commands.asm.
 */
export function applyDamageWithSubstituteAndEndure(
  defender: PokemonInstance,
  defenderVolatile: VolatileState | undefined,
  rawDamage: number,
  events: BattleEvent[]
): ApplyDamageOutcome {
  if (defenderVolatile && defenderVolatile.substituteHp > 0) {
    events.push({
      type: 'MESSAGE',
      text: `The SUBSTITUTE took damage for ${defender.nickname}!`,
    });
    defenderVolatile.substituteHp -= rawDamage;
    let subBroke = false;
    if (defenderVolatile.substituteHp <= 0) {
      defenderVolatile.substituteHp = 0;
      subBroke = true;
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname}'s SUBSTITUTE faded!`,
      });
    }
    return { appliedDamage: 0, hitSubstitute: true, subBroke, endured: false };
  }

  let appliedDamage = rawDamage;
  let endured = false;
  let focusBandTriggered = false;
  if (rawDamage >= defender.currentHp && defender.currentHp > 0) {
    if (defenderVolatile?.enduring) {
      appliedDamage = defender.currentHp - 1;
      endured = true;
    } else if (rollFocusBand(defender, rawDamage)) {
      appliedDamage = defender.currentHp - 1;
      focusBandTriggered = true;
    }
  }
  defender.currentHp = Math.max(0, defender.currentHp - appliedDamage);
  return { appliedDamage, hitSubstitute: false, subBroke: false, endured, focusBandTriggered };
}
