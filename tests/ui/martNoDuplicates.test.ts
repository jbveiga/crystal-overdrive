/**
 * Dataset-wide Poké Mart deduplication test:
 * - Verifies across every mart counter (all 33 shop counters + vending machines),
 *   every badge count (0..8), and every story-flag variant that no item id appears
 *   twice in the rendered BUY menu (original stock + shared catalog together).
 * - Verifies original stock items keep their exact order first and original prices
 *   from scripts/pokecrystal_raw/data__items__attributes.asm.
 * - Exercises the real clerk -> KeyZ -> BUY menu -> click flow for Cherrygrove,
 *   Violet, Goldenrod 2F, and Celadon.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import {
  DEPT_STORE_5F_TM_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
} from '../../src/ui/bag/BagItemCatalogs';
import { getBuyPrice, normalizeSellId } from '../../src/ui/bag/ItemSellPrices';
import { MART_STOCK, type MartId } from '../../src/core/martStock';
import { getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readMap = (id: string): MapData => JSON.parse(read(`public/assets/data/maps/${id}.json`));

const EGG = 'EVENT_GAVE_MYSTERY_EGG_TO_ELM';
const TM02 = 'has_tm02_headbutt';
const TM08 = 'EVENT_GOT_TM08_ROCK_SMASH';

const BADGE_IDS = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];

const TMS: Record<string, string> = {
  TM_HEADBUTT: 'TM02', TM_ROCK_SMASH: 'TM08', TM_HIDDEN_POWER: 'TM10', TM_SUNNY_DAY: 'TM11', TM_PROTECT: 'TM17',
  TM_RAIN_DANCE: 'TM18', TM_ICE_PUNCH: 'TM33', TM_SANDSTORM: 'TM37', TM_THUNDERPUNCH: 'TM41', TM_FIRE_PUNCH: 'TM48',
};
const SPECIAL: Record<string, string> = { TINYMUSHROOM: 'tiny-mushroom', RAGECANDYBAR: 'rage-candy-bar' };
const ourId = (asm: string) => TMS[asm] ?? SPECIAL[asm] ?? asm.toLowerCase().replace(/_/g, '-');

function loadOriginalPrices(): Map<string, number> {
  const prices = new Map<string, number>();
  let label = '';
  for (const line of read('scripts/pokecrystal_raw/data__items__attributes.asm').split('\n')) {
    const comment = line.match(/^;\s*(\w+)/);
    if (comment) label = comment[1];
    const price = line.match(/^\s*item_attribute\s+(\d+),/);
    if (price) prices.set(ourId(label), Number(price[1]));
  }
  return prices;
}

const ORIGINAL_PRICES = loadOriginalPrices();

const ALL_CATALOG_NAME_TO_ID: Array<[string, string]> = [
  ...MART_MEDICINE_CATALOG.map((m): [string, string] => [m.name, m.id]),
  ...MART_REPEL_CATALOG.map((r): [string, string] => [r.name, r.id]),
  ...MART_POKEBALL_CATALOG.map((b): [string, string] => [b.name, b.id]),
  ...DEPT_STORE_5F_TM_CATALOG.map((t): [string, string] => [`${t.id}: ${t.name}`, t.id]),
].sort((a, b) => b[0].length - a[0].length);

const canonKey = (id: string) => (id.startsWith('TM') || id.startsWith('tm') ? id.toUpperCase() : normalizeSellId(id));

function extractBuyRows(content: MockElement): Array<{ id: string; price: number; isStock: boolean; el: MockElement }> {
  const rows: Array<{ id: string; price: number; isStock: boolean; el: MockElement }> = [];
  for (const child of content.children) {
    const stockBtn = child.querySelector('.mart-buy-btn') as MockElement | null;
    if (stockBtn) {
      const id = child.getAttribute('data-buy-id') || '';
      const priceText = stockBtn.textContent || stockBtn.innerText || '';
      rows.push({
        id,
        price: Number(priceText.replace(/\D/g, '')),
        isStock: true,
        el: child,
      });
      continue;
    }
    const catBtn = (
      child.querySelector('.buy-med-btn') ??
      child.querySelector('.buy-repel-btn') ??
      child.querySelector('.buy-ball-btn') ??
      child.querySelector('.buy-tm-btn')
    ) as MockElement | null;
    if (!catBtn) continue;

    let id = child.getAttribute('data-buy-id') || '';
    if (!id) {
      const html = child.innerHTML;
      const match = ALL_CATALOG_NAME_TO_ID.find(([name]) => html.includes(`${name}</span>`));
      id = match ? match[1] : `UNKNOWN:${html.slice(0, 40)}`;
    }
    const priceText = catBtn.textContent || catBtn.innerText || '';
    rows.push({
      id,
      price: Number(priceText.replace(/\D/g, '')),
      isStock: false,
      el: child,
    });
  }
  return rows;
}

/** [mapId, npcId, flags, expectedMartId] for every counter in the game. */
const COUNTERS: Array<[string, string, string[], MartId]> = [
  ['cherrygrove_mart', 'mart_clerk', [], 'MART_CHERRYGROVE'],
  ['cherrygrove_mart', 'mart_clerk', [EGG], 'MART_CHERRYGROVE_DEX'],
  ['violet_mart', 'mart_clerk_violet', [], 'MART_VIOLET'],
  ['azalea_mart', 'azalea_mart_clerk', [], 'MART_AZALEA'],
  ['cianwood_pharmacy', 'cianwood_pharmacist', ['has_secret_potion'], 'MART_CIANWOOD'],
  ['goldenrod_dept_store_2f', 'dept_clerk_2f', [], 'MART_GOLDENROD_2F_1'],
  ['goldenrod_dept_store_2f', 'goldenrod_dept_store_2f_clerk_13_6', [], 'MART_GOLDENROD_2F_2'],
  ['goldenrod_dept_store_3f', 'dept_clerk_3f', [], 'MART_GOLDENROD_3F'],
  ['goldenrod_dept_store_4f', 'dept_clerk_4f', [], 'MART_GOLDENROD_4F'],
  ['goldenrod_dept_store_5f', 'dept_clerk_5f', [], 'MART_GOLDENROD_5F_1'],
  ['goldenrod_dept_store_5f', 'dept_clerk_5f', [TM02], 'MART_GOLDENROD_5F_2'],
  ['goldenrod_dept_store_5f', 'dept_clerk_5f', [TM08], 'MART_GOLDENROD_5F_3'],
  ['goldenrod_dept_store_5f', 'dept_clerk_5f', [TM02, TM08], 'MART_GOLDENROD_5F_4'],
  ['olivine_mart', 'olivine_clerk', [], 'MART_OLIVINE'],
  ['ecruteak_mart', 'ecruteak_clerk', [], 'MART_ECRUTEAK'],
  ['mahogany_mart', 'mahogany_mart_pharmacist_0', [], 'MART_MAHOGANY_1'],
  ['mahogany_mart', 'mahogany_mart_granny_2', ['EVENT_CLEARED_ROCKET_HIDEOUT'], 'MART_MAHOGANY_2'],
  ['blackthorn_mart', 'blackthorn_mart_clerk_0', [], 'MART_BLACKTHORN'],
  ['viridian_mart', 'viridian_mart_clerk_0', [], 'MART_VIRIDIAN'],
  ['pewter_mart', 'pewter_mart_clerk_0', [], 'MART_PEWTER'],
  ['cerulean_mart', 'cerulean_mart_clerk_1_3', [], 'MART_CERULEAN'],
  ['lavender_mart', 'lavender_mart_clerk_0', [], 'MART_LAVENDER'],
  ['vermilion_mart', 'vermilion_mart_clerk_0', [], 'MART_VERMILION'],
  ['celadon_dept_store_2f', 'celadon_dept_store_2f_clerk_left', [], 'MART_CELADON_2F_1'],
  ['celadon_dept_store_2f', 'celadon_dept_store_2f_clerk_right', [], 'MART_CELADON_2F_2'],
  ['celadon_dept_store_3f', 'celadon_dept_store_3f_clerk', [], 'MART_CELADON_3F'],
  ['celadon_dept_store_4f', 'celadon_dept_store_4f_clerk', [], 'MART_CELADON_4F'],
  ['celadon_dept_store_5f', 'celadon_dept_store_5f_clerk_left', [], 'MART_CELADON_5F_1'],
  ['celadon_dept_store_5f', 'celadon_dept_store_5f_clerk_right', [], 'MART_CELADON_5F_2'],
  ['fuchsia_mart', 'fuchsia_mart_clerk', [], 'MART_FUCHSIA'],
  ['saffron_mart', 'saffron_mart_boy_0', [], 'MART_SAFFRON'],
  ['mount_moon_gift_shop', 'mount_moon_gift_shop_gramps_0', [], 'MART_MT_MOON'],
  ['mount_moon_gift_shop', 'mount_moon_gift_shop_gramps_1', [], 'MART_MT_MOON'],
  ['indigo_plateau_poke_center', 'indigo_plateau_clerk', [], 'MART_INDIGO_PLATEAU'],
];

