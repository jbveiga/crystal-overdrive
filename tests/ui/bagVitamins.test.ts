import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { MART_STOCK } from '../../src/core/martStock';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleAudio } from '../../src/audio/BattleAudio';
import type { PokemonInstance } from '../../src/types/game';

const raw = (name: string) => readFileSync(resolve(__dirname, '../../scripts/pokecrystal_raw', name), 'utf8');
const asm = raw('engine__items__item_effects.asm');

/** The vitamins of the original's item table, as the Bag spells them. */
const VITAMINS = [...asm.matchAll(/dw VitaminEffect\s+; (\w+)/g)].map((m) => m[1].toLowerCase().replace('_', '-'));
/** StatStrings: HEALTH, ATTACK, DEFENSE, SPEED, SPECIAL. */
const LABELS = [...asm.matchAll(/^\.\w+\s+db "(HEALTH|ATTACK|DEFENSE|SPEED|SPECIAL)@"/gm)].map((m) => m[1]);
/** HappinessChanges row "Vitamin". */
const HAPPY = raw('data__events__happiness_changes.asm')
  .match(/db\s+([+-]\d+),\s+([+-]\d+),\s+([+-]\d+) ; Vitamin/)!
  .slice(1)
  .map(Number);

const STATS = {
  'hp-up': ['HEALTH', 'hp'], protein: ['ATTACK', 'attack'], iron: ['DEFENSE', 'defense'],
  carbos: ['SPEED', 'speed'], calcium: ['SPECIAL', 'spAttack'],
} as const;
type Vitamin = keyof typeof STATS;
const KEYS = VITAMINS as Vitamin[];

const mon = () => PokemonFactory.create('cyndaquil', 50);
const changed = (v: Vitamin): string[] => (v === 'calcium' ? ['spAttack', 'spDefense'] : [STATS[v][1]]);

/** Opens the Bag, clicks the target's party pill and clicks the vitamin card's button. */
function openBag(vitamin: Vitamin, target: PokemonInstance, count = 2) {
  resetDefaultContainers(mockDoc);
  const inventory: BagInventory = { balls: {}, items: { [vitamin]: count }, berries: {}, tms: [], money: 0, badges: [] };
  const lead = PokemonFactory.create('totodile', 5);
  lead.nickname = 'LEAD';
  const onChange = vi.fn();
  new BagAndMartUI('modal-container', inventory, [lead, target], onChange).open('ITEMS');
  const content = () => mockDoc.querySelector('#bag-content') as MockElement;
  content().querySelectorAll('button').find((b) => b.innerHTML.includes(target.nickname) && b.innerHTML.includes('Lv.'))!.click();
  const banner = () => mockDoc.querySelector('#bag-feedback-banner') as MockElement;
  return {
    onChange,
    use: () => (content().querySelector('.use-med-btn') as MockElement).click(),
    message: () => banner().innerText,
    colour: () => banner().style.borderColor,
    left: () => inventory.items![vitamin],
  };
}

