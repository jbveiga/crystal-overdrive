import { describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MapManager } from '../../src/world/MapManager';
import { createNpcsByMap } from '../../src/world/npcData';
import { DAY_SIBLINGS } from '../../src/world/npcs/daySiblingsAndElmDialogue';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';
import { resolveCurrentLandmark } from '../../src/world/map/townMapResolvers';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import type { MapData } from '../../src/types/game';
import type { FieldObstacleContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const TILES_DIR = path.join(ROOT, 'public/assets/tiles');
const BUNDLE_PATH = path.join(ROOT, 'public/assets/data/world_maps.json');
const FISHING_PATH = path.join(ROOT, 'public/assets/data/fishing.json');

function readMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8')) as MapData;
}

const DOOR_WARPS: Array<{
  fromMap: string;
  fromX: number;
  fromY: number;
  toMap: string;
  toX: number;
  toY: number;
}> = [
  { fromMap: 'route_26', fromX: 5, fromY: 71, toMap: 'day_of_week_siblings_house', toX: 2, toY: 7 },
  { fromMap: 'day_of_week_siblings_house', fromX: 2, fromY: 7, toMap: 'route_26', toX: 5, toY: 72 },
  { fromMap: 'day_of_week_siblings_house', fromX: 3, fromY: 7, toMap: 'route_26', toX: 5, toY: 72 },
];

const UNIQUE_SIBLINGS = Array.from(
  new Map(Object.values(DAY_SIBLINGS).map((s) => [s.dayOfWeekIndex, s])).values()
).sort((a, b) => a.dayOfWeekIndex - b.dayOfWeekIndex);

const EXPECTED_NOTEBOOK_LINES: Array<{ day: string; name: string; location: string; mapId: string }> = [
  { day: 'Monday', name: 'MONICA', location: 'ROUTE 40', mapId: 'route_40' },
  { day: 'Tuesday', name: 'TUSCANY', location: 'ROUTE 29', mapId: 'route_29' },
  { day: 'Wednesday', name: 'WESLEY', location: 'LAKE OF RAGE', mapId: 'lake_of_rage' },
  { day: 'Thursday', name: 'ARTHUR', location: 'ROUTE 36', mapId: 'route_36' },
  { day: 'Friday', name: 'FRIEDA', location: 'ROUTE 32', mapId: 'route_32' },
  { day: 'Saturday', name: 'SANTOS', location: 'BLACKTHORN CITY', mapId: 'blackthorn_city' },
  { day: 'Sunday', name: 'SUNNY', location: 'ROUTE 37', mapId: 'route_37' },
];

function createStubContext(overrides: Partial<FieldObstacleContext> = {}): FieldObstacleContext {
  return {
    player: { x: 3, y: 4, direction: 'UP' } as any,
    storyFlags: new Set<string>(),
    inventory: { items: {} } as any,
    playerParty: [],
    missionManager: { checkStoryFlags: vi.fn() } as any,
    openDialogue: vi.fn(),
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    healPlayerParty: vi.fn(),
    playHealingAnimation: vi.fn(),
    playFieldRestAnimation: vi.fn(),
    openMart: vi.fn(),
    ...overrides,
  } as FieldObstacleContext;
}

