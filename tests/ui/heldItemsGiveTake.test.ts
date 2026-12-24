import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
const origCreateElement = mockDoc.createElement.bind(mockDoc);
mockDoc.createElement = ((tag: string) => {
  const el = origCreateElement(tag) as MockElement & { dataset: Record<string, string> };
  if (!el.dataset) el.dataset = {};
  return el;
}) as typeof mockDoc.createElement;
const keyListeners: Array<(e: unknown) => void> = [];
(globalThis as any).document = mockDoc;
(globalThis as any).window = {
  addEventListener: (type: string, fn: (e: unknown) => void) => {
    if (type === 'keydown') keyListeners.push(fn);
  },
  removeEventListener: (_type: string, fn: (e: unknown) => void) => {
    const i = keyListeners.indexOf(fn);
    if (i >= 0) keyListeners.splice(i, 1);
  },
};

function dispatchKeyDown(key: string) {
  const event = { key, code: key, preventDefault: vi.fn() };
  for (const fn of [...keyListeners]) fn(event);
  return event;
}

import {
  BagAndMartUI,
  EVOLUTION_STONE_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
  formatBagItemName,
  type BagInventory,
} from '../../src/ui/BagAndMartUI';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import type { PokemonInstance } from '../../src/types/game';
import {
  giveHeldItem,
  isItemHoldable,
  isMailItemId,
  takeHeldItem,
} from '../../src/core/heldItems';

function makePokemon(
  nickname: string,
  speciesId: string,
  overrides: Partial<PokemonInstance> = {}
): PokemonInstance {
  return {
    id: `pkmn-${nickname.toLowerCase()}`,
    uid: `pkmn-${nickname.toLowerCase()}`,
    speciesId,
    nickname,
    level: 25,
    currentHp: 60,
    status: 'NONE',
    types: ['Normal'],
    isTrapped: false,
    catchRate: 45,
    baseStats: { hp: 60, attack: 50, defense: 50, spAttack: 50, spDefense: 50, speed: 50 },
    stats: { hp: 60, attack: 50, defense: 50, spAttack: 50, spDefense: 50, speed: 50 },
    ivs: { hp: 15, attack: 15, defense: 15, spAttack: 15, spDefense: 15, speed: 15 },
    evs: { hp: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 },
    moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    exp: 15625,
    nextLevelExp: 17576,
    nature: 'Hardy',
    friendship: 70,
    ...overrides,
  } as PokemonInstance;
}

function makeInventory(overrides: Partial<BagInventory> = {}): BagInventory {
  return {
    balls: {},
    items: {},
    berries: {},
    tms: ['TM01', 'HM01'],
    money: 3000,
    badges: [],
    keyItems: ['itemfinder', 'old-rod', 'silver-wing'],
    ...overrides,
  };
}

function queryGiveBtn(root: MockElement, itemId: string): MockElement | null {
  return (
    root
      .querySelectorAll('.give-item-btn')
      .find((el) => el.getAttribute('data-give-item-id') === itemId) ?? null
  );
}

