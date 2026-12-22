/**
 * @fileoverview Kanto plain-gift NPC interaction handlers extracted from KantoAndLeagueInteractions.
 * @module world/interactions/KantoPlainGiftInteractions
 * @role Kanto Plain Gift NPC Handlers
 * @exports getKantoPlainGiftInteractions
 * @layer world
 */

import type { NpcInteractionRegistration } from '../../types/gameContext';

/**
 * Plain-gift Kanto NPCs verified against `scripts/pokecrystal_raw/`:
 * - `maps__Route28SteelWingHouse.asm` (`Celebrity`, `EVENT_GOT_TM47_STEEL_WING`, `TM_STEEL_WING`)
 * - `maps__ViridianCity.asm` (`ViridianCityDreamEaterFisher`, `EVENT_GOT_TM42_DREAM_EATER`, `TM_DREAM_EATER`)
 * - `maps__Route2NuggetHouse.asm` (`Route2NuggetHouseFisherScript`, `EVENT_GOT_NUGGET_FROM_GUY`, `NUGGET`)
 *
 * Strict Layer Purity: Zero DOM, zero PixiJS, and zero imports from `../npcs/`.
 */
export function getKantoPlainGiftInteractions(): NpcInteractionRegistration[] {
  return [
    // Route 28 Steel Wing House Celebrity — TM47 Steel Wing (`maps__Route28SteelWingHouse.asm`, `Celebrity`)
    {
      npcIds: ['route_28_celebrity'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc?.speaker || 'CELEBRITY';
        if (ctx.storyFlags.has('EVENT_GOT_TM47_STEEL_WING')) {
          ctx.openDialogue(
            [
              "It's tough being a top celebrity.",
              'Everywhere I go, people chase me.',
              'I just want to be left alone…',
            ],
            speaker
          );
          return true;
        }
        ctx.storyFlags.add('EVENT_GOT_TM47_STEEL_WING');
        ctx.addOverworldItemToInventory('tm47');
        ctx.audioManager?.playSfx?.('sfx_badge_get');
        ctx.openDialogue(
          [
            "Oh, dear. You've found me.",
            "Please don't tell anyone about me.",
            "I'll give you this for keeping my secret. Please?",
            `${ctx.playerName || 'Player'} received TM47 STEEL WING!`,
          ],
          speaker,
          () => {
            ctx.saveCurrentGame?.();
            ctx.showToast?.('📀 Received TM47 STEEL WING!');
          }
        );
        return true;
      },
    },

    // Viridian City Fisher — TM42 Dream Eater (`maps__ViridianCity.asm`, `ViridianCityDreamEaterFisher`)
    {
      npcIds: ['viridian_city_dream_eater_fisher'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc?.speaker || 'FISHER';
        if (ctx.storyFlags.has('EVENT_GOT_TM42_DREAM_EATER')) {
          ctx.openDialogue(
            ['TM42 contains DREAM EATER…', '…Zzzzz…'],
            speaker
          );
          return true;
        }
        ctx.storyFlags.add('EVENT_GOT_TM42_DREAM_EATER');
        ctx.addOverworldItemToInventory('tm42');
        ctx.audioManager?.playSfx?.('sfx_badge_get');
        ctx.openDialogue(
          [
            'Yawn! I must have dozed off in the sun.',
            '…I had this dream about a DROWZEE eating my dream. Weird, huh?',
            "Huh? What's this? Where did this TM come from?",
            'This is spooky! Here, you can have this TM.',
            `${ctx.playerName || 'Player'} received TM42 DREAM EATER!`,
            'TM42 contains DREAM EATER…',
            '…Zzzzz…',
          ],
          speaker,
          () => {
            ctx.saveCurrentGame?.();
            ctx.showToast?.('📀 Received TM42 DREAM EATER!');
          }
        );
        return true;
      },
    },

    // Route 2 Nugget House Fisher — NUGGET (`maps__Route2NuggetHouse.asm`, `Route2NuggetHouseFisherScript`)
    {
      npcIds: ['route_2_nugget_house_fisher'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc?.speaker || 'FISHER';
        if (ctx.storyFlags.has('EVENT_GOT_NUGGET_FROM_GUY')) {
          ctx.openDialogue(
            [
              "That's a NUGGET.",
              "I can't give you any nuggets of wisdom, so that'll have to do!",
            ],
            speaker
          );
          return true;
        }
        ctx.storyFlags.add('EVENT_GOT_NUGGET_FROM_GUY');
        ctx.addOverworldItemToInventory('nugget');
        ctx.audioManager?.playSfx?.('sfx_badge_get');
        ctx.openDialogue(
          [
            "Hi! Wow, I'm glad to see you.",
            "You're the first visitor I've had in a long time.",
            "I'm super-happy! Let me give you a little present.",
            `${ctx.playerName || 'Player'} received NUGGET!`,
          ],
          speaker,
          () => {
            ctx.saveCurrentGame?.();
            ctx.showToast?.('Received NUGGET!');
          }
        );
        return true;
      },
    },
  ];
}