describe('Day-of-Week Siblings House (ROUTE_26)', () => {
  const houseMap = readMap('day_of_week_siblings_house');
  const route26Map = readMap('route_26');
  const bundle = JSON.parse(fs.readFileSync(BUNDLE_PATH, 'utf8')) as MapData[];
  const bundleById = new Map(bundle.map((m) => [m.id, m]));
  const fishing = JSON.parse(fs.readFileSync(FISHING_PATH, 'utf8')) as { maps: Record<string, string> };
  const npcsByMap = createNpcsByMap();

  it('matches House1.blk dimensions, tile assets, BGM, landmark, fishing group, and world_maps.json bundle', () => {
    expect(houseMap.id).toBe('day_of_week_siblings_house');
    expect(houseMap.width).toBe(8);
    expect(houseMap.height).toBe(8);
    expect(houseMap.collisionGrid.length).toBe(64);
    expect(houseMap.tileMap?.length).toBe(64);
    expect(bundleById.has('day_of_week_siblings_house')).toBe(true);
    expect(MAP_BGM_TABLE['day_of_week_siblings_house']).toBe('bgm_new_bark_town');
    expect(resolveCurrentLandmark('day_of_week_siblings_house')).toEqual(resolveCurrentLandmark('route_26'));
    expect(fishing.maps['day_of_week_siblings_house']).toBe('shore');

    for (const tile of houseMap.tileMap ?? []) {
      expect(fs.existsSync(path.join(TILES_DIR, `${tile}.png`)), `Missing tile ${tile}.png`).toBe(true);
    }

    // route_26 bundle copy also includes the new warp
    const bundledRoute26 = bundleById.get('route_26')!;
    expect(
      bundledRoute26.warps.some(
        (w) => w.x === 5 && w.y === 71 && w.targetMapId === 'day_of_week_siblings_house'
      )
    ).toBe(true);
  });

  it.each(DOOR_WARPS)(
    'walks through real warp $fromMap ($fromX,$fromY) -> $toMap ($toX,$toY)',
    ({ fromMap, fromX, fromY, toMap, toX, toY }) => {
      const manager = new MapManager();
      manager.registerMap(route26Map);
      manager.registerMap(houseMap);
      manager.setCurrentMap(fromMap);

      const dst = toMap === 'route_26' ? route26Map : houseMap;
      const src = fromMap === 'route_26' ? route26Map : houseMap;

      // Source door tile is walkable
      expect([0, 2]).toContain(src.collisionGrid[fromY * src.width + fromX]);

      const warp = manager.checkWarp({ x: fromX, y: fromY });
      expect(warp).toBeTruthy();
      expect(warp?.targetMapId).toBe(toMap);
      expect(warp?.targetX).toBe(toX);
      expect(warp?.targetY).toBe(toY);

      // Landing tile is walkable
      expect([0, 2]).toContain(dst.collisionGrid[toY * dst.width + toX]);
    }
  );

  describe('notebook bgEvent at (3, 3) matches maps__DayOfWeekSiblingsHouse.asm', () => {
    it('stops immediately when player chooses NO on the first prompt', () => {
      const openChoiceDialogue = vi.fn((_pages, _speaker, onChoice) => onChoice('NO'));
      const openDialogue = vi.fn();
      const ctx = createStubContext({ openChoiceDialogue, openDialogue });

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, houseMap, 3, 3);
      expect(handled).toBe(true);
      expect(openChoiceDialogue).toHaveBeenCalledTimes(1);
      expect(openChoiceDialogue.mock.calls[0][0][0]).toContain("There's something written here.");
      expect(openChoiceDialogue.mock.calls[0][0][0]).toContain('Read it?');
      expect(openDialogue).not.toHaveBeenCalled();
    });

    it('shows Monica letter then stops when player chooses YES then NO', () => {
      const choices = ['YES', 'NO'];
      const openChoiceDialogue = vi.fn((_pages, _speaker, onChoice) => onChoice(choices.shift()!));
      const openDialogue = vi.fn();
      const ctx = createStubContext({ openChoiceDialogue, openDialogue });

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, houseMap, 3, 3);
      expect(handled).toBe(true);
      expect(openChoiceDialogue).toHaveBeenCalledTimes(2);
      const letterText = openChoiceDialogue.mock.calls[1][0].join(' ');
      expect(letterText).toContain('To my brothers and sisters:');
      expect(letterText).toContain('Love, MONICA');
      expect(letterText).toContain('Keep reading?');
      expect(openDialogue).not.toHaveBeenCalled();
    });

    it('displays all 7 siblings and their exact locations when player chooses YES then YES', () => {
      const openChoiceDialogue = vi.fn((_pages, _speaker, onChoice) => onChoice('YES'));
      const openDialogue = vi.fn();
      const ctx = createStubContext({ openChoiceDialogue, openDialogue });

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, houseMap, 3, 3);
      expect(handled).toBe(true);
      expect(openChoiceDialogue).toHaveBeenCalledTimes(2);
      expect(openDialogue).toHaveBeenCalledTimes(1);

      const rosterPages: string[] = openDialogue.mock.calls[0][0];
      expect(rosterPages.length).toBe(7);
      for (const entry of EXPECTED_NOTEBOOK_LINES) {
        expect(rosterPages.some((p) => p === `${entry.day}, ${entry.name}\n${entry.location}`)).toBe(true);
      }
    });

    it('falls back to full bgEvent.pages via openDialogue when openChoiceDialogue is unavailable', () => {
      const openDialogue = vi.fn();
      const ctx = createStubContext({ openChoiceDialogue: undefined, openDialogue });

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, houseMap, 3, 3);
      expect(handled).toBe(true);
      expect(openDialogue).toHaveBeenCalledTimes(1);
      const joined = openDialogue.mock.calls[0][0].join('\n');
      for (const entry of EXPECTED_NOTEBOOK_LINES) {
        expect(joined).toContain(`${entry.day}, ${entry.name}\n${entry.location}`);
      }
    });
  });

  it.each(UNIQUE_SIBLINGS)(
    'confirms sibling $name ($day) is placed on canonical map $mapId and matches notebook entry',
    (sibling) => {
      const mapNpcs = npcsByMap[sibling.mapId] ?? [];
      expect(mapNpcs.some((n) => n.id === sibling.id)).toBe(true);

      const notebookEntry = EXPECTED_NOTEBOOK_LINES.find((e) => e.mapId === sibling.mapId);
      expect(notebookEntry).toBeDefined();
      expect(notebookEntry!.day).toBe(sibling.day);
      expect(sibling.name.toUpperCase()).toContain(notebookEntry!.name);
    }
  );
});
