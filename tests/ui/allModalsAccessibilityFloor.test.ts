import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MockElement } from '../helpers/MockDomEnv';
import {
  UI_ROOT, discoverDialogSourceFiles, installEnhancedDom, isFocusable, collectVisibleFocusables, isDescendantOrSelf,
  resolveAccessibleName, auditRenderedTypographyAndContrast, pressKey, parseColor, alphaBlend, contrastRatio,
  relativeLuminance, DEFAULT_DARK_BG, REPO_ROOT, type FocusableMockDoc,
} from '../helpers/modalA11yHelpers';
import { MODAL_CASES } from '../helpers/modalA11yCases';

describe('All modals accessibility floor matrix (built from real src/ui/ dialog list)', () => {
  let doc: FocusableMockDoc;
  let keyListeners: Function[];

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installEnhancedDom();
    doc = env.doc;
    keyListeners = env.keyListeners;
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('covers 100% of real role="dialog" source files in src/ui/', () => {
    const discovered = discoverDialogSourceFiles(UI_ROOT);
    const covered = new Set(MODAL_CASES.map((c) => c.sourceFile));
    const missing = [...discovered].filter((f) => !covered.has(f)).sort();
    expect(missing, `Uncovered dialog source files: ${missing.join(', ')}`).toEqual([]);
  });

  it.each(MODAL_CASES)('$label: role, name, focus trap, Escape/close, 11px+, 4.5:1 contrast', (c) => {
    const container = c.containerId === 'body' ? doc.body : doc.getElementById(c.containerId)!;

    const opener = doc.createElement('button') as MockElement;
    opener.id = 'a11y-opener-btn';
    opener.textContent = 'OPEN';
    doc.body.appendChild(opener);

    const outside = doc.createElement('button') as MockElement;
    outside.id = 'a11y-outside-btn';
    outside.textContent = 'OUTSIDE';
    doc.body.appendChild(outside);

    (opener as any).focus();
    expect(doc.activeElement).toBe(opener);

    const handle = c.open(doc, keyListeners);
    if (c.flushTimers) vi.advanceTimersByTime(5);
    expect(handle.isOpen(), `${c.label} should open`).toBe(true);

    const root = container.querySelector(`#${c.dialogId}`) || doc.getElementById(c.dialogId);
    expect(root, `${c.label}: missing #${c.dialogId}`).not.toBeNull();
    const dialog =
      root!.getAttribute('role') === 'dialog'
        ? root!
        : root!.querySelector('.ruins-puzzle-card') ?? root!.querySelector('[role="dialog"]') ?? root!;

    // 1. Dialog role & aria-modal
    expect(dialog.getAttribute('role'), `${c.label}: role`).toBe('dialog');
    expect(dialog.getAttribute('aria-modal'), `${c.label}: aria-modal`).toBe('true');

    // 2. Accessible name
    const name = resolveAccessibleName(dialog, doc);
    expect(name.length, `${c.label}: accessible name`).toBeGreaterThan(0);

    // 3. Focus moved inside dialog on open
    expect(isDescendantOrSelf(dialog, doc.activeElement), `${c.label}: focus moved inside on open`).toBe(true);

    // 4. Focus trap: Tab and Shift+Tab never leave the dialog
    const focusables = collectVisibleFocusables(dialog);
    if (c.customTabRerender) {
      const currentDialog = () =>
        (container.querySelector(`#${c.dialogId}`) || doc.getElementById(c.dialogId))!;
      const tabFwd = pressKey(keyListeners, 'Tab');
      expect(tabFwd.defaultPrevented, `${c.label}: Tab forward trapped`).toBe(true);
      expect(isDescendantOrSelf(currentDialog(), doc.activeElement), `${c.label}: Tab stays inside dialog`).toBe(true);
      const tabBack = pressKey(keyListeners, 'Tab', { shiftKey: true });
      expect(tabBack.defaultPrevented, `${c.label}: Shift+Tab trapped`).toBe(true);
      expect(isDescendantOrSelf(currentDialog(), doc.activeElement), `${c.label}: Shift+Tab stays inside dialog`).toBe(true);
    } else if (focusables.length >= 2) {
      (focusables[focusables.length - 1] as any).focus();
      const tabFwd = pressKey(keyListeners, 'Tab');
      expect(tabFwd.defaultPrevented, `${c.label}: Tab forward wraps`).toBe(true);
      expect(doc.activeElement, `${c.label}: Tab forward lands on first`).toBe(focusables[0]);

      (focusables[0] as any).focus();
      const tabBack = pressKey(keyListeners, 'Tab', { shiftKey: true });
      expect(tabBack.defaultPrevented, `${c.label}: Shift+Tab wraps`).toBe(true);
      expect(doc.activeElement, `${c.label}: Shift+Tab lands on last`).toBe(focusables[focusables.length - 1]);
    } else if (focusables.length === 1) {
      (focusables[0] as any).focus();
      const tabRes = pressKey(keyListeners, 'Tab');
      expect(tabRes.defaultPrevented, `${c.label}: single-focusable Tab trapped`).toBe(true);
      expect(doc.activeElement).toBe(focusables[0]);
    } else {
      const tabRes = pressKey(keyListeners, 'Tab');
      expect(tabRes.defaultPrevented, `${c.label}: zero-focusable Tab trapped`).toBe(true);
      expect(isDescendantOrSelf(dialog, doc.activeElement)).toBe(true);
    }

    // 5. Typography >= 11px and explicit contrast >= 4.5:1 on rendered dialog DOM
    const { fontFailures, contrastFailures } = auditRenderedTypographyAndContrast(dialog);
    expect(fontFailures, `${c.label} font-size < 11px: ${fontFailures.join('; ')}`).toEqual([]);
    expect(contrastFailures, `${c.label} contrast < 4.5:1: ${contrastFailures.join('; ')}`).toEqual([]);

    // 6. Escape close + focus return (where cancellable)
    const expectedOpener = handle.expectedOpener ? handle.expectedOpener() : opener;
    if (c.nonCancellable) {
      handle.closeAlternative?.();
      expect(handle.isOpen(), `${c.label}: closed via confirm`).toBe(false);
      expect(doc.activeElement, `${c.label}: focus returned to opener`).toBe(expectedOpener);
    } else if (!c.skipEscape) {
      const esc = pressKey(keyListeners, 'Escape', { code: 'Escape', target: doc.body });
      if (handle.closeWithEscape) handle.closeWithEscape(esc);
      expect(handle.isOpen(), `${c.label}: Escape closes`).toBe(false);
      expect(doc.activeElement, `${c.label}: focus returned to opener`).toBe(expectedOpener);
    }
  });

  it('covers CSS and animated modal JS with prefers-reduced-motion', () => {
    const files = [
      'index.html',
      'src/ui/styles/globalNeoKantoStyles.ts',
      'src/ui/title/TitleScreenStyles.ts',
      'src/ui/SlotMachineUI.ts',
      'src/ui/CardFlipUI.ts',
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      expect(
        /prefers-reduced-motion\s*:\s*reduce/i.test(content) || /\bprefersReducedMotion\s*\(/.test(content),
        `${rel} must honor prefers-reduced-motion`
      ).toBe(true);
    }
  });
});
