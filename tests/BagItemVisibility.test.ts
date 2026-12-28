import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from './helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = () => {};
(globalThis as any).removeEventListener = () => {};
(globalThis as any).innerWidth = 1024;
(globalThis as any).innerHeight = 768;

import {
  BagAndMartUI,
  MART_MEDICINE_CATALOG,
  MART_REPEL_CATALOG,
  MART_POKEBALL_CATALOG,
  EVOLUTION_STONE_CATALOG,
  type BagInventory,
} from '../src/ui/BagAndMartUI';
import { DEPT_STORE_5F_TM_CATALOG } from '../src/ui/bag/BagItemCatalogs';
import { DAY_SIBLINGS } from '../src/world/npcs/daySiblingsAndElmDialogue';
import { BATTLE_TOWER_VITAMINS } from '../src/world/interactions/BattleTowerInteractions';
import { OverworldTrainerSightAndTourController } from '../src/world/OverworldTrainerSightAndTourController';
import { OverworldItemManager } from '../src/world/OverworldItemManager';
import { MissionManager } from '../src/world/MissionManager';
import type { PokemonInstance } from '../src/types/game';

interface OverworldItemsJson {
  byMap: Record<
    string,
    {
      itemBalls?: Array<{ itemId: string }>;
      hiddenItems?: Array<{ itemId: string }>;
      fruitTrees?: Array<{ berryId: string }>;
    }
  >;
}

const overworldItems: OverworldItemsJson = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/assets/data/overworld_items.json'), 'utf8')
);

/**
 * Canonical original Pokémon Crystal item names (all lowercase-normalized keys -> display name).
 * Note: scripts/pokecrystal_raw/ in this workspace does not include data/items/names.asm;
 * names follow Gen II Crystal conventions and existing Bag/Battle catalogs.
 */
const EXPECTED_DISPLAY_NAME: Record<string, string> = {
  // Medicine & healing
  potion: 'Potion',
  'super-potion': 'Super Potion',
  'hyper-potion': 'Hyper Potion',
  'max-potion': 'Max Potion',
  'full-restore': 'Full Restore',
  'fresh-water': 'Fresh Water',
  'soda-pop': 'Soda Pop',
  lemonade: 'Lemonade',
  'moomoo-milk': 'Moomoo Milk',
  antidote: 'Antidote',
  'burn-heal': 'Burn Heal',
  'ice-heal': 'Ice Heal',
  awakening: 'Awakening',
  'parlyz-heal': 'Parlyz Heal',
  'full-heal': 'Full Heal',
  revive: 'Revive',
  'max-revive': 'Max Revive',
  'sacred-ash': 'Sacred Ash',
  ether: 'Ether',
  'max-ether': 'Max Ether',
  elixer: 'Elixer',
  'max-elixer': 'Max Elixer',
  'pp-up': 'PP Up',
  'rare-candy': 'Rare Candy',
  // Herb shop
  energypowder: 'EnergyPowder',
  'energy-root': 'Energy Root',
  'heal-powder': 'Heal Powder',
  'revival-herb': 'Revival Herb',
  // Vitamins
  'hp-up': 'HP Up',
  protein: 'Protein',
  iron: 'Iron',
  carbos: 'Carbos',
  calcium: 'Calcium',
  // Battle items
  'x-attack': 'X Attack',
  'x-defend': 'X Defend',
  'x-speed': 'X Speed',
  'x-special': 'X Special',
  'x-accuracy': 'X Accuracy',
  'dire-hit': 'Dire Hit',
  'guard-spec': 'Guard Spec.',
  // Repels & field
  repel: 'Repel',
  'super-repel': 'Super Repel',
  'max-repel': 'Max Repel',
  'escape-rope': 'Escape Rope',
  // Evolution stones
  'fire-stone': 'Fire Stone',
  'water-stone': 'Water Stone',
  'thunder-stone': 'Thunder Stone',
  'leaf-stone': 'Leaf Stone',
  'moon-stone': 'Moon Stone',
  'sun-stone': 'Sun Stone',
  'link-stone': 'Link Stone',
  'linking-cord': 'Link Stone',
  everstone: 'Everstone',
  // Treasures & misc items
  nugget: 'Nugget',
  stardust: 'Stardust',
  'star-piece': 'Star Piece',
  'rage-candy-bar': 'RageCandyBar',
  'ragecandybar': 'RageCandyBar',
  'exp-share': 'Exp. Share',
  'cleanse-tag': 'Cleanse Tag',
  leftovers: 'Leftovers',
  'smoke-ball': 'Smoke Ball',
  'focus-band': 'Focus Band',
  'quick-claw': 'Quick Claw',
  'kings-rock': "King's Rock",
  'metal-coat': 'Metal Coat',
  'dragon-fang': 'Dragon Fang',
  'dragon-scale': 'Dragon Scale',
  'up-grade': 'Up-Grade',
  'berserk-gene': 'Berserk Gene',
  charcoal: 'Charcoal',
  'mystic-water': 'Mystic Water',
  'miracle-seed': 'Miracle Seed',
  'soft-sand': 'Soft Sand',
  'sharp-beak': 'Sharp Beak',
  'pink-bow': 'Pink Bow',
  'black-belt': 'Blackbelt',
  'hard-stone': 'Hard Stone',
  'poison-barb': 'Poison Barb',
  'spell-tag': 'Spell Tag',
  magnet: 'Magnet',
  nevermeltice: 'NeverMeltIce',
  // Fossils / special misc placed directly in inventory.items by scripts
  'dome-fossil': 'Dome Fossil',
  'helix-fossil': 'Helix Fossil',
  'old-amber': 'Old Amber',
  'coin-case': 'Coin Case',
  coins: 'Coins',
  'expn-card': 'EXPN Card',
  'flower-mail': 'Flower Mail',
  'ss-ticket': 'S.S. Ticket',
  'basement-key': 'Basement Key',
  'card-key': 'Card Key',
  // Berries & Apricorns (Crystal names)
  berry: 'Berry',
  'gold-berry': 'Gold Berry',
  goldberry: 'Gold Berry',
  psncureberry: 'PSNCureBerry',
  przcureberry: 'PRZCureBerry',
  'burnt-berry': 'Burnt Berry',
  'ice-berry': 'Ice Berry',
  'bitter-berry': 'Bitter Berry',
  'mint-berry': 'Mint Berry',
  mysteryberry: 'MysteryBerry',
  'oran-berry': 'Oran Berry',
  'pecha-berry': 'Pecha Berry',
  'red-apricorn': 'Red Apricorn',
  'blu-apricorn': 'Blu Apricorn',
  'ylw-apricorn': 'Ylw Apricorn',
  'grn-apricorn': 'Grn Apricorn',
  'wht-apricorn': 'Wht Apricorn',
  'blk-apricorn': 'Blk Apricorn',
  'pnk-apricorn': 'Pnk Apricorn',
};

