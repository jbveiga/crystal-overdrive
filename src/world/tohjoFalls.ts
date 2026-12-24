/**
 * @fileoverview Tohjo Falls Waterfall gate helper.
 * Original: `scripts/pokecrystal_raw/maps__TohjoFalls.asm` and `maps__TohjoFalls.blk`.
 * The west waterfall (x=8..11, y=8..11) and east waterfall (x=18..23, y=6..9) use
 * metatile `in_cave_40_40_40_40` (COLL_WATERFALL) in the original game.
 * @layer world
 */
import type { MapData } from '../types/game';

/** True when (x, y) is one of the two Tohjo Falls waterfall curtains. */
export function isTohjoWaterfallTile(x: number, y: number): boolean {
  const west = x >= 8 && x <= 11 && y >= 8 && y <= 11;
  const east = x >= 18 && x <= 23 && y >= 6 && y <= 9;
  return west || east;
}

/**
 * Applies the Waterfall gate to `tohjo_falls`.
 * - When `canUseWaterfall` is true, both waterfall curtains are passable as water (`3`).
 * - When false, both curtains are blocked (`1`), except the tile currently occupied by
 *   `(playerX, playerY)` so saves loaded on a waterfall tile are never trapped in a wall.
 */
export function applyTohjoFallsWaterfallGate(
  map: Pick<MapData, 'width' | 'height' | 'collisionGrid'>,
  canUseWaterfall: boolean,
  playerX?: number,
  playerY?: number
): void {
  const value = canUseWaterfall ? 3 : 1;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!isTohjoWaterfallTile(x, y)) continue;
      if (!canUseWaterfall && playerX === x && playerY === y) {
        map.collisionGrid[y * map.width + x] = 3;
        continue;
      }
      map.collisionGrid[y * map.width + x] = value;
    }
  }
}
