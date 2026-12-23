import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { Dex } from '@pkmn/dex';
import type { MapData, PokemonInstance, WildEncounterSlot } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { FISHING_DATA } from '../../src/world/fishingData';
import { HEADBUTT_DATA } from '../../src/world/headbuttData';
import { BUG_CONTEST_POOL } from '../../src/world/bugContestPool';
import {
  DEPT_STORE_5F_TM_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
} from '../../src/ui/bag/BagItemCatalogs';

const require = createRequire(import.meta.url);
const {
  GRASS_WEIGHTS,
  WATER_WEIGHTS,
  parseGrassAsm,
  parseWaterAsm,
} = require('../../scripts/sync-canonical-wild-encounters.cjs') as {
  GRASS_WEIGHTS: number[];
  WATER_WEIGHTS: number[];
  parseGrassAsm: (filePath: string) => Record<string, WildEncounterSlot[]>;
  parseWaterAsm: (filePath: string) => Record<string, WildEncounterSlot[]>;
};
const { buildFishingData } = require('../../scripts/build-fishing-data.cjs');
const { buildBugContestData } = require('../../scripts/build-bug-contest-data.cjs');

const repoRoot = path.resolve(__dirname, '../..');
const rawDir = path.join(repoRoot, 'scripts/pokecrystal_raw');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');

function normId(raw: string): string {
  const s = raw.toLowerCase().trim();
  if (s === 'nidoran_m' || s === 'nidoran-m') return 'nidoranm';
  if (s === 'nidoran_f' || s === 'nidoran-f') return 'nidoranf';
  if (s === 'farfetch_d' || s === 'farfetch-d') return 'farfetchd';
  if (s === 'mr__mime' || s === 'mr_mime' || s === 'mr-mime') return 'mrmime';
  if (s === 'ho_oh' || s === 'ho-oh') return 'hooh';
  return s.replace(/[^a-z0-9]/g, '');
}

const mapFiles = fs
  .readdirSync(mapsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const mapsById = new Map<string, MapData>(
  mapFiles.map((f) => {
    const data = JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')) as MapData;
    return [data.id, data];
  })
);
const worldBundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as MapData[];
const bundleById = new Map<string, MapData>(worldBundle.map((m) => [m.id, m]));

/** Deliberate or leftover non-canonical grass tables kept in place (documented in OPEN_ITEMS.md). */
const KNOWN_EXTRA_GRASS_MAPS = new Set(['route_40', 'route_41']);
const KNOWN_EXTRA_GRASS_SLOTS: Record<string, string[]> = {
  burned_tower_b1f: ['magmar'],
  union_cave_b2f: ['wooper'],
};

function parseRawGrass(fileNames: string[]) {
  const out: Record<
    string,
    { rates: [number, number, number]; slots: WildEncounterSlot[] }
  > = {};
  for (const fileName of fileNames) {
    const content = fs.readFileSync(path.join(rawDir, fileName), 'utf8');
    const blocks = content.split(/def_grass_wildmons\s+/);
    for (let i = 1; i < blocks.length; i++) {
      const lines = blocks[i].split(/\r?\n/).map((l) => l.trim());
      const mapId = lines[0].toLowerCase();
      let rates: [number, number, number] = [0, 0, 0];
      let period: 'MORNING' | 'DAY' | 'NIGHT' | null = null;
      let idx = 0;
      const slots: WildEncounterSlot[] = [];

      for (let j = 1; j < lines.length; j++) {
        const line = lines[j];
        if (line.startsWith('end_grass_wildmons')) break;
        const rateMatch = line.match(
          /^db\s+(\d+)\s*percent\s*,\s*(\d+)\s*percent\s*,\s*(\d+)\s*percent/
        );
        if (rateMatch) {
          rates = [Number(rateMatch[1]), Number(rateMatch[2]), Number(rateMatch[3])];
          continue;
        }
        if (line.startsWith('; morn')) {
          period = 'MORNING';
          idx = 0;
          continue;
        }
        if (line.startsWith('; day')) {
          period = 'DAY';
          idx = 0;
          continue;
        }
        if (line.startsWith('; nite')) {
          period = 'NIGHT';
          idx = 0;
          continue;
        }
        const slotMatch = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)/);
        if (slotMatch && period) {
          const level = Number(slotMatch[1]);
          slots.push({
            speciesId: normId(slotMatch[2]),
            minLevel: level,
            maxLevel: level,
            weight: GRASS_WEIGHTS[idx % GRASS_WEIGHTS.length],
            timeOfDay: period,
          });
          idx++;
        }
      }
      out[mapId] = { rates, slots };
    }
  }
  return out;
}

