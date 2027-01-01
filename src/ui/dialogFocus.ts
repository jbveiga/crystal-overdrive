/**
 * @fileoverview Shared focus-trap and focus-restore helper for modal dialogs.
 * @module ui/dialogFocus
 * @role Dialog Focus Trap Helper
 * @exports DialogFocusTrap, DialogFocusScope, trapDialogFocus, bindActivateKeys
 * @layer ui
 */

interface FocusableLike {
  tagName?: string;
  disabled?: boolean;
  isConnected?: boolean;
  style?: { display?: string; visibility?: string };
  children?: ArrayLike<FocusableLike>;
  getAttribute?: (name: string) => string | null;
  setAttribute?: (name: string, value: string) => void;
  focus?: () => void;
}

export interface DialogFocusTrap {
  release: (options?: { restoreFocus?: boolean }) => void;
}

function isHidden(el: FocusableLike): boolean {
  return el.style?.display === 'none' || el.style?.visibility === 'hidden';
}

function isFocusable(el: FocusableLike): boolean {
  if (el.disabled) return false;
  if (el.getAttribute?.('disabled') !== null && el.getAttribute?.('disabled') !== undefined) {
    return false;
  }
  if (typeof el.focus !== 'function') return false;

  const tag = (el.tagName || '').toUpperCase();
  const tabIndexAttr = el.getAttribute?.('tabindex');
  if (tabIndexAttr !== null && tabIndexAttr !== undefined) {
    const parsed = Number.parseInt(tabIndexAttr, 10);
    if (!Number.isNaN(parsed)) {
      return parsed >= 0;
    }
  }

  if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
    return true;
  }
  if ((tag === 'A' || tag === 'AREA') && el.getAttribute?.('href') !== null && el.getAttribute?.('href') !== undefined) {
    return true;
  }
  return false;
}

function collectFocusableDescendants(root: FocusableLike, out: FocusableLike[] = []): FocusableLike[] {
  const children = root.children;
  if (!children) return out;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child || isHidden(child)) continue;
    if (isFocusable(child)) {
      out.push(child);
    }
    collectFocusableDescendants(child, out);
  }
  return out;
}

function safeFocus(el: FocusableLike | null | undefined): void {
  if (!el || typeof el.focus !== 'function') return;
  try {
    el.focus();
  } catch {
    // Ignore focus errors in detached or mock DOM environments.
  }
}

/** Makes Enter or Space on a role="button" element do what a click does. */
export function bindActivateKeys(el: HTMLElement): void {
  el.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.target && e.target !== el) return;
    if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      el.click();
    }
  });
}

/**
 * Moves focus into `dialog`, traps Tab/Shift+Tab inside it, and returns a handle
 * that removes the listener and restores focus to the previously active element.
 */
export function trapDialogFocus(dialog: HTMLElement, options?: { moveFocus?: boolean }): DialogFocusTrap {
  const doc = typeof document !== 'undefined' ? document : null;
  const previousFocus = (doc?.activeElement as FocusableLike | null) ?? null;

  const dialogLike = dialog as unknown as FocusableLike;
  const initialFocusables = collectFocusableDescendants(dialogLike);
  if (options?.moveFocus === false) {
    // Re-render of an already focused dialog: keep focus where the player left it.
  } else if (initialFocusables.length > 0) {
    safeFocus(initialFocusables[0]);
  } else {
    if (dialogLike.getAttribute?.('tabindex') === null) {
      dialogLike.setAttribute?.('tabindex', '-1');
    }
    safeFocus(dialogLike);
  }

  let released = false;
  const onKeyDown = (e: KeyboardEvent) => {
    if (released) return;
    if (e.key !== 'Tab' && e.code !== 'Tab') return;
    const focusables = collectFocusableDescendants(dialogLike);
    if (focusables.length === 0) {
      e.preventDefault?.();
      safeFocus(dialogLike);
      return;
    }
    if (focusables.length === 1) {
      e.preventDefault?.();
      safeFocus(focusables[0]);
      return;
    }

    const active = (doc?.activeElement as FocusableLike | null) ?? null;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey) {
      if (!active || active === first || !focusables.includes(active)) {
        e.preventDefault?.();
        safeFocus(last);
      }
    } else if (!active || active === last || !focusables.includes(active)) {
      e.preventDefault?.();
      safeFocus(first);
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', onKeyDown);
  }

  return {
    release(options?: { restoreFocus?: boolean }): void {
      if (released) return;
      released = true;
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', onKeyDown);
      }
      if (options?.restoreFocus === false) return;
      if (previousFocus && (typeof previousFocus.isConnected !== 'boolean' || previousFocus.isConnected)) {
        safeFocus(previousFocus);
      }
    },
  };
}

/**
 * For modals that rebuild their DOM on every render: remembers the opener once,
 * moves focus in on the first `attach`, keeps the Tab trap on the newest dialog
 * element, and puts focus back on the opener at `close`.
 */
export class DialogFocusScope {
  private opener: FocusableLike | null = null;
  private trap: DialogFocusTrap | null = null;
  private active = false;

  /** Call before the first render, while the opener still has focus. */
  begin(): void {
    this.trap?.release({ restoreFocus: false });
    this.trap = null;
    this.opener = (typeof document !== 'undefined' ? (document.activeElement as FocusableLike | null) : null) ?? null;
    this.active = false;
  }

  /** Call after each render with the freshly built dialog element. */
  attach(dialog: HTMLElement): void {
    this.trap?.release({ restoreFocus: false });
    this.trap = trapDialogFocus(dialog, { moveFocus: !this.active });
    this.active = true;
  }

  close(): void {
    this.trap?.release({ restoreFocus: false });
    this.trap = null;
    this.active = false;
    const opener = this.opener;
    this.opener = null;
    if (opener && (typeof opener.isConnected !== 'boolean' || opener.isConnected)) safeFocus(opener);
  }
}
