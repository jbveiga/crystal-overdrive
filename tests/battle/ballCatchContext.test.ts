import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { BagAndMartUI } from '../../src/ui/BagAndMartUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { MapManager } from '../../src/world/MapManager';
import { handleFishingRodUse } from '../../src/world/interactions/FishingInteractions';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { Direction, PokeballId, PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const MAPS_DIR = path.resolve(process.cwd(), 'public/assets/data/maps');
const MAP_IDS = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

/** Map name (lowercase, no underscores) -> environment, from data/maps/maps.asm. */
const ENVIRONMENTS = new Map<string, string>(
  [
    ...fs
      .readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__maps__maps.asm'), 'utf8')
      .matchAll(/^\tmap (\w+), \w+, (\w+),/gm),
  ].map((m) => [m[1].toLowerCase(), m[2]])
);

const ALL_BALLS: PokeballId[] = [
  'poke-ball', 'great-ball', 'ultra-ball', 'master-ball', 'quick-ball', 'dusk-ball', 'net-ball',
  'nest-ball', 'timer-ball', 'repeat-ball', 'fast-ball', 'dream-ball', 'lure-ball', 'level-ball',
  'heavy-ball', 'love-ball', 'friend-ball', 'moon-ball',
];

interface Situation {
  mapId?: string;
  hour?: number;
  party?: string[];
  box?: string[];
  caught?: string[];
  seen?: string[];
}

describe('Poké Ball bonuses read the real game state on a thrown ball', () => {
  let doc: MockDocument;
  let battleHUD: BattleHUD;
  let attempt: MockInstance<typeof CatchCalculator.attemptCatch>;
  const mapManager = new MapManager();
  const readMap = (id: string) => JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    // The battle HUD toggles classes on its HP bar, which the shared mock element lacks
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    attempt = vi.spyOn(CatchCalculator, 'attemptCatch');
  });

  afterEach(() => vi.restoreAllMocks());

  function makeContext(s: Situation = {}): BattleSessionContext {
    // MapManager evicts maps the player is not near, so load each one just before entering it
    const mapId = s.mapId ?? 'route_29';
    mapManager.registerMap(readMap(mapId));
    mapManager.setCurrentMap(mapId);
    const gameClock = new GameClock();
    gameClock.setSimulatedHour(s.hour ?? 12);
    const lead = PokemonFactory.create('snorlax', 100);
    const party = [lead, ...(s.party ?? []).map((id) => PokemonFactory.create(id, 20))];
    const box = (s.box ?? []).map((id) => PokemonFactory.create(id, 20));
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    return {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set(s.seen ?? []),
      caughtSpecies: new Set(s.caught ?? []),
      playerParty: party,
      playerBox: box,
      setPlayerBox: noop,
      healPlayerParty: noop,
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop, startBattle: anim, animateThrowBall: anim, animateShake: anim,
        animateAttack: anim, animateDamage: anim, animateFaint: anim, animateStatChange: anim,
        endBattle: noop,
      } as any,
      inventory: { money: 0, items: {}, balls: Object.fromEntries(ALL_BALLS.map((b) => [b, 9])), badges: [], berries: {} } as any,
      gameClock,
      gameOptions: {},
      eventBus: { emit: noop },
      mapManager,
      boxManager: { flatten: () => box, deposit: noop, getBox: noop } as any,
      storyFlags: new Set(),
      bugContestManager: { state: { isActive: false } } as any,
      roamingManager: { markCaught: noop, markDefeated: noop, getAllRoamers: () => [] } as any,
      missionManager: {} as any,
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: vi.fn(),
      respawnAtLastPokecenter: anim,
      promptBugContestSpecimenSwap: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: false })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
  }

  const findIn = (el: any, match: (c: any) => boolean): any => {
    for (const child of el.children) {
      const found = match(child) ? child : findIn(child, match);
      if (found) return found;
    }
    return undefined;
  };

  /** The player opens the bag with the real HUD button, picks the ball pocket and clicks a ball. */
  function throwBall(ballId: PokeballId) {
    const hud = battleHUD as any;
    attempt.mockClear();
    hud.rootElement.querySelector('#btn-bag').click();
    findIn(hud.bagMenu, (c) => c.className === 'battle-bag-tab-balls').click();
    findIn(hud.bagMenu, (c) => c.getAttribute('data-ball-id') === ballId).click();
    expect(attempt).toHaveBeenCalledTimes(1);
    return {
      ...(attempt.mock.results[0].value as ReturnType<typeof CatchCalculator.attemptCatch>),
      context: attempt.mock.calls[0][2],
    };
  }

  async function battle(
    species: string,
    ballId: PokeballId,
    s: Situation = {},
    ctx = makeContext(s),
    options: TriggerBattleOptions = {}
  ) {
    await BattleSessionController.runBattleSession(ctx, PokemonFactory.create(species, 30), options);
    return throwBall(ballId);
  }

  it('Dusk Ball: 3x at night or in a cave, 1x by day outside', async () => {
    const rows: Array<[string, number, number]> = [
      ['route_29', 3, 3], ['route_29', 4, 1], ['route_29', 12, 1], ['route_29', 17, 1],
      ['route_29', 18, 3], ['route_29', 23, 3], ['dark_cave_violet_entrance', 12, 3],
      ['dark_cave_violet_entrance', 23, 3],
    ];
    for (const [mapId, hour, mult] of rows) {
      const r = await battle('pidgey', 'dusk-ball', { mapId, hour });
      expect(r.ballMultiplier, `${mapId} at ${hour}h`).toBe(mult);
    }
  });

  it('Dusk Ball by day: every map follows the CAVE environment of maps.asm', async () => {
    const wrong: string[] = [];
    let caves = 0;
    for (const mapId of MAP_IDS) {
      const isCave = ENVIRONMENTS.get(mapId.replace(/_/g, '')) === 'CAVE';
      if (isCave) caves++;
      const r = await battle('pidgey', 'dusk-ball', { mapId });
      if (r.ballMultiplier !== (isCave ? 3 : 1)) wrong.push(`${mapId}: ${r.ballMultiplier}`);
    }
    expect(wrong).toEqual([]);
    expect(caves).toBeGreaterThan(30);
  });

  it('Repeat Ball: 3.5x only for a species registered as caught', async () => {
    const rows: Array<[string, Situation, number]> = [
      ['never met', {}, 1],
      ['only seen', { seen: ['pidgey'] }, 1],
      ['in the party', { party: ['pidgey'] }, 3.5],
      ['in the PC box', { box: ['pidgey'] }, 3.5],
      ['caught and since released', { caught: ['pidgey'] }, 3.5],
    ];
    for (const [label, s, mult] of rows) {
      const r = await battle('pidgey', 'repeat-ball', s);
      expect(r.ballMultiplier, label).toBe(mult);
    }
  });

  it('Repeat Ball: a species caught earlier counts in the next battle even after release', async () => {
    const ctx = makeContext();
    expect((await battle('pidgey', 'master-ball', {}, ctx)).caught).toBe(true);
    await vi.waitFor(() => expect(ctx.saveCurrentGame).toHaveBeenCalled());
    ctx.playerParty.splice(1);
    expect((await battle('pidgey', 'repeat-ball', {}, ctx)).ballMultiplier).toBe(3.5);
  });

  it('Repeat Ball: every Pokédex species is recognised once registered', async () => {
    const species = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
    const missed: string[] = [];
    for (const sp of species) {
      // The id a caught Pokémon registers is the one its instance carries
      const caught = [PokemonFactory.create(sp.name, 30).speciesId];
      const r = await battle(sp.id, 'repeat-ball', { caught });
      if (r.ballMultiplier !== 3.5) missed.push(sp.id);
    }
    expect(species.length).toBe(251);
    expect(missed).toEqual([]);
  });

  it('Lure Ball: 3x after a bite on each rod cast from the Bag, 1x otherwise', async () => {
    expect((await battle('magikarp', 'lure-ball')).ballMultiplier).toBe(1);

    const overworldHUD = new OverworldHUD('overworld-hud-container', {});
    overworldHUD.setTextSpeed('INSTANT');
    const bagUI = new BagAndMartUI(
      'modal-container',
      { money: 0, items: {}, balls: {}, keyItems: ['old_rod', 'good_rod', 'super_rod'], tms: [], badges: [], berries: {} } as any,
      [PokemonFactory.create('snorlax', 100)]
    );
    const map = {
      ...readMap('new_bark_town'),
      width: 3,
      height: 3,
      collisionGrid: [0, 3, 0, 0, 0, 0, 0, 0, 0],
    };

    for (const rod of ['old', 'good', 'super']) {
      let started: Promise<void> | undefined;
      bagUI.setOnUseFishingRod((r) =>
        handleFishingRodUse(
          r,
          {
            player: { x: 1, y: 1, direction: 'UP' as Direction },
            currentMap: map,
            getTimeOfDay: () => 'DAY',
            openDialogue: (pages, speaker, done) => overworldHUD.openDialogue(pages, speaker, done),
            triggerBattle: (mon: PokemonInstance, options?: TriggerBattleOptions) =>
              (started = BattleSessionController.runBattleSession(makeContext(), mon, options)),
          },
          { waitMs: 0, rng: () => 0 }
        )
      );
      bagUI.open('ITEMS');
      const buttons = (doc.getElementById('modal-container') as any).querySelectorAll('.use-fishing-rod-btn');
      Array.from<any>(buttons).find((b) => b.getAttribute('data-rod') === rod).click();
      doc.getElementById('dialogue-box')!.click();
      expect(started, `${rod} rod bite starts a battle`).toBeDefined();
      await started;
      expect(throwBall('lure-ball').ballMultiplier, `${rod} rod`).toBe(3);
    }
  });

  it('Heavy Ball: every Pokédex species is weighed, and the weight tier changes the capture value', async () => {
    const species = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
    expect(species.length).toBe(251);
    for (const sp of species) {
      const r = await battle(sp.id, 'heavy-ball');
      const expectedWeight = PokemonFactory.getWeightTenthsLb(sp.id);
      expect(expectedWeight, sp.id).toBeGreaterThan(0);
      expect(r.context.targetWeightTenthsLb, sp.id).toBe(expectedWeight);
    }

    const tiers: Array<[string, number]> = [
      ['pidgey', -20],
      ['venusaur', -20],
      ['meganium', -20],
      ['donphan', 0],
      ['tyranitar', 0],
      ['lapras', 20],
      ['golem', 20],
      ['snorlax', 40],
    ];
    for (const [id, mod] of tiers) {
      const rate = PokemonFactory.create(id, 30).catchRate;
      const r = await battle(id, 'heavy-ball');
      expect(r.captureValue, id).toBe(Math.floor(Math.max(1, Math.min(255, rate + mod)) / 3));
    }
  });

  it('no other ball changes between a plain battle and a fished, registered, night-cave one', async () => {
    const affected: PokeballId[] = ['dusk-ball', 'repeat-ball', 'lure-ball'];
    for (const ballId of ALL_BALLS) {
      const plain = await battle('tentacool', ballId);
      const loaded = await battle(
        'tentacool',
        ballId,
        { mapId: 'dark_cave_violet_entrance', hour: 23, caught: ['tentacool'] },
        undefined,
        { isFishing: true }
      );
      if (affected.includes(ballId)) {
        expect(plain.ballMultiplier, ballId).toBe(1);
        expect(loaded.ballMultiplier, ballId).toBeGreaterThan(1);
      } else {
        expect(loaded.ballMultiplier, ballId).toBe(plain.ballMultiplier);
      }
    }
  });
});
