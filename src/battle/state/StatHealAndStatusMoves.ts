/**
 * @fileoverview Pure handlers for status-category stat stage, self-heal/Rest, status infliction, and pure confusion moves.
 * @module battle/state/StatHealAndStatusMoves
 * @layer battle
 * @sections L1-18: Header & Imports | L19-78: Stat Stage Moves | L79-130: Heal & Rest | L131-208: Status & Confusion
 */

import type { MoveData, PokemonInstance, StatId } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';
import { EffectivenessHelper } from '../EffectivenessHelper';
import { PokemonFactory } from '../PokemonFactory';
import { isMistActive, isSafeguardActive, type SideScreensState } from './FieldAndSupportMoves';
import { handleDefenseCurlUsed } from './MultiTurnMoves';
import { hasActiveSubstitute } from './ProtectAndSubstituteMoves';
import { tryInflictConfusion, type VolatileState } from './VolatileStatus';
import { isFreezeBlockedByWeather } from './WeatherMoves';

const STATUS_TEXT_MAP: Record<string, string> = {
  PAR: 'is paralyzed! It may be unable to move!',
  SLP: 'fell asleep!',
  PSN: 'was poisoned!',
  TOX: 'badly poisoned!',
  BRN: 'was burned!',
};

export interface ExecuteStatHealOrStatusParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  statLabels: Record<StatId, string>;
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  defenderScreens?: SideScreensState;
  activeWeather: StadiumWeather;
}

/**
 * Handles status-category stat stage moves (6), self-heal / Rest moves (6b),
 * primary status-inflicting moves (7), and pure confusion moves (7a).
 * Returns true if the move finished here.
 */
export function executeStatHealOrStatusMove({
  attacker,
  defender,
  move,
  events,
  statLabels,
  attackerVolatile,
  defenderVolatile,
  defenderScreens,
  activeWeather,
}: ExecuteStatHealOrStatusParams): boolean {
  // 6. Stat Stage Modification move check (e.g. Leer, Growl, Tail Whip, Sand-Attack, Defense Curl)
  if (move.statChanges && move.category === 'Status') {
    const targetPkmn = move.statChanges.target === 'self' ? attacker : defender;
    const delta = move.statChanges.stages;
    // Substitute blocks opponent stat-lowering status moves (CheckSubstituteOpp in effect_commands.asm)
    if (move.statChanges.target === 'foe' && hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    // Mist blocks opponent stat-lowering moves (CheckMist in engine/battle/effect_commands.asm)
    if (move.statChanges.target === 'foe' && delta < 0 && isMistActive(defenderVolatile)) {
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname}'s protected by Mist.`,
      });
      return true;
    }
    if (!targetPkmn.statStages) {
      targetPkmn.statStages = PokemonFactory.createDefaultStatStages();
    }
    const stat = move.statChanges.stat;
    const currentStage = targetPkmn.statStages[stat];
    const nextStage = Math.max(-6, Math.min(6, currentStage + delta));
    const statLabel = statLabels[stat];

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
    return true;
  }

  // 6b. Self-Healing & Rest Moves (Synthesis, Morning Sun, Moonlight, Recover, Soft-Boiled, Milk Drink, Rest)
  if (move.healFraction !== undefined || move.isRest) {
    if (move.isRest) {
      if (attacker.currentHp >= attacker.stats.hp) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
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
      return true;
    }

    if (attacker.currentHp >= attacker.stats.hp) {
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s HP is full!` });
      return true;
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
    return true;
  }

  // 7. Status move check (e.g. Thunder Wave, Hypnosis, Poison Powder)
  if (move.inflictsStatus) {
    if (hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    if (isSafeguardActive(defenderScreens)) {
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname} is protected by Safeguard!`,
      });
      return true;
    }
    const typeMult = EffectivenessHelper.calculateMultiplier(move.type, defender.types);
    if (typeMult === 0) {
      events.push({
        type: 'MESSAGE',
        text: `It doesn't affect ${defender.nickname}...`,
      });
      return true;
    }
    if (defender.status !== 'NONE') {
      events.push({
        type: 'MESSAGE',
        text: 'But it failed!',
      });
      return true;
    }
    if (move.inflictsStatus === 'FRZ' && isFreezeBlockedByWeather(activeWeather)) {
      events.push({
        type: 'MESSAGE',
        text: 'But it failed!',
      });
      return true;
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
    const msg =
      move.inflictsStatus === 'TOX'
        ? `${defender.nickname}'s badly poisoned!`
        : `${defender.nickname} ${STATUS_TEXT_MAP[move.inflictsStatus] || 'was afflicted!'}`;
    events.push({
      type: 'MESSAGE',
      text: msg,
    });
    return true;
  }

  // 7a. Pure Confusion Moves (Supersonic, Confuse Ray, Sweet Kiss)
  if (move.category === 'Status' && move.inflictsConfusion && defenderVolatile) {
    if (hasActiveSubstitute(defenderVolatile)) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    tryInflictConfusion(defender, defenderVolatile, events, {
      isSecondary: false,
      safeguardActive: isSafeguardActive(defenderScreens),
    });
    return true;
  }

  return false;
}
