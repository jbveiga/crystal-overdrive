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
import { checkVolatileTurnBlockers, getVolatile, tryInflictConfusion, type VolatileState } from './VolatileStatus';
import { applyPostDamageEffects } from './MovePostDamageEffects';
import { consumeLockOnGuaranteedHit, executeFieldOrSupportMove, FIELD_AND_SUPPORT_MOVE_IDS, isMistActive, isSafeguardActive, SELF_OR_FIELD_SUPPORT_MOVE_IDS, type SideScreensState } from './FieldAndSupportMoves';
import { applyRolloutOnHit, checkSemiInvulnerableMiss, clearMultiTurnOnCantMove, clearRolloutOnMiss, getSemiInvulnerableDamageMultiplier, handleChargeTurn, handleDefenseCurlUsed, handleRampageBeforeAttack, handleRechargeAfterMove, handleRechargeBeforeTurn } from './MultiTurnMoves';
import { applyDamageWithSubstituteAndEndure, checkDefenderProtected, executeProtectEndureOrSubstitute, hasActiveSubstitute, PROTECT_ENDURE_SUBSTITUTE_MOVE_IDS, resetProtectCountIfOtherMove } from './ProtectAndSubstituteMoves';
import { executeResidualOrHazardMove, RESIDUAL_AND_HAZARD_MOVE_IDS, SELF_OR_FIELD_HAZARD_MOVE_IDS } from './ResidualAndHazardMoves';
import { executeWeatherMove, getThunderWeatherAccuracy, getWeatherDamageMultiplier, isFreezeBlockedByWeather, WEATHER_MOVE_IDS, type WeatherState } from './WeatherMoves';
import { applyJumpKickCrash, applySelfdestructUserFaint, checkDreamEaterCanHit, clearDestinyBond, executeSpecialOutcomeMove, isSelfdestructMove, SPECIAL_OUTCOME_MOVE_IDS, SPECIAL_OUTCOME_SELF_STATUS_IDS } from './SpecialOutcomeMoves';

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

