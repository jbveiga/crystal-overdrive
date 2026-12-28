/**
 * @fileoverview Johto Pokémon, scenery and people still missing after the fourth pass.
 * Positions, facing and text come from .pokecrystal-ref/maps/*.asm; trainer teams from
 * data/trainers/parties.asm and data/pokemon/evos_attacks.asm. Pokémon without an overworld
 * sprite here use a stand-in. Story gating lives in npcStoryVisibility.ts.
 * @module world/npcs/originalFifthPassJohtoNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import type { Direction } from '../../types/game';
import { makeNpc } from './npcShared';

type Sprite = NonNullable<GridEntity['spriteType']>;

function person(id: string, x: number, y: number, dir: Direction, sprite: Sprite, speaker: string, pages: string[]): GridEntity {
  return makeNpc(id, x, y, dir, sprite, speaker, pages, { movementType: 'STILL' });
}

/** Meg & Peg share one trainer id, so beating either twin clears both (EVENT_BEAT_TWINS_MEG_AND_PEG). */
function twin(id: string, x: number, seen: string[], after: string[], lead: 'teddiursa' | 'phanpy'): GridEntity {
  const teddiursa = { speciesId: 'teddiursa', level: 31, moves: ['lick', 'furyswipes', 'feintattack', 'rest'] };
  const phanpy = { speciesId: 'phanpy', level: 31, moves: ['growl', 'defensecurl', 'flail', 'takedown'] };
  const team = lead === 'teddiursa' ? [teddiursa, phanpy] : [phanpy, teddiursa];
  return makeNpc(id, x, 4, 'DOWN', 'girl', '👭 TWINS MEG & PEG', after, {
    action: 'TRAINER_BATTLE',
    trainerId: 'twins_meg_peg',
    trainerClass: 'TWINS',
    trainerName: 'Twins Meg & Peg',
    visionRange: 1,
    challengePages: seen,
    trainerPokemon: team[0],
    trainerTeam: team,
    movementType: 'STILL',
  });
}

export function createOriginalFifthPassJohtoNpcs(): Record<string, GridEntity[]> {
  return {
    blackthorn_dragon_speech_house: [
      person('dragon_speech_dratini', 5, 5, 'DOWN', 'gyarados', 'DRATINI', ['DRATINI: Draa!']),
    ],
    dance_theater: [
      person('dance_theater_rhydon', 6, 8, 'DOWN', 'miltank', 'RHYDON', ['RHYDON: Gugooh gugogooh!']),
    ],
    violet_nickname_speech_house: [
      person('nickname_house_pidgey', 5, 2, 'DOWN', 'farfetchd', 'STRAWBERRY', ['STRAWBERRY: Pijji!']),
    ],
    route_30: [
      // The two battling Pokémon of EVENT_ROUTE_30_BATTLE, between Joey and Mikey.
      person('r30_battle_monster_1', 5, 24, 'DOWN', 'slowpoke', 'POKéMON', ['……']),
      person('r30_battle_monster_2', 5, 25, 'UP', 'slowpoke', 'POKéMON', ['……']),
    ],
    radio_tower_2f: [
      person('origciv_radio_2f_super_nerd', 6, 6, 'LEFT', 'super_nerd', 'SUPER NERD',
        ['You can listen to the radio anywhere. Tune in!']),
      person('radio_2f_jigglypuff', 12, 1, 'DOWN', 'miltank', 'JIGGLYPUFF', ['JIGGLYPUFF: Jiggly…']),
    ],
    radio_tower_4f: [
      person('radio_4f_meowth', 12, 7, 'DOWN', 'slowpoke', 'MEOWTH', ['MEOWTH: Meowth…']),
    ],
    radio_tower_5f: [
      person('after_tower_ben', 13, 5, 'LEFT', 'boy', 'BEN', ['BEN: Do you listen to our music?']),
    ],
    team_rocket_base_b2f: [
      // Second set of Electrode objects; each leaves with its battle twin.
      person('b2f_voltorb_copy_1', 22, 5, 'DOWN', 'voltorb', 'ELECTRODE', ['……']),
      person('b2f_voltorb_copy_2', 22, 7, 'DOWN', 'voltorb', 'ELECTRODE', ['……']),
      person('b2f_voltorb_copy_3', 22, 9, 'DOWN', 'voltorb', 'ELECTRODE', ['……']),
    ],
    team_rocket_base_b3f: [
      person('hideout_b3f_lance', 25, 14, 'DOWN', 'lance', 'LANCE', [
        "LANCE: It takes two passwords to get into the boss's quarters.",
        'Those passwords are known only to a few ROCKETS.',
        'That ROCKET there very graciously told me so.',
        "Let's go get the passwords.",
      ]),
    ],
    tin_tower_1f: [
      person('tin_tower_1f_raikou', 7, 9, 'DOWN', 'raikou', 'RAIKOU', ['……']),
      person('tin_tower_1f_entei', 12, 9, 'DOWN', 'entei', 'ENTEI', ['……']),
    ],
    fast_ship_cabins_se_sse_captains_cabin: [
      twin('fast_ship_twin_meg', 2, ["You think I'm a baby? That's not fair!"],
        ['Baby is a rude name to call us girls!'], 'teddiursa'),
      twin('fast_ship_twin_peg', 3, ["I'm not a baby!", "That's not nice to say to a lady!"],
        ['Sometimes, kids are smarter than grown-ups!'], 'phanpy'),
    ],
  };
}
