/**
 * Fifth Johto pass over the original maps: every added or moved person, Pokémon and scenery
 * object is talked to with a real KeyZ press through OverworldTouchAndKeyController and the
 * NPC router, on the real map files.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getNpcsForMap } from '../../src/world/npcData';
import { createOriginalFifthPassJohtoNpcs } from '../../src/world/npcs/originalFifthPassJohtoNpcs';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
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

/** The story flags that bring each gated object out; everyone else is there on a new game. */
const flagsFor = (id: string): string[] => {
  if (id === 'after_tower_ben') return ['radio_tower_liberated'];
  if (id.startsWith('tin_tower_1f_')) return ['has_clear_bell'];
  return [];
};

const MOVED: Array<[string, string, number, number]> = [['radio_tower_2f', 'buena', 14, 5]];
const everyone = () => [
  ...Object.entries(createOriginalFifthPassJohtoNpcs()).flatMap(([mapId, list]) =>
    list.map((n) => [mapId, n.id!, n.x, n.y] as [string, string, number, number])
  ),
  ...MOVED,
];

function pressZ(mapId: string, id: string, defeated = new Set<string>()) {
  const map = readMap(mapId);
  const flags = new Set(flagsFor(id));
  const people = getNpcsForMap(mapId, flags);
  const npc = people.find((n) => n.id === id)!;
  const taken = new Set(people.map((n) => `${n.x},${n.y}`));
  const side = DIRS.find(
    ([, dx, dy]) => walkable(map, npc.x - dx, npc.y - dy) && !taken.has(`${npc.x - dx},${npc.y - dy}`)
  );
  if (!side) throw new Error(`${mapId} ${id}: no open side at ${npc.x},${npc.y}`);
  const [direction, dx, dy] = side;
  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
  });
  const shown: string[] = [];
  const triggerBattle = vi.fn();
  const noop = vi.fn();
  const player = { x: npc.x - dx, y: npc.y - dy, direction };
  const router = createDefaultNpcInteractionRouter();
  const ctx: any = {
    player,
    storyFlags: flags,
    playerName: 'GOLD',
    playerParty: [],
    defeatedTrainers: defeated,
    inventory: { badges: [], items: {}, balls: {}, tms: [], keyItems: [], money: 0 },
    npcsByMap: {},
    audioManager: { playSfx: noop, playBattleBgm: noop, playCry: noop },
    missionManager: { checkStoryFlags: noop, completeMission: noop, startMission: noop },
    saveCurrentGame: noop,
    showToast: noop,
    triggerBattle,
    buildTrainerTeamInstances: (t: any) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: noop,
    getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
    openDialogue: (pages: string[], _speaker?: string, done?: () => void) => {
      shown.push(...pages);
      done?.();
    },
  };
  let dispatched: string | undefined;
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => false,
    advanceDialogue: () => {},
    onInteract: () => {
      const target = people.find((n) => n.x === player.x + dx && n.y === player.y + dy)!;
      dispatched = target.id;
      // A person with no registered handler just says their lines, as main.ts does.
      if (!router.dispatch(target, map, ctx)) ctx.openDialogue(target.pages ?? []);
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { npc, dispatched, shown, triggerBattle };
}

