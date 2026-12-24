/**
 * @fileoverview Missing people and Pokémon of the original Pallet, Viridian, Pewter, Cerulean,
 * Saffron and Celadon area maps. Positions and text come from the original maps/*.asm files.
 * Pokémon use the closest overworld sprite the game has.
 * @module world/npcs/originalKantoTownNpcs
 * @layer world
 * @sections Celadon, Cerulean, Saffron, Pewter & Viridian additions
 */

import type { GridEntity, NpcSpriteType } from '../GridPhysics';
import { makeNpc } from './npcShared';

function pokemon(id: string, x: number, y: number, sprite: NpcSpriteType, speaker: string, text: string): GridEntity {
  return makeNpc(id, x, y, 'DOWN', sprite, speaker, [text], { movementType: 'STILL' });
}

export function createOriginalKantoTownNpcs(): Record<string, GridEntity[]> {
  return {
    celadon_city: [pokemon('celadon_city_poliwrath', 27, 11, 'lapras', 'POLIWRATH', 'POLIWRATH: Croak!')],
    celadon_mansion_1f: [
      pokemon('celadon_mansion_1f_meowth', 2, 6, 'miltank', 'MEOWTH', 'MEOWTH: Meow!'),
      pokemon('celadon_mansion_1f_clefairy', 3, 4, 'miltank', 'CLEFAIRY', 'CLEFAIRY: Clef cleff!'),
      pokemon('celadon_mansion_1f_nidoran', 4, 4, 'miltank', 'NIDORAN', 'NIDORAN: Kya kyaoo!'),
    ],
    cerulean_police_station: [pokemon('cerulean_police_station_diglett', 3, 5, 'slowpoke', 'DIGLETT', 'DIGLETT: Dug dug.')],
    cerulean_trade_house: [
      pokemon('cerulean_trade_house_kangaskhan', 5, 2, 'slowpoke', 'KANGASKHAN', 'KANGASKHAN: Garu garuu.'),
      pokemon('cerulean_trade_house_zubat', 5, 6, 'murkrow', 'ZUBAT', 'ZUBAT: Zuba zubaa.'),
    ],
    copycats_house_1f: [pokemon('copycats_house_1f_blissey', 6, 6, 'miltank', 'BLISSEY', 'BLISSEY: Bliisii!')],
    pewter_nidoran_house: [pokemon('pewter_nidoran_house_nidoran', 4, 5, 'miltank', 'NIDORAN', 'NIDORAN: Gau gau!')],
    pewter_poke_center: [pokemon('pewter_poke_center_jigglypuff', 1, 3, 'miltank', 'JIGGLYPUFF', 'JIGGLYPUFF: Puu pupuu.')],
    viridian_nickname_house: [
      pokemon('viridian_nickname_house_speary', 5, 2, 'farfetchd', 'SPEARY', 'SPEARY: Ch-chun!'),
      pokemon('viridian_nickname_house_rattey', 6, 3, 'miltank', 'RATTEY', 'RATTEY: Kikiii!'),
    ],
    // Hidden until the Machine Part is returned (EVENT_SAFFRON_TRAIN_STATION_POPULATION).
    saffron_magnet_train_station: [
      makeNpc(
        'saffron_train_station_lass',
        6,
        10,
        'UP',
        'lass',
        'LASS',
        ['Hi. Do you have a rail PASS? I have one.', 'All the people in SAFFRON who ride the MAGNET TRAIN have PASSES.'],
        { movementType: 'STILL' }
      ),
      makeNpc(
        'saffron_train_station_teacher',
        6,
        11,
        'RIGHT',
        'teacher',
        'TEACHER',
        ['Before the MAGNET TRAIN STATION was built, there was a house there.', 'A little girl named COPYCAT used to live there.'],
        { movementType: 'STILL' }
      ),
    ],
  };
}
