import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap } from '../../src/world/npcData';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { StoryCutscenes } from '../../src/world/StoryCutscenes';
import { GameClock } from '../../src/core/GameClock';
import { GridPhysics } from '../../src/world/GridPhysics';
import { BURNED_TOWER_HOLE_TILE } from '../../src/world/burnedTower';
import type { MapData } from '../../src/types/game';

function loadBurnedTower1F(): MapData {
  const filePath = path.resolve(process.cwd(), 'public/assets/data/maps/burned_tower_1f.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as MapData;
}

function readOriginalCoordEvent(): { x: number; y: number; scene: string; script: string } {
  const asm = fs.readFileSync(
    path.resolve(process.cwd(), 'scripts/pokecrystal_raw/maps__BurnedTower1F.asm'),
    'utf-8'
  );
  const m = asm.match(/coord_event\s+(\d+),\s*(\d+),\s*(\w+),\s*(\w+)/);
  if (!m) throw new Error('coord_event not found in maps__BurnedTower1F.asm');
  return { x: Number(m[1]), y: Number(m[2]), scene: m[3], script: m[4] };
}

function canReach(
  map: MapData,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  blocked: Set<string> = new Set()
): boolean {
  const seen = new Set<string>([`${sx},${sy}`]);
  const q: Array<[number, number]> = [[sx, sy]];
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    if (x === tx && y === ty) return true;
    for (const [dx, dy] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
      if (seen.has(key) || blocked.has(key)) continue;
      if (map.collisionGrid[ny * map.width + nx] !== 0) continue;
      seen.add(key);
      q.push([nx, ny]);
    }
  }
  return false;
}

function makeTickerContext(map: MapData, startX: number, startY: number, heldDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN') {
  const mm = new MapManager();
  mm.registerMap(map);
  mm.setCurrentMap('burned_tower_1f');

  const storyFlags = new Set<string>();
  const defeatedTrainers = new Set<string>();
  const npcsByMap = createNpcsByMap();
  const gameClock = new GameClock();
  let locked = false;
  let dialogueCallback: (() => void) | undefined;
  let battleCalls: any[] = [];
  const warps: any[] = [];
  let triggerCount = 0;

  const player: any = {
    id: 'player',
    x: startX,
    y: startY,
    gridX: startX,
    gridY: startY,
    targetX: startX,
    targetY: startY,
    renderX: startX,
    renderY: startY,
    direction: heldDir,
    isMoving: false,
    progress: 0,
    turnDelayTimer: 0,
    frame: 0,
  };

  const overworldHUD: any = {
    getHeldDirection: () => (locked ? null : heldDir),
    consumePendingTouchTurnDirection: () => null,
    setPlayerDirection: vi.fn(),
    isDialogueOpen: () => Boolean(dialogueCallback),
    showToast: vi.fn(),
    openDialogue: (_pages: string[], _speaker?: string, onComplete?: () => void) => {
      dialogueCallback = onComplete;
    },
  };

  const cutsceneCtx: any = {
    player,
    storyFlags,
    defeatedTrainers,
    playerParty: [],
    starterId: 155,
    playerName: 'GOLD',
    rivalName: 'SILVER',
    npcsByMap,
    mapManager: mm,
    gameClock,
    overworldHUD,
    overworldRenderer: {
      renderMap: vi.fn(),
      showExclamationBubble: vi.fn(),
      updateAmbientLighting: vi.fn(),
      setCaveLighting: vi.fn(),
    },
    audioManager: {
      playBattleBgm: vi.fn(),
      restoreOverworldBgm: vi.fn(),
      playSfx: vi.fn(),
    },
    setCutsceneLocked: (val: boolean) => {
      locked = val;
    },
    triggerBattle: (_lead: any, opts: any) => {
      battleCalls.push(opts);
    },
    executeWarpTransition: (w: any) => {
      warps.push(w);
    },
    saveCurrentGame: vi.fn(),
  };

  const tickerCtx: any = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => locked,
    player,
    mapManager: mm,
    gameClock,
    overworldRenderer: cutsceneCtx.overworldRenderer,
    overworldHUD,
    getActiveMapNpcs: () => [],
    populateWorldNpcs: vi.fn(),
    handleMapTransition: vi.fn(),
    executeWarpTransition: cutsceneCtx.executeWarpTransition,
    runTrainerSightSequence: vi.fn(),
    triggerSlowpokeWellGruntIntercept: vi.fn(),
    triggerBeastsAwakeningCutscene: vi.fn(),
    triggerBurnedTowerRivalBattle: () => {
      triggerCount++;
      StoryCutscenes.triggerBurnedTowerRivalBattle(cutsceneCtx);
    },
    triggerCherrygroveRivalAmbush: vi.fn(),
    triggerAzaleaRivalAmbush: vi.fn(),
    triggerOlivineRivalConfrontation: vi.fn(),
    triggerCianwoodSuicuneAndEusine: vi.fn(),
    triggerRoute42Suicune: vi.fn(),
    triggerRoute36Suicune: vi.fn(),
    triggerVermilionPortSuicune: vi.fn(),
    saveCurrentGame: cutsceneCtx.saveCurrentGame,
    triggerWildEncounter: vi.fn(),
    addPlayTimeDelta: vi.fn(),
    overworldItemManager: { checkItemBall: () => null, isSolidObstacle: () => false },
    storyFlags,
    itemfinderHUD: { isActive: () => false, isLive: () => false, update: vi.fn() },
    dayCareManager: { onStep: vi.fn(), onStepTaken: () => 0 },
    playerParty: [],
    seenSpecies: new Set<string>(),
    defeatedTrainers,
    roamingManager: { onPlayerStep: vi.fn() },
    inventory: { keyItems: [] },
    bugContestManager: { isActive: () => false },
  };

  return {
    player,
    mm,
    storyFlags,
    defeatedTrainers,
    npcsByMap,
    cutsceneCtx,
    tickerCtx,
    battleCalls,
    warps,
    isLocked: () => locked,
    getTriggerCount: () => triggerCount,
    advanceDialogue: () => {
      const cb = dialogueCallback;
      dialogueCallback = undefined;
      cb?.();
    },
  };
}

