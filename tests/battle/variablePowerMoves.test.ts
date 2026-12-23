import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleController } from '../../src/battle/BattleController';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  flailReversalPower, frustrationPower, magnitudeRoll, presentPower, psywaveDamage, returnPower,
} from '../../src/battle/state/VariablePowerMoves';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const MOVES = [
  'flail', 'reversal', 'return', 'frustration', 'magnitude', 'present', 'psywave', 'lowkick', 'beatup',
] as const;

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
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

function mon(id: string, level: number, moves: string[]): PokemonInstance {
  return PokemonFactory.create(id, level, moves);
}

/** Starts a real battle, clicks FIGHT and the first move, and lets the turn play out. */
async function playTurn(party: PokemonInstance[], foe: PokemonInstance, trainerTeam?: PokemonInstance[]) {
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
    playerParty: party,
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
  };
  await BattleSessionController.runBattleSession(
    ctx as unknown as BattleSessionContext,
    foe,
    trainerTeam ? { isTrainer: true, trainerName: 'TEST', trainerTeam } : {}
  );
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector('#move-btn-0').click();
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
}

describe('variable power moves, through the FIGHT menu', () => {
  it.each(MOVES)('%s damages the foe when the player picks it', async (move) => {
    const user = mon('machamp', 40, [move]);
    const foe = mon('rattata', 60, ['splash']);
    await playTurn([user], foe);
    expect(foe.currentHp).toBeLessThan(foe.stats.hp);
  });

  it.each(MOVES)('%s damages the player when the opponent uses it', async (move) => {
    const user = mon('rattata', 60, ['splash']);
    const foe = mon('machamp', 40, [move]);
    await playTurn([user], foe);
    expect(user.currentHp).toBeLessThan(user.stats.hp);
  });

  it('Magnitude announces its number', async () => {
    await playTurn([mon('machamp', 40, ['magnitude'])], mon('rattata', 60, ['splash']));
    expect(messages).toContain('Magnitude 7!');
  });

  it.each([
    ['a hurt foe by a quarter', 20, 'regained health!'],
    ['nothing when the foe is full', 0, "couldn't receive the gift!"],
  ])('Present heals %s', async (_label, missing, text) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.85);
    const foe = mon('rattata', 60, ['splash']);
    foe.currentHp -= missing;
    const before = foe.currentHp;
    await playTurn([mon('machamp', 40, ['present'])], foe);
    expect(foe.currentHp).toBe(Math.min(foe.stats.hp, before + (missing ? Math.floor(foe.stats.hp / 4) : 0)));
    expect(messages.some((m) => m.endsWith(text))).toBe(true);
  });

  const attacks = () => messages.filter((m) => m.endsWith("'s attack!"));

  it('Beat Up: every healthy party member hits, fainted and statused ones do not', async () => {
    const party = ['sneasel', 'pidgey', 'geodude', 'machop'].map((id) => mon(id, 30, ['beatup']));
    party[1].currentHp = 0;
    party[2].status = 'PSN';
    await playTurn(party, mon('rattata', 60, ['splash']));
    expect(attacks()).toEqual([`${party[0].nickname}'s attack!`, `${party[3].nickname}'s attack!`]);
  });

  it('Beat Up: a trainer gets one hit per team member', async () => {
    const team = [mon('sneasel', 30, ['beatup']), mon('pidgey', 30, ['splash'])];
    await playTurn([mon('rattata', 60, ['splash'])], team[0], team);
    expect(attacks()).toHaveLength(2);
  });

  it('Beat Up: a wild Pokémon gets one ordinary hit', async () => {
    await playTurn([mon('rattata', 60, ['splash'])], mon('sneasel', 30, ['beatup']));
    expect(attacks()).toHaveLength(1);
  });
});

const trainerCases = Object.entries(createNpcsByMap()).flatMap(([map, npcs]) =>
  npcs.flatMap((npc) =>
    BattleController.buildTrainerTeamInstances(npc).flatMap((member, slot) =>
      member.moves
        .filter((m) => (MOVES as readonly string[]).includes(m.moveId))
        .map((m) => ({ map, trainer: npc.id, slot, move: m.moveId, npc }))
    )
  )
);

describe('every map trainer that carries one of these moves', () => {
  it('the real trainer list is not empty', () => {
    expect(trainerCases.length).toBeGreaterThan(0);
  });

  it.each(trainerCases)('$map $trainer slot $slot: $move does damage', ({ npc, slot, move }) => {
    const team = BattleController.buildTrainerTeamInstances(npc);
    const user = team[slot];
    user.moves = [PokemonFactory.createMoveInstance(move)];
    const target = mon('rattata', 90, ['splash']);
    const battle = new BattleStateMachine(target, user);
    battle.enemyParty = team;
    battle.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(target.currentHp).toBeLessThan(target.stats.hp);
  });
});

describe('the original tables', () => {
  it.each([
    [100, 100, 20], [68, 100, 40], [34, 100, 80], [20, 100, 100], [10, 100, 150], [3, 100, 200],
    [400, 400, 20], [8, 400, 200],
  ])('Flail at %i/%i HP has power %i', (hp, max, power) => {
    expect(flailReversalPower(hp, max)).toBe(power);
  });

  it('Return and Frustration follow happiness, including the zero-power ends', () => {
    expect([0, 2, 70, 255].map(returnPower)).toEqual([0, 0, 28, 102]);
    expect([0, 70, 253, 255].map(frustrationPower)).toEqual([102, 74, 0, 0]);
  });

  it('Magnitude and Present use the original byte thresholds', () => {
    expect([0, 13, 14, 38, 39, 89, 90, 166, 167, 217, 218, 242, 243, 255].map((b) => magnitudeRoll(b).magnitude))
      .toEqual([4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10]);
    expect([0, 102, 103, 179, 180, 204, 205, 255].map(presentPower))
      .toEqual([40, 40, 80, 80, 120, 120, null, null]);
  });

  it('Psywave ranges from 1 to just under one and a half times the level', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(psywaveDamage(40)).toBe(1);
    vi.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(psywaveDamage(40)).toBe(59);
    expect(psywaveDamage(1)).toBe(1);
  });

  const asm = fs.readFileSync('scripts/pokecrystal_raw/data__moves__moves.asm', 'utf8');
  it.each(MOVES)('%s has the type, accuracy and PP of data/moves/moves.asm', (id) => {
    const rows = [...asm.matchAll(/^\s*move (\w+),\s*\w+,\s*(\d+),\s*(\w+),\s*(\d+),\s*(\d+)/gm)];
    const row = rows.find((r) => r[1].replace(/_/g, '').toLowerCase() === id)!;
    const data = PokemonFactory.getMoveData(id);
    expect([data.type.toUpperCase(), data.accuracy, data.pp]).toEqual([
      row[3].replace('_TYPE', ''), Number(row[4]), Number(row[5]),
    ]);
    if (id === 'lowkick' || id === 'beatup') expect(data.power).toBe(Number(row[2]));
  });
});
