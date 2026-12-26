/**
 * @fileoverview Route44AndIcePathInteractions domain module implementation.
 * @module world/interactions/Route44AndIcePathInteractions
 * @role Route 44 & Ice Path Cavern Network Interactions Component
 * @exports getRoute44AndIcePathInteractions, handleStrengthBoulderDrop, handleIcePathWaterfallItem, handleBlackthornCityExitPrompt
 * @layer world
 * @sections L1-25: Micro-Header & Imports | L26-90: Boulder Drop Puzzle | L91-140: Waterfall & Blackthorn Exit | L141-175: Registration Factory
 */

import type {
  NpcInteractionHandler,
  NpcInteractionRegistration,
} from '../../types/gameContext';
import { BattleAudio } from '../../audio/BattleAudio';
import { handleStrengthBoulderInteract } from '../strengthBoulders';

/**
 * 1. Ice Path B1F: Strength Boulder Drop Puzzle
 * Delegates to the shared AskStrengthScript handler; boulders fall into their StoneTable holes when walked into.
 */
export const handleStrengthBoulderDrop: NpcInteractionHandler = handleStrengthBoulderInteract;

/**
 * 2. Ice Path 1F: HM07 Waterfall Discovery
 */
export const handleIcePathWaterfallItem: NpcInteractionHandler = (_targetNpc, _currentMap, ctx) => {
  if (ctx.storyFlags.has('EVENT_GOT_HM07_WATERFALL') || ctx.storyFlags.has('has_hm07_waterfall')) {
    ctx.openDialogue(
      ['The spot where the HM ball rested is now empty.'],
      '🔴 ITEM BALL'
    );
    return true;
  }

  ctx.storyFlags.add('EVENT_GOT_HM07_WATERFALL');
  ctx.storyFlags.add('has_hm07_waterfall');
  if (!ctx.inventory.tms.includes('HM07')) {
    ctx.inventory.tms.push('HM07');
  }

  BattleAudio.playOverworldSound('KEY_ITEM');
  ctx.audioManager?.playSfx?.('sfx_badge_get');
  ctx.openDialogue(
    [
      `${ctx.playerName} found HM07 WATERFALL!`,
      `${ctx.playerName} put the HM07 in the TM POCKET.`,
      'HM07 contains WATERFALL! A POKéMON can scale cascading waterfalls with the RISING BADGE!',
    ],
    '🔴 ITEM BALL',
    () => {
      ctx.saveCurrentGame();
      ctx.showToast('🌊 Obtained HM07 Waterfall!');
    }
  );
  return true;
};

/**
 * 3. Ice Path 1F: Blackthorn City Cavern Exit Threshold
 */
export const handleBlackthornCityExitPrompt: NpcInteractionHandler = (_targetNpc, _currentMap, ctx) => {
  ctx.openDialogue(
    [
      'A warm mountain breeze drafts into the cavern from the southern opening.',
      'Beyond lies BLACKTHORN CITY, the mountain redoubt of master dragon tamers!',
    ],
    '🏔️ CAVERN EXIT'
  );
  return true;
};

/**
 * Registers all Route 44 & Ice Path interactions for constant-time O(1) routing.
 */
export function getRoute44AndIcePathInteractions(): NpcInteractionRegistration[] {
  return [
    {
      actions: ['STRENGTH_BOULDER'],
      npcIds: [
        'ice_path_b1f_boulder_1',
        'ice_path_b1f_boulder_2',
        'ice_path_b1f_boulder_3',
        'ice_path_b1f_boulder_4',
      ],
      handler: handleStrengthBoulderDrop,
    },
    {
      actions: ['ICE_PATH_WATERFALL_ITEM'],
      npcIds: ['ice_path_1f_31_7_hm_waterfall'],
      handler: handleIcePathWaterfallItem,
    },
    {
      actions: ['BLACKTHORN_EXIT_EVENT'],
      npcIds: ['ice_path_exit_blackthorn'],
      handler: handleBlackthornCityExitPrompt,
    },
  ];
}
