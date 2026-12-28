import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const tick = () => new Promise((r) => setTimeout(r, 0));
const raw = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw', file), 'utf-8');

/** Every move in data/moves/moves.asm, as our ids. */
const ALL_MOVES = [...raw('data__moves__moves.asm').matchAll(/^\s*move\s+([A-Z0-9_]+),/gm)]
  .map((m) => m[1].toLowerCase().replace(/_/g, '').replace(/^psychicm$/, 'psychic'));

let battleHUD: BattleHUD;
let root: MockElement;
let messages: string[];
let session: BattleSessionContext;

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  root = (battleHUD as any).rootElement;
  messages = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    (battleHUD as any).actionMenu.style.display = 'none';
    messages.push(text);
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

async function startBattle(party: PokemonInstance[], foe: PokemonInstance, options: TriggerBattleOptions = {}) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  session = {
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
      animateFaint: anim, animateStatChange: anim, animateSwitchPlayerPokemon: anim,
      animateSendOutNextPokemon: anim, animateThrowBall: anim, animateShake: anim,
      animateBreakout: anim, endBattle: noop,
    },
    inventory: { money: 0, items: { potion: 1 }, balls: { 'poke-ball': 1 }, badges: [], berries: {} },
    gameClock: new GameClock(),
    gameOptions: { expShare: 'OFF' },
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    respawnAtLastPokecenter: noop,
  } as unknown as BattleSessionContext;
  await BattleSessionController.runBattleSession(session, foe, options);
}

/** A sturdy Pokémon, so nothing faints unless a test wants it to. */
function mon(species: string, moves: string[], speed = 100): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.stats.hp = 9999;
  p.currentHp = 9999;
  p.stats.speed = speed;
  return p;
}
const pp = (p: PokemonInstance, moveId: string) => p.moves.find((m) => m.moveId === moveId)!.currentPp;
const setPp = (p: PokemonInstance, moveId: string, value: number) => {
  p.moves.find((m) => m.moveId === moveId)!.currentPp = value;
};
const said = (text: string) => messages.filter((m) => m === text).length;

/** FIGHT then a move button, as the player does. With a forced move FIGHT alone is enough. */
async function fight(slot = 0) {
  (root.querySelector('#btn-fight') as MockElement).click();
  // With a forced move FIGHT alone sends it and the list stays closed
  if ((root.querySelector('#battle-fight-menu') as MockElement).style.display === 'grid') {
    (root.querySelector(`#move-btn-${slot}`) as MockElement).click();
  }
  for (let i = 0; i < 10; i++) await tick();
}
const menuOpen = () => (battleHUD as any).actionMenu.style.display !== 'none';

const KINDS = [
  ['wild', {}],
  ['trainer', { isTrainer: true, trainerName: 'RIVAL' }],
] as [string, TriggerBattleOptions][];

