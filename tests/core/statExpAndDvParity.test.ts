/**
 * @fileoverview Full parity verification of stat experience and DVs across:
 *   - All 65,536 16-bit statExp values vs GetSquareRoot (engine__math__get_square_root.asm)
 *   - All 251 Gen 1–2 species vs CalcMonStatC (engine__pokemon__move_mon.asm)
 *   - All 5 vitamins via real BagAndMartUI DOM clicks (engine__items__item_effects.asm)
 *   - Level-up via real Rare Candy BagAndMartUI click (preserving custom DVs & statExp)
 *   - Evolution via EvolutionSceneUI / EvolutionManager (preserving DVs & statExp)
 *   - PC withdrawal via real BoxManagementUI DOM clicks (recalculating stale stats, keeping currentHp)
 *   - Old flat +3/+4 vitamin convergence on every recalculation path
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { calcMonStats, recalculateMonStats, DEFAULT_MON_IV, MAX_STAT_VALUE } from '../../src/core/stats';
import { statExpToEv } from '../../src/core/pokerus';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { StorageManager, BoxManager } from '../../src/world/StorageManager';
import { VITAMIN_STATS } from '../../src/world/vitamins';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { installMockDomGlobals, resetDefaultContainers, type MockElement } from '../helpers/MockDomEnv';
import type { BaseStats, PokemonInstance } from '../../src/types/game';

const raw = (name: string) =>
  fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw', name), 'utf8');

/** Exact JS port of GetSquareRoot from engine__math__get_square_root.asm. */
function originalGetSquareRoot(statExp: number): number {
  for (let b = 1; b < 255; b++) {
    if (b * b >= statExp) return b;
  }
  return 255;
}

/** Exact JS port of CalcMonStatC from engine__pokemon__move_mon.asm. */
function originalCalcMonStatC(
  baseStat: number,
  dv: number,
  statExp: number,
  level: number,
  isHp: boolean
): number {
  const effort = Math.floor(originalGetSquareRoot(statExp) / 4);
  const rawVal =
    Math.floor(((2 * (baseStat + dv) + effort) * level) / 100) + (isHp ? level + 10 : 5);
  return Math.min(MAX_STAT_VALUE, rawVal);
}

/** Computes HP DV from the low bits of Atk/Def/Spd/Spc DVs (CalcMonStatC:1477). */
function computeHpDv(atkDv: number, defDv: number, spdDv: number, spcDv: number): number {
  return ((atkDv & 1) << 3) | ((defDv & 1) << 2) | ((spdDv & 1) << 1) | (spcDv & 1);
}

/** Gen 1–2 species (Dex 1..251, base forms). */
const ALL_251_SPECIES = Dex.species
  .all()
  .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme)
  .sort((a, b) => a.num - b.num);

const VITAMIN_IDS = Object.keys(VITAMIN_STATS);

function dvSetToIvs(atkDv: number, defDv: number, spdDv: number, spcDv: number): BaseStats {
  const hpDv = computeHpDv(atkDv, defDv, spdDv, spcDv);
  return {
    hp: hpDv * 2,
    attack: atkDv * 2,
    defense: defDv * 2,
    speed: spdDv * 2,
    spAttack: spcDv * 2,
    spDefense: spcDv * 2,
  };
}

function speciesBaseStats(speciesId: string): BaseStats {
  const s = Dex.species.get(speciesId);
  return {
    hp: s.baseStats.hp,
    attack: s.baseStats.atk,
    defense: s.baseStats.def,
    spAttack: s.baseStats.spa,
    spDefense: s.baseStats.spd,
    speed: s.baseStats.spe,
  };
}

function clickPcSlot(doc: Document, cls: '.box-slot' | '.party-slot', slot: number): void {
  const el = (doc.querySelectorAll(cls) as unknown as MockElement[]).find(
    (node) => node.getAttribute('data-slot') === String(slot)
  );
  if (!el) throw new Error(`PC slot not found: ${cls} data-slot=${slot}`);
  el.click();
}

