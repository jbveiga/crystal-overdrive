import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  CHARGING_MOVE_TEXT,
  RAMPAGE_MOVE_IDS,
  RECHARGE_MOVE_IDS,
} from '../../src/battle/state/MultiTurnMoves';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let root: MockElement;
let messages: string[];
/** How many battle messages had been shown each time the action menu opened. */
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
    inventory: { money: 0, items: { potion: 1 }, balls: {}, badges: [], berries: {} },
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

/** A sturdy Pokémon with 999 HP, so nothing faints unless a test wants it to. */
function mon(species: string, moves: string[]): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.stats.hp = 999;
  p.currentHp = 999;
  return p;
}
const splashFoe = () => mon('magikarp', ['splash']);
const count = (part: string) => messages.filter((m) => m.includes(part)).length;
const pp = (p: PokemonInstance, moveId: string) => p.moves.find((m) => m.moveId === moveId)!.currentPp;
const fightMenuOpen = () => (root.querySelector('#battle-fight-menu') as MockElement).style.display === 'grid';

/** Runs one player input and waits for the next action menu. Returns the messages shown in between. */
async function turn(input: () => void): Promise<string[]> {
  const opened = menus.length;
  const from = messages.length;
  input();
  for (let i = 0; i < 100 && menus.length === opened; i++) await tick();
  for (let i = 0; i < 5; i++) await tick();
  expect(menus.length, messages.slice(from).join(' | ')).toBe(opened + 1);
  // The menu opened after the last message, not part way through the locked turns.
  expect(menus.at(-1)).toBe(messages.length);
  return messages.slice(from);
}
const click = (selector: string) => (root.querySelector(selector) as MockElement).click();
const fight = (slot = 0) => () => {
  click('#btn-fight');
  click(`#move-btn-${slot}`);
};
const menu = (id: string) => root.querySelector(id) as MockElement;
/** POKéMON menu, then the second party member. */
const switchToSecond = () => {
  click('#btn-pokemon');
  (menu('#battle-party-menu').children[1] as MockElement).click();
};

// random = 0.5: a rampage lasts two forced turns after the first, Bide stores for three.
const SKIPPED: Array<[moveId: string, uses: number, ppSpent: number]> = [
  ...Object.keys(CHARGING_MOVE_TEXT).map((id): [string, number, number] => [id, 1, 1]),
  ...[...RECHARGE_MOVE_IDS].map((id): [string, number, number] => [id, 1, 1]),
  ...[...RAMPAGE_MOVE_IDS].map((id): [string, number, number] => [id, 3, 1]),
  // Every Rollout hit spends PP (rollout.asm skips to doturn).
  ['rollout', 5, 5],
];

describe('no battle menu while locked in (core.asm CheckPlayerLockedIn)', () => {
  it('covers every move of the original that locks its user in', () => {
    const asm = fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__moves__moves.asm'), 'utf8');
    // Dig shares EFFECT_FLY.
    const locking = /^\s*move (\w+),\s*EFFECT_(?:RAZOR_WIND|SOLARBEAM|SKULL_BASH|SKY_ATTACK|FLY|HYPER_BEAM|RAMPAGE|ROLLOUT),/gm;
    const original = [...asm.matchAll(locking)].map(([, name]) => name.toLowerCase().replace(/_/g, ''));
    expect(SKIPPED.map(([id]) => id).sort()).toEqual(original.sort());
  });

  it.each(SKIPPED)('%s: plays the locked turns by itself, then the menu returns', async (moveId, uses, ppSpent) => {
    const lead = mon('snorlax', [moveId, 'splash']);
    await startBattle([lead], splashFoe());
    const before = pp(lead, moveId);
    const shown = await turn(fight());
    const name = PokemonFactory.getMoveData(moveId).name;
    expect(shown.filter((m) => m === `${lead.nickname} used ${name}!`)).toHaveLength(uses);
    if (CHARGING_MOVE_TEXT[moveId]) expect(shown).toContain(`${lead.nickname} ${CHARGING_MOVE_TEXT[moveId]}`);
    if (RECHARGE_MOVE_IDS.has(moveId)) expect(shown).toContain(`${lead.nickname} must recharge!`);
    expect(before - pp(lead, moveId)).toBe(ppSpent);
    // The menu is usable again.
    await turn(fight(1));
    expect(count('used Splash!')).toBeGreaterThan(0);
  });
});