describe.each(KINDS)('PP in a %s battle, through the move menu', (_kind, options) => {
  it('spends one PP on each side per move', async () => {
    const lead = mon('rattata', ['tackle']);
    const foe = mon('rattata', ['tailwhip'], 50);
    const [mine, theirs] = [pp(lead, 'tackle'), pp(foe, 'tailwhip')];
    await startBattle([lead], foe, options);
    await fight();
    expect([mine - pp(lead, 'tackle'), theirs - pp(foe, 'tailwhip')]).toEqual([1, 1]);
  });

  it.each(['player', 'foe'] as const)('the last PP of the %s is used as that move, then Struggle', async (side) => {
    const lead = mon('rattata', ['tackle']);
    const foe = mon('magikarp', ['tackle'], 50);
    const user = side === 'player' ? lead : foe;
    setPp(user, 'tackle', 1);
    await startBattle([lead], foe, options);
    await fight();
    expect(said(`${user.nickname} used Struggle!`)).toBe(0);
    expect(pp(user, 'tackle')).toBe(0);
    messages.length = 0;
    await fight();
    expect(messages).toContain(`${user.nickname} used Struggle!`);
  });

  // The locked turns of a charge or rampage skip the menu; Bide keeps it, so FIGHT again
  it.each([
    'fly', 'dig', 'solarbeam', 'skullbash', 'skyattack', 'razorwind', 'outrage', 'thrash', 'petaldance', 'bide',
  ])('%s costs each side one PP for all its turns', async (moveId) => {
    const lead = mon('rattata', [moveId]);
    const foe = mon('sentret', [moveId], 50);
    const [mine, theirs] = [pp(lead, moveId), pp(foe, moveId)];
    await startBattle([lead], foe, options);
    await fight();
    for (let i = 0; moveId === 'bide' && i < 2; i++) await fight();
    expect([mine - pp(lead, moveId), theirs - pp(foe, moveId)]).toEqual([1, 1]);
  });

  it('Rollout costs each side one PP per hit', async () => {
    const lead = mon('rattata', ['rollout']);
    const foe = mon('sentret', ['rollout'], 50);
    const [mine, theirs] = [pp(lead, 'rollout'), pp(foe, 'rollout')];
    await startBattle([lead], foe, options);
    await fight();
    const hits = (p: PokemonInstance) => said(`${p.nickname} used Rollout!`);
    expect(mine - pp(lead, 'rollout')).toBe(hits(lead));
    expect(theirs - pp(foe, 'rollout')).toBe(hits(foe));
    expect(hits(lead)).toBeGreaterThan(1);
  });

  it('a locked Rollout with no PP left ends without attacking', async () => {
    const lead = mon('rattata', ['rollout']);
    const foe = mon('rattata', ['splash'], 50);
    setPp(lead, 'rollout', 2);
    await startBattle([lead], foe, options);
    await fight();
    expect(said(`${lead.nickname} used Rollout!`)).toBe(2);
    expect(said(`${lead.nickname} has no PP left for Rollout!`)).toBe(1);
    expect(menuOpen()).toBe(true);
  });

  it('Metronome and Sleep Talk spend only their own PP', async () => {
    const lead = mon('clefairy', ['metronome']);
    const foe = mon('snorlax', ['tackle', 'sleeptalk'], 50);
    foe.status = 'SLP';
    foe.sleepTurns = 3;
    const [mine, talk, tackle] = [pp(lead, 'metronome'), pp(foe, 'sleeptalk'), pp(foe, 'tackle')];
    await startBattle([lead], foe, options);
    await fight();
    expect(mine - pp(lead, 'metronome')).toBe(1);
    expect(talk - pp(foe, 'sleeptalk')).toBe(1);
    expect(pp(foe, 'tackle')).toBe(tackle);
  });

  it.each([
    ['SLP', 'Sentret is fast asleep.'],
    ['PAR', "Sentret is paralyzed! It can't move!"],
    ['FRZ', "Sentret's frozen solid!"],
  ] as const)('a foe stopped by %s spends no PP', async (status, message) => {
    const lead = mon('rattata', ['tailwhip']);
    const foe = mon('sentret', ['tackle'], 50);
    foe.status = status;
    foe.sleepTurns = 3;
    vi.mocked(Math.random).mockReturnValue(0.1);
    const before = pp(foe, 'tackle');
    await startBattle([lead], foe, options);
    await fight();
    expect(messages).toContain(message);
    expect(pp(foe, 'tackle')).toBe(before);
  });

  it.each([
    ['SLP', 'Rattata is fast asleep.'],
    ['PAR', "Rattata is paralyzed! It can't move!"],
    ['FRZ', "Rattata's frozen solid!"],
  ] as const)('a player stopped by %s spends no PP', async (status, message) => {
    const lead = mon('rattata', ['tackle'], 100);
    const foe = mon('sentret', ['tailwhip'], 50);
    lead.status = status;
    lead.sleepTurns = 3;
    vi.mocked(Math.random).mockReturnValue(0.1);
    const before = pp(lead, 'tackle');
    await startBattle([lead], foe, options);
    await fight(0);
    expect(messages).toContain(message);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('a player who flinches spends no PP', async () => {
    const lead = mon('rattata', ['tackle'], 50);
    const foe = mon('sentret', ['headbutt'], 200);
    // Headbutt has 30% flinch; 0.0 guarantees accuracy hit and flinch proc
    vi.mocked(Math.random).mockReturnValue(0.0);
    const before = pp(lead, 'tackle');
    await startBattle([lead], foe, options);
    await fight(0);
    expect(messages).toContain('Rattata flinched!');
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('a player who hits itself in confusion spends no PP', async () => {
    const lead = mon('rattata', ['tackle'], 50);
    const foe = mon('sentret', ['confuseray'], 200);
    // Confuse Ray hits, rng=0.0 triggers confusion self-hit (50% check)
    vi.mocked(Math.random).mockReturnValue(0.0);
    const before = pp(lead, 'tackle');
    await startBattle([lead], foe, options);
    await fight(0);
    expect(messages).toContain('It hurt itself in its confusion!');
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('a player who faints before moving spends no PP', async () => {
    const lead = mon('rattata', ['tackle'], 10);
    lead.stats.hp = 1;
    lead.currentHp = 1;
    const foe = mon('dragonite', ['tackle'], 200);
    const before = pp(lead, 'tackle');
    await startBattle([lead], foe, options);
    await fight(0);
    expect(lead.currentHp).toBe(0);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('a player Hyper Beam recharge turn spends no extra PP', async () => {
    const lead = mon('rattata', ['hyperbeam'], 100);
    const foe = mon('sentret', ['splash'], 50);
    const before = pp(lead, 'hyperbeam');
    await startBattle([lead], foe, options);
    await fight(0); // fires Hyper Beam (1 PP) and plays the recharge turn automatically (0 PP)
    expect(messages).toContain('Rattata used Hyper Beam!');
    expect(messages).toContain('Rattata must recharge!');
    expect(before - pp(lead, 'hyperbeam')).toBe(1);
  });

  it('Spite emptying the chosen move: "But no PP is left for the move!"', async () => {
    const lead = mon('gastly', ['spite']);
    const foe = mon('rattata', ['tailwhip', 'tackle'], 50);
    setPp(foe, 'tailwhip', 2);
    setPp(foe, 'tackle', 0);
    await startBattle([lead], foe, options);
    vi.mocked(Math.random).mockReturnValue(0.0);
    await fight(); // the foe has no last move yet: Spite fails, Tail Whip spends 1
    await fight(); // Spite takes the last PP before the foe moves
    expect(pp(foe, 'tailwhip')).toBe(0);
    expect(messages).toContain('But no PP is left for the move!');
  });

  it('PP left only on the disabled move: FIGHT is Struggle', async () => {
    const lead = mon('rattata', ['tackle', 'tailwhip']);
    const foe = mon('sentret', ['disable'], 200);
    setPp(lead, 'tailwhip', 0);
    await startBattle([lead], foe, options);
    await fight(0); // Tackle, then nothing to disable yet
    await fight(0); // Disable lands on Tackle
    messages.length = 0;
    await fight(0);
    expect(messages).toContain(`${lead.nickname} has no moves left!`);
    expect(messages).toContain(`${lead.nickname} used Struggle!`);
    expect(messages.indexOf(`${lead.nickname} has no moves left!`)).toBeLessThan(
      messages.indexOf(`${lead.nickname} used Struggle!`)
    );
  });

  it('all moves at 0 PP: FIGHT goes straight to Struggle with no-moves-left message', async () => {
    const lead = mon('rattata', ['tackle', 'tailwhip']);
    const foe = mon('magikarp', ['splash'], 50);
    setPp(lead, 'tackle', 0);
    setPp(lead, 'tailwhip', 0);
    await startBattle([lead], foe, options);
    messages.length = 0;
    await fight();
    expect((root.querySelector('#battle-fight-menu') as MockElement).style.display).not.toBe('grid');
    expect(messages).toContain(`${lead.nickname} has no moves left!`);
    expect(messages).toContain(`${lead.nickname} used Struggle!`);
    expect(messages.indexOf(`${lead.nickname} has no moves left!`)).toBeLessThan(
      messages.indexOf(`${lead.nickname} used Struggle!`)
    );
  });

  it.each([
    ['single move disabled', ['tackle'], []],
    ['other move at 0 PP, last move with PP disabled', ['tackle', 'tailwhip'], ['tailwhip']],
  ] as const)('foe with %s Struggles on a FIGHT turn with no-moves-left message', async (_label, foeMoves, emptyMoves) => {
    const lead = mon('kadabra', ['disable', 'splash'], 50);
    const foe = mon('rattata', [...foeMoves], 200);
    for (const m of emptyMoves) setPp(foe, m, 0);
    vi.mocked(Math.random).mockReturnValue(0.0); // Disable hits and lasts >= 2 turns
    await startBattle([lead], foe, options);
    await fight(0); // foe uses tackle, player disables it
    messages.length = 0;
    await fight(1); // player uses splash; foe has no usable move and must Struggle
    expect(messages).toContain(`${foe.nickname} has no moves left!`);
    expect(messages).toContain(`${foe.nickname} used Struggle!`);
    expect(messages.indexOf(`${foe.nickname} has no moves left!`)).toBeLessThan(
      messages.indexOf(`${foe.nickname} used Struggle!`)
    );
  });

  it('foe with all moves at 0 PP Struggles on a FIGHT turn with no-moves-left message', async () => {
    const lead = mon('rattata', ['splash'], 100);
    const foe = mon('magikarp', ['tackle'], 50);
    setPp(foe, 'tackle', 0);
    await startBattle([lead], foe, options);
    messages.length = 0;
    await fight(0);
    expect(messages).toContain(`${foe.nickname} has no moves left!`);
    expect(messages).toContain(`${foe.nickname} used Struggle!`);
    expect(messages.indexOf(`${foe.nickname} has no moves left!`)).toBeLessThan(
      messages.indexOf(`${foe.nickname} used Struggle!`)
    );
  });
});

describe('PP on the other turns', () => {
  it.each(['ball', 'item', 'run', 'switch'] as const)('a %s turn: the foe uses a move that has PP and spends it', async (turn) => {
    const lead = mon('rattata', ['tackle'], 10);
    const bench = mon('pidgey', ['tackle'], 10);
    const foe = mon('rattata', ['tackle', 'tailwhip'], 50);
    setPp(foe, 'tackle', 0);
    const before = pp(foe, 'tailwhip');
    vi.mocked(Math.random).mockReturnValue(0.99);
    await startBattle([lead, bench], foe);
    const callbacks = (battleHUD as any).callbacks;
    if (turn === 'ball') await callbacks.onBagSelected('poke-ball');
    else if (turn === 'item') await callbacks.onItemUsed('potion', lead);
    else if (turn === 'run') (root.querySelector('#btn-run') as MockElement).click();
    else {
      (root.querySelector('#btn-pokemon') as MockElement).click();
      ((root.querySelector('#battle-party-menu') as MockElement).children[1] as MockElement).click();
    }
    for (let i = 0; i < 10; i++) await tick();
    expect(before - pp(foe, 'tailwhip')).toBe(1);
    expect(pp(foe, 'tackle')).toBe(0);
  });

  it.each(['ball', 'item', 'run', 'switch'] as const)('a %s turn: a foe with no usable PP Struggles with no-moves-left message', async (turn) => {
    const lead = mon('kadabra', ['disable', 'splash'], 10);
    const bench = mon('pidgey', ['tackle'], 10);
    const foe = mon('rattata', ['tackle'], 200);
    setPp(foe, 'tackle', 0);
    vi.mocked(Math.random).mockReturnValue(0.99);
    await startBattle([lead, bench], foe);
    messages.length = 0;
    const callbacks = (battleHUD as any).callbacks;
    if (turn === 'ball') await callbacks.onBagSelected('poke-ball');
    else if (turn === 'item') await callbacks.onItemUsed('potion', lead);
    else if (turn === 'run') (root.querySelector('#btn-run') as MockElement).click();
    else {
      (root.querySelector('#btn-pokemon') as MockElement).click();
      ((root.querySelector('#battle-party-menu') as MockElement).children[1] as MockElement).click();
    }
    for (let i = 0; i < 10; i++) await tick();
    expect(messages).toContain(`${foe.nickname} has no moves left!`);
    expect(messages).toContain(`${foe.nickname} used Struggle!`);
    expect(messages.indexOf(`${foe.nickname} has no moves left!`)).toBeLessThan(
      messages.indexOf(`${foe.nickname} used Struggle!`)
    );
  });

  it('doubles: all four spend one PP, a spread move once, and a last PP is not Struggle', async () => {
    const four = [mon('rattata', ['surf'], 90), mon('pidgey', ['tackle'], 80), mon('sentret', ['surf'], 70), mon('hoothoot', ['tackle'], 60)];
    const [a, b, c, d] = four;
    setPp(b, 'tackle', 1);
    const before = four.map((p) => p.moves[0].currentPp);
    await startBattle([a, b], c, {
      isTrainer: true,
      trainerName: 'DUO',
      trainerTeam: [c, d],
      doubleConfig: { isDoubleBattle: true, playerPartner: b, enemyPartner: d },
    });
    (root.querySelector('#btn-fight') as MockElement).click();
    (root.querySelector('#move-btn-0') as MockElement).click();
    (root.querySelector('#move-btn-0') as MockElement).click();
    for (let i = 0; i < 20; i++) await tick();
    expect(four.map((p, i) => before[i] - p.moves[0].currentPp)).toEqual([1, 1, 1, 1]);
    expect(messages).toContain('Pidgey used Tackle!');
  });

  it.each(['raikou', 'entei', 'suicune'])('a roaming %s starts every meeting with full PP', async (species) => {
    const beast = mon(species, ['tackle'], 50);
    setPp(beast, 'tackle', 0);
    await startBattle([mon('rattata', ['splash'])], beast, { isRoamer: true });
    await fight();
    expect(pp(beast, 'tackle')).toBe(beast.moves[0].maxPp - 1);
  });
});

describe('every move in moves.asm', () => {
  it('costs a foe exactly one PP when it is used', () => {
    expect(ALL_MOVES.length).toBe(251);
    const wrong: string[] = [];
    for (const moveId of ALL_MOVES) {
      if (moveId === 'struggle') continue;
      const lead = mon('rattata', ['splash'], 10);
      const foe = mon('rattata', [moveId], 200);
      if (moveId === 'snore' || moveId === 'sleeptalk') {
        foe.status = 'SLP';
        foe.sleepTurns = 3;
      }
      const before = foe.moves[0].currentPp;
      const slot = foe.moves[0];
      new BattleStateMachine(lead, foe).executeRound({ type: 'FIGHT', moveId: 'splash' });
      if (before - slot.currentPp !== 1) wrong.push(`${moveId}:${before - slot.currentPp}`);
    }
    expect(wrong).toEqual([]);
  });
});
