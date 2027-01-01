/**
 * Dataset-wide parity audit comparing EVERY wild encounter table in Crystal Overdrive
 * (grass, water, swarms, Bug-Catching Contest, fishing, headbutt/rock smash) against
 * scripts/pokecrystal_raw/data__wild__*.asm, plus real-input encounter checks.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, WildEncounterSlot } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { GRASS_SWARMS, SWARM_CALLERS } from '../../src/world/swarms';
import { BUG_CONTEST_POOL } from '../../src/world/bugContestPool';
import { FISHING_DATA } from '../../src/world/fishingData';
import { findHabitatsForSpecies } from '../../src/world/townMapData';

const repoRoot = path.resolve(__dirname, '../..');
const rawDir = path.join(repoRoot, 'scripts/pokecrystal_raw');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');

const GRASS_WEIGHTS = [30, 30, 20, 10, 5, 4, 1];
const WATER_WEIGHTS = [60, 30, 10];
const TIMES = ['MORNING', 'DAY', 'NIGHT'] as const;
type TimeOfDay = (typeof TIMES)[number];

/** Famous Pokémon Crystal wild omissions (absent from all data__wild__*.asm tables). */
const CRYSTAL_OMITTED_SPECIES = ['mareep', 'flaaffy', 'girafarig', 'vulpix', 'mankey'] as const;
/** Listed in OPEN_ITEMS.md as missing from map files, but actually present in ContestMons. */
const CONTEST_ONLY_SPECIES = ['scyther', 'pinsir'] as const;

function normSpecies(raw: string): string {
  const s = raw.toLowerCase().trim();
  if (s === 'nidoran_m') return 'nidoranm';
  if (s === 'nidoran_f') return 'nidoranf';
  if (s === 'farfetch_d') return 'farfetchd';
  if (s === 'mr__mime' || s === 'mr_mime') return 'mrmime';
  if (s === 'ho_oh') return 'hooh';
  return s.replace(/_/g, '');
}

function parsePctByte(expr: string): number {
  const m = expr.trim().match(/^(\d+)\s+percent(?:\s*\+\s*(\d+))?$/);
  if (!m) throw new Error(`Unexpected percent expression: ${expr}`);
  return Math.floor((Number(m[1]) * 255) / 100) + (m[2] ? Number(m[2]) : 0);
}

interface ParsedGrassTable {
  rates: Record<TimeOfDay, number>;
  slots: Array<{ speciesId: string; level: number; weight: number; timeOfDay: TimeOfDay }>;
}

function parseGrassAsm(filename: string): Record<string, ParsedGrassTable> {
  const text = fs.readFileSync(path.join(rawDir, filename), 'utf8');
  const out: Record<string, ParsedGrassTable> = {};
  let cur: string | null = null;
  let slotIdx = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split(';')[0].trim();
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^def_grass_wildmons\s+([A-Z0-9_]+)$/))) {
      cur = m[1].toLowerCase();
      slotIdx = 0;
      out[cur] = { rates: { MORNING: 0, DAY: 0, NIGHT: 0 }, slots: [] };
    } else if (line === 'end_grass_wildmons') {
      cur = null;
    } else if (cur && (m = line.match(/^db\s+(\d+)\s+percent,\s*(\d+)\s+percent,\s*(\d+)\s+percent$/))) {
      out[cur].rates = { MORNING: Number(m[1]), DAY: Number(m[2]), NIGHT: Number(m[3]) };
    } else if (cur && (m = line.match(/^db\s+(\d+),\s*([A-Z0-9_]+)$/))) {
      out[cur].slots.push({
        speciesId: normSpecies(m[2]),
        level: Number(m[1]),
        weight: GRASS_WEIGHTS[slotIdx % 7],
        timeOfDay: TIMES[Math.floor(slotIdx / 7)],
      });
      slotIdx++;
    }
  }
  return out;
}

interface ParsedWaterTable {
  rate: number;
  slots: Array<{ speciesId: string; level: number; weight: number }>;
}

