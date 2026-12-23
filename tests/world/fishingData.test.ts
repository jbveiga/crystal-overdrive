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
  pickFishingEntry,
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

    // Verify cumulative threshold bytes are strictly increasing and terminate at 255.
    for (const [groupName, group] of Object.entries(FISHING_DATA.groups)) {
      expect(group.chance, `${groupName}.chance`).toBe(128);
      for (const rod of RODS) {
        const entries = group[rod];
        expect(entries.length, `${groupName}.${rod}`).toBeGreaterThan(0);
        let prev = -1;
        for (const entry of entries) {
          expect(entry.upTo, `${groupName}.${rod} upTo`).toBeGreaterThan(prev);
          expect(entry.upTo, `${groupName}.${rod} upTo`).toBeLessThanOrEqual(255);
          prev = entry.upTo;
        }
        expect(prev, `${groupName}.${rod} final upTo`).toBe(255);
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

      // Bite chance boundary: 127 hits (127 < 128), 128 misses (128 >= 128).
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
              rollFishing(mapId, rod, entry.upTo, tod),
              `${mapId}.${rod}@${entry.upTo}/${tod}`
            ).toEqual(expected);
          }
          lowerBound = entry.upTo + 1;
        }
      }
    }

    // Spot-check time_group 0 (Shore Good): Corsola in MORNING/DAY, Staryu at NIGHT.
    const shoreMap = groupToMap.get('shore')!;
    expect(rollFishing(shoreMap, 'good', 243, 'MORNING')).toEqual({ speciesId: 'corsola', level: 20 });
    expect(rollFishing(shoreMap, 'good', 243, 'DAY')).toEqual({ speciesId: 'corsola', level: 20 });
    expect(rollFishing(shoreMap, 'good', 243, 'NIGHT')).toEqual({ speciesId: 'staryu', level: 20 });

    // Unknown map returns null.
    expect(getFishingGroupForMap('nonexistent_map')).toBeNull();
    expect(doesFishingBite('nonexistent_map', 0)).toBe(false);
    expect(rollFishing('nonexistent_map', 'old', 0, 'DAY')).toBeNull();
  });

  it('produces exact byte-level counts across all 256 roll bytes for every group, rod, and time of day', () => {
    // Verify rgbds percent byte conversion: floor(N * 255 / 100) + offset.
    const { parsePercentExpr } = require('../../scripts/build-fishing-data.cjs');
    const exprTable: Array<[string, number]> = [
      ['35 percent', 89],
      ['40 percent', 102],
      ['50 percent + 1', 128],
      ['70 percent', 178],
      ['70 percent + 1', 179],
      ['85 percent + 1', 217],
      ['90 percent + 1', 230],
      ['100 percent', 255],
    ];
    for (const [expr, expectedByte] of exprTable) {
      expect(parsePercentExpr(expr), expr).toBe(expectedByte);
    }

    const groupToMap = new Map<string, string>();
    for (const [mapId, groupName] of Object.entries(FISHING_DATA.maps)) {
      if (groupName !== 'none' && !groupToMap.has(groupName)) {
        groupToMap.set(groupName, mapId);
      }
    }

    for (const [groupName, group] of Object.entries(FISHING_DATA.groups)) {
      const mapId = groupToMap.get(groupName);
      if (mapId) {
        let hits = 0;
        for (let biteByte = 0; biteByte < 256; biteByte++) {
          if (doesFishingBite(mapId, biteByte)) hits++;
        }
        expect(hits, `${groupName} bite hits out of 256`).toBe(group.chance);
      }

      for (const rod of RODS) {
        const entries = group[rod];
        for (const tod of TIMES) {
          const expectedCounts = new Map<string, number>();
          let prev = -1;
          for (const entry of entries) {
            const resolved = resolveFishingEntry(entry, tod)!;
            const key = `${resolved.speciesId}@${resolved.level}`;
            expectedCounts.set(key, (expectedCounts.get(key) ?? 0) + (entry.upTo - prev));

            // Boundary checks at both ends of every entry range
            const lowByte = prev + 1;
            const highByte = entry.upTo;
            const pick = (b: number) =>
              mapId ? rollFishing(mapId, rod, b, tod) : pickFishingEntry(entries, b, tod);
            expect(pick(lowByte), `${groupName}.${rod}@${lowByte}/${tod}`).toEqual(resolved);
            expect(pick(highByte), `${groupName}.${rod}@${highByte}/${tod}`).toEqual(resolved);
            prev = entry.upTo;
          }

          const actualCounts = new Map<string, number>();
          for (let byte = 0; byte < 256; byte++) {
            const res = mapId
              ? rollFishing(mapId, rod, byte, tod)
              : pickFishingEntry(entries, byte, tod);
            expect(res, `${groupName}.${rod}@${byte}/${tod}`).not.toBeNull();
            const key = `${res!.speciesId}@${res!.level}`;
            actualCounts.set(key, (actualCounts.get(key) ?? 0) + 1);
          }

          expect(actualCounts, `${groupName}.${rod}/${tod} distribution over 256 bytes`).toEqual(
            expectedCounts
          );
          let total = 0;
          for (const count of actualCounts.values()) total += count;
          expect(total, `${groupName}.${rod}/${tod} total`).toBe(256);
        }
      }
    }
  });
});
