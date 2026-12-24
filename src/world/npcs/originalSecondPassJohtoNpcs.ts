/**
 * @fileoverview People without a story condition from the original Johto maps that were still missing.
 * Positions, movement and text come from scripts/pokecrystal_raw/maps__*.asm.
 * @module world/npcs/originalSecondPassJohtoNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createOriginalSecondPassJohtoNpcs(): Record<string, GridEntity[]> {
  return {
    azalea_town: [
      makeNpc("azalea_town_youngster_7_9", 7, 9, "DOWN", "youngster", "YOUNGSTER", ["Cut through AZALEA and you'll be in ILEX FOREST.","But these skinny trees make it","impossible to get through.","The CHARCOAL MAN's POKéMON can CUT down trees."], { movementType: "WALK_LEFT_RIGHT" }), // AzaleaTownYoungsterText
    ],
    ecruteak_city: [
      makeNpc("ecruteak_city_gramps_18_15", 18, 15, "DOWN", "gramps", "GRAMPS", ["ECRUTEAK used to have two towers:","one each in the east and west."], { movementType: "WANDER" }), // EcruteakCityGramps1Text
      makeNpc("ecruteak_city_gramps_20_21", 20, 21, "DOWN", "gramps", "GRAMPS", ["Ah, child. Have you learned","to dance like the KIMONO GIRLS?","If you go to their DANCE THEATER, an","odd old man will give you something nice, I hear."], { movementType: "SPINRANDOM" }), // EcruteakCityGramps2Text
    ],
    ecruteak_poke_center: [
      makeNpc("ecruteak_poke_center_pokefan_m_7_6", 7, 6, "DOWN", "pokefan_m", "POKEFAN", ["The way the KIMONO GIRLS dance is","marvelous. Just like the way they use their POKéMON."], { movementType: "SPINRANDOM" }), // EcruteakPokecenter1FPokefanMText
    ],
    goldenrod_game_corner: [
      makeNpc("goldenrod_game_corner_pokefan_m_11_10", 11, 10, "RIGHT", "pokefan_m", "POKEFAN", ["These machines seem different","from the ones at CELADON CITY!"], { movementType: "STILL" }), // GoldenrodGameCornerPokefanM1Text
      makeNpc("goldenrod_game_corner_cooltrainer_m_14_8", 14, 8, "LEFT", "cooltrainer_m", "COOLTRAINER", ["Nothing is certain in this area."], { movementType: "STILL" }), // GoldenrodGameCornerCooltrainerMText
      makeNpc("goldenrod_game_corner_pokefan_m_2_9", 2, 9, "DOWN", "pokefan_m", "POKEFAN", ["COIN CASE? I threw it away in the UNDERGROUND."], { movementType: "WANDER" }), // GoldenrodGameCornerPokefanM2Text
      makeNpc("goldenrod_game_corner_super_nerd_8_7", 8, 7, "LEFT", "super_nerd", "PHARMACIST", ["This machine looks the same as the others."], { movementType: "STILL" }), // GoldenrodGameCornerPharmacistText
    ],
    route_29: [
      makeNpc("route_29_youngster_27_16", 27, 16, "DOWN", "youngster", "YOUNGSTER", ["Yo. How are your POKéMON?","If they're weak and not ready for","battle, keep out of the grass."], { movementType: "WALK_UP_DOWN" }), // Route29YoungsterText
    ],
    route_31: [
      makeNpc("route_31_youngster_9_5", 9, 5, "DOWN", "youngster", "YOUNGSTER", ["I found a good POKéMON in DARK CAVE.","I'm going to raise it to take on FALKNER.","He's the leader of VIOLET CITY's GYM."], { movementType: "WANDER" }), // Route31YoungsterText
    ],
    violet_city: [
      makeNpc("violet_city_lass_28_28", 28, 28, "DOWN", "lass", "LASS", ["Ghosts are rumored to appear in SPROUT TOWER.","They said normaltype POKéMON moves","had no effect on ghosts."], { movementType: "WANDER" }), // VioletCityLassText
    ],
  };
}
