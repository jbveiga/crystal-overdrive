/**
 * @fileoverview Missing people and Pokémon of the original Power Plant, Pokémon Fan Club, Route 28 house
 * and Trainer House maps. Positions and text come from the original maps/*.asm files.
 * Pokémon and dolls use the closest overworld sprite the game has.
 * @module world/npcs/originalKantoEastNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createOriginalKantoEastNpcs(): Record<string, GridEntity[]> {
  return {
    pokemon_fan_club: [
      // Gone once the Lost Item is handed over (EVENT_VERMILION_FAN_CLUB_DOLL).
      makeNpc('pokemon_fan_club_clefairy_doll', 2, 4, 'DOWN', 'miltank', 'CLEFAIRY DOLL', ["It's a CLEFAIRY! Huh?", "Oh, right. It's a CLEFAIRY POKé DOLL."], { movementType: 'STILL' }),
      makeNpc('pokemon_fan_club_bayleef', 7, 3, 'DOWN', 'miltank', 'BAYLEEF', ['BAYLEEF: Li liif!'], { movementType: 'STILL' }),
    ],
    // The NPC trade itself (NPC_TRADE_FOREST) is not built; this is its opening line.
    power_plant: [
      makeNpc('power_plant_forest', 5, 5, 'UP', 'fat_man', 'FOREST', ['I collect POKéMON. Do you have DUGTRIO?', 'Want to trade it for my MAGNETON?'], { movementType: 'STILL' }),
    ],
    route_28_steel_wing_house: [
      makeNpc('route_28_steel_wing_house_fearow', 6, 5, 'DOWN', 'farfetchd', 'FEAROW', ['FEAROW: Feero!'], { movementType: 'STILL' }),
    ],
    // The Trainer House opponent waiting downstairs.
    trainer_house_b1f: [
      makeNpc('trainer_house_b1f_chris', 6, 11, 'LEFT', 'boy', 'TRAINER', ['…'], { movementType: 'STILL' }),
    ],
  };
}
