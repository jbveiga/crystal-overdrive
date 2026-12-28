import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { calcMonStats } from '../../src/core/stats';
import type { PokemonInstance } from '../../src/types/game';

const raw = (name: string) =>
  readFileSync(resolve(__dirname, '../../scripts/pokecrystal_raw', name), 'utf8');
const itemEffectsAsm = raw('engine__items__item_effects.asm');
const common3Asm = raw('data__text__common_3.asm');

function openBagAndSelect(target: PokemonInstance, count = 2, onEvolved?: (speciesId: string) => void) {
  resetDefaultContainers(mockDoc);
  const inventory: BagInventory = {
    balls: {},
    items: { 'rare-candy': count },
    berries: {},
    tms: [],
    money: 0,
    badges: [],
  };
  const lead = PokemonFactory.create('totodile', 5);
  lead.nickname = 'LEAD';
  const onChange = vi.fn();
  const bag = new BagAndMartUI('modal-container', inventory, [lead, target], onChange);
  if (onEvolved) {
    bag.fieldHooks = { onEvolved };
  }
  bag.open('ITEMS');
  const content = () => mockDoc.querySelector('#bag-content') as MockElement;
  const partyPill = content()
    .querySelectorAll('button')
    .find((b) => b.innerHTML.includes(target.nickname) && b.innerHTML.includes('Lv.'));
  expect(partyPill).toBeTruthy();
  partyPill!.click();
  const banner = () => mockDoc.querySelector('#bag-feedback-banner') as MockElement;
  return {
    bag,
    onChange,
    use: () => (content().querySelector('.use-field-btn') as MockElement).click(),
    message: () => banner().innerText,
    left: () => inventory.items!['rare-candy'],
  };
}

const flushAsync = () => new Promise((r) => setTimeout(r, 15));

