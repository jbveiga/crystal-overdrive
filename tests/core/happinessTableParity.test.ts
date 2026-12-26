import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyFaintFriendship,
  applyGymLeaderFriendship,
  gainGroomingFriendship,
  gainLearnMoveFriendship,
  gainLevelFriendship,
  gainVitaminFriendship,
} from '../../src/core/friendship';
import { applyHealingItem, getHealingItem } from '../../src/core/healingItems';
import type { PokemonInstance } from '../../src/types/game';

const raw = (file: string) => fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw', file), 'utf8');

type TierTriple = readonly [number, number, number];

const HAPPINESS_ROWS: Array<{ label: string; values: TierTriple }> = [
  ...raw('data__events__happiness_changes.asm').matchAll(
    /^\s*db\s+([+-]?\d+),\s+([+-]?\d+),\s+([+-]?\d+)\s*;\s*(.+)$/gm
  ),
].map((m) => ({
  label: m[4].trim(),
  values: [Number(m[1]), Number(m[2]), Number(m[3])] as const,
}));

function rowByLabel(label: string): TierTriple {
  const row = HAPPINESS_ROWS.find((r) => r.label === label);
  if (!row) throw new Error(`Missing HappinessChanges row: ${label}`);
  return row.values;
}

function evalPercentExpr(expr: string): number {
  const trimmed = expr.trim();
  if (trimmed === '-1') return 255;
  const m = trimmed.match(/^(\d+)\s+percent(?:\s*\+\s*(\d+))?$/);
  if (!m) throw new Error(`Unsupported probability expr: ${expr}`);
  return Math.floor((Number(m[1]) * 0xff) / 100) + (m[2] ? Number(m[2]) : 0);
}

function parseProbBlock(name: string): Array<{ threshold: number; changeConst: string }> {
  const text = raw('data__events__happiness_probabilities.asm');
  const start = text.indexOf(`${name}:`);
  if (start === -1) throw new Error(`Missing probability block: ${name}`);
  const after = text.slice(start);
  const nextLabel = after.indexOf('\n\n');
  const block = nextLabel === -1 ? after : after.slice(0, nextLabel);
  return [...block.matchAll(/^\s*db\s+([^,]+),\s+\d+,\s+(\w+)/gm)].map((m) => ({
    threshold: evalPercentExpr(m[1]),
    changeConst: m[2],
  }));
}

function makeMon(friendship: number, opts: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    uid: 'mon-1',
    speciesId: 'eevee',
    name: 'Eevee',
    nickname: 'EEVEE',
    level: 20,
    currentHp: 50,
    stats: { hp: 100, attack: 50, defense: 50, spAttack: 50, spDefense: 50, speed: 50 },
    moves: [],
    status: 'NONE',
    friendship,
    ...opts,
  } as PokemonInstance;
}

const TIER_STARTS: Array<[number, 0 | 1 | 2]> = [
  [70, 0],
  [99, 0],
  [100, 1],
  [199, 1],
  [200, 2],
  [250, 2],
];

