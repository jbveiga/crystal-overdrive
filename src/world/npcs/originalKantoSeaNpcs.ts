/**
 * @fileoverview Nine sea trainers on Routes 19, 20 and 21 from the original maps.
 * Positions, facing, movement, sight range, text and parties come from
 * .pokecrystal-ref/maps/Route{19,20,21}.asm and .pokecrystal-ref/data/trainers/parties.asm.
 * @module world/npcs/originalKantoSeaNpcs
 * @layer world
 */

import type { GridEntity, NpcMovementType } from '../GridPhysics';
import type { Direction } from '../../types/game';
import { makeNpc } from './npcShared';

function swimmer(
  id: string,
  x: number,
  y: number,
  direction: Direction,
  movementType: NpcMovementType,
  gender: 'm' | 'f',
  name: string,
  visionRange: number,
  seen: string[],
  beaten: string[],
  after: string[],
  party: Array<[string, number]>
): GridEntity {
  const team = party.map(([speciesId, level]) => ({ speciesId, level }));
  return makeNpc(
    id,
    x,
    y,
    direction,
    gender === 'm' ? 'swimmer_m' : 'swimmer_f',
    'SWIMMER',
    after,
    {
      movementType,
      action: 'TRAINER_BATTLE',
      trainerId: id,
      trainerClass: gender === 'm' ? 'SWIMMERM' : 'SWIMMERF',
      trainerName: `Swimmer ${name}`,
      visionRange,
      challengePages: seen,
      defeatPages: beaten,
      trainerPokemon: team[0],
      trainerTeam: team,
    }
  );
}

export function createOriginalKantoSeaNpcs(): Record<string, GridEntity[]> {
  return {
    route_19: [
      swimmer(
        'route_19_swimmerf_dawn', 9, 23, 'LEFT', 'STILL', 'f', 'Dawn', 0,
        ["I'm disgusted by wimpy people!"],
        ['I could beat you at swimming…'],
        ["It's a quick swim between FUCHSIA and SEAFOAM ISLANDS…", 'Sheesh, some big man my boyfriend is! What a wimp!'],
        [['seaking', 34]]
      ), // TrainerSwimmerfDawn
      swimmer(
        'route_19_swimmerm_harold', 13, 28, 'DOWN', 'SPINRANDOM', 'm', 'Harold', 3,
        ['Have you ever gone swimming in the sea at night?'],
        ['Glub…'],
        ['At night, the sea turns black. It feels like it will swallow you up.'],
        [['remoraid', 32], ['seadra', 30]]
      ), // TrainerSwimmermHarold
      swimmer(
        'route_19_swimmerm_jerome', 11, 17, 'DOWN', 'SPINRANDOM', 'm', 'Jerome', 3,
        ["Swimming? I'm lousy at it.", "I'm just splashing around in these shallow waters."],
        ['I thought I could win.'],
        ['I might be bad at swimming, but I love the sea.'],
        [['seadra', 26], ['tentacool', 28], ['tentacruel', 30], ['goldeen', 28]]
      ), // TrainerSwimmermJerome
      swimmer(
        'route_19_swimmerm_tucker', 8, 23, 'UP', 'STILL', 'm', 'Tucker', 0,
        ['Pant, pant… Just… a little…', 'farther… to… FUCHSIA…'],
        ["I'm drowning!"],
        ['I… asked my girlfriend to swim to FUCHSIA… Gasp…'],
        [['shellder', 30], ['cloyster', 34]]
      ), // TrainerSwimmermTucker
    ],
    route_20: [
      swimmer(
        'route_20_swimmerf_nicole', 52, 8, 'DOWN', 'SPINRANDOM', 'f', 'Nicole', 3,
        ['I feel so much lighter in water.'],
        ['Oh, no!'],
        ['Swimming exercises your full body.', "It's really good for you."],
        [['marill', 29], ['marill', 29], ['lapras', 32]]
      ), // TrainerSwimmerfNicole
      swimmer(
        'route_20_swimmerf_lori', 45, 13, 'DOWN', 'SPINRANDOM', 'f', 'Lori', 3,
        ['What an impressive collection of GYM BADGES. We should battle!'],
        ['No!'],
        ['SURF is no longer the only HM move you use in water.'],
        [['starmie', 32], ['starmie', 32]]
      ), // TrainerSwimmerfLori
      swimmer(
        'route_20_swimmerm_cameron', 12, 13, 'DOWN', 'SPINRANDOM', 'm', 'Cameron', 3,
        ["I guess it's impossible to swim all the way to JOHTO."],
        ['Aiyah!'],
        ['Besides the sea, I can also swim in ponds and rivers.'],
        [['marill', 34]]
      ), // TrainerSwimmermCameron
    ],
    route_21: [
      swimmer(
        'route_21_swimmerf_nikki', 11, 16, 'DOWN', 'SPINRANDOM', 'f', 'Nikki', 3,
        ['If I win, you have to help me with my suntan lotion!'],
        ["I'm worried about sunburn…"],
        ['I have to watch out for blemishes caused by the sun.'],
        [['seel', 28], ['seel', 28], ['seel', 28], ['dewgong', 28]]
      ), // TrainerSwimmerfNikki
      swimmer(
        'route_21_swimmerm_seth', 2, 30, 'RIGHT', 'STILL', 'm', 'Seth', 4,
        ['Land ho! Gotta keep going!'],
        ['Glug…'],
        ["This arrogant guy was at CINNABAR's volcano."],
        [['quagsire', 29], ['octillery', 29], ['quagsire', 32]]
      ), // TrainerSwimmermSeth
    ],
  };
}
