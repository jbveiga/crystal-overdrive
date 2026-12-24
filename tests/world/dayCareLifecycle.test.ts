import { describe, it, expect, vi, afterEach } from 'vitest';
import { DayCareManager } from '../../src/world/DayCareManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const mon = (s: string, l = 10, gender?: 'M' | 'F') => {
  const p = PokemonFactory.create(s, l);
  return gender ? { ...p, gender } : p;
};
afterEach(() => vi.restoreAllMocks());

describe('Day-Care lifecycle', () => {
  it('holds two Pokemon, refuses a third and refuses Eggs', () => {
    const dc = new DayCareManager();
    expect(dc.deposit({ ...mon('togepi'), isEgg: true })).toBe(-1);
    expect(dc.getOccupiedCount()).toBe(0);
    expect(dc.deposit(mon('pikachu'))).toBe(0);
    expect(dc.deposit(mon('clefairy'))).toBe(1);
    expect(dc.deposit(mon('pidgey'))).toBe(-1);
    expect(dc.getOccupiedCount()).toBe(2);
    expect(dc.getSlot(0)!.pokemon.speciesId).toBe('pikachu');
    expect(dc.getSlot(1)!.pokemon.speciesId).toBe('clefairy');
  });

  it('withdraw empties just that slot, and the freed slot is reused', () => {
    const dc = new DayCareManager();
    dc.deposit(mon('pikachu'));
    dc.deposit(mon('clefairy'));
    expect(dc.withdraw(0)!.speciesId).toBe('pikachu');
    expect(dc.withdraw(0)).toBeNull();
    expect(dc.getSlot(1)!.pokemon.speciesId).toBe('clefairy');
    expect(dc.deposit(mon('pidgey'))).toBe(0);
    expect(dc.withdraw(1)!.speciesId).toBe('clefairy');
    expect(dc.withdraw(1)).toBeNull();
  });

  it('fee is 100 plus 100 per level gained, never less than 100', () => {
    const p = mon('pikachu', 10);
    expect(DayCareManager.calculateFee({ pokemon: p, depositLevel: 10, initialExp: 0, stepsWalked: 0 })).toBe(100);
    expect(DayCareManager.calculateFee({ pokemon: p, depositLevel: 7, initialExp: 0, stepsWalked: 0 })).toBe(400);
    expect(DayCareManager.calculateFee({ pokemon: p, depositLevel: 12, initialExp: 0, stepsWalked: 0 })).toBe(100);
  });

  it('walking gives 1 EXP per step, levels the Pokemon up with fresh stats, and stops at level 100', () => {
    const dc = new DayCareManager();
    const p = mon('pikachu', 5);
    const startExp = p.exp!;
    const need = p.nextLevelExp! - startExp;
    dc.deposit(p);
    for (let i = 0; i < need - 1; i++) dc.onStepTaken();
    expect(p.level).toBe(5);
    dc.onStepTaken();
    expect(p.level).toBe(6);
    expect(p.exp).toBe(startExp + need);
    expect(p.stats).toEqual(PokemonFactory.create('pikachu', 6).stats);
    expect(p.currentHp).toBeLessThanOrEqual(p.stats.hp);
    expect(dc.getSlot(0)!.stepsWalked).toBe(need);
    expect(DayCareManager.calculateFee(dc.getSlot(0)!)).toBe(200);

    const maxed = mon('pikachu', 100);
    const cap = new DayCareManager();
    cap.deposit(maxed);
    const expBefore = maxed.exp;
    for (let i = 0; i < 300; i++) cap.onStepTaken();
    expect(maxed.level).toBe(100);
    expect(maxed.exp).toBe(expBefore);
  });

  it('compatibility: needs two Pokemon; legendaries, babies, two Dittos and unrelated groups never breed', () => {
    const dc = new DayCareManager();
    expect(dc.getCompatibility()).toBeNull();
    dc.deposit(mon('pikachu'));
    expect(dc.getCompatibility()).toBeNull();
    const tier = (a: string, b: string) => DayCareManager.evaluateCompatibility(mon(a, 10, a === 'ditto' ? undefined : 'F'), mon(b, 10, b === 'ditto' ? undefined : 'M')).tier;
    expect(tier('mewtwo', 'pikachu')).toBe(0);
    expect(tier('pikachu', 'pichu')).toBe(0);
    expect(tier('ditto', 'ditto')).toBe(0);
    expect(tier('magikarp', 'pidgey')).toBe(0);
    expect(tier('pikachu', 'pikachu')).toBe(3);
    expect(tier('pikachu', 'clefairy')).toBeGreaterThan(0);
    expect(tier('ditto', 'magikarp')).toBeGreaterThan(0);
    expect(tier('magikarp', 'ditto')).toBeGreaterThan(0);
    const info = DayCareManager.evaluateCompatibility(mon('pikachu', 10, 'F'), mon('pikachu', 10, 'M'));
    expect(info.message).toContain('very well');
    expect(info.color).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('the egg is the base form of the first parent, or of the non-Ditto parent', () => {
    expect(DayCareManager.resolveEggSpecies('raichu', 'clefairy')).toBe('pichu');
    expect(DayCareManager.resolveEggSpecies('typhlosion', 'typhlosion')).toBe('cyndaquil');
    expect(DayCareManager.resolveEggSpecies('ditto', 'gyarados')).toBe('magikarp');
    expect(DayCareManager.resolveEggSpecies('gyarados', 'ditto')).toBe('magikarp');
    expect(DayCareManager.resolveEggSpecies('miltank', 'tauros')).toBe('miltank');
  });

  it('an egg is rolled only every 256 steps, only for a compatible pair, and only one at a time', () => {
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0);
    const dc = new DayCareManager();
    dc.deposit(mon('raichu', 100, 'F'));
    dc.deposit(mon('raichu', 100, 'M'));
    for (let i = 0; i < 255; i++) dc.onStepTaken();
    expect(dc.isEggReady()).toBe(false);
    dc.onStepTaken();
    expect(dc.isEggReady()).toBe(true);
    expect(dc.getEggSpeciesId()).toBe('pichu');

    // a waiting egg is not replaced
    dc.setEggReady(true, 'togepi');
    for (let i = 0; i < 256; i++) dc.onStepTaken();
    expect(dc.getEggSpeciesId()).toBe('togepi');

    // unlucky roll: no egg (same-species pair has a 70% chance)
    rnd.mockReturnValue(0.71);
    const unlucky = new DayCareManager();
    unlucky.deposit(mon('raichu', 100, 'F'));
    unlucky.deposit(mon('raichu', 100, 'M'));
    for (let i = 0; i < 256; i++) unlucky.onStepTaken();
    expect(unlucky.isEggReady()).toBe(false);

    // incompatible pair and a single Pokemon never produce an egg
    rnd.mockReturnValue(0);
    const never = new DayCareManager();
    never.deposit(mon('magikarp', 100));
    never.deposit(mon('pidgey', 100));
    const solo = new DayCareManager();
    solo.deposit(mon('raichu', 100));
    for (let i = 0; i < 512; i++) { never.onStepTaken(); solo.onStepTaken(); }
    expect(never.isEggReady()).toBe(false);
    expect(solo.isEggReady()).toBe(false);
  });

  it('collecting the egg hands over an Egg of that species once', () => {
    const dc = new DayCareManager();
    expect(dc.collectEgg()).toBeNull();
    dc.setEggReady(true, 'cyndaquil');
    const egg = dc.collectEgg()!;
    expect(egg.isEgg).toBe(true);
    expect(egg.speciesId).toBe('cyndaquil');
    expect(dc.isEggReady()).toBe(false);
    expect(dc.getEggSpeciesId()).toBeUndefined();
    expect(dc.collectEgg()).toBeNull();
    dc.setEggReady(true);
    expect(dc.collectEgg()!.speciesId).toBe('pichu');
  });

  it('state round-trips through a save, as an independent copy, and tolerates missing fields', () => {
    const dc = new DayCareManager();
    dc.deposit(mon('pikachu', 20));
    dc.deposit(mon('clefairy', 20));
    for (let i = 0; i < 10; i++) dc.onStepTaken();
    dc.setEggReady(true, 'pichu');
    const state = JSON.parse(JSON.stringify(dc.getState()));
    expect(state.stepCounter).toBe(10);

    const restored = new DayCareManager(state);
    expect(restored.getOccupiedCount()).toBe(2);
    expect(restored.getSlot(0)!.stepsWalked).toBe(10);
    expect(restored.isEggReady()).toBe(true);
    expect(restored.getEggSpeciesId()).toBe('pichu');

    // snapshot is detached from the live manager
    const snap = dc.getState();
    snap.slot1!.pokemon.level = 99;
    expect(dc.getSlot(0)!.pokemon.level).toBe(20);

    const empty = new DayCareManager({ slot1: null, slot2: null } as any);
    expect(empty.getOccupiedCount()).toBe(0);
    expect(empty.isEggReady()).toBe(false);
    expect(empty.getState().stepCounter).toBe(0);
    expect(() => new DayCareManager(null).loadState(undefined)).not.toThrow();
  });
});
