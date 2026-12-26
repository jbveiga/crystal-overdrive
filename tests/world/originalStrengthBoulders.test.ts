import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { GridPhysics, type Direction, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { MapData, WarpEvent } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';
import { createHarness } from './playthroughHarness';
import { DIRS, DELTA, opposite } from './playthroughNavigator';

const root = process.cwd();
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps', `${id}.json`), 'utf8'));

const MAPS = [
  ['union_cave_b1f', 'maps__UnionCaveB1F.asm'],
  ['burned_tower_b1f', 'maps__BurnedTowerB1F.asm'],
  ['slowpoke_well_b1f', 'maps__SlowpokeWellB1F.asm'],
] as const;

const asmBoulders = (asm: string): Array<[number, number]> =>
  [...fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', asm), 'utf8')
    .matchAll(/object_event\s+(\d+),\s*(\d+),\s*SPRITE_BOULDER,\s*SPRITEMOVEDATA_STRENGTH_BOULDER/g)]
    .map((m) => [Number(m[1]), Number(m[2])]);

const BOULDERS = MAPS.flatMap(([mapId, asm]) => asmBoulders(asm).map(([x, y]) => ({ mapId, x, y })));

/** What each map's boulders close off on foot until they are pushed, on our layouts. */
const CLOSED_UNTIL_PUSHED: Record<string, string[]> = {
  union_cave_b1f: [],
  burned_tower_b1f: ['item 16,4'],
  slowpoke_well_b1f: [],
};

const isBoulder = (n: GridEntity) => n.spriteType === 'boulder';

describe('Original Strength boulders: pushing with the Enter key', () => {
  let doc: MockDocument;
  let keys: Function[];
  let hud: OverworldHUD;
  let onA: () => void = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    keys = env.keyListeners;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onSpeedCycle: () => 1,
      onMenuToggle: () => {},
      onPartyOpen: () => {},
      onBagOpen: () => {},
      onMartOpen: () => {},
      onSaveGame: () => {},
      onInteract: () => onA(),
      isModalOpen: () => false,
    });
    hud.show();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const enter = () => {
    const ev = { type: 'keydown', key: 'Enter', code: 'Enter', repeat: false, preventDefault() {}, stopPropagation() {} };
    for (const fn of [...keys]) fn(ev);
  };

  /** Faces `boulder` while walking `dir`, presses Enter, reads every dialogue page. */
  function pressAt(map: MapData, npcs: GridEntity[], boulder: GridEntity, dir: Direction, strength: boolean, flags: Set<string>) {
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);
    const router = createDefaultNpcInteractionRouter();
    onA = () => {
      router.dispatch(boulder, map, {
        playerName: 'GOLD',
        playerParty: [PokemonFactory.create('machoke', 30, strength ? ['strength'] : ['karate_chop'])],
        inventory: { balls: {}, items: {}, tms: strength ? ['HM04'] : [], badges: strength ? ['plain'] : [] },
        player: { x: boulder.x - DELTA[dir][0], y: boulder.y - DELTA[dir][1], direction: dir },
        storyFlags: flags,
        mapManager,
        getOppositeDirection: opposite,
        npcsByMap: { [map.id]: npcs },
        openDialogue: (p: string[], s?: string, done?: () => void) => hud.openDialogue(p, s, done),
        showToast: () => {},
        renderMap: () => {},
        saveCurrentGame: () => {},
      } as any);
    };
    enter();
    const pages: string[] = [];
    for (let i = 0; i < 6 && hud.isDialogueOpen(); i++) {
      vi.advanceTimersByTime(5000);
      const el = doc.getElementById('dialogue-text') as any;
      pages.push(String(el?.innerText || el?.textContent || ''));
      enter();
    }
    expect(hud.isDialogueOpen()).toBe(false);
    onA = () => {};
    return { text: pages.join(' '), mapManager };
  }

  it('lists every boulder of the three maps from the .asm files', () => {
    expect(BOULDERS.map((b) => [b.mapId, b.x, b.y])).toEqual([
      ['union_cave_b1f', 7, 10],
      ['burned_tower_b1f', 17, 8],
      ['slowpoke_well_b1f', 3, 2],
    ]);
  });

  it.each(BOULDERS)('$mapId ($x, $y) needs Strength, then moves one tile or stays put', ({ mapId, x, y }) => {
    const map = loadMap(mapId);
    for (const dir of DIRS) {
      for (const strength of [false, true]) {
        const npcs = createNpcsByMap()[mapId];
        const boulder = npcs.find((n) => n.x === x && n.y === y)!;
        expect(boulder && isBoulder(boulder)).toBe(true);
        const flags = new Set<string>();
        const tx = x + DELTA[dir][0];
        const ty = y + DELTA[dir][1];
        const blockedByNpc = npcs.some((n) => n.x === tx && n.y === ty);
        const { text, mapManager } = pressAt(map, npcs, boulder, dir, strength, flags);
        const open =
          map.collisionGrid[ty * map.width + tx] === 0 &&
          !blockedByNpc &&
          !GridPhysics.isStepWalled(x, y, DELTA[dir][0], DELTA[dir][1], mapManager.getTileType);

        expect(text).not.toMatch(/icy lake|plunged/i);
        expect([...flags].some((f) => f.includes('ICE_PATH'))).toBe(false);
        expect([boulder.x, boulder.y]).toEqual([x, y]);
        expect(flags.has('BIKEFLAGS_STRENGTH_ACTIVE')).toBe(strength);
        expect(text).toContain(!strength ? 'A POKéMON may be able to move this.' : 'used STRENGTH!');
      }
    }
  });
});