describe('Bag: vitamins add stat experience (VitaminEffect)', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('covers the five vitamins the original has and the Dept. Store sells', () => {
    expect(KEYS).toEqual(Object.keys(STATS));
    expect([...MART_STOCK.MART_GOLDENROD_4F].sort()).toEqual([...KEYS].sort());
    expect(KEYS.map((v) => STATS[v][0])).toEqual(LABELS);
  });

  it.each(KEYS)('%s: raises its stat experience and recalculates at once', (vitamin) => {
    const target = mon();
    const before = { ...target.stats };
    const base = { ...target.baseStats };
    const bag = openBag(vitamin, target);
    bag.use();

    const [label, key] = STATS[vitamin];
    expect(target.statExp).toEqual({ [key]: 2560 });
    // ceil(sqrt(2560)) = 51; floor(51 / 4) = 12, so at level 50 the stat rises by 6.
    for (const k of Object.keys(before) as Array<keyof typeof before>) {
      expect([k, target.stats[k]]).toEqual([k, before[k] + (changed(vitamin).includes(k) ? 6 : 0)]);
    }
    expect(target.baseStats).toEqual(base);
    expect(target.currentHp).toBe(before.hp); // max HP rises, current HP does not
    expect(target.friendship).toBe(70 + HAPPY[0]);
    expect(bag.left()).toBe(1);
    expect(bag.onChange).toHaveBeenCalled();
    expect(bag.message()).toContain(`${target.nickname}'s ${label} rose.`);
    expect(bag.colour()).toBe('#10B981');
  });

  it.each(KEYS)('%s: ten work from zero and the eleventh is refused', (vitamin) => {
    const target = mon();
    const bag = openBag(vitamin, target, 11);
    for (let i = 0; i < 10; i++) bag.use();
    expect(target.statExp?.[STATS[vitamin][1]]).toBe(25600);
    expect(bag.left()).toBe(1);

    const snapshot = structuredClone(target);
    bag.onChange.mockClear();
    const sound = vi.spyOn(BattleAudio, 'playMenuSound');
    bag.use();
    expect(target).toEqual(snapshot);
    expect(bag.left()).toBe(1);
    expect(bag.onChange).not.toHaveBeenCalled();
    expect(sound).toHaveBeenCalledWith('CANCEL');
    expect(bag.message()).toContain("It won't have any effect.");
    expect(bag.colour()).toBe('#EE4238');
    sound.mockRestore();
  });

  it.each(KEYS)('%s: the limit is on the high byte (25599 works, 25600 does not)', (vitamin) => {
    const key = STATS[vitamin][1];
    for (const [from, to, left] of [[25599, 28159, 1], [25600, 25600, 2], [65535, 65535, 2]]) {
      const target = mon();
      target.statExp = { [key]: from };
      const bag = openBag(vitamin, target);
      bag.use();
      expect(target.statExp?.[key]).toBe(to);
      expect(bag.left()).toBe(left);
    }
  });

  it.each(KEYS)('%s: refused on an Egg', (vitamin) => {
    const target = mon();
    target.isEgg = true;
    target.nickname = 'EGG';
    const snapshot = structuredClone(target);
    const bag = openBag(vitamin, target);
    bag.use();
    expect(target).toEqual(snapshot);
    expect(bag.left()).toBe(2);
    expect(bag.message()).toContain("That can't be used on an EGG.");
  });

  it.each([[99, 0], [100, 1], [199, 1], [200, 2], [254, 2]])('friendship %i gains by the original tier', (from, tier) => {
    const target = mon();
    target.friendship = from;
    openBag('protein', target).use();
    expect(target.friendship).toBe(Math.min(255, from + HAPPY[tier]));
  });

  it('keeps the base stats an existing save already raised, and its own IVs', () => {
    const target = mon();
    target.baseStats.attack = 54;
    target.ivs = { attack: 18 };
    openBag('protein', target).use();
    expect(target.baseStats.attack).toBe(54);
    expect(target.stats.attack).toBe(Math.floor(((2 * 54 + 18 + 12) * 50) / 100) + 5);
  });

  it('a fainted Pokémon takes it and stays fainted', () => {
    const target = mon();
    target.currentHp = 0;
    const bag = openBag('hp-up', target);
    bag.use();
    expect(target.currentHp).toBe(0);
    expect(bag.left()).toBe(1);
  });

  it('matches the original text', () => {
    const text = raw('data__text__common_3.asm');
    expect(text).toMatch(/_ItemStatRoseText::\s+text_ram wStringBuffer1\s+text "'s"\s+line "@"\s+text_ram wStringBuffer2\s+text " rose\."/);
    expect(text).toMatch(/_ItemWontHaveEffectText::\s+text "It won't have any"\s+line "effect\."/);
    expect(text).toMatch(/_ItemCantUseOnEggText::\s+text "That can't be used"\s+line "on an EGG\."/);
  });
});
