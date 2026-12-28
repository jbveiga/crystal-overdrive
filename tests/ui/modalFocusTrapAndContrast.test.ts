import { describe, it, expect, beforeEach } from 'vitest';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { StorageManager } from '../../src/world/StorageManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { createBattleHUDTemplateHtml } from '../../src/ui/styles/battleHudStyles';
import { TYPE_COLORS, STATUS_COLORS } from '../../src/ui/styles/partyStylesAndSummary';
import { TYPE_COLORS as BOX_TYPE_COLORS } from '../../src/ui/box/BoxStylesAndReleaseModal';
import { MockDocument, MockElement, installMockDomGlobals } from '../helpers/MockDomEnv';

interface FocusableMockElement extends MockElement {
  isConnected: boolean;
  disabled: boolean;
  dataset: Record<string, string>;
  focus: () => void;
  contains: (node: unknown) => boolean;
  dispatchKey: (key: string, opts?: { shiftKey?: boolean; code?: string }) => { defaultPrevented: boolean };
}

function parseHexColor(input: string): [number, number, number] | null {
  const s = input.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255];
  if (s === 'black') return [0, 0, 0];
  const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(fg: string, bg: string): number {
  const f = parseHexColor(fg);
  const b = parseHexColor(bg);
  if (!f || !b) throw new Error(`Invalid color pair: ${fg} on ${bg}`);
  const l1 = relativeLuminance(f);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function isElementFocusable(el: MockElement): boolean {
  if ((el as any).disabled || el.getAttribute('disabled') !== null) return false;
  const tag = el.tagName.toUpperCase();
  const tabIndex = el.getAttribute('tabindex');
  if (tabIndex !== null) {
    const n = Number.parseInt(tabIndex, 10);
    if (!Number.isNaN(n)) return n >= 0;
  }
  return tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

function collectVisibleFocusables(root: MockElement): MockElement[] {
  const out: MockElement[] = [];
  const walk = (node: MockElement) => {
    for (const child of node.children) {
      if (child.style?.display === 'none' || child.style?.visibility === 'hidden') continue;
      if (isElementFocusable(child)) out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

function collectAllDescendants(root: MockElement): MockElement[] {
  const out: MockElement[] = [];
  const walk = (node: MockElement) => {
    for (const child of node.children) {
      out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

function installFocusAwareDom() {
  const globals = installMockDomGlobals();
  const doc = globals.doc as MockDocument & { activeElement: MockElement | null };
  doc.activeElement = null;

  const enhance = (el: MockElement): FocusableMockElement => {
    const fe = el as FocusableMockElement;
    if ((fe as any).__focusEnhanced) return fe;
    (fe as any).__focusEnhanced = true;
    fe.disabled = false;
    fe.dataset = fe.dataset || {};
    Object.defineProperty(fe, 'isConnected', {
      configurable: true,
      get() {
        let cur: MockElement | null = fe;
        while (cur) {
          if (cur === doc.body || cur === doc.head) return true;
          cur = cur.parent;
        }
        return false;
      },
    });
    fe.focus = () => {
      doc.activeElement = fe;
    };
    fe.contains = (node: unknown) => {
      let cur = node as MockElement | null;
      while (cur) {
        if (cur === fe) return true;
        cur = cur.parent;
      }
      return false;
    };
    const origAppend = fe.appendChild.bind(fe);
    fe.appendChild = (child: MockElement) => {
      enhance(child);
      return origAppend(child);
    };
    const origQueryAll = fe.querySelectorAll.bind(fe);
    fe.querySelectorAll = (sel: string) => origQueryAll(sel).map(enhance);
    const origQuery = fe.querySelector.bind(fe);
    fe.querySelector = (sel: string) => {
      const res = origQuery(sel);
      return res ? enhance(res) : null;
    };
    const origSetInnerHTML = Object.getOwnPropertyDescriptor(MockElement.prototype, 'innerHTML')?.set;
    const origGetInnerHTML = Object.getOwnPropertyDescriptor(MockElement.prototype, 'innerHTML')?.get;
    Object.defineProperty(fe, 'innerHTML', {
      configurable: true,
      get() {
        return origGetInnerHTML!.call(fe);
      },
      set(val: string) {
        origSetInnerHTML!.call(fe, val);
        const enhanceTree = (n: MockElement) => {
          for (const c of n.children) {
            enhance(c);
            enhanceTree(c);
          }
        };
        enhanceTree(fe);
      },
    });
    fe.dispatchKey = (key: string, opts: { shiftKey?: boolean; code?: string } = {}) => {
      const event = {
        key,
        code: opts.code ?? key,
        shiftKey: Boolean(opts.shiftKey),
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {},
      };
      for (const fn of [...(fe.listeners['keydown'] || [])]) {
        fn(event);
      }
      for (const fn of [...globals.keyListeners]) {
        fn(event);
      }
      return event;
    };
    return fe;
  };

  enhance(doc.body);
  enhance(doc.head);

  const origCreateElement = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => enhance(origCreateElement(tag));

  const modalContainer = enhance(doc.createElement('div'));
  modalContainer.id = 'modal-container';
  doc.body.appendChild(modalContainer);

  const openerBtn = enhance(doc.createElement('button'));
  openerBtn.id = 'outside-opener-btn';
  openerBtn.textContent = 'MENU';
  doc.body.appendChild(openerBtn);

  const outsideOtherBtn = enhance(doc.createElement('button'));
  outsideOtherBtn.id = 'outside-radar-btn';
  outsideOtherBtn.textContent = 'RADAR';
  doc.body.appendChild(outsideOtherBtn);

  const pressTab = (shiftKey = false) => {
    const event = {
      key: 'Tab',
      code: 'Tab',
      shiftKey,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
    };
    for (const fn of [...globals.keyListeners]) {
      fn(event);
    }
    if (!event.defaultPrevented && doc.activeElement) {
      const allPage = collectVisibleFocusables(doc.body);
      const idx = allPage.indexOf(doc.activeElement);
      const nextIdx = shiftKey
        ? (idx - 1 + allPage.length) % allPage.length
        : (idx + 1) % allPage.length;
      doc.activeElement = allPage[nextIdx] ?? null;
    }
    return event;
  };

  return { doc, modalContainer, openerBtn, outsideOtherBtn, pressTab, keyListeners: globals.keyListeners };
}

function makeInventory(): BagInventory {
  return {
    money: 3000,
    badges: ['zephyr'],
    items: { potion: 2, repel: 1, firestone: 1 },
    balls: { pokeball: 5 },
    tms: ['tm01'],
    keyItems: ['Bicycle'],
    berries: {},
  };
}

describe('Modal focus trap, keyboard activation, roles, and contrast', () => {
  beforeEach(() => {
    installFocusAwareDom();
  });

  const screens = [
    { name: 'Party', id: 'party' },
    { name: 'PC Box', id: 'pc' },
    { name: 'Bag', id: 'bag' },
    { name: 'Pokédex', id: 'pokedex' },
    { name: 'Settings', id: 'settings' },
  ] as const;

  it.each(screens)('$name traps Tab and Shift+Tab inside the open screen and returns focus to opener on close', ({ id }) => {
    const { doc, openerBtn, outsideOtherBtn, pressTab } = installFocusAwareDom();
    const party = [PokemonFactory.create('cyndaquil', 10), PokemonFactory.create('pidgey', 6)];
    const inv = makeInventory();
    const storage = StorageManager.createDefaultStorage();
    storage.boxes[0].pokemon[0] = PokemonFactory.create('sentret', 4);

    let dialogRoot: MockElement | null = null;
    let closeScreen: () => void = () => {};

    openerBtn.focus();
    expect(doc.activeElement).toBe(openerBtn);

    if (id === 'party') {
      const ui = new PartyManagementUI('modal-container', party, undefined, inv);
      ui.open();
      dialogRoot = doc.querySelector('#party-management-modal');
      closeScreen = () => ui.close();
    } else if (id === 'pc') {
      const ui = new BoxManagementUI('modal-container');
      ui.open(party, storage);
      dialogRoot = doc.querySelector('#box-management-card');
      closeScreen = () => ui.close();
    } else if (id === 'bag') {
      const ui = new BagAndMartUI('modal-container', inv, party);
      ui.open('ITEMS');
      dialogRoot = doc.querySelector('#bag-modal');
      closeScreen = () => ui.close();
    } else {
      const startMenu = new StartMenuUI(
        'modal-container',
        {
          getTrainerName: () => 'GOLD',
          getMoney: () => 3000,
          getBadges: () => ['zephyr'],
          getPartyCount: () => party.length,
          getCaughtCount: () => 2,
          getCaughtSpeciesIds: () => new Set(['cyndaquil', 'pidgey']),
          getSeenSpeciesIds: () => new Set(['cyndaquil', 'pidgey']),
          getKeyItems: () => ['POKéGEAR'],
          getPlayTimeSeconds: () => 120,
          getMapName: () => 'New Bark Town',
        },
        { onOpenParty: () => {}, onOpenBag: () => {}, onOpenPokegear: () => {}, onSaveGame: async () => {} }
      );
      if (id === 'pokedex') {
        startMenu.openPokedex();
        dialogRoot = doc.querySelector('#pokedex-modal');
      } else {
        startMenu.openSettings();
        dialogRoot = doc.querySelector('#settings-modal');
      }
      closeScreen = () => startMenu.closeAll();
    }

    expect(dialogRoot).not.toBeNull();
    const focusables = collectVisibleFocusables(dialogRoot!);
    expect(focusables.length).toBeGreaterThan(1);

    // Focus must move inside the dialog on open
    expect(focusables).toContain(doc.activeElement);

    // Tab forward past every element must wrap back to first, never hitting outside buttons
    for (let i = 0; i < focusables.length + 2; i++) {
      pressTab(false);
      expect(doc.activeElement).not.toBe(openerBtn);
      expect(doc.activeElement).not.toBe(outsideOtherBtn);
      expect(focusables).toContain(doc.activeElement);
    }

    // Shift+Tab backward from first element must wrap to last, never hitting outside buttons
    focusables[0].focus();
    pressTab(true);
    expect(doc.activeElement).toBe(focusables[focusables.length - 1]);
    expect(doc.activeElement).not.toBe(openerBtn);
    expect(doc.activeElement).not.toBe(outsideOtherBtn);

    // Closing must return focus to the opener
    closeScreen();
    expect(doc.activeElement).toBe(openerBtn);
  });

  it('Party cards are role="button", tabindex="0", named, and activate on Enter and Space', () => {
    const { doc } = installFocusAwareDom();
    const party = [PokemonFactory.create('cyndaquil', 10), PokemonFactory.create('pidgey', 6)];
    const ui = new PartyManagementUI('modal-container', party, undefined, makeInventory());
    ui.open();

    const cards = doc.querySelectorAll('.party-slot-card') as FocusableMockElement[];
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.tagName === 'BUTTON' || card.getAttribute('role') === 'button').toBe(true);
      expect(card.getAttribute('tabindex')).toBe('0');
      const name = (card.getAttribute('aria-label') || card.textContent || '').trim();
      expect(name.length).toBeGreaterThan(0);
    }

    // Enter selects the first party card (shows action buttons)
    cards[0].focus();
    const enterRes = cards[0].dispatchKey('Enter');
    expect(enterRes.defaultPrevented).toBe(true);
    expect(doc.querySelector('.party-action-summary-btn')).not.toBeNull();

    // Space toggles the first card back off
    const updatedCards = doc.querySelectorAll('.party-slot-card') as FocusableMockElement[];
    const spaceRes = updatedCards[0].dispatchKey(' ');
    expect(spaceRes.defaultPrevented).toBe(true);
    expect(doc.querySelector('.party-action-summary-btn')).toBeNull();
  });

  it('PC box slots and party slots are role="button", tabindex="0", named, and activate on Enter and Space', () => {
    const { doc } = installFocusAwareDom();
    const party = [PokemonFactory.create('cyndaquil', 10)];
    const storage = StorageManager.createDefaultStorage();
    storage.boxes[0].pokemon[0] = PokemonFactory.create('sentret', 4);

    const ui = new BoxManagementUI('modal-container');
    ui.open(party, storage);

    const boxSlots = doc.querySelectorAll('.box-slot') as FocusableMockElement[];
    const partySlots = doc.querySelectorAll('.party-slot') as FocusableMockElement[];
    expect(boxSlots).toHaveLength(20);
    expect(partySlots).toHaveLength(6);

    for (const slot of [...boxSlots, ...partySlots]) {
      expect(slot.tagName === 'BUTTON' || slot.getAttribute('role') === 'button').toBe(true);
      expect(slot.getAttribute('tabindex')).toBe('0');
      const name = (slot.getAttribute('aria-label') || slot.textContent || '').trim();
      expect(name.length).toBeGreaterThan(0);
    }

    // Enter on occupied box slot selects it
    boxSlots[0].focus();
    boxSlots[0].dispatchKey('Enter');
    expect(ui.getSelectedSlot()).toEqual({ type: 'box', boxIndex: 0, slotIndex: 0 });

    // Space on occupied party slot selects it
    const updatedPartySlots = doc.querySelectorAll('.party-slot') as FocusableMockElement[];
    updatedPartySlots[0].focus();
    updatedPartySlots[0].dispatchKey(' ');
    expect(ui.getSelectedSlot()).toEqual({ type: 'party', boxIndex: 0, slotIndex: 0 });
  });

  it('Battle action buttons, Bag badges/buttons, Party type/status badges, and PC muted text meet 4.5:1 contrast', () => {
    const { doc } = installFocusAwareDom();

    // Battle HUD action buttons
    const hud = doc.createElement('div');
    hud.innerHTML = createBattleHUDTemplateHtml();
    const actionBtns = hud.querySelectorAll('#btn-fight, #btn-bag, #btn-pokemon, #btn-run');
    expect(actionBtns.length).toBeGreaterThanOrEqual(0);
    for (const id of ['btn-fight', 'btn-bag', 'btn-pokemon', 'btn-run']) {
      const btn = hud.querySelector(`#${id}`);
      expect(btn, `missing #${id}`).not.toBeNull();
      const fg = btn!.style.color || 'white';
      const bg = btn!.style.background;
      expect(contrastRatio(fg, bg), `Battle #${id} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
    }

    // Party TYPE_COLORS and STATUS_COLORS
    for (const [type, col] of Object.entries(TYPE_COLORS)) {
      expect(
        contrastRatio(col.text, col.bg),
        `Party TYPE_COLORS.${type} (${col.text} on ${col.bg})`
      ).toBeGreaterThanOrEqual(4.5);
    }
    for (const [st, col] of Object.entries(STATUS_COLORS)) {
      expect(
        contrastRatio(col.text, col.bg),
        `Party STATUS_COLORS.${st} (${col.text} on ${col.bg})`
      ).toBeGreaterThanOrEqual(4.5);
    }

    // Box inspector type badge colors against #F6F8F3 (or dark text)
    for (const [type, bg] of Object.entries(BOX_TYPE_COLORS)) {
      const onLight = contrastRatio('#F6F8F3', bg);
      const onDark = contrastRatio('#0D1322', bg);
      expect(
        Math.max(onLight, onDark),
        `Box TYPE_COLORS.${type} (${bg})`
      ).toBeGreaterThanOrEqual(4.5);
    }

    // Verify no #4E5D6C or #64748B text remains in PC rendered DOM
    const party = [PokemonFactory.create('cyndaquil', 10)];
    const storage = StorageManager.createDefaultStorage();
    const boxUi = new BoxManagementUI('modal-container');
    boxUi.open(party, storage);
    const boxCard = doc.querySelector('#box-management-card')!;
    for (const el of collectAllDescendants(boxCard)) {
      const color = (el.style.color || '').replace(/\s*!important/gi, '').toUpperCase();
      expect(color, `low contrast color on PC element <${el.tagName} id="${el.id}">`).not.toBe('#4E5D6C');
      // RELEASE is deliberately de-emphasised; MapTileIntegrity/noTransitionAll pin it to #64748B.
      if (el.id === 'box-release-btn') continue;
      expect(color, `low contrast color on PC element <${el.tagName} id="${el.id}">`).not.toBe('#64748B');
    }

    // Verify no #4E5D6C or #64748B text and all #FFFFFF buttons have >= 4.5:1 in Bag rendered DOM
    const inv = makeInventory();
    const bagUi = new BagAndMartUI('modal-container', inv, party);
    bagUi.open('ITEMS');
    const bagModal = doc.querySelector('#bag-modal')!;
    for (const el of collectAllDescendants(bagModal)) {
      const fg = (el.style.color || '').replace(/\s*!important/gi, '');
      const bg = (el.style.background || '').replace(/\s*!important/gi, '');
      if (fg && bg && parseHexColor(fg) && parseHexColor(bg)) {
        expect(
          contrastRatio(fg, bg),
          `Bag <${el.tagName} class="${el.className}"> (${fg} on ${bg})`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
