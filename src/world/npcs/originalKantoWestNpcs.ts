/**
 * @fileoverview People and trainers from the original maps (Pallet, Viridian, Pewter, Cerulean, Saffron and
 * Celadon areas) that were missing. Positions, movement, text and parties come from
 * scripts/pokecrystal_raw/maps__*.asm and data/trainers/parties.asm.
 * @module world/npcs/originalKantoWestNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createOriginalKantoWestNpcs(): Record<string, GridEntity[]> {
  return {
    blues_house: [
      makeNpc('blues_house_daisy_2_3', 2, 3, 'DOWN', 'lass', 'DAISY', ['DAISY: Hi! My kid brother is the GYM LEADER in VIRIDIAN CITY.', 'But he goes out of town so often, it causes problems for the trainers.'], { movementType: 'SPINRANDOM' }), // DaisyScript
    ],
    reds_house_1f: [
      makeNpc('reds_house_1f_reds_mom_5_3', 5, 3, 'LEFT', 'mom', "RED'S MOM", ['Hi!', "RED's been away for a long time.", "He hasn't called either, so I have no idea where he is or what he's been doing.", "They say that no word is proof that he's doing fine, but I do worry about him."], { movementType: 'STILL' }), // RedsMom
    ],
    viridian_city: [
      makeNpc('viridian_city_gramps_30_8', 30, 8, 'DOWN', 'gramps', 'GRAMPS', ["This GYM didn't have a LEADER until recently.", "A young man from PALLET became the LEADER, but he's often away."], { movementType: 'STILL' }), // ViridianCityGrampsNearGym
    ],
    route_4: [
      makeNpc('route_4_picnicker_sharon_21_6', 21, 6, 'RIGHT', 'picnicker', 'PICNICKER', ["……I'll go train some more…"], {
        movementType: 'STILL', action: 'TRAINER_BATTLE', trainerId: 'route_4_picnicker_sharon', trainerClass: 'PICNICKER', trainerName: 'Picnicker Sharon', visionRange: 4,
        challengePages: ['Um… I…'], defeatPages: ['…'],
        trainerPokemon: { speciesId: 'furret', level: 31 },
        trainerTeam: [{ speciesId: 'furret', level: 31 }, { speciesId: 'rapidash', level: 33 }],
      }), // TrainerPicnickerSharon
    ],
    cerulean_city: [
      makeNpc('cerulean_city_slowbro_20_24', 20, 24, 'DOWN', 'slowpoke', 'SLOWBRO', ['SLOWBRO: Yarah?'], { movementType: 'STILL' }), // CeruleanCitySlowbro
    ],
    cerulean_badge_house: [
      makeNpc('cerulean_badge_house_pokefan_m_2_3', 2, 3, 'RIGHT', 'pokefan_m', 'POKEFAN', ['Are you collecting KANTO GYM BADGES?'], { movementType: 'STILL' }), // CeruleanGymBadgeSpeechHousePokefanMScript
    ],
    cerulean_mart: [
      makeNpc('cerulean_mart_clerk_1_3', 1, 3, 'RIGHT', 'clerk', 'CLERK', ['Welcome! May I help you?'], { movementType: 'STILL', action: 'OPEN_MART', talkAcrossCounter: true }), // CeruleanMart_Clerk
      makeNpc('cerulean_mart_cooltrainer_m_1_6', 1, 6, 'DOWN', 'cooltrainer_m', 'COOLTRAINER', ["You'll run into many trainers on the way to CERULEAN's CAPE.", 'They want to see how they stack up against other trainers.'], { movementType: 'STILL' }), // CeruleanMart_CooltrainerM
      makeNpc('cerulean_mart_cooltrainer_f_7_2', 7, 2, 'DOWN', 'cooltrainer_f', 'COOLTRAINER', ["MISTY is about the only person in town who can beat the trainers at CERULEAN's CAPE."], { movementType: 'WALK_LEFT_RIGHT' }), // CeruleanMart_CooltrainerF
    ],
    cerulean_police_station: [
      makeNpc('cerulean_police_station_fishing_guru_5_1', 5, 1, 'UP', 'fisherman', 'FISHING GURU', ['I heard that some shady character is skulking about.', "I won't stand for it if he turns out to be a thief."], { movementType: 'STILL' }), // CeruleanPoliceStationFishingGuruScript
      makeNpc('cerulean_police_station_pokefan_f_5_4', 5, 4, 'LEFT', 'pokefan_f', 'POKEFAN', ['We were held up by robbers before.'], { movementType: 'STILL' }), // CeruleanPoliceStationPokefanFScript
    ],
    cerulean_trade_house: [
      makeNpc('cerulean_trade_house_gramps_1_2', 1, 2, 'DOWN', 'gramps', 'GRAMPS', ["Ah… I'm so happy…"], { movementType: 'WANDER' }), // CeruleanTradeSpeechHouseGrampsScript
      makeNpc('cerulean_trade_house_granny_2_4', 2, 4, 'RIGHT', 'granny', 'GRANNY', ['My husband lives happily with POKéMON he got through trades.'], { movementType: 'STILL' }), // CeruleanTradeSpeechHouseGrannyScript
    ],
    celadon_dept_store_3f: [
      makeNpc('celadon_dept_store_3f_gameboy_kid_10_1', 10, 1, 'DOWN', 'boy', 'GAMEBOY KID', ["Yeah! I'm finally getting a PORYGON!", "I'm no good at the slots, so I could never get enough coins…", '…Huh? The traded PORYGON turned into a different POKéMON!'], { movementType: 'STILL' }), // CeladonDeptStore3FGameboyKid2Script
      makeNpc('celadon_dept_store_3f_gameboy_kid_9_1', 9, 1, 'DOWN', 'boy', 'GAMEBOY KID', ['Uh-oh! I traded my POKéMON without removing the UP-GRADE from it.'], { movementType: 'STILL' }), // CeladonDeptStore3FGameboyKid1Script
    ],
  };
}
