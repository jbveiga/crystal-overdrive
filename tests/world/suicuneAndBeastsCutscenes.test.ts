import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { GridEntity, NpcSpriteType } from '../../src/world/GridPhysics';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { RoamingManager } from '../../src/world/RoamingManager';
import { StoryCutscenes, type CutsceneScheduler, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { SuicuneAndBeastsCutscenes } from '../../src/world/SuicuneAndBeastsCutscenes';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

type CutsceneId =
  | 'burned_tower_b1f'
  | 'cianwood_city'
  | 'route_42'
  | 'route_36'
  | 'vermilion_port';

interface CutsceneSpec {
  id: CutsceneId;
  mapFile: string;
  startCoord: { x: number; y: number };
  triggerCoord: { x: number; y: number };
  direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
  prerequisiteFlags: string[];
  guardFlag: string;
  expectedFlags: string[];
  expectedSpeakerAfterTimers: string;
  expectedScheduledDelays: number[];
  totalAnimMs: number;
  spawnedNpcId?: string;
  despawnedNpcIds?: string[];
  invoke: (ctx: StoryCutsceneContext) => void;
}

const CUTSCENE_SPECS: CutsceneSpec[] = [
  {
    id: 'burned_tower_b1f',
    mapFile: 'burned_tower_b1f.json',
    startCoord: { x: 10, y: 7 },
    triggerCoord: { x: 10, y: 6 },
    direction: 'UP',
    prerequisiteFlags: [],
    guardFlag: 'beasts_awakened',
    expectedFlags: ['beasts_awakened', 'EVENT_RELEASED_THE_BEASTS', 'burned_tower_beasts_awakened'],
    expectedSpeakerAfterTimers: 'LEGENDARY BEASTS',
    expectedScheduledDelays: [60, 160, 280, 350, 700, 1100, 80, 180, 280, 120, 260, 40, 100, 170, 180, 320, 400],
    totalAnimMs: 1500,
    despawnedNpcIds: ['burned_raikou', 'burned_entei', 'beasts', 'eusine_b1f_cutscene'],
    invoke: (ctx) => StoryCutscenes.triggerBeastsAwakeningCutscene(ctx),
  },
  {
    id: 'cianwood_city',
    mapFile: 'cianwood_city.json',
    startCoord: { x: 11, y: 17 },
    triggerCoord: { x: 11, y: 16 },
    direction: 'UP',
    prerequisiteFlags: [],
    guardFlag: 'EVENT_FOUGHT_EUSINE',
    expectedFlags: ['EVENT_SAW_SUICUNE_AT_CIANWOOD_CITY', 'EVENT_FOUGHT_EUSINE'],
    expectedSpeakerAfterTimers: 'SUICUNE',
    expectedScheduledDelays: [600, 400, 500],
    totalAnimMs: 1500,
    spawnedNpcId: 'cianwood_suicune_cutscene',
    invoke: (ctx) => StoryCutscenes.triggerCianwoodSuicuneAndEusine(ctx),
  },
  {
    id: 'route_42',
    mapFile: 'route_42.json',
    startCoord: { x: 23, y: 14 },
    triggerCoord: { x: 24, y: 14 },
    direction: 'RIGHT',
    prerequisiteFlags: [],
    guardFlag: 'EVENT_SAW_SUICUNE_ON_ROUTE_42',
    expectedFlags: ['EVENT_SAW_SUICUNE_ON_ROUTE_42'],
    expectedSpeakerAfterTimers: 'SUICUNE',
    expectedScheduledDelays: [550, 400, 450],
    totalAnimMs: 1400,
    spawnedNpcId: 'route42_suicune_cutscene',
    invoke: (ctx) => StoryCutscenes.triggerRoute42Suicune(ctx),
  },
  {
    id: 'route_36',
    mapFile: 'route_36.json',
    startCoord: { x: 35, y: 11 },
    triggerCoord: { x: 35, y: 10 },
    direction: 'UP',
    prerequisiteFlags: ['beasts_awakened', 'sudowoodo_cleared'],
    guardFlag: 'EVENT_SAW_SUICUNE_ON_ROUTE_36',
    expectedFlags: ['EVENT_SAW_SUICUNE_ON_ROUTE_36'],
    expectedSpeakerAfterTimers: 'SUICUNE',
    expectedScheduledDelays: [550, 400, 450],
    totalAnimMs: 1400,
    spawnedNpcId: 'route36_suicune_cutscene',
    invoke: (ctx) => StoryCutscenes.triggerRoute36Suicune(ctx),
  },
  {
    id: 'vermilion_port',
    mapFile: 'vermilion_port.json',
    startCoord: { x: 12, y: 12 },
    triggerCoord: { x: 12, y: 11 },
    direction: 'UP',
    prerequisiteFlags: [],
    guardFlag: 'EVENT_SAW_SUICUNE_AT_VERMILION_PORT',
    expectedFlags: ['EVENT_SAW_SUICUNE_AT_VERMILION_PORT'],
    expectedSpeakerAfterTimers: 'SUICUNE',
    expectedScheduledDelays: [550, 400, 450],
    totalAnimMs: 1400,
    spawnedNpcId: 'vermilion_port_suicune_cutscene',
    invoke: (ctx) => StoryCutscenes.triggerVermilionPortSuicune(ctx),
  },
];

function loadMap(mapFile: string): MapData {
  const fullPath = path.resolve(__dirname, '../../public/assets/data/maps', mapFile);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function makeEntity(id: string, x: number, y: number, spriteType: NpcSpriteType = 'suicune'): GridEntity {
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
    direction: 'DOWN',
    isMoving: false,
    progress: 0,
    spriteType,
  };
}

function clickDialogueUntilClosed(hud: OverworldHUD, doc: MockDocument, maxClicks = 25): number {
  const box = doc.getElementById('dialogue-box');
  expect(box, 'rendered #dialogue-box must exist').toBeTruthy();
  let clicks = 0;
  while (hud.isDialogueOpen() && clicks < maxClicks) {
    box!.click();
    clicks++;
  }
  expect(hud.isDialogueOpen(), 'dialogue should close after advancing all pages').toBe(false);
  return clicks;
}

describe('SuicuneAndBeastsCutscenes (real map triggers, real OverworldHUD DOM, fake timers & injectable scheduler)', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let playCrySpy: ReturnType<typeof vi.spyOn>;
  let playSfxSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container');
    hud.setTextSpeed('INSTANT');
    playCrySpy = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    playSfxSpy = vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
  });

  afterEach(() => {
    playCrySpy.mockRestore();
    playSfxSpy.mockRestore();
    vi.useRealTimers();
  });

  function createContext(spec: CutsceneSpec, schedule?: CutsceneScheduler) {
    const storyFlags = new Set<string>(spec.prerequisiteFlags);
    const defeatedTrainers = new Set<string>();
    const roamingManager = new RoamingManager();
    const lockHistory: boolean[] = [];
    let cutsceneLocked = false;
    let battleOptions: any = null;
    const saved = { count: 0 };

    const player: GridEntity = {
      ...makeEntity('player', spec.startCoord.x, spec.startCoord.y, 'boy'),
      targetX: spec.triggerCoord.x,
      targetY: spec.triggerCoord.y,
      direction: spec.direction,
      isMoving: true,
      progress: 0.99,
      isPlayer: true,
    };

    const npcsByMap: Record<string, GridEntity[]> = {
      burned_tower_b1f: [
        makeEntity('burned_raikou', 8, 3, 'raikou'),
        makeEntity('beasts', 10, 3, 'suicune'),
        makeEntity('burned_entei', 12, 3, 'entei'),
      ],
      burned_tower_1f: [
        makeEntity('morty_burned', 9, 10, 'morty'),
        makeEntity('eusine', 11, 10, 'eusine'),
        makeEntity('silver_burned', 10, 10, 'silver'),
      ],
      cianwood_city: [],
      route_42: [],
      route_36: [makeEntity('route_36_suicune', 35, 9, 'suicune')],
      vermilion_port: [makeEntity('vermilion_port_suicune', 12, 10, 'suicune')],
    };

    const ctx: StoryCutsceneContext = {
      player,
      playerName: 'GOLD',
      storyFlags,
      defeatedTrainers,
      playerParty: [],
      audioManager: {
        playBattleBgm: vi.fn(),
        restoreOverworldBgm: vi.fn(),
        playMapBgm: vi.fn(),
        playSfx: vi.fn(),
      } as any,
      overworldRenderer: {
        showEmotionBubble: vi.fn(),
      } as any,
      overworldHUD: hud,
      npcsByMap,
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      mapManager: {} as any,
      roamingManager,
      missionManager: { checkStoryFlags: vi.fn() } as any,
      triggerBattle: (_enemy, opts) => {
        battleOptions = opts;
      },
      buildTrainerTeamInstances: () => [],
      handleTrainerDefeatRewards: () => {},
      saveCurrentGame: () => {
        saved.count++;
      },
      setCutsceneLocked: (locked: boolean) => {
        cutsceneLocked = locked;
        lockHistory.push(locked);
      },
      ...(schedule ? { schedule } : {}),
    };

    return {
      ctx,
      storyFlags,
      defeatedTrainers,
      roamingManager,
      lockHistory,
      isLocked: () => cutsceneLocked,
      getBattleOptions: () => battleOptions,
      getSaveCount: () => saved.count,
    };
  }

  function stepPlayerOntoTrigger(spec: CutsceneSpec, ctx: StoryCutsceneContext): void {
    const mapData = loadMap(spec.mapFile);
    const trigger = (id: CutsceneId) => () => {
      if (id === spec.id) spec.invoke(ctx);
    };

    const tickerCtx = {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      player: ctx.player,
      mapManager: {
        getCurrentMap: () => mapData,
        getMap: () => null,
        isCurrentMapOutdoor: () => true,
        getTileType: () => 0,
        isWalkable: () => true,
        checkWarp: () => null,
      },
      gameClock: {
        tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
        getTimeOfDay: () => 'DAY',
      },
      overworldRenderer: {
        updateAmbientLighting: () => {},
        update: () => {},
      },
      overworldHUD: hud,
      getActiveMapNpcs: () => [],
      populateWorldNpcs: () => [],
      handleMapTransition: () => {},
      executeWarpTransition: async () => {},
      runTrainerSightSequence: async () => {},
      triggerSlowpokeWellGruntIntercept: async () => {},
      triggerBeastsAwakeningCutscene: trigger('burned_tower_b1f'),
      triggerBurnedTowerRivalBattle: () => {},
      triggerCherrygroveRivalAmbush: () => {},
      triggerAzaleaRivalAmbush: () => {},
      triggerCianwoodSuicuneAndEusine: trigger('cianwood_city'),
      triggerRoute42Suicune: trigger('route_42'),
      triggerRoute36Suicune: trigger('route_36'),
      triggerVermilionPortSuicune: trigger('vermilion_port'),
      saveCurrentGame: () => {},
      triggerWildEncounter: async () => {},
      addPlayTimeDelta: () => {},
      overworldItemManager: { isSolidObstacle: () => false },
      storyFlags: ctx.storyFlags,
      defeatedTrainers: ctx.defeatedTrainers,
      roamingManager: ctx.roamingManager,
      itemfinderHUD: { isVisible: () => false },
      inventory: { money: 0 },
    };

    OverworldTickerCoordinator.updateOverworldTick(0.1, tickerCtx as any);
  }

  describe('Table-driven full timed execution with default setTimeout scheduler & Vitest fake timers', () => {
    it.each(CUTSCENE_SPECS)(
      '$id runs every step in order from real map trigger, sets flags, and frees player',
      (spec) => {
        const harness = createContext(spec);
        stepPlayerOntoTrigger(spec, harness.ctx);

        // Immediately locked upon stepping onto the trigger tile
        expect(harness.isLocked()).toBe(true);
        expect(harness.lockHistory).toEqual([true]);
        expect(harness.ctx.player.isMoving).toBe(false);
        expect(harness.ctx.player.progress).toBe(0);

        if (spec.id === 'burned_tower_b1f') {
          expect(harness.ctx.player.direction).toBe('UP');
          expect(playSfxSpy).toHaveBeenCalledWith('KEY_ITEM');
          expect(hud.isDialogueOpen()).toBe(true);

          // Advance through initial dialogue via real DOM clicks
          clickDialogueUntilClosed(hud, doc);

          const raikou = harness.ctx.npcsByMap.burned_tower_b1f.find((n) => n.id === 'burned_raikou')!;
          const entei = harness.ctx.npcsByMap.burned_tower_b1f.find((n) => n.id === 'burned_entei')!;
          const suicune = harness.ctx.npcsByMap.burned_tower_b1f.find((n) => n.id === 'beasts')!;

          expect(playCrySpy.mock.calls.map((c) => c[0])).toEqual(['raikou']);
          expect([raikou.x, raikou.y]).toEqual([6, 8]);

          vi.advanceTimersByTime(60);
          expect(raikou.isJumping).toBe(true);
          expect([raikou.renderX, raikou.renderY]).toEqual([7, 5]);
          vi.advanceTimersByTime(100);
          expect(raikou.direction).toBe('DOWN');
          expect([raikou.renderX, raikou.renderY]).toEqual([6, 7]);
          vi.advanceTimersByTime(120);
          expect(raikou.isJumping).toBe(false);
          expect([raikou.renderX, raikou.renderY]).toEqual([6, 8]);

          vi.advanceTimersByTime(70); // t=350
          expect(playCrySpy.mock.calls.map((c) => c[0])).toEqual(['raikou', 'entei']);
          expect([entei.x, entei.y]).toEqual([14, 8]);

          vi.advanceTimersByTime(350); // t=700
          expect(playCrySpy.mock.calls.map((c) => c[0])).toEqual(['raikou', 'entei', 'suicune']);
          expect([suicune.x, suicune.y]).toEqual([10, 4]);
          expect(harness.isLocked()).toBe(true);

          vi.advanceTimersByTime(400); // t=1100
          expect(hud.isDialogueOpen()).toBe(true);
          expect(harness.isLocked()).toBe(true);

          clickDialogueUntilClosed(hud, doc);
          expect([suicune.x, suicune.y]).toEqual([10, 8]);
          expect(harness.ctx.npcsByMap.burned_tower_b1f.some((n) => n.id === 'eusine_b1f_cutscene')).toBe(true);

          vi.advanceTimersByTime(399);
          expect(hud.isDialogueOpen()).toBe(false);
          expect(harness.isLocked()).toBe(true);

          vi.advanceTimersByTime(1);
          expect(hud.isDialogueOpen()).toBe(true);
          clickDialogueUntilClosed(hud, doc);

          expect(harness.roamingManager.areBeastsAwakened()).toBe(true);
          expect(harness.ctx.npcsByMap.burned_tower_1f.length).toBe(0);
          for (const id of spec.despawnedNpcIds || []) {
            expect(harness.ctx.npcsByMap.burned_tower_b1f.some((n) => n.id === id)).toBe(false);
          }
        } else {
          // Suicune sightings must NOT finish before scheduled animation timers elapse
          expect(hud.isDialogueOpen()).toBe(false);
          expect(playSfxSpy).toHaveBeenCalledWith('EXCLAMATION');
          expect(harness.ctx.overworldRenderer.showEmotionBubble).toHaveBeenCalledWith(harness.ctx.player, '!', 500);
          const spawned = harness.ctx.npcsByMap[spec.id].find((n) => n.id === spec.spawnedNpcId);
          expect(spawned).toBeDefined();

          // Before first hop finishes, no story flag or unlock has occurred
          const firstDelay = spec.expectedScheduledDelays[0];
          vi.advanceTimersByTime(firstDelay - 1);
          expect(playCrySpy).not.toHaveBeenCalled();
          expect(harness.isLocked()).toBe(true);
          expect(harness.storyFlags.has(spec.guardFlag)).toBe(false);

          // Hop 1
          vi.advanceTimersByTime(1);
          expect(playCrySpy).toHaveBeenCalledWith('suicune');
          expect(spawned!.isJumping).toBe(true);
          expect(harness.isLocked()).toBe(true);

          // Hop 2
          const hop2Delay = spec.expectedScheduledDelays[1];
          vi.advanceTimersByTime(hop2Delay);
          expect(spawned!.isJumping).toBe(true);
          expect(harness.isLocked()).toBe(true);

          // Finish despawn + open dialogue (1ms before must still be locked and closed)
          const finishDelay = spec.expectedScheduledDelays[2];
          vi.advanceTimersByTime(finishDelay - 1);
          expect(hud.isDialogueOpen()).toBe(false);
          expect(harness.isLocked()).toBe(true);

          vi.advanceTimersByTime(1);
          expect(harness.ctx.npcsByMap[spec.id].some((n) => n.id === spec.spawnedNpcId)).toBe(false);
          expect(hud.isDialogueOpen()).toBe(true);

          if (spec.id === 'cianwood_city') {
            // Advance Suicune sighting dialogue -> sets EVENT_SAW_SUICUNE_AT_CIANWOOD_CITY and opens Eusine monologue
            clickDialogueUntilClosed(hud, doc);
            expect(harness.storyFlags.has('EVENT_SAW_SUICUNE_AT_CIANWOOD_CITY')).toBe(true);
            expect(harness.ctx.audioManager.playBattleBgm).toHaveBeenCalledWith('trainer');

            const battleOpts = harness.getBattleOptions();
            expect(battleOpts).toBeTruthy();
            expect(battleOpts.trainerName).toBe('Mysticalman Eusine');
            expect(battleOpts.trainerTeam.map((p: any) => [p.speciesId, p.level])).toEqual([
              ['drowzee', 23],
              ['haunter', 23],
              ['electrode', 25],
            ]);
            expect(harness.isLocked()).toBe(true);

            // Player defeats Eusine -> post-battle dialogue -> unlocked
            battleOpts.onVictory();
            expect(harness.storyFlags.has('EVENT_FOUGHT_EUSINE')).toBe(true);
            expect(harness.defeatedTrainers.has('eusine_cianwood')).toBe(true);
            expect(hud.isDialogueOpen()).toBe(true);
            expect(harness.isLocked()).toBe(true);
            clickDialogueUntilClosed(hud, doc);
            expect(harness.ctx.audioManager.restoreOverworldBgm).toHaveBeenCalled();
          } else {
            clickDialogueUntilClosed(hud, doc);
          }
        }

        // Common final invariants: all expected flags set, saved once, player unlocked to move
        for (const flag of spec.expectedFlags) {
          expect(harness.storyFlags.has(flag), `${spec.id} should set ${flag}`).toBe(true);
        }
        expect(harness.getSaveCount()).toBe(1);
        expect(harness.isLocked()).toBe(false);
        expect(harness.lockHistory).toEqual([true, false]);
      }
    );
  });

  describe('Injectable custom scheduler drives every step without real setTimeout', () => {
    it.each(CUTSCENE_SPECS)(
      '$id routes every timer through ctx.schedule in exact delay order',
      (spec) => {
        const queued: Array<{ fn: () => void; ms: number }> = [];
        const delays: number[] = [];
        const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

        const customSchedule: CutsceneScheduler = (fn, ms) => {
          delays.push(ms);
          queued.push({ fn, ms });
        };

        const harness = createContext(spec, customSchedule);
        spec.invoke(harness.ctx);
        expect(setTimeoutSpy).not.toHaveBeenCalled();

        // Drain custom queue and advance rendered #dialogue-box whenever dialogue opens
        let steps = 0;
        while (steps < 40) {
          steps++;
          if (hud.isDialogueOpen()) {
            clickDialogueUntilClosed(hud, doc);
            const battleOpts = harness.getBattleOptions();
            if (battleOpts && !harness.storyFlags.has('EVENT_FOUGHT_EUSINE')) {
              battleOpts.onVictory();
              continue;
            }
          }
          const next = queued.shift();
          if (!next) break;
          next.fn();
        }

        expect(delays).toEqual(spec.expectedScheduledDelays);
        // Cutscene steps must never fall back to global setTimeout (only OverworldHUD.showToast's 3200ms auto-hide uses it)
        expect(setTimeoutSpy.mock.calls.filter(([, ms]) => ms !== 3200)).toEqual([]);
        expect(setTimeoutSpy.mock.calls.length).toBeLessThanOrEqual(1);
        for (const flag of spec.expectedFlags) {
          expect(harness.storyFlags.has(flag)).toBe(true);
        }
        expect(harness.isLocked()).toBe(false);
        setTimeoutSpy.mockRestore();
      }
    );
  });

  describe('Idempotency guard & module hygiene', () => {
    it.each(CUTSCENE_SPECS)('$id returns immediately when $guardFlag is already set', (spec) => {
      const customSchedule = vi.fn();
      const harness = createContext(spec, customSchedule);
      harness.storyFlags.add(spec.guardFlag);

      spec.invoke(harness.ctx);

      expect(harness.lockHistory).toEqual([]);
      expect(customSchedule).not.toHaveBeenCalled();
      expect(hud.isDialogueOpen()).toBe(false);
    });

    it('SuicuneAndBeastsCutscenes.ts has no test-environment early return and imports nothing from interactions/ or new npcs/', () => {
      const srcPath = path.resolve(__dirname, '../../src/world/SuicuneAndBeastsCutscenes.ts');
      const src = fs.readFileSync(srcPath, 'utf8');
      expect(src).not.toMatch(/\bVITEST\b|\bNODE_ENV\b|import\.meta\.env\.MODE|isTestEnvironment/);
      expect(src).not.toMatch(/from\s+['"][^'"]*\/interactions\//);
      const npcImports = src.split('\n').filter((l) => /from\s+['"]\.\/npcs\//.test(l));
      expect(npcImports).toEqual(["import { makeNpc } from './npcs/npcShared';"]);
    });

    it('exposes all 5 cutscene handlers on SuicuneAndBeastsCutscenes', () => {
      expect(typeof SuicuneAndBeastsCutscenes.triggerBeastsAwakeningCutscene).toBe('function');
      expect(typeof SuicuneAndBeastsCutscenes.triggerCianwoodSuicuneAndEusine).toBe('function');
      expect(typeof SuicuneAndBeastsCutscenes.triggerRoute42Suicune).toBe('function');
      expect(typeof SuicuneAndBeastsCutscenes.triggerRoute36Suicune).toBe('function');
      expect(typeof SuicuneAndBeastsCutscenes.triggerVermilionPortSuicune).toBe('function');
    });
  });
});
