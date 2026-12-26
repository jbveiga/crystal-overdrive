import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { BagFieldItems } from '../../src/ui/bag/BagFieldItems';
import { BagTMTabRenderer } from '../../src/ui/bag/BagTMTabRenderer';
import { GameClock } from '../../src/core/GameClock';
import { resolveLocationId } from '../../src/world/townMapData';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const raw = (file: string) => fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw', file), 'utf8');

/** Parses a 3-tier HappinessChanges row ([<100, <200, >=200]) from the original ASM table. */
function happyRow(label: string): readonly [number, number, number] {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = raw('data__events__happiness_changes.asm').match(
    new RegExp(`db\\s+([+-]?\\d+),\\s+([+-]?\\d+),\\s+([+-]?\\d+)\\s*;\\s*${escaped}`)
  );
  if (!m) throw new Error(`Missing HappinessChanges row: ${label}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const GAIN_LEVEL = happyRow('Gained a level');
const GAIN_LEVEL_HOME = happyRow('Gained a level in the place where it was caught');
const GYM_BATTLE = happyRow('Battled a Gym Leader');
const LEARN_MOVE = happyRow('Learned a move');
const LEADER_COUNT = [...raw('data__trainers__leaders.asm').matchAll(/^\s*db\s+(?!-1)(\w+)/gm)].map((m) => m[1]);

const TIERS: Array<[number, 0 | 1 | 2]> = [
  [70, 0],
  [99, 0],
  [100, 1],
  [199, 1],
  [200, 2],
  [254, 2],
];

let battleHUD: BattleHUD;
let modalContainer: HTMLElement;

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  modalContainer = doc.getElementById('modal-container') as unknown as HTMLElement;
  vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
  vi.spyOn(battleHUD, 'showPartyMenu').mockImplementation(() => {});
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

function mon(id: string, friendship: number, level = 10, caughtLocation?: string): PokemonInstance {
  const p = PokemonFactory.create(id, level, ['shadowball']);
  p.friendship = friendship;
  if (caughtLocation !== undefined) p.caughtLocation = caughtLocation;
  return p;
}

async function until(condition: () => boolean) {
  for (let i = 0; i < 60 && !condition(); i++) await new Promise((r) => setTimeout(r, 0));
  expect(condition()).toBe(true);
}

async function runFight(
  party: PokemonInstance[],
  foe: PokemonInstance,
  opts: { mapId?: string | null; isGymLeader?: boolean; isTrainer?: boolean; hour?: number; expShare?: 'OFF' | 'CAPPED' } = {}
) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  const gameClock = new GameClock();
  gameClock.setSimulatedHour(opts.hour ?? 12);
  const done = vi.fn();
  const playEvolutionScene = vi.fn(async (_p: PokemonInstance, targetSpecies: string) => ({ evolved: true, targetSpecies }));
  const ctx = {
    setGameState: noop,
    overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
    itemfinderHUD: { suspend: noop, resume: noop },
    player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
    audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerParty: party,
    playerBox: [],
    boxManager: { flatten: () => [], deposit: () => ({ boxIndex: 0, rolledOver: false }), getBox: () => ({ name: 'BOX 1' }) },
    battleHUD,
    battleRenderer: {
      setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
      animateFaint: anim, animateStatChange: anim, animateThrowBall: anim, animateShake: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: { 'master-ball': 1 }, badges: [], berries: {} },
    gameClock,
    gameOptions: { expShare: opts.expShare ?? 'CAPPED' },
    eventBus: { emit: noop },
    mapManager: {
      activateEncounterGracePeriod: noop,
      getCurrentMap: () => (opts.mapId ? { id: opts.mapId } : null),
    },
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
    isTrainer: opts.isTrainer,
    isGymLeader: opts.isGymLeader,
    trainerName: opts.isGymLeader ? 'FALKNER' : 'TRAINER',
    trainerTeam: opts.isTrainer ? [foe] : undefined,
    onBattleEnd: done,
  });
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector('#move-btn-0').click();
  await until(() => done.mock.calls.length > 0);
  return { ctx, playEvolutionScene };
}

describe('friendship caught-location bonus, gym leader, TM/HM, multi-level & post-battle evolution', () => {
  it('parses the original HappinessChanges and GymLeaders tables from scripts/pokecrystal_raw', () => {
    expect(GAIN_LEVEL).toEqual([5, 3, 2]);
    expect(GAIN_LEVEL_HOME).toEqual([10, 6, 4]);
    expect(GYM_BATTLE).toEqual([3, 2, 1]);
    expect(LEARN_MOVE).toEqual([1, 1, 0]);
    expect(LEADER_COUNT.length).toBe(22);
    expect(raw('engine__pokemon__level_up_happiness.asm')).toContain('HAPPINESS_GAINLEVELATHOME');
    expect(raw('engine__items__tmhm.asm')).toContain('call IsHM');
  });

  it('stores landmark caughtLocation on capture in sub-map and matches another sub-map of same landmark', async () => {
    expect(resolveLocationId('union_cave_1f')).toBe('union_cave');
    expect(resolveLocationId('union_cave_b1f')).toBe('union_cave');
    expect(resolveLocationId('route_31')).toBe('route_31');

    const lead = mon('rattata', 70, 50);
    const foe = PokemonFactory.create('zubat', 2, ['splash']);
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const done = vi.fn();
    const ctx = {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      playerParty: [lead],
      playerBox: [],
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
        animateFaint: anim, animateStatChange: anim, animateThrowBall: anim, animateShake: anim, endBattle: noop,
      },
      inventory: { money: 0, items: {}, balls: { 'master-ball': 1 }, badges: [], berries: {} },
      gameClock: new GameClock(),
      gameOptions: {},
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => ({ id: 'union_cave_1f' }) },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: false })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
    await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
      onBattleEnd: done,
    });
    const root = (battleHUD as any).rootElement;
    root.querySelector('#btn-bag').click();
    const ballsTab = root.querySelector('.battle-bag-tab-balls') as HTMLElement;
    expect(ballsTab).toBeTruthy();
    ballsTab.click();
    const ballBtn = root.querySelector('.battle-bag-ball-btn') as HTMLElement;
    expect(ballBtn).toBeTruthy();
    ballBtn.click();
    await until(() => done.mock.calls.length > 0);
    expect(ctx.playerParty[1]?.caughtLocation).toBe('union_cave');
  });

  it.each(TIERS)('battle level-up at caught location (friendship %i, tier %i) uses HAPPINESS_GAINLEVELATHOME', async (before, tier) => {
    const lead = mon('rattata', before, 10, 'union_cave');
    lead.exp = lead.nextLevelExp! - 1;
    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    await runFight([lead], foe, { mapId: 'union_cave_b1f' });
    expect(lead.friendship).toBe(Math.min(255, before + GAIN_LEVEL_HOME[tier]));
  });

  it.each(TIERS)('battle level-up away from caught location (friendship %i, tier %i) uses HAPPINESS_GAINLEVEL', async (before, tier) => {
    const lead = mon('rattata', before, 10, 'route_29');
    lead.exp = lead.nextLevelExp! - 1;
    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    await runFight([lead], foe, { mapId: 'route_31' });
    expect(lead.friendship).toBe(Math.min(255, before + GAIN_LEVEL[tier]));
  });

  it('old saves without caughtLocation still get normal HAPPINESS_GAINLEVEL', async () => {
    const lead = mon('rattata', 70, 10);
    delete lead.caughtLocation;
    lead.exp = lead.nextLevelExp! - 1;
    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    await runFight([lead], foe, { mapId: 'route_31' });
    expect(lead.friendship).toBe(70 + GAIN_LEVEL[0]);
  });

  it('Rare Candy uses HAPPINESS_GAINLEVELATHOME when used in caught location and HAPPINESS_GAINLEVEL elsewhere', async () => {
    const atHome = mon('rattata', 70, 10, 'route_30');
    const away = mon('rattata', 70, 10, 'route_29');
    const bucket = { 'rare-candy': 2 };
    const noop = () => {};

    await BagFieldItems.useRareCandy('rare-candy', {
      bucket,
      target: atHome,
      showFeedback: noop,
      hideBag: noop,
      reRender: noop,
      getCurrentMapId: () => 'route_30',
    });
    expect(atHome.friendship).toBe(70 + GAIN_LEVEL_HOME[0]);

    await BagFieldItems.useRareCandy('rare-candy', {
      bucket,
      target: away,
      showFeedback: noop,
      hideBag: noop,
      reRender: noop,
      getCurrentMapId: () => 'route_30',
    });
    expect(away.friendship).toBe(70 + GAIN_LEVEL[0]);
  });

  it('multiple levels from a single EXP award give only one level-up friendship gain', async () => {
    const lead = mon('rattata', 70, 5, 'route_30');
    lead.moves = [PokemonFactory.createMoveInstance('tackle')];
    const foe = PokemonFactory.create('blissey', 40, ['splash']);
    foe.currentHp = 1;
    await runFight([lead], foe, { mapId: 'route_30', isTrainer: true, expShare: 'OFF' });
    expect(lead.level).toBeGreaterThan(6);
    expect(lead.friendship).toBe(70 + GAIN_LEVEL_HOME[0]);
  });

  it.each(TIERS)('winning a Gym Leader battle (friendship %i, tier %i) gives HAPPINESS_GYMBATTLE to conscious party members only', async (before, tier) => {
    const lead = mon('rattata', before, 50, 'route_29');
    const bench = mon('pidgey', before, 5, 'route_29');
    const fainted = mon('zubat', before, 5, 'route_29');
    fainted.currentHp = 0;
    const egg = mon('togepi', 70, 5);
    egg.isEgg = true;

    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    await runFight([lead, bench, fainted, egg], foe, { isTrainer: true, isGymLeader: true, expShare: 'OFF', mapId: 'violet_gym' });

    const expected = Math.min(255, before + GYM_BATTLE[tier]);
    expect(lead.friendship).toBe(expected);
    expect(bench.friendship).toBe(expected);
    expect(fainted.friendship).toBe(before);
    expect(egg.friendship).toBe(70);
  });

  it('winning a regular trainer battle does NOT give HAPPINESS_GYMBATTLE', async () => {
    const lead = mon('rattata', 70, 50, 'route_29');
    const bench = mon('pidgey', 70, 5, 'route_29');
    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    await runFight([lead, bench], foe, { isTrainer: true, isGymLeader: false, expShare: 'OFF', mapId: 'route_30' });
    expect(lead.friendship).toBe(70);
    expect(bench.friendship).toBe(70);
  });

  it.each(TIERS)('teaching a TM (friendship %i, tier %i) gives HAPPINESS_LEARNMOVE; teaching an HM gives 0', async (before, tier) => {
    const targetTm = mon('mew', before, 10);
    const targetHm = mon('mew', before, 10);
    const noop = () => {};

    await BagTMTabRenderer.teachTM({
      modalContainer,
      tm: { id: 'TM26', moveId: 'earthquake', name: 'Earthquake', type: 'Ground', desc: '' },
      target: targetTm,
      showFeedback: noop,
      reRender: noop,
    });
    expect(targetTm.friendship).toBe(Math.min(255, before + LEARN_MOVE[tier]));

    await BagTMTabRenderer.teachTM({
      modalContainer,
      tm: { id: 'HM01', moveId: 'cut', name: 'Cut', type: 'Normal', desc: '' },
      target: targetHm,
      showFeedback: noop,
      reRender: noop,
    });
    expect(targetHm.friendship).toBe(before);
  });

  it('checks every conscious party member for friendship evolution after winning a battle even with no level-up', async () => {
    const lead = mon('rattata', 70, 50);
    const benchReady = mon('golbat', 220, 22);
    const faintedReady = mon('chansey', 220, 22);
    faintedReady.currentHp = 0;

    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    const { playEvolutionScene } = await runFight([lead, benchReady, faintedReady], foe, { expShare: 'OFF' });

    expect(playEvolutionScene).toHaveBeenCalledWith(benchReady, 'crobat');
    expect(benchReady.speciesId).toBe('crobat');
    expect(faintedReady.speciesId).toBe('chansey');
  });
});
