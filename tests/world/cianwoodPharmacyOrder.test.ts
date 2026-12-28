/**
 * Cianwood Pharmacy SecretPotion order against the original scripts:
 * - maps__CianwoodPharmacy.asm: mart before EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS and after
 *   EVENT_GOT_SECRETPOTION_FROM_PHARMACY; SecretPotion only in between.
 * - maps__OlivineLighthouse6F.asm: Jasmine sets EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS when
 *   explaining Amphy's sickness (Amphy does not).
 * - Old saves with SecretPotion or amphy_cured keep working via SaveStateReconciler.hydrateGameState.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { MART_STOCK, martForClerk, type MartId } from '../../src/core/martStock';
import { SaveManager, type SaveData } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { StorageManager } from '../../src/world/StorageManager';
import { getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readMap = (id: string): MapData => JSON.parse(read(`public/assets/data/maps/${id}.json`));
const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];

interface Session {
  storyFlags: Set<string>;
  inventory: BagInventory;
  openMart: ReturnType<typeof vi.fn>;
  dialogues: string[][];
}

function makeSession(initialFlags: string[] = [], initialInv: Partial<BagInventory> = {}): Session {
  return {
    storyFlags: new Set(initialFlags),
    inventory: {
      money: 50000,
      badges: [],
      balls: {},
      items: { ...(initialInv.items ?? {}) },
      berries: {},
      tms: [],
      keyItems: [...(initialInv.keyItems ?? [])],
    },
    openMart: vi.fn(),
    dialogues: [],
  };
}

/** Walks up to the NPC on the real map, presses KeyZ through OverworldTouchAndKeyController. */
function pressTalk(mapId: string, npcId: string, session: Session) {
  resetDefaultContainers(mockDoc);
  const map = readMap(mapId);
  const people = getNpcsForMap(mapId, session.storyFlags);
  const npc = people.find((n) => n.id === npcId);
  expect(npc, `${mapId}:${npcId} exists`).toBeDefined();

  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < map.width && y < map.height &&
    [0, 2].includes(map.collisionGrid[y * map.width + x]) &&
    !people.some((n) => n.x === x && n.y === y);

  let player: { x: number; y: number; direction: Direction } | undefined;
  for (const dist of npc!.talkAcrossCounter ? [1, 2] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const x = npc!.x - dx * dist;
      const y = npc!.y - dy * dist;
      if (!player && free(x, y)) player = { x, y, direction };
    }
  }
  expect(player, `${mapId}:${npcId} is reachable`).toBeDefined();

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
    removeEventListener: () => {},
  });

  const bag = new BagAndMartUI('modal-container', session.inventory, [], () => {});
  session.openMart.mockImplementation((id?: string, stock?: MartId) => bag.openMart(id, stock));

  const router = createDefaultNpcInteractionRouter();
  const ctx: any = {
    player,
    storyFlags: session.storyFlags,
    inventory: session.inventory,
    openMart: session.openMart,
    playerName: 'GOLD',
    playerParty: [],
    defeatedTrainers: new Set(),
    openDialogue: (pages: string[], _speaker?: string, done?: () => void) => {
      session.dialogues.push(pages);
      done?.();
    },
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
  const content = mockDoc.querySelector('#bag-content') as MockElement | null;
  const stockIds = content ? content.querySelectorAll('.mart-stock-row').map((r) => r.getAttribute('data-buy-id')) : [];
  return { stockIds };
}

