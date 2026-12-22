import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { MapData } from '../../src/types/game';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';
import { MapManager } from '../../src/world/MapManager';

const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');
const TILES_DIR = path.resolve(__dirname, '../../public/assets/tiles');
const FISHING_PATH = path.resolve(__dirname, '../../public/assets/data/fishing.json');

function loadMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));
}

function isWalkable(map: MapData, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  return map.collisionGrid[y * map.width + x] === 0;
}

function canWalkBetween(
  map: MapData,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number
): boolean {
  if (!isWalkable(map, startX, startY) || !isWalkable(map, goalX, goalY)) return false;
  const visited = new Set<string>([`${startX},${startY}`]);
  const queue: Array<[number, number]> = [[startX, startY]];
  const dirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    if (cx === goalX && cy === goalY) return true;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      const key = `${nx},${ny}`;
      if (!visited.has(key) && isWalkable(map, nx, ny)) {
        visited.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return false;
}

describe('WHIRL_ISLAND_CAVE canonical map & connectivity', () => {
  const allWhirlIslandMaps = [
    'whirl_island_nw',
    'whirl_island_ne',
    'whirl_island_sw',
    'whirl_island_se',
    'whirl_island_cave',
    'whirl_island_b1f',
    'whirl_island_b2f',
    'whirl_island_lugia_chamber',
  ];

  it('registers all 8 Whirl Island maps with valid geometry, BGM, and indoor classification', () => {
    for (const mapId of allWhirlIslandMaps) {
      const map = loadMap(mapId);
      expect(map.id).toBe(mapId);
      expect(map.width).toBeGreaterThan(0);
      expect(map.height).toBeGreaterThan(0);
      expect(map.collisionGrid.length).toBe(map.width * map.height);
      expect(map.tileMap?.length).toBe(map.width * map.height);
      expect(MAP_BGM_TABLE[mapId]).toBe('bgm_sprout_tower');
      expect(MapManager.isOutdoorMap(mapId)).toBe(false);
    }
  });

  it('matches pokecrystal WhirlIslandCave.blk dimensions (5x9 blocks = 10x18 tiles) and has all tile PNGs', () => {
    const cave = loadMap('whirl_island_cave');
    expect(cave.width).toBe(10);
    expect(cave.height).toBe(18);
    expect(cave.tileSize).toBe(64);
    expect(cave.bgEvents).toEqual([]);
    const uniqueTiles = [...new Set(cave.tileMap ?? [])];
    expect(uniqueTiles.length).toBeGreaterThan(0);
    for (const tile of uniqueTiles) {
      expect(fs.existsSync(path.join(TILES_DIR, `${tile}.png`)), `missing tile ${tile}.png`).toBe(
        true
      );
    }
  });

  it('has reciprocal warps between whirl_island_cave, whirl_island_nw, and whirl_island_b1f', () => {
    const cave = loadMap('whirl_island_cave');
    const nw = loadMap('whirl_island_nw');
    const b1f = loadMap('whirl_island_b1f');

    expect(cave.warps).toEqual([
      { x: 7, y: 5, targetMapId: 'whirl_island_b1f', targetX: 17, targetY: 21 },
      { x: 3, y: 13, targetMapId: 'whirl_island_nw', targetX: 7, targetY: 15 },
    ]);

    const nwToCave = nw.warps.find((w) => w.x === 7 && w.y === 15);
    expect(nwToCave).toEqual({
      x: 7,
      y: 15,
      targetMapId: 'whirl_island_cave',
      targetX: 3,
      targetY: 13,
    });

    const b1fToCave = b1f.warps.find((w) => w.x === 17 && w.y === 21);
    expect(b1fToCave).toEqual({
      x: 17,
      y: 21,
      targetMapId: 'whirl_island_cave',
      targetX: 7,
      targetY: 5,
    });

    expect(isWalkable(cave, 7, 5)).toBe(true);
    expect(isWalkable(cave, 3, 13)).toBe(true);
    expect(isWalkable(nw, 7, 15)).toBe(true);
    expect(isWalkable(b1f, 17, 21)).toBe(true);
  });

  it('is traversable internally between both warps and reachable through real NW/B1F warps', () => {
    const cave = loadMap('whirl_island_cave');
    const nw = loadMap('whirl_island_nw');
    const sw = loadMap('whirl_island_sw');
    const b1f = loadMap('whirl_island_b1f');

    // Inside whirl_island_cave, (3,13) connects to (7,5) by walking
    expect(canWalkBetween(cave, 3, 13, 7, 5)).toBe(true);
    // In NW's lower passage (entered from SW warp 4 at (3,15)), (3,15) walks directly to cave warp (7,15)
    expect(sw.warps.some((w) => w.x === 3 && w.y === 15 && w.targetMapId === 'whirl_island_nw')).toBe(
      true
    );
    expect(canWalkBetween(nw, 3, 15, 7, 15)).toBe(true);
    // Route 41 entrance into NW (5,7) reaches upper B1F ladder (5,3)
    expect(canWalkBetween(nw, 5, 7, 5, 3)).toBe(true);
    // Cave warp destination in B1F (17,21) is walkable and stands on real warp tile
    const b1fWarp = b1f.warps.find((w) => w.targetMapId === 'whirl_island_cave');
    expect(b1fWarp).toBeDefined();
    expect(isWalkable(b1f, b1fWarp!.x, b1fWarp!.y)).toBe(true);
  });

  it('includes canonical wild grass encounters, fishing group whirl_islands, and no water encounters', () => {
    const cave = loadMap('whirl_island_cave');
    expect(cave.waterEncounters).toBeUndefined();
    expect(cave.collisionGrid.filter((c) => c === 2).length).toBe(0);

    for (const tod of ['MORNING', 'DAY', 'NIGHT'] as const) {
      const entries = cave.grassEncounters.filter((e) => e.timeOfDay === tod);
      expect(entries.length).toBe(7);
      const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
      expect(totalWeight).toBe(100);
    }

    const fishing = JSON.parse(fs.readFileSync(FISHING_PATH, 'utf8'));
    expect(fishing.maps.whirl_island_cave).toBe('whirl_islands');
  });
});
