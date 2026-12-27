/**
 * @fileoverview Shared pure whirlpool detection and save-flag helpers.
 * @module world/whirlpools
 * @role Canonical whirlpool metatile identification, legacy flag mapping, and clear-state queries
 * @exports WHIRLPOOL_TILE_NAMES, LEGACY_ROUTE_41_WHIRLPOOL_FLAG_BY_COORD, isWhirlpoolTileName, getWhirlpoolFlag, isWhirlpoolCleared
 * @layer world
 */

/**
 * Canonical whirlpool tile names derived from original pokecrystal metatiles.
 * - `jt_32_33_42_43`: top-left quadrant of Johto tileset metatile $07
 *   (`data__tilesets__johto_collision.asm`: `tilecoll WHIRLPOOL, BUOY, WATER, BUOY ; 07`).
 */
export const WHIRLPOOL_TILE_NAMES: ReadonlySet<string> = new Set([
  'jt_32_33_42_43',
]);

/**
 * Backward-compatibility mapping from legacy wrong Route 41 whirlpool save flags
 * (which pointed at the four Whirl Islands cave doors) to the canonical real
 * Route 41 whirlpool tile coordinates (`maps__Route41.blk` metatile $07).
 */
export const LEGACY_ROUTE_41_WHIRLPOOL_FLAG_BY_COORD: ReadonlyMap<string, string> = new Map([
  ['22_12', 'whirlpool_cleared_12_17'], // NW: block (11,6) -> tile (22,12)
  ['42_24', 'whirlpool_cleared_36_19'], // NE: block (21,12) -> tile (42,24)
  ['6_30', 'whirlpool_cleared_12_37'],  // SW: block (3,15) -> tile (6,30)
  ['28_48', 'whirlpool_cleared_36_45'], // SE: block (14,24) -> tile (28,48)
]);

/** Returns true if the given tile name represents a whirlpool obstacle tile. */
export function isWhirlpoolTileName(tileName?: string | null): boolean {
  if (!tileName) return false;
  return WHIRLPOOL_TILE_NAMES.has(tileName) || tileName.includes('whirlpool');
}

/** Returns the canonical story flag key recorded when a whirlpool tile is cleared. */
export function getWhirlpoolFlag(x: number, y: number): string {
  return `whirlpool_cleared_${x}_${y}`;
}

/**
 * Returns true if the whirlpool at `(mapId, x, y)` has been cleared in `storyFlags`,
 * including backward-compatible lookup of legacy Route 41 `whirlpool_cleared_*` flags.
 */
export function isWhirlpoolCleared(
  mapId: string,
  x: number,
  y: number,
  storyFlags: ReadonlySet<string>
): boolean {
  if (storyFlags.has(getWhirlpoolFlag(x, y))) return true;
  if (storyFlags.has(`whirlpool_cleared_${mapId}_${x}_${y}`)) return true;
  if (mapId === 'route_41') {
    const legacyFlag = LEGACY_ROUTE_41_WHIRLPOOL_FLAG_BY_COORD.get(`${x}_${y}`);
    if (legacyFlag && storyFlags.has(legacyFlag)) return true;
  }
  return false;
}