function hydrateSave(storyFlags: string[], keyItems: string[] = [], items: Record<string, number> = {}) {
  const save: SaveData = {
    version: 1,
    timestamp: Date.now(),
    playTimeSeconds: 0,
    player: { name: 'GOLD', gender: 'BOY', mapId: 'cianwood_pharmacy', x: 2, y: 4, direction: 'UP' },
    rivalName: 'SILVER',
    party: [],
    box: [],
    inventory: { money: 50000, badges: [], balls: {}, items, berries: {}, tms: [], keyItems },
    storyFlags,
    defeatedTrainers: [],
    seenSpecies: [],
    caughtSpecies: [],
    options: SaveManager.getDefaultOptions(),
  };
  const state = {
    playTimeSeconds: { val: 0 },
    playerName: { val: 'GOLD' },
    playerGender: { val: 'BOY' as const },
    rivalName: { val: 'SILVER' },
    playerParty: [],
    playerBox: [],
    boxManager: new StorageManager(),
    gameOptions: SaveManager.getDefaultOptions(),
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 0, badges: [] },
    defeatedTrainers: new Set<string>(),
    storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    overworldItemManager: { setCollectedFlags: () => {}, setFruitTreePicks: () => {} },
    missionManager: { deserialize: () => {}, reconcileStarterState: () => {} },
    gameClock: { playerSpeed: 1, battleSpeed: 1 },
    roamingManager: { hydrateRoamers: () => {}, awakenBeasts: () => {}, sleepBeasts: () => {}, getAllRoamers: () => [] },
  };
  SaveStateReconciler.hydrateGameState(save, state);
  return state;
}

afterEach(() => vi.unstubAllGlobals());

