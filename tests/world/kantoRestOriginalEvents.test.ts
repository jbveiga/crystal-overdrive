/**
 * The rest of Kanto (Vermilion, Lavender, Fuchsia, Power Plant, Kanto routes): every person, trainer and sign added
 * from the original maps, reached with real key presses through the real NPC router and field dispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createOriginalKantoRestNpcs } from '../../src/world/npcs/originalKantoRestNpcs';
import { getNpcsForMap, npcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const added = createOriginalKantoRestNpcs();
const addedList = Object.entries(added).flatMap(([mapId, list]) => list.map((npc) => ({ mapId, npc })));
const addedSet = new Set(addedList.map((a) => a.npc.id));

const SIGNS: Record<string, string> = {
  fuchsia_city: '13,15 17,5 20,27 21,15 25,15 27,29 5,29 6,13', lavender_town: '11,3 15,13 15,7 2,5 3,9 6,5',
  lavender_speech_house: '0,1 1,1', pokemon_fan_club: '7,0 9,0',
  power_plant: '0,1 1,1', route_10_south: '5,3', route_11: '3,7', route_12: '11,27 13,9',
  route_13: '17,13 29,13 41,11', route_15: '19,9', route_18: '9,5', route_19: '11,1 11,13', route_20: '37,11',
  route_28_steel_wing_house: '0,1 1,1', safari_zone_wardens_home: '0,1 1,1 7,0 9,0',
  vermilion_city: '10,5 22,13 25,3 27,15 33,9 5,13 5,19', vermilion_fishing_house: '3,0',
  vermilion_magnet_train_house: '0,1 1,1',
};
const signList = Object.entries(SIGNS).flatMap(([mapId, s]) =>
  s.split(' ').map((p) => ({ mapId, x: Number(p.split(',')[0]), y: Number(p.split(',')[1]) }))
);

/** Texts the vendored map files do not contain: the jumpstd texts they only name. */
const OTHER_ORIGINAL = [
  'A whole collection of POKéMON picture books!', "It's full of difficult books.",
  'POKéMON magazines… POKéMON PAL,', 'POKéMON HANDBOOK, POKéMON GRAPH…',
  'Heal Your POKéMON! POKéMON CENTER', 'For All Your POKéMON Needs', 'POKéMON MART',
  '1F RECEPTION 2F SALES', '3F PERSONNEL 4F PRODUCTION', "5F DIRECTOR'S OFFICE",
];
const letters = (s: string) =>
  s.replace(/#MON/g, 'POKéMON').replace(/#/g, 'POKé').replace(/[^A-Za-zé0-9]/g, '');
const originalText = letters(
  fs.readdirSync(path.join(ROOT, 'scripts/pokecrystal_raw'))
    .filter((f) => /^maps__.*\.asm$/.test(f))
    .map((f) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', f), 'utf8'))
    .map((asm) => [...asm.matchAll(/^\s*(?:text|line|cont|para)\s+"(.*)"/gm)].map((m) => m[1].replace(/@/g, '')).join(' '))
    .join(' ')
);
const isOriginal = (page: string) => OTHER_ORIGINAL.includes(page) || originalText.includes(letters(page));

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
const walkable = (m: MapData, x: number, y: number, tiles = [0, 2]) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && tiles.includes(m.collisionGrid[y * m.width + x]);

/** A tile next to (x, y) the player can talk from. */
function standAt(map: MapData, x: number, y: number) {
  const taken = new Set(getNpcsForMap(map.id, new Set()).map((n) => `${n.x},${n.y}`));
  for (const [direction, dx, dy] of DIRS) {
    const px = x - dx;
    const py = y - dy;
    if (walkable(map, px, py) && !taken.has(`${px},${py}`)) return { x: px, y: py, direction };
  }
  return null;
}

/** Presses Z like the player until the dialogue closes; returns every page shown. Mirrors main.ts handleInteract. */
function playerTalks(map: MapData, stand: { x: number; y: number; direction: Direction }, flags = new Set<string>(), extra: object = {}) {
  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn) });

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
    ...extra,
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

/** Talks to the added person with this id. */
function meet(id: string, flags = new Set<string>(), extra: object = {}) {
  const { mapId, npc } = addedList.find((a) => a.npc.id === id)!;
  const map = readMap(mapId);
  return playerTalks(map, standAt(map, npc.x, npc.y)!, flags, extra);
}

