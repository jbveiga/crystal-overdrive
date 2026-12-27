/**
 * @fileoverview BattleMoveAndItemExecutor domain module implementation.
 * @module battle/state/BattleMoveAndItemExecutor
 * @role BattleMoveAndItemExecutor Component
 * @exports SPREAD_MOVE_IDS, STAT_LABELS, getWeatherDamageMultiplier
 * @layer battle
 * @sections L1-15: Micro-Header & Imports | L16-261: Implementation | L262-522: Handlers & Exports
 */

import type { MoveData, PokemonInstance, StatId } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';
import { executeBeatUp, psywaveDamage, resolveVariablePower } from './VariablePowerMoves';
import { applyBideUnleashDamage, executeCounter, executeOhko, isCounterMove, OHKO_MOVE_IDS, startBide, stepBideTurn, type HitRecord } from './OhkoAndCounterMoves';
import { executeMultiHitMove } from './MultiHitMoves';
import { checkVolatileTurnBlockers, getVolatile, type VolatileState } from './VolatileStatus';
import { applyPostDamageEffects, emitDirectHitOutcome } from './MovePostDamageEffects';
import { consumeLockOnGuaranteedHit, executeFieldOrSupportMove, FIELD_AND_SUPPORT_MOVE_IDS, isSafeguardActive, queueFutureSight, SELF_OR_FIELD_SUPPORT_MOVE_IDS, type SideScreensState } from './FieldAndSupportMoves';
import { applyRolloutOnHit, checkSemiInvulnerableMiss, clearMultiTurnOnCantMove, clearRolloutOnMiss, getSemiInvulnerableDamageMultiplier, handleChargeTurn, handleRampageBeforeAttack, handleRechargeAfterMove, handleRechargeBeforeTurn, spendMovePp } from './MultiTurnMoves';
import { applyDamageWithSubstituteAndEndure, checkDefenderProtected, executeProtectEndureOrSubstitute, hasActiveSubstitute, PROTECT_ENDURE_SUBSTITUTE_MOVE_IDS, resetProtectCountIfOtherMove } from './ProtectAndSubstituteMoves';
import { executeResidualOrHazardMove, RESIDUAL_AND_HAZARD_MOVE_IDS, SELF_OR_FIELD_HAZARD_MOVE_IDS } from './ResidualAndHazardMoves';
import { executeWeatherMove, getThunderWeatherAccuracy, getWeatherDamageMultiplier, WEATHER_MOVE_IDS, type WeatherState } from './WeatherMoves';
import { applyJumpKickCrash, applySelfdestructUserFaint, checkDreamEaterCanHit, clearDestinyBond, executeSpecialOutcomeMove, isSelfdestructMove, SPECIAL_OUTCOME_MOVE_IDS, SPECIAL_OUTCOME_SELF_STATUS_IDS } from './SpecialOutcomeMoves';
import { COPY_AND_TRANSFORM_MOVE_IDS, COPY_AND_TRANSFORM_SELF_STATUS_IDS, DELEGATING_MOVE_IDS, executeCopyOrTransformMove, SLEEP_USABLE_MOVE_IDS } from './CopyAndTransformMoves';
import { DISRUPTION_MOVE_IDS, DISRUPTION_SELF_STATUS_IDS, executeDisruptionMove, getPursuitDamageMultiplier } from './DisruptionAndSwitchMoves';
import { FORCE_SWITCH_OR_TELEPORT_MOVE_IDS, FORCE_SWITCH_SELF_STATUS_IDS, executeForceSwitchOrTeleport, type BattleSpecialType } from './ForceSwitchAndTeleportMoves';
import { executeStatHealOrStatusMove } from './StatHealAndStatusMoves';
import { getBrightPowderPenalty } from './HeldItemEffects';

export const ALWAYS_HIT_MOVE_IDS: ReadonlySet<string> = new Set(['swift', 'feintattack', 'vitalthrow']);

export const SPREAD_MOVE_IDS: Set<string> = new Set([
  'surf', 'earthquake', 'razorleaf', 'icywind', 'rockslide', 'mudslap', 'swift',
]);

