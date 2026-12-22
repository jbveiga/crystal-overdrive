import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/game';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { evaluateWarpProgressionGuards } from '../../src/world/OverworldWarpProgressionGuards';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';

const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
const tilesDir = path.resolve(__dirname, '../../public/assets/tiles');
const overworldItemsData = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/overworld_items.json'), 'utf8')
);

function loadMap(id: string): MapData {
  const filePath = path.join(mapsDir, `${id}.json`);
  expect(fs.existsSync(filePath), `Map ${id}.json must exist`).toBe(true);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

const VARIANTS = [
  {
    key: 'kabuto',
    wallFlag: 'EVENT_WALL_OPENED_IN_KABUTO_CHAMBER',
    vaultFlag: 'ruins_kabuto_vault_opened',
    wordWidth: 20,
    wordHeight: 14,
    wordWarpY: 5,
    wordExitX: 17,
    wordExitY: 11,
    unlockSetup: { inventory: { items: { escape_rope: 1 }, keyItems: [] }, playerParty: [] },
    expectedItems: [
      { x: 2, y: 6, itemId: 'berry', eventFlag: 'EVENT_PICKED_UP_BERRY_FROM_KABUTO_ITEM_ROOM' },
      { x: 5, y: 6, itemId: 'psncureberry', eventFlag: 'EVENT_PICKED_UP_PSNCUREBERRY_FROM_KABUTO_ITEM_ROOM' },
      { x: 2, y: 4, itemId: 'heal_powder', eventFlag: 'EVENT_PICKED_UP_HEAL_POWDER_FROM_KABUTO_ITEM_ROOM' },
      { x: 5, y: 4, itemId: 'energypowder', eventFlag: 'EVENT_PICKED_UP_ENERGYPOWDER_FROM_KABUTO_ITEM_ROOM' },
    ],
  },
  {
    key: 'omanyte',
    wallFlag: 'EVENT_WALL_OPENED_IN_OMANYTE_CHAMBER',
    vaultFlag: 'ruins_omanyte_vault_opened',
    wordWidth: 20,
    wordHeight: 16,
    wordWarpY: 7,
    wordExitX: 17,
    wordExitY: 13,
    unlockSetup: { inventory: { items: { water_stone: 1 }, keyItems: [] }, playerParty: [] },
    expectedItems: [
      { x: 2, y: 6, itemId: 'mysteryberry', eventFlag: 'EVENT_PICKED_UP_MYSTERYBERRY_FROM_OMANYTE_ITEM_ROOM' },
      { x: 5, y: 6, itemId: 'mystic_water', eventFlag: 'EVENT_PICKED_UP_MYSTIC_WATER_FROM_OMANYTE_ITEM_ROOM' },
      { x: 2, y: 4, itemId: 'stardust', eventFlag: 'EVENT_PICKED_UP_STARDUST_FROM_OMANYTE_ITEM_ROOM' },
      { x: 5, y: 4, itemId: 'star_piece', eventFlag: 'EVENT_PICKED_UP_STAR_PIECE_FROM_OMANYTE_ITEM_ROOM' },
    ],
  },
  {
    key: 'aerodactyl',
    wallFlag: 'EVENT_WALL_OPENED_IN_AERODACTYL_CHAMBER',
    vaultFlag: 'ruins_aerodactyl_vault_opened',
    wordWidth: 20,
    wordHeight: 14,
    wordWarpY: 5,
    wordExitX: 17,
    wordExitY: 11,
    unlockSetup: { inventory: { items: {}, keyItems: ['HM05'] }, playerParty: [] },
    expectedItems: [
      { x: 2, y: 6, itemId: 'gold_berry', eventFlag: 'EVENT_PICKED_UP_GOLD_BERRY_FROM_AERODACTYL_ITEM_ROOM' },
      { x: 5, y: 6, itemId: 'moon_stone', eventFlag: 'EVENT_PICKED_UP_MOON_STONE_FROM_AERODACTYL_ITEM_ROOM' },
      { x: 2, y: 4, itemId: 'heal_powder', eventFlag: 'EVENT_PICKED_UP_HEAL_POWDER_FROM_AERODACTYL_ITEM_ROOM' },
      { x: 5, y: 4, itemId: 'energy_root', eventFlag: 'EVENT_PICKED_UP_ENERGY_ROOT_FROM_AERODACTYL_ITEM_ROOM' },
    ],
  },
  {
    key: 'ho_oh',
    wallFlag: 'EVENT_WALL_OPENED_IN_HO_OH_CHAMBER',
    vaultFlag: 'ruins_ho_oh_vault_opened',
    wordWidth: 20,
    wordHeight: 24,
    wordWarpY: 9,
    wordExitX: 17,
    wordExitY: 21,
    unlockSetup: { inventory: { items: {}, keyItems: ['RAINBOW_WING'] }, playerParty: [] },
    expectedItems: [
      { x: 2, y: 6, itemId: 'gold_berry', eventFlag: 'EVENT_PICKED_UP_GOLD_BERRY_FROM_HO_OH_ITEM_ROOM' },
      { x: 5, y: 6, itemId: 'mysteryberry', eventFlag: 'EVENT_PICKED_UP_MYSTERYBERRY_FROM_HO_OH_ITEM_ROOM' },
      { x: 2, y: 4, itemId: 'revival_herb', eventFlag: 'EVENT_PICKED_UP_REVIVAL_HERB_FROM_HO_OH_ITEM_ROOM' },
      { x: 5, y: 4, itemId: 'charcoal', eventFlag: 'EVENT_PICKED_UP_CHARCOAL_FROM_HO_OH_ITEM_ROOM' },
    ],
  },
] as const;

describe('Ruins of Alph Item Rooms & Word Rooms (all 4 chambers)', () => {
  const innerChamber = loadMap('ruins_of_alph_inner_chamber');

  it.each(VARIANTS)('$key: builds valid item room & word room maps with existing tiles and bidirectional warps', (v) => {
    const chamber = loadMap(`ruins_of_alph_${v.key}_chamber`);
    const itemRoom = loadMap(`ruins_of_alph_${v.key}_item_room`);
    const wordRoom = loadMap(`ruins_of_alph_${v.key}_word_room`);

    // Dimensions from pokecrystal constants/map_constants.asm
    expect(itemRoom.width).toBe(8);
    expect(itemRoom.height).toBe(10);
    expect(itemRoom.collisionGrid.length).toBe(80);
    expect(wordRoom.width).toBe(v.wordWidth);
    expect(wordRoom.height).toBe(v.wordHeight);
    expect(wordRoom.collisionGrid.length).toBe(v.wordWidth * v.wordHeight);

    // Every tile PNG exists on disk
    for (const m of [itemRoom, wordRoom]) {
      for (const tile of new Set(m.tileMap)) {
        expect(fs.existsSync(path.join(tilesDir, `${tile}.png`)), `Missing tile ${tile}.png in ${m.id}`).toBe(true);
      }
      // Every warp tile sits on walkable tile (0)
      for (const w of m.warps) {
        expect(m.collisionGrid[w.y * m.width + w.x], `${m.id} warp (${w.x},${w.y}) walkable`).toBe(0);
      }
    }

    // Chamber <-> Item Room
    const cToI = chamber.warps.find((w) => w.x === 4 && w.y === 0 && w.targetMapId === itemRoom.id);
    expect(cToI).toBeDefined();
    expect(itemRoom.collisionGrid[cToI!.targetY * itemRoom.width + cToI!.targetX]).toBe(0);

    const iToC = itemRoom.warps.filter((w) => w.targetMapId === chamber.id);
    expect(iToC.length).toBe(2);
    for (const w of iToC) {
      expect(chamber.collisionGrid[w.targetY * chamber.width + w.targetX]).toBe(0);
    }

    // Item Room <-> Word Room
    const iToW = itemRoom.warps.filter((w) => w.targetMapId === wordRoom.id);
    expect(iToW.map((w) => [w.x, w.y, w.targetX, w.targetY])).toEqual([
      [3, 1, 9, v.wordWarpY],
      [4, 1, 10, v.wordWarpY],
    ]);
    const wToI = wordRoom.warps.filter((w) => w.targetMapId === itemRoom.id);
    expect(wToI.map((w) => [w.x, w.y, w.targetX, w.targetY])).toEqual([
      [9, v.wordWarpY, 3, 1],
      [10, v.wordWarpY, 4, 1],
    ]);

    // Word Room <-> Inner Chamber
    const wToInner = wordRoom.warps.find((w) => w.targetMapId === innerChamber.id);
    expect(wToInner?.x).toBe(v.wordExitX);
    expect(wToInner?.y).toBe(v.wordExitY);
    expect(innerChamber.collisionGrid[wToInner!.targetY * innerChamber.width + wToInner!.targetX]).toBe(0);

    const innerToW = innerChamber.warps.find((w) => w.targetMapId === wordRoom.id);
    expect(innerToW).toBeDefined();
    expect(innerChamber.collisionGrid[innerToW!.y * innerChamber.width + innerToW!.x]).toBe(0);

    // Ancient replicas in item room
    expect(itemRoom.bgEvents?.map((e) => [e.x, e.y])).toEqual([
      [2, 1],
      [5, 1],
    ]);

    // BGM registered for both rooms
    expect(MAP_BGM_TABLE[itemRoom.id]).toBe('bgm_sprout_tower');
    expect(MAP_BGM_TABLE[wordRoom.id]).toBe('bgm_sprout_tower');
  });

  it.each(VARIANTS)('$key: gates item room warp until rear wall opens via inscription A press', (v) => {
    const chamber = loadMap(`ruins_of_alph_${v.key}_chamber`);
    const itemRoomWarp = chamber.warps.find((w) => w.x === 4 && w.y === 0)!;
    const storyFlags = new Set<string>();

    const guardCtx: any = {
      storyFlags,
      player: { x: 4, y: 0, isMoving: false, progress: 0 },
      setCutsceneLocked: vi.fn(),
      overworldHUD: { openDialogue: vi.fn() },
      inventory: v.unlockSetup.inventory,
      triggerAzaleaRivalAmbush: vi.fn(),
    };

    // Closed before inscription solved
    expect(evaluateWarpProgressionGuards(guardCtx, chamber, itemRoomWarp)).toBe(true);

    // Press A on inscription at (4, 2)
    const dispCtx: any = {
      playerName: 'Gold',
      storyFlags,
      inventory: { items: { ...v.unlockSetup.inventory.items }, keyItems: [...v.unlockSetup.inventory.keyItems] },
      playerParty: v.unlockSetup.playerParty,
      openDialogue: vi.fn((_p: string[], _s?: string, onComplete?: () => void) => onComplete?.()),
      showToast: vi.fn(),
      saveCurrentGame: vi.fn(),
    };
    const opened = FieldObstacleDispatcher.handleFieldAndBgInteraction(dispCtx, chamber, 4, 2);
    expect(opened).toBe(true);
    expect(storyFlags.has(v.vaultFlag)).toBe(true);
    expect(storyFlags.has(v.wallFlag)).toBe(true);

    // Warp is now allowed
    expect(evaluateWarpProgressionGuards(guardCtx, chamber, itemRoomWarp)).toBe(false);
  });

  it.each(VARIANTS)('$key: all 4 canonical item balls are collectible once via A press', (v) => {
    const itemRoom = loadMap(`ruins_of_alph_${v.key}_item_room`);
    const mgr = new OverworldItemManager(overworldItemsData);
    const storyFlags = new Set<string>();
    const bag: Record<string, number> = {};
    const removed: string[] = [];

    const ctx: any = {
      playerName: 'Gold',
      player: { x: 3, y: 6, direction: 'LEFT' },
      storyFlags,
      inventory: { items: bag, balls: {}, keyItems: [], tms: [], badges: [] },
      overworldItemManager: mgr,
      addOverworldItemToInventory: (id: string) => {
        bag[id] = (bag[id] || 0) + 1;
      },
      removeItemBall: (flag: string) => {
        removed.push(flag);
      },
      openDialogue: vi.fn((_p: string[], _s?: string, onComplete?: () => void) => onComplete?.()),
      showToast: vi.fn(),
      saveCurrentGame: vi.fn(),
    };

    expect(mgr.getActiveItemBalls(itemRoom.id, storyFlags).length).toBe(4);

    for (const expected of v.expectedItems) {
      // First A press collects the item
      const first = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, itemRoom, expected.x, expected.y);
      expect(first, `Should collect ${expected.itemId} at (${expected.x},${expected.y})`).toBe(true);
      expect(bag[expected.itemId]).toBe(1);
      expect(storyFlags.has(expected.eventFlag)).toBe(true);
      expect(removed).toContain(expected.eventFlag);

      // Second A press does nothing (one-time)
      const second = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, itemRoom, expected.x, expected.y);
      expect(second, `Already collected ${expected.itemId} should not trigger again`).toBe(false);
      expect(bag[expected.itemId]).toBe(1);
    }

    expect(mgr.getActiveItemBalls(itemRoom.id, storyFlags).length).toBe(0);
  });
});
