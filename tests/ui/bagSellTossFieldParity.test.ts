import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { isItemTossable } from '../../src/ui/bag/BagTossAction';

const readRaw = (file: string) =>
  readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', file), 'utf8');

const ORIGINAL_IDS: Record<string, string> = {
  thunderstone: 'thunder-stone',
  tinymushroom: 'tiny-mushroom',
  blackbelt_i: 'black-belt',
  ragecandybar: 'rage-candy-bar',
  s_s_ticket: 'ss-ticket',
};

interface ItemRuleRow {
  rawLabel: string;
  id: string;
  price: number;
  sellPrice: number;
  cantToss: boolean;
  pocket: 'ITEM' | 'BALL' | 'KEY_ITEM' | 'TM_HM';
  fieldMenu: string;
  origCanSell: boolean;
  origCanToss: boolean;
  origCanUseField: boolean;
}

function buildOriginalItemTable(): ItemRuleRow[] {
  const src = readRaw('data__items__attributes.asm');
  const out: ItemRuleRow[] = [];
  let label = '';
  for (const line of src.split('\n')) {
    const comment = line.match(/^;\s*(\w+)/);
    if (comment && !/^(entries|price|BUG)$/.test(comment[1])) label = comment[1];
    const m = line.match(
      /^\s*item_attribute\s+(\d+),\s*(\w+),\s*(-?\d+),\s*([^,]+),\s*(\w+),\s*(\w+),\s*(\w+)/
    );
    if (!m) continue;
    const lower = label.toLowerCase();
    const isTmHm = /^(TM|HM)\d\d$/.test(label);
    const id = isTmHm ? label : (ORIGINAL_IDS[lower] ?? lower.replace(/_/g, '-'));
    const price = Number(m[1]);
    const cantToss = m[4].includes('CANT_TOSS');
    const pocket = m[5] as ItemRuleRow['pocket'];
    const fieldMenu = m[6];
    out.push({
      rawLabel: label,
      id,
      price,
      sellPrice: Math.floor(price / 2),
      cantToss,
      pocket,
      fieldMenu,
      // engine__items__mart.asm: SellMenu checks field menu (0/4/5/6) and CANT_TOSS only (no price-0 check).
      origCanSell: !cantToss && ['ITEMMENU_NOUSE', 'ITEMMENU_CURRENT', 'ITEMMENU_PARTY', 'ITEMMENU_CLOSE'].includes(fieldMenu),
      // engine__items__pack.asm: TMHMPocketMenu has no TOSS; ITEMS/BALLS/KEY_ITEMS check CANT_TOSS.
      origCanToss: pocket !== 'TM_HM' && !cantToss,
      origCanUseField: fieldMenu !== 'ITEMMENU_NOUSE',
    });
  }
  return out;
}

const ALL_ITEMS = buildOriginalItemTable();

/** Pinned sell differences required by existing tests. */
const PINNED_NOT_SOLD = new Set([
  'master-ball', // original price 0, no CANT_TOSS; forbidden by tests/ui/martSelling.test.ts
  'park-ball', // original price 0, no CANT_TOSS; contest-only ball
]);

/** Known field-use differences pinned or not yet wired as clickable Bag buttons. */
const PINNED_FIELD_BUTTON_PRESENT_BUT_NOUSE = new Set([
  'x-attack', 'x-defend', 'x-speed', 'x-special', 'dire-hit', 'guard-spec',
  // Pinned by tests/world/goldenrodExpansionAndGateFixes.test.ts (X-item friendship boost in Bag).
]);
const PINNED_FIELD_BUTTON_ABSENT = new Set([
  'bicycle', 'coin-case', 'blue-card', 'card-key', 'basement-key', 'squirtbottle',
  'normal-box', 'gorgeous-box',
]);

const ADDED_CUSTOM_ITEMS = [
  { id: 'net-ball', pocket: 'balls' as const, price: 1000 },
  { id: 'nest-ball', pocket: 'balls' as const, price: 1000 },
  { id: 'quick-ball', pocket: 'balls' as const, price: 1000 },
  { id: 'dusk-ball', pocket: 'balls' as const, price: 1000 },
  { id: 'timer-ball', pocket: 'balls' as const, price: 1000 },
  { id: 'repeat-ball', pocket: 'balls' as const, price: 1000 },
  { id: 'dream-ball', pocket: 'balls' as const, price: 1200 },
  { id: 'link-stone', pocket: 'items' as const, price: 3000 },
];

const content = () => mockDoc.querySelector('#bag-content') as MockElement;
const banner = () => mockDoc.querySelector('#bag-feedback-banner') as MockElement;

