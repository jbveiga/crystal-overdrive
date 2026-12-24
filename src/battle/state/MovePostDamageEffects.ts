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
import { applySelfdestructUserFaint, isSelfdestructMove, tryTriggerDestinyBond } from './SpecialOutcomeMoves';
import { tryThiefSteal } from './DisruptionAndSwitchMoves';
import { tryApplyKingsRockFlinch } from './HeldItemEffects';

export interface EmitDirectHitOutcomeParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  appliedDamage: number;
  endured: boolean;
  focusBandTriggered: boolean;
  isCritical: boolean;
  effectiveness: number;
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  onPayDay?: (coins: number) => void;
}

/**
 * Emits direct-hit DAMAGE, survival/crit/effectiveness messages, Selfdestruct recoil,
 * Pay Day coin scatter, and opponent RAGE building.
 */
export function emitDirectHitOutcome({
  attacker,
  defender,
  move,
  events,
  appliedDamage,
  endured,
  focusBandTriggered,
  isCritical,
  effectiveness,
  attackerVolatile,
  defenderVolatile,
  onPayDay,
}: EmitDirectHitOutcomeParams): void {
  events.push({
    type: 'DAMAGE',
    targetId: defender.uid,
    damage: appliedDamage,
    remainingHp: defender.currentHp,
    effectiveness,
    isCritical,
  });

  if (endured) {
    events.push({ type: 'MESSAGE', text: `${defender.nickname} ENDURED the hit!` });
  } else if (focusBandTriggered) {
    events.push({ type: 'MESSAGE', text: `${defender.nickname} hung on with FOCUS BAND!` });
  }

  if (isCritical) {
    events.push({ type: 'MESSAGE', text: 'A critical hit!' });
  }

  if (effectiveness >= 2) {
    events.push({ type: 'MESSAGE', text: "It's super effective!" });
  } else if (effectiveness > 0 && effectiveness < 1) {
    events.push({ type: 'MESSAGE', text: "It's not very effective..." });
  } else if (effectiveness === 0) {
    events.push({ type: 'MESSAGE', text: `It doesn't affect ${defender.nickname}...` });
  }

  if (isSelfdestructMove(move.id)) {
    applySelfdestructUserFaint(attacker, attackerVolatile, defenderVolatile, events);
  }

  // Pay Day (engine/battle/move_effects/pay_day.asm): scatters 2 * user's level coins
  if (move.id === 'payday') {
    const coins = Math.max(0, (attacker.level || 1) * 2);
    onPayDay?.(coins);
    events.push({ type: 'MESSAGE', text: 'Coins scattered everywhere!' });
  }

  // BuildOpponentRageSetting (effect_commands.asm:2425-2449)
  if (defenderVolatile?.rageActive && defender.currentHp > 0 && defenderVolatile.rageCounter < 255) {
    defenderVolatile.rageCounter++;
    events.push({ type: 'MESSAGE', text: `${defender.nickname}'s RAGE is building!` });
  }
}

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

  // 9. Secondary Stat Stage Effect on Damaging Moves (e.g. Mud-Slap 100%, Iron Tail 30%, Octazooka 50%)
  if (
    move.statChanges &&
    move.category !== 'Status' &&
    defender.currentHp > 0 &&
    effectiveness > 0 &&
    !(move.statChanges.target === 'foe' && hitSubstitute) &&
    Math.random() < (move.statChanges.chance ?? 1)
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

  // 9b. AncientPower all-stats-up secondary boost (EFFECT_ALL_UP_HIT: 10% +1 to atk/def/spa/spd/spe)
  if (
    move.allStatsUpChance &&
    defender.currentHp > 0 &&
    effectiveness > 0 &&
    attacker.currentHp > 0 &&
    Math.random() < move.allStatsUpChance
  ) {
    if (!attacker.statStages) {
      attacker.statStages = PokemonFactory.createDefaultStatStages();
    }
    const allStats: StatId[] = ['atk', 'def', 'spa', 'spd', 'spe'];
    for (const stat of allStats) {
      const currentStage = attacker.statStages[stat];
      if (currentStage < 6) {
        attacker.statStages[stat] = currentStage + 1;
        events.push({
          type: 'STAT_CHANGE',
          targetId: attacker.uid,
          stat,
          stages: 1,
        });
        events.push({
          type: 'MESSAGE',
          text: `${attacker.nickname}'s ${statLabels[stat]} rose!`,
        });
      }
    }
  }

  // 10. Secondary Status Effect Check (e.g. Ember 10% Burn, Spark 30% Paralysis, Ice Beam 10% Freeze)
  const resolvedSecondaryStatus =
    move.secondaryStatus ??
    (move.triAttackChance
      ? {
          status: (['PAR', 'FRZ', 'BRN'] as const)[Math.floor(Math.random() * 3)],
          chance: move.triAttackChance,
        }
      : undefined);

  if (
    resolvedSecondaryStatus &&
    defender.currentHp > 0 &&
    defender.status === 'NONE' &&
    effectiveness > 0 &&
    !hitSubstitute &&
    !isSafeguardActive(defenderScreens)
  ) {
    const sec = resolvedSecondaryStatus;
    const isImmuneFireBurn = sec.status === 'BRN' && defender.types.includes('Fire');
    const isImmuneElecPar = sec.status === 'PAR' && defender.types.includes('Electric');
    const isImmunePoison = sec.status === 'PSN' && defender.types.includes('Poison');
    const isImmuneFreeze =
      sec.status === 'FRZ' &&
      (defender.types.includes('Ice') || isFreezeBlockedByWeather(weather));

    if (!isImmuneFireBurn && !isImmuneElecPar && !isImmunePoison && !isImmuneFreeze && Math.random() < sec.chance) {
      defender.status = sec.status;
      if (sec.status === 'FRZ' && defenderVolatile) {
        defenderVolatile.justGotFrozen = true;
      }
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
          : sec.status === 'FRZ'
          ? `${defender.nickname} was frozen solid!`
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
