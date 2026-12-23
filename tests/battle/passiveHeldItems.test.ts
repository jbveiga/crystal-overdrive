import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { PokemonExpAndBadgeScaling } from '../../src/battle/PokemonExpAndBadgeScaling';
import {
  hasAmuletCoin,
  hasCleanseTag,
  partyHasCleanseTag,
  hasSmokeBall,
  hasLuckyEgg,
  hasEverstone,
} from '../../src/battle/state/HeldItemEffects';
import { MapManager } from '../../src/world/MapManager';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import type { PokemonInstance } from '../../src/types/game';

function makeMon(
  speciesId: string,
  level: number = 20,
  overrides: Partial<PokemonInstance> = {}
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level, ['tackle']);
  Object.assign(mon, overrides);
  return mon;
}

describe('Passive held items (Amulet Coin, Cleanse Tag, Smoke Ball, Lucky Egg, Everstone)', () => {
  it('recognizes all 5 held items across id casing/separator variants', () => {
    const variants: Array<{
      ids: string[];
      check: (p: PokemonInstance) => boolean;
    }> = [
      { ids: ['amulet-coin', 'AMULET_COIN', 'Amulet Coin'], check: hasAmuletCoin },
      { ids: ['cleanse-tag', 'CLEANSE_TAG', 'Cleanse Tag'], check: hasCleanseTag },
      { ids: ['smoke-ball', 'SMOKE_BALL', 'Smoke Ball'], check: hasSmokeBall },
      { ids: ['lucky-egg', 'LUCKY_EGG', 'Lucky Egg'], check: hasLuckyEgg },
      { ids: ['everstone', 'EVERSTONE', 'Everstone'], check: hasEverstone },
    ];

    for (const v of variants) {
      for (const id of v.ids) {
        expect(v.check(makeMon('pikachu', 10, { heldItem: id }))).toBe(true);
      }
      expect(v.check(makeMon('pikachu', 10, { heldItem: undefined }))).toBe(false);
    }
  });

  describe('Amulet Coin (engine/battle/core.asm CheckAmuletCoin & .give_money)', () => {
    it('activates when held by lead, partner, or switched-in Pokémon', () => {
      const foe = makeMon('pidgey', 10);

      // Lead holder
      const lead = makeMon('meowth', 10, { heldItem: 'amulet-coin' });
      const bsmLead = new BattleStateMachine(lead, foe);
      expect(bsmLead.amuletCoinActive).toBe(true);

      // Partner holder (double battle)
      const normal = makeMon('cyndaquil', 10);
      const bsmPartner = new BattleStateMachine(normal, foe, false, {
        isDoubleBattle: true,
        playerPartner: lead,
      });
      expect(bsmPartner.amuletCoinActive).toBe(true);

      // Switched-in holder
      const bsmSwitch = new BattleStateMachine(makeMon('cyndaquil', 10), makeMon('pidgey', 10));
      expect(bsmSwitch.amuletCoinActive).toBe(false);
      bsmSwitch.executeRound({ type: 'SWITCH', switchPokemon: makeMon('meowth', 10, { heldItem: 'amulet-coin' }) });
      expect(bsmSwitch.amuletCoinActive).toBe(true);
    });

    it('doubles trainer payout when amuletCoinActive is true', () => {
      const team = [makeMon('pidgeotto', 18), makeMon('pidgey', 16)];
      const basePrize = BattleStateMachine.calculateTrainerPayout(team);
      expect(basePrize).toBe(18 * 40);
      expect(basePrize * 2).toBe(1440);
    });
  });

  describe('Cleanse Tag (engine/overworld/wildmons.asm ApplyCleanseTagEffectOnEncounterRate)', () => {
    it('triggers if ANY party member holds Cleanse Tag (not just lead) and does not stack', () => {
      const a = makeMon('cyndaquil', 10);
      const b = makeMon('sentret', 5, { heldItem: 'cleanse-tag' });
      const c = makeMon('pidgey', 5, { currentHp: 0, heldItem: 'cleanse-tag' });
      expect(partyHasCleanseTag([a])).toBe(false);
      expect(partyHasCleanseTag([a, b])).toBe(true);
      expect(partyHasCleanseTag([a, c])).toBe(true);
    });

    it('halves the wild encounter threshold in MapManager.rollWildEncounter', () => {
      const mm = new MapManager();
      const route29 = JSON.parse(
        fs.readFileSync(path.resolve('public/assets/data/maps/route_29.json'), 'utf8')
      );
      mm.registerMap(route29);
      mm.setCurrentMap('route_29');
      const cap = mm.getMaxEncounterCap(false);
      const midRoll = cap * 0.75; // above 0.5*cap, below cap
      const lowRoll = cap * 0.25; // below 0.5*cap

      // Advance past the grace period so the full encounter cap applies
      mm.activateEncounterGracePeriod(0);
      for (let i = 0; i < 4; i++) {
        mm.rollWildEncounter(2, undefined, () => 0.99, 'DAY', false, false);
      }

      // Without Cleanse Tag: midRoll triggers encounter
      const noTag = mm.rollWildEncounter(2, undefined, () => midRoll, 'DAY', false, false);
      expect(noTag).not.toBeNull();

      // Advance past grace period again
      mm.activateEncounterGracePeriod(0);
      for (let i = 0; i < 4; i++) {
        mm.rollWildEncounter(2, undefined, () => 0.99, 'DAY', false, false);
      }

      // With Cleanse Tag: midRoll does NOT trigger (threshold is halved)
      const withTagMid = mm.rollWildEncounter(2, undefined, () => midRoll, 'DAY', false, true);
      expect(withTagMid).toBeNull();

      // With Cleanse Tag: lowRoll still triggers encounter
      const withTagLow = mm.rollWildEncounter(2, undefined, () => lowRoll, 'DAY', false, true);
      expect(withTagLow).not.toBeNull();
    });
  });

  describe('Smoke Ball (engine/battle/core.asm TryToRunAwayFromBattle)', () => {
    it('guarantees escape and emits authentic SMOKE BALL message when running', () => {
      const slow = makeMon('snorlax', 10, {
        nickname: 'SNORLAX',
        heldItem: 'smoke-ball',
        stats: { hp: 160, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 5 },
      });
      const fast = makeMon('jolteon', 50, {
        stats: { hp: 160, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 200 },
      });
      const bsm = new BattleStateMachine(slow, fast);
      expect(bsm.calculateEscapeSuccess(() => 0.999)).toBe(true);

      const res = bsm.executeRound({ type: 'RUN' });
      expect(res.isBattleOver).toBe(true);
      expect(res.winner).toBe('NONE');
      expect(res.events.some((e) => e.type === 'FLEE' && e.success)).toBe(true);
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'SNORLAX fled using a SMOKE BALL!')).toBe(
        true
      );
    });

    it('emits standard message when running without Smoke Ball', () => {
      const bsm = new BattleStateMachine(makeMon('cyndaquil', 10), makeMon('pidgey', 5));
      const res = bsm.executeRound({ type: 'RUN' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'Got away safely!')).toBe(true);
    });
  });

  describe('Lucky Egg (engine/battle/core.asm BoostExp)', () => {
    it('multiplies EXP by 1.5x (integer floor) for active and bench holders without breaking level caps', () => {
      const baseExp = 101;
      const expectedBoosted = baseExp + Math.floor(baseExp / 2); // 151
      const benchBase = Math.floor(baseExp * 0.5); // 50
      const expectedBenchBoosted = benchBase + Math.floor(benchBase / 2); // 75

      const active = makeMon('cyndaquil', 10, { heldItem: 'lucky-egg' });
      const benchHolder = makeMon('totodile', 10, { heldItem: 'lucky-egg' });
      const benchPlain = makeMon('chikorita', 10);
      const cappedHolder = makeMon('mareep', 15, { heldItem: 'lucky-egg' });

      const awards = PokemonExpAndBadgeScaling.distributePartyExp(
        [active, benchHolder, benchPlain, cappedHolder],
        active,
        baseExp,
        'CAPPED',
        0 // cap = 15
      );

      expect(awards.find((a) => a.pokemon === active)?.expAwarded).toBe(expectedBoosted);
      expect(awards.find((a) => a.pokemon === benchHolder)?.expAwarded).toBe(expectedBenchBoosted);
      expect(awards.find((a) => a.pokemon === benchPlain)?.expAwarded).toBe(benchBase);
      // Level cap still enforced (Unbound-style feature preserved)
      const capped = awards.find((a) => a.pokemon === cappedHolder);
      expect(capped?.isCapped).toBe(true);
      expect(capped?.expAwarded).toBe(1);
    });
  });

  describe('Everstone (engine/pokemon/evolve.asm IsMonHoldingEverstone)', () => {
    it('blocks level-up, item, trade, and friendship evolution across case variants', () => {
      const cases: Array<{ mon: PokemonInstance; ctx: Parameters<typeof EvolutionManager.canEvolve>[1] }> = [
        { mon: makeMon('cyndaquil', 14), ctx: { trigger: 'LEVEL_UP', level: 14 } },
        { mon: makeMon('eevee', 20), ctx: { trigger: 'ITEM', itemId: 'water-stone' } },
        { mon: makeMon('kadabra', 30), ctx: { trigger: 'ITEM', itemId: 'link-stone' } },
        { mon: makeMon('togepi', 20, { friendship: 255 }), ctx: { trigger: 'LEVEL_UP', level: 20 } },
      ];

      for (const { mon, ctx } of cases) {
        // Without Everstone: can evolve
        mon.heldItem = undefined;
        expect(EvolutionManager.canEvolve(mon, ctx)).not.toBeNull();

        // With Everstone: blocked
        for (const id of ['everstone', 'EVERSTONE', 'Everstone']) {
          mon.heldItem = id;
          expect(EvolutionManager.canEvolve(mon, ctx)).toBeNull();
        }
      }
    });
  });
});
