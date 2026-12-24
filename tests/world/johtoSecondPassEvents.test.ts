/**
 * Second Johto pass over the original maps: every person moved to the original tile and every sign
 * moved or added, reached with real key presses through the real NPC router and field dispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { npcsByMap, getNpcsForMap } from '../../src/world/npcData';
import { createOriginalSecondPassJohtoNpcs } from '../../src/world/npcs/originalSecondPassJohtoNpcs';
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

/** map, id, tile before, original tile */
const MOVED = `olivine_gym olivine_gym_guide 7,14 7,13
route_39 pokefan_derek 10,21 10,22
poke_seers_house poke_seer 2,4 2,3
route_32_ruins_of_alph_gate alph_gate_youngster 1,4 1,6
azalea_mart azalea_mart_bug_catcher 6,6 7,2
azalea_town azalea_gramps 21,8 21,9
goldenrod_flower_shop florist 2,3 2,4
goldenrod_name_rater name_rater 2,3 2,4
goldenrod_magnet_train_station train_passenger 5,14 11,14
route_35_goldenrod_gate officer_randy 2,3 0,4
route_36_ruins_of_alph_gate alph_gate_guard 4,2 0,4
route_39_farmhouse farmer_wife 2,3 5,4
olivine_cafe cafe_sailor 3,4 4,3
route_30 bug_catcher_don 2,18 1,7
route_30 youngster_mikey 4,26 5,23
route_31 bug_catcher_wade 21,8 21,13
route_33 hiker_anthony 13,11 6,13
route_37 sunny_of_sunday 14,10 16,8
route_37 twins_ann_anne 7,6 7,12
ruins_of_alph_outside alph_youngster 7,20 4,20
ruins_of_alph_research_center research_scientist1 3,2 4,5
sprout_tower_1f sage_chow 14,7 3,5
sprout_tower_2f sage_nico 12,12 12,3
sprout_tower_2f sage_edmond 9,4 9,14
sprout_tower_3f sage_jin 8,11 8,13
sprout_tower_3f sage_troy 6,3 8,8
sprout_tower_3f elder_li 10,3 10,2
union_cave_b1f pokemaniac_andrew 15,23 5,32
union_cave_b1f hiker_phillip 4,14 9,4
union_cave_b2f ace_trainer_nick 13,8 15,19
union_cave_b2f ace_trainer_gwen 5,21 5,13
ecruteak_gym morty 4,3 5,1
ecruteak_gym ecruteak_gym_guide 2,16 7,15
ecruteak_gym medium_grace 2,12 3,13
goldenrod_gym whitney 10,3 8,3
goldenrod_gym beauty_victoria 13,8 0,2
goldenrod_gym beauty_samantha 5,9 19,5
goldenrod_gym goldenrod_gym_guide 3,15 5,15
brunos_room e4_bruno 5,5 5,7
karens_room e4_karen 5,5 5,7
kogas_room e4_koga 5,5 5,7
wills_room e4_will 5,5 5,7
lances_room champion_lance 5,6 5,3
radio_tower_5f liberated_director_radio_5f 16,5 3,6
violet_kyles_house kyle 2,4 6,5
violet_nickname_speech_house nickname_teacher 2,4 2,3
earls_pokemon_academy earl_teacher 4,3 4,2
earls_pokemon_academy academy_boy 3,5 2,5
ecruteak_poke_center bill_cameo 6,4 0,7
route_32 r32_slowpoke_tail_merchant 9,75 7,70
goldenrod_game_corner game_corner_tm_clerk 6,2 16,2
goldenrod_game_corner game_corner_mon_clerk 9,2 18,2
goldenrod_poke_center goldenrod_pc_lass 6,4 1,4`
  .split('\n')
  .map((line) => {
    const [mapId, id, before, after] = line.split(' ');
    const xy = (s: string) => s.split(',').map(Number) as [number, number];
    return { mapId, id, before: xy(before), after: xy(after) };
  });

const spots = (s: string) => s.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
/** map, tiles, a phrase of the original text behind each of them */
const SIGNS: Array<[string, string, string]> = [
  ['ecruteak_city', '15,21', 'Historical City'],
  ['ecruteak_city', '21,21', 'DANCE THEATER'],
  ['ecruteak_city', '38,10', 'TIN TOWER'],
  ['ecruteak_city', '8,28', 'LEADER: MORTY'],
  ['route_33', '11,11', 'ROUTE 33'],
  ['ruins_of_alph_inner_chamber', '11,3', ''],
  ['fast_ship_b1f', '27,9', "There's nothing in"],
  ['fast_ship_cabins_nnw_nne_ne', '6,13 7,19 7,31', "There's nothing in"],
  ['fast_ship_cabins_sw_ssw_nw', '7,7', "There's nothing in"],
  ['radio_tower_1f', '3,0 13,0', ''],
  ['radio_tower_2f', '9,1 10,1 11,1', 'POKéMON HANDBOOK'],
  ['radio_tower_2f', '3,0 5,0 13,0', ''],
  ['radio_tower_3f', '3,0 9,0', ''],
  ['radio_tower_4f', '7,0 15,0', ''],
  ['radio_tower_5f', '16,1 17,1', 'POKéMON HANDBOOK'],
  ['radio_tower_5f', '3,0 11,0 15,0', ''],
  ['ruins_of_alph_aerodactyl_chamber', '3,0 4,0', ''],
  ['ruins_of_alph_ho_oh_chamber', '3,0 4,0', ''],
  ['ruins_of_alph_kabuto_chamber', '3,0 4,0', ''],
  ['ruins_of_alph_omanyte_chamber', '3,0 4,0', ''],
];
const BEDS: Array<[number, number]> = [[7, 1], [7, 2]];

