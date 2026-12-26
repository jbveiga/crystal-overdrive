import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { CatchCalculator, MOON_STONE_EVOLVERS } from '../../src/battle/CatchCalculator';
import { EffectivenessHelper } from '../../src/battle/EffectivenessHelper';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { MapManager } from '../../src/world/MapManager';
import { GameClock } from '../../src/core/GameClock';
import { BoxManager } from '../../src/world/BoxManager';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokeballId, PokemonGender, PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

function readRaw(file: string): string {
  return fs.readFileSync(path.join(RAW_DIR, file), 'utf8');
}

function dexEntryFileForSpecies(speciesId: string): string {
  const aliases: Record<string, string> = {
    nidoranf: 'nidoran_f',
    nidoranm: 'nidoran_m',
    farfetchd: 'farfetch_d',
    mrmime: 'mr__mime',
    hooh: 'ho_oh',
  };
  return `data__pokemon__dex_entries__${aliases[speciesId] ?? speciesId}.asm`;
}

function parseDexWeightTenthsLb(speciesId: string): number {
  const text = readRaw(dexEntryFileForSpecies(speciesId));
  const match = text.match(/dw\s+\d+,\s*(\d+)/);
  if (!match) {
    throw new Error(`Could not parse weight for ${speciesId}`);
  }
  return Number(match[1]);
}

/** Exact integer math from HeavyBallMultiplier (engine/items/item_effects.asm:806-830). */
function heavyBallModifierFromAsm(weightTenthsLb: number): number {
  let hl = weightTenthsLb >> 1;
  let bc = hl >> 4;
  hl -= bc;
  bc = bc >> 1;
  hl -= bc;
  const c = (hl >> 8) & 0xff;
  if (c < 4) return -20; // HIGH(1024) = 4
  if (c < 8) return 0; // HIGH(2048) = 8
  if (c < 12) return 20; // HIGH(3072) = 12
  if (c < 16) return 30; // HIGH(4096) = 16
  return 40; // HIGH(65280) = 255
}

function parseFleeMonsFromAsm(): string[] {
  const text = readRaw('data__wild__flee_mons.asm');
  const names: string[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\tdb\s+([A-Z0-9_]+)\s*$/);
    if (!m || m[1] === '-1') continue;
    names.push(m[1].toLowerCase().replace(/_/g, ''));
  }
  return names;
}

function parseMoonStoneEvolversFromAsm(): string[] {
  const text = readRaw('data__pokemon__evos_attacks.asm');
  const evolvers: string[] = [];
  let current = '';
  for (const line of text.split('\n')) {
    const label = line.match(/^([A-Za-z0-9]+)EvosAttacks:/);
    if (label) {
      current = label[1].toLowerCase();
      continue;
    }
    if (/\bdb\s+EVOLVE_ITEM,\s*MOON_STONE\b/.test(line)) {
      evolvers.push(current);
    }
  }
  return evolvers.sort();
}

function parseFriendBallHappinessFromAsm(): number {
  const text = readRaw('constants__pokemon_data_constants.asm');
  const m = text.match(/DEF\s+FRIEND_BALL_HAPPINESS\s+EQU\s+(\d+)/);
  if (!m) throw new Error('FRIEND_BALL_HAPPINESS not found');
  return Number(m[1]);
}

const CRYSTAL_BALLS: PokeballId[] = [
  'poke-ball',
  'great-ball',
  'ultra-ball',
  'level-ball',
  'lure-ball',
  'fast-ball',
  'friend-ball',
  'moon-ball',
  'love-ball',
  'heavy-ball',
  'park-ball',
];

function findIn(el: MockElement, pred: (c: MockElement) => boolean): MockElement | undefined {
  for (const child of el.children) {
    if (pred(child)) return child;
    const found = findIn(child, pred);
    if (found) return found;
  }
  return undefined;
}

