import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import {
  BARGAIN_SHOP_ITEMS,
  getGoldenrodUndergroundInteractions,
} from '../../src/world/interactions/GoldenrodUndergroundInteractions';
import { normalizeSellId } from '../../src/ui/bag/ItemSellPrices';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const readRaw = (file: string) =>
  readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', file), 'utf8');

const ORIGINAL_IDS: Record<string, string> = {
  thunderstone: 'thunder-stone',
  tinymushroom: 'tiny-mushroom',
  blackbelt_i: 'black-belt',
  ragecandybar: 'rage-candy-bar',
  s_s_ticket: 'ss-ticket',
};

interface OriginalItemAttr {
  rawLabel: string;
  id: string;
  price: number;
  permissions: string;
  cantToss: boolean;
  pocket: string;
  fieldMenu: string;
}

function parseAttributes(): OriginalItemAttr[] {
  const src = readRaw('data__items__attributes.asm');
  const out: OriginalItemAttr[] = [];
  let label = '';
  for (const line of src.split('\n')) {
    const comment = line.match(/^;\s*(\w+)/);
    if (comment) label = comment[1];
    const m = line.match(
      /^\s*item_attribute\s+(\d+),\s*(\w+),\s*(-?\d+),\s*([^,]+),\s*(\w+),\s*(\w+),\s*(\w+)/
    );
    if (!m) continue;
    const lower = label.toLowerCase();
    const isTmHm = /^(TM|HM)\d\d$/.test(label);
    const id = isTmHm ? label : (ORIGINAL_IDS[lower] ?? lower.replace(/_/g, '-'));
    const permissions = m[4].trim();
    out.push({
      rawLabel: label,
      id,
      price: Number(m[1]),
      permissions,
      cantToss: permissions.includes('CANT_TOSS'),
      pocket: m[5],
      fieldMenu: m[6],
    });
  }
  return out;
}

function parseBargainShop(): Array<{ id: string; price: number }> {
  const src = readRaw('data__items__bargain_shop.asm');
  return [...src.matchAll(/dbw\s+(\w+),\s*(\d+)/g)].map((m) => ({
    id: m[1].toLowerCase(),
    price: Number(m[2]),
  }));
}

const ALL_ORIGINAL_ITEMS = parseAttributes();
const ORIGINAL_BARGAIN = parseBargainShop();

/** Known discrepancies pinned by existing tests (cannot change without written exception). */
const PINNED_BARGAIN_PRICES: Record<string, number> = {
  stardust: 950, // original 900; pinned by tests/world/goldenrodPhaseAFixes.test.ts:176,262
};
const PINNED_HIDDEN_SELLABLE = new Set([
  'master-ball', // original price 0, no CANT_TOSS; pinned hidden by tests/ui/martSelling.test.ts:74,145
  'park-ball', // original price 0, no CANT_TOSS; Bug-Catching Contest-only ball, not sellable here
]);
const PINNED_HIDDEN_HMS = new Set(['HM01', 'HM02', 'HM03', 'HM04', 'HM05', 'HM06', 'HM07']);

const ALLOWED_FIELD_MENUS = new Set([
  'ITEMMENU_NOUSE',
  'ITEMMENU_CURRENT',
  'ITEMMENU_PARTY',
  'ITEMMENU_CLOSE',
]);

function content(): MockElement {
  return mockDoc.querySelector('#bag-content') as MockElement;
}
function click(selector: string, root: MockElement = content()): void {
  const el = root.querySelector(selector);
  if (!el) throw new Error(`missing selector: ${selector}`);
  el.click();
}
function openMart(inventory: Partial<BagInventory>): BagInventory {
  resetDefaultContainers(mockDoc);
  const full: BagInventory = {
    money: 1000,
    badges: [],
    balls: {},
    items: {},
    berries: {},
    tms: [],
    keyItems: [],
    ...inventory,
  };
  new BagAndMartUI('modal-container', full, [], () => {}).openMart();
  return full;
}

