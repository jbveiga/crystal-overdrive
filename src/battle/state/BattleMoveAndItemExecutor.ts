/**
 * @fileoverview BattleMoveAndItemExecutor domain module implementation.
 * @module battle/state/BattleMoveAndItemExecutor
 * @role BattleMoveAndItemExecutor Component
 * @exports SPREAD_MOVE_IDS, STAT_LABELS, getWeatherDamageMultiplier
 * @layer battle
 * @sections L1-15: Micro-Header & Imports | L16-261: Implementation | L262-522: Handlers & Exports
 */

import type { MoveData, PokemonInstance, PokemonType, StatId } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';
import { EffectivenessHelper } from '../EffectivenessHelper';
import { PokemonFactory } from '../PokemonFactory';
import { executeBeatUp, psywaveDamage, resolveVariablePower } from './VariablePowerMoves';
import { executeCounter, executeOhko, isCounterMove, OHKO_MOVE_IDS, type HitRecord } from './OhkoAndCounterMoves';
import { executeMultiHitMove } from './MultiHitMoves';
import {
  checkVolatileTurnBlockers,
  getVolatile,
  tryApplyFlinch,
  tryInflictConfusion,
  type VolatileState,
} from './VolatileStatus';
import {
  consumeLockOnGuaranteedHit,
  executeFieldOrSupportMove,
  FIELD_AND_SUPPORT_MOVE_IDS,
  isMistActive,
  isSafeguardActive,
  SELF_OR_FIELD_SUPPORT_MOVE_IDS,
  type SideScreensState,
} from './FieldAndSupportMoves';
import {
  applyRolloutOnHit,
  checkSemiInvulnerableMiss,
  clearMultiTurnOnCantMove,
  clearRolloutOnMiss,
  getSemiInvulnerableDamageMultiplier,
  handleChargeTurn,
  handleDefenseCurlUsed,
  handleRampageBeforeAttack,
  handleRechargeAfterMove,
  handleRechargeBeforeTurn,
} from './MultiTurnMoves';

export const SPREAD_MOVE_IDS: Set<string> = new Set([
  'surf',
  'earthquake',
  'razorleaf',
  'icywind',
  'rockslide',
  'mudslap',
  'swift',
]);

export const STAT_LABELS: Record<StatId, string> = {
  atk: 'Attack',
  def: 'Defense',
  spa: 'Sp. Atk',
  spd: 'Sp. Def',
  spe: 'Speed',
  acc: 'Accuracy',
  eva: 'Evasion',
};

/**
 * Calculates the weather damage multiplier (Sun boosts Fire / reduces Water; Rain boosts Water / reduces Fire).
 */
export function getWeatherDamageMultiplier(
  moveType: PokemonType,
  weather: StadiumWeather = 'NONE'
): number {
  if (weather === 'SUN') {
    if (moveType === 'Fire') return 1.5;
    if (moveType === 'Water') return 0.5;
  } else if (weather === 'RAIN') {
    if (moveType === 'Water') return 1.5;
    if (moveType === 'Fire') return 0.5;
  }
  return 1.0;
}

export {
  type EndOfTurnResidualsParams,
  applyEndOfTurnResiduals,
  applyBattleItemEffect,
} from './BattleItemAndResidualExecutor';

export interface ExecuteMoveParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  spreadMultiplier?: number;
  furyCutterStreaks: Map<string, number>;
  weather?: StadiumWeather;
  /** The attacker's whole team, for Beat Up. Absent for a wild Pokémon. */
  attackerParty?: PokemonInstance[];
  /** The hit the attacker took earlier this turn, for Counter and Mirror Coat. */
  hitTaken?: HitRecord;
  /** Per-battle volatile status state (flinch, confusion) keyed by combatant uid. */
  volatiles?: Map<string, VolatileState>;
  /** True if the attacker is acting before the defender this turn (required to flinch). */
  wentFirst?: boolean;
  /** Active side screens (Reflect, Light Screen, Safeguard) for the attacker's side. */
  attackerScreens?: SideScreensState;
  /** Active side screens (Reflect, Light Screen, Safeguard) for the defender's side. */
  defenderScreens?: SideScreensState;
  /** All active combatants on the field (for Haze resetting everyone in singles/doubles). */
  allCombatants?: PokemonInstance[];
}

/**
 * Executes a combat move (sleep/flinch/confusion/paralysis check, attack declaration, accuracy, stat changes, status, damage, secondary effects).
 */