describe('Bide and Encore keep the menu; FIGHT skips the move list', () => {
  it('Bide: FIGHT unleashes without a list or more PP', async () => {
    const lead = mon('snorlax', ['bide', 'splash']);
    await startBattle([lead], splashFoe());
    const before = pp(lead, 'bide');
    await turn(fight());
    for (let i = 0; i < 2; i++) {
      await turn(() => {
        click('#btn-fight');
        expect(fightMenuOpen()).toBe(false);
      });
      expect(count('is storing energy!')).toBe(i + 1);
    }
    await turn(() => click('#btn-fight'));
    expect(count('unleashed energy!')).toBe(1);
    expect(before - pp(lead, 'bide')).toBe(1);
    click('#btn-fight');
    expect(fightMenuOpen()).toBe(true);
  });

  it('Bide: using an item ends it', async () => {
    const lead = mon('snorlax', ['bide', 'splash']);
    await startBattle([lead], splashFoe());
    await turn(fight());
    lead.currentHp = 900;
    await turn(() => {
      click('#btn-bag');
      click('.battle-bag-item-btn');
    });
    expect(lead.currentHp).toBeGreaterThan(900);
    click('#btn-fight');
    expect(fightMenuOpen()).toBe(true);
  });

  it('Encore: BAG and RUN stay; FIGHT spends the encored move’s PP', async () => {
    const lead = mon('snorlax', ['splash', 'tackle']);
    const foe = mon('shuckle', ['encore']); // slower, so Tackle is already its last move
    const onBattleEnd = vi.fn();
    await startBattle([lead], foe, { onBattleEnd });
    await turn(fight(1));
    foe.moves = [{ moveId: 'splash', currentPp: 40, maxPp: 40 }];
    click('#btn-bag');
    expect((root.querySelector('#battle-bag-menu') as MockElement).style.display).toBe('grid');
    const bagButtons = menu('#battle-bag-menu').children;
    (bagButtons[bagButtons.length - 1] as MockElement).click(); // BACK
    const before = pp(lead, 'tackle');
    const shown = await turn(() => {
      click('#btn-fight');
      expect(fightMenuOpen()).toBe(false);
    });
    expect(shown).toContain(`${lead.nickname} used Tackle!`);
    expect(before - pp(lead, 'tackle')).toBe(1);
    click('#btn-run');
    for (let i = 0; i < 30 && !onBattleEnd.mock.calls.length; i++) await tick();
    expect(onBattleEnd).toHaveBeenCalled();
  });

  it('PKMN stays open while encored, and the replacement gets its move list', async () => {
    const lead = mon('snorlax', ['splash', 'tackle']);
    const bench = mon('pidgey', ['tackle']);
    const foe = mon('shuckle', ['encore']);
    await startBattle([lead, bench], foe);
    await turn(fight(1));
    expect((battleHUD as any).callbacks.getForcedMove(lead.uid)).toEqual({ moveId: 'tackle', spendsPp: true });
    foe.moves = [{ moveId: 'splash', currentPp: 40, maxPp: 40 }];
    await turn(switchToSecond);
    click('#btn-fight');
    expect(fightMenuOpen()).toBe(true);
  });
});

describe('a locked turn cannot hang the battle', () => {
  it('a faint while charging asks for a replacement, which gets the menu', async () => {
    const lead = mon('snorlax', ['dig']);
    const bench = mon('pidgey', ['splash']);
    const foe = mon('pidgey', ['earthquake']);
    lead.currentHp = 1;
    await startBattle([lead, bench], foe);
    fight()();
    const party = () => (root.querySelector('#battle-party-menu') as MockElement);
    for (let i = 0; i < 100 && party().style.display !== 'grid'; i++) await tick();
    expect(party().style.display).toBe('grid');
    foe.moves = [{ moveId: 'splash', currentPp: 40, maxPp: 40 }];
    await turn(() => (party().children[1] as MockElement).click());
    click('#btn-fight');
    expect(fightMenuOpen()).toBe(true);
  });

  it('knocking out a trainer’s Pokémon with Hyper Beam reaches the next one with a menu', async () => {
    const lead = mon('snorlax', ['hyperbeam']);
    const first = splashFoe();
    first.currentHp = 1;
    const second = splashFoe();
    await startBattle([lead], first, { isTrainer: true, trainerName: 'JOEY', trainerTeam: [first, second] });
    // Only that the battle goes on: whether a recharge carries over is left open (OPEN_ITEMS).
    fight()();
    for (let i = 0; i < 100 && (count('sent out') < 2 || menus.length < 2); i++) await tick();
    expect(count('sent out')).toBe(2);
    expect(menus.at(-1)).toBe(messages.length);
  });
});

describe('double battles', () => {
  const stadium = (playerPartner: PokemonInstance, enemyPartner: PokemonInstance): TriggerBattleOptions => ({
    isTrainer: true,
    trainerName: 'DUO',
    doubleConfig: { isDoubleBattle: true, playerPartner, enemyPartner },
  });

  it('skips the menu when both of the player’s Pokémon are locked in', async () => {
    const lead = mon('snorlax', ['dig']);
    const partner = mon('pidgey', ['fly']);
    await startBattle([lead, partner], splashFoe(), stadium(partner, splashFoe()));
    const shown = await turn(() => {
      fight()();
      click('#move-btn-0');
    });
    expect(shown).toContain(`${lead.nickname} used Dig!`);
    expect(shown).toContain(`${partner.nickname} used Fly!`);
  });

  it('with one locked in, FIGHT asks only for the other and Dig is released', async () => {
    const lead = mon('snorlax', ['dig']);
    const partner = mon('pidgey', ['splash']);
    await startBattle([lead, partner], splashFoe(), stadium(partner, splashFoe()));
    await turn(() => {
      fight()();
      click('#move-btn-0');
    });
    const digPp = pp(lead, 'dig');
    const shown = await turn(() => {
      click('#btn-fight');
      expect(root.querySelector('#double-battle-target-bar')!.innerHTML).toContain('ALLY 2');
      click('#move-btn-0');
    });
    expect(shown).toContain(`${lead.nickname} used Dig!`);
    expect(pp(lead, 'dig')).toBe(digPp);
  });
});
