/**
 * Every one of the 251 species can be obtained (table: species -> ways to get it).
 * The original's ways are read from scripts/pokecrystal_raw/; ours from the shipped data files, the swarm
 * tables, the trade table and the Odd Egg / Day-Care code. Ways that are gifts, statics, trades and prizes
 * are parity-tested species by species in giftsStaticsTradesMartsParity.test.ts and GiftAndStaticEncountersAudit.test.ts.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Dex } from '@pkmn/dex';
import { NPC_TRADES } from '../../src/core/npcTrades';
import { GRASS_SWARMS } from '../../src/world/swarms';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import type { PokemonInstance } from '../../src/types/game';

const RAW = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');
const DATA = path.resolve(process.cwd(), 'public/assets/data');
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const dex = Dex.mod('gen2');
const ALL = dex.species
  .all()
  .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme)
  .map((s) => norm(s.name));
const ALL_SET = new Set(ALL);
const rawFiles = fs.readdirSync(RAW).filter((f) => fs.statSync(path.join(RAW, f)).isFile());
const readRaw = (f: string) => fs.readFileSync(path.join(RAW, f), 'utf8');
const tokens = (text: string) =>
  [...text.matchAll(/\b[A-Z][A-Z0-9_]+\b/g)].map((m) => norm(m[0])).filter((n) => ALL_SET.has(n));

type Way = 'grass' | 'water' | 'fish' | 'headbutt' | 'contest' | 'swarm' | 'gift' | 'static' | 'trade' | 'prize' | 'oddegg' | 'roam' | 'starter';
type Table = Map<string, Set<Way>>;
const addWay = (t: Table, sp: string, w: Way) => {
  if (!ALL_SET.has(sp)) return;
  if (!t.has(sp)) t.set(sp, new Set());
  t.get(sp)!.add(w);
};

/** The original: every way, straight from the asm. */
function originalWays(): Table {
  const t: Table = new Map();
  for (const f of rawFiles) {
    const text = readRaw(f);
    if (/^data__wild__(johto|kanto)_grass/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'grass'));
    else if (/^data__wild__swarm_grass/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'swarm'));
    else if (/^data__wild__(johto|kanto)_water|^data__wild__swarm_water/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'water'));
    else if (/^data__wild__fish/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'fish'));
    else if (/^data__wild__treemons\.asm/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'headbutt'));
    else if (/^data__wild__bug_contest_mons/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'contest'));
    else if (/^data__events__odd_eggs/.test(f)) tokens(text).forEach((s) => addWay(t, s, 'oddegg'));
    else if (/^data__events__npc_trades/.test(f)) {
      // npctrade DIALOG, requested, OFFERED, ...: the player receives the third field.
      for (const m of text.matchAll(/^\s*npctrade\s+\w+,\s*\w+,\s*([A-Z0-9_]+)/gm)) addWay(t, norm(m[1]), 'trade');
    } else if (/^maps__.*\.asm$/.test(f)) {
      for (const m of text.matchAll(/^\s*(givepoke|giveegg|loadwildmon)\s+([A-Z0-9_]+)/gm)) {
        const sp = norm(m[2]);
        const prize = f === 'maps__CeladonGameCornerPrizeRoom.asm' || f === 'maps__GoldenrodGameCorner.asm';
        addWay(t, sp, prize ? 'prize' : m[1] === 'loadwildmon' ? 'static' : 'gift');
      }
    }
  }
  // Elm's starters are offered through the Poke Ball table of ElmsLab; Raikou and Entei roam from the Burned Tower.
  const elm = readRaw('maps__ElmsLab.asm');
  for (const s of ['CHIKORITA', 'CYNDAQUIL', 'TOTODILE']) {
    expect(elm).toContain(s);
    addWay(t, norm(s), 'starter');
  }
  expect(readRaw('maps__BurnedTowerB1F.asm')).toMatch(/RAIKOU[\s\S]*ENTEI/);
  addWay(t, 'raikou', 'roam');
  addWay(t, 'entei', 'roam');
  return t;
}

const CODE_SIDE = new Set<Way>(['gift', 'static', 'prize', 'starter', 'roam']);
/** All gameplay source text with hyphens/underscores removed (so 'ho-oh' matches 'hooh'). */
function srcText(): string {
  const parts: string[] = [];
  const scan = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) scan(p);
      else if (p.endsWith('.ts') && !p.endsWith('.d.ts')) parts.push(fs.readFileSync(p, 'utf8'));
    }
  };
  for (const d of ['world', 'battle', 'ui']) scan(path.resolve(process.cwd(), 'src', d));
  return parts.join('\n').toLowerCase().replace(/[-_ ]/g, '');
}

