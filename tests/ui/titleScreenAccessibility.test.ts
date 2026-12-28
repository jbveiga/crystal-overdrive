import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import type { SavePreview } from '../../src/types/game';
import { MockDocument, MockElement, installMockDomGlobals } from '../helpers/MockDomEnv';

interface FocusableMockElement extends MockElement {
  isConnected: boolean;
  disabled: boolean;
  type?: string;
  focus: () => void;
  removeAttribute: (attr: string) => void;
  contains: (node: unknown) => boolean;
}

const SAMPLE_PREVIEW: SavePreview = {
  playerName: 'KRIS',
  gender: 'GIRL',
  badgeCount: 3,
  pokedexCount: 14,
  playTimeFormatted: '02:45',
  currentLocationName: 'Violet City',
  partyLeadSpeciesId: 'cyndaquil',
  partyLeadLevel: 16,
  timestamp: 1700000000000,
};

function installTitleFocusDom() {
  const globals = installMockDomGlobals();
  const doc = globals.doc as MockDocument & { activeElement: FocusableMockElement | null };
  doc.activeElement = null;

  const enhance = (el: MockElement): FocusableMockElement => {
    const fe = el as FocusableMockElement;
    if ((fe as any).__titleFocusEnhanced) return fe;
    (fe as any).__titleFocusEnhanced = true;
    fe.disabled = false;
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
      if (!fe.isConnected) return;
      doc.activeElement = fe;
      for (const fn of [...(fe.listeners['focus'] || [])]) {
        fn({ target: fe, currentTarget: fe });
      }
    };
    fe.removeAttribute = (attr: string) => {
      delete fe.attributes[attr];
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
    fe.appendChild = (child: MockElement) => origAppend(enhance(child));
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
    return fe;
  };

  enhance(doc.body);
  enhance(doc.head);
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => enhance(origCreate(tag));

  const container = enhance(doc.createElement('div'));
  container.id = 'modal-container';
  doc.body.appendChild(container);
  doc.register(container);

  const dispatchWindowKey = (key: string, opts: { code?: string; shiftKey?: boolean; target?: MockElement } = {}) => {
    const event = {
      key,
      code: opts.code ?? (key === ' ' ? 'Space' : key.length === 1 ? `Key${key.toUpperCase()}` : key),
      shiftKey: Boolean(opts.shiftKey),
      target: opts.target ?? doc.activeElement ?? doc.body,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
    };
    for (const fn of [...globals.keyListeners]) {
      fn(event);
    }
    return event;
  };

  const getTabbable = (root: MockElement): FocusableMockElement[] => {
    const out: FocusableMockElement[] = [];
    const walk = (n: MockElement) => {
      for (const c of n.children) {
        if (c.style?.display === 'none' || c.style?.visibility === 'hidden') continue;
        const tabIdx = c.getAttribute('tabindex');
        const tag = c.tagName.toUpperCase();
        const isDisabled = (c as FocusableMockElement).disabled || c.getAttribute('disabled') !== null;
        if (!isDisabled) {
          if (tabIdx !== null) {
            const parsed = Number.parseInt(tabIdx, 10);
            if (!Number.isNaN(parsed) && parsed >= 0) out.push(c as FocusableMockElement);
          } else if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
            out.push(c as FocusableMockElement);
          }
        }
        walk(c);
      }
    };
    walk(root);
    return out;
  };

  const simulateTab = (scope: MockElement, shiftKey = false) => {
    const event = dispatchWindowKey('Tab', { code: 'Tab', shiftKey });
    if (event.defaultPrevented) return event;
    const list = getTabbable(scope);
    if (list.length === 0) return event;
    const idx = doc.activeElement ? list.indexOf(doc.activeElement) : -1;
    const nextIdx = shiftKey
      ? idx <= 0 ? list.length - 1 : idx - 1
      : idx < 0 || idx >= list.length - 1 ? 0 : idx + 1;
    list[nextIdx].focus();
    return event;
  };

  return { doc, dispatchWindowKey, getTabbable, simulateTab };
}

const MENU_VARIANTS = [
  {
    name: 'with save',
    preview: SAMPLE_PREVIEW,
    expectedOrder: ['title-opt-continue', 'title-opt-new-game', 'title-opt-options', 'title-opt-save-data'],
    expectedDisabled: [] as string[],
    expectedInitialId: 'title-opt-continue',
  },
  {
    name: 'without save',
    preview: null,
    expectedOrder: ['title-opt-new-game', 'title-opt-options', 'title-opt-save-data'],
    expectedDisabled: ['title-opt-continue'],
    expectedInitialId: 'title-opt-new-game',
  },
];

