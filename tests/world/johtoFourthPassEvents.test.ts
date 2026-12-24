/**
 * Fourth Johto pass over the original maps: every moved or added person is reached with a
 * real KeyZ press through OverworldTouchAndKeyController, the NPC router and FieldObstacleDispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getNpcsForMap } from '../../src/world/npcData';
import { createOriginalFourthPassJohtoNpcs } from '../../src/world/npcs/originalFourthPassJohtoNpcs';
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

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

/** Story state during the Rocket takeover. */
const TAKEOVER = ['pryce_defeated'];

/** mapId, npcId, original x, y */
const MOVED: Array<[string, string, number, number]> = [
  ['cianwood_gym', 'leader_chuck', 4, 1],
  ['mahogany_gym', 'mahogany_gym_pryce_0', 5, 3],
  ['mahogany_gym', 'mahogany_gym_beauty_1', 4, 6],
  ['mahogany_gym', 'mahogany_gym_rocker_2', 0, 17],
  ['mahogany_gym', 'mahogany_gym_beauty_3', 9, 17],
  ['mahogany_gym', 'mahogany_gym_rocker_4', 5, 9],
  ['mahogany_gym', 'mahogany_gym_rocker_5', 2, 4],
  ['route_37', 'psychic_greg', 6, 6],
  ['route_37', 'twins_ann_anne_left', 6, 12],
  ['burned_tower_b1f', 'burned_raikou', 7, 3],
  ['burned_tower_b1f', 'beasts', 10, 4],
  ['route_36_national_park_gate', 'gate_guard', 3, 2],
  ['violet_city', 'earl', 13, 16],
  ['azalea_town', 'azalea_slowpoke', 18, 9],
  ['goldenrod_underground_warehouse', 'real_director_warehouse', 12, 8],
  ['goldenrod_underground', 'pokemaniac_donald', 2, 6],
  ['goldenrod_underground', 'bitter_merchant', 7, 21],
  ['goldenrod_underground', 'bargain_merchant', 7, 11],
  ['goldenrod_underground', 'older_haircut_brother', 7, 14],
  ['goldenrod_underground', 'younger_haircut_brother', 7, 15],
];

/** The story flag that brings each gated person out; everyone else is there on a new game. */
const GATES: Array<[RegExp, string]> = [
  [/^after_tower_/, 'radio_tower_liberated'],
  [/^after_well_|^azalea_slowpoke$/, 'slowpoke_well_cleared'],
  [/^after_beasts_/, 'beasts_awakened'],
  [/^after_egg_/, 'HAS_MYSTERY_EGG'],
  [/^after_squirtbottle_/, 'has_squirtbottle'],
  [/^after_unown_dex_/, 'unown_dex_upgraded'],
  [/^after_puzzle_/, 'EVENT_SOLVED_KABUTO_PUZZLE'],
  [/^real_director_/, 'fake_director_defeated'],
];
const flagsFor = (id: string) => new Set(GATES.filter(([re]) => re.test(id)).map(([, flag]) => flag));

function pressZAt(mapId: string, x: number, y: number, flags: Set<string>, counter = false) {
  const map = readMap(mapId);
  const people = getNpcsForMap(mapId, flags);
  const taken = new Set(people.map((n) => `${n.x},${n.y}`));
  let stand: { x: number; y: number; direction: Direction } | null = null;
  // A counter person is talked to from two tiles away first: the near side can be their own booth.
  for (const distance of counter ? [2, 1] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const px = x - dx * distance;
      const py = y - dy * distance;
      // Across a counter: the tile between must be the counter, not another person.
      const blocked = distance === 2 && taken.has(`${x - dx},${y - dy}`);
      if (!stand && !blocked && walkable(map, px, py) && !taken.has(`${px},${py}`)) stand = { x: px, y: py, direction };
    }
  }
  if (!stand) return null;

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
  });
  const shown: string[] = [];
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const noop = vi.fn();
  const inventory: any = { badges: [], items: {}, tms: [], keyItems: [], money: 0 };
  const ctx: any = {
    player,
    mapManager,
    storyFlags: flags,
    playerName: 'GOLD',
    playerParty: [],
    defeatedTrainers: new Set(),
    openDialogue: (pages: string[]) => shown.push(...pages),
    inventory,
    npcsByMap: {},
    audioManager: { playSfx: noop },
    missionManager: { checkStoryFlags: noop, completeMission: noop, startMission: noop },
    overworldItemManager: new OverworldItemManager(),
    saveCurrentGame: noop,
    showToast: noop,
    triggerBattle: noop,
    buildTrainerTeamInstances: (t: any) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: noop,
    triggerBeastsAwakeningCutscene: noop,
    getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  let dispatched: string | undefined;
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => false,
    advanceDialogue: () => {},
    onInteract: () => {
      const [, dx, dy] = DIRS.find((d) => d[0] === player.direction)!;
      let target = people.find((n) => n.x === player.x + dx && n.y === player.y + dy);
      target ??= people.find((n) => n.talkAcrossCounter && n.x === player.x + 2 * dx && n.y === player.y + 2 * dy);
      if (target) {
        dispatched = target.id;
        router.dispatch(target, map, ctx);
      } else {
        FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, player.x + dx, player.y + dy);
      }
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { dispatched, shown, inventory };
}

