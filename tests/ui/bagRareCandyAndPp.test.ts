import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { Dex } from '@pkmn/dex';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { PokemonInstance } from '../../src/types/game';

/** Every spelling of these items that the item balls put in the Bag, plus the script grants. */
function stacks(pattern: RegExp): string[] {
  const data = readFileSync(resolve(__dirname, '../../public/assets/data/overworld_items.json'), 'utf8');
  const ids = [...data.matchAll(/"itemId":\s*"([^"]+)"/g)].map((m) => m[1]);
  return [...new Set([...ids, ...ids.map((i) => i.replace(/_/g, '-')), 'rare-candy', 'rare_candy'])].filter((i) =>
    pattern.test(i)
  );
}

const content = () => mockDoc.querySelector('#bag-content') as MockElement;

function openBag(key: string, target: PokemonInstance, count = 2) {
  resetDefaultContainers(mockDoc);
  const inventory: BagInventory = { balls: {}, items: { [key]: count } as any, berries: {}, tms: [], money: 0, badges: [] };
  const onChange = vi.fn();
  const ui = new BagAndMartUI('modal-container', inventory, [target], onChange);
  ui.open('ITEMS');
  return {
    ui,
    onChange,
    left: () => (inventory.items as any)[key] as number,
    button: () => content().querySelector('.use-field-btn'),
    moveButtons: () => content().querySelectorAll('.pp-move-btn'),
    banner: () => mockDoc.querySelector('#bag-feedback-banner') as MockElement,
  };
}

/** A Pokémon with two moves that are both short of PP. */
function lowPp(): PokemonInstance {
  const p = PokemonFactory.create('pikachu', 30, ['thundershock', 'growl']);
  for (const m of p.moves) m.currentPp = 1;
  return p;
}

const pp = (p: PokemonInstance) => p.moves.map((m) => m.currentPp);

describe('Bag: PP items used from the real screen', () => {
  const ethers = stacks(/ether|elix/);

  it('has all four restoring items in the data', () => {
    expect(new Set(ethers.map((i) => i.replace(/_/g, '-')))).toEqual(
      new Set(['ether', 'max-ether', 'elixer', 'max-elixer'])
    );
  });

  it.each(ethers)('%s restores PP, then refuses when nothing is missing', (key) => {
    const target = lowPp();
    const [first, second] = target.moves.map((m) => m.maxPp);
    const bag = openBag(key, target);
    const all = key.includes('elix');
    const full = key.startsWith('max');

    bag.button()!.click();
    if (!all) {
      expect(bag.moveButtons()).toHaveLength(2);
      bag.moveButtons()[1].click();
    }
    const expected = (max: number, chosen: boolean) => (chosen ? (full ? max : Math.min(max, 11)) : 1);
    expect(pp(target)).toEqual([expected(first, all), expected(second, true)]);
    expect(bag.left()).toBe(1);
    expect(bag.onChange).toHaveBeenCalled();

    for (const m of target.moves) m.currentPp = m.maxPp;
    bag.button()!.click();
    if (!all) bag.moveButtons()[0].click();
    expect(bag.left()).toBe(1);
    expect(bag.banner().style.borderColor).toBe('#EE4238');
  });

  it.each(stacks(/pp.up/))('%s raises one move by a fifth, three times at most', (key) => {
    const target = lowPp();
    const base = target.moves[0].maxPp; // ThunderShock, 30 PP
    const bag = openBag(key, target, 5);
    for (let i = 0; i < 4; i++) {
      bag.button()!.click();
      bag.moveButtons()[0].click();
    }
    expect(target.moves[0].maxPp).toBe(base + 3 * 6);
    expect(target.moves[0].currentPp).toBe(1 + 3 * 6);
    expect(bag.left()).toBe(2);
  });

  it.each(['ether', 'elixer', 'pp_up'])('%s does nothing on an Egg', (key) => {
    const target = lowPp();
    target.isEgg = true;
    const bag = openBag(key, target);
    bag.button()!.click();
    expect(pp(target)).toEqual([1, 1]);
    expect(bag.left()).toBe(2);
  });
});

