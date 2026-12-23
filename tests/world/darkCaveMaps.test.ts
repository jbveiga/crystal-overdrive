import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { BagInventory, Direction } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { clearAllBrokenRocks } from '../../src/world/brokenRocks';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { formatBagItemName } from '../../src/ui/bag/BagItemCatalogs';
import { MockDocument, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const maps: MapData[] = JSON.parse(
  fs.readFileSync(path.join(root, 'public/assets/data/world_maps.json'), 'utf8')
);
const byId = new Map(maps.map((m) => [m.id, m]));
const cell = (id: string, x: number, y: number) => byId.get(id)!.collisionGrid[y * byId.get(id)!.width + x];

// Every warp_event of the two original scripts, and the three route doors that lead back.
const WARPS: [string, number, number, string, number, number][] = [
  ['dark_cave_violet_entrance', 3, 15, 'route_31', 34, 6],
  ['dark_cave_violet_entrance', 17, 1, 'dark_cave_blackthorn_entrance', 3, 25],
  ['dark_cave_violet_entrance', 35, 33, 'route_46', 14, 6],
  ['dark_cave_blackthorn_entrance', 23, 3, 'route_45', 2, 6],
  ['dark_cave_blackthorn_entrance', 3, 25, 'dark_cave_violet_entrance', 17, 1],
  ['route_31', 34, 5, 'dark_cave_violet_entrance', 3, 15],
  ['route_46', 14, 5, 'dark_cave_violet_entrance', 35, 33],
  ['route_45', 2, 5, 'dark_cave_blackthorn_entrance', 23, 3],
];

describe('Dark Cave is built from the original layouts', () => {
  it.each(WARPS)('%s (%i,%i) leads to %s (%i,%i), with a way off the landing cell', (from, x, y, to, tx, ty) => {
    expect(byId.get(from)!.warps).toContainEqual({ x, y, targetMapId: to, targetX: tx, targetY: ty });
    expect(cell(from, x, y)).toBe(0);
    expect(cell(to, tx, ty)).toBe(0);
    // Warp cells are floor by construction, so also require a neighbouring floor cell.
    const doors = new Set(byId.get(to)!.warps.map((w) => `${w.x},${w.y}`));
    const exits = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(
      ([dx, dy]) => cell(to, tx + dx, ty + dy) === 0 && !doors.has(`${tx + dx},${ty + dy}`)
    );
    expect(exits.length).toBeGreaterThan(0);
  });

  it.each(['dark_cave_violet_entrance', 'dark_cave_blackthorn_entrance'])(
    '%s: a save on any cell, including the old 20x18 area, loads on land',
    (id) => {
      const map = byId.get(id)!;
      const stuck: string[] = [];
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const player = { x, y, targetX: x, targetY: y, renderX: x, renderY: y };
          SaveStateReconciler.rescueFromRebuiltTerrain(map, player);
          if (![0, 2].includes(cell(id, player.x, player.y))) stuck.push(`${x},${y}`);
        }
      }
      expect(stuck).toEqual([]);
    }
  );
});

