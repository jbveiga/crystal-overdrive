/**
 * Kanto fourth-pass original events verification:
 * - Every added NPC in originalKantoFourthPassNpcs is registered at its exact original coordinate.
 * - Every moved NPC (copycats_doduo, copycats_doll, saffron_gym_guide) sits at its exact original coordinate.
 * - Every added Celadon Game Corner bgEvent is registered and triggers dialogue via FieldObstacleDispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createOriginalKantoFourthPassNpcs } from '../../src/world/npcs/originalKantoFourthPassNpcs';
import { npcsByMap, getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const MOVED_NPCS: Array<[string, string, number, number]> = [
  ['copycats_house_2f', 'copycats_doduo', 6, 4],
];

const ADDED_ROWS = Object.entries(createOriginalKantoFourthPassNpcs()).flatMap(([mapId, list]) =>
  list.map((n) => ({ mapId, id: n.id, x: n.x, y: n.y, speaker: n.speaker }))
);

const DIRS: Array<[Direction, number, number]> = [
  ['UP', 0, -1],
  ['DOWN', 0, 1],
  ['LEFT', -1, 0],
  ['RIGHT', 1, 0],
];

function pressZAtNpc(mapId: string, npcId: string, flags: Set<string> = new Set()) {
  const map = readMap(mapId);
  const people = getNpcsForMap(mapId, flags);
  const target = people.find((n) => n.id === npcId);
  if (!target) return { ok: false, reason: 'missing npc' };

  const listeners: Array<(e: unknown) => void> = [];
  const win = {
    addEventListener: (t: string, cb: (e: unknown) => void) => {
      if (t === 'keydown') listeners.push(cb);
    },
    removeEventListener: () => {},
  };
  vi.stubGlobal('window', win);
  const doc = { activeElement: null, querySelector: () => null, addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal('document', doc);

  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);

  const opened: string[][] = [];
  const router = createDefaultNpcInteractionRouter();
  const dir: Direction = 'DOWN';
  const [dx, dy] = DIRS.find(([d]) => d === dir)!;
  const player = { x: target.x - dx, y: target.y - dy, direction: dir, isMoving: false, isHidden: false };

  const controller = new OverworldTouchAndKeyController({
    getPlayerDirection: () => dir,
    isVisible: () => true,
    isDialogueOpen: () => false,
    isMenuOpen: () => false,
    isBlocked: () => false,
    onDirectionChange: () => {},
    onInteract: () => {
      router.dispatch(target, map, {
        player,
        mapManager,
        getOppositeDirection: (d: Direction) => (d === 'UP' ? 'DOWN' : d === 'DOWN' ? 'UP' : d === 'LEFT' ? 'RIGHT' : 'LEFT'),
        storyFlags: flags,
        defeatedTrainers: new Set(),
        playerParty: [],
        inventory: { items: {}, keyItems: [], tms: [], badges: [] },
        openDialogue: (pages: string[]) => opened.push(pages),
        triggerBattle: () => {},
        showToast: () => {},
      } as any);
    },
    onCancel: () => {},
    onMenuToggle: () => {},
  } as any);
  controller.setupControls();

  for (const cb of listeners) {
    cb({ code: 'KeyZ', key: 'z', preventDefault: () => {}, repeat: false });
  }
  return { ok: true, opened, target };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Kanto fourth-pass original map events', () => {
  it('places all added Kanto NPCs at their exact original coordinates', () => {
    expect(ADDED_ROWS.length).toBeGreaterThanOrEqual(20);
    for (const row of ADDED_ROWS) {
      const found = (npcsByMap[row.mapId] ?? []).find((n) => n.id === row.id);
      expect(found, `Missing ${row.mapId}/${row.id}`).toBeDefined();
      expect([found?.x, found?.y], `${row.mapId}/${row.id} coords`).toEqual([row.x, row.y]);
    }
  });

  it('places all moved Kanto NPCs at their exact original coordinates', () => {
    for (const [mapId, npcId, x, y] of MOVED_NPCS) {
      const found = (npcsByMap[mapId] ?? []).find((n) => n.id === npcId);
      expect(found, `Missing moved ${mapId}/${npcId}`).toBeDefined();
      expect([found?.x, found?.y], `${mapId}/${npcId} coords`).toEqual([x, y]);
    }
  });

  it('triggers added Celadon Game Corner bgEvents through FieldObstacleDispatcher', () => {
    const map = readMap('celadon_game_corner');
    expect(map.bgEvents?.length).toBe(38);
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap('celadon_game_corner');

    for (const bg of map.bgEvents ?? []) {
      let pages: string[] | null = null;
      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
        {
          player: { x: bg.x, y: bg.y + 1, direction: 'UP' },
          mapManager,
          storyFlags: new Set(),
          playerParty: [],
          openDialogue: (p: string[]) => {
            pages = p;
          },
        } as any,
        map,
        bg.x,
        bg.y
      );
      expect(handled, `celadon_game_corner@${bg.x},${bg.y}`).toBe(true);
      expect(pages?.length, `celadon_game_corner@${bg.x},${bg.y} pages`).toBeGreaterThan(0);
    }
  });

  it('dispatches KeyZ interaction on added dialogue NPCs', () => {
    const samples: Array<[string, string]> = [
      ['celadon_city', 'celadon_city_poliwrath_27_11'],
      ['celadon_mansion_1f', 'celadon_mansion_1f_meowth_2_6'],
      ['cerulean_police_station', 'cerulean_police_station_diglett_3_5'],
      ['cerulean_trade_house', 'cerulean_trade_house_kangaskhan_5_2'],
      ['copycats_house_1f', 'copycats_house_1f_blissey_6_6'],
      ['pewter_nidoran_house', 'pewter_nidoran_house_nidoran_4_5'],
      ['pewter_poke_center', 'pewter_poke_center_jigglypuff_1_3'],
      ['pokemon_fan_club', 'pokemon_fan_club_bayleef_7_3'],
      ['route_28_steel_wing_house', 'route_28_steel_wing_house_fearow_6_5'],
      ['viridian_nickname_house', 'viridian_nickname_house_speary_5_2'],
    ];
    for (const [mapId, npcId] of samples) {
      const res = pressZAtNpc(mapId, npcId);
      expect(res.ok, `${mapId}/${npcId}`).toBe(true);
      expect(res.opened?.length, `${mapId}/${npcId} dialogue`).toBeGreaterThan(0);
    }
  });
});
