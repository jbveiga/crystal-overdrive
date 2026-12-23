/**
 * @fileoverview Post-damage move effects (drain, recoil, secondary stat/status/volatile).
 * @module battle/state/MovePostDamageEffects
 * @layer battle
 * @sections L1-32: Imports & Types | L33-165: Post-Damage Effect Executor
 */

import type { MoveData, PokemonInstance, StatId } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { isMistActive, isSafeguardActive, type SideScreensState } from './FieldAndSupportMoves';
import { handleRechargeAfterMove } from './MultiTurnMoves';
import { applyRapidSpinClear, tryApplyWrapTrap } from './ResidualAndHazardMoves';
import { tryApplyFlinch, tryInflictConfusion, type VolatileState } from './VolatileStatus';
import { isFreezeBlockedByWeather } from './WeatherMoves';
import { isSelfdestructMove, tryTriggerDestinyBond } from './SpecialOutcomeMoves';
import { tryThiefSteal } from './DisruptionAndSwitchMoves';
import { tryApplyKingsRockFlinch } from './HeldItemEffects';

export interface ApplyPostDamageEffectsParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  damage: number;
  effectiveness: number;
  hitSubstitute: boolean;
  wentFirst: boolean;
  statLabels: Record<StatId, string>;
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  attackerScreens?: SideScreensState;
  defenderScreens?: SideScreensState;
  weather?: StadiumWeather;
}

/**
 * Applies drain, recoil, secondary stat stage changes, secondary status effects,
 * Hyper Beam recharge, and secondary volatile effects (flinch & confusion) after direct damage.
 */
