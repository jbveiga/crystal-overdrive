import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/map';
import type { FieldObstacleContext } from '../../src/types/worldContext';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { isSlotMachineTile, scriptedSlotMachine, ALWAYS_LUCKY_SLOTS } from '../../src/world/slotMachine';
import { MockDocument, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));
const MAPS = ['celadon_game_corner', 'goldenrod_game_corner'].map(readMap);
/** Every machine tile the player can press Z at: the map file's, plus the ones served from code. */
const machines = (map: MapData) => {
  const found = map.bgEvents!.filter((b) => b.action === 'GAME_CORNER_MACHINE').map(({ x, y }) => ({ x, y }));
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) if (scriptedSlotMachine(map.id, x, y)) found.push({ x, y });
  }
  return found;
};

let doc: MockDocument;
let listeners: Function[];
let hud: OverworldHUD;
let registry: OverworldModalRegistry;
let inventory: any;
let save: ReturnType<typeof vi.fn>;
let target: { map: MapData; x: number; y: number };
/** The byte every random roll of the game returns, as Math.random. */
let byte: number;

function press(code: string, key = code): void {
  const event = { code, key, repeat: false, defaultPrevented: false, preventDefault() {}, stopPropagation() {} };
  [...listeners].forEach((fn) => fn(event));
}
const pressZ = () => press('KeyZ', 'z');
const byId = (id: string): any => doc.getElementById(id);
const message = (): string => byId('slot-message').textContent;
const coins = (): number => inventory.items.coins;
const reelNames = (reel: number): string[] => byId(`slot-reel-${reel}`).children.map((c: any) => c.getAttribute('aria-label'));

function setup(reducedMotion = false): void {
  vi.useFakeTimers();
  const env = installMockDomGlobals();
  doc = env.doc;
  listeners = env.keyListeners;
  (window as any).matchMedia = () => ({ matches: reducedMotion });
  resetDefaultContainers(doc);
  byte = 45; // Not a lucky machine; a CHERRY bias.
  vi.spyOn(Math, 'random').mockImplementation(() => byte / 256);
  vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
  vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
  inventory = { money: 0, badges: [], balls: {}, items: { coins: 100 }, keyItems: ['coin_case'], tms: [], berries: {} };
  save = vi.fn();
  hud = new OverworldHUD('overworld-hud-container', {
    onInteract: () => {
      const ctx = {
        inventory,
        storyFlags: new Set<string>(),
        player: { x: 0, y: 0, direction: 'LEFT' },
        mapManager: { getCurrentMap: () => target.map, checkBgEvent: (x: number, y: number) => target.map.bgEvents?.find((b) => b.x === x && b.y === y) },
        openDialogue: (pages: string[], speaker?: string, done?: () => void) => hud.openDialogue(pages, speaker, done),
        openSlotMachine: (lucky: boolean) => registry.openSlotMachine(lucky),
      } as unknown as FieldObstacleContext;
      FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, target.map, target.x, target.y);
    },
    isModalOpen: () => registry.isAnyModalOpen(() => 'OVERWORLD'),
    onMenuToggle: () => registry.slotMachineUI.requestClose(),
  });
  hud.show();
  const closed = { isOpen: () => false };
  registry = new OverworldModalRegistry({
    inventory, playerParty: [], storyFlags: new Set(), saveCurrentGame: save, getOverworldHUD: () => hud,
    getPartyUI: () => closed, getBagUI: () => closed, getMissionLogUI: () => closed, getNamingModalUI: () => closed,
  } as any);
}

/** Talks to the machine with Z until its text is gone. */
function sitDown(mapIndex = 0, x = 7, y = 6): void {
  target = { map: MAPS[mapIndex], x, y };
  pressZ(); // interact
  pressZ(); // finish typing
  pressZ(); // close the text
  vi.advanceTimersByTime(1);
}

function playWithKeys(): void {
  pressZ(); // BET 3 is the default
  vi.advanceTimersByTime(600);
  for (let reel = 0; reel < 3; reel++) {
    pressZ();
    vi.advanceTimersByTime(20000);
  }
}

