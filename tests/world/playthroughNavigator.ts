/**
 * Pathfinding and player-input navigation helpers for headless playthrough tests.
 * Drives the player strictly through OverworldTickerCoordinator, GridPhysics,
 * FieldObstacleDispatcher, NpcInteractionRouter, and warp controllers.
 */
import type { Direction, MapData, PokemonInstance, WarpEvent } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { isEcruteakGymSafeTile } from '../../src/world/ecruteakGymMaze';
import type { OverworldItemManager } from '../../src/world/OverworldItemManager';
import type { ActiveNpcCache, TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import type { NpcInteractionRouter } from '../../src/world/interactions/NpcInteractionRouter';

export const DIRS: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
export const DELTA: Record<Direction, [number, number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
};

export function opposite(dir: Direction): Direction {
  if (dir === 'UP') return 'DOWN';
  if (dir === 'DOWN') return 'UP';
  if (dir === 'LEFT') return 'RIGHT';
  return 'LEFT';
}

export interface DialogueEntry {
  speaker?: string;
  pages: string[];
}

export interface PlaythroughNavState {
  mapManager: MapManager;
  player: GridEntity;
  storyFlags: TrackedStoryFlagSet;
  overworldItemManager: OverworldItemManager;
  activeNpcCache: ActiveNpcCache;
  playerParty: PokemonInstance[];
  seenSpecies: Set<string>;
  caughtSpecies: Set<string>;
  router: NpcInteractionRouter;
  tickerCtx: any;
  log: string[];
  getActiveMapNpcs: (mapId: string) => GridEntity[];
  makeNpcCtx: () => any;
  makeFieldCtx: () => any;
  executeWarpTransition: (warp: WarpEvent) => Promise<void>;
  setHeldDir: (d: Direction | null) => void;
  setCutsceneLocked: (v: boolean) => void;
  getPendingWarp: () => Promise<void> | null;
  clearPendingWarp: () => void;
  getLastBlockedWarp: () => { mapId: string; warp: WarpEvent; dialogue: DialogueEntry | undefined } | null;
  clearLastBlockedWarp: () => void;
}

export function createPlaythroughNavigator(state: PlaythroughNavState) {
  const {
    mapManager,
    player,
    storyFlags,
    overworldItemManager,
    activeNpcCache,
    playerParty,
    seenSpecies,
    caughtSpecies,
    router,
    tickerCtx,
    log,
    getActiveMapNpcs,
    makeNpcCtx,
    makeFieldCtx,
    executeWarpTransition,
  } = state;

  const canStepFromTo = (m: MapData, x: number, y: number, dir: Direction): { nx: number; ny: number } | null => {
    const [dx, dy] = DELTA[dir];
    const tx = x + dx;
    const ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= m.width || ty >= m.height) return null;

    // Avoid Ecruteak Gym pitfalls
    if (m.id === 'ecruteak_gym' && ty >= 4 && ty <= 15 && !isEcruteakGymSafeTile(tx, ty)) {
      return null;
    }

    // Check side walls
    if (GridPhysics.isStepWalled(x, y, dx, dy, mapManager.getTileType)) return null;

    const tile = mapManager.getTileType(tx, ty);
    if (tile === 0 || tile === 2) {
      const npcs = getActiveMapNpcs(m.id);
      if (npcs.some((n) => n.x === tx && n.y === ty && !n.isHidden)) return null;
      return { nx: tx, ny: ty };
    }
    // One-way ledge hop
    if (GridPhysics.canJumpLedge(dir, tile)) {
      const probe: GridEntity = { ...player, x, y };
      const hopDist = GridPhysics.resolveLedgeHopDistance(
        probe, dir, dx, dy,
        (lx, ly) => OverworldTickerCoordinator.isTileWalkableForPlayer(lx, ly, mapManager, overworldItemManager, storyFlags),
        mapManager.getTileType
      );
      if (hopDist > 0) {
        const lx = x + dx * hopDist;
        const ly = y + dy * hopDist;
        const npcs = getActiveMapNpcs(m.id);
        if (npcs.some((n) => n.x === lx && n.y === ly && !n.isHidden)) return null;
        return { nx: lx, ny: ly };
      }
    }
    return null;
  };

  /** BFS path on current map respecting GridPhysics collision, sideWalls, ledges, NPCs & pitfalls. */
  const findPath = (
    m: MapData,
    sx: number,
    sy: number,
    isGoal: (x: number, y: number) => boolean,
    opts?: { allowWarpAtGoal?: boolean; ignoreNpcAt?: { x: number; y: number } }
  ): Direction[] | null => {
    const visited = new Set<string>([`${sx},${sy}`]);
    const queue: Array<{ x: number; y: number; path: Direction[] }> = [{ x: sx, y: sy, path: [] }];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (isGoal(cur.x, cur.y)) return cur.path;
      for (const dir of DIRS) {
        const step = canStepFromTo(m, cur.x, cur.y, dir);
        if (!step) continue;
        const key = `${step.nx},${step.ny}`;
        if (visited.has(key)) continue;
        if (!opts?.allowWarpAtGoal || !isGoal(step.nx, step.ny)) {
          const w = m.warps?.find((ww) => ww.x === step.nx && ww.y === step.ny);
          if (w && !isGoal(step.nx, step.ny)) continue;
        }
        visited.add(key);
        queue.push({ x: step.nx, y: step.ny, path: [...cur.path, dir] });
      }
    }
    return null;
  };

  /** Actually ticks the player one step in `dir` through OverworldTickerCoordinator. */
  const stepDir = async (dir: Direction): Promise<boolean> => {
    const startMapId = mapManager.getCurrentMap()?.id;
    const startX = player.x;
    const startY = player.y;
    state.setHeldDir(dir);
    state.setCutsceneLocked(false);
    for (let i = 0; i < 40; i++) {
      state.clearPendingWarp();
      OverworldTickerCoordinator.updateOverworldTick(0.05, tickerCtx);
      if (player.isMoving) {
        state.setHeldDir(null);
      }
      const pending = state.getPendingWarp();
      if (pending) {
        await pending;
        state.clearPendingWarp();
        state.setHeldDir(null);
        return true;
      }
      if (mapManager.getCurrentMap()?.id !== startMapId) {
        state.setHeldDir(null);
        return true;
      }
      if (!player.isMoving && (player.x !== startX || player.y !== startY)) {
        state.setHeldDir(null);
        return true;
      }
    }
    state.setHeldDir(null);
    return false;
  };

  const walkTo = async (
    isGoal: (x: number, y: number) => boolean,
    label: string,
    opts?: { allowWarpAtGoal?: boolean; maxAttempts?: number }
  ): Promise<boolean> => {
    const maxAttempts = opts?.maxAttempts ?? 10;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const m = mapManager.getCurrentMap()!;
      if (isGoal(player.x, player.y)) return true;
      const p = findPath(m, player.x, player.y, isGoal, opts);
      if (!p) {
        log.push(`FAIL walkTo ${label} on ${m.id} from (${player.x},${player.y}): no path`);
        return false;
      }
      for (const d of p) {
        const curMapId = mapManager.getCurrentMap()!.id;
        await stepDir(d);
        if (mapManager.getCurrentMap()!.id !== curMapId) {
          return isGoal(player.x, player.y) || true;
        }
      }
      if (isGoal(player.x, player.y)) return true;
    }
    return isGoal(player.x, player.y);
  };

  const warpTo = async (targetMapId: string, warpAt?: { x: number; y: number }): Promise<boolean> => {
    const m = mapManager.getCurrentMap()!;
    const warps = (m.warps || []).filter(
      (w) => w.targetMapId === targetMapId && (!warpAt || (w.x === warpAt.x && w.y === warpAt.y))
    );
    if (warps.length === 0) {
      log.push(`FAIL warpTo ${targetMapId} from ${m.id}: no warp found`);
      return false;
    }
    state.clearLastBlockedWarp();
    const ok = await walkTo(
      (x, y) => warps.some((w) => w.x === x && w.y === y),
      `warp->${targetMapId}`,
      { allowWarpAtGoal: true }
    );
    if (mapManager.getCurrentMap()!.id === targetMapId) {
      log.push(`WARP ${m.id} -> ${targetMapId} (${player.x},${player.y})`);
      return true;
    }
    const cur = mapManager.getCurrentMap()!;
    const w = warps.find((ww) => ww.x === player.x && ww.y === player.y);
    if (w) {
      const req = MapManager.getRequiredWarpDirection(w, cur);
      if (req) {
        await stepDir(req);
        if (mapManager.getCurrentMap()!.id === targetMapId) {
          log.push(`WARP ${m.id} -> ${targetMapId} (${player.x},${player.y})`);
          return true;
        }
      }
      await executeWarpTransition(w);
      if (mapManager.getCurrentMap()!.id === targetMapId) {
        log.push(`WARP ${m.id} -> ${targetMapId} (${player.x},${player.y})`);
        return true;
      }
    }
    const blocked = state.getLastBlockedWarp();
    log.push(
      `BLOCKED warp ${m.id} -> ${targetMapId} ok=${ok} now=${mapManager.getCurrentMap()!.id}@(${player.x},${player.y}) warps=${JSON.stringify(warps.map(ww => [ww.x, ww.y]))} msg=${blocked?.dialogue?.pages?.[0] || 'none'}`
    );
    return false;
  };

  const crossBorder = async (cardinal: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST', expectedMapId: string): Promise<boolean> => {
    const dir: Direction =
      cardinal === 'NORTH' ? 'UP' : cardinal === 'SOUTH' ? 'DOWN' : cardinal === 'EAST' ? 'RIGHT' : 'LEFT';
    for (let attempt = 0; attempt < 10; attempt++) {
      const m = mapManager.getCurrentMap()!;
      if (m.id === expectedMapId) return true;
      const isEdge = (x: number, y: number) => {
        if (cardinal === 'WEST') return x === 0;
        if (cardinal === 'EAST') return x === m.width - 1;
        if (cardinal === 'NORTH') return y === 0;
        return y === m.height - 1;
      };
      const p = findPath(m, player.x, player.y, isEdge);
      if (!p) {
        log.push(`FAIL crossBorder ${cardinal} from ${m.id}@(${player.x},${player.y}) -> ${expectedMapId}: no path to edge`);
        return false;
      }
      for (const d of p) {
        const beforeX = player.x;
        const beforeY = player.y;
        const ok = await stepDir(d);
        if (mapManager.getCurrentMap()!.id === expectedMapId) {
          log.push(`CROSS ${m.id} --${cardinal}--> ${expectedMapId} (${player.x},${player.y})`);
          return true;
        }
        if (mapManager.getCurrentMap()!.id !== m.id) break;
        if (!ok && player.x === beforeX && player.y === beforeY) {
          break;
        }
      }
      const curNow = mapManager.getCurrentMap()!;
      if (curNow.id === m.id && isEdge(player.x, player.y)) {
        await stepDir(dir);
        if (mapManager.getCurrentMap()!.id === expectedMapId) {
          log.push(`CROSS ${m.id} --${cardinal}--> ${expectedMapId} (${player.x},${player.y})`);
          return true;
        }
      }
    }
    log.push(`FAIL crossBorder ${cardinal} from ${mapManager.getCurrentMap()!.id}@(${player.x},${player.y}) -> ${expectedMapId}: landed on ${mapManager.getCurrentMap()!.id}`);
    return false;
  };

  const talkToNpc = async (npcId: string): Promise<boolean> => {
    const m = mapManager.getCurrentMap()!;
    const npcs = getActiveMapNpcs(m.id);
    const npc = npcs.find((n) => n.id === npcId);
    if (!npc) {
      log.push(`FAIL talkToNpc ${npcId} on ${m.id}: NPC not active`);
      return false;
    }
    const adjDir = DIRS.find((d) => {
      const [dx, dy] = DELTA[d];
      const ax = npc.x + dx;
      const ay = npc.y + dy;
      return findPath(m, player.x, player.y, (x, y) => x === ax && y === ay) !== null;
    });
    if (!adjDir) {
      log.push(`FAIL talkToNpc ${npcId}@(${npc.x},${npc.y}) on ${m.id}: unreachable from (${player.x},${player.y})`);
      return false;
    }
    const [dx, dy] = DELTA[adjDir];
    await walkTo((x, y) => x === npc.x + dx && y === npc.y + dy, `npc:${npcId}`);
    player.direction = opposite(adjDir);
    const handled = router.dispatch(npc, m, makeNpcCtx());
    activeNpcCache.invalidateAll();
    log.push(`TALK ${m.id}/${npcId} handled=${handled}`);
    return handled;
  };

  const pickStarter = async (speciesId: string): Promise<boolean> => {
    const m = mapManager.getCurrentMap()!;
    const starterBg = (m.bgEvents || []).find((b) => b.action === `STARTER_${speciesId.toUpperCase()}`);
    if (!starterBg) {
      log.push(`FAIL pickStarter ${speciesId}: no bgEvent found in ${m.id}`);
      return false;
    }
    await walkTo((x, y) => x === starterBg.x && y === starterBg.y + 1, `starter:${speciesId}`);
    player.direction = 'UP';
    const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
      makeFieldCtx(),
      m,
      starterBg.x,
      starterBg.y
    );
    if (playerParty.length > 0) {
      seenSpecies.add(playerParty[0].speciesId);
      caughtSpecies.add(playerParty[0].speciesId);
    }
    activeNpcCache.invalidateAll();
    log.push(`STARTER ${speciesId} picked via FieldObstacleDispatcher handled=${handled} party=${playerParty.length}`);
    return handled;
  };

  return { canStepFromTo, findPath, stepDir, walkTo, warpTo, crossBorder, talkToNpc, pickStarter };
}
