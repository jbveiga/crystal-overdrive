import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { MapData } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics } from '../../src/world/GridPhysics';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');

const DIRS = [
  { dx: 0, dy: -1, dir: 'UP' as const },
  { dx: 0, dy: 1, dir: 'DOWN' as const },
  { dx: -1, dy: 0, dir: 'LEFT' as const },
  { dx: 1, dy: 0, dir: 'RIGHT' as const },
];

function parseKantoCollision(): string[][] {
  const asm = fs.readFileSync(path.join(RAW_DIR, 'data__tilesets__kanto_collision.asm'), 'utf8');
  const out: string[][] = [];
  for (const line of asm.split('\n')) {
    const m = line.match(/tilecoll\s+(\w+),\s*(\w+),\s*(\w+),\s*(\w+)/);
    if (m) out.push([m[1], m[2], m[3], m[4]]);
  }
  return out;
}

function decodeBlk(filename: string, bw: number, bh: number, tileColl: string[][]): string[][] {
  const buf = fs.readFileSync(path.join(RAW_DIR, filename));
  const grid: string[][] = Array.from({ length: bh * 2 }, () => Array<string>(bw * 2).fill('?'));
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const tc = tileColl[buf[by * bw + bx]];
      grid[by * 2][bx * 2] = tc[0];
      grid[by * 2][bx * 2 + 1] = tc[1];
      grid[by * 2 + 1][bx * 2] = tc[2];
      grid[by * 2 + 1][bx * 2 + 1] = tc[3];
    }
  }
  return grid;
}

function walkStep(
  manager: MapManager,
  player: {
    id: string;
    isPlayer: boolean;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    visualX: number;
    visualY: number;
    direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
    isMoving: boolean;
    progress: number;
  },
  dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
) {
  const d = DIRS.find((i) => i.dir === dir)!;
  const startX = player.x;
  const startY = player.y;
  for (let tick = 0; tick < 80; tick++) {
    GridPhysics.updateEntity(
      player as any,
      0.02,
      player.isMoving ? null : dir,
      manager.isWalkable,
      manager.getTileType
    );
    if (!player.isMoving && (player.x !== startX || player.y !== startY)) break;
  }
  expect(
    player.x !== startX || player.y !== startY,
    `Failed to move ${dir} (dx=${d.dx},dy=${d.dy}) from (${startX},${startY}) on ${manager.getCurrentMap()?.id}`
  ).toBe(true);
}

function findPathOnMap(
  m: MapData,
  sx: number,
  sy: number,
  goal: (x: number, y: number) => boolean,
  cutTree?: [number, number]
): Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> | null {
  const cloned: MapData = { ...m, collisionGrid: [...m.collisionGrid] };
  if (cutTree) cloned.collisionGrid[cutTree[1] * cloned.width + cutTree[0]] = 0;
  const manager = new MapManager();
  manager.registerMap(cloned);
  manager.setCurrentMap(cloned.id);

  const prev = new Map<string, { x: number; y: number; dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' } | null>([
    [`${sx},${sy}`, null],
  ]);
  const q: Array<[number, number]> = [[sx, sy]];
  while (q.length > 0) {
    const [cx, cy] = q.shift()!;
    if (goal(cx, cy)) {
      const dirs: Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> = [];
      let cur = `${cx},${cy}`;
      while (true) {
        const p = prev.get(cur);
        if (!p) break;
        dirs.push(p.dir);
        cur = `${p.x},${p.y}`;
      }
      return dirs.reverse();
    }
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cloned.width || ny >= cloned.height) continue;
      if (GridPhysics.isStepWalled(cx, cy, d.dx, d.dy, manager.getTileType)) continue;
      if (manager.isWalkable(nx, ny)) {
        const nk = `${nx},${ny}`;
        if (!prev.has(nk)) {
          prev.set(nk, { x: cx, y: cy, dir: d.dir });
          q.push([nx, ny]);
        }
      } else if (d.dir === 'DOWN' && manager.getTileType(nx, ny) === 4) {
        const lx = cx;
        const ly = cy + 2;
        if (ly < cloned.height && manager.isWalkable(lx, ly)) {
          const lk = `${lx},${ly}`;
          if (!prev.has(lk)) {
            prev.set(lk, { x: cx, y: cy, dir: d.dir });
            q.push([lx, ly]);
          }
        }
      }
    }
  }
  return null;
}

