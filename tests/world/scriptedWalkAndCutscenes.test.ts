import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Direction, MapData } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { ScriptedWalk, type ScriptedWalkScheduler } from '../../src/world/ScriptedWalk';
import { StoryCutscenes, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { BattleController } from '../../src/battle/BattleController';
import { GuideGentTourController } from '../../src/world/GuideGentTourController';
import { OverworldItemfinderAndNpcStepper } from '../../src/world/OverworldItemfinderAndNpcStepper';
import { createNpcsByMap, GUIDE_GENT_TOUR_LEGS } from '../../src/world/npcData';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { MapManager } from '../../src/world/MapManager';
import { TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

function loadMap(mapId: string): MapData {
  const fullPath = path.resolve(__dirname, '../../public/assets/data/maps', `${mapId}.json`);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function makeWalkableFromMap(mapData: MapData): (x: number, y: number) => boolean {
  return (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= mapData.width || y >= mapData.height) return false;
    const col = mapData.collisionGrid[y * mapData.width + x];
    return col === 0 || col === 2;
  };
}

function makeEntity(id: string, x: number, y: number, direction: Direction = 'DOWN'): GridEntity {
  return {
    id,
    x,
    y,
    gridX: x,
    gridY: y,
    targetX: x,
    targetY: y,
    renderX: x,
    renderY: y,
    direction,
    isMoving: false,
    progress: 0,
    spriteType: 'boy',
  };
}

function createManualScheduler(): {
  schedule: ScriptedWalkScheduler;
  delays: number[];
  flushAll: () => void;
  size: () => number;
} {
  const queue: Array<() => void> = [];
  const delays: number[] = [];
  const schedule: ScriptedWalkScheduler = (cb, ms) => {
    delays.push(ms);
    queue.push(cb);
    return queue.length;
  };
  return {
    schedule,
    delays,
    size: () => queue.length,
    flushAll: () => {
      let guard = 0;
      while (queue.length > 0 && guard++ < 200) {
        queue.shift()!();
      }
    },
  };
}

function clickDialogueUntilClosed(hud: OverworldHUD, doc: MockDocument, maxClicks = 25): void {
  const box = doc.getElementById('dialogue-box');
  expect(box, 'rendered #dialogue-box must exist').toBeTruthy();
  let clicks = 0;
  while (hud.isDialogueOpen() && clicks < maxClicks) {
    box!.click();
    clicks++;
  }
  expect(hud.isDialogueOpen()).toBe(false);
}

describe('ScriptedWalk shared helper & migrated cutscene walk-ups', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let playSfxSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container');
    hud.setTextSpeed('INSTANT');
    playSfxSpy = vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
  });

  afterEach(() => {
    playSfxSpy.mockRestore();
  });

  it('keeps ScriptedWalk pure TypeScript with zero PixiJS or DOM imports', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/world/ScriptedWalk.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]pixi\.js['"]|from\s+['"]@pixi\//);
    expect(src).not.toMatch(/\bdocument\.|\bwindow\./);
  });

  it.each([
    [1, Math.round(GridPhysics.BASE_TRAVERSAL_TIME * 1000)],
    [2, Math.round((GridPhysics.BASE_TRAVERSAL_TIME * 1000) / 2)],
    [3, Math.round((GridPhysics.BASE_TRAVERSAL_TIME * 1000) / 3)],
  ])('respects game speed %ix for step timing and exclamation duration', async (speed, expectedMs) => {
    const actor = makeEntity('npc', 5, 5, 'RIGHT');
    const sched = createManualScheduler();
    const walkPromise = ScriptedWalk.walkPath(actor, ['RIGHT', 'RIGHT'], {
      speed,
      schedule: sched.schedule,
    });
    sched.flushAll();
    expect(await walkPromise).toBe(true);
    expect(sched.delays).toEqual([expectedMs, expectedMs]);
    expect([actor.x, actor.y]).toEqual([7, 5]);
    expect(actor.isMoving).toBe(false);

    const bubble = vi.fn().mockResolvedValue(undefined);
    await ScriptedWalk.showExclamation(
      actor,
      { overworldRenderer: { showExclamationBubble: bubble }, gameClock: { playerSpeed: speed } },
      520
    );
    expect(playSfxSpy).toHaveBeenCalledWith('EXCLAMATION');
    expect(bubble).toHaveBeenCalledWith(actor, Math.round(520 / speed));
  });

  it('stops cleanly before entering a solid tile and aborts cleanly when shouldContinue returns false', async () => {
    const actor = makeEntity('npc', 2, 2, 'RIGHT');
    const sched = createManualScheduler();
    const blockedPromise = ScriptedWalk.walkPath(actor, ['RIGHT', 'RIGHT', 'RIGHT'], {
      schedule: sched.schedule,
      isWalkable: (x) => x < 4,
    });
    sched.flushAll();
    expect(await blockedPromise).toBe(false);
    expect([actor.x, actor.y]).toEqual([3, 2]);
    expect(actor.isMoving).toBe(false);
    expect(actor.progress).toBe(0);

    let active = true;
    const abortPromise = ScriptedWalk.walkPath(actor, ['DOWN', 'DOWN'], {
      schedule: sched.schedule,
      shouldContinue: () => active,
    });
    active = false;
    sched.flushAll();
    expect(await abortPromise).toBe(false);
    expect(actor.isMoving).toBe(false);
    expect(actor.progress).toBe(0);
  });

  it('always releases cutscene lock via withCutsceneLock even if an error is thrown', async () => {
    const locks: boolean[] = [];
    const player = makeEntity('player', 1, 1);
    player.isMoving = true;
    player.progress = 0.7;

    await expect(
      ScriptedWalk.withCutsceneLock(
        (l) => locks.push(l),
        player,
        async () => {
          throw new Error('boom');
        }
      )
    ).rejects.toThrow('boom');

    expect(locks).toEqual([true, false]);
    expect(player.isMoving).toBe(false);
    expect(player.progress).toBe(0);
  });

  it('walks a follower in lockstep onto the leader previous tile', async () => {
    const leader = makeEntity('guide', 5, 5, 'LEFT');
    const follower = makeEntity('player', 6, 5, 'LEFT');
    const sched = createManualScheduler();

    const p = ScriptedWalk.walkPath(leader, ['LEFT', 'UP'], {
      follower,
      schedule: sched.schedule,
    });
    sched.flushAll();
    expect(await p).toBe(true);
    expect([leader.x, leader.y]).toEqual([4, 4]);
    expect([follower.x, follower.y]).toEqual([4, 5]);
    expect(leader.isMoving).toBe(false);
    expect(follower.isMoving).toBe(false);
  });

  it('turns entities to face each other across all 4 directions', () => {
    const pairs: Array<[number, number, Direction, Direction]> = [
      [5, 5, 'RIGHT', 'LEFT'],
      [3, 5, 'LEFT', 'RIGHT'],
      [4, 6, 'DOWN', 'UP'],
      [4, 4, 'UP', 'DOWN'],
    ];
    for (const [tx, ty, expectedActor, expectedTarget] of pairs) {
      const a = makeEntity('a', 4, 5);
      const b = makeEntity('b', tx, ty);
      ScriptedWalk.faceEachOther(a, b);
      expect(a.direction).toBe(expectedActor);
      expect(b.direction).toBe(expectedTarget);
    }
  });

  it('animates smooth progress interpolation via requestAnimationFrame when no custom scheduler is passed', async () => {
    const origRaf = globalThis.requestAnimationFrame;
    const origPerfNow = globalThis.performance.now.bind(globalThis.performance);
    let now = 0;
    const callbacks: FrameRequestCallback[] = [];
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      callbacks.push(cb);
      return callbacks.length;
    }) as any;

    try {
      const actor = makeEntity('npc', 2, 2, 'RIGHT');
      const walkPromise = ScriptedWalk.walkPath(actor, ['RIGHT'], { speed: 1 });
      expect(actor.isMoving).toBe(true);

      // Mid-step frame (120ms of 240ms)
      now = 120;
      callbacks.shift()!(now);
      expect(actor.progress).toBeCloseTo(0.5, 2);
      expect(actor.renderX).toBeCloseTo(2.5, 2);
      expect(actor.isMoving).toBe(true);

      // Final frame (240ms)
      now = 240;
      callbacks.shift()!(now);
      expect(await walkPromise).toBe(true);
      expect(actor.x).toBe(3);
      expect(actor.renderX).toBe(3);
      expect(actor.isMoving).toBe(false);
      expect(actor.progress).toBe(0);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      vi.spyOn(globalThis.performance, 'now').mockImplementation(origPerfNow);
    }
  });

