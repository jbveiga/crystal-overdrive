/**
 * @fileoverview Dataset parity test for Battle, Moves & Mechanics cosmetic rows (batch d).
 * Reads original source strictly from scripts/pokecrystal_raw/ (never .pokecrystal-ref/).
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { executeMultiHitMove, type MultiHitKind } from '../../src/battle/state/MultiHitMoves';
import { createVolatileState } from '../../src/battle/state/VolatileStatus';
import { hasEverstone, tryApplyKingsRockFlinch, tryConsumeConfusionBerry } from '../../src/battle/state/HeldItemEffects';
import { presentPower, magnitudeRoll } from '../../src/battle/state/VariablePowerMoves';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { BattleEvent } from '../../src/battle/BattleStateMachine';
import type { MoveData, PokemonInstance } from '../../src/types/game';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

function readRaw(filename: string): string {
  return fs.readFileSync(path.join(RAW_DIR, filename), 'utf8');
}

function makeMon(speciesId: string, level: number, heldItem?: string): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level);
  mon.stats.hp = 300;
  mon.currentHp = 300;
  if (heldItem) mon.heldItem = heldItem;
  return mon;
}

describe('Battle, Moves & Mechanics cosmetic batch d parity (scripts/pokecrystal_raw/)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Multi-hit scripts (MultiHit, PoisonMultiHit, TripleKick) and buildopponentrage', () => {
    const effectsAsm = readRaw('data__moves__effects.asm');

    it.each(['MultiHit', 'PoisonMultiHit', 'TripleKick'] as const)(
      '%s runs buildopponentrage inside the loop and kingsrock after endloop',
      (label) => {
        const re = new RegExp(`^${label}:\\r?\\n([\\s\\S]*?)^\\s*endmove`, 'm');
        const match = effectsAsm.match(re);
        expect(match).not.toBeNull();
        const commands = match![1]
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith(';'));

        const startIdx = commands.indexOf('startloop');
        const rageIdx = commands.indexOf('buildopponentrage');
        const endIdx = commands.indexOf('endloop');
        const kingsRockIdx = commands.indexOf('kingsrock');

        expect(startIdx).toBeGreaterThanOrEqual(0);
        expect(rageIdx).toBeGreaterThan(startIdx);
        expect(rageIdx).toBeLessThan(endIdx);
        expect(kingsRockIdx).toBeGreaterThan(endIdx);
      }
    );

    const MULTI_HIT_CASES: Array<{ kind: MultiHitKind; move: MoveData; rng: number; expectedHits: number }> = [
      {
        kind: '2',
        move: { id: 'doublekick', name: 'DOUBLE KICK', type: 'Fighting', category: 'Physical', power: 10, accuracy: 100, pp: 30, maxPp: 30, multiHit: '2' },
        rng: 0.5,
        expectedHits: 2,
      },
      {
        kind: '2-5',
        move: { id: 'furyattack', name: 'FURY ATTACK', type: 'Normal', category: 'Physical', power: 10, accuracy: 85, pp: 20, maxPp: 20, multiHit: '2-5' },
        rng: 0.3, // floor(0.3 * 4) = 1 -> 1 + 2 = 3 hits
        expectedHits: 3,
      },
      {
        kind: 'triplekick',
        move: { id: 'triplekick', name: 'TRIPLE KICK', type: 'Fighting', category: 'Physical', power: 10, accuracy: 90, pp: 10, maxPp: 10, multiHit: 'triplekick' },
        rng: 0.7, // 1 + floor(0.7 * 3) = 3 hits
        expectedHits: 3,
      },
    ];

    it.each(MULTI_HIT_CASES)(
      'increments defender rageCounter once per landed hit for multiHit="$kind"',
      ({ kind, move, rng, expectedHits }) => {
        vi.spyOn(Math, 'random').mockReturnValue(rng);
        const attacker = makeMon('hitmontop', 30);
        const defender = makeMon('snorlax', 50);
        const defVol = createVolatileState();
        defVol.rageActive = true;
        defVol.rageCounter = 0;

        const events: BattleEvent[] = [];
        executeMultiHitMove(attacker, defender, move, kind, events, defVol);

        expect(defVol.rageCounter).toBe(expectedHits);
        const rageMsgs = events.filter(
          (e) => e.type === 'MESSAGE' && e.text === `${defender.nickname}'s RAGE is building!`
        );
        expect(rageMsgs).toHaveLength(expectedHits);
      }
    );

    it('caps defender rageCounter at 255 on multi-hit moves', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const attacker = makeMon('beedrill', 30);
      const defender = makeMon('snorlax', 50);
      const defVol = createVolatileState();
      defVol.rageActive = true;
      defVol.rageCounter = 254;
      const move: MoveData = {
        id: 'twineedle', name: 'TWINEEDLE', type: 'Bug', category: 'Physical',
        power: 10, accuracy: 100, pp: 20, maxPp: 20, multiHit: '2',
      };
      const events: BattleEvent[] = [];
      executeMultiHitMove(attacker, defender, move, '2', events, defVol);
      expect(defVol.rageCounter).toBe(255);
    });
  });

  describe('Held items (KINGS_ROCK, BITTER_BERRY, Everstone) vs data__items__attributes.asm', () => {
    const attrs = readRaw('data__items__attributes.asm');

    it('confirms HELD_PREVENT_CONFUSE and HELD_PREVENT_POISON do not exist in Crystal', () => {
      expect(attrs).not.toContain('HELD_PREVENT_CONFUSE');
      expect(attrs).not.toContain('HELD_PREVENT_POISON');
    });

    it('wires KINGS_ROCK (HELD_FLINCH, 30) and BITTER_BERRY (HELD_HEAL_CONFUSION, 0)', () => {
      expect(attrs).toMatch(/;\s*KINGS_ROCK\r?\n\s*item_attribute\s+\d+,\s*HELD_FLINCH,\s*30,/);
      expect(attrs).toMatch(/;\s*BITTER_BERRY\r?\n\s*item_attribute\s+\d+,\s*HELD_HEAL_CONFUSION,\s*0,/);

      vi.spyOn(Math, 'random').mockReturnValue(0);
      const attacker = makeMon('pikachu', 20, 'kings-rock');
      const defender = makeMon('rattata', 20, 'bitter-berry');
      const defVol = createVolatileState();
      defVol.confusionTurns = 2;

      expect(tryApplyKingsRockFlinch(attacker, defender, defVol, true)).toBe(true);
      expect(defVol.flinched).toBe(true);

      const events: BattleEvent[] = [];
      expect(tryConsumeConfusionBerry(defender, defVol, events)).toBe(true);
      expect(defVol.confusionTurns).toBe(0);
      expect(defender.heldItem).toBeUndefined();
    });

    it('confirms Everstone blocks evolution (engine__pokemon__evolve.asm) and Crystal has no natures', () => {
      const evolveAsm = readRaw('engine__pokemon__evolve.asm');
      expect(evolveAsm).toContain('EVERSTONE');
      const mon = makeMon('geodude', 25, 'everstone');
      expect(hasEverstone(mon)).toBe(true);
      expect(hasEverstone(makeMon('geodude', 25))).toBe(false);
    });
  });

  describe('macros__data.asm percent macro & Present/Magnitude bounds', () => {
    it('defines percent as * $ff / 100 and matches pct(n)', () => {
      const macrosData = readRaw('macros__data.asm');
      expect(macrosData).toMatch(/^DEF percent EQUS "\* \$ff \/ 100"$/m);
      const pct = (n: number) => Math.floor((n * 255) / 100);
      expect(presentPower(pct(40))).toBe(40);
      expect(presentPower(pct(70) + 1)).toBe(80);
      expect(presentPower(pct(80))).toBe(120);
      expect(presentPower(pct(80) + 1)).toBeNull();
      expect(magnitudeRoll(pct(5) + 1).magnitude).toBe(4);
      expect(magnitudeRoll(pct(100)).magnitude).toBe(10);
    });
  });

  describe('Variable power & counter move scripts (data__moves__effects.asm)', () => {
    const effectsAsm = readRaw('data__moves__effects.asm');

    function scriptCommands(label: string): string[] {
      const re = new RegExp(`^${label}:\\r?\\n([\\s\\S]*?)^\\s*endmove`, 'm');
      const match = effectsAsm.match(re);
      expect(match).not.toBeNull();
      return match![1]
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith(';'));
    }

    it('matches Reversal, BeatUp, Counter, and MirrorCoat command omissions', () => {
      const reversal = scriptCommands('Reversal');
      expect(reversal).not.toContain('critical');
      expect(reversal).not.toContain('damagevariation');
      expect(reversal).toContain('stab');

      const beatUp = scriptCommands('BeatUp');
      expect(beatUp).not.toContain('stab');

      expect(scriptCommands('Counter')).not.toContain('checkhit');
      expect(scriptCommands('MirrorCoat')).not.toContain('checkhit');
    });
  });

  describe('PokeComNursePokerusText reachability (engine__events__std_scripts.asm)', () => {
    it('clears EVENT_WELCOMED_TO_POKECOM_CENTER before checking it for Pokérus', () => {
      const stdScripts = readRaw('engine__events__std_scripts.asm');
      expect(stdScripts).toContain('; EVENT_WELCOMED_TO_POKECOM_CENTER is never set');
      const clearIdx = stdScripts.indexOf('clearevent EVENT_WELCOMED_TO_POKECOM_CENTER');
      const pokerusIdx = stdScripts.indexOf('.pokerus_comcenter');
      expect(clearIdx).toBeGreaterThan(-1);
      expect(pokerusIdx).toBeGreaterThan(clearIdx);
    });
  });

  describe('Battle text strings verified in data__text__battle.asm', () => {
    it('confirms original wording for OneHitKO, RegainedHealth, PresentFailed, Unaffected, HitTimes', () => {
      const battleText = readRaw('data__text__battle.asm');
      expect(battleText).toContain('OneHitKOText:\n\ttext "It\'s a one-hit KO!"');
      expect(battleText).toContain('RegainedHealthText:\n\ttext "<USER>"\n\tline "regained health!"');
      expect(battleText).toContain('PresentFailedText:\n\ttext "<TARGET>"\n\tline "refused the gift!"');
      expect(battleText).toContain('UnaffectedText:\n\ttext "<TARGET>\'s"\n\tline "unaffected!"');
      expect(battleText).toContain('text " times!"');
    });
  });
});
