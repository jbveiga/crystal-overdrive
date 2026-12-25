/**
 * @fileoverview Verifies Route 36 Suicune position/sighting parity with maps__Route36.asm
 * and consistent use of per-Pokémon IVs across every stat calculation path.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { PokemonExpAndBadgeScaling } from '../../src/battle/PokemonExpAndBadgeScaling';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { DayCareManager } from '../../src/world/DayCareManager';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { StoryCutscenes } from '../../src/world/StoryCutscenes';
import { createGoldenrodBuildingsAndParkNpcs } from '../../src/world/npcs/goldenrodBuildingsAndParkNpcs';
import { useVitamin } from '../../src/world/vitamins';
import type { BaseStats, MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import {
  installMockDomGlobals,
  resetDefaultContainers,
  type MockDocument,
} from '../helpers/MockDomEnv';

const rootDir = path.resolve(__dirname, '../..');
const route36Asm = fs.readFileSync(
  path.join(rootDir, 'scripts/pokecrystal_raw/maps__Route36.asm'),
  'utf8'
);
const route36Map: MapData = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'public/assets/data/maps/route_36.json'), 'utf8')
);

function parseOriginalRoute36Suicune() {
  const objMatch = route36Asm.match(
    /object_event\s+(\d+),\s*(\d+),\s*SPRITE_SUICUNE,/
  );
  const sudoMatch = route36Asm.match(
    /object_event\s+(\d+),\s*(\d+),\s*SPRITE_WEIRD_TREE,/
  );
  const coordMatches = Array.from(
    route36Asm.matchAll(
      /coord_event\s+(\d+),\s*(\d+),\s*SCENE_ROUTE36_SUICUNE,\s*Route36SuicuneScript/g
    )
  ).map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

  if (!objMatch || !sudoMatch) {
    throw new Error('Could not parse SPRITE_SUICUNE or SPRITE_WEIRD_TREE from maps__Route36.asm');
  }
  return {
    suicune: { x: Number(objMatch[1]), y: Number(objMatch[2]) },
    sudowoodo: { x: Number(sudoMatch[1]), y: Number(sudoMatch[2]) },
    coords: coordMatches,
  };
}

const original = parseOriginalRoute36Suicune();

function clickDialogueUntilClosed(hud: OverworldHUD, doc: MockDocument): void {
  const box = doc.getElementById('dialogue-box');
  expect(box, 'rendered #dialogue-box must exist').toBeTruthy();
  let clicks = 0;
  while (hud.isDialogueOpen() && clicks < 20) {
    box!.click();
    clicks++;
  }
  expect(hud.isDialogueOpen()).toBe(false);
}

describe('Route 36 Suicune original position & sighting', () => {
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

  it('places route_36_suicune at the original maps__Route36.asm tile and keeps Sudowoodo at (35,9)', () => {
    const r36Npcs = createGoldenrodBuildingsAndParkNpcs().route_36 || [];
    const suicune = r36Npcs.find((n) => n.id === 'route_36_suicune');
    const sudowoodo = r36Npcs.find((n) => n.id === 'sudowoodo');

    expect(suicune).toBeDefined();
    expect({ x: suicune!.x, y: suicune!.y }).toEqual(original.suicune);
    expect(route36Map.collisionGrid[suicune!.y * route36Map.width + suicune!.x]).toBe(0);

    expect(sudowoodo).toBeDefined();
    expect({ x: sudowoodo!.x, y: sudowoodo!.y }).toEqual(original.sudowoodo);
    expect({ x: suicune!.x, y: suicune!.y }).not.toEqual({ x: sudowoodo!.x, y: sudowoodo!.y });
  });

  it.each(original.coords)(
    'triggers the sighting on original coord_event ($x,$y), spawns Suicune at (21,6), and unlocks after dialogue click',
    (coord) => {
      const storyFlags = new Set<string>(['beasts_awakened', 'sudowoodo_cleared']);
      let cutsceneLocked = false;
      const npcsByMap: Record<string, GridEntity[]> = {
        route_36: [
          {
            id: 'route_36_suicune',
            x: original.suicune.x,
            y: original.suicune.y,
            targetX: original.suicune.x,
            targetY: original.suicune.y,
            renderX: original.suicune.x,
            renderY: original.suicune.y,
            direction: 'DOWN',
            isMoving: false,
            progress: 0,
            spriteType: 'suicune',
          },
        ],
      };

      const player: GridEntity = {
        id: 'player',
        x: coord.x,
        y: coord.y + 1,
        targetX: coord.x,
        targetY: coord.y,
        renderX: coord.x,
        renderY: coord.y + 1,
        direction: 'UP',
        isMoving: true,
        progress: 0.99,
        spriteType: 'boy',
        isPlayer: true,
      };

      const cutsceneCtx: any = {
        player,
        playerName: 'GOLD',
        storyFlags,
        defeatedTrainers: new Set<string>(),
        playerParty: [],
        overworldRenderer: { showEmotionBubble: vi.fn() },
        overworldHUD: hud,
        npcsByMap,
        gameClock: { playerSpeed: 1, battleSpeed: 1 },
        saveCurrentGame: () => {},
        setCutsceneLocked: (locked: boolean) => {
          cutsceneLocked = locked;
        },
      };

      const tickerCtx: any = {
        getGameState: () => 'OVERWORLD',
        isCutsceneLocked: () => cutsceneLocked,
        player,
        mapManager: {
          getCurrentMap: () => route36Map,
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
        overworldRenderer: { updateAmbientLighting: () => {}, update: () => {} },
        overworldHUD: hud,
        getActiveMapNpcs: () => [],
        populateWorldNpcs: () => [],
        handleMapTransition: () => {},
        executeWarpTransition: async () => {},
        runTrainerSightSequence: async () => {},
        triggerSlowpokeWellGruntIntercept: async () => {},
        triggerRoute36Suicune: () => StoryCutscenes.triggerRoute36Suicune(cutsceneCtx),
        saveCurrentGame: () => {},
        triggerWildEncounter: async () => {},
        addPlayTimeDelta: () => {},
        overworldItemManager: { isSolidObstacle: () => false },
        storyFlags,
        defeatedTrainers: new Set<string>(),
        itemfinderHUD: { isVisible: () => false, isActive: () => false },
        inventory: { money: 0 },
      };

      OverworldTickerCoordinator.updateOverworldTick(0.1, tickerCtx);
      expect(cutsceneLocked).toBe(true);

      const spawned = npcsByMap.route_36.find((n) => n.id === 'route36_suicune_cutscene');
      expect(spawned).toBeDefined();
      expect({ x: spawned!.x, y: spawned!.y }).toEqual(original.suicune);

      vi.advanceTimersByTime(550);
      expect(spawned!.y).toBe(5);
      vi.advanceTimersByTime(400);
      expect(spawned!.y).toBe(3);
      vi.advanceTimersByTime(450);

      expect(hud.isDialogueOpen()).toBe(true);
      clickDialogueUntilClosed(hud, doc);
      expect(storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36')).toBe(true);
      expect(cutsceneLocked).toBe(false);
    }
  );

  it.each([
    { x: 35, y: 10 },
    { x: 35, y: 11 },
    { x: 34, y: 9 },
    { x: 36, y: 9 },
  ])('does not trigger Suicune sighting on old Sudowoodo path tile ($x,$y)', (coord) => {
    const triggerRoute36Suicune = vi.fn();
    const player: GridEntity = {
      id: 'player',
      x: coord.x,
      y: coord.y,
      targetX: coord.x,
      targetY: coord.y,
      renderX: coord.x,
      renderY: coord.y,
      direction: 'UP',
      isMoving: true,
      progress: 0.99,
      spriteType: 'boy',
      isPlayer: true,
    };

    const tickerCtx: any = {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      player,
      mapManager: {
        getCurrentMap: () => route36Map,
        getMap: () => null,
        isCurrentMapOutdoor: () => true,
        getTileType: () => 0,
        isWalkable: () => true,
        checkWarp: () => null,
        decrementRepelStep: () => ({ expiredJustNow: false, remaining: 0 }),
        isRepelActive: () => false,
      },
      gameClock: {
        tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
        getTimeOfDay: () => 'DAY',
      },
      overworldRenderer: { updateAmbientLighting: () => {}, update: () => {} },
      overworldHUD: hud,
      getActiveMapNpcs: () => [],
      populateWorldNpcs: () => [],
      handleMapTransition: () => {},
      executeWarpTransition: async () => {},
      runTrainerSightSequence: async () => {},
      triggerSlowpokeWellGruntIntercept: async () => {},
      triggerRoute36Suicune,
      saveCurrentGame: () => {},
      triggerWildEncounter: async () => {},
      addPlayTimeDelta: () => {},
      overworldItemManager: { isSolidObstacle: () => false },
      storyFlags: new Set<string>(['beasts_awakened', 'sudowoodo_cleared']),
      defeatedTrainers: new Set<string>(),
      itemfinderHUD: { isVisible: () => false, isActive: () => false },
      dayCareManager: { onStepTaken: () => 1 },
      playerParty: [],
      roamingManager: { areBeastsAwakened: () => true, updatePositions: () => {}, getRoamerAtMap: () => null },
      inventory: { money: 0 },
    };

    OverworldTickerCoordinator.updateOverworldTick(0.1, tickerCtx);
    expect(triggerRoute36Suicune).not.toHaveBeenCalled();
  });
});

describe('Per-Pokémon IVs across every stat calculation path', () => {
  const IV_CASES: Array<{ label: string; ivs?: Partial<BaseStats> }> = [
    { label: 'undefined IVs (default 15)', ivs: undefined },
    {
      label: 'all 0 IVs',
      ivs: { hp: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 },
    },
    {
      label: 'all 31 IVs',
      ivs: { hp: 31, attack: 31, defense: 31, spAttack: 31, spDefense: 31, speed: 31 },
    },
    {
      label: 'MAGGIE asymmetric IVs',
      ivs: { hp: 16, attack: 18, defense: 12, spAttack: 12, spDefense: 12, speed: 12 },
    },
    {
      label: 'partial IVs (defaults missing to 15)',
      ivs: { hp: 31, attack: 0 },
    },
  ];

  it.each(IV_CASES)(
    'levelStats, gainExp, DayCare level-up, and vitamins agree for $label',
    ({ ivs }) => {
      // 1. Battle / EXP level-up via gainExp
      const mon = PokemonFactory.create('magneton', 40);
      if (ivs) mon.ivs = { ...ivs };
      mon.evs = { hp: 40, attack: 20, defense: 12, spAttack: 32, spDefense: 16, speed: 24 };
      const needed = (mon.nextLevelExp ?? 41 ** 3) - (mon.exp ?? 40 ** 3);
      PokemonExpAndBadgeScaling.gainExp(mon, needed);

      const expected = EvolutionManager.calculateStats(mon.baseStats, mon.level, mon.ivs, mon.evs);
      expect(mon.stats).toEqual(expected);
      expect(PokemonExpAndBadgeScaling.levelStats(mon)).toEqual(expected);

      // 2. Day Care level-up without statExp
      const dcMon = PokemonFactory.create('magneton', 40);
      if (ivs) dcMon.ivs = { ...ivs };
      dcMon.exp = 41 ** 3 - 1;
      dcMon.nextLevelExp = 41 ** 3;
      const dc = new DayCareManager();
      dc.deposit(dcMon);
      dc.onStepTaken();
      expect(dcMon.level).toBe(41);
      expect(dcMon.stats).toEqual(
        EvolutionManager.calculateStats(dcMon.baseStats, dcMon.level, dcMon.ivs, dcMon.evs)
      );

      // 3. Vitamin recalculation agrees with levelStats
      const vitMon = PokemonFactory.create('magneton', 40);
      if (ivs) vitMon.ivs = { ...ivs };
      const res = useVitamin(vitMon, 'protein');
      expect(res.ok).toBe(true);
      expect(vitMon.stats).toEqual(PokemonExpAndBadgeScaling.levelStats(vitMon));
      expect(vitMon.stats).toEqual(
        EvolutionManager.calculateStats(vitMon.baseStats, vitMon.level, vitMon.ivs, vitMon.evs)
      );
    }
  );
});
