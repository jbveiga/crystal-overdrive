/**
 * @fileoverview The one rule for which cells hold a tree that HM01 Cut removes.
 * Shared by the field interaction and the save rescue, so both agree.
 * @layer world
 */
import type { MapData } from '../types/game';

export function isCuttableTree(
  map: Pick<MapData, 'id' | 'width' | 'height' | 'collisionGrid' | 'tileMap'>,
  x: number,
  y: number
): boolean {
  if (x < 0 || x >= map.width || y < 0 || y >= map.height || !map.tileMap) return false;
  if (map.id === 'ilex_forest' && x === 8 && y === 25) return true;
  const index = y * map.width + x;
  if (map.collisionGrid[index] !== 1) return false;
  const tile = map.tileMap[index] || '';
  if (tile.startsWith('in_house_') || tile.startsWith('in_tower_')) return false;
  return (
    tile === 'tree_short_0' ||
    tile === 'kt_2d_2e_3d_3e' ||
    tile === 'jt_2d_2e_3d_3e' ||
    tile.includes('13_15_45_1d') ||
    tile.includes('28_39_38_3a') ||
    tile.includes('cut_tree') ||
    tile.includes('cuttable')
  );
}
