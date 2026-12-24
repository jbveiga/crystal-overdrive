/**
 * @fileoverview Goldenrod Underground Switch Room shutter doors.
 * Original: `scripts/pokecrystal_raw/maps__GoldenrodUndergroundSwitchRoomEntrances.asm`
 * (`ugdoor_def 1..11`, `Switch1Script`..`EmergencySwitchScript`,
 * `GoldenrodUndergroundSwitchRoomEntrances_UpdateDoors`,
 * `GoldenrodUndergroundSwitchRoomEntrancesUpdateDoorPositionsCallback`).
 * @layer world
 */
import type { MapData } from '../types/game';

export type UndergroundSwitchId = 1 | 2 | 3 | 'EMERGENCY';

export interface UndergroundDoorDef {
  id: number;
  /** Corridor 2x2 block top-left coordinate that toggles between open (0) and closed (1). */
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical';
}

/** Exact 11 shutter doors from `ugdoor_def 1..11`. */
export const UNDERGROUND_DOORS: readonly UndergroundDoorDef[] = [
  { id: 1, x: 16, y: 6, orientation: 'horizontal' },
  { id: 2, x: 10, y: 6, orientation: 'horizontal' },
  { id: 3, x: 2, y: 6, orientation: 'horizontal' },
  { id: 4, x: 2, y: 10, orientation: 'horizontal' },
  { id: 5, x: 10, y: 10, orientation: 'horizontal' },
  { id: 6, x: 16, y: 10, orientation: 'horizontal' },
  { id: 7, x: 12, y: 8, orientation: 'vertical' },
  { id: 8, x: 6, y: 8, orientation: 'vertical' },
  { id: 9, x: 12, y: 12, orientation: 'vertical' },
  { id: 10, x: 6, y: 12, orientation: 'vertical' },
  { id: 11, x: 18, y: 12, orientation: 'vertical' },
] as const;

export const SWITCH_1_FLAG = 'SWITCH_1_ON';
export const SWITCH_2_FLAG = 'SWITCH_2_ON';
export const SWITCH_3_FLAG = 'SWITCH_3_ON';
export const EMERGENCY_SWITCH_FLAG = 'SWITCH_EMERGENCY_ON';

const POS_FLAG_PREFIX = 'UG_SWITCH_POS_';
const FLOOR_TILE = 'in_elite_four_room_01_01_01_01';
const CLOSED_SHUTTER_TILE = 'in_elite_four_room_25_27_35_37';

export function getDoorOpenFlag(doorId: number): string {
  return `EVENT_DOOR_${doorId}_OPEN`;
}

export function getSwitchPosition(storyFlags: ReadonlySet<string>): number {
  for (let p = 0; p <= 7; p++) {
    if (storyFlags.has(`${POS_FLAG_PREFIX}${p}`)) return p;
  }
  return 0;
}

export function setSwitchPosition(storyFlags: Set<string>, pos: number): void {
  for (let p = 0; p <= 7; p++) {
    storyFlags.delete(`${POS_FLAG_PREFIX}${p}`);
  }
  storyFlags.add(`${POS_FLAG_PREFIX}${Math.max(0, Math.min(7, pos))}`);
}

const POSITION_UPDATES: Readonly<Record<number, { open: readonly number[]; close: readonly number[] }>> = {
  0: { open: [], close: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  1: { open: [1, 7, 10], close: [6, 8, 9, 11] },
  2: { open: [2, 8, 9], close: [5, 7, 10, 11] },
  3: { open: [3, 7, 10], close: [4, 8, 9, 11] },
  4: { open: [4, 8, 9], close: [3, 7, 10, 11] },
  5: { open: [5, 7, 10], close: [2, 8, 9, 11] },
  6: { open: [6, 8, 9, 11], close: [1, 7, 10] },
  7: { open: [3, 5, 6, 8, 9, 11], close: [1, 2, 4, 7, 10] },
};

/**
 * Toggles one of the 4 switches exactly as in `Switch1Script`..`EmergencySwitchScript`.
 * Returns `{ wasOn, isOn, position }`.
 */
export function toggleUndergroundSwitch(
  storyFlags: Set<string>,
  switchId: UndergroundSwitchId
): { wasOn: boolean; isOn: boolean; position: number } {
  let pos = getSwitchPosition(storyFlags);
  let wasOn = false;

  if (switchId === 1) {
    wasOn = storyFlags.has(SWITCH_1_FLAG);
    if (wasOn) {
      storyFlags.delete(SWITCH_1_FLAG);
      pos -= 1;
    } else {
      storyFlags.add(SWITCH_1_FLAG);
      pos += 1;
    }
  } else if (switchId === 2) {
    wasOn = storyFlags.has(SWITCH_2_FLAG);
    if (wasOn) {
      storyFlags.delete(SWITCH_2_FLAG);
      pos -= 2;
    } else {
      storyFlags.add(SWITCH_2_FLAG);
      pos += 2;
    }
  } else if (switchId === 3) {
    wasOn = storyFlags.has(SWITCH_3_FLAG);
    if (wasOn) {
      storyFlags.delete(SWITCH_3_FLAG);
      pos -= 3;
    } else {
      storyFlags.add(SWITCH_3_FLAG);
      pos += 3;
    }
  } else {
    wasOn = storyFlags.has(EMERGENCY_SWITCH_FLAG);
    if (wasOn) {
      storyFlags.delete(EMERGENCY_SWITCH_FLAG);
      storyFlags.delete(SWITCH_1_FLAG);
      storyFlags.delete(SWITCH_2_FLAG);
      storyFlags.delete(SWITCH_3_FLAG);
      pos = 0;
    } else {
      storyFlags.add(EMERGENCY_SWITCH_FLAG);
      storyFlags.add(SWITCH_1_FLAG);
      storyFlags.add(SWITCH_2_FLAG);
      storyFlags.add(SWITCH_3_FLAG);
      pos = 7;
    }
  }

  const update = POSITION_UPDATES[pos] ?? POSITION_UPDATES[0];
  for (const d of update.open) storyFlags.add(getDoorOpenFlag(d));
  for (const d of update.close) storyFlags.delete(getDoorOpenFlag(d));

  // Original `.EmergencyPosition` resets `wUndergroundSwitchPositions` back to 6 afterwards.
  const finalPos = pos === 7 ? 6 : pos;
  setSwitchPosition(storyFlags, finalPos);

  return { wasOn, isOn: !wasOn, position: finalPos };
}

/**
 * Applies `EVENT_DOOR_1_OPEN..EVENT_DOOR_11_OPEN` to the map collision grid and tileMap.
 */
export function applyUndergroundSwitchDoors(
  map: Pick<MapData, 'width' | 'collisionGrid' | 'tileMap'>,
  storyFlags: ReadonlySet<string>
): void {
  if (!map.collisionGrid || !map.width) return;
  for (const door of UNDERGROUND_DOORS) {
    const isOpen = storyFlags.has(getDoorOpenFlag(door.id));
    const col = isOpen ? 0 : 1;
    const tile = isOpen ? FLOOR_TILE : CLOSED_SHUTTER_TILE;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const idx = (door.y + dy) * map.width + (door.x + dx);
        map.collisionGrid[idx] = col;
        if (map.tileMap) map.tileMap[idx] = tile;
      }
    }
  }
}
