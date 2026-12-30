/**
 * @fileoverview Burned Tower 1F Eusine entry cutscene (`BurnedTower1FMeetEusineScript` in `maps/BurnedTower1F.asm`).
 * @module world/BurnedTowerEusineCutscene
 * @layer world
 */

import { ScriptedWalk } from './ScriptedWalk';
import type { Direction } from '../types/game';
import type { StoryCutsceneContext } from './StoryCutscenes';

export const BURNED_TOWER_EUSINE_MET_FLAG = 'EVENT_MET_EUSINE_BURNED_TOWER';

/** Exact path of `BurnedTower1FEusineMovement` from `(12, 12)` to `(9, 14)`. */
export const BURNED_TOWER_EUSINE_PATH: readonly Direction[] = ['DOWN', 'LEFT', 'LEFT', 'LEFT', 'DOWN'];

export const BURNED_TOWER_EUSINE_TARGET = { x: 9, y: 14 } as const;

export const BURNED_TOWER_EUSINE_INTRO = (playerName: string): string[] => [
  "EUSINE: My name's EUSINE.",
  "I'm on the trail of a POKéMON named SUICUNE.",
  'And you are…?',
  `${playerName}? Glad to meet you!`,
  'I heard rumors that SUICUNE is in this BURNED TOWER, so I came to look.',
  'But where exactly could it be?',
];

export function shouldTriggerBurnedTowerEusineIntro(storyFlags: ReadonlySet<string>): boolean {
  return (
    !storyFlags.has(BURNED_TOWER_EUSINE_MET_FLAG) &&
    !storyFlags.has('EVENT_RELEASED_THE_BEASTS') &&
    !storyFlags.has('beasts_awakened') &&
    !storyFlags.has('EVENT_RIVAL_BURNED_TOWER') &&
    !storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')
  );
}

export async function triggerBurnedTowerEusineIntro(ctx: StoryCutsceneContext): Promise<void> {
  if (!shouldTriggerBurnedTowerEusineIntro(ctx.storyFlags)) return;
  const eusine = ctx.npcsByMap.burned_tower_1f?.find((n) => n.id === 'eusine');
  if (!eusine) return;

  const speaker = eusine.speaker || '🎩 EUSINE';
  const playerName = ctx.playerName || 'GOLD';
  const walkOpts = { speed: ctx.gameClock.playerSpeed, schedule: ctx.schedule };

  ctx.setCutsceneLocked(true);
  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  eusine.direction = 'DOWN';

  let handedOver = false;
  try {
    await ScriptedWalk.showExclamation(eusine, ctx, 450);
    await ScriptedWalk.walkPath(eusine, [...BURNED_TOWER_EUSINE_PATH], walkOpts);
    ctx.overworldHUD.openDialogue(BURNED_TOWER_EUSINE_INTRO(playerName), speaker, () => {
      // moveobject BURNEDTOWER1F_EUSINE, 9, 14
      eusine.x = BURNED_TOWER_EUSINE_TARGET.x;
      eusine.y = BURNED_TOWER_EUSINE_TARGET.y;
      eusine.gridX = BURNED_TOWER_EUSINE_TARGET.x;
      eusine.gridY = BURNED_TOWER_EUSINE_TARGET.y;
      eusine.targetX = BURNED_TOWER_EUSINE_TARGET.x;
      eusine.targetY = BURNED_TOWER_EUSINE_TARGET.y;
      eusine.renderX = BURNED_TOWER_EUSINE_TARGET.x;
      eusine.renderY = BURNED_TOWER_EUSINE_TARGET.y;
      ctx.storyFlags.add(BURNED_TOWER_EUSINE_MET_FLAG);
      ctx.setCutsceneLocked(false);
      void ctx.saveCurrentGame();
    });
    handedOver = true;
  } finally {
    if (!handedOver) {
      ctx.setCutsceneLocked(false);
    }
  }
}