describe('Fourth Johto pass over original map events', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('every moved person stands on the original tile and answers KeyZ', () => {
    const problems: string[] = [];
    for (const [mapId, npcId, x, y] of MOVED) {
      const set = flagsFor(npcId);
      const npc = getNpcsForMap(mapId, set).find((n) => n.id === npcId);
      if (!npc || npc.x !== x || npc.y !== y || !walkable(readMap(mapId), x, y)) {
        problems.push(`${mapId} ${npcId}: at (${npc?.x},${npc?.y}), expected walkable (${x},${y})`);
        continue;
      }
      const result = pressZAt(mapId, x, y, set, !!npc.talkAcrossCounter);
      if (result?.dispatched !== npcId) problems.push(`${mapId} ${npcId}: KeyZ dispatched ${result?.dispatched}`);
    }
    expect(problems).toEqual([]);
  });

  it('every added person answers KeyZ with their original text', () => {
    const added = Object.entries(createOriginalFourthPassJohtoNpcs()).flatMap(([mapId, list]) =>
      list.map((npc) => ({ mapId, npc }))
    );
    expect(added.length).toBe(31);
    const problems: string[] = [];
    for (const { mapId, npc } of added) {
      const result = pressZAt(mapId, npc.x, npc.y, flagsFor(npc.id), !!npc.talkAcrossCounter);
      const first = (npc.challengePages ?? npc.pages)![0];
      if (result?.dispatched !== npc.id) problems.push(`${mapId} ${npc.id}: KeyZ dispatched ${result?.dispatched}`);
      else if (!result.shown.join(' ').includes(first)) problems.push(`${mapId} ${npc.id}: showed ${result.shown[0]}`);
    }
    expect(problems).toEqual([]);
  });

  it('every moved or added person can be walked up to from a warp', () => {
    const everyone = [
      ...MOVED.map(([mapId, id, x, y]) => ({ mapId, id, x, y })),
      ...Object.entries(createOriginalFourthPassJohtoNpcs()).flatMap(([mapId, list]) =>
        list.map(({ id, x, y }) => ({ mapId, id, x, y }))
      ),
    ];
    const problems: string[] = [];
    for (const { mapId, id, x, y } of everyone) {
      const map = readMap(mapId);
      if (!map.warps?.length) continue;
      const people = getNpcsForMap(mapId, flagsFor(id));
      const solid = new Set(
        people
          .filter((n) => (!n.movementType || n.movementType === 'STILL') && n.spriteType !== 'boulder')
          .map((n) => `${n.x},${n.y}`)
      );
      const seen = new Set<string>();
      const stack: Array<[number, number]> = map.warps.map((w) => [w.x, w.y]);
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        if (seen.has(`${cx},${cy}`)) continue;
        seen.add(`${cx},${cy}`);
        for (const [, dx, dy] of DIRS) {
          const [nx, ny] = [cx + dx, cy + dy];
          const water = nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.collisionGrid[ny * map.width + nx] === 3;
          if (!solid.has(`${nx},${ny}`) && (water || walkable(map, nx, ny))) stack.push([nx, ny]);
        }
      }
      const npc = people.find((n) => n.id === id);
      const reached = DIRS.some(
        ([, dx, dy]) =>
          seen.has(`${x + dx},${y + dy}`) || (npc?.talkAcrossCounter && seen.has(`${x + 2 * dx},${y + 2 * dy}`))
      );
      if (npc && !reached) problems.push(`${mapId} ${id}: no reachable tile next to (${x},${y})`);
    }
    expect(problems).toEqual([]);
  });

  it('people who arrive with a story flag are absent before it and present after it', () => {
    const gated = [
      ...MOVED.map(([mapId, id]) => ({ mapId, id })),
      ...Object.entries(createOriginalFourthPassJohtoNpcs()).flatMap(([mapId, list]) => list.map(({ id }) => ({ mapId, id }))),
    ].filter(({ id }) => flagsFor(id).size > 0);
    expect(gated.length).toBe(15);
    for (const { mapId, id } of gated) {
      // The old Azalea Slowpoke and the Director already had their own gates.
      expect(getNpcsForMap(mapId, new Set()).some((n) => n.id === id), `${id} before`).toBe(false);
      expect(getNpcsForMap(mapId, flagsFor(id)).some((n) => n.id === id), `${id} after`).toBe(true);
    }
  });

  it('townspeople hide for the Rocket takeover, tourists after a puzzle, the scout after the tower', () => {
    const ids = (mapId: string, flags: string[]) => getNpcsForMap(mapId, new Set(flags)).map((n) => n.id);
    const civilians = (mapId: string, flags: string[]) => ids(mapId, flags).filter((id) => id.startsWith('origciv_')).length;
    for (const [mapId, count] of [['goldenrod_city', 7], ['radio_tower_1f', 4]] as const) {
      expect(civilians(mapId, [])).toBe(count);
      expect(civilians(mapId, TAKEOVER)).toBe(0);
      expect(civilians(mapId, [...TAKEOVER, 'radio_tower_liberated'])).toBe(count);
    }
    expect(ids('goldenrod_city', TAKEOVER)).toContain('goldenrod_rocket_scout');
    expect(ids('goldenrod_city', ['radio_tower_liberated'])).not.toContain('goldenrod_rocket_scout');
    expect(ids('ruins_of_alph_inner_chamber', []).filter((id) => id.startsWith('ruins_tourist_'))).toHaveLength(3);
    for (const puzzle of ['KABUTO', 'OMANYTE', 'AERODACTYL', 'HO_OH']) {
      expect(ids('ruins_of_alph_inner_chamber', [`EVENT_SOLVED_${puzzle}_PUZZLE`])).toEqual([]);
    }
  });
});