export function applyPostDamageEffects({
  attacker,
  defender,
  move,
  events,
  damage,
  effectiveness,
  hitSubstitute,
  wentFirst,
  statLabels,
  attackerVolatile,
  defenderVolatile,
  attackerScreens,
  defenderScreens,
  weather = 'NONE',
}: ApplyPostDamageEffectsParams): void {
  // Drain Effect (Absorb, Mega Drain, Giga Drain, Leech Life, Dream Eater) — cannot drain from a Substitute
  if (!hitSubstitute && move.drainFraction && damage > 0 && attacker.currentHp < attacker.stats.hp) {
    const drainHeal = Math.max(1, Math.floor(damage * move.drainFraction));
    const prevAttackerHp = attacker.currentHp;
    attacker.currentHp = Math.min(attacker.stats.hp, attacker.currentHp + drainHeal);
    const actualDrained = attacker.currentHp - prevAttackerHp;
    events.push({
      type: 'HEAL',
      targetId: attacker.uid,
      healedAmount: actualDrained,
      remainingHp: attacker.currentHp,
    });
    events.push({
      type: 'MESSAGE',
      text:
        move.id === 'dreameater'
          ? `${defender.nickname}'s dream was eaten!`
          : `${attacker.nickname} sucked energy from ${defender.nickname}!`,
    });
  }

  // Recoil Effect (Double-Edge, Take Down, Submission, Struggle)
  if (move.recoilFraction && damage > 0 && attacker.currentHp > 0) {
    const recoilDamage = Math.max(1, Math.floor(damage * move.recoilFraction));
    attacker.currentHp = Math.max(0, attacker.currentHp - recoilDamage);
    events.push({
      type: 'DAMAGE',
      targetId: attacker.uid,
      damage: recoilDamage,
      remainingHp: attacker.currentHp,
      effectiveness: 1,
      isCritical: false,
    });
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} is hit with recoil!`,
    });
    if (attacker.currentHp === 0) {
      events.push({ type: 'FAINT', targetId: attacker.uid });
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} fainted!` });
    }
  }

  // 9. Secondary Stat Stage Effect on Damaging Moves (e.g. TM31 Mud-Slap accuracy drop)
  if (
    move.statChanges &&
    move.category !== 'Status' &&
    defender.currentHp > 0 &&
    effectiveness > 0 &&
    !(move.statChanges.target === 'foe' && hitSubstitute)
  ) {
    const targetPkmn = move.statChanges.target === 'self' ? attacker : defender;
    const delta = move.statChanges.stages;
    // Mist silently blocks opponent secondary stat drops (CheckMist checks EFFECT_*_DOWN_HIT)
    if (move.statChanges.target === 'foe' && delta < 0 && isMistActive(defenderVolatile)) {
      // blocked by Mist
    } else {
      if (!targetPkmn.statStages) {
        targetPkmn.statStages = PokemonFactory.createDefaultStatStages();
      }
      const stat = move.statChanges.stat;
      const currentStage = targetPkmn.statStages[stat];
      const nextStage = Math.max(-6, Math.min(6, currentStage + delta));
      const statLabel = statLabels[stat];

      if (nextStage !== currentStage) {
        targetPkmn.statStages[stat] = nextStage;
        events.push({
          type: 'STAT_CHANGE',
          targetId: targetPkmn.uid,
          stat,
          stages: delta,
        });
        const changeText =
          delta >= 2 ? 'sharply rose!' : delta === 1 ? 'rose!' : delta <= -2 ? 'harshly fell!' : 'fell!';
        events.push({
          type: 'MESSAGE',
          text: `${targetPkmn.nickname}'s ${statLabel} ${changeText}`,
        });
      }
    }
  }

  // 10. Secondary Status Effect Check (e.g. Ember 10% Burn, Spark 30% Paralysis)
  if (
    move.secondaryStatus &&
    defender.currentHp > 0 &&
    defender.status === 'NONE' &&
    effectiveness > 0 &&
    !hitSubstitute &&
    !isSafeguardActive(defenderScreens)
  ) {
    const sec = move.secondaryStatus;
    const isImmuneFireBurn = sec.status === 'BRN' && defender.types.includes('Fire');
    const isImmuneElecPar = sec.status === 'PAR' && defender.types.includes('Electric');
    const isImmunePoison = sec.status === 'PSN' && defender.types.includes('Poison');
    const isImmuneFreeze =
      sec.status === 'FRZ' &&
      (defender.types.includes('Ice') || isFreezeBlockedByWeather(weather));

    if (!isImmuneFireBurn && !isImmuneElecPar && !isImmunePoison && !isImmuneFreeze && Math.random() < sec.chance) {
      defender.status = sec.status;
      events.push({
        type: 'STATUS',
        targetId: defender.uid,
        status: sec.status,
      });
      const secMsg =
        sec.status === 'BRN'
          ? `${defender.nickname} was burned!`
          : sec.status === 'PSN'
          ? `${defender.nickname} was poisoned!`
          : `${defender.nickname} is paralyzed! It may be unable to move!`;
      events.push({
        type: 'MESSAGE',
        text: secMsg,
      });
    }
  }

  // Hyper Beam: must recharge next turn (Gen 2 sets SUBSTATUS_RECHARGE on hit or miss)
  handleRechargeAfterMove(attackerVolatile, move);

  // Wrap-family partial trapping (Bind, Wrap, Fire Spin, Clamp, Whirlpool)
  tryApplyWrapTrap(attacker, defender, move, events, defenderVolatile, effectiveness, hitSubstitute);

  // Rapid Spin hazard clearing (Leech Seed, Spikes, Wrap)
  applyRapidSpinClear(attacker, defender, move, events, attackerVolatile, attackerScreens, effectiveness);

  // 10b. Secondary Volatile Effects (Flinch, King's Rock Flinch & Confusion on damaging moves)
  if (!hitSubstitute && defender.currentHp > 0 && effectiveness > 0 && defenderVolatile) {
    if (move.flinchChance) {
      tryApplyFlinch(defender, move, defenderVolatile, wentFirst);
    }
    tryApplyKingsRockFlinch(attacker, defender, defenderVolatile, wentFirst);
    if (move.confusionChance && Math.random() < move.confusionChance) {
      tryInflictConfusion(defender, defenderVolatile, events, {
        isSecondary: true,
        safeguardActive: isSafeguardActive(defenderScreens),
      });
    }
  }

  // 10c. Thief held-item steal (thief.asm)
  if (move.id === 'thief' && defender.currentHp >= 0) {
    tryThiefSteal(attacker, defender, events, hitSubstitute, effectiveness);
  }

  // 11. Destiny Bond check (skipped for Selfdestruct/Explosion which clear defender's Destiny Bond)
  if (!isSelfdestructMove(move.id)) {
    tryTriggerDestinyBond(attacker, defender, defenderVolatile, events);
  }
}