describe('Dark Cave Pharmacist gives BlackGlasses once', () => {
  let doc: MockDocument;
  beforeEach(() => {
    vi.useFakeTimers();
    doc = installMockDomGlobals().doc;
    resetDefaultContainers(doc);
  });
  afterEach(() => vi.useRealTimers());

  it('on the first talk, then only explains them', () => {
    const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onSpeedToggle: () => {} });
    const map = byId.get('dark_cave_blackthorn_entrance')!;
    const npc = createNpcsByMap()[map.id].find((n) => n.id === 'dark_cave_blackthorn_pharmacist')!;
    expect([npc.x, npc.y]).toEqual([7, 3]);
    expect(cell(map.id, npc.x, npc.y)).toBe(0);

    const bag: BagInventory = { money: 0, badges: [], items: {}, balls: {}, tms: [], keyItems: [] };
    const storyFlags = new Set<string>();
    const ctx = {
      playerName: 'GOLD',
      player: { x: 7, y: 4, direction: 'UP' },
      getOppositeDirection: () => 'DOWN',
      storyFlags,
      addOverworldItemToInventory: (id: string) =>
        OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, bag, storyFlags, {
          markGoalComplete: () => {},
        } as never),
      openDialogue: (pages: string[], speaker: string, done?: () => void) => hud.openDialogue(pages, speaker, done),
    } as unknown as NpcInteractionContext;
    const router = createDefaultNpcInteractionRouter();
    const readAll = () => {
      let text = '';
      for (let i = 0; i < 40 && hud.isDialogueOpen(); i++) {
        doc.getElementById('dialogue-box')!.click();
        text += ` ${doc.getElementById('dialogue-text')!.innerText}`;
      }
      expect(hud.isDialogueOpen()).toBe(false);
      return text;
    };

    router.dispatch(npc, map, ctx);
    expect(readAll()).toContain('received BLACKGLASSES');
    expect(bag.items).toEqual({ blackglasses: 1 });
    router.dispatch(npc, map, ctx);
    const again = readAll();
    expect(again).toContain('ups the power of dark-type moves');
    expect(again).not.toContain('received');
    expect(bag.items).toEqual({ blackglasses: 1 });
    expect(formatBagItemName('blackglasses')).toBe('BlackGlasses');
  });
});

const rawFile = (f: string) => fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', f));
const CAVES = [
  { id: 'dark_cave_violet_entrance', asm: 'DarkCaveVioletEntrance', constant: 'DARK_CAVE_VIOLET_ENTRANCE' },
  { id: 'dark_cave_blackthorn_entrance', asm: 'DarkCaveBlackthornEntrance', constant: 'DARK_CAVE_BLACKTHORN_ENTRANCE' },
];
const tileColls = rawFile('data__tilesets__cave_collision.asm')
  .toString()
  .split('\n')
  .filter((l) => l.trim().startsWith('tilecoll'))
  .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));

/** The original map script and block data of one cave. */
function original({ asm, constant }: (typeof CAVES)[number]) {
  const src = rawFile(`maps__${asm}.asm`).toString();
  const size = new RegExp(`map_const ${constant},\\s*(\\d+),\\s*(\\d+)`).exec(
    rawFile('constants__map_constants.asm').toString()
  )!;
  const width = +size[1] * 2;
  const height = +size[2] * 2;
  const blk = rawFile(`maps__${asm}.blk`);
  const tokens: string[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) tokens.push(tileColls[blk[(y >> 1) * (width / 2) + (x >> 1)]][(y & 1) * 2 + (x & 1)]);
  }
  const objects = [...src.matchAll(/object_event\s+(\d+),\s*(\d+),\s*(SPRITE_\w+),(?:[^,]+,){8}\s*(\w+),\s*(-?\w+)/g)].map(
    (m) => ({ x: +m[1], y: +m[2], sprite: m[3], label: m[4], flag: m[5] })
  );
  const balls = objects
    .filter((o) => o.sprite === 'SPRITE_POKE_BALL')
    .map((o) => {
      const item = new RegExp(`${o.label}:\\s*itemball\\s+(\\w+)`).exec(src)![1];
      return { x: o.x, y: o.y, itemId: item.toLowerCase(), eventFlag: o.flag };
    });
  const hidden = [...src.matchAll(/bg_event\s+(\d+),\s*(\d+),\s*BGEVENT_ITEM,\s*(\w+)/g)].map((m) => {
    const item = new RegExp(`${m[3]}:\\s*hiddenitem\\s+(\\w+),\\s*(\\w+)`).exec(src)!;
    return { x: +m[1], y: +m[2], itemId: item[1].toLowerCase(), eventFlag: item[2] };
  });
  const warps = [...src.matchAll(/warp_event\s+(\d+),\s*(\d+),\s*(\w+)/g)].map((m) => ({
    x: +m[1], y: +m[2], target: m[3].toLowerCase(),
  }));
  return { width, height, tokens, objects, balls, hidden, warps };
}

