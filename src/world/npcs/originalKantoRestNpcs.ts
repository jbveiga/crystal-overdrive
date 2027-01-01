/**
 * @fileoverview People and trainers from the original maps (the rest of Kanto: Vermilion, Lavender, Fuchsia,
 * Power Plant, Routes 12 and 21) that were missing. Positions, movement, text and parties come from
 * .pokecrystal-ref/maps/*.asm and data/trainers/parties.asm.
 * @module world/npcs/originalKantoRestNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import type { Direction } from '../../types/game';
import { makeNpc } from './npcShared';

/** A fisher trainer: seen, beaten and after-battle text, sight range and party. */
function fisher(
  id: string, x: number, y: number, direction: Direction, name: string, visionRange: number,
  seen: string, beaten: string, after: string[], party: Array<[string, number]>
): GridEntity {
  const team = party.map(([speciesId, level]) => ({ speciesId, level }));
  return makeNpc(id, x, y, direction, 'fisherman', 'FISHER', after, {
    movementType: 'STILL', action: 'TRAINER_BATTLE', trainerId: id, trainerClass: 'FISHER', trainerName: `Fisher ${name}`, visionRange,
    challengePages: [seen], defeatPages: [beaten], trainerPokemon: team[0], trainerTeam: team,
  });
}

export function createOriginalKantoRestNpcs(): Record<string, GridEntity[]> {
  return {
    fuchsia_poke_center: [
      makeNpc('fuchsia_poke_center_janine_impersonator_5_3', 5, 3, 'DOWN', 'lass', 'LASS', ["I'm JANINE! Hocus-pocus… Poof!", 'See? I look just like her now!'], { movementType: 'STILL' }), // FuchsiaPokecenter1FJanineImpersonatorScript
    ],
    pokemon_fan_club: [
      makeNpc('pokemon_fan_club_teacher_7_2', 7, 2, 'LEFT', 'teacher', 'TEACHER', ['Look at my darling BAYLEEF!', 'The leaf on its head is so cute!'], { movementType: 'STILL' }), // PokemonFanClubTeacherScript
    ],
    power_plant: [
      makeNpc('power_plant_officer_4_14', 4, 14, 'DOWN', 'officer', 'OFFICER', ['A thief broke into the POWER PLANT…', 'What is the world coming to?'], { movementType: 'STILL' }), // PowerPlantOfficerScript
      makeNpc('power_plant_officer_9_3', 9, 3, 'LEFT', 'officer', 'OFFICER', ["The POWER PLANT's MANAGER is up ahead.", "But since someone wrecked the generator, he's been both sad and furious…"], { movementType: 'STILL' }), // PowerPlantOfficer2Script
      makeNpc('power_plant_gym_guide_6_11', 6, 11, 'UP', 'gym_guide', 'GYM GUIDE', ['This POWER PLANT had been abandoned in the past.', 'We got it back up and running to', 'provide power to the MAGNET TRAIN.'], { movementType: 'STILL' }), // PowerPlantGymGuide2Script
      makeNpc('power_plant_gym_guide_7_2', 7, 2, 'DOWN', 'gym_guide', 'GYM GUIDE', ['The MAGNET TRAIN consumes a lot of electricity.', "It can't move if the new generator isn't operating."], { movementType: 'WALK_LEFT_RIGHT' }), // PowerPlantGymGuide4Script
    ],
    lavender_radio_tower_1f: [
      makeNpc('lavender_radio_tower_officer_15_1', 15, 1, 'DOWN', 'officer', 'OFFICER', ['Sorry, but you can only tour the ground floor.', "Ever since JOHTO's RADIO TOWER was", 'taken over by a criminal gang, we', 'have had to step up our security.'], { movementType: 'STILL' }), // LavRadioTower1FOfficerScript
      makeNpc('lavender_radio_tower_super_nerd_1_3', 1, 3, 'DOWN', 'super_nerd', 'SUPER NERD', ['Many people are hard at work here', 'in the RADIO TOWER.', 'They must be doing their best to put on good shows.'], { movementType: 'WANDER' }), // LavRadioTower1FSuperNerd1Script
    ],
    route_12: [
      fisher('route_12_fisher_barney', 10, 38, 'LEFT', 'Barney', 5, "What's most important in our everyday lives?", 'The answer is coming up next!',
        ['I think electricity is the most', 'important thing in our daily lives.', "If it weren't, people wouldn't", 'have made such a fuss when the', 'POWER PLANT went out of commission.'],
        [['gyarados', 30], ['gyarados', 30], ['gyarados', 30]]), // TrainerFisherBarney
      fisher('route_12_fisher_stephen', 14, 23, 'DOWN', 'Stephen', 1, 'I feel so content, fishing while listening to some tunes on my radio.', 'My stupid radio distracted me!',
        ["Have you checked out KANTO's radio", 'programs? We get a good variety here.'],
        [['magikarp', 25], ['magikarp', 25], ['qwilfish', 31], ['tentacruel', 31]]), // TrainerFisherStephen
      fisher('route_12_fisher_kyle', 6, 7, 'RIGHT', 'Kyle', 3, 'Do you remember?', 'You do remember?',
        ['The tug you feel on the ROD when', 'you hook a POKéMON…', "That's the best feeling ever for an angler like me."],
        [['seaking', 28], ['poliwhirl', 31], ['seaking', 31]]), // TrainerFisherKyle
    ],
    route_21: [
      fisher('route_21_fisher_arnold', 14, 22, 'UP', 'Arnold', 1, "I'm bored by fishing. Let's battle!", 'Utter failure…', ["I'll just go back to fishing…"], [['tentacruel', 34]]), // TrainerFisherArnold
    ],
  };
}