describe('Poké Ball catch formulas vs scripts/pokecrystal_raw/engine__items__item_effects.asm', () => {
  let doc: MockDocument;
  let battleHUD: BattleHUD;
  const itemEffectsAsm = readRaw('engine__items__item_effects.asm');
  const friendBallHappiness = parseFriendBallHappinessFromAsm();
  const fleeMons = parseFleeMonsFromAsm();
  const moonStoneEvolversAsm = parseMoonStoneEvolversFromAsm();

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    (MockElement.prototype as unknown as { classList?: object }).classList ??= {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false,
    };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  function makeContext(opts: {
    playerParty: PokemonInstance[];
    balls?: Partial<Record<PokeballId, number>>;
    rng?: number;
  }): { ctx: BattleSessionContext; boxManager: BoxManager } {
    const mapManager = new MapManager();
    mapManager.registerMap({
      id: 'route_29',
      name: 'Route 29',
      width: 20,
      height: 10,
      tilesetId: 'johto',
      tiles: new Array(200).fill(0),
      collisionGrid: new Array(200).fill(0),
      warps: [],
      connections: [],
      bgEvents: [],
    });
    mapManager.setCurrentMap('route_29');
    const gameClock = new GameClock();
    gameClock.setSimulatedHour(12);
    const boxManager = new BoxManager();
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const balls =
      opts.balls ??
      Object.fromEntries(CRYSTAL_BALLS.map((b) => [b, 5]));
    const ctx: BattleSessionContext = {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set(),
      caughtSpecies: new Set(),
      playerParty: opts.playerParty,
      playerBox: [],
      setPlayerBox: noop,
      healPlayerParty: noop,
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop,
        startBattle: anim,
        animateThrowBall: anim,
        animateShake: anim,
        animateAttack: anim,
        animateDamage: anim,
        animateFaint: anim,
        animateStatChange: anim,
        endBattle: noop,
      } as never,
      inventory: {
        money: 0,
        items: {},
        balls,
        badges: [],
        berries: {},
      } as never,
      gameClock,
      gameOptions: {},
      eventBus: { emit: noop },
      mapManager,
      boxManager,
      storyFlags: new Set(),
      bugContestManager: { state: { isActive: false } } as never,
      roamingManager: { markCaught: noop, markDefeated: noop, getAllRoamers: () => [] } as never,
      missionManager: {} as never,
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: vi.fn(),
      respawnAtLastPokecenter: anim,
      promptBugContestSpecimenSwap: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: false })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
    return { ctx, boxManager };
  }

  async function throwViaRealBagUI(
    ctx: BattleSessionContext,
    enemy: PokemonInstance,
    ballId: PokeballId,
    options: TriggerBattleOptions = {}
  ) {
    const attemptSpy = vi.spyOn(CatchCalculator, 'attemptCatch');
    await BattleSessionController.runBattleSession(ctx, enemy, { isTrainer: false, ...options });
    const hud = battleHUD as unknown as { rootElement: MockElement; bagMenu: MockElement };
    const bagBtn = hud.rootElement.querySelector('#btn-bag') as unknown as MockElement;
    bagBtn.click();
    const ballsTab = findIn(hud.bagMenu, (c) => c.className === 'battle-bag-tab-balls')!;
    ballsTab.click();
    const ballBtn = findIn(hud.bagMenu, (c) => c.getAttribute('data-ball-id') === ballId);
    expect(ballBtn, `Battle Bag button for ${ballId}`).toBeDefined();
    ballBtn!.click();
    expect(attemptSpy).toHaveBeenCalledTimes(1);
    const result = attemptSpy.mock.results[0].value as ReturnType<typeof CatchCalculator.attemptCatch>;
    attemptSpy.mockRestore();
    return result;
  }

  it('documents BallMultiplierFunctionTable entries from item_effects.asm', () => {
    expect(itemEffectsAsm).toMatch(/dbw\s+ULTRA_BALL,\s+UltraBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+GREAT_BALL,\s+GreatBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+PARK_BALL,\s+ParkBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+HEAVY_BALL,\s+HeavyBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+LEVEL_BALL,\s+LevelBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+LURE_BALL,\s+LureBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+FAST_BALL,\s+FastBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+MOON_BALL,\s+MoonBallMultiplier/);
    expect(itemEffectsAsm).toMatch(/dbw\s+LOVE_BALL,\s+LoveBallMultiplier/);
    expect(friendBallHappiness).toBe(200);
    expect(fleeMons.length).toBe(23);
    expect(moonStoneEvolversAsm).toEqual(['clefairy', 'jigglypuff', 'nidorina', 'nidorino']);
  });

  it('throws all 11 Crystal balls through the real Battle Bag UI and applies expected multipliers', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const cases: Array<{
      ballId: PokeballId;
      playerSpecies: string;
      playerLevel: number;
      playerGender?: PokemonGender;
      enemySpecies: string;
      enemyLevel: number;
      enemyGender?: PokemonGender;
      options?: TriggerBattleOptions;
      expectedMult: number;
    }> = [
      { ballId: 'poke-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'pidgey', enemyLevel: 5, expectedMult: 1.0 },
      { ballId: 'great-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'pidgey', enemyLevel: 5, expectedMult: 1.5 },
      { ballId: 'ultra-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'pidgey', enemyLevel: 5, expectedMult: 2.0 },
      { ballId: 'park-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'caterpie', enemyLevel: 5, expectedMult: 1.5 },
      { ballId: 'level-ball', playerSpecies: 'typhlosion', playerLevel: 40, enemySpecies: 'pidgey', enemyLevel: 5, expectedMult: 8.0 },
      { ballId: 'lure-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'magikarp', enemyLevel: 5, options: { isFishing: true }, expectedMult: 3.0 },
      { ballId: 'fast-ball', playerSpecies: 'cyndaquil', playerLevel: 40, enemySpecies: 'raikou', enemyLevel: 40, expectedMult: 4.0 },
      { ballId: 'friend-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'pidgey', enemyLevel: 5, expectedMult: 1.0 },
      { ballId: 'moon-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'clefairy', enemyLevel: 10, expectedMult: 4.0 },
      { ballId: 'love-ball', playerSpecies: 'pidgey', playerLevel: 15, playerGender: 'M', enemySpecies: 'pidgey', enemyLevel: 5, enemyGender: 'F', expectedMult: 8.0 },
      { ballId: 'heavy-ball', playerSpecies: 'cyndaquil', playerLevel: 15, enemySpecies: 'snorlax', enemyLevel: 30, expectedMult: 1.0 },
    ];

    for (const c of cases) {
      const player: PokemonInstance = { ...PokemonFactory.create(c.playerSpecies, c.playerLevel) };
      if (c.playerGender) player.gender = c.playerGender;
      const enemy: PokemonInstance = { ...PokemonFactory.create(c.enemySpecies, c.enemyLevel) };
      if (c.enemyGender) enemy.gender = c.enemyGender;
      const { ctx } = makeContext({ playerParty: [player] });
      const res = await throwViaRealBagUI(ctx, enemy, c.ballId, c.options);
      expect(res.ballMultiplier, c.ballId).toBe(c.expectedMult);
    }

    const parkPalette = EffectivenessHelper.getPokeballPalette('park-ball');
    const parkPath = path.resolve(process.cwd(), 'public', parkPalette.spritePath.replace(/^\.\//, ''));
    expect(fs.existsSync(parkPath), parkPath).toBe(true);
  });

  it('matches LevelBallMultiplier integer floor boundaries from item_effects.asm:1032', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const rows: Array<[number, number, number]> = [
      [5, 5, 1.0],
      [6, 5, 2.0],
      [10, 5, 2.0], // floor(10/2) = 5, 5 < 5 is false
      [11, 5, 2.0], // floor(11/2) = 5, 5 < 5 is false
      [12, 5, 4.0], // floor(12/2) = 6, 5 < 6 is true
      [20, 5, 4.0], // floor(20/4) = 5, 5 < 5 is false
      [23, 5, 4.0], // floor(23/4) = 5, 5 < 5 is false
      [24, 5, 8.0], // floor(24/4) = 6, 5 < 6 is true
      [40, 5, 8.0],
      [100, 25, 4.0], // floor(100/4) = 25, 25 < 25 is false
      [100, 24, 8.0], // floor(100/4) = 25, 24 < 25 is true
    ];
    for (const [playerLvl, enemyLvl, expected] of rows) {
      const player = PokemonFactory.create('typhlosion', playerLvl);
      const enemy = PokemonFactory.create('pidgey', enemyLvl);
      const { ctx } = makeContext({ playerParty: [player] });
      const res = await throwViaRealBagUI(ctx, enemy, 'level-ball');
      expect(res.ballMultiplier, `player Lv${playerLvl} vs enemy Lv${enemyLvl}`).toBe(expected);
    }
  });

  it('Friend Ball sets caught Pokémon friendship to FRIEND_BALL_HAPPINESS (200) for party and PC box captures', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    // 1. Party capture (party.length < 6)
    const partyLead = PokemonFactory.create('cyndaquil', 20);
    const partyTarget = PokemonFactory.create('pidgey', 5);
    partyTarget.currentHp = 1;
    partyTarget.status = 'SLP';
    partyTarget.friendship = 70;
    const partyRun = makeContext({ playerParty: [partyLead] });
    await throwViaRealBagUI(partyRun.ctx, partyTarget, 'friend-ball');
    await vi.waitFor(() => expect(partyRun.ctx.playerParty.length).toBe(2));
    expect(partyRun.ctx.playerParty[1].friendship).toBe(friendBallHappiness);

    // 2. PC Box capture (party.length === 6)
    const fullParty = Array.from({ length: 6 }, () => PokemonFactory.create('cyndaquil', 20));
    const boxTarget = PokemonFactory.create('rattata', 5);
    boxTarget.currentHp = 1;
    boxTarget.status = 'SLP';
    boxTarget.friendship = 70;
    const boxRun = makeContext({ playerParty: fullParty });
    await throwViaRealBagUI(boxRun.ctx, boxTarget, 'friend-ball');
    await vi.waitFor(() => expect(boxRun.boxManager.flatten().length).toBe(1));
    expect(boxRun.boxManager.flatten()[0].friendship).toBe(friendBallHappiness);
  });

  it('keeps Love Ball boosting opposite gender as decided', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const player: PokemonInstance = { ...PokemonFactory.create('pidgey', 15), gender: 'M' };
    const oppEnemy: PokemonInstance = { ...PokemonFactory.create('pidgey', 5), gender: 'F' };
    const sameEnemy: PokemonInstance = { ...PokemonFactory.create('pidgey', 5), gender: 'M' };
    expect((await throwViaRealBagUI(makeContext({ playerParty: [player] }).ctx, oppEnemy, 'love-ball')).ballMultiplier).toBe(8.0);
    expect((await throwViaRealBagUI(makeContext({ playerParty: [player] }).ctx, sameEnemy, 'love-ball')).ballMultiplier).toBe(1.0);
  });

  it('compares all 251 Gen 2 dex_entries weights against HeavyBallMultiplier (pins the 5 known diffs awaiting test exception)', () => {
    const species = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
    expect(species.length).toBe(251);

    const diffs: Array<{ id: string; asmMod: number; currentMod: number }> = [];
    for (const sp of species) {
      const asmWeight = parseDexWeightTenthsLb(sp.id);
      const asmMod = heavyBallModifierFromAsm(asmWeight);
      const currentMod = CatchCalculator.getHeavyBallModifier(sp.weightkg);
      if (asmMod !== currentMod) {
        diffs.push({ id: sp.id, asmMod, currentMod });
      }
    }

    // Only 5 species differ from the original Crystal weights/tiers (awaiting written test exception
    // for tests/battle/ballCatchContext.test.ts:258,263 before switching live Heavy Ball logic).
    expect(diffs).toEqual([
      { id: 'venusaur', asmMod: -20, currentMod: 0 },
      { id: 'golem', asmMod: 20, currentMod: 30 },
      { id: 'snorlax', asmMod: 40, currentMod: 30 },
      { id: 'meganium', asmMod: -20, currentMod: 0 },
      { id: 'tyranitar', asmMod: 0, currentMod: 20 },
    ]);
  });

  it('pins the known Fast Ball and Moon Ball conflicts against existing tests', () => {
    // Original Moon Ball only matches the 4 Moon Stone evolvers; MOON_STONE_EVOLVERS also has nidoranf/nidoranm
    // (pinned by tests/battle/moonStoneAndTrainerSpeciesIds.test.ts:186-222).
    const extraInMoon = Array.from(MOON_STONE_EVOLVERS)
      .filter((id) => !moonStoneEvolversAsm.includes(id))
      .sort();
    expect(extraInMoon).toEqual(['nidoranf', 'nidoranm']);

    // Original Fast Ball uses FleeMons (23 species); current code uses Base Speed >= 100
    // (pinned by tests/CatchCalculator.test.ts:16 and tests/KurtCrafting.test.ts:228-235).
    const speedOnly = fleeMons.filter((id) => {
      const dexId = id === 'mrmime' ? 'mrmime' : id;
      const sp = Dex.species.get(dexId);
      return sp.baseStats.spe >= 100;
    });
    expect(speedOnly.sort()).toEqual(['entei', 'raikou', 'zapdos']);
  });
});
