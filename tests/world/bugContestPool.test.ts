import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  BUG_CONTEST_POOL,
  pickContestRow,
  rollContestMon,
  type BugContestFallbackEntry,
  type BugContestMonEntry,
} from '../../src/world/bugContestPool';

const require = createRequire(import.meta.url);
const { buildBugContestData } = require('../../scripts/build-bug-contest-data.cjs');

const repoRoot = path.resolve(__dirname, '../..');
const contestAsmPath = path.join(
  repoRoot,
  'scripts/pokecrystal_raw/data__wild__bug_contest_mons.asm'
);
const contestJsonPath = path.join(repoRoot, 'public/assets/data/bugContest.json');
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

describe('Bug-Catching Contest canonical encounter pool (pokecrystal)', () => {
  const rawJson = JSON.parse(fs.readFileSync(contestJsonPath, 'utf8'));
  const contestAsm = fs.readFileSync(contestAsmPath, 'utf8');
  const spriteFiles = new Set(fs.readdirSync(spritesDir));
  const iconFiles = new Set(fs.readdirSync(iconsDir));

  it('includes every ContestMons row and fallback from data__wild__bug_contest_mons.asm', () => {
    const expectedRows: BugContestMonEntry[] = [];
    let expectedFallback: BugContestFallbackEntry | null = null;
    let inTable = false;

    for (const rawLine of contestAsm.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';')) continue;
      if (line === 'ContestMons:') {
        inTable = true;
        continue;
      }
      if (!inTable) continue;

      const match = line.match(/^db\s+(-?\d+)\s*,\s*([A-Za-z0-9_]+)\s*,\s*(\d+)\s*,\s*(\d+)$/);
      expect(match, `Unexpected ContestMons line: ${line}`).not.toBeNull();
      const weight = parseInt(match![1], 10);
      const speciesId = normalizeAsmSpecies(match![2]);
      const minLevel = parseInt(match![3], 10);
      const maxLevel = parseInt(match![4], 10);

      if (weight === -1) {
        expectedFallback = { speciesId, minLevel, maxLevel };
        break;
      }
      expectedRows.push({ weight, speciesId, minLevel, maxLevel });
    }

    expect(expectedRows.length).toBe(10);
    expect(expectedFallback).not.toBeNull();
    expect(rawJson).toEqual({ rows: expectedRows, fallback: expectedFallback });
    expect(BUG_CONTEST_POOL).toEqual({ rows: expectedRows, fallback: expectedFallback });
    expect(buildBugContestData()).toEqual(rawJson);
  });

  it('has table weights summing to 100 before the -1 fallback row', () => {
    const totalWeight = BUG_CONTEST_POOL.rows.reduce((sum, row) => sum + row.weight, 0);
    expect(totalWeight).toBe(100);
    for (const row of BUG_CONTEST_POOL.rows) {
      expect(row.weight).toBeGreaterThan(0);
      expect(row.minLevel).toBeLessThanOrEqual(row.maxLevel);
    }
    expect(BUG_CONTEST_POOL.fallback.minLevel).toBeLessThanOrEqual(
      BUG_CONTEST_POOL.fallback.maxLevel
    );
  });

  it('resolves every species in @pkmn/dex and PokemonFactory.create and has front, back, and icon sprites', () => {
    const allEntries = [...BUG_CONTEST_POOL.rows, BUG_CONTEST_POOL.fallback];
    const failures: string[] = [];

    for (const entry of allEntries) {
      const dex = Dex.species.get(entry.speciesId);
      if (!dex.exists || dex.id !== entry.speciesId) {
        failures.push(`non-canonical speciesId "${entry.speciesId}"`);
        continue;
      }

      const minMon = PokemonFactory.create(entry.speciesId, entry.minLevel);
      const maxMon = PokemonFactory.create(entry.speciesId, entry.maxLevel);
      if (minMon.speciesId !== entry.speciesId || minMon.level !== entry.minLevel) {
        failures.push(`PokemonFactory.create min mismatch for ${entry.speciesId}@${entry.minLevel}`);
      }
      if (maxMon.speciesId !== entry.speciesId || maxMon.level !== entry.maxLevel) {
        failures.push(`PokemonFactory.create max mismatch for ${entry.speciesId}@${entry.maxLevel}`);
      }

      if (!spriteFiles.has(`${entry.speciesId}_front.png`)) {
        failures.push(`missing ${entry.speciesId}_front.png`);
      }
      if (!spriteFiles.has(`${entry.speciesId}_back.png`)) {
        failures.push(`missing ${entry.speciesId}_back.png`);
      }
      if (!iconFiles.has(`${entry.speciesId}.png`)) {
        failures.push(`missing icons/${entry.speciesId}.png`);
      }
    }

    expect(failures).toEqual([]);
  });

  it('selects the expected row at every cumulative weight boundary and falls back at >= 100', () => {
    let cumulative = 0;

    for (const row of BUG_CONTEST_POOL.rows) {
      const start = cumulative;
      const endInt = cumulative + row.weight - 1;
      const justBeforeNext = cumulative + row.weight - 0.001;

      expect(pickContestRow(start)).toEqual(row);
      expect(pickContestRow(endInt)).toEqual(row);
      expect(pickContestRow(justBeforeNext)).toEqual(row);

      expect(rollContestMon(start, 0)).toEqual({
        speciesId: row.speciesId,
        level: row.minLevel,
      });
      expect(rollContestMon(endInt, 0.999999)).toEqual({
        speciesId: row.speciesId,
        level: row.maxLevel,
      });

      const defaultRoll = rollContestMon(start);
      expect(defaultRoll.speciesId).toBe(row.speciesId);
      expect(defaultRoll.level).toBeGreaterThanOrEqual(row.minLevel);
      expect(defaultRoll.level).toBeLessThanOrEqual(row.maxLevel);

      cumulative += row.weight;
    }

    expect(cumulative).toBe(100);
    expect(pickContestRow(100)).toEqual(BUG_CONTEST_POOL.fallback);
    expect(pickContestRow(105)).toEqual(BUG_CONTEST_POOL.fallback);
    expect(rollContestMon(100, 0)).toEqual({
      speciesId: BUG_CONTEST_POOL.fallback.speciesId,
      level: BUG_CONTEST_POOL.fallback.minLevel,
    });
    expect(rollContestMon(100, 0.999999)).toEqual({
      speciesId: BUG_CONTEST_POOL.fallback.speciesId,
      level: BUG_CONTEST_POOL.fallback.maxLevel,
    });
  });

  it('keeps src/world/bugContestPool.ts free of PixiJS and DOM imports', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'src/world/bugContestPool.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]pixi\.js['"]|from\s+['"]@pixi\//);
    expect(src).not.toMatch(/\b(document|window|HTMLElement)\b/);
  });
});
