import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MockDocument, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = vi.fn();
(globalThis as any).removeEventListener = vi.fn();

import { createNpcsByMap } from '../../src/world/npcData';
import {
  PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT,
  PEWTER_CITY_GRAMPS_TEXT,
} from '../../src/world/npcs/kantoPewterNpcs';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { handleLugiaShrineOrBoss } from '../../src/world/interactions/WhirlIslandsInteractions';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import type { Direction, MapData, PokemonInstance } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const PEWTER_ASM_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/maps__PewterCity.asm');

function loadMap(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8'));
}

function parseAsmTextBlock(asm: string, label: string): string[] {
  const re = new RegExp(`${label}:\\r?\\n([\\s\\S]*?)\\r?\\n\\tdone`);
  const match = asm.match(re);
  if (!match) throw new Error(`Label ${label} not found in maps__PewterCity.asm`);

  const paragraphs: string[] = [];
  let current = '';
  for (const rawLine of match[1].split(/\r?\n/)) {
    const m = rawLine.match(/^\t(text|line|cont|para)\s+"(.*)"$/);
    if (!m) continue;
    const [, dir, content] = m;
    if (dir === 'text') {
      current = content;
    } else if (dir === 'para') {
      if (current) paragraphs.push(current);
      current = content;
    } else {
      current = current.endsWith('-') ? `${current.slice(0, -1)}${content}` : `${current} ${content}`;
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs;
}

function createRealContext(overrides?: {
  playerName?: string;
  playerDir?: Direction;
  badges?: string[];
  storyFlags?: Set<string>;
  inventory?: BagInventory;
}) {
  const storyFlags = overrides?.storyFlags ?? new Set<string>();
  const inventory: BagInventory = overrides?.inventory ?? {
    balls: {},
    items: {},
    berries: {},
    tms: [],
    keyItems: [],
    money: 3000,
    badges: overrides?.badges ?? [],
  };

  let lastDialoguePages: string[] = [];
  let lastSpeaker = '';
  let triggeredBattleEnemy: any = null;
  const saveCurrentGame = vi.fn();
  const showToast = vi.fn();
  const missionManager = { checkStoryFlags: vi.fn(), completeMission: vi.fn() } as any;

  const ctx: NpcInteractionContext = {
    player: {
      id: 'player',
      x: 29,
      y: 18,
      targetX: 29,
      targetY: 18,
      renderX: 29,
      renderY: 18,
      direction: overrides?.playerDir ?? 'UP',
      isMoving: false,
      progress: 0,
      isPlayer: true,
    },
    playerName: overrides?.playerName ?? 'GOLD',
    playerParty: [],
    inventory,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    audioManager: { playSfx: vi.fn() } as any,
    missionManager,
    getOppositeDirection: (d: Direction) => {
      const opp: Record<Direction, Direction> = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };
      return opp[d];
    },
    openDialogue: (pages: string[], speaker?: string, onClose?: () => void) => {
      lastDialoguePages = [...pages];
      lastSpeaker = speaker || '';
      onClose?.();
    },
    triggerBattle: (enemy: any) => {
      triggeredBattleEnemy = enemy;
    },
    buildTrainerTeamInstances: () => [],
    addOverworldItemToInventory: (itemId: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(
        itemId,
        inventory,
        storyFlags,
        missionManager
      ),
    saveCurrentGame,
    showToast,
    launchStadiumChallenge: vi.fn(),
  } as unknown as NpcInteractionContext;

  return {
    ctx,
    storyFlags,
    inventory,
    saveCurrentGame,
    showToast,
    getLastDialogue: () => ({ speaker: lastSpeaker, pages: lastDialoguePages }),
    getTriggeredBattle: () => triggeredBattleEnemy,
  };
}

describe('Pewter City Gramps — Silver Wing Gift (maps__PewterCity.asm parity)', () => {
  beforeEach(() => {
    resetDefaultContainers(mockDoc);
  });

  it('matches maps__PewterCity.asm object coords, movement, and exact verbatim dialogue', () => {
    const asm = fs.readFileSync(PEWTER_ASM_PATH, 'utf8');
    expect(asm).toContain(
      'object_event 29, 17, SPRITE_GRAMPS, SPRITEMOVEDATA_WALK_LEFT_RIGHT, 2, 0'
    );
    expect(asm).toContain('checkevent EVENT_GOT_SILVER_WING');
    expect(asm).toContain('verbosegiveitem SILVER_WING');
    expect(asm).toContain('setevent EVENT_GOT_SILVER_WING');

    const firstAsmNormalized = parseAsmTextBlock(asm, 'PewterCityGrampsText')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const gotAsmNormalized = parseAsmTextBlock(asm, 'PewterCityGrampsText_GotSilverWing')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    expect(PEWTER_CITY_GRAMPS_TEXT.join(' ').replace(/\s+/g, ' ').trim()).toBe(firstAsmNormalized);
    expect(PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT.join(' ').replace(/\s+/g, ' ').trim()).toBe(
      gotAsmNormalized
    );
  });

  it('places Gramps at walkable (29, 17) inside Pewter City with full left-right patrol walkability', () => {
    const pewterMap = loadMap('pewter_city');
    const allNpcs = createNpcsByMap();
    const pewterNpcs = allNpcs.pewter_city;

    expect(pewterNpcs.length).toBe(3);
    const grampsMatches = pewterNpcs.filter((n) => n.x === 29 && n.y === 17);
    expect(grampsMatches).toHaveLength(1);

    const gramps = grampsMatches[0];
    expect(gramps.id).toBe('pewter_city_gramps_2');
    expect(gramps.spriteType).toBe('gramps');
    expect(gramps.speaker).toBe('GRAMPS');
    expect(gramps.movementType).toBe('WALK_LEFT_RIGHT');
    expect(gramps.wanderRadius).toBe(2);
    expect(
      fs.existsSync(path.join(ROOT, 'public/assets/sprites/characters/gramps.png'))
    ).toBe(true);

    // Other generated NPCs in Pewter City stay intact
    expect(pewterNpcs.some((n) => n.id === 'pewter_city_cooltrainer_f_0')).toBe(true);
    expect(pewterNpcs.some((n) => n.id === 'pewter_city_bug_catcher_1')).toBe(true);

    // Inside map bounds
    expect(gramps.x).toBeGreaterThanOrEqual(0);
    expect(gramps.x).toBeLessThan(pewterMap.width);
    expect(gramps.y).toBeGreaterThanOrEqual(0);
    expect(gramps.y).toBeLessThan(pewterMap.height);

    // Center tile and entire WALK_LEFT_RIGHT range (27..31, 17) are strictly walkable (0 or 2)
    for (let x = 27; x <= 31; x++) {
      const tile = pewterMap.collisionGrid[gramps.y * pewterMap.width + x];
      expect([0, 2], `Expected pewter_city (${x}, ${gramps.y}) to be walkable, got ${tile}`).toContain(
        tile
      );
      expect(pewterMap.warps.some((w) => w.x === x && w.y === gramps.y)).toBe(false);
    }
  });

  it('confirms pewter_city is reachable from both vermilion_city and pallet_town', () => {
    const canReach = (start: string, target: string): boolean => {
      const visited = new Set<string>([start]);
      const queue = [start];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (cur === target) return true;
        const mapPath = path.join(MAPS_DIR, `${cur}.json`);
        if (!fs.existsSync(mapPath)) continue;
        const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
        const nextIds = [
          ...Object.values(map.connections || {}).map((c: any) => c?.mapId),
          ...(map.warps || []).map((w: any) => w?.targetMapId),
        ].filter((id): id is string => typeof id === 'string');
        for (const id of nextIds) {
          if (!visited.has(id)) {
            visited.add(id);
            queue.push(id);
          }
        }
      }
      return false;
    };

    expect(canReach('vermilion_city', 'pewter_city')).toBe(true);
    expect(canReach('pallet_town', 'pewter_city')).toBe(true);
  });

  it.each([
    { label: '0 badges / fresh state', badges: [], playerDir: 'UP' as Direction, expectedDir: 'DOWN' as Direction },
    { label: '8 Johto badges', badges: ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'], playerDir: 'LEFT' as Direction, expectedDir: 'RIGHT' as Direction },
    { label: '16 badges / postgame', badges: ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising', 'boulder', 'cascade', 'thunder', 'rainbow', 'soul', 'marsh', 'volcano', 'earth'], playerDir: 'RIGHT' as Direction, expectedDir: 'LEFT' as Direction },
  ])('gives Silver Wing once with no extra condition ($label) and unlocks Lugia', ({ badges, playerDir, expectedDir }) => {
    const pewterMap = loadMap('pewter_city');
    const lugiaChamber = loadMap('whirl_island_lugia_chamber');
    const router = createDefaultNpcInteractionRouter();
    const gramps = createNpcsByMap().pewter_city.find((n) => n.id === 'pewter_city_gramps_2')!;
    const { ctx, storyFlags, inventory, saveCurrentGame, showToast, getLastDialogue, getTriggeredBattle } =
      createRealContext({ badges, playerDir });

    expect(OverworldItemManager.resolveItemPocket('silver_wing')).toBe('KEY_ITEMS');

    // Before talking to Gramps: Whirl Islands Lugia check fails
    handleLugiaShrineOrBoss(null, lugiaChamber, ctx);
    expect(getTriggeredBattle()).toBeNull();
    expect(getLastDialogue().pages.some((p) => p.includes('silver, feather-shaped artifact'))).toBe(true);

    // First talk: exact canon text + gift + flag
    expect(router.dispatch(gramps, pewterMap, ctx)).toBe(true);
    expect(gramps.direction).toBe(expectedDir);
    expect(getLastDialogue().speaker).toBe('GRAMPS');
    expect(getLastDialogue().pages).toEqual([
      ...PEWTER_CITY_GRAMPS_TEXT,
      'GOLD received the SILVER WING!',
    ]);
    expect(storyFlags.has('EVENT_GOT_SILVER_WING')).toBe(true);
    expect(storyFlags.has('has_silver_wing')).toBe(true);
    expect(inventory.keyItems).toEqual(['silver_wing']);
    expect(saveCurrentGame).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledTimes(1);

    // Second talk: exact post-gift text, nothing given again
    expect(router.dispatch(gramps, pewterMap, ctx)).toBe(true);
    expect(getLastDialogue().speaker).toBe('GRAMPS');
    expect(getLastDialogue().pages).toEqual([...PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT]);
    expect(inventory.keyItems).toEqual(['silver_wing']);
    expect(saveCurrentGame).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledTimes(1);

    // After talking to Gramps: Whirl Islands Lugia check passes
    handleLugiaShrineOrBoss(null, lugiaChamber, ctx);
    const enemy = getTriggeredBattle();
    expect(enemy).not.toBeNull();
    expect(enemy.speciesId).toBe('lugia');
    expect(enemy.level).toBe(60);
  });

  it.each([
    { label: 'EVENT_GOT_SILVER_WING flag', flags: ['EVENT_GOT_SILVER_WING'], keyItems: [] as string[], items: {} },
    { label: 'has_silver_wing flag', flags: ['has_silver_wing'], keyItems: [] as string[], items: {} },
    { label: 'inventory.keyItems silver_wing', flags: [], keyItems: ['silver_wing'], items: {} },
    { label: 'inventory.keyItems silver-wing', flags: [], keyItems: ['silver-wing'], items: {} },
    { label: 'inventory.items silver_wing', flags: [], keyItems: [], items: { silver_wing: 1 } },
  ])('Whirl Islands Lugia check accepts $label', ({ flags, keyItems, items }) => {
    const lugiaChamber = loadMap('whirl_island_lugia_chamber');
    const { ctx, getTriggeredBattle } = createRealContext({
      storyFlags: new Set(flags),
      inventory: { balls: {}, items, berries: {}, tms: [], keyItems, money: 0, badges: [] },
    });

    handleLugiaShrineOrBoss(null, lugiaChamber, ctx);
    expect(getTriggeredBattle()?.speciesId).toBe('lugia');
  });

  it('renders Silver Wing and other key items in BagAndMartUI as KEY ITEM cards without duplicates or HTML injection', () => {
    const party: PokemonInstance[] = [];
    const emptyInv: BagInventory = { balls: {}, items: {}, berries: {}, tms: [], keyItems: [], money: 3000, badges: [] };
    const bagEmpty = new BagAndMartUI('modal-container', emptyInv, party);
    bagEmpty.open('ITEMS');
    const emptyContent = mockDoc.getElementById('bag-content')!;
    expect(emptyContent.innerHTML).toContain('No medicine items in bag');
    expect(emptyContent.querySelectorAll('[data-key-item="silver-wing"]')).toHaveLength(0);

    // Populate through real Gramps interaction -> real addOverworldItemToInventory
    resetDefaultContainers(mockDoc);
    const { ctx, inventory } = createRealContext();
    const router = createDefaultNpcInteractionRouter();
    const gramps = createNpcsByMap().pewter_city.find((n) => n.id === 'pewter_city_gramps_2')!;
    router.dispatch(gramps, loadMap('pewter_city'), ctx);
    inventory.keyItems!.push('SILVER-WING', 'clear_bell', 'RAINBOW WING', 'itemfinder', '<img src=x onerror=alert(1)>');

    const bagWithKeyItems = new BagAndMartUI('modal-container', inventory, party, undefined, vi.fn());
    bagWithKeyItems.open('TMS');
    // Switch back via real click on #tab-items
    const tabItems = mockDoc.getElementById('tab-items')!;
    tabItems.click();

    const content = mockDoc.getElementById('bag-content')!;
    expect(content.innerHTML).not.toContain('No medicine items in bag');

    const silverCards = content.querySelectorAll('[data-key-item="silver-wing"]');
    expect(silverCards).toHaveLength(1);
    expect(silverCards[0].querySelector('.key-item-name')!.textContent).toContain('SILVER WING');
    expect(silverCards[0].querySelector('.key-item-badge')!.textContent).toBe('KEY ITEM');

    expect(content.querySelectorAll('[data-key-item="clear-bell"]')).toHaveLength(1);
    expect(content.querySelectorAll('[data-key-item="rainbow-wing"]')).toHaveLength(1);
    // itemfinder is already shown via onUseItemfinder card
    expect(content.querySelectorAll('[data-key-item="itemfinder"]')).toHaveLength(0);
    // Hostile save string is stored as plain textContent, not parsed as HTML
    expect(content.innerHTML).not.toContain('<img src=x');
  });

  it('keeps layer purity (zero DOM/PixiJS imports) in Pewter NPC and Kanto interaction modules', () => {
    const files = [
      'src/world/npcs/kantoPewterNpcs.ts',
      'src/world/interactions/KantoAndLeagueInteractions.ts',
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(src).not.toMatch(/from\s+['"](pixi\.js|@pixi\/)/);
      expect(src).not.toMatch(/\b(document|window)\./);
    }
  });
});
