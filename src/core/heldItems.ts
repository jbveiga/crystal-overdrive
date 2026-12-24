/**
 * @fileoverview Held-item GIVE/TAKE/SWAP rules matching original Pokémon Crystal (pure TS, zero DOM/PixiJS).
 * @module core/heldItems
 * @exports HeldItemPocket, HeldItemInventory, HoldableItemEntry, GiveHeldItemResult, TakeHeldItemResult, normalizeHeldItemKey, isMailItemId, isKeyItemId, isItemHoldable, resolveHeldItemPocket, getHoldableBagItems, giveHeldItem, takeHeldItem
 * @layer core
 * @sections L1-16: Micro-Header | L17-99: Types & Sets | L100-298: Pure Rules
 *
 * Verified against `.pokecrystal-ref/`:
 * - `engine/pokemon/mon_menu.asm`: GiveTakePartyMonItem, TryGiveItemToPartymon, TakePartyItem
 * - `engine/items/pack.asm`: GiveItem
 * - `data/text/common_2.asm`: _PokemonHoldItemText, _PokemonTookItemText, _PokemonSwapItemText,
 *   _PokemonAskSwapItemText, _PokemonNotHoldingText, _PokemonRemoveMailText, _ItemCantHeldText,
 *   _AnEggCantHoldAnItemText
 * - `data/items/attributes.asm`: KEY_ITEM + CANT_TOSS cannot be held; ITEM/BALL pocket items can.
 *   Exp. Share is in ITEM pocket (holdable). TMs/HMs are excluded because TMs are reusable in this game.
 */

import type { PokemonInstance } from '../types/game';

export type HeldItemPocket = 'items' | 'berries' | 'balls';

export interface HeldItemInventory {
  items?: Partial<Record<string, number>>;
  berries?: Partial<Record<string, number>>;
  balls?: Partial<Record<string, number>>;
  keyItems?: string[];
}

export interface HoldableItemEntry {
  id: string;
  count: number;
  pocket: HeldItemPocket;
  isMail: boolean;
}

export type GiveHeldItemResult =
  | { status: 'given'; newItem: string; pocket: HeldItemPocket; message: string }
  | { status: 'swapped'; oldItem: string; newItem: string; oldPocket: HeldItemPocket; newPocket: HeldItemPocket; message: string }
  | { status: 'confirm_swap'; existingItem: string; newItem: string; message: string }
  | { status: 'error'; reason: 'egg' | 'cant_hold' | 'not_owned' | 'remove_mail'; message: string };

export type TakeHeldItemResult =
  | { status: 'taken'; item: string; pocket: HeldItemPocket; message: string }
  | { status: 'error'; reason: 'egg' | 'not_holding'; message: string };

/**
 * Key items from `data/items/attributes.asm` (`KEY_ITEM` + `CANT_TOSS`) plus
 * key/special items placed in `inventory.items` by Crystal Overdrive scripts.
 * `exp-share` is intentionally NOT here: it is in `ITEM` pocket in Crystal and is holdable.
 */
const NON_HOLDABLE_KEY_ITEMS: ReadonlySet<string> = new Set([
  'bicycle',
  'coin-case',
  'itemfinder',
  'old-rod',
  'good-rod',
  'super-rod',
  'red-scale',
  'secretpotion',
  'ss-ticket',
  's-s-ticket',
  'mystery-egg',
  'clear-bell',
  'silver-wing',
  'gs-ball',
  'blue-card',
  'card-key',
  'machine-part',
  'egg-ticket',
  'lost-item',
  'basement-key',
  'pass',
  'squirtbottle',
  'rainbow-wing',
  'expn-card',
  'radio-card',
  'map-card',
  'pokegear',
  'town-map',
  'coins',
  'dome-fossil',
  'helix-fossil',
  'old-amber',
]);

const KNOWN_BERRY_IDS: ReadonlySet<string> = new Set([
  'berry',
  'gold-berry',
  'goldberry',
  'psncureberry',
  'przcureberry',
  'burnt-berry',
  'ice-berry',
  'bitter-berry',
  'mint-berry',
  'mysteryberry',
  'miracleberry',
  'oran-berry',
  'pecha-berry',
]);

const TM_HM_ID_PATTERN = /^(tm|hm)\d+$/i;

export function normalizeHeldItemKey(itemId: string): string {
  return itemId.trim().toLowerCase().replace(/[\s_]+/g, '-');
}

export function isMailItemId(itemId: string | undefined): boolean {
  if (!itemId) return false;
  return itemId.toLowerCase().includes('mail');
}

export function isKeyItemId(itemId: string, ownedKeyItems?: string[]): boolean {
  const norm = normalizeHeldItemKey(itemId);
  if (!norm) return false;
  if (NON_HOLDABLE_KEY_ITEMS.has(norm)) return true;
  if (Array.isArray(ownedKeyItems)) {
    for (const k of ownedKeyItems) {
      if (typeof k === 'string' && normalizeHeldItemKey(k) === norm) {
        return true;
      }
    }
  }
  return false;
}

export function isItemHoldable(
  itemId: string,
  _pocket?: HeldItemPocket,
  ownedKeyItems?: string[]
): boolean {
  const norm = normalizeHeldItemKey(itemId);
  if (!norm) return false;
  if (TM_HM_ID_PATTERN.test(norm)) return false;
  if (isKeyItemId(norm, ownedKeyItems)) return false;
  return true;
}

