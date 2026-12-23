import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { MapManager } from '../../src/world/MapManager';
import { SaveManager } from '../../src/core/SaveManager';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { Direction, GameOptions, MapData, PokemonInstance } from '../../src/types/game';

const ODD_EGG_EXPECTED_MOVES: Record<string, string[]> = {
  pichu: ['thundershock', 'charm', 'dizzypunch'],
  cleffa: ['pound', 'charm', 'dizzypunch'],
  igglybuff: ['sing', 'charm', 'dizzypunch'],
  tyrogue: ['tackle', 'dizzypunch'],
  smoochum: ['pound', 'lick', 'dizzypunch'],
  elekid: ['quickattack', 'leer', 'dizzypunch'],
  magby: ['ember', 'leer', 'dizzypunch'],
};

function makeWalkableMap(id = 'new_bark_town', width = 20, height = 10): MapData {
  return {
    id,
    name: 'Test Town',
    width,
    height,
    tilesetId: 'johto',
    tiles: new Array(width * height).fill(0),
    collisionGrid: new Array(width * height).fill(0),
    warps: [],
    connections: [],
    bgEvents: [],
  };
}

function makePlayerEntity(): GridEntity {
  return {
    id: 'player',
    x: 5,
    y: 5,
    gridX: 5,
    gridY: 5,
    renderX: 5,
    renderY: 5,
    targetX: 5,
    targetY: 5,
    direction: 'RIGHT',
    isMoving: false,
    progress: 0,
    speed: 4,
    spriteType: 'boy',
  } as GridEntity;
}

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

function makeHydrationState() {
  return {
    playTimeSeconds: { val: 0 },
    playerName: { val: 'CHRIS' },
    playerGender: { val: 'BOY' as const },
    rivalName: { val: 'SILVER' },
    playerParty: [] as PokemonInstance[],
    playerBox: [] as PokemonInstance[],
    boxManager: { setState: vi.fn() },
    gameOptions: SaveManager.getDefaultOptions() as GameOptions,
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] as string[] },
    defeatedTrainers: new Set<string>(),
    visitedMaps: new Set<string>(),
    storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    overworldItemManager: { setCollectedFlags: vi.fn(), setFruitTreePicks: vi.fn() },
    missionManager: { deserialize: vi.fn(), reconcileStarterState: vi.fn() },
    gameClock: { playerSpeed: 3, battleSpeed: 1 },
    roamingManager: {
      hydrateRoamers: vi.fn(),
      awakenBeasts: vi.fn(),
      sleepBeasts: vi.fn(),
      getAllRoamers: () => [],
    },
  };
}

function runStepsThroughRealTicker(
  playerParty: PokemonInstance[],
  steps: number
): {
  seenSpecies: Set<string>;
  openDialogue: ReturnType<typeof vi.fn>;
  showToast: ReturnType<typeof vi.fn>;
  saveCurrentGame: ReturnType<typeof vi.fn>;
} {
  const mapManager = new MapManager();
  mapManager.registerMap(makeWalkableMap('new_bark_town', 20, 10));
  mapManager.setCurrentMap('new_bark_town');

  const player = makePlayerEntity();
  const seenSpecies = new Set<string>();
  const defeatedTrainers = new Set<string>();
  const storyFlags = new Set<string>();
  const openDialogue = vi.fn((_lines: string[], _speaker: string, onDone?: () => void) => {
    onDone?.();
  });
  const showToast = vi.fn();
  const saveCurrentGame = vi.fn();
  const dayCareOnStep = vi.fn();
  let heldDir: Direction = 'RIGHT';

  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    player,
    mapManager,
    gameClock: {
      tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
      getTimeOfDay: () => 'DAY',
    },
    overworldRenderer: {
      updateAmbientLighting: vi.fn(),
      spawnGrassRustle: vi.fn(),
      updateCamera: vi.fn(),
      updatePlayerSprite: vi.fn(),
      updateNpcSprites: vi.fn(),
    },
    overworldHUD: {
      getHeldDirection: () => heldDir,
      consumePendingTouchTurnDirection: () => null,
      setPlayerDirection: vi.fn(),
      isDialogueOpen: () => false,
      openDialogue,
      showToast,
    },
    getActiveMapNpcs: () => [],
    populateWorldNpcs: vi.fn(),
    handleMapTransition: vi.fn(),
    executeWarpTransition: vi.fn(),
    runTrainerSightSequence: vi.fn(),
    triggerSlowpokeWellGruntIntercept: vi.fn(),
    triggerBeastsAwakeningCutscene: vi.fn(),
    triggerBurnedTowerRivalBattle: vi.fn(),
    triggerCherrygroveRivalAmbush: vi.fn(),
    triggerAzaleaRivalAmbush: vi.fn(),
    triggerOlivineRivalConfrontation: vi.fn(),
    triggerCianwoodSuicuneAndEusine: vi.fn(),
    triggerRoute42Suicune: vi.fn(),
    triggerRoute36Suicune: vi.fn(),
    triggerVermilionPortSuicune: vi.fn(),
    saveCurrentGame,
    triggerWildEncounter: vi.fn(),
    addPlayTimeDelta: vi.fn(),
    overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
    storyFlags,
    itemfinderHUD: { isActive: () => false },
    dayCareManager: { onStepTaken: dayCareOnStep },
    playerParty,
    seenSpecies,
    defeatedTrainers,
    roamingManager: { getActiveRoamerOnRoute: () => undefined },
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 0, badges: [] },
    bugContestManager: { state: { isActive: false } },
  };

  let stepsTaken = 0;
  let guard = 0;
  const maxTicks = steps * 20 + 100;
  while (stepsTaken < steps && guard < maxTicks) {
    guard++;
    if (!player.isMoving) {
      if (player.x >= 17) heldDir = 'LEFT';
      else if (player.x <= 2) heldDir = 'RIGHT';
    }
    const prevSteps = dayCareOnStep.mock.calls.length;
    OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
    if (dayCareOnStep.mock.calls.length > prevSteps) {
      stepsTaken++;
    }
  }

  expect(stepsTaken).toBe(steps);
  return { seenSpecies, openDialogue, showToast, saveCurrentGame };
}

