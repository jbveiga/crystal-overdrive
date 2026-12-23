import { describe, it, expect, type Mock } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, Direction } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { isCuttableTree } from '../../src/world/cutTrees';
import { SaveManager } from '../../src/core/SaveManager';
import { SaveStateReconciler, REBUILT_LAYOUT_MAPS } from '../../src/core/SaveStateReconciler';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const dir = path.resolve(__dirname, '../../public/assets/data/maps');
const loadMap = (id: string): MapData => JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8'));
const DIRECTIONS: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

const spawn = (x: number, y: number) => ({ x, y, targetX: x, targetY: y, renderX: x, renderY: y });
const walker = (x: number, y: number, direction: Direction): GridEntity =>
  ({ id: 'player', isPlayer: true, x, y, gridX: x, gridY: y, targetX: x, targetY: y, direction, progress: 0, isMoving: false }) as GridEntity;

/** The map as walked by a player who surfs and has cut every tree, with its neighbours loaded. */
function world(id: string) {
  const map = loadMap(id);
  const manager = new MapManager();
  for (const link of Object.values(map.connections ?? {})) manager.registerMap(loadMap(link!.mapId));
  const cutMap = { ...map, collisionGrid: map.collisionGrid.map((v, i) => (isCuttableTree(map, i % map.width, Math.floor(i / map.width)) ? 0 : v)) };
  manager.registerMap(cutMap);
  manager.setCurrentMap(id);
  manager.surfEnabled = true;
  return { map, cutMap, manager };
}

/** Where one key press takes the player, through the real movement code; null when blocked. */
function press(manager: MapManager, x: number, y: number, direction: Direction) {
  const player = walker(x, y, direction);
  GridPhysics.updateEntity(player, 0.001, direction, manager.isWalkable, manager.getTileType);
  return player.isMoving ? { x: player.targetX, y: player.targetY } : null;
}

/** Key presses from (x, y) to a warp or across a map edge, or null when there is no such walk. */
function wayOut(w: ReturnType<typeof world>, x: number, y: number): Direction[] | null {
  const { width, height, warps } = w.map;
  const isWarp = (cx: number, cy: number) => warps.some((p) => p.x === cx && p.y === cy);
  if (isWarp(x, y)) return [];
  const queue: Array<{ x: number; y: number; keys: Direction[] }> = [{ x, y, keys: [] }];
  const seen = new Set([y * width + x]);
  for (const from of queue) {
    for (const direction of DIRECTIONS) {
      const to = press(w.manager, from.x, from.y, direction);
      if (!to) continue;
      const keys = [...from.keys, direction];
      if (to.x < 0 || to.y < 0 || to.x >= width || to.y >= height || isWarp(to.x, to.y)) return keys;
      if (!seen.has(to.y * width + to.x)) {
        seen.add(to.y * width + to.x);
        queue.push({ ...to, keys });
      }
    }
  }
  return null;
}

/** The real HUD keyboard driving `hero`; `onA` runs on the Z key. */
function keyboard(manager: MapManager, hero: GridEntity, onA: (hud: OverworldHUD) => void = () => {}) {
  const { doc, keyListeners } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud: OverworldHUD = new OverworldHUD('overworld-hud-container', {
    onMenuToggle: () => {},
    onSpeedCycle: () => {},
    onInteract: () => onA(hud),
  } as any);
  hud.setTextSpeed('INSTANT');
  hud.show();
  const fire = (listeners: Function[], code: string) => {
    for (const l of [...listeners]) l({ code, key: code === 'KeyZ' ? 'z' : code, repeat: false, preventDefault: () => {}, stopPropagation: () => {} });
  };
  const keyUp = () => (window.addEventListener as Mock).mock.calls.filter((c) => c[0] === 'keyup').map((c) => c[1] as Function);
  return {
    pressA() {
      fire(keyListeners, 'KeyZ');
      for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) fire(keyListeners, 'KeyZ');
    },
    /** Each arrow key is held for one tile and released, then the step finishes. */
    walk(keys: Direction[]) {
      for (const direction of keys) {
        const code = `Arrow${direction[0]}${direction.slice(1).toLowerCase()}`;
        hero.direction = direction;
        fire(keyListeners, code);
        GridPhysics.updateEntity(hero, 0.001, hud.getHeldDirection(), manager.isWalkable, manager.getTileType);
        fire(keyUp(), code);
        GridPhysics.updateEntity(hero, 1, hud.getHeldDirection(), manager.isWalkable, manager.getTileType);
      }
    },
  };
}

/** Saves at (x, y), loads it back and runs the boot placement. */
async function loadSave(manager: MapManager, mapId: string, x: number, y: number) {
  const save = SaveManager.createFreshSaveData('GOLD', 'BOY');
  Object.assign(save.player, { mapId, x, y });
  const saves = new SaveManager();
  await saves.saveGame(save);
  const loaded = (await saves.loadGame())!;
  const player = spawn(loaded.player.x, loaded.player.y);
  const result = SaveStateReconciler.resolveBootInitialMap(manager, player, loaded.player.mapId, player.x, player.y, []);
  expect(result.initialMapId).toBe(mapId);
  return player;
}