const DIRS: [Direction, number, number, string[]][] = [
  ['UP', 0, -1, ['HOP_UP']],
  ['DOWN', 0, 1, ['HOP_DOWN', 'HOP_DOWN_LEFT', 'HOP_DOWN_RIGHT']],
  ['LEFT', -1, 0, ['HOP_LEFT', 'HOP_DOWN_LEFT']],
  ['RIGHT', 1, 0, ['HOP_RIGHT', 'HOP_DOWN_RIGHT']],
];

function flood(start: number, step: (cell: number, dir: number) => number | null): Set<number> {
  const seen = new Set([start]);
  for (const cell of seen) {
    for (let d = 0; d < 4; d++) {
      const next = step(cell, d);
      if (next !== null) seen.add(next);
    }
  }
  return seen;
}

/** Where the original rules let the player walk: side walls block one edge, ledges are hopped from the HOP tile. */
function originalReach(cave: (typeof CAVES)[number], warp: number, smash: boolean, surf: boolean) {
  const { width, height, tokens, objects, warps } = original(cave);
  const blocked = new Set(objects.filter((o) => !(smash && o.sprite === 'SPRITE_ROCK')).map((o) => o.y * width + o.x));
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const open = (cell: number) => tokens[cell] !== 'WALL' && (tokens[cell] !== 'WATER' || surf) && !blocked.has(cell);
  return flood(warps[warp].y * width + warps[warp].x, (cell, d) => {
    const [, dx, dy, hops] = DIRS[d];
    const x = (cell % width) + dx;
    const y = Math.floor(cell / width) + dy;
    if (!inside(x, y)) return null;
    const next = y * width + x;
    const sideWall = (tokens[cell] === 'UP_WALL' && dy < 0) || (tokens[next] === 'UP_WALL' && dy > 0);
    if (!sideWall && open(next)) return next;
    const far = (y + dy) * width + x + dx;
    return hops.includes(tokens[cell]) && inside(x + dx, y + dy) && open(far) ? far : null;
  });
}

const ARROWS: Record<Direction, string> = { UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' };

/** The cave's people and rocks after using Rock Smash (answering YES) on every rock. */
function obstaclesFor(map: MapData, smash: boolean) {
  clearAllBrokenRocks();
  const npcs = createNpcsByMap()[map.id];
  if (smash) {
    const router = createDefaultNpcInteractionRouter();
    const ctx = {
      playerParty: [PokemonFactory.create('geodude', 15, ['rocksmash'])],
      player: { x: 0, y: 0, direction: 'UP' },
      getOppositeDirection: () => 'DOWN',
      storyFlags: new Set<string>(),
      openChoiceDialogue: (_pages: string[], _speaker: string, answer: (c: string) => void) => answer('YES'),
      openDialogue: () => {},
    } as unknown as NpcInteractionContext;
    npcs.filter((n) => n.action === 'SMASHABLE_ROCK').forEach((rock) => router.dispatch(rock, map, ctx));
  }
  const active = npcs.filter((n) => isNpcActiveForStoryFlags(n.id));
  clearAllBrokenRocks();
  return active;
}

/** Where the arrow keys and the game's own movement engine take the player, one step at a time. */
function engineReach(cave: (typeof CAVES)[number], warp: number, smash: boolean, surf: boolean) {
  const map = byId.get(cave.id)!;
  const manager = new MapManager();
  manager.registerMap(map);
  manager.setCurrentMap(cave.id);
  manager.setSurfEnabled(surf);
  const items = new OverworldItemManager();
  const flags = new Set<string>();
  const npcs = obstaclesFor(map, smash);
  const walkable = (x: number, y: number) =>
    OverworldTickerCoordinator.isTileWalkableForPlayer(x, y, manager, items, flags);
  const { warps } = original(cave);

  const globals = globalThis as unknown as Record<string, unknown>;
  const previousWindow = globals.window;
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
  globals.window = previousWindow;
  const key = (type: 'keydown' | 'keyup', code: string) =>
    listeners[type].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: () => {} }));

  return flood(warps[warp].y * map.width + warps[warp].x, (cell, d) => {
    const x = cell % map.width;
    const y = Math.floor(cell / map.width);
    const player: GridEntity = {
      id: 'player', x, y, targetX: x, targetY: y, renderX: x, renderY: y,
      direction: DIRS[d][0], isMoving: false, isJumping: false, progress: 0, isPlayer: true,
    };
    key('keydown', ARROWS[DIRS[d][0]]);
    GridPhysics.updateEntity(player, 0.001, controller.getHeldDirection(), walkable, manager.getTileType, undefined, npcs);
    key('keyup', ARROWS[DIRS[d][0]]);
    if (player.isMoving) {
      GridPhysics.updateEntity(player, 10, controller.getHeldDirection(), walkable, manager.getTileType, undefined, npcs);
    }
    const next = player.y * map.width + player.x;
    return next === cell ? null : next;
  });
}