describe('Cianwood Pharmacy SecretPotion order', () => {
  it('matches the original script order in scripts/pokecrystal_raw/', () => {
    const pharmacy = read('scripts/pokecrystal_raw/maps__CianwoodPharmacy.asm');
    const lighthouse = read('scripts/pokecrystal_raw/maps__OlivineLighthouse6F.asm');
    expect(pharmacy).toContain('checkevent EVENT_GOT_SECRETPOTION_FROM_PHARMACY');
    expect(pharmacy).toContain('checkevent EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS');
    expect(pharmacy).toContain('setevent EVENT_GOT_SECRETPOTION_FROM_PHARMACY');
    expect(lighthouse).toContain('setevent EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS');
  });

  it('follows the full sequence: mart -> Amphy (no flag) -> Jasmine -> potion -> mart -> cure Amphy -> mart', () => {
    const s = makeSession();

    // 1. Pharmacist before Jasmine: opens MART_CIANWOOD, no SecretPotion.
    const first = pressTalk('cianwood_pharmacy', 'cianwood_pharmacist', s);
    expect(s.openMart).toHaveBeenCalledTimes(1);
    expect(s.openMart).toHaveBeenLastCalledWith('cianwood_pharmacy', 'MART_CIANWOOD');
    expect(first.stockIds).toEqual(MART_STOCK.MART_CIANWOOD);
    expect(s.inventory.keyItems).not.toContain('SecretPotion');
    expect(s.storyFlags.has('has_secret_potion')).toBe(false);
    expect(s.storyFlags.has('EVENT_GOT_SECRETPOTION_FROM_PHARMACY')).toBe(false);
    expect(s.storyFlags.has('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS')).toBe(false);

    // 2. Talking to Amphy alone does not set EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS.
    pressTalk('olivine_lighthouse_6f', 'lighthouse_amphy', s);
    expect(s.storyFlags.has('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS')).toBe(false);

    // 3. Talking to Jasmine sets EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS.
    pressTalk('olivine_lighthouse_6f', 'lighthouse_jasmine', s);
    expect(s.storyFlags.has('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS')).toBe(true);
    expect(s.storyFlags.has('amphy_cured')).toBe(false);
    expect(martForClerk('cianwood_pharmacist', s.storyFlags)).toBeUndefined();

    // 4. Pharmacist after Jasmine: gives SecretPotion, does not open mart.
    s.openMart.mockClear();
    pressTalk('cianwood_pharmacy', 'cianwood_pharmacist', s);
    expect(s.openMart).not.toHaveBeenCalled();
    expect(s.inventory.keyItems).toContain('SecretPotion');
    expect(s.storyFlags.has('has_secret_potion')).toBe(true);
    expect(s.storyFlags.has('EVENT_GOT_SECRETPOTION_FROM_PHARMACY')).toBe(true);
    expect(martForClerk('cianwood_pharmacist', s.storyFlags)).toBe('MART_CIANWOOD');

    // 5. Pharmacist again (holding potion): opens MART_CIANWOOD, no duplicate potion.
    const repeat = pressTalk('cianwood_pharmacy', 'cianwood_pharmacist', s);
    expect(s.openMart).toHaveBeenCalledTimes(1);
    expect(s.openMart).toHaveBeenLastCalledWith('cianwood_pharmacy', 'MART_CIANWOOD');
    expect(repeat.stockIds).toEqual(MART_STOCK.MART_CIANWOOD);
    expect(s.inventory.keyItems.filter((k) => k === 'SecretPotion')).toHaveLength(1);

    // 6. Jasmine with SecretPotion cures Amphy and consumes the potion.
    pressTalk('olivine_lighthouse_6f', 'lighthouse_jasmine', s);
    expect(s.storyFlags.has('amphy_cured')).toBe(true);
    expect(s.storyFlags.has('EVENT_JASMINE_RETURNED_TO_GYM')).toBe(true);
    expect(s.storyFlags.has('has_secret_potion')).toBe(false);
    expect(s.inventory.keyItems).not.toContain('SecretPotion');

    // 7. Pharmacist after Amphy cured: opens MART_CIANWOOD, does not give a second SecretPotion.
    s.openMart.mockClear();
    const afterCure = pressTalk('cianwood_pharmacy', 'cianwood_pharmacist', s);
    expect(s.openMart).toHaveBeenCalledTimes(1);
    expect(s.openMart).toHaveBeenLastCalledWith('cianwood_pharmacy', 'MART_CIANWOOD');
    expect(afterCure.stockIds).toEqual(MART_STOCK.MART_CIANWOOD);
    expect(s.inventory.keyItems).not.toContain('SecretPotion');
  });

  const OLD_SAVE_CASES: Array<{
    name: string;
    flags: string[];
    keyItems: string[];
    items: Record<string, number>;
    expectBackfill: boolean;
    canCureAmphy: boolean;
  }> = [
    { name: 'fresh save', flags: [], keyItems: [], items: {}, expectBackfill: false, canCureAmphy: false },
    { name: 'has_secret_potion flag', flags: ['has_secret_potion'], keyItems: [], items: {}, expectBackfill: true, canCureAmphy: true },
    { name: 'SecretPotion keyItem', flags: [], keyItems: ['SecretPotion'], items: {}, expectBackfill: true, canCureAmphy: true },
    { name: 'secretpotion item', flags: [], keyItems: [], items: { secretpotion: 1 }, expectBackfill: true, canCureAmphy: true },
    { name: 'amphy_cured flag', flags: ['amphy_cured'], keyItems: [], items: {}, expectBackfill: true, canCureAmphy: false },
    { name: 'EVENT_JASMINE_RETURNED_TO_GYM', flags: ['EVENT_JASMINE_RETURNED_TO_GYM'], keyItems: [], items: {}, expectBackfill: true, canCureAmphy: false },
  ];

  it.each(OLD_SAVE_CASES)('old save migration: $name', ({ flags, keyItems, items, expectBackfill, canCureAmphy }) => {
    const hydrated = hydrateSave(flags, keyItems, items);
    expect(hydrated.storyFlags.has('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS')).toBe(expectBackfill);
    expect(hydrated.storyFlags.has('EVENT_GOT_SECRETPOTION_FROM_PHARMACY')).toBe(expectBackfill);

    const s: Session = {
      storyFlags: hydrated.storyFlags,
      inventory: hydrated.inventory,
      openMart: vi.fn(),
      dialogues: [],
    };
    const res = pressTalk('cianwood_pharmacy', 'cianwood_pharmacist', s);
    expect(s.openMart).toHaveBeenCalledWith('cianwood_pharmacy', 'MART_CIANWOOD');
    expect(res.stockIds).toEqual(MART_STOCK.MART_CIANWOOD);

    if (canCureAmphy) {
      pressTalk('olivine_lighthouse_6f', 'lighthouse_jasmine', s);
      expect(s.storyFlags.has('amphy_cured')).toBe(true);
    }
  });
});
