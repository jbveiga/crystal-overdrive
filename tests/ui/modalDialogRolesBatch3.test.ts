import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BattleMoveMenuAndForgetModal } from '../../src/ui/battle/BattleMoveMenuAndForgetModal';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
  resetDefaultContainers,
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
              const attrRegex = /([a-z0-9_-]+)=(?:"([^"]*)"|'([^']*)')/gi;
              let attrMatch: RegExpExecArray | null;
              while ((attrMatch = attrRegex.exec(attrs)) !== null) {
                const attrName = attrMatch[1];
                const attrVal = attrMatch[2] ?? attrMatch[3];
                child.setAttribute(attrName, attrVal);
                if (attrName.toLowerCase() === 'id') child.id = attrVal;
                if (attrName.toLowerCase() === 'class') child.className = attrVal;
                if (attrName.toLowerCase() === 'style') {
                  for (const decl of attrVal.split(';')) {
                    const colonIdx = decl.indexOf(':');
                    if (colonIdx > 0) {
                      const k = decl.slice(0, colonIdx).trim();
                      const v = decl.slice(colonIdx + 1).trim();
                      const camelK = k.replace(/-([a-z])/g, (_, l) => l.toUpperCase());
                      child.style[camelK] = v;
                    }
                  }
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
    };
    enhanceElement(el);
    return el;
  };

  resetDefaultContainers(doc);
  return { doc, keyListeners };
}

function dispatchKey(keyListeners: Function[], key: string, code: string, shiftKey = false): KeyboardEvent {
  const e = {
    key,
    code,
    shiftKey,
    repeat: false,
    defaultPrevented: false,
    preventDefault: vi.fn(function (this: { defaultPrevented: boolean }) {
      this.defaultPrevented = true;
    }),
    stopPropagation: vi.fn(),
  } as unknown as KeyboardEvent;
  for (const listener of [...keyListeners]) {
    listener(e);
  }
  return e;
}

function isDescendantOrSelf(root: MockElement, candidate: MockElement | null): boolean {
  let curr = candidate;
  while (curr) {
    if (curr === root) return true;
    curr = curr.parent;
  }
  return false;
}

