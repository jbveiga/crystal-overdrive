import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, WildEncounterSlot } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { JOHTO_LANDMARKS, findHabitatsForSpecies } from '../../src/world/townMapData';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');
const johtoGrassAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__johto_grass.asm');

const TIN_TOWER_ENCOUNTER_FLOORS = [
  'tin_tower_2f',
  'tin_tower_3f',
  'tin_tower_4f',
  'tin_tower_5f',
  'tin_tower_6f',
  'tin_tower_7f',
  'tin_tower_8f',
  'tin_tower_9f',
] as const;

const GRASS_SLOT_WEIGHTS = [30, 30, 20, 10, 5, 4, 1] as const;
const SLOT_MIDPOINT_ROLLS = [0.05, 0.35, 0.65, 0.85, 0.92, 0.96, 0.995] as const;

function parseCanonicalTinTowerTables(): Record<string, WildEncounterSlot[]> {
  const content = fs.readFileSync(johtoGrassAsmPath, 'utf8');
  const blocks = content.split(/def_grass_wildmons\s+/);
  const tables: Record<string, WildEncounterSlot[]> = {};

  for (let i = 1; i < blocks.length; i++) {
    const lines = blocks[i].split('\n').map((l) => l.trim());
    const mapId = lines[0].toLowerCase();
    if (!mapId.startsWith('tin_tower_')) continue;

    let timeOfDay: 'MORNING' | 'DAY' | 'NIGHT' | null = null;
    let slotIdx = 0;
    const slots: WildEncounterSlot[] = [];

    for (let j = 1; j < lines.length; j++) {
      const line = lines[j];
      if (line.startsWith('end_grass_wildmons')) break;
      if (line.startsWith('; morn')) {
        timeOfDay = 'MORNING';
        slotIdx = 0;
        continue;
      }
      if (line.startsWith('; day')) {
        timeOfDay = 'DAY';
        slotIdx = 0;
        continue;
      }
      if (line.startsWith('; nite')) {
        timeOfDay = 'NIGHT';
        slotIdx = 0;
        continue;
      }
      const match = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)/);
      if (match && timeOfDay) {
        const level = parseInt(match[1], 10);
        slots.push({
          speciesId: match[2].toLowerCase(),
          minLevel: level,
          maxLevel: level,
          weight: GRASS_SLOT_WEIGHTS[slotIdx],
          timeOfDay,
        });
        slotIdx++;
      }
    }
    tables[mapId] = slots;
  }
  return tables;
}

const loadMapFile = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8')) as MapData;

const worldBundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as MapData[];
const bundleById = new Map<string, MapData>(worldBundle.map((m) => [m.id, m]));
const canonicalTables = parseCanonicalTinTowerTables();

describe('Tin Tower 2F-9F canonical wild encounters', () => {
  it.each(TIN_TOWER_ENCOUNTER_FLOORS)(
    '%s: map JSON and world_maps.json match data__wild__johto_grass.asm floor by floor',
    (floorId) => {
      const expected = canonicalTables[floorId];
      expect(expected).toBeDefined();
      expect(expected).toHaveLength(21);

      const fileMap = loadMapFile(floorId);
      const bundleMap = bundleById.get(floorId);
      expect(bundleMap).toBeDefined();
      expect(fileMap.grassEncounters).toEqual(expected);
      expect(bundleMap!.grassEncounters).toEqual(expected);
    }
  );

  it('keeps tin_tower_1f and tin_tower_roof free of wild floor encounters', () => {
    for (const quietFloor of ['tin_tower_1f', 'tin_tower_roof']) {
      expect(canonicalTables[quietFloor]).toBeUndefined();
      expect(loadMapFile(quietFloor).grassEncounters).toEqual([]);
      expect(bundleById.get(quietFloor)?.grassEncounters).toEqual([]);
    }
  });

  it('rolls Morning, Day, and Night floor encounters across 2F-9F via MapManager and creates battle-ready species', () => {
    for (const floorId of TIN_TOWER_ENCOUNTER_FLOORS) {
      const map = bundleById.get(floorId)!;
      const walkableIdx = map.collisionGrid.indexOf(0);
      expect(walkableIdx).toBeGreaterThanOrEqual(0);
      const x = walkableIdx % map.width;
      const y = Math.floor(walkableIdx / map.width);

      const mm = new MapManager();
      mm.registerMap(map);
      mm.setCurrentMap(floorId);
      const tileType = mm.getTileType(x, y);
      expect(tileType).toBe(0);
      expect(MapManager.canTriggerWildEncounter(floorId, tileType)).toBe(true);

      const expected = canonicalTables[floorId];
      for (const tod of ['MORNING', 'DAY', 'NIGHT'] as const) {
        const todSlots = expected.filter((s) => s.timeOfDay === tod);
        const seenSpecies = new Set<string>();
        for (let slotIndex = 0; slotIndex < todSlots.length; slotIndex++) {
          let call = 0;
          const rng = () => {
            call++;
            if (call === 1) return 0.001; // pass 4% cave threshold
            if (call === 2) return SLOT_MIDPOINT_ROLLS[slotIndex];
            return 0.5;
          };
          const enc = mm.rollWildEncounter(tileType, undefined, rng, tod);
          expect(enc).not.toBeNull();
          expect(enc!.speciesId).toBe(todSlots[slotIndex].speciesId);
          expect(enc!.level).toBe(todSlots[slotIndex].minLevel);
          seenSpecies.add(enc!.speciesId);

          const mon = PokemonFactory.create(enc!.speciesId, enc!.level);
          expect(mon.speciesId).toBe(enc!.speciesId);
          expect(mon.level).toBe(enc!.level);
        }
        if (tod === 'NIGHT') {
          expect([...seenSpecies].sort()).toEqual(['gastly', 'rattata']);
        } else {
          expect([...seenSpecies]).toEqual(['rattata']);
        }
      }
    }

    for (const quietFloor of ['tin_tower_1f', 'tin_tower_roof']) {
      const mm = new MapManager();
      mm.registerMap(bundleById.get(quietFloor)!);
      mm.setCurrentMap(quietFloor);
      expect(mm.rollWildEncounter(0, undefined, () => 0.001, 'NIGHT')).toBeNull();
    }
  });
});

describe('Tin Tower Town Map habitat integration', () => {
  let prevDocument: unknown;
  let prevWindow: unknown;

  beforeEach(() => {
    prevDocument = (globalThis as Record<string, unknown>).document;
    prevWindow = (globalThis as Record<string, unknown>).window;
    const { doc } = installMockDomGlobals();
    resetDefaultContainers(doc);
  });

  afterEach(() => {
    if (prevDocument === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = prevDocument;
    }
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });

  it('lists Rattata and Gastly on the Tin Tower Town Map card and resolves both via habitat lookup', () => {
    expect(JOHTO_LANDMARKS.tin_tower.wildSpecies).toEqual(['rattata', 'gastly']);
    expect(findHabitatsForSpecies('rattata').some((h) => h.id === 'tin_tower')).toBe(true);
    expect(findHabitatsForSpecies('gastly').some((h) => h.id === 'tin_tower')).toBe(true);

    const ui = new TownMapUI({ containerId: 'modal-container' });
    ui.open('tin_tower_2f');
    ui.selectLandmark('tin_tower');

    const cardHtml =
      (globalThis as unknown as { document: Document }).document.getElementById('town-map-card')
        ?.innerHTML ?? '';
    expect(cardHtml).toContain('WILD HABITAT RADAR');
    expect(cardHtml).toContain('rattata');
    expect(cardHtml).toContain('gastly');
    ui.close();
  });
});
