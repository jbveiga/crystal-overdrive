import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, WildEncounterSlot } from '../../src/types/game';
import type { TimeOfDay } from '../../src/core/GameClock';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { JOHTO_LANDMARKS, findHabitatsForSpecies } from '../../src/world/townMapData';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { PokedexModalRenderer } from '../../src/ui/start-menu/PokedexModalRenderer';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const rawGrassPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__johto_grass.asm');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');
const spritesDir = path.join(repoRoot, 'public/assets/sprites/pokemon');
const iconsDir = path.join(spritesDir, 'icons');

const GRASS_WEIGHTS = [30, 30, 20, 10, 5, 4, 1];
const PERIOD_MAP: Record<string, TimeOfDay> = {
  morn: 'MORNING',
  day: 'DAY',
  nite: 'NIGHT',
};

function parseCanonicalGrass(targetMapId: string): WildEncounterSlot[] {
  const lines = fs.readFileSync(rawGrassPath, 'utf8').split(/\r?\n/);
  const header = `def_grass_wildmons ${targetMapId.toUpperCase()}`;
  let inside = false;
  let period: TimeOfDay | null = null;
  let slotIdx = 0;
  const slots: WildEncounterSlot[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === header) {
      inside = true;
      continue;
    }
    if (!inside) continue;
    if (line.startsWith('end_grass_wildmons')) break;

    const todMatch = line.match(/^;\s*(morn|day|nite)$/);
    if (todMatch) {
      period = PERIOD_MAP[todMatch[1]];
      slotIdx = 0;
      continue;
    }

    const dbMatch = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)$/);
    if (dbMatch && period) {
      const level = parseInt(dbMatch[1], 10);
      const rawSpecies = dbMatch[2].toLowerCase();
      const speciesId = rawSpecies === 'farfetch_d' ? 'farfetchd' : rawSpecies;
      slots.push({
        speciesId,
        minLevel: level,
        maxLevel: level,
        weight: GRASS_WEIGHTS[slotIdx],
        timeOfDay: period,
      });
      slotIdx++;
    }
  }

  return slots;
}

const TARGET_MAPS = ['route_38', 'route_39'] as const;
const TIME_PERIODS: TimeOfDay[] = ['MORNING', 'DAY', 'NIGHT'];

const spriteFiles = new Set(fs.readdirSync(spritesDir));
const iconFiles = new Set(fs.readdirSync(iconsDir));
const bundleMaps = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as MapData[];
const bundleById = new Map<string, MapData>(bundleMaps.map((m) => [m.id, m]));

const mapTable = TARGET_MAPS.map((mapId) => {
  const mapJson = JSON.parse(
    fs.readFileSync(path.join(mapsDir, `${mapId}.json`), 'utf8')
  ) as MapData;
  const canonical = parseCanonicalGrass(mapId);
  return {
    mapId,
    mapJson,
    bundled: bundleById.get(mapId)!,
    canonical,
  };
});

describe('Route 38 and Route 39 wild encounter parity with pokecrystal_raw', () => {
  it.each(mapTable)(
    '$mapId matches all 21 canonical slots (species, levels, weights, timeOfDay) in map JSON and world_maps.json',
    ({ mapId, mapJson, bundled, canonical }) => {
      expect(canonical).toHaveLength(21);
      expect(mapJson.grassEncounters).toEqual(canonical);
      expect(bundled?.grassEncounters).toEqual(canonical);
      expect(mapJson.grassEncounters.some((s) => s.speciesId === 'farfetchd')).toBe(false);
      expect(bundled?.grassEncounters.some((s) => s.speciesId === 'farfetchd')).toBe(false);

      for (const tod of TIME_PERIODS) {
        const periodSlots = mapJson.grassEncounters.filter((s) => s.timeOfDay === tod);
        expect(periodSlots, `${mapId} ${tod} slot count`).toHaveLength(7);
        const totalWeight = periodSlots.reduce((sum, s) => sum + s.weight, 0);
        expect(totalWeight, `${mapId} ${tod} weight sum`).toBe(100);
      }
    }
  );

  it('rolls every canonical slot across Route 38 and Route 39 for Morning, Day, and Night without yielding Farfetch’d', () => {
    for (const { mapId, mapJson, canonical } of mapTable) {
      const mm = new MapManager();
      mm.registerMap(mapJson);
      mm.setCurrentMap(mapId);

      for (const tod of TIME_PERIODS) {
        const expectedSlots = canonical.filter((s) => s.timeOfDay === tod);
        const totalWeight = expectedSlots.reduce((sum, s) => sum + s.weight, 0);
        let cumulative = 0;

        for (const slot of expectedSlots) {
          const targetRoll = (cumulative + slot.weight * 0.5) / totalWeight;
          cumulative += slot.weight;

          let call = 0;
          const enc = mm.rollWildEncounter(
            2,
            undefined,
            () => {
              call++;
              return call === 1 ? 0.001 : call === 2 ? targetRoll : 0.5;
            },
            tod
          );

          expect(enc, `${mapId} ${tod} slot ${slot.speciesId} Lv.${slot.minLevel}`).not.toBeNull();
          expect(enc!.speciesId).toBe(slot.speciesId);
          expect(enc!.speciesId).not.toBe('farfetchd');
          expect(enc!.level).toBe(slot.minLevel);

          const mon = PokemonFactory.create(enc!.speciesId, enc!.level);
          expect(mon.speciesId).toBe(slot.speciesId);
          expect(spriteFiles.has(`${mon.speciesId}_front.png`)).toBe(true);
          expect(spriteFiles.has(`${mon.speciesId}_back.png`)).toBe(true);
          expect(iconFiles.has(`${mon.speciesId}.png`)).toBe(true);
        }
      }
    }
  });

  it('keeps canonical Farfetch’d on Route 43 in Morning and Day', () => {
    const route43 = JSON.parse(
      fs.readFileSync(path.join(mapsDir, 'route_43.json'), 'utf8')
    ) as MapData;
    const canonical43 = parseCanonicalGrass('route_43');
    expect(canonical43.some((s) => s.speciesId === 'farfetchd')).toBe(true);
    expect(route43.grassEncounters.filter((s) => s.speciesId === 'farfetchd').map((s) => s.timeOfDay)).toEqual([
      'MORNING',
      'DAY',
    ]);
  });
});

