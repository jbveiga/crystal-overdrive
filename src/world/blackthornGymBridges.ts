/**
 * @fileoverview Blackthorn Gym 1F bridges laid by the boulders that fell from 2F.
 * Original: `maps__BlackthornGym1F.asm` `BlackthornGym1FBouldersCallback`
 * (changeblock 8,2 $3b / 2,4 $3a / 8,6 $3b; `elite_four_room` collision and metatiles).
 * Without them there is no walkable route to Clair.
 * @layer world
 */
import type { MapData } from '../types/game';

type Cell = [dx: number, dy: number, collision: number, tile: string];

const BLOCK_3A: Cell[] = [
  [0, 0, 1, '02_02_02_38'],
  [1, 0, 0, '01_01_01_01'],
  [0, 1, 0, '44_45_46_47'],
  [1, 1, 1, '39_39_02_02'],
];
const BLOCK_3B: Cell[] = [
  [0, 0, 1, '02_5b_02_02'],
  [1, 0, 0, '01_01_01_01'],
  [0, 1, 0, '44_45_46_47'],
  [1, 1, 0, '01_01_01_01'],
];

/** Boulder number -> top-left tile of the block it replaces. */
const BRIDGES: Array<[boulder: number, x: number, y: number, cells: Cell[]]> = [
  [1, 8, 2, BLOCK_3B],
  [2, 2, 4, BLOCK_3A],
  [3, 8, 6, BLOCK_3B],
];

export function applyBlackthornGymBridges(
  map: Pick<MapData, 'width' | 'collisionGrid' | 'tileMap'>,
  storyFlags: ReadonlySet<string>
): void {
  for (const [boulder, x, y, cells] of BRIDGES) {
    if (!storyFlags.has(`EVENT_BOULDER_IN_BLACKTHORN_GYM_${boulder}`)) continue;
    for (const [dx, dy, collision, tile] of cells) {
      const i = (y + dy) * map.width + x + dx;
      map.collisionGrid[i] = collision;
      if (map.tileMap) map.tileMap[i] = `in_elite_four_room_${tile}`;
    }
  }
}

/** A save standing on a bridge proves its boulder fell: lay that bridge before the spawn is checked. */
export function restoreBlackthornGymBridgeUnder(
  map: Pick<MapData, 'width' | 'collisionGrid' | 'tileMap'>,
  playerX: number,
  playerY: number
): void {
  // Only a cell that is solid without its bridge proves anything.
  if (map.collisionGrid[playerY * map.width + playerX] === 0) return;
  const under = BRIDGES.find(([, x, y, cells]) =>
    cells.some(([dx, dy, collision]) => collision === 0 && x + dx === playerX && y + dy === playerY));
  if (under) applyBlackthornGymBridges(map, new Set([`EVENT_BOULDER_IN_BLACKTHORN_GYM_${under[0]}`]));
}
