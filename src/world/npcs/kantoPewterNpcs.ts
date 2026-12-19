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
  };
}