function parseSwarmGrass(filePath: string) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map((l) => l.trim());
  const swarms: Record<string, { rates: [number, number, number]; slots: WildEncounterSlot[] }> =
    {};
  let currentMap: string | null = null;
  let period: 'MORNING' | 'DAY' | 'NIGHT' | null = null;
  let idx = 0;

  for (const line of lines) {
    if (!line || line === 'db -1 ; end') continue;
    const mapMatch = line.match(/^map_id\s+([A-Za-z0-9_]+)/);
    if (mapMatch) {
      currentMap = mapMatch[1].toLowerCase();
      swarms[currentMap] = { rates: [0, 0, 0], slots: [] };
      period = null;
      idx = 0;
      continue;
    }
    if (!currentMap) continue;
    const rateMatch = line.match(
      /^db\s+(\d+)\s*percent\s*,\s*(\d+)\s*percent\s*,\s*(\d+)\s*percent/
    );
    if (rateMatch) {
      swarms[currentMap].rates = [Number(rateMatch[1]), Number(rateMatch[2]), Number(rateMatch[3])];
      continue;
    }
    if (line.startsWith('; morn')) {
      period = 'MORNING';
      idx = 0;
      continue;
    }
    if (line.startsWith('; day')) {
      period = 'DAY';
      idx = 0;
      continue;
    }
    if (line.startsWith('; nite')) {
      period = 'NIGHT';
      idx = 0;
      continue;
    }
    const slotMatch = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)/);
    if (slotMatch && period) {
      const level = Number(slotMatch[1]);
      swarms[currentMap].slots.push({
        speciesId: normId(slotMatch[2]),
        minLevel: level,
        maxLevel: level,
        weight: GRASS_WEIGHTS[idx % GRASS_WEIGHTS.length],
        timeOfDay: period,
      });
      idx++;
    }
  }
  return swarms;
}

function parseMartsAsm(filePath: string) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map((l) => l.trim());
  const marts: Record<string, string[]> = {};
  let current: string | null = null;
  for (const line of lines) {
    if (!line || line.startsWith(';')) continue;
    const header = line.match(/^(Mart[A-Z][A-Za-z0-9_]*):$/);
    if (header) {
      current = header[1];
      marts[current] = [];
      continue;
    }
    if (!current) continue;
    if (line.startsWith('db -1')) {
      current = null;
      continue;
    }
    if (/^db\s+\d+\s*;/.test(line)) continue;
    const item = line.match(/^db\s+([A-Za-z0-9_]+)/);
    if (item) marts[current].push(item[1]);
  }
  return marts;
}

function parsePriceTableAsm(filePath: string) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map((l) => l.trim());
  const tables: Record<string, Array<{ item: string; price: number }>> = {};
  let current: string | null = null;
  for (const line of lines) {
    if (!line || line.startsWith(';')) continue;
    const header = line.match(/^([A-Za-z0-9_]+):$/);
    if (header) {
      current = header[1];
      tables[current] = [];
      continue;
    }
    if (!current) continue;
    if (line.startsWith('db -1')) {
      current = null;
      continue;
    }
    const row = line.match(/^dbw\s+([A-Za-z0-9_]+)\s*,\s*(\d+)/);
    if (row) tables[current].push({ item: row[1], price: Number(row[2]) });
  }
  return tables;
}

interface ParsedEvo {
  type: 'EVOLVE_LEVEL' | 'EVOLVE_ITEM' | 'EVOLVE_TRADE' | 'EVOLVE_HAPPINESS' | 'EVOLVE_STAT';
  parts: string[];
  target: string;
}

