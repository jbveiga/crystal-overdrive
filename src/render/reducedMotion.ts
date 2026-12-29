/**
 * Shared reduced-motion preference check for JS-driven animations (PixiJS/GSAP, rAF fades, inline transitions).
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
}
