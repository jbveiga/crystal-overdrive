import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { CHARGING_MOVE_TEXT, RAMPAGE_MOVE_IDS, RECHARGE_MOVE_IDS } from '../../src/battle/state/MultiTurnMoves';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let root: MockElement;
let messages: string[];
let menus: number[];

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  root = (battleHUD as any).rootElement;
  messages = [];
  menus = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    (battleHUD as any).actionMenu.style.display = 'none';
    messages.push(text);
  });
  const show = battleHUD.showActionMenu.bind(battleHUD);
  vi.spyOn(battleHUD, 'showActionMenu').mockImplementation(() => {
    menus.push(messages.length);
    show();
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

async function startBattle(party: PokemonInstance[], foe: PokemonInstance, options: TriggerBattleOptions = {}) {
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
      animateFaint: anim, animateStatChange: anim, animateSwitchPlayerPokemon: anim,
      animateSendOutNextPokemon: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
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
  };
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, options);
}

function mon(species: string, moves: string[], hp = 999): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.stats.hp = hp;
  p.currentHp = hp;
  return p;
}

const splashFoe = () => mon('magikarp', ['splash']);
const pp = (p: PokemonInstance, moveId: string) => p.moves.find((m) => m.moveId === moveId)!.currentPp;
const click = (selector: string) => (root.querySelector(selector) as MockElement).click();
const fight = (slot = 0) => () => {
  click('#btn-fight');
  click(`#move-btn-${slot}`);
};

async function turn(input: () => void): Promise<string[]> {
  const opened = menus.length;
  const from = messages.length;
  input();
  for (let i = 0; i < 100 && menus.length === opened; i++) await tick();
  for (let i = 0; i < 5; i++) await tick();
  expect(menus.length, messages.slice(from).join(' | ')).toBe(opened + 1);
  return messages.slice(from);
}

