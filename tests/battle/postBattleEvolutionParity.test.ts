import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { runPostBattleEvolutions } from '../../src/battle/state/PostBattleEvolutionHelper';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import type { BattleSessionContext } from '../../src/types/gameContext';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const raw = (file: string) =>
  fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw', file), 'utf8');

const normalizeSpeciesId = (asmName: string): string =>
  asmName.toLowerCase().replace(/[^a-z0-9]/g, '');

interface LevelEvoEntry {
  from: string;
  to: string;
  level: number;
  statRule?: 'ATK_GT_DEF' | 'ATK_LT_DEF' | 'ATK_EQ_DEF';
}

interface NonLevelEvoEntry {
  from: string;
  to: string;
  kind: 'EVOLVE_ITEM' | 'EVOLVE_TRADE';
}

function parseEvosAttacks(): {
  levelEvos: LevelEvoEntry[];
  nonLevelEvos: NonLevelEvoEntry[];
} {
  const src = raw('data__pokemon__evos_attacks.asm');
  const levelEvos: LevelEvoEntry[] = [];
  const nonLevelEvos: NonLevelEvoEntry[] = [];
  let current: string | null = null;
  let inEvos = false;

  for (const line of src.split(/\r?\n/)) {
    const label = line.match(/^([A-Za-z0-9_]+)EvosAttacks:/);
    if (label) {
      current = normalizeSpeciesId(label[1]);
      inEvos = true;
      continue;
    }
    if (!current || !inEvos) continue;

    const trimmed = line.trim();
    if (trimmed === 'db 0 ; no more evolutions') {
      inEvos = false;
      continue;
    }

    const levelMatch = trimmed.match(/^db\s+EVOLVE_LEVEL,\s*(\d+),\s*([A-Z0-9_]+)/);
    if (levelMatch) {
      levelEvos.push({
        from: current,
        to: normalizeSpeciesId(levelMatch[2]),
        level: Number(levelMatch[1]),
      });
      continue;
    }

    const statMatch = trimmed.match(
      /^db\s+EVOLVE_STAT,\s*(\d+),\s*(ATK_GT_DEF|ATK_LT_DEF|ATK_EQ_DEF),\s*([A-Z0-9_]+)/
    );
    if (statMatch) {
      levelEvos.push({
        from: current,
        to: normalizeSpeciesId(statMatch[3]),
        level: Number(statMatch[1]),
        statRule: statMatch[2] as LevelEvoEntry['statRule'],
      });
      continue;
    }

    const itemMatch = trimmed.match(/^db\s+EVOLVE_ITEM,\s*[A-Z0-9_]+,\s*([A-Z0-9_]+)/);
    if (itemMatch) {
      nonLevelEvos.push({
        from: current,
        to: normalizeSpeciesId(itemMatch[1]),
        kind: 'EVOLVE_ITEM',
      });
      continue;
    }

    const tradeMatch = trimmed.match(/^db\s+EVOLVE_TRADE,\s*(?:[A-Z0-9_]+|-1),\s*([A-Z0-9_]+)/);
    if (tradeMatch) {
      nonLevelEvos.push({
        from: current,
        to: normalizeSpeciesId(tradeMatch[1]),
        kind: 'EVOLVE_TRADE',
      });
    }
  }

  return { levelEvos, nonLevelEvos };
}

const { levelEvos, nonLevelEvos } = parseEvosAttacks();

function makeMon(entry: LevelEvoEntry): PokemonInstance {
  const mon = PokemonFactory.create(entry.from, entry.level);
  if (entry.statRule === 'ATK_GT_DEF') {
    mon.stats.attack = 50;
    mon.stats.defense = 40;
  } else if (entry.statRule === 'ATK_LT_DEF') {
    mon.stats.attack = 40;
    mon.stats.defense = 50;
  } else if (entry.statRule === 'ATK_EQ_DEF') {
    mon.stats.attack = 45;
    mon.stats.defense = 45;
  }
  return mon;
}

