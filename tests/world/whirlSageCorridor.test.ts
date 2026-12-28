import { describe, it, expect, type Mock } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, Direction } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { getNpcsForMap } from '../../src/world/npcData';
import { SaveManager } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const dir = path.resolve(__dirname, '../../public/assets/data/maps');
const map: MapData = JSON.parse(fs.readFileSync(path.join(dir, 'whirl_island_b1f.json'), 'utf8'));
const DIRECTIONS: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
const flags = new Set<string>();
const items = new OverworldItemManager();
const manager = new MapManager();
manager.registerMap(map);
manager.setCurrentMap(map.id);
manager.surfEnabled = true;

const npcs = getNpcsForMap(map.id, flags);
const sage = npcs.find((n) => n.id === 'whirl_islands_lore_sage')!;
/** Terrain and item balls; the ticker passes the active NPCs to updateEntity as obstacles. */
const canStep = (x: number, y: number) =>
  OverworldTickerCoordinator.isTileWalkableForPlayer(x, y, manager, items, flags);
const walker = (x: number, y: number, direction: Direction): GridEntity =>
  ({ id: 'player', isPlayer: true, x, y, gridX: x, gridY: y, targetX: x, targetY: y, direction, progress: 0, isMoving: false }) as GridEntity;
const isWarp = (x: number, y: number) => map.warps.some((w) => w.x === x && w.y === y);

/** Shortest key presses to (tx, ty), never passing through another warp; null when there is none. */
function route(x: number, y: number, tx: number, ty: number, obstacles = npcs): Direction[] | null {
  const queue: Array<{ x: number; y: number; keys: Direction[] }> = [{ x, y, keys: [] }];
  const seen = new Set([`${x},${y}`]);
  for (const from of queue) {
    for (const direction of DIRECTIONS) {
      const p = walker(from.x, from.y, direction);
      GridPhysics.updateEntity(p, 0.001, direction, canStep, manager.getTileType, undefined, obstacles);
      if (!p.isMoving) continue;
      const to = { x: p.targetX, y: p.targetY, keys: [...from.keys, direction] };
      if (to.x === tx && to.y === ty) return to.keys;
      if (seen.has(`${to.x},${to.y}`) || isWarp(to.x, to.y)) continue;
      seen.add(`${to.x},${to.y}`);
      queue.push(to);
    }
  }
  return null;
}

/** Walks from (x, y) with one arrow key press per tile on the real HUD; true when (tx, ty) is reached. */
function reaches(x: number, y: number, tx: number, ty: number, obstacles = npcs): boolean {
  const keys = route(x, y, tx, ty, obstacles);
  if (!keys) return false;
  const hero = walker(x, y, 'DOWN');
  const { doc, keyListeners } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onSpeedCycle: () => {}, onInteract: () => {} } as any);
  hud.show();
  const fire = (listeners: Function[], code: string) => {
    for (const l of [...listeners]) l({ code, key: code, repeat: false, preventDefault: () => {}, stopPropagation: () => {} });
  };
  const keyUp = (window.addEventListener as Mock).mock.calls.filter((c) => c[0] === 'keyup').map((c) => c[1] as Function);
  for (const direction of keys) {
    const code = `Arrow${direction[0]}${direction.slice(1).toLowerCase()}`;
    hero.direction = direction;
    fire(keyListeners, code);
    GridPhysics.updateEntity(hero, 0.001, hud.getHeldDirection(), canStep, manager.getTileType, undefined, obstacles);
    fire(keyUp, code);
    GridPhysics.updateEntity(hero, 1, hud.getHeldDirection(), canStep, manager.getTileType, undefined, obstacles);
  }
  return hero.x === tx && hero.y === ty;
}

describe('Whirl Island B1F: the cave explorer leaves the corridor open', () => {
  const withoutBoulder = npcs.filter((n) => n.id !== 'whirl_island_b1f_boulder');

  it('stands in the dead-end alcove at (21,27) and can be walked up to', () => {
    expect([sage.x, sage.y]).toEqual([21, 27]);
    expect(route(22, 27, 21, 27)).toBeNull();
    expect(reaches(23, 31, 22, 27)).toBe(true);
  });

  it.each([
    { to: [23, 31] },
    { to: [31, 29] },
  ])('warp $to is walked to from across the corridor and from the alcove cell', ({ to }) => {
    // Crossing (23,26) requires pushing the original Strength boulder (maps__WhirlIslandB1F.asm:68).
    expect(reaches(9, 31, to[0], to[1], withoutBoulder)).toBe(true);
    expect(reaches(to[0], to[1], 9, 31, withoutBoulder)).toBe(true);
    expect(reaches(21, 27, to[0], to[1])).toBe(true);
  });

  it('takes no cell but its own away from any arrival, so nothing else is cut off', () => {
    const withoutSage = npcs.filter((n) => n !== sage);
    const cellsFromWarps = (obstacles: typeof npcs) => {
      const cells: string[] = [];
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (map.warps.some((w) => route(w.x, w.y, x, y, obstacles))) cells.push(`${x},${y}`);
        }
      }
      return cells;
    };
    const open = new Set(cellsFromWarps(npcs));
    expect(cellsFromWarps(withoutSage).filter((c) => !open.has(c))).toEqual(['21,27']);
  });

  it('closes no walk between any two of the nine warps', () => {
    expect(map.warps).toHaveLength(9);
    const withoutSage = npcs.filter((n) => n !== sage);
    const closed: string[] = [];
    for (const a of map.warps) {
      for (const b of map.warps) {
        if (a !== b && route(a.x, a.y, b.x, b.y, withoutSage) && !route(a.x, a.y, b.x, b.y)) {
          closed.push(`${a.x},${a.y} > ${b.x},${b.y}`);
        }
      }
    }
    expect(closed).toEqual([]);
  });

  it('a save standing on (21,27) loads in place and can walk out', async () => {
    installMockDomGlobals();
    const save = SaveManager.createFreshSaveData('GOLD', 'BOY');
    Object.assign(save.player, { mapId: map.id, x: 21, y: 27 });
    const saves = new SaveManager();
    await saves.saveGame(save);
    const loaded = (await saves.loadGame())!;
    const { x, y, mapId } = loaded.player;
    const player = { x, y, targetX: x, targetY: y, renderX: x, renderY: y };
    SaveStateReconciler.resolveBootInitialMap(manager, player, mapId, x, y, []);
    manager.surfEnabled = true;
    expect([player.x, player.y]).toEqual([21, 27]);
    expect(reaches(player.x, player.y, 31, 29)).toBe(true);
  });
});
