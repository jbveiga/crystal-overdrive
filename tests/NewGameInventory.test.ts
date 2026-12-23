/**
 * A new game starts as in the original: ₽3000 and an empty Bag. Existing saves are unchanged.
 * Drives the real Title, Intro and Bag screens with key and click events.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from './helpers/MockDomEnv';

// The battle HUD toggles classes; the shared mock element has no classList
Object.defineProperty(MockElement.prototype, 'classList', {
  get: () => ({ add() {}, remove() {}, toggle() {}, contains: () => false }),
});

const doc = new MockDocument();
const keyListeners: Array<(e: unknown) => void> = [];
(globalThis as any).document = doc;
(globalThis as any).window = {
  addEventListener: (type: string, fn: (e: unknown) => void) => {
    if (type === 'keydown') keyListeners.push(fn);
  },
  removeEventListener: (type: string, fn: (e: unknown) => void) => {
    const i = keyListeners.indexOf(fn);
    if (type === 'keydown' && i >= 0) keyListeners.splice(i, 1);
  },
  innerWidth: 1024,
  innerHeight: 768,
};

import { TitleScreenUI } from '../src/ui/TitleScreenUI';
import { IntroSequenceUI } from '../src/ui/IntroSequenceUI';
import { BagAndMartUI, type BagInventory } from '../src/ui/BagAndMartUI';
import { BattleHUD } from '../src/ui/BattleHUD';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import { SaveManager, type SaveData } from '../src/core/SaveManager';
import { SaveStateReconciler } from '../src/core/SaveStateReconciler';
import { signSaveData } from '../src/core/SaveIntegrity';
import { getEarlyJohtoQuestInteractions } from '../src/world/interactions/EarlyJohtoQuestInteractions';

const POCKETS = ['balls', 'items', 'berries', 'tms', 'keyItems'] as const;

const richBag = (): BagInventory => ({
  balls: { 'poke-ball': 7, 'master-ball': 1 },
  items: { potion: 4 },
  berries: { berry: 2 },
  tms: ['TM54', 'HM05'],
  keyItems: ['BICYCLE'],
  money: 12345,
  badges: ['zephyr'],
});

function richSave(): SaveData {
  const { money, badges, ...inventory } = richBag();
  const save = SaveManager.createFreshSaveData('GOLD', 'BOY');
  save.inventory = inventory;
  Object.assign(save.player, { money, badges });
  return save;
}

/** The real load path of boot and import. */
function load(save: SaveData, inventory: BagInventory): void {
  SaveManager.hydrateGameState(save, {
    playTimeSeconds: { val: 0 },
    playerName: { val: '' },
    playerGender: { val: 'BOY' },
    playerTrainerId: { val: 1 },
    rivalName: { val: '' },
    playerParty: [],
    playerBox: [],
    gameOptions: {} as any,
    inventory,
    defeatedTrainers: new Set(),
    storyFlags: new Set(),
    seenSpecies: new Set(),
    overworldItemManager: { setCollectedFlags() {}, setFruitTreePicks() {} } as any,
    missionManager: { deserialize() {}, reconcileStarterState() {}, checkStoryFlags() {} } as any,
    gameClock: { playerSpeed: 1, battleSpeed: 1 } as any,
    roamingManager: { awakenBeasts() {}, sleepBeasts() {}, deserialize() {}, setRoamers() {} } as any,
  });
}

function press(key: string): void {
  for (const fn of [...keyListeners]) fn({ key, code: key, preventDefault() {} });
}
const settle = () => new Promise((r) => setTimeout(r, 0));

/** Title screen -> NEW GAME (-> YES on overwrite) -> every intro page, by keyboard only. */
async function playNewGame(inventory: BagInventory, hasSave: boolean): Promise<void> {
  keyListeners.length = 0;
  let finished = false;
  const intro = new IntroSequenceUI('modal-container', {
    onComplete: () => {
      // The statement main.ts runs here (checked against its source below)
      Object.assign(inventory, SaveStateReconciler.createEmptyBag());
      finished = true;
    },
  });
  const preview = hasSave
    ? ({ playerName: 'GOLD', gender: 'BOY', badgeCount: 1, pokedexCount: 1, playTimeFormatted: '01:00', currentLocationName: 'Violet City', timestamp: 1 } as any)
    : null;
  const title = new TitleScreenUI('modal-container', preview, undefined, {
    onUnlockAudio: () => {},
    onContinue: () => {},
    onNewGame: () => {
      title.hide();
      intro.start();
    },
  });
  title.show();
  // unlock audio, confirm NEW GAME; with a save: move down from CONTINUE first, then answer YES
  const keys = hasSave ? ['Enter', 'ArrowDown', 'Enter', 'ArrowLeft', 'Enter'] : ['Enter', 'Enter'];
  for (const key of keys) {
    press(key);
    await settle();
  }
  await finishIntro(intro, () => finished);
}

async function finishIntro(intro: IntroSequenceUI, finished: () => boolean): Promise<void> {
  expect(intro.isActive()).toBe(true);
  for (let i = 0; i < 20 && !finished(); i++) {
    press('Enter');
    await settle();
  }
  expect(finished()).toBe(true);
  intro.destroy();
}

