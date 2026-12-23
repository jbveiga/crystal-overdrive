/**
 * @fileoverview Per-battle volatile status state (flinch and confusion), pure logic.
 * @module battle/state/VolatileStatus
 * @layer battle
 *
 * Follows pokecrystal: CheckPlayerTurn / CheckEnemyTurn, HitConfusion, HitSelfInConfusion,
 * BattleCommand_FlinchTarget, BattleCommand_Confuse, BattleCommand_ConfuseTarget
 * (engine/battle/effect_commands.asm).
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';

/** Volatile conditions that live only for the current battle (never persisted on PokemonInstance). */
export interface VolatileState {
  flinched: boolean;
  /** 0 = not confused; 2..5 on infliction, decremented before acting (snaps out on reaching 0). */
  confusionTurns: number;
}

export function createVolatileState(): VolatileState {
  return { flinched: false, confusionTurns: 0 };
}

export function getVolatile(map: Map<string, VolatileState>, uid: string): VolatileState {
  let state = map.get(uid);
  if (!state) {
    state = createVolatileState();
    map.set(uid, state);
  }
  return state;
}

export function resetVolatile(map: Map<string, VolatileState>, uid: string): void {
  map.delete(uid);
}

/** Clears flinch from every combatant (mirrors CheckPlayerLockedIn clearing SUBSTATUS_FLINCHED). */
export function clearAllFlinch(map: Map<string, VolatileState>): void {
  for (const state of map.values()) {
    state.flinched = false;
  }
}

/**
 * Gen 2 confusion duration counter: 2..5 (`and %11; inc a; inc a`).
 * Decremented before each turn; the Pokémon snaps out when it reaches 0 (1..4 confused turns).
 */
export function rollConfusionTurns(rng: () => number = Math.random): number {
  return 2 + Math.floor(rng() * 4);
}

/**
 * Confusion self-hit damage: 40 base power, typeless Physical attack using the attacker's own
 * Attack/Defense (with stat stages and burn penalty), no STAB, no critical hit, [0.85, 1.00] variance.
 * Matches HitSelfInConfusion + BattleCommand_DamageCalc (typeless, no crit) with the game's damage formula.
 */
export function calculateConfusionSelfHitDamage(
  attacker: PokemonInstance,
  rng: () => number = Math.random
): number {
  const atkMult = DamageCalculator.getStatStageMultiplier(attacker.statStages?.atk ?? 0);
  const defMult = DamageCalculator.getStatStageMultiplier(attacker.statStages?.def ?? 0);
  const attackStat = attacker.stats.attack * atkMult;
  const defenseStat = Math.max(1, attacker.stats.defense * defMult);
  const burnMult = attacker.status === 'BRN' ? 0.5 : 1.0;

  const levelFactor = Math.floor((2 * attacker.level) / 5) + 2;
  const baseDamage = Math.floor((levelFactor * 40 * (attackStat / defenseStat)) / 50) + 2;
  const randomFactor = 0.85 + rng() * 0.15;
  return Math.max(1, Math.floor(baseDamage * burnMult * randomFactor));
}

/**
 * Checks flinch and confusion before a Pokémon executes its move.
 * Returns true if the Pokémon cannot execute its move this turn (flinched or hit itself in confusion).
 * Order matches pokecrystal CheckPlayerTurn / CheckEnemyTurn: Flinch -> Confusion -> (Paralysis).
 */
export function checkVolatileTurnBlockers(
  attacker: PokemonInstance,
  volatile: VolatileState,
  events: BattleEvent[]
): boolean {
  if (volatile.flinched) {
    volatile.flinched = false;
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} flinched!` });
    return true;
  }

  if (volatile.confusionTurns > 0) {
    volatile.confusionTurns--;
    if (volatile.confusionTurns === 0) {
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s confused no more!` });
      return false;
    }

    events.push({ type: 'MESSAGE', text: `${attacker.nickname} is confused!` });

    // 50% chance to hit itself (pokecrystal: BattleRandom; cp 50 percent + 1; jr nc, .not_confused)
    if (Math.random() < 0.5) {
      events.push({ type: 'MESSAGE', text: 'It hurt itself in its confusion!' });
      const dmg = calculateConfusionSelfHitDamage(attacker);
      attacker.currentHp = Math.max(0, attacker.currentHp - dmg);
      events.push({
        type: 'DAMAGE',
        targetId: attacker.uid,
        damage: dmg,
        remainingHp: attacker.currentHp,
        effectiveness: 1,
        isCritical: false,
      });
      if (attacker.currentHp === 0) {
        events.push({ type: 'FAINT', targetId: attacker.uid });
        events.push({ type: 'MESSAGE', text: `${attacker.nickname} fainted!` });
      }
      return true;
    }
  }

  return false;
}

/**
 * Applies flinch to the defender if the attacker moved before it and the move's chance succeeds.
 * Matches BattleCommand_FlinchTarget: fails if target already moved, is fainted, asleep, or frozen.
 */
export function tryApplyFlinch(
  defender: PokemonInstance,
  move: MoveData,
  defenderVolatile: VolatileState,
  wentFirst: boolean
): boolean {
  if (!move.flinchChance || move.flinchChance <= 0) return false;
  if (!wentFirst) return false;
  if (defender.currentHp <= 0) return false;
  if (defender.status === 'SLP' || defender.status === 'FRZ') return false;
  if (Math.random() < move.flinchChance) {
    defenderVolatile.flinched = true;
    return true;
  }
  return false;
}

/**
 * Inflicts confusion on the defender.
 * Pure confusion moves print "already confused!" if already confused;
 * secondary effects and Swagger silently do nothing when already confused.
 */
export function tryInflictConfusion(
  defender: PokemonInstance,
  defenderVolatile: VolatileState,
  events: BattleEvent[],
  opts?: { isSecondary?: boolean }
): boolean {
  if (defenderVolatile.confusionTurns > 0) {
    if (!opts?.isSecondary) {
      events.push({ type: 'MESSAGE', text: `${defender.nickname}'s already confused!` });
    }
    return false;
  }
  defenderVolatile.confusionTurns = rollConfusionTurns();
  events.push({ type: 'MESSAGE', text: `${defender.nickname} became confused!` });
  return true;
}
