/**
 * Bug-Catching Contest, live: the 20-minute clock and the Park Ball count run in the real game loop
 * and the real battle path, both endings send the player to the gate for the judging, the Route 36
 * gate guard runs the contest like the Route 35 officer, and judge score / NPC records equal the
 * original (engine/events/bug_contest/judging.asm ContestScore, data/events/bug_contest_winners.asm).
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BugContestManager,
  DEFAULT_NPC_CONTEST_RECORDS,
  calculateJudgeScore,
  judgeContestRank,
} from '../../src/world/BugContestManager';
import { finishBugContest, BUG_CONTEST_RESULTS_WARP } from '../../src/world/bugContestFinish';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { getNpcsForMap } from '../../src/world/npcData';
import { MapManager } from '../../src/world/MapManager';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const raw = (f: string) => fs.readFileSync(path.join(repoRoot, 'scripts/pokecrystal_raw', f), 'utf8');
const nationalParkMap: MapData = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/assets/data/maps/national_park.json'), 'utf8')
);
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- original data

describe('NPC contest records equal data/events/bug_contest_winners.asm', () => {
  const asm = raw('data__events__bug_contest_winners.asm');
  const rows = [...asm.matchAll(/^\s*dbw\s+([A-Z0-9_]+),\s*(\d+)/gm)].map((m) => ({
    species: m[1].toLowerCase(),
    score: Number(m[2]),
  }));

  it('has all 10 contestants x 3 entries, each with its original species and score', () => {
    expect(rows.length).toBe(30);
    const key = (r: { species: string; score: number }) => `${r.species}:${r.score}`;
    const got = DEFAULT_NPC_CONTEST_RECORDS.map((e) => key({ species: e.speciesId, score: e.score })).sort();
    expect(got).toEqual(rows.map(key).sort());
    expect(DEFAULT_NPC_CONTEST_RECORDS.every((e) => !e.isPlayer)).toBe(true);
  });

  it('lists the best score first and the game keeps every NPC record when the player records one', () => {
    const scores = DEFAULT_NPC_CONTEST_RECORDS.map((e) => e.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    const m = new BugContestManager();
    m.recordLeaderboardEntry({ ...DEFAULT_NPC_CONTEST_RECORDS[0], id: 'p', isPlayer: true, score: 1 });
    expect(m.getTopLeaderboard(100).filter((e) => !e.isPlayer).length).toBe(30);
  });
});

describe('judge score equals the original ContestScore', () => {
  /** judging.asm DV step, register by register: DVs 0 = Atk|Def, DVs 1 = Spd|Spc. */
  function asmDvBonus(dvs0: number, dvs1: number): number {
    let b = dvs0;
    let c = ((b & 0x2) << 1) << 1;
    b = ((b << 4) | (b >> 4)) & 0xff;
    let a = ((b & 0x2) << 1);
    a += c;
    const d = a;
    b = dvs1;
    c = b & 0x2;
    b = ((b << 4) | (b >> 4)) & 0xff;
    a = (b & 0x2) >> 1;
    a += c;
    a += c;
    a += d;
    a += d;
    return a;
  }
  const mon = (dv: { atk: number; def: number; spd: number; spc: number }, over: Partial<PokemonInstance> = {}) => {
    const m = PokemonFactory.create('scyther', 14);
    m.ivs = { hp: 0, attack: dv.atk * 2, defense: dv.def * 2, speed: dv.spd * 2, spAttack: dv.spc * 2, spDefense: dv.spc * 2 };
    m.stats = { hp: 50, attack: 40, defense: 30, speed: 35, spAttack: 25, spDefense: 28 };
    m.currentHp = 50;
    m.heldItem = undefined;
    Object.assign(m, over);
    return m;
  };

  const dvCases = [] as Array<{ atk: number; def: number; spd: number; spc: number }>;
  for (let v = 0; v < 16; v++) {
    dvCases.push({ atk: v, def: 15 - v, spd: (v * 5) & 15, spc: (v * 7 + 3) & 15 });
  }

  it.each(dvCases)('DVs %j: HP*4 + stats + DV bonus + HP/8', (dv) => {
    const bonus = asmDvBonus((dv.atk << 4) | dv.def, (dv.spd << 4) | dv.spc);
    expect(calculateJudgeScore(mon(dv))).toBe(50 * 4 + 40 + 30 + 35 + 25 + 28 + bonus + 6);
  });

  it('adds 1 for a held item, uses the remaining HP / 8, and scores nothing without a Pokémon', () => {
    const dv = { atk: 0, def: 0, spd: 0, spc: 0 };
    const base = calculateJudgeScore(mon(dv));
    expect(calculateJudgeScore(mon(dv, { heldItem: 'berry' }))).toBe(base + 1);
    expect(calculateJudgeScore(mon(dv, { currentHp: 8 }))).toBe(base - 6 + 1);
    expect(calculateJudgeScore(undefined)).toBe(0);
  });

  it('ranks like DetermineContestWinners: rng 0 gives 366/357/341, ties go to the player', () => {
    const zero = () => 0;
    const table = [[400, 1], [366, 1], [365, 2], [357, 2], [356, 3], [341, 3], [340, 4], [0, 4]];
    for (const [score, rank] of table) expect(judgeContestRank(score, zero), `score ${score}`).toBe(rank);
    // Every contestant at its best entry plus 7: 375 is the highest score anyone can reach
    const high = () => 0.999;
    expect(judgeContestRank(376, high)).toBe(1);
    expect(judgeContestRank(375, high)).toBe(1);
    expect(judgeContestRank(374, high)).not.toBe(1);
  });
});