export function executeMove({
  attacker,
  defender,
  move,
  events,
  spreadMultiplier = 1.0,
  furyCutterStreaks,
  weather = 'NONE',
  attackerParty,
  hitTaken,
  volatiles,
  wentFirst = false,
  attackerScreens,
  defenderScreens,
  allCombatants,
}: ExecuteMoveParams): void {
  const attackerVolatile = volatiles ? getVolatile(volatiles, attacker.uid) : undefined;
  const defenderVolatile = volatiles ? getVolatile(volatiles, defender.uid) : undefined;

  // 0. Recharge Check (SUBSTATUS_RECHARGE runs before sleep/flinch/confusion/paralysis in pokecrystal)
  if (handleRechargeBeforeTurn(attacker, attackerVolatile, events, furyCutterStreaks)) {
    return;
  }

  // 1. Sleep Check
  if (attacker.status === 'SLP') {
    if (attacker.sleepTurns === undefined) {
      attacker.sleepTurns = 2;
    }
    if (attacker.sleepTurns > 0) {
      attacker.sleepTurns--;
      clearMultiTurnOnCantMove(attackerVolatile, attacker.uid, furyCutterStreaks);
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname} is fast asleep.`,
      });
      return;
    } else {
      attacker.status = 'NONE';
      clearMultiTurnOnCantMove(attackerVolatile, attacker.uid, furyCutterStreaks);
      events.push({
        type: 'STATUS',
        targetId: attacker.uid,
        status: 'NONE',
      });
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname} woke up!`,
      });
    }
  }

  // 1b. Volatile Status Check (Flinch -> Confusion, matching pokecrystal CheckPlayerTurn/CheckEnemyTurn)
  if (attackerVolatile && checkVolatileTurnBlockers(attacker, attackerVolatile, events)) {
    furyCutterStreaks.set(attacker.uid, 0);
    return;
  }

  // 2. Full Paralysis Check (25% chance to skip turn)
  if (attacker.status === 'PAR' && Math.random() < 0.25) {
    clearMultiTurnOnCantMove(attackerVolatile, attacker.uid, furyCutterStreaks);
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} is paralyzed! It can't move!`,
    });
    return;
  }

  // 2b. Two-turn Charging Moves (Fly, Dig, Solar Beam, Skull Bash, Sky Attack, Razor Wind)
  if (attackerVolatile && handleChargeTurn(attacker, attackerVolatile, move, weather, events)) {
    if (move.id !== 'furycutter') {
      furyCutterStreaks.set(attacker.uid, 0);
    }
    return;
  }

  // 3. Announce Attack
  events.push({
    type: 'ATTACK',
    attackerId: attacker.uid,
    defenderId: defender.uid,
    moveName: move.name,
    moveType: move.type,
    moveCategory: move.category,
  });
  events.push({
    type: 'MESSAGE',
    text: `${attacker.nickname} used ${move.name}!`,
  });

  if (move.id !== 'furycutter') {
    furyCutterStreaks.set(attacker.uid, 0);
  }

  // 3b. Rampage Start/Continue (Outrage, Thrash, Petal Dance) before hit check (matches effects.asm)
  if (attackerVolatile) {
    handleRampageBeforeAttack(
      attacker,
      attackerVolatile,
      move,
      events,
      Math.random,
      isSafeguardActive(attackerScreens)
    );
  }

  // Lock-On / Mind Reader guaranteed hit check (consumes SUBSTATUS_LOCK_ON on defender)
  const lockedOnHit = consumeLockOnGuaranteedHit(defenderVolatile, move);

  // One-hit KOs have their own level rule and accuracy roll (still blocked by semi-invulnerability unless Fissure vs Underground or Lock-On)
  if (OHKO_MOVE_IDS.has(move.id)) {
    if (!lockedOnHit && checkSemiInvulnerableMiss(defenderVolatile, move)) {
      events.push({ type: 'MISS', attackerId: attacker.uid });
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s attack missed!` });
      return;
    }
    executeOhko(attacker, defender, move, events);
    return;
  }

  // 4. Accuracy & Evasion Check (Self/field status moves and Swift never miss, except semi-invulnerability)
  const isSelfStatus =
    move.category === 'Status' &&
    (move.statChanges?.target === 'self' ||
      move.healFraction !== undefined ||
      move.isRest ||
      SELF_OR_FIELD_SUPPORT_MOVE_IDS.has(move.id));
  if (!isSelfStatus && !lockedOnHit && checkSemiInvulnerableMiss(defenderVolatile, move)) {
    furyCutterStreaks.set(attacker.uid, 0);
    clearRolloutOnMiss(attackerVolatile, move);
    handleRechargeAfterMove(attackerVolatile, move);
    events.push({ type: 'MISS', attackerId: attacker.uid });
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname}'s attack missed!`,
    });
    return;
  }
  if (!isSelfStatus && !lockedOnHit && move.id !== 'swift') {
    const accStage = attacker.statStages?.acc ?? 0;
    const evaStage = defender.statStages?.eva ?? 0;
    // Foresight: when target is identified and target's evasion >= attacker's accuracy, ignore acc/eva check
    // (matches effect_commands.asm:1780-1786).
    const foresightBypassesEva = Boolean(defenderVolatile?.identified && evaStage >= accStage);
    const accMult = DamageCalculator.getAccEvaStageMultiplier(accStage);
    const evaMult = DamageCalculator.getAccEvaStageMultiplier(evaStage);
    const hitChance = foresightBypassesEva
      ? move.accuracy / 100
      : (move.accuracy / 100) * (accMult / evaMult);

    if (Math.random() > hitChance) {
      furyCutterStreaks.set(attacker.uid, 0);
      clearRolloutOnMiss(attackerVolatile, move);
      handleRechargeAfterMove(attackerVolatile, move);
      events.push({ type: 'MISS', attackerId: attacker.uid });
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname}'s attack missed!`,
      });
      return;
    }
  }

  // 4b. Field, Screen, and Support Moves (Reflect, Light Screen, Safeguard, Mist, Haze, Focus Energy, Foresight, Lock-On/Mind Reader)
  if (
    FIELD_AND_SUPPORT_MOVE_IDS.has(move.id) &&
    executeFieldOrSupportMove({
      attacker,
      defender,
      move,
      events,
      attackerVolatile,
      defenderVolatile,
      attackerScreens,
      allCombatants,
    })
  ) {
    return;
  }

  // 5. Trapping move check (e.g. Mean Look)
  if (move.trapsTarget) {
    defender.isTrapped = true;
    events.push({
      type: 'MESSAGE',
      text: `${defender.nickname} can no longer escape!`,
    });
    return;
  }

  // 6. Stat Stage Modification move check (e.g. Leer, Growl, Tail Whip, Sand-Attack, Defense Curl)
  if (move.statChanges && move.category === 'Status') {
    const targetPkmn = move.statChanges.target === 'self' ? attacker : defender;
    const delta = move.statChanges.stages;
    // Mist blocks opponent stat-lowering moves (CheckMist in engine/battle/effect_commands.asm)
    if (move.statChanges.target === 'foe' && delta < 0 && isMistActive(defenderVolatile)) {
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname}'s protected by Mist.`,
      });
      return;
    }
    if (!targetPkmn.statStages) {
      targetPkmn.statStages = PokemonFactory.createDefaultStatStages();
    }
    const stat = move.statChanges.stat;
    const currentStage = targetPkmn.statStages[stat];
    const nextStage = Math.max(-6, Math.min(6, currentStage + delta));
    const statLabel = STAT_LABELS[stat];

    if (nextStage === currentStage) {
      const limitWord = delta > 0 ? 'higher' : 'lower';
      events.push({
        type: 'MESSAGE',
        text: `${targetPkmn.nickname}'s ${statLabel} won't go any ${limitWord}!`,
      });
    } else {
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
    // Defense Curl marks the user as curled (doubles Rollout damage until switch-out)
    handleDefenseCurlUsed(attackerVolatile, move);
    // Swagger: raise target Attack +2, then confuse (even if Attack was already +6; matching pokecrystal Swagger)
    if (move.inflictsConfusion && defenderVolatile) {
      tryInflictConfusion(targetPkmn, defenderVolatile, events, {
        isSecondary: true,
        safeguardActive: isSafeguardActive(defenderScreens),
      });
    }
    return;
  }

  // 6b. Self-Healing & Rest Moves (Synthesis, Morning Sun, Moonlight, Recover, Soft-Boiled, Milk Drink, Rest)
  if (move.healFraction !== undefined || move.isRest) {
    if (move.isRest) {
      if (attacker.currentHp >= attacker.stats.hp) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return;
      }
      attacker.currentHp = attacker.stats.hp;
      attacker.status = 'SLP';
      attacker.sleepTurns = 2;
      events.push({ type: 'STATUS', targetId: attacker.uid, status: 'SLP' });
      events.push({
        type: 'HEAL',
        targetId: attacker.uid,
        healedAmount: attacker.stats.hp,
        remainingHp: attacker.currentHp,
      });
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} went to sleep and became healthy!` });
      return;
    }

    if (attacker.currentHp >= attacker.stats.hp) {
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s HP is full!` });
      return;
    }

    let healMult = move.healFraction ?? 0.5;
    if (move.isWeatherHeal) {
      if (weather === 'SUN') healMult = 2 / 3;
      else if (weather === 'RAIN' || weather === 'SANDSTORM') healMult = 1 / 4;
      else healMult = 1 / 2;
    }

    const healAmount = Math.max(1, Math.floor(attacker.stats.hp * healMult));
    const prevHp = attacker.currentHp;
    attacker.currentHp = Math.min(attacker.stats.hp, attacker.currentHp + healAmount);
    const actualHealed = attacker.currentHp - prevHp;

    events.push({
      type: 'HEAL',
      targetId: attacker.uid,
      healedAmount: actualHealed,
      remainingHp: attacker.currentHp,
    });
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname}'s HP was restored!`,
    });
    return;
  }

  // 7. Status move check (e.g. Thunder Wave, Hypnosis, Poison Powder)
  if (move.inflictsStatus) {
    if (isSafeguardActive(defenderScreens)) {
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname} is protected by Safeguard!`,
      });
      return;
    }
    const typeMult = EffectivenessHelper.calculateMultiplier(move.type, defender.types);
    if (typeMult === 0) {
      events.push({
        type: 'MESSAGE',
        text: `It doesn't affect ${defender.nickname}...`,
      });
      return;
    }
    if (defender.status !== 'NONE') {
      events.push({
        type: 'MESSAGE',
        text: 'But it failed!',
      });
      return;
    }

    defender.status = move.inflictsStatus;
    if (move.inflictsStatus === 'SLP') {
      defender.sleepTurns = 1 + Math.floor(Math.random() * 2);
    }
    events.push({
      type: 'STATUS',
      targetId: defender.uid,
      status: move.inflictsStatus,
    });
    const statusTextMap: Record<string, string> = {
      PAR: 'is paralyzed! It may be unable to move!',
      SLP: 'fell asleep!',
      PSN: 'was poisoned!',
      BRN: 'was burned!',
    };
    events.push({
      type: 'MESSAGE',
      text: `${defender.nickname} ${statusTextMap[move.inflictsStatus] || 'was afflicted!'}`,
    });
    return;
  }

  // 7a. Pure Confusion Moves (Supersonic, Confuse Ray, Sweet Kiss)
  if (move.category === 'Status' && move.inflictsConfusion && defenderVolatile) {
    tryInflictConfusion(defender, defenderVolatile, events, {
      isSecondary: false,
      safeguardActive: isSafeguardActive(defenderScreens),
    });
    return;
  }

  // 7b. Guard against unhandled pure Status moves falling through to damage calculation
  if (move.category === 'Status' && move.power <= 0) {
    events.push({ type: 'MESSAGE', text: 'But nothing happened!' });
    return;
  }

  // 7c. Beat Up strikes once per team member
  if (move.id === 'beatup') {
    executeBeatUp(attacker, defender, move, attackerParty, events);
    return;
  }

  if (isCounterMove(move.id)) {
    executeCounter(defender, move, hitTaken, events);
    return;
  }

  // 8. Calculate & Apply Direct Damage (including TM49 Fury Cutter consecutive streak doubling, Weather & Spread modifiers)
  const resolvedMove = resolveVariablePower(attacker, defender, move, events);
  if (!resolvedMove) return;
  let effectiveMove = resolvedMove;
  if (move.id === 'furycutter') {
    const streak = furyCutterStreaks.get(attacker.uid) ?? 0;
    const scaledPower = Math.min(160, move.power * Math.pow(2, streak));
    effectiveMove = { ...move, power: scaledPower };
    furyCutterStreaks.set(attacker.uid, Math.min(4, streak + 1));
  }

  const weatherMult = getWeatherDamageMultiplier(effectiveMove.type, weather);
  const totalPowerMult = weatherMult * spreadMultiplier;
  if (totalPowerMult !== 1.0 && effectiveMove.power > 0) {
    effectiveMove = {
      ...effectiveMove,
      power: Math.max(1, Math.round(effectiveMove.power * totalPowerMult)),
    };
  }

  let result: ReturnType<typeof DamageCalculator.calculate>;

  if (move.multiHit) {
    result = executeMultiHitMove(attacker, defender, effectiveMove, move.multiHit, events);
  } else {
    result = DamageCalculator.calculate(attacker, defender, effectiveMove, {
      reflectActive: Boolean(defenderScreens && defenderScreens.reflectTurns > 0),
      lightScreenActive: Boolean(defenderScreens && defenderScreens.lightScreenTurns > 0),
      focusEnergyActive: Boolean(attackerVolatile?.focusEnergy),
      defenderIdentified: Boolean(defenderVolatile?.identified),
    });

    // Double damage for Gust/Twister vs Flying and Earthquake/Magnitude vs Underground
    const semiInvulnMult = getSemiInvulnerableDamageMultiplier(defenderVolatile, move);
    if (semiInvulnMult !== 1 && result.damage > 0) {
      result = {
        ...result,
        damage: Math.min(65535, result.damage * semiInvulnMult),
      };
    }

    // Rollout consecutive hit doubling + Defense Curl bonus (rollout.asm)
    if (move.id === 'rollout' && attackerVolatile) {
      result = {
        ...result,
        damage: applyRolloutOnHit(attackerVolatile, move, result.damage),
      };
    }

    // Fixed Damage Overrides (Night Shade, Seismic Toss, Dragon Rage, Sonic Boom, Super Fang)
    if (move.fixedDamage !== undefined) {
      let fixVal = 0;
      if (move.fixedDamage === 'level') {
        fixVal = attacker.level || 50;
      } else if (move.fixedDamage === 'half_current_hp') {
        fixVal = Math.max(1, Math.floor(defender.currentHp / 2));
      } else if (move.fixedDamage === 'psywave') {
        fixVal = psywaveDamage(attacker.level);
      } else if (typeof move.fixedDamage === 'number') {
        fixVal = move.fixedDamage;
      }
      result = {
        damage: fixVal,
        effectiveness: 1,
        isCritical: false,
        isStab: false,
      };
    }

    defender.currentHp = Math.max(0, defender.currentHp - result.damage);

    events.push({
      type: 'DAMAGE',
      targetId: defender.uid,
      damage: result.damage,
      remainingHp: defender.currentHp,
      effectiveness: result.effectiveness,
      isCritical: result.isCritical,
    });

    if (result.isCritical) {
      events.push({ type: 'MESSAGE', text: 'A critical hit!' });
    }

    if (result.effectiveness >= 2) {
      events.push({ type: 'MESSAGE', text: "It's super effective!" });
    } else if (result.effectiveness > 0 && result.effectiveness < 1) {
      events.push({ type: 'MESSAGE', text: "It's not very effective..." });
    } else if (result.effectiveness === 0) {
      events.push({ type: 'MESSAGE', text: `It doesn't affect ${defender.nickname}...` });
    }
  }

  // Drain Effect (Absorb, Mega Drain, Giga Drain, Leech Life, Dream Eater)
  if (move.drainFraction && result.damage > 0 && attacker.currentHp < attacker.stats.hp) {
    const drainHeal = Math.max(1, Math.floor(result.damage * move.drainFraction));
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
      text: `${attacker.nickname} sucked energy from ${defender.nickname}!`,
    });
  }

  // Recoil Effect (Double-Edge, Take Down, Submission, Struggle)
  if (move.recoilFraction && result.damage > 0 && attacker.currentHp > 0) {
    const recoilDamage = Math.max(1, Math.floor(result.damage * move.recoilFraction));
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
    result.effectiveness > 0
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
      const statLabel = STAT_LABELS[stat];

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
    result.effectiveness > 0 &&
    !isSafeguardActive(defenderScreens)
  ) {
    const sec = move.secondaryStatus;
    const isImmuneFireBurn = sec.status === 'BRN' && defender.types.includes('Fire');
    const isImmuneElecPar = sec.status === 'PAR' && defender.types.includes('Electric');
    const isImmunePoison = sec.status === 'PSN' && defender.types.includes('Poison');

    if (!isImmuneFireBurn && !isImmuneElecPar && !isImmunePoison && Math.random() < sec.chance) {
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

  // 10b. Secondary Volatile Effects (Flinch & Confusion on damaging moves)
  if (defender.currentHp > 0 && result.effectiveness > 0 && defenderVolatile) {
    if (move.flinchChance) {
      tryApplyFlinch(defender, move, defenderVolatile, wentFirst);
    }
    if (move.confusionChance && Math.random() < move.confusionChance) {
      tryInflictConfusion(defender, defenderVolatile, events, {
        isSecondary: true,
        safeguardActive: isSafeguardActive(defenderScreens),
      });
    }
  }
}


