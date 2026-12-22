import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import type { MapData } from '../../src/types/game';
import type { FieldObstacleContext } from '../../src/types/gameContext';

interface RawBgEvent {
  x: number;
  y: number;
  type?: string;
  text?: string;
  speaker?: string;
  pages?: string[];
  action?: string;
}

type RawMapData = Omit<MapData, 'bgEvents'> & { bgEvents?: RawBgEvent[] };

const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');
const WORLD_MAPS_PATH = path.resolve(__dirname, '../../public/assets/data/world_maps.json');

interface BgTextCase {
  mapId: string;
  x: number;
  y: number;
  text: string;
  bgEvent: RawBgEvent;
  mapData: RawMapData;
}

function collectBgEventsWithText(): BgTextCase[] {
  const files = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).sort();
  const cases: BgTextCase[] = [];
  for (const file of files) {
    const mapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, file), 'utf8')) as RawMapData;
    for (const bgEvent of mapData.bgEvents || []) {
      if (typeof bgEvent.text === 'string' && bgEvent.text.length > 0) {
        cases.push({
          mapId: mapData.id,
          x: bgEvent.x,
          y: bgEvent.y,
          text: bgEvent.text,
          bgEvent,
          mapData,
        });
      }
    }
  }
  return cases;
}

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function createMinimalFieldContext(mapData: RawMapData, openDialogue: ReturnType<typeof vi.fn>): FieldObstacleContext {
  return {
    playerName: 'GOLD',
    playerParty: [],
    inventory: { balls: {}, items: {}, keyItems: [], tms: [], berries: {} } as any,
    storyFlags: new Set<string>(),
    player: { x: 0, y: 0, direction: 'UP' },
    mapManager: {
      checkBgEvent: (x: number, y: number) =>
        mapData.bgEvents?.find((b) => b.x === x && b.y === y),
      getCurrentMap: () => mapData as unknown as MapData,
    } as any,
    overworldItemManager: {
      checkItemBall: () => undefined,
      checkHiddenItemInteraction: () => undefined,
      checkFruitTree: () => undefined,
      isFruitTreePickedToday: () => false,
      pickFruitTree: vi.fn(),
      collectItem: vi.fn(),
      getActiveItemBallsForMap: () => [],
      getFruitTreesForMap: () => [],
      getHarvestedTreeIds: () => new Set<string>(),
    } as any,
    missionManager: {
      reconcileStarterState: vi.fn(),
      checkStoryFlags: vi.fn(),
    } as any,
    visitedMaps: new Set<string>(),
    roamingManager: {
      getActiveRoamers: () => [],
    } as any,
    detectChosenStarterSpecies: () => null,
    openStarterChoiceModal: vi.fn(),
    openDialogue: openDialogue as any,
    showToast: vi.fn(),
    openPcStorage: vi.fn(),
    openTownMap: vi.fn(),
    openRuinsPuzzleModal: vi.fn(),
    handleRuinsPuzzleSolve: vi.fn(),
    openMart: vi.fn(),
    healPlayerParty: vi.fn(),
    playHealingAnimation: vi.fn(),
    playFieldRestAnimation: vi.fn(),
    playFlashEffect: vi.fn(),
    playCutSlashEffect: vi.fn(),
    addOverworldItemToInventory: vi.fn(),
    removeItemBall: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    refreshItemfinderRadar: vi.fn(),
    saveCurrentGame: vi.fn(),
    renderMap: vi.fn(),
    setSurfEnabled: vi.fn(),
    triggerBattle: vi.fn(async () => {}),
    isItemfinderActive: () => false,
  };
}

const allBgTextCases = collectBgEventsWithText();
const worldMaps = JSON.parse(fs.readFileSync(WORLD_MAPS_PATH, 'utf8')) as RawMapData[];
const worldMapsById = new Map<string, RawMapData>(worldMaps.map((m) => [m.id, m]));

describe('bgEvents with text can all be read via FieldObstacleDispatcher', () => {
  it('finds all bgEvents with text across map JSON files', () => {
    expect(allBgTextCases.length).toBeGreaterThanOrEqual(15);
  });

  it.each(allBgTextCases)(
    '$mapId ($x, $y) opens dialogue displaying its text when interacted with',
    ({ mapData, x, y, text }) => {
      const openDialogue = vi.fn();
      const ctx = createMinimalFieldContext(mapData, openDialogue);

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
        ctx,
        mapData as unknown as MapData,
        x,
        y
      );

      expect(handled).toBe(true);
      expect(openDialogue).toHaveBeenCalledTimes(1);
      const [pages] = openDialogue.mock.calls[0] as [string[]];
      expect(Array.isArray(pages)).toBe(true);
      expect(pages.length).toBeGreaterThan(0);
      expect(normalizeWhitespace(pages.join(' '))).toContain(normalizeWhitespace(text));
    }
  );

  it.each(allBgTextCases)(
    'world_maps.json copy of $mapId ($x, $y) has matching pages',
    ({ mapId, x, y, bgEvent }) => {
      const wm = worldMapsById.get(mapId);
      expect(wm).toBeDefined();
      const wmBg = wm?.bgEvents?.find((b) => b.x === x && b.y === y);
      expect(wmBg).toBeDefined();
      expect(Array.isArray(wmBg?.pages)).toBe(true);
      expect(wmBg?.pages?.length).toBeGreaterThan(0);
      expect(wmBg?.pages).toEqual(bgEvent.pages);
    }
  );
});
