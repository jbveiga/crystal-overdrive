/**
 * Real-input route steps for headless playthrough replays (copied from
 * `playthroughBlackthornToHallOfFame.test.ts`, which keeps its own copy).
 */
import { expect } from 'vitest';
import type { Direction } from '../../src/types/game';
import { GridPhysics } from '../../src/world/GridPhysics';
import { isCuttableTree } from '../../src/world/cutTrees';
import { isWhirlpoolTileName } from '../../src/world/whirlpools';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { createHarness } from './playthroughHarness';
import { DIRS, DELTA } from './playthroughNavigator';

export type Harness = ReturnType<typeof createHarness>;
export type Cardinal = 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';

export function place(h: Harness, mapId: string, x: number, y: number) {
  h.mapManager.getMap(mapId);
  h.mapManager.setCurrentMap(mapId);
  Object.assign(h.player, { x, y, gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y, direction: 'DOWN' });
  h.activeNpcCache.invalidateAll();
}

const isWhirlpool = (m: { width: number; tileMap?: string[] }, x: number, y: number) =>
  isWhirlpoolTileName(m.tileMap?.[y * m.width + x]);

/** BFS over land and water. Every trainer and item ball in the way stays solid. */
export function findPath(h: Harness, isGoal: (x: number, y: number) => boolean): Direction[] | null {
  const m = h.mapManager.getCurrentMap()!;
  const npcs = h.getActiveMapNpcs(m.id);
  const items = h.makeFieldCtx().overworldItemManager;
  const queue = [{ x: h.player.x, y: h.player.y, path: [] as Direction[] }];
  const seen = new Set([`${h.player.x},${h.player.y}`]);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (isGoal(cur.x, cur.y)) return cur.path;
    for (const dir of DIRS) {
      const [dx, dy] = DELTA[dir];
      let x = cur.x + dx;
      let y = cur.y + dy;
      if (x < 0 || y < 0 || x >= m.width || y >= m.height) continue;
      if (GridPhysics.isStepWalled(cur.x, cur.y, dx, dy, h.mapManager.getTileType)) continue;
      const tile = h.mapManager.getTileType(x, y);
      // Cut trees are part of the way: `follow` cuts them with the A press.
      // Whirlpools are part of the way too: `follow` calms them with the A press (HM06).
      if (tile !== 0 && tile !== 2 && tile !== 3 && !isCuttableTree(m, x, y) && !isWhirlpool(m, x, y)) {
        if (!GridPhysics.canJumpLedge(dir, tile)) continue;
        const hop = GridPhysics.resolveLedgeHopDistance(
          { ...h.player, x: cur.x, y: cur.y }, dir, dx, dy,
          (lx, ly) => h.mapManager.isWalkable(lx, ly), h.mapManager.getTileType
        );
        if (hop <= 0) continue;
        x = cur.x + dx * hop;
        y = cur.y + dy * hop;
      }
      // Item balls and fruit trees are solid: ask the game itself about plain floor.
      if ((tile === 0 || tile === 2) && !OverworldTickerCoordinator.isTileWalkableForPlayer(x, y, h.mapManager, items, h.storyFlags)) continue;
      if (seen.has(`${x},${y}`) ||npcs.some((n) => n.x === x && n.y === y && !n.isHidden)) continue;
      if (!isGoal(x, y) && m.warps?.some((w) => w.x === x && w.y === y)) continue;
      seen.add(`${x},${y}`);
      queue.push({ x, y, path: [...cur.path, dir] });
    }
  }
  return null;
}

/** Walk the path with real ticks, using SURF through the real field interaction when water is next. */
export async function follow(h: Harness, path: Direction[]) {
  const start = h.mapManager.getCurrentMap()!;
  for (const d of path) {
    const [dx, dy] = DELTA[d];
    if (h.mapManager.getTileType(h.player.x + dx, h.player.y + dy) === 3 && !h.mapManager.isSurfEnabled()) {
      h.player.direction = d;
      FieldObstacleDispatcher.handleFieldAndBgInteraction(
        { ...h.makeFieldCtx(), setSurfEnabled: (v: boolean) => h.mapManager.setSurfEnabled(v) },
        start, h.player.x + dx, h.player.y + dy
      );
    }
    const [tx, ty] = [h.player.x + dx, h.player.y + dy];
    if (!h.mapManager.isWalkable(tx, ty) && isCuttableTree(start, tx, ty)) {
      h.player.direction = d;
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(realItems(h.makeFieldCtx()), start, tx, ty), why(h)).toBe(true);
      expect(h.mapManager.isWalkable(tx, ty), `tree (${tx},${ty}) stands after CUT; ${why(h)}`).toBe(true);
    }
    if (!h.mapManager.isWalkable(tx, ty) && isWhirlpool(start, tx, ty)) {
      h.player.direction = d;
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(realItems(h.makeFieldCtx()), start, tx, ty), why(h)).toBe(true);
      expect(h.mapManager.isWalkable(tx, ty), `whirlpool (${tx},${ty}) stays after WHIRLPOOL; ${why(h)}`).toBe(true);
    }
    const [bx, by] = [h.player.x, h.player.y];
    await h.stepDir(d);
    if (h.mapManager.getCurrentMap()!.id !== start.id) return true;
    // A trainer spotting the player swallows the step: stop so the caller plans again.
    if (h.player.x === bx && h.player.y === by) return false;
  }
  return true;
}

export const why = (h: Harness) =>
  `on ${h.mapManager.getCurrentMap()?.id}@(${h.player.x},${h.player.y})\n${h.log.slice(-6).join('\n')}\n${JSON.stringify(h.dialogues.slice(-2))}`;