const MODAL_VARIANTS = [
  {
    name: 'overwrite warning',
    triggerId: 'title-opt-new-game',
    modalId: 'title-overwrite-modal',
    titleId: 'title-overwrite-title',
    isOpen: (ui: TitleScreenUI) => ui.isOverwriteConfirmOpen(),
  },
  {
    name: 'options',
    triggerId: 'title-opt-options',
    modalId: 'title-options-modal',
    titleId: 'title-options-title',
    isOpen: (ui: TitleScreenUI) => ui.isOptionsModalOpen(),
  },
  {
    name: 'save data',
    triggerId: 'title-opt-save-data',
    modalId: 'title-save-modal',
    titleId: 'title-save-title',
    isOpen: (ui: TitleScreenUI) => ui.isSaveModalOpen(),
  },
];

const CLOSE_KEYS = [
  { label: 'Escape', key: 'Escape', code: 'Escape' },
  { label: 'X', key: 'x', code: 'KeyX' },
  { label: 'Backspace', key: 'Backspace', code: 'Backspace' },
];

describe('Title screen accessibility, focus traps, reduced motion & coarse pointer', () => {
  let env: ReturnType<typeof installTitleFocusDom>;

  beforeEach(() => {
    env = installTitleFocusDom();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  for (const variant of MENU_VARIANTS) {
    it(`exposes real button role, names, Tab/Shift+Tab navigation and aria-current (${variant.name})`, async () => {
      const ui = new TitleScreenUI('modal-container', variant.preview);
      await ui.unlockGate();

      const menu = env.doc.getElementById('title-main-menu')!;
      const allMenuButtons = [
        'title-opt-continue',
        'title-opt-new-game',
        'title-opt-options',
        'title-opt-save-data',
      ].map((id) => menu.querySelector(`#${id}`) as FocusableMockElement);

      for (const btn of allMenuButtons) {
        expect(btn).not.toBeNull();
        expect(btn.tagName.toUpperCase()).toBe('BUTTON');
        expect(btn.getAttribute('role')).toBe('button');
        expect((btn.getAttribute('aria-label') || '').length).toBeGreaterThan(0);
      }

      for (const disabledId of variant.expectedDisabled) {
        const disabledBtn = menu.querySelector(`#${disabledId}`)!;
        expect(disabledBtn.getAttribute('aria-disabled')).toBe('true');
        expect(disabledBtn.getAttribute('tabindex')).toBe('-1');
        expect(disabledBtn.getAttribute('aria-current')).toBeNull();
      }

      expect(env.doc.activeElement?.id).toBe(variant.expectedInitialId);
      expect(menu.querySelector(`#${variant.expectedInitialId}`)!.getAttribute('aria-current')).toBe('true');

      // Walk forward with Tab through every enabled entry
      const visitedForward: string[] = [env.doc.activeElement!.id];
      for (let i = 1; i < variant.expectedOrder.length; i++) {
        env.simulateTab(menu, false);
        const active = env.doc.activeElement!;
        visitedForward.push(active.id);
        expect(active.getAttribute('aria-current')).toBe('true');
        for (const otherId of variant.expectedOrder) {
          if (otherId !== active.id) {
            expect(menu.querySelector(`#${otherId}`)!.getAttribute('aria-current')).toBeNull();
          }
        }
      }
      expect(visitedForward).toEqual(variant.expectedOrder);

      // Walk back with Shift+Tab
      env.simulateTab(menu, true);
      expect(env.doc.activeElement?.id).toBe(variant.expectedOrder[variant.expectedOrder.length - 2]);
      expect(env.doc.activeElement?.getAttribute('aria-current')).toBe('true');

      ui.destroy();
    });
  }

  it('activates focused menu buttons with Enter and Space while preserving W/S, arrows and Z', async () => {
    const onContinue = vi.fn();
    const ui = new TitleScreenUI('modal-container', SAMPLE_PREVIEW, undefined, {
      onContinue,
      onNewGame: vi.fn(),
    });
    await ui.unlockGate();

    // Move with ArrowDown to NEW_GAME, then W back to CONTINUE
    env.dispatchWindowKey('ArrowDown', { code: 'ArrowDown' });
    expect(ui.getFocusedOption()).toBe('NEW_GAME');
    expect(env.doc.activeElement?.id).toBe('title-opt-new-game');

    env.dispatchWindowKey('w', { code: 'KeyW' });
    expect(ui.getFocusedOption()).toBe('CONTINUE');
    expect(env.doc.activeElement?.id).toBe('title-opt-continue');

    // Space opens OPTIONS when focused on OPTIONS
    env.dispatchWindowKey('s', { code: 'KeyS' });
    env.dispatchWindowKey('s', { code: 'KeyS' });
    expect(ui.getFocusedOption()).toBe('OPTIONS');
    env.dispatchWindowKey(' ', { code: 'Space' });
    await Promise.resolve();
    expect(ui.isOptionsModalOpen()).toBe(true);
    env.dispatchWindowKey('Escape', { code: 'Escape' });
    expect(ui.isOptionsModalOpen()).toBe(false);

    // Enter activates SAVE_DATA
    env.dispatchWindowKey('ArrowDown', { code: 'ArrowDown' });
    expect(ui.getFocusedOption()).toBe('SAVE_DATA');
    env.dispatchWindowKey('Enter', { code: 'Enter' });
    await Promise.resolve();
    expect(ui.isSaveModalOpen()).toBe(true);
    env.dispatchWindowKey('Escape', { code: 'Escape' });
    expect(ui.isSaveModalOpen()).toBe(false);

    // Z still triggers CONTINUE
    env.dispatchWindowKey('ArrowDown', { code: 'ArrowDown' });
    expect(ui.getFocusedOption()).toBe('CONTINUE');
    env.dispatchWindowKey('z', { code: 'KeyZ' });
    await Promise.resolve();
    expect(onContinue).toHaveBeenCalledTimes(1);

    ui.destroy();
  });

  for (const modalVar of MODAL_VARIANTS) {
    for (const closeKey of CLOSE_KEYS) {
      it(`traps focus inside ${modalVar.name} modal, closes on ${closeKey.label} and returns focus to opener`, async () => {
        const ui = new TitleScreenUI('modal-container', SAMPLE_PREVIEW);
        await ui.unlockGate();

        const trigger = env.doc.getElementById(modalVar.triggerId) as FocusableMockElement;
        expect(trigger).not.toBeNull();
        trigger.focus();
        trigger.click();
        await Promise.resolve();

        const modal = env.doc.getElementById(modalVar.modalId) as FocusableMockElement;
        expect(modalVar.isOpen(ui)).toBe(true);
        expect(modal.style.display).toBe('flex');
        expect(modal.getAttribute('role')).toBe('dialog');
        expect(modal.getAttribute('aria-modal')).toBe('true');
        expect(modal.getAttribute('aria-labelledby')).toBe(modalVar.titleId);

        // Initial focus is inside the modal
        expect(modal.contains(env.doc.activeElement)).toBe(true);

        // Tab & Shift+Tab stay strictly inside the modal
        const focusables = env.getTabbable(modal);
        expect(focusables.length).toBeGreaterThan(0);
        for (let i = 0; i < focusables.length + 2; i++) {
          env.simulateTab(modal, false);
          expect(modal.contains(env.doc.activeElement)).toBe(true);
        }
        env.simulateTab(modal, true);
        expect(modal.contains(env.doc.activeElement)).toBe(true);

        // Close with Escape / X / Backspace
        env.dispatchWindowKey(closeKey.key, { code: closeKey.code });
        expect(modalVar.isOpen(ui)).toBe(false);
        expect(modal.style.display).toBe('none');

        // Opener stayed connected and received focus back
        expect(trigger.isConnected).toBe(true);
        expect(env.doc.activeElement).toBe(trigger);

        ui.destroy();
      });
    }
  }

  it('does not close Options on Enter/Space and does not hijack Backspace/X while typing in Save Data textarea', async () => {
    const ui = new TitleScreenUI('modal-container', SAMPLE_PREVIEW);
    await ui.unlockGate();

    const optionsTrigger = env.doc.getElementById('title-opt-options') as FocusableMockElement;
    optionsTrigger.focus();
    optionsTrigger.click();
    await Promise.resolve();
    expect(ui.isOptionsModalOpen()).toBe(true);

    // Pressing Space or Enter in Options modal must NOT close it globally
    env.dispatchWindowKey(' ', { code: 'Space' });
    env.dispatchWindowKey('Enter', { code: 'Enter' });
    expect(ui.isOptionsModalOpen()).toBe(true);

    // Updating an option keeps the opener button connected and restores focus on close
    env.doc.getElementById('title-options-modal')!.querySelector('#opt-battle-anim-btn')!.click();
    env.dispatchWindowKey('Escape', { code: 'Escape' });
    expect(ui.isOptionsModalOpen()).toBe(false);
    expect(optionsTrigger.isConnected).toBe(true);
    expect(env.doc.activeElement).toBe(optionsTrigger);

    // Save Data textarea typing: Backspace and X must NOT close the modal
    const saveTrigger = env.doc.getElementById('title-opt-save-data') as FocusableMockElement;
    saveTrigger.focus();
    saveTrigger.click();
    await Promise.resolve();
    expect(ui.isSaveModalOpen()).toBe(true);

    const textarea = env.doc.getElementById('title-save-modal')!.querySelector('#title-save-import-textarea') as FocusableMockElement;
    textarea.focus();
    const bsEvt = env.dispatchWindowKey('Backspace', { code: 'Backspace', target: textarea });
    const xEvt = env.dispatchWindowKey('x', { code: 'KeyX', target: textarea });
    expect(bsEvt.defaultPrevented).toBe(false);
    expect(xEvt.defaultPrevented).toBe(false);
    expect(ui.isSaveModalOpen()).toBe(true);

    // Escape still closes even from the textarea
    env.dispatchWindowKey('Escape', { code: 'Escape', target: textarea });
    expect(ui.isSaveModalOpen()).toBe(false);
    expect(env.doc.activeElement).toBe(saveTrigger);

    ui.destroy();
  });

  it('injects reduced-motion and coarse-pointer CSS rules covering animations, 44px touch targets and footer hiding', () => {
    const ui = new TitleScreenUI('modal-container', SAMPLE_PREVIEW);
    const styleText = env.doc.getElementById('crystal-title-screen-styles')?.textContent ?? '';

    expect(env.doc.getElementById('title-logo-header')).not.toBeNull();
    expect(env.doc.getElementById('title-footer-bar')).not.toBeNull();
    expect(env.doc.getElementById('title-logo-header')!.style.animation).toBe('');
    expect(env.doc.getElementById('title-unlock-gate')!.style.animation).toBe('');

    expect(styleText).toContain('@media (prefers-reduced-motion: reduce)');
    expect(styleText).toContain('#title-screen-root .crystal-particle');
    expect(styleText).toContain('#title-logo-header');
    expect(styleText).toContain('#title-unlock-gate');
    expect(styleText).toContain('animation: none;');

    expect(styleText).toContain('@media (pointer: coarse)');
    expect(styleText).toContain('#title-footer-bar');
    expect(styleText).toContain('#title-options-modal input[type="range"]');
    expect(styleText).toContain('#title-options-modal button');
    expect(styleText).toContain('#title-save-modal button');
    expect(styleText).toContain('#title-overwrite-modal button');
    expect(styleText).toContain('min-height: 44px !important');

    ui.destroy();
  });

  it('renders the start prompt as a plain, accessible button for both keyboard and touch pointers', async () => {
    const win = globalThis.window as { matchMedia?: (q: string) => { matches: boolean } };
    const origMatchMedia = win.matchMedia;
    const container = env.doc.getElementById('modal-container')!;

    try {
      const variants = [
        { coarse: false, expectedLabel: 'PRESS START' },
        { coarse: true, expectedLabel: 'TAP TO START' },
      ];

      for (const { coarse, expectedLabel } of variants) {
        container.children.length = 0;
        win.matchMedia = (query: string) => ({
          matches: query.includes('pointer: coarse') ? coarse : false,
        });

        const ui = new TitleScreenUI('modal-container', null);
        const gate = container.querySelector('#title-unlock-gate') as FocusableMockElement | null;
        expect(gate).not.toBeNull();
        expect(gate!.tagName.toUpperCase()).toBe('BUTTON');
        expect(gate!.type).toBe('button');
        expect(gate!.textContent).toBe(expectedLabel);
        expect(gate!.textContent).not.toMatch(/⚡/);
        expect(gate!.style.background).toBe('transparent');
        expect(gate!.style.border).toBe('none');
        expect(gate!.style.boxShadow).toBe('none');
        expect(gate!.style.minHeight).toBe('44px');
        expect(gate!.style.width).toBe('fit-content');
        expect(gate!.style.display).toBe('inline-flex');
        ui.destroy();
      }
    } finally {
      win.matchMedia = origMatchMedia;
    }
  });

  it('allows Tab to reach the start prompt button without unlocking early, and shows yellow focus ring CSS', () => {
    const container = env.doc.getElementById('modal-container')!;
    const onUnlockAudio = vi.fn();
    const ui = new TitleScreenUI('modal-container', null, undefined, {
      onUnlockAudio,
      onContinue: vi.fn(),
      onNewGame: vi.fn(),
    });
    const root = container.querySelector('#title-screen-root') as FocusableMockElement | null;
    const gate = container.querySelector('#title-unlock-gate') as FocusableMockElement | null;
    expect(root).not.toBeNull();
    expect(gate).not.toBeNull();

    // Shift alone must pass through without unlocking
    const shiftEvt = env.dispatchWindowKey('Shift', { code: 'ShiftLeft' });
    expect(shiftEvt.defaultPrevented).toBe(false);
    expect(ui.isGateUnlocked()).toBe(false);

    // Tab moves focus onto the real button without unlocking early
    const tabEvt = env.simulateTab(root!);
    expect(tabEvt.defaultPrevented).toBe(false);
    expect(ui.isGateUnlocked()).toBe(false);
    expect(onUnlockAudio).not.toHaveBeenCalled();
    expect(env.doc.activeElement).toBe(gate);

    const styleText = env.doc.getElementById('crystal-title-screen-styles')?.textContent ?? '';
    expect(styleText).toContain('#title-unlock-gate:focus-visible');
    expect(styleText).toContain('outline: 2px solid #FFD028');
    expect(styleText).toContain('opacity: 0.6');
    expect(styleText).toContain('@media (prefers-reduced-motion: reduce)');
    expect(styleText).toContain('animation: none;');

    ui.destroy();
  });

  it('starts the game and unlocks audio on Enter, Space, any key, button click, and backdrop click', async () => {
    const container = env.doc.getElementById('modal-container')!;
    const triggers: Array<{ name: string; run: (root: FocusableMockElement, gate: FocusableMockElement) => void }> = [
      {
        name: 'Enter on focused button',
        run: (_root, gate) => {
          gate.focus();
          env.dispatchWindowKey('Enter', { code: 'Enter', target: gate });
        },
      },
      {
        name: 'Space on focused button',
        run: (_root, gate) => {
          gate.focus();
          env.dispatchWindowKey(' ', { code: 'Space', target: gate });
        },
      },
      {
        name: 'Any key (KeyA)',
        run: () => {
          env.dispatchWindowKey('a', { code: 'KeyA' });
        },
      },
      {
        name: 'Click on prompt button',
        run: (_root, gate) => {
          gate.click();
        },
      },
      {
        name: 'Click/tap anywhere on title screen root',
        run: (root) => {
          root.click();
        },
      },
    ];

    for (const trigger of triggers) {
      container.children.length = 0;
      const onUnlockAudio = vi.fn();
      const ui = new TitleScreenUI('modal-container', null, undefined, {
        onUnlockAudio,
        onContinue: vi.fn(),
        onNewGame: vi.fn(),
      });
      const root = container.querySelector('#title-screen-root') as FocusableMockElement | null;
      const gate = container.querySelector('#title-unlock-gate') as FocusableMockElement | null;
      expect(root).not.toBeNull();
      expect(gate).not.toBeNull();

      trigger.run(root!, gate!);
      await Promise.resolve();

      expect(ui.isGateUnlocked(), trigger.name).toBe(true);
      expect(onUnlockAudio, trigger.name).toHaveBeenCalledTimes(1);
      expect(gate!.style.display, trigger.name).toBe('none');
      ui.destroy();
    }
  });

  it('maintains at least 4.5:1 WCAG contrast for the prompt text at every gradient stop and blink opacity', () => {
    const styleText = env.doc.getElementById('crystal-title-screen-styles')?.textContent
      ?? (() => {
        const ui = new TitleScreenUI('modal-container', null);
        const css = env.doc.getElementById('crystal-title-screen-styles')?.textContent ?? '';
        ui.destroy();
        return css;
      })();

    const blinkMatch = styleText.match(/@keyframes\s+crystalBlinkPrompt\s*\{([\s\S]*?)\n\s*\}/);
    expect(blinkMatch).not.toBeNull();
    const opacities = [...blinkMatch![1].matchAll(/opacity:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    expect(opacities.length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...opacities)).toBeGreaterThanOrEqual(0.6);

    const srgb = (c: number) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const lum = (rgb: [number, number, number]) => 0.2126 * srgb(rgb[0]) + 0.7152 * srgb(rgb[1]) + 0.0722 * srgb(rgb[2]);
    const contrast = (a: [number, number, number], b: [number, number, number]) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const blend = (fg: [number, number, number], bg: [number, number, number], alpha: number): [number, number, number] => [
      Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
      Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
      Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
    ];

    const fg: [number, number, number] = [248, 250, 252]; // #f8fafc
    const stops: Array<[string, [number, number, number]]> = [
      ['#090d16', [9, 13, 22]],
      ['#0f172a', [15, 23, 42]],
      ['#1e1b4b', [30, 27, 75]],
    ];
    for (const [name, bg] of stops) {
      for (const opacity of opacities) {
        expect(contrast(blend(fg, bg, opacity), bg), `${name} @ opacity ${opacity}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
