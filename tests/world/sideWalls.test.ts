import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { Direction } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { SaveManager } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { createNpcsByMap } from '../../src/world/npcData';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { NpcInteractionContext } from '../../src/types/worldContext';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p));
// The bundle the game loads.
const maps: MapData[] = JSON.parse(read('public/assets/data/world_maps.json').toString());
const byId = new Map(maps.map((m) => [m.id, m]));

/** Map id -> original tileset and block file, as the map generators declare them. */
const SOURCES = new Map<string, { tileset: string; blk: string }>();
for (const script of ['generate-authentic-tiles.cjs', 'build-tin-tower-maps.cjs']) {
  const src = read(`scripts/${script}`).toString();
  for (const m of src.matchAll(/\bid:\s*'(\w+)',(?:(?!\bid:)[\s\S])*?blkFile:\s*'([^']+)'/g)) {
    SOURCES.set(m[1], { tileset: /tileset:\s*'(\w+)'/.exec(m[0])?.[1] ?? 'tower', blk: m[2] });
  }
}

/** Blocked edges per original collision name (engine mask: 1 up, 2 down, 4 left, 8 right). */
const EDGES: Record<string, number> = { UP_WALL: 1, DOWN_WALL: 2, LEFT_WALL: 4, RIGHT_WALL: 8 };

function originalWalls(map: MapData): Record<string, number> {
  const source = SOURCES.get(map.id);
  const walls: Record<string, number> = {};
  if (!source) return walls;
  const colls = read(`scripts/pokecrystal_raw/data__tilesets__${source.tileset}_collision.asm`)
    .toString()
    .split('\n')
    .filter((l) => l.trim().startsWith('tilecoll'))
    .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));
  const blk = read(`scripts/pokecrystal_raw/${source.blk}`);
  const W = map.width;
  for (let i = 0; i < map.collisionGrid.length; i++) {
    const x = i % W;
    const y = Math.floor(i / W);
    const token = colls[blk[(y >> 1) * (W / 2) + (x >> 1)]][(y & 1) * 2 + (x & 1)];
    if (token.endsWith('_WALL')) walls[i] = EDGES[token] ?? -1;
  }
  return walls;
}

/** [direction, key, dx, dy, edge of the cell that faces that way, edge facing back] */
const STEPS: [Direction, string, number, number, number, number][] = [
  ['UP', 'ArrowUp', 0, -1, 1, 2],
  ['DOWN', 'ArrowDown', 0, 1, 2, 1],
  ['LEFT', 'ArrowLeft', -1, 0, 4, 8],
  ['RIGHT', 'ArrowRight', 1, 0, 8, 4],
];

const globals = globalThis as unknown as Record<string, unknown>;
const previousWindow = globals.window;
const listeners: Record<string, ((e: unknown) => void)[]> = {};
let controller: OverworldTouchAndKeyController;

beforeAll(() => {
  globals.window = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
  };
  controller = new OverworldTouchAndKeyController({
    rootElement: { querySelector: () => null } as unknown as HTMLElement,
    isDialogueOpen: () => false,
    isVisible: () => true,
  });
  controller.initDOM();
});
afterAll(() => {
  globals.window = previousWindow;
});

const key = (type: 'keydown' | 'keyup', code: string) =>
  listeners[type].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: () => {} }));
afterEach(() => STEPS.forEach((s) => key('keyup', s[1])));

/** Holds an arrow key from (x, y) until the player stops or has arrived `steps` cells away. */
function press(manager: MapManager, x: number, y: number, step: (typeof STEPS)[number], steps = 1) {
  const player: GridEntity = {
    id: 'player', x, y, targetX: x, targetY: y, renderX: x, renderY: y,
    direction: step[0], isMoving: false, isJumping: false, progress: 0, isPlayer: true,
  };
  key('keydown', step[1]);
  for (let arrived = 0; arrived < steps; arrived++) {
    // The first call starts a step; a tick of one traversal time completes it and chains.
    if (!player.isMoving) {
      GridPhysics.updateEntity(player, 0.001, controller.getHeldDirection(), manager.isWalkable, manager.getTileType);
      if (!player.isMoving) break;
    }
    if (arrived === steps - 1) key('keyup', step[1]);
    GridPhysics.updateEntity(player, GridPhysics.BASE_TRAVERSAL_TIME, controller.getHeldDirection(), manager.isWalkable, manager.getTileType);
  }
  key('keyup', step[1]);
  return `${player.x},${player.y}`;
}

function open(map: MapData): MapManager {
  const manager = new MapManager();
  manager.registerMap(map);
  for (const link of Object.values(map.connections ?? {})) manager.registerMap(byId.get(link!.mapId)!);
  manager.setCurrentMap(map.id);
  manager.setSurfEnabled(true);
  return manager;
}

