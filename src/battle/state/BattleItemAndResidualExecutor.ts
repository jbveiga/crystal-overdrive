/**
 * @fileoverview BattleItemAndResidualExecutor domain module implementation.
 * @module battle/state/BattleItemAndResidualExecutor
 * @role End-of-turn residual status/weather damage and battle medicine/item effect executor
 * @exports EndOfTurnResidualsParams, applyEndOfTurnResiduals, tryConsumeHeldBerry, applyBattleItemEffect
 * @layer battle
 * @sections L1-85: End-of-Turn Residuals | L86-215: Battle Item Effect Executor
 */

import type { PokemonInstance, StatId } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { applyHealingItem, getHealingItem } from '../../core/healingItems';
import { STAT_LABELS } from './BattleMoveAndItemExecutor';
import {
  applyLeechSeedNightmareCurse,
  applyPerishSongResidual,
  applyWrapResidual,
} from './ResidualAndHazardMoves';
import { getVolatile, type VolatileState } from './VolatileStatus';
import { tickWeatherEndOfTurn, type WeatherState } from './WeatherMoves';
import {
  tryApplyLeftovers,
  tryApplyMysteryBerry,
  tryConsumeConfusionBerry,
} from './HeldItemEffects';

const HELD_HEALING_BERRIES = new Set([
  'berry',
  'berry-juice',
  'gold-berry',
  'goldberry',
  'oran-berry',
  'psncureberry',
  'pecha-berry',
  'przcureberry',
  'mint-berry',
  'ice-berry',
  'burnt-berry',
  'miracleberry',
]);

function normalizeItemId(itemId: string): string {
  return itemId.toLowerCase().replace(/[\s_]+/g, '-');
}

/**
 * Triggers and consumes a Pokémon's held healing berry when its condition matches healingItems.ts.
 */
export function tryConsumeHeldBerry(
  pkmn: PokemonInstance,
  events: BattleEvent[],
  volatile?: VolatileState
): boolean {
  if (pkmn.currentHp <= 0 || !pkmn.heldItem) return false;
  const normalized = normalizeItemId(pkmn.heldItem);
  if (!HELD_HEALING_BERRIES.has(normalized)) return false;
  const def = getHealingItem(normalized);
  if (!def) return false;

  const canHeal = Boolean(def.heal) && pkmn.currentHp <= Math.floor(pkmn.stats.hp / 2);
  const canCure =
    Boolean(def.cures) &&
    Boolean(pkmn.status && pkmn.status !== 'NONE' && def.cures!.includes(pkmn.status));
  if (!canHeal && !canCure) return false;

  const hpBefore = pkmn.currentHp;
  const statusBefore = pkmn.status;
  const result = applyHealingItem(pkmn, def);
  if (!result.ok) return false;

  const displayItem = normalized.replace(/-/g, ' ').toUpperCase();
  pkmn.heldItem = undefined;
  events.push({ type: 'MESSAGE', text: `${pkmn.nickname} used its held ${displayItem}!` });
  if (statusBefore !== pkmn.status) {
    if (volatile) {
      if (statusBefore === 'SLP') volatile.nightmare = false;
      if (statusBefore === 'TOX') volatile.toxicCount = 0;
    }
    events.push({ type: 'STATUS', targetId: pkmn.uid, status: pkmn.status ?? 'NONE' });
  }
  const healed = pkmn.currentHp - hpBefore;
  if (healed > 0) {
    events.push({
      type: 'HEAL',
      targetId: pkmn.uid,
      healedAmount: healed,
      remainingHp: pkmn.currentHp,
    });
  }
  events.push({ type: 'MESSAGE', text: result.message });
  return true;
}

export interface EndOfTurnResidualsParams {
  combatants: PokemonInstance[];
  weather?: StadiumWeather;
  weatherState?: WeatherState;
  isDoubleBattle: boolean;
  events: BattleEvent[];
  volatiles?: Map<string, VolatileState>;
  getOpponent?: (pkmn: PokemonInstance) => PokemonInstance | undefined;
}