export { getWeatherDamageMultiplier };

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
  /** Mutable active battle weather state (for Rain Dance, Sunny Day, Sandstorm). */
  weatherState?: WeatherState;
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
  weatherState,
  attackerParty,
  hitTaken,
  volatiles,
  wentFirst = false,
  attackerScreens,
  defenderScreens,
  allCombatants,
}: ExecuteMoveParams): void {
  const activeWeather = weatherState?.weather ?? weather;
  const attackerVolatile = volatiles ? getVolatile(volatiles, attacker.uid) : undefined;
  const defenderVolatile = volatiles ? getVolatile(volatiles, defender.uid) : undefined;

  // Clear attacker's previous-turn Destiny Bond once its new turn begins
  clearDestinyBond(attackerVolatile);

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
      if (attackerVolatile) attackerVolatile.nightmare = false;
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
  if (attackerVolatile && handleChargeTurn(attacker, attackerVolatile, move, activeWeather, events)) {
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
  resetProtectCountIfOtherMove(attackerVolatile, move.id);

  // 3a. Protect, Detect, Endure, and Substitute (self-targeting; bypass Protect/accuracy/semi-invulnerability)
  if (
    PROTECT_ENDURE_SUBSTITUTE_MOVE_IDS.has(move.id) &&
    executeProtectEndureOrSubstitute({
      attacker,
      move,
      events,
      attackerVolatile,
      wentFirst,
    })
  ) {
    return;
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

  // Self/field status moves never check Protect, Lock-On, semi-invulnerability, or accuracy
  const isSelfStatus =
    move.category === 'Status' &&
    (move.statChanges?.target === 'self' ||
      move.healFraction !== undefined ||
      move.isRest ||
      SELF_OR_FIELD_SUPPORT_MOVE_IDS.has(move.id) ||
      SELF_OR_FIELD_HAZARD_MOVE_IDS.has(move.id) ||
      WEATHER_MOVE_IDS.has(move.id) ||
      SPECIAL_OUTCOME_SELF_STATUS_IDS.has(move.id));

  // Protect/Detect check (.Protect in engine/battle/effect_commands.asm: runs before Lock-On, OHKO & accuracy)
  if (!isSelfStatus && checkDefenderProtected(defender, defenderVolatile, events)) {
    furyCutterStreaks.set(attacker.uid, 0);
    clearRolloutOnMiss(attackerVolatile, move);
    return;
  }

  // Dream Eater requires sleeping target without Substitute (effect_commands.asm:1630, 1698)
  if (move.id === 'dreameater' && !checkDreamEaterCanHit(defender, defenderVolatile, events)) {
    return;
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
    executeOhko(attacker, defender, move, events, defenderVolatile);
    return;
  }

  // 4. Accuracy & Evasion Check (Self/field status moves and Swift never miss, except semi-invulnerability)
  if (!isSelfStatus && !lockedOnHit && checkSemiInvulnerableMiss(defenderVolatile, move)) {
    furyCutterStreaks.set(attacker.uid, 0);
    clearRolloutOnMiss(attackerVolatile, move);
    handleRechargeAfterMove(attackerVolatile, move);
    events.push({ type: 'MISS', attackerId: attacker.uid });
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname}'s attack missed!`,
    });
    if (isSelfdestructMove(move.id)) {
      applySelfdestructUserFaint(attacker, attackerVolatile, defenderVolatile, events);
    }
    applyJumpKickCrash(attacker, defender, move, events, {
      reflectActive: Boolean(defenderScreens && defenderScreens.reflectTurns > 0),
      lightScreenActive: Boolean(defenderScreens && defenderScreens.lightScreenTurns > 0),
      focusEnergyActive: Boolean(attackerVolatile?.focusEnergy),
      defenderIdentified: Boolean(defenderVolatile?.identified),
    });
    return;
  }
  const thunderWeatherAcc = getThunderWeatherAccuracy(move.id, move.accuracy, activeWeather);
  if (!isSelfStatus && !lockedOnHit && move.id !== 'swift' && thunderWeatherAcc !== 'ALWAYS_HIT') {
    const accStage = attacker.statStages?.acc ?? 0;
    const evaStage = defender.statStages?.eva ?? 0;
    // Foresight: when target is identified and target's evasion >= attacker's accuracy, ignore acc/eva check
    // (matches effect_commands.asm:1780-1786).
    const foresightBypassesEva = Boolean(defenderVolatile?.identified && evaStage >= accStage);
    const accMult = DamageCalculator.getAccEvaStageMultiplier(accStage);
    const evaMult = DamageCalculator.getAccEvaStageMultiplier(evaStage);
    const hitChance = foresightBypassesEva
      ? thunderWeatherAcc / 100
      : (thunderWeatherAcc / 100) * (accMult / evaMult);

    if (Math.random() > hitChance) {
      furyCutterStreaks.set(attacker.uid, 0);
      clearRolloutOnMiss(attackerVolatile, move);
      handleRechargeAfterMove(attackerVolatile, move);
      events.push({ type: 'MISS', attackerId: attacker.uid });
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname}'s attack missed!`,
      });
      if (isSelfdestructMove(move.id)) {
        applySelfdestructUserFaint(attacker, attackerVolatile, defenderVolatile, events);
      }
      applyJumpKickCrash(attacker, defender, move, events, {
        reflectActive: Boolean(defenderScreens && defenderScreens.reflectTurns > 0),
        lightScreenActive: Boolean(defenderScreens && defenderScreens.lightScreenTurns > 0),
        focusEnergyActive: Boolean(attackerVolatile?.focusEnergy),
        defenderIdentified: Boolean(defenderVolatile?.identified),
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

  // 4c. Residual, Hazard, and Song Moves (Leech Seed, Nightmare, Curse, Spikes, Perish Song)
  if (
    RESIDUAL_AND_HAZARD_MOVE_IDS.has(move.id) &&
    executeResidualOrHazardMove({
      attacker,
      defender,
      move,
      events,
      attackerVolatile,
      defenderVolatile,
      defenderScreens,
      allCombatants,
      volatiles,
    })
  ) {
    return;
  }

  // 4d. Weather Moves (Rain Dance, Sunny Day, Sandstorm)
  if (
    WEATHER_MOVE_IDS.has(move.id) &&
    weatherState &&
    executeWeatherMove(move, weatherState, events)
  ) {
    return;
  }

  // 4e. Special Outcome Moves (Destiny Bond, Pain Split, Belly Drum)
  if (
    SPECIAL_OUTCOME_MOVE_IDS.has(move.id) &&
    executeSpecialOutcomeMove({
      attacker,
      defender,
      move,
      events,
      attackerVolatile,
      defenderVolatile,
    })
  ) {
    return;
  }

  // 5. Trapping move check (e.g. Mean Look) — blocked by Substitute
  if (move.trapsTarget) {
    if (hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return;
    }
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
    // Substitute blocks opponent stat-lowering status moves (CheckSubstituteOpp in effect_commands.asm)
    if (move.statChanges.target === 'foe' && hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return;
    }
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
      if (activeWeather === 'SUN') healMult = 2 / 3;
      else if (activeWeather === 'RAIN' || activeWeather === 'SANDSTORM') healMult = 1 / 4;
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
    if (hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return;
    }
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
    if (move.inflictsStatus === 'FRZ' && isFreezeBlockedByWeather(activeWeather)) {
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
    if (move.inflictsStatus === 'TOX' && defenderVolatile) {
      defenderVolatile.toxicCount = 0;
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
      TOX: 'badly poisoned!',
      BRN: 'was burned!',
    };
    const msg =
      move.inflictsStatus === 'TOX'
        ? `${defender.nickname}'s badly poisoned!`
        : `${defender.nickname} ${statusTextMap[move.inflictsStatus] || 'was afflicted!'}`;
    events.push({
      type: 'MESSAGE',
      text: msg,
    });
    return;
  }

  // 7a. Pure Confusion Moves (Supersonic, Confuse Ray, Sweet Kiss)
  if (move.category === 'Status' && move.inflictsConfusion && defenderVolatile) {
    if (hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return;
    }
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

  const weatherMult = getWeatherDamageMultiplier(effectiveMove.type, activeWeather, effectiveMove.id);
  const totalPowerMult = weatherMult * spreadMultiplier;
  if (totalPowerMult !== 1.0 && effectiveMove.power > 0) {
    effectiveMove = {
      ...effectiveMove,
      power: Math.max(1, Math.round(effectiveMove.power * totalPowerMult)),
    };
  }

  let result: ReturnType<typeof DamageCalculator.calculate>;
  let hitSubstitute = false;

  if (move.multiHit) {
    result = executeMultiHitMove(attacker, defender, effectiveMove, move.multiHit, events, defenderVolatile);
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

    const dmgOutcome = applyDamageWithSubstituteAndEndure(
      defender,
      defenderVolatile,
      result.damage,
      events
    );
    hitSubstitute = dmgOutcome.hitSubstitute;

    events.push({
      type: 'DAMAGE',
      targetId: defender.uid,
      damage: dmgOutcome.appliedDamage,
      remainingHp: defender.currentHp,
      effectiveness: result.effectiveness,
      isCritical: result.isCritical,
    });

    if (dmgOutcome.endured) {
      events.push({ type: 'MESSAGE', text: `${defender.nickname} ENDURED the hit!` });
    }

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

    if (isSelfdestructMove(move.id)) {
      applySelfdestructUserFaint(attacker, attackerVolatile, defenderVolatile, events);
    }
  }

  applyPostDamageEffects({
    attacker,
    defender,
    move,
    events,
    damage: result.damage,
    effectiveness: result.effectiveness,
    hitSubstitute,
    wentFirst,
    statLabels: STAT_LABELS,
    attackerVolatile,
    defenderVolatile,
    attackerScreens,
    defenderScreens,
    weather: activeWeather,
  });
}


