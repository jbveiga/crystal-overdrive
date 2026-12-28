import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
const keyListeners: Array<(e: unknown) => void> = [];
(globalThis as any).document = mockDoc;
(globalThis as any).window = {
  addEventListener: (type: string, fn: (e: unknown) => void) => {
    if (type === 'keydown') keyListeners.push(fn);
  },
  removeEventListener: (_type: string, fn: (e: unknown) => void) => {
    const i = keyListeners.indexOf(fn);
    if (i >= 0) keyListeners.splice(i, 1);
  },
};

import {
  BagAndMartUI,
  EVOLUTION_STONE_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
  type BagInventory,
} from '../../src/ui/BagAndMartUI';
import { ITEM_DISPLAY_NAMES } from '../../src/ui/bag/BagItemCatalogs';

const COUNTERS = [
  undefined,
  'cherrygrove_mart',
  'goldenrod_dept_store_2f',
  'goldenrod_dept_store_3f',
  'goldenrod_dept_store_4f',
  'goldenrod_dept_store_5f',
];
const VENDING = ['goldenrod_dept_store_6f', 'goldenrod_dept_store_roof', 'celadon_dept_store_6f'];

/** Half of the Gen 2 buy price, for items no shop catalog prices. */
const UNSTOCKED_SELL: Record<string, number> = {
  nugget: 5000, stardust: 1000, 'star-piece': 4900, pearl: 700, 'big-pearl': 3750,
  'tiny-mushroom': 250, 'big-mushroom': 2500, 'hyper-potion': 600, 'max-potion': 1250,
  'full-restore': 1500, 'burn-heal': 125, 'ice-heal': 125, 'full-heal': 300, 'max-revive': 2000,
  'sacred-ash': 100, ether: 600, 'max-ether': 1000, elixer: 1500, 'max-elixer': 2250, 'pp-up': 4900,
  'rare-candy': 2400, energypowder: 250, 'energy-root': 400, 'heal-powder': 225,
  'revival-herb': 1400, 'x-accuracy': 475, 'escape-rope': 275, everstone: 100,
  'rage-candy-bar': 150, 'exp-share': 1500, 'cleanse-tag': 100, leftovers: 100, 'smoke-ball': 100,
  'focus-band': 100, 'quick-claw': 50, 'kings-rock': 50, 'metal-coat': 50, 'dragon-fang': 50, 'dragon-scale': 1050,
  'up-grade': 1050, 'berserk-gene': 100, 'amulet-coin': 50, charcoal: 4900, 'mystic-water': 50, 'miracle-seed': 50,
  'soft-sand': 50, 'sharp-beak': 50, 'pink-bow': 50, 'black-belt': 50, 'hard-stone': 50,
  'poison-barb': 50, 'spell-tag': 50, magnet: 50, nevermeltice: 50, 'flower-mail': 25, blackglasses: 50,
  'level-ball': 75, 'lure-ball': 75, 'moon-ball': 75, 'friend-ball': 75, 'heavy-ball': 75,
  'love-ball': 75, berry: 5, 'gold-berry': 5, psncureberry: 5, przcureberry: 5, 'burnt-berry': 5,
  'ice-berry': 5, 'bitter-berry': 5, 'mint-berry': 5, mysteryberry: 5, 'red-apricorn': 100,
  'blu-apricorn': 100, 'ylw-apricorn': 100, 'grn-apricorn': 100, 'wht-apricorn': 100,
  'blk-apricorn': 100, 'pnk-apricorn': 100,
};

/** Shop catalog items sell for half the game's own price. */
const CATALOG = [
  ...MART_MEDICINE_CATALOG,
  ...MART_REPEL_CATALOG,
  ...MART_POKEBALL_CATALOG,
  ...EVOLUTION_STONE_CATALOG,
];
const SELL: Record<string, number> = {
  ...UNSTOCKED_SELL,
  ...Object.fromEntries(CATALOG.map((i) => [i.id, Math.floor(i.price / 2)])),
};

