import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MockDocument, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = vi.fn();
(globalThis as any).removeEventListener = vi.fn();

import {
  BagAndMartUI,
  MART_MEDICINE_CATALOG,
  MART_REPEL_CATALOG,
  MART_POKEBALL_CATALOG,
  EVOLUTION_STONE_CATALOG,
  type BagInventory,
} from '../../src/ui/BagAndMartUI';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import {
  BITTER_HERB_SHOP_ITEMS,
  BARGAIN_SHOP_ITEMS,
} from '../../src/world/interactions/GoldenrodUndergroundInteractions';
import { BATTLE_TOWER_VITAMINS } from '../../src/world/interactions/BattleTowerInteractions';
import { DAY_SIBLINGS } from '../../src/world/npcs/daySiblingsAndElmDialogue';
import type { PokemonInstance } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');
const OVERWORLD_ITEMS_PATH = path.join(ROOT, 'public/assets/data/overworld_items.json');
const WORLD_DIR = path.join(ROOT, 'src/world');

type SourceKind =
  | 'overworld_item_ball'
  | 'overworld_hidden_item'
  | 'overworld_fruit_tree'
  | 'add_overworld_item'
  | 'direct_inventory_items'
  | 'direct_inventory_balls'
  | 'direct_inventory_key_items'
  | 'day_sibling'
  | 'herb_shop'
  | 'bargain_shop'
  | 'battle_tower'
  | 'bug_contest'
  | 'mart_medicine'
  | 'mart_repel'
  | 'mart_ball'
  | 'evolution_stone';