/** The facing of a STANDING_* object_event at that tile, if the original gives one. */
function originalFacing(mapId: string, x: number, y: number): Direction | undefined {
  const files = fs.readdirSync(path.join(ROOT, 'scripts/pokecrystal_raw'));
  const flat = (v: string) => v.toLowerCase().replace(/_/g, '').replace(/pokecenter1f$/, 'pokecenter');
  const file = files.find((f) => f.endsWith('.asm') && flat(f.slice(6, -4)) === flat(mapId));
  if (!file) return undefined;
  const asm = fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', file), 'utf8');
  return asm.match(new RegExp(`object_event\\s+${x},\\s*${y},[^\\n]*SPRITEMOVEDATA_STANDING_(UP|DOWN|LEFT|RIGHT),`))?.[1] as Direction | undefined;
}

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

/** Stands next to (x, y) (or across a counter), presses Z like the player, and reports what happened. Mirrors main.ts handleInteract. */
function pressZAt(mapId: string, x: number, y: number, counter = false) {
  const map = readMap(mapId);
  const flags = new Set<string>();
  const people = getNpcsForMap(mapId, flags);
  const taken = new Set(people.map((n) => `${n.x},${n.y}`));
  let stand: { x: number; y: number; direction: Direction } | null = null;
  for (const distance of counter ? [1, 2] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const px = x - dx * distance;
      const py = y - dy * distance;
      if (!stand && walkable(map, px, py) && !taken.has(`${px},${py}`)) stand = { x: px, y: py, direction };
    }
  }
  if (!stand) return null;

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn) });
  const shown: string[] = [];
  const openDialogue = vi.fn((pages: string[]) => shown.push(...pages));
  const triggerBattle = vi.fn();
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const ui = vi.fn();
  const ctx: any = {
    player, mapManager, storyFlags: flags, playerName: 'GOLD', playerParty: [], defeatedTrainers: new Set(), openDialogue,
    inventory: { badges: [], items: {}, tms: [], keyItems: [] }, npcsByMap: {}, audioManager: { playSfx: () => {} }, missionManager: { checkStoryFlags: ui, completeMission: ui, startMission: ui },
    overworldItemManager: new OverworldItemManager(), saveCurrentGame: () => {}, showToast: ui, triggerBattle,
    buildTrainerTeamInstances: (t: any) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: () => {}, getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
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
      } else FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, player.x + dx, player.y + dy);
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { dispatched, shown, triggerBattle };
}

