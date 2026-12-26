/**
 * @fileoverview Out-of-battle healing item effects (HP, status, revival), pure logic.
 * @module core/healingItems
 * @exports HealingItemDef, HealingResult, getHealingItem, getHealingItemInventoryKeys, applyHealingItem, applySacredAsh
 * @layer core
 *
 * Values follow Pokémon Crystal's data/items/heal_hp.asm, heal_status.asm and
 * data/events/happiness_changes.asm (vendored in scripts/pokecrystal_raw/ and checked item by
 * item in tests/core/healingItemsParity.test.ts).
 */

import type { PokemonInstance, StatusCondition } from '../types/game';

export interface HealingItemDef {
  /** HP restored to a conscious Pokémon. */
  heal?: number;
  /** Status conditions removed from a conscious Pokémon. */
  cures?: StatusCondition[];
  /** Fraction of max HP given to a fainted Pokémon. */
  revive?: number;
  /** Revives every fainted party member (Sacred Ash). */
  wholeParty?: boolean;
  /** Friendship lost below 100, below 200, and from 200 up (bitter herbs). */
  bitter?: [number, number, number];
}

export interface HealingResult {
  ok: boolean;
  message: string;
}

const FULL = 999;
const ALL: StatusCondition[] = ['PSN', 'TOX', 'PAR', 'SLP', 'BRN', 'FRZ'];
const POWDER: [number, number, number] = [5, 5, 10];
const ROOT: [number, number, number] = [10, 10, 15];
const HERB: [number, number, number] = [15, 15, 20];

/** Keyed by lowercase hyphenated id. */
const HEALING_ITEMS: Record<string, HealingItemDef> = {
  potion: { heal: 20 },
  'super-potion': { heal: 50 },
  'hyper-potion': { heal: 200 },
  'max-potion': { heal: FULL },
  'full-restore': { heal: FULL, cures: ALL },
  'fresh-water': { heal: 50 },
  'soda-pop': { heal: 60 },
  lemonade: { heal: 80 },
  'moomoo-milk': { heal: 100 },
  'rage-candy-bar': { heal: 20 },
  ragecandybar: { heal: 20 },
  antidote: { cures: ['PSN', 'TOX'] },
  'parlyz-heal': { cures: ['PAR'] },
  awakening: { cures: ['SLP'] },
  'burn-heal': { cures: ['BRN'] },
  'ice-heal': { cures: ['FRZ'] },
  'full-heal': { cures: ALL },
  revive: { revive: 0.5 },
  'max-revive': { revive: 1 },
  'sacred-ash': { revive: 1, wholeParty: true },
  energypowder: { heal: 50, bitter: POWDER },
  'energy-root': { heal: 200, bitter: ROOT },
  'heal-powder': { cures: ALL, bitter: POWDER },
  'revival-herb': { revive: 1, bitter: HERB },
  berry: { heal: 10 },
  'berry-juice': { heal: 20 },
  'gold-berry': { heal: 30 },
  goldberry: { heal: 30 },
  psncureberry: { cures: ['PSN', 'TOX'] },
  przcureberry: { cures: ['PAR'] },
  'mint-berry': { cures: ['SLP'] },
  // Gen 2 naming: ICE Berry treats burns, BURNT Berry treats freezing.
  'ice-berry': { cures: ['BRN'] },
  'burnt-berry': { cures: ['FRZ'] },
  miracleberry: { cures: ALL },
  // Not Crystal items, but the Ruins of Alph vault hands them out; treated as Berry / PSNCureBerry.
  'oran-berry': { heal: 10 },
  'pecha-berry': { cures: ['PSN', 'TOX'] },
};

const ITEM_KEY_ALIASES: Record<string, string[]> = {
  'rage-candy-bar': ['ragecandybar'],
  'gold-berry': ['goldberry'],
};

export function getHealingItem(itemId: string): HealingItemDef | undefined {
  return HEALING_ITEMS[itemId.toLowerCase().replace(/[\s_]+/g, '-')];
}

/** All inventory key spellings (hyphen, underscore, and Gen 2 aliases) for a healing item id. */
export function getHealingItemInventoryKeys(itemId: string): string[] {
  const hyphen = itemId.toLowerCase().replace(/[\s_]+/g, '-');
  const underscore = hyphen.replace(/-/g, '_');
  const keys = new Set([hyphen, underscore, ...(ITEM_KEY_ALIASES[hyphen] ?? [])]);
  return [...keys];
}

const CURE_MESSAGES: Partial<Record<StatusCondition, string>> = {
  PSN: 'was cured of its poisoning!',
  TOX: 'was cured of its poisoning!',
  PAR: 'was cured of paralysis!',
  SLP: 'woke up!',
  BRN: 'was healed of its burn!',
  FRZ: 'was defrosted!',
};

/** Applies a single-target item. The target is only changed when the result is ok. */
export function applyHealingItem(target: PokemonInstance, def: HealingItemDef): HealingResult {
  const name = target.nickname;
  const noEffect = { ok: false, message: `It won't have any effect on ${name}!` };
  if (target.isEgg) return { ok: false, message: "It won't have any effect on an EGG!" };

  let message: string;
  if (def.revive) {
    if (target.currentHp > 0) return { ok: false, message: `${name} hasn't fainted!` };
    target.currentHp = Math.max(1, Math.floor(target.stats.hp * def.revive));
    target.status = 'NONE';
    target.sleepTurns = 0;
    message = `💎 ${name} recovered from fainting!`;
  } else {
    if (target.currentHp <= 0) {
      return def.heal ? { ok: false, message: `${name} has fainted! Use a Revive first.` } : noEffect;
    }
    const status = target.status && target.status !== 'NONE' ? target.status : undefined;
    const cured = status && def.cures?.includes(status) ? status : undefined;
    const healed = Math.min(def.heal ?? 0, Math.max(0, target.stats.hp - target.currentHp));
    if (!cured && healed <= 0) {
      return def.heal && !def.cures
        ? { ok: false, message: `It won't have any effect! (${name} is already at full HP)` }
        : noEffect;
    }
    target.currentHp += healed;
    if (cured) {
      target.status = 'NONE';
      target.sleepTurns = 0;
    }
    message =
      healed > 0 ? `💖 ${name}'s HP was restored by ${healed} point(s)!` : `✨ ${name} ${CURE_MESSAGES[cured!]}`;
  }

  if (def.bitter) {
    const friendship = target.friendship ?? 70;
    const tier = friendship < 100 ? 0 : friendship < 200 ? 1 : 2;
    target.friendship = Math.max(0, friendship - def.bitter[tier]);
    message += ' It tasted bitter…';
  }
  return { ok: true, message };
}

/**
 * Sacred Ash: only usable while a non-egg party member has fainted, then runs the original
 * HealParty (engine/events/sacred_ash.asm, engine/pokemon/health.asm) on every non-egg member:
 * full HP, no status, all PP restored.
 */
export function applySacredAsh(party: PokemonInstance[]): HealingResult {
  if (!party.some((p) => !p.isEgg && p.currentHp <= 0)) return { ok: false, message: "It won't have any effect!" };
  for (const p of party) {
    if (p.isEgg) continue;
    p.currentHp = p.stats.hp;
    p.status = 'NONE';
    p.sleepTurns = 0;
    for (const m of p.moves) m.currentPp = m.maxPp;
  }
  return { ok: true, message: '✨ Your party was fully restored!' };
}
