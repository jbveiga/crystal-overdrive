import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import type { MapData, WildEncounterSlot } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const require = createRequire(import.meta.url);
const {
  WATER_WEIGHTS,
  parseWaterAsm,
} = require('../../scripts/sync-canonical-wild-encounters.cjs') as {
  WATER_WEIGHTS: number[];
  parseWaterAsm: (filePath: string) => Record<string, WildEncounterSlot[]>;
};

const repoRoot = path.resolve(__dirname, '../..');
const rawDir = path.join(repoRoot, 'scripts/pokecrystal_raw');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');

const WATER_ASM_FILES = ['data__wild__johto_water.asm', 'data__wild__kanto_water.asm'];
const presentWaterAsmPaths = WATER_ASM_FILES.map((f) => path.join(rawDir, f)).filter((p) =>
  fs.existsSync(p)
);

const rawDefWaterMapIds = new Set<string>();
const canonicalWaterTables: Record<string, WildEncounterSlot[]> = {};
for (const asmPath of presentWaterAsmPaths) {
  const content = fs.readFileSync(asmPath, 'utf8');
  for (const match of content.matchAll(/def_water_wildmons\s+([A-Za-z0-9_]+)/g)) {
    rawDefWaterMapIds.add(match[1].toLowerCase());
  }
  Object.assign(canonicalWaterTables, parseWaterAsm(asmPath));
}

const mapFiles = fs
  .readdirSync(mapsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const mapsById = new Map<string, MapData>(
  mapFiles.map((f) => {
    const id = f.slice(0, -'.json'.length);
    return [id, JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')) as MapData];
  })
);

const worldBundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as MapData[];
const bundleById = new Map<string, MapData>(worldBundle.map((m) => [m.id, m]));

// Midpoint rolls for WATER_WEIGHTS = [60, 30, 10]
const WATER_SLOT_MIDPOINT_ROLLS = [0.3, 0.75, 0.95] as const;

describe('Canonical water encounters parity with pokecrystal asm', () => {
  it('parses every def_water_wildmons block across all present water asm files', () => {
    expect(presentWaterAsmPaths.length).toBeGreaterThanOrEqual(1);
    expect(WATER_WEIGHTS).toEqual([60, 30, 10]);

    const parsedIds = Object.keys(canonicalWaterTables).sort();
    expect(parsedIds).toEqual([...rawDefWaterMapIds].sort());
    expect(parsedIds.length).toBe(38);
  });

  it('matches the exact set of maps with non-empty waterEncounters in maps/*.json and world_maps.json', () => {
    const expectedIds = [...rawDefWaterMapIds].sort();

    const jsonWaterIds = [...mapsById.entries()]
      .filter(([, map]) => Array.isArray(map.waterEncounters) && map.waterEncounters.length > 0)
      .map(([id]) => id)
      .sort();

    const bundleWaterIds = [...bundleById.entries()]
      .filter(([, map]) => Array.isArray(map.waterEncounters) && map.waterEncounters.length > 0)
      .map(([id]) => id)
      .sort();

    expect(jsonWaterIds).toEqual(expectedIds);
    expect(bundleWaterIds).toEqual(expectedIds);
  });

  it.each(Object.keys(canonicalWaterTables).sort())(
    '%s: matches asm water slots identically and rolls every slot via MapManager',
    (mapId) => {
      const expected = canonicalWaterTables[mapId];
      expect(expected).toHaveLength(3);

      const fileMap = mapsById.get(mapId);
      const bundleMap = bundleById.get(mapId);
      expect(fileMap, `Missing map JSON for ${mapId}`).toBeDefined();
      expect(bundleMap, `Missing world_maps.json entry for ${mapId}`).toBeDefined();

      expect(fileMap!.waterEncounters).toEqual(expected);
      expect(bundleMap!.waterEncounters).toEqual(expected);

      const mm = new MapManager();
      mm.registerMap(bundleMap!);
      mm.setCurrentMap(mapId);

      for (let slotIndex = 0; slotIndex < expected.length; slotIndex++) {
        let call = 0;
        const rng = () => {
          call++;
          if (call === 1) return 0.001; // pass water encounter threshold
          if (call === 2) return WATER_SLOT_MIDPOINT_ROLLS[slotIndex];
          return 0.5;
        };
        const enc = mm.rollWildEncounter(3, undefined, rng, 'DAY');
        expect(enc).not.toBeNull();
        expect(enc!.speciesId).toBe(expected[slotIndex].speciesId);
        expect(enc!.level).toBe(expected[slotIndex].minLevel);

        const mon = PokemonFactory.create(enc!.speciesId, enc!.level);
        expect(mon.speciesId).toBe(enc!.speciesId);
        expect(mon.level).toBe(enc!.level);
      }
    }
  );
});
