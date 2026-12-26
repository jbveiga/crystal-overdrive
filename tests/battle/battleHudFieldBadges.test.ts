import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let root: MockElement;
let messages: string[];
let menus: number[];
let keyListeners: Function[];

beforeEach(() => {
  const env = installMockDomGlobals();
  keyListeners = env.keyListeners;
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(env.doc);
  battleHUD = new BattleHUD('battle-hud-container');
  root = (battleHUD as any).rootElement;
  messages = [];
  menus = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    (battleHUD as any).actionMenu.style.display = 'none';
    messages.push(text);
    battleHUD.updateStatusBadges();
  });
  const show = battleHUD.showActionMenu.bind(battleHUD);
  vi.spyOn(battleHUD, 'showActionMenu').mockImplementation(() => {
    menus.push(messages.length);
    show();
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

async function startBattle(party: PokemonInstance[], foe: PokemonInstance) {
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
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {});
}

function mon(species: string, moves: string[]): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.stats.hp = 999;
  p.currentHp = 999;
  return p;
}
const menu = (id: string) => root.querySelector(id) as MockElement;
const click = (selector: string) => menu(selector).click();
const press = (code: string) => keyListeners.forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));
const display = (id: string) => menu(id).style.display;
const badges = (side: 'player' | 'enemy') => menu(`#${side}-status-badges`).innerHTML;
const hasBadge = (side: 'player' | 'enemy', key: string) => badges(side).includes(`data-field="${key}"`);

async function turn(input: () => void): Promise<void> {
  const opened = menus.length;
  input();
  for (let i = 0; i < 100 && menus.length === opened; i++) await tick();
  for (let i = 0; i < 5; i++) await tick();
  expect(menus.length).toBe(opened + 1);
}
/** FIGHT then a move, by the player's keys (F, then 1-4). */
const fightKeys = (slot: number) => () => {
  press('KeyF');
  press(`Digit${slot + 1}`);
};

const WIDTHS = [1024, 390];
afterEach(() => {
  delete (window as any).innerWidth;
});

// Every move that puts a badge on the HUD: [move, who gets it, data-field key]
const BADGE_MOVES: Array<[string, 'self' | 'foe' | 'selfSide', string]> = [
  ['reflect', 'selfSide', 'reflect'],
  ['lightscreen', 'selfSide', 'lightscreen'],
  ['safeguard', 'selfSide', 'safeguard'],
  ['mist', 'self', 'mist'],
  ['focusenergy', 'self', 'focusenergy'],
  ['foresight', 'foe', 'foresight'],
  ['lockon', 'foe', 'lockon'],
  ['spikes', 'foe', 'spikes'],
];

describe.each(WIDTHS)('battle HUD badges, width %i', (width) => {
  beforeEach(() => {
    (window as any).innerWidth = width;
  });

  it.each(BADGE_MOVES)('%s: shows its badge on the right card, for the player', async (moveId, who, key) => {
    const lead = mon('snorlax', [moveId, 'splash']);
    const foe = mon('shuckle', ['splash']);
    await startBattle([lead], foe);
    expect(badges('player')).not.toContain(`data-field="${key}"`);
    await turn(fightKeys(0));
    if (who === 'foe') {
      // Foesight / Lock-On sit on the target; Spikes lay on the foe's side
      expect(hasBadge('enemy', key)).toBe(true);
      expect(hasBadge('player', key)).toBe(false);
    } else {
      expect(hasBadge('player', key)).toBe(true);
      expect(hasBadge('enemy', key)).toBe(false);
    }
    if (who === 'selfSide') expect(badges('player')).toContain('data-turns="');
  });

  it.each(BADGE_MOVES.filter(([, who]) => who !== 'foe'))('%s: the foe casting it shows the badge on the enemy card', async (moveId, _who, key) => {
    const lead = mon('shuckle', ['splash']);
    const foe = mon('snorlax', [moveId]);
    await startBattle([lead], foe);
    await turn(fightKeys(0));
    expect(hasBadge('enemy', key)).toBe(true);
    expect(hasBadge('player', key)).toBe(false);
  });

  it('Reflect shows its turns left and counts down', async () => {
    const lead = mon('snorlax', ['reflect', 'splash']);
    await startBattle([lead], mon('shuckle', ['splash']));
    await turn(fightKeys(0));
    const first = Number(/data-field="reflect" data-turns="(\d+)"/.exec(badges('player'))![1]);
    await turn(fightKeys(1));
    const second = Number(/data-field="reflect" data-turns="(\d+)"/.exec(badges('player'))![1]);
    expect(second).toBe(first - 1);
  });
});

