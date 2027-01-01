/**
 * @fileoverview Parity tests for `LoadEnemyMon.Magikarp` length filtering
 * (`scripts/pokecrystal_raw/engine__battle__core.asm:6161-6217`) and all three
 * `pokepic` calls in `scripts/pokecrystal_raw/maps__ElmsLab.asm`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAGIKARP_FILTER_CONSTANTS,
  applyWildMagikarpLengthFilter,
  dvWordToIvs,
  magikarpInches,
  magikarpLengthOf,
  shouldRerollMagikarpLength,
} from '../../src/world/magikarpLength';
import { handleFishingRodUse } from '../../src/world/interactions/FishingInteractions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';
import type { MapData, PokemonInstance } from '../../src/types/game';

const rawDir = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));

/** Deterministic RNG that yields values from a fixed sequence, then repeats the last value. */
const seqRng = (values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LoadEnemyMon.Magikarp length filtering parity', () => {
  it('matches all constants and branch structure in engine__battle__core.asm', () => {
    const asm = fs.readFileSync(path.join(rawDir, 'engine__battle__core.asm'), 'utf8');
    const block = asm.slice(asm.indexOf('.Magikarp:'), asm.indexOf('.Happiness:'));
    expect(block).toContain('cp HIGH(1536)');
    expect(block).toContain('cp 5 percent');
    expect(block).toContain('cp LOW(1616)');
    expect(block).toContain('cp 20 percent - 1');
    expect(block).toContain('cp LOW(1600)');
    expect(block).toContain('cp GROUP_LAKE_OF_RAGE');
    expect(block).toContain('cp MAP_LAKE_OF_RAGE');
    expect(block).toContain('cp 39 percent + 1');
    expect(block).toContain('cp HIGH(1024)');

    expect(MAGIKARP_FILTER_CONSTANTS.HIGH_1536).toBe(1536 >> 8);
    expect(MAGIKARP_FILTER_CONSTANTS.LOW_1616).toBe(1616 & 0xff);
    expect(MAGIKARP_FILTER_CONSTANTS.LOW_1600).toBe(1600 & 0xff);
    expect(MAGIKARP_FILTER_CONSTANTS.HIGH_1024).toBe(1024 >> 8);
    expect(MAGIKARP_FILTER_CONSTANTS.SKIP_BOTH_UPPER).toBe(Math.floor((5 * 255) / 100));
    expect(MAGIKARP_FILTER_CONSTANTS.SKIP_SECOND_UPPER).toBe(Math.floor((20 * 255) / 100) - 1);
    expect(MAGIKARP_FILTER_CONSTANTS.SKIP_FLOOR).toBe(Math.floor((39 * 255) / 100) + 1);
  });

  it.each([
    // [feet, inches, mapId, rngRolls, expectedReroll]
    [0, 7, 'route_32', [99 / 256], false],   // 39% + 1 skip (< 100)
    [0, 7, 'route_32', [100 / 256], true],   // >= 100 and feet < 4
    [1, 5, 'route_32', [100 / 256], true],
    [2, 11, 'route_32', [100 / 256], true],
    [3, 11, 'route_32', [100 / 256], true],
    [4, 0, 'route_32', [100 / 256], false],  // feet >= 4 passes floor
    [5, 3, 'route_32', [255 / 256], false],  // max possible Magikarp
    // Lake of Rage skips the floor check completely (original bug)
    [0, 7, 'lake_of_rage', [255 / 256], false],
    [2, 0, 'lake_of_rage', [255 / 256], false],
    [3, 11, 'lake_of_rage', [255 / 256], false],
    // Unreachable feet === 6 upper-size checks match ASM exactly when invoked directly
    [6, 80, 'lake_of_rage', [11 / 256], false],            // r1 < 12 skips both
    [6, 80, 'lake_of_rage', [12 / 256], true],             // r1 >= 12 and inches >= 80
    [6, 64, 'lake_of_rage', [12 / 256, 49 / 256], false],  // r2 < 50 skips second
    [6, 64, 'lake_of_rage', [12 / 256, 50 / 256], true],   // r2 >= 50 and inches >= 64
  ] as Array<[number, number, string, number[], boolean]>)(
    'shouldRerollMagikarpLength(%i ft %i in, %s) -> %s',
    (feet, inches, mapId, rolls, expected) => {
      expect(shouldRerollMagikarpLength(feet, inches, mapId, seqRng(rolls))).toBe(expected);
    }
  );

  it('rerolls wild Magikarp DVs on non-Lake-of-Rage maps until length >= 4 ft, leaving Lake of Rage and non-Magikarp untouched', () => {
    const shortMon = PokemonFactory.create('magikarp', 10);
    shortMon.ivs = dvWordToIvs(0x0000, shortMon.ivs); // 0'7" with tid=0
    expect(magikarpLengthOf(shortMon, 0)).toBe(7);

    // At Lake of Rage: never rerolls even when short and rng=0.99.
    const lakeMon = applyWildMagikarpLengthFilter({ ...shortMon, ivs: { ...shortMon.ivs } }, 'lake_of_rage', 0, seqRng([0.99]));
    expect(magikarpLengthOf(lakeMon, 0)).toBe(7);

    // On Route 32: first roll triggers floor check (100/256), second roll picks DVs 0xffff (5'3").
    const routeMon = applyWildMagikarpLengthFilter(
      { ...shortMon, ivs: { ...shortMon.ivs } },
      'route_32',
      0,
      seqRng([100 / 256, 0xffff / 0x10000, 100 / 256])
    );
    expect(magikarpInches(0xffff, 0)).toBe(63);
    expect(magikarpLengthOf(routeMon, 0)).toBe(63);

    // Non-Magikarp species pass through unchanged.
    const tentacool = PokemonFactory.create('tentacool', 15);
    const before = tentacool.ivs ? { ...tentacool.ivs } : undefined;
    applyWildMagikarpLengthFilter(tentacool, 'route_32', 0, seqRng([100 / 256, 0.5]));
    expect(tentacool.ivs).toEqual(before);
  });

  it('runs the Magikarp filter through real handleFishingRodUse on route_32 and lake_of_rage', async () => {
    const findWaterSide = (map: MapData) => {
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (map.collisionGrid[y * map.width + x] !== 3) continue;
          if (y + 1 < map.height && [0, 2].includes(map.collisionGrid[(y + 1) * map.width + x])) {
            return { x, y: y + 1, direction: 'UP' as const };
          }
        }
      }
      throw new Error(`No walkable water edge on ${map.id}`);
    };

    const fishOnce = (mapId: string): PokemonInstance | null => {
      const map = readMap(mapId);
      let caught: PokemonInstance | null = null;
      const player = findWaterSide(map);
      // biteRoll=0 (bite), tableRoll=0 (Magikarp on old rod), wild item roll=0 (no item),
      // then Magikarp filter roll=200/256 (triggers floor check on route_32).
      vi.spyOn(Math, 'random').mockReturnValue(0.1);
      handleFishingRodUse(
        'old',
        {
          player,
          playerTrainerId: 0,
          currentMap: map,
          getTimeOfDay: () => 'DAY',
          openDialogue: (_pages, _speaker, cb) => cb?.(),
          triggerBattle: async (mon) => {
            caught = mon;
          },
        },
        { waitMs: 0, rng: seqRng([0, 0, 200 / 256, 0xffff / 0x10000, 200 / 256]) }
      );
      return caught;
    };

    const routeCatch = fishOnce('route_32');
    const lakeCatch = fishOnce('lake_of_rage');
    expect(routeCatch?.speciesId).toBe('magikarp');
    expect(lakeCatch?.speciesId).toBe('magikarp');
    expect(Math.floor(magikarpLengthOf(routeCatch!, 0) / 12)).toBeGreaterThanOrEqual(4);
    expect(magikarpLengthOf(lakeCatch!, 0)).toBeGreaterThanOrEqual(0);
  });
});

