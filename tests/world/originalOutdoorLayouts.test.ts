import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, Direction } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type TileTypeLookup } from '../../src/world/GridPhysics';
import { isCuttableTree } from '../../src/world/cutTrees';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { createNpcsByMap } from '../../src/world/npcData';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { SaveManager } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const raw = (f: string) => read(`scripts/pokecrystal_raw/${f}`);
const loadMap = (id: string): MapData => JSON.parse(read(`public/assets/data/maps/${id}.json`));

const MAPS = [
  { id: 'silver_cave_outside', asm: 'SilverCaveOutside', warps: 2, signs: 2, hidden: 1 },
  { id: 'route_23', asm: 'Route23', warps: 4, signs: 1, hidden: 0 },
];
const TARGETS: Record<string, string> = {
  SILVER_CAVE_POKECENTER_1F: 'silver_cave_poke_center',
  SILVER_CAVE_ROOM_1: 'silver_cave_room_1',
  INDIGO_PLATEAU_POKECENTER_1F: 'indigo_plateau_poke_center',
  VICTORY_ROAD: 'victory_road',
};
/** First line of each sign's text in the original .asm, as the player must read it. */
const SIGN_TEXT: Record<string, string> = {
  MtSilverPokecenterSign: 'POKéMON CENTER',
  MtSilverSign: 'MT.SILVER',
  IndigoPlateauSign: 'INDIGO PLATEAU',
};

function events(asm: string) {
  const src = raw(`maps__${asm}.asm`);
  return {
    warps: [...src.matchAll(/warp_event\s+(\d+),\s*(\d+),\s*(\w+)/g)].map((m) => ({ x: +m[1], y: +m[2], target: TARGETS[m[3]] })),
    signs: [...src.matchAll(/bg_event\s+(\d+),\s*(\d+),\s*BGEVENT_READ,\s*(\w+)/g)].map((m) => ({ x: +m[1], y: +m[2], label: m[3] })),
    hidden: [...src.matchAll(/bg_event\s+(\d+),\s*(\d+),\s*BGEVENT_ITEM/g)].map((m) => ({ x: +m[1], y: +m[2] })),
    objects: src.match(/^\s*object_event\s/gm)?.length ?? 0,
  };
}

const isLand = (v: number) => v === 0 || v === 2;

/**
 * Cells reachable from the warps or Route 28 on foot, by water or over a ledge, never across a
 * one-sided wall (`GetMovementPermissions`); with `cut`, through Cut trees too.
 */
function reachable(map: MapData, cut = false): Set<number> {
  const { width: W, height: H, collisionGrid: g } = map;
  const walls: TileTypeLookup = Object.assign(() => 0, { sideWalls: (x: number, y: number) => map.sideWalls?.[y * W + x] ?? 0 });
  const seen = new Set<number>(map.warps.map((w) => w.y * W + w.x));
  const east = map.connections?.EAST;
  if (east) {
    const other = loadMap(east.mapId);
    for (let y = 0; y < H; y++) {
      const oy = y - (east.offset ?? 0);
      if (oy >= 0 && oy < other.height && isLand(other.collisionGrid[oy * other.width]) && isLand(g[y * W + W - 1])) seen.add(y * W + W - 1);
    }
  }
  for (const cell of seen) {
    for (const [dx, dy, ledge] of [[0, -1, 5], [0, 1, 4], [-1, 0, 6], [1, 0, 7]]) {
      let x = (cell % W) + dx;
      let y = Math.floor(cell / W) + dy;
      if (GridPhysics.isStepWalled(cell % W, Math.floor(cell / W), dx, dy, walls)) continue;
      if (x >= 0 && x < W && g[y * W + x] === ledge) { x += dx; y += dy; }
      if (x >= 0 && y >= 0 && x < W && y < H && ([0, 2, 3].includes(g[y * W + x]) || (cut && isCuttableTree(map, x, y)))) seen.add(y * W + x);
    }
  }
  return seen;
}