// ---------------------------------------------------------------- the game loop

function tickerCtx(manager: BugContestManager, over: Record<string, any> = {}) {
  const mapManager = new MapManager();
  mapManager.registerMap(nationalParkMap);
  mapManager.setCurrentMap('national_park');
  const player = {
    id: 'player', x: 5, y: 5, targetX: 5, targetY: 5, startX: 5, startY: 5, direction: 'DOWN' as const,
    isMoving: false, progress: 0, stepParity: false, moveSpeed: 4, spriteType: 'gold', isPlayer: true,
  } as GridEntity;
  const gameClock = {
    tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
    getTimeOfDay: () => 'DAY' as const, getDayOfWeek: () => 2,
    getDayProgress: () => 0.5, getDayTintHex: () => 0xffffff, getDayTintAlpha: () => 0,
  };
  const noop = vi.fn();
  return {
    getGameState: () => 'OVERWORLD' as const, isCutsceneLocked: () => false, isDialogueOpen: () => false,
    isMenuOpen: () => false, isAnyModalOpen: () => false,
    player, mapManager, gameClock, storyFlags: new Set<string>(), visitedMaps: new Set(['national_park']),
    overworldItemManager: { getActiveItemBalls: () => [], getHarvestedFruitTreeIds: () => new Set() },
    roamingManager: { getActiveRoamerOnRoute: () => undefined }, missionManager: {},
    itemfinderHUD: { isActive: () => false },
    overworldHUD: { showToast: noop, openDialogue: noop, isDialogueOpen: () => false, getHeldDirection: () => null },
    audioManager: {}, overworldRenderer: { updateAmbientLighting: noop, spawnGrassRustle: noop, update: noop },
    bugContestManager: manager, dayCareManager: { onStepTaken: noop },
    playerParty: [{ speciesId: 'chikorita', level: 10, currentHp: 30, isEgg: false }],
    seenSpecies: new Set<string>(), defeatedTrainers: new Set<string>(),
    getActiveMapNpcs: () => [], populateWorldNpcs: () => [], handleMapTransition: noop, executeWarpTransition: noop,
    runTrainerSightSequence: noop, triggerSlowpokeWellGruntIntercept: noop, triggerBeastsAwakeningCutscene: noop,
    triggerBurnedTowerRivalBattle: noop, triggerCherrygroveRivalAmbush: noop, triggerAzaleaRivalAmbush: noop,
    saveCurrentGame: noop, triggerWildEncounter: noop, addPlayTimeDelta: noop, isSurfEnabled: () => false,
    ...over,
  } as any;
}

/** Game-loop frames of 0.25 s (the longest step the contest clock takes in one frame). */
function run(ctx: any, seconds: number) {
  for (let i = 0; i < seconds * 4; i++) OverworldTickerCoordinator.updateOverworldTick(0.25, ctx);
}