describe('Second Johto pass over the original map events', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('every moved person stands on the original tile and answers Z there', () => {
    const problems: string[] = [];
    const hidden: string[] = [];
    for (const { mapId, id, after: [x, y] } of MOVED) {
      const npc = (npcsByMap[mapId] ?? []).find((n) => n.id === id);
      if (!npc || npc.x !== x || npc.y !== y) {
        problems.push(`${mapId} ${id}: not at ${x},${y}`);
        continue;
      }
      if (!walkable(readMap(mapId), x, y)) problems.push(`${mapId} ${id}: not walkable`);
      const facing = originalFacing(mapId, x, y);
      if (facing && npc.direction !== facing) problems.push(`${mapId} ${id}: faces ${npc.direction}, original ${facing}`);
      // Story state decides who is on the map; people hidden on a fresh save are covered by their own story tests.
      if (!getNpcsForMap(mapId, new Set()).some((n) => n.id === id)) {
        hidden.push(id);
        continue;
      }
      const result = pressZAt(mapId, x, y, !!npc.talkAcrossCounter);
      if (!result) problems.push(`${mapId} ${id}: no tile to talk from`);
      else if (result.dispatched !== id) problems.push(`${mapId} ${id}: Z reached ${result.dispatched}`);
      else if (!result.shown.length && !result.triggerBattle.mock.calls.length) problems.push(`${mapId} ${id}: silent`);
    }
    expect(hidden).toEqual([]);
    expect(problems).toEqual([]);
  });

  it('every added person says their lines when the player presses Z, and walls nothing off', () => {
    const added = Object.entries(createOriginalSecondPassJohtoNpcs()).flatMap(([mapId, list]) => list.map((npc) => ({ mapId, npc })));
    expect(added.length).toBe(11);
    const problems: string[] = [];
    for (const { mapId, npc } of added) {
      const map = readMap(mapId);
      const result = pressZAt(mapId, npc.x, npc.y);
      if (result?.dispatched !== npc.id || result.shown[0] !== npc.pages![0]) problems.push(`${mapId} ${npc.id}: ${JSON.stringify(result?.shown)}`);
      // Every tile that was reachable from a door stays reachable with all added people standing.
      const mine = new Set(added.filter((a) => a.mapId === mapId).map((a) => `${a.npc.x},${a.npc.y}`));
      for (const w of map.warps) {
        const flood = (blocked: Set<string>) => {
          const seen = new Set<string>([`${w.x},${w.y}`]);
          const stack: Array<[number, number]> = [[w.x, w.y]];
          while (stack.length) {
            const [x, y] = stack.pop()!;
            for (const [, dx, dy] of DIRS) {
              const k = `${x + dx},${y + dy}`;
              if (seen.has(k) || blocked.has(k) || !walkable(map, x + dx, y + dy)) continue;
              seen.add(k);
              stack.push([x + dx, y + dy]);
            }
          }
          return seen;
        };
        const after = flood(mine);
        const lost = [...flood(new Set())].filter((k) => !after.has(k) && !mine.has(k));
        if (lost.length) problems.push(`${mapId}: from door ${w.x},${w.y} lose ${lost.slice(0, 4)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('every moved or added sign opens from the tile in front of it', () => {
    const problems: string[] = [];
    let count = 0;
    for (const [mapId, list, phrase] of SIGNS) {
      for (const [x, y] of spots(list)) {
        count++;
        const result = pressZAt(mapId, x, y);
        const text = result?.shown.join(' ') ?? '';
        if (!text || !text.includes(phrase)) problems.push(`${mapId} ${x},${y}: ${JSON.stringify(result?.shown)}`);
      }
    }
    expect(count).toBe(36);
    expect(problems).toEqual([]);
  });

  it('both cabin beds are used from the original tiles', () => {
    for (const [x, y] of BEDS) {
      const bed = readMap('fast_ship_cabins_sw_ssw_nw').bgEvents!.find((b) => b.x === x && b.y === y);
      expect(bed?.action).toBe('FAST_SHIP_CABIN_REST');
      expect(pressZAt('fast_ship_cabins_sw_ssw_nw', x, y)?.shown.length).toBeGreaterThan(0);
    }
  });

  it('no door, person, sign or item becomes harder to reach than before the moves', () => {
    const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8')).byMap;
    const problems: string[] = [];
    for (const mapId of new Set(MOVED.map((m) => m.mapId))) {
      const map = readMap(mapId);
      const people = npcsByMap[mapId];
      const moved = new Map(MOVED.filter((m) => m.mapId === mapId).map((m) => [m.id, m]));
      const tilesOf = (when: 'before' | 'after') =>
        new Set([...moved.values()].map((m) => m[when].join(',')));
      const flood = (start: [number, number], blocked: Set<string>) => {
        const seen = new Set<string>([start.join(',')]);
        const stack = [start];
        while (stack.length) {
          const [x, y] = stack.pop()!;
          for (const [, dx, dy] of DIRS) {
            const k = `${x + dx},${y + dy}`;
            if (seen.has(k) || blocked.has(k) || !walkable(map, x + dx, y + dy)) continue;
            seen.add(k);
            stack.push([x + dx, y + dy]);
          }
        }
        return seen;
      };
      const reaches = (seen: Set<string>, x: number, y: number, far: boolean) =>
        DIRS.some(([, dx, dy]) => seen.has(`${x + dx},${y + dy}`) || (far && seen.has(`${x + 2 * dx},${y + 2 * dy}`)));
      const targets = (when: 'before' | 'after') => [
        ...people.map((n) => {
          const m = moved.get(n.id);
          const [x, y] = m ? m[when] : [n.x, n.y];
          return { name: n.id, x, y, far: !!n.talkAcrossCounter };
        }),
        ...map.warps.map((w) => ({ name: `door ${w.x},${w.y}`, x: w.x, y: w.y, far: false })),
        ...(map.bgEvents ?? []).map((b) => ({ name: `sign ${b.x},${b.y}`, x: b.x, y: b.y, far: false })),
        ...(items[mapId]?.itemBalls ?? []).map((i: { x: number; y: number }) => ({ name: `item ${i.x},${i.y}`, x: i.x, y: i.y, far: false })),
      ];
      const reachable = (when: 'before' | 'after') => {
        const found = new Set<string>();
        for (const w of map.warps) {
          const seen = flood([w.x, w.y], tilesOf(when));
          for (const t of targets(when)) if (seen.has(`${t.x},${t.y}`) || reaches(seen, t.x, t.y, t.far)) found.add(t.name);
        }
        return found;
      };
      const after = reachable('after');
      for (const name of reachable('before')) if (!after.has(name)) problems.push(`${mapId}: lost ${name}`);
      for (const m of moved.values()) if (map.warps.some((w) => w.x === m.after[0] && w.y === m.after[1])) problems.push(`${mapId}: ${m.id} on a door`);
    }
    expect(problems).toEqual([]);
  });
});