describe('HappinessChanges and Haircut table parity (scripts/pokecrystal_raw)', () => {
  it('parses all 19 HappinessChanges rows from data__events__happiness_changes.asm', () => {
    expect(HAPPINESS_ROWS.length).toBe(19);
  });

  it.each(TIER_STARTS)(
    'matches every implemented src/core/friendship.ts function at friendship %i (tier %i)',
    (start, tier) => {
      const mLevel = makeMon(start, { caughtLocation: 'route_29' });
      gainLevelFriendship(mLevel, 'route_31');
      expect(mLevel.friendship).toBe(Math.min(255, start + rowByLabel('Gained a level')[tier]));

      const mHome = makeMon(start, { caughtLocation: 'union_cave' });
      gainLevelFriendship(mHome, 'union_cave');
      expect(mHome.friendship).toBe(
        Math.min(255, start + rowByLabel('Gained a level in the place where it was caught')[tier])
      );

      const mVitamin = makeMon(start);
      gainVitaminFriendship(mVitamin);
      expect(mVitamin.friendship).toBe(Math.min(255, start + rowByLabel('Vitamin')[tier]));

      const mGym = makeMon(start);
      applyGymLeaderFriendship([mGym]);
      expect(mGym.friendship).toBe(Math.min(255, start + rowByLabel('Battled a Gym Leader')[tier]));

      const mMove = makeMon(start);
      gainLearnMoveFriendship(mMove);
      expect(mMove.friendship).toBe(Math.min(255, start + rowByLabel('Learned a move')[tier]));

      const mGroom = makeMon(start);
      gainGroomingFriendship(mGroom);
      expect(mGroom.friendship).toBe(Math.min(255, start + rowByLabel('Grooming')[tier]));

      const mFaint = makeMon(start, { level: 20 });
      applyFaintFriendship([mFaint], [{ type: 'FAINT', targetId: mFaint.uid }], 25);
      expect(mFaint.friendship).toBe(Math.max(0, start + rowByLabel('Lost to an enemy')[tier]));

      const mStrong = makeMon(start, { level: 20 });
      applyFaintFriendship([mStrong], [{ type: 'FAINT', targetId: mStrong.uid }], 50);
      expect(mStrong.friendship).toBe(Math.max(0, start + rowByLabel('Lost to a much stronger enemy')[tier]));
    }
  );

  it.each(TIER_STARTS)(
    'matches bitter herb friendship losses in src/core/healingItems.ts at friendship %i (tier %i)',
    (start, tier) => {
      const powderRow = rowByLabel('Used Heal Powder or Energypowder (bitter)');
      const rootRow = rowByLabel('Used Energy Root (bitter)');
      const herbRow = rowByLabel('Used Revival Herb (bitter)');

      const mPowder = makeMon(start, { currentHp: 50 });
      applyHealingItem(mPowder, getHealingItem('energypowder')!);
      expect(mPowder.friendship).toBe(Math.max(0, start + powderRow[tier]));

      const mHealPowder = makeMon(start, { currentHp: 50, status: 'PSN' });
      applyHealingItem(mHealPowder, getHealingItem('heal-powder')!);
      expect(mHealPowder.friendship).toBe(Math.max(0, start + powderRow[tier]));

      const mRoot = makeMon(start, { currentHp: 50 });
      applyHealingItem(mRoot, getHealingItem('energy-root')!);
      expect(mRoot.friendship).toBe(Math.max(0, start + rootRow[tier]));

      const mHerb = makeMon(start, { currentHp: 0 });
      applyHealingItem(mHerb, getHealingItem('revival-herb')!);
      expect(mHerb.friendship).toBe(Math.max(0, start + herbRow[tier]));
    }
  );

  it('verifies original haircut probability weights and evolve.asm wEvolvableFlags check', () => {
    const older = parseProbBlock('HappinessData_OlderHaircutBrother');
    expect(older.map((e) => e.threshold)).toEqual([76, 128, 255]);
    expect(older.map((e) => e.changeConst)).toEqual(['HAPPINESS_OLDERCUT1', 'HAPPINESS_OLDERCUT2', 'HAPPINESS_OLDERCUT3']);
    expect(256 - older[0].threshold - older[1].threshold).toBe(52);
    expect(rowByLabel('Haircut (older brother) 1')).toEqual([1, 1, 1]);
    expect(rowByLabel('Haircut (older brother) 2')).toEqual([3, 3, 1]);
    expect(rowByLabel('Haircut (older brother) 3')).toEqual([5, 5, 2]);

    const younger = parseProbBlock('HappinessData_YoungerHaircutBrother');
    expect(younger.map((e) => e.threshold)).toEqual([154, 76, 255]);
    expect(younger.map((e) => e.changeConst)).toEqual(['HAPPINESS_YOUNGCUT1', 'HAPPINESS_YOUNGCUT2', 'HAPPINESS_YOUNGCUT3']);
    expect(256 - younger[0].threshold - younger[1].threshold).toBe(26);
    expect(rowByLabel('Haircut (younger brother) 1')).toEqual([1, 1, 1]);
    expect(rowByLabel('Haircut (younger brother) 2')).toEqual([3, 3, 1]);
    expect(rowByLabel('Haircut (younger brother) 3')).toEqual([10, 10, 4]);

    const haircutAsm = raw('engine__events__haircut.asm');
    expect(haircutAsm).toContain('OlderHaircutBrother:');
    expect(haircutAsm).toContain('YoungerHaircutBrother:');
    expect(haircutAsm).toContain('call ChangeHappiness');

    const evolveAsm = raw('engine__pokemon__evolve.asm');
    expect(evolveAsm).toContain('ld hl, wEvolvableFlags');
    expect(evolveAsm).toContain('ld b, CHECK_FLAG');
  });
});
