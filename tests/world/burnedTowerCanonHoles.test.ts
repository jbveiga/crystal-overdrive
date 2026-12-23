import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { GridPhysics } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { SaveStateReconciler, REBUILT_LAYOUT_MAPS } from '../../src/core/SaveStateReconciler';
import { createNpcsByMap } from '../../src/world/npcData';
import type { MapData, Direction } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');

const REMOVED_BT1F_WALLS: Array<[number, number]> = [
  [6, 4], [7, 4], [12, 4], [13, 4],
  [6, 5], [13, 5], [6, 6], [13, 6],
  [6, 7], [13, 7], [6, 8], [13, 8],
  [6, 9], [13, 9], [6, 10],
  [6, 11], [7, 11], [8, 11], [9, 11], [10, 11], [11, 11],
];

function loadMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));
}

function parseCollisionAsm(tileset: string): string[][] {
  const txt = fs.readFileSync(path.join(RAW_DIR, `data__tilesets__${tileset}_collision.asm`), 'utf8');
  return txt
    .split(/\r?\n/)
    .map((l) => l.match(/tilecoll\s+([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+)/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => [m[1], m[2], m[3], m[4]]);
}

function readOriginalCollisionGrid(blkFile: string, blocksW: number, blocksH: number, tileset: string): string[] {
  const blk = fs.readFileSync(path.join(RAW_DIR, blkFile));
  const colls = parseCollisionAsm(tileset);
  const w = blocksW * 2;
  const h = blocksH * 2;
  const out = new Array<string>(w * h);
  for (let by = 0; by < blocksH; by++) {
    for (let bx = 0; bx < blocksW; bx++) {
      const b = blk[by * blocksW + bx];
      const c = colls[b] || ['WALL', 'WALL', 'WALL', 'WALL'];
      for (let q = 0; q < 4; q++) {
        out[(by * 2 + Math.floor(q / 2)) * w + (bx * 2 + (q % 2))] = c[q];
      }
    }
  }
  return out;
}

function bfsReachable(map: MapData, starts: Array<[number, number]>, avoidWarps = false): Set<string> {
  const { width: w, height: h, collisionGrid: grid } = map;
  const warpKeys = avoidWarps ? new Set(map.warps.map((x) => `${x.x},${x.y}`)) : new Set<string>();
  const seen = new Set<string>();
  const q: Array<[number, number]> = [];
  for (const [sx, sy] of starts) {
    const k = `${sx},${sy}`;
    if (!seen.has(k)) {
      seen.add(k);
      q.push([sx, sy]);
    }
  }
  const tiles = Object.assign(
    (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? grid[y * w + x] : 1),
    { sideWalls: (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? map.sideWalls?.[y * w + x] ?? 0 : 0) }
  );
  const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    for (const dir of dirs) {
      const { dx, dy } = GridPhysics.getDirectionDelta(dir);
      const nx = x + dx;
      const ny = y + dy;
      const nk = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(nk) || warpKeys.has(nk)) continue;
      if (grid[ny * w + nx] !== 0 && grid[ny * w + nx] !== 2) continue;
      if (GridPhysics.isStepWalled(x, y, dx, dy, tiles)) continue;
      seen.add(nk);
      q.push([nx, ny]);
    }
  }
  return seen;
}

function isAdjacentOrOn(reachable: Set<string>, x: number, y: number): boolean {
  return (
    reachable.has(`${x},${y}`) ||
    reachable.has(`${x + 1},${y}`) ||
    reachable.has(`${x - 1},${y}`) ||
    reachable.has(`${x},${y + 1}`) ||
    reachable.has(`${x},${y - 1}`)
  );
}

