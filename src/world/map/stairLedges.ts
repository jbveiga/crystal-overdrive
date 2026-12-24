/**
 * @fileoverview Hop tiles the player walks over as plain floor.
 *
 * In the original a HOP_* tile is ordinary land, and `.TryStep` runs before `.TryJump`
 * (engine/overworld/player_movement.asm): the player only hops when the step is blocked.
 * The engine's ledge values (4..9) are never walkable, which matches wherever a wall is
 * behind the hop tile. The top of the Dance Theater's two side stairs is the only HOP_*
 * tile in the game with floor behind it (tests/world/danceTheaterStage.test.ts derives
 * this from the original blocks of every map).
 */
import type { MapData } from '../../types/map';

export const STAIR_LEDGES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  dance_theater: [[1, 3], [10, 3]],
};

/** Turns a map's stair-top hop cells into floor. The map JSON keeps the original HOP value. */
export function openStairLedges(map: MapData): void {
  for (const [x, y] of STAIR_LEDGES[map.id] ?? []) map.collisionGrid[y * map.width + x] = 0;
}
