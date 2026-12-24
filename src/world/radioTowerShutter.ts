/**
 * @fileoverview Radio Tower 3F card key shutter, shared by the key slot and the map-load mutations.
 * Original: `maps/RadioTower3F.asm` changeblock 14,2 $2a (open shutter) and 14,4 $01 (floor).
 * @layer world
 */
import type { MapData } from '../types/game';

export function openRadioTowerShutter(
  map: Pick<MapData, 'width' | 'collisionGrid' | 'tileMap'>
): void {
  const at = (x: number, y: number) => y * map.width + x;
  for (let y = 3; y <= 5; y++) {
    map.collisionGrid[at(15, y)] = 0;
    if (map.tileMap) map.tileMap[at(15, y)] = 'in_radio_tower_01_01_01_01';
  }
  if (map.tileMap) map.tileMap[at(15, 2)] = 'in_radio_tower_11_11_10_10';
}