function parseWaterAsm(filename: string): Record<string, ParsedWaterTable> {
  const text = fs.readFileSync(path.join(rawDir, filename), 'utf8');
  const out: Record<string, ParsedWaterTable> = {};
  let cur: string | null = null;
  let slotIdx = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split(';')[0].trim();
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^def_water_wildmons\s+([A-Z0-9_]+)$/))) {
      cur = m[1].toLowerCase();
      slotIdx = 0;
      out[cur] = { rate: 0, slots: [] };
    } else if (line === 'end_water_wildmons') {
      cur = null;
    } else if (cur && (m = line.match(/^db\s+(\d+)\s+percent$/))) {
      out[cur].rate = Number(m[1]);
    } else if (cur && (m = line.match(/^db\s+(\d+),\s*([A-Z0-9_]+)$/))) {
      out[cur].slots.push({
        speciesId: normSpecies(m[2]),
        level: Number(m[1]),
        weight: WATER_WEIGHTS[slotIdx],
      });
      slotIdx++;
    }
  }
  return out;
}

/** Aggregates encounter weights per (timeOfDay, speciesId, minLevel, maxLevel). */
function aggregateByTime(
  slots: ReadonlyArray<WildEncounterSlot | { speciesId: string; level: number; weight: number; timeOfDay?: TimeOfDay }>
): Record<string, number> {
  const totals = new Map<string, number>();
  for (const s of slots) {
    const min = 'minLevel' in s ? s.minLevel : s.level;
    const max = 'maxLevel' in s ? s.maxLevel : s.level;
    const tods: readonly string[] = s.timeOfDay && s.timeOfDay !== 'ANY' ? [s.timeOfDay] : TIMES;
    for (const tod of tods) {
      const key = `${tod}|${s.speciesId}|${min}-${max}`;
      totals.set(key, (totals.get(key) ?? 0) + s.weight);
    }
  }
  return Object.fromEntries([...totals.entries()].sort());
}

function aggregateWater(
  slots: ReadonlyArray<WildEncounterSlot | { speciesId: string; level: number; weight: number }>
): Record<string, number> {
  const totals = new Map<string, number>();
  for (const s of slots) {
    const min = 'minLevel' in s ? s.minLevel : s.level;
    const max = 'maxLevel' in s ? s.maxLevel : s.level;
    const key = `${s.speciesId}|${min}-${max}`;
    totals.set(key, (totals.get(key) ?? 0) + s.weight);
  }
  return Object.fromEntries([...totals.entries()].sort());
}

const origGrass = {
  ...parseGrassAsm('data__wild__johto_grass.asm'),
  ...parseGrassAsm('data__wild__kanto_grass.asm'),
};
const origWater = {
  ...parseWaterAsm('data__wild__johto_water.asm'),
  ...parseWaterAsm('data__wild__kanto_water.asm'),
};

const ourMaps = new Map<string, MapData>();
for (const f of fs.readdirSync(mapsDir).filter((n) => n.endsWith('.json')).sort()) {
  const data = JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')) as MapData;
  ourMaps.set(data.id, data);
}

