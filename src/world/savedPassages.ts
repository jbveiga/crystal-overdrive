/**
 * @fileoverview Passages opened by story events that a save can be standing in.
 * Reopened before the boot spawn is checked, so the player is not moved away.
 * @layer world
 */
import type { MapData } from '../types/game';
import { restoreBlackthornGymBridgeUnder } from './blackthornGymBridges';
import { openRadioTowerShutter } from './radioTowerShutter';

export function reopenSavedPassage(mapId: string, map: MapData, playerX: number, playerY: number): void {
  // A save inside the 3F shutter column (x 15) can only have been made with the shutter open.
  if (mapId === 'radio_tower_3f' && playerX === 15) openRadioTowerShutter(map);
  if (mapId === 'blackthorn_gym_1f') restoreBlackthornGymBridgeUnder(map, playerX, playerY);
}