describe('the contest clock and ending run in the live game loop', () => {
  it('counts 20 minutes of real time, updates the HUD each second and ends once at 0:00', () => {
    const m = new BugContestManager();
    m.startContest();
    const onBugContestOver = vi.fn();
    const onBugContestClock = vi.fn();
    const ctx = tickerCtx(m, { onBugContestOver, onBugContestClock });
    run(ctx, 1199);
    expect(m.state.timeRemainingSec).toBe(1);
    expect(onBugContestOver).not.toHaveBeenCalled();
    expect(onBugContestClock).toHaveBeenCalledTimes(1199);
    run(ctx, 1);
    expect(onBugContestOver).toHaveBeenCalledTimes(1);
    expect(onBugContestOver).toHaveBeenCalledWith('time');
    run(ctx, 5);
    expect(onBugContestOver).toHaveBeenCalledTimes(1);
  });

  it('runs on 60 fps frames and does not run while a dialogue, a menu or a cutscene is up', () => {
    const m = new BugContestManager();
    m.startContest();
    const ctx = tickerCtx(m);
    for (let i = 0; i < 600; i++) OverworldTickerCoordinator.updateOverworldTick(1 / 60, ctx);
    expect(m.state.timeRemainingSec).toBe(1190);
    for (const pause of [
      { overworldHUD: { ...ctx.overworldHUD, isDialogueOpen: () => true } },
      { isAnyModalOpen: () => true },
      { isCutsceneLocked: () => true },
    ]) {
      const paused = tickerCtx(m, pause);
      run(paused, 120);
      expect(m.state.timeRemainingSec).toBe(1190);
    }
  });

  it('time up: announcement, warp to the Route 36 gate, then the judging gives the prize', async () => {
    const m = new BugContestManager();
    m.startContest();
    m.recordCatch(PokemonFactory.create('pinsir', 20));
    const items: string[] = [];
    const warps: any[] = [];
    const shown: string[][] = [];
    const flags = new Set<string>();
    const npcCtx: any = {
      playerName: 'GOLD', bugContestManager: m, storyFlags: flags, addOverworldItemToInventory: (i: string) => items.push(i),
      saveCurrentGame: vi.fn(), showToast: vi.fn(), destroyBugContestHUD: vi.fn(),
      openDialogue: (p: string[], _s?: string, cb?: () => void) => { shown.push(p); cb?.(); },
    };
    const ctx = tickerCtx(m, {
      onBugContestOver: (r: 'time' | 'balls') =>
        finishBugContest(r, {
          openDialogue: npcCtx.openDialogue, executeWarpTransition: async (w) => { warps.push(w); },
          getNpcContext: () => npcCtx,
        }),
    });
    run(ctx, 1200);
    await tick();
    expect(shown[0][0]).toContain("Time's up");
    expect(warps).toEqual([BUG_CONTEST_RESULTS_WARP]);
    expect(warps[0].targetMapId).toBe('route_36_national_park_gate');
    expect(m.state.isActive).toBe(false);
    expect(items.length).toBe(1);
    expect(flags.has('EVENT_BUG_CATCHING_CONTEST_COMPLETED')).toBe(true);
    expect(shown[shown.length - 1].join(' ')).toMatch(/Rank \d/);
  });

  it('the results warp lands on a walkable tile of the Route 36 gate', () => {
    const gate: MapData = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'public/assets/data/maps/route_36_national_park_gate.json'), 'utf8')
    );
    const t = gate.collisionGrid[BUG_CONTEST_RESULTS_WARP.targetY * gate.width + BUG_CONTEST_RESULTS_WARP.targetX];
    expect([0, 2]).toContain(t);
  });
});

// ---------------------------------------------------------------- the real battle path

