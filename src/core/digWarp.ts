/**
 * @fileoverview The spot Escape Rope returns to (the original's wDigWarp), saved with the game.
 * @module core/digWarp
 * @exports DigWarp, getDigWarp, setDigWarp
 * @layer core
 */

import type { Direction } from '../types/game';

export interface DigWarp {
  mapId: string;
  x: number;
  y: number;
  direction: Direction;
}

let current: DigWarp | null = null;

export function getDigWarp(): DigWarp | null {
  return current;
}

/** Anything that is not a complete entry (old or damaged saves) clears it. */
export function setDigWarp(warp: DigWarp | null | undefined): void {
  const valid =
    warp &&
    typeof warp.mapId === 'string' &&
    Number.isFinite(warp.x) &&
    Number.isFinite(warp.y) &&
    ['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(warp.direction);
  current = valid ? warp : null;
}
