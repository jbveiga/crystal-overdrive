/**
 * @fileoverview Heavy Ball weight table & tier parity tests against vendored pokecrystal ASM.
 * Reads scripts/pokecrystal_raw/data__pokemon__dex_entries__*.asm and engine__items__item_effects.asm.
 */
import { describe, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Dex } from '@pkmn/dex';
import { DEX_WEIGHT_TENTHS_LB } from '../../src/battle/dexWeights.generated';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';

const RAW_DIR = join(process.cwd(), 'scripts', 'pokecrystal_raw');

const DEX_ALIAS: Readonly<Record<string, string>> = {
  nidoranf: 'nidoran_f',
  nidoranm: 'nidoran_m',
  farfetchd: 'farfetch_d',
  mrmime: 'mr__mime',
  hooh: 'ho_oh',
};

const FILE_TO_ID: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(DEX_ALIAS).map(([id, file]) => [file, id])
);

function parseAsmWeightTenthsLb(filePath: string): number {
  const text = readFileSync(filePath, 'utf8');
  const match = text.match(/\bdw\s+\d+,\s*(\d+)/);
  if (!match) {
    throw new Error(`Could not parse dw height, weight from ${filePath}`);
  }
  return Number(match[1]);
}

/** Exact integer math from HeavyBallMultiplier (engine__items__item_effects.asm:806-876). */
function asmHeavyBallModifier(weightTenthsLb: number): number {
  let hl = weightTenthsLb & 0xffff;
  hl = hl >> 1;
  let bc = hl >> 4;
  hl = (hl - bc) & 0xffff;
  bc = bc >> 1;
  hl = (hl - bc) & 0xffff;
  const c = (hl >> 8) & 0xff;
  if (c < 4) return -20; // HIGH(1024)
  if (c < 8) return 0; // HIGH(2048)
  if (c < 12) return 20; // HIGH(3072)
  if (c < 16) return 30; // HIGH(4096)
  return 40; // HIGH(65280)
}

