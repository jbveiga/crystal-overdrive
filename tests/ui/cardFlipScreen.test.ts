import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/map';
import type { FieldObstacleContext } from '../../src/types/worldContext';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { CARD_MONS, betPayout } from '../../src/world/cardFlip';
import { MockDocument, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const file = (p: string): string => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const readMap = (id: string): MapData => JSON.parse(file(`public/assets/data/maps/${id}.json`));
const texts = file('scripts/pokecrystal_raw/data__text__common_3.asm');
/** A card flip text of the original, its two lines joined by a space. */
const original = (label: string): string =>
  [...texts.split(`${label}::`)[1].split(/\n\t(?:done|prompt)/)[0].matchAll(/(?:text|line) "([^"]*)"/g)].map((m) => m[1]).join(' ');

/** Every tile whose original script runs the card flip, the soda can included. */
const TABLES = [['celadon_game_corner', 'CeladonGameCorner'], ['goldenrod_game_corner', 'GoldenrodGameCorner']].flatMap(([id, name]) => {
  const script = file(`scripts/pokecrystal_raw/maps__${name}.asm`);
  const map = readMap(id);
  return [...script.matchAll(/bg_event\s+(\d+),\s+(\d+), BGEVENT_\w+, \w*(?:CardFlip|SodaCan)\w*Script/g)]
    .map((m) => ({ map, x: Number(m[1]), y: Number(m[2]) }));
});

let doc: MockDocument;
let listeners: Function[];
let hud: OverworldHUD;
let registry: OverworldModalRegistry;
let inventory: any;
let save: ReturnType<typeof vi.fn>;
let target: { map: MapData; x: number; y: number };

function press(code: string, key = code): void {
  const event = { code, key, repeat: false, defaultPrevented: false, preventDefault() {}, stopPropagation() {} };
  [...listeners].forEach((fn) => fn(event));
}
const pressZ = () => press('KeyZ', 'z');
const byId = (id: string): any => doc.getElementById(id);
const overlay = (): any => byId('card-flip-overlay');
const message = (): string => byId('card-flip-message').textContent;
const coins = (): number => inventory.items.coins;
const current = (id: string): string => byId(id).getAttribute('aria-current');
/** The card turned up on a side, as a card number. */
function turnedUp(which: number): number {
  const [, level, mon] = byId(`card-flip-card-${which}`).getAttribute('aria-label').match(/: (\d) (\w+)$/);
  return (Number(level) - 1) * 4 + CARD_MONS.indexOf(mon);
}

function setup(reducedMotion = false): void {
  vi.useFakeTimers();
  const env = installMockDomGlobals();
  doc = env.doc;
  listeners = env.keyListeners;
  (window as any).matchMedia = () => ({ matches: reducedMotion });
  resetDefaultContainers(doc);
  // Bytes counting up: the first deck is cards 23, 22, … 1, then 0.
  let byte = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => (byte++ % 256) / 256);
  vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
  vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
  inventory = { money: 0, badges: [], balls: {}, items: { coins: 500 }, keyItems: ['coin_case'], tms: [], berries: {} };
  save = vi.fn();
  hud = new OverworldHUD('overworld-hud-container', {
    onInteract: () => {
      const ctx = {
        inventory,
        storyFlags: new Set<string>(),
        player: { x: 0, y: 0, direction: 'LEFT' },
        mapManager: { getCurrentMap: () => target.map, checkBgEvent: (x: number, y: number) => target.map.bgEvents?.find((b) => b.x === x && b.y === y) },
        openDialogue: (pages: string[], speaker?: string, done?: () => void) => hud.openDialogue(pages, speaker, done),
        ...registry.fieldModals(),
      } as unknown as FieldObstacleContext;
      FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, target.map, target.x, target.y);
    },
    isModalOpen: () => registry.isAnyModalOpen(() => 'OVERWORLD'),
    onMenuToggle: () => registry.closeStationModal(),
  });
  hud.show();
  const closed = { isOpen: () => false };
  registry = new OverworldModalRegistry({
    inventory, playerParty: [], storyFlags: new Set(), saveCurrentGame: save, getOverworldHUD: () => hud,
    getPartyUI: () => closed, getBagUI: () => closed, getMissionLogUI: () => closed, getNamingModalUI: () => closed,
  } as any);
}

