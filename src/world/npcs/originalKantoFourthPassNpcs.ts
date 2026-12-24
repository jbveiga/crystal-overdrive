/**
 * @fileoverview Missing Kanto NPCs verified against .pokecrystal-ref/maps/.
 * @module world/npcs/originalKantoFourthPassNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createOriginalKantoFourthPassNpcs(): Record<string, GridEntity[]> {
  return {
    // CeladonCity.asm: CeladonCityPoliwrath
    celadon_city: [
      makeNpc('celadon_city_poliwrath_27_11', 27, 11, 'DOWN', 'lapras', 'POLIWRATH', ['POLIWRATH: Croak!'], {
        movementType: 'STILL',
      }),
    ],

    // CeladonMansion1F.asm: Meowth, Clefairy, NidoranF
    celadon_mansion_1f: [
      makeNpc('celadon_mansion_1f_meowth_2_6', 2, 6, 'DOWN', 'miltank', 'MEOWTH', ['MEOWTH: Meow!'], {
        movementType: 'STILL',
      }),
      makeNpc('celadon_mansion_1f_clefairy_3_4', 3, 4, 'DOWN', 'girl', 'CLEFAIRY', ['CLEFAIRY: Clef cleff!'], {
        movementType: 'STILL',
      }),
      makeNpc('celadon_mansion_1f_nidoran_f_4_4', 4, 4, 'DOWN', 'miltank', 'NIDORAN', ['NIDORAN: Kya kyaoo!'], {
        movementType: 'WALK_LEFT_RIGHT',
      }),
    ],

    // CeruleanPoliceStation.asm: CeruleanDiglett
    cerulean_police_station: [
      makeNpc('cerulean_police_station_diglett_3_5', 3, 5, 'DOWN', 'slowpoke', 'DIGLETT', ['DIGLETT: Dug dug.'], {
        movementType: 'STILL',
      }),
    ],

    // CeruleanTradeSpeechHouse.asm: Kangaskhan (SPRITE_RHYDON) and Zubat
    cerulean_trade_house: [
      makeNpc(
        'cerulean_trade_house_kangaskhan_5_2',
        5,
        2,
        'DOWN',
        'slowpoke',
        'KANGASKHAN',
        ['KANGASKHAN: Garu garuu.'],
        { movementType: 'STILL' }
      ),
      makeNpc('cerulean_trade_house_zubat_5_6', 5, 6, 'DOWN', 'murkrow', 'ZUBAT', ['ZUBAT: Zuba zubaa.'], {
        movementType: 'STILL',
      }),
    ],

    // CopycatsHouse1F.asm: Blissey
    copycats_house_1f: [
      makeNpc('copycats_house_1f_blissey_6_6', 6, 6, 'DOWN', 'girl', 'BLISSEY', ['BLISSEY: Bliisii!'], {
        movementType: 'STILL',
      }),
    ],

    // MountMoon.asm: EVENT_MT_MOON_RIVAL
    mount_moon: [
      makeNpc(
        'mount_moon_rival_7_3',
        7,
        3,
        'LEFT',
        'silver',
        'SILVER',
        ['…I’m training here to become even stronger.'],
        { movementType: 'STILL' }
      ),
    ],

    // MountMoonSquare.asm: EVENT_MT_MOON_SQUARE_CLEFAIRY
    mount_moon_square: [
      makeNpc('mount_moon_square_clefairy_6_6', 6, 6, 'DOWN', 'girl', 'CLEFAIRY', ['CLEFAIRY: Clef cleff!'], {
        movementType: 'STILL',
      }),
      makeNpc('mount_moon_square_clefairy_7_6', 7, 6, 'DOWN', 'girl', 'CLEFAIRY', ['CLEFAIRY: Clef cleff!'], {
        movementType: 'STILL',
      }),
    ],

    // PewterNidoranSpeechHouse.asm: PewterNidoran
    pewter_nidoran_house: [
      makeNpc('pewter_nidoran_house_nidoran_4_5', 4, 5, 'DOWN', 'miltank', 'NIDORAN', ['NIDORAN: Gau gau!'], {
        movementType: 'STILL',
      }),
    ],

    // PewterPokecenter1F.asm: PewterJigglypuff
    pewter_poke_center: [
      makeNpc('pewter_poke_center_jigglypuff_1_3', 1, 3, 'DOWN', 'girl', 'JIGGLYPUFF', ['JIGGLYPUFF: Puu pupuu.'], {
        movementType: 'STILL',
      }),
    ],

    // PokemonFanClub.asm: Clefairy Doll & Bayleef
    pokemon_fan_club: [
      makeNpc(
        'pokemon_fan_club_clefairy_doll_2_4',
        2,
        4,
        'DOWN',
        'girl',
        'CLEFAIRY DOLL',
        ["It's a CLEFAIRY! Huh?", "Oh, right. It's a CLEFAIRY # DOLL."],
        { movementType: 'STILL' }
      ),
      makeNpc('pokemon_fan_club_bayleef_7_3', 7, 3, 'DOWN', 'miltank', 'BAYLEEF', ['BAYLEEF: Li liif!'], {
        movementType: 'STILL',
      }),
    ],

    // PowerPlant.asm: Forest (in-game NPC_TRADE_FOREST; link trade UI tracked in OPEN_ITEMS.md)
    power_plant: [
      makeNpc(
        'power_plant_forest_5_5',
        5,
        5,
        'UP',
        'fat_man',
        'FOREST',
        ['My name is FOREST. I am looking to trade my MAGNETON for a DUGTRIO.'],
        { movementType: 'STILL' }
      ),
    ],

    // Route28SteelWingHouse.asm: CelebritysFearow
    route_28_steel_wing_house: [
      makeNpc('route_28_steel_wing_house_fearow_6_5', 6, 5, 'DOWN', 'farfetchd', 'FEAROW', ['FEAROW: Feero!'], {
        movementType: 'STILL',
      }),
    ],

    // ViridianNicknameSpeechHouse.asm: Speary & Rattey
    viridian_nickname_house: [
      makeNpc('viridian_nickname_house_speary_5_2', 5, 2, 'DOWN', 'farfetchd', 'SPEARY', ['SPEARY: Ch-chun!'], {
        movementType: 'WALK_LEFT_RIGHT',
      }),
      makeNpc('viridian_nickname_house_rattey_6_3', 6, 3, 'DOWN', 'miltank', 'RATTEY', ['RATTEY: Kikiii!'], {
        movementType: 'WALK_LEFT_RIGHT',
      }),
    ],

    // IndigoPlateauPokecenter1F.asm: EVENT_INDIGO_PLATEAU_POKECENTER_RIVAL
    indigo_plateau_poke_center: [
      makeNpc(
        'indigo_plateau_poke_center_rival_16_9',
        16,
        9,
        'UP',
        'silver',
        'SILVER',
        ['Hold on! You are going to take on the #MON LEAGUE?'],
        { movementType: 'STILL' }
      ),
    ],

    // SaffronMagnetTrainStation.asm:88-91,193-214
    saffron_magnet_train_station: [
      makeNpc(
        'saffron_train_station_lass_6_10',
        6,
        10,
        'UP',
        'lass',
        'LASS',
        [
          'Hi. Do you have a rail PASS? I have one.',
          'All the people in SAFFRON who ride the MAGNET TRAIN have PASSES.',
        ],
        { movementType: 'STILL' }
      ),
      makeNpc(
        'saffron_train_station_teacher_6_11',
        6,
        11,
        'RIGHT',
        'teacher',
        'TEACHER',
        [
          'Before the MAGNET TRAIN STATION was built, there was a house there.',
          'A little girl named COPYCAT used to live there.',
        ],
        { movementType: 'STILL' }
      ),
    ],
  };
}