function throwHeavyBallInBattle(speciesId: string, weightTenthsLb?: number): number {
  const player = PokemonFactory.create('cyndaquil', 30);
  const wild = PokemonFactory.create(speciesId, 30);
  const sm = new BattleStateMachine(player, wild, false, undefined, () => 0.999);
  const spy = vi.spyOn(CatchCalculator, 'attemptCatch');
  try {
    sm.executeRound({
      type: 'BAG',
      ballId: 'heavy-ball',
      catchContext: {
        targetWeightTenthsLb: weightTenthsLb,
      },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    return spy.mock.results[0].value.captureValue;
  } finally {
    spy.mockRestore();
  }
}

describe('Heavy Ball dex_entries weight table & multiplier parity', () => {
  it('DEX_WEIGHT_TENTHS_LB matches every single vendored dex_entries file (251/251)', () => {
    const files = readdirSync(RAW_DIR).filter(
      (f) => f.startsWith('data__pokemon__dex_entries__') && f.endsWith('.asm')
    );
    expect(files.length).toBe(251);

    const parsed: Record<string, number> = {};
    for (const file of files) {
      const slug = file.replace(/^data__pokemon__dex_entries__/, '').replace(/\.asm$/, '');
      const speciesId = FILE_TO_ID[slug] ?? slug;
      parsed[speciesId] = parseAsmWeightTenthsLb(join(RAW_DIR, file));
    }

    const generatedKeys = Object.keys(DEX_WEIGHT_TENTHS_LB).sort();
    const parsedKeys = Object.keys(parsed).sort();
    expect(generatedKeys).toEqual(parsedKeys);

    for (const id of parsedKeys) {
      expect(DEX_WEIGHT_TENTHS_LB[id], id).toBe(parsed[id]);
      expect(PokemonFactory.getWeightTenthsLb(id), id).toBe(parsed[id]);
    }
  });

  it('matches HeavyBallMultiplier threshold constants in engine__items__item_effects.asm', () => {
    const asm = readFileSync(join(RAW_DIR, 'engine__items__item_effects.asm'), 'utf8');
    expect(asm).toContain('cp HIGH(1024)');
    expect(asm).toContain('db HIGH(2048),   0');
    expect(asm).toContain('db HIGH(3072),  20');
    expect(asm).toContain('db HIGH(4096),  30');
    expect(asm).toContain('db HIGH(65280), 40');
  });

  it('enforces exact byte-shift tier boundaries and 1..255 clamping through real battle throws', () => {
    const boundaries: Array<[number, number]> = [
      [0, -20],
      [2257, -20], // c = 3
      [2258, 0],   // c = 4
      [4517, 0],   // c = 7
      [4518, 20],  // c = 8
      [6775, 20],  // c = 11
      [6776, 30],  // c = 12
      [9037, 30],  // c = 15
      [9038, 40],  // c = 16
      [65535, 40], // max 16-bit word
    ];

    // Lapras catchRate = 45 -> stays safely inside [1, 255] across all modifiers
    const laprasRate = PokemonFactory.create('lapras', 30).catchRate;
    for (const [tenthsLb, mod] of boundaries) {
      expect(CatchCalculator.getHeavyBallModifierFromTenthsLb(tenthsLb), `w=${tenthsLb}`).toBe(mod);
      const captureValue = throwHeavyBallInBattle('lapras', tenthsLb);
      expect(captureValue, `w=${tenthsLb}`).toBe(
        Math.floor(Math.max(1, Math.min(255, laprasRate + mod)) / 3)
      );
    }

    // Clamping: .lightmon underflow -> 1 (catchRate 3, mod -20 -> 1)
    {
      const player = PokemonFactory.create('cyndaquil', 30);
      const wild = PokemonFactory.create('lapras', 30);
      wild.catchRate = 3;
      const sm = new BattleStateMachine(player, wild, false, undefined, () => 0.999);
      const spy = vi.spyOn(CatchCalculator, 'attemptCatch');
      sm.executeRound({ type: 'BAG', ballId: 'heavy-ball', catchContext: { targetWeightTenthsLb: 100 } });
      expect(spy.mock.results[0].value.captureValue).toBe(Math.floor(1 / 3));
      spy.mockRestore();
    }

    // Clamping: .heavymon overflow -> 255 (catchRate 250, mod +40 -> 255)
    {
      const player = PokemonFactory.create('cyndaquil', 30);
      const wild = PokemonFactory.create('snorlax', 30);
      wild.catchRate = 250;
      const sm = new BattleStateMachine(player, wild, false, undefined, () => 0.999);
      const spy = vi.spyOn(CatchCalculator, 'attemptCatch');
      sm.executeRound({ type: 'BAG', ballId: 'heavy-ball', catchContext: { targetWeightTenthsLb: 10140 } });
      expect(spy.mock.results[0].value.captureValue).toBe(Math.floor(255 / 3));
      spy.mockRestore();
    }
  });

  it('matches original HeavyBallMultiplier tier for all 251 species in real battle throws', () => {
    const species = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
    expect(species.length).toBe(251);

    const changedFromLegacy: Array<{ id: string; origMod: number; legacyMod: number }> = [];
    for (const sp of species) {
      const file = join(RAW_DIR, `data__pokemon__dex_entries__${DEX_ALIAS[sp.id] ?? sp.id}.asm`);
      expect(existsSync(file), file).toBe(true);
      const asmWeight = parseAsmWeightTenthsLb(file);
      const origMod = asmHeavyBallModifier(asmWeight);
      const legacyMod = CatchCalculator.getHeavyBallModifier(sp.weightkg);
      if (origMod !== legacyMod) {
        changedFromLegacy.push({ id: sp.id, origMod, legacyMod });
      }

      const rate = PokemonFactory.create(sp.id, 30).catchRate;
      const captureValue = throwHeavyBallInBattle(sp.id, PokemonFactory.getWeightTenthsLb(sp.id));
      expect(captureValue, sp.id).toBe(
        Math.floor(Math.max(1, Math.min(255, rate + origMod)) / 3)
      );
    }

    expect(changedFromLegacy).toEqual([
      { id: 'venusaur', origMod: -20, legacyMod: 0 },
      { id: 'golem', origMod: 20, legacyMod: 30 },
      { id: 'snorlax', origMod: 40, legacyMod: 30 },
      { id: 'meganium', origMod: -20, legacyMod: 0 },
      { id: 'tyranitar', origMod: 0, legacyMod: 20 },
    ]);
  });
});
