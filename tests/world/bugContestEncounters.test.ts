import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MapManager } from '../../src/world/MapManager';
import { BUG_CONTEST_POOL } from '../../src/world/bugContestPool';
import { BugContestManager } from '../../src/world/BugContestManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { MapData } from '../../src/types/game';

const repoRoot = path.resolve(__dirname, '../..');
const nationalParkMap: MapData = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/assets/data/maps/national_park.json'), 'utf8')
);
const route35Map: MapData = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/assets/data/maps/route_35.json'), 'utf8')
);

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Wraps a seeded PRNG so that each encounter attempt's first roll (the step
 * encounter-chance gate) returns 0 to guarantee an encounter, while the
 * species and level rolls come straight from the seeded PRNG.
 */
function makeForcedEncounterRollRng(seedRng: () => number): () => number {
  let callIndex = 0;
  return () => {
    const isGateRoll = callIndex % 3 === 0;
    callIndex++;
    return isGateRoll ? 0 : seedRng();
  };
}

const CONTEST_RANGE_BY_SPECIES = new Map<string, { minLevel: number; maxLevel: number }>();
for (const row of BUG_CONTEST_POOL.rows) {
  CONTEST_RANGE_BY_SPECIES.set(row.speciesId, {
    minLevel: row.minLevel,
    maxLevel: row.maxLevel,
  });
}
CONTEST_RANGE_BY_SPECIES.set(BUG_CONTEST_POOL.fallback.speciesId, {
  minLevel: BUG_CONTEST_POOL.fallback.minLevel,
  maxLevel: BUG_CONTEST_POOL.fallback.maxLevel,
});

function buildParkRangesForTime(timeOfDay: 'MORNING' | 'DAY' | 'NIGHT') {
  const ranges = new Map<string, { minLevel: number; maxLevel: number }>();
  const slots = nationalParkMap.grassEncounters.filter(
    (s) => !s.timeOfDay || s.timeOfDay === 'ANY' || s.timeOfDay === timeOfDay
  );
  for (const s of slots) {
    const existing = ranges.get(s.speciesId);
    if (!existing) {
      ranges.set(s.speciesId, { minLevel: s.minLevel, maxLevel: s.maxLevel });
    } else {
      ranges.set(s.speciesId, {
        minLevel: Math.min(existing.minLevel, s.minLevel),
        maxLevel: Math.max(existing.maxLevel, s.maxLevel),
      });
    }
  }
  return ranges;
}

