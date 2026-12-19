import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { Dex } from '@pkmn/dex';
import type { MapData, WildEncounterSlot } from '../../src/types/game';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { MapManager } from '../../src/world/MapManager';
import { JOHTO_LANDMARKS, findHabitatsForSpecies } from '../../src/world/townMapData';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { PokedexModalRenderer } from '../../src/ui/start-menu/PokedexModalRenderer';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const require = createRequire(import.meta.url);
const { normalizeSpecies } = require('../../scripts/sync-canonical-wild-encounters.cjs') as {
  normalizeSpecies: (raw: string) => string;
};

const repoRoot = path.resolve(__dirname, '../..');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');
const spritesDir = path.join(repoRoot, 'public/assets/sprites/pokemon');
const iconsDir = path.join(spritesDir, 'icons');

const mapFiles = fs
  .readdirSync(mapsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const allMaps: MapData[] = mapFiles.map(
  (f) => JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')) as MapData
);
const mapsById = new Map<string, MapData>(allMaps.map((m) => [m.id, m]));

const bundleMaps = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as MapData[];
const bundleById = new Map<string, MapData>(bundleMaps.map((m) => [m.id, m]));

const spriteFiles = new Set(fs.readdirSync(spritesDir));
const iconFiles = new Set(fs.readdirSync(iconsDir));

interface MapEncounterSpeciesEntry {
  mapId: string;
  table: 'grassEncounters' | 'waterEncounters';
  speciesId: string;
  minLevel: number;
}

const uniqueEncounterSpeciesTable: MapEncounterSpeciesEntry[] = [];
const seenMapSpecies = new Set<string>();
for (const map of allMaps) {
  for (const table of ['grassEncounters', 'waterEncounters'] as const) {
    const slots: WildEncounterSlot[] = map[table] ?? [];
    for (const slot of slots) {
      const key = `${map.id}:${table}:${slot.speciesId}`;
      if (seenMapSpecies.has(key)) continue;
      seenMapSpecies.add(key);
      uniqueEncounterSpeciesTable.push({
        mapId: map.id,
        table,
        speciesId: slot.speciesId,
        minLevel: slot.minLevel,
      });
    }
  }
}

describe('Map wild encounter species ID normalization and sprite integrity', () => {
  it('resolves every speciesId across all maps (grass and water) to a canonical Dex species with front, back, and icon sprites', () => {
    const failures: string[] = [];

    for (const entry of uniqueEncounterSpeciesTable) {
      const dex = Dex.species.get(entry.speciesId);
      if (!dex.exists) {
        failures.push(`${entry.mapId}.${entry.table}: "${entry.speciesId}" does not exist in @pkmn/dex`);
        continue;
      }
      if (dex.id !== entry.speciesId) {
        failures.push(
          `${entry.mapId}.${entry.table}: "${entry.speciesId}" is non-canonical (expected "${dex.id}")`
        );
      }

      const mon = PokemonFactory.create(entry.speciesId, entry.minLevel);
      if (mon.speciesId !== entry.speciesId) {
        failures.push(
          `${entry.mapId}.${entry.table}: PokemonFactory.create("${entry.speciesId}") returned speciesId "${mon.speciesId}"`
        );
      }

      const front = `${entry.speciesId}_front.png`;
      const back = `${entry.speciesId}_back.png`;
      const icon = `${entry.speciesId}.png`;
      if (!spriteFiles.has(front)) failures.push(`${entry.mapId}.${entry.table}: missing ${front}`);
      if (!spriteFiles.has(back)) failures.push(`${entry.mapId}.${entry.table}: missing ${back}`);
      if (!iconFiles.has(icon)) failures.push(`${entry.mapId}.${entry.table}: missing icons/${icon}`);
    }

    expect(failures).toEqual([]);
  });

  it('keeps world_maps.json encounter tables identical to public/assets/data/maps/*.json', () => {
    const diffs: string[] = [];
    for (const map of allMaps) {
      const bundled = bundleById.get(map.id);
      if (!bundled) {
        diffs.push(`${map.id}: missing from world_maps.json`);
        continue;
      }
      if (JSON.stringify(bundled.grassEncounters ?? []) !== JSON.stringify(map.grassEncounters ?? [])) {
        diffs.push(`${map.id}: grassEncounters mismatch`);
      }
      if (JSON.stringify(bundled.waterEncounters ?? []) !== JSON.stringify(map.waterEncounters ?? [])) {
        diffs.push(`${map.id}: waterEncounters mismatch`);
      }
    }
    expect(diffs).toEqual([]);
  });

  it('keeps every JOHTO_LANDMARKS wildSpecies entry canonical with front, back, and icon sprites', () => {
    const failures: string[] = [];
    for (const lm of Object.values(JOHTO_LANDMARKS)) {
      for (const spId of lm.wildSpecies ?? []) {
        const dex = Dex.species.get(spId);
        if (!dex.exists || dex.id !== spId) {
          failures.push(`${lm.id}: "${spId}" is non-canonical (expected "${dex.id}")`);
        }
        if (!spriteFiles.has(`${spId}_front.png`)) failures.push(`${lm.id}: missing ${spId}_front.png`);
        if (!spriteFiles.has(`${spId}_back.png`)) failures.push(`${lm.id}: missing ${spId}_back.png`);
        if (!iconFiles.has(`${spId}.png`)) failures.push(`${lm.id}: missing icons/${spId}.png`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('normalizes special Pokecrystal species constants to canonical @pkmn/dex IDs in sync-canonical-wild-encounters.cjs', () => {
    const cases: Array<[string, string]> = [
      ['NIDORAN_M', 'nidoranm'],
      ['nidoran-m', 'nidoranm'],
      ['nidoranm', 'nidoranm'],
      ['NIDORAN_F', 'nidoranf'],
      ['nidoran-f', 'nidoranf'],
      ['nidoranf', 'nidoranf'],
      ['FARFETCH_D', 'farfetchd'],
      ['farfetch-d', 'farfetchd'],
      ['farfetchd', 'farfetchd'],
      ['MR__MIME', 'mrmime'],
      ['MR_MIME', 'mrmime'],
      ['mr-mime', 'mrmime'],
      ['HO_OH', 'hooh'],
      ['ho-oh', 'hooh'],
    ];

    for (const [raw, expected] of cases) {
      expect(normalizeSpecies(raw), `normalizeSpecies("${raw}")`).toBe(expected);
      expect(Dex.species.get(expected).id).toBe(expected);
    }
  });

  it('contains no non-canonical nidoran/farfetch speciesId literals in scripts/generate-authentic-tiles.cjs', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'scripts/generate-authentic-tiles.cjs'), 'utf8');
    expect(src).not.toMatch(/speciesId:\s*['"](nidoran-m|nidoran-f|farfetch_d|farfetch-d)['"]/);
  });

  it('rolls normalized encounters through MapManager and creates valid Pokémon with sprites for every affected map', () => {
    const targets: Array<{
      mapId: string;
      timeOfDay: 'MORNING' | 'DAY';
      expectedSpecies: string;
      expectedDisplayName: string;
    }> = [
      { mapId: 'national_park', timeOfDay: 'MORNING', expectedSpecies: 'nidoranm', expectedDisplayName: 'NIDORAN♂' },
      { mapId: 'national_park', timeOfDay: 'MORNING', expectedSpecies: 'nidoranf', expectedDisplayName: 'NIDORAN♀' },
      { mapId: 'national_park', timeOfDay: 'DAY', expectedSpecies: 'nidoranf', expectedDisplayName: 'NIDORAN♀' },
      { mapId: 'national_park', timeOfDay: 'DAY', expectedSpecies: 'nidoranm', expectedDisplayName: 'NIDORAN♂' },
      { mapId: 'route_38', timeOfDay: 'MORNING', expectedSpecies: 'farfetchd', expectedDisplayName: 'Farfetch’d' },
      { mapId: 'route_38', timeOfDay: 'DAY', expectedSpecies: 'farfetchd', expectedDisplayName: 'Farfetch’d' },
      { mapId: 'route_39', timeOfDay: 'MORNING', expectedSpecies: 'farfetchd', expectedDisplayName: 'Farfetch’d' },
      { mapId: 'route_39', timeOfDay: 'DAY', expectedSpecies: 'farfetchd', expectedDisplayName: 'Farfetch’d' },
      { mapId: 'route_43', timeOfDay: 'MORNING', expectedSpecies: 'farfetchd', expectedDisplayName: 'Farfetch’d' },
      { mapId: 'route_43', timeOfDay: 'DAY', expectedSpecies: 'farfetchd', expectedDisplayName: 'Farfetch’d' },
    ];

    for (const target of targets) {
      const mapData = mapsById.get(target.mapId)!;
      const slots = mapData.grassEncounters.filter((s) => s.timeOfDay === target.timeOfDay);
      const totalWeight = slots.reduce((sum, s) => sum + s.weight, 0);
      let cumulative = 0;
      let targetRoll = 0;
      let matched = false;
      for (const s of slots) {
        if (s.speciesId === target.expectedSpecies) {
          targetRoll = (cumulative + s.weight * 0.5) / totalWeight;
          matched = true;
          break;
        }
        cumulative += s.weight;
      }
      expect(matched, `${target.mapId} ${target.timeOfDay} missing ${target.expectedSpecies}`).toBe(true);

      const mm = new MapManager();
      mm.registerMap(mapData);
      mm.setCurrentMap(target.mapId);
      let call = 0;
      const enc = mm.rollWildEncounter(
        2,
        undefined,
        () => {
          call++;
          return call === 1 ? 0.001 : call === 2 ? targetRoll : 0.5;
        },
        target.timeOfDay
      );
      expect(enc).not.toBeNull();
      expect(enc!.speciesId).toBe(target.expectedSpecies);

      const mon = PokemonFactory.create(enc!.speciesId, enc!.level);
      expect(mon.speciesId).toBe(target.expectedSpecies);
      expect(mon.nickname).toBe(target.expectedDisplayName);
      expect(spriteFiles.has(`${mon.speciesId}_front.png`)).toBe(true);
      expect(spriteFiles.has(`${mon.speciesId}_back.png`)).toBe(true);
      expect(iconFiles.has(`${mon.speciesId}.png`)).toBe(true);
    }
  });
});

describe('TownMapUI and PokedexModalRenderer resolve normalized species via DOM clicks', () => {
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

  it('clicks each affected TownMap landmark node and displays canonical names without raw IDs', () => {
    const doc = (globalThis as unknown as { document: Document }).document;
    const ui = new TownMapUI({ containerId: 'modal-container' });
    ui.open('new_bark_town');

    const checks: Array<{ landmarkId: string; expectText: string[]; forbidText: string[] }> = [
      {
        landmarkId: 'national_park',
        expectText: ['nidoran♂', 'nidoran♀'],
        forbidText: ['nidoran-m', 'nidoran-f', 'nidoranm', 'nidoranf'],
      },
      {
        landmarkId: 'route_38',
        expectText: ['farfetch’d'],
        forbidText: ['farfetch_d'],
      },
      {
        landmarkId: 'route_39',
        expectText: ['farfetch’d'],
        forbidText: ['farfetch_d'],
      },
      {
        landmarkId: 'route_43',
        expectText: ['farfetch’d'],
        forbidText: ['farfetch_d'],
      },
    ];

    for (const c of checks) {
      const nodes = Array.from(doc.querySelectorAll('.town-map-node')) as HTMLElement[];
      const node = nodes.find((n) => n.getAttribute('data-landmark-id') === c.landmarkId) ?? null;
      expect(node, `Missing map node for ${c.landmarkId}`).not.toBeNull();
      node!.click();
      const cardHtml = (doc.getElementById('town-map-card')?.innerHTML ?? '').toLowerCase();
      for (const expected of c.expectText) {
        expect(cardHtml).toContain(expected);
      }
      for (const forbidden of c.forbidText) {
        expect(cardHtml).not.toContain(forbidden);
      }
    }

    ui.close();
  });

  it('selects nidoranm, nidoranf, and farfetchd in PokedexModalRenderer with valid sprite files and habitat chips', () => {
    const doc = (globalThis as unknown as { document: Document }).document;
    const modal = doc.createElement('div');
    const menuPanel = doc.createElement('div');
    doc.body.appendChild(modal);
    doc.body.appendChild(menuPanel);

    const seen = new Set(['nidoranm', 'nidoranf', 'farfetchd']);
    const renderer = new PokedexModalRenderer(
      modal,
      menuPanel,
      {
        getCaughtSpeciesIds: () => new Set<string>(),
        getSeenSpeciesIds: () => seen,
      } as any,
      {} as any,
      () => {},
      () => {}
    );
    renderer.openPokedex();

    const checks = [
      { id: 'nidoranm', expectedLandmarks: ['national_park'] },
      { id: 'nidoranf', expectedLandmarks: ['national_park'] },
      { id: 'farfetchd', expectedLandmarks: ['route_38', 'route_39', 'route_43'] },
    ];

    for (const c of checks) {
      const rows = Array.from(modal.querySelectorAll('button[data-dex-id]')) as HTMLElement[];
      const row = rows.find((r) => r.getAttribute('data-dex-id') === c.id) ?? null;
      expect(row, `Missing Pokédex row for ${c.id}`).not.toBeNull();
      row!.click();

      const stageSprite = modal.querySelector('#dex-stage-sprite') as HTMLImageElement | null;
      expect(stageSprite).not.toBeNull();
      expect(stageSprite!.src).toBe(`./assets/sprites/pokemon/${c.id}_front.png`);
      expect(spriteFiles.has(`${c.id}_front.png`)).toBe(true);

      const habitatIds = findHabitatsForSpecies(c.id).map((h) => h.id);
      const chips = Array.from(modal.querySelectorAll('.dex-habitat-chip')) as HTMLElement[];
      for (const lmId of c.expectedLandmarks) {
        expect(habitatIds).toContain(lmId);
        const chip = chips.find((el) => el.getAttribute('data-habitat-landmark') === lmId);
        expect(chip, `Missing habitat chip ${lmId} for ${c.id}`).not.toBeNull();
      }
    }
  });
});
