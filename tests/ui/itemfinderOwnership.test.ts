/**
 * Itemfinder ownership & Ecruteak gift verification.
 * Reads `scripts/pokecrystal_raw/maps__EcruteakItemfinderHouse.asm` and drives the
 * real Bag UI (rendered DOM + click), the real `item_man` interaction handler,
 * and `OverworldItemfinderAndNpcStepper`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const doc = new MockDocument();
(globalThis as any).document = doc;
(globalThis as any).window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  innerWidth: 1024,
  innerHeight: 768,
};

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { ItemfinderRadar } from '../../src/world/ItemfinderRadar';
import { OverworldItemfinderAndNpcStepper } from '../../src/world/OverworldItemfinderAndNpcStepper';
import { getJohtoTownServiceInteractions } from '../../src/world/interactions/JohtoTownServiceInteractions';

function emptyBag(): BagInventory {
  return { balls: {}, items: {}, berries: {}, tms: [], keyItems: [], money: 3000, badges: [] };
}

function openBag(inventory: BagInventory, storyFlags: Set<string>, onScan: () => void): BagAndMartUI {
  resetDefaultContainers(doc);
  const bag = new BagAndMartUI('modal-container', inventory, [], () => {}, onScan);
  bag.fieldHooks.hasItemfinder = () => ItemfinderRadar.hasItemfinder(inventory, storyFlags);
  bag.open('ITEMS');
  return bag;
}

function findItemfinderButtons(): MockElement[] {
  return doc.getElementById('modal-container')!.querySelectorAll('.use-itemfinder-btn');
}

function findKeyItemCardsForItemfinder(): MockElement[] {
  return doc
    .getElementById('modal-container')!
    .querySelectorAll('[data-key-item]')
    .filter((el) => el.getAttribute('data-key-item') === 'itemfinder');
}

function makeRadarCtx(inventory: BagInventory, storyFlags: Set<string>) {
  const itemfinderHUD = {
    isActive: vi.fn(() => false),
    toggle: vi.fn(() => true),
    show: vi.fn(),
    update: vi.fn(),
    getLastPing: vi.fn(() => ({ hasItemInRange: false })),
  };
  const overworldHUD = {
    isDialogueOpen: vi.fn(() => false),
    updateRadarDisplay: vi.fn(),
    openDialogue: vi.fn(),
  };
  return {
    ctx: {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      overworldHUD,
      itemfinderHUD,
      mapManager: { getCurrentMap: () => ({ id: 'ecruteak_city' }) } as any,
      overworldItemManager: {
        getHiddenItemsForMap: () => [],
        scanItemfinder: () => null,
      },
      storyFlags,
      player: { x: 5, y: 5, direction: 'DOWN' } as any,
      inventory,
    },
    itemfinderHUD,
    overworldHUD,
  };
}

function runItemMan(
  inventory: BagInventory,
  storyFlags: Set<string>,
  choice: 'YES' | 'NO'
) {
  const reg = getJohtoTownServiceInteractions().find((r) => r.npcIds?.includes('item_man'))!;
  expect(reg).toBeDefined();
  const dialogues: string[][] = [];
  const toasts: string[] = [];
  const saveCurrentGame = vi.fn();
  reg.handler({ id: 'item_man', speaker: '🔍 ITEM COLLECTOR' } as any, {} as any, {
    inventory,
    storyFlags,
    playerName: 'GOLD',
    audioManager: { playSfx: vi.fn() },
    openDialogue: (pages: string[], _who: string, done?: () => void) => {
      dialogues.push(pages);
      done?.();
    },
    openChoiceDialogue: (pages: string[], _who: string, cb: (c: 'YES' | 'NO') => void) => {
      dialogues.push(pages);
      cb(choice);
    },
    saveCurrentGame,
    showToast: (m: string) => toasts.push(m),
  } as any);
  return { dialogues, toasts, saveCurrentGame };
}

describe('Itemfinder ownership and Ecruteak gift', () => {
  beforeEach(() => {
    resetDefaultContainers(doc);
  });

  it('matches the original EcruteakItemfinderHouse script flag and item', () => {
    const asm = readFileSync(
      resolve(__dirname, '../../scripts/pokecrystal_raw/maps__EcruteakItemfinderHouse.asm'),
      'utf8'
    );
    expect(asm).toContain('checkevent EVENT_GOT_ITEMFINDER');
    expect(asm).toContain('verbosegiveitem ITEMFINDER');
    expect(asm).toContain('setevent EVENT_GOT_ITEMFINDER');
    expect(ItemfinderRadar.EVENT_FLAG).toBe('EVENT_GOT_ITEMFINDER');
  });

  it('new game has no Itemfinder card in the Bag and blocks radar/scan', () => {
    const inventory = emptyBag();
    const storyFlags = new Set<string>();
    const onScan = vi.fn();
    openBag(inventory, storyFlags, onScan);

    expect(findItemfinderButtons()).toHaveLength(0);
    expect(findKeyItemCardsForItemfinder()).toHaveLength(0);

    const { ctx, itemfinderHUD, overworldHUD } = makeRadarCtx(inventory, storyFlags);
    expect(OverworldItemfinderAndNpcStepper.toggleLiveItemfinderRadar(ctx)).toBe(false);
    expect(itemfinderHUD.toggle).not.toHaveBeenCalled();

    OverworldItemfinderAndNpcStepper.triggerItemfinderScan(ctx);
    expect(itemfinderHUD.show).not.toHaveBeenCalled();
    expect(overworldHUD.openDialogue).not.toHaveBeenCalled();
  });

  it('saying NO to the Ecruteak collector does not grant the Itemfinder', () => {
    const inventory = emptyBag();
    const storyFlags = new Set<string>();
    const { dialogues, saveCurrentGame } = runItemMan(inventory, storyFlags, 'NO');

    expect(storyFlags.has('EVENT_GOT_ITEMFINDER')).toBe(false);
    expect(inventory.keyItems).toEqual([]);
    expect(saveCurrentGame).not.toHaveBeenCalled();
    expect(dialogues.flat().join(' ')).toContain('To each his own');

    openBag(inventory, storyFlags, vi.fn());
    expect(findItemfinderButtons()).toHaveLength(0);
  });

  it('Ecruteak gift grants the Itemfinder once; clicking it in Bag hides Bag and runs scan', () => {
    const inventory = emptyBag();
    const storyFlags = new Set<string>();
    const first = runItemMan(inventory, storyFlags, 'YES');

    expect(storyFlags.has('EVENT_GOT_ITEMFINDER')).toBe(true);
    expect(inventory.keyItems).toEqual(['itemfinder']);
    expect(first.saveCurrentGame).toHaveBeenCalledTimes(1);
    expect(first.dialogues.flat().join(' ')).toContain('received ITEMFINDER');

    // Second conversation only explains it and does not duplicate the key item
    const second = runItemMan(inventory, storyFlags, 'YES');
    expect(inventory.keyItems).toEqual(['itemfinder']);
    expect(second.saveCurrentGame).not.toHaveBeenCalled();
    expect(second.dialogues.flat().join(' ')).toContain('BURNED TOWER');

    const onScan = vi.fn();
    const bag = openBag(inventory, storyFlags, onScan);
    const buttons = findItemfinderButtons();
    expect(buttons).toHaveLength(1);
    expect(findKeyItemCardsForItemfinder()).toHaveLength(0);

    buttons[0].click();
    expect(bag.isOpen()).toBe(false);
    expect(onScan).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: 'new game (neither)', keyItems: [] as string[], flags: [] as string[], expected: 0 },
    { label: 'old save with only EVENT_GOT_ITEMFINDER flag', keyItems: [], flags: ['EVENT_GOT_ITEMFINDER'], expected: 1 },
    { label: 'old save with only lowercase key item', keyItems: ['itemfinder'], flags: [], expected: 1 },
    { label: 'old save with only uppercase key item', keyItems: ['ITEMFINDER'], flags: [], expected: 1 },
    { label: 'both flag and key item', keyItems: ['itemfinder'], flags: ['EVENT_GOT_ITEMFINDER'], expected: 1 },
    { label: 'duplicate key items plus flag', keyItems: ['itemfinder', 'ITEMFINDER'], flags: ['EVENT_GOT_ITEMFINDER'], expected: 1 },
  ])('save variant: $label -> $expected card(s)', ({ keyItems, flags, expected }) => {
    const inventory = { ...emptyBag(), keyItems: [...keyItems] };
    const storyFlags = new Set(flags);
    const onScan = vi.fn();
    openBag(inventory, storyFlags, onScan);

    const buttons = findItemfinderButtons();
    expect(buttons).toHaveLength(expected);
    expect(findKeyItemCardsForItemfinder()).toHaveLength(0);

    const { ctx, itemfinderHUD } = makeRadarCtx(inventory, storyFlags);
    expect(OverworldItemfinderAndNpcStepper.toggleLiveItemfinderRadar(ctx)).toBe(expected === 1);
    expect(itemfinderHUD.toggle).toHaveBeenCalledTimes(expected);

    if (expected === 1) {
      buttons[0].click();
      expect(onScan).toHaveBeenCalledTimes(1);
    }
  });
});