function clickBagPartyPill(doc: Document, nickname: string): void {
  const content = doc.querySelector('#bag-content') as unknown as MockElement;
  const pill = content
    .querySelectorAll('button')
    .find((b) => b.innerHTML.includes(nickname) && b.innerHTML.includes('Lv.'));
  if (!pill) throw new Error(`Party pill not found for ${nickname}`);
  pill.click();
}

describe('Stat experience & DV parity vs scripts/pokecrystal_raw', () => {
  let doc: Document;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc as unknown as Document;
    resetDefaultContainers(env.doc);
  });

  it('references the original GetSquareRoot, CalcMonStats, and VitaminEffect asm files', () => {
    const sqrtAsm = raw('engine__math__get_square_root.asm');
    expect(sqrtAsm).toContain('DEF NUM_SQUARE_ROOTS EQU 255');
    expect(sqrtAsm).toContain('GetSquareRoot:');

    const moveMonAsm = raw('engine__pokemon__move_mon.asm');
    expect(moveMonAsm).toContain('CalcMonStats:');
    expect(moveMonAsm).toContain('farcall GetSquareRoot');
    expect(moveMonAsm).toContain('cp STAT_SDEF ; last stat');

    const itemAsm = raw('engine__items__item_effects.asm');
    expect(itemAsm).toContain('VitaminEffect:');
    expect(itemAsm).toContain('cp 100');
    expect(itemAsm).toContain('add 10');
  });

  it('statExpToEv yields identical floor(ev/4) to GetSquareRoot for all 65,536 16-bit values', () => {
    for (let x = 0; x <= 65535; x++) {
      expect(Math.floor(statExpToEv(x) / 4)).toBe(Math.floor(originalGetSquareRoot(x) / 4));
    }
  });

  it('calcMonStats matches CalcMonStatC for all 251 Gen 1–2 species across DV/statExp presets', () => {
    expect(ALL_251_SPECIES.length).toBe(251);

    const presets = [
      { label: '0 DVs, 0 statExp', dvs: [0, 0, 0, 0] as const, statExp: 0, level: 5 },
      { label: 'max DVs, max statExp', dvs: [15, 15, 15, 15] as const, statExp: 65535, level: 100 },
      { label: 'mixed DVs, vitamin cap', dvs: [9, 6, 13, 10] as const, statExp: 25600, level: 50 },
      { label: 'odd DVs, 1 vitamin', dvs: [7, 11, 5, 3] as const, statExp: 2560, level: 30 },
    ];

    for (const species of ALL_251_SPECIES) {
      const base = speciesBaseStats(species.id);
      for (const preset of presets) {
        const [atkDv, defDv, spdDv, spcDv] = preset.dvs;
        const hpDv = computeHpDv(atkDv, defDv, spdDv, spcDv);
        const ivs = dvSetToIvs(atkDv, defDv, spdDv, spcDv);
        const statExp: Partial<BaseStats> = {
          hp: preset.statExp,
          attack: preset.statExp,
          defense: preset.statExp,
          speed: preset.statExp,
          spAttack: preset.statExp,
        };
        const actual = calcMonStats(base, preset.level, ivs, undefined, statExp);
        expect(actual, `${species.id} (${preset.label})`).toEqual({
          hp: originalCalcMonStatC(base.hp, hpDv, preset.statExp, preset.level, true),
          attack: originalCalcMonStatC(base.attack, atkDv, preset.statExp, preset.level, false),
          defense: originalCalcMonStatC(base.defense, defDv, preset.statExp, preset.level, false),
          speed: originalCalcMonStatC(base.speed, spdDv, preset.statExp, preset.level, false),
          spAttack: originalCalcMonStatC(base.spAttack, spcDv, preset.statExp, preset.level, false),
          spDefense: originalCalcMonStatC(base.spDefense, spcDv, preset.statExp, preset.level, false),
        });
      }
    }
  });

  it('keeps custom DVs and all 5 vitamins through Bag clicks, Rare Candy level-up, evolution, and PC withdraw', async () => {
    // Spy EvolutionSceneUI.play to resolve immediately with evolved=true (no 6s animation timer)
    const evoSpy = vi.spyOn(EvolutionSceneUI.prototype, 'play').mockImplementation(
      async (pokemon: PokemonInstance, targetSpeciesId: string) => {
        EvolutionManager.executeEvolution(pokemon, targetSpeciesId);
        return {
          evolved: true,
          cancelled: false,
          newSpeciesId: targetSpeciesId,
          targetSpecies: targetSpeciesId,
        } as any;
      }
    );

    try {
      const customDvs = [9, 6, 13, 10] as const; // Atk=9, Def=6, Spd=13, Spc=10 -> HP DV=14
      const customIvs = dvSetToIvs(...customDvs);
      const lead = PokemonFactory.create('totodile', 5);
      lead.nickname = 'LEAD';

      const target = PokemonFactory.create('cyndaquil', 13);
      target.nickname = 'CYNDA';
      target.ivs = { ...customIvs };
      target.stats = recalculateMonStats(target);
      target.currentHp = target.stats.hp;

      const inventory: BagInventory = {
        balls: {},
        items: {
          'hp-up': 1,
          protein: 1,
          iron: 1,
          carbos: 1,
          calcium: 1,
          'rare-candy': 1,
        },
        berries: {},
        tms: [],
        money: 0,
        badges: [],
      };

      const party: PokemonInstance[] = [lead, target];
      const bag = new BagAndMartUI('modal-container', inventory, party, () => {});
      bag.open('ITEMS');
      clickBagPartyPill(doc, 'CYNDA');

      // 1. Click all 5 vitamins through the real Bag DOM
      const medBtns = () =>
        (doc.querySelector('#bag-content') as unknown as MockElement).querySelectorAll('.use-med-btn');
      expect(medBtns().length).toBe(VITAMIN_IDS.length);
      for (const id of VITAMIN_IDS) {
        expect(inventory.items![id]).toBe(1);
        const btn = (doc.querySelector('#bag-content') as unknown as MockElement).querySelector(
          '.use-med-btn'
        ) as MockElement;
        btn.click();
      }
      expect(target.statExp).toEqual({
        hp: 2560,
        attack: 2560,
        defense: 2560,
        speed: 2560,
        spAttack: 2560,
      });
      expect(target.stats).toEqual(
        calcMonStats(speciesBaseStats('cyndaquil'), 13, customIvs, undefined, target.statExp)
      );

      // 2. Click Rare Candy -> level-up to Lv. 14 -> triggers evolution Cyndaquil -> Quilava
      const rareCandyBtn = (doc.querySelector('#bag-content') as unknown as MockElement).querySelector(
        '.use-field-btn'
      ) as MockElement;
      rareCandyBtn.click();
      // Wait one microtask turn for async useRareCandy + EvolutionSceneUI + learnLevelMoves
      await new Promise((r) => setTimeout(r, 10));

      expect(target.level).toBe(14);
      expect(target.speciesId).toBe('quilava');
      expect(target.ivs).toEqual(customIvs);
      expect(target.statExp).toEqual({
        hp: 2560,
        attack: 2560,
        defense: 2560,
        speed: 2560,
        spAttack: 2560,
      });
      const expectedQuilavaStats = calcMonStats(
        speciesBaseStats('quilava'),
        14,
        customIvs,
        undefined,
        target.statExp
      );
      expect(target.stats).toEqual(expectedQuilavaStats);

      // 3. Deposit into PC box with deliberately stale stats/evs and reduced HP, then withdraw via real DOM clicks
      const boxManager = new BoxManager();
      const staleHp = 12;
      target.evs = undefined;
      target.stats = { hp: 12, attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1 };
      target.currentHp = staleHp;
      StorageManager.depositPokemon(boxManager.getState(), target, 0);
      party.pop(); // leave only LEAD in party

      const pc = new BoxManagementUI();
      pc.open(party, boxManager, { onSave: () => {}, onClose: () => {} });
      clickPcSlot(doc, '.box-slot', 0);
      (doc.querySelector('#box-swap-btn') as unknown as MockElement).click();
      clickPcSlot(doc, '.party-slot', 1);
      pc.close();

      expect(party).toHaveLength(2);
      expect(party[1].speciesId).toBe('quilava');
      expect(party[1].stats).toEqual(expectedQuilavaStats);
      // Intentional open decision (OPEN_ITEMS.md): PC withdrawal does NOT auto-heal HP
      expect(party[1].currentHp).toBe(staleHp);
    } finally {
      evoSpy.mockRestore();
    }
  });

  it.each(['vitamin', 'level-up', 'evolution', 'pc-withdraw'] as const)(
    'drops legacy flat +3/+4 baked stats and converges to CalcMonStats on %s',
    async (trigger) => {
      const base = speciesBaseStats('squirtle');
      const expectedLv15 = calcMonStats(base, 15, undefined, undefined, undefined);
      const mon = PokemonFactory.create('squirtle', 15);
      // Simulate old vitamin effect: flat +4 baked into attack without statExp
      mon.stats = { ...mon.stats, attack: mon.stats.attack + 4 };
      expect(mon.stats.attack).toBe(expectedLv15.attack + 4);

      if (trigger === 'vitamin') {
        const inventory: BagInventory = {
          balls: {},
          items: { iron: 1 }, // raises defense, NOT attack
          berries: {},
          tms: [],
          money: 0,
          badges: [],
        };
        const bag = new BagAndMartUI('modal-container', inventory, [mon], () => {});
        bag.open('ITEMS');
        clickBagPartyPill(doc, mon.nickname);
        ((doc.querySelector('#bag-content') as unknown as MockElement).querySelector(
          '.use-med-btn'
        ) as MockElement).click();
        expect(mon.stats.attack).toBe(expectedLv15.attack);
        expect(mon.stats.defense).toBe(
          calcMonStats(base, 15, undefined, undefined, { defense: 2560 }).defense
        );
      } else if (trigger === 'level-up') {
        const inventory: BagInventory = {
          balls: {},
          items: { 'rare-candy': 1 },
          berries: {},
          tms: [],
          money: 0,
          badges: [],
        };
        const bag = new BagAndMartUI('modal-container', inventory, [mon], () => {});
        bag.open('ITEMS');
        clickBagPartyPill(doc, mon.nickname);
        ((doc.querySelector('#bag-content') as unknown as MockElement).querySelector(
          '.use-field-btn'
        ) as MockElement).click();
        await new Promise((r) => setTimeout(r, 10));
        expect(mon.level).toBe(16);
        expect(mon.stats).toEqual(calcMonStats(base, 16, undefined, undefined, undefined));
      } else if (trigger === 'evolution') {
        EvolutionManager.executeEvolution(mon, 'wartortle');
        expect(mon.stats).toEqual(
          calcMonStats(speciesBaseStats('wartortle'), 15, undefined, undefined, undefined)
        );
      } else {
        const lead = PokemonFactory.create('bulbasaur', 5);
        const party: PokemonInstance[] = [lead];
        const boxManager = new BoxManager();
        StorageManager.depositPokemon(boxManager.getState(), mon, 0);
        const pc = new BoxManagementUI();
        pc.open(party, boxManager, { onSave: () => {}, onClose: () => {} });
        clickPcSlot(doc, '.box-slot', 0);
        (doc.querySelector('#box-swap-btn') as unknown as MockElement).click();
        clickPcSlot(doc, '.party-slot', 1);
        pc.close();
        expect(party[1].stats).toEqual(expectedLv15);
      }
    }
  );

  it('uses DEFAULT_MON_IV (15) when a Pokémon has no custom ivs', () => {
    const mon = PokemonFactory.create('pikachu', 20);
    delete mon.ivs;
    expect(recalculateMonStats(mon)).toEqual(
      calcMonStats(speciesBaseStats('pikachu'), 20, {
        hp: DEFAULT_MON_IV,
        attack: DEFAULT_MON_IV,
        defense: DEFAULT_MON_IV,
        spAttack: DEFAULT_MON_IV,
        spDefense: DEFAULT_MON_IV,
        speed: DEFAULT_MON_IV,
      })
    );
  });
});