export const STAT_LABELS: Record<StatId, string> = {
  atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def',
  spe: 'Speed', acc: 'Accuracy', eva: 'Evasion',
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
  /** Internal: skip recharge/sleep/flinch/confusion/paralysis checks when executing a sub-move (Metronome/Mirror Move/Sleep Talk). */
  skipPreTurnChecks?: boolean;
  /** Spend this turn's PP here; false when the move menu already did. */
  spendPp?: boolean;
  /** Internal: recursion guard for delegating moves. */
  subMoveDepth?: number;
  /** True when Pursuit strikes an opponent as it switches out (2× damage). */
  defenderIsSwitching?: boolean;
  /** Optional preferred switch target for Baton Pass. */
  preferredBatonPassTarget?: PokemonInstance;
  /** Who Baton Pass may bring in, when narrower than `attackerParty` (Double Battles). */
  batonPassParty?: PokemonInstance[];
  /** Callback invoked when Baton Pass switches the user out to `incoming`. */
  onBatonPass?: (incoming: PokemonInstance) => void;
  /** True when the battle is a trainer battle (for Roar, Whirlwind, Teleport). */
  isTrainerBattle?: boolean;
  /** Special Crystal battle type blocking Roar, Whirlwind, and Teleport. */
  battleType?: BattleSpecialType;
  /** The defender's whole team, for trainer Roar/Whirlwind forced switches. */
  defenderParty?: PokemonInstance[];
  /** Callback invoked when Roar, Whirlwind, or Teleport ends a wild battle. */
  onWildFlee?: (runnerId: string) => void;
  /** Callback invoked when Roar or Whirlwind drags out `incoming` in a trainer battle. */
  onForcedSwitch?: (incoming: PokemonInstance) => void;
  /** Callback invoked when Pay Day scatters coins (adds `attacker.level * 2`). */
  onPayDay?: (coins: number) => void;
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
  skipPreTurnChecks = false,
  spendPp = false,
  subMoveDepth = 0,
  defenderIsSwitching = false,
  preferredBatonPassTarget,
  batonPassParty,
  onBatonPass,
  isTrainerBattle = false,
  battleType,
  defenderParty,
  onWildFlee,
  onForcedSwitch,
  onPayDay,
}: ExecuteMoveParams): void {
  const activeWeather = weatherState?.weather ?? weather;
  const attackerVolatile = volatiles ? getVolatile(volatiles, attacker.uid) : undefined;
  const defenderVolatile = volatiles ? getVolatile(volatiles, defender.uid) : undefined;

  let bideUnleashDamage: number | null = null;
  if (!skipPreTurnChecks && move.id === 'bide' && attackerVolatile && attackerVolatile.bideTurns > 0) {
    const bideStep = stepBideTurn(attacker, attackerVolatile, events);
    if (bideStep.status === 'storing') {
      furyCutterStreaks.set(attacker.uid, 0);
      return;
    }
    bideUnleashDamage = bideStep.damage;
  }

  if (!skipPreTurnChecks && bideUnleashDamage === null) {
    // Clear attacker's previous-turn Destiny Bond once its new turn begins
    clearDestinyBond(attackerVolatile);

    // 0. Recharge Check (SUBSTATUS_RECHARGE runs before sleep/flinch/confusion/paralysis in pokecrystal)
    if (handleRechargeBeforeTurn(attacker, attackerVolatile, events, furyCutterStreaks)) {
      return;
    }

    // 1. Sleep Check (Sleep Talk and Snore execute while fast asleep after decrementing sleepTurns)
    if (attacker.status === 'SLP') {
      if (attacker.sleepTurns === undefined) {
        attacker.sleepTurns = 2;
      }
      if (attacker.sleepTurns > 0) {
        attacker.sleepTurns--;
        events.push({
          type: 'MESSAGE',
          text: `${attacker.nickname} is fast asleep.`,
        });
        if (!SLEEP_USABLE_MOVE_IDS.has(move.id)) {
          clearMultiTurnOnCantMove(attackerVolatile, attacker.uid, furyCutterStreaks);
          return;
        }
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

    // 1a. Freeze Check (effect_commands.asm:193-210, 420-437): Flame Wheel / Sacred Fire defrost user.
    if (attacker.status === 'FRZ' && !move.thawsUser) {
      clearMultiTurnOnCantMove(attackerVolatile, attacker.uid, furyCutterStreaks);
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s frozen solid!` });
      return;
    }

    // 1b. Volatile Status Check (Flinch -> Disable countdown -> Confusion -> Infatuation -> Disabled move)
    if (attackerVolatile && checkVolatileTurnBlockers(attacker, attackerVolatile, events, defender, move)) {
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

    // `doturn`: after everything that can stop the turn, before the charge turn
    if (spendPp && !spendMovePp(attacker, move, attackerVolatile, events)) {
      clearMultiTurnOnCantMove(attackerVolatile, attacker.uid, furyCutterStreaks);
      return;
    }

    // 2b. Two-turn Charging Moves (Fly, Dig, Solar Beam, Skull Bash, Sky Attack, Razor Wind)
    if (attackerVolatile && handleChargeTurn(attacker, attackerVolatile, move, activeWeather, events)) {
      if (move.id !== 'furycutter') {
        furyCutterStreaks.set(attacker.uid, 0);
      }
      return;
    }
  }

  // 3. Announce Attack (Bide unleash already emitted "<USER> unleashed energy!" in storeenergy)
  if (bideUnleashDamage === null) {
    // Match BattleText_MonHasNoMovesLeft (data/text/battle.asm:332, core.asm:5780)
    if (!skipPreTurnChecks && move.id === 'struggle') {
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname} has no moves left!`,
      });
    }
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
  } else {
    events.push({
      type: 'ATTACK',
      attackerId: attacker.uid,
      defenderId: defender.uid,
      moveName: move.name,
      moveType: move.type,
      moveCategory: move.category,
    });
  }

  if (move.id !== 'furycutter') {
    furyCutterStreaks.set(attacker.uid, 0);
  }
  if (move.id !== 'rage' && attackerVolatile) {
    attackerVolatile.rageActive = false;
    attackerVolatile.rageCounter = 0;
  }
  resetProtectCountIfOtherMove(attackerVolatile, move.id);

  // Track last move used by this combatant (BATTLE_VARS_LAST_COUNTER_MOVE_OPP for foe).
  // Delegating moves (Metronome, Mirror Move, Sleep Talk) leave lastMoveUsed to the called sub-move.
  if (attackerVolatile && !DELEGATING_MOVE_IDS.has(move.id)) {
    attackerVolatile.lastMoveUsed = move.id;
  }

  // Bide start turn (BattleCommand_UnleashEnergy in bide.asm): begin storing for 2-3 turns
  if (move.id === 'bide' && bideUnleashDamage === null) {
    startBide(attackerVolatile);
    return;
  }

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
      SPECIAL_OUTCOME_SELF_STATUS_IDS.has(move.id) ||
      COPY_AND_TRANSFORM_SELF_STATUS_IDS.has(move.id) ||
      DISRUPTION_SELF_STATUS_IDS.has(move.id) ||
      FORCE_SWITCH_SELF_STATUS_IDS.has(move.id));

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

  // Counter and Mirror Coat have no `checkhit` in data/moves/effects.asm (bypass accuracy/evasion checks).
  if (isCounterMove(move.id)) {
    executeCounter(defender, move, hitTaken, events);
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
  if (!isSelfStatus && !lockedOnHit && !ALWAYS_HIT_MOVE_IDS.has(move.id) && thunderWeatherAcc !== 'ALWAYS_HIT') {
    const accStage = attacker.statStages?.acc ?? 0;
    const evaStage = defender.statStages?.eva ?? 0;
    // Foresight: when target is identified and target's evasion >= attacker's accuracy, ignore acc/eva check
    // (matches effect_commands.asm:1780-1786).
    const foresightBypassesEva = Boolean(defenderVolatile?.identified && evaStage >= accStage);
    const accMult = DamageCalculator.getAccEvaStageMultiplier(accStage);
    const evaMult = DamageCalculator.getAccEvaStageMultiplier(evaStage);
    const baseHitChance = foresightBypassesEva
      ? thunderWeatherAcc / 100
      : (thunderWeatherAcc / 100) * (accMult / evaMult);
    const hitChance = Math.max(0, baseHitChance - getBrightPowderPenalty(defender));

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

  // Bide unleash turn (after Protect + checkhit): ignores type immunity, no crit/STAB/variation
  if (move.id === 'bide' && bideUnleashDamage !== null) {
    applyBideUnleashDamage(defender, defenderVolatile, bideUnleashDamage, events);
    return;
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
      attackerParty,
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

  // 4f. Copy, Random-Call, Type-Shift, Transform, and Sleep-Only Moves
  if (
    COPY_AND_TRANSFORM_MOVE_IDS.has(move.id) &&
    executeCopyOrTransformMove({
      attacker,
      defender,
      move,
      events,
      attackerVolatile,
      defenderVolatile,
      subMoveDepth,
      executeSubMove: (subMove) =>
        executeMove({
          attacker,
          defender,
          move: subMove,
          events,
          spreadMultiplier,
          furyCutterStreaks,
          weather,
          weatherState,
          attackerParty,
          hitTaken,
          volatiles,
          wentFirst,
          attackerScreens,
          defenderScreens,
          allCombatants,
          skipPreTurnChecks: true,
          subMoveDepth: subMoveDepth + 1,
          // A called Roar, Teleport or Baton Pass follows the same switch rules as a chosen one
          preferredBatonPassTarget,
          batonPassParty,
          onBatonPass,
          isTrainerBattle,
          battleType,
          defenderParty,
          onWildFlee,
          onForcedSwitch,
          onPayDay,
        }),
    })
  ) {
    return;
  }

  // 4g. Disruption & Switch Moves (Disable, Encore, Spite, Attract, Baton Pass)
  if (
    DISRUPTION_MOVE_IDS.has(move.id) &&
    executeDisruptionMove({
      attacker,
      defender,
      move,
      events,
      attackerVolatile,
      defenderVolatile,
      attackerParty: batonPassParty ?? attackerParty,
      preferredBatonPassTarget,
      onBatonPass,
    })
  ) {
    return;
  }

  // 4h. Forced Switch & Escape Moves (Roar, Whirlwind, Teleport)
  if (
    FORCE_SWITCH_OR_TELEPORT_MOVE_IDS.has(move.id) &&
    executeForceSwitchOrTeleport({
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

  // 6, 6b, 7, 7a. Stat Stage, Self-Healing/Rest, Status Infliction, and Pure Confusion Moves
  if (
    executeStatHealOrStatusMove({
      attacker,
      defender,
      move,
      events,
      statLabels: STAT_LABELS,
      attackerVolatile,
      defenderVolatile,
      defenderScreens,
      activeWeather,
    })
  ) {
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

  // Flame Wheel / Sacred Fire defrost the user (defrost in data/moves/effects.asm)
  if (move.thawsUser && attacker.status === 'FRZ') {
    attacker.status = 'NONE';
    events.push({ type: 'STATUS', targetId: attacker.uid, status: 'NONE' });
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} defrosted!` });
  }

  // Future Sight (engine/battle/move_effects/future_sight.asm): queues a delayed typeless strike
  if (move.id === 'futuresight') {
    queueFutureSight(attacker, defender, move, attackerScreens, defenderScreens, defenderVolatile, events);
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
    result = executeMultiHitMove(attacker, defender, effectiveMove, move.multiHit, events, defenderVolatile, {
      reflectActive: Boolean(defenderScreens && defenderScreens.reflectTurns > 0),
      lightScreenActive: Boolean(defenderScreens && defenderScreens.lightScreenTurns > 0),
      focusEnergyActive: Boolean(attackerVolatile?.focusEnergy),
      defenderIdentified: Boolean(defenderVolatile?.identified),
    });
  } else {
    // Flail and Reversal have no `critical` or `damagevariation` in data/moves/effects.asm (Reversal).
    const isFlailReversal = move.id === 'flail' || move.id === 'reversal';
    result = DamageCalculator.calculate(attacker, defender, effectiveMove, {
      reflectActive: Boolean(defenderScreens && defenderScreens.reflectTurns > 0),
      lightScreenActive: Boolean(defenderScreens && defenderScreens.lightScreenTurns > 0),
      focusEnergyActive: Boolean(attackerVolatile?.focusEnergy),
      defenderIdentified: Boolean(defenderVolatile?.identified),
      ...(isFlailReversal ? { noCritical: true, noVariation: true } : {}),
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

    // Pursuit doubles damage when targeting a switching opponent (pursuit.asm)
    if (move.id === 'pursuit' && defenderIsSwitching && result.damage > 0) {
      result = {
        ...result,
        damage: Math.min(65535, result.damage * getPursuitDamageMultiplier(true)),
      };
    }

    // Rage (rage.asm & effect_commands.asm BattleCommand_RageDamage):
    // multiplies damage by (rageCounter + 1), capped at 65535, and activates SUBSTATUS_RAGE.
    if (move.id === 'rage' && attackerVolatile) {
      attackerVolatile.rageActive = true;
      if (attackerVolatile.rageCounter > 0 && result.damage > 0) {
        result = {
          ...result,
          damage: Math.min(65535, result.damage * (attackerVolatile.rageCounter + 1)),
        };
      }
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

    emitDirectHitOutcome({
      attacker, defender, move, events,
      appliedDamage: dmgOutcome.appliedDamage,
      endured: dmgOutcome.endured,
      focusBandTriggered: dmgOutcome.focusBandTriggered === true,
      isCritical: result.isCritical,
      effectiveness: result.effectiveness,
      attackerVolatile, defenderVolatile, onPayDay,
    });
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