const VENDING_MARTS = [
  'goldenrod_dept_store_6f',
  'goldenrod_dept_store_roof',
  'celadon_dept_store_6f',
];

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];

function openViaClerk(mapId: string, npcId: string, flags: string[], badgeCount: number) {
  resetDefaultContainers(mockDoc);
  const map = readMap(mapId);
  const storyFlags = new Set(flags);
  const people = getNpcsForMap(mapId, storyFlags);
  const npc = people.find((n) => n.id === npcId);
  expect(npc, `${mapId} ${npcId}`).toBeDefined();

  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < map.width && y < map.height &&
    [0, 2].includes(map.collisionGrid[y * map.width + x]) &&
    !people.some((n) => n.x === x && n.y === y);

  let player: { x: number; y: number; direction: Direction } | undefined;
  for (const distance of npc!.talkAcrossCounter ? [1, 2] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const x = npc!.x - dx * distance;
      const y = npc!.y - dy * distance;
      if (!player && free(x, y)) player = { x, y, direction };
    }
  }
  expect(player, `${mapId} ${npcId} reachable`).toBeDefined();

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
    removeEventListener: () => {},
  });

  const inventory: BagInventory = {
    money: 999999,
    badges: BADGE_IDS.slice(0, badgeCount),
    balls: {},
    items: {},
    berries: {},
    tms: [],
    keyItems: [],
  };
  const bag = new BagAndMartUI('modal-container', inventory, [], () => {});
  const router = createDefaultNpcInteractionRouter();
  const ctx: any = {
    player, storyFlags, inventory, playerName: 'GOLD', playerParty: [], defeatedTrainers: new Set(),
    openMart: (id?: string, stock?: MartId) => bag.openMart(id, stock),
    openDialogue: (_pages: string[], _speaker?: string, done?: () => void) => done?.(),
    audioManager: { playSfx: () => {} },
    saveCurrentGame: () => {},
    showToast: () => {},
    getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => false,
    advanceDialogue: () => {},
    onInteract: () => {
      const [, dx, dy] = DIRS.find((d) => d[0] === player!.direction)!;
      const target =
        people.find((n) => n.x === player!.x + dx && n.y === player!.y + dy) ??
        people.find((n) => n.talkAcrossCounter && n.x === player!.x + 2 * dx && n.y === player!.y + 2 * dy);
      if (target) router.dispatch(target, map, ctx);
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { bag, inventory, content: mockDoc.querySelector('#bag-content') as MockElement };
}

afterEach(() => vi.unstubAllGlobals());

describe('Poké Mart deduplication (original stock + shared catalog)', () => {
  it('lists no duplicate item ids in any MART_STOCK list or shared catalog', () => {
    for (const [martId, items] of Object.entries(MART_STOCK)) {
      const keys = items.map(canonKey);
      expect(new Set(keys).size, `${martId} internal duplicates`).toBe(keys.length);
    }
    const checkCatalog = (name: string, items: Array<{ id: string }>) => {
      const keys = items.map((i) => canonKey(i.id));
      expect(new Set(keys).size, `${name} internal duplicates`).toBe(keys.length);
    };
    checkCatalog('MART_MEDICINE_CATALOG (general)', MART_MEDICINE_CATALOG.filter((m) => !m.farmExclusive));
    checkCatalog('MART_MEDICINE_CATALOG (3F)', MART_MEDICINE_CATALOG.filter((m) => m.deptStoreFloor === '3F'));
    checkCatalog('MART_MEDICINE_CATALOG (4F)', MART_MEDICINE_CATALOG.filter((m) => m.deptStoreFloor === '4F'));
    checkCatalog('MART_MEDICINE_CATALOG (6F)', MART_MEDICINE_CATALOG.filter((m) => m.deptStoreFloor === '6F'));
    checkCatalog('MART_REPEL_CATALOG', MART_REPEL_CATALOG);
    checkCatalog('MART_POKEBALL_CATALOG', MART_POKEBALL_CATALOG);
    checkCatalog('DEPT_STORE_5F_TM_CATALOG', DEPT_STORE_5F_TM_CATALOG);
  });

  it('shows every item at most once across all 33 shop counters x 9 badge counts (0..8)', () => {
    const duplicates: string[] = [];
    for (const [mapId, npcId, flags, martId] of COUNTERS) {
      for (let badges = 0; badges <= 8; badges++) {
        resetDefaultContainers(mockDoc);
        const inventory: BagInventory = {
          money: 999999,
          badges: BADGE_IDS.slice(0, badges),
          balls: {},
          items: {},
          berries: {},
          tms: [],
          keyItems: [],
        };
        const bag = new BagAndMartUI('modal-container', inventory, [], () => {});
        bag.openMart(mapId, martId);
        const rows = extractBuyRows(mockDoc.querySelector('#bag-content') as MockElement);
        const seen = new Set<string>();
        for (const row of rows) {
          const key = canonKey(row.id);
          expect(key, `${mapId} (${martId}) badges=${badges} unknown id`).not.toMatch(/^UNKNOWN:/);
          if (seen.has(key)) {
            duplicates.push(`${mapId}/${npcId} (${martId}, flags=${flags.join(',') || 'none'}, badges=${badges}): ${row.id}`);
          }
          seen.add(key);
        }

        // Original stock order comes first, with original prices.
        const stock = MART_STOCK[martId];
        expect(rows.slice(0, stock.length).map((r) => r.id), `${martId} badges=${badges} order`).toEqual(stock);
        for (let i = 0; i < stock.length; i++) {
          const expectedPrice = ORIGINAL_PRICES.get(stock[i]);
          if (expectedPrice !== undefined) {
            expect(rows[i].price, `${martId} ${stock[i]} price`).toBe(expectedPrice);
          }
        }
      }
    }
    expect(duplicates, `Duplicate items found:\n${duplicates.join('\n')}`).toEqual([]);
  });

  it('shows every item at most once for vending machines and fallback openMart() across 0..8 badges', () => {
    for (const martId of [...VENDING_MARTS, undefined]) {
      for (let badges = 0; badges <= 8; badges++) {
        resetDefaultContainers(mockDoc);
        const inventory: BagInventory = {
          money: 999999,
          badges: BADGE_IDS.slice(0, badges),
          balls: {},
          items: {},
          berries: {},
          tms: [],
          keyItems: [],
        };
        const bag = new BagAndMartUI('modal-container', inventory, [], () => {});
        bag.openMart(martId);
        const rows = extractBuyRows(mockDoc.querySelector('#bag-content') as MockElement);
        const keys = rows.map((r) => canonKey(r.id));
        expect(new Set(keys).size, `${martId ?? 'default'} badges=${badges}`).toBe(keys.length);
      }
    }
  });

  const SPOT_CHECKS: Array<[string, string, string[], MartId, number]> = [
    ['cherrygrove_mart', 'mart_clerk', [], 'MART_CHERRYGROVE', 0],
    ['cherrygrove_mart', 'mart_clerk', [EGG], 'MART_CHERRYGROVE_DEX', 1],
    ['violet_mart', 'mart_clerk_violet', [], 'MART_VIOLET', 1],
    ['goldenrod_dept_store_2f', 'dept_clerk_2f', [], 'MART_GOLDENROD_2F_1', 3],
    ['goldenrod_dept_store_2f', 'goldenrod_dept_store_2f_clerk_13_6', [], 'MART_GOLDENROD_2F_2', 3],
    ['celadon_dept_store_2f', 'celadon_dept_store_2f_clerk_left', [], 'MART_CELADON_2F_1', 8],
    ['celadon_dept_store_2f', 'celadon_dept_store_2f_clerk_right', [], 'MART_CELADON_2F_2', 8],
    ['celadon_dept_store_3f', 'celadon_dept_store_3f_clerk', [], 'MART_CELADON_3F', 8],
    ['celadon_dept_store_4f', 'celadon_dept_store_4f_clerk', [], 'MART_CELADON_4F', 8],
    ['celadon_dept_store_5f', 'celadon_dept_store_5f_clerk_left', [], 'MART_CELADON_5F_1', 8],
    ['celadon_dept_store_5f', 'celadon_dept_store_5f_clerk_right', [], 'MART_CELADON_5F_2', 8],
  ];

  it.each(SPOT_CHECKS)(
    'real buy menu via KeyZ: %s %s %j (%s, %i badges) has unique rows, original stock first, and buys cleanly',
    (mapId, npcId, flags, martId, badges) => {
      const { inventory, content } = openViaClerk(mapId, npcId, flags, badges);
      const rows = extractBuyRows(content);
      const keys = rows.map((r) => canonKey(r.id));
      expect(new Set(keys).size, `${mapId} ${martId} unique`).toBe(keys.length);
      expect(rows.slice(0, MART_STOCK[martId].length).map((r) => r.id)).toEqual(MART_STOCK[martId]);

      // Click the first original stock BUY button and verify money/bag updated
      const first = rows[0];
      const moneyBefore = inventory.money;
      const btn = first.el.querySelector('.mart-buy-btn') as MockElement;
      expect(btn).not.toBeNull();
      btn.click();
      expect(inventory.money).toBe(moneyBefore - getBuyPrice(first.id));
    }
  );

  it('does not render an empty 5F TM CORNER header when MART_GOLDENROD_5F_4 lists all 5 TMs', () => {
    const { content } = openViaClerk('goldenrod_dept_store_5f', 'dept_clerk_5f', [TM02, TM08], 5);
    const html = content.children.map((c) => c.innerText || c.innerHTML).join('\n');
    expect(html).not.toContain('5F TM CORNER');
  });
});
