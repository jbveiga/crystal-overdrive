/**
 * Bred Eggs inherit moves (InitEggMoves): the player deposits both parents and collects the
 * Egg by clicking the real Day-Care modal, then walks until it hatches.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BREEDING_MOVES } from '../../src/battle/eggMoves.generated';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MapManager } from '../../src/world/MapManager';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

let doc: MockDocument;

beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  (window as unknown as { innerWidth: number }).innerWidth = 1024;
  vi.stubGlobal('performance', { now: () => 0 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const moveIds = (p: PokemonInstance) => p.moves.map((m) => m.moveId);
const level5 = (species: string) => moveIds(PokemonFactory.create(species, 5));
const parent = (species: string, moves: string[], gender?: 'M' | 'F') => {
  const p = PokemonFactory.create(species, 30, moves);
  return gender ? { ...p, gender } : p;
};

function click(id: string): void {
  const button = doc.getElementById(id);
  expect(button, id).not.toBeNull();
  button!.click();
}

/** Deposits both parents through the Day-Care modal, then collects the Egg from it. */
function breedThroughModal(first: PokemonInstance, second: PokemonInstance, species?: string) {
  const manager = new DayCareManager();
  const party = [first, second, PokemonFactory.create('pidgey', 10)];
  // The registry builds its whole start menu on construction; only the Day-Care part is needed.
  const registry = Object.create(OverworldModalRegistry.prototype) as OverworldModalRegistry;
  Object.assign(registry, {
    params: {
      dayCareManager: manager,
      inventory: { money: 3000 },
      playerParty: party,
      saveCurrentGame: vi.fn(),
      getOverworldHUD: () => ({ showToast: vi.fn() }),
    },
    _dayCareModalUI: null,
    dayCareModalUI: {
      open: (callbacks: unknown) => registry.getDayCareModalUI().open(callbacks as never),
    },
  });
  registry.openDayCareModal();

  for (const slot of [0, 1]) {
    click(`daycare-deposit-slot-${slot}-btn`);
    doc.querySelectorAll('.daycare-party-pick-btn')[0].click();
  }
  expect(manager.getOccupiedCount()).toBe(2);

  manager.setEggReady(true, species ?? DayCareManager.resolveEggSpecies(first.speciesId, second.speciesId));
  registry.openDayCareModal();
  click('daycare-collect-egg-btn');
  registry.getDayCareModalUI().close();

  const egg = party[party.length - 1];
  expect(egg.isEgg).toBe(true);
  return { egg, party };
}

/** Holds RIGHT on the real overworld ticker until an Egg one step from hatching hatches. */
function hatch(egg: PokemonInstance): PokemonInstance {
  egg.eggSteps = 1;
  const party = [egg];
  const mapManager = new MapManager();
  mapManager.registerMap({
    id: 'new_bark_town',
    name: 'Test Town',
    width: 20,
    height: 10,
    tilesetId: 'johto',
    tiles: new Array(200).fill(0),
    collisionGrid: new Array(200).fill(0),
    warps: [],
    connections: [],
    bgEvents: [],
  });
  mapManager.setCurrentMap('new_bark_town');
  const player = {
    id: 'player',
    x: 5, y: 5, gridX: 5, gridY: 5, renderX: 5, renderY: 5, targetX: 5, targetY: 5,
    direction: 'RIGHT', isMoving: false, progress: 0, speed: 4, spriteType: 'boy',
  };
  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    player,
    mapManager,
    gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => 'DAY' },
    overworldRenderer: {
      updateAmbientLighting: vi.fn(),
      spawnGrassRustle: vi.fn(),
      updateCamera: vi.fn(),
      updatePlayerSprite: vi.fn(),
      updateNpcSprites: vi.fn(),
    },
    overworldHUD: {
      getHeldDirection: () => 'RIGHT',
      consumePendingTouchTurnDirection: () => null,
      setPlayerDirection: vi.fn(),
      isDialogueOpen: () => false,
      openDialogue: vi.fn(),
      showToast: vi.fn(),
    },
    getActiveMapNpcs: () => [],
    populateWorldNpcs: () => [],
    addPlayTimeDelta: vi.fn(),
    saveCurrentGame: vi.fn(),
    itemfinderHUD: { isActive: () => false },
    storyFlags: new Set(),
    seenSpecies: new Set(),
    defeatedTrainers: new Set(),
    dayCareManager: { onStepTaken: vi.fn() },
    playerParty: party,
    roamingManager: { getActiveRoamerOnRoute: () => undefined },
    bugContestManager: { state: { isActive: false } },
    overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
    triggerWildEncounter: vi.fn(),
    handleMapTransition: vi.fn(),
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 0, badges: [] },
  };
  for (let tick = 0; tick < 20 && party[0].isEgg; tick++) {
    OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as never);
  }
  return party[0];
}

