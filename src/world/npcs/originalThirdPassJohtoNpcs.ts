/**
 * @fileoverview People without a story condition from the original Johto maps (third pass).
 * Positions, movement and text come from scripts/pokecrystal_raw/maps__*.asm.
 * @module world/npcs/originalThirdPassJohtoNpcs
 * @layer world
 * @sections Azalea, Goldenrod, Ecruteak, Lake of Rage, Olivine, National Park & Cianwood NPCs
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createOriginalThirdPassJohtoNpcs(): Record<string, GridEntity[]> {
  return {
    azalea_poke_center: [
      makeNpc(
        'azalea_poke_center_gentleman_9_6',
        9,
        6,
        'DOWN',
        'gentleman',
        'GENTLEMAN',
        ['Do your POKéMON know HM moves?', 'Those moves can be used even if your POKéMON has fainted.'],
        { movementType: 'WALK_UP_DOWN' }
      ), // AzaleaPokecenter1FGentlemanText
    ],
    goldenrod_bill_house: [
      makeNpc(
        'goldenrod_bill_house_bills_mom_5_3',
        5,
        3,
        'DOWN',
        'pokefan_f',
        "BILL'S MOM",
        [
          'Oh, you collect POKéMON? My son BILL is an expert.',
          'He just got called to the POKéMON CENTER in ECRUTEAK CITY.',
        ],
        { movementType: 'STILL' }
      ), // BillsMomText_BeforeEcruteak
    ],
    ecruteak_city: [
      makeNpc(
        'ecruteak_city_lass_3_9',
        3,
        9,
        'UP',
        'lass',
        'LASS',
        ['The tower that used to be here…', 'My grandma told me it used to be much taller.'],
        { movementType: 'STILL' }
      ), // EcruteakCityLass2Text
      makeNpc(
        'ecruteak_city_fisher_9_22',
        9,
        22,
        'DOWN',
        'fisherman',
        'FISHER',
        [
          'I heard a rumor about OLIVINE LIGHTHOUSE.',
          'The POKéMON that serves as the beacon fell ill.',
          'Sounds like they are in trouble.',
        ],
        { movementType: 'WALK_LEFT_RIGHT' }
      ), // EcruteakCityFisherText
    ],
    goldenrod_dept_store_2f: [
      makeNpc(
        'goldenrod_dept_store_2f_clerk_13_6',
        13,
        6,
        'LEFT',
        'clerk',
        'CLERK',
        ['Welcome! What can I do for you?'],
        { movementType: 'STILL', action: 'OPEN_MART', talkAcrossCounter: true }
      ), // GoldenrodDeptStore2FClerk2Script
    ],
    goldenrod_dept_store_6f: [
      makeNpc(
        'goldenrod_dept_store_6f_lass_10_2',
        10,
        2,
        'DOWN',
        'lass',
        'LASS',
        [
          'Do you listen to LUCKY CHANNEL?',
          'If you want to win, trade POKéMON with as many people as possible to get different ID numbers.',
        ],
        { movementType: 'WALK_LEFT_RIGHT' }
      ), // GoldenrodDeptStore6FLassText
    ],
    olivine_cafe: [
      makeNpc(
        'olivine_cafe_fishing_guru_7_3',
        7,
        3,
        'DOWN',
        'fisherman',
        'FISHING GURU',
        ["OLIVINE CAFE's menu is chock full of hearty fare for beefy SAILORS!"],
        { movementType: 'WALK_UP_DOWN' }
      ), // OlivineCafeFishingGuruText
    ],
    olivine_poke_center: [
      makeNpc(
        'olivine_poke_center_fishing_guru_8_4',
        8,
        4,
        'DOWN',
        'fisherman',
        'FISHING GURU',
        ['If you treat your POKéMON nicely, they will love you back.'],
        { movementType: 'WALK_LEFT_RIGHT' }
      ), // OlivinePokecenter1FFishingGuruScript
    ],
    radio_tower_2f: [
      makeNpc(
        'radio_tower_2f_teacher_17_2',
        17,
        2,
        'DOWN',
        'teacher',
        'TEACHER',
        ['Lullabies on the radio may make POKéMON sleep.'],
        { movementType: 'WALK_LEFT_RIGHT' }
      ), // RadioTower2FTeacherText
    ],
    radio_tower_3f: [
      makeNpc(
        'radio_tower_3f_gym_guide_3_4',
        3,
        4,
        'DOWN',
        'fat_man',
        'GYM GUIDE',
        [
          'We run 24 hours a day to broadcast entertaining programs.',
          "I'll do my best to run around the clock too!",
        ],
        { movementType: 'SPINRANDOM' }
      ), // RadioTower3FGymGuideText
    ],
    route_29: [
      makeNpc(
        'route_29_cooltrainer_m_13_4',
        13,
        4,
        'DOWN',
        'cooltrainer_m',
        'COOLTRAINER',
        ["I'm waiting for POKéMON that appear only at night."],
        { movementType: 'STILL' }
      ), // Route29CooltrainerMText_WaitingForNight
    ],
    route_30: [
      makeNpc(
        'route_30_youngster_7_30',
        7,
        30,
        'DOWN',
        'youngster',
        'YOUNGSTER',
        ["MR.POKéMON's house? It's a bit farther ahead."],
        { movementType: 'WALK_LEFT_RIGHT' }
      ), // Route30YoungsterText_DirectionsToMrPokemonsHouse
    ],
    route_32: [
      makeNpc(
        'route_32_cooltrainer_m_19_8',
        19,
        8,
        'LEFT',
        'cooltrainer_m',
        'COOLTRAINER',
        ['Some guy wearing glasses was looking for you.', 'See for yourself.'],
        { movementType: 'STILL' }
      ), // Route32CooltrainerMText_AideIsWaiting
    ],
    ruins_of_alph_kabuto_chamber: [
      makeNpc(
        'ruins_of_alph_kabuto_chamber_scientist_3_1',
        3,
        1,
        'UP',
        'super_nerd',
        'SCIENTIST',
        ['That tremor was pretty scary!', "But I'm more concerned about this wall here…"],
        { movementType: 'STILL' }
      ), // RuinsOfAlphKabutoChamberScientistTremorText
    ],
    violet_kyles_house: [
      makeNpc(
        'violet_kyles_house_pokefan_m_2_3',
        2,
        3,
        'DOWN',
        'pokefan_m',
        'POKEFAN',
        [
          'A POKéMON you get in a trade grows quickly.',
          "But if you don't have the right GYM BADGE, they may disobey you.",
        ],
        { movementType: 'SPINRANDOM' }
      ), // VioletKylesHousePokefanMText
    ],
  };
}
