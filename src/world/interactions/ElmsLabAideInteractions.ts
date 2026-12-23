/**
 * @fileoverview Elm's aide Potion scene (SCENE_ELMSLAB_AIDE_GIVES_POTION).
 * Canonical source: scripts/pokecrystal_raw/maps__ElmsLab.asm (AideScript_WalkPotion1/2, AideScript_GivePotion)
 * @module world/interactions/ElmsLabAideInteractions
 * @role Elm Lab Aide Coordinate Trigger
 * @exports handleElmsAidePotionStep, ELMS_AIDE_POTION_FLAG
 * @layer world
 */

import type { MapData } from '../../types/game';
import type { OverworldTickerContext } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { BattleAudio } from '../../audio/BattleAudio';

/** Stands in for the original's `setscene SCENE_ELMSLAB_NOOP` after the gift. */
export const ELMS_AIDE_POTION_FLAG = 'EVENT_GOT_POTION_FROM_ELMS_AIDE';

const AIDE_SPEAKER = '🥼 LAB AIDE';
const AIDE_HOME_X = 2;
const AIDE_ROW_Y = 9;

function placeAide(aide: GridEntity | undefined, x: number, direction: GridEntity['direction']): void {
  if (!aide) return;
  aide.x = aide.gridX = aide.targetX = aide.renderX = x;
  aide.y = aide.gridY = aide.targetY = aide.renderY = AIDE_ROW_Y;
  aide.isMoving = false;
  aide.progress = 0;
  aide.direction = direction;
}

/**
 * coord_event (4,8) / (5,8): pending from the starter choice until the Mystery Egg
 * is delivered (which replaces the scene with the Poké Ball one).
 */
export function handleElmsAidePotionStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: OverworldTickerContext
): boolean {
  if (currentMap?.id !== 'elms_lab') return false;
  if (coord.y !== 8 || (coord.x !== 4 && coord.x !== 5)) return false;
  const { storyFlags, inventory } = ctx;
  if (!inventory) return false;
  if (!storyFlags.has('starter_chosen') && !ctx.playerParty?.some((p) => !p.isEgg)) return false;
  if (storyFlags.has(ELMS_AIDE_POTION_FLAG) || storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM')) return false;

  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'DOWN';

  const labNpcs = ctx.npcsByMap?.elms_lab ?? ctx.getActiveMapNpcs('elms_lab');
  const aide = labNpcs.find((n) => n.id === 'elm_aide');
  placeAide(aide, coord.x, 'UP');

  storyFlags.add(ELMS_AIDE_POTION_FLAG);
  if (!inventory.items) inventory.items = {};
  inventory.items['potion'] = (inventory.items['potion'] || 0) + 1;
  BattleAudio.playOverworldSound('KEY_ITEM');

  ctx.overworldHUD.openDialogue(
    [
      `${ctx.playerName}, I want you to have this for your errand.`,
      `${ctx.playerName} received POTION!`,
      "There are only two of us, so we're always busy.",
    ],
    AIDE_SPEAKER,
    () => {
      placeAide(aide, AIDE_HOME_X, 'DOWN');
      void ctx.saveCurrentGame();
    }
  );
  return true;
}
