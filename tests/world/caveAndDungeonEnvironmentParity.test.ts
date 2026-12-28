import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import {
  isCaveMap,
  isDuskBallCave,
  isDungeonOrCaveMap,
  isOutdoorMap,
  resolveWarpTransition,
} from '../../src/world/map/MapClassificationAndWarpRules';
import { isDigEnvironment } from '../../src/world/map/mapEnvironment';
import { getCaveLighting, FLASH_FLAG } from '../../src/world/caveLighting';
import { prepareEscapeRope } from '../../src/world/escapeRope';
import { setDigWarp } from '../../src/core/digWarp';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import type { MapData, WarpEvent } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');

const toId = (name: string) =>
  name
    .replace(/([a-z])([A-Z0-9])/g, '$1_$2')
    .replace(/([0-9])([A-Z][a-z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();

interface OriginalMapMeta {
  env: string;
  palette: string;
}

const originalMeta = new Map<string, OriginalMapMeta>();
for (const line of fs
  .readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw/data__maps__maps.asm'), 'utf8')
  .split('\n')) {
  const m = line.match(/^\s*map (\w+), \w+, (\w+), \w+, [^,]+, \w+, (\w+),/);
  if (m) {
    originalMeta.set(toId(m[1]), { env: m[2], palette: m[3] });
  }
}

const MAPS = new Map<string, MapData>(
  fs
    .readdirSync(path.join(ROOT, 'public/assets/data/maps'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps', f), 'utf8')) as MapData;
      return [data.id, data];
    })
);

const ourIds = [...MAPS.keys()].sort();
const matchedIds = ourIds.filter((id) => originalMeta.has(id));
const unmatchedIds = ourIds.filter((id) => !originalMeta.has(id));

// Pinned false by existing test tests/bugfixes/dungeonsAndInventoryFixes.test.ts:137
// despite RuinsOfAlphKabutoChamber having environment DUNGEON in data__maps__maps.asm.
const KNOWN_PINNED_EXCEPTIONS = new Set(['ruins_of_alph_kabuto_chamber']);

const CHANGED_DUNGEON_OR_CAVE_MAPS = [
  'ecruteak_tin_tower_entrance',
  'tin_tower_roof',
  'goldenrod_dept_store_b1f',
  'goldenrod_underground',
  'goldenrod_underground_switch_room_entrances',
  'goldenrod_underground_warehouse',
  'olivine_lighthouse_1f',
  'olivine_lighthouse_2f',
  'olivine_lighthouse_3f',
  'olivine_lighthouse_4f',
  'olivine_lighthouse_5f',
  'olivine_lighthouse_6f',
  'ruins_of_alph_aerodactyl_chamber',
  'ruins_of_alph_aerodactyl_item_room',
  'ruins_of_alph_aerodactyl_word_room',
  'ruins_of_alph_ho_oh_chamber',
  'ruins_of_alph_ho_oh_item_room',
  'ruins_of_alph_ho_oh_word_room',
  'ruins_of_alph_kabuto_item_room',
  'ruins_of_alph_kabuto_word_room',
  'ruins_of_alph_omanyte_chamber',
  'ruins_of_alph_omanyte_item_room',
  'ruins_of_alph_omanyte_word_room',
  'team_rocket_base_b1f',
  'team_rocket_base_b2f',
  'team_rocket_base_b3f',
];

const NOT_CAVE_EXCLUDED_MAPS = [
  'silver_cave_outside',
  'silver_cave_poke_center',
  'mount_moon_square',
  'mount_moon_gift_shop',
  'victory_road_gate',
];

describe('Dataset-wide cave and dungeon environment parity (data__maps__maps.asm)', () => {
  it('matches over 320 maps and lists the 36 renamed indoor/gate ids separately', () => {
    expect(matchedIds.length).toBeGreaterThanOrEqual(328);
    expect(unmatchedIds.length).toBe(36);
    for (const id of unmatchedIds) {
      expect(isCaveMap(id), `unmatched ${id} isCaveMap`).toBe(false);
      expect(isDungeonOrCaveMap(id), `unmatched ${id} isDungeonOrCaveMap`).toBe(false);
      expect(isDigEnvironment(id), `unmatched ${id} isDigEnvironment`).toBe(false);
    }
  });

  it('agrees with data__maps__maps.asm on isCaveMap, isDuskBallCave, isDungeonOrCaveMap, and PALETTE_DARK for every matched map', () => {
    const caveMismatches: string[] = [];
    const duskMismatches: string[] = [];
    const dungeonMismatches: string[] = [];
    const darkMismatches: string[] = [];

    for (const id of matchedIds) {
      const meta = originalMeta.get(id)!;
      const wantCave = meta.env === 'CAVE';
      const wantDungeonOrCave = meta.env === 'CAVE' || meta.env === 'DUNGEON';
      const wantDark = meta.palette === 'PALETTE_DARK';

      if (isCaveMap(id) !== wantCave) caveMismatches.push(`${id}: got ${isCaveMap(id)}, want ${wantCave} (${meta.env})`);
      if (isDuskBallCave(id) !== wantCave) duskMismatches.push(`${id}: got ${isDuskBallCave(id)}, want ${wantCave} (${meta.env})`);
      if (!KNOWN_PINNED_EXCEPTIONS.has(id) && isDungeonOrCaveMap(id) !== wantDungeonOrCave) {
        dungeonMismatches.push(`${id}: got ${isDungeonOrCaveMap(id)}, want ${wantDungeonOrCave} (${meta.env})`);
      }
      const lighting = getCaveLighting(id, new Set<string>());
      if ((lighting === 'dark') !== wantDark) {
        darkMismatches.push(`${id}: got ${lighting}, want ${wantDark ? 'dark' : 'normal'} (${meta.palette})`);
      }
    }

    expect(caveMismatches).toEqual([]);
    expect(duskMismatches).toEqual([]);
    expect(dungeonMismatches).toEqual([]);
    expect(darkMismatches).toEqual([]);
  });

  it('keeps the one pinned exception (ruins_of_alph_kabuto_chamber) explicitly documented', () => {
    expect(originalMeta.get('ruins_of_alph_kabuto_chamber')?.env).toBe('DUNGEON');
    expect(isDungeonOrCaveMap('ruins_of_alph_kabuto_chamber')).toBe(false);
    expect(isDigEnvironment('ruins_of_alph_kabuto_chamber')).toBe(true);
  });

  it('changed maps and excluded non-cave maps behave correctly for Escape Rope (via real Bag UI), Flash lighting, and warp sounds', async () => {
    const ORIGINAL_ALIASES: Record<string, string> = {
      silver_cave_poke_center: 'silver_cave_pokecenter_1f',
    };
    const targetMaps = [...CHANGED_DUNGEON_OR_CAVE_MAPS, ...NOT_CAVE_EXCLUDED_MAPS, 'ruins_of_alph_kabuto_chamber'];
    for (const id of targetMaps) {
      const meta = originalMeta.get(ORIGINAL_ALIASES[id] ?? id)!;
      const wantDig = meta.env === 'CAVE' || meta.env === 'DUNGEON';
      const wantDark = meta.palette === 'PALETTE_DARK';

      // Flash lighting check
      const flags = new Set<string>([FLASH_FLAG]);
      const lighting = getCaveLighting(id, flags);
      expect(lighting, `${id} lighting`).toBe(wantDark ? 'lit' : 'normal');

      // Warp sound check: entering a non-CAVE map from a town/route never plays CAVE_WARP
      const dummyFrom = { id: 'route_29', width: 20, height: 20, warps: [] } as unknown as MapData;
      const warp: WarpEvent = { x: 5, y: 5, targetMapId: id, targetX: 1, targetY: 1 };
      const transition = resolveWarpTransition(warp, dummyFrom, MAPS.get(id));
      expect(transition.soundCue, `${id} warp sound`).not.toBe('CAVE_WARP');
      expect(isOutdoorMap(id), `${id} isOutdoorMap sanity`).toBe(
        id === 'silver_cave_outside' || id === 'mount_moon_square'
      );

      // Escape Rope through real Bag UI click
      setDigWarp({ mapId: 'route_32', x: 6, y: 80, direction: 'DOWN' });
      const current = MAPS.get(id)!;
      const ctx: any = {
        mapManager: {
          getCurrentMap: () => current,
          setCurrentMap: (mid: string) => MAPS.get(mid)!,
          getMap: (mid: string) => MAPS.get(mid),
          resolveWarpTransition: (w: WarpEvent) => resolveWarpTransition(w, current, MAPS.get(w.targetMapId)),
          ensureZoneAndConnectionsLoaded: async (mid: string) => MAPS.get(mid),
          evictDistantMaps: () => {},
          getProtectedMapIds: () => [],
        },
        overworldRenderer: {
          playDoorwayFade: async (mid: () => Promise<void>) => mid(),
          ensureMapTilesLoaded: async () => {},
          renderMap: () => {},
          evictDistantTileTextures: () => {},
          renderOverworldItems: () => {},
        },
        overworldHUD: {
          updateRouteName: () => {},
          showRoamerAlert: () => {},
          hideRoamerAlert: () => {},
          showToast: vi.fn(),
          openDialogue: () => {},
        },
        overworldItemManager: { getActiveItemBalls: () => [], getFruitTreesForMap: () => [], getHarvestedTreeIds: () => [] },
        missionManager: { registerMapEntry: () => {} },
        activeNpcCache: { invalidate: () => {}, evictMapsNotIn: () => {} },
        audioManager: { playMapBgm: () => {} },
        storyFlags: new Set<string>(),
        visitedMaps: new Set<string>(),
        defeatedTrainers: new Set<string>(),
        npcsByMap: {},
        inventory: { badges: [], items: {}, keyItems: [] },
        playerParty: [],
        playerName: 'GOLD',
        player: { x: 1, y: 1, targetX: 1, targetY: 1, renderX: 1, renderY: 1, direction: 'DOWN', isMoving: false, progress: 0 },
        isCutsceneLocked: () => false,
        setCutsceneLocked: () => {},
        setLastVisitedPokecenter: () => {},
        detectChosenStarterSpecies: () => undefined,
        triggerAzaleaRivalAmbush: () => {},
        saveCurrentGame: vi.fn(),
      };
      resetDefaultContainers(mockDoc);
      const inventory: BagInventory = { balls: {}, items: { escape_rope: 2 } as any, berries: {}, tms: [], money: 0, badges: [] };
      const ui = new BagAndMartUI('modal-container', inventory, []);
      ui.fieldHooks = { onUseEscapeRope: () => prepareEscapeRope(ctx) };
      ui.open('ITEMS');
      (mockDoc.querySelector('#bag-content') as MockElement).querySelector('.use-field-btn')!.click();
      await new Promise((r) => setTimeout(r, 0));

      expect(ui.isOpen(), `${id} Escape Rope modal state`).toBe(!wantDig);
      expect((inventory.items as any).escape_rope, `${id} Escape Rope count`).toBe(wantDig ? 1 : 2);
    }
  });
});