export function resolveHeldItemPocket(
  itemId: string,
  inventory?: HeldItemInventory
): HeldItemPocket {
  if (inventory) {
    if (inventory.berries && Object.prototype.hasOwnProperty.call(inventory.berries, itemId)) {
      return 'berries';
    }
    if (inventory.balls && Object.prototype.hasOwnProperty.call(inventory.balls, itemId)) {
      return 'balls';
    }
    if (inventory.items && Object.prototype.hasOwnProperty.call(inventory.items, itemId)) {
      return 'items';
    }
  }

  const norm = normalizeHeldItemKey(itemId);
  if (KNOWN_BERRY_IDS.has(norm) || norm.endsWith('-berry') || norm.endsWith('-apricorn')) {
    return 'berries';
  }
  if (norm.endsWith('-ball') && norm !== 'smoke-ball' && norm !== 'gs-ball') {
    return 'balls';
  }
  return 'items';
}

/** Older saves filed the Smoke Ball with the Poké Balls; move it to the Items pocket. */
export function moveSmokeBallToItems(inventory: HeldItemInventory): void {
  const balls = inventory.balls as Record<string, number | undefined> | undefined;
  if (!balls) return;
  for (const id of Object.keys(balls)) {
    if (normalizeHeldItemKey(id) !== 'smoke-ball') continue;
    const items = (inventory.items ??= {}) as Record<string, number | undefined>;
    const total = (items['smoke-ball'] ?? 0) + (balls[id] ?? 0);
    if (total > 0) items['smoke-ball'] = total;
    delete balls[id];
  }
}

export function getHoldableBagItems(
  inventory: HeldItemInventory,
  formatName: (id: string) => string = (id) => id
): HoldableItemEntry[] {
  const out: HoldableItemEntry[] = [];
  const pockets: HeldItemPocket[] = ['items', 'berries', 'balls'];
  for (const pocket of pockets) {
    const bucket = inventory[pocket];
    if (!bucket) continue;
    for (const [id, count] of Object.entries(bucket)) {
      if ((count ?? 0) <= 0) continue;
      if (!isItemHoldable(id, pocket, inventory.keyItems)) continue;
      out.push({
        id,
        count: count!,
        pocket,
        isMail: isMailItemId(id),
      });
    }
  }
  out.sort((a, b) => formatName(a.id).localeCompare(formatName(b.id)));
  return out;
}

function defaultFormat(id: string): string {
  return id.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Gives an item from `inventory[pocket][itemId]` to `pkmn`, matching Crystal's `TryGiveItemToPartymon`.
 */
export function giveHeldItem(
  pkmn: PokemonInstance,
  itemId: string,
  pocket: HeldItemPocket,
  inventory: HeldItemInventory,
  formatName: (id: string) => string = defaultFormat,
  confirmSwap: boolean = false
): GiveHeldItemResult {
  if (pkmn.isEgg) {
    return { status: 'error', reason: 'egg', message: "An EGG can't hold an item." };
  }
  if (!isItemHoldable(itemId, pocket, inventory.keyItems)) {
    return { status: 'error', reason: 'cant_hold', message: "This item can't be held." };
  }

  const bucket = inventory[pocket];
  const currentCount = bucket?.[itemId] ?? 0;
  if (!bucket || currentCount <= 0) {
    return { status: 'error', reason: 'not_owned', message: "You don't have that item." };
  }

  const newName = formatName(itemId);

  if (pkmn.heldItem) {
    if (isMailItemId(pkmn.heldItem)) {
      return {
        status: 'error',
        reason: 'remove_mail',
        message: 'Please remove the MAIL first.',
      };
    }

    const oldItem = pkmn.heldItem;
    const oldName = formatName(oldItem);

    if (!confirmSwap) {
      return {
        status: 'confirm_swap',
        existingItem: oldItem,
        newItem: itemId,
        message: `${pkmn.nickname} is already holding ${oldName}. Switch items?`,
      };
    }

    // Consume 1 new item, return 1 old item to its pocket.
    bucket[itemId] = currentCount - 1;
    const oldPocket = resolveHeldItemPocket(oldItem, inventory);
    if (!inventory[oldPocket]) inventory[oldPocket] = {};
    inventory[oldPocket]![oldItem] = (inventory[oldPocket]![oldItem] ?? 0) + 1;
    pkmn.heldItem = itemId;

    return {
      status: 'swapped',
      oldItem,
      newItem: itemId,
      oldPocket,
      newPocket: pocket,
      message: `Took ${pkmn.nickname}'s ${oldName} and made it hold ${newName}.`,
    };
  }

  bucket[itemId] = currentCount - 1;
  pkmn.heldItem = itemId;
  return {
    status: 'given',
    newItem: itemId,
    pocket,
    message: `Made ${pkmn.nickname} hold ${newName}.`,
  };
}

/**
 * Takes `pkmn.heldItem` and returns 1 copy to the Bag, matching Crystal's `TakePartyItem`.
 */
export function takeHeldItem(
  pkmn: PokemonInstance,
  inventory: HeldItemInventory,
  formatName: (id: string) => string = defaultFormat
): TakeHeldItemResult {
  if (pkmn.isEgg) {
    return { status: 'error', reason: 'egg', message: "An EGG can't hold an item." };
  }
  if (!pkmn.heldItem) {
    return {
      status: 'error',
      reason: 'not_holding',
      message: `${pkmn.nickname} isn't holding anything.`,
    };
  }

  const oldItem = pkmn.heldItem;
  const oldPocket = resolveHeldItemPocket(oldItem, inventory);
  if (!inventory[oldPocket]) inventory[oldPocket] = {};
  inventory[oldPocket]![oldItem] = (inventory[oldPocket]![oldItem] ?? 0) + 1;
  pkmn.heldItem = undefined;

  return {
    status: 'taken',
    item: oldItem,
    pocket: oldPocket,
    message: `Took ${formatName(oldItem)} from ${pkmn.nickname}.`,
  };
}
