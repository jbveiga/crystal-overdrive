import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { BattleController } from '../../src/battle/BattleController';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { createNpcsByMap } from '../../src/world/npcData';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import type { StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { Direction, MapData } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

function loadMapJson(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8')) as MapData;
}

function makePlayer(x: number, y: number, direction: Direction = 'DOWN'): GridEntity {
  return {
    id: 'player',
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
    isPlayer: true,
  };
}

function createManualScheduler() {
  const queue: Array<() => void> = [];
  return {
    schedule: (cb: () => void, _delayMs: number) => {
      queue.push(cb);
    },
    drain: async () => {
      let guard = 0;
      while (guard++ < 40) {
        await Promise.resolve();
        await Promise.resolve();
        if (queue.length === 0) break;
        const next = queue.shift()!;
        next();
      }
    },
  };
}

function pressEnterToCloseDialogue(hud: OverworldHUD, keyListeners: Function[]): void {
  let guard = 0;
  while (hud.isDialogueOpen() && guard++ < 20) {
    const evt = {
      type: 'keydown',
      code: 'Enter',
      key: 'Enter',
      repeat: false,
      preventDefault: () => {},
      stopPropagation: () => {},
    };
    for (const fn of [...keyListeners]) {
      fn(evt);
    }
  }
}

describe('Trainer sight cutscene unlock & blackout respawn loading', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let hud: OverworldHUD;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {});
    hud.setTextSpeed('FAST');
    hud.show();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Sprout Tower 1F: Sage Chow spotting player at (3,2) walks to (3,3), opens dialogue, releases lock and starts battle on Enter', async () => {
    const mapManager = new MapManager();
    const sprout1f = loadMapJson('sprout_tower_1f');
    mapManager.registerMap(sprout1f);
    mapManager.setCurrentMap('sprout_tower_1f');

    const npcsByMap = createNpcsByMap();
    const sageChow = npcsByMap.sprout_tower_1f.find((n) => n.id === 'sage_chow')!;
    expect(sageChow).toBeDefined();
    expect(sageChow.x).toBe(3);
    expect(sageChow.y).toBe(5);
    expect(sageChow.direction).toBe('UP');
    expect(sageChow.visionRange).toBe(4);

    const player = makePlayer(3, 2, 'LEFT');
    const defeatedTrainers = new Set<string>();
    const spotted = GridPhysics.checkTrainerLineOfSight(
      player,
      npcsByMap.sprout_tower_1f,
      defeatedTrainers,
      mapManager.getTileType
    );
    expect(spotted).toBe(sageChow);

    let locked = false;
    const battleCalls: any[] = [];
    const sched = createManualScheduler();
    const ctx: StoryCutsceneContext = {
      player,
      storyFlags: new Set<string>(),
      defeatedTrainers,
      playerParty: [],
      rivalName: 'SILVER',
      playerName: 'ASH',
      audioManager: {} as any,
      overworldRenderer: { showExclamationBubble: vi.fn(async () => {}) } as any,
      overworldHUD: hud,
      npcsByMap,
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      mapManager: mapManager as any,
      roamingManager: {} as any,
      triggerBattle: (_lead, opts) => {
        battleCalls.push(opts);
      },
      buildTrainerTeamInstances: (t) => BattleController.buildTrainerTeamInstances(t),
      handleTrainerDefeatRewards: vi.fn(),
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: (l) => {
        locked = l;
      },
      schedule: sched.schedule,
    };

    const seq = BattleController.runTrainerSightSequence(sageChow, ctx);
    await sched.drain();
    await seq;

    expect(sageChow.x).toBe(3);
    expect(sageChow.y).toBe(3);
    expect(sageChow.direction).toBe('UP');
    expect(player.direction).toBe('DOWN');
    expect(locked).toBe(true);
    expect(hud.isDialogueOpen()).toBe(true);

    pressEnterToCloseDialogue(hud, keyListeners);

    expect(hud.isDialogueOpen()).toBe(false);
    expect(locked).toBe(false);
    expect(battleCalls).toHaveLength(1);
    expect(battleCalls[0].trainerTeam).toHaveLength(3);

    // Already beaten: Sage Chow does not spot or lock the player again
    const spottedAfter = GridPhysics.checkTrainerLineOfSight(
      player,
      npcsByMap.sprout_tower_1f,
      defeatedTrainers,
      mapManager.getTileType
    );
    expect(spottedAfter).toBeNull();
    expect(locked).toBe(false);
  });

  it('runTrainerSightSequence releases cutscene lock if openDialogue throws or fails to open', async () => {
    const mapManager = new MapManager();
    mapManager.registerMap(loadMapJson('sprout_tower_1f'));
    mapManager.setCurrentMap('sprout_tower_1f');

    const npcsByMap = createNpcsByMap();
    const sageChow = npcsByMap.sprout_tower_1f.find((n) => n.id === 'sage_chow')!;
    const player = makePlayer(3, 2, 'LEFT');

    let locked = false;
    const sched = createManualScheduler();
    const failingHud = {
      openDialogue: () => {
        throw new Error('HUD unavailable');
      },
      isDialogueOpen: () => false,
    };
    const ctx: StoryCutsceneContext = {
      player,
      storyFlags: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      playerParty: [],
      rivalName: 'SILVER',
      playerName: 'ASH',
      audioManager: {} as any,
      overworldRenderer: { showExclamationBubble: vi.fn(async () => {}) } as any,
      overworldHUD: failingHud as any,
      npcsByMap,
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      mapManager: mapManager as any,
      roamingManager: {} as any,
      triggerBattle: vi.fn(),
      buildTrainerTeamInstances: () => [],
      handleTrainerDefeatRewards: vi.fn(),
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: (l) => {
        locked = l;
      },
      schedule: sched.schedule,
    };

    const seq = BattleController.runTrainerSightSequence(sageChow, ctx);
    await sched.drain();
    await expect(seq).rejects.toThrow('HUD unavailable');
    expect(locked).toBe(false);
  });

  it('respawnAtLastPokecenter loads new_bark_town (and evicted PokeCenter) instead of throwing Map not found', async () => {
    const mapManager = new MapManager();
    const allMapFiles = fs
      .readdirSync(MAPS_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .slice(0, 20);

    // Load enough maps so new_bark_town is evicted when we register more than MAX_RESIDENT_MAPS
    mapManager.registerMap(loadMapJson('new_bark_town'));
    for (const file of allMapFiles) {
      const id = file.replace(/\.json$/, '');
      if (id === 'new_bark_town' || id === 'sprout_tower_1f') continue;
      mapManager.registerMap(loadMapJson(id));
    }
    mapManager.registerMap(loadMapJson('sprout_tower_1f'));
    mapManager.setCurrentMap('sprout_tower_1f');
    // Ensure eviction drops new_bark_town from memory
    mapManager.evictDistantMaps('sprout_tower_1f', 16);
    expect(mapManager.getMap('new_bark_town')).toBeUndefined();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url: any) => {
        const m = String(url).match(/maps\/([^/]+)\.json$/);
        if (!m) return { ok: false } as Response;
        const mapId = m[1];
        const filePath = path.join(MAPS_DIR, `${mapId}.json`);
        if (!fs.existsSync(filePath)) return { ok: false } as Response;
        const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return { ok: true, json: async () => json } as Response;
      });

    try {
      const player = makePlayer(3, 2, 'DOWN');
      let locked = true;
      const ctx: any = {
        mapManager,
        player,
        overworldRenderer: {
          ensureMapTilesLoaded: vi.fn(async () => {}),
          renderMap: vi.fn(),
        },
        overworldHUD: {
          updateRouteName: vi.fn(),
          show: vi.fn(),
          playFieldRestAnimation: vi.fn((cb) => cb?.()),
          playHealingAnimation: vi.fn((_n, cb) => cb?.()),
          showToast: vi.fn(),
        },
        overworldItemManager: {
          getActiveItemBalls: () => [],
          getFruitTreesForMap: () => [],
          getHarvestedTreeIds: () => [],
        },
        storyFlags: new Set<string>(),
        detectChosenStarterSpecies: () => null,
        playerParty: [],
        saveCurrentGame: vi.fn(async () => {}),
        setCutsceneLocked: (l: boolean) => {
          locked = l;
        },
      };

      await OverworldWarpAndMapTransitionController.respawnAtLastPokecenter(
        ctx,
        { mapId: 'new_bark_town', x: 13, y: 6 },
        { playMapBgm: vi.fn() },
        { resume: vi.fn() },
        vi.fn()
      );

      expect(mapManager.getCurrentMap()?.id).toBe('new_bark_town');
      expect(player.x).toBe(13);
      expect(player.y).toBe(6);
      expect(locked).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('dataset-wide: every trainer sight sequence from every sight-line tile releases lock and starts battle', async () => {
    const npcsByMap = createNpcsByMap();
    const failures: string[] = [];
    let checked = 0;

    for (const [mapId, npcs] of Object.entries(npcsByMap)) {
      const mapPath = path.join(MAPS_DIR, `${mapId}.json`);
      if (!fs.existsSync(mapPath)) continue;
      const mapData = loadMapJson(mapId);

      const mapManager = new MapManager();
      mapManager.registerMap(mapData);
      mapManager.setCurrentMap(mapId);

      for (const baseTrainer of npcs) {
        const hasRoster = Boolean(
          baseTrainer.trainerPokemon ||
            (baseTrainer.trainerTeam && baseTrainer.trainerTeam.length > 0) ||
            ((baseTrainer as any).team && (baseTrainer as any).team.length > 0)
        );
        if (!baseTrainer.trainerId || !hasRoster || !baseTrainer.visionRange || baseTrainer.visionRange <= 0) {
          continue;
        }

        const delta = GridPhysics.getDirectionDelta(baseTrainer.direction);
        for (let dist = 1; dist <= baseTrainer.visionRange; dist++) {
          const px = baseTrainer.x + delta.dx * dist;
          const py = baseTrainer.y + delta.dy * dist;
          if (px < 0 || px >= mapData.width || py < 0 || py >= mapData.height) break;

          const trainer: GridEntity = {
            ...baseTrainer,
            targetX: baseTrainer.x,
            targetY: baseTrainer.y,
            renderX: baseTrainer.x,
            renderY: baseTrainer.y,
            isMoving: false,
            progress: 0,
          };
          const player = makePlayer(px, py, 'DOWN');
          const defeatedTrainers = new Set<string>();
          if (GridPhysics.checkTrainerLineOfSight(player, [trainer], defeatedTrainers, mapManager.getTileType) !== trainer) {
            continue;
          }

          checked++;
          let locked = false;
          const battleCalls: any[] = [];
          const sched = createManualScheduler();
          const ctx: StoryCutsceneContext = {
            player,
            storyFlags: new Set<string>(),
            defeatedTrainers,
            playerParty: [],
            rivalName: 'SILVER',
            playerName: 'ASH',
            audioManager: {} as any,
            overworldRenderer: { showExclamationBubble: vi.fn(async () => {}) } as any,
            overworldHUD: hud,
            npcsByMap: { [mapId]: [trainer] },
            gameClock: { playerSpeed: 1, battleSpeed: 1 },
            mapManager: mapManager as any,
            roamingManager: {} as any,
            triggerBattle: (_lead, opts) => {
              battleCalls.push(opts);
            },
            buildTrainerTeamInstances: (t) => BattleController.buildTrainerTeamInstances(t),
            handleTrainerDefeatRewards: vi.fn(),
            saveCurrentGame: vi.fn(),
            setCutsceneLocked: (l) => {
              locked = l;
            },
            schedule: sched.schedule,
          };

          const seq = BattleController.runTrainerSightSequence(trainer, ctx);
          await sched.drain();
          await seq;

          if (!hud.isDialogueOpen()) {
            failures.push(`${mapId}/${trainer.id}@(${px},${py}): dialogue did not open`);
            continue;
          }
          pressEnterToCloseDialogue(hud, keyListeners);

          if (locked) {
            failures.push(`${mapId}/${trainer.id}@(${px},${py}): cutscene lock not released`);
          }
          if (battleCalls.length !== 1) {
            failures.push(`${mapId}/${trainer.id}@(${px},${py}): expected 1 battle, got ${battleCalls.length}`);
          }
        }
      }
    }

    expect(checked).toBeGreaterThan(200);
    expect(failures).toEqual([]);
  });
});
