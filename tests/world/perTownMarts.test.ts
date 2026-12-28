/**
 * Per-town shop stock: data/items/marts.asm against MART_STOCK, then every clerk and story variant
 * through a real KeyZ press, the NPC router, the real shop screen, BUY clicks and the Bag.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { formatBagItemName } from '../../src/ui/bag/BagItemCatalogs';
import { getBuyPrice } from '../../src/ui/bag/ItemSellPrices';
import { MART_STOCK, martForClerk, type MartId } from '../../src/core/martStock';
import { BITTER_HERB_SHOP_ITEMS } from '../../src/world/interactions/GoldenrodUndergroundInteractions';
import { getNpcsForMap, createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readMap = (id: string): MapData => JSON.parse(read(`public/assets/data/maps/${id}.json`));

const TMS: Record<string, string> = {
  TM_HEADBUTT: 'TM02', TM_ROCK_SMASH: 'TM08', TM_HIDDEN_POWER: 'TM10', TM_SUNNY_DAY: 'TM11', TM_PROTECT: 'TM17',
  TM_RAIN_DANCE: 'TM18', TM_ICE_PUNCH: 'TM33', TM_SANDSTORM: 'TM37', TM_THUNDERPUNCH: 'TM41', TM_FIRE_PUNCH: 'TM48',
};
const SPECIAL: Record<string, string> = { TINYMUSHROOM: 'tiny-mushroom', RAGECANDYBAR: 'rage-candy-bar' };
const ourId = (asm: string) => TMS[asm] ?? SPECIAL[asm] ?? asm.toLowerCase().replace(/_/g, '-');

const flat = (s: string) => s.toLowerCase().replace(/_/g, '');

function originalMarts(): Map<string, string[]> {
  const marts = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of read('scripts/pokecrystal_raw/data__items__marts.asm').split('\n').map((l) => l.trim())) {
    const header = line.match(/^(Mart\w+):$/);
    if (header) marts.set(flat(header[1]), (current = []));
    else if (/^db\s+-1/.test(line)) current = null;
    else {
      const item = line.match(/^db\s+([A-Z]\w*)/);
      if (item) current?.push(item[1]);
    }
  }
  marts.delete('marts'); // the pointer table's own label
  return marts;
}

const EGG = 'EVENT_GAVE_MYSTERY_EGG_TO_ELM';
const TM02 = 'has_tm02_headbutt';
const TM08 = 'EVENT_GOT_TM08_ROCK_SMASH';

/** map, clerk, story flags, the list the original script opens. */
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

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];

/** Stands the player by the clerk, presses Z, and returns the shop screen that opened. */
function talkTo(mapId: string, npcId: string, flags: string[]) {
  resetDefaultContainers(mockDoc);
  const map = readMap(mapId);
  const storyFlags = new Set(flags);
  const people = getNpcsForMap(mapId, storyFlags);
  const npc = people.find((n) => n.id === npcId);
  expect(npc, `${mapId} ${npcId} is on the map`).toBeDefined();
  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < map.width && y < map.height && [0, 2].includes(map.collisionGrid[y * map.width + x]) &&
    !people.some((n) => n.x === x && n.y === y);
  let player: { x: number; y: number; direction: Direction } | undefined;
  for (const distance of npc!.talkAcrossCounter ? [1, 2] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const x = npc!.x - dx * distance;
      const y = npc!.y - dy * distance;
      if (!player && free(x, y)) player = { x, y, direction };
    }
  }
  expect(player, `${mapId} ${npcId} can be reached`).toBeDefined();

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
    removeEventListener: () => {},
  });
  const inventory: BagInventory = {
    money: 999999, badges: [], balls: {}, items: {}, berries: {}, tms: [], keyItems: [],
  };
  const bag = new BagAndMartUI('modal-container', inventory, [], () => {});
  const openMart = vi.fn((id?: string, stock?: MartId) => bag.openMart(id, stock));
  const router = createDefaultNpcInteractionRouter();
  const ctx: any = {
    player, storyFlags, inventory, openMart, playerName: 'GOLD', playerParty: [], defeatedTrainers: new Set(),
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
  return { bag, inventory, openMart };
}

const content = () => mockDoc.querySelector('#bag-content') as MockElement;
const stockRows = () => content().querySelectorAll('.mart-stock-row');
const rowIds = () => stockRows().map((r) => r.getAttribute('data-buy-id'));
const textOf = (el: MockElement): string =>
  [el.innerHTML, el.textContent, el.innerText, ...el.children.map(textOf)].join(' ');
/** The cards below the original list that have a BUY button. */
const sold = () =>
  content().children
    .filter((c) => ['.buy-med-btn', '.buy-repel-btn', '.buy-ball-btn', '.buy-tm-btn'].some((s) => c.querySelector(s)))
    .map((c) => c.innerHTML);
