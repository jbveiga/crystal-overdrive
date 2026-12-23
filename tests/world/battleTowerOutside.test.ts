import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import { createNpcsByMap } from '../../src/world/npcData';
import { isTownOrRoute } from '../../src/world/map/mapEnvironment';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';

const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
const tilesDir = path.resolve(__dirname, '../../public/assets/tiles');
const spritesDir = path.resolve(__dirname, '../../public/assets/sprites/characters');
const fishingPath = path.resolve(__dirname, '../../public/assets/data/fishing.json');
const bundlePath = path.resolve(__dirname, '../../public/assets/data/world_maps.json');

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8'));

const isWalkable = (m: MapData, x: number, y: number): boolean => {
  if (x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
  const c = m.collisionGrid[y * m.width + x];
  return c === 0 || c === 2;
};

function canWalkBetween(
  map: MapData,
  start: { x: number; y: number },
  goal: { x: number; y: number },
  blocked: Set<string> = new Set()
): boolean {
  if (!isWalkable(map, start.x, start.y) || !isWalkable(map, goal.x, goal.y)) return false;
  const seen = new Set<string>([`${start.x},${start.y}`]);
  const queue: Array<{ x: number; y: number }> = [start];
  const dirs = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === goal.x && cur.y === goal.y) return true;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || blocked.has(key) || !isWalkable(map, nx, ny)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return false;
}