describe('Bag: Rare Candy matches RareCandyEffect (engine/items/item_effects.asm)', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('matches the original RareCandyEffect contract and messages in pokecrystal_raw', () => {
    const start = itemEffectsAsm.indexOf('RareCandyEffect:');
    const end = itemEffectsAsm.indexOf('HealPowderEffect:', start);
    const routine = itemEffectsAsm.slice(start, end);

    expect(routine).toContain('call UseItem_SelectMon');
    expect(routine).toContain('cp MAX_LEVEL');
    expect(routine).toContain('jp nc, NoEffectMessage');
    expect(routine).toContain('call UpdateStatsAfterItem');
    expect(routine).toContain('farcall LevelUpHappinessMod');
    expect(routine).toContain('predef LearnLevelMoves');
    expect(routine).toContain('farcall EvolvePokemon');
    expect(routine).toContain('jp UseDisposableItem');
    // Original has no fainted check in RareCandyEffect
    expect(routine).not.toContain('IsMonFainted');

    expect(common3Asm).toContain('_ItemCantUseOnEggText::');
    expect(common3Asm).toContain('"That can\'t be used"');
    expect(common3Asm).toContain('"on an EGG."');
    expect(common3Asm).toContain('_ItemWontHaveEffectText::');
    expect(common3Asm).toContain('"It won\'t have any"');
    expect(common3Asm).toContain('"effect."');
  });

  it('healthy Pokémon: raises level by 1, sets exp, recalculates stats, adds max HP delta, shows stats', async () => {
    const target = PokemonFactory.create('cyndaquil', 10);
    target.nickname = 'CYNDA';
    target.statExp = { hp: 2560, attack: 2560, defense: 0, spAttack: 0, speed: 0 };
    target.stats = calcMonStats(target.baseStats, 10, target.ivs, target.evs, target.statExp);
    const oldMaxHp = target.stats.hp;
    target.currentHp = oldMaxHp - 5;

    const bag = openBagAndSelect(target, 2);
    bag.use();
    await flushAsync();

    const expectedStats = calcMonStats(target.baseStats, 11, target.ivs, target.evs, target.statExp);
    expect(target.level).toBe(11);
    expect(target.exp).toBe(11 * 11 * 11);
    expect(target.nextLevelExp).toBe(12 * 12 * 12);
    expect(target.stats).toEqual(expectedStats);
    expect(target.currentHp).toBe(oldMaxHp - 5 + (expectedStats.hp - oldMaxHp));
    expect(bag.left()).toBe(1);
    expect(bag.onChange).toHaveBeenCalled();
    expect(bag.message()).toContain(`Lv. 11`);
    expect(bag.message()).toContain(`HP ${expectedStats.hp}`);
    expect(bag.message()).toContain(`ATK ${expectedStats.attack}`);
    expect(bag.message()).toContain(`DEF ${expectedStats.defense}`);
    expect(bag.message()).toContain(`SPA ${expectedStats.spAttack}`);
    expect(bag.message()).toContain(`SPD ${expectedStats.spDefense}`);
    expect(bag.message()).toContain(`SPE ${expectedStats.speed}`);
  });

  it('fainted Pokémon: no fainted check, raises level, adds exact max HP delta (reviving if gain > 0), keeps status', async () => {
    const target = PokemonFactory.create('cyndaquil', 10);
    target.nickname = 'FAINT';
    const oldMaxHp = target.stats.hp;
    target.currentHp = 0;
    target.status = 'PSN';

    const bag = openBagAndSelect(target, 2);
    bag.use();
    await flushAsync();

    const expectedStats = calcMonStats(target.baseStats, 11, target.ivs, target.evs, target.statExp);
    const hpGain = expectedStats.hp - oldMaxHp;
    expect(hpGain).toBeGreaterThan(0);
    expect(target.level).toBe(11);
    expect(target.currentHp).toBe(hpGain);
    expect(target.status).toBe('PSN');
    expect(bag.left()).toBe(1);
    expect(bag.message()).toContain('Lv. 11');
  });

  it('fainted Pokémon with 0 max HP gain: stays at 0 HP (no spurious +1 clamp)', async () => {
    const target = PokemonFactory.create('cyndaquil', 10);
    target.nickname = 'NOHP';
    const nextStats = calcMonStats(target.baseStats, 11, target.ivs, target.evs, target.statExp);
    target.stats = { ...target.stats, hp: nextStats.hp }; // delta = 0
    target.currentHp = 0;

    const bag = openBagAndSelect(target, 2);
    bag.use();
    await flushAsync();

    expect(target.level).toBe(11);
    expect(target.stats.hp).toBe(nextStats.hp);
    expect(target.currentHp).toBe(0);
    expect(bag.left()).toBe(1);
  });

  it('excess EXP: strictly raises level by +1 and resets exp to level^3', async () => {
    const target = PokemonFactory.create('cyndaquil', 10);
    target.nickname = 'OVER';
    target.exp = 50_000;
    target.nextLevelExp = 11 * 11 * 11;

    const bag = openBagAndSelect(target, 2);
    bag.use();
    await flushAsync();

    expect(target.level).toBe(11);
    expect(target.exp).toBe(11 * 11 * 11);
    expect(target.nextLevelExp).toBe(12 * 12 * 12);
    expect(bag.left()).toBe(1);
  });

  it('level 100 (MAX_LEVEL): refused with NoEffectMessage and item is not consumed', async () => {
    const target = PokemonFactory.create('cyndaquil', 100);
    target.nickname = 'MAXED';
    const beforeHp = target.currentHp;
    const beforeExp = target.exp;

    const bag = openBagAndSelect(target, 2);
    bag.use();
    await flushAsync();

    expect(target.level).toBe(100);
    expect(target.currentHp).toBe(beforeHp);
    expect(target.exp).toBe(beforeExp);
    expect(bag.left()).toBe(2);
    expect(bag.message()).toContain("It won't have any effect.");
  });

  it('Egg: refused with CantUseOnEggMessage and item is not consumed', async () => {
    const egg = PokemonFactory.createEgg('cyndaquil', 100);
    const beforeLevel = egg.level;
    const bag = openBagAndSelect(egg, 2);
    bag.use();
    await flushAsync();

    expect(egg.level).toBe(beforeLevel);
    expect(egg.isEgg).toBe(true);
    expect(bag.left()).toBe(2);
    expect(bag.message()).toContain("That can't be used on an EGG.");
  });

  it('learns a level-up move when the new level grants one', async () => {
    const target = PokemonFactory.create('cyndaquil', 5, ['tackle', 'leer']);
    target.nickname = 'LEARNER';

    const bag = openBagAndSelect(target, 1);
    bag.use();
    await flushAsync();

    expect(target.level).toBe(6);
    expect(target.moves.some((m) => m.moveId === 'smokescreen')).toBe(true);
    expect(bag.left()).toBe(0);
    expect(bag.message()).toContain('Smokescreen');
  });

  it('evolves when reaching evolution level and marks the evolved species via onEvolved', async () => {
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
      const target = PokemonFactory.create('cyndaquil', 13);
      target.nickname = 'EVOLVER';
      const onEvolved = vi.fn();

      const bag = openBagAndSelect(target, 1, onEvolved);
      bag.use();
      await flushAsync();

      expect(target.level).toBe(14);
      expect(target.speciesId).toBe('quilava');
      expect(onEvolved).toHaveBeenCalledWith('quilava');
      expect(bag.left()).toBe(0);
    } finally {
      evoSpy.mockRestore();
    }
  });
});
