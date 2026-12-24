/**
 * @fileoverview Special outcome moves: Selfdestruct/Explosion, Destiny Bond, Pain Split,
 * Belly Drum, Dream Eater, Jump Kick crash, and Struggle fallback.
 * @module battle/state/SpecialOutcomeMoves
 * @layer battle
 * @sections L1-24: Header & Imports | L25-110: Self-KO & Destiny Bond | L111-220: Special Move Execution | L221-295: Dream Eater, Crash & Struggle
 *
 * Follows pokecrystal:
 * - engine/battle/move_effects/selfdestruct.asm & effect_commands.asm:2908-2916
 * - engine/battle/move_effects/destiny_bond.asm & effect_commands.asm:2351-2400
 * - engine/battle/move_effects/pain_split.asm
 * - engine/battle/move_effects/belly_drum.asm
 * - engine/battle/effect_commands.asm:1630-1638, 1698, 3832-3835 (Dream Eater)
 * - engine/battle/effect_commands.asm:1613-1617, 2220-2248 (Jump Kick / Hi Jump Kick)
 * - engine/battle/core.asm:5741, 5933 & effect_commands.asm:979, 1218 (Struggle)
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';
import { PokemonFactory } from '../PokemonFactory';
import { hasActiveSubstitute } from './ProtectAndSubstituteMoves';
import type { VolatileState } from './VolatileStatus';

/** Moves that halve target Defense and KO the user (data/moves/moves.asm: EFFECT_SELFDESTRUCT). */
export const SELF_KO_MOVE_IDS: Set<string> = new Set(['selfdestruct', 'explosion']);

/** Moves that crash for 1/8 of would-be damage on miss (data/moves/moves.asm: EFFECT_JUMP_KICK). */
export const JUMP_KICK_MOVE_IDS: Set<string> = new Set(['jumpkick', 'highjumpkick']);

/** Self-targeting status moves handled by this module (bypass Protect, Lock-On, semi-invuln, accuracy). */
export const SPECIAL_OUTCOME_SELF_STATUS_IDS: Set<string> = new Set([
  'destinybond',
  'bellydrum',
]);

/** Moves handled before standard status/damage resolution. */
export const SPECIAL_OUTCOME_MOVE_IDS: Set<string> = new Set([
  'destinybond',
  'painsplit',
  'bellydrum',
]);

export function isSelfdestructMove(moveId: string): boolean {
  return SELF_KO_MOVE_IDS.has(moveId);
}

/**
 * Sets user HP to 0 for Selfdestruct / Explosion, clearing user status, Leech Seed,
 * and opponent's Destiny Bond (selfdestruct.asm:8-23).
 * Called after Protect check passes (even if the move misses, hits a Ghost, or hits Substitute).
 */
export function applySelfdestructUserFaint(
  attacker: PokemonInstance,
  attackerVolatile: VolatileState | undefined,
  defenderVolatile: VolatileState | undefined,
  events: BattleEvent[]
): void {
  if (attacker.currentHp <= 0) return;
  attacker.currentHp = 0;
  attacker.status = 'NONE';
  if (attacker.sleepTurns !== undefined) attacker.sleepTurns = 0;
  if (attackerVolatile) {
    attackerVolatile.leechSeed = false;
    attackerVolatile.nightmare = false;
  }
  if (defenderVolatile) {
    defenderVolatile.destinyBond = false;
  }
  events.push({ type: 'FAINT', targetId: attacker.uid });
  events.push({ type: 'MESSAGE', text: `${attacker.nickname} fainted!` });
}

/** Clears Destiny Bond at the start of the user's next turn (core.asm EndOpponentProtectEndureDestinyBond). */
export function clearDestinyBond(volatile: VolatileState | undefined): void {
  if (volatile) {
    volatile.destinyBond = false;
  }
}

/**
 * Triggers Destiny Bond when a direct attack KOs a defender with active SUBSTATUS_DESTINY_BOND.
 * Matches effect_commands.asm:2351-2400 (`TookDownWithItText`).
 */
export function tryTriggerDestinyBond(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  defenderVolatile: VolatileState | undefined,
  events: BattleEvent[]
): void {
  if (defender.currentHp > 0) return;
  if (!defenderVolatile?.destinyBond) return;
  defenderVolatile.destinyBond = false;
  if (attacker.currentHp <= 0) return;

  events.push({
    type: 'MESSAGE',
    text: `${defender.nickname} took down with it, ${attacker.nickname}!`,
  });
  const prevHp = attacker.currentHp;
  attacker.currentHp = 0;
  events.push({
    type: 'DAMAGE',
    targetId: attacker.uid,
    damage: prevHp,
    remainingHp: 0,
    effectiveness: 1,
    isCritical: false,
  });
  events.push({ type: 'FAINT', targetId: attacker.uid });
  events.push({ type: 'MESSAGE', text: `${attacker.nickname} fainted!` });
}

export interface ExecuteSpecialOutcomeMoveParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
}

/**
 * Executes Destiny Bond, Pain Split, or Belly Drum.
 * Returns true if the move was handled by this function.
 */