describe('Original Strength boulders: walking the maps', () => {
  function setup(mapId: string) {
    const h = createHarness();
    h.mapManager.getMap(mapId);
    const map = h.mapManager.setCurrentMap(mapId);
    h.playerParty.push(PokemonFactory.create('machoke', 30, ['strength']));
    h.inventory.tms = ['HM04'];
    h.inventory.badges = ['plain'];
    const npcs = () => h.getActiveMapNpcs(mapId);
    const boulders = npcs().filter(isBoulder);
    const place = (x: number, y: number) =>
      Object.assign(h.player, { x, y, gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y, isMoving: false, progress: 0 });
    const move = (b: GridEntity, x: number, y: number) =>
      Object.assign(b, { x, y, gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y });

    /** Every warp, item ball and person the map has, with the tiles the player must stand on. */
    const targets: Array<{ name: string; tiles: string[] }> = [
      ...map.warps!.map((w: WarpEvent) => ({ name: `warp ${w.x},${w.y}`, tiles: [`${w.x},${w.y}`] })),
      ...new OverworldItemManager().getActiveItemBalls(mapId).map((i) => ({
        name: `item ${i.x},${i.y}`,
        tiles: DIRS.map((d) => `${i.x + DELTA[d][0]},${i.y + DELTA[d][1]}`),
      })),
      ...npcs().filter((n) => !isBoulder(n)).map((n) => ({
        name: `npc ${n.id}`,
        tiles: DIRS.map((d) => `${n.x + DELTA[d][0]},${n.y + DELTA[d][1]}`),
      })),
    ];
    const canReach = (tiles: string[]) =>
      h.findPath(map, h.player.x, h.player.y, (x, y) => tiles.includes(`${x},${y}`), { allowWarpAtGoal: true }) !== null;

    /** Walk-push on `b` from the tile behind it using the real shared mechanic. */
    const push = (b: GridEntity, dir: Direction) => {
      h.player.direction = dir;
      const [dx, dy] = DELTA[dir];
      const tx = b.x + dx;
      const ty = b.y + dy;
      const blockedByNpc = npcs().some((n) => n !== b && n.x === tx && n.y === ty);
      const open =
        tx >= 0 && ty >= 0 && tx < map.width && ty < map.height &&
        map.collisionGrid[ty * map.width + tx] === 0 && !blockedByNpc &&
        !GridPhysics.isStepWalled(b.x, b.y, dx, dy, h.mapManager.getTileType);
      if (open) move(b, tx, ty);
    };

    /** Breadth-first search over pushes, using the real handler to move the boulders. */
    function search(start: { x: number; y: number }, visit: (plan: Array<[number, Direction]>) => boolean) {
      const origin = boulders.map((b) => [b.x, b.y]);
      const load = (pos: number[][], p: { x: number; y: number }) => {
        boulders.forEach((b, i) => move(b, pos[i][0], pos[i][1]));
        place(p.x, p.y);
      };
      const queue = [{ pos: origin, p: start, plan: [] as Array<[number, Direction]> }];
      const seen = new Set<string>();
      for (let at = 0; at < queue.length; at++) {
        const s = queue[at];
        load(s.pos, s.p);
        const region: string[] = [];
        h.findPath(map, s.p.x, s.p.y, (x, y) => (region.push(`${x},${y}`), false));
        const key = `${s.pos.map(String).sort().join(';')}|${region.sort()[0]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (visit(s.plan)) {
          load(origin, start);
          return;
        }
        boulders.forEach((b, i) => {
          for (const dir of DIRS) {
            load(s.pos, s.p);
            const stand = { x: b.x - DELTA[dir][0], y: b.y - DELTA[dir][1] };
            if (!region.includes(`${stand.x},${stand.y}`)) continue;
            place(stand.x, stand.y);
            const before = `${b.x},${b.y}`;
            push(b, dir);
            if (`${b.x},${b.y}` === before) continue;
            queue.push({ pos: boulders.map((n) => [n.x, n.y]), p: stand, plan: [...s.plan, [i, dir]] });
          }
        });
      }
      load(origin, start);
    }

    return { h, map, boulders, place, targets, canReach, push, search };
  }

  const ENTRIES = MAPS.flatMap(([mapId]) => loadMap(mapId).warps!.map((w) => ({ mapId, x: w.x, y: w.y })));

  it.each(ENTRIES)('$mapId from warp ($x, $y): every exit and item stays reachable', async ({ mapId, x, y }) => {
    const s = setup(mapId);
    s.place(x, y);
    expect(s.boulders.map((b) => [b.x, b.y])).toEqual(asmBoulders(MAPS.find(([m]) => m === mapId)![1]));

    // Baseline: the same map with the boulders lifted out of the way.
    const home = s.boulders.map((b) => [b.x, b.y]);
    s.boulders.forEach((b) => (b.x = -9));
    const baseline = s.targets.filter((t) => s.canReach(t.tiles));
    s.boulders.forEach((b, i) => (b.x = home[i][0]));

    const closed = baseline.filter((t) => !s.canReach(t.tiles)).map((t) => t.name).sort();
    expect(closed).toEqual(CLOSED_UNTIL_PUSHED[mapId]);

    // Every target: find the pushes (none if it is open), then really walk and push to it, tick by tick.
    for (const t of baseline) {
      let plan: Array<[number, Direction]> | null = null;
      s.search({ x, y }, (p) => (s.canReach(t.tiles) ? ((plan = p), true) : false));
      expect(plan, `${mapId}: no pushes open ${t.name} from ${x},${y}`).not.toBeNull();
      expect(plan!.length > 0).toBe(closed.includes(t.name));
      for (const [i, dir] of plan!) {
        const b = s.boulders[i];
        const stand = [b.x - DELTA[dir][0], b.y - DELTA[dir][1]];
        expect(await s.h.walkTo((px, py) => px === stand[0] && py === stand[1], 'push')).toBe(true);
        s.push(b, dir);
      }
      expect(await s.h.walkTo((px, py) => t.tiles.includes(`${px},${py}`), t.name, { allowWarpAtGoal: true })).toBe(true);
      // Stepping on a warp leaves the map (or already stands there); come back for the next target.
      if (s.h.mapManager.getCurrentMap()!.id === mapId) {
        expect(t.tiles).toContain(`${s.h.player.x},${s.h.player.y}`);
      }
      s.h.mapManager.setCurrentMap(mapId);
      s.boulders.forEach((b, i) => Object.assign(b, { x: home[i][0], y: home[i][1] }));
      s.place(x, y);
    }
  });

  it.each(MAPS)('%s: no sequence of pushes can seal the player away from the exits for good', (mapId) => {
    const s = setup(mapId);
    const exits = s.map.warps!.map((w) => `${w.x},${w.y}`);
    for (const w of s.map.warps!) {
      const trapped: string[] = [];
      s.search({ x: w.x, y: w.y }, () => {
        // Further pushes are allowed: a way out exists if any push sequence from here reaches an exit.
        const here = { x: s.h.player.x, y: s.h.player.y };
        const layout = s.boulders.map((b) => `${b.x},${b.y}`).join(' ');
        let out = false;
        s.search(here, () => (out = s.canReach(exits)));
        if (!out) trapped.push(`${layout} @ ${here.x},${here.y}`);
        return false;
      });
      expect(trapped, `${mapId} from ${w.x},${w.y}`).toEqual([]);
    }
  });

  it('slowpoke_well_b1f: with Surf, the ladder and the exit stay connected before and after the well is cleared', () => {
    for (const cleared of [false, true]) {
      const s = setup('slowpoke_well_b1f');
      if (cleared) s.h.storyFlags.add('slowpoke_well_cleared');
      s.h.activeNpcCache.invalidateAll();
      const npcs = s.h.getActiveMapNpcs('slowpoke_well_b1f');
      const seen = new Set(['17,15']);
      for (const key of seen) {
        const [x, y] = key.split(',').map(Number);
        for (const d of DIRS) {
          const nx = x + DELTA[d][0];
          const ny = y + DELTA[d][1];
          if (nx < 0 || ny < 0 || nx >= s.map.width || ny >= s.map.height) continue;
          // 0 floor, 2 grass, 3 water (Surf)
          if (![0, 2, 3].includes(s.map.collisionGrid[ny * s.map.width + nx])) continue;
          if (!npcs.some((n) => n.x === nx && n.y === ny)) seen.add(`${nx},${ny}`);
        }
      }
      expect(npcs.filter(isBoulder).map((b) => [b.x, b.y])).toEqual([[3, 2]]);
      expect(seen.has('7,11'), `ladder, cleared=${cleared}`).toBe(true);
    }
  });

  it.each(BOULDERS)('$mapId ($x, $y) is back in place after leaving and re-entering', ({ mapId, x, y }) => {
    const s = setup(mapId);
    const b = s.boulders.find((n) => n.x === x && n.y === y)!;
    Object.assign(b, { x: x + 1, y });
    OverworldWarpAndMapTransitionController.resetMapNpcsToOrigin(
      { npcsByMap: s.h.npcsByMap, storyFlags: s.h.storyFlags, defeatedTrainers: s.h.defeatedTrainers, activeNpcCache: s.h.activeNpcCache } as any,
      mapId
    );
    expect([b.x, b.y]).toEqual([x, y]);
  });
});
