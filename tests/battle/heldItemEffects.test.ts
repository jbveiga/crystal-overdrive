import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { DamageCalculator } from '../../src/battle/DamageCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  HELD_ITEM_REGISTRY,
  getBrightPowderPenalty,
  getCriticalStageBonus,
  getHeldEffect,
  getMetalPowderMultiplier,
  getSpeciesAttackMultiplier,
  getTypeBoostMultiplier,
  normalizeHeldItemId,
} from '../../src/battle/state/HeldItemEffects';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import type { MoveData, PokemonInstance, PokemonType } from '../../src/types/game';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

interface ParsedItemAttribute {
  asmName: string;
  normalizedId: string;
  effect: string;
  param: number;
}

function parsePokecrystalItemAttributes(): ParsedItemAttribute[] {
  const src = fs.readFileSync(path.join(RAW_DIR, 'data__items__attributes.asm'), 'utf8');
  const lines = src.split(/\r?\n/);
  const items: ParsedItemAttribute[] = [];
  let pendingName: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const labelMatch = line.match(/^;\s*([A-Z0-9_]+)$/);
    if (labelMatch) {
      pendingName = labelMatch[1];
      continue;
    }
    const attrMatch = line.match(/^item_attribute\s+[^,]+,\s*(HELD_[A-Z0-9_]+),\s*(-?\d+)/);
    if (attrMatch && pendingName) {
      items.push({
        asmName: pendingName,
        normalizedId: normalizeHeldItemId(pendingName),
        effect: attrMatch[1],
        param: Number(attrMatch[2]),
      });
      pendingName = null;
    }
  }
  return items;
}

const ASM_TYPE_TO_TS: Record<string, PokemonType> = {
  NORMAL: 'Normal',
  FIGHTING: 'Fighting',
  FLYING: 'Flying',
  POISON: 'Poison',
  GROUND: 'Ground',
  ROCK: 'Rock',
  BUG: 'Bug',
  GHOST: 'Ghost',
  FIRE: 'Fire',
  WATER: 'Water',
  GRASS: 'Grass',
  ELECTRIC: 'Electric',
  PSYCHIC_TYPE: 'Psychic',
  ICE: 'Ice',
  DRAGON: 'Dragon',
  DARK: 'Dark',
  STEEL: 'Steel',
};

function parseTypeBoostItems(): Array<{ effect: string; type: PokemonType }> {
  const src = fs.readFileSync(path.join(RAW_DIR, 'data__types__type_boost_items.asm'), 'utf8');
  const out: Array<{ effect: string; type: PokemonType }> = [];
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/^\s*db\s+(HELD_[A-Z_]+),\s*([A-Z_]+)/);
    if (m) {
      out.push({ effect: m[1], type: ASM_TYPE_TO_TS[m[2]] });
    }
  }
  return out;
}

/** Held effects in data/items/attributes.asm that do not execute inside a battle turn. */
const NON_BATTLE_HELD_EFFECTS_WITH_REASON: Record<string, string> = {
  HELD_CLEANSE_TAG: 'Overworld wild encounter rate reduction when lead Pokémon holds it (not a battle-turn effect).',
};