/** A reachable land cell next to (x, y), with the direction that faces it. */
function standBeside(map: MapData, x: number, y: number) {
  const seen = reachable(map);
  const sides: Array<[number, number, Direction]> = [[0, 1, 'UP'], [0, -1, 'DOWN'], [-1, 0, 'RIGHT'], [1, 0, 'LEFT']];
  for (const [dx, dy, direction] of sides) {
    const cell = (y + dy) * map.width + x + dx;
    if (seen.has(cell) && isLand(map.collisionGrid[cell])) return { x: x + dx, y: y + dy, direction };
  }
  return null;
}

describe('No map is generated from an unused beta layout', () => {
  it('has no maps__unused__ blkFile in the generator', () => {
    const files = [...read('scripts/generate-authentic-tiles.cjs').matchAll(/blkFile:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(files.length).toBeGreaterThan(300);
    expect(files.filter((f) => f.startsWith('maps__unused__'))).toEqual([]);
  });
});

describe.each(MAPS)('$id matches the original map', ({ id, asm, warps, signs, hidden }) => {
  const map = loadMap(id);
  const original = events(asm);

  it('has the original warps, each with a return warp', () => {
    expect(original.warps).toHaveLength(warps);
    expect(map.warps.map((w) => ({ x: w.x, y: w.y, target: w.targetMapId }))).toEqual(original.warps);
    for (const w of map.warps) {
      const back = loadMap(w.targetMapId).warps.find((t) => t.x === w.targetX && t.y === w.targetY);
      expect(back?.targetMapId, `${id} (${w.x},${w.y})`).toBe(id);
    }
  });

  it('has the original signs and hidden items and no NPCs', () => {
    expect(original.signs).toHaveLength(signs);
    expect(original.hidden).toHaveLength(hidden);
    expect((map.bgEvents ?? []).map((b) => [b.x, b.y])).toEqual(original.signs.map((s) => [s.x, s.y]));
    const items = JSON.parse(read('public/assets/data/overworld_items.json')).byMap[id];
    expect((items?.hiddenItems ?? []).map((i: { x: number; y: number }) => [i.x, i.y])).toEqual(original.hidden.map((h) => [h.x, h.y]));
    expect(original.objects).toBe(0);
    expect(createNpcsByMap()[id] ?? []).toEqual([]);
  });

  it('is solid wherever the original block data is solid (no standing on roofs)', () => {
    const colls = raw('data__tilesets__kanto_collision.asm')
      .split('\n')
      .filter((l) => l.trim().startsWith('tilecoll'))
      .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));
    const blk = fs.readFileSync(path.join(root, `scripts/pokecrystal_raw/maps__${asm}.blk`));
    expect(blk.length * 4).toBe(map.width * map.height);
    const wrong: string[] = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const token = colls[blk[(y >> 1) * (map.width / 2) + (x >> 1)]][(y & 1) * 2 + (x & 1)];
        const value = map.collisionGrid[y * map.width + x];
        const isWarp = map.warps.some((w) => w.x === x && w.y === y);
        // The engine puts the one-way ledge value (4-9) on the wall cell the player hops over.
        if (token === 'WALL' && [0, 2, 3].includes(value) && !isWarp) wrong.push(`(${x},${y}) walkable wall`);
        if (token === 'FLOOR' && value === 1) wrong.push(`(${x},${y}) solid floor`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('The player reads every sign and picks up every hidden item with the A key', () => {
  let keyListeners: Function[];
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];

  beforeEach(() => {
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
  });

  const cases = MAPS.flatMap(({ id, asm }) => {
    const e = events(asm);
    return [
      ...e.signs.map((s) => ({ id, x: s.x, y: s.y, expected: SIGN_TEXT[s.label] })),
      ...e.hidden.map((h) => ({ id, x: h.x, y: h.y, expected: 'FULL RESTORE' })),
    ];
  });

  it.each(cases)('$id ($x,$y) shows $expected', ({ id, x, y, expected }) => {
    const map = loadMap(id);
    const stand = standBeside(map, x, y);
    expect(stand, 'a reachable cell beside it').not.toBeNull();
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(id);
    const shown: string[] = [];
    const hud: OverworldHUD = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedCycle: () => {},
      onInteract: () => {
        FieldObstacleDispatcher.handleFieldAndBgInteraction(
          {
            playerName: 'GOLD',
            player: stand!,
            playerParty: [],
            inventory: { balls: {}, items: {}, keyItems: [], tms: [], berries: {} },
            storyFlags: new Set<string>(),
            mapManager,
            overworldItemManager: new OverworldItemManager(),
            openDialogue: (pages: string[], speaker?: string) => { shown.push(...pages); hud.openDialogue(pages, speaker); },
            showToast: (m: string) => shown.push(m),
            addOverworldItemToInventory: (itemId: string) => shown.push(itemId.replace(/_/g, ' ').toUpperCase()),
            removeItemBall: vi.fn(),
            syncMapOverworldItems: vi.fn(),
            refreshItemfinderRadar: vi.fn(),
            saveCurrentGame: vi.fn(),
            isItemfinderActive: () => false,
          } as any,
          map,
          x,
          y
        );
      },
    } as any);
    hud.setTextSpeed('INSTANT');
    hud.show();

    for (const listener of keyListeners) {
      listener({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {}, stopPropagation: () => {} });
    }

    expect(shown.join(' ')).toContain(expected);
    expect(hud.isDialogueOpen()).toBe(true);
  });
});

describe('A save standing inside the rebuilt terrain loads on reachable land', () => {
  const spawn = (x: number, y: number) => ({ x, y, targetX: x, targetY: y, renderX: x, renderY: y });

  it.each(MAPS)('$id: every cell of the map', ({ id }) => {
    const map = loadMap(id);
    const seen = reachable(map);
    // A save behind a Cut tree stays (it can leave over the ledges); a moved save never lands there.
    const stays = reachable(map, true);
    const manager = new MapManager();
    manager.registerMap(map);
    let moved = 0;
    for (let cell = 0; cell < map.collisionGrid.length; cell++) {
      const x = cell % map.width;
      const y = Math.floor(cell / map.width);
      const player = spawn(x, y);
      const repairs: never[] = [];
      const result = SaveStateReconciler.resolveBootInitialMap(manager, player, id, x, y, repairs);
      const end = result.initialPlayerY * map.width + result.initialPlayerX;
      expect(result.initialMapId).toBe(id);
      expect((end === cell ? stays : seen).has(end) && isLand(map.collisionGrid[end]), `(${x},${y})`).toBe(true);
      expect([player.x, player.y]).toEqual([result.initialPlayerX, result.initialPlayerY]);
      if (stays.has(cell) && isLand(map.collisionGrid[cell])) expect(end).toBe(cell);
      else moved++;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it.each(MAPS)('$id: a stored save on a solid cell, through SaveManager', async ({ id }) => {
    const map = loadMap(id);
    const solid = map.collisionGrid.indexOf(1);
    const save = SaveManager.createFreshSaveData('GOLD', 'BOY');
    Object.assign(save.player, { mapId: id, x: solid % map.width, y: Math.floor(solid / map.width) });
    const saves = new SaveManager();
    await saves.saveGame(save);
    const loaded = (await saves.loadGame())!;
    const manager = new MapManager();
    manager.registerMap(map);
    const player = spawn(loaded.player.x, loaded.player.y);
    const result = SaveStateReconciler.resolveBootInitialMap(manager, player, loaded.player.mapId, player.x, player.y, []);
    expect(result.initialMapId).toBe(id);
    expect(manager.isWalkable(result.initialPlayerX, result.initialPlayerY)).toBe(true);
  });

  it('leaves a save in the strip reached only from Route 28 where it is', () => {
    const map = loadMap('silver_cave_outside');
    expect(map.collisionGrid[21 * map.width + 36]).toBe(0);
    const player = spawn(36, 21);
    SaveStateReconciler.rescueFromRebuiltTerrain(map, player);
    expect([player.x, player.y]).toEqual([36, 21]);
  });

  it('also runs when Continue is chosen after importing a save', () => {
    expect(read('src/main.ts')).toContain('SaveStateReconciler.rescueFromRebuiltTerrain(activeMap, player)');
  });
});
