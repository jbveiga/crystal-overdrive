/**
 * @fileoverview One-hit KO moves, Counter, Mirror Coat, and Bide pure logic.
 * @module battle/state/OhkoAndCounterMoves
 * @layer battle
 * @sections types & constants, OHKO execution, Counter/Mirror Coat execution, Bide energy storage & unleash
 *
 * Follows pokecrystal: BattleCommand_OHKO and BattleCommand_CheckHit (engine/battle/effect_commands.asm),
 * engine/battle/move_effects/{counter,mirror_coat,bide}.asm.
 */

import type { MoveCategory, MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';
import { EffectivenessHelper } from '../EffectivenessHelper';
import type { VolatileState } from './VolatileStatus';
import { applyDamageWithSubstituteAndEndure } from './ProtectAndSubstituteMoves';

/** The last direct hit a Pokémon took during the current turn. */
export interface HitRecord {
  attackerId: string;
  moveId: string;
  category: MoveCategory;
  damage: number;
}

export const OHKO_MOVE_IDS: ReadonlySet<string> = new Set(['horndrill', 'fissure', 'guillotine']);

/** Damaging moves that data/moves/moves.asm lists with power 0, which Counter therefore ignores. */
const UNCOUNTERABLE: ReadonlySet<string> = new Set(['guillotine', 'bide']);

const COUNTERED_CATEGORY: Readonly<Record<string, MoveCategory>> = {
  counter: 'Physical',
  mirrorcoat: 'Special',
};

export const isCounterMove = (moveId: string): boolean => moveId in COUNTERED_CATEGORY;

/**
 * Hit chance out of 256, or null when the target is higher level. 255 always hits.
 * The accuracy byte gains 2 per level the user has over the target, then takes the stat stages.
 */
export function ohkoThreshold(attacker: PokemonInstance, defender: PokemonInstance, move: MoveData): number | null {
  const diff = attacker.level - defender.level;
  if (diff < 0) return null;
  const byte = Math.min(255, Math.floor((move.accuracy * 255) / 100) + 2 * diff);
  const stages =
    DamageCalculator.getAccEvaStageMultiplier(attacker.statStages?.acc ?? 0) /
    DamageCalculator.getAccEvaStageMultiplier(defender.statStages?.eva ?? 0);
  return Math.max(1, Math.min(255, Math.floor(byte * stages)));
}

function dealDirectDamage(target: PokemonInstance, damage: number, events: BattleEvent[]): void {
  target.currentHp = Math.max(0, target.currentHp - damage);
  events.push({
    type: 'DAMAGE',
    targetId: target.uid,
    damage,
    remainingHp: target.currentHp,
    effectiveness: 1,
    isCritical: false,
  });
}

const isImmune = (move: MoveData, target: PokemonInstance): boolean =>
  EffectivenessHelper.calculateMultiplier(move.type, target.types) === 0;

export function executeOhko(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  events: BattleEvent[],
  defenderVolatile?: VolatileState
): void {
  if (isImmune(move, defender)) {
    events.push({ type: 'MESSAGE', text: `It doesn't affect ${defender.nickname}...` });
    return;
  }
  const threshold = ohkoThreshold(attacker, defender, move);
  if (threshold === null) {
    events.push({ type: 'MESSAGE', text: `${defender.nickname} is unaffected!` });
    return;
  }
  if (threshold < 255 && Math.floor(Math.random() * 256) >= threshold) {
    events.push({ type: 'MISS', attackerId: attacker.uid });
    events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s attack missed!` });
    return;
  }
  const outcome = applyDamageWithSubstituteAndEndure(
    defender,
    defenderVolatile,
    defender.currentHp,
    events
  );
  events.push({
    type: 'DAMAGE',
    targetId: defender.uid,
    damage: outcome.appliedDamage,
    remainingHp: defender.currentHp,
    effectiveness: 1,
    isCritical: false,
  });
  if (outcome.hitSubstitute) {
    return;
  }
  if (outcome.endured) {
    events.push({ type: 'MESSAGE', text: `${defender.nickname} ENDURED the hit!` });
    return;
  }
  events.push({ type: 'MESSAGE', text: "It's a one-hit KO!" });
}

/**
 * Returns double the damage of the hit taken earlier this turn. `hit` is absent when the user
 * moved first or the opponent dealt no direct damage.
 */
export function executeCounter(
  defender: PokemonInstance,
  move: MoveData,
  hit: HitRecord | undefined,
  events: BattleEvent[]
): void {
  if (
    !hit ||
    hit.attackerId !== defender.uid ||
    hit.moveId === move.id ||
    UNCOUNTERABLE.has(hit.moveId) ||
    // The original splits by type; this game keeps the per-move split.
    hit.category !== COUNTERED_CATEGORY[move.id] ||
    hit.damage <= 0 ||
    isImmune(move, defender)
  ) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return;
  }
  dealDirectDamage(defender, Math.min(0xffff, hit.damage * 2), events);
}

/** Records direct HP damage taken while a Pokémon is storing energy for Bide (capped at 65535). */
export function recordBideDamage(volatile: VolatileState | undefined, damage: number): void {
  if (!volatile || volatile.bideTurns <= 0 || damage <= 0) return;
  volatile.bideDamageTaken = Math.min(0xffff, volatile.bideDamageTaken + damage);
}

/**
 * Starts Bide (`BattleCommand_UnleashEnergy` in engine/battle/move_effects/bide.asm):
 * sets duration to 2 or 3 turns (`BattleRandom & 1 + 2`) and resets stored damage.
 */
export function startBide(
  volatile: VolatileState | undefined,
  rng: () => number = Math.random
): void {
  if (!volatile) return;
  volatile.bideTurns = 2 + (Math.floor(rng() * 2) & 1);
  volatile.bideDamageTaken = 0;
}

/**
 * Advances a storing Bide turn (`BattleCommand_StoreEnergy`).
 * Returns `{ status: 'storing' }` if still storing, or `{ status: 'unleash', damage }` on release.
 */
export function stepBideTurn(
  attacker: PokemonInstance,
  volatile: VolatileState,
  events: BattleEvent[]
): { status: 'storing' } | { status: 'unleash'; damage: number } {
  volatile.bideTurns = Math.max(0, volatile.bideTurns - 1);
  if (volatile.bideTurns > 0) {
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} is storing energy!` });
    return { status: 'storing' };
  }
  const doubled = Math.min(0xffff, volatile.bideDamageTaken * 2);
  volatile.bideDamageTaken = 0;
  events.push({ type: 'MESSAGE', text: `${attacker.nickname} unleashed energy!` });
  return { status: 'unleash', damage: doubled };
}

/**
 * Applies Bide release damage (`resettypematchup` — ignores type immunity, no crit/STAB/variation).
 * If stored damage is 0, emits `But it failed!` per `BattleCommand_BideFailText`.
 */
export function applyBideUnleashDamage(
  defender: PokemonInstance,
  defenderVolatile: VolatileState | undefined,
  damage: number,
  events: BattleEvent[]
): void {
  if (damage <= 0) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return;
  }
  const outcome = applyDamageWithSubstituteAndEndure(
    defender,
    defenderVolatile,
    damage,
    events
  );
  events.push({
    type: 'DAMAGE',
    targetId: defender.uid,
    damage: outcome.appliedDamage,
    remainingHp: defender.currentHp,
    effectiveness: 1,
    isCritical: false,
  });
  if (outcome.endured) {
    events.push({ type: 'MESSAGE', text: `${defender.nickname} ENDURED the hit!` });
  } else if (outcome.focusBandTriggered) {
    events.push({ type: 'MESSAGE', text: `${defender.nickname} hung on with FOCUS BAND!` });
  }
}
