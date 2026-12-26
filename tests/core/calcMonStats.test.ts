/**
 * @fileoverview Single CalcMonStats / CalcMonStatC routine parity across:
 *   - PokemonFactory.create
 *   - Level-up (PokemonExpAndBadgeScaling.gainExp / levelStats / DayCareManager.onStepTaken)
 *   - Vitamin use (useVitamin for all 5 vitamins)
 *   - Evolution (EvolutionManager.executeEvolution)
 *   - PC withdrawal (StorageManager.withdrawPokemon & swapPartyAndBox Cases 2 and 3)
 *   - Old save hydration (SaveStateReconciler.hydrateGameState)
 *
 * Original source verified from scripts/pokecrystal_raw/engine__pokemon__move_mon.asm.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { Dex } from '@pkmn/dex';
import { calcMonStats, recalculateMonStats, DEFAULT_MON_IV, MAX_STAT_VALUE } from '../../src/core/stats';
import { statExpToEv } from '../../src/core/pokerus';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { PokemonExpAndBadgeScaling } from '../../src/battle/PokemonExpAndBadgeScaling';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { useVitamin, VITAMIN_STATS } from '../../src/world/vitamins';
import { StorageManager, BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { SaveManager } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { MissionManager } from '../../src/world/MissionManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { GameClock } from '../../src/core/GameClock';
import { RoamingManager } from '../../src/world/RoamingManager';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';
import type { BaseStats, PokemonInstance } from '../../src/types/game';

/** Independent reference matching CalcMonStatC in engine__pokemon__move_mon.asm. */
function referenceCalcMonStats(
  baseStats: BaseStats,
  level: number,
  ivs?: Partial<BaseStats>,
  statExp?: Partial<BaseStats>
): BaseStats {
  const calc = (key: keyof BaseStats) => {
    const iv = ivs?.[key] ?? (key === 'spDefense' ? ivs?.spAttack : undefined) ?? DEFAULT_MON_IV;
    const expKey: keyof BaseStats = key === 'spDefense' ? 'spAttack' : key;
    const effort = Math.floor(statExpToEv(statExp?.[expKey] ?? 0) / 4);
    const val =
      Math.floor(((2 * baseStats[key] + iv + effort) * level) / 100) +
      (key === 'hp' ? level + 10 : 5);
    return Math.min(MAX_STAT_VALUE, val);
  };
  return {
    hp: calc('hp'),
    attack: calc('attack'),
    defense: calc('defense'),
    spAttack: calc('spAttack'),
    spDefense: calc('spDefense'),
    speed: calc('speed'),
  };
}

const STARTERS = [
  { speciesId: 'chikorita', evoId: 'bayleef', level: 16 },
  { speciesId: 'cyndaquil', evoId: 'quilava', level: 14 },
  { speciesId: 'totodile', evoId: 'croconaw', level: 18 },
  { speciesId: 'bulbasaur', evoId: 'ivysaur', level: 16 },
  { speciesId: 'charmander', evoId: 'charmeleon', level: 16 },
  { speciesId: 'squirtle', evoId: 'wartortle', level: 16 },
] as const;

const MAGGIE_IVS: BaseStats = {
  hp: 16,
  attack: 18,
  defense: 12,
  speed: 12,
  spAttack: 12,
  spDefense: 12,
};

const ALL_VITAMINS = Object.keys(VITAMIN_STATS);

function makeMaggie(level: number): PokemonInstance {
  const mon = PokemonFactory.create('magneton', level);
  mon.ivs = { ...MAGGIE_IVS };
  mon.stats = recalculateMonStats(mon);
  mon.currentHp = mon.stats.hp;
  mon.nickname = 'MAGGIE';
  return mon;
}