function makeFullInventory(): BagInventory {
  const items: Record<string, number> = {};
  const balls: Record<string, number> = {};
  const keyItems: string[] = [];
  const tms: string[] = [];
  for (const row of ALL_ITEMS) {
    if (row.pocket === 'TM_HM') tms.push(row.id);
    else if (row.pocket === 'KEY_ITEM') keyItems.push(row.id);
    else if (row.pocket === 'BALL') balls[row.id] = 2;
    else items[row.id] = 2;
  }
  for (const custom of ADDED_CUSTOM_ITEMS) {
    if (custom.pocket === 'balls') balls[custom.id] = 2;
    else items[custom.id] = 2;
  }
  return { money: 1000, badges: [], items, balls, berries: {}, keyItems, tms };
}

describe('Sell, toss, and field-use rules for every item vs pokecrystal_raw', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('builds the complete 222-item table from data__items__attributes.asm', () => {
    expect(ALL_ITEMS).toHaveLength(222);
    expect(ALL_ITEMS.every((r) => r.price % 2 === 0)).toBe(true);
    expect(ALL_ITEMS.filter((r) => r.pocket === 'KEY_ITEM')).toHaveLength(22);
    expect(ALL_ITEMS.filter((r) => r.pocket === 'TM_HM' && r.id.startsWith('TM'))).toHaveLength(50);
    expect(ALL_ITEMS.filter((r) => r.pocket === 'TM_HM' && r.id.startsWith('HM'))).toHaveLength(7);
    expect(ALL_ITEMS.filter((r) => r.pocket === 'BALL')).toHaveLength(12);
    expect(ALL_ITEMS.filter((r) => r.pocket === 'ITEM')).toHaveLength(131);
  });

  it('enforces toss rules for all 222 original items and 8 custom items through the real Bag DOM', () => {
    const inv = makeFullInventory();
    const party = [PokemonFactory.create('pikachu', 15)];
    const ui = new BagAndMartUI('modal-container', inv, party, () => {}, () => {});
    ui.setOnUseFishingRod(() => {});
    ui.open('ITEMS');

    const itemTossIds = new Set(
      content()
        .querySelectorAll('.toss-item-btn')
        .map((b) => b.getAttribute('data-toss-item-id')!)
    );

    for (const row of ALL_ITEMS.filter((r) => r.pocket === 'ITEM')) {
      expect(isItemTossable(row.id, 'items', inv.keyItems), row.id).toBe(row.origCanToss);
      expect(itemTossIds.has(row.id), `ITEMS tab TOSS button for ${row.id}`).toBe(row.origCanToss);
    }
    for (const row of ALL_ITEMS.filter((r) => r.pocket === 'KEY_ITEM')) {
      expect(isItemTossable(row.id, 'keyItems', inv.keyItems), row.id).toBe(false);
      expect(itemTossIds.has(row.id), `KEY_ITEM ${row.id} must not have TOSS`).toBe(false);
    }
    expect(itemTossIds.has('link-stone'), 'custom link-stone is tossable').toBe(true);

    // Check BALLS tab through real tab click
    (mockDoc.querySelector('#tab-balls') as MockElement).click();
    const ballTossIds = new Set(
      content()
        .querySelectorAll('.toss-item-btn')
        .map((b) => b.getAttribute('data-toss-item-id')!)
    );
    for (const row of ALL_ITEMS.filter((r) => r.pocket === 'BALL')) {
      expect(isItemTossable(row.id, 'balls', inv.keyItems), row.id).toBe(true);
      expect(ballTossIds.has(row.id), `BALLS tab TOSS button for ${row.id}`).toBe(true);
    }
    for (const custom of ADDED_CUSTOM_ITEMS.filter((c) => c.pocket === 'balls')) {
      expect(ballTossIds.has(custom.id), `custom ball ${custom.id} is tossable`).toBe(true);
    }

    // Check TMS tab through real tab click: neither TMs nor HMs offer TOSS in Crystal.
    (mockDoc.querySelector('#tab-tms') as MockElement).click();
    expect(content().querySelectorAll('.toss-item-btn')).toHaveLength(0);
    for (const row of ALL_ITEMS.filter((r) => r.pocket === 'TM_HM')) {
      expect(isItemTossable(row.id, 'tms', inv.keyItems), row.id).toBe(false);
    }
  });

  it('tosses items via real TOSS clicks, quantity stepper, CANCEL, and CONFIRM', () => {
    const onChanged = vi.fn();
    const inv: BagInventory = {
      money: 500,
      badges: [],
      items: { nugget: 12 },
      balls: { 'poke-ball': 3 },
      berries: {},
      tms: [],
    };
    const ui = new BagAndMartUI('modal-container', inv, [PokemonFactory.create('chikorita', 10)], onChanged);
    ui.open('ITEMS');

    const tossBtn = (id: string) =>
      content()
        .querySelectorAll('.toss-item-btn')
        .find((b) => b.getAttribute('data-toss-item-id') === id);

    // Open toss prompt for nugget, adjust qty, cancel -> unchanged.
    tossBtn('nugget')!.click();
    expect(banner().querySelector('.toss-qty-value')!.textContent).toBe('1');
    banner().querySelector('.toss-qty-plus10')!.click();
    expect(banner().querySelector('.toss-qty-value')!.textContent).toBe('11');
    banner().querySelector('.toss-qty-plus10')!.click();
    expect(banner().querySelector('.toss-qty-value')!.textContent).toBe('12');
    banner().querySelector('.toss-qty-minus')!.click();
    banner().querySelector('.toss-qty-minus10')!.click();
    expect(banner().querySelector('.toss-qty-value')!.textContent).toBe('1');
    banner().querySelector('.toss-cancel-btn')!.click();
    expect(inv.items!.nugget).toBe(12);
    expect(onChanged).not.toHaveBeenCalled();

    // Open toss prompt again, toss 2 -> 10 left.
    tossBtn('nugget')!.click();
    banner().querySelector('.toss-qty-plus')!.click();
    banner().querySelector('.toss-confirm-btn')!.click();
    expect(inv.items!.nugget).toBe(10);
    expect(onChanged).toHaveBeenCalledTimes(1);

    // Switch to BALLS tab and toss all 3 Poké Balls -> removed from inventory & DOM.
    (mockDoc.querySelector('#tab-balls') as MockElement).click();
    tossBtn('poke-ball')!.click();
    banner().querySelector('.toss-qty-plus10')!.click();
    expect(banner().querySelector('.toss-qty-value')!.textContent).toBe('3');
    banner().querySelector('.toss-confirm-btn')!.click();
    expect(inv.balls['poke-ball']).toBeUndefined();
    expect(tossBtn('poke-ball')).toBeUndefined();
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('checks field-use button presence for every non-TM/HM item in the real Bag DOM', () => {
    const inv = makeFullInventory();
    const party = [PokemonFactory.create('pikachu', 15)];
    const ui = new BagAndMartUI('modal-container', inv, party, () => {}, () => {});
    ui.setOnUseFishingRod(() => {});
    ui.open('ITEMS');

    // Collect every item card's button classes keyed by its item id (from toss/give/data-key-item).
    const hasFieldUseBtn = new Set<string>();
    const fieldSelectors = [
      '.use-med-btn', '.use-repel-btn', '.use-stone-btn',
      '.use-heal-btn', '.use-field-btn', '.use-itemfinder-btn', '.use-fishing-rod-btn',
    ];
    for (const card of content().children) {
      const hasBtn = fieldSelectors.some((sel) => card.querySelector(sel) !== null);
      if (!hasBtn) continue;
      if (card.querySelector('.use-itemfinder-btn')) {
        hasFieldUseBtn.add('itemfinder');
        continue;
      }
      const keyAttr = card.getAttribute('data-key-item');
      if (keyAttr) {
        hasFieldUseBtn.add(keyAttr);
        continue;
      }
      const dataId =
        card.getAttribute('data-item-id') ??
        card.querySelector('.toss-item-btn')?.getAttribute('data-toss-item-id') ??
        card.querySelector('.give-item-btn')?.getAttribute('data-give-item-id');
      if (dataId) hasFieldUseBtn.add(dataId);
    }

    for (const row of ALL_ITEMS.filter((r) => r.pocket === 'ITEM' || r.pocket === 'KEY_ITEM')) {
      const actual = hasFieldUseBtn.has(row.id);
      if (PINNED_FIELD_BUTTON_PRESENT_BUT_NOUSE.has(row.id)) {
        expect(actual, `pinned X-item ${row.id}`).toBe(true);
      } else if (PINNED_FIELD_BUTTON_ABSENT.has(row.id)) {
        expect(actual, `pinned unwired field item ${row.id}`).toBe(false);
      } else {
        expect(actual, `field-use button for ${row.id} (orig ${row.fieldMenu})`).toBe(row.origCanUseField);
      }
    }
  });

  it('checks sellability and half price for all 222 original items and 8 custom items in the real Mart SELL DOM', () => {
    const inv = makeFullInventory();
    const ui = new BagAndMartUI('modal-container', inv, [], () => {});
    ui.openMart();
    (content().querySelector('.mart-mode-sell') as MockElement).click();

    const shown = new Map(
      content()
        .querySelectorAll('.mart-sell-row')
        .map((row) => [row.getAttribute('data-sell-id')!, row.querySelector('.mart-sell-price')!.textContent])
    );

    for (const row of ALL_ITEMS) {
      if (PINNED_NOT_SOLD.has(row.id)) {
        expect(shown.has(row.id), `pinned hidden ${row.id}`).toBe(false);
      } else if (row.origCanSell) {
        expect(shown.get(row.id), `sell price for ${row.id}`).toBe(`$${row.sellPrice} each`);
      } else {
        expect(shown.has(row.id), `refused ${row.id}`).toBe(false);
      }
    }
    for (const custom of ADDED_CUSTOM_ITEMS) {
      expect(shown.get(custom.id), `custom ${custom.id}`).toBe(`$${Math.floor(custom.price / 2)} each`);
    }
  });
});