describe('ElmsLab pokepic parity (all 3 starters)', () => {
  it('renders the canonical front sprite inside #starter-choice-modal for every pokepic call in ElmsLab.asm', () => {
    const asm = fs.readFileSync(path.join(rawDir, 'maps__ElmsLab.asm'), 'utf8');
    const pokepicSpecies = [...asm.matchAll(/^\s*pokepic\s+([A-Z0-9_]+)/gm)].map((m) => m[1].toLowerCase());
    expect(pokepicSpecies).toEqual(['cyndaquil', 'totodile', 'chikorita']);

    const coords: Record<string, [number, number]> = {
      cyndaquil: [6, 3],
      totodile: [7, 3],
      chikorita: [8, 3],
    };

    const { doc } = installMockDomGlobals();
    const elmsLab = readMap('elms_lab');

    for (const species of pokepicSpecies) {
      resetDefaultContainers(doc);
      const hud = new OverworldHUD('overworld-hud-container', {});
      hud.show();
      const mapManager = new MapManager();
      mapManager.registerMap(elmsLab);
      mapManager.setCurrentMap('elms_lab');
      const [bx, by] = coords[species];
      const ctx: any = {
        playerName: 'GOLD',
        playerTrainerId: 0,
        playerParty: [],
        inventory: { items: {}, keyItems: [], tms: [], badges: [] },
        storyFlags: new Set<string>(),
        seenSpecies: new Set<string>(),
        caughtSpecies: new Set<string>(),
        player: { x: bx, y: by + 1, direction: 'UP' },
        mapManager,
        detectChosenStarterSpecies: () => null,
        openStarterChoiceModal: (
          id: 'cyndaquil' | 'totodile' | 'chikorita',
          name: string,
          type: string,
          ok: () => void,
          cancel: () => void
        ) => hud.openStarterChoiceModal(id, name, type, ok, cancel),
        openDialogue: (p: string[], s?: string, cb?: () => void) => hud.openDialogue(p, s, cb),
        showToast: () => {},
        saveCurrentGame: vi.fn(),
      };

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, elmsLab, bx, by);
      expect(handled, species).toBe(true);

      const modal = doc.getElementById('starter-choice-modal');
      expect(modal, species).toBeTruthy();
      expect(modal!.innerHTML).toContain(`./assets/sprites/pokemon/${species}_front.png`);
      const diskPath = path.resolve(__dirname, `../../public/assets/sprites/pokemon/${species}_front.png`);
      expect(fs.existsSync(diskPath), diskPath).toBe(true);
    }
  });
});
