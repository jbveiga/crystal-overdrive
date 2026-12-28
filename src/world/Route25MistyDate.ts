/**
 * @fileoverview Route 25 Misty's date (`maps/Route25.asm` Route25MistyDate1Script / 2Script):
 * stepping on (42,6) or (42,7) makes the boyfriend run off (big_step DOWN x1 / x2), Misty walk up to
 * the player, speak, then walk away LEFT x5 before she disappears. Same table drives the tests.
 * @module world/Route25MistyDate
 * @layer world
 */

import type { Direction, MapData } from '../types/game';
import type { GridEntity } from './GridPhysics';
import { ScriptedWalk } from './ScriptedWalk';
import { walkOffThenRemove, type WalkOffContext } from './CutsceneWalkOff';

export const ROUTE25_MISTY_ID = 'route_25_misty';
export const ROUTE25_BOYFRIEND_ID = 'route_25_misty_date';
export const MISTY_MET_FLAG = 'EVENT_MET_MISTY_AT_CERULEAN_CAPE';

const rep = (d: Direction, n: number): Direction[] => new Array<Direction>(n).fill(d);

export interface MistyDateVariant {
  /** The coord_event tile (x is always 42). */
  y: number;
  /** Route25MistysDateLeavesMovementN: the boyfriend's big_steps. */
  boyfriendLeaves: Direction[];
  /** Route25MistyApproachesPlayerMovementN. */
  mistyApproaches: Direction[];
  /** Route25MistyLeavesPlayerMovementN followed by Route25MistyLeavesMovement. */
  mistyLeaves: Direction[];
  /** `turnobject PLAYER` before she leaves. */
  playerFaces: Direction;
}

/** Original movement data, verified against scripts/pokecrystal_raw/maps__Route25.asm. */
export const MISTY_DATE_VARIANTS: MistyDateVariant[] = [
  {
    y: 6,
    boyfriendLeaves: rep('DOWN', 1),
    mistyApproaches: [...rep('UP', 3), ...rep('LEFT', 3)],
    mistyLeaves: ['DOWN', 'LEFT', ...rep('LEFT', 5)],
    playerFaces: 'DOWN',
  },
  {
    y: 7,
    boyfriendLeaves: rep('DOWN', 2),
    mistyApproaches: [...rep('UP', 2), ...rep('LEFT', 3)],
    mistyLeaves: ['UP', 'LEFT', ...rep('LEFT', 5)],
    playerFaces: 'UP',
  },
];

export const ROUTE25_MISTY_DATE_PAGES = [
  'Aaaah! Why did you have to show up and ruin my date?!',
  'Do you know what they call people like you? PESTS! You heard me right, pest!',
  '...Wait! Those BADGES you have... Are they JOHTO GYM BADGES?!',
  'If you have eight badges, you must be pretty skilled...',
  "OK, then! Come to CERULEAN GYM! I'll be happy to take you on!",
  "I'm MISTY, the GYM LEADER in CERULEAN!",
];

export interface MistyDateContext extends WalkOffContext {
  player: GridEntity;
  overworldHUD: {
    openDialogue: (pages: string[], speaker?: string, onClose?: () => void) => void;
    showToast?: (msg: string) => void;
  };
  saveCurrentGame: () => void | Promise<void>;
}

/** After the speech: Misty (and a boyfriend still on the map) walk off, then disappear. */
export async function mistyWalksAway(ctx: WalkOffContext, misty: GridEntity, playerAt?: { x: number; y: number }): Promise<void> {
  const variant = MISTY_DATE_VARIANTS.find((v) => misty.x === 43 && misty.y === v.y);
  const steps = variant ? variant.mistyLeaves : rep('LEFT', 5);
  const route = ctx.npcsByMap.route_25 ?? [];
  const boyfriend = route.find((n) => n.id === ROUTE25_BOYFRIEND_ID);
  const exits = [{ npc: misty, steps }];
  if (boyfriend) exits.push({ npc: boyfriend, steps: rep('DOWN', 1) });
  await walkOffThenRemove(ctx, 'route_25', exits, playerAt ? (x, y) => x === playerAt.x && y === playerAt.y : undefined);
}

/** coord_event 42,6 and 42,7 (scene active until Misty has been met). */
export function handleRoute25MistyDateStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: MistyDateContext,
): boolean {
  if (currentMap?.id !== 'route_25' || coord.x !== 42) return false;
  const variant = MISTY_DATE_VARIANTS.find((v) => v.y === coord.y);
  if (!variant || ctx.storyFlags.has(MISTY_MET_FLAG)) return false;
  const misty = (ctx.npcsByMap.route_25 ?? []).find((n) => n.id === ROUTE25_MISTY_ID);
  if (!misty) return false;

  ctx.setCutsceneLocked?.(true);
  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  void runMistyDate(ctx, variant, misty);
  return true;
}

async function runMistyDate(ctx: MistyDateContext, variant: MistyDateVariant, misty: GridEntity): Promise<void> {
  const opts = { speed: ctx.gameClock?.playerSpeed ?? 1, schedule: ctx.schedule };
  try {
    const boyfriend = (ctx.npcsByMap.route_25 ?? []).find((n) => n.id === ROUTE25_BOYFRIEND_ID);
    misty.direction = 'DOWN';
    if (boyfriend) await walkOffThenRemove(ctx, 'route_25', [{ npc: boyfriend, steps: variant.boyfriendLeaves }]);
    ctx.setCutsceneLocked?.(true);
    misty.direction = 'UP';
    await ScriptedWalk.walkPath(misty, variant.mistyApproaches, opts);
    misty.direction = 'LEFT';
    ctx.player.direction = 'RIGHT';
    ctx.overworldHUD.openDialogue(ROUTE25_MISTY_DATE_PAGES, '🏆 MISTY', () => {
      ctx.player.direction = variant.playerFaces;
      // Route25MistyDate: `clearevent EVENT_TRAINERS_IN_CERULEAN_GYM` = Misty is back at her Gym.
      ctx.storyFlags.add(MISTY_MET_FLAG);
      ctx.storyFlags.add('misty_returned_to_gym');
      ctx.overworldHUD.showToast?.('💧 Gym Leader Misty returned to Cerulean Gym!');
      void mistyWalksAway(ctx, misty, { x: ctx.player.x, y: ctx.player.y }).finally(() => {
        ctx.setCutsceneLocked?.(false);
        ctx.player.direction = 'LEFT';
        void ctx.saveCurrentGame();
      });
    });
  } catch (err) {
    ctx.setCutsceneLocked?.(false);
    throw err;
  }
}