const walled = maps.filter((m) => m.sideWalls);

describe('one-sided walls match the original collision, on every map', () => {
  it('has a wall on exactly the cells and edges the original blocks have', () => {
    expect(SOURCES.size).toBeGreaterThan(320);
    const wrong = maps.flatMap((map) => {
      const expected = JSON.stringify(originalWalls(map));
      return JSON.stringify(map.sideWalls ?? {}) === expected ? [] : [map.id];
    });
    expect(wrong).toEqual([]);
    expect(walled).toHaveLength(81);
    const masks: Record<number, number> = {};
    for (const map of walled) for (const m of Object.values(map.sideWalls!)) masks[m] = (masks[m] ?? 0) + 1;
    expect(masks).toEqual({ 1: 2343, 4: 7, 8: 5 });
  });

  it('keeps every wall cell walkable floor', () => {
    const solid = walled.flatMap((map) =>
      Object.keys(map.sideWalls!).filter((i) => map.collisionGrid[+i] !== 0).map((i) => `${map.id} ${i}`)
    );
    expect(solid).toEqual([]);
  });
});

describe('the arrow keys stop at a wall from both sides and nowhere else', () => {
  it.each(walled.map((m) => [m.id, m] as const))('%s', (_id, map) => {
    const manager = open(map);
    const { width: W, height: H, collisionGrid: g } = map;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
    const floor = (x: number, y: number) => inside(x, y) && g[y * W + x] === 0;
    const mask = (x: number, y: number) => (inside(x, y) ? map.sideWalls![y * W + x] ?? 0 : 0);
    const wrong: string[] = [];
    for (const i of Object.keys(map.sideWalls!).map(Number)) {
      const x = i % W;
      const y = Math.floor(i / W);
      for (const step of STEPS) {
        const [dir, , dx, dy, edge, back] = step;
        const nx = x + dx;
        const ny = y + dy;
        if (!floor(nx, ny)) continue;
        const reverse = STEPS.find((s) => s[2] === -dx && s[3] === -dy)!;
        const blocked = !!(mask(x, y) & edge) || !!(mask(nx, ny) & back);
        const out = press(manager, x, y, step);
        const into = press(manager, nx, ny, reverse);
        if (out !== (blocked ? `${x},${y}` : `${nx},${ny}`)) wrong.push(`${x},${y} ${dir} -> ${out}`);
        if (into !== (blocked ? `${nx},${ny}` : `${x},${y}`)) wrong.push(`${nx},${ny} into ${x},${y} -> ${into}`);
        // Holding the key from one cell further back: the glide stops at the wall.
        const fx = x - dx;
        const fy = y - dy;
        if (blocked && floor(fx, fy) && !(mask(fx, fy) & edge) && !(mask(x, y) & back)) {
          const glide = press(manager, fx, fy, step, 2);
          if (glide !== `${x},${y}`) wrong.push(`glide ${fx},${fy} ${dir} -> ${glide}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('stops at a wall on the far side of a north connection', () => {
    const tried: string[] = [];
    for (const map of walled) {
      const link = map.connections?.NORTH;
      if (!link) continue;
      const north = byId.get(link.mapId)!;
      for (let x = 0; x < map.width; x++) {
        const nx = x - (link.offset ?? 0);
        if (!(map.sideWalls![x] & 1) || nx < 0 || nx >= north.width) continue;
        if (![0, 3].includes(north.collisionGrid[(north.height - 1) * north.width + nx])) continue;
        const manager = open(north);
        manager.registerMap(map);
        expect(press(manager, nx, north.height - 1, STEPS[1]), `${map.id} ${x},0`).toBe(`${nx},${north.height - 1}`);
        tried.push(`${map.id} ${x}`);
      }
    }
    expect(tried.length).toBeGreaterThan(0);
  });
});

describe('a save standing on a wall cell the player can reach loads where it was', () => {
  const spawn = (x: number, y: number) => ({ x, y, targetX: x, targetY: y, renderX: x, renderY: y });
  // Rebuilt maps and their reachable wall cells (route_23's walls are all in the closed-off south).
  const rebuilt: [string, number][] = [
    ['silver_cave_outside', 34], ['route_23', 0], ['dark_cave_violet_entrance', 32], ['dark_cave_blackthorn_entrance', 20],
  ];

  it.each(rebuilt)('%s: a stored save on each wall cell, through SaveManager', async (id, expected) => {
    const map = byId.get(id)!;
    const cells = Object.keys(map.sideWalls!).map(Number);
    const save = SaveManager.createFreshSaveData('GOLD', 'BOY');
    Object.assign(save.player, { mapId: id, x: cells[0] % map.width, y: Math.floor(cells[0] / map.width) });
    const saves = new SaveManager();
    await saves.saveGame(save);
    const loaded = (await saves.loadGame())!;
    expect([loaded.player.x, loaded.player.y]).toEqual([save.player.x, save.player.y]);
    const manager = new MapManager();
    manager.registerMap(map);
    // Every cell the arrow keys reach from the map's warps and connected edges.
    const walker = open(map);
    const links = map.connections ?? {};
    const seen = new Set(map.warps.map((w) => `${w.x},${w.y}`));
    map.collisionGrid.forEach((v, i) => {
      const x = i % map.width;
      const y = Math.floor(i / map.width);
      const edge = (links.WEST && x === 0) || (links.EAST && x === map.width - 1) ||
        (links.NORTH && y === 0) || (links.SOUTH && y === map.height - 1);
      if (v === 0 && edge) seen.add(`${x},${y}`);
    });
    for (const cell of seen) {
      const [x, y] = cell.split(',').map(Number);
      for (const step of STEPS) {
        const [nx, ny] = press(walker, x, y, step).split(',').map(Number);
        if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height) seen.add(`${nx},${ny}`);
      }
    }
    const reachable = cells.filter((c) => seen.has(`${c % map.width},${Math.floor(c / map.width)}`));
    expect(reachable.length).toBe(expected);
    const moved = reachable.filter((cell) => {
      const x = cell % map.width;
      const y = Math.floor(cell / map.width);
      const result = SaveStateReconciler.resolveBootInitialMap(manager, spawn(x, y), id, x, y, []);
      return result.initialPlayerX !== x || result.initialPlayerY !== y;
    });
    expect(moved).toEqual([]);
  });
});

describe('no trainer sees the player across a wall', () => {
  it('for every trainer on a walled map, in all four directions', () => {
    const npcs = createNpcsByMap();
    const seen: string[] = [];
    let walledSight = 0;
    for (const map of walled) {
      const manager = open(map);
      for (const npc of npcs[map.id] ?? []) {
        if (!npc.trainerId || !npc.visionRange) continue;
        for (const [direction, , dx, dy] of STEPS) {
          for (let d = 1; d <= npc.visionRange; d++) {
            if (!GridPhysics.isStepWalled(npc.x + dx * (d - 1), npc.y + dy * (d - 1), dx, dy, manager.getTileType)) continue;
            const player = { ...npc, id: 'player', x: npc.x + dx * d, y: npc.y + dy * d };
            const looker = { ...npc, direction };
            if (GridPhysics.checkTrainerLineOfSight(player, [looker], new Set(), manager.getTileType)) {
              seen.push(`${map.id} ${npc.id} ${direction} ${d}`);
            }
            walledSight++;
          }
        }
      }
    }
    expect(walledSight).toBeGreaterThan(0);
    expect(seen).toEqual([]);
  });
});

describe('STRENGTH cannot push a boulder across a wall', () => {
  const npcsByMap = createNpcsByMap();

  // The only walled map whose boulders move: the Ice Path and Mount Mortar ones drop without moving.
  it('victory_road: every walled edge', () => {
    const map = byId.get('victory_road')!;
    const router = createDefaultNpcInteractionRouter();
    const manager = open(map);
    const boulder = npcsByMap[map.id].find((n) => n.action === 'STRENGTH_BOULDER')!;
    let checked = 0;
    for (const i of Object.keys(map.sideWalls!).map(Number)) {
      const x = i % map.width;
      const y = Math.floor(i / map.width);
      for (const [direction, , dx, dy, edge] of STEPS) {
        if (!(map.sideWalls![i] & edge) || map.collisionGrid[(y + dy) * map.width + x + dx] !== 0) continue;
        Object.assign(boulder, { x, y });
        const said: string[] = [];
        router.dispatch(boulder, map, {
          playerName: 'GOLD',
          playerParty: [PokemonFactory.create('machoke', 30, ['strength'])],
          inventory: { badges: ['plain'], tms: ['HM04'] },
          player: { x: x - dx, y: y - dy, direction },
          storyFlags: new Set<string>(),
          mapManager: manager,
          npcsByMap: { [map.id]: [boulder] },
          getOppositeDirection: () => 'DOWN',
          openDialogue: (pages: string[]) => said.push(...pages),
          showToast: () => {},
          saveCurrentGame: () => {},
        } as unknown as NpcInteractionContext);
        expect(said.join(' '), `${x},${y} ${direction}`).toContain("couldn't budge");
        expect([boulder.x, boulder.y]).toEqual([x, y]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