describe('Fifth Johto pass over original map events', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('every added or moved object stands on its original walkable tile and answers KeyZ', () => {
    const problems: string[] = [];
    for (const [mapId, id, x, y] of everyone()) {
      // Scenery hemmed in by Joey, the other Pokémon, a wall and a ledge, as in the original.
      if (id === 'r30_battle_monster_2') continue;
      const { npc, dispatched, shown } = pressZ(mapId, id);
      if (npc.x !== x || npc.y !== y || !walkable(readMap(mapId), x, y)) problems.push(`${id}: at ${npc.x},${npc.y}`);
      const first = (npc.challengePages ?? npc.pages)![0];
      // Buena's handler words her reply from the story state, so only the dispatch is checked.
      if (dispatched !== id || (id === 'buena' ? shown.length === 0 : !shown.join(' ').includes(first))) {
        problems.push(`${mapId} ${id}: ${dispatched} ${shown[0]}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('talking to one twin starts her battle and the other does not challenge afterwards', () => {
    const cabin = 'fast_ship_cabins_se_sse_captains_cabin';
    for (const [first, second] of [['fast_ship_twin_meg', 'fast_ship_twin_peg'], ['fast_ship_twin_peg', 'fast_ship_twin_meg']]) {
      const defeated = new Set<string>();
      const battle = pressZ(cabin, first, defeated);
      expect(battle.triggerBattle, first).toHaveBeenCalledTimes(1);
      const team = battle.triggerBattle.mock.calls[0][1].trainerTeam;
      expect(team.map((p: any) => [p.level, p.moves.length]), first).toEqual([[31, 4], [31, 4]]);
      expect(pressZ(cabin, second, defeated).triggerBattle, second).not.toHaveBeenCalled();
    }
  });

  it('can be walked up to from a warp, apart from the known list', () => {
    const unreachable: string[] = [];
    for (const [mapId, id, x, y] of everyone()) {
      const map = readMap(mapId);
      const people = getNpcsForMap(mapId, new Set(flagsFor(id)));
      const solid = new Set(people.map((n) => `${n.x},${n.y}`));
      const seen = new Set<string>();
      const stack = (map.warps ?? []).map((w) => [w.x, w.y]);
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        for (const [, dx, dy] of DIRS) {
          const [nx, ny] = [cx + dx, cy + dy];
          const water = nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.collisionGrid[ny * map.width + nx] === 3;
          if (!seen.has(`${nx},${ny}`) && !solid.has(`${nx},${ny}`) && (water || walkable(map, nx, ny))) {
            seen.add(`${nx},${ny}`);
            stack.push([nx, ny]);
          }
        }
      }
      if (!DIRS.some(([, dx, dy]) => seen.has(`${x + dx},${y + dy}`))) unreachable.push(id);
    }
    // Ben and Meowth wait for the Radio Tower stairs. The Electrodes and beasts are walled off in our
    // layout. Route 30 is entered by its map edges, not by these warps (see OPEN_ITEMS.md).
    expect(unreachable.sort()).toEqual([
      'after_tower_ben', 'b2f_voltorb_copy_1', 'b2f_voltorb_copy_2', 'b2f_voltorb_copy_3',
      'r30_battle_monster_1', 'r30_battle_monster_2', 'radio_4f_meowth', 'tin_tower_1f_entei', 'tin_tower_1f_raikou',
    ]);
  });

  it('cuts no walkable tile off from the warps', () => {
    for (const mapId of new Set(everyone().map((e) => e[0]))) {
      const map = readMap(mapId);
      const ids = new Set(everyone().filter((e) => e[0] === mapId).map((e) => e[1]));
      const people = getNpcsForMap(mapId, new Set([...ids].flatMap(flagsFor)));
      const reach = (blocked: Set<string>) => {
        const seen = new Set<string>();
        const stack = (map.warps ?? []).map((w) => [w.x, w.y]);
        while (stack.length) {
          const [cx, cy] = stack.pop()!;
          for (const [, dx, dy] of DIRS) {
            const k = `${cx + dx},${cy + dy}`;
            if (!seen.has(k) && walkable(map, cx + dx, cy + dy) && !blocked.has(k)) {
              seen.add(k);
              stack.push([cx + dx, cy + dy]);
            }
          }
        }
        return seen;
      };
      const all = new Set(people.map((n) => `${n.x},${n.y}`));
      const without = new Set(people.filter((n) => !ids.has(n.id!)).map((n) => `${n.x},${n.y}`));
      const after = reach(all);
      expect([...reach(without)].filter((k) => !after.has(k) && !all.has(k)), mapId).toEqual([]);
    }
  });

  it('story-gated objects appear and leave with their flags', () => {
    const ids = (mapId: string, flags: string[]) => getNpcsForMap(mapId, new Set(flags)).map((n) => n.id);
    const cases: Array<[string, string, string[], string[]]> = [
      // mapId, npcId, flags when present, flags when absent
      ['radio_tower_5f', 'after_tower_ben', ['radio_tower_liberated'], []],
      ['radio_tower_2f', 'origciv_radio_2f_super_nerd', [], ['pryce_defeated']],
      ['tin_tower_1f', 'tin_tower_1f_raikou', ['has_clear_bell'], ['has_clear_bell', 'caught_raikou']],
      ['tin_tower_1f', 'tin_tower_1f_entei', ['has_clear_bell'], ['has_clear_bell', 'caught_entei']],
      ['route_30', 'r30_battle_monster_1', [], ['EVENT_GAVE_MYSTERY_EGG_TO_ELM']],
      ['route_30', 'r30_battle_monster_2', [], ['EVENT_GAVE_MYSTERY_EGG_TO_ELM']],
      ...[1, 2, 3].map((n): [string, string, string[], string[]] => [
        'team_rocket_base_b2f', `b2f_voltorb_copy_${n}`, [], [`b2f_electrode_${n}_cleared`],
      ]),
      ['team_rocket_base_b3f', 'hideout_b3f_lance', [], ['rocket_base_generator_cleared']],
      ['fast_ship_cabins_se_sse_captains_cabin', 'fast_ship_twin_meg', [], ['fast_ship_arrived_vermilion']],
      ['fast_ship_cabins_se_sse_captains_cabin', 'fast_ship_twin_peg', [], ['fast_ship_arrived_vermilion']],
    ];
    for (const [mapId, id, present, absent] of cases) {
      expect(ids(mapId, present), `${id} present`).toContain(id);
      expect(ids(mapId, absent), `${id} absent`).not.toContain(id);
    }
  });
});
