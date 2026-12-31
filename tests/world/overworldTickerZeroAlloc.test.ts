import { describe, it, expect, vi, afterEach } from 'vitest';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { BattleAudio } from '../../src/audio/BattleAudio';
import type { MapData } from '../../src/types/game';

function makeEntity(overrides: Partial<GridEntity> & { id: string }): GridEntity {
  const x = overrides.x ?? 5;
  const y = overrides.y ?? 5;
  return {
    x,
    y,
    originX: x,
    originY: y,
    gridX: x,
    gridY: y,
    targetX: x,
    targetY: y,
    renderX: x,
    renderY: y,
    direction: 'DOWN',
    isMoving: false,
    progress: 0,
    ...overrides,
  };
}

function makeTestMap(width = 12, height = 12): MapData {
  return {
    id: 'zero_alloc_test_map',
    name: 'Zero Alloc Test Map',
    width,
    height,
    collisionGrid: new Array(width * height).fill(0),
    warps: [],
    grassEncounters: [],
    waterEncounters: [],
    connections: {},
  } as MapData;
}

function makeTickerCtx(map: MapData, player: GridEntity, npcs: GridEntity[]) {
  const getTileType = vi.fn(() => 0);
  const mapManager = {
    getCurrentMap: () => map,
    getMap: (id: string) => (id === map.id ? map : undefined),
    isCurrentMapOutdoor: () => true,
    isWalkable: (x: number, y: number) =>
      x >= 0 && y >= 0 && x < map.width && y < map.height && map.collisionGrid[y * map.width + x] === 0,
    isWalkableInBounds: (x: number, y: number) =>
      x >= 0 && y >= 0 && x < map.width && y < map.height && map.collisionGrid[y * map.width + x] === 0,
    isWalkableInNeighborBounds: () => false,
    getTileType,
    checkWarp: () => null,
    decrementRepelStep: () => ({ expiredJustNow: false, remaining: 0 }),
    rollWildEncounter: () => null,
    setNeighborScratchMap: () => {},
  };

  let steps = 0;
  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    player,
    mapManager,
    gameClock: {
      tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
      getTimeOfDay: () => 'DAY',
      getDayOfWeek: () => 1,
    },
    overworldRenderer: {
      updateAmbientLighting: () => {},
      setCaveLighting: () => {},
      spawnGrassRustle: () => {},
      spawnBoulderDust: () => {},
      update: () => {},
    },
    overworldHUD: {
      isDialogueOpen: () => false,
      getHeldDirection: () => null,
      setPlayerDirection: () => {},
      showToast: () => {},
      openDialogue: () => {},
    },
    getActiveMapNpcs: (id: string) => (id === map.id ? npcs : []),
    populateWorldNpcs: () => npcs,
    handleMapTransition: vi.fn(),
    executeWarpTransition: vi.fn(),
    runTrainerSightSequence: vi.fn(),
    triggerSlowpokeWellGruntIntercept: vi.fn(),
    triggerBeastsAwakeningCutscene: vi.fn(),
    triggerBurnedTowerRivalBattle: vi.fn(),
    saveCurrentGame: vi.fn(),
    triggerWildEncounter: vi.fn(),
    addPlayTimeDelta: vi.fn(),
    overworldItemManager: {
      isSolidObstacle: () => false,
    },
    storyFlags: new Set<string>(),
    itemfinderHUD: {
      isActive: () => false,
    },
    dayCareManager: {
      onStepTaken: () => ++steps,
    },
    playerParty: [],
    seenSpecies: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    roamingManager: {
      getActiveRoamerOnRoute: () => undefined,
    },
    inventory: { money: 3000, keyItems: [] },
    bugContestManager: undefined,
  };

  return { ctx, mapManager, getSteps: () => steps };
}

