import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleController } from '../../src/battle/BattleController';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { ohkoThreshold } from '../../src/battle/state/OhkoAndCounterMoves';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { BATTLE_TOWER_POOL, buildBattleTowerOpponent } from '../../src/world/interactions/BattleTowerInteractions';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const OHKO = ['horndrill', 'fissure', 'guillotine'] as const;
const ALL: readonly string[] = [...OHKO, 'counter', 'mirrorcoat'];

let battleHUD: BattleHUD;
let messages: string[];

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  messages = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    messages.push(text);
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.1);
});
afterEach(() => vi.restoreAllMocks());

function mon(id: string, level: number, moves: string[], speed?: number): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  if (speed !== undefined) p.stats.speed = speed;
  return p;
}

/** Starts a real battle, clicks FIGHT and the first move, and lets the turn play out. */
async function playTurn(player: PokemonInstance, foe: PokemonInstance) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  const ctx = {
    setGameState: noop,
    overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
    itemfinderHUD: { suspend: noop, resume: noop },
    player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
    audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerParty: [player],
    playerBox: [],
    battleHUD,
    battleRenderer: {
      setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
      animateFaint: anim, animateStatChange: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
    gameClock: new GameClock(),
    gameOptions: {},
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    respawnAtLastPokecenter: anim,
  };
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {});
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector('#move-btn-0').click();
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
}

describe('one-hit KO moves, through the FIGHT menu', () => {
  it.each(OHKO)('%s knocks out the foe when the player lands it', async (move) => {
    const foe = mon('rattata', 30, ['splash']);
    await playTurn(mon('machamp', 30, [move]), foe);
    expect(foe.currentHp).toBe(0);
    expect(messages).toContain("It's a one-hit KO!");
  });

  it.each(OHKO)('%s knocks out the player when the opponent lands it', async (move) => {
    const user = mon('rattata', 30, ['splash']);
    await playTurn(user, mon('machamp', 30, [move]));
    expect(user.currentHp).toBe(0);
  });

  it.each(OHKO)('%s fails against a higher level', async (move) => {
    const foe = mon('rattata', 31, ['splash']);
    await playTurn(mon('machamp', 30, [move]), foe);
    expect(foe.currentHp).toBe(foe.stats.hp);
    expect(messages).toContain(`${foe.nickname} is unaffected!`);
  });

  it.each([['horndrill', 'gastly'], ['guillotine', 'gastly'], ['fissure', 'pidgey']])(
    '%s does not affect %s',
    async (move, species) => {
      const foe = mon(species, 10, ['splash']);
      await playTurn(mon('machamp', 50, [move]), foe);
      expect(foe.currentHp).toBe(foe.stats.hp);
      expect(messages).toContain(`It doesn't affect ${foe.nickname}...`);
    }
  );

  // At equal level the byte is 76; every level of lead adds 2.
  it.each([
    [30, 75, true], [30, 76, false], [40, 95, true], [40, 96, false], [100, 215, true], [100, 216, false],
  ])('a level %i user against level 30, random byte %i, hits: %s', async (level, byte, hits) => {
    vi.spyOn(Math, 'random').mockReturnValue(byte / 256);
    const foe = mon('rattata', 30, ['splash']);
    await playTurn(mon('machamp', level, ['horndrill'], 999), foe);
    expect(foe.currentHp === 0).toBe(hits);
  });

  it('a lead of 90 levels always hits, and stat stages change the chance', () => {
    const move = PokemonFactory.getMoveData('fissure');
    const user = mon('machamp', 100, ['fissure']);
    const target = mon('rattata', 10, ['splash']);
    expect(ohkoThreshold(user, target, move)).toBe(255);
    user.level = 10;
    expect(ohkoThreshold(user, target, move)).toBe(76);
    target.statStages!.eva = 3;
    expect(ohkoThreshold(user, target, move)).toBe(38);
  });
});

const PAIRS = [['counter', 'tackle', 'swift'], ['mirrorcoat', 'swift', 'tackle']] as const;