function makeMinimalCtx(party: PokemonInstance[]) {
  const playEvolutionScene = vi.fn(async (_p: PokemonInstance, targetSpecies: string) => ({
    evolved: true,
    targetSpecies,
  }));
  const ctx = {
    playerParty: party,
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    gameClock: new GameClock(),
    playEvolutionScene,
    openMoveReplacementModal: vi.fn(async () => null),
    overworldHUD: { showToast: vi.fn() },
  } as unknown as BattleSessionContext;
  return { ctx, playEvolutionScene };
}

describe('Post-battle evolution checks parity with pokecrystal', () => {
  it('matches original ASM control flow for wEvolvableFlags', () => {
    const startBattle = raw('engine__battle__start_battle.asm');
    const battleCore = raw('engine__battle__core.asm');
    const evolve = raw('engine__pokemon__evolve.asm');

    expect(startBattle).toMatch(/ld\s+\[wEvolvableFlags\],\s*a/);
    expect(battleCore).toMatch(
      /\.level_loop[\s\S]*?ld\s+hl,\s*wEvolvableFlags[\s\S]*?ld\s+b,\s*SET_FLAG[\s\S]*?predef\s+SmallFarFlagAction/
    );
    expect(battleCore).toMatch(
      /ExitBattle:[\s\S]*?xor\s+a\s*\n\s*ld\s+\[wForceEvolution\],\s*a\s*\n\s*predef\s+EvolveAfterBattle/
    );
    expect(evolve).toMatch(
      /EvolveAfterBattle_MasterLoop:[\s\S]*?ld\s+hl,\s*wEvolvableFlags[\s\S]*?ld\s+b,\s*CHECK_FLAG[\s\S]*?call\s+EvoFlagAction[\s\S]*?ld\s+a,\s*c\s*\n\s*and\s+a\s*\n\s*jp\s+z,\s*EvolveAfterBattle_MasterLoop/
    );
    expect(levelEvos.length).toBe(86);
    expect(nonLevelEvos.length).toBeGreaterThanOrEqual(20);
  });

  it('table: EVERY EVOLVE_LEVEL and EVOLVE_STAT species skips evolution when it did NOT level up', async () => {
    for (const entry of levelEvos) {
      const mon = makeMon(entry);
      const { ctx, playEvolutionScene } = makeMinimalCtx([mon]);

      await runPostBattleEvolutions(ctx, new Set());

      expect(
        playEvolutionScene,
        `${entry.from} -> ${entry.to} (Lv. ${entry.level}${entry.statRule ? `, ${entry.statRule}` : ''}) must NOT evolve without leveling up`
      ).not.toHaveBeenCalled();
      expect(mon.speciesId).toBe(entry.from);
    }
  });

  it('table: EVERY EVOLVE_LEVEL and EVOLVE_STAT species evolves when it DID level up (conscious or fainted after)', async () => {
    for (const entry of levelEvos) {
      const conscious = makeMon(entry);
      const { ctx: cCtx, playEvolutionScene: cSpy } = makeMinimalCtx([conscious]);
      await runPostBattleEvolutions(cCtx, new Set([conscious.uid]));
      expect(cSpy, `${entry.from} (conscious) should evolve into ${entry.to}`).toHaveBeenCalledWith(
        conscious,
        entry.to
      );
      expect(conscious.speciesId).toBe(entry.to);

      const faintedAfter = makeMon(entry);
      faintedAfter.currentHp = 0;
      const { ctx: fCtx, playEvolutionScene: fSpy } = makeMinimalCtx([faintedAfter]);
      await runPostBattleEvolutions(fCtx, new Set([faintedAfter.uid]));
      expect(fSpy, `${entry.from} (fainted after level-up) should evolve into ${entry.to}`).toHaveBeenCalledWith(
        faintedAfter,
        entry.to
      );
      expect(faintedAfter.speciesId).toBe(entry.to);
    }
  });

  it('table: Everstone suppresses EVERY EVOLVE_LEVEL and EVOLVE_STAT evolution even after level-up', async () => {
    for (const entry of levelEvos) {
      const mon = makeMon(entry);
      mon.heldItem = 'everstone';
      const { ctx, playEvolutionScene } = makeMinimalCtx([mon]);

      await runPostBattleEvolutions(ctx, new Set([mon.uid]));

      expect(playEvolutionScene, `${entry.from} holding Everstone must NOT evolve`).not.toHaveBeenCalled();
      expect(mon.speciesId).toBe(entry.from);
    }
  });

  it('table: EVOLVE_ITEM and EVOLVE_TRADE species never evolve via item/trade after battle even on level-up', async () => {
    for (const entry of nonLevelEvos) {
      // Slowpoke has a level-37 evolution (Slowbro) alongside its trade evolution (Slowking);
      // test below Slowbro's threshold so only the EVOLVE_ITEM / EVOLVE_TRADE path is tested.
      const mon = PokemonFactory.create(entry.from, 10);
      const { ctx, playEvolutionScene } = makeMinimalCtx([mon]);

      await runPostBattleEvolutions(ctx, new Set([mon.uid]));

      expect(
        playEvolutionScene,
        `${entry.from} (${entry.kind} -> ${entry.to}) must NOT evolve after battle`
      ).not.toHaveBeenCalled();
      expect(mon.speciesId).toBe(entry.from);
    }
  });
});

