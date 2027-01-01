/**
 * @fileoverview Elm's aide Potion scene (SCENE_ELMSLAB_AIDE_GIVES_POTION).
 * Canonical source: scripts/pokecrystal_raw/maps__ElmsLab.asm (AideScript_WalkPotion1/2, AideScript_GivePotion)
 * @module world/interactions/ElmsLabAideInteractions
 * @role Elm Lab Aide Coordinate Trigger
 * @exports handleElmsAidePotionStep, ELMS_AIDE_POTION_FLAG, getElmsAideWalkSteps, resolveElmsAideDialogue
 * @layer world
 */

import type { Direction, MapData } from '../../types/game';
import type { OverworldTickerContext } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { BattleAudio } from '../../audio/BattleAudio';
import { ScriptedWalk, type ScriptedWalkScheduler } from '../ScriptedWalk';

/** Stands in for the original's `setscene SCENE_ELMSLAB_NOOP` after the gift. */
export const ELMS_AIDE_POTION_FLAG = 'EVENT_GOT_POTION_FROM_ELMS_AIDE';

const AIDE_SPEAKER = '🥼 LAB AIDE';
const AIDE_HOME_X = 2;
const AIDE_ROW_Y = 9;

export interface ElmsAideWalkSteps {
  approach: readonly Direction[];
  retreat: readonly Direction[];
}

/**
 * Returns the canonical `ElmsAideScript` dialogue from
 * `scripts/pokecrystal_raw/maps__ElmsLab.asm:516-546` based on story flags.
 */
export function resolveElmsAideDialogue(storyFlags: Set<string>): string[] {
  if (
    storyFlags.has('EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE') ||
    storyFlags.has('togepi_egg_received')
  ) {
    // AideText_AfterTheft
    return [
      '…sigh… That stolen POKéMON.',
      "I wonder how it's doing.",
      'They say a POKéMON raised by a bad person turns bad itself.',
    ];
  }
  if (storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM')) {
    // AideText_ExplainBalls
    return [
      'To add to your POKéDEX, you have to catch POKéMON.',
      'Throw POKé BALLS at wild POKéMON to get them.',
    ];
  }
  if (
    storyFlags.has('EVENT_GOT_MYSTERY_EGG_FROM_MR_POKEMON') ||
    storyFlags.has('HAS_MYSTERY_EGG') ||
    storyFlags.has('mystery_egg_received')
  ) {
    // AideText_TheftTestimony
    return [
      'There was a loud noise outside…',
      'When we went to look, someone stole a POKéMON.',
      "It's unbelievable that anyone would do that!",
      '…sigh… That stolen POKéMON.',
      "I wonder how it's doing.",
      'They say a POKéMON raised by a bad person turns bad itself.',
    ];
  }
  // AideText_AlwaysBusy
  return ["There are only two of us, so we're always busy."];
}

/**
 * Returns the canonical `AideWalksRight1/2` and `AideWalksLeft1/2` step sequences
 * from `scripts/pokecrystal_raw/maps__ElmsLab.asm`.
 */
export function getElmsAideWalkSteps(coordX: 4 | 5): ElmsAideWalkSteps {
  if (coordX === 4) {
    return { approach: ['RIGHT', 'RIGHT'], retreat: ['LEFT', 'LEFT'] };
  }
  return { approach: ['RIGHT', 'RIGHT', 'RIGHT'], retreat: ['LEFT', 'LEFT', 'LEFT'] };
}

function finishAideGivePotion(
  aide: GridEntity | undefined,
  retreatSteps: readonly Direction[],
  ctx: OverworldTickerContext,
  schedule?: ScriptedWalkScheduler
): void {
  const { inventory } = ctx;
  if (inventory) {
    if (!inventory.items) inventory.items = {};
    inventory.items['potion'] = (inventory.items['potion'] || 0) + 1;
  }
  BattleAudio.playOverworldSound('KEY_ITEM');
  ctx.player.direction = 'DOWN';

  const unlock = () => ctx.setCutsceneLocked?.(false);

  ctx.overworldHUD.openDialogue(
    [
      `${ctx.playerName}, I want you to have this for your errand.`,
      `${ctx.playerName} received POTION!`,
      "There are only two of us, so we're always busy.",
    ],
    AIDE_SPEAKER,
    () => {
      const finalize = () => {
        unlock();
        void ctx.saveCurrentGame();
      };
      if (!aide) {
        finalize();
        return;
      }
      const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
      void ScriptedWalk.walkPath(aide, retreatSteps, {
        speed: ctx.gameClock?.playerSpeed,
        isWalkable,
        endDirection: 'DOWN',
        schedule,
      }).then(
        () => finalize(),
        () => {
          ScriptedWalk.snapToTile(aide, AIDE_HOME_X, AIDE_ROW_Y, 'DOWN');
          finalize();
        }
      );
    }
  );
}

/**
 * coord_event (4,8) / (5,8): pending from the starter choice until the Mystery Egg
 * is delivered (which replaces the scene with the Poké Ball one).
 * Walks Elm's aide right (`AideWalksRight1/2`), gives the Potion, then walks him back left (`AideWalksLeft1/2`).
 */
export function handleElmsAidePotionStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: OverworldTickerContext,
  options?: { schedule?: ScriptedWalkScheduler }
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
  ctx.setCutsceneLocked?.(true);
  storyFlags.add(ELMS_AIDE_POTION_FLAG);

  const labNpcs = ctx.npcsByMap?.elms_lab ?? ctx.getActiveMapNpcs('elms_lab');
  const aide = labNpcs.find((n) => n.id === 'elm_aide');
  const { approach, retreat } = getElmsAideWalkSteps(coord.x);

  if (!aide) {
    finishAideGivePotion(undefined, retreat, ctx, options?.schedule);
    return true;
  }

  const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
  void ScriptedWalk.walkPath(aide, approach, {
    speed: ctx.gameClock?.playerSpeed,
    isWalkable,
    endDirection: 'UP',
    schedule: options?.schedule,
  }).then(
    () => finishAideGivePotion(aide, retreat, ctx, options?.schedule),
    () => {
      ScriptedWalk.snapToTile(aide, coord.x, AIDE_ROW_Y, 'UP');
      finishAideGivePotion(aide, retreat, ctx, options?.schedule);
    }
  );
  return true;
}