describe('Day-Care Egg moves', () => {
  const cases: Array<[string, PokemonInstance[], string, string[]]> = [
    [
      'egg moves come from the father',
      [parent('charmander', ['scratch'], 'F'), parent('charizard', ['bellydrum', 'outrage'], 'M')],
      'charmander',
      [...level5('charmander'), 'bellydrum', 'outrage'],
    ],
    [
      'a pair with nothing to pass on',
      [parent('pidgey', ['tackle'], 'F'), parent('pidgey', ['wingattack'], 'M')],
      'pidgey',
      level5('pidgey'),
    ],
    [
      'a later level-up move both parents know',
      [parent('charmander', ['slash'], 'F'), parent('charmander', ['slash'], 'M')],
      'charmander',
      [...level5('charmander'), 'slash'],
    ],
    [
      'a later level-up move only the father knows',
      [parent('charmander', ['scratch'], 'F'), parent('charmander', ['slash'], 'M')],
      'charmander',
      level5('charmander'),
    ],
    [
      'TM, HM and tutor moves',
      [parent('charmander', ['scratch'], 'F'), parent('charmander', ['toxic', 'cut', 'flamethrower'], 'M')],
      'charmander',
      [...level5('charmander'), 'toxic', 'cut', 'flamethrower'].slice(-4),
    ],
    [
      'the mother passes no egg move',
      [parent('charmander', ['bellydrum'], 'F'), parent('charmander', ['scratch'], 'M')],
      'charmander',
      level5('charmander'),
    ],
    [
      'four at most, the oldest pushed out',
      [parent('charmander', ['scratch'], 'F'), parent('charizard', ['bellydrum', 'outrage', 'bite', 'rockslide'], 'M')],
      'charmander',
      ['bellydrum', 'outrage', 'bite', 'rockslide'],
    ],
    [
      'with Ditto the other parent passes its moves',
      [parent('ditto', ['transform']), parent('charizard', ['bellydrum'], 'M')],
      'charmander',
      [...level5('charmander'), 'bellydrum'],
    ],
    [
      'a female-only species with Ditto takes only Ditto moves',
      [parent('jynx', ['blizzard']), parent('ditto', ['transform'])],
      'smoochum',
      level5('smoochum'),
    ],
    [
      'Dunsparce: a level-5 move pushed out is taken again from the father',
      [parent('dunsparce', ['splash'], 'F'), parent('dunsparce', ['ancientpower', 'bide', 'bite', 'rage'], 'M')],
      'dunsparce',
      ['ancientpower', 'bide', 'bite', 'rage'],
    ],
    [
      'with Ditto a genderless species passes its moves',
      [parent('voltorb', ['toxic']), parent('ditto', ['transform'])],
      'voltorb',
      [...level5('voltorb'), 'toxic'].slice(-4),
    ],
    [
      'with Ditto a male-only species passes its moves',
      [parent('ditto', ['transform']), parent('tauros', ['toxic'])],
      'tauros',
      [...level5('tauros'), 'toxic'].slice(-4),
    ],
    [
      'a male-only species deposited first is still the father',
      [parent('tauros', ['toxic']), parent('miltank', ['tackle'])],
      'miltank',
      [...level5('miltank'), 'toxic'].slice(-4),
    ],
    [
      'a female-only species deposited second is still the mother',
      [parent('nidoranm', ['toxic']), parent('nidoranf', ['tackle'])],
      'nidoranf',
      [...level5('nidoranf'), 'toxic'].slice(-4),
    ],
  ];

  it.each(cases)('%s: collected and hatched', (_label, [first, second], species, expected) => {
    const { egg } = breedThroughModal(first, second);
    expect(egg.speciesId).toBe(species);
    expect(moveIds(egg)).toEqual(expected);

    const hatched = hatch(egg);
    expect(hatched.isEgg).toBe(false);
    expect(moveIds(hatched)).toEqual(expected);
    for (const move of hatched.moves) expect(move.currentPp).toBe(move.maxPp);
  });

  it('a parent withdrawn before collection leaves the level-5 moves', () => {
    const manager = new DayCareManager();
    manager.deposit(parent('charmander', ['bellydrum']));
    manager.setEggReady(true, 'charmander');
    expect(moveIds(manager.collectEgg()!)).toEqual(level5('charmander'));
  });

  it('every species an Egg can hatch into takes its own egg moves from a father of its kind', () => {
    const rows = Object.entries(BREEDING_MOVES);
    expect(rows).toHaveLength(129);
    for (const [species, [eggList]] of rows) {
      resetDefaultContainers(doc);
      const own = level5(species);
      const passed = eggList.split(',').filter((m) => m && !own.includes(m)).slice(0, 4);
      const expected = [...own, ...passed].slice(-4);
      const { egg } = breedThroughModal(parent(species, ['splash'], 'F'), parent(species, passed, 'M'), species);
      expect(moveIds(egg), species).toEqual(expected);
      expect(moveIds(hatch(egg)), species).toEqual(expected);
    }
  });

  it('every Gen 2 species resolves to a hatchable Gen 2 species', () => {
    const species = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
    expect(species).toHaveLength(251);
    for (const s of species) {
      const baby = DayCareManager.resolveEggSpecies(s.id, 'ditto');
      expect(BREEDING_MOVES[baby], `${s.id} -> ${baby}`).toBeDefined();
    }
  });
});
