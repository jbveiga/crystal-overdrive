import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Dex } from '@pkmn/dex';
import {
  DamageCalculator,
  CRITICAL_HIT_CHANCES,
  CRITICAL_HIT_MOVES,
  CRITICAL_HIT_THRESHOLDS,
} from '../../src/battle/DamageCalculator';
import { CRITICAL_HIT_CHANCES as FIELD_CRIT_CHANCES } from '../../src/battle/state/FieldAndSupportMoves';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const RAW_DIR = join(process.cwd(), 'scripts', 'pokecrystal_raw');

function parseOriginalCritThresholds(): number[] {
  const txt = readFileSync(join(RAW_DIR, 'data__battle__critical_hit_chances.asm'), 'utf8');
  const out: number[] = [];
  for (const line of txt.split('\n')) {
    const m = line.match(/db\s+(\d+)\s+out_of\s+(\d+)/);
    if (m) {
      out.push(Math.floor((Number(m[1]) * 256) / Number(m[2])));
    }
  }
  return out;
}

function parseOriginalCritMoves(): string[] {
  const txt = readFileSync(join(RAW_DIR, 'data__moves__critical_hit_moves.asm'), 'utf8');
  const out: string[] = [];
  for (const line of txt.split('\n')) {
    const m = line.match(/db\s+([A-Z_]+)/);
    if (m) {
      out.push(m[1].toLowerCase().replace(/_/g, ''));
    }
  }
  return out;
}

const DEX_ALIAS: Readonly<Record<string, string>> = {
  nidoranf: 'nidoran_f',
  nidoranm: 'nidoran_m',
  farfetchd: 'farfetch_d',
  mrmime: 'mr__mime',
  hooh: 'ho_oh',
};

function originalHeavyBallModifier(rawTenthsLb: number): number {
  let hl = rawTenthsLb >> 1;
  let bc = hl;
  bc = bc >> 4;
  hl = (hl - bc) & 0xffff;
  bc = bc >> 1;
  hl = (hl - bc) & 0xffff;
  const c = (hl >> 8) & 0xff;
  if (c < 4) return -20;
  if (c < 8) return 0;
  if (c < 12) return 20;
  if (c < 16) return 30;
  return 40;
}

afterEach(() => vi.restoreAllMocks());

