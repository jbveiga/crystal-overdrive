import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { Dex } from '@pkmn/dex';
import {
  FISHING_DATA,
  getFishingGroupForMap,
  doesFishingBite,
  resolveFishingEntry,
  rollFishing,
  type FishingRod,
  type FishingTimeOfDay,
} from '../../src/world/fishingData';

const require = createRequire(import.meta.url);
const {
  FISH_ASM_PATH,
  MAPS_ASM_PATH,
  MAP_ATTRIBUTES_ASM_PATH,
  MAPS_DIR,
  parseFishAsm,
  parseFishMapsAsm,
  buildFishingData,
} = require('../../scripts/build-fishing-data.cjs');

const SPRITES_DIR = path.resolve(process.cwd(), 'public/assets/sprites/pokemon');
const FISHING_DATA_SRC = path.resolve(process.cwd(), 'src/world/fishingData.ts');
const FISHING_JSON_PATH = path.resolve(process.cwd(), 'public/assets/data/fishing.json');

const RODS: FishingRod[] = ['old', 'good', 'super'];
const TIMES: FishingTimeOfDay[] = ['MORNING', 'DAY', 'NIGHT'];

describe('fishingData (canonical pokecrystal FishGroups)', () => {
  it('keeps src/world/fishingData.ts pure with zero PixiJS or DOM imports', () => {
    const source = fs.readFileSync(FISHING_DATA_SRC, 'utf8');
    expect(source).not.toMatch(/from\s+['"]pixi\.js['"]/);
    expect(source).not.toMatch(/from\s+['"]@pixi\//);
    expect(source).not.toMatch(/\b(document|window|HTMLElement)\b/);
  });

  it('matches build-fishing-data.cjs output byte-for-byte with fishing.json', () => {
    const onDisk = JSON.parse(fs.readFileSync(FISHING_JSON_PATH, 'utf8'));
    const generated = buildFishingData();
    expect(FISHING_DATA).toEqual(onDisk);
    expect(onDisk).toEqual(generated);
  });

  it('contains every FishGroups row and TimeFishGroups row from data__wild__fish.asm', () => {
    const asm = fs.readFileSync(FISH_ASM_PATH, 'utf8');
    const parsed = parseFishAsm(asm);

    const expectedGroups = [
      'shore',
      'ocean',
      'lake',
      'pond',
      'dratini',
      'qwilfish_swarm',
      'remoraid_swarm',
      'gyarados',
      'dratini_2',
      'whirl_islands',
      'qwilfish',
      'remoraid',
      'qwilfish_no_swarm',
    ];

    expect(Object.keys(FISHING_DATA.groups)).toEqual(expectedGroups);
    expect(FISHING_DATA.groups).toEqual(parsed.groups);
    expect(FISHING_DATA.timeGroups).toHaveLength(22);
    expect(FISHING_DATA.timeGroups).toEqual(parsed.timeGroups);

    // Aliased labels in asm share identical rod tables.
    expect(FISHING_DATA.groups.qwilfish).toEqual(FISHING_DATA.groups.qwilfish_no_swarm);

    // Verify cumulative thresholds are strictly increasing and terminate at 100.
    for (const [groupName, group] of Object.entries(FISHING_DATA.groups)) {
      expect(group.chance, `${groupName}.chance`).toBe(51);
      for (const rod of RODS) {
        const entries = group[rod];
        expect(entries.length, `${groupName}.${rod}`).toBeGreaterThan(0);
        let prev = 0;
        for (const entry of entries) {
          expect(entry.upTo, `${groupName}.${rod} upTo`).toBeGreaterThan(prev);
          expect(entry.upTo, `${groupName}.${rod} upTo`).toBeLessThanOrEqual(100);
          prev = entry.upTo;
        }
        expect(prev, `${groupName}.${rod} final upTo`).toBe(100);
      }
    }
  });

  it('maps only existing repo maps and matches every canonical FISHGROUP_* assignment', () => {
    const availableMaps = new Set(
      fs
        .readdirSync(MAPS_DIR)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''))
    );

    const mapsAsm = fs.readFileSync(MAPS_ASM_PATH, 'utf8');
    const attrsAsm = fs.readFileSync(MAP_ATTRIBUTES_ASM_PATH, 'utf8');
    const expectedMaps = parseFishMapsAsm(mapsAsm, attrsAsm, availableMaps);

    expect(FISHING_DATA.maps).toEqual(expectedMaps);
    expect(Object.keys(FISHING_DATA.maps).length).toBeGreaterThan(0);

    for (const [mapId, groupName] of Object.entries(FISHING_DATA.maps)) {
      expect(availableMaps.has(mapId), `map file missing: ${mapId}.json`).toBe(true);
      if (groupName !== 'none') {
        expect(FISHING_DATA.groups[groupName], `unknown group ${groupName} for ${mapId}`).toBeDefined();
      }
    }

    // All 5 FISHGROUP_NONE maps in pokecrystal stay explicitly 'none'.
    for (const noneMap of ['cerulean_gym', 'route_4', 'cerulean_city', 'route_17', 'celadon_city']) {
      expect(getFishingGroupForMap(noneMap), noneMap).toBe('none');
      expect(doesFishingBite(noneMap, 0), noneMap).toBe(false);
      expect(rollFishing(noneMap, 'super', 0, 'DAY'), noneMap).toBeNull();
    }
  });

  it('resolves every fishing species in Gen 2 Dex and has front/back sprites on disk', () => {
    const dex = Dex.forGen(2);
    const allSpecies = new Set<string>();

    for (const group of Object.values(FISHING_DATA.groups)) {
      for (const rod of RODS) {
        for (const entry of group[rod]) {
          if ('speciesId' in entry) {
            allSpecies.add(entry.speciesId);
          } else {
            const tg = FISHING_DATA.timeGroups[entry.timeGroup];
            expect(tg, `timeGroup ${entry.timeGroup}`).toBeDefined();
            allSpecies.add(tg.day.speciesId);
            allSpecies.add(tg.night.speciesId);
          }
        }
      }
    }

    for (const tg of FISHING_DATA.timeGroups) {
      allSpecies.add(tg.day.speciesId);
      allSpecies.add(tg.night.speciesId);
    }

    expect(allSpecies.size).toBeGreaterThan(0);

    for (const speciesId of allSpecies) {
      const dexEntry = dex.species.get(speciesId);
      expect(dexEntry.exists, `Dex.forGen(2) missing species: ${speciesId}`).toBe(true);
      expect(
        fs.existsSync(path.join(SPRITES_DIR, `${speciesId}_front.png`)),
        `missing front sprite for ${speciesId}`
      ).toBe(true);
      expect(
        fs.existsSync(path.join(SPRITES_DIR, `${speciesId}_back.png`)),
        `missing back sprite for ${speciesId}`
      ).toBe(true);
    }
  });

  it('rolls every entry across every group, rod, and time of day matching asm thresholds', () => {
    // Pick one representative existing map for each group that appears in maps.
    const groupToMap = new Map<string, string>();
    for (const [mapId, groupName] of Object.entries(FISHING_DATA.maps)) {
      if (groupName !== 'none' && !groupToMap.has(groupName)) {
        groupToMap.set(groupName, mapId);
      }
    }

    expect(groupToMap.size).toBeGreaterThanOrEqual(9);

    for (const [groupName, mapId] of groupToMap.entries()) {
      const group = FISHING_DATA.groups[groupName];

      // Bite chance boundary: 50 hits (50 < 51), 51 misses (51 >= 51).
      expect(doesFishingBite(mapId, group.chance - 1), `${mapId} bite hit`).toBe(true);
      expect(doesFishingBite(mapId, group.chance), `${mapId} bite miss`).toBe(false);
      expect(rollFishing(mapId, 'old', 0, 'DAY', group.chance), `${mapId} biteRoll miss`).toBeNull();
      expect(rollFishing(mapId, 'old', 0, 'DAY', group.chance - 1), `${mapId} biteRoll hit`).not.toBeNull();

      for (const rod of RODS) {
        let lowerBound = 0;
        for (const entry of group[rod]) {
          for (const tod of TIMES) {
            const expected = resolveFishingEntry(entry, tod);
            expect(rollFishing(mapId, rod, lowerBound, tod), `${mapId}.${rod}@${lowerBound}/${tod}`).toEqual(
              expected
            );
            expect(
              rollFishing(mapId, rod, entry.upTo - 1, tod),
              `${mapId}.${rod}@${entry.upTo - 1}/${tod}`
            ).toEqual(expected);
          }
          lowerBound = entry.upTo;
        }
      }
    }

    // Spot-check time_group 0 (Shore Good): Corsola in MORNING/DAY, Staryu at NIGHT.
    const shoreMap = groupToMap.get('shore')!;
    expect(rollFishing(shoreMap, 'good', 95, 'MORNING')).toEqual({ speciesId: 'corsola', level: 20 });
    expect(rollFishing(shoreMap, 'good', 95, 'DAY')).toEqual({ speciesId: 'corsola', level: 20 });
    expect(rollFishing(shoreMap, 'good', 95, 'NIGHT')).toEqual({ speciesId: 'staryu', level: 20 });

    // Unknown map returns null.
    expect(getFishingGroupForMap('nonexistent_map')).toBeNull();
    expect(doesFishingBite('nonexistent_map', 0)).toBe(false);
    expect(rollFishing('nonexistent_map', 'old', 0, 'DAY')).toBeNull();
  });
});
