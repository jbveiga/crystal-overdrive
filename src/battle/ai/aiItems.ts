/**
 * @fileoverview Original Pokémon Crystal trainer AI item usage (engine/battle/ai/items.asm).
 * @module battle/ai/aiItems
 * @layer battle
 * @sections L1-10: Micro-Header | L11-120: Eligibility & Helpers | L121-285: Item Decision Pipeline
 *
 * Pure TypeScript logic with zero DOM/PixiJS imports.
 */

import type { PokemonInstance, StatId } from '../../types/game';
import type { BattleEvent } from '../state/BattleTypes';
import type { VolatileState } from '../state/VolatileStatus';
import {
  ALWAYS_USE,
  CONTEXT_USE,
  UNKNOWN_USE,
} from './trainerClassAttributes';

/** Canonical AI_Items priority order from engine/battle/ai/items.asm:256 */
export const AI_ITEM_ORDER = [
  'full-restore',
  'max-potion',
  'hyper-potion',
  'super-potion',
  'potion',
  'x-accuracy',
  'full-heal',
  'guard-spec',
  'dire-hit',
  'x-attack',
  'x-defend',
  'x-speed',
  'x-special',
] as const;

const ITEM_DISPLAY_NAME: Readonly<Record<string, string>> = {
  'full-restore': 'FULL RESTORE',
  'max-potion': 'MAX POTION',
  'hyper-potion': 'HYPER POTION',
  'super-potion': 'SUPER POTION',
  'potion': 'POTION',
  'x-accuracy': 'X ACCURACY',
  'full-heal': 'FULL HEAL',
  'guard-spec': 'GUARD SPEC.',
  'dire-hit': 'DIRE HIT',
  'x-attack': 'X ATTACK',
  'x-defend': 'X DEFEND',
  'x-speed': 'X SPEED',
  'x-special': 'X SPECIAL',
};

export interface TryEnemyItemParams {
  enemy: PokemonInstance;
  enemyParty: PokemonInstance[];
  trainerItems: [string | null, string | null];
  itemSwitchFlags: number;
  inBattleTower: boolean;
  enemyTurnsTaken: number;
  enemyVolatiles?: VolatileState;
  getOrCreateEnemyVolatiles: () => VolatileState;
  trainerName: string;
  events: BattleEvent[];
  rng: () => number;
}

export interface TryEnemyItemResult {
  used: boolean;
  itemId?: string;
}

function isHighestLevelInParty(enemy: PokemonInstance, party: PokemonInstance[]): boolean {
  let maxLevel = 0;
  for (const mon of party) {
    if (mon.level > maxLevel) maxLevel = mon.level;
  }
  return enemy.level >= maxLevel;
}

function shouldUseStatusItem(
  enemy: PokemonInstance,
  flags: number,
  volatiles: VolatileState | undefined,
  rng: () => number
): boolean {
  if (!enemy.status || enemy.status === 'NONE') return false;
  if (flags & CONTEXT_USE) {
    if (enemy.status === 'TOX' && (volatiles?.toxicCount ?? 0) >= 4 && rng() < 0.504) {
      return true;
    }
    return enemy.status === 'FRZ' || enemy.status === 'SLP';
  }
  if (flags & ALWAYS_USE) return true;
  return rng() < 0.195;
}

function shouldUseHealItem(
  enemy: PokemonInstance,
  flags: number,
  rng: () => number
): boolean {
  const hp = enemy.currentHp;
  const maxHp = enemy.stats.hp;
  const aboveHalf = hp > Math.floor(maxHp / 2);
  const aboveQuarter = hp > Math.floor(maxHp / 4);

  if (flags & CONTEXT_USE) {
    if (aboveHalf) return false;
    if (!aboveQuarter) return true;
    return rng() >= 0.195;
  }
  if (aboveHalf) return false;
  if (flags & UNKNOWN_USE) {
    if (aboveQuarter) return false;
    return rng() >= 0.195;
  }
  if (!aboveQuarter) return true;
  return rng() < 0.504;
}

function shouldUseXItem(
  enemyTurnsTaken: number,
  flags: number,
  rng: () => number
): boolean {
  if (enemyTurnsTaken === 0) {
    if (flags & ALWAYS_USE) return true;
    if (rng() < 0.504) return false;
    if (flags & CONTEXT_USE) return true;
    if (rng() < 0.504) return false;
    return true;
  }
  if (!(flags & ALWAYS_USE)) return false;
  return rng() < 0.195;
}

function applyEnemyHeal(enemy: PokemonInstance, amount: number, events: BattleEvent[]): void {
  const prevHp = enemy.currentHp;
  enemy.currentHp = Math.min(enemy.stats.hp, enemy.currentHp + amount);
  const healed = enemy.currentHp - prevHp;
  events.push({
    type: 'HEAL',
    targetId: enemy.uid,
    healedAmount: healed,
    remainingHp: enemy.currentHp,
  });
}