describe('End-to-end BattleSessionController post-battle evolution flow', () => {
  let battleHUD: BattleHUD;

  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false,
    };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
    vi.spyOn(battleHUD, 'showPartyMenu').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => vi.restoreAllMocks());

  async function until(condition: () => boolean) {
    for (let i = 0; i < 60 && !condition(); i++) await new Promise((r) => setTimeout(r, 0));
    expect(condition()).toBe(true);
  }

  it('evolves only the party member that actually leveled up during a won battle', async () => {
    const leadNotLeveling = PokemonFactory.create('cyndaquil', 14, ['tackle']);
    const benchNotLeveling = PokemonFactory.create('caterpie', 10, ['tackle']);
    const benchLeveling = PokemonFactory.create('weedle', 6, ['poisonsting']);
    // Put Weedle 1 EXP below Lv. 7 so a single fainted Magikarp levels it up via Exp. Share
    benchLeveling.exp = benchLeveling.nextLevelExp - 1;

    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;

    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const gameClock = new GameClock();
    gameClock.setSimulatedHour(12);
    const done = vi.fn();
    const playEvolutionScene = vi.fn(async (_p: PokemonInstance, targetSpecies: string) => ({
      evolved: true,
      targetSpecies,
    }));

    const ctx = {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      playerParty: [leadNotLeveling, benchNotLeveling, benchLeveling],
      playerBox: [],
      boxManager: {
        flatten: () => [],
        deposit: () => ({ boxIndex: 0, rolledOver: false }),
        getBox: () => ({ name: 'BOX 1' }),
      },
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop,
        startBattle: anim,
        animateAttack: anim,
        animateDamage: anim,
        animateFaint: anim,
        animateStatChange: anim,
        animateThrowBall: anim,
        animateShake: anim,
        endBattle: noop,
      },
      inventory: { money: 0, items: {}, balls: { 'poke-ball': 1 }, badges: [], berries: {} },
      gameClock,
      gameOptions: { expShare: 'CAPPED' },
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      playEvolutionScene,
      openMoveReplacementModal: vi.fn(async () => null),
    };

    await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
      onBattleEnd: done,
    });

    const root = (battleHUD as any).rootElement;
    root.querySelector('#btn-fight').click();
    root.querySelector('#move-btn-0').click();
    await until(() => done.mock.calls.length > 0);

    expect(playEvolutionScene).toHaveBeenCalledTimes(1);
    expect(playEvolutionScene).toHaveBeenCalledWith(benchLeveling, 'kakuna');
    expect(leadNotLeveling.speciesId).toBe('cyndaquil');
    expect(benchNotLeveling.speciesId).toBe('caterpie');
    expect(benchLeveling.speciesId).toBe('kakuna');
  });
});
