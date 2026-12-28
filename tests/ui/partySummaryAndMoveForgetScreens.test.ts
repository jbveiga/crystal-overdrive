import { describe, it, expect, beforeEach } from 'vitest';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { MoveReplacementModalUI } from '../../src/ui/MoveReplacementModalUI';
import { BattleMoveMenuAndForgetModal } from '../../src/ui/battle/BattleMoveMenuAndForgetModal';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { TOUCH_TARGET_CSS, GLOBAL_NEO_KANTO_CSS } from '../../src/ui/styles/globalNeoKantoStyles';
import { MockDocument, MockElement, installMockDomGlobals } from '../helpers/MockDomEnv';
import type { PokemonInstance, MoveData } from '../../src/types/game';

interface FocusableMockElement extends MockElement {
  isConnected: boolean;
  disabled: boolean;
  dataset: Record<string, string>;
  focus: () => void;
  dispatchKey: (key: string, opts?: { shiftKey?: boolean; code?: string }) => { defaultPrevented: boolean };
}

function isFocusable(el: MockElement): boolean {
  if ((el as FocusableMockElement).disabled || el.getAttribute('disabled') !== null) return false;
  const tag = el.tagName.toUpperCase();
  const tabIndex = el.getAttribute('tabindex');
  if (tabIndex !== null) {
    const n = Number.parseInt(tabIndex, 10);
    if (!Number.isNaN(n)) return n >= 0;
  }
  return tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

function collectVisibleFocusables(root: MockElement): FocusableMockElement[] {
  const out: FocusableMockElement[] = [];
  const walk = (node: MockElement) => {
    for (const child of node.children) {
      if (child.style?.display === 'none' || child.style?.visibility === 'hidden') continue;
      if (isFocusable(child)) out.push(child as FocusableMockElement);
      walk(child);
    }
  };
  walk(root);
  return out;
}

function getAccessibleName(el: MockElement): string {
  return (el.getAttribute('aria-label') || el.innerText || el.textContent || '').trim();
}

function installFocusAwareDom() {
  const globals = installMockDomGlobals();
  const doc = globals.doc as MockDocument & { activeElement: MockElement | null };
  doc.activeElement = null;

  const enhance = (el: MockElement): FocusableMockElement => {
    const fe = el as FocusableMockElement;
    if ((fe as unknown as Record<string, unknown>).__focusEnhanced) return fe;
    (fe as unknown as Record<string, unknown>).__focusEnhanced = true;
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
      for (const fn of [...(fe.listeners['focus'] || [])]) {
        fn({ target: fe, currentTarget: fe });
      }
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
        target: fe,
        currentTarget: fe,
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
      target: doc.activeElement,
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
      const idx = allPage.indexOf(doc.activeElement as FocusableMockElement);
      const nextIdx = shiftKey
        ? (idx - 1 + allPage.length) % allPage.length
        : (idx + 1) % allPage.length;
      const next = allPage[nextIdx];
      if (next) next.focus();
    }
    return event;
  };

  const pressWindowKey = (key: string, code?: string) => {
    const target = (doc.activeElement as FocusableMockElement | null) ?? openerBtn;
    return target.dispatchKey(key, { code: code ?? key });
  };

  return { doc, modalContainer, openerBtn, outsideOtherBtn, pressTab, pressWindowKey };
}

function makeFourMoveMon(nickname = 'TYPHLOSION'): PokemonInstance {
  const mon = PokemonFactory.create('typhlosion', 42, ['flamethrower', 'cut', 'thunderpunch', 'quickattack']);
  mon.nickname = nickname;
  mon.heldItem = 'charcoal';
  return mon;
}

const NEW_MOVE: MoveData = PokemonFactory.getMoveData('fireblast');