function stepOneTileViaTicker(ctx: ReturnType<typeof makeTickerContext>, targetX: number, targetY: number) {
  const stepDt = GridPhysics.BASE_TRAVERSAL_TIME + 0.02;
  // First tick starts the step (or resolves turn delay), subsequent ticks finish it.
  for (let i = 0; i < 6; i++) {
    OverworldTickerCoordinator.updateOverworldTick(stepDt / 2, ctx.tickerCtx);
    if (ctx.getTriggerCount() > 0) break;
    if (ctx.player.x === targetX && ctx.player.y === targetY) break;
  }
}

describe('Burned Tower 1F rival trigger & placements (pokecrystal parity)', () => {
  it('places rival, Morty, Eusine, and rock at canonical BurnedTower1F.asm coordinates', () => {
    const bt1fNpcs = createNpcsByMap().burned_tower_1f;
    const silver = bt1fNpcs.find((n) => n.id === 'silver_burned');
    const morty = bt1fNpcs.find((n) => n.id === 'morty_burned');
    const eusine = bt1fNpcs.find((n) => n.id === 'eusine');
    const rock = bt1fNpcs.find((n) => n.id === 'burned_tower_1f_rock_1');

    expect(silver).toMatchObject({ x: 8, y: 9, direction: 'LEFT', action: 'RIVAL_BURNED_TOWER_BATTLE' });
    expect(morty).toMatchObject({ x: 14, y: 14, movementType: 'WANDER', wanderRadius: 1 });
    expect(eusine).toMatchObject({ x: 12, y: 12 });
    expect(rock).toMatchObject({ x: 15, y: 4 });
  });

  it('keeps all script/object tiles walkable and forces every entrance->hole route through (11,9)', () => {
    const map = loadBurnedTower1F();
    const coord = readOriginalCoordEvent();
    expect(coord).toMatchObject({ x: 11, y: 9, scene: 'SCENE_BURNEDTOWER1F_RIVAL_BATTLE' });

    const requiredWalkable: Array<[number, number]> = [
      [11, 9],
      [10, 9],
      [9, 9],
      [8, 9],
      [14, 14],
      [12, 12],
      [15, 4],
      [14, 2],
      [9, 15],
      [10, 15],
    ];
    for (const [x, y] of requiredWalkable) {
      expect(map.collisionGrid[y * map.width + x]).toBe(0);
    }

    // Reachable normally from both entrance tiles
    expect(canReach(map, 9, 15, 10, 9)).toBe(true);
    expect(canReach(map, 10, 15, 10, 9)).toBe(true);

    // Every route from either entrance tile to the B1F hole (10,9) must pass through (11,9)
    const blockTrigger = new Set(['11,9']);
    expect(canReach(map, 9, 15, 10, 9, blockTrigger)).toBe(false);
    expect(canReach(map, 10, 15, 10, 9, blockTrigger)).toBe(false);
  });

  // Table built from real burned_tower_1f collision grid covering the old Manhattan<=2 ambush zone
  const bt1f = loadBurnedTower1F();
  const candidates: Array<{ x: number; y: number; fromX: number; fromY: number; dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN'; shouldTrigger: boolean }> = [];
  for (let y = 0; y < bt1f.height; y++) {
    for (let x = 0; x < bt1f.width; x++) {
      if (Math.abs(x - 10) + Math.abs(y - 10) > 2) continue;
      if (bt1f.collisionGrid[y * bt1f.width + x] !== 0) continue;
      const neighbors: Array<[number, number, 'LEFT' | 'RIGHT' | 'UP' | 'DOWN']> = [
        [x + 1, y, 'LEFT'],
        [x - 1, y, 'RIGHT'],
        [x, y + 1, 'UP'],
        [x, y - 1, 'DOWN'],
      ];
      const entry = neighbors.find(([nx, ny]) => bt1f.collisionGrid[ny * bt1f.width + nx] === 0);
      if (entry) {
        candidates.push({
          x,
          y,
          fromX: entry[0],
          fromY: entry[1],
          dir: entry[2],
          shouldTrigger: x === 11 && y === 9,
        });
      }
    }
  }

  it.each(candidates)(
    'stepping onto ($x,$y) triggers rival scene: $shouldTrigger',
    ({ x, y, fromX, fromY, dir, shouldTrigger }) => {
      const map = loadBurnedTower1F();
      const ctx = makeTickerContext(map, fromX, fromY, dir);
      stepOneTileViaTicker(ctx, x, y);
      expect(ctx.player.x === x && ctx.player.y === y || shouldTrigger).toBe(true);
      expect(ctx.getTriggerCount()).toBe(shouldTrigger ? 1 : 0);
    }
  );

  it('runs the full real-timer ticker -> walk -> battle -> hole -> unlock flow once', async () => {
    const map = loadBurnedTower1F();
    const ctx = makeTickerContext(map, 12, 9, 'LEFT');
    const silver = ctx.npcsByMap.burned_tower_1f.find((n) => n.id === 'silver_burned')!;
    expect([silver.x, silver.y, silver.direction]).toEqual([8, 9, 'LEFT']);

    // Real ticker step from (12,9) -> (11,9) triggers the cutscene without any injected schedule
    stepOneTileViaTicker(ctx, 11, 9);
    expect(ctx.getTriggerCount()).toBe(1);
    expect(ctx.isLocked()).toBe(true);

    // Wait for real-timer ScriptedWalk animations (player LEFT 1 tile, silver RIGHT 1 tile)
    await vi.waitFor(
      () => {
        expect([ctx.player.x, ctx.player.y]).toEqual([10, 9]);
        expect([silver.x, silver.y, silver.direction]).toEqual([9, 9, 'RIGHT']);
      },
      { timeout: 5000, interval: 25 }
    );

    // Advance pre-battle dialogue -> battle starts
    ctx.advanceDialogue();
    expect(ctx.battleCalls).toHaveLength(1);

    // Simulate winning the battle through the real callback order
    ctx.battleCalls[0].onBattleEnd({ winner: 'PLAYER' });
    ctx.battleCalls[0].onVictory();
    expect(ctx.defeatedTrainers.has('silver_burned')).toBe(true);

    // Advance post-battle dialogue 1 -> hole tile revealed, player drops onto (10,9)
    ctx.advanceDialogue();
    expect(map.tileMap![9 * map.width + 10]).toBe(BURNED_TOWER_HOLE_TILE);
    expect([ctx.player.x, ctx.player.y, ctx.player.direction]).toEqual([10, 9, 'DOWN']);

    // Advance post-battle dialogue 2 -> flags set, warp to B1F (10,9), input unlocked
    ctx.advanceDialogue();
    expect(ctx.storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')).toBe(true);
    expect(ctx.storyFlags.has('EVENT_RIVAL_BURNED_TOWER')).toBe(true);
    expect(ctx.storyFlags.has('EVENT_HOLE_IN_BURNED_TOWER')).toBe(true);
    expect(ctx.warps).toEqual([
      expect.objectContaining({ x: 10, y: 9, targetMapId: 'burned_tower_b1f', targetX: 10, targetY: 9 }),
    ]);
    expect(ctx.isLocked()).toBe(false);

    // Re-stepping onto (11,9) does NOT re-trigger the scene
    ctx.player.x = 12;
    ctx.player.y = 9;
    ctx.player.gridX = 12;
    ctx.player.gridY = 9;
    ctx.player.targetX = 12;
    ctx.player.targetY = 9;
    ctx.player.renderX = 12;
    ctx.player.renderY = 9;
    ctx.player.isMoving = false;
    ctx.player.progress = 0;
    stepOneTileViaTicker(ctx, 11, 9);
    expect(ctx.getTriggerCount()).toBe(1);
  });
});