interface GameItemEntry {
  rawId: string;
  source: SourceKind;
  delivery: 'addOverworldItem' | 'items' | 'balls' | 'keyItems';
}

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsFiles(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

function collectEveryGameItem(): GameItemEntry[] {
  const entries: GameItemEntry[] = [];
  const seen = new Set<string>();
  const add = (entry: GameItemEntry) => {
    const key = `${entry.delivery}:${entry.rawId}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  // 1. Ground items, hidden items, and fruit trees from real data file
  const owData = JSON.parse(fs.readFileSync(OVERWORLD_ITEMS_PATH, 'utf8'));
  for (const ball of owData.itemBalls || []) {
    add({ rawId: ball.itemId, source: 'overworld_item_ball', delivery: 'addOverworldItem' });
  }
  for (const hidden of owData.hiddenItems || []) {
    add({ rawId: hidden.itemId, source: 'overworld_hidden_item', delivery: 'addOverworldItem' });
  }
  for (const tree of owData.fruitTrees || []) {
    add({ rawId: tree.berryId, source: 'overworld_fruit_tree', delivery: 'addOverworldItem' });
  }

  // 2. NPC gifts / quest rewards / direct writes across src/world/
  for (const file of walkTsFiles(WORLD_DIR)) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/addOverworldItemToInventory\??\(['"]([^'"]+)['"]/g)) {
      add({ rawId: m[1], source: 'add_overworld_item', delivery: 'addOverworldItem' });
    }
    for (const m of src.matchAll(/inventory\.items\[['"]([^'"]+)['"]\]\s*=/g)) {
      add({ rawId: m[1], source: 'direct_inventory_items', delivery: 'items' });
    }
    for (const m of src.matchAll(/inventory\.items\.([a-zA-Z0-9_]+)\s*=/g)) {
      add({ rawId: m[1], source: 'direct_inventory_items', delivery: 'items' });
    }
    for (const m of src.matchAll(/inventory\.balls\[['"]([^'"]+)['"]\]\s*=/g)) {
      add({ rawId: m[1], source: 'direct_inventory_balls', delivery: 'balls' });
    }
    for (const m of src.matchAll(/keyItems\.push\(['"]([^'"]+)['"]\)/g)) {
      add({ rawId: m[1], source: 'direct_inventory_key_items', delivery: 'keyItems' });
    }
  }

  // 3. Day siblings, specialty shops, battle tower, bug contest prizes
  for (const sibling of Object.values(DAY_SIBLINGS)) {
    add({ rawId: sibling.itemId, source: 'day_sibling', delivery: 'items' });
  }
  for (const item of BITTER_HERB_SHOP_ITEMS) {
    add({ rawId: item.id, source: 'herb_shop', delivery: 'items' });
  }
  for (const item of BARGAIN_SHOP_ITEMS) {
    add({ rawId: item.id, source: 'bargain_shop', delivery: 'items' });
  }
  for (const itemId of BATTLE_TOWER_VITAMINS) {
    add({ rawId: itemId, source: 'battle_tower', delivery: 'items' });
  }
  for (const prizeId of ['sun_stone', 'everstone', 'goldberry', 'berry']) {
    add({ rawId: prizeId, source: 'bug_contest', delivery: 'addOverworldItem' });
  }

  // 4. Mart & evolution stone catalogs
  for (const med of MART_MEDICINE_CATALOG) {
    add({ rawId: med.id, source: 'mart_medicine', delivery: 'items' });
  }
  for (const repel of MART_REPEL_CATALOG) {
    add({ rawId: repel.id, source: 'mart_repel', delivery: 'items' });
  }
  for (const ball of MART_POKEBALL_CATALOG) {
    add({ rawId: ball.id, source: 'mart_ball', delivery: 'balls' });
  }
  for (const stone of EVOLUTION_STONE_CATALOG) {
    add({ rawId: stone.id, source: 'evolution_stone', delivery: 'items' });
  }

  return entries;
}

function makeDummyParty(): PokemonInstance[] {
  return [
    {
      speciesId: 'cyndaquil',
      name: 'Cyndaquil',
      nickname: 'CYNDAQUIL',
      level: 10,
      types: ['Fire'],
      currentHp: 30,
      stats: { hp: 30, attack: 16, defense: 14, spAttack: 17, spDefense: 15, speed: 18 },
      status: 'NONE',
      moves: [],
      exp: 0,
      friendship: 70,
    } as unknown as PokemonInstance,
  ];
}

function normalizeForLooseMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

describe('Bag renders every item id the game can give', () => {
  beforeEach(() => {
    resetDefaultContainers(mockDoc);
  });

  it('draws every ground, hidden, fruit tree, gift, shop, prize, and mart item with its name and count', () => {
    const entries = collectEveryGameItem();
    expect(entries.length).toBeGreaterThan(80);

    const invisible: Array<{ rawId: string; source: SourceKind; delivery: string; pocket: string }> = [];
    const missionManager = { checkStoryFlags: vi.fn(), completeMission: vi.fn() } as any;

    for (const entry of entries) {
      resetDefaultContainers(mockDoc);
      const inventory: BagInventory = {
        balls: {},
        items: {},
        berries: {},
        tms: [],
        keyItems: [],
        money: 3000,
        badges: [],
      };
      const storyFlags = new Set<string>();

      let targetTab: 'ITEMS' | 'TMS' | 'BALLS' = 'ITEMS';
      let pocket = entry.delivery;

      if (entry.delivery === 'addOverworldItem') {
        OverworldTrainerSightAndTourController.addOverworldItemToInventory(
          entry.rawId,
          inventory,
          storyFlags,
          missionManager
        );
        const resolved = OverworldItemManager.resolveItemPocket(entry.rawId);
        pocket = resolved;
        if (resolved === 'BALLS') targetTab = 'BALLS';
        else if (resolved === 'TMS') targetTab = 'TMS';
        else targetTab = 'ITEMS';
      } else if (entry.delivery === 'balls') {
        inventory.balls[entry.rawId as any] = 1;
        targetTab = 'BALLS';
      } else if (entry.delivery === 'keyItems') {
        inventory.keyItems!.push(entry.rawId);
        targetTab = 'ITEMS';
      } else {
        inventory.items![entry.rawId] = 1;
        targetTab = 'ITEMS';
      }

      const bagUI = new BagAndMartUI('modal-container', inventory, makeDummyParty());
      bagUI.open(targetTab);

      const contentEl = mockDoc.querySelector('#bag-content');
      const renderedText = contentEl?.innerHTML || '';
      const looseRendered = normalizeForLooseMatch(renderedText);

      // Expected name tokens: ignore TM/HM move suffix when checking code
      const looseId =
        targetTab === 'TMS'
          ? normalizeForLooseMatch(inventory.tms[0] || entry.rawId)
          : normalizeForLooseMatch(entry.rawId);

      // Strip leading/trailing whitespace & tags for loose check
      const hasName = looseRendered.includes(looseId);
      const hasCount =
        targetTab === 'TMS' || entry.delivery === 'keyItems' || pocket === 'KEY_ITEMS'
          ? true
          : /\bx1\b/i.test(renderedText);

      if (!hasName || !hasCount) {
        invisible.push({ rawId: entry.rawId, source: entry.source, delivery: entry.delivery, pocket });
      }
    }

    if (invisible.length > 0) {
      const summary = invisible
        .map((i) => `  - ${i.rawId} (${i.source}, delivery=${i.delivery}, pocket=${i.pocket})`)
        .join('\n');
      expect(invisible, `Invisible items in Bag (${invisible.length}):\n${summary}`).toEqual([]);
    }
  });

  it('uses canonical Gen 2 item names and counts for non-catalog items and berries', () => {
    const cases: Array<[string, string, 'items' | 'berries']> = [
      ['nugget', 'NUGGET', 'items'],
      ['elixer', 'ELIXER', 'items'],
      ['max-elixer', 'MAX ELIXER', 'items'],
      ['nevermeltice', 'NEVERMELTICE', 'items'],
      ['black_belt', 'BLACKBELT', 'items'],
      ['ss-ticket', 'S.S.TICKET', 'items'],
      ['exp-share', 'EXP.SHARE', 'items'],
      ['kings_rock', "KING'S ROCK", 'items'],
      ['rage_candy_bar', 'RAGECANDYBAR', 'items'],
      ['energypowder', 'ENERGYPOWDER', 'items'],
      ['goldberry', 'GOLD BERRY', 'berries'],
      ['mysteryberry', 'MYSTERYBERRY', 'berries'],
    ];

    for (const [itemId, expectedName, pocket] of cases) {
      resetDefaultContainers(mockDoc);
      const inventory: BagInventory = {
        balls: {},
        items: pocket === 'items' ? { [itemId]: 3 } : {},
        berries: pocket === 'berries' ? { [itemId]: 3 } : {},
        tms: [],
        keyItems: [],
        money: 3000,
        badges: [],
      };
      const bagUI = new BagAndMartUI('modal-container', inventory, makeDummyParty());
      bagUI.open('ITEMS');

      const html = mockDoc.querySelector('#bag-content')?.innerHTML || '';
      expect(html, `${itemId} should render name ${expectedName}`).toContain(expectedName);
      expect(html, `${itemId} should render count x3`).toContain('x3');
      expect(html, `${itemId} should not show empty-bag message`).not.toContain('No medicine items in bag.');
    }
  });
});
