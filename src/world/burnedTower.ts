/**
 * @fileoverview Pure TypeScript Burned Tower 1F dynamic hole/ladder tile & warp rules.
 * Mirrors `BurnedTower1FHoleAndLadderCallback` in `scripts/pokecrystal_raw/maps__BurnedTower1F.asm`.
 * @module world/burnedTower
 * @role Burned Tower 1F Floor/Hole/Ladder State Controller
 * @exports hasBurnedTowerHole, hasBurnedTowerLadder, applyBurnedTower1FLayout, isBurnedTower1FWarpActive
 * @layer world
 */

import type { MapData, WarpEvent } from '../types/game';

export const BURNED_TOWER_FLOOR_TILE = 'in_tower_02_02_02_02';
export const BURNED_TOWER_HOLE_TILE = 'in_tower_5e_5e_01_01';
export const BURNED_TOWER_LADDER_DOWN_TILE = 'in_tower_44_45_54_55';

/** (10, 9) — block (10, 8): $32 floor until EVENT_HOLE_IN_BURNED_TOWER, then $25 pit. */
export const BURNED_TOWER_HOLE_X = 10;
export const BURNED_TOWER_HOLE_Y = 9;

/** (7, 15) — block (6, 14): $09 floor until EVENT_RELEASED_THE_BEASTS, then $3a ladder. */
export const BURNED_TOWER_LADDER_X = 7;
export const BURNED_TOWER_LADDER_Y = 15;

/**
 * True once the rival fight has collapsed the floor at (10, 9).
 * Accepts `EVENT_BEAT_BURNED_TOWER_SILVER` for compatibility with existing saves.
 */
export function hasBurnedTowerHole(storyFlags: Set<string>): boolean {
  return (
    storyFlags.has('EVENT_HOLE_IN_BURNED_TOWER') ||
    storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')
  );
}

/**
 * True once the legendary beasts have been released in B1F, revealing the ladder at (7, 15).
 */
export function hasBurnedTowerLadder(storyFlags: Set<string>): boolean {
  return (
    storyFlags.has('EVENT_RELEASED_THE_BEASTS') ||
    storyFlags.has('beasts_awakened') ||
    storyFlags.has('burned_tower_beasts_awakened')
  );
}

/**
 * Applies `BurnedTower1FHoleAndLadderCallback` to `burned_tower_1f`:
 * - (10, 9): plain floor until `EVENT_HOLE_IN_BURNED_TOWER`, then hole (`in_tower_5e_5e_01_01`).
 * - (7, 15): plain floor until `EVENT_RELEASED_THE_BEASTS`, then ladder (`in_tower_44_45_54_55`).
 */
export function applyBurnedTower1FLayout(map: MapData, storyFlags: Set<string>): void {
  if (map.id !== 'burned_tower_1f' || !map.tileMap) return;
  map.tileMap[BURNED_TOWER_HOLE_Y * map.width + BURNED_TOWER_HOLE_X] =
    hasBurnedTowerHole(storyFlags) ? BURNED_TOWER_HOLE_TILE : BURNED_TOWER_FLOOR_TILE;
  map.tileMap[BURNED_TOWER_LADDER_Y * map.width + BURNED_TOWER_LADDER_X] =
    hasBurnedTowerLadder(storyFlags) ? BURNED_TOWER_LADDER_DOWN_TILE : BURNED_TOWER_FLOOR_TILE;
}

/**
 * Mirrors Game Boy warp gating on Burned Tower 1F:
 * a warp only fires when the underlying tile is actually a pit or ladder, never on plain floor.
 */
export function isBurnedTower1FWarpActive(
  mapId: string,
  warp: Pick<WarpEvent, 'x' | 'y' | 'targetMapId'>,
  storyFlags: Set<string>
): boolean {
  if (mapId !== 'burned_tower_1f' || warp.targetMapId !== 'burned_tower_b1f') {
    return true;
  }
  if (warp.x === BURNED_TOWER_HOLE_X && warp.y === BURNED_TOWER_HOLE_Y) {
    return hasBurnedTowerHole(storyFlags);
  }
  if (warp.x === BURNED_TOWER_LADDER_X && warp.y === BURNED_TOWER_LADDER_Y) {
    return hasBurnedTowerLadder(storyFlags);
  }
  return false;
}