describe('Park Balls through the real wild battle bag', () => {
  let battleHUD: BattleHUD;
  let root: MockElement;
  let manager: BugContestManager;
  let session: BattleSessionContext;
  let inventory: any;

  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    root = (battleHUD as any).rootElement;
    vi.spyOn(battleHUD, 'showMessage').mockImplementation(async () => {
      (battleHUD as any).actionMenu.style.display = 'none';
    });
    manager = new BugContestManager();
    manager.startContest();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function start(foe: PokemonInstance) {
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    inventory = { money: 0, items: {}, balls: { 'poke-ball': 5, 'great-ball': 3 }, badges: [], berries: {} };
    const lead = PokemonFactory.create('rattata', 50, ['tackle']);
    lead.stats.hp = 9999;
    lead.currentHp = 9999;
    session = {
      setGameState: noop, overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop }, player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop }, seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(), playerParty: [lead], playerBox: [], battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim, animateFaint: anim,
        animateStatChange: anim, animateSwitchPlayerPokemon: anim, animateSendOutNextPokemon: anim,
        animateThrowBall: anim, animateShake: anim, animateBreakout: anim, endBattle: noop,
      },
      inventory, gameClock: new GameClock(), gameOptions: { expShare: 'OFF' }, eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null }, storyFlags: new Set<string>(),
      bugContestManager: manager, roamingManager: { getAllRoamers: () => [] }, playerName: 'GOLD',
      cycleBattleSpeed: () => 1, saveCurrentGame: noop, respawnAtLastPokecenter: noop,
      playEvolutionScene: async () => {}, promptBugContestSpecimenSwap: async (c: PokemonInstance) => { manager.recordCatch(c); },
    } as unknown as BattleSessionContext;
    void BattleSessionController.runBattleSession(session, foe, {});
    for (let i = 0; i < 10; i++) await tick();
  }

  const openBalls = async () => {
    (root.querySelector('#btn-bag') as MockElement).click();
    (root.querySelector('.battle-bag-tab-balls') as MockElement).click();
    for (let i = 0; i < 3; i++) await tick();
    return ballButtons().map((b) => b.getAttribute('data-ball-id'));
  };
  const ballButtons = (): MockElement[] => {
    const found: MockElement[] = [];
    const walk = (el: MockElement) => {
      if (el.getAttribute('data-ball-id')) found.push(el);
      el.children.forEach(walk);
    };
    walk(root);
    return found;
  };
  const parkBallButton = () => ballButtons().find((b) => b.getAttribute('data-ball-id') === 'park-ball')!;

  it('offers only Park Balls with the contest count, and each throw spends one and none of the bag', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    await start(PokemonFactory.create('caterpie', 5));
    expect(await openBalls()).toEqual(['park-ball']);
    const btn = parkBallButton();
    expect(btn.innerHTML + btn.textContent).toContain('20');
    btn.click();
    for (let i = 0; i < 10; i++) await tick();
    expect(manager.state.ballsRemaining).toBe(19);
    expect(inventory.balls).toEqual({ 'poke-ball': 5, 'great-ball': 3 });
  });

  it('the last Park Ball ends the contest and a catch with it still counts; the loop then sends you to the results', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    manager.state.ballsRemaining = 1;
    const foe = PokemonFactory.create('caterpie', 5);
    foe.currentHp = 1;
    await start(foe);
    await openBalls();
    parkBallButton().click();
    for (let i = 0; i < 30; i++) await tick();
    expect(manager.state.ballsRemaining).toBe(0);
    expect(manager.state.isActive).toBe(false);
    expect(manager.finishReason).toBe('balls');
    expect(manager.state.bestCaughtPokemon?.speciesId).toBe('caterpie');
    const onBugContestOver = vi.fn();
    const ctx = tickerCtx(manager, { onBugContestOver });
    OverworldTickerCoordinator.updateOverworldTick(1 / 60, ctx);
    OverworldTickerCoordinator.updateOverworldTick(1 / 60, ctx);
    expect(onBugContestOver).toHaveBeenCalledTimes(1);
    expect(onBugContestOver).toHaveBeenCalledWith('balls');
  });
});

// ---------------------------------------------------------------- both gates

describe('both National Park gate officers run the contest', () => {
  const GATES = [
    { mapId: 'route_35_national_park_gate', npcId: 'park_gate_officer' },
    { mapId: 'route_36_national_park_gate', npcId: 'gate_guard' },
  ];
  const router = createDefaultNpcInteractionRouter();

  it.each(GATES)('$npcId on $mapId starts the contest on a contest day (Tue/Thu/Sat) and keeps usual talk otherwise', ({ mapId, npcId }) => {
    const npc = getNpcsForMap(mapId, new Set<string>()).find((n) => n.id === npcId)!;
    expect(npc.action).toBe('BUG_CONTEST_OFFICER_EVENT');
    for (const day of [0, 1, 2, 3, 4, 5, 6]) {
      const m = new BugContestManager();
      const shown: string[][] = [];
      const mount = vi.fn();
      const ctx: any = {
        player: { direction: 'LEFT' }, getOppositeDirection: () => 'RIGHT', playerName: 'GOLD',
        gameClock: { getDayOfWeek: () => day }, bugContestManager: m, storyFlags: new Set<string>(),
        openDialogue: (p: string[], _s?: string, cb?: () => void) => { shown.push(p); cb?.(); },
        mountBugContestHUD: mount, showToast: vi.fn(), defeatedTrainers: new Set<string>(),
      };
      expect(router.dispatch({ ...npc } as any, {} as any, ctx), `day ${day}`).toBe(true);
      const contestDay = day === 2 || day === 4 || day === 6;
      expect(m.state.isActive, `day ${day}`).toBe(contestDay);
      expect(mount).toHaveBeenCalledTimes(contestDay ? 1 : 0);
      if (!contestDay && npcId === 'gate_guard') expect(shown[0]).toEqual(npc.pages);
    }
  });
});