async function flushAsyncAndSchedule(sched: ReturnType<typeof createManualScheduler>, turns = 6): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
    sched.flushAll();
  }
}

function createSceneCtx(
  hud: OverworldHUD,
  mapId: string,
  playerX: number,
  playerY: number,
  speed: number = 2
): {
  ctx: StoryCutsceneContext;
  sched: ReturnType<typeof createManualScheduler>;
  locks: boolean[];
  showBubble: ReturnType<typeof vi.fn>;
  battleCalls: any[];
} {
  const mapData = loadMap(mapId);
  const isWalkable = makeWalkableFromMap(mapData);
  const sched = createManualScheduler();
  const locks: boolean[] = [];
  const battleCalls: any[] = [];
  const showBubble = vi.fn().mockResolvedValue(undefined);
  const npcsByMap = createNpcsByMap();

  const ctx: StoryCutsceneContext = {
    player: makeEntity('player', playerX, playerY, 'RIGHT'),
    storyFlags: new TrackedStoryFlagSet(),
    defeatedTrainers: new Set<string>(),
    playerParty: [],
    rivalName: 'SILVER',
    playerName: 'GOLD',
    audioManager: {
      playBattleBgm: vi.fn(),
      restoreOverworldBgm: vi.fn(),
      playSfx: vi.fn(),
    } as any,
    overworldRenderer: {
      showExclamationBubble: showBubble,
      showEmotionBubble: showBubble,
    } as any,
    overworldHUD: hud,
    npcsByMap,
    gameClock: { playerSpeed: speed, battleSpeed: 1 },
    mapManager: {
      isWalkableInBounds: isWalkable,
      isWalkable,
    } as any,
    roamingManager: {} as any,
    triggerBattle: (_lead, opts) => {
      battleCalls.push(opts);
    },
    buildTrainerTeamInstances: () => [{ speciesId: 'rattata', level: 5 } as any],
    handleTrainerDefeatRewards: vi.fn(),
    saveCurrentGame: vi.fn(),
    setCutsceneLocked: (l) => locks.push(l),
    schedule: sched.schedule,
  };
  return { ctx, sched, locks, showBubble, battleCalls };
}

  it('trainer spotting: shows !, walks tile-by-tile, faces player, unlocks input', async () => {
    const { ctx, sched, locks, showBubble, battleCalls } = createSceneCtx(hud, 'route_29', 20, 10, 2);
    const trainer: GridEntity = {
      ...makeEntity('test_trainer', 17, 10, 'RIGHT'),
      trainerId: 'test_trainer',
      speaker: 'YOUNGSTER',
      trainerPokemon: { speciesId: 'rattata', level: 4 },
      challengePages: ['Hey! Battle me!'],
    };
    const seq = BattleController.runTrainerSightSequence(trainer, ctx);
    await flushAsyncAndSchedule(sched);
    await seq;
    expect(showBubble).toHaveBeenCalledWith(trainer, Math.round(520 / 2));
    expect(trainer.x).toBe(19);
    expect(trainer.y).toBe(10);
    expect(ctx.player.direction).toBe('LEFT');
    expect(hud.isDialogueOpen()).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    expect(locks[0]).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
    expect(battleCalls).toHaveLength(1);
  });

  it('Slowpoke Well grunt intercept: shows !, walks Manhattan path, faces player, unlocks input', async () => {
    const { ctx, sched, locks, showBubble, battleCalls } = createSceneCtx(hud, 'slowpoke_well_b1f', 14, 9, 2);
    const grunt = ctx.npcsByMap.slowpoke_well_b1f.find((n) => n.id === 'rocket_grunt_1')!;
    grunt.x = 14;
    grunt.y = 7;
    const seq = StoryCutscenes.triggerSlowpokeWellGruntIntercept(grunt, ctx);
    await flushAsyncAndSchedule(sched);
    await seq;
    expect(showBubble).toHaveBeenCalled();
    expect(grunt.y).toBe(8);
    expect(grunt.direction).toBe('DOWN');
    expect(ctx.player.direction).toBe('UP');
    expect(hud.isDialogueOpen()).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    expect(locks[locks.length - 1]).toBe(false);
    expect(battleCalls).toHaveLength(1);
  });

  it('Azalea rival ambush: walks in, faces player, fights, walks away LEFT, unlocks input', () => {
    const { ctx, sched, locks, showBubble, battleCalls } = createSceneCtx(hud, 'azalea_town', 4, 10, 2);
    StoryCutscenes.triggerAzaleaRivalAmbush(ctx);
    expect(showBubble).toHaveBeenCalled();
    const rival = ctx.npcsByMap.azalea_town.find((n) => n.id === 'azalea_rival_cutscene')!;
    expect(rival.x).toBeGreaterThan(4);
    sched.flushAll();
    expect(rival.x).toBe(5);
    expect(rival.direction).toBe('LEFT');
    expect(ctx.player.direction).toBe('RIGHT');
    expect(hud.isDialogueOpen()).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    expect(battleCalls).toHaveLength(1);
    battleCalls[0].onVictory();
    clickDialogueUntilClosed(hud, doc);
    sched.flushAll();
    expect(ctx.npcsByMap.azalea_town.some((n) => n.id === 'azalea_rival_cutscene')).toBe(false);
    expect(ctx.storyFlags.has('azalea_rival_defeated')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('Cherrygrove rival ambush: walks in, fights, shoves player DOWN, walks away LEFT, unlocks input', () => {
    const { ctx, sched, locks, showBubble, battleCalls } = createSceneCtx(hud, 'cherrygrove_city', 37, 6, 2);
    StoryCutscenes.triggerCherrygroveRivalAmbush(ctx);
    expect(showBubble).toHaveBeenCalled();
    sched.flushAll();
    expect(hud.isDialogueOpen()).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    expect(battleCalls).toHaveLength(1);
    battleCalls[0].onVictory();
    clickDialogueUntilClosed(hud, doc);
    expect(ctx.player.y).toBe(7);
    sched.flushAll();
    expect(ctx.npcsByMap.cherrygrove_city.some((n) => n.id === 'cherrygrove_rival_cutscene')).toBe(false);
    expect(ctx.storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });

  // Every walkable tile the ambush radius covers, from the real 1F collision grid.
  const bt1fMap = loadMap('burned_tower_1f');
  const bt1fZone: Array<[number, number]> = [];
  for (let y = 0; y < bt1fMap.height; y++) {
    for (let x = 0; x < bt1fMap.width; x++) {
      const d = Math.abs(x - 10) + Math.abs(y - 10);
      if (d > 0 && d <= 2 && makeWalkableFromMap(bt1fMap)(x, y)) bt1fZone.push([x, y]);
    }
  }

  it.each(bt1fZone)('Burned Tower fall from (%i,%i): clicks through to B1F (10,9), rival walks only on canonical (11,9)', (px, py) => {
    const { ctx, sched, locks, battleCalls } = createSceneCtx(hud, 'burned_tower_1f', px, py, 2);
    const warps: any[] = [];
    const mm = new MapManager();
    mm.registerMap(bt1fMap);
    mm.setCurrentMap('burned_tower_1f');
    ctx.mapManager = mm;
    ctx.executeWarpTransition = (w) => { warps.push(w); };
    const silver = ctx.npcsByMap.burned_tower_1f.find((n) => n.id === 'silver_burned')!;

    StoryCutscenes.triggerBurnedTowerRivalBattle(ctx);
    sched.flushAll();
    clickDialogueUntilClosed(hud, doc);
    // Same order and shape as BattleSessionController on a won battle.
    battleCalls[0].onBattleEnd({ winner: 'PLAYER' });
    battleCalls[0].onVictory();
    expect(locks[locks.length - 1]).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    sched.flushAll();

    expect(warps).toHaveLength(1);
    expect(warps[0]).toMatchObject({ targetMapId: 'burned_tower_b1f', targetX: 10, targetY: 9 });
    expect([ctx.player.x, ctx.player.y]).toEqual([10, 9]);
    // Per maps__BurnedTower1F.asm: on (11,9) rival steps RIGHT from (8,9) to (9,9); otherwise stays at (8,9).
    const expectedSilver = px === 11 && py === 9 ? [9, 9] : [8, 9];
    expect([silver.x, silver.y]).toEqual(expectedSilver);
    expect(ctx.storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('Burned Tower 1F rival battle: faces player, stays in place after victory, unlocks input', () => {
    const { ctx, sched, locks, showBubble, battleCalls } = createSceneCtx(hud, 'burned_tower_1f', 10, 10, 2);
    const silver = ctx.npcsByMap.burned_tower_1f.find((n) => n.id === 'silver_burned')!;
    silver.x = 9;
    silver.y = 10;
    StoryCutscenes.triggerBurnedTowerRivalBattle(ctx);
    expect(showBubble).toHaveBeenCalled();
    expect(hud.isDialogueOpen()).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    battleCalls[0].onVictory();
    clickDialogueUntilClosed(hud, doc);
    sched.flushAll();
    expect([silver.x, silver.y]).toEqual([9, 10]);
    expect(silver.direction).toBe('RIGHT');
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('Guide Gent escort tour: walks all 6 legs on walkable cherrygrove_city tiles and unlocks input', async () => {
    const { ctx, sched, locks } = createSceneCtx(hud, 'cherrygrove_city', 31, 6, 3);
    const guide = ctx.npcsByMap.cherrygrove_city.find((n) => n.id === 'cg_guide_gent')!;
    guide.x = 32;
    guide.y = 6;
    const tourPromise = GuideGentTourController.runGuideGentWalkingTour(guide, ctx);
    await flushAsyncAndSchedule(sched);
    await tourPromise;

    for (let leg = 0; leg < 5; leg++) {
      expect(hud.isDialogueOpen()).toBe(true);
      clickDialogueUntilClosed(hud, doc);
      await flushAsyncAndSchedule(sched);
    }
    expect(ctx.storyFlags.has('GUIDE_GENT_TOUR_COMPLETED')).toBe(true);
    expect(ctx.storyFlags.has('has_map_card')).toBe(true);
    expect([guide.x, guide.y]).toEqual([GUIDE_GENT_TOUR_LEGS[5].guideEnd.x, GUIDE_GENT_TOUR_LEGS[5].guideEnd.y]);
    expect(ctx.npcsByMap.cherrygrove_city.some((n) => n.id === 'cg_guide_gent')).toBe(false);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('Team Rocket Base B1F security camera grunt: triggers on (24,2), opens dialogue, unlocks input', () => {
    const mapData = loadMap('team_rocket_base_b1f');
    const { ctx, locks } = createSceneCtx(hud, 'team_rocket_base_b1f', 24, 2, 2);
    const handled = OverworldItemfinderAndNpcStepper.handleRocketAndMahoganyStepEvents(
      { x: 24, y: 2 },
      mapData,
      {
        player: ctx.player,
        storyFlags: ctx.storyFlags,
        overworldHUD: hud,
        saveCurrentGame: vi.fn(),
        defeatedTrainers: ctx.defeatedTrainers,
        getActiveMapNpcs: () => [],
        triggerSlowpokeWellGruntIntercept: async () => {},
        npcsByMap: ctx.npcsByMap,
        audioManager: ctx.audioManager,
        setCutsceneLocked: ctx.setCutsceneLocked,
        triggerBattle: ctx.triggerBattle,
      } as any
    );
    expect(handled).toBe(true);
    expect(hud.isDialogueOpen()).toBe(true);
    clickDialogueUntilClosed(hud, doc);
    expect(ctx.storyFlags.has('EVENT_SECURITY_CAMERA_1')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });
});
