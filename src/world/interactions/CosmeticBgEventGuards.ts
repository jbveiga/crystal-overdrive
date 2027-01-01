/**
 * Small original-accurate bgEvent guards, split out of FieldObstacleDispatcher (line budget).
 * Pure logic, no DOM/Pixi.
 */
import type { FieldObstacleContext } from '../../types/gameContext';

/** TeamRocketBaseB1F security cameras are BGEVENT_UP only (`maps__TeamRocketBaseB1F.asm:774-778`). */
const B1F_CAMERA_TILES = new Set(['24,1', '6,1', '8,15', '22,15', '24,5']);

export function isBlockedB1FCameraFacing(mapId: string, x: number, y: number, direction?: string): boolean {
  return mapId === 'team_rocket_base_b1f' && !!direction && direction !== 'UP' && B1F_CAMERA_TILES.has(`${x},${y}`);
}

const KABUTO_HOLE_TEXT = "There's a big hole\nin the wall!";

/** RuinsOfAlphKabutoChamberWallHoleText (`maps__RuinsOfAlphKabutoChamber.asm:139,235-238`). */
export function handleKabutoWallHole(
  mapId: string,
  x: number,
  y: number,
  ctx: FieldObstacleContext,
  speaker?: string
): boolean {
  if (
    mapId === 'ruins_of_alph_kabuto_chamber' &&
    x === 4 &&
    y === 0 &&
    (ctx.storyFlags.has('EVENT_WALL_OPENED_IN_KABUTO_CHAMBER') || ctx.storyFlags.has('ruins_kabuto_vault_opened'))
  ) {
    ctx.openDialogue([KABUTO_HOLE_TEXT], speaker);
    return true;
  }
  return false;
}
