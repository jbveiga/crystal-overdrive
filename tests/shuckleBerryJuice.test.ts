import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import { convertBerriesToBerryJuice, REACHED_GOLDENROD_FLAG } from '../src/core/pokerus';
import { giveHeldItem, takeHeldItem } from '../src/core/heldItems';
import { BattleSessionController } from '../src/battle/BattleSessionController';
import { BattleHUD } from '../src/ui/BattleHUD';
import { formatBagItemName } from '../src/ui/bag/BagItemCatalogs';
import { GameClock } from '../src/core/GameClock';
import { getMidToLateJohtoQuestInteractions } from '../src/world/interactions/MidToLateJohtoQuestInteractions';
import type { PokemonInstance } from '../src/types/pokemon';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from './helpers/MockDomEnv';

const ALL_BERRIES = [
  'berry',
  'gold-berry',
  'goldberry',
  'psncureberry',
  'przcureberry',
  'burnt-berry',
  'ice-berry',
  'bitter-berry',
  'mint-berry',
  'mysteryberry',
  'miracleberry',
  'oran-berry',
  'pecha-berry',
  'berry-juice',
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

const makeShuckle = (heldItem?: string): PokemonInstance => {
  const p = PokemonFactory.create('shuckle', 20, ['constrict', 'bide', 'encore', 'safeguard']);
  p.heldItem = heldItem;
  return p;
};

describe('ConvertBerriesToBerryJuice (scripts/pokecrystal_raw/engine__events__pokerus__pokerus.asm)', () => {
  it('matches the original pokecrystal ASM routine constants and call order', () => {
    const asm = readFileSync(
      resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__events__pokerus__pokerus.asm'),
      'utf8'
    );
    expect(asm).toContain('call ConvertBerriesToBerryJuice');
    expect(asm).toContain('bit STATUSFLAGS2_REACHED_GOLDENROD_F, [hl]');
    expect(asm).toContain('cp 1 out_of 16');
    expect(asm).toContain('cp SHUCKLE');
    expect(asm).toContain('cp BERRY');
    expect(asm).toContain('ld a, BERRY_JUICE');
    expect(asm).toContain('jr z, .convertToJuice');
  });

  it('converts on exactly bytes 0..15 (16/256 = 6.25%) and never on 16..255', () => {
    let convertedCount = 0;
    for (let roll = 0; roll < 256; roll++) {
      const party = [makeShuckle('berry')];
      const converted = convertBerriesToBerryJuice(party, true, () => roll);
      if (roll < 16) {
        expect(converted, `roll ${roll}`).toBe(true);
        expect(party[0].heldItem, `roll ${roll}`).toBe('berry-juice');
        convertedCount++;
      } else {
        expect(converted, `roll ${roll}`).toBe(false);
        expect(party[0].heldItem, `roll ${roll}`).toBe('berry');
      }
    }
    expect(convertedCount).toBe(16);
  });

  it.each(ALL_BERRIES)('held item "%s" conversion matches original (only "berry" converts)', (itemId) => {
    const party = [makeShuckle(itemId)];
    const converted = convertBerriesToBerryJuice(party, true, () => 0);
    if (itemId === 'berry') {
      expect(converted).toBe(true);
      expect(party[0].heldItem).toBe('berry-juice');
    } else {
      expect(converted).toBe(false);
      expect(party[0].heldItem).toBe(itemId);
    }
  });

  it('requires REACHED_GOLDENROD, skips non-Shuckle and Eggs, and converts only the first matching Shuckle', () => {
    // Before Goldenrod: never converts, never consumes RNG
    const rngSpy = vi.fn(() => 0);
    const earlyParty = [makeShuckle('berry')];
    expect(convertBerriesToBerryJuice(earlyParty, false, rngSpy)).toBe(false);
    expect(earlyParty[0].heldItem).toBe('berry');
    expect(rngSpy).not.toHaveBeenCalled();

    // Non-Shuckle holding Berry: never converts
    const rattata = PokemonFactory.create('rattata', 5, ['tackle']);
    rattata.heldItem = 'berry';
    expect(convertBerriesToBerryJuice([rattata], true, rngSpy)).toBe(false);
    expect(rattata.heldItem).toBe('berry');
    expect(rngSpy).not.toHaveBeenCalled();

    // Egg Shuckle holding Berry: skipped
    const eggShuckle = makeShuckle('berry');
    eggShuckle.isEgg = true;
    expect(convertBerriesToBerryJuice([eggShuckle], true, rngSpy)).toBe(false);
    expect(eggShuckle.heldItem).toBe('berry');

    // Two Shuckles holding Berry: only the first converts on a single call
    const first = makeShuckle('berry');
    const second = makeShuckle('berry');
    expect(convertBerriesToBerryJuice([rattata, first, second], true, () => 5)).toBe(true);
    expect(first.heldItem).toBe('berry-juice');
    expect(second.heldItem).toBe('berry');

    // Calling again can convert the second one
    expect(convertBerriesToBerryJuice([rattata, first, second], true, () => 15)).toBe(true);
    expect(second.heldItem).toBe('berry-juice');
  });

  it('formats berry-juice as Berry Juice for the Party and Bag UI', () => {
    expect(formatBagItemName('berry-juice')).toBe('Berry Juice');
  });
});

describe('Shuckie gift -> Berry -> real battle win -> Berry Juice (player route)', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));

  function receiveShuckie(party: PokemonInstance[], storyFlags: Set<string>): PokemonInstance {
    const interactions = getMidToLateJohtoQuestInteractions();
    const shuckleEntry = interactions.find((i) => i.actions?.includes('MANIA_SHUCKLE_EVENT'));
    expect(shuckleEntry).toBeDefined();
    shuckleEntry!.handler(
      { id: 'cianwood_kirk', speaker: 'KIRK' } as any,
      { id: 'manias_house' } as any,
      {
        storyFlags,
        playerParty: party,
        playerName: 'GOLD',
        openDialogue: (_pages: string[], _speaker: string, cb?: () => void) => cb?.(),
        saveCurrentGame: vi.fn(),
        showToast: vi.fn(),
      } as any
    );
    expect(party).toHaveLength(1);
    expect(party[0].speciesId).toBe('shuckle');
    expect(party[0].heldItem).toBe('berry');
    return party[0];
  }

  async function fight(
    party: PokemonInstance[],
    action: 'win' | 'catch' | 'run' | 'lose',
    options: { isTrainer?: boolean; flags?: string[]; rollByte?: number }
  ): Promise<{ messages: string[] }> {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    const battleHUD = new BattleHUD('battle-hud-container');
    const messages: string[] = [];
    vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (msg: string) => {
      messages.push(msg);
    });
    const rollValue = (options.rollByte ?? 0) / 256;
    vi.spyOn(Math, 'random').mockImplementation(() =>
      new Error().stack!.includes('randomByte') ? rollValue : 0.1
    );
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const done = vi.fn();
    const ctx = {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set(),
      caughtSpecies: new Set(),
      playerParty: party,
      playerBox: [],
      battleHUD,
      battleRenderer: {
        animateThrowBall: anim,
        animateShake: anim,
        animateBallThrow: anim,
        animateCatch: anim,
        setSpeedMultiplier: noop,
        startBattle: anim,
        animateAttack: anim,
        animateDamage: anim,
        animateFaint: anim,
        animateStatChange: anim,
        endBattle: noop,
      },
      inventory: { money: 0, items: {}, balls: { 'master-ball': 1 }, badges: [], berries: {} },
      gameClock: new GameClock(),
      respawnAtLastPokecenter: anim,
      gameOptions: { expShare: 'ALL' },
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
      storyFlags: new Set(options.flags ?? []),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: false })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
    const foe =
      action === 'lose'
        ? PokemonFactory.create('mewtwo', 70, ['psychic'])
        : PokemonFactory.create('magikarp', 2, ['splash']);
    if (action !== 'lose') foe.currentHp = 1;

    await BattleSessionController.runBattleSession(ctx as any, foe, {
      onBattleEnd: done,
      isTrainer: options.isTrainer,
    });
    const root = (battleHUD as any).rootElement;
    const find = (el: any, match: (c: any) => boolean): any =>
      match(el) ? el : el.children.map((c: any) => find(c, match)).find(Boolean);
    if (action === 'run') root.querySelector('#btn-run').click();
    else if (action === 'catch') {
      root.querySelector('#btn-bag').click();
      const bag = (battleHUD as any).bagMenu;
      find(bag, (c) => c.className === 'battle-bag-tab-balls').click();
      find(bag, (c) => c.getAttribute('data-ball-id') === 'master-ball').click();
    } else {
      root.querySelector('#btn-fight').click();
      root.querySelector('#move-btn-0').click();
    }
    for (let i = 0; i < 80 && !done.mock.calls.length; i++) await tick();
    expect(done).toHaveBeenCalled();
    return { messages };
  }

  it('converts Shuckie’s held Berry silently on a win after Goldenrod (and even with active Pokérus)', async () => {
    const party: PokemonInstance[] = [];
    const shuckie = receiveShuckie(party, new Set());
    shuckie.pokerus = 0x21; // active Pokérus must NOT block Berry Juice conversion

    const { messages } = await fight(party, 'win', { flags: [REACHED_GOLDENROD_FLAG], rollByte: 0 });
    expect(shuckie.heldItem).toBe('berry-juice');
    expect(messages.some((m) => /berry juice/i.test(m))).toBe(false);

    // Take the Berry Juice, give a new Berry from the bag, win again -> converts again
    const inv = { items: {}, berries: { berry: 1 }, balls: {}, keyItems: [] as string[] };
    expect(takeHeldItem(shuckie, inv).status).toBe('taken');
    expect(inv.items).toMatchObject({ 'berry-juice': 1 });
    expect(giveHeldItem(shuckie, 'berry', 'berries', inv).status).toBe('given');
    expect(shuckie.heldItem).toBe('berry');

    await fight(party, 'win', { isTrainer: true, flags: [REACHED_GOLDENROD_FLAG], rollByte: 15 });
    expect(shuckie.heldItem).toBe('berry-juice');
  });

  it('converts on a wild catch after Goldenrod when roll < 16', async () => {
    const party: PokemonInstance[] = [];
    const shuckie = receiveShuckie(party, new Set());
    await fight(party, 'catch', { flags: [REACHED_GOLDENROD_FLAG], rollByte: 7 });
    expect(shuckie.heldItem).toBe('berry-juice');
  });

  it('does NOT convert before Goldenrod, on roll >= 16, on run, or on blackout', async () => {
    // Before Goldenrod
    const p1: PokemonInstance[] = [];
    const s1 = receiveShuckie(p1, new Set());
    await fight(p1, 'win', { flags: [], rollByte: 0 });
    expect(s1.heldItem).toBe('berry');

    // Roll >= 16 (threshold edge: 16 fails)
    const p2: PokemonInstance[] = [];
    const s2 = receiveShuckie(p2, new Set());
    await fight(p2, 'win', { flags: [REACHED_GOLDENROD_FLAG], rollByte: 16 });
    expect(s2.heldItem).toBe('berry');

    // Run
    const p3: PokemonInstance[] = [];
    const s3 = receiveShuckie(p3, new Set());
    await fight(p3, 'run', { flags: [REACHED_GOLDENROD_FLAG], rollByte: 0 });
    expect(s3.heldItem).toBe('berry');

    // Blackout / loss
    const p4: PokemonInstance[] = [];
    const s4 = receiveShuckie(p4, new Set());
    await fight(p4, 'lose', { flags: [REACHED_GOLDENROD_FLAG], rollByte: 0 });
    expect(s4.heldItem).toBe('berry');
  });
});