describe('Bag: MysteryBerry used from the real screen', () => {
  const data = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/data/overworld_items.json'), 'utf8'));
  /** Every item ball and fruit tree that gives one, with the id it stores. */
  const sources = new Map<string, string>();
  const walk = (o: any): void => {
    if (!o || typeof o !== 'object') return;
    const id = o.itemId ?? o.berryId;
    if (id && /mystery.?berry/i.test(id)) sources.set(o.id, id);
    Object.values(o).forEach(walk);
  };
  walk(data);

  /** Berries live in their own pocket, not in `items`. */
  function openBerries(key: string, target: PokemonInstance, count = 2) {
    resetDefaultContainers(mockDoc);
    const berries: Record<string, number> = { [key]: count };
    const inventory: BagInventory = { balls: {}, items: {}, berries: berries as any, tms: [], money: 0, badges: [] };
    const onChange = vi.fn();
    new BagAndMartUI('modal-container', inventory, [target], onChange).open('ITEMS');
    return {
      onChange,
      left: () => berries[key],
      button: () => content().querySelector('.use-field-btn'),
      moveButtons: () => content().querySelectorAll('.pp-move-btn'),
      banner: () => mockDoc.querySelector('#bag-feedback-banner') as MockElement,
    };
  }

  it('is given by both item balls and both trees', () => {
    expect([...sources.keys()].sort()).toEqual([
      'route_35_tree_2_25_mysteryberry',
      'route_45_tree_16_82_mysteryberry',
      'ruins_of_alph_ho_oh_item_room_5_6_mysteryberry',
      'ruins_of_alph_omanyte_item_room_2_6_mysteryberry',
    ]);
  });

  it.each([...sources])('%s: %s restores 5 PP to the picked move, capped at its maximum', (_source, key) => {
    const target = lowPp();
    const [first, second] = target.moves.map((m) => m.maxPp);
    const bag = openBerries(key, target, 3);

    bag.button()!.click();
    expect(bag.moveButtons()).toHaveLength(2);
    bag.moveButtons()[1].click();
    expect(pp(target)).toEqual([1, 6]);
    expect(bag.left()).toBe(2);
    expect(bag.onChange).toHaveBeenCalledTimes(1);

    target.moves[0].currentPp = first - 2;
    bag.button()!.click();
    bag.moveButtons()[0].click();
    expect(pp(target)).toEqual([first, 6]);
    expect(bag.left()).toBe(1);

    for (const m of target.moves) m.currentPp = m.maxPp;
    bag.button()!.click();
    bag.moveButtons()[0].click();
    expect(pp(target)).toEqual([first, second]);
    expect(bag.left()).toBe(1);
    expect(bag.onChange).toHaveBeenCalledTimes(2);
    expect(bag.banner().style.borderColor).toBe('#EE4238');
  });

  it('the card goes away with the last one', () => {
    const bag = openBerries('mysteryberry', lowPp(), 1);
    bag.button()!.click();
    bag.moveButtons()[0].click();
    expect(bag.left()).toBe(0);
    expect(bag.button()).toBeNull();
  });

  it('does nothing on an Egg', () => {
    const target = lowPp();
    target.isEgg = true;
    const bag = openBerries('mysteryberry', target);
    bag.button()!.click();
    expect(pp(target)).toEqual([1, 1]);
    expect(bag.left()).toBe(2);
    expect(bag.banner().style.borderColor).toBe('#EE4238');
  });
});

/** Every Gen 1/2 species that evolves at a level (friendship and stone ones are separate). */
const LEVEL_EVOLUTIONS = Dex.forGen(2)
  .species.all()
  .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme && s.prevo && s.evoLevel && !s.evoType)
  .map((s) => [Dex.species.get(s.prevo).id, s.id, s.evoLevel!] as const);

async function candy(key: string, target: PokemonInstance) {
  const bag = openBag(key, target);
  bag.button()!.click();
  await vi.waitFor(() => expect(bag.onChange).toHaveBeenCalledTimes(2));
  return bag;
}

