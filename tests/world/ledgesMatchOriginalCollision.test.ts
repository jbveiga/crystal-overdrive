import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { Direction } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p));
// The bundle the game loads.
const maps: MapData[] = JSON.parse(read('public/assets/data/world_maps.json').toString());

/** Map id -> original tileset and block file, as the two map generators declare them. */
const SOURCES = new Map<string, { tileset: string; blk: string }>();
for (const script of ['generate-authentic-tiles.cjs', 'build-tin-tower-maps.cjs']) {
  const src = read(`scripts/${script}`).toString();
  for (const m of src.matchAll(/\bid:\s*'(\w+)',(?:(?!\bid:)[\s\S])*?blkFile:\s*'([^']+)'/g)) {
    SOURCES.set(m[1], { tileset: /tileset:\s*'(\w+)'/.exec(m[0])?.[1] ?? 'tower', blk: m[2] });
  }
}

const collisionCache = new Map<string, string[][]>();
function originalCollision(tileset: string): string[][] {
  let rows = collisionCache.get(tileset);
  if (!rows) {
    rows = read(`scripts/pokecrystal_raw/data__tilesets__${tileset}_collision.asm`)
      .toString()
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('tilecoll'))
      .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));
    collisionCache.set(tileset, rows);
  }
  return rows;
}

/** Engine ledge value -> hop directions; the same names appear in the original HOP_* tokens. */
const HOPS: Record<number, string[]> = {
  4: ['DOWN'], 5: ['UP'], 6: ['LEFT'], 7: ['RIGHT'], 8: ['DOWN', 'LEFT'], 9: ['DOWN', 'RIGHT'],
};
const STEP: Record<string, [number, number]> = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
const hopsIn = (token: string) => (token.startsWith('HOP_') ? token.slice(4).split('_') : []);

describe('ledges match the original tileset collision, on every map', () => {
  it('knows the original blocks of every map that has a ledge', () => {
    expect(SOURCES.size).toBeGreaterThan(320);
    const unknown = maps.filter((m) => !SOURCES.has(m.id) && m.collisionGrid.some((v) => v in HOPS)).map((m) => m.id);
    expect(unknown).toEqual([]);
  });

  it('has a ledge only where the original block hops, and everywhere it does', () => {
    const invented: string[] = [];
    const lost: string[] = [];
    for (const map of maps) {
      const source = SOURCES.get(map.id);
      if (!source) continue;
      const blk = read(`scripts/pokecrystal_raw/${source.blk}`);
      const colls = originalCollision(source.tileset);
      const W = map.width;
      for (let i = 0; i < map.collisionGrid.length; i++) {
        const x = i % W;
        const y = Math.floor(i / W);
        const block = colls[blk[(y >> 1) * (W / 2) + (x >> 1)]];
        const qx = x & 1;
        const qy = y & 1;
        const value = map.collisionGrid[i];
        // The engine puts the ledge on the cell hopped over: the original HOP_* quadrant is
        // that cell or the one before it. A diagonal corner keeps its own diagonal token.
        for (const dir of HOPS[value] ?? []) {
          const [dx, dy] = STEP[dir];
          const before = block[(qy - dy) * 2 + (qx - dx)];
          const inBlock = qx - dx >= 0 && qx - dx < 2 && qy - dy >= 0 && qy - dy < 2;
          const diagonal = value >= 8 && block.some((t) => hopsIn(t).join() === HOPS[value].join());
          if (!diagonal && !hopsIn(block[qy * 2 + qx]).includes(dir) && !(inBlock && hopsIn(before).includes(dir))) {
            invented.push(`${map.id} ${x},${y} = ${value}`);
          }
        }
        for (const dir of hopsIn(block[qy * 2 + qx])) {
          const [dx, dy] = STEP[dir];
          const next = qx + dx >= 0 && qx + dx < 2 && qy + dy >= 0 && qy + dy < 2 ? map.collisionGrid[i + dy * W + dx] : 0;
          if (!HOPS[value]?.includes(dir) && !HOPS[next]?.includes(dir)) lost.push(`${map.id} ${x},${y} ${dir}`);
        }
      }
    }
    expect(invented).toEqual([]);
    expect(lost).toEqual([]);
  });
});