function makeMon(
  speciesId: string,
  overrides: Partial<PokemonInstance> = {}
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, 50);
  mon.stats = { hp: 160, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 100 };
  mon.currentHp = 160;
  mon.status = 'NONE';
  mon.moves = [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }];
  Object.assign(mon, overrides);
  return mon;
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'tackle',
    name: 'Tackle',
    type: 'Normal',
    category: 'Physical',
    power: 50,
    accuracy: 100,
    pp: 35,
    maxPp: 35,
    priority: 0,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Held item effects (pokecrystal data/items/attributes.asm)', () => {
  it('dataset-wide: every item with a non-HELD_NONE effect is registered with matching effect and param', () => {
    const attrs = parsePokecrystalItemAttributes();
    const heldItems = attrs.filter((a) => a.effect !== 'HELD_NONE');
    expect(heldItems.length).toBeGreaterThanOrEqual(39);

    for (const item of heldItems) {
      const reg = HELD_ITEM_REGISTRY[item.normalizedId];
      expect(reg, `Missing HELD_ITEM_REGISTRY entry for ${item.asmName} (${item.normalizedId})`).toBeDefined();
      expect(reg.effect, `Effect mismatch for ${item.asmName}`).toBe(item.effect);
      expect(reg.param, `Param mismatch for ${item.asmName}`).toBe(item.param);

      const isExplicitlyNonBattle = item.effect in NON_BATTLE_HELD_EFFECTS_WITH_REASON;
      if (isExplicitlyNonBattle) {
        expect(NON_BATTLE_HELD_EFFECTS_WITH_REASON[item.effect].length).toBeGreaterThan(10);
      }
    }
  });

  it('dataset-wide: every HELD_*_BOOST type item boosts its matching type by 10% and Dragon Fang does not', () => {
    const attrs = parsePokecrystalItemAttributes();
    const typeBoosts = parseTypeBoostItems();
    expect(typeBoosts).toHaveLength(17);

    const attacker = makeMon('eevee', { types: ['Normal'] });
    const defender = makeMon('squirtle', { types: ['Water'] });

    for (const { effect, type } of typeBoosts) {
      const itemsForEffect = attrs.filter((a) => a.effect === effect);
      expect(itemsForEffect.length, `No item found for ${effect}`).toBeGreaterThanOrEqual(1);
      const move = makeMove({ id: 'testmove', name: 'Test Move', type, power: 100 });

      for (const item of itemsForEffect) {
        expect(getTypeBoostMultiplier(item.normalizedId, type)).toBe(1.1);
        const withItem = DamageCalculator.calculate(
          { ...attacker, heldItem: item.normalizedId },
          defender,
          move,
          { rng: () => 0.99, forceCritical: false }
        );
        const withoutItem = DamageCalculator.calculate(attacker, defender, move, {
          rng: () => 0.99,
          forceCritical: false,
        });
        expect(withItem.damage, `${item.asmName} should boost ${type} damage`).toBeGreaterThan(withoutItem.damage);
      }
    }

    // Canonical Crystal quirk: Dragon Fang has HELD_NONE, Dragon Scale boosts Dragon
    expect(getHeldEffect('dragon-fang')).toBeNull();
    expect(getTypeBoostMultiplier('dragon-fang', 'Dragon')).toBe(1.0);
    expect(getTypeBoostMultiplier('dragon-scale', 'Dragon')).toBe(1.1);
  });

  it('Leftovers recovers 1/16 max HP at end of turn without being consumed', () => {
    const player = makeMon('snorlax', { heldItem: 'leftovers', currentHp: 100 });
    const enemy = makeMon('rattata', { moves: [{ moveId: 'splash', currentPp: 40, maxPp: 40 }] });
    const bsm = new BattleStateMachine(player, enemy);
    player.moves = [{ moveId: 'splash', currentPp: 40, maxPp: 40 }];

    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(player.currentHp).toBe(110);
    expect(player.heldItem).toBe('leftovers');
    expect(result.events.some((e) => e.type === 'HEAL' && e.targetId === player.uid && e.healedAmount === 10)).toBe(true);
    expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes('LEFTOVERS'))).toBe(true);
  });

  it('MysteryBerry restores 5 PP (1 PP for Sketch) to a 0-PP move and is consumed', () => {
    const player = makeMon('pikachu', {
      heldItem: 'mysteryberry',
      moves: [
        { moveId: 'splash', currentPp: 40, maxPp: 40 },
        { moveId: 'tackle', currentPp: 0, maxPp: 35 },
      ],
    });
    const enemy = makeMon('rattata', { moves: [{ moveId: 'splash', currentPp: 40, maxPp: 40 }] });
    const bsm = new BattleStateMachine(player, enemy);
    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'splash' });

    expect(player.moves[1].currentPp).toBe(5);
    expect(player.heldItem).toBeUndefined();
    expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes('MYSTERYBERRY'))).toBe(true);

    // Sketch restores only 1 PP
    const smeargle = makeMon('smeargle', {
      heldItem: 'mysteryberry',
      moves: [
        { moveId: 'splash', currentPp: 40, maxPp: 40 },
        { moveId: 'sketch', currentPp: 0, maxPp: 1 },
      ],
    });
    const bsm2 = new BattleStateMachine(smeargle, enemy);
    bsm2.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(smeargle.moves[1].currentPp).toBe(1);
    expect(smeargle.heldItem).toBeUndefined();
  });

  it('Quick Claw lets a slower Pokémon move first when roll < 60/256', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.05); // floor(0.05 * 256) = 12 < 60
    const slow = makeMon('snorlax', {
      heldItem: 'quick-claw',
      stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 30 },
      moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    });
    const fast = makeMon('jolteon', {
      stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 150 },
      moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    });
    const bsm = new BattleStateMachine(slow, fast);
    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });

    const firstAttack = result.events.find((e) => e.type === 'ATTACK');
    expect(firstAttack && firstAttack.type === 'ATTACK' ? firstAttack.attackerId : null).toBe(slow.uid);
    expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes('QUICK CLAW'))).toBe(true);
  });

  it('BrightPowder reduces incoming move accuracy by 20/256', () => {
    const defender = makeMon('umbreon', { heldItem: 'brightpowder' });
    expect(getBrightPowderPenalty(defender)).toBeCloseTo(20 / 256, 6);

    // Move with 100% accuracy becomes ~92.2%; rng=0.95 misses BrightPowder but hits without it
    vi.spyOn(Math, 'random').mockReturnValue(0.95);
    const attacker = makeMon('pikachu', { moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }] });
    const bsm = new BattleStateMachine(attacker, defender);
    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(result.events.some((e) => e.type === 'MISS' && e.attackerId === attacker.uid)).toBe(true);
  });

  it('Focus Band prevents a KO hit at 1 HP when roll < 30/256', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.05); // floor(0.05 * 256) = 12 < 30
    const defender = makeMon('machamp', { heldItem: 'focus-band', currentHp: 10 });
    const attacker = makeMon('rattata', {
      stats: { hp: 200, attack: 200, defense: 100, spAttack: 100, spDefense: 100, speed: 200 },
      moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    });
    const bsm = new BattleStateMachine(attacker, defender);
    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });

    expect(defender.currentHp).toBe(1);
    expect(result.isBattleOver).toBe(false);
    expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes('FOCUS BAND'))).toBe(true);
  });

  it("King's Rock flinches a slower defender when roll < 30/256", () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.05); // floor(0.05 * 256) = 12 < 30
    const fast = makeMon('starmie', {
      heldItem: 'kings-rock',
      stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 150 },
      moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    });
    const slow = makeMon('snorlax', {
      stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 30 },
      moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    });
    const bsm = new BattleStateMachine(fast, slow);
    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes('flinched'))).toBe(true);
  });

  it('Scope Lens, Lucky Punch (Chansey), and Stick (Farfetchd) grant expected crit stage bonuses', () => {
    expect(getCriticalStageBonus(makeMon('pikachu', { heldItem: 'scope-lens' }))).toBe(1);
    expect(getCriticalStageBonus(makeMon('chansey', { heldItem: 'lucky-punch' }))).toBe(2);
    expect(getCriticalStageBonus(makeMon('pikachu', { heldItem: 'lucky-punch' }))).toBe(0);
    expect(getCriticalStageBonus(makeMon('farfetchd', { heldItem: 'stick' }))).toBe(2);
    expect(getCriticalStageBonus(makeMon('pikachu', { heldItem: 'stick' }))).toBe(0);

    // Scope Lens raises crit chance from 0.0625 to 1/8 (0.125): rng=0.10 crits with Scope Lens, not without
    const move = makeMove();
    const def = makeMon('eevee');
    const withLens = DamageCalculator.calculate(makeMon('eevee', { heldItem: 'scope-lens' }), def, move, {
      rng: () => 0.1,
    });
    const withoutLens = DamageCalculator.calculate(makeMon('eevee'), def, move, { rng: () => 0.1 });
    expect(withLens.isCritical).toBe(true);
    expect(withoutLens.isCritical).toBe(false);
  });

  it('Metal Powder boosts Ditto defenses 1.5x; Thick Club and Light Ball double species attack stats', () => {
    expect(getMetalPowderMultiplier(makeMon('ditto', { heldItem: 'metal-powder' }))).toBe(1.5);
    expect(getMetalPowderMultiplier(makeMon('pikachu', { heldItem: 'metal-powder' }))).toBe(1.0);
    expect(getSpeciesAttackMultiplier(makeMon('cubone', { heldItem: 'thick-club' }), 'Physical')).toBe(2.0);
    expect(getSpeciesAttackMultiplier(makeMon('marowak', { heldItem: 'thick-club' }), 'Physical')).toBe(2.0);
    expect(getSpeciesAttackMultiplier(makeMon('cubone', { heldItem: 'thick-club' }), 'Special')).toBe(1.0);
    expect(getSpeciesAttackMultiplier(makeMon('pikachu', { heldItem: 'light-ball' }), 'Special')).toBe(2.0);
    expect(getSpeciesAttackMultiplier(makeMon('pikachu', { heldItem: 'light-ball' }), 'Physical')).toBe(1.0);
  });

  it('Bitter Berry and MiracleBerry cure confusion at end of turn and are consumed', () => {
    for (const item of ['bitter-berry', 'miracleberry']) {
      const player = makeMon('eevee', {
        heldItem: item,
        moves: [{ moveId: 'splash', currentPp: 40, maxPp: 40 }],
      });
      const enemy = makeMon('rattata', { moves: [{ moveId: 'splash', currentPp: 40, maxPp: 40 }] });
      const bsm = new BattleStateMachine(player, enemy);
      getVolatile(bsm.volatiles, player.uid).confusionTurns = 3;

      const result = bsm.executeRound({ type: 'FIGHT', moveId: 'splash' });
      expect(getVolatile(bsm.volatiles, player.uid).confusionTurns).toBe(0);
      expect(player.heldItem).toBeUndefined();
      expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes('confusion'))).toBe(true);
    }
  });

  it('Berry Juice heals 20 HP when at or below half max HP and is consumed', () => {
    const player = makeMon('shuckle', {
      heldItem: 'berry-juice',
      currentHp: 70,
      moves: [{ moveId: 'splash', currentPp: 40, maxPp: 40 }],
    });
    const enemy = makeMon('rattata', { moves: [{ moveId: 'splash', currentPp: 40, maxPp: 40 }] });
    const bsm = new BattleStateMachine(player, enemy);
    bsm.executeRound({ type: 'FIGHT', moveId: 'splash' });

    expect(player.currentHp).toBe(90);
    expect(player.heldItem).toBeUndefined();
  });

  it('Smoke Ball guarantees wild escape and Amulet Coin activates trainer prize doubling', () => {
    const slow = makeMon('snorlax', {
      heldItem: 'smoke-ball',
      stats: { hp: 160, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 10 },
    });
    const fast = makeMon('jolteon', {
      stats: { hp: 160, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 200 },
    });
    const bsmEscape = new BattleStateMachine(slow, fast);
    expect(bsmEscape.calculateEscapeSuccess(() => 0.999)).toBe(true);

    const coinHolder = makeMon('meowth', { heldItem: 'amulet-coin' });
    const bsmCoin = new BattleStateMachine(coinHolder, fast);
    expect(bsmCoin.amuletCoinActive).toBe(true);
  });
});
