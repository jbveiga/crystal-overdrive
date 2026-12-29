import { describe, it, expect, beforeEach } from 'vitest';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { KurtCraftingModalUI } from '../../src/ui/KurtCraftingModalUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import { MockElement, installMockDomGlobals, createMockContainer } from '../helpers/MockDomEnv';

/**
 * Dataset-wide keyboard check for the HTML modals: role + accessible name, focus moves
 * inside on open, Escape closes, focus returns to the element that opened it.
 * Opened through each modal's real open function; Escape goes through the real
 * window keydown listeners the modal registered.
 */

const inventory = (): BagInventory => ({
  money: 5000,
  badges: ['zephyr_badge'],
  balls: { 'poke-ball': 5 },
  items: { potion: 3 },
  keyItems: ['town_map'],
  tms: ['tm31'],
  berries: { red_apricorn: 3 },
});

interface Case {
  label: string;
  containerId: string;
  dialogId: string;
  open: () => { isOpen: () => boolean };
}

const party = () => [PokemonFactory.create('cyndaquil', 5), PokemonFactory.create('pidgey', 4)];

const CASES: Case[] = [
  { label: 'Party', containerId: 'modal-container', dialogId: 'party-management-modal',
    open: () => { const ui = new PartyManagementUI('modal-container', party()); ui.open(); return ui; } },
  { label: 'Bag', containerId: 'modal-container', dialogId: 'bag-modal',
    open: () => { const ui = new BagAndMartUI('modal-container', inventory(), party()); ui.open('ITEMS'); return ui; } },
  ...['cherrygrove_mart', 'goldenrod_dept_store_3f', 'goldenrod_dept_store_6f', 'celadon_dept_store_5f'].map((martId): Case => ({
    label: `Mart ${martId}`, containerId: 'modal-container', dialogId: 'bag-modal',
    open: () => { const ui = new BagAndMartUI('modal-container', inventory(), party()); ui.openMart(martId); return ui; },
  })),
  { label: 'PC box', containerId: 'modal-container', dialogId: 'box-management-card',
    open: () => { const ui = new BoxManagementUI('modal-container'); ui.open(party(), new BoxManager()); return ui; } },
  { label: 'Mission log', containerId: 'modal-container', dialogId: 'mission-log-card',
    open: () => { const ui = new MissionLogUI('modal-container', new MissionManager()); ui.open('ALL'); return ui; } },
  { label: 'Pokégear map', containerId: 'modal-container', dialogId: 'town-map-card',
    open: () => { const ui = new TownMapUI({ containerId: 'modal-container' }); ui.open('new_bark_town', ['new_bark_town']); return ui; } },
  { label: 'Day-Care', containerId: 'overworld-hud-container', dialogId: 'daycare-modal-container',
    open: () => {
      let open = true;
      const ui = new DayCareModalUI(new DayCareManager(), 'overworld-hud-container');
      ui.open({
        onClose: () => { open = false; },
        onDeposit: () => false, onWithdraw: () => null, onCollectEgg: () => null,
        getPlayerMoney: () => 500, getPlayerParty: () => party(),
      });
      return { isOpen: () => open && ui.isOpen() };
    } },
  { label: 'Kurt forge', containerId: 'overworld-hud-container', dialogId: 'kurt-crafting-container',
    open: () => {
      let open = true;
      new KurtCraftingModalUI('overworld-hud-container', {
        getApricornCount: () => 1, onSubmitOrder: () => {}, onClose: () => { open = false; },
      });
      return { isOpen: () => open };
    } },
];

describe('HTML modals: dialog name, focus in, Escape closes, focus returns', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'] & { activeElement?: MockElement | null };
  let keyListeners: Function[];

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc as typeof doc;
    keyListeners = env.keyListeners;
    doc.activeElement = doc.body;
    (MockElement.prototype as unknown as { focus: () => void }).focus = function (this: MockElement) {
      doc.activeElement = this;
    };
    const create = doc.createElement.bind(doc);
    doc.createElement = ((tag: string) => {
      const el = create(tag) as MockElement & { dataset: Record<string, string> };
      el.dataset = {};
      return el;
    }) as typeof doc.createElement;
    (globalThis.window as { innerWidth?: number }).innerWidth = 1280;
    createMockContainer('modal-container', doc);
    createMockContainer('overworld-hud-container', doc);
  });

  it.each(CASES)('$label', (c) => {
    const container = doc.getElementById(c.containerId)!;
    const opener = doc.createElement('button') as MockElement;
    opener.id = 'opener';
    doc.body.appendChild(opener);
    (opener as unknown as { focus: () => void }).focus();
    expect(doc.activeElement).toBe(opener);

    const ui = c.open();
    expect(ui.isOpen()).toBe(true);

    const dialog = container.querySelector(`#${c.dialogId}`)!;
    expect(dialog, 'dialog root rendered').not.toBeNull();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const labelledBy = dialog.getAttribute('aria-labelledby') ?? '';
    const named = labelledBy
      ? container.querySelector(`#${labelledBy}`)?.textContent?.trim()
      : dialog.getAttribute('aria-label');
    expect(named, 'accessible name').toBeTruthy();

    const inside = (el: MockElement | null | undefined): boolean => {
      for (let cur = el ?? null; cur; cur = cur.parent) if (cur === dialog) return true;
      return false;
    };
    expect(inside(doc.activeElement), 'focus moved inside the dialog').toBe(true);

    const evt = { key: 'Escape', code: 'Escape', preventDefault() {}, stopPropagation() {}, target: doc.body };
    for (const fn of [...keyListeners]) fn(evt);

    expect(ui.isOpen(), 'Escape closes').toBe(false);
    expect(doc.activeElement, 'focus returns to opener').toBe(opener);
  });
});
