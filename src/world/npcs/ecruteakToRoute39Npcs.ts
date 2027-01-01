/**
 * @fileoverview ecruteakToRoute39Npcs domain module implementation.
 * @module world/npcs/ecruteakToRoute39Npcs
 * @role ecruteakToRoute39Npcs Component
 * @exports createEcruteakToRoute39Npcs
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-218: Implementation | L219-503: Handlers & Exports
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createEcruteakToRoute39Npcs(): Record<string, GridEntity[]> {
  return {
    route_37: [
      makeNpc('twins_ann_anne', 7, 12, 'DOWN', 'girl', '👭 TWINS ANN & ANNE', 
        ['We train together every single afternoon!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'twins_ann_anne', trainerClass: 'TWINS',
          trainerName: 'Twins Ann & Anne',
          visionRange: 1,
          challengePages: ['TWINS ANN & ANNE: Double the cuteness, double the battle power!'],
          trainerPokemon: { speciesId: 'clefairy', level: 16, moves: ['growl', 'encore', 'doubleslap', 'metronome'] },
          trainerTeam: [
            { speciesId: 'clefairy', level: 16, moves: ['growl', 'encore', 'doubleslap', 'metronome'] },
            { speciesId: 'jigglypuff', level: 16, moves: ['sing', 'defensecurl', 'pound', 'disable'] },
          ],
        }
      ),
      // The twins' second object (maps__Route37.asm:250): same battle, same defeat flag.
      makeNpc('twins_ann_anne_left', 6, 12, 'DOWN', 'girl', '👭 TWINS ANN & ANNE',
        ['We train together every single afternoon!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'twins_ann_anne', trainerClass: 'TWINS',
          trainerName: 'Twins Ann & Anne',
          visionRange: 1,
          challengePages: ['TWINS ANN & ANNE: Double the cuteness, double the battle power!'],
          trainerPokemon: { speciesId: 'clefairy', level: 16, moves: ['growl', 'encore', 'doubleslap', 'metronome'] },
          trainerTeam: [
            { speciesId: 'clefairy', level: 16, moves: ['growl', 'encore', 'doubleslap', 'metronome'] },
            { speciesId: 'jigglypuff', level: 16, moves: ['sing', 'defensecurl', 'pound', 'disable'] },
          ],
        }
      ),
      makeNpc('sunny_of_sunday', 16, 8, 'LEFT', 'girl', '⚡ SUNNY OF SUNDAY', 
        [
          "SUNNY: Hi! I'm SUNNY of Sunday! Nice to meet you!",
          'Here is a MAGNET to power up ELECTRIC-type moves!',
        ],
        { action: 'DAY_SIBLING_EVENT' }
      ),
      makeNpc('psychic_greg', 6, 6, 'UP', 'youngster', '🔮 PSYCHIC GREG', 
        ['POKéMON can’t do a thing if they are asleep!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'psychic_greg', trainerClass: 'PSYCHIC_T',
          trainerName: 'Psychic Greg',
          visionRange: 1,
          challengePages: [
            "PSYCHIC GREG: POKéMON can't do a thing if they are asleep! I'll show you how scary that is!",
          ],
          trainerPokemon: { speciesId: 'drowzee', level: 17, moves: ['hypnosis', 'disable', 'dreameater'] },
          trainerTeam: [
            { speciesId: 'drowzee', level: 17, moves: ['hypnosis', 'disable', 'dreameater'] },
          ],
        }
      ),
    ],
    ecruteak_city: [
      makeNpc('ecruteak_sage', 22, 14, 'DOWN', 'sage', '🏮 ECRUTEAK SAGE', 
        [
          'ECRUTEAK CITY is steeped in ancient lore.',
          'Long ago, two magnificent towers stood tall to honor the great silver bird LUGIA and rainbow bird HO-OH.',
        ]
      ),
      makeNpc('ecruteak_girl', 10, 20, 'RIGHT', 'girl', '👧 TOWN GIRL', 
        [
          'The KIMONO GIRLS in the DANCE THEATER dance gracefully with their five evolved EEVEE partners!',
        ]
      ),
      makeNpc('ecruteak_gramps', 32, 26, 'DOWN', 'elder', '👴 ELDER CITIZEN', 
        [
          'MORTY is our GYM LEADER. His spectral powers allow him to communicate with GHOST POKéMON across generations.',
        ]
      ),
    ],
    ecruteak_poke_center: [
      makeNpc('ecruteak_nurse_joy', 3, 1, 'DOWN', 'nurse', '👩‍⚕️ NURSE JOY', 
        [
          'Welcome to the ECRUTEAK CITY POKéMON CENTER!',
          'We heal your POKéMON to full health in no time.',
          'Your team is fully restored. We hope to see you again!',
        ],
        { talkAcrossCounter: true, action: 'HEAL_AND_SAVE' }
      ),
      makeNpc('bill_cameo', 0, 7, 'RIGHT', 'boy', '💻 BILL', 
        [
          'BILL: Hey Gold! I just finished setting up the TIME CAPSULE upstairs!',
          'Come visit my family in GOLDENROD CITY sometime—I might have an EEVEE looking for a good home!',
        ]
      ),
    ],
    ecruteak_mart: [
      makeNpc('ecruteak_clerk', 1, 3, 'RIGHT', 'fat_man', '🏪 MART CLERK', 
        ['Welcome to ECRUTEAK MART! Stock up on AWAKENINGS and HYPER POTIONS before entering the towers!'],
        { talkAcrossCounter: true, action: 'OPEN_MART' }
      ),
      makeNpc('mart_trainer', 6, 6, 'UP', 'boy', '🧢 TRAINER', 
        ['GHOST POKéMON love putting opponents to sleep with HYPNOSIS! Always carry AWAKENING!']
      ),
    ],
    ecruteak_gym: [
      makeNpc('morty', 5, 1, 'DOWN', 'morty', '👻 LEADER MORTY', 
        [
          'MORTY: The FOGBADGE is proof of your extraordinary spiritual bond with your partners.',
          'Continue on your journey with courage and quiet contemplation.',
        ],
        {
          action: 'MORTY_EVENT',
          trainerId: 'morty', trainerClass: 'MORTY',
          trainerName: 'Leader Morty',
          challengePages: [
            "MORTY: Where is the legendary rainbow bird? I have meditated with ghost POKéMON in solitude waiting for its arrival. I see a shadow of greatness within you… Let us test your spirit!",
          ],
          trainerPokemon: { speciesId: 'gengar', level: 25, moves: ['hypnosis', 'shadowball', 'meanlook', 'dreameater'] },
          trainerTeam: [
            { speciesId: 'gastly', level: 21, moves: ['lick', 'spite', 'meanlook', 'curse'] },
            { speciesId: 'haunter', level: 21, moves: ['hypnosis', 'mimic', 'curse', 'nightshade'] },
            { speciesId: 'gengar', level: 25, moves: ['hypnosis', 'shadowball', 'meanlook', 'dreameater'] },
            { speciesId: 'haunter', level: 23, moves: ['spite', 'meanlook', 'mimic', 'nightshade'] },
          ],
        }
      ),
      makeNpc('medium_martha', 7, 5, 'LEFT', 'girl', '🔮 MEDIUM MARTHA',
        ['I communicate with wandering spirits in the mist!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'medium_martha', trainerClass: 'MEDIUM',
          trainerName: 'Medium Martha',
          visionRange: 1,
          challengePages: ['MEDIUM MARTHA: Can you find the invisible path through our gym?'],
          defeatPages: ['MEDIUM MARTHA: You saw right through our ghostly veil!'],
          trainerPokemon: { speciesId: 'gastly', level: 18, moves: ['lick', 'spite', 'nightshade'] },
          trainerTeam: [
            { speciesId: 'gastly', level: 18, moves: ['lick', 'spite', 'nightshade'] },
            { speciesId: 'haunter', level: 20, moves: ['spite', 'curse', 'nightshade'] },
            { speciesId: 'gastly', level: 20, moves: ['hypnosis', 'lick', 'curse'] },
          ],
        }
      ),
      makeNpc('sage_ping', 3, 13, 'RIGHT', 'sage', '🙏 SAGE PING',
        ['Our gym floor hides an abyss beneath invisible glass tiles!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'sage_ping', trainerClass: 'SAGE',
          trainerName: 'Sage Ping',
          visionRange: 3,
          challengePages: ['SAGE PING: Step carefully, challenger! Fear makes the spirit falter!'],
          defeatPages: ['SAGE PING: Ah! Your spirit remained unclouded!'],
          trainerPokemon: { speciesId: 'gastly', level: 16, moves: ['nightshade', 'curse', 'hypnosis'] },
          trainerTeam: [
            { speciesId: 'gastly', level: 16, moves: ['lick', 'spite', 'hypnosis'] },
            { speciesId: 'gastly', level: 16, moves: ['lick', 'curse', 'nightshade'] },
            { speciesId: 'gastly', level: 16, moves: ['hypnosis', 'spite', 'nightshade'] },
            { speciesId: 'gastly', level: 16, moves: ['lick', 'spite', 'curse'] },
            { speciesId: 'gastly', level: 16, moves: ['nightshade', 'curse', 'hypnosis'] },
          ],
        }
      ),
      makeNpc('medium_grace', 7, 9, 'LEFT', 'girl', '🔮 MEDIUM GRACE',
        ['The spirits illuminate only those who tread with steady resolve.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'medium_grace', trainerClass: 'MEDIUM',
          trainerName: 'Medium Grace',
          visionRange: 1,
          challengePages: ['MEDIUM GRACE: You shall vanish into the shadow realm!'],
          defeatPages: ['MEDIUM GRACE: What an extraordinary spiritual bond!'],
          trainerPokemon: { speciesId: 'haunter', level: 20, moves: ['hypnosis', 'lick', 'dreameater'] },
          trainerTeam: [
            { speciesId: 'haunter', level: 20, moves: ['hypnosis', 'lick', 'dreameater'] },
            { speciesId: 'haunter', level: 20, moves: ['nightshade', 'curse', 'confuseray'] },
          ],
        }
      ),
      makeNpc('sage_jeffrey', 2, 7, 'RIGHT', 'sage', '🙏 SAGE JEFFREY',
        ['Beyond this misty bridge awaits LEADER MORTY himself!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'sage_jeffrey', trainerClass: 'SAGE',
          trainerName: 'Sage Jeffrey',
          visionRange: 1,
          challengePages: ['SAGE JEFFREY: Prove that your heart does not harbor fear!'],
          defeatPages: ['SAGE JEFFREY: Go forth! LEADER MORTY awaits on the altar!'],
          trainerPokemon: { speciesId: 'haunter', level: 22, moves: ['nightshade', 'hypnosis', 'dreameater'] },
          trainerTeam: [
            { speciesId: 'haunter', level: 22, moves: ['nightshade', 'hypnosis', 'dreameater'] },
          ],
        }
      ),
      makeNpc('ecruteak_gym_guide', 7, 15, 'DOWN', 'gym_guide', '🥊 GYM GUIDE', 
        [
          'Yo! CHAMP in the making!',
          'MORTY uses GHOST-type POKéMON! NORMAL and FIGHTING moves cannot damage them at all!',
          'Bring PSYCHIC, GROUND, or GHOST moves to banish their spooky illusions!',
        ]
      ),
    ],
    dance_theater: [
      makeNpc('kimono_naoko', 0, 2, 'DOWN', 'kimono_girl', '👘 KIMONO NAOKO', 
        ['My FLAREON’s flame burns bright!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'kimono_naoko', trainerClass: 'KIMONO_GIRL',
          trainerName: 'Kimono Girl Naoko',
          visionRange: 0,
          movementType: 'SPINRANDOM',
          challengePages: ['KIMONO NAOKO: Welcome to our stage! Watch our traditional dance of fire!'],
          trainerPokemon: { speciesId: 'flareon', level: 17, moves: ['ember', 'quickattack', 'sandattack'] },
          trainerTeam: [
            { speciesId: 'flareon', level: 17, moves: ['ember', 'quickattack', 'sandattack'] },
          ],
        }
      ),
      makeNpc('kimono_sayo', 2, 1, 'DOWN', 'kimono_girl', '👘 KIMONO SAYO', 
        ['My ESPEON sees the dance of the sun!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'kimono_sayo', trainerClass: 'KIMONO_GIRL',
          trainerName: 'Kimono Girl Sayo',
          visionRange: 0,
          movementType: 'SPINRANDOM',
          challengePages: ['KIMONO SAYO: Psychic power and graceful steps flow together!'],
          trainerPokemon: { speciesId: 'espeon', level: 17, moves: ['confusion', 'quickattack', 'tailwhip'] },
          trainerTeam: [
            { speciesId: 'espeon', level: 17, moves: ['confusion', 'quickattack', 'tailwhip'] },
          ],
        }
      ),
      makeNpc('kimono_zuki', 6, 2, 'DOWN', 'kimono_girl', '👘 KIMONO ZUKI', 
        ['My UMBREON dances beneath the moon!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'kimono_zuki', trainerClass: 'KIMONO_GIRL',
          trainerName: 'Kimono Girl Zuki',
          visionRange: 0,
          movementType: 'SPINRANDOM',
          challengePages: ['KIMONO ZUKI: Moonlight reveals the true bond of friendship!'],
          trainerPokemon: { speciesId: 'umbreon', level: 17, moves: ['pursuit', 'quickattack', 'sandattack'] },
          trainerTeam: [
            { speciesId: 'umbreon', level: 17, moves: ['pursuit', 'quickattack', 'sandattack'] },
          ],
        }
      ),
      makeNpc('kimono_kuni', 9, 1, 'DOWN', 'kimono_girl', '👘 KIMONO KUNI', 
        ['My VAPOREON melts into pure water!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'kimono_kuni', trainerClass: 'KIMONO_GIRL',
          trainerName: 'Kimono Girl Kuni',
          visionRange: 0,
          movementType: 'SPINRANDOM',
          challengePages: ['KIMONO KUNI: Flow gracefully like a sparkling stream!'],
          trainerPokemon: { speciesId: 'vaporeon', level: 17, moves: ['watergun', 'quickattack', 'sandattack'] },
          trainerTeam: [
            { speciesId: 'vaporeon', level: 17, moves: ['watergun', 'quickattack', 'sandattack'] },
          ],
        }
      ),
      makeNpc('kimono_miki', 11, 2, 'DOWN', 'kimono_girl', '👘 KIMONO MIKI', 
        ['My JOLTEON strikes like a crack of lightning!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'kimono_miki', trainerClass: 'KIMONO_GIRL',
          trainerName: 'Kimono Girl Miki',
          visionRange: 0,
          movementType: 'SPINRANDOM',
          challengePages: ['KIMONO MIKI: Feel the electric pulse of our sacred dance!'],
          trainerPokemon: { speciesId: 'jolteon', level: 17, moves: ['thundershock', 'quickattack', 'sandattack'] },
          trainerTeam: [
            { speciesId: 'jolteon', level: 17, moves: ['thundershock', 'quickattack', 'sandattack'] },
          ],
        }
      ),
      makeNpc('surf_gentleman', 7, 10, 'UP', 'gentleman', '🎩 ADMIRER', 
        [
          'Bravo! Magnificent! You defeated all five KIMONO GIRLS with peerless grace!',
          'Take this HM03 SURF! With the FOGBADGE, your POKéMON can carry you across oceans and lakes!',
        ]
      ),
    ],
    ecruteak_itemfinder_house: [
      makeNpc('item_man', 2, 3, 'DOWN', 'fat_man', '🔍 ITEM COLLECTOR', 
        [
          "There are countless items hidden in the grass, rocks, and ruins of Johto that aren't obvious to the naked eye.",
          'Aha! I see you already have the upgraded Neo-Kanto Dowsing Machine equipped! It projects a real-time radar beam pointing straight toward buried treasures within 8 paces!',
        ]
      ),
    ],
    ecruteak_lugia_speech_house: [
      makeNpc(
        'ecruteak_lugia_gramps',
        2,
        3,
        'DOWN',
        'gramps',
        '👴 OLD MAN',
        [
          'This happened when I was young.',
          'The sky suddenly turned black. A giant flying POKéMON was blocking out the sun.',
          'I wonder what that POKéMON was? It was like a bird and a dragon.',
        ],
        { movementType: 'SPINRANDOM' }
      ),
      makeNpc(
        'ecruteak_lugia_youngster',
        5,
        4,
        'LEFT',
        'youngster',
        '👦 YOUNGSTER',
        [
          'Is there really a POKéMON that big?',
          'If it exists, it must be powerful.',
        ]
      ),
    ],
    burned_tower_1f: [
      makeNpc('burned_tower_1f_rock_1', 15, 4, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('eusine', 12, 12, 'LEFT', 'eusine', '🎩 EUSINE', 
        [
          "I'm EUSINE! I’ve spent my entire life pursuing the legendary SUICUNE across the world!",
          'It is said to represent the north wind and pure water!',
          'Morty and I have been investigating the mysterious aura pulsating beneath this floor.',
        ],
        { movementType: 'WANDER', wanderRadius: 1 }
      ),
      makeNpc('morty_burned', 14, 14, 'DOWN', 'morty', '👻 MORTY', 
        [
          'ECRUTEAK GYM LEADER MORTY: The BURNED TOWER burned down 150 years ago in a lightning storm.',
          'Three nameless POKéMON perished here, but were revived by the rainbow phoenix into legends.',
          'Until the spirits show themselves, I meditate here in solemn contemplation.',
        ],
        { movementType: 'WANDER', wanderRadius: 1 }
      ),
      makeNpc('silver_burned', 8, 9, 'LEFT', 'silver', '❓ RIVAL SILVER', 
        [
          'SILVER: …Hmph! What are you doing here?',
          'Only weak trainers talk about legendaries. I only care about strong, ruthless POKéMON!',
        ],
        {
          action: 'RIVAL_BURNED_TOWER_BATTLE',
          trainerId: 'silver_burned',
          trainerName: 'Rival Silver',
          challengePages: [
            'SILVER: …Hmph! You followed me all the way to ECRUTEAK?',
            "Don't tell me you're chasing myths about legendary beasts too! Weaklings need legends. I only need supreme power!",
            "Get out of my way! I'll show you what real strength looks like!",
          ],
        }
      ),
    ],
    burned_tower_b1f: [
      makeNpc('burned_tower_b1f_boulder', 17, 8, 'DOWN', 'boulder', '🪨 BOULDER', ['A large boulder blocks the path.', 'A Pokémon with STRENGTH could shove it aside!'], { action: 'STRENGTH_BOULDER' }),
      makeNpc('burned_raikou', 7, 3, 'DOWN', 'raikou', '⚡ RAIKOU',
        ['RAIKOU stands petrified like a statue atop the stone pedestal…'],
        { action: 'BEASTS_AWAKENING' }
      ),
      makeNpc('beasts', 10, 4, 'DOWN', 'suicune', '💎 SUICUNE', 
        [
          'Three majestic beasts stand petrified in stone: RAIKOU, ENTEI, and SUICUNE!',
          'As you approach, their eyes glow with ancient celestial energy!',
          'They roar and leap from the subterranean cavern, scattering across the Johto overworld!',
        ],
        {
          action: 'BEASTS_AWAKENING',
        }
      ),
      makeNpc('burned_entei', 12, 3, 'DOWN', 'entei', '🔥 ENTEI',
        ['ENTEI stands petrified like a statue atop the stone pedestal…'],
        { action: 'BEASTS_AWAKENING' }
      ),
    ],
    ecruteak_tin_tower_entrance: [
      makeNpc('tin_tower_entrance_sage_1', 4, 6, 'DOWN', 'sage', '🏮 SAGE',
        [
          "TIN TOWER is off limits to anyone without ECRUTEAK GYM's BADGE.",
          "Sorry, but you'll have to leave.",
        ],
        { action: 'ECRUTEAK_TIN_TOWER_ENTRANCE_SAGE_EVENT' }
      ),
      makeNpc('tin_tower_entrance_sage_2', 5, 6, 'DOWN', 'sage', '🏮 SAGE',
        [
          "TIN TOWER is off limits to anyone without ECRUTEAK GYM's BADGE.",
          "Sorry, but you'll have to leave.",
        ],
        { action: 'ECRUTEAK_TIN_TOWER_ENTRANCE_SAGE_EVENT' }
      ),
      makeNpc('tin_tower_entrance_wandering_sage', 6, 9, 'DOWN', 'sage', '🏮 SAGE',
        [
          'The TIN TOWER ahead is a nine-tier tower of divine beauty.',
          'It soothes the soul of all who see it.',
        ],
        { movementType: 'WANDER', wanderRadius: 1, action: 'ECRUTEAK_TIN_TOWER_ENTRANCE_SAGE_EVENT' }
      ),
      makeNpc('tin_tower_entrance_gramps', 3, 11, 'DOWN', 'elder', '👴 ELDER',
        [
          'Two towers… Two POKéMON…',
          'But when one burned down, both POKéMON flew away, never to return.',
        ],
        { movementType: 'WANDER', wanderRadius: 1 }
      ),
    ],
    wise_trios_room: [
      makeNpc('wise_trio_room_sage_1', 6, 2, 'DOWN', 'sage', '🏮 SAGE',
        [
          'Astounding…',
          'SUICUNE, ENTEI and RAIKOU have arisen from their sleep…',
          'Is the legend coming true?',
        ],
        { movementType: 'SPINRANDOM' }
      ),
      makeNpc('wise_trio_room_sage_2', 6, 7, 'LEFT', 'sage', '🏮 SAGE',
        [
          'We train at the BURNED TOWER, but we’ve never heard of a hole opening up there before.',
          'It must have been deliberately made by someone.',
        ],
        { movementType: 'WALK_LEFT_RIGHT', wanderRadius: 1 }
      ),
      makeNpc('wise_trio_room_sage_3', 7, 5, 'LEFT', 'sage', '🏮 SAGE',
        [
          'We, the WISE TRIO, are the protectors of the legendary POKéMON.',
        ]
      ),
      makeNpc('wise_trio_room_gaku', 4, 2, 'DOWN', 'sage', '🏮 SAGE GAKU',
        [
          'Ah, so it is you who claim to have seen SUICUNE, ENTEI and RAIKOU while they slept?',
          'Unbelievable!',
          "Legend has it that they can't be seen while they sleep…",
        ],
        {
          action: 'WISE_TRIOS_ROOM_SAGE_EVENT',
          trainerId: 'wise_trio_gaku', trainerClass: 'SAGE',
          trainerName: 'Sage Gaku',
          visionRange: 2,
          challengePages: [
            'Legend has it that upon the emergence of a trainer who has the ability to touch the souls of POKéMON, a POKéMON will come forth to put that trainer to test at the TIN TOWER.',
            'The legend has come true! The legendary POKéMON SUICUNE has arrived!',
            'We, the WISE TRIO, shall test your worthiness to go inside!',
          ],
          defeatPages: ['Stronger than we thought? Perhaps…'],
          trainerTeam: [
            { speciesId: 'noctowl', level: 32, moves: ['hypnosis', 'confusion', 'tackle', 'reflect'] },
            { speciesId: 'flareon', level: 32, moves: ['flamethrower', 'quickattack', 'bite', 'sandattack'] },
          ],
        }
      ),
      makeNpc('wise_trio_room_masa', 4, 6, 'UP', 'sage', '🏮 SAGE MASA',
        [
          'In the past, there were two nine-tier towers here: the BRASS TOWER and the TIN TOWER.',
          'About 150 years ago, a lightning bolt struck one of the TOWERS. It burned for three days until a sudden downpour put out the blaze.',
          'And that is how the BURNED TOWER came to be.',
        ],
        {
          action: 'WISE_TRIOS_ROOM_SAGE_EVENT',
          trainerId: 'wise_trio_masa', trainerClass: 'SAGE',
          trainerName: 'Sage Masa',
          visionRange: 2,
          challengePages: ['Can you be trusted with the truth? I must ascertain your worthiness.'],
          defeatPages: ['…I will tell you the truth…'],
          trainerTeam: [
            { speciesId: 'noctowl', level: 32, moves: ['hypnosis', 'confusion', 'tackle', 'reflect'] },
            { speciesId: 'jolteon', level: 32, moves: ['thundershock', 'quickattack', 'pinmissile', 'sandattack'] },
          ],
        }
      ),
      makeNpc('wise_trio_room_koji', 6, 4, 'LEFT', 'sage', '🏮 SAGE KOJI',
        [
          'Please, do go on.',
          'SUICUNE will put you to the test.',
        ],
        {
          action: 'WISE_TRIOS_ROOM_SAGE_EVENT',
          trainerId: 'wise_trio_koji', trainerClass: 'SAGE',
          trainerName: 'Sage Koji',
          visionRange: 2,
          challengePages: ['Let me see your power!'],
          defeatPages: ['Too strong! Why?'],
          trainerTeam: [
            { speciesId: 'noctowl', level: 32, moves: ['hypnosis', 'confusion', 'tackle', 'reflect'] },
            { speciesId: 'vaporeon', level: 32, moves: ['watergun', 'quickattack', 'aurorabeam', 'sandattack'] },
          ],
        }
      ),
    ],
    tin_tower_1f: [
      makeNpc('suicune_altar', 9, 9, 'DOWN', 'suicune', '💎 SUICUNE', 
        [
          "SUICUNE: Gurr-oooh! The crystal beast radiates pure, divine luminescence!",
        ],
        { action: 'SUICUNE_TIN_TOWER_EVENT' }
      ),
      makeNpc('tin_tower_sage', 9, 1, 'DOWN', 'sage', '🏮 TOWER SAGE', 
        [
          'Only those who carry the CLEAR BELL and RAINBOW WING may ascend the sacred staircase to the summit of TIN TOWER!',
        ],
        { action: 'TIN_TOWER_SAGE_EVENT', movementType: 'STILL' }
      ),
      makeNpc('wise_trio_gaku', 5, 9, 'DOWN', 'sage', '🏮 SAGE GAKU',
        ['GAKU: We three sages guard the sacred heights of TIN TOWER.'],
        {
          action: 'WISE_TRIO_SAGE_EVENT',
          trainerId: 'wise_trio_gaku',
          trainerName: 'Sage Gaku',
          movementType: 'SPINRANDOM',
          challengePages: ['SAGE GAKU: According to legend, three nameless Pokémon perished in the burning tower! Prove your strength!'],
          trainerTeam: [
            { speciesId: 'noctowl', level: 32, moves: ['hypnosis', 'confusion', 'tackle', 'reflect'] },
            { speciesId: 'flareon', level: 32, moves: ['flamethrower', 'quickattack', 'bite', 'sandattack'] },
          ],
        }
      ),
      makeNpc('wise_trio_masa', 11, 11, 'DOWN', 'sage', '🏮 SAGE MASA',
        ['MASA: The crystal beast honors only those of tranquil, resolute purpose.'],
        {
          action: 'WISE_TRIO_SAGE_EVENT',
          trainerId: 'wise_trio_masa',
          trainerName: 'Sage Masa',
          movementType: 'SPINRANDOM',
          challengePages: ['SAGE MASA: When lightning struck the tower, the legend of the beasts was born! Show me your spirit!'],
          trainerTeam: [
            { speciesId: 'noctowl', level: 32, moves: ['hypnosis', 'confusion', 'tackle', 'reflect'] },
            { speciesId: 'jolteon', level: 32, moves: ['thundershock', 'quickattack', 'pinmissile', 'sandattack'] },
          ],
        }
      ),
      makeNpc('wise_trio_koji', 14, 6, 'DOWN', 'sage', '🏮 SAGE KOJI',
        ['KOJI: Legends tell of the brass tower enveloped in storm, fire, and rain.'],
        {
          action: 'WISE_TRIO_SAGE_EVENT',
          trainerId: 'wise_trio_koji',
          trainerName: 'Sage Koji',
          movementType: 'SPINRANDOM',
          challengePages: ['SAGE KOJI: SUICUNE is the reincarnation of northern winds that purifies the world! Face my trial!'],
          trainerTeam: [
            { speciesId: 'noctowl', level: 32, moves: ['hypnosis', 'confusion', 'tackle', 'reflect'] },
            { speciesId: 'vaporeon', level: 32, moves: ['watergun', 'quickattack', 'aurorabeam', 'sandattack'] },
          ],
        }
      ),
      makeNpc('tin_tower_eusine', 8, 3, 'DOWN', 'eusine', '🎩 EUSINE',
        ['EUSINE: Amazing, truly magnificent! You and SUICUNE have forged a mythic bond.'],
        { action: 'TIN_TOWER_EUSINE_EVENT', movementType: 'SPINRANDOM' }
      ),
      // TinTower1FSage4Script & TinTower1FSage6Script (`maps/TinTower1F.asm`, EVENT_TIN_TOWER_1F_WISE_TRIO_2).
      makeNpc('tin_tower_1f_sage_4', 4, 2, 'DOWN', 'sage', 'SAGE',
        ['HO-OH appears to have descended upon this, the TIN TOWER!'],
        { movementType: 'WALK_UP_DOWN' }
      ),
      makeNpc('tin_tower_1f_sage_6', 14, 2, 'DOWN', 'sage', 'SAGE',
        ['I believe you are being tested.', 'Free your mind from uncertainty, and advance.'],
        { movementType: 'WALK_LEFT_RIGHT' }
      ),
    ],

    tin_tower_roof: [
      makeNpc('ho_oh_boss', 9, 5, 'DOWN', 'ho_oh', '🌈 HO-OH', [
        'HO-OH: Shaoooh!',
      ], { action: 'HO_OH_BOSS_EVENT' }),
    ],

    // ==========================================
    // PHASE 10: WESTERN JOHTO NPCS
    // ==========================================

    route_38: [
      makeNpc('schoolboy_chad', 4, 1, 'RIGHT', 'boy', '🎒 SCHOOLBOY CHAD', ['Mr. Mime creates invisible walls!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'schoolboy_chad', trainerClass: 'SCHOOLBOY',
        trainerName: 'Schoolboy Chad',
        visionRange: 1,
        challengePages: ['CHAD: I study Pokémon battle theory every single day! Let me show you!'],
        trainerPokemon: { speciesId: 'mrmime', level: 19, moves: ['confusion', 'lightscreen', 'reflect'] },
        trainerTeam: [{ speciesId: 'mrmime', level: 19, moves: ['confusion', 'lightscreen', 'reflect'] }],
      }),
      makeNpc('lass_dana', 15, 3, 'DOWN', 'girl', '🎀 LASS DANA', ['Flaaffy’s wool is so soft and warm!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'lass_dana', trainerClass: 'LASS',
        trainerName: 'Lass Dana',
        visionRange: 2,
        challengePages: ['DANA: My Flaaffy is cute and shockingly strong!'],
        trainerPokemon: { speciesId: 'flaaffy', level: 18, moves: ['tackle', 'growl', 'thundershock', 'thunderwave'] },
        trainerTeam: [
          { speciesId: 'flaaffy', level: 18, moves: ['tackle', 'growl', 'thundershock', 'thunderwave'] },
          { speciesId: 'psyduck', level: 18, moves: ['scratch', 'tailwhip', 'disable', 'confusion'] },
        ],
      }),
      makeNpc('beauty_valerie', 19, 9, 'DOWN', 'girl', '💄 BEAUTY VALERIE', ['Dandelion Pokémon drift on the breeze.'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'beauty_valerie', trainerClass: 'BEAUTY',
        trainerName: 'Beauty Valerie',
        visionRange: 1,
        challengePages: ['VALERIE: Hi there! Care for a lovely battle along Route 38?'],
        trainerPokemon: { speciesId: 'hoppip', level: 17, moves: ['synthesis', 'tailwhip', 'tackle', 'poisonpowder'] },
        trainerTeam: [
          { speciesId: 'hoppip', level: 17, moves: ['synthesis', 'tailwhip', 'tackle', 'poisonpowder'] },
          { speciesId: 'skiploom', level: 17, moves: ['synthesis', 'tailwhip', 'tackle', 'stunspore'] },
        ],
      }),
      makeNpc('sailor_harry', 24, 5, 'LEFT', 'fisherman', '⚓ SAILOR HARRY', ['Wooper loves damp marshes!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'sailor_harry', trainerClass: 'SAILOR',
        trainerName: 'Sailor Harry',
        visionRange: 2,
        challengePages: ['HARRY: Ahoy! A sailor never shies away from a brisk battle!'],
        trainerPokemon: { speciesId: 'wooper', level: 19, moves: ['watergun', 'slam', 'tailwhip'] },
        trainerTeam: [{ speciesId: 'wooper', level: 19, moves: ['watergun', 'slam', 'tailwhip'] }],
      }),
      makeNpc('bird_keeper_toby', 12, 15, 'DOWN', 'bird_keeper', '🦅 BIRD KEEPER TOBY',
        ['I plan to train in CIANWOOD CITY to teach my POKéMON how to FLY.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'bird_keeper_toby', trainerClass: 'BIRD_KEEPER',
          trainerName: 'Bird Keeper Toby',
          visionRange: 1,
          challengePages: ['BIRD KEEPER TOBY: Fly high into the sky, my beloved bird POKéMON!'],
          trainerPokemon: { speciesId: 'doduo', level: 15, moves: ['peck', 'growl', 'pursuit', 'furyattack'] },
          trainerTeam: [
            { speciesId: 'doduo', level: 15, moves: ['peck', 'growl', 'pursuit', 'furyattack'] },
            { speciesId: 'doduo', level: 16, moves: ['peck', 'growl', 'pursuit', 'furyattack'] },
            { speciesId: 'doduo', level: 17, moves: ['peck', 'growl', 'pursuit', 'furyattack'] },
          ],
        }
      ),
      makeNpc('beauty_olivia', 5, 8, 'DOWN', 'beauty', '💄 BEAUTY OLIVIA',
        ['MOOMOO MILK is good for beauty and health, but inconveniently, they only sell a bottle at a time.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'beauty_olivia', trainerClass: 'BEAUTY',
          trainerName: 'Beauty Olivia',
          visionRange: 1,
          challengePages: ["BEAUTY OLIVIA: Don't you think my POKéMON and I are beautiful?"],
          trainerPokemon: { speciesId: 'corsola', level: 19, moves: ['tackle', 'harden', 'watergun', 'recover'] },
          trainerTeam: [{ speciesId: 'corsola', level: 19, moves: ['tackle', 'harden', 'watergun', 'recover'] }],
        }
      ),
    ],

    route_38_ecruteak_gate: [
      makeNpc('route_38_officer', 5, 2, 'DOWN', 'teacher', '👮 OFFICER', [
        'Where are you headed? Olivine City is further west across Route 39.',
      ]),
    ],

    route_39: [
      makeNpc('sailor_eugene', 13, 29, 'LEFT', 'fisherman', '⚓ SAILOR EUGENE',
        ['My POKéMON were caught and raised overseas. They are my companions on long voyages.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'sailor_eugene', trainerClass: 'SAILOR',
          trainerName: 'Sailor Eugene',
          visionRange: 5,
          challengePages: ['EUGENE: I just got back to OLIVINE! So how about a POKéMON battle?'],
          trainerPokemon: { speciesId: 'poliwhirl', level: 17, moves: ['watergun', 'hypnosis', 'doubleslap'] },
          trainerTeam: [
            { speciesId: 'poliwhirl', level: 17, moves: ['watergun', 'hypnosis', 'doubleslap'] },
            { speciesId: 'raticate', level: 17, moves: ['tackle', 'tailwhip', 'quickattack', 'hyperfang'] },
            { speciesId: 'krabby', level: 19, moves: ['bubble', 'leer', 'vicegrip', 'harden'] },
          ],
        }
      ),
      makeNpc('pokefan_derek', 10, 22, 'UP', 'fat_man', '🧢 POKéFAN DEREK', ['Pikachu’s cheeks spark with joy!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'pokefan_derek', trainerClass: 'POKEFANM',
        trainerName: 'Pokéfan Derek',
        visionRange: 4,
        challengePages: ['DEREK: Look at my adorable partner Pikachu! Isn’t it the greatest?'],
        trainerPokemon: { speciesId: 'pikachu', level: 17, moves: ['thundershock', 'growl', 'tailwhip', 'thunderwave'], heldItem: 'berry' },
        trainerTeam: [{ speciesId: 'pikachu', level: 17, moves: ['thundershock', 'growl', 'tailwhip', 'thunderwave'], heldItem: 'berry' }],
      }),
      makeNpc('pokefan_ruth', 11, 19, 'RIGHT', 'teacher', '👒 POKéFAN RUTH',
        ["Do you know about baby POKéMON? I bet they're just adorable!"],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'pokefan_ruth', trainerClass: 'POKEFANF',
          trainerName: 'Pokéfan Ruth',
          visionRange: 4,
          challengePages: ["POKéFAN RUTH: Such darling POKéMON. Let's show our POKéMON together at the same time."],
          trainerPokemon: { speciesId: 'pikachu', level: 17, moves: ['thundershock', 'growl', 'tailwhip', 'quickattack'], heldItem: 'berry' },
          trainerTeam: [{ speciesId: 'pikachu', level: 17, moves: ['thundershock', 'growl', 'tailwhip', 'quickattack'], heldItem: 'berry' }],
        }
      ),
      makeNpc('psychic_norman', 13, 7, 'DOWN', 'psychic', '🔮 PSYCHIC NORMAN',
        ['You know how POKéMON have different abilities? People are like that too. Everyone has different potential.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'psychic_norman', trainerClass: 'PSYCHIC_T',
          trainerName: 'Psychic Norman',
          visionRange: 1,
          challengePages: ['PSYCHIC NORMAN: Let me see what your POKéMON are capable of.'],
          trainerPokemon: { speciesId: 'slowpoke', level: 17, moves: ['tackle', 'growl', 'watergun'] },
          trainerTeam: [
            { speciesId: 'slowpoke', level: 17, moves: ['tackle', 'growl', 'watergun'] },
            { speciesId: 'slowpoke', level: 20, moves: ['curse', 'bodyslam', 'watergun', 'confusion'] },
          ],
        }
      ),
      makeNpc('pokefan_jaime', 4, 22, 'DOWN', 'teacher', '🌾 POKéFAN JAIME',
        ['I met my MEOWTH at night, right here on ROUTE 39. It seems to become friendlier by training here than anywhere else.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'pokefan_jaime', trainerClass: 'POKEFANF',
          trainerName: 'Pokéfan Jaime',
          visionRange: 2,
          challengePages: ["POKéFAN JAIME: You came at just the right time. Let's battle."],
          trainerPokemon: { speciesId: 'meowth', level: 16, moves: ['scratch', 'growl', 'bite', 'payday'], heldItem: 'berry' },
          trainerTeam: [{ speciesId: 'meowth', level: 16, moves: ['scratch', 'growl', 'bite', 'payday'], heldItem: 'berry' }],
        }
      ),
      makeNpc('route_39_miltank_1', 3, 12, 'DOWN', 'miltank', '🐮 MILTANK', ['MILTANK: Mooo!']),
      makeNpc('route_39_miltank_2', 6, 11, 'DOWN', 'miltank', '🐮 MILTANK', ['MILTANK: Mooo!']),
      makeNpc('route_39_miltank_3', 4, 15, 'DOWN', 'miltank', '🐮 MILTANK', ['MILTANK: Mooo!']),
      makeNpc('route_39_miltank_4', 8, 13, 'DOWN', 'miltank', '🐮 MILTANK', ['MILTANK: Mooo!']),
    ],

    route_39_barn: [
      makeNpc('moomoo_miltank', 3, 3, 'DOWN', 'miltank', '🐮 MILTANK', [
        'MILTANK: Mooo! (It looks healthy and full of life!)',
      ]),
      makeNpc('barn_twin_1', 2, 3, 'RIGHT', 'girl', '👧 TWIN LULU', [
        'We take good care of Miltank every single day!',
      ]),
      makeNpc('barn_twin_2', 4, 3, 'LEFT', 'girl', '👧 TWIN NANA', [
        'Fresh Moomoo Milk makes both humans and POKéMON strong!',
      ]),
    ],

    route_39_farmhouse: [
      makeNpc('dairy_farmer', 3, 2, 'DOWN', 'fat_man', '👨‍🌾 DAIRY FARMER', [
        'Welcome to MOOMOO FARM! Our Moomoo Milk is famous all across Johto and Kanto.',
      ]),
      makeNpc('farmer_wife', 5, 4, 'LEFT', 'teacher', '👩‍🌾 FARMER’S WIFE', [
        'Drinking nutritious milk every morning keeps our family full of energy!',
      ]),
    ],
  };
}