/**
 * Applies end-of-turn residual effects in canonical pokecrystal order:
 * 1. Per-combatant ResidualDamage: Burn/Poison/Toxic -> Leech Seed -> Nightmare -> Curse
 * 2. Weather (Sandstorm)
 * 3. Wrap family (HandleWrap)
 * 4. Perish Song (HandlePerishSong)
 * 5. Held healing berries
 */
export function applyEndOfTurnResiduals({
  combatants,
  weather = 'NONE',
  weatherState,
  isDoubleBattle,
  events,
  volatiles,
  getOpponent,
}: EndOfTurnResidualsParams): void {
  // 1. Per-combatant ResidualDamage (Burn/Poison/Toxic -> Leech Seed -> Nightmare -> Curse)
  for (const pkmn of combatants) {
    if (pkmn.currentHp <= 0) continue;
    const volatile = volatiles ? getVolatile(volatiles, pkmn.uid) : undefined;

    if (pkmn.status === 'BRN' || pkmn.status === 'PSN' || pkmn.status === 'TOX') {
      let dmg: number;
      if (pkmn.status === 'TOX' && volatile) {
        volatile.toxicCount++;
        const sixteenth = Math.max(1, Math.floor(pkmn.stats.hp / 16));
        dmg = Math.min(pkmn.currentHp, sixteenth * volatile.toxicCount);
      } else {
        dmg = Math.max(1, Math.floor(pkmn.stats.hp / 8));
      }
      pkmn.currentHp = Math.max(0, pkmn.currentHp - dmg);
      const conditionWord = pkmn.status === 'BRN' ? 'burn' : 'poison';
      events.push({
        type: 'MESSAGE',
        text: `${pkmn.nickname} is hurt by its ${conditionWord}!`,
      });
      events.push({
        type: 'RESIDUAL_DAMAGE',
        targetId: pkmn.uid,
        damage: dmg,
        remainingHp: pkmn.currentHp,
        status: pkmn.status,
      });
      if (pkmn.currentHp <= 0) {
        if (!isDoubleBattle) return;
        continue;
      }
    }

    const opp = getOpponent ? getOpponent(pkmn) : undefined;
    const faintedFromVolatile = applyLeechSeedNightmareCurse(pkmn, volatile, opp, events);
    if (faintedFromVolatile) {
      if (!isDoubleBattle) return;
      continue;
    }
  }

  // 2. Weather (HandleWeather in engine/battle/core.asm)
  const applySandstormDamage = weatherState
    ? tickWeatherEndOfTurn(weatherState, events)
    : weather === 'SANDSTORM';
  if (applySandstormDamage) {
    for (const pkmn of combatants) {
      if (pkmn.currentHp <= 0) continue;
      // Underground (Dig) combatants are immune to Sandstorm damage (core.asm:1717)
      if (volatiles?.get(pkmn.uid)?.semiInvulnerable === 'UNDERGROUND') continue;
      const isSandImmune = pkmn.types.some(
        (t) => t === 'Rock' || t === 'Ground' || t === 'Steel'
      );
      if (!isSandImmune) {
        // Crystal uses GetEighthMaxHP (core.asm:1749)
        const sandDmg = Math.max(1, Math.floor(pkmn.stats.hp / 8));
        pkmn.currentHp = Math.max(0, pkmn.currentHp - sandDmg);
        events.push({
          type: 'MESSAGE',
          text: `The sandstorm hits ${pkmn.nickname}!`,
        });
        events.push({
          type: 'RESIDUAL_DAMAGE',
          targetId: pkmn.uid,
          damage: sandDmg,
          remainingHp: pkmn.currentHp,
          status: 'SANDSTORM',
        });
      }
    }
  }

  // 3. Wrap family (HandleWrap: runs both player and enemy before CheckFaint)
  if (volatiles) {
    for (const pkmn of combatants) {
      if (pkmn.currentHp <= 0) continue;
      applyWrapResidual(pkmn, volatiles.get(pkmn.uid), events);
    }
    if (!isDoubleBattle && combatants.some((p) => p.currentHp <= 0)) return;
  }

  // 4. Perish Song (HandlePerishSong: runs both player and enemy before CheckFaint)
  if (volatiles) {
    for (const pkmn of combatants) {
      if (pkmn.currentHp <= 0) continue;
      applyPerishSongResidual(pkmn, volatiles.get(pkmn.uid), events);
    }
    if (!isDoubleBattle && combatants.some((p) => p.currentHp <= 0)) return;
  }

  // 5. Held items (Leftovers, MysteryBerry, healing berries, confusion berries)
  for (const pkmn of combatants) {
    if (pkmn.currentHp > 0) {
      tryApplyLeftovers(pkmn, events);
      tryApplyMysteryBerry(pkmn, events);
      tryConsumeHeldBerry(pkmn, events, volatiles?.get(pkmn.uid));
      tryConsumeConfusionBerry(pkmn, volatiles?.get(pkmn.uid), events);
    }
  }
}