describe('OverworldTickerCoordinator zero-allocation ticker callbacks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reuses identical callback references across 10,000 ticker frames for player and moving NPCs', () => {
    const map = makeTestMap();
    const player = makeEntity({ id: 'player', isPlayer: true, x: 5, y: 5 });
    const npc1 = makeEntity({ id: 'npc_1', x: 2, y: 2, wanders: true, movementType: 'WANDER', wanderRadius: 1 });
    const npc2 = makeEntity({ id: 'npc_2', x: 8, y: 8, wanders: true, movementType: 'WALK_LEFT_RIGHT', wanderRadius: 1 });
    const npcs = [npc1, npc2];

    const { ctx } = makeTickerCtx(map, player, npcs);

    const spy = vi.spyOn(GridPhysics, 'updateEntity');

    let firstPlayerWalkable: unknown;
    let firstPlayerTileEntered: unknown;
    let firstPlayerLedgeJump: unknown;
    let firstPlayerBump: unknown;
    let firstPlayerTryStepBlocked: unknown;
    let firstNpcWalkable: unknown;

    let playerCalls = 0;
    let npcCalls = 0;

    spy.mockImplementation((entity, _dt, _dir, isWalkable, _getTileType, onTileEntered, _obs, onLedgeJump, onBump, onTryStepBlocked) => {
      if (entity.isPlayer) {
        if (playerCalls === 0) {
          firstPlayerWalkable = isWalkable;
          firstPlayerTileEntered = onTileEntered;
          firstPlayerLedgeJump = onLedgeJump;
          firstPlayerBump = onBump;
          firstPlayerTryStepBlocked = onTryStepBlocked;
        } else {
          expect(isWalkable).toBe(firstPlayerWalkable);
          expect(onTileEntered).toBe(firstPlayerTileEntered);
          expect(onLedgeJump).toBe(firstPlayerLedgeJump);
          expect(onBump).toBe(firstPlayerBump);
          expect(onTryStepBlocked).toBe(firstPlayerTryStepBlocked);
        }
        playerCalls++;
      } else {
        if (npcCalls === 0) {
          firstNpcWalkable = isWalkable;
        } else {
          expect(isWalkable).toBe(firstNpcWalkable);
        }
        npcCalls++;
      }
    });

    const FRAMES = 10_000;
    for (let i = 0; i < FRAMES; i++) {
      OverworldTickerCoordinator.updateOverworldTick(1 / 60, ctx as any);
    }

    expect(playerCalls).toBe(FRAMES);
    expect(npcCalls).toBe(FRAMES * npcs.length);
    expect(typeof firstPlayerWalkable).toBe('function');
    expect(typeof firstPlayerTileEntered).toBe('function');
    expect(typeof firstPlayerLedgeJump).toBe('function');
    expect(typeof firstPlayerBump).toBe('function');
    expect(typeof firstPlayerTryStepBlocked).toBe('function');
    expect(typeof firstNpcWalkable).toBe('function');
  });

  it('preserves player step, bump, and per-NPC walkability bounds behavior', () => {
    const map = makeTestMap();
    // Place a wall immediately below player so pressing DOWN triggers bump
    map.collisionGrid[6 * map.width + 5] = 1;

    const player = makeEntity({ id: 'player', isPlayer: true, x: 5, y: 5, direction: 'DOWN' });
    const npc1 = makeEntity({ id: 'npc_1', x: 2, y: 2, originX: 2, originY: 2, wanders: true, movementType: 'WANDER', wanderRadius: 1 });
    const npc2 = makeEntity({ id: 'npc_2', x: 8, y: 8, originX: 8, originY: 8, wanders: true, movementType: 'WANDER', wanderRadius: 1 });
    const npcs = [npc1, npc2];

    const audioSpy = vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
    const { ctx, getSteps } = makeTickerCtx(map, player, npcs);

    // 1. Stepping RIGHT advances player and triggers onTileEntered
    ctx.overworldHUD.getHeldDirection = () => 'RIGHT';
    player.direction = 'RIGHT';
    OverworldTickerCoordinator.updateOverworldTick(0.3, ctx as any);
    expect(player.x).toBe(6);
    expect(player.y).toBe(5);
    expect(ctx.handleMapTransition).toHaveBeenCalledTimes(1);
    expect(getSteps()).toBe(1);

    // 2. Move back to (5,5) facing DOWN and bump into wall at (5,6)
    player.x = 5;
    player.y = 5;
    player.targetX = 5;
    player.targetY = 5;
    player.renderX = 5;
    player.renderY = 5;
    player.isMoving = false;
    player.progress = 0;
    player.direction = 'DOWN';
    ctx.overworldHUD.getHeldDirection = () => 'DOWN';
    OverworldTickerCoordinator.updateOverworldTick(0.05, ctx as any);
    expect(audioSpy).toHaveBeenCalledWith('BUMP');

    // 3. After ticking with wandering NPCs, each NPC stays within its own origin wanderRadius
    ctx.overworldHUD.getHeldDirection = () => null;
    for (let i = 0; i < 60; i++) {
      OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
    }
    for (const npc of npcs) {
      expect(Math.abs(npc.x - npc.originX!)).toBeLessThanOrEqual(npc.wanderRadius!);
      expect(Math.abs(npc.y - npc.originY!)).toBeLessThanOrEqual(npc.wanderRadius!);
    }
  });
});