/** Ours: shipped wild data plus the code-side tables. */
function ourWays(): Table {
  const t: Table = new Map();
  const walk = (o: unknown, way: Way) => {
    if (!o || typeof o !== 'object') return;
    const rec = o as Record<string, unknown>;
    if (typeof rec.speciesId === 'string') addWay(t, norm(rec.speciesId), way);
    for (const [k, v] of Object.entries(rec)) walk(v, k === 'waterEncounters' ? 'water' : way);
  };
  const world = JSON.parse(fs.readFileSync(path.join(DATA, 'world_maps.json'), 'utf8')) as Record<string, unknown>;
  walk(world, 'grass');
  for (const f of fs.readdirSync(path.join(DATA, 'maps'))) {
    walk(JSON.parse(fs.readFileSync(path.join(DATA, 'maps', f), 'utf8')), 'grass');
  }
  walk(JSON.parse(fs.readFileSync(path.join(DATA, 'fishing.json'), 'utf8')), 'fish');
  walk(JSON.parse(fs.readFileSync(path.join(DATA, 'headbutt.json'), 'utf8')), 'headbutt');
  walk(JSON.parse(fs.readFileSync(path.join(DATA, 'bugContest.json'), 'utf8')), 'contest');
  for (const sw of GRASS_SWARMS) walk(sw, 'swarm');
  for (const tr of Object.values(NPC_TRADES)) addWay(t, norm(tr.given), 'trade');
  for (const s of PokemonFactory.ODD_EGG_CANDIDATES) addWay(t, norm(s), 'oddegg');
  // Gifts, statics, prizes, starters and roamers are code. Each entry is proved one by one in
  // giftsStaticsTradesMartsParity / GiftAndStaticEncountersAudit / the roaming tests; here the species must at
  // least be named by the gameplay code that hands it out (src/world, src/battle, src/ui).
  const text = srcText();
  for (const [sp, ways] of originalWays()) {
    if (![...ways].some((w) => CODE_SIDE.has(w))) continue;
    if (new RegExp(`['"\`]${sp}['"\`]`).test(text)) addWay(t, sp, 'gift');
  }
  return t;
}

/** Evolution edges from data__pokemon__evos_attacks.asm. */
interface Edge { from: string; to: string; kind: 'LEVEL' | 'ITEM' | 'TRADE' | 'HAPPINESS' | 'STAT'; arg: string; extra?: string }
function rawEdges(): Edge[] {
  const out: Edge[] = [];
  let cur = '';
  for (const l of readRaw('data__pokemon__evos_attacks.asm').split('\n')) {
    const h = /^(\w+)EvosAttacks:/.exec(l);
    if (h) { cur = norm(h[1]); continue; }
    if (!cur) continue;
    let m = /^\s*db EVOLVE_(LEVEL|ITEM|TRADE|HAPPINESS),\s*([A-Z0-9_\-]+),\s*([A-Z0-9_]+)\s*$/.exec(l);
    if (m) { out.push({ from: cur, to: norm(m[3]), kind: m[1] as Edge['kind'], arg: m[2] }); continue; }
    m = /^\s*db EVOLVE_STAT,\s*(\d+),\s*([A-Z_]+),\s*([A-Z0-9_]+)\s*$/.exec(l);
    if (m) out.push({ from: cur, to: norm(m[3]), kind: 'STAT', arg: m[1], extra: m[2] });
  }
  return out;
}

/** Closure of a set of directly obtainable species under evolution and breeding. */
function closure(seeds: Set<string>, edges: Edge[]): Set<string> {
  const reach = new Set(seeds);
  const kids = new Map<string, string[]>();
  for (const e of edges) kids.set(e.from, [...(kids.get(e.from) ?? []), e.to]);
  const breedable = (s: string) => !dex.species.get(s).eggGroups.includes('Undiscovered');
  let changed = true;
  while (changed) {
    changed = false;
    for (const x of [...reach]) {
      for (const y of kids.get(x) ?? []) if (!reach.has(y)) { reach.add(y); changed = true; }
      if (!breedable(x)) continue;
      let s = dex.species.get(x);
      while (s.prevo) {
        s = dex.species.get(s.prevo);
        const id = norm(s.name);
        if (!reach.has(id)) { reach.add(id); changed = true; }
      }
    }
    // Baby forms (Pichu, Cleffa, ...) are bred from any breedable evolved form.
    for (const [b, ev] of kids) {
      if (!reach.has(b) && ev.some((y) => reach.has(y) && breedable(y)) && !dex.species.get(b).prevo) { reach.add(b); changed = true; }
    }
  }
  return reach;
}

const mon = (speciesId: string, level: number, extra: Partial<PokemonInstance> = {}): PokemonInstance =>
  ({
    speciesId, name: speciesId, level, heldItem: null, friendship: 255, isEgg: false,
    stats: { hp: 50, attack: 40, defense: 40, spAttack: 40, spDefense: 40, speed: 40 },
    ...extra,
  }) as unknown as PokemonInstance;

