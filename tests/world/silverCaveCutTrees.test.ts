import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, Direction } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const loadMap = (): MapData => JSON.parse(read('public/assets/data/maps/silver_cave_outside.json'));

/** Every cell whose original collision is CUT_TREE, from the original block and collision data. */
function originalCutTrees(): Array<{ x: number; y: number }> {
  const colls = read('scripts/pokecrystal_raw/data__tilesets__kanto_collision.asm')
    .split('\n')
    .filter((l) => l.trim().startsWith('tilecoll'))
    .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));
  const blk = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/maps__SilverCaveOutside.blk'));
  const map = loadMap();
  const trees: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const token = colls[blk[(y >> 1) * (map.width / 2) + (x >> 1)]][(y & 1) * 2 + (x & 1)];
      if (token === 'CUT_TREE') trees.push({ x, y });
    }
  }
  return trees;
}

const SIDES: Array<[number, number, Direction, string]> = [
  [0, -1, 'UP', 'ArrowUp'],
  [0, 1, 'DOWN', 'ArrowDown'],
  [-1, 0, 'LEFT', 'ArrowLeft'],
  [1, 0, 'RIGHT', 'ArrowRight'],
];

/** Shortest walk (plain steps, no hops) from the warps, the Route 28 edge or `from`. */
function walk(map: MapData, from: number[]): Map<number, number> {
  const { width: W, height: H, collisionGrid: g } = map;
  const parent = new Map<number, number>(from.map((c) => [c, -1]));
  for (const cell of parent.keys()) {
    for (const [dx, dy] of SIDES) {
      const x = (cell % W) + dx;
      const y = Math.floor(cell / W) + dy;
      const next = y * W + x;
      if (x >= 0 && y >= 0 && x < W && y < H && (g[next] === 0 || g[next] === 2) && !parent.has(next)) parent.set(next, cell);
    }
  }
  return parent;
}

const entrances = (map: MapData) => [
  ...map.warps.map((w) => w.y * map.width + w.x),
  ...Array.from({ length: map.height }, (_, y) => y * map.width + map.width - 1)
    .filter((c) => c >= 18 * map.width && map.collisionGrid[c] === 0),
];

const TREES = originalCutTrees();