describe('Critical hit chances & high-crit moves (pokecrystal parity)', () => {
  it('matches data/battle/critical_hit_chances.asm byte thresholds for all 7 stages (0..6)', () => {
    const expected = parseOriginalCritThresholds();
    expect(expected).toEqual([17, 32, 64, 85, 128, 128, 128]);
    expect(CRITICAL_HIT_THRESHOLDS).toEqual(expected);
    expect(CRITICAL_HIT_CHANCES).toEqual(expected.map((t) => t / 256));
    expect(FIELD_CRIT_CHANCES).toBe(CRITICAL_HIT_CHANCES);
  });

  it('matches data/moves/critical_hit_moves.asm exactly', () => {
    const expected = parseOriginalCritMoves();
    expect(expected.length).toBe(7);
    expect([...CRITICAL_HIT_MOVES].sort()).toEqual([...expected].sort());
  });

  it('enforces exact byte threshold boundaries for every stage (0..4+)', () => {
    const def = PokemonFactory.create('snorlax', 50, ['splash']);
    const cases: Array<{ label: string; species: string; heldItem?: string; moveId: string; focus: boolean; stage: number }> = [
      { label: 'base', species: 'eevee', moveId: 'tackle', focus: false, stage: 0 },
      { label: 'Focus Energy', species: 'eevee', moveId: 'tackle', focus: true, stage: 1 },
      { label: 'Scope Lens', species: 'eevee', heldItem: 'scope-lens', moveId: 'tackle', focus: false, stage: 1 },
      { label: 'high-crit move', species: 'eevee', moveId: 'slash', focus: false, stage: 2 },
      { label: 'Focus Energy + Scope Lens', species: 'eevee', heldItem: 'scope-lens', moveId: 'tackle', focus: true, stage: 2 },
      { label: 'Focus Energy + high-crit', species: 'eevee', moveId: 'slash', focus: true, stage: 3 },
      { label: 'Scope Lens + high-crit', species: 'eevee', heldItem: 'scope-lens', moveId: 'slash', focus: false, stage: 3 },
      { label: 'Focus Energy + Scope Lens + high-crit', species: 'eevee', heldItem: 'scope-lens', moveId: 'slash', focus: true, stage: 4 },
    ];

    for (const c of cases) {
      const atk = PokemonFactory.create(c.species, 50, [c.moveId]);
      if (c.heldItem) atk.heldItem = c.heldItem;
      const move = PokemonFactory.getMoveData(c.moveId);
      const threshold = CRITICAL_HIT_THRESHOLDS[c.stage];

      expect(DamageCalculator.getCriticalHitStage(atk, c.moveId, c.focus), c.label).toBe(c.stage);
      const hitCrit = DamageCalculator.calculate(atk, def, move, {
        focusEnergyActive: c.focus,
        rng: () => (threshold - 1) / 256,
      });
      const missCrit = DamageCalculator.calculate(atk, def, move, {
        focusEnergyActive: c.focus,
        rng: () => threshold / 256,
      });
      expect(hitCrit.isCritical, `${c.label} at roll=${threshold - 1}`).toBe(true);
      expect(missCrit.isCritical, `${c.label} at roll=${threshold}`).toBe(false);
    }
  });

  it('Lucky Punch (Chansey) and Stick (Farfetchd) set stage 2 directly without stacking', () => {
    const cases: Array<{ species: string; item: string; otherItem: string }> = [
      { species: 'chansey', item: 'lucky-punch', otherItem: 'stick' },
      { species: 'farfetchd', item: 'stick', otherItem: 'lucky-punch' },
    ];
    for (const c of cases) {
      const mon = PokemonFactory.create(c.species, 50, ['slash']);
      mon.heldItem = c.item;
      expect(DamageCalculator.getCriticalHitStage(mon, 'tackle', false)).toBe(2);
      expect(DamageCalculator.getCriticalHitStage(mon, 'slash', true)).toBe(2);

      // Wrong species item does not grant stage 2
      mon.heldItem = c.otherItem;
      expect(DamageCalculator.getCriticalHitStage(mon, 'tackle', false)).toBe(0);
      expect(DamageCalculator.getCriticalHitStage(mon, 'slash', true)).toBe(3);
    }
  });

  it('every high-crit move in data/moves/critical_hit_moves.asm crits at stage +2 threshold (63/256) in BattleStateMachine', () => {
    const origMoves = parseOriginalCritMoves();
    for (const moveId of origMoves) {
      const attacker = PokemonFactory.create('machamp', 50, [moveId]);
      const defender = PokemonFactory.create('snorlax', 50, ['splash']);
      defender.stats.hp = 999;
      defender.currentHp = 999;
      const bsm = new BattleStateMachine(attacker, defender);

      // Roll 63/256: < 64 (stage +2), so it MUST crit (and would NOT crit at stage 0 or +1).
      vi.spyOn(Math, 'random').mockReturnValue(63 / 256);
      const move = PokemonFactory.getMoveData(moveId);
      // Skip 2-turn charging move (razorwind) on turn 1 by checking stage directly; execute turn 2 for razorwind
      if (moveId === 'razorwind') {
        bsm.executeRound({ type: 'FIGHT', moveId });
      }
      const res = bsm.executeRound({ type: 'FIGHT', moveId });
      const dmg = res.events.find((e) => e.type === 'DAMAGE' && e.targetId === defender.uid);
      expect(dmg && dmg.type === 'DAMAGE' ? dmg.isCritical : false, `${moveId} (${move.name})`).toBe(true);
      vi.restoreAllMocks();
    }
  });

  it('multi-hit moves respect Focus Energy crit stage (+1), Reflect, and Foresight', () => {
    const multiHitCases = ['doublekick', 'bonemerang', 'twineedle', 'furyswipes'];
    for (const moveId of multiHitCases) {
      // Without Focus Energy, roll 31/256 >= 17 (stage 0) does NOT crit
      const atk1 = PokemonFactory.create('machamp', 50, [moveId]);
      const def1 = PokemonFactory.create('snorlax', 50, ['splash']);
      def1.stats.hp = 999;
      def1.currentHp = 999;
      const bsm1 = new BattleStateMachine(atk1, def1);
      vi.spyOn(Math, 'random').mockReturnValue(31 / 256);
      const resNoFocus = bsm1.executeRound({ type: 'FIGHT', moveId });
      const dmgsNoFocus = resNoFocus.events.filter((e) => e.type === 'DAMAGE' && e.targetId === def1.uid);
      expect(dmgsNoFocus.length, moveId).toBeGreaterThanOrEqual(2);
      expect(dmgsNoFocus.every((d) => d.type === 'DAMAGE' && !d.isCritical), `${moveId} no Focus Energy`).toBe(true);
      vi.restoreAllMocks();

      // With Focus Energy, roll 31/256 < 32 (stage +1) DOES crit
      const atk2 = PokemonFactory.create('machamp', 50, ['focusenergy', moveId]);
      const def2 = PokemonFactory.create('snorlax', 50, ['splash']);
      def2.stats.hp = 999;
      def2.currentHp = 999;
      const bsm2 = new BattleStateMachine(atk2, def2);
      bsm2.executeRound({ type: 'FIGHT', moveId: 'focusenergy' });
      vi.spyOn(Math, 'random').mockReturnValue(31 / 256);
      const resFocus = bsm2.executeRound({ type: 'FIGHT', moveId });
      const dmgsFocus = resFocus.events.filter((e) => e.type === 'DAMAGE' && e.targetId === def2.uid);
      expect(dmgsFocus.length, moveId).toBeGreaterThanOrEqual(2);
      expect(dmgsFocus.every((d) => d.type === 'DAMAGE' && d.isCritical), `${moveId} with Focus Energy`).toBe(true);
      vi.restoreAllMocks();
    }

    // Reflect halves multi-hit Physical damage when not critting
    const makePair = (useReflect: boolean) => {
      const atk = PokemonFactory.create('machamp', 50, ['doublekick']);
      const def = PokemonFactory.create('snorlax', 50, ['reflect', 'splash']);
      def.stats.hp = 999;
      def.currentHp = 999;
      const bsm = new BattleStateMachine(atk, def);
      if (useReflect) bsm.sides.enemy.reflectTurns = 5;
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'doublekick' });
      vi.restoreAllMocks();
      const dmg = res.events.find((e) => e.type === 'DAMAGE' && e.targetId === def.uid);
      return dmg && dmg.type === 'DAMAGE' ? dmg.damage : 0;
    };
    expect(makePair(true)).toBeLessThan(makePair(false));

    // Foresight removes Ghost immunity for multi-hit Fighting moves
    const atkG = PokemonFactory.create('machamp', 50, ['foresight', 'doublekick']);
    const defG = PokemonFactory.create('gengar', 50, ['splash']);
    defG.stats.hp = 999;
    defG.currentHp = 999;
    const bsmG = new BattleStateMachine(atkG, defG);
    bsmG.executeRound({ type: 'FIGHT', moveId: 'foresight' });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const resG = bsmG.executeRound({ type: 'FIGHT', moveId: 'doublekick' });
    const dmgsG = resG.events.filter((e) => e.type === 'DAMAGE' && e.targetId === defG.uid);
    expect(dmgsG.length).toBe(2);
    // Gengar is Ghost/Poison, so Foresight removes Ghost immunity and Fighting hits at 0.5x (vs Poison)
    expect(dmgsG.every((d) => d.type === 'DAMAGE' && d.damage > 0 && d.effectiveness === 0.5)).toBe(true);
    vi.restoreAllMocks();
  });
});