function normKey(id: string): string {
  return id.toLowerCase().replace(/[\s_]+/g, '-');
}

function makeDummyParty(): PokemonInstance[] {
  return [
    {
      id: 'cyndaquil-1',
      speciesId: 'cyndaquil',
      nickname: 'Cyndaquil',
      level: 10,
      currentHp: 25,
      stats: { hp: 30, attack: 15, defense: 12, spAttack: 16, spDefense: 12, speed: 15 },
      status: 'NONE',
      isTrapped: false,
      moves: [],
    } as PokemonInstance,
  ];
}

interface CollectibleItem {
  id: string;
  source: string;
  pocket: 'ITEMS' | 'BALLS' | 'TMS' | 'BERRIES' | 'KEY_ITEMS';
  directItemsKey?: string;
}

function collectAllGameItems(): CollectibleItem[] {
  const seen = new Map<string, CollectibleItem>();
  const add = (id: string, source: string, directItemsKey?: string) => {
    const k = `${directItemsKey ?? id}`;
    if (seen.has(k)) return;
    const pocket = directItemsKey
      ? 'ITEMS'
      : OverworldItemManager.resolveItemPocket(id);
    seen.set(k, { id, source, pocket, directItemsKey });
  };

  // 1. Ground items, hidden items, and fruit trees
  for (const mapData of Object.values(overworldItems.byMap)) {
    for (const ball of mapData.itemBalls ?? []) add(ball.itemId, 'ground');
    for (const hidden of mapData.hiddenItems ?? []) add(hidden.itemId, 'hidden');
    for (const tree of mapData.fruitTrees ?? []) add(tree.berryId, 'fruit-tree');
  }

  // 2. Bug-Catching Contest prizes
  for (const id of ['sun_stone', 'everstone', 'goldberry', 'berry']) {
    add(id, 'bug-contest');
  }

  // 3. Battle Tower prizes
  for (const id of BATTLE_TOWER_VITAMINS) {
    add(id, 'battle-tower');
  }

  // 4. Day-of-Week sibling gifts (stored directly in inventory.items[sibling.itemId])
  for (const sibling of Object.values(DAY_SIBLINGS)) {
    add(sibling.itemId, 'day-sibling', sibling.itemId);
  }

  // 5. Ruins of Alph secret vault gifts (stored directly via helperAddItem -> inventory.items)
  for (const id of [
    'heal_powder',
    'energypowder',
    'oran_berry',
    'pecha_berry',
    'mystic_water',
    'star_piece',
    'stardust',
    'moon_stone',
    'energy_root',
    'sacred_ash',
    'revival_herb',
    'charcoal',
  ]) {
    add(id, 'ruins-vault', id);
  }

  // 6. Other NPC gifts via addOverworldItemToInventory
  for (const id of [
    'TM08',
    'TM10',
    'TM36',
    'basement-key',
    'card-key',
    'clear-bell',
    'exp-share',
    'good_rod',
    'leftovers',
    'lost-item',
    'master-ball',
    'metal_coat',
    'nugget',
    'old_rod',
    'pass',
    'quick_claw',
    'rage_candy_bar',
    'rainbow-wing',
    'rare-candy',
    'red_scale',
    'silver_wing',
    'ss-ticket',
    'super_rod',
    'tm02',
    'tm03',
    'tm05',
    'tm06',
    'tm11',
    'tm19',
    'tm29',
    'tm42',
    'tm47',
    'up-grade',
  ]) {
    add(id, 'npc-gift');
  }

  // 7. Direct inventory.items NPC gifts (miracle_seed, soft_sand, kings_rock, etc.)
  for (const id of ['miracle_seed', 'soft_sand', 'kings_rock', 'cleanse-tag', 'coins', 'expn-card', 'flower-mail']) {
    add(id, 'npc-direct', id);
  }

  // 8. Mart catalogs
  for (const m of MART_MEDICINE_CATALOG) add(m.id, 'mart-medicine');
  for (const r of MART_REPEL_CATALOG) add(r.id, 'mart-repel');
  for (const b of MART_POKEBALL_CATALOG) add(b.id, 'mart-ball');
  for (const t of DEPT_STORE_5F_TM_CATALOG) add(t.id, 'mart-tm');
  for (const s of EVOLUTION_STONE_CATALOG) add(s.id, 'evo-stone');

  return Array.from(seen.values());
}

