import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { OverworldTickerCoordinator } from '../src/world/OverworldTickerCoordinator';
import { MapManager } from '../src/world/MapManager';
import type { GridEntity } from '../src/world/GridPhysics';
import type { Direction, MapData } from '../src/types/game';

const MAPS_DIR = path.resolve(__dirname, '../public/assets/data/maps');
const SIMULATED_FRAMES = 10_000;
const MAX_AVG_MS_PER_FRAME = 1.0;

interface BusyMapScenario {
  mapId: string;
  startX: number;
  startY: number;
  npcCount: number;
}

const SCENARIOS: BusyMapScenario[] = [
  { mapId: 'goldenrod_city', startX: 18, startY: 18, npcCount: 12 },
  { mapId: 'route_32', startX: 10, startY: 44, npcCount: 12 },
];

function loadRealMap(mapId: string): MapData {
  const file = path.join(MAPS_DIR, `${mapId}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as MapData;
}

function createNpcList(map: MapData, count: number): GridEntity[] {
  const npcs: GridEntity[] = [];
  for (let y = 2; y < map.height - 2 && npcs.length < count; y += 3) {
    for (let x = 2; x < map.width - 2 && npcs.length < count; x += 4) {
      if (map.collisionGrid[y * map.width + x] === 0) {
        npcs.push({
          id: `${map.id}_perf_npc_${npcs.length}`,
          x,
          y,
          targetX: x,
          targetY: y,
          renderX: x,
          renderY: y,
          direction: 'DOWN',
          isMoving: false,
          progress: 0,
          movementType: npcs.length % 3 === 0 ? 'WANDER' : npcs.length % 3 === 1 ? 'SPINRANDOM' : 'STILL',
        } as GridEntity);
      }
    }
  }
  return npcs;
}

describe('OverworldTickerCoordinator pure-logic frame budget', () => {
  it.each(SCENARIOS)(
    'simulates $mapId over 10,000 frames under 1 ms per frame (avg)',
    (scenario) => {
      const map = loadRealMap(scenario.mapId);
      const mapManager = new MapManager();
      mapManager.registerMap(map);
      mapManager.setCurrentMap(map.id);

      const player: GridEntity = {
        id: 'player',
        x: scenario.startX,
        y: scenario.startY,
        targetX: scenario.startX,
        targetY: scenario.startY,
        renderX: scenario.startX,
        renderY: scenario.startY,
        direction: 'DOWN',
        isMoving: false,
        progress: 0,
      };
      const npcs = createNpcList(map, scenario.npcCount);
      const storyFlags = new Set<string>();
      const defeatedTrainers = new Set<string>();
      const seenSpecies = new Set<string>();
      const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
      let heldDir: Direction | null = 'DOWN';

      let totalSteps = 0;
      const ctx: any = {
        getGameState: () => 'OVERWORLD',
        isCutsceneLocked: () => false,
        player,
        mapManager,
        gameClock: {
          tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
          getTimeOfDay: () => 'DAY' as const,
        },
        overworldRenderer: {
          updateAmbientLighting: () => {},
          setCaveLighting: () => {},
          spawnGrassRustle: () => {},
          update: () => {},
        },
        overworldHUD: {
          isDialogueOpen: () => false,
          getHeldDirection: () => heldDir,
          setPlayerDirection: () => {},
          consumePendingTouchTurnDirection: () => null,
          showToast: () => {},
        },
        getActiveMapNpcs: (id: string) => (id === map.id ? npcs : []),
        populateWorldNpcs: () => npcs,
        handleMapTransition: () => {},
        executeWarpTransition: async () => {},
        runTrainerSightSequence: async () => {},
        triggerBeastsAwakeningCutscene: () => {},
        triggerBurnedTowerRivalBattle: () => {},
        triggerWildEncounter: () => {},
        saveCurrentGame: () => {},
        addPlayTimeDelta: () => {},
        overworldItemManager: {
          isSolidObstacle: () => false,
          getItemBallAt: () => undefined,
          hasFruitTreeAt: () => false,
          isItemBallCollected: () => false,
        },
        storyFlags,
        itemfinderHUD: { isActive: () => false },
        dayCareManager: {
          onStepTaken: () => ++totalSteps,
          hasEggReady: () => false,
        },
        playerParty: [],
        seenSpecies,
        defeatedTrainers,
        roamingManager: {
          getActiveRoamersAtMap: () => [],
          onPlayerEnteredMap: () => {},
        },
        inventory: { keyItems: [] },
        bugContestManager: null,
      };

      // Warm up JIT before timing
      for (let i = 0; i < 100; i++) {
        OverworldTickerCoordinator.updateOverworldTick(1 / 60, ctx);
      }

      const start = performance.now();
      for (let frame = 0; frame < SIMULATED_FRAMES; frame++) {
        if (frame % 30 === 0) {
          heldDir = dirs[(frame / 30) % dirs.length];
        }
        OverworldTickerCoordinator.updateOverworldTick(1 / 60, ctx);
      }
      const elapsedMs = performance.now() - start;
      const avgMs = elapsedMs / SIMULATED_FRAMES;
      console.log(
        `[OverworldTickerPerf] ${scenario.mapId}: ${SIMULATED_FRAMES} frames in ${elapsedMs.toFixed(2)} ms (${avgMs.toFixed(5)} ms/frame avg, ${totalSteps} steps)`
      );

      expect(avgMs).toBeLessThan(MAX_AVG_MS_PER_FRAME);
    }
  );
});
