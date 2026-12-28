import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/game';
import { createKantoVermilionNpcs } from '../../src/world/npcs/kantoVermilionNpcs';
import { isCuttableTree } from '../../src/world/cutTrees';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import { getVermilionGymInteractions } from '../../src/world/interactions/VermilionGymInteractions';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { MissionManager } from '../../src/world/MissionManager';

const ROOT = path.resolve(__dirname, '../..');
const MAP_PATH = path.join(ROOT, 'public/assets/data/maps/vermilion_city.json');

function loadVermilionCity(): MapData {
  return JSON.parse(fs.readFileSync(MAP_PATH, 'utf8')) as MapData;
}

function bfsReachable(
  width: number,
  height: number,
  grid: number[],
  starts: Array<[number, number]>,
  blocked: Set<string> = new Set()
): Set<string> {
  const visited = new Set<string>();
  const queue: Array<[number, number]> = [];
  for (const [sx, sy] of starts) {
    const key = `${sx},${sy}`;
    if (
      sx >= 0 &&
      sy >= 0 &&
      sx < width &&
      sy < height &&
      (grid[sy * width + sx] === 0 || grid[sy * width + sx] === 2) &&
      !blocked.has(key) &&
      !visited.has(key)
    ) {
      visited.add(key);
      queue.push([sx, sy]);
    }
  }
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (visited.has(key) || blocked.has(key)) continue;
      if (grid[ny * width + nx] !== 0 && grid[ny * width + nx] !== 2) continue;
      visited.add(key);
      queue.push([nx, ny]);
    }
  }
  return visited;
}