describe('Slot machine screen', () => {
  beforeEach(() => setup());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens from every slot machine of both Game Corners, with its lucky setting, and never from a card table', () => {
    const open = vi.spyOn(registry.slotMachineUI, 'open');
    const counts: Record<string, number> = {};
    for (const [mapIndex, map] of MAPS.entries()) {
      for (const m of machines(map)) {
        const at = `${map.id} ${m.x},${m.y}`;
        open.mockClear();
        sitDown(mapIndex, m.x, m.y);
        const slot = isSlotMachineTile(map.id, m.x);
        expect(Boolean(byId('slot-machine-overlay')), at).toBe(slot);
        expect(registry.isAnyModalOpen(() => 'OVERWORLD'), at).toBe(slot);
        if (!slot) continue;
        counts[map.id] = (counts[map.id] ?? 0) + 1;
        expect(open.mock.calls[0][0].lucky, at).toBe(ALWAYS_LUCKY_SLOTS[map.id] === `${m.x},${m.y}`);
        expect(coins(), 'the press that opened it did not bet').toBe(100);
        press('Escape');
        expect(byId('slot-machine-overlay'), at).toBeNull();
      }
    }
    expect(counts).toEqual({ celadon_game_corner: 23, goldenrod_game_corner: 18 });
  });

  it('refuses without coins or a Coin Case at the new Goldenrod machines', () => {
    for (const [items, keyItems, text] of [[{}, ['coin_case'], 'You have no coins.'], [{ coins: 5 }, [], "You don't have a COIN CASE."]] as const) {
      inventory.items = { ...items };
      inventory.keyItems = [...keyItems];
      target = { map: MAPS[1], x: 7, y: 6 };
      pressZ(); // interact
      pressZ(); // finish typing
      expect(byId('dialogue-text').innerText).toBe(text);
      pressZ(); // close
      vi.advanceTimersByTime(1);
      expect(byId('slot-machine-overlay')).toBeNull();
    }
  });

  it('plays a round with the keyboard: bet taken, reels stopped one by one, winnings paid, then Play again', () => {
    sitDown();
    expect(message()).toBe('Bet how many coins?');
    pressZ();
    expect(coins()).toBe(97);
    expect(message()).toBe('Start!');
    // Too early to stop, and Escape cannot throw the bet away.
    const spinning = reelNames(0);
    press('Escape');
    expect(byId('slot-machine-overlay')).not.toBeNull();
    vi.advanceTimersByTime(600);
    expect(reelNames(0)).not.toEqual(spinning);
    pressZ();
    vi.advanceTimersByTime(2000);
    const first = reelNames(0);
    vi.advanceTimersByTime(300);
    expect(reelNames(0), 'a stopped reel stays put').toEqual(first);
    pressZ();
    vi.advanceTimersByTime(20000);
    pressZ();
    vi.advanceTimersByTime(20000);
    const payout = coins() - 97;
    expect([0, 6]).toContain(payout);
    expect(message()).toBe(payout ? 'CHERRY lined up! Won 6 coins!' : 'Darn!');
    expect(byId('slot-payout').textContent).toBe(`PAYOUT ${payout}`);
    expect(byId('slot-coins').textContent).toBe(`COINS ${coins()}`);
    pressZ(); // NEXT
    expect(message()).toBe('Play again?');
    pressZ(); // YES is the default
    expect(message()).toBe('Bet how many coins?');
    press('ArrowDown');
    press('ArrowDown');
    press('Enter'); // BET 1
    expect(coins()).toBe(96 + payout);
  });

  it('plays with taps alone and saves on leaving', () => {
    sitDown();
    let paid = 0;
    for (let round = 0; round < 12; round++) {
      const before = coins();
      byId('slot-bet-2').click();
      expect(coins()).toBe(before - 2);
      expect(byId('slot-lines').textContent).toBe('PAYING: ALL ROWS');
      vi.advanceTimersByTime(600 + round * 67);
      for (let reel = 0; reel < 3; reel++) {
        byId('slot-stop').click();
        vi.advanceTimersByTime(20000 + reel * 200);
      }
      paid += coins() - (before - 2);
      byId('slot-next').click();
      byId('slot-yes').click();
    }
    expect(paid, 'a CHERRY bias pays within a dozen spins').toBeGreaterThan(0);
    expect(paid % 6).toBe(0);
    expect(save).not.toHaveBeenCalled();
    byId('slot-quit').click();
    expect(byId('slot-machine-overlay')).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
    expect(listeners.length).toBe(1); // only the game's own key handler
    expect(vi.getTimerCount()).toBe(0);
  });

  it('says Not enough coins and asks again, and sends a player with no coins away', () => {
    inventory.items.coins = 2;
    byte = 250; // no bias: the spin cannot win
    sitDown();
    pressZ();
    expect(message()).toBe('Not enough coins.');
    expect(coins()).toBe(2);
    press('ArrowDown');
    pressZ(); // BET 2
    vi.advanceTimersByTime(600);
    for (let reel = 0; reel < 3; reel++) {
      pressZ();
      vi.advanceTimersByTime(20000);
    }
    // The unbiased Golem roll is the only way to win here, and needs 7s on both first reels.
    expect(message()).toBe('Darn!');
    pressZ();
    expect(message()).toBe('Darn… Ran out of coins…');
    vi.advanceTimersByTime(1000);
    expect(byId('slot-machine-overlay')).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('leaves on NO, and the touch B button leaves between spins only', () => {
    sitDown();
    playWithKeys();
    pressZ();
    press('ArrowDown');
    pressZ(); // NO
    expect(byId('slot-machine-overlay')).toBeNull();

    sitDown();
    pressZ();
    registry.slotMachineUI.requestClose();
    expect(byId('slot-machine-overlay')).not.toBeNull();
    for (let reel = 0; reel < 3; reel++) {
      vi.advanceTimersByTime(20000);
      pressZ();
    }
    vi.advanceTimersByTime(20000);
    registry.slotMachineUI.requestClose();
    expect(byId('slot-machine-overlay')).toBeNull();
  });

  it('is a labelled dialog with full-size buttons', () => {
    sitDown();
    const dialog = byId('slot-machine-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    for (const id of ['slot-bet-3', 'slot-bet-2', 'slot-bet-1', 'slot-quit']) {
      expect(byId(id).style.minHeight, id).toBe('48px');
    }
  });
});

describe('Slot machine screen with reduced motion', () => {
  beforeEach(() => setup(true));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not scroll the reels, and each stop shows its result at once', () => {
    sitDown();
    pressZ();
    expect(vi.getTimerCount()).toBe(0);
    expect(reelNames(0)).toEqual(['SPINNING', 'SPINNING', 'SPINNING']);
    for (let reel = 0; reel < 3; reel++) {
      pressZ();
      expect(reelNames(reel)).not.toContain('SPINNING');
    }
    expect(vi.getTimerCount()).toBe(0);
    expect(byId('slot-next')).not.toBeNull();
  });
});
