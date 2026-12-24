/**
 * Nine sea trainers on Routes 19, 20 and 21: positions, original teams, sight, text,
 * water-only reachability, non-blocking path checks, and one sight-triggered battle.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createOriginalKantoSeaNpcs } from '../../src/world/npcs/originalKantoSeaNpcs';
import { getNpcsForMap, npcsByMap } from '../../src/world/npcData';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const added = createOriginalKantoSeaNpcs();
const addedList = Object.entries(added).flatMap(([mapId, list]) => list.map((npc) => ({ mapId, npc })));
const addedSet = new Set(addedList.map((a) => a.npc.id));

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
const tileAt = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height ? m.collisionGrid[y * m.width + x] : 1;

const letters = (s: string) =>
  s.replace(/#MON/g, 'POKéMON').replace(/#/g, 'POKé').replace(/[^A-Za-zé0-9]/g, '');
const originalMapText = (route: 'Route19' | 'Route20' | 'Route21') =>
  letters(
    [...fs.readFileSync(path.join(ROOT, `scripts/pokecrystal_raw/maps__${route}.asm`), 'utf8')
      .matchAll(/^\s*(?:text|line|cont|para)\s+"(.*)"/gm)]
      .map((m) => m[1].replace(/@/g, ''))
      .join(' ')
  );
const routeText: Record<string, string> = {
  route_19: originalMapText('Route19'),
  route_20: originalMapText('Route20'),
  route_21: originalMapText('Route21'),
};

function standOnWaterNextTo(map: MapData, x: number, y: number) {
  const taken = new Set(getNpcsForMap(map.id, new Set()).map((n) => `${n.x},${n.y}`));
  for (const [direction, dx, dy] of DIRS) {
    const px = x - dx;
    const py = y - dy;
    if (tileAt(map, px, py) === 3 && !taken.has(`${px},${py}`)) return { x: px, y: py, direction };
  }
  return null;
}

function playerTalks(map: MapData, stand: { x: number; y: number; direction: Direction }, flags = new Set<string>()) {
  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
  });

  const shown: string[] = [];
  let queue: string[] = [];
  let done: (() => void) | undefined;
  const openDialogue = (pages: string[], _speaker?: string, onComplete?: () => void) => {
    queue = [...pages];
    done = onComplete;
    shown.push(queue[0]);
  };
  const triggerBattle = vi.fn();
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(map.id);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const ctx: any = {
    player, mapManager, storyFlags: flags, playerName: 'GOLD', playerParty: [], defeatedTrainers: new Set<string>(),
    inventory: { items: {}, badges: [], tms: [], money: 0 }, openDialogue,
    overworldItemManager: new OverworldItemManager(), saveCurrentGame: () => {}, showToast: () => {}, triggerBattle,
    buildTrainerTeamInstances: (t: GridEntity) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: () => {}, getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  const onInteract = () => {
    const [, dx, dy] = DIRS.find((d) => d[0] === player.direction)!;
    const target = getNpcsForMap(map.id, flags).find((e) => e.x === player.x + dx && e.y === player.y + dy);
    if (target) router.dispatch(target, map, ctx);
    else FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, player.x + dx, player.y + dy);
  };
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => queue.length > 0,
    advanceDialogue: () => {
      queue.shift();
      if (queue.length) shown.push(queue[0]);
      else done?.();
    },
    onInteract,
  } as any);
  (controller as any).setupControls();
  const pressZ = () => listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  const talk = () => {
    shown.length = 0;
    pressZ();
    for (let i = 0; i < 40 && queue.length; i++) pressZ();
    return [...shown];
  };
  return { talk, triggerBattle, ctx };
}

describe('Kanto sea trainers (Routes 19, 20 and 21)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const expectedTable: Array<[string, string, number, number, Direction, string, number, string[]]> = [
    ['route_19', 'route_19_swimmerf_dawn', 9, 23, 'LEFT', 'STILL', 0, ['seaking:34']],
    ['route_19', 'route_19_swimmerm_harold', 13, 28, 'DOWN', 'SPINRANDOM', 3, ['remoraid:32', 'seadra:30']],
    ['route_19', 'route_19_swimmerm_jerome', 11, 17, 'DOWN', 'SPINRANDOM', 3, ['seadra:26', 'tentacool:28', 'tentacruel:30', 'goldeen:28']],
    ['route_19', 'route_19_swimmerm_tucker', 8, 23, 'UP', 'STILL', 0, ['shellder:30', 'cloyster:34']],
    ['route_20', 'route_20_swimmerf_nicole', 52, 8, 'DOWN', 'SPINRANDOM', 3, ['marill:29', 'marill:29', 'lapras:32']],
    ['route_20', 'route_20_swimmerf_lori', 45, 13, 'DOWN', 'SPINRANDOM', 3, ['starmie:32', 'starmie:32']],
    ['route_20', 'route_20_swimmerm_cameron', 12, 13, 'DOWN', 'SPINRANDOM', 3, ['marill:34']],
    ['route_21', 'route_21_swimmerf_nikki', 11, 16, 'DOWN', 'SPINRANDOM', 3, ['seel:28', 'seel:28', 'seel:28', 'dewgong:28']],
    ['route_21', 'route_21_swimmerm_seth', 2, 30, 'RIGHT', 'STILL', 4, ['quagsire:29', 'octillery:29', 'quagsire:32']],
  ];

  it('adds exactly nine sea trainers on water tiles', () => {
    expect(addedList).toHaveLength(9);
    for (const [mapId, id, x, y, dir, move, sight, party] of expectedTable) {
      const npc = getNpcsForMap(mapId, new Set()).find((n) => n.id === id);
      expect(npc, id).toBeDefined();
      expect(npc!.x).toBe(x);
      expect(npc!.y).toBe(y);
      expect(npc!.direction).toBe(dir);
      expect(npc!.movementType).toBe(move);
      expect(npc!.visionRange).toBe(sight);
      expect(npc!.trainerTeam?.map((p) => `${p.speciesId}:${p.level}`)).toEqual(party);
      const map = readMap(mapId);
      expect(tileAt(map, x, y), `${mapId} ${id} must stand on water`).toBe(3);
    }
  });

  it.each(expectedTable)(
    '%s %s challenges with original text and team on key press, then says after-battle text',
    (mapId, id, x, y, _dir, _move, _sight, party) => {
      const map = readMap(mapId);
      const npc = getNpcsForMap(mapId, new Set()).find((n) => n.id === id)!;
      const stand = standOnWaterNextTo(map, x, y);
      expect(stand, `${id} must be approachable by surfing`).not.toBeNull();

      const game = playerTalks(map, stand!);
      expect(game.talk()).toEqual(npc.challengePages);
      expect(game.triggerBattle).toHaveBeenCalledTimes(1);
      expect(game.triggerBattle.mock.calls[0][1].trainerTeam.map((p: any) => `${p.speciesId ?? p.species?.id}:${p.level}`))
        .toEqual(party);

      // Defeat and talk again for after-battle dialogue
      game.ctx.defeatedTrainers.add(npc.trainerId!);
      expect(game.talk()).toEqual(npc.pages);

      // Every dialogue line comes from the original map .asm
      const asmText = routeText[mapId];
      for (const line of [...(npc.challengePages ?? []), ...(npc.defeatPages ?? []), ...(npc.pages ?? [])]) {
        expect(asmText, `${id}: "${line}"`).toContain(letters(line));
      }
    }
  );

  it('none of the nine sea trainers blocks a path on Routes 19, 20 or 21', () => {
    const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8')).byMap;
    const problems: string[] = [];

    for (const mapId of ['route_19', 'route_20', 'route_21']) {
      const map = readMap(mapId);
      const mine = new Set(added[mapId].map((n) => `${n.x},${n.y}`));
      const walkableSurf = (x: number, y: number) => [0, 2, 3].includes(tileAt(map, x, y));
      const flood = (start: [number, number], blocked: Set<string>) => {
        const seen = new Set<string>([start.join(',')]);
        const stack = [start];
        while (stack.length) {
          const [x, y] = stack.pop()!;
          for (const [, dx, dy] of DIRS) {
            const k = `${x + dx},${y + dy}`;
            if (seen.has(k) || blocked.has(k) || !walkableSurf(x + dx, y + dy)) continue;
            seen.add(k);
            stack.push([x + dx, y + dy]);
          }
        }
        return seen;
      };

      const others = (npcsByMap[mapId] ?? []).filter((n) => !addedSet.has(n.id));
      const targets = [
        ...map.warps.map((w) => ({ name: 'door', x: w.x, y: w.y })),
        ...others.map((n) => ({ name: n.id, x: n.x, y: n.y })),
        ...(map.bgEvents ?? []).map((b) => ({ name: 'sign', x: b.x, y: b.y })),
        ...(items[mapId]?.itemBalls ?? []).map((i: { x: number; y: number }) => ({ name: 'item', x: i.x, y: i.y })),
      ];
      const reaches = (seen: Set<string>, t: { name: string; x: number; y: number }) =>
        (t.name === 'door' && seen.has(`${t.x},${t.y}`)) ||
        DIRS.some(([, dx, dy]) => seen.has(`${t.x + dx},${t.y + dy}`));

      const starts: [number, number][] = map.warps.map((w) => [w.x, w.y]);
      for (let x = 0; x < map.width; x++) starts.push([x, 0], [x, map.height - 1]);
      for (let y = 0; y < map.height; y++) starts.push([0, y], [map.width - 1, y]);
      const open = starts.filter(([x, y]) => walkableSurf(x, y) && !mine.has(`${x},${y}`));

      for (const s of open) {
        const before = flood(s, new Set());
        const after = flood(s, mine);
        const lost = [...before].filter((k) => !after.has(k) && !mine.has(k));
        if (lost.length) problems.push(`${mapId}: from ${s} lose ${lost.slice(0, 5)}`);
        for (const t of targets) {
          if (reaches(before, t) && !reaches(after, t)) {
            problems.push(`${mapId}: from ${s} lose ${t.name} ${t.x},${t.y}`);
          }
        }
      }

      for (const n of added[mapId]) {
        const reachable = open.some((s) => reaches(flood(s, mine), { name: n.id, x: n.x, y: n.y }));
        if (!reachable) problems.push(`${mapId}: ${n.id} cannot be surfed to`);
        // Cannot be reached on foot alone (tiles 0/2)
        const floodLand = (start: [number, number]) => {
          const seen = new Set<string>([start.join(',')]);
          const stack = [start];
          while (stack.length) {
            const [x, y] = stack.pop()!;
            for (const [, dx, dy] of DIRS) {
              const k = `${x + dx},${y + dy}`;
              if (seen.has(k) || mine.has(k) || ![0, 2].includes(tileAt(map, x + dx, y + dy))) continue;
              seen.add(k);
              stack.push([x + dx, y + dy]);
            }
          }
          return seen;
        };
        const landStarts = starts.filter(([x, y]) => [0, 2].includes(tileAt(map, x, y)));
        const onFoot = landStarts.some((s) => reaches(floodLand(s), { name: n.id, x: n.x, y: n.y }));
        if (onFoot) problems.push(`${mapId}: ${n.id} is reachable on foot without surfing`);
      }
    }

    expect([...new Set(problems)]).toEqual([]);
  });

  it('triggers Swimmer Seth battle through line-of-sight across water', () => {
    const map = readMap('route_21');
    const npcs = createOriginalKantoSeaNpcs().route_21;
    const getTile = (x: number, y: number) => tileAt(map, x, y);

    const makePlayer = (x: number, y: number): GridEntity => ({
      id: 'player', x, y, visualX: x, visualY: y, startX: x, startY: y, targetX: x, targetY: y,
      direction: 'LEFT', isMoving: false, moveProgress: 0, spriteType: 'player',
    });

    // Seth is at (2, 30) facing RIGHT with visionRange 4 -> spots player at (3..6, 30)
    const spotted = GridPhysics.checkTrainerLineOfSight(makePlayer(5, 30), npcs, new Set(), getTile);
    expect(spotted?.id).toBe('route_21_swimmerm_seth');
    expect(spotted?.trainerTeam?.map((p) => `${p.speciesId}:${p.level}`)).toEqual([
      'quagsire:29', 'octillery:29', 'quagsire:32',
    ]);

    // Sight triggers the battle through the real NPC interaction router
    const triggerBattle = vi.fn();
    const router = createDefaultNpcInteractionRouter();
    const ctx: any = {
      player: makePlayer(5, 30),
      mapManager: { getCurrentMap: () => map },
      storyFlags: new Set<string>(),
      playerName: 'GOLD',
      playerParty: [],
      defeatedTrainers: new Set<string>(),
      inventory: { items: {}, badges: [], tms: [], money: 0 },
      openDialogue: (_pages: string[], _speaker?: string, onComplete?: () => void) => onComplete?.(),
      overworldItemManager: new OverworldItemManager(),
      saveCurrentGame: () => {},
      showToast: () => {},
      triggerBattle,
      buildTrainerTeamInstances: (t: GridEntity) => BattleController.buildTrainerTeamInstances(t),
      handleTrainerDefeatRewards: () => {},
      getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
    };
    router.dispatch(spotted!, map, ctx);
    expect(triggerBattle).toHaveBeenCalledTimes(1);
    expect(triggerBattle.mock.calls[0][1].trainerTeam.map((p: any) => `${p.speciesId ?? p.species?.id}:${p.level}`))
      .toEqual(['quagsire:29', 'octillery:29', 'quagsire:32']);

    // Out of sight range at (7, 30)
    expect(GridPhysics.checkTrainerLineOfSight(makePlayer(7, 30), npcs, new Set(), getTile)).toBeNull();

    // Already defeated -> no sight trigger
    expect(
      GridPhysics.checkTrainerLineOfSight(makePlayer(5, 30), npcs, new Set(['route_21_swimmerm_seth']), getTile)
    ).toBeNull();
  });
});