describe('BagItemVisibility — every collectible item is drawn in the real Bag', () => {
  beforeEach(() => {
    resetDefaultContainers(mockDoc);
  });

  it('draws every ground, hidden, fruit-tree, NPC gift, mart, and contest item with its name and count', async () => {
    const allItems = collectAllGameItems();
    const invisible: string[] = [];
    const wrongName: string[] = [];
    const missingCount: string[] = [];

    for (const entry of allItems) {
      resetDefaultContainers(mockDoc);
      const inventory: BagInventory = {
        balls: {},
        items: {},
        berries: {},
        tms: [],
        money: 3000,
        badges: [],
        keyItems: [],
      };
      const flags = new Set<string>();
      const mm = new MissionManager();

      const qty = entry.pocket === 'TMS' || entry.pocket === 'KEY_ITEMS' ? 1 : 3;
      if (entry.directItemsKey) {
        inventory.items![entry.directItemsKey] = qty;
      } else {
        for (let i = 0; i < qty; i++) {
          OverworldTrainerSightAndTourController.addOverworldItemToInventory(
            entry.id,
            inventory,
            flags,
            mm
          );
        }
      }

      const bag = new BagAndMartUI('modal-container', inventory, makeDummyParty());
      const tab =
        entry.pocket === 'BALLS' ? 'BALLS' : entry.pocket === 'TMS' ? 'TMS' : 'ITEMS';
      bag.open(tab);
      if (tab === 'TMS') {
        await new Promise((r) => setTimeout(r, 0));
      }

      const content = mockDoc.querySelector('#bag-content') as MockElement;
      const text = content.innerText || content.innerHTML;
      const textLower = text.toLowerCase();

      const nKey = normKey(entry.id);
      const expectedName =
        EXPECTED_DISPLAY_NAME[nKey] ??
        entry.id.replace(/[_-]+/g, ' ');

      if (textLower.includes('no medicine items in bag') || textLower.includes('no pokéballs in bag')) {
        invisible.push(`${entry.id} (${entry.source}, pocket=${entry.pocket})`);
        continue;
      }

      // TMs/HMs render their code (e.g. TM34 / HM07)
      if (entry.pocket === 'TMS') {
        const expectedCode = inventory.tms[0]?.toUpperCase() ?? entry.id.toUpperCase();
        if (!text.toUpperCase().includes(expectedCode)) {
          invisible.push(`${entry.id} (${entry.source}, pocket=TMS, expected ${expectedCode})`);
        }
        continue;
      }

      // Check item name presence (fold accented é -> e so "Poké Ball" matches "Poke Ball")
      const normalizedText = textLower.replace(/é/g, 'e').replace(/[\s_-]+/g, ' ');
      const normalizedExpected = expectedName.toLowerCase().replace(/é/g, 'e').replace(/[\s_-]+/g, ' ');
      if (!normalizedText.includes(normalizedExpected)) {
        // Distinguish completely invisible vs wrong name
        const looseToken = entry.id.toLowerCase().replace(/[_-]+/g, ' ');
        if (!normalizedText.includes(looseToken)) {
          invisible.push(`${entry.id} (${entry.source}, pocket=${entry.pocket})`);
        } else {
          wrongName.push(`${entry.id}: expected "${expectedName}"`);
        }
        continue;
      }

      // Check count for stackable items
      if (entry.pocket !== 'KEY_ITEMS' && !text.includes(`x${qty}`)) {
        missingCount.push(`${entry.id} (${entry.source}): expected x${qty}`);
      }
    }

    if (invisible.length > 0 || wrongName.length > 0 || missingCount.length > 0) {
      const report = [
        invisible.length > 0 ? `INVISIBLE (${invisible.length}):\n  - ${invisible.join('\n  - ')}` : '',
        wrongName.length > 0 ? `WRONG NAME (${wrongName.length}):\n  - ${wrongName.join('\n  - ')}` : '',
        missingCount.length > 0 ? `MISSING COUNT (${missingCount.length}):\n  - ${missingCount.join('\n  - ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      expect.fail(`Bag visibility audit failed:\n\n${report}`);
    }
  });
});
