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

const HELD_HEALING_BERRIES = new Set([
  'berry',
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
export function tryConsumeHeldBerry(pkmn: PokemonInstance, events: BattleEvent[]): boolean {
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
  isDoubleBattle: boolean;
  events: BattleEvent[];
}

/**
 * Applies end-of-turn status residual damage (burn, poison, toxic) and environmental sandstorm damage.
 */
export function applyEndOfTurnResiduals({
  combatants,
  weather = 'NONE',
  isDoubleBattle,
  events,
}: EndOfTurnResidualsParams): void {
  for (const pkmn of combatants) {
    if (pkmn.currentHp <= 0) continue;
    if (pkmn.status === 'BRN' || pkmn.status === 'PSN' || pkmn.status === 'TOX') {
      const dmg = Math.max(1, Math.floor(pkmn.stats.hp / 8));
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
      if (pkmn.currentHp <= 0 && !isDoubleBattle) {
        break;
      }
    }

    if (pkmn.currentHp > 0 && weather === 'SANDSTORM') {
      const isSandImmune = pkmn.types.some(
        (t) => t === 'Rock' || t === 'Ground' || t === 'Steel'
      );
      if (!isSandImmune) {
        const sandDmg = Math.max(1, Math.floor(pkmn.stats.hp / 16));
        pkmn.currentHp = Math.max(0, pkmn.currentHp - sandDmg);
        events.push({
          type: 'MESSAGE',
          text: `🌪️ ${pkmn.nickname} is buffeted by the raging sandstorm!`,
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

    if (pkmn.currentHp > 0) {
      tryConsumeHeldBerry(pkmn, events);
    }
  }
}

/**
 * Applies battle medicine, healing items, revives, status curatives, and X-Stat battle items.
 */
export function applyBattleItemEffect(
  itemId: string,
  target: PokemonInstance,
  events: BattleEvent[]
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
    const result = applyHealingItem(target, def);
    if (!result.ok) {
      events.push({ type: 'MESSAGE', text: result.message });
      return;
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