describe('Bug-Catching Contest live wild encounter wiring', () => {
  const TIMES_OF_DAY: Array<'MORNING' | 'DAY' | 'NIGHT'> = ['MORNING', 'DAY', 'NIGHT'];

  it.each(TIMES_OF_DAY)(
    'rolls only ContestMons species within canonical level ranges across 1000 seeded rolls when contest is active (%s)',
    (timeOfDay) => {
      const mapManager = new MapManager();
      mapManager.registerMap(nationalParkMap);
      mapManager.setCurrentMap('national_park');

      const seedRng = createSeededRng(20261222 + timeOfDay.length);
      const rng = makeForcedEncounterRollRng(seedRng);
      const seenSpecies = new Set<string>();

      for (let i = 0; i < 1000; i++) {
        const result = mapManager.rollWildEncounter(2, undefined, rng, timeOfDay, true);
        expect(result).not.toBeNull();
        expect(result!.isRoamer).toBe(false);

        const range = CONTEST_RANGE_BY_SPECIES.get(result!.speciesId);
        expect(
          range,
          `Unexpected contest species "${result!.speciesId}" rolled at #${i} (${timeOfDay})`
        ).toBeDefined();
        expect(result!.level).toBeGreaterThanOrEqual(range!.minLevel);
        expect(result!.level).toBeLessThanOrEqual(range!.maxLevel);
        seenSpecies.add(result!.speciesId);
      }

      // Every weighted row in data__wild__bug_contest_mons.asm must appear across 1000 rolls
      for (const row of BUG_CONTEST_POOL.rows) {
        expect(seenSpecies.has(row.speciesId)).toBe(true);
      }
    }
  );

  it.each(TIMES_OF_DAY)(
    'rolls the normal National Park grass table across 1000 seeded rolls when contest is inactive (%s)',
    (timeOfDay) => {
      const mapManager = new MapManager();
      mapManager.registerMap(nationalParkMap);
      mapManager.setCurrentMap('national_park');

      const expectedRanges = buildParkRangesForTime(timeOfDay);
      const seedRng = createSeededRng(998877 + timeOfDay.length);
      const rng = makeForcedEncounterRollRng(seedRng);
      const seenSpecies = new Set<string>();

      for (let i = 0; i < 1000; i++) {
        const result = mapManager.rollWildEncounter(2, undefined, rng, timeOfDay, false);
        expect(result).not.toBeNull();
        expect(result!.isRoamer).toBe(false);

        const range = expectedRanges.get(result!.speciesId);
        expect(
          range,
          `Unexpected normal park species "${result!.speciesId}" rolled at #${i} (${timeOfDay})`
        ).toBeDefined();
        expect(result!.level).toBeGreaterThanOrEqual(range!.minLevel);
        expect(result!.level).toBeLessThanOrEqual(range!.maxLevel);
        seenSpecies.add(result!.speciesId);
      }

      for (const speciesId of expectedRanges.keys()) {
        expect(seenSpecies.has(speciesId)).toBe(true);
      }
    }
  );

  it('does not override grass encounters on other maps even when contest is active', () => {
    const mapManager = new MapManager();
    mapManager.registerMap(route35Map);
    mapManager.setCurrentMap('route_35');

    const route35Species = new Set(route35Map.grassEncounters.map((s) => s.speciesId));
    const seedRng = createSeededRng(424242);
    const rng = makeForcedEncounterRollRng(seedRng);

    for (let i = 0; i < 200; i++) {
      const result = mapManager.rollWildEncounter(2, undefined, rng, 'DAY', true);
      expect(result).not.toBeNull();
      expect(route35Species.has(result!.speciesId)).toBe(true);
    }
  });

  it('forwards bugContestManager.state.isActive from OverworldTickerCoordinator into mapManager.rollWildEncounter', () => {
    const mapManager = new MapManager();
    mapManager.registerMap(nationalParkMap);
    mapManager.setCurrentMap('national_park');

    // Find a tall grass tile (collisionGrid === 2) in national_park.json
    const grassIdx = nationalParkMap.collisionGrid.findIndex((t) => t === 2);
    expect(grassIdx).toBeGreaterThanOrEqual(0);
    const grassX = grassIdx % nationalParkMap.width;
    const grassY = Math.floor(grassIdx / nationalParkMap.width);

    const rollSpy = vi.spyOn(mapManager, 'rollWildEncounter').mockReturnValue(null);
    const bugContestManager = new BugContestManager();

    const makeCtx = () => {
      const player: GridEntity = {
        id: 'player',
        x: grassX,
        y: grassY,
        targetX: grassX,
        targetY: grassY,
        startX: grassX,
        startY: grassY,
        direction: 'DOWN',
        isMoving: true,
        progress: 0.99,
        stepParity: false,
        moveSpeed: 4,
        spriteType: 'gold',
        isPlayer: true,
      };

      return {
        getGameState: () => 'OVERWORLD' as const,
        isCutsceneLocked: () => false,
        isDialogueOpen: () => false,
        isMenuOpen: () => false,
        isAnyModalOpen: () => false,
        player,
        mapManager,
        overworldItemManager: { getActiveItemBalls: () => [], getHarvestedFruitTreeIds: () => new Set() } as any,
        gameClock: {
          tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
          getTimeOfDay: () => 'DAY' as const,
          getDayProgress: () => 0.5,
          getDayTintHex: () => 0xffffff,
          getDayTintAlpha: () => 0,
        } as any,
        storyFlags: new Set<string>(),
        visitedMaps: new Set<string>(['national_park']),
        roamingManager: { getActiveRoamerOnRoute: () => undefined } as any,
        missionManager: {} as any,
        itemfinderHUD: { isActive: () => false } as any,
        overworldHUD: {
          showToast: vi.fn(),
          openDialogue: vi.fn(),
          isDialogueOpen: () => false,
          getHeldDirection: () => null,
        } as any,
        audioManager: {} as any,
        overworldRenderer: {
          updateAmbientLighting: vi.fn(),
          spawnGrassRustle: vi.fn(),
          update: vi.fn(),
        } as any,
        bugContestManager,
        dayCareManager: { onStepTaken: vi.fn() } as any,
        playerParty: [{ speciesId: 'chikorita', level: 10, currentHp: 30, isEgg: false }],
        seenSpecies: new Set<string>(),
        defeatedTrainers: new Set<string>(),
        getActiveMapNpcs: () => [],
        populateWorldNpcs: () => [],
        handleMapTransition: vi.fn(),
        executeWarpTransition: vi.fn(),
        runTrainerSightSequence: vi.fn(),
        triggerSlowpokeWellGruntIntercept: vi.fn(),
        triggerBeastsAwakeningCutscene: vi.fn(),
        triggerBurnedTowerRivalBattle: vi.fn(),
        triggerCherrygroveRivalAmbush: vi.fn(),
        triggerAzaleaRivalAmbush: vi.fn(),
        saveCurrentGame: vi.fn(),
        triggerWildEncounter: vi.fn(),
        addPlayTimeDelta: vi.fn(),
        isSurfEnabled: () => false,
      };
    };

    // Contest inactive -> false forwarded
    OverworldTickerCoordinator.updateOverworldTick(0.1, makeCtx() as any);
    expect(rollSpy).toHaveBeenCalledTimes(1);
    expect(rollSpy.mock.calls[0][4]).toBe(false);

    // Contest active -> true forwarded
    bugContestManager.startContest();
    OverworldTickerCoordinator.updateOverworldTick(0.1, makeCtx() as any);
    expect(rollSpy).toHaveBeenCalledTimes(2);
    expect(rollSpy.mock.calls[1][4]).toBe(true);

    rollSpy.mockRestore();
  });

  it('keeps modified world modules free of PixiJS and DOM imports', () => {
    const files = [
      'src/world/map/MapEncounterAndSpatialLookup.ts',
      'src/world/MapManager.ts',
      'src/world/OverworldTickerCoordinator.ts',
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      expect(src, `${rel} must not import pixi.js`).not.toMatch(/from\s+['"]pixi\.js['"]|from\s+['"]@pixi\//);
    }
  });
});
