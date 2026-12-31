/**
 * @fileoverview Remaining Johto people of the original maps (fourth pass).
 * Positions, facing and text come from scripts/pokecrystal_raw/maps__*.asm,
 * Story gating lives in npcStoryVisibility.ts.
 * @module world/npcs/originalFourthPassJohtoNpcs
 * @layer world
 * @sections Goldenrod, Radio Tower, Route 34 Gate, Ruins of Alph
 */

import type { GridEntity, NpcMovementType } from '../GridPhysics';
import type { Direction } from '../../types/game';
import { makeNpc } from './npcShared';

type Sprite = NonNullable<GridEntity['spriteType']>;

function person(
  id: string,
  x: number,
  y: number,
  dir: Direction,
  sprite: Sprite,
  speaker: string,
  pages: string[],
  movementType: NpcMovementType = 'STILL'
): GridEntity {
  return makeNpc(id, x, y, dir, sprite, speaker, pages, { movementType });
}

export function createOriginalFourthPassJohtoNpcs(): Record<string, GridEntity[]> {
  return {
    goldenrod_city: [
      person('origciv_goldenrod_gramps', 11, 27, 'DOWN', 'gramps', 'GRAMPS',
        ["Whew! This is one big town. I don't know where anything is."], 'WALK_LEFT_RIGHT'),
      person('origciv_goldenrod_cooltrainer_f_1', 12, 16, 'LEFT', 'cooltrainer_f', 'COOLTRAINER',
        ['Is that man in black dressed up like a TEAM ROCKET member? How silly!']),
      person('origciv_goldenrod_lass', 17, 10, 'DOWN', 'lass', 'LASS',
        ['The man at that house rates your POKéMON names.', 'He can even rename your POKéMON.'], 'WALK_LEFT_RIGHT'),
      person('origciv_goldenrod_youngster_2', 19, 17, 'DOWN', 'youngster', 'YOUNGSTER',
        ['E-he-he-he…', 'I got in trouble for playing in the basement of the DEPT.STORE.'], 'WANDER'),
      person('origciv_goldenrod_cooltrainer_f_2', 20, 26, 'DOWN', 'cooltrainer_f', 'COOLTRAINER', [
        'The RADIO TOWER in GOLDENROD CITY is a landmark.',
        "They're running a promotional campaign right now.",
        "They'll modify your POKéGEAR, so it can also serve as a radio.",
      ], 'WANDER'),
      person('origciv_goldenrod_youngster_1', 30, 17, 'DOWN', 'youngster', 'YOUNGSTER',
        ["I know there's a new BIKE SHOP, but I can't find it anywhere."], 'WANDER'),
      person('origciv_goldenrod_pokefan_m', 7, 18, 'UP', 'pokefan_m', 'POKEFAN',
        ['They built the new RADIO TOWER to replace the old, creaky one.']),
      // EVENT_GOLDENROD_CITY_ROCKET_SCOUT is set on RadioTower5F, so he leaves with the takeover.
      person('goldenrod_rocket_scout', 4, 16, 'UP', 'rocket_grunt_m', 'ROCKET',
        ['So this is the RADIO TOWER…']),
    ],
    // The EVENT_GOLDENROD_SALE_ON twin stands on the roof whenever no sale is running (the default).
    // roof_super_nerd lives in goldenrodBuildingsAndParkNpcs.ts to preserve the 31-entry fourth-pass batch contract.
    goldenrod_dept_store_roof: [
      person('roof_twin', 3, 4, 'DOWN', 'girl', 'TWIN', ['They have bargain sales here every so often.'], 'WANDER'),
    ],
    radio_tower_2f: [
      person('after_tower_black_belt', 1, 1, 'DOWN', 'blackbelt', 'BLACK BELT', [
        'Feel free to look around anywhere.',
        'The DIRECTOR is nice again, just as he was before.',
      ]),
    ],
    radio_tower_3f: [
      person('after_tower_super_nerd', 7, 4, 'UP', 'super_nerd', 'SUPER NERD', [
        'We have recordings of the cries of all POKéMON that have been found.',
        'We must have about 200 kinds.',
      ]),
    ],
    radio_tower_4f: [
      person('after_tower_fisher', 6, 4, 'UP', 'fisher', 'FISHER', [
        'I listened to the radio while I was at the RUINS.',
        'I heard a strange broadcast there.',
      ]),
    ],
    goldenrod_flower_shop: [
      person('after_squirtbottle_floria', 5, 6, 'DOWN', 'lass', 'FLORIA', ['Wow, you beat WHITNEY? Cool!'], 'WANDER'),
    ],
    azalea_town: [
      person('after_well_slowpoke_1', 15, 15, 'DOWN', 'slowpoke', 'SLOWPOKE', ['SLOWPOKE: …']),
      person('after_well_slowpoke_2', 29, 9, 'DOWN', 'slowpoke', 'SLOWPOKE', ['SLOWPOKE: …']),
      person('after_well_slowpoke_3', 8, 17, 'DOWN', 'slowpoke', 'SLOWPOKE', ['SLOWPOKE: …']),
    ],
    kurts_house: [
      person('after_well_house_slowpoke', 6, 3, 'DOWN', 'slowpoke', 'SLOWPOKE', ['SLOWPOKE: … Yawn?']),
    ],
    ecruteak_city: [
      person('after_beasts_gramps', 3, 7, 'DOWN', 'gramps', 'GRAMPS', [
        'In the distant past… This tower burned in a fire.',
        'Three nameless POKéMON perished in it.',
      ], 'WANDER'),
    ],
    players_neighbors_house: [
      person('after_egg_neighbor', 5, 3, 'LEFT', 'pokefan_f', 'NEIGHBOR', [
        "My daughter is adamant about becoming PROF.ELM's assistant.",
        'She really loves POKéMON! But then, so do I!',
      ]),
    ],
    route_40_battle_tower_gate: [
      person('route_40_gate_rocker', 3, 3, 'DOWN', 'super_nerd', 'ROCKER', [
        'Are you going to the BATTLE TOWER?',
        'This is a secret, but if you win a whole lot, you can win special gifts.',
      ], 'SPINRANDOM'),
    ],
    ruins_of_alph_outside: [
      person('after_unown_dex_youngster_1', 14, 11, 'DOWN', 'youngster', 'YOUNGSTER', [
        'There are many kinds of UNOWN, so we use them for our secret codes.',
      ], 'WANDER'),
      person('after_unown_dex_youngster_2', 12, 8, 'UP', 'youngster', 'YOUNGSTER', [
        "A… H… E… A… D… Hmm… What? I'm decoding this message!",
      ]),
      person('after_puzzle_fisher', 13, 17, 'DOWN', 'fisher', 'FISHER', [
        'While exploring the RUINS, we suddenly noticed an odd presence. We all got scared and ran away.',
        'The RUINS hide a huge secret! …I think…',
      ], 'SPINRANDOM'),
    ],
    radio_tower_1f: [
      // She and the Lucky Number man stand behind counters.
      { ...person('origciv_radio_card_woman', 12, 6, 'UP', 'cooltrainer_f', 'COOLTRAINER',
        ['Please tune in to our radio shows.']), talkAcrossCounter: true },
      person('origciv_radio_youngster', 15, 4, 'RIGHT', 'youngster', 'YOUNGSTER', [
        'I love MARY, from POKéMON TALK.',
        'I only know what she sounds like, though.',
      ]),
      person('origciv_radio_lass', 16, 4, 'LEFT', 'lass', 'LASS',
        ['BEN is a fabulous DJ.', 'His sweet voice makes me melt!']),
      { ...person('origciv_radio_lucky_number_man', 8, 6, 'UP', 'gentleman', 'GENTLEMAN', [
        'Hi, are you here for the LUCKY NUMBER SHOW?',
      ]), talkAcrossCounter: true },
    ],
    route_34_ilex_forest_gate: [
      person('route_34_ilex_forest_gate_lass_3_4', 3, 4, 'DOWN', 'lass', 'LASS', [
        'Did you see the shrine honoring the protector?',
        'It watches over the FOREST from across time.',
      ], 'WALK_UP_DOWN'),
    ],
    ruins_of_alph_inner_chamber: [
      person('ruins_tourist_gramps', 11, 19, 'UP', 'gramps', 'GRAMPS',
        ['Ancient buildings are often tombs of kings.', 'Like the pyramids, for instance.']),
      person('ruins_tourist_teacher', 14, 13, 'DOWN', 'teacher', 'TEACHER',
        ['This place has a mystical quality to it.', 'It feels sort of ethereal even.'], 'WANDER'),
      person('ruins_tourist_fisher', 3, 7, 'DOWN', 'fisher', 'FISHER',
        ["This is a big room, but there's nothing here."], 'SPINRANDOM'),
    ],
  };
}
