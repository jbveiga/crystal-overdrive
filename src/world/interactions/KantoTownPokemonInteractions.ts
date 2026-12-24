/**
 * @fileoverview The cry of the Pokémon standing in Kanto town buildings.
 * @module world/interactions/KantoTownPokemonInteractions
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import type { NpcInteractionRegistration } from '../../types/worldContext';

/** NPCs that cry when talked to in the original (`cry SPECIES`), by NPC id. */
export const KANTO_TOWN_POKEMON_CRIES: Record<string, string> = {
  celadon_city_poliwrath: 'poliwrath',
  celadon_mansion_1f_meowth: 'meowth',
  celadon_mansion_1f_clefairy: 'clefairy',
  celadon_mansion_1f_nidoran: 'nidoranf',
  cerulean_police_station_diglett: 'diglett',
  cerulean_trade_house_kangaskhan: 'kangaskhan',
  cerulean_trade_house_zubat: 'zubat',
  copycats_house_1f_blissey: 'blissey',
  pewter_nidoran_house_nidoran: 'nidoranm',
  pewter_poke_center_jigglypuff: 'jigglypuff',
  viridian_nickname_house_speary: 'spearow',
  viridian_nickname_house_rattey: 'rattata',
};

/** The same for the Fan Club and the Route 28 house. */
export const KANTO_EAST_POKEMON_CRIES: Record<string, string> = {
  pokemon_fan_club_bayleef: 'bayleef',
  route_28_steel_wing_house_fearow: 'fearow',
};

export function getKantoTownPokemonInteractions(): NpcInteractionRegistration[] {
  const cries = { ...KANTO_TOWN_POKEMON_CRIES, ...KANTO_EAST_POKEMON_CRIES };
  return [
    {
      npcIds: Object.keys(cries),
      handler: (npc, _map, ctx) => {
        BattleAudio.playCry(cries[npc.id]);
        ctx.openDialogue(npc.pages ?? [], npc.speaker);
        return true;
      },
    },
  ];
}