describe('Battle Tower Outside (canonical maps__BattleTowerOutside.asm)', () => {
  const gate = loadMap('route_40_battle_tower_gate');
  const outside = loadMap('battle_tower_outside');
  const lobby = loadMap('battle_tower_lobby');
  const route40 = loadMap('route_40');
  const allMaps: MapData[] = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
  const npcsByMap = createNpcsByMap();
  const outsideNpcs = npcsByMap.battle_tower_outside ?? [];

  it('matches canonical 20x28 dimensions and is registered in bundle, fishing, BGM, and environment', () => {
    expect(outside.id).toBe('battle_tower_outside');
    expect(outside.width).toBe(20);
    expect(outside.height).toBe(28);
    expect(outside.collisionGrid.length).toBe(20 * 28);
    expect(outside.tileMap.length).toBe(20 * 28);

    expect(allMaps.some((m) => m.id === 'battle_tower_outside')).toBe(true);
    expect(isTownOrRoute('battle_tower_outside')).toBe(true);
    expect(MAP_BGM_TABLE.battle_tower_outside).toBe('bgm_battle_tower_theme');

    const fishing = JSON.parse(fs.readFileSync(fishingPath, 'utf8'));
    expect(fishing.maps.battle_tower_outside).toBe('shore');
  });

  it('uses only tile textures that exist on disk', () => {
    const missing = new Set<string>();
    for (const tile of outside.tileMap) {
      if (!fs.existsSync(path.join(tilesDir, `${tile}.png`))) {
        missing.add(tile);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('links route_40 <-> gate <-> battle_tower_outside <-> battle_tower_lobby on every warp pair', () => {
    const warpTable = [
      { from: route40, x: 9, y: 5, to: gate, tx: 4, ty: 6 },
      { from: gate, x: 4, y: 7, to: route40, tx: 9, ty: 6 },
      { from: gate, x: 5, y: 7, to: route40, tx: 9, ty: 6 },
      { from: gate, x: 4, y: 0, to: outside, tx: 8, ty: 20 },
      { from: gate, x: 5, y: 0, to: outside, tx: 9, ty: 20 },
      { from: outside, x: 8, y: 21, to: gate, tx: 4, ty: 1 },
      { from: outside, x: 9, y: 21, to: gate, tx: 5, ty: 1 },
      { from: outside, x: 8, y: 9, to: lobby, tx: 4, ty: 6 },
      { from: outside, x: 9, y: 9, to: lobby, tx: 5, ty: 6 },
      { from: lobby, x: 4, y: 7, to: outside, tx: 8, ty: 10 },
      { from: lobby, x: 5, y: 7, to: outside, tx: 9, ty: 10 },
    ];

    for (const row of warpTable) {
      const warp = row.from.warps?.find(
        (w) => w.x === row.x && w.y === row.y && w.targetMapId === row.to.id
      );
      expect(warp, `${row.from.id}(${row.x},${row.y}) -> ${row.to.id}`).toBeDefined();
      expect(warp?.targetX).toBe(row.tx);
      expect(warp?.targetY).toBe(row.ty);
      expect(isWalkable(row.from, row.x, row.y), `${row.from.id}(${row.x},${row.y}) walkable`).toBe(true);
      expect(isWalkable(row.to, row.tx, row.ty), `${row.to.id}(${row.tx},${row.ty}) walkable`).toBe(true);
    }

    // Confirm battle_tower_lobby is reached via battle_tower_outside across the full map universe
    const lobbySources = allMaps
      .filter((m) => (m.warps ?? []).some((w) => w.targetMapId === 'battle_tower_lobby'))
      .map((m) => m.id);
    expect(lobbySources).toEqual(['battle_tower_outside']);

    const outsideSources = allMaps
      .filter((m) => (m.warps ?? []).some((w) => w.targetMapId === 'battle_tower_outside'))
      .map((m) => m.id)
      .sort();
    expect(outsideSources).toEqual(['battle_tower_lobby', 'route_40_battle_tower_gate']);
  });

  it('supports a continuous walk from the gate landing tiles to the lobby doors and back', () => {
    const npcBlocks = new Set(outsideNpcs.map((n) => `${n.x},${n.y}`));

    for (const startX of [8, 9]) {
      // Gate -> Lobby door
      expect(canWalkBetween(outside, { x: startX, y: 20 }, { x: startX, y: 9 }, npcBlocks)).toBe(true);
      // Lobby landing -> Gate warp
      expect(canWalkBetween(outside, { x: startX, y: 10 }, { x: startX, y: 21 }, npcBlocks)).toBe(true);
      // Adjacent to sign at (10, 10)
      expect(canWalkBetween(outside, { x: startX, y: 20 }, { x: 9, y: 10 }, npcBlocks)).toBe(true);
    }

    // Courtyard NPCs reachable from the gate landing tile (8, 20)
    expect(canWalkBetween(outside, { x: 8, y: 20 }, { x: 6, y: 13 }, npcBlocks)).toBe(true);
    expect(canWalkBetween(outside, { x: 8, y: 20 }, { x: 13, y: 12 }, npcBlocks)).toBe(true);
    expect(canWalkBetween(outside, { x: 8, y: 20 }, { x: 12, y: 17 }, npcBlocks)).toBe(true);
  });

  it('places the 4 canonical NPCs on walkable tiles with existing sprites and the sign on a solid tile', () => {
    const expectedNpcs = [
      { id: 'battle_tower_outside_youngster', x: 6, y: 12, dir: 'UP', sprite: 'youngster', hasText: true },
      { id: 'battle_tower_outside_beauty', x: 13, y: 11, dir: 'DOWN', sprite: 'beauty', hasText: true },
      { id: 'battle_tower_outside_sailor', x: 12, y: 18, dir: 'LEFT', sprite: 'fisherman', hasText: true },
      { id: 'battle_tower_outside_lass', x: 12, y: 24, dir: 'DOWN', sprite: 'lass', hasText: false },
    ];

    expect(outsideNpcs.length).toBe(4);
    for (const exp of expectedNpcs) {
      const npc = outsideNpcs.find((n) => n.id === exp.id);
      expect(npc, exp.id).toBeDefined();
      expect(npc?.x).toBe(exp.x);
      expect(npc?.y).toBe(exp.y);
      expect(npc?.direction).toBe(exp.dir);
      expect(npc?.spriteType).toBe(exp.sprite);
      expect(isWalkable(outside, exp.x, exp.y), `${exp.id} tile walkable`).toBe(true);
      expect(
        fs.existsSync(path.join(spritesDir, `${exp.sprite}.png`)) ||
          fs.existsSync(path.join(spritesDir, `npc_${exp.sprite}.png`))
      ).toBe(true);
      if (exp.hasText) {
        expect((npc?.pages ?? []).length).toBeGreaterThan(0);
      } else {
        expect((npc?.pages ?? []).length).toBe(0);
      }
    }

    const sign = outside.bgEvents?.find((b) => b.x === 10 && b.y === 10);
    expect(sign).toBeDefined();
    expect(sign?.pages).toEqual(['BATTLE TOWER', 'Take the Ultimate Trainer Challenge!']);
    expect(outside.collisionGrid[10 * outside.width + 10]).toBe(1);
  });
});