describe.each(WIDTHS)('Disable greys out the move, width %i', (width) => {
  beforeEach(() => {
    (window as any).innerWidth = width;
  });

  it('the disabled move is greyed out, refused with the original text, and costs no PP', async () => {
    const lead = mon('pikachu', ['tackle', 'splash']);
    const foe = mon('shuckle', ['disable']);
    await startBattle([lead], foe);
    await turn(fightKeys(0)); // Tackle, then the foe's Disable lands on it
    press('KeyF');
    const tackle = menu('#move-btn-0');
    const splash = menu('#move-btn-1');
    expect(tackle.getAttribute('aria-disabled')).toBe('true');
    expect(tackle.className).toContain('move-disabled');
    expect(tackle.style.cssText).toContain('grayscale(1)');
    expect(tackle.innerHTML).toContain('DISABLED');
    expect(splash.getAttribute('aria-disabled')).toBeNull();
    const ppBefore = lead.moves[0].currentPp;
    const shown = messages.length;
    press('Digit1');
    expect(menu('#battle-move-tooltip').innerHTML).toContain('The move is DISABLED!');
    expect(display('#battle-fight-menu')).toBe('grid');
    expect(lead.moves[0].currentPp).toBe(ppBefore);
    expect(messages.length).toBe(shown);
    // Clicking does the same; the other move still goes through
    tackle.click();
    expect(lead.moves[0].currentPp).toBe(ppBefore);
    await turn(() => press('Digit2'));
  });

  it('the original text is the one shown', () => {
    const asm = fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__text__battle.asm'), 'utf8');
    expect(asm).toMatch(/BattleText_TheMoveIsDisabled:\s+text "The move is"\s+line "DISABLED!"/);
  });
});

describe.each(WIDTHS)('Baton Pass opens the party picker, width %i', (width) => {
  beforeEach(() => {
    (window as any).innerWidth = width;
  });

  it('picks the chosen member (not the first alive), spends PP once, and passes the boosts', async () => {
    const lead = mon('snorlax', ['batonpass', 'swordsdance']);
    const first = mon('pikachu', ['splash']);
    const second = mon('eevee', ['splash']);
    await startBattle([lead, first, second], mon('shuckle', ['splash']));
    await turn(fightKeys(1)); // Swords Dance: +2 ATK
    const ppBefore = lead.moves[0].currentPp;
    press('KeyF');
    press('Digit1');
    expect(display('#battle-party-menu')).toBe('grid');
    expect(lead.moves[0].currentPp).toBe(ppBefore); // not spent until a member is picked
    const party = menu('#battle-party-menu').children;
    // Active member and BACK exist; pick the third member
    await turn(() => (party[2] as MockElement).click());
    expect(lead.moves[0].currentPp).toBe(ppBefore - 1);
    expect((battleHUD as any).playerPokemon).toBe(second);
    expect(second.statStages.atk).toBe(2);
    expect(first.statStages.atk).toBe(0);
  });

  it('Escape in the picker returns to the action menu without using the move', async () => {
    const lead = mon('snorlax', ['batonpass', 'splash']);
    await startBattle([lead, mon('pikachu', ['splash'])], mon('shuckle', ['splash']));
    const ppBefore = lead.moves[0].currentPp;
    press('KeyF');
    press('Digit1');
    expect(display('#battle-party-menu')).toBe('grid');
    press('Escape');
    expect(display('#battle-action-menu')).toBe('grid');
    expect(lead.moves[0].currentPp).toBe(ppBefore);
  });

  it('with no other healthy member the move is used without a picker', async () => {
    const lead = mon('snorlax', ['batonpass', 'splash']);
    const fainted = mon('pikachu', ['splash']);
    fainted.currentHp = 0;
    await startBattle([lead, fainted], mon('shuckle', ['splash']));
    await turn(fightKeys(0));
    expect(display('#battle-party-menu')).not.toBe('grid');
    expect(messages.some((m) => m.includes('But it failed!'))).toBe(true);
  });
});
