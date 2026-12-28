import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Direction, MapData } from '../../src/types/game';
import { ScriptedWalk } from '../../src/world/ScriptedWalk';
import { StoryCutscenes, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { MapManager } from '../../src/world/MapManager';
import { createNpcsByMap } from '../../src/world/npcData';
import { TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

function loadMap(mapId: string): MapData {
  const fullPath = path.resolve(__dirname, '../../public/assets/data/maps', `${mapId}.json`);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function readOriginalCherrygroveCoords(): Array<{ x: number; y: number; label: string }> {
  const asm = fs.readFileSync(
    path.resolve(__dirname, '../../scripts/pokecrystal_raw/maps__CherrygroveCity.asm'),
    'utf8'
  );
  const out: Array<{ x: number; y: number; label: string }> = [];
  const re = /coord_event\s+(\d+),\s*(\d+),\s*SCENE_CHERRYGROVECITY_MEET_RIVAL,\s*(\w+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(asm)) !== null) {
    out.push({ x: Number(m[1]), y: Number(m[2]), label: m[3] });
  }
  return out;
}

function makeEntity(id: string, x: number, y: number, direction: Direction = 'RIGHT'): GridEntity {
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

function installRafStub() {
  const origRaf = globalThis.requestAnimationFrame;
  const origPerfNow = globalThis.performance.now.bind(globalThis.performance);
  let now = 0;
  const callbacks: FrameRequestCallback[] = [];
  const perfSpy = vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    callbacks.push(cb);
    return callbacks.length;
  }) as typeof requestAnimationFrame;

  const flushFrames = async (maxTicks = 400): Promise<void> => {
    let ticks = 0;
    while (ticks < maxTicks) {
      await Promise.resolve();
      if (callbacks.length === 0) break;
      now += 300;
      const batch = callbacks.splice(0, callbacks.length);
      for (const cb of batch) cb(now);
      ticks++;
    }
  };

  const restore = () => {
    globalThis.requestAnimationFrame = origRaf;
    perfSpy.mockRestore();
    void origPerfNow;
  };

  return { flushFrames, restore };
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

describe('ScriptedWalk real-time onComplete & Cherrygrove rival ambush', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let playSfxSpy: ReturnType<typeof vi.spyOn>;
  let raf: ReturnType<typeof installRafStub>;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container');
    hud.setTextSpeed('INSTANT');
    playSfxSpy = vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
    raf = installRafStub();
  });

  afterEach(() => {
    raf.restore();
    playSfxSpy.mockRestore();
  });

  it('real-time walkPath (no schedule) calls onComplete(false) on a blocked step', async () => {
    const actor = makeEntity('npc', 2, 2, 'RIGHT');
    const onComplete = vi.fn();
    const walkPromise = ScriptedWalk.walkPath(actor, ['RIGHT', 'RIGHT', 'RIGHT'], {
      speed: 1,
      isWalkable: (x) => x < 4,
      onComplete,
    });
    await raf.flushFrames();
    expect(await walkPromise).toBe(false);
    expect([actor.x, actor.y]).toEqual([3, 2]);
    expect(actor.isMoving).toBe(false);
    expect(actor.progress).toBe(0);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(false);
  });

  it('real-time walkPath (no schedule) calls onComplete(false) when shouldContinue returns false', async () => {
    const actor = makeEntity('npc', 2, 2, 'RIGHT');
    const onComplete = vi.fn();
    let keepGoing = true;
    const walkPromise = ScriptedWalk.walkPath(actor, ['RIGHT', 'RIGHT'], {
      speed: 1,
      shouldContinue: () => keepGoing,
      onComplete,
    });
    keepGoing = false;
    await raf.flushFrames();
    expect(await walkPromise).toBe(false);
    expect(actor.isMoving).toBe(false);
    expect(actor.progress).toBe(0);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(false);
  });

  it('every walkable path in Cherrygrove from Route 30 to east exit passes (33,6) or (33,7)', () => {
    const cg = loadMap('cherrygrove_city');
    const r30 = loadMap('route_30');
    const isWalk = (m: MapData, x: number, y: number) => {
      if (x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
      const c = m.collisionGrid[y * m.width + x];
      return c === 0 || c === 2;
    };
    // Confirm Route 30 connects west of x=33 (offset=10)
    const entryXs: number[] = [];
    for (let x = 0; x < r30.width; x++) {
      if (isWalk(r30, x, r30.height - 1) && isWalk(cg, x + 10, 0)) entryXs.push(x + 10);
    }
    expect(entryXs.length).toBeGreaterThan(0);
    expect(entryXs.every((x) => x < 33)).toBe(true);

    // Confirm rows 4 and 5 at x=32..39 are solid so east Route 30 area cannot bypass x=33
    for (const y of [4, 5]) {
      for (let x = 32; x <= 39; x++) {
        expect(isWalk(cg, x, y)).toBe(false);
      }
    }
  });

  const origCoords = readOriginalCherrygroveCoords();

  it.each(origCoords)(
    'real ticker trigger at original ($x, $y) [$label] runs real-time ambush to completion and unlocks',
    async ({ x, y }) => {
      const cg = loadMap('cherrygrove_city');
      const mapManager = new MapManager();
      mapManager.registerMap(cg);
      mapManager.setCurrentMap('cherrygrove_city');

      const storyFlags = new TrackedStoryFlagSet(['HAS_MYSTERY_EGG']);
      const npcsByMap = createNpcsByMap();
      const player = makeEntity('player', x - 1, y, 'RIGHT');
      // Place player mid-step onto (x, y) so GridPhysics finishes the step on this tick.
      player.isMoving = true;
      player.targetX = x;
      player.targetY = y;
      player.progress = 0.99;

      const locks: boolean[] = [];
      let locked = false;
      const battleCalls: any[] = [];
      const setCutsceneLocked = (v: boolean) => {
        locked = v;
        locks.push(v);
      };

      // Deliberately NO `schedule` — exercises real-time requestAnimationFrame walkPath branch.
      const cutsceneCtx: StoryCutsceneContext = {
        player,
        storyFlags,
        defeatedTrainers: new Set(),
        playerParty: [],
        rivalName: 'SILVER',
        playerName: 'GOLD',
        audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn(), playSfx: vi.fn() } as any,
        overworldRenderer: { showExclamationBubble: vi.fn(), showEmotionBubble: vi.fn() } as any,
        overworldHUD: hud,
        npcsByMap,
        gameClock: { playerSpeed: 1, battleSpeed: 1 },
        mapManager,
        roamingManager: {} as any,
        triggerBattle: (_lead, opts) => battleCalls.push(opts),
        buildTrainerTeamInstances: () => [],
        handleTrainerDefeatRewards: vi.fn(),
        saveCurrentGame: vi.fn(),
        setCutsceneLocked,
      };

      OverworldTickerCoordinator.updateOverworldTick(0.05, {
        getGameState: () => 'OVERWORLD',
        isCutsceneLocked: () => locked,
        player,
        mapManager,
        gameClock: {
          tick: (d: number) => ({ dtWorld: d, dtPlayer: d }),
          getTimeOfDay: () => 'DAY',
          playerSpeed: 1,
        },
        overworldRenderer: {
          updateAmbientLighting: vi.fn(),
          setCaveLighting: vi.fn(),
          updateSprites: vi.fn(),
          updateCamera: vi.fn(),
        },
        overworldHUD: {
          setPlayerDirection: vi.fn(),
          getHeldDirection: () => null,
          consumePendingTouchTurnDirection: () => null,
          isDialogueOpen: () => hud.isDialogueOpen(),
        },
        getActiveMapNpcs: (id: string) => npcsByMap[id] || [],
        populateWorldNpcs: vi.fn(),
        handleMapTransition: vi.fn(),
        executeWarpTransition: vi.fn(),
        runTrainerSightSequence: vi.fn(),
        triggerSlowpokeWellGruntIntercept: vi.fn(),
        triggerBeastsAwakeningCutscene: vi.fn(),
        triggerBurnedTowerRivalBattle: vi.fn(),
        triggerCherrygroveRivalAmbush: () => StoryCutscenes.triggerCherrygroveRivalAmbush(cutsceneCtx),
        triggerAzaleaRivalAmbush: vi.fn(),
        triggerOlivineRivalConfrontation: vi.fn(),
        saveCurrentGame: vi.fn(),
        triggerWildEncounter: vi.fn(),
        addPlayTimeDelta: vi.fn(),
        overworldItemManager: { isTileBlockedByItem: () => false },
        storyFlags,
        itemfinderHUD: { update: vi.fn() },
        dayCareManager: { onStep: vi.fn() },
        playerParty: [],
        seenSpecies: new Set(),
        defeatedTrainers: new Set(),
        roamingManager: {},
        inventory: { balls: {}, items: {}, tms: [] },
        bugContestManager: { isActive: () => false },
      } as any);

      expect(locked).toBe(true);
      const rival = npcsByMap.cherrygrove_city.find((n) => n.id === 'cherrygrove_rival_cutscene')!;
      expect(rival).toBeDefined();

      await raf.flushFrames();
      expect(hud.isDialogueOpen()).toBe(true);

      clickDialogueUntilClosed(hud, doc);
      expect(battleCalls).toHaveLength(1);

      battleCalls[0].onVictory();
      clickDialogueUntilClosed(hud, doc);
      expect(player.y).toBe(y + 1);

      await raf.flushFrames();
      // Original exit endpoint: (34, y) + LEFT×4 + UP×2 + LEFT×2 = (28, y - 2)
      expect([rival.x, rival.y]).toEqual([28, y - 2]);
      expect(npcsByMap.cherrygrove_city.some((n) => n.id === 'cherrygrove_rival_cutscene')).toBe(false);
      expect(storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')).toBe(true);
      expect(locked).toBe(false);
    }
  );

  it.each([37, 38])(
    'direct ambush at east tile (%i, 6) without schedule walks LEFT to x=30, UP×2, LEFT×2 to (28,4)',
    async (px) => {
      const cg = loadMap('cherrygrove_city');
      const mapManager = new MapManager();
      mapManager.registerMap(cg);
      mapManager.setCurrentMap('cherrygrove_city');

      const storyFlags = new TrackedStoryFlagSet(['HAS_MYSTERY_EGG']);
      const npcsByMap = createNpcsByMap();
      const player = makeEntity('player', px, 6, 'RIGHT');
      let locked = false;
      const battleCalls: any[] = [];

      const ctx: StoryCutsceneContext = {
        player,
        storyFlags,
        defeatedTrainers: new Set(),
        playerParty: [],
        rivalName: 'SILVER',
        playerName: 'GOLD',
        audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn(), playSfx: vi.fn() } as any,
        overworldRenderer: { showExclamationBubble: vi.fn(), showEmotionBubble: vi.fn() } as any,
        overworldHUD: hud,
        npcsByMap,
        gameClock: { playerSpeed: 1, battleSpeed: 1 },
        mapManager,
        roamingManager: {} as any,
        triggerBattle: (_lead, opts) => battleCalls.push(opts),
        buildTrainerTeamInstances: () => [],
        handleTrainerDefeatRewards: vi.fn(),
        saveCurrentGame: vi.fn(),
        setCutsceneLocked: (v) => { locked = v; },
      };

      StoryCutscenes.triggerCherrygroveRivalAmbush(ctx);
      const rival = npcsByMap.cherrygrove_city.find((n) => n.id === 'cherrygrove_rival_cutscene')!;
      await raf.flushFrames();
      clickDialogueUntilClosed(hud, doc);
      battleCalls[0].onVictory();
      clickDialogueUntilClosed(hud, doc);
      await raf.flushFrames();

      expect([rival.x, rival.y]).toEqual([28, 4]);
      expect(npcsByMap.cherrygrove_city.some((n) => n.id === 'cherrygrove_rival_cutscene')).toBe(false);
      expect(storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')).toBe(true);
      expect(locked).toBe(false);
    }
  );
});