describe('Heavy Ball dataset-wide comparison vs data/pokemon/dex_entries/*.asm', () => {
  it('documents exact current-vs-original discrepancies across all 251 Gen 1-2 species (pending written test exception for Snorlax)', () => {
    const species = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
    expect(species.length).toBe(251);

    const differing: string[] = [];
    for (const sp of species) {
      const file = join(RAW_DIR, `data__pokemon__dex_entries__${DEX_ALIAS[sp.id] ?? sp.id}.asm`);
      expect(existsSync(file), file).toBe(true);
      const txt = readFileSync(file, 'utf8');
      const m = txt.match(/dw\s+\d+,\s*(\d+)/);
      expect(m, sp.id).toBeTruthy();
      const origMod = originalHeavyBallModifier(Number(m![1]));
      const curMod = CatchCalculator.getHeavyBallModifier(sp.weightkg);
      if (origMod !== curMod) differing.push(sp.id);
    }

    // Only these 5 species differ because CatchCalculator still uses 100/200/300 without +40
    // (updating to 102.4/204.8/307.2/409.6/+40 contradicts tests/battle/ballCatchContext.test.ts:261 for snorlax).
    expect(differing.sort()).toEqual(['golem', 'meganium', 'snorlax', 'tyranitar', 'venusaur']);
  });
});