describe('Silver Cave outside Cut trees', () => {
  let keyListeners: Function[];
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];

  beforeEach(() => {
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
  });

  it('has a solid Cut tree exactly where the original has one', () => {
    const map = loadMap();
    expect(TREES).toHaveLength(2);
    const drawn = map.tileMap!.flatMap((t, i) => (t === 'kt_2d_2e_3d_3e' ? [{ x: i % map.width, y: Math.floor(i / map.width) }] : []));
    expect(drawn).toEqual(TREES);
    for (const t of TREES) expect(map.collisionGrid[t.y * map.width + t.x]).toBe(1);
  });

  function setup(tree: { x: number; y: number }, hasCut: boolean) {
    const map = loadMap();
    const W = map.width;
    const treeCell = tree.y * W + tree.x;
    const before = walk(map, entrances(map));
    const side = SIDES.find(([dx, dy]) => before.has((tree.y - dy) * W + tree.x - dx))!;
    const [dx, dy, direction, key] = side;
    const player: GridEntity = {
      id: 'player', x: tree.x - dx, y: tree.y - dy, targetX: tree.x - dx, targetY: tree.y - dy,
      renderX: tree.x - dx, renderY: tree.y - dy, progress: 0, isMoving: false, direction, isPlayer: true,
    } as GridEntity;
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);
    const shown: string[] = [];
    const renderMap = vi.fn();
    const hud: OverworldHUD = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedCycle: () => {},
      onInteract: () => {
        const d = GridPhysics.getDirectionDelta(player.direction);
        FieldObstacleDispatcher.handleFieldAndBgInteraction(
          {
            playerName: 'GOLD',
            player,
            playerParty: hasCut ? [{ nickname: 'BAYLEEF', speciesId: 'bayleef', types: ['Grass'], moves: [{ moveId: 'cut' }], isEgg: false }] : [],
            inventory: { balls: {}, items: {}, keyItems: [], tms: hasCut ? ['HM01'] : [], badges: hasCut ? ['hive'] : [], berries: {} },
            storyFlags: new Set<string>(),
            mapManager,
            overworldItemManager: new OverworldItemManager(),
            openDialogue: (pages: string[], speaker?: string, onClose?: () => void) => {
              shown.push(...pages);
              hud.openDialogue(pages, speaker, onClose);
            },
            showToast: vi.fn(),
            playCutSlashEffect: vi.fn(),
            renderMap,
            syncMapOverworldItems: vi.fn(),
            saveCurrentGame: vi.fn(),
            isItemfinderActive: () => false,
          } as any,
          map,
          player.x + d.dx,
          player.y + d.dy
        );
      },
    } as any);
    hud.setTextSpeed('INSTANT');
    hud.show();

    const fire = (listeners: Function[], code: string) => {
      for (const l of [...listeners]) l({ code, key: code === 'KeyZ' ? 'z' : code, repeat: false, preventDefault: () => {}, stopPropagation: () => {} });
    };
    const keyUp = () => (window.addEventListener as Mock).mock.calls.filter((c) => c[0] === 'keyup').map((c) => c[1] as Function);
    const pressA = () => {
      fire(keyListeners, 'KeyZ');
      for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) fire(keyListeners, 'KeyZ');
      expect(hud.isDialogueOpen()).toBe(false);
    };
    /** Holds an arrow key for one tile and lets the step finish. */
    const step = (code: string) => {
      const update = (dt: number, dir: Direction | null) =>
        GridPhysics.updateEntity(player, dt, dir, (x, y) => mapManager.isWalkable(x, y), (x, y) => map.collisionGrid[y * W + x] ?? 1);
      fire(keyListeners, code);
      update(0.05, hud.getHeldDirection());
      fire(keyUp(), code);
      update(0.25, null);
    };
    return { map, W, treeCell, before, player, key, pressA, step, shown, renderMap };
  }

  it.each(TREES)('($x,$y): without HM01 the tree stays and blocks the way', (tree) => {
    const s = setup(tree, false);
    s.pressA();
    expect(s.shown.join(' ')).toContain('HM01 CUT');
    expect(s.map.collisionGrid[s.treeCell]).toBe(1);
    const start = [s.player.x, s.player.y];
    s.step(s.key);
    expect([s.player.x, s.player.y]).toEqual(start);
  });

  it.each(TREES)('($x,$y): the A key cuts it and the player walks into the area behind it', (tree) => {
    const s = setup(tree, true);
    s.pressA();
    expect(s.shown.join(' ')).toContain('BAYLEEF hacked away with CUT!');
    expect(s.map.collisionGrid[s.treeCell]).toBe(0);
    expect(s.map.tileMap![s.treeCell]).toMatch(/^kt_/);
    expect(s.map.tileMap![s.treeCell]).not.toBe('kt_2d_2e_3d_3e');
    expect(s.renderMap).toHaveBeenCalledWith(s.map);

    const here = s.player.y * s.W + s.player.x;
    const after = walk(s.map, [here]);
    const pocket = [...after.keys()].filter((c) => !s.before.has(c));
    expect(pocket.length).toBeGreaterThan(5);

    // Walk, key by key, to the farthest newly opened cell.
    const goal = pocket[pocket.length - 1];
    const route: number[] = [];
    for (let c = goal; c !== here; c = after.get(c)!) route.unshift(c);
    for (const next of route) {
      const dx = (next % s.W) - s.player.x;
      const dy = Math.floor(next / s.W) - s.player.y;
      s.step(SIDES.find((side) => side[0] === dx && side[1] === dy)![3]);
      expect(s.player.y * s.W + s.player.x).toBe(next);
    }
    expect(route).toContain(s.treeCell);
  });
});
