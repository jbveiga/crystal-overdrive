import { describe, it, expect, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import {
  BagAndMartUI,
  EVOLUTION_STONE_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
  type BagInventory,
} from '../../src/ui/BagAndMartUI';
import { DEPT_STORE_5F_TM_CATALOG, ITEM_DISPLAY_NAMES } from '../../src/ui/bag/BagItemCatalogs';
import { getSellPrice, normalizeSellId } from '../../src/ui/bag/ItemSellPrices';
import { BITTER_HERB_SHOP_ITEMS } from '../../src/world/interactions/GoldenrodUndergroundInteractions';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

/** Original spellings that differ from ours once lowercased and hyphenated. */
const ORIGINAL_IDS: Record<string, string> = {
  thunderstone: 'thunder-stone',
  tinymushroom: 'tiny-mushroom',
  blackbelt_i: 'black-belt',
  ragecandybar: 'rage-candy-bar',
  s_s_ticket: 'ss-ticket',
};

/** Price of every item, from data/items/attributes.asm. $9999 marks unused slots. */
const PRICES = new Map<string, number>();
let label = '';
// The file belongs in scripts/pokecrystal_raw/ and may still be in its pending/ folder.
const attributesFile = ['', 'pending/']
  .map((dir) => `scripts/pokecrystal_raw/${dir}data__items__attributes.asm`)
  .find((path) => existsSync(resolve(process.cwd(), path)))!;
for (const line of read(attributesFile).split('\n')) {
  const comment = line.match(/^;\s*(\w+)/);
  if (comment) label = comment[1].toLowerCase();
  const attr = line.match(/^\s*item_attribute\s+(\d+),/);
  if (attr) PRICES.set(ORIGINAL_IDS[label] ?? label.replace(/_/g, '-'), Number(attr[1]));
}

/** Sold by our shops but not items of the original, so there is no price to compare. */
const NOT_ORIGINAL = new Set([
  'net-ball', 'nest-ball', 'quick-ball', 'dusk-ball', 'timer-ball', 'repeat-ball', 'dream-ball', 'link-stone',
]);

const SHOP_GOODS = [...MART_MEDICINE_CATALOG, ...MART_REPEL_CATALOG, ...MART_POKEBALL_CATALOG];

/** Every id the sell screen could know about. */
const KNOWN_IDS = [
  ...new Set(
    [
      ...PRICES.keys(),
      ...[...SHOP_GOODS, ...EVOLUTION_STONE_CATALOG].map((i) => i.id),
      ...Object.keys(ITEM_DISPLAY_NAMES),
    ].map(normalizeSellId)
  ),
];

function open(inventory: Partial<BagInventory>, martId?: string): BagInventory {
  resetDefaultContainers(mockDoc);
  const full: BagInventory = { money: 999999, badges: [], balls: {}, items: {}, berries: {}, tms: [], ...inventory };
  new BagAndMartUI('modal-container', full, [], () => {}).openMart(martId);
  return full;
}
const content = () => mockDoc.querySelector('#bag-content') as MockElement;

/** name -> button of every item on the open BUY screen. */
function buyButtons(): Array<{ text: string; price: number; button: MockElement }> {
  return content().children.flatMap((card) =>
    ['.buy-med-btn', '.buy-repel-btn', '.buy-ball-btn', '.buy-tm-btn']
      .flatMap((cls) => card.querySelectorAll(cls))
      .map((button) => ({
        text: card.innerHTML,
        price: Number((button.textContent || '').replace(/\D/g, '')),
        button,
      }))
  );
}

describe('item prices match the original', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('reads the original price list', () => {
    expect(PRICES.get('ultra-ball')).toBe(1200);
    expect(PRICES.get('fast-ball')).toBe(150);
    expect(PRICES.get('moon-stone')).toBe(0);
    expect(PRICES.get('tm08')).toBe(1000);
  });

  it('has the original price for everything in every shop list', () => {
    const goods = [...SHOP_GOODS, ...EVOLUTION_STONE_CATALOG, ...DEPT_STORE_5F_TM_CATALOG, ...BITTER_HERB_SHOP_ITEMS];
    for (const { id, price } of goods) {
      const key = normalizeSellId(id);
      if (NOT_ORIGINAL.has(key)) expect(PRICES.has(key), key).toBe(false);
      else expect(price, key).toBe(PRICES.get(key));
    }
  });

  it('advertises the original price on every department store floor', () => {
    const listed = [...read('src/ui/DeptStoreElevatorUI.ts').matchAll(/'([^'(]+) \(₽(\d+)\)'/g)];
    expect(listed.length).toBeGreaterThan(30);
    for (const [, name, price] of listed) {
      if (name === 'Vitamins') continue; // a group, not one item
      const id = /^TM\d\d/.test(name)
        ? name.slice(0, 4).toLowerCase()
        : normalizeSellId(name.replace('é', 'e').replace('.', ''));
      expect(Number(price), name).toBe(PRICES.get(id));
    }
  });

  it('shows the original price on every BUY button of every shop screen', () => {
    const names = new Map<string, string>([
      ...SHOP_GOODS.map((i): [string, string] => [i.name, i.id]),
      ...DEPT_STORE_5F_TM_CATALOG.map((t): [string, string] => [t.name, t.id.toLowerCase()]),
    ]);
    const screens = [
      undefined, 'cherrygrove_mart', 'goldenrod_dept_store_2f', 'goldenrod_dept_store_3f',
      'goldenrod_dept_store_4f', 'goldenrod_dept_store_5f', 'goldenrod_dept_store_6f',
      'goldenrod_dept_store_roof', 'celadon_dept_store_6f',
    ];
    const seen = new Set<string>();
    for (const martId of screens) {
      open({ badges: ['1', '2', '3', '4', '5', '6', '7', '8'] }, martId);
      const buttons = buyButtons();
      expect(buttons.length, String(martId)).toBeGreaterThan(0);
      for (const { text, price } of buttons) {
        // "Super Potion" also ends in "Potion": the longest name is the item.
        const [name] = [...names.keys()]
          .filter((n) => text.includes(`${n}</span>`))
          .sort((a, b) => b.length - a.length);
        const id = names.get(name)!;
        expect(id, text).toBeDefined();
        seen.add(id);
        if (!NOT_ORIGINAL.has(id)) expect(price, `${martId} ${id}`).toBe(PRICES.get(id));
      }
    }
    // Moomoo Milk is on no Mart screen: the dairy farmer sells it in dialogue.
    expect([...names.values()].filter((id) => !seen.has(id))).toEqual(['moomoo-milk']);
    const farmer = read('src/world/interactions/JohtoTownServiceInteractions.ts');
    expect(farmer).toContain(`MOOMOO MILK for ¥${PRICES.get('moomoo-milk')}`);
  });

  it('takes the original price from the wallet for the corrected balls', () => {
    for (const [name, id, price] of [['Ultra Ball', 'ultra-ball', 1200], ['Fast Ball', 'fast-ball', 150]] as const) {
      const inventory = open({ money: 2000, badges: ['1', '2', '3', '4', '5'] });
      buyButtons().find((b) => b.text.includes(`${name}</span>`))!.button.click();
      expect(inventory.money, id).toBe(2000 - price);
      expect((inventory.balls as Record<string, number>)[id], id).toBe(1);
    }
  });

  it('offers half the original price on the SELL screen for every item, $0 for Moon Stone', () => {
    // Moon Stone is priced 0 in the original and is still offered.
    const sellable = KNOWN_IDS.filter((id) => getSellPrice(id) > 0 || id === 'moon-stone');
    const original = sellable.filter((id) => PRICES.has(id));
    expect(original.length).toBeGreaterThan(100);
    expect(sellable.filter((id) => !PRICES.has(id) && !NOT_ORIGINAL.has(id))).toEqual([]);
    // moon_stone is the spelling the game grants.
    open({ items: Object.fromEntries(KNOWN_IDS.map((id) => [id === 'moon-stone' ? 'moon_stone' : id, 1])) });
    (content().querySelector('.mart-mode-sell') as MockElement).click();
    const shown = new Map(
      content()
        .querySelectorAll('.mart-sell-row')
        .map((row) => [row.getAttribute('data-sell-id')!, row.querySelector('.mart-sell-price')!.textContent])
    );
    expect([...shown.keys()].sort()).toEqual([...sellable].sort());
    for (const id of original) expect(shown.get(id), id).toBe(`$${Math.floor(PRICES.get(id)! / 2)} each`);
    expect(shown.get('moon-stone')).toBe('$0 each');
    expect(shown.get('ultra-ball')).toBe('$600 each');
    expect(shown.get('fast-ball')).toBe('$75 each');
  });
});