/** Enter each map in turn through its real warps. `id@x,y` picks one warp. */
export async function go(h: Harness, ...route: string[]) {
  for (const step of route) {
    const [id, at] = step.split('@');
    const m = h.mapManager.getCurrentMap()!;
    const [wx, wy] = at ? at.split(',').map(Number) : [];
    const warps = (m.warps || []).filter((w) => w.targetMapId === id && (!at || (w.x === wx && w.y === wy)));
    // Doorways fire only when stepped onto in one direction: line up on the tile before, then press.
    const approaches = warps.map((w) => {
      const press = MapManager.getRequiredWarpDirection(w, m);
      const [dx, dy] = press ? DELTA[press] : [0, 0];
      return { x: w.x - dx, y: w.y - dy, press };
    });
    const at0 = (x: number, y: number) => approaches.find((a) => a.x === x && a.y === y);
    for (let attempt = 0; attempt < 6; attempt++) {
      const path = findPath(h, (x, y) => at0(x, y) !== undefined);
      expect(path, `no way from ${m.id} to ${step}; ${why(h)}`).not.toBeNull();
      if (await follow(h, path!)) break;
    }
    const press = h.mapManager.getCurrentMap()!.id === m.id ? at0(h.player.x, h.player.y)?.press : null;
    if (press) await h.stepDir(press);
    expect(h.mapManager.getCurrentMap()!.id, `${m.id} -> ${step}; ${why(h)}`).toBe(id);
    // Stairs that lead back into the same map must really carry the player across.
    if (id === m.id) {
      expect(warps.map((w) => `${w.targetX},${w.targetY}`), `${step} did not move; ${why(h)}`)
        .toContain(`${h.player.x},${h.player.y}`);
    }
  }
}

/** Walk off a map edge into the connected map; `along` picks which stretch of that edge. */
export async function cross(h: Harness, cardinal: Cardinal, id: string, along: (x: number, y: number) => boolean = () => true) {
  const dir = ({ NORTH: 'UP', SOUTH: 'DOWN', EAST: 'RIGHT', WEST: 'LEFT' } as const)[cardinal];
  const from = h.mapManager.getCurrentMap()!;
  // Not every edge cell has a neighbour on the other side: remember the ones that led nowhere.
  const deadEnds = new Set<string>();
  while (h.mapManager.getCurrentMap()!.id === from.id) {
    const path = findPath(h, (x, y) =>
      !deadEnds.has(`${x},${y}`) && along(x, y) &&
      (cardinal === 'WEST' ? x === 0 : cardinal === 'EAST' ? x === from.width - 1 : cardinal === 'NORTH' ? y === 0 : y === from.height - 1));
    expect(path, `no way off ${from.id} ${cardinal}; ${why(h)}`).not.toBeNull();
    await follow(h, path!);
    if (h.mapManager.getCurrentMap()!.id === from.id) await h.stepDir(dir);
    deadEnds.add(`${h.player.x},${h.player.y}`);
  }
  expect(h.mapManager.getCurrentMap()!.id, why(h)).toBe(id);
}

/** The harness files items its own way; use the game's real pickup code (as main.ts does). */
export function realItems<T extends { inventory: any; storyFlags: Set<string>; missionManager: any }>(ctx: T) {
  return Object.assign(ctx, {
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, ctx.inventory, ctx.storyFlags, ctx.missionManager),
  });
}

/** Walk next to a tile and face it. */
export async function faceTile(h: Harness, x: number, y: number) {
  const path = findPath(h, (px, py) => Math.abs(px - x) + Math.abs(py - y) === 1);
  expect(path, `cannot reach (${x},${y}); ${why(h)}`).not.toBeNull();
  await follow(h, path!);
  expect(Math.abs(h.player.x - x) + Math.abs(h.player.y - y), why(h)).toBe(1);
  h.player.direction = h.player.x < x ? 'RIGHT' : h.player.x > x ? 'LEFT' : h.player.y < y ? 'DOWN' : 'UP';
}

/** Press A on a field tile (item ball, door, switch, trash can). */
export async function useTile(h: Harness, x: number, y: number) {
  await faceTile(h, x, y);
  expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(realItems(h.makeFieldCtx()), h.mapManager.getCurrentMap()!, x, y), why(h)).toBe(true);
}

/** Walk next to an NPC (or across a counter from it) and press A. */
export async function talk(h: Harness, id: string) {
  const m = h.mapManager.getCurrentMap()!;
  const npc = h.getActiveMapNpcs(m.id).find((n) => n.id === id);
  expect(npc, `${id} is not on ${m.id}; ${why(h)}`).toBeDefined();
  if (findPath(h, (x, y) => Math.abs(x - npc!.x) + Math.abs(y - npc!.y) === 1)) {
    await faceTile(h, npc!.x, npc!.y);
  } else {
    // Counter: stand two cells away in a straight line, with one solid cell between.
    const across = (x: number, y: number) =>
      (x === npc!.x && Math.abs(y - npc!.y) === 2 && !h.mapManager.isWalkable(x, (y + npc!.y) / 2)) ||
      (y === npc!.y && Math.abs(x - npc!.x) === 2 && !h.mapManager.isWalkable((x + npc!.x) / 2, y));
    const path = findPath(h, across);
    expect(path, `cannot reach ${id}; ${why(h)}`).not.toBeNull();
    await follow(h, path!);
    h.player.direction = h.player.x < npc!.x ? 'RIGHT' : h.player.x > npc!.x ? 'LEFT' : h.player.y < npc!.y ? 'DOWN' : 'UP';
  }
  expect(h.router.dispatch(npc!, m, realItems(h.makeNpcCtx())), `${id} did not respond`).toBe(true);
  h.activeNpcCache.invalidateAll();
}
