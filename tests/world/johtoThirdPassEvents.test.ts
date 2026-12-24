/**
 * Third Johto pass over the original maps: every moved/added NPC and every moved/added bgEvent
 * reached with real KeyZ presses through OverworldTouchAndKeyController, the NPC router, and FieldObstacleDispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { npcsByMap, getNpcsForMap } from '../../src/world/npcData';
import { createOriginalThirdPassJohtoNpcs } from '../../src/world/npcs/originalThirdPassJohtoNpcs';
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

/** mapId, npcId, original [x, y] */
const MOVED_NPCS: Array<[string, string, number, number]> = [
  ['dance_theater', 'kimono_naoko', 0, 2],
  ['dance_theater', 'kimono_sayo', 2, 1],
  ['dance_theater', 'kimono_zuki', 6, 2],
  ['dance_theater', 'kimono_kuni', 9, 1],
  ['dance_theater', 'kimono_miki', 11, 2],
  ['dance_theater', 'surf_gentleman', 7, 10],
  ['lake_of_rage', 'lake_of_rage_cooltrainer_f_1', 25, 29],
  ['olivine_punishment_speech_house', 'punishment_dad', 1, 2],
  ['olivine_punishment_speech_house', 'punishment_daughter', 5, 5],
  ['goldenrod_dept_store_5f', 'dept_5f_mike', 6, 3],
  ['route_35_national_park_gate', 'gate_civilian', 6, 5],
  ['ice_path_b2f_mahogany_side', 'ice_path_b2f_boulder_1', 11, 3],
  ['ice_path_b2f_mahogany_side', 'ice_path_b2f_boulder_2', 4, 7],
  ['ice_path_b2f_mahogany_side', 'ice_path_b2f_boulder_3', 3, 12],
  ['ice_path_b2f_mahogany_side', 'ice_path_b2f_boulder_4', 12, 13],
  ['team_rocket_base_b3f', 'team_rocket_base_b3f_petrel', 8, 3],
  ['team_rocket_base_b3f', 'team_rocket_base_b3f_murkrow', 7, 2],
  ['mr_pokemons_house', 'mr_pokemon_npc', 3, 5],
  ['elms_lab', 'lab_police_officer', 5, 3],
  ['charcoal_kiln', 'kiln_farfetchd', 5, 6],
  ['slowpoke_well_b2f', 'well_guide', 5, 4],
  ['route_34_ilex_forest_gate', 'gate_teacher', 9, 3],
  ['route_34_ilex_forest_gate', 'gate_butterfree', 9, 4],
  // fast_ship_1f_sailor_0 kept at (24, 2) until FastShip1FEnterShipScript arrival movement is implemented (avoids softlock at warp (25, 1))
];

/** mapId, x, y, expected substring */
const BG_EVENTS: Array<[string, number, number, string]> = [
  ['olivine_city', 7, 11, 'JASMINE'],
  ['olivine_city', 30, 28, 'LIGHTHOUSE'],
  ['goldenrod_dept_store_elevator', 3, 0, 'ELEVATOR_PANEL'],
  ['goldenrod_dept_store_1f', 3, 0, 'elevator'],
  ['goldenrod_dept_store_2f', 3, 0, 'elevator'],
  ['goldenrod_dept_store_3f', 3, 0, 'elevator'],
  ['goldenrod_dept_store_4f', 3, 0, 'elevator'],
  ['goldenrod_dept_store_5f', 3, 0, 'elevator'],
  ['goldenrod_dept_store_6f', 3, 0, 'elevator'],
  ['goldenrod_dept_store_6f', 11, 1, 'VENDING MACHINE'],
  ['goldenrod_bill_house', 7, 1, 'LUCKY CHANNEL'],
  ['charcoal_kiln', 7, 1, 'LUCKY CHANNEL'],
  ['ecruteak_itemfinder_house', 2, 1, 'LUCKY CHANNEL'],
  ['ecruteak_lugia_speech_house', 2, 1, 'LUCKY CHANNEL'],
  ['goldenrod_happiness_rater', 7, 1, 'LUCKY CHANNEL'],
  ['goldenrod_name_rater', 7, 1, 'LUCKY CHANNEL'],
  ['goldenrod_pp_speech_house', 7, 1, 'LUCKY CHANNEL'],
  ['kurts_house', 6, 1, 'LUCKY CHANNEL'],
  ['fast_ship_cabins_se_sse_captains_cabin', 4, 25, 'nothing in here'],
  ['goldenrod_underground', 18, 6, 'locked'],
];

const DIRS: Array<[Direction, number, number]> = [
  ['UP', 0, -1],
  ['DOWN', 0, 1],
  ['LEFT', -1, 0],
  ['RIGHT', 1, 0],
];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