function resolveAccessibleName(dialog: MockElement, doc: MockDocument): string {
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

function getFocusableInside(root: MockElement): MockElement[] {
  const out: MockElement[] = [];
  const walk = (el: MockElement) => {
    for (const child of el.children) {
      if (child.style?.display === 'none' || child.style?.visibility === 'hidden') continue;
      const tag = child.tagName.toUpperCase();
      const tabIndex = child.getAttribute('tabindex');
      const isFocus =
        (tabIndex !== null && Number.parseInt(tabIndex, 10) >= 0) ||
        tag === 'BUTTON' ||
        tag === 'INPUT' ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA' ||
        ((tag === 'A' || tag === 'AREA') && child.getAttribute('href') !== null);
      if (isFocus) out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

function createModalRegistry(overworldHUD: OverworldHUD): OverworldModalRegistry {
  const closedUI = { isOpen: () => false, open: vi.fn(), hide: vi.fn(), close: vi.fn() };
  return new OverworldModalRegistry({
    containerId: 'modal-container',
    dayCareManager: { getSlot: () => null, getAllSlots: () => [] },
    bugContestManager: {
      getTopLeaderboard: () => [],
      getPersonalBestRecord: () => null,
      state: { isActive: false, ballsRemaining: 20, timeRemainingSec: 1200, bestCaughtPokemon: null },
    },
    stadiumArenaManager: {},
    audioManager: {
      isMuted: () => false,
      getBgmVolume: () => 0.8,
      getSfxVolume: () => 0.8,
      isChiptuneMode: () => false,
      toggleMute: vi.fn(),
      setBgmVolume: vi.fn(),
      setSfxVolume: vi.fn(),
      setChiptuneMode: vi.fn(),
    },
    gameClock: { playerSpeed: 1, battleSpeed: 1 },
    gameOptions: { textSpeed: 'MID', autoHm: true },
    displayThemeManager: {
      isCrtEnabled: () => false,
      getPalette: () => 'DEFAULT',
      toggleCrtScanlines: vi.fn(),
      setPalette: vi.fn(),
    },
    mapManager: {
      getCurrentMap: () => ({ id: 'violet_kyles_house', name: "Kyle's House" }),
      getEncounterRateMode: () => 'NORMAL',
      setEncounterRateMode: vi.fn(),
      setSurfEnabled: vi.fn(),
    },
    missionManager: { checkStoryFlags: vi.fn() },
    roamingManager: { getAllRoamers: () => [] },
    inventory: {
      money: 3000,
      badges: [],
      balls: { 'poke-ball': 5 },
      items: {},
      keyItems: [],
      tms: [],
      berries: {},
    },
    playerParty: [PokemonFactory.create('bellsprout', 6)],
    storyFlags: new Set<string>(),
    visitedMaps: new Set<string>(['violet_kyles_house']),
    seenSpecies: new Set<string>(),
    playerName: 'GOLD',
    initialMapId: 'violet_kyles_house',
    getCaughtSpeciesSet: () => new Set<string>(),
    getPlayTimeSeconds: () => 60,
    getOverworldHUD: () => overworldHUD,
    getPartyUI: () => closedUI,
    getBagUI: () => closedUI,
    getMissionLogUI: () => closedUI,
    getNamingModalUI: () => closedUI,
    saveCurrentGame: vi.fn(),
    launchStadiumChallenge: vi.fn(),
    cyclePlayerSpeed: () => 1,
    cycleBattleSpeed: () => 1,
    setBattleSpeed: vi.fn(),
    cycleTextSpeed: () => 'MID',
    setTextSpeed: vi.fn(),
  });
}

interface Batch3Variant {
  id: string;
  label: string;
  open: (doc: FocusableMockDocument) => Promise<void> | void;
  close: (doc: FocusableMockDocument, keyListeners: Function[]) => Promise<void> | void;
  expectFocusInside: 'descendant' | 'self';
  useFakeTimers?: boolean;
}

const BATCH_3_VARIANTS: Batch3Variant[] = [
  {
    id: 'move-learn-modal',
    label: '#move-learn-modal (BattleMoveMenuAndForgetModal)',
    open: (doc) => {
      const container = doc.getElementById('battle-hud-container')!;
      const msgBox = doc.createElement('div');
      msgBox.id = 'battle-message-box';
      container.appendChild(msgBox);

      const pkmn = PokemonFactory.create('cyndaquil', 15);
      while (pkmn.moves.length < 4) {
        pkmn.moves.push({ moveId: 'tackle', currentPp: 35, maxPp: 35 });
      }
      pkmn.moves = pkmn.moves.slice(0, 4);
      const newMove = PokemonFactory.getMoveData('flamethrower');

      // Fire and forget; closed via button click
      void BattleMoveMenuAndForgetModal.promptMoveForget(
        container as unknown as HTMLElement,
        msgBox as unknown as HTMLDivElement,
        pkmn,
        newMove
      );
    },
    close: (doc) => {
      doc.getElementById('cancel-learn-btn')?.click();
    },
    expectFocusInside: 'descendant',
  },
  {
    id: 'evolution-scene-modal',
    label: '#evolution-scene-modal (EvolutionSceneUI)',
    open: (doc) => {
      const evo = new EvolutionSceneUI('modal-container', { autoAdvance: false });
      const pkmn = PokemonFactory.create('cyndaquil', 14);
      (doc as any).__evo = evo;
      void evo.play(pkmn, 'quilava');
    },
    close: (doc, keyListeners) => {
      // Cancel evolution via the real cancel button or Escape, then press Enter to dismiss
      const cancelBtn = doc.getElementById('evo-cancel-btn');
      if (cancelBtn) {
        cancelBtn.click();
      } else {
        dispatchKey(keyListeners, 'Escape', 'Escape');
      }
      if (doc.getElementById('evolution-scene-modal')) {
        dispatchKey(keyListeners, 'Enter', 'Enter');
      }
    },
    expectFocusInside: 'descendant',
  },
  {
    id: 'starter-choice-modal',
    label: '#starter-choice-modal (OverworldCutsceneAndPokegearModals)',
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.openStarterChoiceModal('cyndaquil', 'CYNDAQUIL', 'Fire', () => {}, () => {});
    },
    close: (doc) => {
      doc.getElementById('starter-confirm-no')?.click();
    },
    expectFocusInside: 'descendant',
  },
  {
    id: 'pokegear-modal',
    label: '#pokegear-modal (OverworldHUDTemplate / OverworldCutsceneAndPokegearModals)',
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.show();
      (doc as any).__hud = hud;
      hud.openPokegear();
    },
    close: (doc) => {
      doc.getElementById('close-pokegear-btn')?.click();
    },
    expectFocusInside: 'descendant',
  },
  {
    id: 'pokecenter-heal-overlay',
    label: '#pokecenter-heal-overlay (OverworldCutsceneAndPokegearModals)',
    useFakeTimers: true,
    open: () => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.playHealingAnimation(3);
    },
    close: () => {
      vi.runAllTimers();
    },
    expectFocusInside: 'self',
  },
  {
    id: 'field-rest-overlay',
    label: '#field-rest-overlay (OverworldCutsceneAndPokegearModals)',
    useFakeTimers: true,
    open: () => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.playFieldRestAnimation();
    },
    close: () => {
      vi.runAllTimers();
    },
    expectFocusInside: 'self',
  },
  {
    id: 'pokemon-trade-overlay',
    label: '#pokemon-trade-overlay (OverworldCutsceneAndPokegearModals)',
    useFakeTimers: true,
    open: () => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.playTradeAnimation({
        givenSpeciesId: 'bellsprout',
        givenName: 'BELLSPROUT',
        receivedSpeciesId: 'onix',
        receivedName: 'ROCKY',
        traderName: 'KYLE',
      });
    },
    close: () => {
      vi.runAllTimers();
    },
    expectFocusInside: 'self',
  },
  {
    id: 'kyle-trade-confirm-modal',
    label: '#kyle-trade-confirm-modal (OverworldModalRegistry)',
    open: () => {
      const hud = new OverworldHUD('overworld-hud-container');
      const registry = createModalRegistry(hud);
      registry.openKyleTradeModal({ onConfirm: () => {}, onCancel: () => {} });
    },
    close: (doc) => {
      doc.getElementById('kyle-trade-no-btn')?.click();
    },
    expectFocusInside: 'descendant',
  },
];