describe('Dataset-wide wild, swarm, contest, fishing & headbutt parity vs pokecrystal', () => {
  it('matches all 91 grass encounter tables (species, levels, weights, time of day, rates) with 0 extras', () => {
    const diffs: string[] = [];
    for (const [mapId, orig] of Object.entries(origGrass)) {
      const ours = ourMaps.get(mapId);
      if (!ours) {
        diffs.push(`${mapId}: missing map`);
        continue;
      }
      if (JSON.stringify(ours.encounterRates?.grass) !== JSON.stringify(orig.rates)) {
        diffs.push(`${mapId}: grass rates ${JSON.stringify(ours.encounterRates?.grass)} != ${JSON.stringify(orig.rates)}`);
      }
      const origAgg = aggregateByTime(orig.slots);
      const ourAgg = aggregateByTime(ours.grassEncounters ?? []);
      if (JSON.stringify(ourAgg) !== JSON.stringify(origAgg)) {
        diffs.push(`${mapId}: grass slots mismatch`);
      }
    }
    const extraMaps = [...ourMaps.values()]
      .filter((m) => (m.grassEncounters?.length ?? 0) > 0 && !(m.id in origGrass))
      .map((m) => m.id);
    expect(Object.keys(origGrass).length).toBe(91);
    expect(diffs).toEqual([]);
    expect(extraMaps).toEqual([]);
  });

  it('matches all 62 water encounter tables (species, levels, weights, rates) with 0 extras', () => {
    const diffs: string[] = [];
    for (const [mapId, orig] of Object.entries(origWater)) {
      const ours = ourMaps.get(mapId);
      if (!ours) {
        diffs.push(`${mapId}: missing map`);
        continue;
      }
      if (ours.encounterRates?.water !== orig.rate) {
        diffs.push(`${mapId}: water rate ${ours.encounterRates?.water} != ${orig.rate}`);
      }
      if (JSON.stringify(aggregateWater(ours.waterEncounters ?? [])) !== JSON.stringify(aggregateWater(orig.slots))) {
        diffs.push(`${mapId}: water slots mismatch`);
      }
    }
    const extraMaps = [...ourMaps.values()]
      .filter((m) => (m.waterEncounters?.length ?? 0) > 0 && !(m.id in origWater))
      .map((m) => m.id);
    expect(Object.keys(origWater).length).toBe(62);
    expect(diffs).toEqual([]);
    expect(extraMaps).toEqual([]);
  });

  it('matches data__wild__swarm_grass.asm and confirms data__wild__swarm_water.asm is empty', () => {
    const grassAsm = fs.readFileSync(path.join(rawDir, 'data__wild__swarm_grass.asm'), 'utf8');
    const origSwarms = grassAsm
      .split(/^\s*map_id\s+/m)
      .slice(1)
      .map((block) => {
        const lines = block.split(/\r?\n/);
        return {
          mapId: lines[0].trim().toLowerCase(),
          rates: [...lines[1].matchAll(/(\d+) percent/g)].map((m) => Number(m[1])),
          slots: [...block.matchAll(/^\s*db\s+(\d+),\s*([A-Z0-9_]+)/gm)].map((m) => ({
            level: Number(m[1]),
            speciesId: normSpecies(m[2]),
          })),
        };
      });

    expect(GRASS_SWARMS.map((s) => s.mapId)).toEqual(origSwarms.map((o) => o.mapId));
    for (const [i, swarm] of GRASS_SWARMS.entries()) {
      expect(TIMES.map((t) => swarm.rates[t])).toEqual(origSwarms[i].rates);
      expect(swarm.slots.map((s) => ({ level: s.minLevel, speciesId: s.speciesId }))).toEqual(origSwarms[i].slots);
      expect(swarm.slots.every((s) => s.minLevel === s.maxLevel)).toBe(true);
    }
    expect(SWARM_CALLERS.map((c) => c.swarm)).toEqual(['DUNSPARCE', 'YANMA', 'QWILFISH']);

    const waterAsm = fs.readFileSync(path.join(rawDir, 'data__wild__swarm_water.asm'), 'utf8');
    expect(waterAsm).not.toMatch(/^\s*map_id\s+/m);
  });

  it('matches data__wild__bug_contest_mons.asm and confirms Scyther and Pinsir are contest-only', () => {
    const asm = fs.readFileSync(path.join(rawDir, 'data__wild__bug_contest_mons.asm'), 'utf8');
    const rows: Array<{ weight: number; speciesId: string; minLevel: number; maxLevel: number }> = [];
    let fallback: { speciesId: string; minLevel: number; maxLevel: number } | null = null;
    for (const rawLine of asm.split(/\r?\n/)) {
      const m = rawLine.trim().match(/^db\s+(-?\d+),\s*([A-Z0-9_]+),\s*(\d+),\s*(\d+)$/);
      if (!m) continue;
      const weight = Number(m[1]);
      if (weight === -1) {
        fallback = { speciesId: normSpecies(m[2]), minLevel: Number(m[3]), maxLevel: Number(m[4]) };
      } else {
        rows.push({ weight, speciesId: normSpecies(m[2]), minLevel: Number(m[3]), maxLevel: Number(m[4]) });
      }
    }
    expect(BUG_CONTEST_POOL).toEqual({ rows, fallback });

    for (const sp of CONTEST_ONLY_SPECIES) {
      expect(BUG_CONTEST_POOL.rows.some((r) => r.speciesId === sp)).toBe(true);
    }
  });

  it('matches all 13 fishing groups and all 22 TimeFishGroups in data__wild__fish.asm', () => {
    const asm = fs.readFileSync(path.join(rawDir, 'data__wild__fish.asm'), 'utf8');
    const groupKey = (k: string) =>
      k === 'whirlislands' ? 'whirl_islands' : k === 'qwilfish_noswarm' ? 'qwilfish_no_swarm' : k;

    const origGroups: Record<string, { chance: number; old: unknown[]; good: unknown[]; super: unknown[] }> = {};
    const origChances: Record<string, number> = {};
    const origTimeGroups: Array<{ day: { speciesId: string; level: number }; night: { speciesId: string; level: number } }> = [];
    let curGroup: string | null = null;
    let curRod: 'old' | 'good' | 'super' | null = null;
    let inTime = false;

    for (const rawLine of asm.split(/\r?\n/)) {
      const line = rawLine.split(';')[0].trim();
      if (!line) continue;
      if (line === 'TimeFishGroups:') {
        inTime = true;
        continue;
      }
      if (inTime) {
        const tm = line.match(/^db\s+([A-Z0-9_]+),\s*(\d+),\s*([A-Z0-9_]+),\s*(\d+)$/);
        if (tm) {
          origTimeGroups.push({
            day: { speciesId: normSpecies(tm[1]), level: Number(tm[2]) },
            night: { speciesId: normSpecies(tm[3]), level: Number(tm[4]) },
          });
        }
        continue;
      }
      let m: RegExpMatchArray | null;
      if ((m = line.match(/^fishgroup\s+(\d+\s+percent(?:\s*\+\s*\d+)?),\s*\.([A-Za-z0-9_]+)_Old/))) {
        origChances[groupKey(m[2].toLowerCase())] = parsePctByte(m[1]);
      } else if ((m = line.match(/^\.([A-Za-z0-9_]+)_(Old|Good|Super):$/))) {
        curGroup = groupKey(m[1].toLowerCase());
        curRod = m[2].toLowerCase() as 'old' | 'good' | 'super';
        origGroups[curGroup] ??= { chance: origChances[curGroup], old: [], good: [], super: [] };
      } else if (curGroup && curRod && (m = line.match(/^db\s+(\d+\s+percent(?:\s*\+\s*\d+)?),\s*time_group\s+(\d+)$/))) {
        origGroups[curGroup][curRod].push({ upTo: parsePctByte(m[1]), timeGroup: Number(m[2]) });
      } else if (curGroup && curRod && (m = line.match(/^db\s+(\d+\s+percent(?:\s*\+\s*\d+)?),\s*([A-Z0-9_]+),\s*(\d+)$/))) {
        origGroups[curGroup][curRod].push({ upTo: parsePctByte(m[1]), speciesId: normSpecies(m[2]), level: Number(m[3]) });
      }
    }
    // In data__wild__fish.asm, .Qwilfish_NoSwarm_* aliases directly into .Qwilfish_*.
    if (origGroups.qwilfish_no_swarm && origGroups.qwilfish) {
      origGroups.qwilfish_no_swarm = { ...origGroups.qwilfish, chance: origChances.qwilfish_no_swarm };
    }

    expect(Object.keys(origGroups).length).toBe(13);
    expect(origTimeGroups.length).toBe(22);
    expect(FISHING_DATA.groups).toEqual(origGroups);
    expect(FISHING_DATA.timeGroups).toEqual(origTimeGroups);
  });

  it('matches all 34 TreeMonMaps, 4 RockMonMaps, and 8 TreeMonSet tables', () => {
    const hb = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/assets/data/headbutt.json'), 'utf8'));
    const mapsAsm = fs.readFileSync(path.join(rawDir, 'data__wild__treemon_maps.asm'), 'utf8');
    const setsAsm = fs.readFileSync(path.join(rawDir, 'data__wild__treemons.asm'), 'utf8');

    const origTreeMaps: Record<string, string> = {};
    const origRockMaps: string[] = [];
    let section: 'tree' | 'rock' | null = null;
    for (const rawLine of mapsAsm.split(/\r?\n/)) {
      const line = rawLine.split(';')[0].trim();
      if (line === 'TreeMonMaps:') { section = 'tree'; continue; }
      if (line === 'RockMonMaps:') { section = 'rock'; continue; }
      const m = line.match(/^treemon_map\s+([A-Z0-9_]+),\s*TREEMON_SET_([A-Z]+)$/);
      if (!m) continue;
      if (section === 'tree') origTreeMaps[m[1].toLowerCase()] = m[2].toLowerCase();
      else if (section === 'rock') origRockMaps.push(m[1].toLowerCase());
    }
    expect(Object.keys(origTreeMaps).length).toBe(34);
    expect(hb.maps).toEqual(origTreeMaps);
    expect(Object.keys(hb.rockMaps).sort()).toEqual(origRockMaps.sort());

    const origSets: Record<string, { common: unknown[]; rare: unknown[] }> = {};
    let curSet: string | null = null;
    let rarity: 'common' | 'rare' | null = null;
    for (const rawLine of setsAsm.split(/\r?\n/)) {
      const line = rawLine.trim();
      let m: RegExpMatchArray | null;
      if ((m = line.match(/^TreeMonSet_([A-Za-z]+):$/))) {
        curSet = m[1].toLowerCase();
        origSets[curSet] = { common: [], rare: [] };
        rarity = curSet === 'rock' ? 'common' : null;
      } else if (line === '; common') {
        rarity = 'common';
      } else if (line === '; rare') {
        rarity = 'rare';
      } else if (curSet && rarity && (m = line.match(/^db\s+(\d+),\s*([A-Z0-9_]+),\s*(\d+)$/))) {
        origSets[curSet][rarity].push({
          weight: Number(m[1]),
          speciesId: normSpecies(m[2]),
          level: Number(m[3]),
        });
      }
    }
    expect(Object.keys(origSets).length).toBe(8);
    expect(hb.sets).toEqual(origSets);
  });

  it('confirms the 5 Crystal-omitted species appear in no wild/swarm/contest/fishing/treemon data or town map habitat', () => {
    const wildAsmFiles = fs.readdirSync(rawDir).filter((f) => f.startsWith('data__wild__') && f.endsWith('.asm'));
    const combinedAsm = wildAsmFiles.map((f) => fs.readFileSync(path.join(rawDir, f), 'utf8')).join('\n');

    for (const sp of CRYSTAL_OMITTED_SPECIES) {
      expect(combinedAsm, `${sp} in pokecrystal data__wild__*.asm`).not.toMatch(new RegExp(`\\b${sp.toUpperCase()}\\b`));
      const mapHits = [...ourMaps.values()].filter(
        (m) =>
          (m.grassEncounters ?? []).some((s) => s.speciesId === sp) ||
          (m.waterEncounters ?? []).some((s) => s.speciesId === sp)
      );
      expect(mapHits.map((m) => m.id)).toEqual([]);
      expect(findHabitatsForSpecies(sp)).toEqual([]);
    }
  });

  it('matches data__wild__probabilities.asm weights and rockMaps set values', () => {
    const probAsm = fs.readFileSync(path.join(rawDir, 'data__wild__probabilities.asm'), 'utf8');
    const parseProbTable = (label: string): number[] => {
      const m = probAsm.match(new RegExp(`${label}:[\\s\\S]*?assert_table_length`));
      expect(m).toBeTruthy();
      const cum = [...m![0].matchAll(/^\s*mon_prob\s+(\d+),\s*\d+/gm)].map((x) => Number(x[1]));
      return cum.map((v, i) => (i === 0 ? v : v - cum[i - 1]));
    };
    expect(parseProbTable('GrassMonProbTable')).toEqual(GRASS_WEIGHTS);
    expect(parseProbTable('WaterMonProbTable')).toEqual(WATER_WEIGHTS);

    const hb = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/assets/data/headbutt.json'), 'utf8')) as {
      rockMaps: Record<string, string>;
    };
    expect(Object.values(hb.rockMaps).every((v) => v === 'rock')).toBe(true);
  });

  it('matches per-map fishing groups in fishing.json against data__maps__maps.asm across all 364 maps', () => {
    const mapsAsm = fs.readFileSync(path.join(rawDir, 'data__maps__maps.asm'), 'utf8');
    const aliases: Record<string, string> = {
      battle_tower_lobby: 'battletower1f',
      cerulean_badge_house: 'ceruleangymbadgespeechhouse',
      cerulean_trade_house: 'ceruleantradespeechhouse',
      goldenrod_bill_house: 'billshouse',
      lavender_radio_tower_1f: 'lavradiotower1f',
      mahogany_mart: 'mahoganymart1f',
      pewter_nidoran_house: 'pewternidoranspeechhouse',
      pewter_snooze_house: 'pewtersnoozespeechhouse',
      route_5_underground_entrance: 'route5undergroundpathentrance',
      route_6_underground_entrance: 'route6undergroundpathentrance',
      vermilion_digletts_house: 'vermiliondiglettscavespeechhouse',
      vermilion_fishing_house: 'vermilionfishingspeechhouse',
      vermilion_magnet_train_house: 'vermilionmagnettrainspeechhouse',
      viridian_nickname_house: 'viridiannicknamespeechhouse',
    };
    const normMap = (s: string) => s.toLowerCase().replace(/_/g, '').replace(/pokecenter1f$/, 'pokecenter');
    const origFishGroup = new Map<string, string>();
    for (const line of mapsAsm.split(/\r?\n/)) {
      const m = line.match(/^\s*map\s+(\w+),\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*FISHGROUP_(\w+)/);
      if (m) origFishGroup.set(normMap(m[1]), m[2].toLowerCase());
    }
    const diffs: string[] = [];
    for (const [mapId, group] of Object.entries(FISHING_DATA.maps)) {
      const key = aliases[mapId] ?? normMap(mapId);
      const expected = origFishGroup.get(key);
      if (!expected) diffs.push(`${mapId}: no matching map in data__maps__maps.asm`);
      else if (expected !== group) diffs.push(`${mapId}: ${group} != ${expected}`);
    }
    expect(Object.keys(FISHING_DATA.maps).length).toBe(ourMaps.size);
    expect(diffs).toEqual([]);
  });

  it('keeps world_maps.json wild tables and rates in sync with all individual map JSON files and constants__map_constants.asm', () => {
    const mc = fs.readFileSync(path.join(rawDir, 'constants__map_constants.asm'), 'utf8');
    const allConsts = new Set([...mc.matchAll(/^\s*map_const\s+([A-Z0-9_]+),/gm)].map((m) => m[1].toLowerCase()));
    for (const id of [...Object.keys(origGrass), ...Object.keys(origWater)]) {
      expect(allConsts.has(id), `${id} in constants__map_constants.asm`).toBe(true);
    }

    const worldRaw = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/assets/data/world_maps.json'), 'utf8')) as
      | MapData[]
      | Record<string, MapData>;
    const worldList = Array.isArray(worldRaw) ? worldRaw : Object.values(worldRaw);
    const worldById = new Map(worldList.map((m) => [m.id, m]));
    const diffs: string[] = [];
    for (const [id, data] of ourMaps.entries()) {
      const wm = worldById.get(id);
      if (!wm) {
        diffs.push(`${id}: missing in world_maps.json`);
        continue;
      }
      if (JSON.stringify(wm.grassEncounters) !== JSON.stringify(data.grassEncounters)) diffs.push(`${id}: grassEncounters`);
      if (JSON.stringify(wm.waterEncounters) !== JSON.stringify(data.waterEncounters)) diffs.push(`${id}: waterEncounters`);
      if (JSON.stringify(wm.encounterRates) !== JSON.stringify(data.encounterRates)) diffs.push(`${id}: encounterRates`);
    }
    expect(worldById.size).toBe(ourMaps.size);
    expect(diffs).toEqual([]);
  });
});

