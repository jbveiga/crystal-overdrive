/**
 * @fileoverview NPCs that stand still in the original game (SPRITEMOVEDATA_STILL / STANDING_*) but
 * would otherwise get a hashed wander type from resolveNpcMovement. Keys are map id -> "x,y" object_event
 * coordinates taken from scripts/pokecrystal_raw/maps__*.asm; tests/qa/cosmeticBatchGParity.test.ts re-derives them.
 * @module world/npcs/originalStillNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';

export const ORIGINAL_STILL_NPC_COORDS: Readonly<Record<string, readonly string[]>> = {
  route_29: ['25,3'],
  cherrygrove_city: ['7,12'],
  route_31: ['17,7'],
  players_house_1f: ['4,4'],
  players_neighbors_house: ['2,3'],
  cherrygrove_mart: ['2,5'],
  cherrygrove_gym_speech_house: ['2,3'],
  cherrygrove_evolution_speech_house: ['3,5'],
  earls_pokemon_academy: ['4,2', '2,5'],
  violet_nickname_speech_house: ['2,3'],
  route_32: ['15,13'],
  route_32_ruins_of_alph_gate: ['1,6'],
  ruins_of_alph_outside: ['11,15', '4,20'],
  ilex_forest_azalea_gate: ['1,3'],
  goldenrod_flower_shop: ['2,4'],
  goldenrod_happiness_rater: ['5,3'],
  goldenrod_pp_speech_house: ['5,3'],
  goldenrod_dept_store_5f: ['7,5'],
  radio_tower_2f: ['0,1'],
  national_park: ['26,6'],
  ecruteak_mart: ['6,6'],
  dance_theater: ['7,10'],
  ecruteak_itemfinder_house: ['2,3'],
  wise_trios_room: ['7,5'],
  route_39_barn: ['2,3', '4,3'],
  route_39_farmhouse: ['3,2', '5,4'],
  olivine_cafe: ['4,3'],
  olivine_port_passage: ['17,1'],
  olivine_port: ['4,14', '13,14', '7,23', '6,15', '4,15', '11,15'],
  olivine_lighthouse_1f: ['8,2'],
  route_40: ['11,13', '7,6'],
  cianwood_city: ['11,21'],
  poke_seers_house: ['2,3'],
  lake_of_rage: ['20,26', '36,13'],
  mahogany_town: ['12,8'],
  route_43_gate: ['2,4', '7,4'],
  team_rocket_base_b3f: ['24,14'],
  blackthorn_city: ['35,19'],
  dragon_shrine: ['5,1', '2,4', '7,4'],
  vermilion_city: ['23,6', '31,12'],
  pokemon_fan_club: ['4,1'],
  vermilion_port: ['7,17'],
  vermilion_port_passage: ['17,1'],
  fast_ship_1f: ['14,7'],
  saffron_city: ['27,12'],
  copycats_house_1f: ['2,3', '5,4'],
  celadon_city: ['26,11', '14,16', '8,31', '24,33'],
  celadon_cafe: ['9,3', '4,6', '1,7', '1,2', '4,3'],
  celadon_mansion_3f: ['3,4', '0,7', '0,4'],
  celadon_dept_store_2f: ['5,2', '6,2'],
  celadon_dept_store_4f: ['8,2'],
  celadon_dept_store_5f: ['1,7'],
  celadon_dept_store_6f: ['9,2'],
  celadon_game_corner: ['14,10', '17,7', '8,10', '2,8'],
  cerulean_city: ['21,24'],
  route_25: ['37,8'],
  route_5_cleanse_tag_house: ['5,3'],
  fuchsia_mart: ['3,2'],
  route_28_steel_wing_house: ['2,3'],
  viridian_city: ['6,23'],
  trainer_house_b1f: ['7,1'],
  route_19: ['9,5'],
  blackthorn_mart: ['5,2'],
  viridian_mart: ['1,6'],
  trainer_house_1f: ['0,11', '7,11', '6,2', '2,4'],
  mount_moon_gift_shop: ['4,3', '1,2'],
  vermilion_mart: ['5,2'],
  fast_ship_b1f: ['30,6', '31,6'],
  digletts_cave: ['3,31'],
  lavender_town: ['14,12'],
  lavender_speech_house: ['2,3'],
  soul_house: ['4,2', '2,5', '1,3'],
  route_16_gate: ['5,2'],
  route_17_route_18_gate: ['5,2'],
  route_19_fuchsia_gate: ['0,4'],
  route_15_fuchsia_gate: ['5,2'],
  seafoam_gym: ['6,5'],
};

const STILL_SETS = new Map<string, Set<string>>(
  Object.entries(ORIGINAL_STILL_NPC_COORDS).map(([mapId, coords]) => [mapId, new Set(coords)])
);

/** Pins NPCs that stand still in the original to STILL (keeps facing, talk and trainer data). */
export function applyOriginalStillNpcs(mapId: string, list: GridEntity[]): void {
  const still = STILL_SETS.get(mapId);
  if (!still) return;
  for (const n of list) {
    if (n.wanders && still.has(`${n.x},${n.y}`)) {
      n.wanders = false;
      n.movementType = 'STILL';
      n.wanderRadius = 0;
    }
  }
}
