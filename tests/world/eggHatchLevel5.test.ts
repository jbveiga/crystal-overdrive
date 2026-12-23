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
  dayCareOnStep: ReturnType<typeof vi.fn>;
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

  // Bounce back and forth across walkable tiles x=2..17 so player never hits a wall
  // Each step completes in ~0.25s at speed 4; tick with dt=0.1s (safe frame step)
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
  return { seenSpecies, openDialogue, showToast, saveCurrentGame, dayCareOnStep };
}

describe('EGG_LEVEL = 5 creation and hatching via real step counter', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeLocalStorage());
    vi.stubGlobal('performance', { now: () => 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('defines canonical EGG_LEVEL = 5 and creates Togepi and all Odd Egg candidates at level 5', () => {
    expect(PokemonFactory.EGG_LEVEL).toBe(5);

    const variants: Array<{ label: string; egg: PokemonInstance; speciesId: string }> = [
      { label: 'togepi (Mystery Egg)', egg: PokemonFactory.createEgg('togepi', 256), speciesId: 'togepi' },
      ...PokemonFactory.ODD_EGG_CANDIDATES.map((speciesId) => ({
        label: `${speciesId} (Odd Egg)`,
        egg: PokemonFactory.createOddEgg(speciesId, 0, 256),
        speciesId,
      })),
    ];

    for (const { egg, speciesId } of variants) {
      const expected = PokemonFactory.create(speciesId, 5, []);
      expect(egg.isEgg).toBe(true);
      expect(egg.nickname).toBe('EGG');
      expect(egg.speciesId).toBe(speciesId);
      expect(egg.level).toBe(5);
      expect(egg.exp).toBe(expected.exp);
      expect(egg.nextLevelExp).toBe(expected.nextLevelExp);
      expect(egg.stats).toEqual(expected.stats);
      expect(egg.eggSteps).toBe(256);
      expect(egg.moves).toEqual([]);
    }
  });

  it('hatches Togepi and every Odd Egg candidate at level 5 with level-5 stats and moves through the real step counter', () => {
    const hatchTable: Array<{
      speciesId: string;
      egg: PokemonInstance;
      expectedNickname: string;
      expectedMoves: string[];
    }> = [
      {
        speciesId: 'togepi',
        egg: PokemonFactory.createEgg('togepi', 256),
        expectedNickname: 'TOGEPI',
        expectedMoves: ['metronome', 'charm'],
      },
      ...PokemonFactory.ODD_EGG_CANDIDATES.map((speciesId) => ({
        speciesId,
        egg: PokemonFactory.createOddEgg(speciesId, 0, 256),
        expectedNickname: speciesId.toUpperCase(),
        expectedMoves: ODD_EGG_EXPECTED_MOVES[speciesId],
      })),
    ];

    for (const entry of hatchTable) {
      const party: PokemonInstance[] = [entry.egg];
      // Step all 256 real steps for Togepi; step 5 for each Odd Egg? Wait: let's step full 256 for Togepi
      // and full 256 for Odd Eggs — each is pure in-memory math and takes <5ms!
      const { seenSpecies, openDialogue, saveCurrentGame, showToast } =
        runStepsThroughRealTicker(party, 256);

      const hatched = party[0];
      const expected = PokemonFactory.create(entry.speciesId, 5, entry.expectedMoves);

      expect(hatched.isEgg).toBe(false);
      expect(hatched.eggSteps).toBe(0);
      expect(hatched.level).toBe(5);
      expect(hatched.exp).toBe(125);
      expect(hatched.nextLevelExp).toBe(216);
      expect(hatched.nickname).toBe(entry.expectedNickname);
      expect(hatched.baseStats).toEqual(expected.baseStats);
      expect(hatched.stats).toEqual(expected.stats);
      expect(hatched.currentHp).toBe(expected.stats.hp);
      expect(hatched.moves).toEqual(expected.moves);
      expect(seenSpecies.has(entry.speciesId)).toBe(true);
      expect(openDialogue).toHaveBeenCalledTimes(1);
      expect(saveCurrentGame).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledTimes(1);
    }
  });

  it('upgrades and hatches a legacy level-1 egg already stored in a save at level 5', async () => {
    const legacyEgg = PokemonFactory.create('togepi', 1, []);
    legacyEgg.nickname = 'EGG';
    legacyEgg.isEgg = true;
    legacyEgg.eggSteps = 3;
    legacyEgg.currentHp = 10;
    legacyEgg.moves = [];

    const legacyOddEgg = PokemonFactory.create('pichu', 1, []);
    legacyOddEgg.nickname = 'EGG';
    legacyOddEgg.isEgg = true;
    legacyOddEgg.isOddEgg = true;
    legacyOddEgg.eggSteps = 4;
    legacyOddEgg.currentHp = 10;
    legacyOddEgg.moves = [];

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
      party: [legacyEgg, legacyOddEgg],
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] },
      storyFlags: [],
      defeatedTrainers: [],
      roamers: [],
    });

    const loaded = await saveManager.loadGame();
    expect(loaded).not.toBeNull();
    const state = makeHydrationState();
    SaveManager.hydrateGameState(loaded!, state);

    expect(state.playerParty).toHaveLength(2);
    expect(state.playerParty[0].isEgg).toBe(true);
    expect(state.playerParty[0].level).toBe(1);
    expect(state.playerParty[0].eggSteps).toBe(3);

    // Step 5 real steps through the ticker: Togepi hatches on step 3 (early return skips Pichu's decrement on that tick), Pichu hatches on step 5
    runStepsThroughRealTicker(state.playerParty, 5);

    const togepiExpected = PokemonFactory.create('togepi', 5, ['metronome', 'charm']);
    expect(state.playerParty[0].isEgg).toBe(false);
    expect(state.playerParty[0].level).toBe(5);
    expect(state.playerParty[0].exp).toBe(125);
    expect(state.playerParty[0].nextLevelExp).toBe(216);
    expect(state.playerParty[0].stats).toEqual(togepiExpected.stats);
    expect(state.playerParty[0].currentHp).toBe(togepiExpected.stats.hp);
    expect(state.playerParty[0].moves).toEqual(togepiExpected.moves);

    const pichuExpected = PokemonFactory.create('pichu', 5, ODD_EGG_EXPECTED_MOVES.pichu);
    expect(state.playerParty[1].isEgg).toBe(false);
    expect(state.playerParty[1].level).toBe(5);
    expect(state.playerParty[1].exp).toBe(125);
    expect(state.playerParty[1].nextLevelExp).toBe(216);
    expect(state.playerParty[1].stats).toEqual(pichuExpected.stats);
    expect(state.playerParty[1].currentHp).toBe(pichuExpected.stats.hp);
    expect(state.playerParty[1].moves).toEqual(pichuExpected.moves);
  });
});
