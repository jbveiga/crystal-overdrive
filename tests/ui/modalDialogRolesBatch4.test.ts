import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import { StorageManager, BoxManager } from '../../src/world/StorageManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { SavePreview } from '../../src/types/game';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

interface FocusableMockDocument extends MockDocument {
  activeElement: MockElement | null;
}

function installFocusAwareMockDom(): {
  doc: FocusableMockDocument;
  keyListeners: Function[];
} {
  const { doc: baseDoc, keyListeners } = installMockDomGlobals();
  const doc = baseDoc as FocusableMockDocument;
  doc.activeElement = doc.body;

  const origCreateElement = doc.createElement.bind(doc);
  doc.createElement = (tagName: string) => {
    const el = origCreateElement(tagName) as MockElement & {
      focus?: () => void;
      parentNode?: MockElement | null;
      removeChild?: (child: MockElement) => MockElement;
    };
    const enhanceElement = (node: MockElement) => {
      const anyNode = node as any;
      if (typeof anyNode.focus !== 'function') {
        anyNode.focus = () => {
          doc.activeElement = node;
        };
      }
      if (!('parentNode' in anyNode)) {
        Object.defineProperty(anyNode, 'parentNode', {
          get() {
            return node.parent;
          },
          configurable: true,
        });
      }
      if (typeof anyNode.removeChild !== 'function') {
        anyNode.removeChild = (child: MockElement) => {
          const idx = node.children.indexOf(child);
          if (idx >= 0) {
            node.children.splice(idx, 1);
            child.parent = null;
          }
          return child;
        };
      }
      // Patch innerHTML setter so newly parsed child elements are nested like a real browser DOM and get focus()
      const origDesc = Object.getOwnPropertyDescriptor(MockElement.prototype, 'innerHTML');
      if (origDesc?.set && !anyNode.__focusPatched) {
        anyNode.__focusPatched = true;
        Object.defineProperty(anyNode, 'innerHTML', {
          get() {
            return origDesc.get!.call(this);
          },
          set(val: string) {
            this._innerHTML = val;
            this.textContent = val.replace(/<[^>]+>/g, '');
            this.innerText = this.textContent;
            this.children = [];

            const voidTags = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr']);
            const stack: MockElement[] = [this];
            const tagRegex = /<!--[\s\S]*?-->|<(\/?)([a-z0-9]+)([^>]*)>/gi;
            let match: RegExpExecArray | null;
            while ((match = tagRegex.exec(val)) !== null) {
              if (match[0].startsWith('<!--')) continue;
              const isClose = match[1] === '/';
              const tag = match[2].toLowerCase();
              const attrs = match[3] || '';
              if (isClose) {
                for (let i = stack.length - 1; i >= 1; i--) {
                  if (stack[i].tagName.toLowerCase() === tag) {
                    stack.splice(i);
                    break;
                  }
                }
                continue;
              }
              const child = new MockElement(tag);
              enhanceElement(child);
              const attrRegex = /([a-z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/gi;
              let attrMatch: RegExpExecArray | null;
              while ((attrMatch = attrRegex.exec(attrs)) !== null) {
                const attrName = attrMatch[1];
                if (!attrName || attrName === '/') continue;
                const attrVal = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
                if (attrName.toLowerCase() === 'id') {
                  child.id = attrVal;
                  child.setAttribute('id', attrVal);
                } else if (attrName.toLowerCase() === 'class') {
                  child.className = attrVal;
                  child.setAttribute('class', attrVal);
                } else if (attrName.toLowerCase() === 'style') {
                  for (const decl of attrVal.split(';')) {
                    const colonIdx = decl.indexOf(':');
                    if (colonIdx > 0) {
                      const k = decl.slice(0, colonIdx).trim();
                      const v = decl.slice(colonIdx + 1).trim();
                      const camelK = k.replace(/-([a-z])/g, (_, l) => l.toUpperCase());
                      child.style[camelK] = v;
                    }
                  }
                } else {
                  child.setAttribute(attrName, attrVal);
                }
              }
              const textMatch = val.slice(tagRegex.lastIndex).match(/^([^<]*)/);
              if (textMatch && textMatch[1].trim()) {
                child.textContent = textMatch[1].trim();
                child.innerText = child.textContent;
              }
              stack[stack.length - 1].appendChild(child);
              const selfClosing = /\/\s*$/.test(attrs) || voidTags.has(tag);
              if (!selfClosing) {
                stack.push(child);
              }
            }
          },
          configurable: true,
        });
      }
      if (typeof anyNode.contains !== 'function') {
        anyNode.contains = (target: MockElement | null): boolean => {
          let cur: MockElement | null = target;
          while (cur) {
            if (cur === node) return true;
            cur = cur.parent;
          }
          return false;
        };
      }
      if (typeof anyNode.remove !== 'function') {
        anyNode.remove = () => {
          if (node.parent) {
            const idx = node.parent.children.indexOf(node);
            if (idx >= 0) node.parent.children.splice(idx, 1);
            node.parent = null;
          }
        };
      }
      // Patch addEventListener so listeners work smoothly
      if (!anyNode.__focusEventPatched) {
        anyNode.__focusEventPatched = true;
      }
    };
    enhanceElement(el);
    return el as unknown as HTMLElement;
  };

  return { doc, keyListeners };
}

function getFocusableDescendants(root: MockElement): MockElement[] {
  const out: MockElement[] = [];
  const walk = (el: MockElement) => {
    for (const child of el.children) {
      if (child.style?.display === 'none' || child.style?.visibility === 'hidden') continue;
      const tag = (child.tagName || '').toUpperCase();
      const tabIndex = child.getAttribute('tabindex');
      const isDisabled = child.getAttribute('disabled') !== null && child.getAttribute('disabled') !== undefined;
      if (!isDisabled) {
        if (tabIndex !== null && Number.parseInt(tabIndex, 10) >= 0) {
          out.push(child);
        } else if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
          out.push(child);
        }
      }
      walk(child);
    }
  };
  walk(root);
  return out;
}

function containsElement(root: MockElement, target: MockElement | null): boolean {
  let cur: MockElement | null = target;
  while (cur) {
    if (cur === root) return true;
    cur = cur.parent;
  }
  return false;
}

function resolveDialogAccessibleName(dialog: MockElement, doc: FocusableMockDocument): string {
  const labelledBy = dialog.getAttribute('aria-labelledby')?.trim() ?? '';
  if (labelledBy) {
    return labelledBy
      .split(/\s+/)
      .map((id) => {
        const target = dialog.querySelector(`#${id}`) || doc.getElementById(id);
        return target ? (target.innerText || target.textContent || '').trim() : '';
      })
      .filter(Boolean)
      .join(' ');
  }
  return dialog.getAttribute('aria-label')?.trim() ?? '';
}

function dispatchTab(keyListeners: Function[], shiftKey: boolean): { prevented: boolean } {
  let prevented = false;
  const event = {
    key: 'Tab',
    code: 'Tab',
    shiftKey,
    preventDefault: () => {
      prevented = true;
    },
    stopPropagation: () => {},
  };
  for (const listener of [...keyListeners]) {
    listener(event);
  }
  return { prevented };
}

function assertDialogRoleAndFocusTrap(
  dialog: MockElement,
  doc: FocusableMockDocument,
  keyListeners: Function[],
  expectedTitleId: string,
  expectedNameContains: string
): void {
  expect(dialog.getAttribute('role')).toBe('dialog');
  expect(dialog.getAttribute('aria-modal')).toBe('true');
  expect(dialog.getAttribute('aria-labelledby')).toBe(expectedTitleId);

  const name = resolveDialogAccessibleName(dialog, doc);
  expect(name.length).toBeGreaterThan(0);
  expect(name).toContain(expectedNameContains);

  // Focus must have moved inside the dialog
  expect(doc.activeElement).not.toBeNull();
  expect(containsElement(dialog, doc.activeElement)).toBe(true);

  const focusables = getFocusableDescendants(dialog);
  if (focusables.length >= 2) {
    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    // Shift+Tab from first wraps to last
    doc.activeElement = first;
    const backWrap = dispatchTab(keyListeners, true);
    expect(backWrap.prevented).toBe(true);
    expect(doc.activeElement).toBe(last);

    // Tab from last wraps to first
    doc.activeElement = last;
    const fwdWrap = dispatchTab(keyListeners, false);
    expect(fwdWrap.prevented).toBe(true);
    expect(doc.activeElement).toBe(first);

    // Tab from outside the dialog pulls focus back inside
    doc.activeElement = doc.body;
    const pullIn = dispatchTab(keyListeners, false);
    expect(pullIn.prevented).toBe(true);
    expect(containsElement(dialog, doc.activeElement)).toBe(true);
  } else if (focusables.length === 1) {
    const only = focusables[0];
    doc.activeElement = only;
    const wrap = dispatchTab(keyListeners, false);
    expect(wrap.prevented).toBe(true);
    expect(doc.activeElement).toBe(only);
  }
}

function createStartMenu(): StartMenuUI {
  return new StartMenuUI(
    'modal-container',
    {
      getTrainerName: () => 'GOLD',
      getMoney: () => 3000,
      getBadges: () => ['zephyr_badge', 'hive_badge'],
      getPartyCount: () => 2,
      getCaughtCount: () => 5,
      getPlayTimeSeconds: () => 1234,
      getMapName: () => 'New Bark Town',
    },
    {
      onOpenParty: () => {},
      onOpenBag: () => {},
      onOpenPokegear: () => {},
      onSaveGame: async () => {},
    }
  );
}

const SAMPLE_SAVE_PREVIEW: SavePreview = {
  playerName: 'GOLD',
  gender: 'BOY',
  currentLocationName: 'New Bark Town',
  badgeCount: 2,
  pokedexCount: 5,
  playTimeFormatted: '00:20:34',
  partyLeadSpeciesId: 'cyndaquil',
  partyLeadLevel: 12,
};

interface Batch4Variant {
  id: string;
  titleId: string;
  expectedNameContains: string;
  run: (doc: FocusableMockDocument, keyListeners: Function[]) => Promise<void> | void;
}

const BATCH_4_VARIANTS: Batch4Variant[] = [
  {
    id: 'release-confirm-card',
    titleId: 'release-confirm-title',
    expectedNameContains: 'RELEASE CONFIRMATION',
    run: (doc, keyListeners) => {
      const storageState = StorageManager.createDefaultStorage();
      const storedMon = PokemonFactory.create('sentret', 5);
      StorageManager.depositPokemon(storageState, storedMon, 0);
      const boxManager = new BoxManager(storageState);
      const party = [PokemonFactory.create('cyndaquil', 10)];

      const boxUI = new BoxManagementUI('modal-container');
      boxUI.open(party, boxManager);

      const modalContainer = doc.getElementById('modal-container')!;
      const slot0 = modalContainer.querySelector('.box-slot');
      expect(slot0).not.toBeNull();
      slot0!.click();

      const releaseBtn = modalContainer.querySelector('#box-release-btn')!;
      expect(releaseBtn).not.toBeNull();
      doc.activeElement = releaseBtn;
      releaseBtn.click();

      const card = doc.getElementById('release-confirm-card')!;
      expect(card).not.toBeNull();
      assertDialogRoleAndFocusTrap(card, doc, keyListeners, 'release-confirm-title', 'RELEASE CONFIRMATION');

      const keepBtn = card.querySelector('#btn-keep-pokemon')!;
      expect(keepBtn).not.toBeNull();
      keepBtn.click();

      expect(doc.getElementById('release-confirm-card')).toBeNull();
      expect(doc.activeElement).toBe(releaseBtn);
      boxUI.close();
    },
  },
  {
    id: 'bug-contest-leaderboard-modal',
    titleId: 'bug-contest-leaderboard-title',
    expectedNameContains: 'BUG-CATCHING CONTEST & STADIUM ARENA',
    run: (doc, keyListeners) => {
      const startMenu = createStartMenu();
      startMenu.open();
      doc.getElementById('start-opt-trainer')!.click();

      const contestTrigger = doc.getElementById('open-contest-leaderboard-btn')!;
      expect(contestTrigger).not.toBeNull();
      doc.activeElement = contestTrigger;
      contestTrigger.click();

      const modal = doc.getElementById('bug-contest-leaderboard-modal')!;
      expect(modal.style.display).toBe('flex');
      assertDialogRoleAndFocusTrap(
        modal,
        doc,
        keyListeners,
        'bug-contest-leaderboard-title',
        'BUG-CATCHING CONTEST & STADIUM ARENA'
      );

      modal.querySelector('#close-contest-leaderboard-btn')!.click();
      expect(modal.style.display).toBe('none');
      expect(doc.activeElement).toBe(contestTrigger);
    },
  },
  {
    id: 'save-confirm-modal',
    titleId: 'save-confirm-title',
    expectedNameContains: 'MEMORY CARD // SAVE CONSOLE',
    run: (doc, keyListeners) => {
      const startMenu = createStartMenu();
      startMenu.open();

      const saveTrigger = doc.getElementById('start-opt-save')!;
      expect(saveTrigger).not.toBeNull();
      doc.activeElement = saveTrigger;
      saveTrigger.click();

      const modal = doc.getElementById('save-confirm-modal')!;
      expect(modal.style.display).toBe('flex');
      assertDialogRoleAndFocusTrap(
        modal,
        doc,
        keyListeners,
        'save-confirm-title',
        'MEMORY CARD // SAVE CONSOLE'
      );

      modal.querySelector('#confirm-save-no-btn')!.click();
      expect(modal.style.display).toBe('none');
      expect(doc.activeElement).toBe(saveTrigger);
    },
  },
  {
    id: 'title-overwrite-modal',
    titleId: 'title-overwrite-title',
    expectedNameContains: 'OVERWRITE EXISTING SAVE?',
    run: async (doc, keyListeners) => {
      const titleUI = new TitleScreenUI('modal-container', SAMPLE_SAVE_PREVIEW);
      await titleUI.unlockGate();

      const newGameTrigger = doc.getElementById('title-opt-new-game')!;
      expect(newGameTrigger).not.toBeNull();
      doc.activeElement = newGameTrigger;
      newGameTrigger.click();

      const modal = doc.getElementById('title-overwrite-modal')!;
      expect(modal.style.display).toBe('flex');
      assertDialogRoleAndFocusTrap(
        modal,
        doc,
        keyListeners,
        'title-overwrite-title',
        'OVERWRITE EXISTING SAVE?'
      );

      modal.querySelector('#overwrite-confirm-no')!.click();
      expect(modal.style.display).toBe('none');
      expect(doc.activeElement).toBe(newGameTrigger);
      titleUI.destroy();
    },
  },
  {
    id: 'title-options-modal',
    titleId: 'title-options-title',
    expectedNameContains: 'SYSTEM OPTIONS',
    run: async (doc, keyListeners) => {
      const titleUI = new TitleScreenUI('modal-container', SAMPLE_SAVE_PREVIEW);
      await titleUI.unlockGate();

      const optionsTrigger = doc.getElementById('title-opt-options')!;
      expect(optionsTrigger).not.toBeNull();
      doc.activeElement = optionsTrigger;
      optionsTrigger.click();

      const modal = doc.getElementById('title-options-modal')!;
      expect(modal.style.display).toBe('flex');
      assertDialogRoleAndFocusTrap(
        modal,
        doc,
        keyListeners,
        'title-options-title',
        'SYSTEM OPTIONS'
      );

      // Re-rendering via an option update must keep focus trapping alive and still restore to original trigger
      modal.querySelector('#opt-battle-anim-btn')!.click();
      assertDialogRoleAndFocusTrap(
        modal,
        doc,
        keyListeners,
        'title-options-title',
        'SYSTEM OPTIONS'
      );

      modal.querySelector('#options-close-btn')!.click();
      expect(modal.style.display).toBe('none');
      expect(doc.activeElement).toBe(optionsTrigger);
      titleUI.destroy();
    },
  },
  {
    id: 'title-save-modal',
    titleId: 'title-save-title',
    expectedNameContains: 'SAVE DATA MANAGEMENT',
    run: async (doc, keyListeners) => {
      const titleUI = new TitleScreenUI('modal-container', SAMPLE_SAVE_PREVIEW);
      await titleUI.unlockGate();

      const saveDataTrigger = doc.getElementById('title-opt-save-data')!;
      expect(saveDataTrigger).not.toBeNull();
      doc.activeElement = saveDataTrigger;
      saveDataTrigger.click();

      const modal = doc.getElementById('title-save-modal')!;
      expect(modal.style.display).toBe('flex');
      assertDialogRoleAndFocusTrap(
        modal,
        doc,
        keyListeners,
        'title-save-title',
        'SAVE DATA MANAGEMENT'
      );

      modal.querySelector('#title-close-save-modal-btn')!.click();
      expect(modal.style.display).toBe('none');
      expect(doc.activeElement).toBe(saveDataTrigger);
      titleUI.destroy();
    },
  },
];

describe('Modal dialog ARIA roles & focus trap (Batch 4)', () => {
  let doc: FocusableMockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    ({ doc, keyListeners } = installFocusAwareMockDom());
    createMockContainer('modal-container', doc);
  });

  afterEach(() => {
    keyListeners.length = 0;
  });

  it.each(BATCH_4_VARIANTS)(
    '#$id exposes role="dialog", aria-modal="true", aria-labelledby="$titleId", traps Tab/Shift+Tab, and restores focus',
    async (variant) => {
      await variant.run(doc, keyListeners);
    }
  );
});