/** An item card's name, without its icon. */
const titleOf = (html: string) =>
  html.match(/font-size: 14px;">([^<]+)</)![1].replace(/^[^A-Za-z]+/, '').replace('Guard Spec.', 'Guard Spec').trim();

afterEach(() => vi.unstubAllGlobals());

describe('per-town shop stock', () => {
  it('holds all 34 lists of data/items/marts.asm, item for item and in order', () => {
    const original = originalMarts();
    expect(original.size).toBe(34);
    expect(Object.keys(MART_STOCK).map(flat).sort()).toEqual([...original.keys()].sort());
    for (const [martId, items] of Object.entries(MART_STOCK)) {
      expect(items, martId).toEqual(original.get(flat(martId))!.map(ourId));
    }
    expect(BITTER_HERB_SHOP_ITEMS.map((i) => i.id.replace('_', '-'))).toEqual(MART_STOCK.MART_UNDERGROUND);
  });

  it('charges the original price for every item of every list', () => {
    const prices = new Map<string, number>();
    let label = '';
    for (const line of read('scripts/pokecrystal_raw/data__items__attributes.asm').split('\n')) {
      label = line.match(/^;\s*(\w+)/)?.[1] ?? label;
      const price = line.match(/^\s*item_attribute\s+(\d+),/);
      if (price) prices.set(label, Number(price[1]));
    }
    for (const [asm, id] of [...originalMarts().values()].flat().map((a) => [a, ourId(a)])) {
      const key = id.startsWith('TM') ? id : asm;
      expect(prices.has(key), key).toBe(true);
      expect(getBuyPrice(id), key).toBe(prices.get(key));
    }
  });

  it('gives every list but the herb merchant a counter, and every shop clerk in the game a list', () => {
    expect(new Set(COUNTERS.map((c) => c[3])).size).toBe(Object.keys(MART_STOCK).length - 1);
    const unlisted = Object.values(createNpcsByMap())
      .flat()
      .filter((n) => n.action === 'OPEN_MART')
      .filter((n) => !COUNTERS.some((c) => c[1] === n.id) && !martForClerk(n.id, new Set()))
      .map((n) => n.id);
    // The Celadon Game Corner coin clerk is not a mart in the original.
    expect(unlisted).toEqual(['celadon_game_corner_clerk']);
  });

  it.each(COUNTERS)('%s %s %j sells %s, and each purchase reaches the Bag', (mapId, npcId, flags, martId) => {
    const { bag, inventory, openMart } = talkTo(mapId, npcId, flags);
    expect(openMart).toHaveBeenCalledWith(mapId, martId);
    const stock: string[] = MART_STOCK[martId];
    expect(rowIds()).toEqual(stock);

    // Nothing this counter sold before is lost: it is in the original list or still below it.
    const withList = [...stockRows().map((r) => r.innerHTML), ...sold()].map(titleOf);
    bag.openMart(mapId);
    const newCounter = ['cianwood_pharmacy', 'mahogany_mart', 'mount_moon_gift_shop'].includes(mapId);
    if (!newCounter) {
      for (const title of sold().map(titleOf)) expect(withList, `${martId} still sells ${title}`).toContain(title);
    }
    bag.openMart(mapId, martId);
    if (newCounter) expect(sold(), `${martId} sells only its original list`).toEqual([]);

    for (const id of stock) {
      const money = inventory.money;
      (stockRows().find((r) => r.getAttribute('data-buy-id') === id)!.querySelector('.mart-buy-btn') as MockElement).click();
      expect(inventory.money, id).toBe(money - getBuyPrice(id));
    }
    for (const id of stock) {
      if (id.startsWith('TM')) expect(inventory.tms, id).toContain(id);
      else expect((inventory.balls as Record<string, number>)[id] ?? inventory.items![id], id).toBe(1);
    }

    for (const tab of ['ITEMS', 'BALLS', 'TMS'] as const) {
      const ids = stock.filter((id) =>
        tab === 'TMS' ? id.startsWith('TM') : tab === 'BALLS' ? id.endsWith('-ball') : !id.startsWith('TM') && !id.endsWith('-ball')
      );
      if (ids.length === 0) continue;
      bag.open(tab);
      const shown = textOf(content());
      for (const id of ids) {
        const name = id.startsWith('TM') ? id : formatBagItemName(id);
        const plain = (s: string) => s.toLowerCase().replace(/é/g, 'e');
        expect(plain(shown), `${tab} ${name}`).toContain(plain(name));
      }
    }
  });

  it('keeps the story conditions: no list before the Secret Potion, during the raid, or after Lance', () => {
    // maps__CianwoodPharmacy.asm:16-19: before Jasmine explains, the pharmacist opens the mart.
    expect(talkTo('cianwood_pharmacy', 'cianwood_pharmacist', []).openMart).toHaveBeenCalledWith('cianwood_pharmacy', 'MART_CIANWOOD');
    expect(martForClerk('mahogany_mart_granny_2', new Set())).toBeUndefined();
    expect(martForClerk('mahogany_mart_pharmacist_0', new Set(['EVENT_DECIDED_TO_HELP_LANCE']))).toBeUndefined();
  });
});
