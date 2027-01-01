/**
 * @fileoverview People and trainers from the original maps (Olivine City to Blackthorn City) that were missing.
 * Positions, movement, text and parties come from scripts/pokecrystal_raw/maps__*.asm and data/trainers/parties.asm.
 * Ids starting with "hideout_" leave once the Mahogany hideout is cleared (npcStoryVisibility).
 * @module world/npcs/originalLateJohtoNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

type Member = [species: string, level: number, moves: string[]];

function trainer(
  id: string, x: number, y: number, direction: GridEntity['direction'], sprite: GridEntity['spriteType'], speaker: string,
  trainerId: string, trainerName: string, visionRange: number,
  challengePages: string[], defeatPages: string[], pages: string[], team: Member[],
  trainerClass: string,
  movementType: 'STILL' | 'SPINRANDOM' = 'STILL',
): GridEntity {
  const trainerTeam = team.map(([speciesId, level, moves]) => ({ speciesId, level, moves }));
  return makeNpc(id, x, y, direction, sprite, speaker, pages, {
    movementType, action: 'TRAINER_BATTLE', trainerId, trainerClass, trainerName, visionRange,
    challengePages, defeatPages, trainerPokemon: trainerTeam[0], trainerTeam,
  });
}

export function createOriginalLateJohtoNpcs(): Record<string, GridEntity[]> {
  const twins: Member[] = [
    ['dratini', 35, ['thunderwave', 'twister', 'flamethrower', 'headbutt']],
    ['dratini', 35, ['thunderwave', 'twister', 'icebeam', 'headbutt']],
  ];

  return {
    olivine_cafe: [
      makeNpc('olivine_cafe_sailor_6_6', 6, 6, 'UP', 'fisherman', 'SAILOR', ['Whenever I roll into this town, I', 'always visit the OLIVINE CAFE.', 'Everything on the menu makes me feel', "stronger. I can't stop eating!"], { movementType: 'STILL' }), // OlivineCafeSailorScript
    ],
    olivine_mart: [
      makeNpc('olivine_mart_lass_1_6', 1, 6, 'LEFT', 'lass', 'LASS', ['My BUTTERFREE came from my boyfriend overseas.', 'It carried some MAIL from him.', 'Want to know what it says?', "Let's see… Nope! It's a secret!"], { movementType: 'STILL' }), // OlivineMartLassScript
      makeNpc('olivine_mart_cooltrainer_f_6_2', 6, 2, 'DOWN', 'cooltrainer_f', 'COOLTRAINER', ['Do your POKéMON already know the', 'move for carrying people on water?'], { movementType: 'WALK_LEFT_RIGHT' }), // OlivineMartCooltrainerFScript
    ],
    olivine_poke_center: [
      makeNpc('olivine_poke_center_teacher_7_1', 7, 1, 'DOWN', 'teacher', 'TEACHER', ["There's a person in CIANWOOD CITY across the sea.", 'I heard him bragging about his rare POKéMON.'], { movementType: 'STILL' }), // OlivinePokecenter1FTeacherScript
    ],
    route_40_battle_tower_gate: [
      makeNpc('route_40_battle_tower_gate_twin_7_5', 7, 5, 'DOWN', 'girl', 'TWIN', ['The levels of the POKéMON I want to', 'use are all different.', 'I have to go train them now!'], { movementType: 'WALK_UP_DOWN' }), // Route40BattleTowerGateTwinScript
    ],
    cianwood_lugia_speech_house: [
      makeNpc('cianwood_lugia_speech_house_twin_0_2', 0, 2, 'UP', 'girl', 'TWIN', ["I've heard that the whirlpools", 'around the islands are caused by the sea creature.', 'You might need a special move to get past them.'], { movementType: 'STILL' }), // CianwoodLugiaSpeechHouseTwinScript
      makeNpc('cianwood_lugia_speech_house_lass_6_5', 6, 5, 'DOWN', 'lass', 'LASS', ['I heard that you can only see it if', 'you have a SILVER WING.', 'It must have the same scent as the creature.'], { movementType: 'WALK_LEFT_RIGHT' }), // CianwoodLugiaSpeechHouseLassScript
    ],
    cianwood_poke_center: [
      makeNpc('cianwood_poke_center_lass_1_5', 1, 5, 'DOWN', 'lass', 'LASS', ['Did you meet the POKéMANIAC?', "He's always bragging about his rare POKéMON."], { movementType: 'WALK_UP_DOWN' }), // CianwoodPokecenter1FLassScript
      makeNpc('cianwood_poke_center_gym_guide_5_3', 5, 3, 'DOWN', 'gym_guide', 'GYM GUIDE', [
        'The POKéMON GYM trainers here are macho bullies.',
        'If I stick around, they might come after me.',
        "Here's some advice: the GYM LEADER uses the fighting-type.",
        'So you should confound him with psychic POKéMON.',
        'Wipe out his POKéMON before they can use their physical strength.',
        'And those boulders in the middle of the GYM?',
        "If you don't move them correctly, you won't reach the GYM LEADER.",
        'If you get stuck, go outside.',
      ], { movementType: 'STILL' }), // CianwoodGymGuideScript
      makeNpc('cianwood_poke_center_super_nerd_8_6', 8, 6, 'DOWN', 'super_nerd', 'SUPER NERD', ["I love showing off the POKéMON that I've raised. Don't you?", "I'm going to get into a bunch of battles, and show off my POKéMON!"], { movementType: 'WALK_LEFT_RIGHT' }), // CianwoodPokecenter1FSuperNerdScript
    ],
    blackthorn_city: [
      makeNpc('blackthorn_city_youngster_13_15', 13, 15, 'DOWN', 'youngster', 'YOUNGSTER', ['Dragon masters all come from the city of BLACKTHORN.'], { movementType: 'WALK_LEFT_RIGHT' }), // BlackthornYoungsterScript
    ],
    dragons_den_b1f: [
      // One battle for the pair: both share the trainer id (EVENT_BEAT_TWINS_LEA_AND_PIA).
      trainer('dragons_den_b1f_twin_lea', 4, 17, 'RIGHT', 'girl', 'TWINS LEA & PIA', 'twins_lea_and_pia', 'Twins Lea & Pia', 1,
        ["It's a stranger we don't know."], ['Ouchies.'], ['It was like having to battle LANCE.'], twins, 'TWINS'), // TrainerTwinsLeaandpia1
      trainer('dragons_den_b1f_twin_pia', 4, 18, 'RIGHT', 'girl', 'TWINS LEA & PIA', 'twins_lea_and_pia', 'Twins Lea & Pia', 1,
        ['Who are you?'], ['Meanie.'], ["We'll tell on you.", 'MASTER will be angry with you.'], twins, 'TWINS'), // TrainerTwinsLeaandpia2
    ],
    team_rocket_base_b1f: [
      trainer('hideout_rocket_grunt_m_16', 2, 4, 'RIGHT', 'rocket_grunt_m', 'ROCKET GRUNT', 'team_rocket_base_b1f_gruntm_16', 'Rocket Grunt', 3,
        ['Heheh. Feeling lucky, punk?', 'Go ahead, take another step.', "We've got traps set in the floor!"], ['Kaboom!'],
        ["I don't even know where the traps are planted.", "You'll just have to collect your courage and walk."],
        [1, 2, 3, 4].map((): Member => ['rattata', 16, ['tackle', 'tailwhip', 'quickattack', 'hyperfang']]), 'GRUNTM'), // TrainerGruntM16
    ],
    team_rocket_base_b2f: [
      trainer('hideout_rocket_grunt_m_17', 25, 13, 'DOWN', 'rocket_grunt_m', 'ROCKET GRUNT', 'team_rocket_base_b2f_gruntm_17', 'Rocket Grunt', 3,
        ["The door won't open?", 'Well, duh. It has to have a', 'password that only TEAM ROCKET knows.'], ['What? I lost?'],
        ["Heh, I'm just a GRUNT.", "I don't know the password. Too bad for you."],
        [['golbat', 18, ['screech', 'leechlife', 'supersonic', 'bite']]], 'GRUNTM'), // TrainerGruntM17
      trainer('hideout_rocket_grunt_m_18', 4, 1, 'DOWN', 'rocket_grunt_m', 'ROCKET GRUNT', 'team_rocket_base_b2f_gruntm_18', 'Rocket Grunt', 1,
        ["Oh, a kid? I don't really like this,", 'but eliminate you I must.'], ["I knew I'd lose…"],
        ['I got wiped out on the last mission by a kid too.', 'When we were abducting POKéMON,', 'this kid with long red hair and', 'mean-looking eyes just creamed me…'],
        [
          ['rattata', 17, ['tackle', 'tailwhip', 'quickattack', 'hyperfang']],
          ['zubat', 17, ['leechlife', 'supersonic', 'bite']],
          ['rattata', 17, ['tackle', 'tailwhip', 'quickattack', 'hyperfang']],
        ], 'GRUNTM', 'SPINRANDOM'), // TrainerGruntM18
      trainer('hideout_rocket_grunt_m_19', 21, 14, 'LEFT', 'rocket_grunt_m', 'ROCKET GRUNT', 'team_rocket_base_b2f_gruntm_19', 'Rocket Grunt', 4,
        ['You rotten little pest!'], ['Grrrr…'],
        ["Heh, only the boss knows the password for that door.", "Where's the boss? Who knows? Go look for yourself."],
        [
          ['venonat', 18, ['disable', 'foresight', 'supersonic', 'confusion']],
          ['venonat', 18, ['disable', 'foresight', 'supersonic', 'confusion']],
        ], 'GRUNTM'), // TrainerGruntM19
    ],
  };
}