/** Everything else the game puts in the bag: must never be listed. */
const NOT_SELLABLE = [
  'machine-part', 'machine_part', 'expn-card', 'card-key', 'basement-key', 'ss-ticket',
  'secretpotion', 'red-scale', 'red_scale', 'coins', 'coin_case', 'pass', 'lost-item', 'TM07',
  'master_ball', 'dome_fossil', 'helix_fossil', 'old_amber', 'oran-berry', 'pecha-berry',
];

/** Second spellings of one item. */
const ALIASES: Record<string, string> = { ragecandybar: 'rage-candy-bar', goldberry: 'gold-berry' };

function content(): MockElement {
  return mockDoc.querySelector('#bag-content') as MockElement;
}
function press(selector: string, root: MockElement = content()): void {
  const el = root.querySelector(selector);
  if (!el) throw new Error(`missing ${selector}`);
  el.click();
}
function rows(): MockElement[] {
  return content().querySelectorAll('.mart-sell-row');
}
function rowFor(id: string): MockElement | undefined {
  return rows().find((r) => r.getAttribute('data-sell-id') === id);
}
function textOf(selector: string, root: MockElement = content()): string {
  return root.querySelector(selector)?.textContent ?? '';
}
function money(): string {
  return (mockDoc.querySelector('#bag-money') as MockElement).innerText;
}

function open(inventory: Partial<BagInventory>, martId?: string) {
  const full: BagInventory = { money: 1000, badges: [], balls: {}, items: {}, berries: {}, tms: [], ...inventory };
  const onChanged = vi.fn();
  const ui = new BagAndMartUI('modal-container', full, [], onChanged);
  ui.openMart(martId);
  return { ui, inventory: full, onChanged };
}