const beside = (seen: Set<number>, width: number, x: number, y: number) =>
  ([[0, 1, 'UP'], [0, -1, 'DOWN'], [-1, 0, 'RIGHT'], [1, 0, 'LEFT']] as const)
    .map(([dx, dy, direction]) => ({ x: x + dx, y: y + dy, direction }))
    .find((s) => seen.has(s.y * width + s.x));

describe('Dark Cave holds exactly what the original scripts list', () => {
  it.each(CAVES)('$id: size, tiles, warps, people, rocks, items and hidden items', (cave) => {
    const o = original(cave);
    const map = byId.get(cave.id)!;
    expect([map.width, map.height]).toEqual([o.width, o.height]);
    expect(map.connections ?? {}).toEqual({});
    expect(rawFile('data__maps__attributes.asm').toString()).not.toMatch(
      new RegExp(`map_attributes ${cave.asm},[^\\n]*\\n\\s*connection`)
    );

    const warpCells = new Set(o.warps.map((w) => w.y * o.width + w.x));
    const wrong = o.tokens.flatMap((token, i) => {
      const value = map.collisionGrid[i];
      // UP_WALL blocks one edge only in the original; how it is drawn here is left open (OPEN_ITEMS.md).
      const ok = warpCells.has(i) ? value === 0
        : token === 'UP_WALL' ? true
        : token === 'WALL' ? ![0, 2, 3].includes(value)
        : token === 'WATER' ? value === 3
        : value === 0;
      return ok ? [] : [`${i % o.width},${Math.floor(i / o.width)} ${token}=${value}`];
    });
    expect(wrong).toEqual([]);

    expect(map.warps.map((w) => ({ x: w.x, y: w.y, target: w.targetMapId }))).toEqual(o.warps);
    const people = o.objects.filter((ob) => ob.sprite !== 'SPRITE_POKE_BALL');
    expect(
      createNpcsByMap()[cave.id].map((n) => [n.x, n.y, n.action === 'SMASHABLE_ROCK' ? 'SPRITE_ROCK' : 'SPRITE_PHARMACIST'])
    ).toEqual(people.map((p) => [p.x, p.y, p.sprite]));
    const data = new OverworldItemManager().getDataset().byMap[cave.id];
    const pick = (i: { x: number; y: number; itemId?: string; eventFlag: string }) => ({
      x: i.x, y: i.y, itemId: i.itemId, eventFlag: i.eventFlag,
    });
    expect(data.itemBalls.map(pick)).toEqual(o.balls);
    expect(data.hiddenItems.map(pick)).toEqual(o.hidden);
  });
});

// Warps (by .asm order) reachable from each warp, per HM use.
const ACCESS: Record<string, Record<string, string[]>> = {
  dark_cave_violet_entrance: {
    'on foot': ['0', '1', '2'],
    'Rock Smash': ['02', '1', '02'],
    Surf: ['01', '01', '2'],
    'Rock Smash and Surf': ['012', '012', '012'],
  },
  dark_cave_blackthorn_entrance: {
    'on foot': ['0', '1'],
    'Rock Smash': ['0', '1'],
    Surf: ['01', '1'],
    'Rock Smash and Surf': ['01', '1'],
  },
};