/** Talks to a table with Z until its screen is up or its text is gone, returning what was said. */
function sitDown(table = TABLES[0]): string[] {
  target = table;
  const said: string[] = [];
  pressZ(); // interact
  for (let i = 0; i < 12 && hud.isDialogueOpen() && !overlay(); i++) {
    pressZ(); // finish typing, or go on
    const line = byId('dialogue-text').innerText;
    if (hud.isDialogueOpen() && line && said[said.length - 1] !== line) said.push(line);
  }
  expect(hud.isDialogueOpen(), 'the table stopped talking').toBe(false);
  vi.advanceTimersByTime(1);
  return said;
}

describe('Card flip screen', () => {
  beforeEach(() => setup());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens from all 24 card tables of both Game Corners, soda can included', () => {
    expect(TABLES.length).toBe(24);
    for (const table of TABLES) {
      const at = `${table.map.id} ${table.x},${table.y}`;
      const said = sitDown(table);
      expect(overlay(), at).not.toBeNull();
      expect(said.join(' '), at).toMatch(/card flip table|can of soda/i);
      expect(registry.isAnyModalOpen(() => 'OVERWORLD'), at).toBe(true);
      expect(message()).toBe(original('_CardFlipPlayWithThreeCoinsText'));
      expect(coins(), 'the press that opened it did not answer').toBe(500);
      press('Escape');
      expect(overlay(), at).toBeNull();
    }
  });

  it('refuses at every table without coins or a Coin Case, after the soda can text', () => {
    for (const [items, keyItems, text] of [[{}, ['coin_case'], 'You have no coins.'], [{ coins: 5 }, [], "You don't have a COIN CASE."]] as const) {
      for (const table of TABLES) {
        const at = `${table.map.id} ${table.x},${table.y}`;
        inventory.items = { ...items };
        inventory.keyItems = [...keyItems];
        const said = sitDown(table);
        expect(overlay(), at).toBeNull();
        expect(said, at).toContain(text);
        if (table.map.id === 'celadon_game_corner' && table.x === 6 && table.y === 9) {
          expect(said[0], at).toMatch(/can of soda/i);
          expect(said.indexOf(text), at).toBeGreaterThan(0);
        }
      }
    }
  });

  it('plays a round with the keyboard: three coins, a card, a bet, the winnings, then again', () => {
    sitDown();
    pressZ(); // YES
    expect(coins()).toBe(497);
    expect(message()).toBe(original('_CardFlipChooseACardText'));
    expect([current('card-flip-card-0'), current('card-flip-card-1')]).toEqual(['true', 'false']);
    press('Escape'); // paid for: no way out
    expect(overlay()).not.toBeNull();
    pressZ(); // the top card, 6 ODDISH
    expect(message()).toBe(original('_CardFlipPlaceYourBetText'));
    expect(current('card-bet-2-2')).toBe('true');
    press('ArrowLeft');
    for (let i = 0; i < 5; i++) press('ArrowDown');
    expect(current('card-bet-1-7')).toBe('true');
    pressZ();
    expect(turnedUp(0)).toBe(23);
    expect(message()).toBe(original('_CardFlipYeahText'));
    expect(coins()).toBe(497 + 18);
    expect(byId('card-flip-payout').textContent).toBe('PAYOUT 18');
    expect(byId('card-flip-coins').textContent).toBe('COINS 515');
    pressZ(); // NEXT
    expect(message()).toBe(original('_CardFlipPlayAgainText'));
    pressZ(); // YES
    expect(coins()).toBe(512);
    expect(byId('card-flip-round').textContent).toBe('ROUND 2/12');
    pressZ(); // the top card again
    expect(byId('card-bet-5-7').getAttribute('aria-label')).toBe('ODDISH 6, pays 72, already drawn');
    pressZ(); // the cursor stayed on number 6; card 21 is a 6
    expect(coins()).toBe(512 + 18);
  });

  it('swaps the highlighted card until one is taken', () => {
    sitDown();
    pressZ();
    vi.advanceTimersByTime(67);
    expect([current('card-flip-card-0'), current('card-flip-card-1')]).toEqual(['false', 'true']);
    press('ArrowUp'); // does nothing while it swaps by itself
    expect(current('card-flip-card-1')).toBe('true');
    pressZ();
    expect(vi.getTimerCount()).toBe(0);
    pressZ(); // bet 1 PIKACHU
    expect(turnedUp(1)).toBe(22);
    expect(message()).toBe(original('_CardFlipDarnText'));
    expect(coins()).toBe(497);
  });

  it('takes all 39 bets by tapping, pays each as the rules say, and shuffles after twelve rounds', () => {
    sitDown();
    const cells: Array<[number, number]> = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) if (byId(`card-bet-${x}-${y}`)) cells.push([x, y]);
    expect(cells.length).toBe(39);
    let shuffles = 0;
    byId('card-yes').click();
    for (const [index, [x, y]] of cells.entries()) {
      const which = index % 2;
      const before = coins();
      byId(`card-flip-card-${which}`).click();
      byId(`card-bet-${x}-${y}`).click();
      const card = turnedUp(which);
      expect(coins(), `bet ${x},${y} card ${card}`).toBe(before + betPayout({ x, y }, card));
      byId('card-next').click();
      byId('card-yes').click();
      if (message() === original('_CardFlipShuffledText')) {
        shuffles++;
        byId('card-next').click();
      }
    }
    expect(shuffles).toBe(3);
    expect(save).not.toHaveBeenCalled();
  });

  it('says Not enough coins to a player with two, and leaves', () => {
    inventory.items.coins = 2;
    sitDown();
    pressZ();
    expect(message()).toBe(original('_CardFlipNotEnoughCoinsText'));
    expect(coins()).toBe(2);
    pressZ();
    expect(overlay()).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('stops counting winnings at the Coin Case limit', () => {
    inventory.items.coins = 9999;
    sitDown();
    pressZ();
    byId('card-flip-card-0').click();
    byId('card-bet-5-7').click(); // 6 ODDISH, the card on top: pays 72
    expect(coins()).toBe(9999);
  });

  it('leaves on NO and by the touch MENU button between rounds, saving and clearing its timers', () => {
    sitDown();
    press('ArrowRight');
    pressZ(); // NO
    expect(overlay()).toBeNull();
    expect(coins()).toBe(500);

    sitDown();
    pressZ();
    registry.closeStationModal();
    expect(overlay(), 'not once paid').not.toBeNull();
    pressZ();
    pressZ();
    registry.closeStationModal();
    expect(overlay()).toBeNull();
    expect(save).toHaveBeenCalledTimes(2);
    expect(listeners.length).toBe(1); // only the game's own key handler
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is a labelled dialog whose bets are all named and finger-sized', () => {
    sitDown();
    const dialog = byId('card-flip-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(byId('card-yes').style.minHeight).toBe('48px');
    expect(byId('card-bet-2-0').style.minHeight).toBe('44px');
    expect(byId('card-bet-2-0').getAttribute('aria-label')).toBe('PIKACHU or JIGGLYPUFF, pays 6');
    expect(byId('card-bet-4-0').getAttribute('aria-label')).toBe('POLIWAG or ODDISH, pays 6');
    expect(byId('card-bet-3-1').getAttribute('aria-label')).toBe('JIGGLYPUFF, pays 12');
    expect(byId('card-bet-0-4').getAttribute('aria-label')).toBe('number 3 or 4, pays 9');
    expect(byId('card-bet-1-7').getAttribute('aria-label')).toBe('number 6, pays 18');
    expect(byId('card-bet-4-3').getAttribute('aria-label')).toBe('POLIWAG 2, pays 72');
  });
});

describe('Card flip screen with reduced motion', () => {
  beforeEach(() => setup(true));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('holds the highlight still and moves it with the arrows', () => {
    sitDown();
    pressZ();
    expect(vi.getTimerCount()).toBe(0);
    press('ArrowDown');
    expect(current('card-flip-card-1')).toBe('true');
    pressZ();
    pressZ();
    expect(turnedUp(1)).toBe(22);
  });
});