describe('Poké Mart selling', () => {
  beforeEach(() => {
    resetDefaultContainers(mockDoc);
    keyListeners.length = 0;
  });

  it('either sells or deliberately refuses every item the catalogs, names list and map data know', () => {
    const data = readFileSync(resolve(process.cwd(), 'public/assets/data/overworld_items.json'), 'utf8');
    const overworldIds = [...data.matchAll(/"(?:itemId|berryId)":\s*"([^"]+)"/g)].map((m) => m[1]);
    const norm = (id: string) => id.toLowerCase().replace(/_/g, '-');
    const refused = new Set([...NOT_SELLABLE, 'coin-case'].map(norm));
    const unaccounted = [...CATALOG.map((i) => i.id), ...Object.keys(ITEM_DISPLAY_NAMES), ...overworldIds]
      .map(norm)
      .map((id) => ALIASES[id] ?? id)
      .filter((id) => !/^(tm|hm)/.test(id) && !refused.has(id) && !(id in SELL));
    expect(overworldIds.length).toBeGreaterThan(100);
    expect(unaccounted).toEqual([]);
  });

  it('lists and sells every sellable item at half price through real clicks', () => {
    for (const [id, price] of Object.entries(SELL)) {
      resetDefaultContainers(mockDoc);
      const pocket = id.endsWith('-ball') ? 'balls' : /berry|apricorn/.test(id) ? 'berries' : 'items';
      const key = pocket === 'berries' ? id.replace(/-/g, '_') : id;
      const { inventory } = open({ [pocket]: { [key]: 2 } });
      press('.mart-mode-sell');
      const row = rowFor(id);
      expect(row, id).toBeDefined();
      expect(textOf('.mart-sell-count', row), id).toBe('x2');
      expect(textOf('.mart-sell-price', row), id).toBe(`$${price} each`);
      press('.mart-sell-btn', row);
      press('.mart-sell-confirm-btn');
      expect(inventory.money, id).toBe(1000 + price);
      expect((inventory[pocket] as Record<string, number>)[key], id).toBe(1);
    }
  });

  it('never lists key items, HMs, Master Ball or items the original does not have', () => {
    const refused = {
      items: Object.fromEntries([...NOT_SELLABLE, 'coin-case'].map((id) => [id, 1])),
      balls: { 'master-ball': 1 } as BagInventory['balls'],
      keyItems: ['BICYCLE', 'old_rod', 'MYSTERY EGG'],
    };
    // An owned TM is the only thing listed: the original's TM01 has no CANT_TOSS, HM01 does.
    open({ ...refused, tms: ['TM01', 'HM01'] });
    press('.mart-mode-sell');
    expect(rows().map((r) => r.getAttribute('data-sell-id'))).toEqual(['TM01']);
    expect(textOf('.mart-sell-price', rows()[0])).toBe('$1500 each');

    resetDefaultContainers(mockDoc);
    open({ ...refused, tms: ['HM01'] });
    press('.mart-mode-sell');
    expect(rows()).toHaveLength(0);
    expect(content().querySelector('.mart-sell-empty')).not.toBeNull();
  });

  it('picks a quantity within 1..owned, updates money, header, counts and saves', () => {
    const { inventory, onChanged } = open({ items: { nugget: 12 } });
    press('.mart-mode-sell');
    press('.mart-sell-btn');
    press('.mart-qty-minus');
    expect(textOf('.mart-sell-qty')).toBe('1');
    press('.mart-qty-plus10');
    press('.mart-qty-plus10');
    expect(textOf('.mart-sell-qty')).toBe('12');
    press('.mart-qty-minus10');
    press('.mart-qty-plus');
    expect(textOf('.mart-sell-total')).toBe('I can pay you $15000.');
    press('.mart-sell-confirm-btn');
    expect(inventory.money).toBe(16000);
    expect(money()).toBe('$16,000');
    expect(inventory.items).toEqual({ nugget: 9 });
    expect(textOf('.mart-sell-count')).toBe('x9');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('removes an item from the list once all of it is sold, across two spellings', () => {
    const { inventory } = open({ items: { 'kings-rock': 1, kings_rock: 1 } });
    press('.mart-mode-sell');
    expect(textOf('.mart-sell-count')).toBe('x2');
    press('.mart-sell-btn');
    press('.mart-qty-plus');
    press('.mart-sell-confirm-btn');
    expect(inventory.items).toEqual({});
    expect(inventory.money).toBe(1100);
    expect(rows()).toHaveLength(0);
  });

  it('changes nothing on CANCEL or Escape', () => {
    const { ui, inventory, onChanged } = open({ items: { stardust: 3 } });
    press('.mart-mode-sell');
    press('.mart-sell-btn');
    press('.mart-qty-plus');
    press('.mart-sell-cancel-btn');
    expect(textOf('.mart-sell-count')).toBe('x3');

    press('.mart-sell-btn');
    for (const fn of [...keyListeners]) fn({ key: 'Escape', preventDefault: () => {} });
    expect(ui.isOpen()).toBe(false);
    expect(inventory.money).toBe(1000);
    expect(inventory.items).toEqual({ stardust: 3 });
    expect(onChanged).not.toHaveBeenCalled();

    ui.openMart();
    expect(content().querySelector('.buy-ball-btn')).not.toBeNull();
  });

  it('offers SELL at every counter but not at vending machines, and BUY returns to the shop', () => {
    for (const martId of COUNTERS) {
      resetDefaultContainers(mockDoc);
      open({ items: { nugget: 1 } }, martId);
      press('.mart-mode-sell');
      expect(rowFor('nugget'), String(martId)).toBeDefined();
      press('.mart-mode-buy');
      expect(rows(), String(martId)).toHaveLength(0);
    }
    for (const martId of VENDING) {
      resetDefaultContainers(mockDoc);
      open({ items: { nugget: 1 } }, martId);
      expect(content().querySelector('.mart-mode-sell'), martId).toBeNull();
    }
  });

  it('caps the wallet at 999999', () => {
    const { inventory } = open({ money: 999000, items: { nugget: 1 } });
    press('.mart-mode-sell');
    press('.mart-sell-btn');
    press('.mart-sell-confirm-btn');
    expect(inventory.money).toBe(999999);
  });
});