describe('Route 38 and Route 39 UI parity via real DOM clicks', () => {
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

  it('clicks Route 38, Route 39, and Route 43 nodes on TownMapUI and checks rendered species cards', () => {
    const doc = (globalThis as unknown as { document: Document }).document;
    const ui = new TownMapUI({ containerId: 'modal-container' });
    ui.open('new_bark_town');

    const cases = [
      ...mapTable.map(({ mapId, canonical }) => ({
        landmarkId: mapId,
        expectedSpecies: [...new Set(canonical.map((s) => s.speciesId))].sort(),
        hasFarfetchd: false,
      })),
      {
        landmarkId: 'route_43',
        expectedSpecies: [...new Set(JOHTO_LANDMARKS.route_43.wildSpecies!)].sort(),
        hasFarfetchd: true,
      },
    ];

    for (const c of cases) {
      expect([...(JOHTO_LANDMARKS[c.landmarkId].wildSpecies ?? [])].sort()).toEqual(c.expectedSpecies);

      const node = (Array.from(doc.querySelectorAll('.town-map-node')) as HTMLElement[]).find(
        (el) => el.getAttribute('data-landmark-id') === c.landmarkId
      );
      expect(node, `Missing TownMapUI node for ${c.landmarkId}`).toBeDefined();
      node!.click();

      const cardHtml = (doc.getElementById('town-map-card')?.innerHTML ?? '').toLowerCase();
      for (const sp of c.expectedSpecies) {
        expect(cardHtml, `${c.landmarkId} card missing ${sp}`).toContain(
          PokemonFactory.formatSpeciesName(sp).toLowerCase()
        );
      }
      if (c.hasFarfetchd) {
        expect(cardHtml).toContain('farfetch’d');
      } else {
        expect(cardHtml).not.toContain('farfetch’d');
        expect(cardHtml).not.toContain('farfetchd');
      }
    }

    ui.close();
  });

  it('clicks Farfetch’d in PokedexModalRenderer and shows Route 43 only (not Route 38 or Route 39)', () => {
    const doc = (globalThis as unknown as { document: Document }).document;
    const modal = doc.createElement('div');
    const menuPanel = doc.createElement('div');
    doc.body.appendChild(modal);
    doc.body.appendChild(menuPanel);

    const renderer = new PokedexModalRenderer(
      modal,
      menuPanel,
      {
        getCaughtSpeciesIds: () => new Set<string>(),
        getSeenSpeciesIds: () => new Set(['farfetchd']),
      } as any,
      {} as any,
      () => {},
      () => {}
    );
    renderer.openPokedex();

    const row = (Array.from(modal.querySelectorAll('button[data-dex-id]')) as HTMLElement[]).find(
      (el) => el.getAttribute('data-dex-id') === 'farfetchd'
    );
    expect(row).toBeDefined();
    row!.click();

    const chipIds = (Array.from(modal.querySelectorAll('.dex-habitat-chip')) as HTMLElement[]).map(
      (el) => el.getAttribute('data-habitat-landmark')
    );
    expect(chipIds).toContain('route_43');
    expect(chipIds).not.toContain('route_38');
    expect(chipIds).not.toContain('route_39');

    const habitatIds = findHabitatsForSpecies('farfetchd').map((h) => h.id);
    expect(habitatIds).toEqual(['route_43']);
  });
});
