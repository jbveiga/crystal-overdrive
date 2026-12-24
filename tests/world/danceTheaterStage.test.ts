import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { Direction } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { STAIR_LEDGES } from '../../src/world/map/stairLedges';
import { createNpcsByMap } from '../../src/world/npcData';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p));
const loadMap = (id: string): MapData => JSON.parse(read(`public/assets/data/maps/${id}.json`).toString());

const STEP: Record<Direction, [number, number]> = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
const DIRS = Object.keys(STEP) as Direction[];
const CODES: Record<Direction, string> = { UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' };

describe('hop tiles with floor behind them', () => {
  it('are exactly the listed stair cells, on every map', () => {
    const found: Record<string, [number, number][]> = {};
    for (const script of ['generate-authentic-tiles.cjs', 'build-tin-tower-maps.cjs']) {
      const src = read(`scripts/${script}`).toString();
      for (const m of src.matchAll(/\bid:\s*'(\w+)',(?:(?!\bid:)[\s\S])*?blkFile:\s*'([^']+)'/g)) {
        const id = m[1];
        const tileset = /tileset:\s*'(\w+)'/.exec(m[0])?.[1] ?? 'tower';
        const map = loadMap(id);
        const blk = read(`scripts/pokecrystal_raw/${m[2]}`);
        const colls = read(`scripts/pokecrystal_raw/data__tilesets__${tileset}_collision.asm`)
          .toString()
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.startsWith('tilecoll'))
          .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));
        const at = (x: number, y: number) =>
          colls[blk[(y >> 1) * (map.width / 2) + (x >> 1)]]?.[(y & 1) * 2 + (x & 1)];
        for (let y = 0; y < map.height; y++) {
          for (let x = 0; x < map.width; x++) {
            const token = at(x, y);
            if (!token?.startsWith('HOP_')) continue;
            const floorBehind = (token.slice(4).split('_') as Direction[]).some((d) => {
              const [nx, ny] = [x + STEP[d][0], y + STEP[d][1]];
              return nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && at(nx, ny) !== 'WALL';
            });
            if (floorBehind) (found[id] ??= []).push([x, y]);
          }
        }
      }
    }
    expect(found).toEqual(STAIR_LEDGES);
  });
});

describe('Dance Theater stage, walked with the arrow keys', () => {
  const globals = globalThis as unknown as Record<string, unknown>;
  const previousWindow = globals.window;
  afterEach(() => {
    globals.window = previousWindow;
  });

  function theater() {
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

    const mapManager = new MapManager();
    mapManager.registerMap(loadMap('dance_theater'));
    mapManager.setCurrentMap('dance_theater');
    const npcs = createNpcsByMap().dance_theater;
    const player: GridEntity = {
      id: 'player', x: 0, y: 0, targetX: 0, targetY: 0, renderX: 0, renderY: 0,
      direction: 'DOWN', isMoving: false, isJumping: false, progress: 0, isPlayer: true,
    };
    const place = (x: number, y: number) =>
      Object.assign(player, { x, y, targetX: x, targetY: y, renderX: x, renderY: y, isMoving: false });

    /** Presses one arrow key and reports where the player ends and whether they hopped. */
    const press = (dir: Direction) => {
      player.direction = dir;
      const [fromX, fromY] = [player.x, player.y];
      let jumped = false;
      key('keydown', CODES[dir]);
      for (let tick = 0; tick < 40; tick++) {
        GridPhysics.updateEntity(
          player, 0.05, controller.getHeldDirection(), mapManager.isWalkable, mapManager.getTileType, undefined, npcs
        );
        jumped ||= !!player.isJumping;
        if (player.isMoving) key('keyup', CODES[dir]);
        else if (player.x !== fromX || player.y !== fromY) break;
      }
      key('keyup', CODES[dir]);
      return `${player.x},${player.y}${jumped ? ' hop' : ''}`;
    };
    return { player, place, press, npcs };
  }

  it.each([1, 10])('walks up and down the side stairs in column %i', (x) => {
    const { place, press } = theater();
    place(x, 4);
    expect([press('UP'), press('UP'), press('DOWN'), press('DOWN')]).toEqual([
      `${x},3`, `${x},2`, `${x},3`, `${x},4`,
    ]);
  });

  // Columns 0, 6 and 11 are left out: a Kimono Girl stands on the take-off cell.
  it.each([2, 3, 4, 5, 7, 8, 9])('hops down off the stage in column %i, one way', (x) => {
    const { place, press } = theater();
    place(x, 2);
    expect(press('DOWN')).toBe(`${x},5 hop`);
    expect(press('UP')).toBe(`${x},5`);
  });

  it.each([
    ['kimono_naoko', 1, 2],
    ['kimono_sayo', 2, 2],
    ['kimono_zuki', 5, 2],
    ['kimono_kuni', 9, 2],
    ['kimono_miki', 10, 2],
    ['surf_gentleman', 7, 9],
  ])('walks from the door to %s', (npcId, goalX, goalY) => {
    const { player, place, press, npcs } = theater();
    // Breadth-first over real key presses; the winning key sequence is then replayed from the door.
    const seen = new Set(['5,12']);
    const queue: { x: number; y: number; keys: Direction[] }[] = [{ x: 5, y: 12, keys: [] }];
    let route: Direction[] | undefined;
    while (queue.length && !route) {
      const cell = queue.shift()!;
      for (const dir of DIRS) {
        place(cell.x, cell.y);
        press(dir);
        const at = `${player.x},${player.y}`;
        if (seen.has(at) || player.y > 12) continue;
        seen.add(at);
        queue.push({ x: player.x, y: player.y, keys: [...cell.keys, dir] });
        if (player.x === goalX && player.y === goalY) route = [...cell.keys, dir];
      }
    }
    expect(route).toBeDefined();
    place(5, 12);
    route!.forEach(press);
    expect([player.x, player.y]).toEqual([goalX, goalY]);
    const npc = npcs.find((n) => n.id === npcId)!;
    expect(Math.abs(npc.x - goalX) + Math.abs(npc.y - goalY)).toBe(1);
  });
});