// Kanto block $05 is bridge and pier planking (LADDER x4, walkable). Its 8x8 tiles $4b-$4d are
// cliff rims in the Johto tilesets, which once turned every one of these cells into a ledge.
const BRIDGES: Record<string, number> = {
  cerulean_city: 8, route_24: 36, route_25: 28, celadon_city: 4,
  route_12: 192, route_13: 40, route_20: 16, route_21: 16,
};

describe('the arrow keys walk over every Kanto bridge cell without hopping', () => {
  const globals = globalThis as unknown as Record<string, unknown>;
  const previousWindow = globals.window;
  afterEach(() => {
    globals.window = previousWindow;
  });

  function keyboard() {
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    globals.window = {
      addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
    };
    const controller = new OverworldTouchAndKeyController({
      rootElement: { querySelector: () => null } as unknown as HTMLElement,
      isDialogueOpen: () => false,
      isVisible: () => true,
    });
    controller.initDOM();
    const key = (type: 'keydown' | 'keyup', code: string) =>
      listeners[type].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: () => {} }));
    return { controller, key };
  }

  const CODES: Record<string, string> = { UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' };

  it('lists all of them', () => {
    const found: Record<string, number> = {};
    for (const [id, source] of SOURCES) {
      if (source.tileset !== 'kanto') continue;
      const blk = read(`scripts/pokecrystal_raw/${source.blk}`);
      const count = blk.filter((b) => b === 0x05).length * 4;
      if (count) found[id] = count;
    }
    expect(found).toEqual(BRIDGES);
  });

  it.each(Object.entries(BRIDGES))('%s: %i cells, one plain step from every walkable side', (id, cells) => {
    const map = maps.find((m) => m.id === id)!;
    const source = SOURCES.get(id)!;
    const blk = read(`scripts/pokecrystal_raw/${source.blk}`);
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(id);
    const { controller, key } = keyboard();
    const land = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < map.width && y < map.height && [0, 2].includes(map.collisionGrid[y * map.width + x]);

    const stuck: string[] = [];
    const unreached: string[] = [];
    let checked = 0;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (blk[(y >> 1) * (map.width / 2) + (x >> 1)] !== 0x05) continue;
        checked++;
        let entered = 0;
        for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT'] as Direction[]) {
          const [dx, dy] = STEP[dir];
          if (!land(x - dx, y - dy)) continue;
          entered++;
          const player: GridEntity = {
            id: 'player', x: x - dx, y: y - dy, targetX: x - dx, targetY: y - dy, renderX: x - dx, renderY: y - dy,
            direction: dir, isMoving: false, isJumping: false, progress: 0, isPlayer: true,
          };
          let jumped = false;
          key('keydown', CODES[dir]);
          for (let tick = 0; tick < 40; tick++) {
            GridPhysics.updateEntity(player, 0.05, controller.getHeldDirection(), mapManager.isWalkable, mapManager.getTileType);
            jumped ||= player.isJumping;
            // Let go once the step has started, or the held key chains into another.
            if (player.isMoving) key('keyup', CODES[dir]);
            else if (player.x !== x - dx || player.y !== y - dy) break;
          }
          key('keyup', CODES[dir]);
          if (jumped || player.x !== x || player.y !== y) stuck.push(`${x},${y} ${dir} ended ${player.x},${player.y}`);
        }
        if (!entered) unreached.push(`${x},${y}`);
      }
    }
    expect(checked).toBe(cells);
    expect(stuck).toEqual([]);
    expect(unreached).toEqual([]);
  });
});
