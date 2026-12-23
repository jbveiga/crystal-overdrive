import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { MapManager } from '../../src/world/MapManager';
import { GameClock } from '../../src/core/GameClock';
import { genderFor } from '../../src/core/gender';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonGender, PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const SPECIES = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
const gendersOf = (id: string): PokemonGender[] => [
  ...new Set(Array.from({ length: 16 }, (_, dv) => genderFor(id, dv)!)),
];

function findIn(el: MockElement, pred: (c: MockElement) => boolean): MockElement | undefined {
  for (const child of el.children) {
    if (pred(child)) return child;
    const found = findIn(child, pred);
    if (found) return found;
  }
  return undefined;
}

describe('Love Ball through a real Battle Bag throw', () => {
  let doc: MockDocument;
  let battleHUD: BattleHUD;

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    (MockElement.prototype as unknown as { classList?: object }).classList ??= {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false,
    };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
  });

  afterEach(() => vi.restoreAllMocks());

  function makeContext(playerLead: PokemonInstance): BattleSessionContext {
    const mapManager = new MapManager();
    mapManager.registerMap({
      id: 'route_29',
      name: 'Route 29',
      width: 20,
      height: 10,
      tilesetId: 'johto',
      tiles: new Array(200).fill(0),
      collisionGrid: new Array(200).fill(0),
      warps: [],
      connections: [],
      bgEvents: [],
    });
    mapManager.setCurrentMap('route_29');
    const gameClock = new GameClock();
    gameClock.setSimulatedHour(12);
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    return {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set(),
      caughtSpecies: new Set(),
      playerParty: [playerLead],
      playerBox: [],
      setPlayerBox: noop,
      healPlayerParty: noop,
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop,
        startBattle: anim,
        animateThrowBall: anim,
        animateShake: anim,
        animateAttack: anim,
        animateDamage: anim,
        animateFaint: anim,
        animateStatChange: anim,
        endBattle: noop,
      } as never,
      inventory: {
        money: 0,
        items: {},
        balls: { 'love-ball': 5 },
        badges: [],
        berries: {},
      } as never,
      gameClock,
      gameOptions: {},
      eventBus: { emit: noop },
      mapManager,
      boxManager: { flatten: () => [], deposit: noop, getBox: noop } as never,
      storyFlags: new Set(),
      bugContestManager: { state: { isActive: false } } as never,
      roamingManager: { markCaught: noop, markDefeated: noop, getAllRoamers: () => [] } as never,
      missionManager: {} as never,
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: vi.fn(),
      respawnAtLastPokecenter: anim,
      promptBugContestSpecimenSwap: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: false })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
  }

  async function throwLoveBall(player: PokemonInstance, enemy: PokemonInstance): Promise<number> {
    const attempt = vi.spyOn(CatchCalculator, 'attemptCatch');
    const ctx = makeContext(player);
    await BattleSessionController.runBattleSession(ctx, enemy, { isTrainer: false });

    const hud = battleHUD as unknown as {
      rootElement: MockElement;
      bagMenu: MockElement;
    };
    const bagBtn = hud.rootElement.querySelector('#btn-bag') as unknown as MockElement | null;
    expect(bagBtn, 'BAG button').not.toBeNull();
    bagBtn!.click();

    const ballsTab = findIn(hud.bagMenu, (c) => c.className === 'battle-bag-tab-balls');
    expect(ballsTab, 'Balls tab button').toBeDefined();
    ballsTab!.click();

    const loveBtn = findIn(hud.bagMenu, (c) => c.getAttribute('data-ball-id') === 'love-ball');
    expect(loveBtn, 'Love Ball button').toBeDefined();
    loveBtn!.click();

    expect(ctx.inventory.balls['love-ball']).toBe(4);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(attempt.mock.calls[0][0]).toBe('love-ball');
    const result = attempt.mock.results[0].value as ReturnType<typeof CatchCalculator.attemptCatch>;
    attempt.mockRestore();
    return result.ballMultiplier;
  }

  it.each<[string, string, PokemonGender | undefined, string, PokemonGender | undefined, number]>([
    ['same species M vs F', 'pidgey', 'M', 'pidgey', 'F', 8.0],
    ['same species F vs M', 'pidgey', 'F', 'pidgey', 'M', 8.0],
    ['same species M vs M', 'pidgey', 'M', 'pidgey', 'M', 1.0],
    ['same species F vs F', 'pidgey', 'F', 'pidgey', 'F', 1.0],
    ['same species N vs N', 'magnemite', 'N', 'magnemite', 'N', 1.0],
    ['same species M vs undefined', 'pidgey', 'M', 'pidgey', undefined, 1.0],
    ['same species undefined vs F', 'pidgey', undefined, 'pidgey', 'F', 1.0],
    ['different species M vs F', 'pidgey', 'M', 'rattata', 'F', 1.0],
    ['different species F vs M', 'pikachu', 'F', 'eevee', 'M', 1.0],
    ['pre-evo vs evo opposite gender', 'pichu', 'M', 'pikachu', 'F', 1.0],
  ])('%s', async (_label, pSp, pGen, eSp, eGen, expected) => {
    const player: PokemonInstance = { ...PokemonFactory.create(pSp, 20), gender: pGen };
    const enemy: PokemonInstance = { ...PokemonFactory.create(eSp, 10), gender: eGen };
    expect(await throwLoveBall(player, enemy)).toBe(expected);
  });

  it('covers all 251 Gen 2 species across every valid gender pair', () => {
    expect(SPECIES).toHaveLength(251);
    for (const s of SPECIES) {
      const genders = gendersOf(s.id);
      for (const pg of genders) {
        for (const eg of genders) {
          const player: PokemonInstance = { ...PokemonFactory.create(s.id, 20), gender: pg };
          const enemy: PokemonInstance = { ...PokemonFactory.create(s.id, 10), gender: eg };
          const mult = CatchCalculator.getBallMultiplier('love-ball', enemy, {
            turnNumber: 1,
            playerPokemon: player,
          });
          const expected = pg !== 'N' && eg !== 'N' && pg !== eg ? 8.0 : 1.0;
          expect(mult, `${s.id} ${pg} vs ${eg}`).toBe(expected);
        }
      }
    }
  });
});