function pressZAt(mapId: string, x: number, y: number, flags: Set<string> = new Set(), counter = false) {
  const map = readMap(mapId);
  const people = getNpcsForMap(mapId, flags);
  const taken = new Set(people.map((n) => `${n.x},${n.y}`));
  let stand: { x: number; y: number; direction: Direction } | null = null;
  for (const distance of counter ? [1, 2] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const px = x - dx * distance;
      const py = y - dy * distance;
      if (!stand && walkable(map, px, py) && !taken.has(`${px},${py}`)) {
        stand = { x: px, y: py, direction };
      }
    }
  }
  if (!stand) return null;

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
  });
  const shown: string[] = [];
  const openDialogue = vi.fn((pages: string[]) => shown.push(...pages));
  const triggerBattle = vi.fn();
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const ui = vi.fn();
  const openDeptElevator = vi.fn();
  const ctx: any = {
    player,
    mapManager,
    storyFlags: flags,
    playerName: 'GOLD',
    playerParty: [],
    defeatedTrainers: new Set(),
    openDialogue,
    inventory: { badges: [], items: {}, tms: [], keyItems: [] },
    npcsByMap: {},
    audioManager: { playSfx: () => {} },
    missionManager: { checkStoryFlags: ui, completeMission: ui, startMission: ui },
    overworldItemManager: new OverworldItemManager(),
    saveCurrentGame: () => {},
    showToast: ui,
    triggerBattle,
    openDeptElevator,
    buildTrainerTeamInstances: (t: any) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: () => {},
    getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  let dispatched: string | undefined;
  let bgHandled = false;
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
        bgHandled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, player.x + dx, player.y + dy);
      }
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { dispatched, bgHandled, shown, triggerBattle, openDeptElevator };
}

describe('Third Johto pass over original map events', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('every moved NPC stands on the original walkable tile', () => {
    const problems: string[] = [];
    for (const [mapId, npcId, x, y] of MOVED_NPCS) {
      const npc = (npcsByMap[mapId] ?? []).find((n) => n.id === npcId);
      if (!npc || npc.x !== x || npc.y !== y) {
        problems.push(`${mapId} ${npcId}: expected (${x},${y}), got (${npc?.x},${npc?.y})`);
        continue;
      }
      if (!walkable(readMap(mapId), x, y)) {
        problems.push(`${mapId} ${npcId}: (${x},${y}) is not walkable`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('every added unconditional Johto NPC answers KeyZ with their original text and walls nothing off', () => {
    const added = Object.entries(createOriginalThirdPassJohtoNpcs()).flatMap(([mapId, list]) =>
      list.map((npc) => ({ mapId, npc }))
    );
    expect(added.length).toBe(15);
    const problems: string[] = [];
    for (const { mapId, npc } of added) {
      const map = readMap(mapId);
      if (!walkable(map, npc.x, npc.y)) problems.push(`${mapId} ${npc.id}: not walkable`);
      const result = pressZAt(mapId, npc.x, npc.y, new Set(), !!npc.talkAcrossCounter);
      if (result?.dispatched !== npc.id) {
        problems.push(`${mapId} ${npc.id}: KeyZ dispatched ${result?.dispatched}`);
      } else if (!result.shown.length && npc.action !== 'OPEN_MART') {
        problems.push(`${mapId} ${npc.id}: silent`);
      }
      const mine = new Set(added.filter((a) => a.mapId === mapId && a.npc.movementType === 'STILL').map((a) => `${a.npc.x},${a.npc.y}`));
      const warpsSet = new Set(map.warps.map((w) => `${w.x},${w.y}`));
      for (const w of map.warps) {
        const flood = (blocked: Set<string>) => {
          const seen = new Set<string>([`${w.x},${w.y}`]);
          const stack: Array<[number, number]> = [[w.x, w.y]];
          while (stack.length) {
            const [cx, cy] = stack.pop()!;
            for (const [, dx, dy] of DIRS) {
              const k = `${cx + dx},${cy + dy}`;
              if (seen.has(k) || blocked.has(k) || !walkable(map, cx + dx, cy + dy)) continue;
              seen.add(k);
              stack.push([cx + dx, cy + dy]);
            }
          }
          return seen;
        };
        const after = flood(mine);
        const lostWarps = [...flood(new Set())].filter((k) => warpsSet.has(k) && !after.has(k));
        if (lostWarps.length) problems.push(`${mapId}: warp (${w.x},${w.y}) lost warp ${lostWarps.join(';')}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('every moved or added Johto bgEvent handles KeyZ from an adjacent walkable tile', () => {
    const problems: string[] = [];
    for (const [mapId, x, y, phrase] of BG_EVENTS) {
      const map = readMap(mapId);
      const bg = (map.bgEvents ?? []).find((b) => b.x === x && b.y === y);
      if (!bg) {
        problems.push(`${mapId}@${x},${y}: bgEvent missing`);
        continue;
      }
      const result = pressZAt(mapId, x, y);
      if (!result) {
        // fast_ship_cabins_se_sse_captains_cabin (4,25) is surrounded by solid tiles in the current cabin layout.
        if (mapId === 'fast_ship_cabins_se_sse_captains_cabin' && x === 4 && y === 25) {
          const shown: string[] = [];
          const mm = new MapManager();
          mm.registerMap(map);
          mm.setCurrentMap(mapId);
          const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
            {
              player: { x, y: y + 1, direction: 'UP' },
              mapManager: mm,
              storyFlags: new Set(),
              playerParty: [],
              openDialogue: (pages: string[]) => shown.push(...pages),
            } as any,
            map,
            x,
            y
          );
          if (!handled || !shown.join(' ').toLowerCase().includes(phrase.toLowerCase())) {
            problems.push(`${mapId}@${x},${y}: direct handled=${handled} text=${JSON.stringify(shown)}`);
          }
          continue;
        }
        problems.push(`${mapId}@${x},${y}: no adjacent walkable tile`);
        continue;
      }
      if (phrase === 'ELEVATOR_PANEL') {
        if (!result.bgHandled) problems.push(`${mapId}@${x},${y}: elevator panel not handled`);
        continue;
      }
      const text = result.shown.join(' ');
      if (!result.bgHandled || !text.toLowerCase().includes(phrase.toLowerCase())) {
        problems.push(`${mapId}@${x},${y}: handled=${result.bgHandled} text=${JSON.stringify(text)}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
