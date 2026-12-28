/**
 * @fileoverview Shared back-key predicate for Start Menu and its sub-screens.
 * Original Pokémon Crystal exits start-menu screens on B (mapped to X / Backspace) or Escape.
 * @module ui/menuBackKeys
 * @layer ui
 */

/** Returns true for the three shared back keys: Escape, X, and Backspace. */
export function isMenuBackKey(e: KeyboardEvent): boolean {
  const { key, code } = e;
  return (
    key === 'Escape' ||
    code === 'Escape' ||
    code === 'KeyX' ||
    key === 'x' ||
    key === 'X' ||
    key === 'Backspace' ||
    code === 'Backspace'
  );
}

/** Attaches a window keydown listener and returns a cleanup callback. */
export function bindMenuBackKeyListener(handler: (e: KeyboardEvent) => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
  window.addEventListener('keydown', handler);
  return () => {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', handler);
    }
  };
}
