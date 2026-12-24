import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../src/world/interactions';
import { calcMagikarpLength } from '../src/world/interactions/MahoganyTownAndLakeInteractions';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import type { NpcInteractionContext } from '../src/types/worldContext';

function makeContext(overrides: Partial<NpcInteractionContext> = {}): NpcInteractionContext {
  return {
    playerName: 'GOLD',
    player: { direction: 'UP' } as any,
    getOppositeDirection: () => 'DOWN' as any,
    playerParty: [],
    storyFlags: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    inventory: {
      money: 3000,
      items: {},
      pokeballs: {},
      keyItems: {},
      tms: {},
      badges: [],
    },
    npcsByMap: {},
    mapManager: { getCurrentMap: () => null } as any,
    openDialogue: vi.fn(),
    openChoiceDialogue: vi.fn(),
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    triggerBattle: vi.fn(),
    ...overrides,
  } as NpcInteractionContext;
}

describe('Daisy Grooming, Forest Trade & Magikarp Measuring', () => {
  const router = createDefaultNpcInteractionRouter();

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Forest in-game trade (power_plant_forest)', () => {
    const forestNpc = { id: 'power_plant_forest', x: 5, y: 5, speaker: 'FOREST', dialogue: [] } as any;

    it('declines cleanly when player chooses NO', () => {
      const ctx = makeContext({
        openChoiceDialogue: vi.fn((_pages, _speaker, cb) => cb('NO')),
      });
      const handled = router.dispatch(forestNpc, { id: 'power_plant' } as any, ctx);
      expect(handled).toBe(true);
      expect(ctx.storyFlags.has('traded_magneton_maggie')).toBe(false);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        ["FOREST: Oh, you don't want to trade? That's okay."],
        'FOREST'
      );
    });

    it('reports missing DUGTRIO when player accepts without one', () => {
      const ctx = makeContext({
        playerParty: [PokemonFactory.create('pikachu', 20)],
        openChoiceDialogue: vi.fn((_pages, _speaker, cb) => cb('YES')),
      });
      router.dispatch(forestNpc, { id: 'power_plant' } as any, ctx);
      expect(ctx.storyFlags.has('traded_magneton_maggie')).toBe(false);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        ["FOREST: Oh, you don't have a DUGTRIO? Too bad!"],
        'FOREST'
      );
    });

    it('trades DUGTRIO for MAGNETON (MAGGIE) holding metal-coat with OT FOREST', () => {
      const dugtrio = PokemonFactory.create('dugtrio', 34);
      const ctx = makeContext({
        playerParty: [dugtrio],
        openChoiceDialogue: vi.fn((_pages, _speaker, cb) => cb('YES')),
      });
      router.dispatch(forestNpc, { id: 'power_plant' } as any, ctx);

      expect(ctx.storyFlags.has('traded_magneton_maggie')).toBe(true);
      expect(ctx.storyFlags.has('EVENT_TRADED_FOREST_MAGNETON')).toBe(true);
      const received = ctx.playerParty[0];
      expect(received.speciesId).toBe('magneton');
      expect(received.nickname).toBe('MAGGIE');
      expect(received.heldItem).toBe('metal-coat');
      expect(received.originalTrainer).toBe('FOREST');
      expect(received.level).toBe(34);
    });

    it('shows after-trade dialogue once already completed', () => {
      const ctx = makeContext({
        storyFlags: new Set(['traded_magneton_maggie']),
      });
      router.dispatch(forestNpc, { id: 'power_plant' } as any, ctx);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        ['FOREST: How is my MAGNETON doing? MAGGIE loves the POWER PLANT!'],
        'FOREST'
      );
    });
  });

  describe('Daisy grooming (blues_house_daisy_2_3)', () => {
    const daisyNpc = { id: 'blues_house_daisy_2_3', x: 2, y: 3, speaker: 'DAISY', dialogue: [] } as any;

    it('shows greeting outside 15:00-15:59', () => {
      vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));
      // Force local hour != 15 regardless of machine TZ by picking 12:00 local
      const localNoon = new Date(2026, 11, 24, 12, 0, 0);
      vi.setSystemTime(localNoon);

      const ctx = makeContext({
        playerParty: [PokemonFactory.create('eevee', 20)],
      });
      router.dispatch(daisyNpc, { id: 'blues_house' } as any, ctx);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        [
          'DAISY: Hi! My kid brother is the GYM LEADER in VIRIDIAN CITY.',
          'But he goes out of town so often, it causes problems for the trainers.',
        ],
        'DAISY'
      );
    });

    it('grooms lead Pokemon at 15:00, increases friendship, and blocks repeat same day', () => {
      const localThreePm = new Date(2026, 11, 24, 15, 30, 0);
      vi.setSystemTime(localThreePm);

      const eevee = PokemonFactory.create('eevee', 20);
      eevee.friendship = 70;
      const ctx = makeContext({
        playerParty: [eevee],
        openChoiceDialogue: vi.fn((_pages, _speaker, cb) => cb('YES')),
      });

      router.dispatch(daisyNpc, { id: 'blues_house' } as any, ctx);
      expect(eevee.friendship).toBeGreaterThan(70);

      // Second visit same day
      router.dispatch(daisyNpc, { id: 'blues_house' } as any, ctx);
      expect(ctx.openDialogue).toHaveBeenLastCalledWith(
        ['DAISY: I always have tea around this time. Come join me.'],
        'DAISY'
      );
    });

    it('refuses to groom an Egg at 15:00', () => {
      const localThreePm = new Date(2026, 11, 24, 15, 10, 0);
      vi.setSystemTime(localThreePm);

      const egg = PokemonFactory.create('togepi', 1) as any;
      egg.isEgg = true;
      const ctx = makeContext({
        playerParty: [egg],
        openChoiceDialogue: vi.fn((_pages, _speaker, cb) => cb('YES')),
      });
      router.dispatch(daisyNpc, { id: 'blues_house' } as any, ctx);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        ["DAISY: Oh, sorry. I honestly can't groom an EGG."],
        'DAISY'
      );
    });

    it('respects NO choice at 15:00', () => {
      const localThreePm = new Date(2026, 11, 24, 15, 15, 0);
      vi.setSystemTime(localThreePm);

      const ctx = makeContext({
        playerParty: [PokemonFactory.create('eevee', 20)],
        openChoiceDialogue: vi.fn((_pages, _speaker, cb) => cb('NO')),
      });
      router.dispatch(daisyNpc, { id: 'blues_house' } as any, ctx);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        ["DAISY: You don't want to have one groomed? OK, we'll just have tea."],
        'DAISY'
      );
    });
  });

  describe('Magikarp measuring (lake_of_rage_magikarp_house_fishing_guru_0)', () => {
    const guruNpc = {
      id: 'lake_of_rage_magikarp_house_fishing_guru_0',
      x: 2,
      y: 3,
      speaker: 'FISHING GURU',
      dialogue: [],
    } as any;

    it('shows history before hideout cleared when player has no Magikarp', () => {
      const ctx = makeContext();
      router.dispatch(guruNpc, { id: 'lake_of_rage_magikarp_house' } as any, ctx);
      expect(ctx.openDialogue).toHaveBeenCalledWith(
        expect.arrayContaining([
          'LAKE OF RAGE is actually a crater made by rampaging GYARADOS.',
        ]),
        '🎣 FISHING GURU'
      );
    });

    it('measures Magikarp, awards Elixir on new record, and rejects shorter/equal ones', () => {
      const karp = PokemonFactory.create('magikarp', 20);
      const { totalInches } = calcMagikarpLength(karp);
      const ctx = makeContext({
        playerParty: [karp],
      });

      // Beats initial record (0)
      router.dispatch(guruNpc, { id: 'lake_of_rage_magikarp_house' } as any, ctx);
      expect(ctx.inventory.items.elixir).toBe(1);
      expect(ctx.storyFlags.has(`magikarp_best_length:${totalInches}`)).toBe(true);

      // Same Magikarp does NOT beat record
      router.dispatch(guruNpc, { id: 'lake_of_rage_magikarp_house' } as any, ctx);
      expect(ctx.inventory.items.elixir).toBe(1);
      expect(ctx.openDialogue).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          "Wow! This one is outstanding! ...I wish I could say that, but I've seen a bigger one before.",
        ]),
        '🎣 FISHING GURU'
      );
    });
  });
});