export function executeSpecialOutcomeMove({
  attacker,
  defender,
  move,
  events,
  attackerVolatile,
  defenderVolatile,
}: ExecuteSpecialOutcomeMoveParams): boolean {
  if (move.id === 'destinybond') {
    if (attackerVolatile) {
      attackerVolatile.destinyBond = true;
    }
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname}'s trying to take its opponent with it!`,
    });
    return true;
  }

  if (move.id === 'painsplit') {
    if (hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const sharedHp = Math.floor((attacker.currentHp + defender.currentHp) / 2);

    const applyShare = (pkmn: PokemonInstance): void => {
      const targetHp = Math.min(pkmn.stats.hp, sharedHp);
      const diff = targetHp - pkmn.currentHp;
      pkmn.currentHp = targetHp;
      if (diff > 0) {
        events.push({
          type: 'HEAL',
          targetId: pkmn.uid,
          healedAmount: diff,
          remainingHp: pkmn.currentHp,
        });
      } else if (diff < 0) {
        events.push({
          type: 'DAMAGE',
          targetId: pkmn.uid,
          damage: -diff,
          remainingHp: pkmn.currentHp,
          effectiveness: 1,
          isCritical: false,
        });
      }
    };

    applyShare(attacker);
    applyShare(defender);
    events.push({ type: 'MESSAGE', text: 'The battlers shared pain!' });
    return true;
  }

  if (move.id === 'bellydrum') {
    if (!attacker.statStages) {
      attacker.statStages = PokemonFactory.createDefaultStatStages();
    }
    const halfMaxHp = Math.floor(attacker.stats.hp / 2);
    // Clean check: fail before boosting if already at +6 OR if HP <= half max HP.
    // (Note: original Crystal belly_drum.asm has a known bug that boosts Atk +2 before checking HP.)
    if (attacker.statStages.atk >= 6 || attacker.currentHp <= halfMaxHp) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const prevStage = attacker.statStages.atk;
    attacker.currentHp = Math.max(1, attacker.currentHp - halfMaxHp);
    attacker.statStages.atk = 6;
    events.push({
      type: 'DAMAGE',
      targetId: attacker.uid,
      damage: halfMaxHp,
      remainingHp: attacker.currentHp,
      effectiveness: 1,
      isCritical: false,
    });
    events.push({
      type: 'STAT_CHANGE',
      targetId: attacker.uid,
      stat: 'atk',
      stages: 6 - prevStage,
    });
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} cut its HP and maximized Attack!`,
    });
    return true;
  }

  return false;
}

/**
 * Returns true if Dream Eater can hit the defender (defender must be asleep and not behind Substitute).
 * Matches effect_commands.asm:1630-1638 (.DreamEater) and 1698 (Substitute check).
 */
export function checkDreamEaterCanHit(
  defender: PokemonInstance,
  defenderVolatile: VolatileState | undefined,
  events: BattleEvent[]
): boolean {
  if (defender.status !== 'SLP' || hasActiveSubstitute(defenderVolatile)) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return false;
  }
  return true;
}

/**
 * Applies Jump Kick / Hi Jump Kick crash damage on miss (normal accuracy or semi-invulnerable miss).
 * Does NOT trigger on Protect or Ghost immunity (effect_commands.asm:2225-2227).
 * Crash damage = max(1, floor(wouldBeDamage / 8)) (effect_commands.asm:2229-2243).
 */
export function applyJumpKickCrash(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  events: BattleEvent[],
  opts?: {
    reflectActive?: boolean;
    lightScreenActive?: boolean;
    focusEnergyActive?: boolean;
    defenderIdentified?: boolean;
  }
): void {
  if (!JUMP_KICK_MOVE_IDS.has(move.id)) return;
  const wouldBe = DamageCalculator.calculate(attacker, defender, move, opts);
  // Ghost immunity never crashes in Gen 2 Crystal (ret z on 0 effectiveness)
  if (wouldBe.effectiveness === 0) return;

  const crashDamage = Math.max(1, Math.floor(wouldBe.damage / 8));
  attacker.currentHp = Math.max(0, attacker.currentHp - crashDamage);
  events.push({
    type: 'MESSAGE',
    text: `${attacker.nickname} kept going and crashed!`,
  });
  events.push({
    type: 'DAMAGE',
    targetId: attacker.uid,
    damage: crashDamage,
    remainingHp: attacker.currentHp,
    effectiveness: 1,
    isCritical: false,
  });
  if (attacker.currentHp === 0) {
    events.push({ type: 'FAINT', targetId: attacker.uid });
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} fainted!` });
  }
}

function isUsableMove(slot: PokemonInstance['moves'][number], volatile?: VolatileState): boolean {
  const disabled = (volatile?.disableTurns ?? 0) > 0 && volatile?.disabledMoveId === slot.moveId;
  return (slot.currentPp ?? 0) > 0 && !disabled;
}

/**
 * True if no move both has PP and is not disabled (must use Struggle).
 * Matches CheckPlayerHasUsableMoves (core.asm:5741) and ParseEnemyAction (core.asm:5933).
 */
export function hasNoUsableMoves(pkmn: PokemonInstance, volatile?: VolatileState): boolean {
  if (!pkmn.moves || pkmn.moves.length === 0) return true;
  return pkmn.moves.every((m) => !isUsableMove(m, volatile));
}

/**
 * Returns 'struggle' when no move has PP, or when the chosen move is empty and the only PP left is
 * on the disabled move. Otherwise the given moveId.
 */
export function resolveMoveIdOrStruggle(
  pkmn: PokemonInstance,
  moveId: string,
  volatile?: VolatileState
): string {
  const chosenIsEmpty = pkmn.moves.some((m) => m.moveId === moveId && m.currentPp <= 0);
  return hasNoUsableMoves(pkmn) || (chosenIsEmpty && hasNoUsableMoves(pkmn, volatile)) ? 'struggle' : moveId;
}

/** A foe's random pick for item, ball, run and switch turns: only a move with PP, else Struggle. */
export function pickRandomEnemyMoveId(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined,
  rng: () => number
): string {
  const usable = pkmn.moves.filter((m) => isUsableMove(m, volatile));
  return usable.length > 0 ? usable[Math.floor(rng() * usable.length)].moveId : 'struggle';
}