describe('Modal dialog ARIA roles, names, and focus trap (Batch 3)', () => {
  let doc: FocusableMockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    const env = installFocusAwareMockDom();
    doc = env.doc;
    keyListeners = env.keyListeners;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(BATCH_3_VARIANTS)(
    '$label has role="dialog", aria-modal="true", accessible name, traps focus, and restores focus on close',
    async (variant) => {
      if (variant.useFakeTimers) {
        vi.useFakeTimers();
      }

      // Create and focus a trigger button representing what opened the modal
      const triggerBtn = doc.createElement('button') as MockElement & { focus: () => void };
      triggerBtn.id = 'test-trigger-btn';
      doc.body.appendChild(triggerBtn);
      triggerBtn.focus();
      expect(doc.activeElement).toBe(triggerBtn);

      await variant.open(doc);

      const modal = doc.getElementById(variant.id);
      expect(modal, `Expected #${variant.id} to exist`).not.toBeNull();
      expect(modal!.getAttribute('role')).toBe('dialog');
      expect(modal!.getAttribute('aria-modal')).toBe('true');

      const name = resolveAccessibleName(modal!, doc);
      expect(name.length, `Expected non-empty accessible name for #${variant.id}`).toBeGreaterThan(0);

      // Focus moved inside the modal on open
      expect(
        isDescendantOrSelf(modal!, doc.activeElement),
        `Expected focus inside #${variant.id} on open, got ${doc.activeElement?.id || doc.activeElement?.tagName}`
      ).toBe(true);

      const focusables = getFocusableInside(modal!);
      if (variant.expectFocusInside === 'descendant') {
        expect(focusables.length).toBeGreaterThanOrEqual(1);
        expect(doc.activeElement).toBe(focusables[0]);

        // Shift+Tab from first element wraps to last element inside dialog
        const shiftTabEvent = dispatchKey(keyListeners, 'Tab', 'Tab', true);
        expect(shiftTabEvent.preventDefault).toHaveBeenCalled();
        expect(doc.activeElement).toBe(focusables[focusables.length - 1]);

        // Tab from last element wraps back to first element inside dialog
        const tabEvent = dispatchKey(keyListeners, 'Tab', 'Tab', false);
        expect(tabEvent.preventDefault).toHaveBeenCalled();
        expect(doc.activeElement).toBe(focusables[0]);
      } else {
        expect(doc.activeElement).toBe(modal);
        const tabEvent = dispatchKey(keyListeners, 'Tab', 'Tab', false);
        expect(tabEvent.preventDefault).toHaveBeenCalled();
        expect(doc.activeElement).toBe(modal);
      }

      // Close modal and assert focus returns to trigger button
      await variant.close(doc, keyListeners);
      expect(doc.activeElement, `Expected focus restored to trigger after closing #${variant.id}`).toBe(triggerBtn);
    }
  );
});