describe('Route 9 -> Route 10 North -> Rock Tunnel authentic path', () => {
  const tileColl = parseKantoCollision();
  const r9Orig = decodeBlk('maps__Route9.blk', 30, 9, tileColl);
  const r10Orig = decodeBlk('maps__Route10North.blk', 10, 9, tileColl);
  const r9: MapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, 'route_9.json'), 'utf8'));
  const r10: MapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, 'route_10_north.json'), 'utf8'));

  it('matches original maps__Route9.blk and maps__Route10North.blk tile-by-tile', () => {
    const cases: Array<{ name: string; orig: string[][]; map: MapData }> = [
      { name: 'route_9', orig: r9Orig, map: r9 },
      { name: 'route_10_north', orig: r10Orig, map: r10 },
    ];
    for (const { name, orig, map } of cases) {
      const diffs: string[] = [];
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const ot = orig[y][x];
          const mt = map.collisionGrid[y * map.width + x];
          const msw = map.sideWalls?.[y * map.width + x] ?? 0;
          let exp: [number, number] =
            (
              {
                FLOOR: [0, 0],
                TALL_GRASS: [2, 0],
                WATER: [3, 0],
                WALL: [1, 0],
                CUT_TREE: [1, 0],
                CAVE: [0, 0],
                DOOR: [0, 0],
                UP_WALL: [0, 1],
                HOP_DOWN: [0, 0],
              } as Record<string, [number, number]>
            )[ot] ?? [-1, -1];
          // Our extractor places HOP_DOWN (4) on the lower row so GridPhysics hops from y over y+1 to y+2.
          if (ot === 'WALL' && y > 0 && orig[y - 1][x] === 'HOP_DOWN') {
            exp = [4, 0];
          }
          if (exp[0] !== mt || exp[1] !== msw) {
            diffs.push(`${name}(${x},${y}): orig=${ot} exp=${exp} ours=${mt},sw=${msw}`);
          }
        }
      }
      expect(diffs).toEqual([]);
    }
    expect(r9.connections.SOUTH).toEqual({ mapId: 'route_10_north', offset: 40 });
    expect(r10.connections.NORTH).toEqual({ mapId: 'route_9', offset: -40 });
    expect(r9.warps).toContainEqual(
      expect.objectContaining({ x: 48, y: 15, targetMapId: 'rock_tunnel_1f' })
    );
  });

  it('cannot reach Rock Tunnel (48,15) from (5,8) staying inside Route 9 alone (UP_WALL at y=12, x=46..48)', () => {
    expect(r9Orig[12][46]).toBe('UP_WALL');
    expect(r9Orig[12][47]).toBe('UP_WALL');
    expect(r9Orig[12][48]).toBe('UP_WALL');
    expect(r9.sideWalls?.[12 * r9.width + 46]).toBe(1);
    expect(r9.sideWalls?.[12 * r9.width + 47]).toBe(1);
    expect(r9.sideWalls?.[12 * r9.width + 48]).toBe(1);
    expect(findPathOnMap(r9, 5, 8, (x, y) => x === 48 && y === 15, [5, 8])).toBeNull();
  });

  it('walks via real GridPhysics from Route 9 (5,8) -> Route 10 North -> Route 9 (48,15) -> rock_tunnel_1f', () => {
    const r9Cut: MapData = { ...r9, collisionGrid: [...r9.collisionGrid] };
    r9Cut.collisionGrid[8 * r9Cut.width + 5] = 0;

    const manager = new MapManager();
    manager.registerMap(r9Cut);
    manager.registerMap(r10);

    // Leg 1: Route 9 (5,8) -> (54,17) south border to Route 10 North (14,0)
    const leg1 = findPathOnMap(r9Cut, 5, 8, (x, y) => x === 54 && y === 17);
    expect(leg1).not.toBeNull();
    manager.setCurrentMap('route_9');
    const player = {
      id: 'player',
      isPlayer: true,
      x: 5,
      y: 8,
      targetX: 5,
      targetY: 8,
      visualX: 5,
      visualY: 8,
      direction: 'RIGHT' as const,
      isMoving: false,
      progress: 0,
    };
    for (const dir of leg1!) walkStep(manager, player, dir);
    expect([player.x, player.y]).toEqual([54, 17]);

    // Step across SOUTH connection onto Route 10 North (14,0)
    const connSouth = r9Cut.connections.SOUTH!;
    expect(player.x - connSouth.offset).toBe(14);
    manager.setCurrentMap('route_10_north');
    player.x = 14;
    player.y = 0;
    player.targetX = 14;
    player.targetY = 0;
    player.visualX = 14;
    player.visualY = 0;

    // Leg 2: Route 10 North (14,0) -> (9,0) north border back to Route 9 (49,17)
    const leg2 = findPathOnMap(r10, 14, 0, (x, y) => x === 9 && y === 0);
    expect(leg2).not.toBeNull();
    for (const dir of leg2!) walkStep(manager, player, dir);
    expect([player.x, player.y]).toEqual([9, 0]);

    // Step across NORTH connection back to Route 9 (49,17)
    const connNorth = r10.connections.NORTH!;
    expect(player.x - connNorth.offset).toBe(49);
    manager.setCurrentMap('route_9');
    player.x = 49;
    player.y = 17;
    player.targetX = 49;
    player.targetY = 17;
    player.visualX = 49;
    player.visualY = 17;

    // Leg 3: Route 9 (49,17) -> Rock Tunnel warp (48,15)
    const leg3 = findPathOnMap(r9Cut, 49, 17, (x, y) => x === 48 && y === 15);
    expect(leg3).not.toBeNull();
    for (const dir of leg3!) walkStep(manager, player, dir);
    expect([player.x, player.y]).toEqual([48, 15]);
    expect(manager.checkWarp({ x: player.x, y: player.y })?.targetMapId).toBe('rock_tunnel_1f');
  });
});
