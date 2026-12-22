import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  HEADBUTT_DATA,
  getHeadbuttEncounter,
  getHeadbuttSetForMap,
  getRockSmashEncounter,
  getRockSmashSetForMap,
  pickEncounterByRoll,
  type HeadbuttEncounterEntry,
} from '../../src/world/headbuttData';

const repoRoot = path.resolve(__dirname, '../..');
const treemonsAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__treemons.asm');
const treemonMapsAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__treemon_maps.asm');
const headbuttJsonPath = path.join(repoRoot, 'public/assets/data/headbutt.json');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const spritesDir = path.join(repoRoot, 'public/assets/sprites/pokemon');
const iconsDir = path.join(spritesDir, 'icons');

function normalizeAsmSpecies(raw: string): string {
  const s = raw.toLowerCase().trim();
  if (s === 'nidoran_m') return 'nidoranm';
  if (s === 'nidoran_f') return 'nidoranf';
  if (s === 'farfetch_d') return 'farfetchd';
  if (s === 'mr__mime' || s === 'mr_mime') return 'mrmime';
  if (s === 'ho_oh') return 'hooh';
  return s;
}

describe('Headbutt & Rock Smash canonical encounter data (pokecrystal)', () => {
  const rawJson = JSON.parse(fs.readFileSync(headbuttJsonPath, 'utf8'));
  const treemonsAsm = fs.readFileSync(treemonsAsmPath, 'utf8');
  const treemonMapsAsm = fs.readFileSync(treemonMapsAsmPath, 'utf8');
  const mapFiles = new Set(
    fs
      .readdirSync(mapsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
  );
  const spriteFiles = new Set(fs.readdirSync(spritesDir));
  const iconFiles = new Set(fs.readdirSync(iconsDir));

  it('includes every TreeMonSet row from data__wild__treemons.asm with exact weight, speciesId, and level', () => {
    const expectedSets: Record<string, { common: HeadbuttEncounterEntry[]; rare: HeadbuttEncounterEntry[] }> = {};
    let currentSet: string | null = null;
    let currentBucket: 'common' | 'rare' | null = null;
    let totalRowsInAsm = 0;

    for (const rawLine of treemonsAsm.split(/\r?\n/)) {
      const line = rawLine.trim();
      const setMatch = line.match(/^TreeMonSet_([A-Za-z0-9_]+):$/);
      if (setMatch) {
        currentSet = setMatch[1].toLowerCase();
        expectedSets[currentSet] = { common: [], rare: [] };
        currentBucket = null;
        continue;
      }
      if (!currentSet) continue;
      if (line === '; common') {
        currentBucket = 'common';
        continue;
      }
      if (line === '; rare') {
        currentBucket = 'rare';
        continue;
      }
      if (line === 'db -1') {
        currentBucket = null;
        continue;
      }
      const rowMatch = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)\s*,\s*(\d+)$/);
      if (rowMatch) {
        totalRowsInAsm++;
        expectedSets[currentSet][currentBucket ?? 'common'].push({
          weight: parseInt(rowMatch[1], 10),
          speciesId: normalizeAsmSpecies(rowMatch[2]),
          level: parseInt(rowMatch[3], 10),
        });
      }
    }

    expect(Object.keys(expectedSets).length).toBe(8);
    expect(totalRowsInAsm).toBe(74); // 6 sets * 12 rows + rock 2 rows
    expect(rawJson.sets).toEqual(expectedSets);
    expect(HEADBUTT_DATA.sets).toEqual(expectedSets);

    for (const [setName, table] of Object.entries(rawJson.sets as typeof expectedSets)) {
      if (table.common.length > 0) {
        expect(
          table.common.reduce((s, r) => s + r.weight, 0),
          `${setName}.common weight sum`
        ).toBe(100);
      }
      if (table.rare.length > 0) {
        expect(
          table.rare.reduce((s, r) => s + r.weight, 0),
          `${setName}.rare weight sum`
        ).toBe(100);
      }
    }
  });

  it('includes every TreeMonMaps and RockMonMaps row from data__wild__treemon_maps.asm', () => {
    const expectedMaps: Record<string, string> = {};
    const expectedRockMaps: Record<string, string> = {};
    let section: 'tree' | 'rock' | null = null;

    for (const rawLine of treemonMapsAsm.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line === 'TreeMonMaps:') {
        section = 'tree';
        continue;
      }
      if (line === 'RockMonMaps:') {
        section = 'rock';
        continue;
      }
      if (line === 'db -1') {
        section = null;
        continue;
      }
      if (!section || line.startsWith(';')) continue;
      const m = line.match(/^treemon_map\s+([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)$/);
      if (m) {
        const mapId = m[1].toLowerCase();
        const setName = m[2].replace(/^TREEMON_SET_/i, '').toLowerCase();
        if (section === 'tree') expectedMaps[mapId] = setName;
        else expectedRockMaps[mapId] = setName;
      }
    }

    expect(Object.keys(expectedMaps).length).toBe(34);
    expect(Object.keys(expectedRockMaps).length).toBe(4);
    expect(rawJson.maps).toEqual(expectedMaps);
    expect(rawJson.rockMaps).toEqual(expectedRockMaps);
  });

  it('references only existing maps in public/assets/data/maps/ and defined sets', () => {
    for (const [mapId, setName] of Object.entries(HEADBUTT_DATA.maps)) {
      expect(mapFiles.has(mapId), `TreeMonMaps map missing: ${mapId}`).toBe(true);
      expect(HEADBUTT_DATA.sets[setName], `Unknown set "${setName}" for ${mapId}`).toBeDefined();
    }
    for (const [mapId, setName] of Object.entries(HEADBUTT_DATA.rockMaps)) {
      expect(mapFiles.has(mapId), `RockMonMaps map missing: ${mapId}`).toBe(true);
      expect(HEADBUTT_DATA.sets[setName], `Unknown rock set "${setName}" for ${mapId}`).toBeDefined();
    }
  });

  it('resolves every species via PokemonFactory.create and has front, back, and icon sprite files', () => {
    const seen = new Set<string>();
    const failures: string[] = [];

    for (const [setName, table] of Object.entries(HEADBUTT_DATA.sets)) {
      for (const bucket of ['common', 'rare'] as const) {
        for (const entry of table[bucket]) {
          const key = `${entry.speciesId}@${entry.level}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const dex = Dex.species.get(entry.speciesId);
          if (!dex.exists || dex.id !== entry.speciesId) {
            failures.push(`${setName}.${bucket}: non-canonical speciesId "${entry.speciesId}"`);
            continue;
          }
          const mon = PokemonFactory.create(entry.speciesId, entry.level);
          if (mon.speciesId !== entry.speciesId || mon.level !== entry.level) {
            failures.push(
              `${setName}.${bucket}: PokemonFactory.create("${entry.speciesId}", ${entry.level}) returned ${mon.speciesId}@${mon.level}`
            );
          }
          if (!spriteFiles.has(`${entry.speciesId}_front.png`)) {
            failures.push(`${setName}.${bucket}: missing ${entry.speciesId}_front.png`);
          }
          if (!spriteFiles.has(`${entry.speciesId}_back.png`)) {
            failures.push(`${setName}.${bucket}: missing ${entry.speciesId}_back.png`);
          }
          if (!iconFiles.has(`${entry.speciesId}.png`)) {
            failures.push(`${setName}.${bucket}: missing icons/${entry.speciesId}.png`);
          }
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('selects encounters by cumulative percentage thresholds for every map and table', () => {
    expect(pickEncounterByRoll([], 50)).toBeNull();

    for (const [mapId, setName] of Object.entries(HEADBUTT_DATA.maps)) {
      expect(getHeadbuttSetForMap(mapId)).toBe(setName);
      if (setName === 'none') {
        expect(getHeadbuttEncounter(mapId, false, 0)).toBeNull();
        expect(getHeadbuttEncounter(mapId, true, 50)).toBeNull();
        continue;
      }

      const table = HEADBUTT_DATA.sets[setName];
      for (const rare of [false, true]) {
        const entries = rare ? table.rare : table.common;
        let cumulative = 0;
        for (const entry of entries) {
          const start = cumulative;
          const end = cumulative + entry.weight - 1;
          expect(getHeadbuttEncounter(mapId, rare, start)).toEqual({
            speciesId: entry.speciesId,
            level: entry.level,
          });
          expect(getHeadbuttEncounter(mapId, rare, end)).toEqual({
            speciesId: entry.speciesId,
            level: entry.level,
          });
          cumulative += entry.weight;
        }
      }
    }

    expect(getHeadbuttEncounter('unlisted_map_id', false, 10)).toBeNull();
    expect(getHeadbuttEncounter('ROUTE_30', false, 0)).toEqual({ speciesId: 'hoothoot', level: 10 });
    expect(getHeadbuttEncounter('ROUTE_30', true, 50)).toEqual({ speciesId: 'pineco', level: 10 });
    expect(getHeadbuttEncounter('azalea_town', true, 50)).toEqual({ speciesId: 'heracross', level: 10 });
    expect(getHeadbuttEncounter('azalea_town', true, 80)).toEqual({ speciesId: 'aipom', level: 10 });

    for (const [mapId, setName] of Object.entries(HEADBUTT_DATA.rockMaps)) {
      expect(getRockSmashSetForMap(mapId)).toBe(setName);
      expect(getRockSmashEncounter(mapId, 0)).toEqual({ speciesId: 'krabby', level: 15 });
      expect(getRockSmashEncounter(mapId, 89)).toEqual({ speciesId: 'krabby', level: 15 });
      expect(getRockSmashEncounter(mapId, 90)).toEqual({ speciesId: 'shuckle', level: 15 });
      expect(getRockSmashEncounter(mapId, 99)).toEqual({ speciesId: 'shuckle', level: 15 });
    }
    expect(getRockSmashEncounter('new_bark_town', 0)).toBeNull();
  });

  it('keeps src/world/headbuttData.ts free of PixiJS and DOM imports', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'src/world/headbuttData.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]pixi\.js['"]|from\s+['"]@pixi\//);
    expect(src).not.toMatch(/\b(document|window|HTMLElement)\b/);
  });
});