describe('Held Items GIVE / TAKE (Party Menu & Bag, Original Crystal Rules)', () => {
  beforeEach(() => {
    keyListeners.length = 0;
    resetDefaultContainers(mockDoc);
  });

  it('src/core/heldItems.ts stays pure (no PixiJS or DOM imports)', () => {
    const src = readFileSync(resolve('src/core/heldItems.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]pixi\.js['"]|@pixi\/|\bdocument\b|\bwindow\b/);
  });

  describe('Party Menu GIVE & TAKE flow', () => {
    const holdableTable: Array<{ id: string; pocket: 'items' | 'berries' | 'balls' }> = [
      { id: 'leftovers', pocket: 'items' },
      { id: 'amulet-coin', pocket: 'items' },
      { id: 'exp-share', pocket: 'items' },
      { id: 'charcoal', pocket: 'items' },
      { id: 'everstone', pocket: 'items' },
      { id: 'flower-mail', pocket: 'items' },
      { id: 'berry', pocket: 'berries' },
      { id: 'gold-berry', pocket: 'berries' },
      { id: 'poke-ball', pocket: 'balls' },
    ];

    it.each(holdableTable)('gives and takes $id ($pocket) through the party menu DOM', ({ id, pocket }) => {
      const pkmn = makePokemon('TYPHLOSION', 'typhlosion');
      const inv = makeInventory({ [pocket]: { [id]: 2 } });
      const onChanged = vi.fn();
      const ui = new PartyManagementUI('modal-container', [pkmn], onChanged, inv);
      ui.open();

      // Open action row for slot 0
      (mockDoc.querySelector('.party-slot-card') as MockElement).click();
      const giveActionBtn = mockDoc.querySelector('.party-action-give-btn') as MockElement;
      expect(giveActionBtn).not.toBeNull();
      giveActionBtn.click();

      // Pick the item from the picker list
      const confirmBtn = mockDoc
        .querySelectorAll('.party-give-confirm-btn')
        .find((el) => el.getAttribute('data-item-id') === id);
      expect(confirmBtn).toBeDefined();
      confirmBtn!.click();

      expect(pkmn.heldItem).toBe(id);
      expect(inv[pocket]![id]).toBe(1);
      expect(onChanged).toHaveBeenCalledTimes(1);
      expect((mockDoc.querySelector('#party-prompt-banner') as MockElement).innerText).toBe(
        `Made TYPHLOSION hold ${formatBagItemName(id)}.`
      );
      expect(mockDoc.querySelector('.party-held-item-badge')?.innerText).toBe(
        `HOLDING: ${formatBagItemName(id).toUpperCase()}`
      );

      // Summary view displays held item
      (mockDoc.querySelector('.party-slot-card') as MockElement).click();
      (mockDoc.querySelector('.party-action-summary-btn') as MockElement).click();
      expect(mockDoc.querySelector('.summary-held-item')?.innerText).toBe(
        formatBagItemName(id).toUpperCase()
      );
      (mockDoc.querySelector('#summary-back-btn') as MockElement).click();

      // Take it back (action row is already open for the selected slot)
      (mockDoc.querySelector('.party-action-take-btn') as MockElement).click();

      expect(pkmn.heldItem).toBeUndefined();
      expect(inv[pocket]![id]).toBe(2);
      expect(onChanged).toHaveBeenCalledTimes(2);
      expect((mockDoc.querySelector('#party-prompt-banner') as MockElement).innerText).toBe(
        `Took ${formatBagItemName(id)} from TYPHLOSION.`
      );
    });

    it('excludes key items and reusable TMs/HMs from the party GIVE picker', () => {
      const pkmn = makePokemon('PIDGEY', 'pidgey');
      const inv = makeInventory({
        items: { leftovers: 1, 'coin-case': 1, 'ss-ticket': 1, 'basement-key': 1, 'TM01': 1 },
      });
      const ui = new PartyManagementUI('modal-container', [pkmn], undefined, inv);
      ui.open();
      (mockDoc.querySelector('.party-slot-card') as MockElement).click();
      (mockDoc.querySelector('.party-action-give-btn') as MockElement).click();

      const offeredIds = mockDoc
        .querySelectorAll('.party-give-confirm-btn')
        .map((el) => el.getAttribute('data-item-id'));
      expect(offeredIds).toEqual(['leftovers']);
      expect(isItemHoldable('TM01')).toBe(false);
      expect(isItemHoldable('HM01')).toBe(false);
      expect(isItemHoldable('itemfinder', 'items', inv.keyItems)).toBe(false);
      expect(isItemHoldable('exp-share', 'items', inv.keyItems)).toBe(true);
    });

    it('prompts before swapping held items and swaps cleanly on YES / aborts on NO', () => {
      const pkmn = makePokemon('SNORLAX', 'snorlax', { heldItem: 'leftovers' });
      const inv = makeInventory({ items: { 'amulet-coin': 1 } });
      const onChanged = vi.fn();
      const ui = new PartyManagementUI('modal-container', [pkmn], onChanged, inv);
      ui.open();

      // Cancel swap
      (mockDoc.querySelector('.party-slot-card') as MockElement).click();
      (mockDoc.querySelector('.party-action-give-btn') as MockElement).click();
      mockDoc.querySelector('.party-give-confirm-btn')!.click();
      expect((mockDoc.querySelector('#party-prompt-banner') as MockElement).innerText).toBe(
        'SNORLAX is already holding Leftovers. Switch items?'
      );
      mockDoc.querySelector('.party-item-swap-no-btn')!.click();
      expect(pkmn.heldItem).toBe('leftovers');
      expect(inv.items!['amulet-coin']).toBe(1);
      expect(onChanged).not.toHaveBeenCalled();

      // Confirm swap (action row is already open after cancelling the picker)
      (mockDoc.querySelector('.party-action-give-btn') as MockElement).click();
      mockDoc.querySelector('.party-give-confirm-btn')!.click();
      mockDoc.querySelector('.party-item-swap-yes-btn')!.click();
      expect(pkmn.heldItem).toBe('amulet-coin');
      expect(inv.items!['amulet-coin']).toBe(0);
      expect(inv.items!['leftovers']).toBe(1);
      expect(onChanged).toHaveBeenCalledTimes(1);
      expect((mockDoc.querySelector('#party-prompt-banner') as MockElement).innerText).toBe(
        "Took SNORLAX's Leftovers and made it hold Amulet Coin."
      );
    });

    it('blocks replacing Mail with another item ("Please remove the MAIL first.")', () => {
      const pkmn = makePokemon('KENYA', 'spearow', { heldItem: 'flower-mail' });
      const inv = makeInventory({ items: { leftovers: 1 } });
      const ui = new PartyManagementUI('modal-container', [pkmn], undefined, inv);
      ui.open();

      (mockDoc.querySelector('.party-slot-card') as MockElement).click();
      (mockDoc.querySelector('.party-action-give-btn') as MockElement).click();
      mockDoc.querySelector('.party-give-confirm-btn')!.click();

      expect(isMailItemId('flower-mail')).toBe(true);
      expect(pkmn.heldItem).toBe('flower-mail');
      expect(inv.items!.leftovers).toBe(1);
      expect((mockDoc.querySelector('#party-prompt-banner') as MockElement).innerText).toBe(
        'Please remove the MAIL first.'
      );
    });

    it('reports when TAKE is clicked on a Pokémon holding nothing, and hides GIVE/TAKE on Eggs', () => {
      const mon = makePokemon('EEVEE', 'eevee');
      const egg = makePokemon('EGG', 'togepi', { isEgg: true });
      const inv = makeInventory({ items: { leftovers: 1 } });
      const ui = new PartyManagementUI('modal-container', [mon, egg], undefined, inv);
      ui.open();

      const cards = mockDoc.querySelectorAll('.party-slot-card');
      cards[0].click();
      (mockDoc.querySelector('.party-action-take-btn') as MockElement).click();
      expect((mockDoc.querySelector('#party-prompt-banner') as MockElement).innerText).toBe(
        "EEVEE isn't holding anything."
      );

      // Egg slot has no GIVE or TAKE buttons
      const updatedCards = mockDoc.querySelectorAll('.party-slot-card');
      updatedCards[1].click();
      expect(mockDoc.querySelector('.party-action-give-btn')).toBeNull();
      expect(mockDoc.querySelector('.party-action-take-btn')).toBeNull();
    });

    it('handles Escape keyboard navigation: backs out of GIVE picker before closing modal', () => {
      const pkmn = makePokemon('TOTODILE', 'totodile');
      const inv = makeInventory({ items: { leftovers: 1 } });
      const ui = new PartyManagementUI('modal-container', [pkmn], undefined, inv);
      ui.open();

      (mockDoc.querySelector('.party-slot-card') as MockElement).click();
      (mockDoc.querySelector('.party-action-give-btn') as MockElement).click();
      expect(mockDoc.querySelector('.party-item-picker')).not.toBeNull();

      // First Escape returns to party list
      dispatchKeyDown('Escape');
      expect(ui.isOpen()).toBe(true);
      expect(mockDoc.querySelector('.party-item-picker')).toBeNull();
      expect(mockDoc.querySelectorAll('.party-slot-card').length).toBe(1);

      // Second Escape closes modal
      dispatchKeyDown('Escape');
      expect(ui.isOpen()).toBe(false);
    });
  });

  describe('Bag GIVE flow across every real item catalog and pocket', () => {
    it('gives every medicine, repel, and evolution stone from the Bag Items tab', () => {
      const items: Record<string, number> = {};
      for (const m of MART_MEDICINE_CATALOG) items[m.id] = 1;
      for (const r of MART_REPEL_CATALOG) items[r.id] = 1;
      for (const s of EVOLUTION_STONE_CATALOG) items[s.id] = 1;

      const allIds = [
        ...MART_MEDICINE_CATALOG.map((m) => m.id),
        ...MART_REPEL_CATALOG.map((r) => r.id),
        ...EVOLUTION_STONE_CATALOG.map((s) => s.id),
      ];

      for (const id of allIds) {
        resetDefaultContainers(mockDoc);
        const pkmn = makePokemon('MEW', 'mew');
        const inv = makeInventory({ items: { [id]: 1 } });
        const onChanged = vi.fn();
        const bag = new BagAndMartUI('modal-container', inv, [pkmn], onChanged);
        bag.open('ITEMS');

        const btn = queryGiveBtn(mockDoc.body, id);
        expect(btn, `Expected GIVE button for ${id}`).not.toBeNull();
        btn!.click();

        expect(pkmn.heldItem).toBe(id);
        expect(inv.items![id]).toBe(0);
        expect(onChanged).toHaveBeenCalledTimes(1);
      }
    });

    it('gives every Poké Ball in MART_POKEBALL_CATALOG from the Bag Balls tab', () => {
      for (const ball of MART_POKEBALL_CATALOG) {
        resetDefaultContainers(mockDoc);
        const pkmn = makePokemon('UMBREON', 'umbreon');
        const inv = makeInventory({ balls: { [ball.id]: 3 } });
        const onChanged = vi.fn();
        const bag = new BagAndMartUI('modal-container', inv, [pkmn], onChanged);
        bag.open('BALLS');

        const btn = queryGiveBtn(mockDoc.body, ball.id);
        expect(btn, `Expected GIVE button for ball ${ball.id}`).not.toBeNull();
        btn!.click();

        expect(pkmn.heldItem).toBe(ball.id);
        expect(inv.balls[ball.id]).toBe(2);
        expect(onChanged).toHaveBeenCalledTimes(1);
      }
    });

    it('gives Leftovers, Amulet Coin, berries, and hides GIVE on key items in Bag Items tab', () => {
      const pkmn = makePokemon('SUICUNE', 'suicune');
      const inv = makeInventory({
        items: { leftovers: 1, 'amulet-coin': 1 },
        berries: { 'gold-berry': 2 },
        keyItems: ['itemfinder', 'old-rod', 'silver-wing'],
      });
      const bag = new BagAndMartUI('modal-container', inv, [pkmn], undefined, () => {});
      bag.open('ITEMS');

      expect(queryGiveBtn(mockDoc.body, 'itemfinder')).toBeNull();
      expect(queryGiveBtn(mockDoc.body, 'old-rod')).toBeNull();
      expect(queryGiveBtn(mockDoc.body, 'silver-wing')).toBeNull();

      // Give Leftovers
      queryGiveBtn(mockDoc.body, 'leftovers')!.click();
      expect(pkmn.heldItem).toBe('leftovers');
      expect(inv.items!.leftovers).toBe(0);

      // Try giving Amulet Coin -> swap confirmation prompt
      queryGiveBtn(mockDoc.body, 'amulet-coin')!.click();
      expect(mockDoc.querySelector('.bag-swap-confirm-text')?.textContent).toBe(
        'SUICUNE is already holding Leftovers. Switch items?'
      );
      mockDoc.querySelector('.bag-swap-yes-btn')!.click();
      expect(pkmn.heldItem).toBe('amulet-coin');
      expect(inv.items!['amulet-coin']).toBe(0);
      expect(inv.items!.leftovers).toBe(1);

      // Give Gold Berry via swap confirmation
      queryGiveBtn(mockDoc.body, 'gold-berry')!.click();
      mockDoc.querySelector('.bag-swap-yes-btn')!.click();
      expect(pkmn.heldItem).toBe('gold-berry');
      expect(inv.berries!['gold-berry']).toBe(1);
      expect(inv.items!['amulet-coin']).toBe(1);
    });

    it('rejects giving to an Egg or empty party in the Bag', () => {
      const egg = makePokemon('EGG', 'togepi', { isEgg: true });
      const inv = makeInventory({ items: { leftovers: 1 } });
      const bagEgg = new BagAndMartUI('modal-container', inv, [egg]);
      bagEgg.open('ITEMS');
      queryGiveBtn(mockDoc.body, 'leftovers')!.click();
      expect(egg.heldItem).toBeUndefined();
      expect(inv.items!.leftovers).toBe(1);
      expect((mockDoc.querySelector('#bag-feedback-banner') as MockElement).innerText).toBe(
        "An EGG can't hold an item."
      );

      resetDefaultContainers(mockDoc);
      const bagEmpty = new BagAndMartUI('modal-container', inv, []);
      bagEmpty.open('ITEMS');
      queryGiveBtn(mockDoc.body, 'leftovers')!.click();
      expect(inv.items!.leftovers).toBe(1);
      expect((mockDoc.querySelector('#bag-feedback-banner') as MockElement).innerText).toBe(
        "You don't have a POKéMON!"
      );
    });

    it('core pure helpers handle edge cases cleanly', () => {
      const egg = makePokemon('EGG', 'togepi', { isEgg: true });
      const inv = makeInventory({ items: { leftovers: 1 } });
      expect(giveHeldItem(egg, 'leftovers', 'items', inv).status).toBe('error');
      expect(takeHeldItem(egg, inv).status).toBe('error');
    });
  });
});
