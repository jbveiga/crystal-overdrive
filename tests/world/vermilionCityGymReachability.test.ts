import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/game';
import { isCuttableTree } from '../../src/world/cutTrees';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import { handleVermilionCutTree } from '../../src/world/interactions/VermilionGymInteractions';
import { createKantoVermilionNpcs } from '../../src/world/npcs/kantoVermilionNpcs';

const ROOT = path.resolve(__dirname, '../..');
const MAP_PATH = path.join(ROOT, 'public/assets/data/maps/vermilion_city.json');
const BLK_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/maps__VermilionCity.blk');
const COLL_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/data__tilesets__kanto_collision.asm');
const ASM_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/maps__VermilionCity.asm');

function loadVermilionCity(): MapData {
  return JSON.parse(fs.readFileSync(MAP_PATH, 'utf8')) as MapData;
}

function parseKantoCollisions(): string[][] {
  const lines = fs.readFileSync(COLL_PATH, 'utf8').split(/\r?\n/);
  const result: string[][] = [];
  for (const line of lines) {
    const m = line.match(/^\s*tilecoll\s+([A-Z_]+),\s*([A-Z_]+),\s*([A-Z_]+),\s*([A-Z_]+)/);
    if (m) result.push([m[1], m[2], m[3], m[4]]);
  }
  return result;
}

function collisionNameToGround(name: string): number {
  if (
    name === 'FLOOR' ||
    name === 'WARP_CARPET_DOWN' ||
    name === 'WARP_CARPET_LEFT' ||
    name === 'WARP_CARPET_RIGHT' ||
    name === 'DOOR' ||
    name === 'CAVE' ||
    name === 'LADDER' ||
    name === 'UP_WALL'
  ) {
    return 0;
  }
  if (name === 'WALL' || name === 'CUT_TREE') return 1;
  if (name === 'TALL_GRASS') return 2;
  if (name === 'WATER') return 3;
  throw new Error(`Unhandled collision constant: ${name}`);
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

function makeCutContext(map: MapData, npcs: Array<{ id: string; x: number; y: number }>, storyFlags: Set<string>) {
  return {
    playerName: 'GOLD',
    playerParty: [{ nickname: 'ODDISH', speciesId: 'oddish', types: ['Grass', 'Poison'], moves: [{ moveId: 'cut' }], isEgg: false }],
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
}

describe('Vermilion City gym reachability (pokecrystal parity)', () => {
  it('matches scripts/pokecrystal_raw/maps__VermilionCity.blk tile-for-tile with (13,18) as the sole CUT_TREE', () => {
    const map = loadVermilionCity();
    const blk = fs.readFileSync(BLK_PATH);
    const colls = parseKantoCollisions();
    const asm = fs.readFileSync(ASM_PATH, 'utf8');

    expect(map.width).toBe(40);
    expect(map.height).toBe(36);
    expect(blk.length).toBe((map.width / 2) * (map.height / 2));
    expect(asm).toMatch(/warp_event\s+10,\s*19,\s*VERMILION_GYM,\s*1/);

    const cutTrees: Array<{ x: number; y: number; block: number; sub: number; tile: string }> = [];
    const diffs: string[] = [];

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const bx = Math.floor(x / 2);
        const by = Math.floor(y / 2);
        const block = blk[by * (map.width / 2) + bx];
        const sub = (y % 2) * 2 + (x % 2);
        const collName = colls[block][sub];
        const expected = collisionNameToGround(collName);
        const idx = y * map.width + x;
        const actual = map.groundLayer[idx];
        if (actual !== expected) {
          diffs.push(`(${x},${y}) block=0x${block.toString(16)} ${collName}: expected=${expected} actual=${actual}`);
        }
        if (collName === 'CUT_TREE') {
          cutTrees.push({ x, y, block, sub, tile: map.tileMap![idx] });
        }
      }
    }

    expect(diffs).toEqual([]);
    expect(cutTrees).toEqual([{ x: 13, y: 18, block: 0x35, sub: 1, tile: 'kt_2d_2e_3d_3e' }]);
    expect(isCuttableTree(map, 13, 18)).toBe(true);
    // Original VermilionCity.blk has FLOOR at (10,20).
    expect(map.groundLayer[20 * map.width + 10]).toBe(0);
    expect(map.collisionGrid[20 * map.width + 10]).toBe(0);
  });

  const entrances: Array<{ name: string; x: number; y: number }> = [
    { name: 'Port Passage west door (19,31)', x: 19, y: 31 },
    { name: 'Port Passage east door (20,31)', x: 20, y: 31 },
    { name: 'Route 6 north border (16,0)', x: 16, y: 0 },
    { name: 'Route 6 north border (17,0)', x: 17, y: 0 },
    { name: 'Route 11 east border (39,8)', x: 39, y: 8 },
    { name: 'Route 11 east border (39,9)', x: 39, y: 9 },
    { name: "Diglett's Cave door (34,7)", x: 34, y: 7 },
  ];

  it.each(entrances)(
    'reaches gym door (10,19) from $name on foot using HM01 Cut only (no Surf)',
    ({ x, y }) => {
      const map = loadVermilionCity();
      // Without Cut, the gym door is enclosed and unreachable on foot.
      const before = bfsReachable(map.width, map.height, map.collisionGrid, [[x, y]]);
      expect(before.has('10,19')).toBe(false);
      expect(before.has('13,17')).toBe(true);

      // Stand at (13,17) facing DOWN and cut the real original tree at (13,18) via the field Cut dispatcher.
      const storyFlags = new Set<string>(['badge_hive']);
      const npcs = createKantoVermilionNpcs().vermilion_city.map((n) => ({ id: n.id, x: n.x, y: n.y }));
      const ctx = makeCutContext(map, npcs, storyFlags);

      const handled = handleOverworldItemsAndHMObstacles(ctx, map, 13, 18);
      expect(handled).toBe(true);
      expect(map.collisionGrid[18 * map.width + 13]).toBe(0);
      expect(map.tileMap![18 * map.width + 13]).not.toBe('kt_2d_2e_3d_3e');

      // With the current game's extra vermilion_city_cut_tree NPC at (10,20), clearing it opens the path to (10,19).
      const afterRealCutOnly = bfsReachable(map.width, map.height, map.collisionGrid, [[x, y]]);
      expect(afterRealCutOnly.has('10,19')).toBe(true);

      // Even if runtime mutation blocks (10,20) until vermilion_city_cut_tree is cut, cutting it opens (10,19).
      map.collisionGrid[20 * map.width + 10] = 1;
      const blockedByExtraNpc = bfsReachable(map.width, map.height, map.collisionGrid, [[x, y]]);
      expect(blockedByExtraNpc.has('10,19')).toBe(false);
      expect(blockedByExtraNpc.has('11,20')).toBe(true);

      handleVermilionCutTree(ctx, 10, 20);
      expect(map.collisionGrid[20 * map.width + 10]).toBe(0);
      const afterBoth = bfsReachable(map.width, map.height, map.collisionGrid, [[x, y]]);
      expect(afterBoth.has('10,19')).toBe(true);
    }
  );
});