/** Opens the real Bag and clicks each tab; returns the text shown on each. */
function readBag(inventory: BagInventory): Record<'items' | 'tms' | 'balls', string> {
  resetDefaultContainers(doc);
  // As main.ts builds it: with the Itemfinder scan handler
  const bag = new BagAndMartUI('modal-container', inventory, [], () => {}, () => {});
  bag.open('ITEMS');
  const modal = doc.getElementById('modal-container')!;
  const text = (el: MockElement): string => [el.innerHTML, el.innerText, ...el.children.map(text)].join(' ');
  const out = { items: '', tms: '', balls: '' };
  for (const tab of ['items', 'tms', 'balls'] as const) {
    (modal.querySelector(`#tab-${tab}`) as MockElement).click();
    out[tab] = text(modal.querySelector('#bag-content-container') ?? modal);
  }
  bag.hide();
  return out;
}

function expectEmptyBag(inventory: BagInventory): void {
  expect(inventory.money).toBe(3000);
  expect(inventory.badges).toEqual([]);
  for (const pocket of POCKETS) expect(Object.keys(inventory[pocket]!), pocket).toEqual([]);
}

describe('New game inventory', () => {
  it('both defaults are ₽3000 with every pocket empty', () => {
    const boot = SaveStateReconciler.createDefaultBootState().inventory;
    const fresh = SaveManager.createFreshSaveData('GOLD', 'BOY');
    expect(Object.keys(boot).sort()).toEqual([...POCKETS, 'badges', 'money'].sort());
    expectEmptyBag(boot);
    expectEmptyBag({ ...fresh.inventory, money: fresh.player.money!, badges: fresh.player.badges! });
  });

  it.each(['no save', 'after playing a loaded save', 'after importing a save'])(
    'NEW GAME from the title screen starts with an empty Bag: %s',
    async (start) => {
      resetDefaultContainers(doc);
      const inventory: BagInventory = SaveStateReconciler.createDefaultBootState().inventory;
      if (start === 'after playing a loaded save') {
        load(richSave(), inventory);
        inventory.items!.antidote = 9;
      }
      if (start === 'after importing a save') {
        const manager = new SaveManager();
        expect(await manager.importSaveJson(JSON.stringify(await signSaveData(richSave())))).toBe(true);
        load((await manager.loadGame())!, inventory);
        expect(inventory.balls['poke-ball']).toBe(7);
      }

      await playNewGame(inventory, start !== 'no save');

      expectEmptyBag(inventory);
      const tabs = readBag(inventory);
      // The one card left on ITEMS is the built-in Itemfinder (OPEN_ITEMS.md)
      expect(tabs.items.match(/KEY ITEM/g)).not.toBeNull();
      expect(tabs.items).toContain('ITEMFINDER');
      expect(tabs.items).not.toMatch(/POTION|BICYCLE|MYSTERY EGG/i);
      for (const tab of Object.values(tabs)) expect(tab).not.toMatch(/>x\d|TM\d\d|HM\d\d/);
    }
  );

  it('main.ts empties the Bag with that helper when the intro completes', () => {
    const main = readFileSync(resolve(__dirname, '../src/main.ts'), 'utf8');
    expect(main).toContain('Object.assign(inventory, SaveStateReconciler.createEmptyBag());');
  });

  it('an old save keeps everything it has', () => {
    const inventory: BagInventory = SaveStateReconciler.createDefaultBootState().inventory;
    load(richSave(), inventory);
    expect(inventory).toEqual(richBag());
    const tabs = readBag(inventory); // the same reading that must find nothing in a new game
    expect(tabs.balls).toMatch(/>x7/);
    expect(tabs.tms).toContain('TM54');
  });

  it('the in-battle Bag of a new game shows both tabs empty', () => {
    resetDefaultContainers(doc);
    const bag = SaveStateReconciler.createEmptyBag();
    const hud = new BattleHUD('battle-hud-container');
    const lead = PokemonFactory.create('cyndaquil', 5);
    hud.initBattle(lead, PokemonFactory.create('sentret', 3), {} as any, bag.balls, [lead], new Set(), bag.items, bag.berries);
    const container = doc.getElementById('battle-hud-container')!;
    const text = (el: MockElement): string => [el.innerText, ...el.children.map(text)].join(' ');
    for (const tab of ['BALLS', 'MEDICINE'] as const) {
      hud.showBagMenu(tab);
      expect(text(container), tab).toContain('No usable items in this category.');
      expect(container.querySelectorAll('.battle-bag-ball-btn')).toHaveLength(0);
    }
  });

  it("a new game gets 5 Poké Balls from Elm's aide after the Mystery Egg, and nothing else", () => {
    const inventory: BagInventory = SaveStateReconciler.createEmptyBag();
    const elm = getEarlyJohtoQuestInteractions().find((r) => r.npcIds?.includes('elm_npc'))!;
    const toasts: string[] = [];
    elm.handler({ id: 'elm_npc', speaker: 'ELM' } as any, {} as any, {
      inventory,
      storyFlags: new Set(['starter_chosen', 'HAS_MYSTERY_EGG']),
      playerName: 'GOLD',
      playerParty: [],
      missionManager: { reconcileStarterState: vi.fn(), checkStoryFlags: vi.fn() },
      openDialogue: (_pages: string[], _who: string, done?: () => void) => done?.(),
      saveCurrentGame: vi.fn(),
      showToast: (m: string) => toasts.push(m),
    } as any);

    expect(toasts).toEqual(['🎒 Received 5 POKé BALLS!']);
    expect(inventory.balls).toEqual({ 'poke-ball': 5 });
    for (const pocket of ['items', 'berries', 'tms', 'keyItems'] as const) {
      expect(Object.keys(inventory[pocket]!), pocket).toEqual([]);
    }
    expect(readBag(inventory).balls).toContain('x5');
  });
});