describe('Real-input encounter proofs (Scyther, Pinsir & Ruins of Alph Unown)', () => {
  function walkOneStepAndRoll(
    mapId: string,
    tileType: 0 | 2,
    timeOfDay: TimeOfDay,
    rolls: number[],
    isBugContestActive: boolean,
    flags: string[] = []
  ): Array<{ speciesId: string; level: number }> {
    const data = ourMaps.get(mapId)!;
    const mm = new MapManager();
    mm.registerMap(data);
    mm.setCurrentMap(mapId);
    const at = data.collisionGrid.findIndex(
      (t, i) =>
        t === tileType &&
        data.collisionGrid[i + 1] === tileType &&
        i % data.width < data.width - 1 &&
        !data.warps.some((w) => w.y === Math.floor(i / data.width) && Math.abs(w.x - (i % data.width)) < 3)
    );
    const x = at % data.width;
    const y = Math.floor(at / data.width);
    const player = {
      id: 'player', x, y, gridX: x, gridY: y, renderX: x, renderY: y, targetX: x, targetY: y,
      direction: 'RIGHT', isMoving: false, progress: 0, speed: 4, spriteType: 'boy',
    };
    const met: Array<{ speciesId: string; level: number }> = [];
    const noop = () => {};
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
    });
    const keys = new OverworldTouchAndKeyController({
      rootElement: { querySelector: () => null } as never,
      isDialogueOpen: () => false,
      isVisible: () => true,
    } as never);
    keys.initDOM();
    for (const fn of listeners.keydown) {
      fn({ key: 'ArrowRight', code: 'ArrowRight', repeat: false, preventDefault: noop });
    }
    const queue = [...rolls];
    const random = vi.spyOn(Math, 'random').mockImplementation(() => queue.shift() ?? 0.5);
    const ctx = {
      getGameState: () => 'OVERWORLD', isCutsceneLocked: () => false, player, mapManager: mm,
      gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => timeOfDay },
      overworldRenderer: { updateAmbientLighting: noop, spawnGrassRustle: noop, updateCamera: noop, updatePlayerSprite: noop, updateNpcSprites: noop },
      overworldHUD: { getHeldDirection: () => keys.getHeldDirection(), consumePendingTouchTurnDirection: () => keys.consumePendingTouchTurnDirection(), setPlayerDirection: noop, isDialogueOpen: () => false, showToast: noop },
      getActiveMapNpcs: () => [], populateWorldNpcs: noop, handleMapTransition: noop, addPlayTimeDelta: noop,
      overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
      storyFlags: new Set<string>(flags), itemfinderHUD: { isActive: () => false },
      dayCareManager: { onStepTaken: () => 1 }, playerParty: [{ speciesId: 'cyndaquil' }],
      seenSpecies: new Set<string>(), defeatedTrainers: new Set<string>(),
      roamingManager: { getActiveRoamerOnRoute: () => undefined }, inventory: { balls: {}, items: {} },
      bugContestManager: { state: { isActive: isBugContestActive } },
      triggerWildEncounter: (mon: { speciesId: string; level: number }) => {
        met.push({ speciesId: mon.speciesId, level: mon.level });
      },
    };
    try {
      for (let i = 0; i < 40 && met.length === 0; i++) {
        OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as never);
      }
    } finally {
      random.mockRestore();
      vi.unstubAllGlobals();
    }
    return met;
  }

  it.each([
    ['scyther', 0.92, 0, 13],
    ['scyther', 0.92, 0.99, 14],
    ['pinsir', 0.97, 0, 13],
    ['pinsir', 0.97, 0.99, 14],
  ] as const)(
    'walking right in National Park during the Bug-Catching Contest encounters %s (roll=%s, lvlRoll=%s -> Lv.%i)',
    (speciesId, speciesRoll, levelRoll, expectedLevel) => {
      const met = walkOneStepAndRoll('national_park', 2, 'DAY', [0, speciesRoll, levelRoll], true);
      expect(met).toEqual([{ speciesId, level: expectedLevel }]);
    }
  );

  it.each(TIMES)(
    'walking right in Ruins of Alph Inner Chamber (%s) is quiet before puzzle and encounters Unown Lv. 5 after',
    (timeOfDay) => {
      expect(walkOneStepAndRoll('ruins_of_alph_inner_chamber', 0, timeOfDay, [0, 0.5, 0], false)).toEqual([]);
      const met = walkOneStepAndRoll(
        'ruins_of_alph_inner_chamber',
        0,
        timeOfDay,
        [0, 0.5, 0],
        false,
        ['EVENT_MADE_UNOWN_APPEAR_IN_RUINS']
      );
      expect(met).toEqual([{ speciesId: 'unown', level: 5 }]);
    }
  );
});
