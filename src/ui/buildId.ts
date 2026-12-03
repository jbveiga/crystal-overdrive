/**
 * @fileoverview Reads the build tag that the Vite config writes into index.html.
 * @module ui/buildId
 * @role Build Tag Reader
 * @exports getBuildId
 * @layer ui
 */

/** Commit hash and date of the running build; 'dev' when the tag is absent (tests, headless use). */
export function getBuildId(): string {
  if (typeof document === 'undefined') return 'dev';
  return document.querySelector?.('meta[name="build-id"]')?.getAttribute?.('content') || 'dev';
}