/**
 * Applies battle medicine, healing items, revives, status curatives, and X-Stat battle items.
 */
export function applyBattleItemEffect(
  itemId: string,
  target: PokemonInstance,
  events: BattleEvent[],
  volatile?: VolatileState
): void {
  const normalized = normalizeItemId(itemId);
  const displayItem = normalized.replace(/-/g, ' ').toUpperCase();
  events.push({
    type: 'MESSAGE',
    text: `You used ${displayItem} on ${target.nickname}!`,
  });

  const def = getHealingItem(normalized);
  if (def && !def.wholeParty) {
    const hpBefore = target.currentHp;
    const statusBefore = target.status;
    // Full-cure items (action mask %11111111 in heal_status.asm) also cure Confusion; a confused
    // Pokémon with no status can still use them (UseStatusHealer → IsItemUsedOnConfusedMon).
    const curesAll = (def.cures?.length ?? 0) >= 6;
    const hasStatus = Boolean(statusBefore && statusBefore !== 'NONE');
    if (curesAll && !hasStatus && target.currentHp > 0 && !target.isEgg && (volatile?.confusionTurns ?? 0) > 0) {
      if (!def.heal || target.currentHp >= target.stats.hp) {
        volatile!.confusionTurns = 0;
        events.push({ type: 'MESSAGE', text: `${target.nickname} is confused no more!` });
        return;
      }
    }
    const result = applyHealingItem(target, def);
    if (!result.ok) {
      events.push({ type: 'MESSAGE', text: result.message });
      return;
    }
    if (volatile) {
      // HealStatus (item_effects.asm): a status-heal item on the battle mon drops Toxic and Nightmare;
      // %11111111 items (Full Heal, Full Restore, Heal Powder, Miracleberry) also drop Confusion.
      if (statusBefore !== target.status) {
        volatile.toxicCount = 0;
        volatile.nightmare = false;
      }
      if (curesAll) volatile.confusionTurns = 0;
    }
    if (statusBefore !== target.status) {
      events.push({ type: 'STATUS', targetId: target.uid, status: target.status ?? 'NONE' });
    }
    const healed = target.currentHp - hpBefore;
    if (healed > 0 || def.revive) {
      events.push({
        type: 'HEAL',
        targetId: target.uid,
        healedAmount: healed,
        remainingHp: target.currentHp,
      });
    }
    events.push({ type: 'MESSAGE', text: result.message });
    return;
  }

  const xStatMap: Record<string, StatId> = {
    'x-attack': 'atk',
    'x-defend': 'def',
    'x-speed': 'spe',
    'x-special': 'spa',
    'x-accuracy': 'acc',
  };
  if (normalized in xStatMap) {
    const stat = xStatMap[normalized];
    if (!target.statStages) {
      target.statStages = PokemonFactory.createDefaultStatStages();
    }
    target.statStages[stat] = Math.min(6, (target.statStages[stat] ?? 0) + 1);
    events.push({
      type: 'STAT_CHANGE',
      targetId: target.uid,
      stat,
      stages: 1,
    });
    events.push({
      type: 'MESSAGE',
      text: `${target.nickname}'s ${STAT_LABELS[stat]} rose!`,
    });
  }
}