describe('Counter and Mirror Coat, through the FIGHT menu', () => {
  beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(0.5));

  it.each(PAIRS)('%s returns double the damage of %s, as player', async (move, incoming) => {
    const user = mon('snorlax', 50, [move]);
    const foe = mon('raticate', 50, [incoming]);
    await playTurn(user, foe);
    const taken = user.stats.hp - user.currentHp;
    expect(taken).toBeGreaterThan(0);
    expect(foe.stats.hp - foe.currentHp).toBe(Math.min(foe.stats.hp, taken * 2));
  });

  it.each(PAIRS)('%s returns double the damage of %s, as opponent', async (move, incoming) => {
    const user = mon('raticate', 50, [incoming]);
    const foe = mon('snorlax', 50, [move]);
    await playTurn(user, foe);
    const taken = foe.stats.hp - foe.currentHp;
    expect(taken).toBeGreaterThan(0);
    expect(user.stats.hp - user.currentHp).toBe(Math.min(user.stats.hp, taken * 2));
  });

  const failures: [string, string, string][] = PAIRS.flatMap(([move, , wrong]): [string, string, string][] => [
    [move, 'the other category', wrong],
    [move, 'a status move', 'splash'],
    [move, 'the same move', move],
  ]);
  it.each(failures)('%s fails after %s', async (move, _why, incoming) => {
    const foe = mon('raticate', 50, [incoming]);
    await playTurn(mon('snorlax', 50, [move]), foe);
    expect(foe.currentHp).toBe(foe.stats.hp);
    expect(messages).toContain('But it failed!');
  });

  it('Counter fails against Guillotine, which has power 0 in the original', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const user = mon('snorlax', 30, ['counter']);
    const foe = mon('kingler', 30, ['guillotine']);
    await playTurn(user, foe);
    expect(user.currentHp).toBe(0);
    expect(foe.currentHp).toBe(foe.stats.hp);
  });

  it('Counter returns fixed damage (Seismic Toss)', async () => {
    const foe = mon('machop', 30, ['seismictoss']);
    await playTurn(mon('slowbro', 50, ['counter'], 1), foe);
    expect(foe.stats.hp - foe.currentHp).toBe(60);
  });

  it.each([['counter', 'gastly', 'lick'], ['mirrorcoat', 'umbreon', 'swift']])(
    '%s does not work on %s',
    async (move, species, incoming) => {
      const foe = mon(species, 40, [incoming]);
      const user = mon('slowbro', 40, [move], 1);
      await playTurn(user, foe);
      expect(user.currentHp).toBeLessThan(user.stats.hp);
      expect(foe.currentHp).toBe(foe.stats.hp);
    }
  );

  it('a hit from an earlier turn is not remembered', () => {
    const user = mon('snorlax', 50, ['counter', 'splash']);
    const foe = mon('raticate', 50, ['tackle']);
    const battle = new BattleStateMachine(user, foe);
    battle.executeRound({ type: 'FIGHT', moveId: 'splash' });
    foe.moves = [PokemonFactory.createMoveInstance('splash')];
    battle.executeRound({ type: 'FIGHT', moveId: 'counter' });
    expect(foe.currentHp).toBe(foe.stats.hp);
  });
});

const npcCases = Object.entries(createNpcsByMap()).flatMap(([map, npcs]) =>
  npcs.map((npc) => ({ where: `${map} ${npc.id}`, team: () => BattleController.buildTrainerTeamInstances(npc) }))
);
const towerCases = BATTLE_TOWER_POOL.map((t) => ({
  where: `Battle Tower ${t.name}`,
  team: () => buildBattleTowerOpponent(t, 50),
}));
const carriers = [...npcCases, ...towerCases].flatMap(({ where, team }) =>
  team().flatMap((member, slot) =>
    member.moves.filter((m) => ALL.includes(m.moveId)).map((m) => ({ where, slot, move: m.moveId, team }))
  )
);

describe('every trainer team that carries one of these moves', () => {
  it('finds the map and Battle Tower carriers', () => {
    expect(carriers.map((c) => c.move)).toEqual(expect.arrayContaining(['guillotine', 'horndrill']));
  });

  it.each(carriers)('$where slot $slot: $move does damage', async ({ slot, move, team }) => {
    const foe = team()[slot];
    foe.moves = [PokemonFactory.createMoveInstance(move)];
    foe.stats.speed = 1;
    const user = mon('rattata', foe.level, [move === 'mirrorcoat' ? 'swift' : 'tackle'], 999);
    await playTurn(user, foe);
    expect(user.currentHp).toBeLessThan(user.stats.hp);
  });
});

describe('the Game Corner Wobbuffet', () => {
  const src = fs.readFileSync('src/world/interactions/GoldenrodExpansionInteractions.ts', 'utf8');
  const moves = src.match(/speciesId: 'wobbuffet'[^}]*moves: \[([^\]]*)\]/)![1].match(/\w+/g)!;

  it.each([['counter', 'tackle'], ['mirrorcoat', 'swift']])('%s works from its prize moveset', async (move, incoming) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(moves).toContain(move);
    const user = mon('wobbuffet', 15, [move]);
    const foe = mon('raticate', 15, [incoming]);
    await playTurn(user, foe);
    expect(foe.currentHp).toBeLessThan(foe.stats.hp);
  });
});