function parseEvosAsm(filePath: string) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map((l) => l.trim());
  const out: Record<string, ParsedEvo[]> = {};
  let current: string | null = null;
  for (const line of lines) {
    const h = line.match(/^([A-Za-z0-9_]+)EvosAttacks:$/);
    if (h) {
      current = normId(h[1]);
      out[current] = [];
      continue;
    }
    if (!current) continue;
    if (line.startsWith('db 0')) {
      current = null;
      continue;
    }
    const m = line.match(/^db\s+(EVOLVE_[A-Z]+)\s*,\s*(.+)$/);
    if (m) {
      const parts = m[2].split(',').map((p) => p.trim());
      out[current].push({
        type: m[1] as ParsedEvo['type'],
        parts,
        target: normId(parts[parts.length - 1]),
      });
    }
  }
  return out;
}

describe('Original pokecrystal dataset-wide parity (wild, swarms, marts, evolutions)', () => {
  it('1. Grass wild tables (91 maps): exact parity with johto_grass.asm + kanto_grass.asm (documented exceptions only)', () => {
    const canon = parseRawGrass(['data__wild__johto_grass.asm', 'data__wild__kanto_grass.asm']);
    const canonIds = Object.keys(canon).sort();
    expect(canonIds.length).toBe(91);

    const diffs: string[] = [];
    for (const mapId of canonIds) {
      const fileMap = mapsById.get(mapId);
      const bundleMap = bundleById.get(mapId);
      expect(fileMap, `Missing map JSON: ${mapId}`).toBeDefined();
      expect(bundleMap, `Missing world_maps.json entry: ${mapId}`).toBeDefined();
      expect(fileMap!.grassEncounters ?? []).toEqual(bundleMap!.grassEncounters ?? []);

      const got = fileMap!.grassEncounters ?? [];
      if (mapId === 'ruins_of_alph_inner_chamber') {
        // Compact equivalent: 1 slot Unown Lv. 5 (w=100) vs 21 identical Unown Lv. 5 slots.
        expect(got).toEqual([{ speciesId: 'unown', minLevel: 5, maxLevel: 5, weight: 100 }]);
        continue;
      }

      const extraAllowed = new Set(KNOWN_EXTRA_GRASS_SLOTS[mapId] ?? []);
      const filteredGot = got.filter((s) => !extraAllowed.has(normId(s.speciesId)));
      const expected = canon[mapId].slots;

      if (filteredGot.length !== expected.length) {
        diffs.push(`${mapId}: len got=${filteredGot.length} canon=${expected.length}`);
        continue;
      }
      for (let i = 0; i < expected.length; i++) {
        const g = filteredGot[i];
        const e = expected[i];
        if (
          normId(g.speciesId) !== e.speciesId ||
          g.minLevel !== e.minLevel ||
          g.maxLevel !== e.maxLevel ||
          g.weight !== e.weight ||
          g.timeOfDay !== e.timeOfDay
        ) {
          diffs.push(
            `${mapId}[${i}]: got=${g.speciesId}@${g.minLevel}-${g.maxLevel} w=${g.weight} ${g.timeOfDay} vs canon=${e.speciesId}@${e.minLevel} w=${e.weight} ${e.timeOfDay}`
          );
          break;
        }
      }
    }
    expect(diffs).toEqual([]);

    const extraMaps = [...mapsById.entries()]
      .filter(([id, m]) => (m.grassEncounters?.length ?? 0) > 0 && !canon[id])
      .map(([id]) => id)
      .sort();
    expect(extraMaps).toEqual([...KNOWN_EXTRA_GRASS_MAPS].sort());

    // Runtime check for fixed ruins_of_alph_outside across all three times of day
    const ruinsMap = bundleById.get('ruins_of_alph_outside')!;
    const mm = new MapManager();
    mm.registerMap(ruinsMap);
    mm.setCurrentMap('ruins_of_alph_outside');
    const seenByTime: Record<string, Set<string>> = {
      MORNING: new Set(),
      DAY: new Set(),
      NIGHT: new Set(),
    };
    const midpoints = [0.15, 0.45, 0.7, 0.85, 0.92, 0.97, 0.995];
    for (const tod of ['MORNING', 'DAY', 'NIGHT'] as const) {
      for (const roll of midpoints) {
        let calls = 0;
        const enc = mm.rollWildEncounter(2, undefined, () => (++calls === 1 ? 0.001 : roll), tod);
        expect(enc).not.toBeNull();
        seenByTime[tod].add(enc!.speciesId);
      }
    }
    expect([...seenByTime.MORNING].sort()).toEqual(['natu', 'smeargle']);
    expect([...seenByTime.DAY].sort()).toEqual(['natu', 'smeargle']);
    expect([...seenByTime.NIGHT].sort()).toEqual(['natu', 'quagsire', 'wooper']);
  });

  it('2. Water wild tables (62 maps): exact parity with johto_water.asm + kanto_water.asm', () => {
    expect(WATER_WEIGHTS).toEqual([60, 30, 10]);
    const canonWater = {
      ...parseWaterAsm(path.join(rawDir, 'data__wild__johto_water.asm')),
      ...parseWaterAsm(path.join(rawDir, 'data__wild__kanto_water.asm')),
    };
    const waterIds = Object.keys(canonWater).sort();
    expect(waterIds.length).toBe(62);
    for (const mapId of waterIds) {
      expect(mapsById.get(mapId)?.waterEncounters).toEqual(canonWater[mapId]);
      expect(bundleById.get(mapId)?.waterEncounters).toEqual(canonWater[mapId]);
    }
  });

  it('3. Fishing, Headbutt/Rock Smash, and Bug Contest tables match vendored asm snapshots', () => {
    expect(FISHING_DATA).toEqual(buildFishingData());
    expect(Object.keys(FISHING_DATA.groups).length).toBe(13);
    expect(FISHING_DATA.timeGroups.length).toBe(22);

    expect(Object.keys(HEADBUTT_DATA.sets).length).toBe(8);
    expect(Object.keys(HEADBUTT_DATA.maps).length).toBe(34);
    expect(Object.keys(HEADBUTT_DATA.rockMaps).length).toBe(4);

    expect(BUG_CONTEST_POOL).toEqual(buildBugContestData());
    expect(BUG_CONTEST_POOL.rows.length).toBe(10);
  });

  it('4. Swarms: parses swarm_grass.asm (2 maps) and swarm_water.asm (0 maps); target maps exist', () => {
    const grassSwarms = parseSwarmGrass(path.join(rawDir, 'data__wild__swarm_grass.asm'));
    expect(Object.keys(grassSwarms).sort()).toEqual(['dark_cave_violet_entrance', 'route_35']);
    for (const [mapId, swarm] of Object.entries(grassSwarms)) {
      expect(swarm.slots.length).toBe(21);
      expect(mapsById.has(mapId)).toBe(true);
      expect(bundleById.has(mapId)).toBe(true);
    }
    expect(grassSwarms.dark_cave_violet_entrance.slots.some((s) => s.speciesId === 'dunsparce')).toBe(true);
    expect(grassSwarms.route_35.slots.some((s) => s.speciesId === 'yanma')).toBe(true);

    const waterSwarmRaw = fs.readFileSync(path.join(rawDir, 'data__wild__swarm_water.asm'), 'utf8');
    expect(waterSwarmRaw).not.toMatch(/^\s*map_id\s+/m);
  });

  it('5. Marts: parses all 34 marts + rooftop sale + bargain shop + Buena prizes and documents current global catalog gap', () => {
    const marts = parseMartsAsm(path.join(rawDir, 'data__items__marts.asm'));
    expect(Object.keys(marts).length).toBe(34);
    expect(marts.MartCherrygrove).toEqual(['POTION', 'ANTIDOTE', 'PARLYZ_HEAL', 'AWAKENING']);
    expect(marts.MartUnderground).toEqual([
      'ENERGYPOWDER',
      'ENERGY_ROOT',
      'HEAL_POWDER',
      'REVIVAL_HERB',
    ]);

    const rooftop = parsePriceTableAsm(path.join(rawDir, 'data__items__rooftop_sale.asm'));
    expect(Object.keys(rooftop)).toEqual(['RooftopSaleMart1', 'RooftopSaleMart2']);
    expect(rooftop.RooftopSaleMart1.length).toBe(5);
    expect(rooftop.RooftopSaleMart2.length).toBe(5);

    const bargain = parsePriceTableAsm(path.join(rawDir, 'data__items__bargain_shop.asm'));
    expect(bargain.BargainShopData.length).toBe(5);

    const buenaLines = fs
      .readFileSync(path.join(rawDir, 'data__items__buena_prizes.asm'), 'utf8')
      .split(/\r?\n/)
      .filter((l) => /^\s*db\s+[A-Z0-9_]+,\s*\d+/.test(l));
    expect(buenaLines.length).toBe(9);

    // Current global catalogs in BagItemCatalogs.ts (deliberate Unbound-style expanded items kept intact)
    const soldIds = new Set([
      ...MART_MEDICINE_CATALOG.map((i) => normId(i.id)),
      ...MART_REPEL_CATALOG.map((i) => normId(i.id)),
      ...MART_POKEBALL_CATALOG.map((i) => normId(i.id)),
      ...DEPT_STORE_5F_TM_CATALOG.map((t) => normId(t.id)),
    ]);
    // Core items sold in our global mart catalog must remain present
    for (const id of ['potion', 'superpotion', 'pokeball', 'greatball', 'ultraball', 'repel']) {
      expect(soldIds.has(id)).toBe(true);
    }
    // Track canonical mart items not currently stocked in the global catalog (per-town mart routing is open)
    const allCanonMartItems = new Set(Object.values(marts).flat());
    const unstocked = [...allCanonMartItems].filter((raw) => {
      const n = normId(raw);
      return !soldIds.has(n) && !raw.startsWith('TM_');
    });
    expect(unstocked.sort()).toEqual([
      'BURN_HEAL',
      'CHARCOAL',
      'ENERGYPOWDER',
      'ENERGY_ROOT',
      'ESCAPE_ROPE',
      'FLOWER_MAIL',
      'FULL_HEAL',
      'FULL_RESTORE',
      'HEAL_POWDER',
      'HYPER_POTION',
      'ICE_HEAL',
      'LITEBLUEMAIL',
      'LOVELY_MAIL',
      'MAX_POTION',
      'POKE_DOLL',
      'PORTRAITMAIL',
      'RAGECANDYBAR',
      'REVIVAL_HERB',
      'SLOWPOKETAIL',
      'SURF_MAIL',
      'TINYMUSHROOM',
      'X_ACCURACY',
    ]);
  });

  it('6. Evolutions (all 251 Gen 1-2 species): exact parity between evos_attacks.asm and EvolutionManager', () => {
    const canonEvos = parseEvosAsm(path.join(rawDir, 'data__pokemon__evos_attacks.asm'));
    const speciesList = Object.keys(canonEvos).sort();
    expect(speciesList.length).toBe(251);

    const diffs: string[] = [];
    for (const sp of speciesList) {
      const dexSp = Dex.species.get(sp);
      if (!dexSp.exists) {
        diffs.push(`${sp}: missing in Dex`);
        continue;
      }
      const candidates = EvolutionManager.getEvolutionCandidates(sp);
      const candTargets = new Set(candidates.map((c) => c.targetSpeciesId));
      const canonTargets = new Set(canonEvos[sp].map((e) => e.target));

      for (const t of canonTargets) {
        if (!candTargets.has(t)) diffs.push(`${sp} -> ${t}: missing in EvolutionManager`);
      }
      for (const t of candTargets) {
        if (!canonTargets.has(t)) diffs.push(`${sp} -> ${t}: extra in EvolutionManager`);
      }

      for (const ce of canonEvos[sp]) {
        const de = Dex.species.get(ce.target);
        if (ce.type === 'EVOLVE_LEVEL') {
          if (de.evoLevel !== Number(ce.parts[0])) {
            diffs.push(`${sp} -> ${ce.target}: level asm=${ce.parts[0]} dex=${de.evoLevel}`);
          }
        } else if (ce.type === 'EVOLVE_ITEM') {
          if (de.evoType !== 'useItem' || normId(de.evoItem ?? '') !== normId(ce.parts[0])) {
            diffs.push(`${sp} -> ${ce.target}: item asm=${ce.parts[0]} dex=${de.evoType}/${de.evoItem}`);
          }
        } else if (ce.type === 'EVOLVE_TRADE') {
          const asmItem = ce.parts[0] === '-1' ? '' : normId(ce.parts[0]);
          if (de.evoType !== 'trade' || normId(de.evoItem ?? '') !== asmItem) {
            diffs.push(`${sp} -> ${ce.target}: trade asm=${asmItem} dex=${de.evoType}/${de.evoItem}`);
          }
        } else if (ce.type === 'EVOLVE_HAPPINESS') {
          if (de.evoType !== 'levelFriendship') {
            diffs.push(`${sp} -> ${ce.target}: happiness type mismatch`);
          }
          const cond = ce.parts[0];
          const dCond = de.evoCondition ?? '';
          if (cond === 'TR_MORNDAY' && !dCond.includes('day')) diffs.push(`${sp} -> ${ce.target}: cond=${cond}`);
          if (cond === 'TR_NITE' && !dCond.includes('night')) diffs.push(`${sp} -> ${ce.target}: cond=${cond}`);
          if (cond === 'TR_ANYTIME' && dCond !== '') diffs.push(`${sp} -> ${ce.target}: cond=${cond}`);
        } else if (ce.type === 'EVOLVE_STAT') {
          if (de.evoLevel !== Number(ce.parts[0])) {
            diffs.push(`${sp} -> ${ce.target}: stat level asm=${ce.parts[0]} dex=${de.evoLevel}`);
          }
        }
      }
    }
    expect(diffs).toEqual([]);

    // Exercise EvolutionManager.canEvolve for branching & Link Stone cases
    const eevee: PokemonInstance = PokemonFactory.create('eevee', 20);
    eevee.friendship = 220;
    expect(EvolutionManager.canEvolve(eevee, { trigger: 'LEVEL_UP', timeOfDay: 'DAY' })?.targetSpeciesId).toBe('espeon');
    expect(EvolutionManager.canEvolve(eevee, { trigger: 'LEVEL_UP', timeOfDay: 'NIGHT' })?.targetSpeciesId).toBe('umbreon');
    expect(EvolutionManager.canEvolve(eevee, { trigger: 'ITEM', itemId: 'water-stone' })?.targetSpeciesId).toBe('vaporeon');
    expect(EvolutionManager.canEvolve(eevee, { trigger: 'ITEM', itemId: 'thunder-stone' })?.targetSpeciesId).toBe('jolteon');
    expect(EvolutionManager.canEvolve(eevee, { trigger: 'ITEM', itemId: 'fire-stone' })?.targetSpeciesId).toBe('flareon');

    const tyrogue = PokemonFactory.create('tyrogue', 20);
    tyrogue.stats.attack = 40;
    tyrogue.stats.defense = 30;
    expect(EvolutionManager.canEvolve(tyrogue, { trigger: 'LEVEL_UP' })?.targetSpeciesId).toBe('hitmonlee');
    tyrogue.stats.attack = 30;
    tyrogue.stats.defense = 40;
    expect(EvolutionManager.canEvolve(tyrogue, { trigger: 'LEVEL_UP' })?.targetSpeciesId).toBe('hitmonchan');
    tyrogue.stats.attack = 35;
    tyrogue.stats.defense = 35;
    expect(EvolutionManager.canEvolve(tyrogue, { trigger: 'LEVEL_UP' })?.targetSpeciesId).toBe('hitmontop');
  });

  it('7. Sanity: sync-canonical-wild-encounters.cjs parses ruins_of_alph_outside as 21 canonical slots', () => {
    const parsed = parseGrassAsm(path.join(rawDir, 'data__wild__johto_grass.asm'));
    expect(parsed.ruins_of_alph_outside).toHaveLength(21);
    expect(parsed.ruins_of_alph_outside.some((s) => s.speciesId === 'natu')).toBe(true);
    expect(parsed.ruins_of_alph_outside.some((s) => s.speciesId === 'smeargle')).toBe(true);
    expect(parsed.ruins_of_alph_outside.some((s) => s.speciesId === 'wooper')).toBe(true);
    expect(parsed.ruins_of_alph_outside.some((s) => s.speciesId === 'quagsire')).toBe(true);
  });
});