describe('Egg hatching names each Pokémon for its species and keeps its own / inherited moves', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeLocalStorage());
    vi.stubGlobal('performance', { now: () => 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hatches Togepi, non-Odd Day-Care species (including all 7 baby species), and Odd Eggs through the real step counter', () => {
    const cases: Array<{
      label: string;
      egg: PokemonInstance;
      expectedNickname: string;
      expectedMoves: string[];
      expectedIsOddMsg: boolean;
    }> = [
      {
        label: 'togepi (Mystery Egg)',
        egg: PokemonFactory.createEgg('togepi', 3),
        expectedNickname: 'TOGEPI',
        expectedMoves: PokemonFactory.create('togepi', 5).moves.map((m) => m.moveId),
        expectedIsOddMsg: false,
      },
      ...['cyndaquil', 'rattata', 'geodude', 'magikarp', 'ekans', 'nidoranf', 'nidoranm'].map(
        (speciesId) => ({
          label: `${speciesId} (Day-Care egg)`,
          egg: PokemonFactory.createEgg(speciesId, 3),
          expectedNickname: PokemonFactory.formatSpeciesName(speciesId),
          expectedMoves: PokemonFactory.create(speciesId, 5).moves.map((m) => m.moveId),
          expectedIsOddMsg: false,
        })
      ),
      ...PokemonFactory.ODD_EGG_CANDIDATES.map((speciesId) => ({
        label: `${speciesId} (Day-Care non-Odd egg)`,
        egg: PokemonFactory.createEgg(speciesId, 3),
        expectedNickname: PokemonFactory.formatSpeciesName(speciesId),
        expectedMoves: PokemonFactory.create(speciesId, 5).moves.map((m) => m.moveId),
        expectedIsOddMsg: false,
      })),
      ...PokemonFactory.ODD_EGG_CANDIDATES.map((speciesId) => ({
        label: `${speciesId} (Odd Egg)`,
        egg: PokemonFactory.createOddEgg(speciesId, 0, 3),
        expectedNickname: PokemonFactory.formatSpeciesName(speciesId),
        expectedMoves: ODD_EGG_EXPECTED_MOVES[speciesId],
        expectedIsOddMsg: true,
      })),
    ];

    for (const c of cases) {
      const party = [c.egg];
      const { seenSpecies, openDialogue, showToast } = runStepsThroughRealTicker(party, 3);
      const hatched = party[0];
      const expectedTemplate = PokemonFactory.create(c.egg.speciesId, 5, c.expectedMoves);

      expect(hatched.isEgg, c.label).toBe(false);
      expect(hatched.eggSteps, c.label).toBe(0);
      expect(hatched.level, c.label).toBe(5);
      expect(hatched.nickname, c.label).toBe(c.expectedNickname);
      expect(hatched.moves, c.label).toEqual(expectedTemplate.moves);
      expect(hatched.stats, c.label).toEqual(expectedTemplate.stats);
      expect(seenSpecies.has(c.egg.speciesId), c.label).toBe(true);

      const expectedMsg = c.expectedIsOddMsg
        ? `Huh? The EGG hatched! ... A lively ${c.expectedNickname} hatched from the ODD EGG! It knows DIZZY PUNCH!`
        : `Huh? The EGG hatched! ... A lively ${c.expectedNickname} hatched from the EGG!`;
      expect(openDialogue, c.label).toHaveBeenCalledWith(
        [expectedMsg],
        '🥚 MYSTERY EGG',
        expect.any(Function)
      );
      expect(showToast, c.label).toHaveBeenCalledWith(`🐣 ${c.expectedNickname} hatched from the Egg!`);
    }
  });

  it('keeps inherited Day-Care moves already stored on the egg upon hatching', () => {
    const egg = PokemonFactory.createEgg('cyndaquil', 3);
    const inheritedIds = ['tackle', 'leer', 'quickattack', 'reversal'];
    egg.moves = inheritedIds.map((moveId) => {
      const d = PokemonFactory.getMoveData(moveId);
      return { moveId, currentPp: d.pp, maxPp: d.pp };
    });

    const party = [egg];
    runStepsThroughRealTicker(party, 3);
    const hatched = party[0];

    expect(hatched.isEgg).toBe(false);
    expect(hatched.nickname).toBe('CYNDAQUIL');
    expect(hatched.level).toBe(5);
    expect(hatched.moves.map((m) => m.moveId)).toEqual(inheritedIds);
    expect(hatched.moves).toEqual(PokemonFactory.create('cyndaquil', 5, inheritedIds).moves);
  });

  it('hatches legacy level-1 eggs from an old save with their own species name and moves', async () => {
    const legacyTogepi = PokemonFactory.create('togepi', 1, []);
    legacyTogepi.nickname = 'EGG';
    legacyTogepi.isEgg = true;
    legacyTogepi.eggSteps = 2;
    legacyTogepi.currentHp = 10;
    legacyTogepi.moves = [];

    const legacyGeodude = PokemonFactory.create('geodude', 1, []);
    legacyGeodude.nickname = 'EGG';
    legacyGeodude.isEgg = true;
    legacyGeodude.eggSteps = 3;
    legacyGeodude.currentHp = 10;
    legacyGeodude.moves = [];

    const legacyInherited = PokemonFactory.create('cyndaquil', 1, ['tackle', 'quickattack']);
    legacyInherited.nickname = 'EGG';
    legacyInherited.isEgg = true;
    legacyInherited.eggSteps = 4;
    legacyInherited.currentHp = 10;

    const legacyOdd = PokemonFactory.create('magby', 1, []);
    legacyOdd.nickname = 'EGG';
    legacyOdd.isEgg = true;
    legacyOdd.isOddEgg = true;
    legacyOdd.eggSteps = 5;
    legacyOdd.currentHp = 10;
    legacyOdd.moves = [];

    const saveManager = new SaveManager();
    await saveManager.saveGame({
      version: 1,
      timestamp: Date.now(),
      player: {
        name: 'GOLD',
        gender: 'BOY',
        mapId: 'new_bark_town',
        x: 5,
        y: 5,
        direction: 'RIGHT',
        speedMultiplier: 3,
        badges: [],
        money: 3000,
      },
      party: [legacyTogepi, legacyGeodude, legacyInherited, legacyOdd],
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] },
      storyFlags: [],
      defeatedTrainers: [],
      roamers: [],
    });

    const loaded = await saveManager.loadGame();
    expect(loaded).not.toBeNull();
    const state = makeHydrationState();
    SaveManager.hydrateGameState(loaded!, state);

    // Each hatch returns early from the step loop, so step enough times for all 4 eggs to hatch
    runStepsThroughRealTicker(state.playerParty, 12);

    const [togepi, geodude, cyndaquil, magby] = state.playerParty;
    expect(togepi.isEgg).toBe(false);
    expect(togepi.level).toBe(5);
    expect(togepi.nickname).toBe('TOGEPI');
    expect(togepi.moves).toEqual(PokemonFactory.create('togepi', 5).moves);

    expect(geodude.isEgg).toBe(false);
    expect(geodude.level).toBe(5);
    expect(geodude.nickname).toBe('GEODUDE');
    expect(geodude.moves).toEqual(PokemonFactory.create('geodude', 5).moves);

    expect(cyndaquil.isEgg).toBe(false);
    expect(cyndaquil.level).toBe(5);
    expect(cyndaquil.nickname).toBe('CYNDAQUIL');
    expect(cyndaquil.moves.map((m) => m.moveId)).toEqual(['tackle', 'quickattack']);

    expect(magby.isEgg).toBe(false);
    expect(magby.level).toBe(5);
    expect(magby.nickname).toBe('MAGBY');
    expect(magby.moves).toEqual(PokemonFactory.create('magby', 5, ODD_EGG_EXPECTED_MOVES.magby).moves);
  });
});