describe('Vermilion City has no extra Cut tree at (10,20)', () => {
  it('has no NPC/object at (10,20), no registered VERMILION_CUT_TREE action, and leaves (10,20) walkable with or without legacy flag', () => {
    const npcs = createKantoVermilionNpcs().vermilion_city;
    expect(npcs.find((n) => n.id === 'vermilion_city_cut_tree')).toBeUndefined();
    expect(npcs.filter((n) => n.x === 10 && n.y === 20)).toEqual([]);

    const regs = getVermilionGymInteractions();
    expect(regs.some((r) => r.actions?.includes('VERMILION_CUT_TREE'))).toBe(false);
    expect(regs.some((r) => r.npcIds?.includes('vermilion_city_cut_tree'))).toBe(false);

    // Without legacy flag
    const mapFresh = loadVermilionCity();
    OverworldWarpAndMapTransitionController.applyMapStoryMutations(
      { storyFlags: new Set<string>() } as any,
      mapFresh
    );
    expect(mapFresh.groundLayer[20 * mapFresh.width + 10]).toBe(0);
    expect(mapFresh.collisionGrid[20 * mapFresh.width + 10]).toBe(0);

    // With legacy flag from an old save
    const mapOldSave = loadVermilionCity();
    OverworldWarpAndMapTransitionController.applyMapStoryMutations(
      { storyFlags: new Set<string>(['vermilion_cut_tree_cleared']) } as any,
      mapOldSave
    );
    expect(mapOldSave.collisionGrid[20 * mapOldSave.width + 10]).toBe(0);
  });

  it('reaches gym door (10,19) from every entrance on foot with only HM01 Cut (map tree at 13,18) and no object at (10,20)', () => {
    const entrances: Array<{ name: string; x: number; y: number }> = [
      { name: 'Port Passage west door (19,31)', x: 19, y: 31 },
      { name: 'Port Passage east door (20,31)', x: 20, y: 31 },
      { name: 'Route 6 north border (16,0)', x: 16, y: 0 },
      { name: 'Route 6 north border (17,0)', x: 17, y: 0 },
      { name: 'Route 11 east border (39,8)', x: 39, y: 8 },
      { name: 'Route 11 east border (39,9)', x: 39, y: 9 },
      { name: "Diglett's Cave door (34,7)", x: 34, y: 7 },
    ];

    const npcs = createKantoVermilionNpcs().vermilion_city;
    expect(npcs.some((n) => n.x === 10 && n.y === 20)).toBe(false);

    for (const { name, x, y } of entrances) {
      const map = loadVermilionCity();
      expect(isCuttableTree(map, 13, 18)).toBe(true);
      expect(isCuttableTree(map, 10, 20)).toBe(false);

      const storyFlags = new Set<string>(['badge_hive']);
      OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, map);

      // Diglett's Cave door (34,7) is only reachable once Snorlax at (34,8) is cleared.
      const npcBlocked = new Set(
        npcs
          .filter((n) => !(name.includes("Diglett's Cave") && n.id === 'vermilion_city_snorlax'))
          .map((n) => `${n.x},${n.y}`)
      );

      const before = bfsReachable(map.width, map.height, map.collisionGrid, [[x, y]], npcBlocked);
      expect(before.has('10,19')).toBe(false);
      expect(before.has('13,17')).toBe(true);

      const ctx = {
        playerName: 'GOLD',
        playerParty: [
          {
            nickname: 'ODDISH',
            speciesId: 'oddish',
            types: ['Grass', 'Poison'],
            moves: [{ moveId: 'cut' }],
            isEgg: false,
          },
        ],
        inventory: { badges: ['hive'], tms: ['HM01'], items: {} },
        storyFlags,
        player: { x: 13, y: 17, direction: 'DOWN' as const },
        mapManager: { getCurrentMap: () => map },
        overworldItemManager: {
          checkItemBall: () => null,
          checkHiddenItemInteraction: () => null,
          getFruitTreeAt: () => null,
          checkFruitTree: () => null,
        },
        missionManager: { checkStoryFlags: vi.fn() },
        npcsByMap: { vermilion_city: npcs },
        openDialogue: (_pages: string[], _speaker?: string, onComplete?: () => void) => {
          onComplete?.();
        },
        showToast: vi.fn(),
        playCutSlashEffect: vi.fn(),
        saveCurrentGame: vi.fn(),
        renderMap: vi.fn(),
        syncMapOverworldItems: vi.fn(),
        isItemfinderActive: () => false,
      } as any;

      const handled = handleOverworldItemsAndHMObstacles(ctx, map, 13, 18);
      expect(handled).toBe(true);
      expect(map.collisionGrid[18 * map.width + 13]).toBe(0);
      expect(storyFlags.has('vermilion_cut_tree_cleared')).toBe(false);

      const after = bfsReachable(map.width, map.height, map.collisionGrid, [[x, y]], npcBlocked);
      expect(after.has('10,19')).toBe(true);
    }
  });

  it('loads old saves containing vermilion_cut_tree_cleared without error', () => {
    const state = {
      playTimeSeconds: { val: 0 },
      playerName: { val: 'GOLD' },
      playerGender: { val: 'BOY' },
      playerTrainerId: { val: 12345 },
      rivalName: { val: 'SILVER' },
      playerParty: [],
      playerBox: [],
      gameOptions: {},
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: ['HM01'], money: 0, badges: ['hive'] },
      storyFlags: new Set<string>(),
      visitedMaps: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      overworldItemManager: { setCollectedFlags: vi.fn(), setFruitTreePicks: vi.fn(), setHarvestedTreeIds: vi.fn() },
      boxManager: { setState: vi.fn(), getState: () => ({ currentBoxIndex: 0, boxes: [] }) },
      roamingManager: { hydrateRoamers: vi.fn(), awakenBeasts: vi.fn(), sleepBeasts: vi.fn(), getAllRoamers: () => [] },
      missionManager: new MissionManager(),
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
    } as any;

    expect(() =>
      SaveStateReconciler.hydrateGameState(
        {
          storyFlags: ['badge_hive', 'vermilion_cut_tree_cleared'],
          player: { name: 'GOLD', x: 10, y: 20, direction: 'UP', mapId: 'vermilion_city', money: 0, badges: ['hive'] },
          party: [],
          inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: ['HM01'] },
        } as any,
        state
      )
    ).not.toThrow();

    expect(state.storyFlags.has('vermilion_cut_tree_cleared')).toBe(true);
  });
});
