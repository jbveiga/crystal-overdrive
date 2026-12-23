/**
 * @fileoverview Poké Mart sell prices (half the buy price) and sellable-stock helpers.
 * @module ui/bag/ItemSellPrices
 * @role ItemSellPrices Catalog
 * @exports normalizeSellId, getSellPrice, getSellableStock, removeSellable, SellEntry
 * @layer ui
 */

import {
  EVOLUTION_STONE_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
  type BagInventory,
} from './BagItemCatalogs';

/**
 * Buy prices for items no shop catalog prices, as in the original's data/items/attributes.asm
 * (checked by tests/ui/itemPrices.test.ts). Anything absent here and in the catalogs cannot be sold:
 * key items, TMs/HMs, Master Ball and items not in Crystal. A listed price of 0 (Moon Stone) is still
 * offered, for $0.
 */
const UNSTOCKED_BUY_PRICES: Record<string, number> = {
  // Treasures
  nugget: 10000, stardust: 2000, 'star-piece': 9800, pearl: 1400, 'big-pearl': 7500,
  'tiny-mushroom': 500, 'big-mushroom': 5000,
  // Medicine
  'hyper-potion': 1200, 'max-potion': 2500, 'full-restore': 3000, 'burn-heal': 250, 'ice-heal': 250,
  'full-heal': 600, 'max-revive': 4000, 'sacred-ash': 200, ether: 1200, 'max-ether': 2000,
  elixer: 3000, 'max-elixer': 4500, 'pp-up': 9800, 'rare-candy': 4800,
  energypowder: 500, 'energy-root': 800, 'heal-powder': 450, 'revival-herb': 2800,
  // Field and battle
  'x-accuracy': 950, 'escape-rope': 550, everstone: 200,
  // Held items and gifts
  'rage-candy-bar': 300, 'exp-share': 3000, 'cleanse-tag': 200, leftovers: 200, 'smoke-ball': 200,
  'focus-band': 200, 'quick-claw': 100, 'kings-rock': 100, 'metal-coat': 100, 'dragon-scale': 2100,
  'up-grade': 2100, 'berserk-gene': 200, charcoal: 9800, 'mystic-water': 100, 'miracle-seed': 100,
  'soft-sand': 100, 'sharp-beak': 100, 'pink-bow': 100, 'black-belt': 100, 'hard-stone': 100,
  'poison-barb': 100, 'spell-tag': 100, magnet: 100, nevermeltice: 100, 'flower-mail': 50,
  // Kurt's Apricorn balls
  'level-ball': 150, 'lure-ball': 150, 'moon-ball': 150, 'friend-ball': 150, 'heavy-ball': 150,
  'love-ball': 150,
  // Berries and Apricorns
  berry: 10, 'gold-berry': 10, psncureberry: 10, przcureberry: 10, 'burnt-berry': 10,
  'ice-berry': 10, 'bitter-berry': 10, 'mint-berry': 10, mysteryberry: 10,
  'red-apricorn': 200, 'blu-apricorn': 200, 'ylw-apricorn': 200, 'grn-apricorn': 200,
  'wht-apricorn': 200, 'blk-apricorn': 200, 'pnk-apricorn': 200,
};

/** Spellings that different grant sites use for one item. */
const ID_ALIASES: Record<string, string> = {
  thunderstone: 'thunder-stone',
  goldberry: 'gold-berry',
  ragecandybar: 'rage-candy-bar',
};

const BUY_PRICES: ReadonlyMap<string, number> = new Map<string, number>([
  ...Object.entries(UNSTOCKED_BUY_PRICES),
  // The game's own shop prices win over the table above.
  ...[...MART_MEDICINE_CATALOG, ...MART_REPEL_CATALOG, ...MART_POKEBALL_CATALOG, ...EVOLUTION_STONE_CATALOG].map(
    (i): [string, number] => [i.id, i.price]
  ),
]);

export function normalizeSellId(rawId: string): string {
  const norm = rawId.toLowerCase().replace(/[\s_]+/g, '-');
  return ID_ALIASES[norm] ?? norm;
}

function getBuyPrice(rawId: string): number {
  return BUY_PRICES.get(normalizeSellId(rawId)) ?? 0;
}

/** What a shop pays for one: half the buy price. */
export function getSellPrice(rawId: string): number {
  return Math.floor(getBuyPrice(rawId) / 2);
}

export interface SellEntry {
  id: string; // normalized
  count: number;
  unitPrice: number;
}

const POCKETS = ['items', 'balls', 'berries'] as const;

function pocket(inventory: BagInventory, name: (typeof POCKETS)[number]): Record<string, number | undefined> {
  return (inventory[name] ?? {}) as Record<string, number | undefined>;
}

/** Owned sellable items; counts of one item under several keys or pockets are added, as the Bag shows them. */
export function getSellableStock(inventory: BagInventory): SellEntry[] {
  const stock = new Map<string, SellEntry>();
  for (const name of POCKETS) {
    for (const [rawId, count] of Object.entries(pocket(inventory, name))) {
      const unitPrice = getSellPrice(rawId);
      const id = normalizeSellId(rawId);
      if (!count || count <= 0 || !BUY_PRICES.has(id)) continue;
      const entry = stock.get(id) ?? { id, count: 0, unitPrice };
      entry.count += count;
      stock.set(id, entry);
    }
  }
  return [...stock.values()];
}

/** Removes up to `quantity` of an item and returns how many were removed. */
export function removeSellable(inventory: BagInventory, id: string, quantity: number): number {
  let left = quantity;
  for (const name of POCKETS) {
    const slots = pocket(inventory, name);
    for (const rawId of Object.keys(slots)) {
      const count = slots[rawId] ?? 0;
      if (left <= 0 || count <= 0 || normalizeSellId(rawId) !== id) continue;
      const taken = Math.min(count, left);
      left -= taken;
      if (count === taken) delete slots[rawId];
      else slots[rawId] = count - taken;
    }
  }
  return quantity - left;
}