function applyEnemyXStat(enemy: PokemonInstance, stat: StatId, events: BattleEvent[]): void {
  if (!enemy.statStages) {
    enemy.statStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
  }
  const current = enemy.statStages[stat] ?? 0;
  if (current < 6) {
    enemy.statStages[stat] = current + 1;
    events.push({ type: 'STAT_CHANGE', targetId: enemy.uid, stat, stages: 1 });
  }
}

/**
 * Evaluates and executes trainer AI item usage following engine/battle/ai/items.asm.
 */
export function tryEnemyItem(params: TryEnemyItemParams): TryEnemyItemResult {
  const {
    enemy,
    enemyParty,
    trainerItems,
    itemSwitchFlags,
    inBattleTower,
    enemyTurnsTaken,
    enemyVolatiles,
    getOrCreateEnemyVolatiles,
    trainerName,
    events,
    rng,
  } = params;

  // Battle Tower forbids trainer items (items.asm:172)
  if (inBattleTower) return { used: false };
  if (!trainerItems[0] && !trainerItems[1]) return { used: false };
  if (!isHighestLevelInParty(enemy, enemyParty)) return { used: false };

  for (const candidate of AI_ITEM_ORDER) {
    const slotIdx = trainerItems[0] === candidate ? 0 : trainerItems[1] === candidate ? 1 : -1;
    if (slotIdx === -1) continue;

    let use = false;
    switch (candidate) {
      case 'full-restore':
        use = shouldUseHealItem(enemy, itemSwitchFlags, rng) ||
          Boolean((itemSwitchFlags & CONTEXT_USE) && shouldUseStatusItem(enemy, itemSwitchFlags, enemyVolatiles, rng));
        break;
      case 'max-potion':
      case 'hyper-potion':
      case 'super-potion':
      case 'potion':
        use = shouldUseHealItem(enemy, itemSwitchFlags, rng);
        break;
      case 'full-heal':
        use = shouldUseStatusItem(enemy, itemSwitchFlags, enemyVolatiles, rng);
        break;
      case 'x-accuracy':
      case 'guard-spec':
      case 'dire-hit':
      case 'x-attack':
      case 'x-defend':
      case 'x-speed':
      case 'x-special':
        use = shouldUseXItem(enemyTurnsTaken, itemSwitchFlags, rng);
        break;
    }

    if (!use) continue;

    // Consume item slot
    trainerItems[slotIdx] = null;
    const itemName = ITEM_DISPLAY_NAME[candidate] ?? candidate.toUpperCase();
    events.push({
      type: 'MESSAGE',
      text: `${trainerName} used ${itemName} on ${enemy.nickname}!`,
    });

    switch (candidate) {
      case 'full-restore':
        enemy.status = 'NONE';
        if (enemyVolatiles) {
          enemyVolatiles.toxicCount = 0;
          enemyVolatiles.confusionTurns = 0;
          enemyVolatiles.confusionTurns = 0;
        }
        applyEnemyHeal(enemy, enemy.stats.hp, events);
        break;
      case 'max-potion':
        applyEnemyHeal(enemy, enemy.stats.hp, events);
        break;
      case 'hyper-potion':
        applyEnemyHeal(enemy, 200, events);
        break;
      case 'super-potion':
        applyEnemyHeal(enemy, 50, events);
        break;
      case 'potion':
        applyEnemyHeal(enemy, 20, events);
        break;
      case 'full-heal':
        // Note: preserves pokecrystal AI_HealStatus behavior (clears primary status & toxic counter)
        enemy.status = 'NONE';
        if (enemyVolatiles) enemyVolatiles.toxicCount = 0;
        break;
      case 'x-accuracy': {
        const vol = getOrCreateEnemyVolatiles();
        vol.lockedOn = true;
        break;
      }
      case 'guard-spec': {
        const vol = getOrCreateEnemyVolatiles();
        vol.mist = true;
        break;
      }
      case 'dire-hit': {
        const vol = getOrCreateEnemyVolatiles();
        vol.focusEnergy = true;
        break;
      }
      case 'x-attack':
        applyEnemyXStat(enemy, 'atk', events);
        break;
      case 'x-defend':
        applyEnemyXStat(enemy, 'def', events);
        break;
      case 'x-speed':
        applyEnemyXStat(enemy, 'spe', events);
        break;
      case 'x-special':
        applyEnemyXStat(enemy, 'spa', events);
        break;
    }

    return { used: true, itemId: candidate };
  }

  return { used: false };
}