describe('Player PP deduction timing matches pokecrystal (CheckTurn / BattleCommand_DoTurn)', () => {
  it('spends 1 PP on a normal move, including on the last PP without becoming Struggle', async () => {
    const lead = mon('snorlax', ['tackle', 'splash']);
    lead.moves[0].currentPp = 1;
    await startBattle([lead], splashFoe());
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} used Tackle!`);
    expect(shown.join(' ')).not.toContain('Struggle');
    expect(pp(lead, 'tackle')).toBe(0);
  });

  it('spends 0 PP when asleep and using a non-sleep move', async () => {
    const lead = mon('snorlax', ['tackle']);
    lead.status = 'SLP';
    lead.sleepTurns = 2;
    await startBattle([lead], splashFoe());
    const before = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} is fast asleep.`);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it.each(['snore', 'sleeptalk'])('spends 1 PP when asleep and using %s', async (moveId) => {
    const lead = mon('snorlax', [moveId, 'tackle']);
    lead.status = 'SLP';
    lead.sleepTurns = 2;
    await startBattle([lead], splashFoe());
    const before = pp(lead, moveId);
    const tackleBefore = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} is fast asleep.`);
    expect(pp(lead, moveId)).toBe(before - 1);
    if (moveId === 'sleeptalk') {
      expect(pp(lead, 'tackle')).toBe(tackleBefore);
    }
  });

  it('spends 0 PP when frozen and using a non-thawing move', async () => {
    const lead = mon('snorlax', ['tackle']);
    lead.status = 'FRZ';
    await startBattle([lead], splashFoe());
    const before = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname}'s frozen solid!`);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it.each(['flamewheel', 'sacredfire'])('spends 1 PP when frozen and using thawing move %s', async (moveId) => {
    const lead = mon('snorlax', [moveId]);
    lead.status = 'FRZ';
    await startBattle([lead], splashFoe());
    const before = pp(lead, moveId);
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} used ${PokemonFactory.getMoveData(moveId).name}!`);
    expect(pp(lead, moveId)).toBe(before - 1);
  });

  it('spends 0 PP when flinched by a faster opponent', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const lead = mon('snorlax', ['tackle']);
    const foe = mon('jolteon', ['headbutt']);
    await startBattle([lead], foe);
    const before = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} flinched!`);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('spends 0 PP when fully paralyzed', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const lead = mon('snorlax', ['tackle']);
    lead.status = 'PAR';
    await startBattle([lead], splashFoe());
    const before = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} is paralyzed! It can't move!`);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('spends 0 PP when the player faints before acting', async () => {
    const lead = mon('snorlax', ['tackle'], 1);
    const bench = mon('pidgey', ['splash']);
    const foe = mon('jolteon', ['thunderbolt']);
    await startBattle([lead, bench], foe);
    const before = pp(lead, 'tackle');
    fight(0)();
    const party = () => root.querySelector('#battle-party-menu') as MockElement;
    for (let i = 0; i < 100 && party().style.display !== 'grid'; i++) await tick();
    expect(party().style.display).toBe('grid');
    expect(messages).toContain(`${lead.nickname} fainted!`);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('spends 0 PP when hitting itself in confusion', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const lead = mon('snorlax', ['tackle']);
    const foe = mon('jolteon', ['confuseray']);
    await startBattle([lead], foe);
    const before = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain('It hurt itself in its confusion!');
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('spends 0 PP when blocked by infatuation', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const lead = mon('snorlax', ['tackle']);
    lead.gender = 'M';
    const foe = mon('jolteon', ['attract']);
    foe.gender = 'F';
    await startBattle([lead], foe);
    const before = pp(lead, 'tackle');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} is immobilized by love!`);
    expect(pp(lead, 'tackle')).toBe(before);
  });

  it('spends 0 PP on Struggle when all moves have 0 PP', async () => {
    const lead = mon('snorlax', ['tackle']);
    lead.moves[0].currentPp = 0;
    await startBattle([lead], splashFoe());
    const shown = await turn(() => click('#btn-fight'));
    expect(shown).toContain(`${lead.nickname} used Struggle!`);
    expect(pp(lead, 'tackle')).toBe(0);
  });

  it('spends 0 PP on a charging move interrupted on turn 1 by sleep', async () => {
    const lead = mon('snorlax', ['fly']);
    lead.status = 'SLP';
    lead.sleepTurns = 2;
    await startBattle([lead], splashFoe());
    const before = pp(lead, 'fly');
    const shown = await turn(fight(0));
    expect(shown).toContain(`${lead.nickname} is fast asleep.`);
    expect(pp(lead, 'fly')).toBe(before);
  });

  const multiTurnTable: Array<[moveId: string, expectedPpSpent: number]> = [
    ...Object.keys(CHARGING_MOVE_TEXT).map((id): [string, number] => [id, 1]),
    ...[...RECHARGE_MOVE_IDS].map((id): [string, number] => [id, 1]),
    ...[...RAMPAGE_MOVE_IDS].map((id): [string, number] => [id, 1]),
    ['rollout', 5],
  ];

  it.each(multiTurnTable)('multi-turn %s spends %i PP across its full locked sequence', async (moveId, expectedPp) => {
    const lead = mon('snorlax', [moveId, 'splash']);
    await startBattle([lead], splashFoe());
    const before = pp(lead, moveId);
    await turn(fight(0));
    expect(before - pp(lead, moveId)).toBe(expectedPp);
  });

  it('double battles: spread move spends 1 PP once, and a sleeping ally spends 0 PP', async () => {
    const ally1 = mon('snorlax', ['surf', 'splash']);
    const ally2 = mon('pidgey', ['tackle']);
    ally2.status = 'SLP';
    ally2.sleepTurns = 2;
    const foe1 = splashFoe();
    const foe2 = splashFoe();
    await startBattle([ally1, ally2], foe1, {
      isTrainer: true,
      trainerName: 'DUO',
      doubleConfig: { isDoubleBattle: true, playerPartner: ally2, enemyPartner: foe2 },
    });
    const surfBefore = pp(ally1, 'surf');
    const tackleBefore = pp(ally2, 'tackle');
    const shown = await turn(() => {
      click('#btn-fight');
      click('#move-btn-0'); // ally1 Surf
      click('#move-btn-0'); // ally2 Tackle (asleep)
    });
    expect(shown).toContain(`${ally1.nickname} used Surf!`);
    expect(shown).toContain(`${ally2.nickname} is fast asleep.`);
    expect(pp(ally1, 'surf')).toBe(surfBefore - 1);
    expect(pp(ally2, 'tackle')).toBe(tackleBefore);
  });
});