describe('Goldenrod bargain shop and Poké Mart sell rules vs pokecrystal_raw', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('original SellMenu checks field menu and CANT_TOSS with no price-0 check, and opens TMHMPocket', () => {
    const martAsm = readRaw('engine__items__mart.asm');
    const itemsAsm = readRaw('engine__items__items.asm');
    const packAsm = readRaw('engine__items__pack.asm');

    const sellBlock = martAsm.slice(martAsm.indexOf('SellMenu:'), martAsm.indexOf('MartSellHowManyText:'));
    expect(sellBlock).toContain('farcall CheckItemMenu');
    expect(sellBlock).toContain('farcall _CheckTossableItem');
    expect(sellBlock).toContain('ld hl, MartCantBuyText');
    expect(sellBlock).not.toContain('GetItemPrice'); // price is only read later in SelectQuantityToSell

    const tossBlock = itemsAsm.slice(itemsAsm.indexOf('_CheckTossableItem::'), itemsAsm.indexOf('CheckSelectableItem:'));
    expect(tossBlock).toContain('bit CANT_TOSS_F, a');

    const depositTmBlock = packAsm.slice(packAsm.indexOf('.TMHMPocket:'), packAsm.indexOf('PC_Mart_ItemsPocketMenuHeader:') > 0 ? packAsm.indexOf('PC_Mart_ItemsPocketMenuHeader:') : undefined);
    expect(depositTmBlock).toContain('farcall TMHMPocket');
  });

  it('buys every Goldenrod Bargain Shop item via NPC interaction and resells each via real SELL clicks', () => {
    expect(ORIGINAL_BARGAIN.length).toBe(5);
    expect(BARGAIN_SHOP_ITEMS.map((i) => i.id)).toEqual(ORIGINAL_BARGAIN.map((i) => i.id));

    const bargainHandler = getGoldenrodUndergroundInteractions().find((r) =>
      r.actions?.includes('BARGAIN_MERCHANT')
    )!;
    const inv: BagInventory = { money: 20000, badges: [], balls: {}, items: {}, berries: {}, tms: [] };
    const storyFlags = new Set<string>();
    const ctx: Partial<NpcInteractionContext> = {
      inventory: inv,
      storyFlags,
      gameClock: { getDayOfWeek: () => 1, getTimeOfDay: () => 'MORNING' } as any,
      openDialogue: () => {},
      saveCurrentGame: () => {},
      showToast: () => {},
    };
    const npc = { id: 'bargain_merchant', speaker: '💎 BARGAIN SHOP', x: 7, y: 11 } as any;

    let expectedMoney = 20000;
    for (const orig of ORIGINAL_BARGAIN) {
      const ours = BARGAIN_SHOP_ITEMS.find((i) => i.id === orig.id)!;
      expect(ours.price, orig.id).toBe(PINNED_BARGAIN_PRICES[orig.id] ?? orig.price);
      bargainHandler.handler(npc, {} as any, ctx as NpcInteractionContext);
      expectedMoney -= ours.price;
      expect(inv.money, `after buying ${orig.id}`).toBe(expectedMoney);
      expect((inv.items as Record<string, number>)[orig.id], `bag has ${orig.id}`).toBe(1);
    }

    // Resell every bought bargain item through real SELL UI clicks (proves Pearl and Big Pearl are obtainable & sellable).
    openMart({ money: 1000, items: { ...inv.items } });
    click('.mart-mode-sell');
    const rows = content().querySelectorAll('.mart-sell-row');
    expect(rows.map((r) => r.getAttribute('data-sell-id')).sort()).toEqual(
      ORIGINAL_BARGAIN.map((i) => normalizeSellId(i.id)).sort()
    );
    for (const orig of ORIGINAL_BARGAIN) {
      const sellId = normalizeSellId(orig.id);
      const attr = ALL_ORIGINAL_ITEMS.find((a) => a.id === sellId)!;
      const expectedResale = Math.floor(attr.price / 2);
      const row = content()
        .querySelectorAll('.mart-sell-row')
        .find((r) => r.getAttribute('data-sell-id') === sellId)!;
      expect(row.querySelector('.mart-sell-price')!.textContent, sellId).toBe(`$${expectedResale} each`);
      click('.mart-sell-btn', row);
      click('.mart-sell-confirm-btn');
    }
    expect(content().querySelectorAll('.mart-sell-row')).toHaveLength(0);
  });

  it('matches original sellability and half-price payout across all 222 items in attributes.asm via real clicks', () => {
    expect(ALL_ORIGINAL_ITEMS.length).toBe(222);

    const expectedSellable: OriginalItemAttr[] = [];
    const expectedRefused: OriginalItemAttr[] = [];
    for (const attr of ALL_ORIGINAL_ITEMS) {
      const origCanSell = !attr.cantToss && ALLOWED_FIELD_MENUS.has(attr.fieldMenu);
      if (origCanSell && !PINNED_HIDDEN_SELLABLE.has(attr.id)) {
        expectedSellable.push(attr);
      } else {
        expectedRefused.push(attr);
      }
    }

    // Verify all 7 HMs have CANT_TOSS in original and are currently hidden (pinned by martSelling.test.ts).
    const hms = ALL_ORIGINAL_ITEMS.filter((a) => PINNED_HIDDEN_HMS.has(a.id));
    expect(hms).toHaveLength(7);
    for (const hm of hms) expect(hm.cantToss, hm.id).toBe(true);

    // Build inventory with every item in its corresponding pocket.
    const items: Record<string, number> = {};
    const balls: Record<string, number> = {};
    const keyItems: string[] = [];
    const tms: string[] = [];
    for (const attr of ALL_ORIGINAL_ITEMS) {
      if (attr.pocket === 'TM_HM') tms.push(attr.id);
      else if (attr.pocket === 'KEY_ITEM') keyItems.push(attr.id);
      else if (attr.pocket === 'BALL') balls[attr.id] = 1;
      else items[attr.id] = 1;
    }

    openMart({ money: 1000, items, balls, keyItems, tms });
    click('.mart-mode-sell');
    const shown = new Map(
      content()
        .querySelectorAll('.mart-sell-row')
        .map((row) => [row.getAttribute('data-sell-id')!, row.querySelector('.mart-sell-price')!.textContent])
    );

    expect([...shown.keys()].sort()).toEqual(expectedSellable.map((a) => a.id).sort());
    for (const attr of expectedSellable) {
      expect(shown.get(attr.id), attr.id).toBe(`$${Math.floor(attr.price / 2)} each`);
    }
    for (const attr of expectedRefused) {
      expect(shown.has(attr.id), `should not list ${attr.id}`).toBe(false);
    }

    // Confirm real click selling for the price-0 Moon Stone, and check Master Ball & HM01 are absent.
    const moonRow = content()
      .querySelectorAll('.mart-sell-row')
      .find((r) => r.getAttribute('data-sell-id') === 'moon-stone')!;
    expect(moonRow).toBeDefined();
    expect(moonRow.querySelector('.mart-sell-price')!.textContent).toBe('$0 each');
    click('.mart-sell-btn', moonRow);
    click('.mart-sell-confirm-btn');
    expect(content().querySelectorAll('.mart-sell-row').some((r) => r.getAttribute('data-sell-id') === 'moon-stone')).toBe(false);
  });
});
