/**
 * @fileoverview Dataset-wide Waterfall gate helper.
 * Original: `scripts/pokecrystal_raw/data__tilesets__cave_collision.asm` (`WATERFALL`)
 * and `maps__MountMortar1FOutside.blk`, `maps__SilverCaveRoom2.blk`,
 * `maps__TohjoFalls.blk`, `maps__WhirlIslandB2F.blk`.
 * @layer world
 */
import type { MapData } from '../types/game';

export interface WaterfallRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Exact canonical COLL_WATERFALL tile rectangles across all maps. */
export const WATERFALL_RECTS_BY_MAP: Readonly<Record<string, readonly WaterfallRect[]>> = {
  mount_mortar_1f_outside: [{ x0: 16, y0: 18, x1: 23, y1: 23 }],
  silver_cave_room_2: [
    { x0: 4, y0: 0, x1: 7, y1: 5 },
    { x0: 18, y0: 10, x1: 21, y1: 13 },
    { x0: 6, y0: 28, x1: 11, y1: 29 },
  ],
  tohjo_falls: [
    { x0: 8, y0: 8, x1: 11, y1: 11 },
    { x0: 18, y0: 6, x1: 23, y1: 9 },
  ],
  whirl_island_b2f: [{ x0: 12, y0: 14, x1: 13, y1: 25 }],
};

export function hasWaterfallTiles(mapId: string): boolean {
  return Object.prototype.hasOwnProperty.call(WATERFALL_RECTS_BY_MAP, mapId);
}

export function isWaterfallTile(mapId: string, x: number, y: number): boolean {
  const rects = WATERFALL_RECTS_BY_MAP[mapId];
  if (!rects) return false;
  for (const r of rects) {
    if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return true;
  }
  return false;
}

/**
 * Applies the Waterfall gate to any map containing canonical WATERFALL tiles.
 * - When `canUseWaterfall` is true, waterfall curtains are passable as water (`3`).
 * - When false, they are blocked (`1`), except the tile currently occupied by
 *   `(playerX, playerY)` so old saves loaded on a waterfall tile are never trapped.
 */
export function applyWaterfallGate(
  map: Pick<MapData, 'id' | 'width' | 'height' | 'collisionGrid'>,
  canUseWaterfall: boolean,
  playerX?: number,
  playerY?: number
): void {
  const rects = WATERFALL_RECTS_BY_MAP[map.id];
  if (!rects) return;
  const value = canUseWaterfall ? 3 : 1;
  for (const r of rects) {
    const minY = Math.max(0, r.y0);
    const maxY = Math.min(map.height - 1, r.y1);
    const minX = Math.max(0, r.x0);
    const maxX = Math.min(map.width - 1, r.x1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!canUseWaterfall && playerX === x && playerY === y) {
          map.collisionGrid[y * map.width + x] = 3;
          continue;
        }
        map.collisionGrid[y * map.width + x] = value;
      }
    }
  }
}