describe('Burned Tower 1F canonical hole & wall fidelity', () => {
  const bt1f = loadMap('burned_tower_1f');
  const btb1f = loadMap('burned_tower_b1f');
  const orig1f = readOriginalCollisionGrid('maps__BurnedTower1F.blk', 10, 9, 'tower');

  it('matches original BurnedTower1F.blk WALL tiles on all 360 cells and has only (10,9) hole + (7,15) ladder', () => {
    for (let y = 0; y < bt1f.height; y++) {
      for (let x = 0; x < bt1f.width; x++) {
        const idx = y * bt1f.width + x;
        if (orig1f[idx] === 'WALL') {
          expect(bt1f.collisionGrid[idx], `1F (${x},${y}) is WALL in original`).toBe(1);
          expect(bt1f.groundLayer[idx], `1F groundLayer (${x},${y}) is WALL in original`).toBe(1);
          expect(bt1f.warps.find((w) => w.x === x && w.y === y), `no warp on WALL (${x},${y})`).toBeUndefined();
        }
      }
    }

    expect(bt1f.warps).toEqual([
      { x: 9, y: 15, targetMapId: 'ecruteak_city', targetX: 5, targetY: 5 },
      { x: 10, y: 15, targetMapId: 'ecruteak_city', targetX: 5, targetY: 5 },
      { x: 7, y: 15, targetMapId: 'burned_tower_b1f', targetX: 7, targetY: 15 },
      { x: 10, y: 9, targetMapId: 'burned_tower_b1f', targetX: 10, targetY: 9 },
    ]);
  });

  it('blocks player movement onto all 21 restored wall tiles and only warps to B1F at (10,9) and ladder (7,15)', () => {
    const mm = new MapManager();
    mm.registerMap(bt1f);
    mm.registerMap(btb1f);
    mm.setCurrentMap('burned_tower_1f');

    for (const [x, y] of REMOVED_BT1F_WALLS) {
      expect(mm.isWalkable(x, y), `(${x},${y}) must not be walkable`).toBe(false);
      expect(mm.checkWarp({ x, y }), `(${x},${y}) must not warp`).toBeUndefined();
    }

    expect(mm.isWalkable(10, 9)).toBe(true);
    expect(mm.checkWarp({ x: 10, y: 9 })).toMatchObject({ targetMapId: 'burned_tower_b1f', targetX: 10, targetY: 9 });

    expect(mm.isWalkable(7, 15)).toBe(true);
    expect(mm.checkWarp({ x: 7, y: 15 })).toMatchObject({ targetMapId: 'burned_tower_b1f', targetX: 7, targetY: 15 });

    mm.setCurrentMap('burned_tower_b1f');
    expect(mm.isWalkable(7, 15)).toBe(true);
    expect(mm.checkWarp({ x: 7, y: 15 })).toMatchObject({ targetMapId: 'burned_tower_1f', targetX: 7, targetY: 15 });
  });

  it('keeps all items, trainers, and story NPCs reachable on 1F and B1F without extra holes', () => {
    const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8'));
    const npcs = createNpcsByMap();

    const reach1f = bfsReachable(bt1f, [[9, 15]], true);
    expect(isAdjacentOrOn(reach1f, 10, 9), '1F hole (10,9) reachable').toBe(true);
    expect(isAdjacentOrOn(reach1f, 7, 15), '1F ladder (7,15) reachable').toBe(true);
    for (const item of [...(items.byMap.burned_tower_1f.itemBalls ?? []), ...(items.byMap.burned_tower_1f.hiddenItems ?? [])]) {
      expect(isAdjacentOrOn(reach1f, item.x, item.y), `1F item ${item.id} (${item.x},${item.y}) reachable`).toBe(true);
    }
    for (const npc of npcs.burned_tower_1f) {
      expect(isAdjacentOrOn(reach1f, npc.x, npc.y), `1F npc ${npc.id} (${npc.x},${npc.y}) reachable`).toBe(true);
    }

    const reachB1f = bfsReachable(btb1f, [[10, 9], [7, 15]], false);
    for (const item of items.byMap.burned_tower_b1f.itemBalls ?? []) {
      expect(isAdjacentOrOn(reachB1f, item.x, item.y), `B1F item ${item.id} (${item.x},${item.y}) reachable`).toBe(true);
    }
    expect(reachB1f.has('10,6'), 'B1F beasts trigger tile (10,6) reachable').toBe(true);
    for (const [bx, by] of [[8, 3], [10, 3], [12, 3]]) {
      expect(isAdjacentOrOn(reachB1f, bx, by), `B1F beast pedestal (${bx},${by}) reachable`).toBe(true);
    }
  });

  it('rescues saves standing on any of the 21 newly-solid Burned Tower 1F wall tiles onto a walkable 1F tile', () => {
    expect(REBUILT_LAYOUT_MAPS.has('burned_tower_1f')).toBe(true);
    const mm = new MapManager();
    mm.registerMap(bt1f);

    for (const [sx, sy] of REMOVED_BT1F_WALLS) {
      const player = { x: sx, y: sy, targetX: sx, targetY: sy, renderX: sx, renderY: sy };
      const repairs: any[] = [];
      const res = SaveStateReconciler.resolveBootInitialMap(mm, player, 'burned_tower_1f', sx, sy, repairs);
      expect(res.initialMapId, `save at (${sx},${sy}) stays in burned_tower_1f`).toBe('burned_tower_1f');
      expect(mm.isWalkable(res.initialPlayerX, res.initialPlayerY), `rescued pos from (${sx},${sy}) is walkable`).toBe(true);
      expect(repairs).toEqual([]);
    }
  });

  it('fixes ruins_of_alph_kabuto_chamber (5,9) bogus WALL warp while preserving (3,9) and (4,9)', () => {
    const kab = loadMap('ruins_of_alph_kabuto_chamber');
    expect(kab.collisionGrid[9 * kab.width + 5]).toBe(1);
    expect(kab.warps.find((w) => w.x === 5 && w.y === 9)).toBeUndefined();
    expect(kab.warps.find((w) => w.x === 3 && w.y === 9)).toBeDefined();
    expect(kab.warps.find((w) => w.x === 4 && w.y === 9)).toBeDefined();
  });
});