describe('Party Summary and Move-Forget screens (a11y, focus trap, back keys, layout)', () => {
  beforeEach(() => {
    installFocusAwareDom();
  });

  describe('Party Summary screen', () => {
    const variants: Array<{ label: string; party: () => PokemonInstance[]; slotIndex: number }> = [
      {
        label: 'standard 4-move Pokémon with held item & HM',
        party: () => [PokemonFactory.create('cyndaquil', 10), makeFourMoveMon()],
        slotIndex: 1,
      },
      {
        label: 'lead Pokémon with short moveset',
        party: () => [PokemonFactory.create('totodile', 7), PokemonFactory.create('pidgey', 4)],
        slotIndex: 0,
      },
    ];

    it.each(variants)('opens by click and keyboard, traps Tab, names all controls, and returns on Escape/X/Backspace ($label)', ({ party: makeParty, slotIndex }) => {
      const { doc, openerBtn, outsideOtherBtn, pressTab, pressWindowKey } = installFocusAwareDom();
      const party = makeParty();
      const ui = new PartyManagementUI('modal-container', party);

      openerBtn.focus();
      ui.open();

      // Open via CLICK path
      const cards = doc.querySelectorAll('.party-slot-card') as FocusableMockElement[];
      cards[slotIndex].click();
      const summaryBtn = doc.querySelector('.party-action-summary-btn') as FocusableMockElement;
      expect(summaryBtn).not.toBeNull();
      summaryBtn.click();

      const modal = doc.querySelector('#party-management-modal')!;
      let backBtn = doc.querySelector('#summary-back-btn') as FocusableMockElement | null;
      expect(backBtn).not.toBeNull();
      expect(doc.activeElement).toBe(backBtn);

      // Every control inside Summary is a named button reachable by Tab
      const focusables = collectVisibleFocusables(modal);
      expect(focusables.length).toBeGreaterThanOrEqual(2);
      for (const el of focusables) {
        expect(el.tagName === 'BUTTON' || el.getAttribute('role') === 'button').toBe(true);
        expect(getAccessibleName(el).length).toBeGreaterThan(0);
      }

      // Tab forward & Shift+Tab backward stay inside #party-management-modal
      for (let i = 0; i < focusables.length + 2; i++) {
        pressTab(false);
        expect(doc.activeElement).not.toBe(openerBtn);
        expect(doc.activeElement).not.toBe(outsideOtherBtn);
        expect(focusables).toContain(doc.activeElement);
      }
      focusables[0].focus();
      pressTab(true);
      expect(doc.activeElement).toBe(focusables[focusables.length - 1]);

      // Escape, X, Backspace each return to party list with the SAME Pokémon still selected
      const backKeys: Array<{ key: string; code: string }> = [
        { key: 'Escape', code: 'Escape' },
        { key: 'x', code: 'KeyX' },
        { key: 'Backspace', code: 'Backspace' },
      ];
      for (const bk of backKeys) {
        pressWindowKey(bk.key, bk.code);
        expect(ui.isOpen()).toBe(true);
        expect(doc.querySelector('#summary-back-btn')).toBeNull();
        // Same Pokémon stays selected (its action row is still visible)
        const activeCard = doc.querySelectorAll('.party-slot-card')[slotIndex] as FocusableMockElement;
        expect(activeCard).toBeDefined();
        expect(doc.activeElement).toBe(activeCard);
        expect(activeCard.querySelector('.party-action-summary-btn')).not.toBeNull();

        // Re-open Summary via KEYBOARD (Tab to SUMMARY button, press Enter)
        let reachedSummary = false;
        for (let t = 0; t < 12; t++) {
          pressTab(false);
          if ((doc.activeElement as MockElement | null)?.className?.includes('party-action-summary-btn')) {
            reachedSummary = true;
            break;
          }
        }
        expect(reachedSummary).toBe(true);
        (doc.activeElement as FocusableMockElement).click();
        backBtn = doc.querySelector('#summary-back-btn') as FocusableMockElement | null;
        expect(backBtn).not.toBeNull();
        expect(doc.activeElement).toBe(backBtn);
      }

      // Clicking BACK button returns to the same Pokémon selected
      backBtn!.click();
      expect(ui.isOpen()).toBe(true);
      expect(doc.querySelector('#summary-back-btn')).toBeNull();
      const restoredCard = doc.querySelectorAll('.party-slot-card')[slotIndex] as FocusableMockElement;
      expect(doc.activeElement).toBe(restoredCard);
      expect(restoredCard.querySelector('.party-action-summary-btn')).not.toBeNull();

      ui.close();
      expect(doc.activeElement).toBe(openerBtn);
    });

    it('Summary markup wraps cleanly without fixed wide inner columns and has 44px touch rules', () => {
      const { doc } = installFocusAwareDom();
      const party = [makeFourMoveMon('VERYLONGNICK')];
      const ui = new PartyManagementUI('modal-container', party);
      ui.open();
      (doc.querySelector('.party-slot-card') as FocusableMockElement).click();
      (doc.querySelector('.party-action-summary-btn') as FocusableMockElement).click();

      const contentEl = doc.querySelector('#party-content-area')!;
      const allCssTexts: string[] = [];
      const collectCss = (node: MockElement) => {
        if (node.style?.cssText) allCssTexts.push(node.style.cssText);
        for (const c of node.children) collectCss(c);
      };
      collectCss(contentEl);
      const combined = contentEl.innerHTML + '\n' + allCssTexts.join('\n');
      expect(combined).toContain('min(200px, 100%)');
      expect(combined).toContain('min(260px, 100%)');
      expect(combined).toContain('flex-wrap: wrap');

      expect(GLOBAL_NEO_KANTO_CSS).toContain('#party-management-modal');
      expect(TOUCH_TARGET_CSS).toContain('#party-management-modal button');
      expect(TOUCH_TARGET_CSS).toMatch(/min-height: 44px !important/);
      expect(TOUCH_TARGET_CSS).toMatch(/min-width: 44px !important/);
    });
  });

  describe('MoveReplacementModalUI (overworld / evolution move forget)', () => {
    it.each([
      { key: 'Escape', code: 'Escape' },
      { key: 'x', code: 'KeyX' },
      { key: 'Backspace', code: 'Backspace' },
    ])('cancels and restores focus on $key', async ({ key, code }) => {
      const { doc, openerBtn, outsideOtherBtn, pressTab, pressWindowKey } = installFocusAwareDom();
      const modal = new MoveReplacementModalUI('modal-container');
      const mon = makeFourMoveMon();

      openerBtn.focus();
      const promise = modal.open(mon, NEW_MOVE);
      const card = doc.querySelector('#move-replacement-card')!;
      expect(card).not.toBeNull();

      const focusables = collectVisibleFocusables(card);
      expect(focusables.length).toBe(6); // close btn + 4 move slots + cancel btn
      for (const el of focusables) {
        expect(el.tagName).toBe('BUTTON');
        expect(getAccessibleName(el).length).toBeGreaterThan(0);
      }

      // Focus starts inside card and Tab stays strictly trapped inside
      expect(focusables).toContain(doc.activeElement);
      for (let i = 0; i < focusables.length + 2; i++) {
        pressTab(false);
        expect(doc.activeElement).not.toBe(openerBtn);
        expect(doc.activeElement).not.toBe(outsideOtherBtn);
        expect(focusables).toContain(doc.activeElement);
      }

      pressWindowKey(key, code);
      expect(await promise).toBeNull();
      expect(modal.isOpen()).toBe(false);
      expect(doc.activeElement).toBe(openerBtn);
    });

    it('Tab + Enter replaces the focused slot (including HM slot 1), and has 44px touch containment CSS', async () => {
      const { doc, openerBtn, pressTab, pressWindowKey } = installFocusAwareDom();
      const modal = new MoveReplacementModalUI('modal-container');
      const mon = makeFourMoveMon();

      openerBtn.focus();
      const promise = modal.open(mon, NEW_MOVE);

      const card = doc.querySelector('#move-replacement-card')!;
      const slotsGrid = card.querySelector('#forget-slots-grid')!;
      expect(slotsGrid.style.cssText).toContain('min(260px, 100%)');

      // Tab until slot 1 (HM Cut) is focused, then press Enter
      let reachedHmSlot = false;
      for (let i = 0; i < 8; i++) {
        pressTab(false);
        if ((doc.activeElement as MockElement | null)?.getAttribute('data-slot') === '1') {
          reachedHmSlot = true;
          break;
        }
      }
      expect(reachedHmSlot).toBe(true);
      pressWindowKey('Enter', 'Enter');
      expect(await promise).toBe(1);

      expect(TOUCH_TARGET_CSS).toContain('#move-replacement-card button');
      expect(TOUCH_TARGET_CSS).toContain('max-width: calc(100vw - 16px) !important');
    });
  });

  describe('BattleMoveMenuAndForgetModal.promptMoveForget (in-battle move forget)', () => {
    it.each([
      { key: 'Escape', code: 'Escape' },
      { key: 'x', code: 'KeyX' },
      { key: 'Backspace', code: 'Backspace' },
    ])('cancels, restores message box, and restores focus on $key', async ({ key, code }) => {
      const { doc, modalContainer, openerBtn, outsideOtherBtn, pressTab, pressWindowKey } = installFocusAwareDom();
      const messageBox = doc.createElement('div');
      messageBox.id = 'battle-message-box';
      messageBox.style.display = 'flex';
      doc.body.appendChild(messageBox);

      const mon = makeFourMoveMon();
      openerBtn.focus();

      const promise = BattleMoveMenuAndForgetModal.promptMoveForget(modalContainer, messageBox, mon, NEW_MOVE);
      const modal = doc.querySelector('#move-learn-modal')!;
      expect(modal).not.toBeNull();
      expect(modal.style.cssText).toContain('box-sizing: border-box');
      expect(messageBox.style.display).toBe('none');

      const focusables = collectVisibleFocusables(modal);
      expect(focusables.length).toBe(5); // 4 move slots + cancel btn
      for (const el of focusables) {
        expect(el.tagName).toBe('BUTTON');
        expect(getAccessibleName(el).length).toBeGreaterThan(0);
      }

      // Tab stays strictly trapped inside #move-learn-modal
      expect(focusables).toContain(doc.activeElement);
      for (let i = 0; i < focusables.length + 2; i++) {
        pressTab(false);
        expect(doc.activeElement).not.toBe(openerBtn);
        expect(doc.activeElement).not.toBe(outsideOtherBtn);
        expect(focusables).toContain(doc.activeElement);
      }

      pressWindowKey(key, code);
      expect(await promise).toBeNull();
      expect(doc.querySelector('#move-learn-modal')).toBeNull();
      expect(messageBox.style.display).toBe('flex');
      expect(doc.activeElement).toBe(openerBtn);
    });

    it('Tab + Enter replaces the focused slot (slot 2) instead of stale slot 0, and has 44px touch containment CSS', async () => {
      const { doc, modalContainer, openerBtn, pressTab, pressWindowKey } = installFocusAwareDom();
      const mon = makeFourMoveMon();
      openerBtn.focus();

      const promise = BattleMoveMenuAndForgetModal.promptMoveForget(modalContainer, null, mon, NEW_MOVE);

      let reachedSlot2 = false;
      for (let i = 0; i < 6; i++) {
        pressTab(false);
        if ((doc.activeElement as MockElement | null)?.id === 'forget-slot-btn-2') {
          reachedSlot2 = true;
          break;
        }
      }
      expect(reachedSlot2).toBe(true);
      pressWindowKey('Enter', 'Enter');
      expect(await promise).toBe(2);

      expect(TOUCH_TARGET_CSS).toContain('#move-learn-modal button');
      expect(TOUCH_TARGET_CSS).toContain('#move-learn-modal');
    });
  });
});