describe('Bag: Rare Candy used from the real screen', () => {
  afterEach(() => vi.restoreAllMocks());

  const skipScene = () =>
    vi.spyOn(EvolutionSceneUI.prototype, 'play').mockImplementation(
      async (_p, targetSpecies) => ({ evolved: true, targetSpecies }) as any
    );

  it.each(stacks(/candy/).filter((i) => i.startsWith('rare')))('%s gives one level and its stats', async (key) => {
    const target = PokemonFactory.create('cyndaquil', 8);
    const hp = target.stats.hp;
    target.currentHp = hp - 5;
    const bag = await candy(key, target);
    expect(target.level).toBe(9);
    expect(target.exp).toBe(9 ** 3);
    expect(target.stats.hp).toBeGreaterThan(hp);
    expect(target.currentHp).toBe(target.stats.hp - 5);
    expect(bag.left()).toBe(1);
  });

  it('finds the level evolutions in the dex', () => {
    expect(LEVEL_EVOLUTIONS.length).toBeGreaterThan(70);
  });

  it.each(LEVEL_EVOLUTIONS)('%s evolves into %s at Lv. %i', async (from, to, level) => {
    const scene = skipScene();
    const target = PokemonFactory.create(from, level - 1, ['tackle']);
    // Tyrogue's branch depends on its stats after the level up.
    if (from === 'tyrogue') {
      target.baseStats.attack = to === 'hitmonlee' ? 200 : to === 'hitmonchan' ? 10 : 35;
      target.baseStats.defense = to === 'hitmonlee' ? 10 : to === 'hitmonchan' ? 200 : 35;
    }
    await candy('rare_candy', target);
    expect(scene).toHaveBeenCalledTimes(1);
    expect(target.speciesId).toBe(to);
    expect(target.level).toBe(level);
  });

  const FRIENDSHIP = Dex.forGen(2)
    .species.all()
    .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme && s.prevo && s.evoType === 'levelFriendship')
    .map((s) => [Dex.species.get(s.prevo).id, s.id, /night/i.test(s.evoCondition ?? '') ? 'NIGHT' : 'DAY'] as const);

  it('finds the friendship evolutions in the dex', () => {
    expect(FRIENDSHIP.map(([, to]) => to)).toEqual(
      expect.arrayContaining(['crobat', 'blissey', 'pikachu', 'clefairy', 'jigglypuff', 'togetic', 'espeon', 'umbreon'])
    );
  });

  it.each(FRIENDSHIP)('%s evolves into %s by friendship (%s) and is recorded in the Pokédex', async (from, to, time) => {
    skipScene();
    const target = PokemonFactory.create(from, 20, ['tackle']);
    target.friendship = 220;
    const bag = openBag('rare_candy', target);
    const onEvolved = vi.fn();
    bag.ui.fieldHooks = { getTimeOfDay: () => time, onEvolved };
    bag.ui.open('ITEMS');
    bag.button()!.click();
    await vi.waitFor(() => expect(bag.onChange).toHaveBeenCalledTimes(2));
    expect(target.speciesId).toBe(to);
    expect(onEvolved).toHaveBeenCalledWith(to);
  });

  it('does not evolve by friendship below 220', async () => {
    const scene = skipScene();
    const target = PokemonFactory.create('golbat', 20, ['tackle']);
    target.friendship = 217;
    await candy('rare_candy', target);
    expect(target.level).toBe(21);
    expect(scene).not.toHaveBeenCalled();
  });

  it('evolves Golbat at 219 after a Rare Candy raises friendship to 221', async () => {
    const scene = skipScene();
    const target = PokemonFactory.create('golbat', 20, ['tackle']);
    target.friendship = 219;
    await candy('rare_candy', target);
    expect(target.level).toBe(21);
    expect(target.friendship).toBe(221);
    expect(scene).toHaveBeenCalledTimes(1);
    expect(target.speciesId).toBe('crobat');
  });

  it('teaches the new level move into a free slot', async () => {
    const [moveId] = await PokemonFactory.getLearnableMovesAtLevel('cyndaquil', 12);
    const target = PokemonFactory.create('cyndaquil', 11, ['tackle']);
    await candy('rare-candy', target);
    expect(target.moves.map((m) => m.moveId)).toEqual(['tackle', moveId]);
  });

  it('asks which move to forget when all four slots are full', async () => {
    const [moveId] = await PokemonFactory.getLearnableMovesAtLevel('cyndaquil', 12);
    const target = PokemonFactory.create('cyndaquil', 11, ['tackle', 'leer', 'growl', 'cut']);
    const bag = openBag('rare-candy', target);
    bag.button()!.click();
    const slots = () => mockDoc.querySelectorAll('.forget-slot-btn') as MockElement[];
    await vi.waitFor(() => expect(slots()).toHaveLength(4));
    slots()[2].click();
    await vi.waitFor(() => expect(bag.onChange).toHaveBeenCalledTimes(2));
    expect(target.moves.map((m) => m.moveId)).toEqual(['tackle', 'leer', moveId, 'cut']);
  });

  it.each([
    ['Lv. 100', () => PokemonFactory.create('cyndaquil', 100)],
    ['an Egg', () => Object.assign(PokemonFactory.create('cyndaquil', 5), { isEgg: true })],
  ])('is refused and kept for %s', (_name, make) => {
    const target = make();
    const level = target.level;
    const bag = openBag('rare_candy', target);
    bag.button()!.click();
    expect(target.level).toBe(level);
    expect(bag.left()).toBe(2);
    expect(bag.banner().style.borderColor).toBe('#EE4238');
  });
});