describe('Single CalcMonStats routine (engine__pokemon__move_mon.asm)', () => {
  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    resetDefaultContainers(doc);
  });

  it('matches the original CalcMonStats / CalcMonStatC assembly structure', () => {
    const asm = fs.readFileSync(
      path.resolve(__dirname, '../../scripts/pokecrystal_raw/engine__pokemon__move_mon.asm'),
      'utf8'
    );
    expect(asm).toContain('CalcMonStats:');
    expect(asm).toContain('CalcMonStatC:');
    expect(asm).toContain('cp STAT_SDEF ; last stat');
    expect(asm).toContain('farcall GetSquareRoot');
    expect(asm).toContain('cp HIGH(MAX_STAT_VALUE + 1)');
  });

  it('clamps stats at MAX_STAT_VALUE (999)', () => {
    const absurd: BaseStats = {
      hp: 255,
      attack: 255,
      defense: 255,
      spAttack: 255,
      spDefense: 255,
      speed: 255,
    };
    const stats = calcMonStats(absurd, 100, { hp: 30, attack: 30 }, undefined, { hp: 65535, attack: 65535 });
    expect(stats.hp).toBeLessThanOrEqual(MAX_STAT_VALUE);
    expect(stats.attack).toBeLessThanOrEqual(MAX_STAT_VALUE);
    expect(stats.spDefense).toBe(referenceCalcMonStats(absurd, 100).spDefense);
  });

  describe.each(STARTERS)('Starter $speciesId -> $evoId', ({ speciesId, evoId, level }) => {
    it('agrees across creation, vitamins, level-up, evolution, and PC withdrawal', () => {
      // 1. Creation
      const mon = PokemonFactory.create(speciesId, level - 1);
      expect(mon.stats).toEqual(referenceCalcMonStats(mon.baseStats, mon.level));

      // 2. All 5 vitamins update statExp, evs, and stats identically to referenceCalcMonStats
      for (const itemId of ALL_VITAMINS) {
        const res = useVitamin(mon, itemId);
        expect(res.ok).toBe(true);
      }
      expect(mon.statExp).toEqual({
        hp: 2560,
        attack: 2560,
        defense: 2560,
        speed: 2560,
        spAttack: 2560,
      });
      // Calcium raises BOTH spAttack and spDefense (Gen 2 shared Special statExp)
      expect(mon.stats).toEqual(referenceCalcMonStats(mon.baseStats, mon.level, mon.ivs, mon.statExp));
      expect(mon.evs?.spDefense).toBe(mon.evs?.spAttack);

      // 3. Level-up uses the same routine and preserves statExp & custom IVs
      const needed = (mon.nextLevelExp ?? (mon.level + 1) ** 3) - (mon.exp ?? mon.level ** 3);
      const lvlRes = PokemonExpAndBadgeScaling.gainExp(mon, needed);
      expect(lvlRes.leveledUp).toBe(true);
      expect(mon.level).toBe(level);
      expect(mon.stats).toEqual(referenceCalcMonStats(mon.baseStats, mon.level, mon.ivs, mon.statExp));

      // 4. Evolution updates baseStats to the new species and KEEPS statExp in recalculated stats
      const targetDex = Dex.species.get(evoId);
      const expectedEvoBase: BaseStats = {
        hp: targetDex.baseStats.hp,
        attack: targetDex.baseStats.atk,
        defense: targetDex.baseStats.def,
        spAttack: targetDex.baseStats.spa,
        spDefense: targetDex.baseStats.spd,
        speed: targetDex.baseStats.spe,
      };
      EvolutionManager.executeEvolution(mon, evoId);
      expect(mon.speciesId).toBe(evoId);
      expect(mon.baseStats).toEqual(expectedEvoBase);
      expect(mon.stats).toEqual(referenceCalcMonStats(expectedEvoBase, mon.level, mon.ivs, mon.statExp));

      // 5. PC withdrawal recalculates stats from statExp even if stats/evs were stale
      const box = StorageManager.createDefaultStorage();
      const stale = { ...mon, evs: undefined, stats: { hp: 1, attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1 } };
      box.boxes[0].pokemon[0] = stale;
      const withdrawn = StorageManager.withdrawPokemon(box, 0, 0)!;
      expect(withdrawn.stats).toEqual(referenceCalcMonStats(expectedEvoBase, mon.level, mon.ivs, mon.statExp));
      expect(withdrawn.currentHp).toBeLessThanOrEqual(withdrawn.stats.hp);
    });
  });

  it('keeps gift MAGGIE (set IVs $96/$66) identical across level-up, vitamin, recalc, and PC withdrawal', () => {
    const maggie = makeMaggie(30);
    expect(maggie.stats).toEqual(referenceCalcMonStats(maggie.baseStats, 30, MAGGIE_IVS));

    // Level-up MUST use MAGGIE's own IVs (previously OPEN_ITEMS noted levelStats ignored them)
    const expTo31 = (maggie.nextLevelExp ?? 31 ** 3) - (maggie.exp ?? 30 ** 3);
    PokemonExpAndBadgeScaling.gainExp(maggie, expTo31);
    expect(maggie.level).toBe(31);
    expect(maggie.stats).toEqual(referenceCalcMonStats(maggie.baseStats, 31, MAGGIE_IVS));
    expect(maggie.stats).not.toEqual(referenceCalcMonStats(maggie.baseStats, 31));

    // Vitamin use agrees with level-up
    expect(useVitamin(maggie, 'protein').ok).toBe(true);
    expect(useVitamin(maggie, 'calcium').ok).toBe(true);
    expect(maggie.stats).toEqual(referenceCalcMonStats(maggie.baseStats, 31, MAGGIE_IVS, maggie.statExp));

    // Day-Care level-up agrees
    const dc = new DayCareManager();
    dc.deposit(maggie);
    const neededDc = (maggie.nextLevelExp ?? 32 ** 3) - (maggie.exp ?? 31 ** 3);
    maggie.exp = (maggie.exp ?? 31 ** 3) + neededDc - 1;
    dc.onStepTaken();
    expect(maggie.level).toBe(32);
    expect(maggie.stats).toEqual(referenceCalcMonStats(maggie.baseStats, 32, MAGGIE_IVS, maggie.statExp));

    // PC withdrawal via BoxManagementUI click path agrees
    const party: PokemonInstance[] = [PokemonFactory.create('cyndaquil', 5)];
    const boxManager = new BoxManager();
    const staleMaggie: PokemonInstance = {
      ...maggie,
      evs: undefined,
      stats: { hp: 50, attack: 10, defense: 10, spAttack: 10, spDefense: 10, speed: 10 },
      currentHp: 50,
    };
    boxManager.getBox(0)!.pokemon[0] = staleMaggie;

    const ui = new BoxManagementUI();
    ui.open(party, boxManager, { onSave: () => {}, onClose: () => {} });
    ui.selectSlot('box', 0);
    ui.initiateMove();
    ui.selectSlot('party', 1);
    ui.close();

    expect(party).toHaveLength(2);
    expect(party[1].stats).toEqual(referenceCalcMonStats(maggie.baseStats, 32, MAGGIE_IVS, maggie.statExp));
  });

  it('loads old saves safely and recalculates stale/legacy stats cleanly', async () => {
    const saveManager = new SaveManager();
    const legacyNoFields: PokemonInstance = {
      ...PokemonFactory.create('totodile', 10),
    };
    delete legacyNoFields.ivs;
    delete legacyNoFields.evs;
    delete legacyNoFields.statExp;

    // Simulate an old-vitamin mon with flat +4 baked into attack and stale stats
    const legacyFlatVitamin: PokemonInstance = {
      ...PokemonFactory.create('chikorita', 10),
      stats: {
        ...PokemonFactory.create('chikorita', 10).stats,
        attack: PokemonFactory.create('chikorita', 10).stats.attack + 4,
      },
    };
    // Simulate a boxed mon with statExp saved but no evs synced
    const legacyBoxedStatExp: PokemonInstance = {
      ...PokemonFactory.create('cyndaquil', 20),
      statExp: { hp: 25600, spAttack: 25600 },
    };
    delete legacyBoxedStatExp.evs;

    const boxManager = new BoxManager();
    boxManager.getBox(0)!.pokemon[0] = legacyBoxedStatExp;

    const snapshot = SaveStateReconciler.createSaveSnapshot({
      playTimeSeconds: 100,
      playerName: 'GOLD',
      playerGender: 'BOY',
      rivalName: 'SILVER',
      player: { x: 4, y: 4, direction: 'DOWN' },
      mapId: 'new_bark_town',
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      inventory: SaveStateReconciler.createEmptyBag(),
      playerParty: [legacyNoFields, legacyFlatVitamin],
      boxManager,
      roamingManager: new RoamingManager(),
      defeatedTrainers: new Set(),
      visitedMaps: new Set(['new_bark_town']),
      storyFlags: new Set(),
      seenSpecies: new Set(['totodile', 'chikorita', 'cyndaquil']),
      overworldItemManager: new OverworldItemManager(),
      gameOptions: SaveManager.getDefaultOptions(),
      missionManager: new MissionManager(),
      dayCareManager: new DayCareManager(),
      kurtCraftingManager: null,
      bugContestManager: null,
    });

    await saveManager.saveGame(snapshot);
    const loaded = (await saveManager.loadGame())!;
    const hydratedParty: PokemonInstance[] = [];
    const hydratedBoxes = new BoxManager();
    SaveStateReconciler.hydrateGameState(loaded, {
      playTimeSeconds: { val: 0 },
      playerName: { val: '' },
      playerGender: { val: 'BOY' },
      rivalName: { val: '' },
      playerParty: hydratedParty,
      playerBox: [],
      boxManager: hydratedBoxes,
      gameOptions: SaveManager.getDefaultOptions(),
      inventory: SaveStateReconciler.createEmptyBag(),
      defeatedTrainers: new Set(),
      storyFlags: new Set(),
      seenSpecies: new Set(),
      overworldItemManager: new OverworldItemManager(),
      missionManager: new MissionManager(),
      gameClock: new GameClock(),
      roamingManager: new RoamingManager(),
    } as any);

    // 1. Legacy mon with no ivs/evs/statExp levels up cleanly
    const exp1 = (hydratedParty[0].nextLevelExp ?? 11 ** 3) - (hydratedParty[0].exp ?? 10 ** 3);
    PokemonExpAndBadgeScaling.gainExp(hydratedParty[0], exp1);
    expect(hydratedParty[0].stats).toEqual(
      referenceCalcMonStats(hydratedParty[0].baseStats, 11)
    );

    // 2. Legacy flat-vitamin mon converges to exact CalcMonStats on next recalculation
    useVitamin(hydratedParty[1], 'protein');
    expect(hydratedParty[1].stats).toEqual(
      referenceCalcMonStats(hydratedParty[1].baseStats, 10, undefined, hydratedParty[1].statExp)
    );

    // 3. Legacy boxed mon with statExp only gets BOTH spAttack and spDefense recalculated on withdrawal
    const expectedBoxed = referenceCalcMonStats(
      legacyBoxedStatExp.baseStats,
      20,
      undefined,
      legacyBoxedStatExp.statExp
    );
    const withdrawn = hydratedBoxes.withdraw(0, 0)!;
    expect(withdrawn.stats).toEqual(expectedBoxed);
    expect(withdrawn.stats.spAttack).toBeGreaterThan(
      referenceCalcMonStats(legacyBoxedStatExp.baseStats, 20).spAttack
    );
    expect(withdrawn.stats.spDefense).toBeGreaterThan(
      referenceCalcMonStats(legacyBoxedStatExp.baseStats, 20).spDefense
    );
  });

  it('swapPartyAndBox Case 3 (1-to-1 swap) recalculates withdrawn mon stats', () => {
    const party: PokemonInstance[] = [PokemonFactory.create('totodile', 10)];
    const storage = StorageManager.createDefaultStorage();
    const boxed = PokemonFactory.create('cyndaquil', 25);
    boxed.statExp = { attack: 65535, speed: 65535 };
    boxed.stats = { hp: 10, attack: 10, defense: 10, spAttack: 10, spDefense: 10, speed: 10 };
    storage.boxes[0].pokemon[2] = boxed;

    const ok = StorageManager.swapPartyAndBox(party, 0, storage, 0, 2);
    expect(ok).toBe(true);
    expect(party[0].speciesId).toBe('cyndaquil');
    expect(party[0].stats).toEqual(
      referenceCalcMonStats(boxed.baseStats, 25, undefined, boxed.statExp)
    );
  });
});