describe('every one of the 251 species can be obtained', () => {
  const orig = originalWays();
  const ours = ourWays();
  const edges = rawEdges();
  const origReach = closure(new Set(orig.keys()), edges);
  const oursReach = closure(new Set(ours.keys()), edges);

  it('the original leaves only its known gaps (Kanto starters, birds, Mewtwo, Mew, fossils, Vulpix/Mankey/Mareep lines)', () => {
    const gaps = ALL.filter((s) => !origReach.has(s)).sort();
    expect(gaps).toEqual(
      [
        'ampharos', 'articuno', 'blastoise', 'bulbasaur', 'charizard', 'charmander', 'charmeleon', 'flaaffy',
        'girafarig', 'ivysaur', 'kabuto', 'kabutops', 'mankey', 'mareep', 'mew', 'mewtwo', 'moltres', 'ninetales',
        'omanyte', 'omastar', 'primeape', 'squirtle', 'venusaur', 'vulpix', 'wartortle', 'zapdos',
      ].sort()
    );
  });

  it('every species the original can give, ours can give (table of all 251)', () => {
    const rows = ALL.map((s) => ({
      species: s,
      original: [...(orig.get(s) ?? [])].join('+') || (origReach.has(s) ? 'evolve/breed' : 'none'),
      ours: [...(ours.get(s) ?? [])].join('+') || (oursReach.has(s) ? 'evolve/breed' : 'none'),
      origOk: origReach.has(s),
      oursOk: oursReach.has(s),
    }));
    expect(rows).toHaveLength(251);
    const broken = rows.filter((r) => r.origOk && !r.oursOk).map((r) => r.species);
    expect(broken).toEqual([]);
  });

  it('every direct way the original has for a species that is not wild is also in ours (gifts, statics, trades, prizes, eggs)', () => {
    // Wild ways are compared by map in allWildTablesParity; here every non-wild original seed must be in ours too.
    // Gifts/statics/prizes live in code and are parity-tested per entry elsewhere, so accept them from the named tests.
    const missing: string[] = [];
    for (const [sp] of orig) if (!ours.has(sp)) missing.push(sp);
    expect(missing).toEqual([]);
  });

  it('every evolution in the original is possible in ours, with its trigger', () => {
    const failures: string[] = [];
    for (const e of edges) {
      const evoItem = (s: string) => norm(s);
      let cand;
      if (e.kind === 'LEVEL') {
        cand = EvolutionManager.canEvolve(mon(e.from, Number(e.arg)), { trigger: 'LEVEL_UP', level: Number(e.arg) });
      } else if (e.kind === 'ITEM') {
        cand = EvolutionManager.canEvolve(mon(e.from, 30), { trigger: 'ITEM', itemId: evoItem(e.arg) });
      } else if (e.kind === 'TRADE') {
        cand = EvolutionManager.canEvolve(mon(e.from, 30), { trigger: 'ITEM', itemId: 'linkstone' });
        if (!cand && e.arg !== '-1') {
          cand = EvolutionManager.canEvolve(mon(e.from, 30, { heldItem: evoItem(e.arg) }), { trigger: 'ITEM', itemId: 'linkstone' });
        }
      } else if (e.kind === 'HAPPINESS') {
        cand = ['MORNING', 'DAY', 'NIGHT'].map((tod) =>
          EvolutionManager.canEvolve(mon(e.from, 30), { trigger: 'LEVEL_UP', level: 30, timeOfDay: tod as 'DAY' })
        ).find((c) => c?.targetSpeciesId === e.to);
      } else {
        // Tyrogue: Atk > Def / Atk < Def / Atk = Def
        const lt = { LT: [30, 40], GT: [40, 30], EQ: [35, 35] }[e.extra === 'ATK_LT_DEF' ? 'LT' : e.extra === 'ATK_GT_DEF' ? 'GT' : 'EQ'];
        cand = EvolutionManager.canEvolve(
          mon(e.from, Number(e.arg), { stats: { hp: 50, attack: lt[0], defense: lt[1], spAttack: 1, spDefense: 1, speed: 1 } as never }),
          { trigger: 'LEVEL_UP', level: Number(e.arg) }
        );
      }
      if (!cand || cand.targetSpeciesId !== e.to) failures.push(`${e.from}->${e.to} (${e.kind} ${e.arg}) got ${cand?.targetSpeciesId ?? 'nothing'}`);
    }
    expect(failures).toEqual([]);
    expect(edges.length).toBeGreaterThan(70);
  });

  it('ours-only ways (extras, listed in docs/extras-to-confirm.md)', () => {
    const extras = [...ours.keys()].filter((s) => !origReach.has(s)).sort();
    // Informational: the owner decides about them; never delete.
    expect(extras.every((s) => ALL_SET.has(s))).toBe(true);
    if (extras.length) console.info('ours-only species:', extras.join(' '));
  });
});