describe('Original people and signs in the rest of Kanto', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('every added person says the original text when the player presses Z next to them', () => {
    const problems: string[] = [];
    const talkers = addedList.filter((a) => a.npc.action !== 'TRAINER_BATTLE');
    for (const { mapId, npc } of talkers) {
      expect(meet(npc.id).talk(), `${mapId} ${npc.id}`).toEqual(npc.pages);
      // The radio tower's own file is not vendored.
      if (mapId !== 'lavender_radio_tower_1f') problems.push(...npc.pages!.filter((p) => !isOriginal(p)));
    }
    expect(problems).toEqual([]);
  });

  it.each([
    ['route_12_fisher_barney', 5, ['gyarados:30', 'gyarados:30', 'gyarados:30']],
    ['route_12_fisher_stephen', 1, ['magikarp:25', 'magikarp:25', 'qwilfish:31', 'tentacruel:31']],
    ['route_12_fisher_kyle', 3, ['seaking:28', 'poliwhirl:31', 'seaking:31']],
    ['route_21_fisher_arnold', 1, ['tentacruel:34']],
  ])('%s challenges with the original party, then says the after-battle text', (id, sight, party) => {
    const npc = addedList.find((a) => a.npc.id === id)!.npc;
    expect(npc.visionRange).toBe(sight);
    const game = meet(id);
    expect(game.talk()).toEqual(npc.challengePages);
    expect(game.triggerBattle.mock.calls[0][1].trainerTeam.map((p: any) => `${p.speciesId ?? p.species?.id}:${p.level}`))
      .toEqual(party);
    const after = game.talk();
    expect(after).toEqual(npc.pages);
    expect([...npc.challengePages!, ...npc.defeatPages!, ...after].filter((p) => !isOriginal(p))).toEqual([]);
  });

  it('the pacing and wandering people move as in the original', () => {
    const moves = Object.fromEntries(addedList.map((a) => [a.npc.id, a.npc.movementType]));
    expect(moves.power_plant_gym_guide_7_2).toBe('WALK_LEFT_RIGHT');
    expect(moves.lavender_radio_tower_super_nerd_1_3).toBe('WANDER');
  });

  it('the Power Plant staff change their lines with the generator quest', () => {
    const lines = (id: string, flag?: string) => meet(id, new Set(flag ? [flag] : [])).talk();
    const officer = 'power_plant_officer_4_14';
    expect(lines(officer, 'EVENT_LEARNED_ABOUT_MACHINE_PART')).toEqual(['Could I ask for your cooperation?']);
    for (const id of [officer, 'power_plant_officer_9_3', 'power_plant_gym_guide_6_11', 'power_plant_gym_guide_7_2']) {
      const restored = lines(id, 'power_plant_restored');
      expect(restored, id).not.toEqual(lines(id));
      expect(restored.every(isOriginal), restored.join(' ')).toBe(true);
    }
  });

  it('every added sign opens with the original text', () => {
    const problems: string[] = [];
    for (const { mapId, x, y } of signList) {
      const map = readMap(mapId);
      const stand = standAt(map, x, y);
      const shown = stand ? playerTalks(map, stand).talk() : [];
      if (!shown.length || !shown.every(isOriginal) || /[<{#]/.test(shown.join(' '))) {
        problems.push(`${mapId} ${x},${y}: ${JSON.stringify(shown)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('leaves every door, person, sign and item as reachable as before', () => {
    const problems: string[] = [];
    const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8')).byMap;
    for (const mapId of Object.keys(added)) {
      const map = readMap(mapId);
      const mine = new Set(added[mapId].map((n) => `${n.x},${n.y}`));
      const flood = (start: [number, number], blocked: Set<string>, tiles?: number[]) => {
        const seen = new Set<string>([start.join(',')]);
        const stack = [start];
        while (stack.length) {
          const [x, y] = stack.pop()!;
          for (const [, dx, dy] of DIRS) {
            const k = `${x + dx},${y + dy}`;
            if (seen.has(k) || blocked.has(k) || !walkable(map, x + dx, y + dy, tiles)) continue;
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
        (t.name === 'door' && seen.has(`${t.x},${t.y}`)) || DIRS.some(([, dx, dy]) => seen.has(`${t.x + dx},${t.y + dy}`));
      const starts: [number, number][] = map.warps.map((w) => [w.x, w.y]);
      for (let x = 0; x < map.width; x++) starts.push([x, 0], [x, map.height - 1]);
      for (let y = 0; y < map.height; y++) starts.push([0, y], [map.width - 1, y]);
      const open = starts.filter(([x, y]) => walkable(map, x, y) && !mine.has(`${x},${y}`));
      // People who were already there do not count as walls: they may be story gates.
      for (const s of open) {
        const before = flood(s, new Set());
        const after = flood(s, mine);
        // The radio tower officer guards the stairs cell 15,0, as in the original ("you can only tour the ground floor").
        const guarded = mapId === 'lavender_radio_tower_1f' ? '15,0' : '';
        if (s.join(',') === guarded) continue;
        const lost = [...before].filter((k) => !after.has(k) && !mine.has(k) && k !== guarded);
        if (lost.length) problems.push(`${mapId}: from ${s} lose ${lost.slice(0, 5)}`);
        for (const t of targets) if (reaches(before, t) && !reaches(after, t)) problems.push(`${mapId}: from ${s} lose ${t.name} ${t.x},${t.y}`);
      }
      for (const n of added[mapId]) {
        // Water counts here: the Route 21 fisher stands on an islet the player surfs to.
        const fromDoor = starts.filter(([x, y]) => walkable(map, x, y, [0, 2, 3])).some((s) => reaches(flood(s, mine, [0, 2, 3]), { name: n.id, x: n.x, y: n.y }));
        if (!fromDoor) problems.push(`${mapId}: ${n.id} cannot be walked to`);
        if (map.warps.some((w) => w.x === n.x && w.y === n.y)) problems.push(`${mapId}: ${n.id} stands on a warp`);
        if (others.some((o) => o.x === n.x && o.y === n.y)) problems.push(`${mapId}: ${n.id} stands on another person`);
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});
