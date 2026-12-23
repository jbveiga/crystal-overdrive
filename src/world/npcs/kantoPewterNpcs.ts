/**
 * @fileoverview Handcrafted canonical NPCs for Pewter City.
 * @module world/npcs/kantoPewterNpcs
 * @role NPC Definition Module
 * @exports PEWTER_CITY_GRAMPS_TEXT, PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT, createKantoPewterNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

/**
 * Exact canon text from `scripts/pokecrystal_raw/maps__PewterCity.asm` (`PewterCityGrampsText`).
 */
export const PEWTER_CITY_GRAMPS_TEXT: readonly string[] = [
  'Ah, you came all the way out here from JOHTO?',
  'That brings back memories. When I was young, I went to JOHTO to train.',
  'You remind me so much of what I was like as a young man.',
  'Here. I want you to have this item I found in JOHTO.',
];

/**
 * Exact canon text from `scripts/pokecrystal_raw/maps__PewterCity.asm` (`PewterCityGrampsText_GotSilverWing`).
 */
export const PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT: readonly string[] = [
  'Going to new, unknown places and seeing new people…',
  'Those are the joys of travel.',
];

export function createKantoPewterNpcs(): Record<string, GridEntity[]> {
  return {
    pewter_city: [
      makeNpc(
        'pewter_city_gramps_2',
        29,
        17,
        'LEFT',
        'gramps',
        'GRAMPS',
        [...PEWTER_CITY_GRAMPS_TEXT],
        {
          movementType: 'WALK_LEFT_RIGHT',
          wanderRadius: 2,
        }
      ),
    ],
    route_28_steel_wing_house: [
      makeNpc(
        'route_28_celebrity',
        2,
        3,
        'DOWN',
        'cooltrainer_f',
        'CELEBRITY',
        [
          "Oh, dear. You've found me.",
          "Please don't tell anyone about me.",
          "I'll give you this for keeping my secret. Please?",
        ]
      ),
    ],
    viridian_city: [
      makeNpc(
        'viridian_city_dream_eater_fisher',
        6,
        23,
        'DOWN',
        'fisher',
        'FISHER',
        [
          'Yawn! I must have dozed off in the sun.',
          '…I had this dream about a DROWZEE eating my dream. Weird, huh?',
          "Huh? What's this? Where did this TM come from?",
          'This is spooky! Here, you can have this TM.',
        ]
      ),
    ],
    route_2_nugget_house: [
      makeNpc(
        'route_2_nugget_house_fisher',
        2,
        4,
        'DOWN',
        'fisher',
        'FISHER',
        [
          "Hi! Wow, I'm glad to see you.",
          "You're the first visitor I've had in a long time.",
          "I'm super-happy! Let me give you a little present.",
        ]
      ),
    ],
    mount_moon_square: [
      makeNpc(
        'mount_moon_square_rock_1',
        7,
        7,
        'DOWN',
        'boulder',
        '🪨 ROCK',
        ['Maybe a POKéMON can break this.'],
        { action: 'SMASHABLE_ROCK' }
      ),
    ],
  };
}