describe('Dark Cave is walked through as in the original', () => {
  const cases = CAVES.flatMap((cave) => Object.keys(ACCESS[cave.id]).map((hms) => ({ ...cave, hms })));

  it.each(cases)('$id, $hms: same doors and items within reach', (cave) => {
    const { width, warps, balls, hidden } = original(cave);
    const smash = cave.hms.includes('Smash');
    const surf = cave.hms.includes('Surf');
    warps.forEach((_, from) => {
      const summary = (seen: Set<number>) => ({
        doors: warps.map((w, i) => (seen.has(w.y * width + w.x) ? i : '')).join(''),
        items: [...balls, ...hidden].filter((i) => beside(seen, width, i.x, i.y)).map((i) => i.itemId),
      });
      const ours = summary(engineReach(cave, from, smash, surf));
      expect(ours, `from warp ${from}`).toEqual(summary(originalReach(cave, from, smash, surf)));
      expect(ours.doors, `from warp ${from}`).toBe(ACCESS[cave.id][cave.hms][from]);
    });
  });
});

describe('The player picks up every Dark Cave item with the A key', () => {
  let keyListeners: Function[];
  beforeEach(() => {
    const dom = installMockDomGlobals();
    keyListeners = dom.keyListeners;
    resetDefaultContainers(dom.doc);
  });

  const cases = CAVES.flatMap((cave) => {
    const o = original(cave);
    return [...o.balls, ...o.hidden].map((item) => ({ ...item, cave, id: cave.id }));
  });

  it.each(cases)('$id: $itemId at ($x,$y)', ({ cave, id, x, y, itemId, eventFlag }) => {
    const map = byId.get(id)!;
    const stand = beside(engineReach(cave, 0, true, true), map.width, x, y)!;
    expect(stand).toBeDefined();
    const manager = new MapManager();
    manager.registerMap(map);
    manager.setCurrentMap(id);
    const items = new OverworldItemManager();
    const bag: BagInventory = { money: 0, badges: [], items: {}, balls: {}, tms: [], keyItems: [] };
    const storyFlags = new Set<string>();
    const shown: string[] = [];
    const hud: OverworldHUD = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
      onInteract: () => {
        FieldObstacleDispatcher.handleFieldAndBgInteraction(
          {
            playerName: 'GOLD',
            player: stand,
            playerParty: [],
            inventory: bag,
            storyFlags,
            mapManager: manager,
            overworldItemManager: items,
            openDialogue: (pages: string[], speaker?: string) => {
              shown.push(...pages);
              hud.openDialogue(pages, speaker);
            },
            showToast: () => {},
            addOverworldItemToInventory: (rawId: string) =>
              OverworldTrainerSightAndTourController.addOverworldItemToInventory(rawId, bag, storyFlags, {
                markGoalComplete: () => {},
              } as never),
            removeItemBall: () => {},
            syncMapOverworldItems: () => {},
            refreshItemfinderRadar: () => {},
            saveCurrentGame: () => {},
            isItemfinderActive: () => false,
          } as never,
          map,
          x,
          y
        );
      },
    });
    hud.show();
    const pressA = () =>
      keyListeners.forEach((l) =>
        l({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {}, stopPropagation: () => {} })
      );

    pressA();
    expect(shown[0]).toBe(`GOLD found ${itemId.replace(/_/g, ' ').toUpperCase()}!`);
    expect(storyFlags.has(eventFlag)).toBe(true);
    const expected = itemId === 'tm_snore'
      ? { items: {}, tms: ['TM13'] }
      : { items: { [itemId.replace(/_/g, '-')]: 1 }, tms: [] };
    expect({ items: bag.items, tms: bag.tms }).toEqual(expected);
    expect(items.isSolidObstacle(id, x, y, storyFlags)).toBe(false);

    for (let i = 0; i < 40 && hud.isDialogueOpen(); i++) document.getElementById('dialogue-box')!.click();
    expect(hud.isDialogueOpen()).toBe(false);
    pressA();
    expect({ items: bag.items, tms: bag.tms }).toEqual(expected);
  });
});