describe('The save rescue follows the walking rules', () => {
  it.each([...REBUILT_LAYOUT_MAPS])('%s: from every cell the player ends where an exit can be walked to', (id) => {
    const w = world(id);
    const { width, collisionGrid: grid } = w.map;
    const stuck: string[] = [];
    const movedForNothing: string[] = [];
    const ways = new Map<number, boolean>();
    const leadsOut = (x: number, y: number) => {
      const cell = y * width + x;
      if (!ways.has(cell)) ways.set(cell, wayOut(w, x, y) !== null);
      return ways.get(cell)!;
    };
    for (let cell = 0; cell < grid.length; cell++) {
      const x = cell % width;
      const y = Math.floor(cell / width);
      const player = spawn(x, y);
      SaveStateReconciler.rescueFromRebuiltTerrain(w.map, player);
      const end = grid[player.y * width + player.x];
      if ((end !== 0 && end !== 2) || !leadsOut(player.x, player.y)) stuck.push(`${x},${y}`);
      const moved = player.x !== x || player.y !== y;
      if (moved && (grid[cell] === 0 || grid[cell] === 2) && leadsOut(x, y)) movedForNothing.push(`${x},${y}`);
    }
    expect(stuck).toEqual([]);
    expect(movedForNothing).toEqual([]);
  });

  it('route_23: a stored save south of the building loads where the player can walk out', async () => {
    const w = world('route_23');
    expect(w.map.collisionGrid[15 * w.map.width + 9]).toBe(0);
    expect(wayOut(w, 9, 15), 'the saved cell is a closed pocket').toBeNull();

    const player = await loadSave(w.manager, 'route_23', 9, 15);
    expect([player.x, player.y]).not.toEqual([9, 15]);

    const keys = wayOut(w, player.x, player.y)!;
    expect(keys).not.toBeNull();
    const hero = walker(player.x, player.y, 'DOWN');
    keyboard(w.manager, hero).walk(keys);
    expect(w.map.warps.some((p) => p.x === hero.x && p.y === hero.y)).toBe(true);
  });

  // The two original CUT_TREE cells, each with the cell below it, on the side away from the doors.
  it.each([
    { tree: [34, 23], save: [34, 24] },
    { tree: [31, 24], save: [31, 25] },
  ])('silver_cave_outside: a save behind the tree at $tree stays; the player can cut it and walk out', async ({ tree, save }) => {
    const map = loadMap('silver_cave_outside');
    const manager = new MapManager();
    for (const link of Object.values(map.connections ?? {})) manager.registerMap(loadMap(link!.mapId));
    manager.registerMap(map);
    manager.setCurrentMap(map.id);
    const w = { map, cutMap: map, manager };

    const player = await loadSave(manager, map.id, save[0], save[1]);
    expect([player.x, player.y]).toEqual(save);
    expect(wayOut(w, player.x, player.y), 'the ledges lead out even with the tree standing').not.toBeNull();

    const hero = walker(player.x, player.y, 'UP');
    const input = keyboard(manager, hero, (hud) => {
      const d = GridPhysics.getDirectionDelta(hero.direction);
      FieldObstacleDispatcher.handleFieldAndBgInteraction(
        {
          playerName: 'GOLD',
          player: hero,
          playerParty: [{ nickname: 'BAYLEEF', speciesId: 'bayleef', types: ['Grass'], moves: [{ moveId: 'cut' }], isEgg: false }],
          inventory: { balls: {}, items: {}, keyItems: [], tms: ['HM01'], badges: ['hive'], berries: {} },
          storyFlags: new Set<string>(),
          mapManager: manager,
          overworldItemManager: new OverworldItemManager(),
          openDialogue: (pages: string[], speaker?: string, onClose?: () => void) => hud.openDialogue(pages, speaker, onClose),
          showToast: () => {},
          playCutSlashEffect: () => {},
          renderMap: () => {},
          syncMapOverworldItems: () => {},
          saveCurrentGame: () => {},
          isItemfinderActive: () => false,
        } as any,
        map,
        hero.x + d.dx,
        hero.y + d.dy
      );
    });
    input.pressA();
    expect(map.collisionGrid[tree[1] * map.width + tree[0]]).toBe(0);

    const keys = wayOut(w, hero.x, hero.y)!;
    expect(keys).not.toBeNull();
    input.walk(keys);
    const out = hero.x < 0 || hero.y < 0 || hero.x >= map.width || hero.y >= map.height;
    expect(out || map.warps.some((p) => p.x === hero.x && p.y === hero.y)).toBe(true);
  });
});
