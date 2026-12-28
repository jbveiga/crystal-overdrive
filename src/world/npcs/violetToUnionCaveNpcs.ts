/**
 * @fileoverview violetToUnionCaveNpcs domain module implementation.
 * @module world/npcs/violetToUnionCaveNpcs
 * @role violetToUnionCaveNpcs Component
 * @exports createVioletToUnionCaveNpcs
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-229: Implementation | L230-458: Handlers & Exports
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createVioletToUnionCaveNpcs(): Record<string, GridEntity[]> {
  return {
    violet_gym: [
      makeNpc('gym_guide', 7, 13, 'DOWN', 'fat_man', '🕶️ GYM GUIDE', 
        [
          "Yo! I'm no trainer, but I can give some advice! Believe me! If you believe, a championship dream can come true. You believe? Then listen.",
          'The grass-type is weak against the flying-type. Keep this in mind.',
        ]
      ),
      makeNpc('bird_keeper_abe', 2, 10, 'RIGHT', 'bird_keeper', '🦅 BIRD KEEPER ABE', 
        [
          "This can't be true!",
        ],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'bird_keeper_abe',
          trainerClass: 'BIRD_KEEPER',
          trainerName: 'Bird Keeper Abe',
          visionRange: 3,
          challengePages: [
            'BIRD KEEPER ABE: Let me see if you are good enough to face FALKNER!',
          ],
          trainerPokemon: {
            speciesId: 'spearow',
            level: 9,
            moves: ['peck', 'growl', 'leer'],
          },
          trainerTeam: [
            { speciesId: 'spearow', level: 9, moves: ['peck', 'growl', 'leer'] },
          ],
        }
      ),
      makeNpc('bird_keeper_rod', 7, 6, 'LEFT', 'bird_keeper', '🦅 BIRD KEEPER ROD', 
        [
          "FALKNER's skills are for real! Don't get cocky just because you beat me!",
        ],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'bird_keeper_rod',
          trainerClass: 'BIRD_KEEPER',
          trainerName: 'Bird Keeper Rod',
          visionRange: 3,
          challengePages: [
            'BIRD KEEPER ROD: The keyword is guts! Those here are training night and day to become bird POKéMON masters. Come on!',
          ],
          trainerPokemon: {
            speciesId: 'pidgey',
            level: 7,
            moves: ['tackle', 'sandattack'],
          },
          trainerTeam: [
            { speciesId: 'pidgey', level: 7, moves: ['tackle', 'sandattack'] },
            { speciesId: 'pidgey', level: 7, moves: ['tackle', 'sandattack'] },
          ],
        }
      ),
      makeNpc('falkner', 5, 1, 'DOWN', 'falkner', '🦅 LEADER FALKNER', 
        [
          "FALKNER: …Darn! My dad's cherished bird POKéMON… All right. Take this. It's the official POKéMON LEAGUE ZEPHYRBADGE!",
          "There are POKéMON GYMS in cities and towns ahead. You should test your skills at these GYMS. I'm going to train harder to become the greatest bird master!",
        ],
        {
          action: 'FALKNER_EVENT',
          trainerId: 'falkner',
          trainerClass: 'FALKNER',
          trainerName: 'Leader Falkner',
          challengePages: [
            "FALKNER: I'm FALKNER, the VIOLET CITY POKéMON GYM leader! People say you can clip flying-type wings with a jolt of electricity… I won't allow such insults to bird POKéMON! I'll show you the real power of the magnificent bird POKéMON!",
          ],
          trainerPokemon: {
            speciesId: 'pidgey',
            level: 7,
            moves: ['tackle', 'mudslap'],
          },
          trainerTeam: [
            { speciesId: 'pidgey', level: 7, moves: ['tackle', 'mudslap'] },
            { speciesId: 'pidgeotto', level: 9, moves: ['tackle', 'mudslap', 'gust'] },
          ],
        }
      ),
    ],
    violet_poke_center: [
      makeNpc('nurse_violet', 3, 1, 'DOWN', 'nurse', '💖 NURSE JOY', 
        [
          'Welcome to our POKéMON CENTER!',
          'We can heal your POKéMON back to perfect health in just a moment!',
        ],
        { talkAcrossCounter: true, action: 'HEAL_AND_SAVE' }
      ),
      makeNpc(
        'elms_aide',
        1,
        4,
        'RIGHT',
        'teacher',
        "🔬 PROF. ELM'S AIDE",
        [
          "AIDE: I'm waiting for a promising young trainer on behalf of PROF. ELM.",
        ],
        {
          action: 'ELMS_AIDE_EVENT',
        }
      ),
    ],
    violet_mart: [
      makeNpc('mart_clerk_violet', 1, 3, 'RIGHT', 'boy', '🛒 MART CLERK', 
        ['Welcome to the VIOLET CITY POKéMON MART! How may I serve you?'],
        { talkAcrossCounter: true, action: 'OPEN_MART' }
      ),
    ],
    violet_city: [
      // Route 32 checkpoint: two attendants block the 2-tile south corridor until Zephyr Badge + Mystery Egg
      makeNpc('violet_r32_attendant_w', 14, 33, 'UP', 'officer', '🧑‍✈️ ATTENDANT',
        ['ATTENDANT: The road south to ROUTE 32 is closed to trainers who are not ready.']
      ),
      makeNpc('violet_r32_attendant_e', 15, 33, 'UP', 'officer', '🧑‍✈️ ATTENDANT',
        ['ATTENDANT: The road south to ROUTE 32 is closed to trainers who are not ready.']
      ),
      // Beside the road (never blocks): shown to players who are already past the checkpoint but never got the Miracle Seed
      makeNpc('violet_r32_attendant_side', 12, 31, 'RIGHT', 'officer', '🧑‍✈️ ATTENDANT',
        ['ATTENDANT: Welcome back! Come see me when you have the ZEPHYR BADGE and the MYSTERY EGG.']
      ),
      makeNpc('earl', 13, 16, 'DOWN', 'earl', '🎓 EARL DERVISH', 
        [
          'Twirl! Twirl! Did you beat FALKNER at the GYM? Magnificent!',
          'I am EARL! I teach young trainers all about POKéMON at the POKéMON ACADEMY right behind me!',
        ],
        { wanders: true }
      ),
      makeNpc('violet_girl', 14, 20, 'RIGHT', 'girl', '👧 VIOLET LASS', 
        [
          'Ghosts are rumored to appear in SPROUT TOWER at night.',
          'Wait—you already climbed to the top and defeated ELDER LI?! Amazing!',
        ],
        { wanders: true }
      ),
      makeNpc('violet_bird_trainer', 26, 25, 'LEFT', 'bird_keeper', '🦅 BIRD FAN', 
        [
          'Hey, are you a POKéMON trainer? PIDGEY and SPEAROW are both Flying-types, but SPEAROW has a much fiercer Attack stat!',
        ]
      ),
    ],
    earls_pokemon_academy: [
      makeNpc('earl_teacher', 4, 2, 'DOWN', 'earl', '🎓 PROFESSOR EARL', 
        [
          'Twirl! Welcome to EARL\'S POKéMON ACADEMY!',
          'In battle, a move matching your POKéMON\'s own type deals 1.5x damage! That\'s Same-Type Attack Bonus!',
        ]
      ),
      makeNpc('academy_boy', 2, 5, 'UP', 'boy', '👦 STUDENT', 
        [
          "I'm taking notes from the blackboard! PARALYSIS cuts a POKéMON's Speed in half and may prevent it from moving!",
        ]
      ),
      makeNpc('academy_girl', 5, 5, 'UP', 'girl', '👧 STUDENT', 
        [
          'Electric- and Rock-type moves are super effective against Flying-types like FALKNER\'s bird POKéMON!',
        ]
      ),
    ],
    violet_kyles_house: [
      makeNpc('kyle', 6, 5, 'RIGHT', 'boy', '👦 KYLE', 
        [
          'A POKéMON you get in a trade grows quickly, even if it can be willful if you lack GYM BADGES!',
          'I love BELLSPROUT and POLIWAG!',
        ]
      ),
      makeNpc(
        'kyle_mom',
        5,
        4,
        'LEFT',
        'mom',
        "👩 KYLE'S MOM",
        [
          'Do you collect different kinds of POKéMON? My son KYLE is always looking to trade with other trainers!',
        ]
      ),
    ],
    violet_nickname_speech_house: [
      makeNpc('nickname_teacher', 2, 3, 'RIGHT', 'teacher', '👩 NICKNAME FAN', 
        [
          'She gives her POKéMON nicknames like STRAWBERRY! Giving a POKéMON a thoughtful nickname makes your bond even stronger!',
        ]
      ),
    ],
    route_32: [
      makeNpc('r32_slowpoke_tail_merchant', 7, 70, 'DOWN', 'clerk', '🧳 MERCHANT',
        [
          'MERCHANT: Psst! Hey, kid! Wanna buy a SLOWPOKETAIL? It is a delicacy!',
          'Just ¥1,000,000! Come on, it is a bargain!',
          "...You can't carry that much money? Hmph! No SLOWPOKETAIL for you, then!",
          "Funny, though... SLOWPOKETAILs have been turning up everywhere lately. Someone's been selling them from AZALEA TOWN's well...",
        ]
      ),
      makeNpc('youngster_albert', 12, 22, 'RIGHT', 'boy', '👦 YOUNGSTER ALBERT', 
        ['I gave it my all, but your POKéMON were too tough!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'youngster_albert',
          trainerClass: 'YOUNGSTER',
          trainerName: 'Youngster Albert',
          visionRange: 3,
          challengePages: ["YOUNGSTER ALBERT: I haven't seen you around before! Let's see how good you are!"],
          trainerPokemon: { speciesId: 'rattata', level: 6, moves: ['tackle', 'quickattack'] },
          trainerTeam: [
            { speciesId: 'rattata', level: 6, moves: ['tackle', 'quickattack'] },
            { speciesId: 'zubat', level: 8, moves: ['leechlife', 'bite'] },
          ],
        }
      ),
      makeNpc('picnicker_liz', 10, 30, 'LEFT', 'girl', '👧 PICNICKER LIZ', 
        ['My NIDORAN is the cutest! Be gentle with her!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'picnicker_liz',
          trainerClass: 'PICNICKER',
          trainerName: 'Picnicker Liz',
          visionRange: 1,
          challengePages: ['PICNICKER LIZ: Uh-oh, a trainer! My NIDORAN wants to play!'],
          trainerPokemon: { speciesId: 'nidoranf', level: 9, moves: ['tackle', 'growl', 'scratch'] },
          trainerTeam: [
            { speciesId: 'nidoranf', level: 9, moves: ['tackle', 'growl', 'scratch'] },
          ],
        }
      ),
      makeNpc('camper_roland', 3, 45, 'UP', 'boy', '⛺ CAMPER ROLAND', 
        ['Camping out here with my POKéMON is the best feeling in the world!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'camper_roland',
          trainerClass: 'CAMPER',
          trainerName: 'Camper Roland',
          visionRange: 3,
          challengePages: ["CAMPER ROLAND: Hey! Don't sneak up on my campsite! Let's battle!"],
          trainerPokemon: { speciesId: 'nidoranm', level: 9, moves: ['tackle', 'leer', 'hornattack'] },
          trainerTeam: [
            { speciesId: 'nidoranm', level: 9, moves: ['tackle', 'leer', 'hornattack'] },
          ],
        }
      ),
      makeNpc('fisher_justin', 8, 49, 'DOWN', 'fisherman', '🎣 FISHER JUSTIN', 
        ['Fish are biting, but you bit harder!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'fisher_justin',
          trainerClass: 'FISHER',
          trainerName: 'Fisher Justin',
          visionRange: 1,
          challengePages: ['FISHER JUSTIN: Whoa! You startled the fish! You owe me a battle!'],
          trainerPokemon: { speciesId: 'magikarp', level: 5, moves: ['splash'] },
          trainerTeam: [
            { speciesId: 'magikarp', level: 5, moves: ['splash'] },
            { speciesId: 'magikarp', level: 5, moves: ['splash'] },
            { speciesId: 'magikarp', level: 15, moves: ['splash', 'tackle'] },
            { speciesId: 'magikarp', level: 5, moves: ['splash'] },
          ],
        }
      ),
      makeNpc('fisher_ralph', 12, 56, 'UP', 'fisherman', '🎣 FISHER RALPH', 
        ["I'm saving up for a SUPER ROD! Then I'll catch giant water POKéMON!"],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'fisher_ralph',
          trainerClass: 'FISHER',
          trainerName: 'Fisher Ralph',
          visionRange: 3,
          challengePages: ["FISHER RALPH: I'm not just good at fishing, I'm good at battling too!"],
          trainerPokemon: { speciesId: 'goldeen', level: 10, moves: ['peck', 'tailwhip', 'supersonic'] },
          trainerTeam: [
            { speciesId: 'goldeen', level: 10, moves: ['peck', 'tailwhip', 'supersonic'] },
          ],
        }
      ),
      makeNpc('frieda', 12, 67, 'DOWN', 'girl', '🎀 FRIEDA OF FRIDAY', 
        [
          "FRIEDA: Yahoo! It's Friday! I'm FRIEDA of Friday! Nice to meet you!",
          "Here's a POISON BARB to power up POISON-type moves!",
        ],
        { action: 'DAY_SIBLING_EVENT' }
      ),
      makeNpc('salesman', 11, 82, 'DOWN', 'fat_man', '🕴️ SUSPICIOUS MAN', 
        [
          'How would you like some tasty, nutritious SLOWPOKETAIL?',
          "It's only ¥9,800,000! What, you don't want it? Then step aside, kid!",
        ]
      ),
      makeNpc(
        'route_32_roar_tm_guy',
        15,
        13,
        'RIGHT',
        'fisher',
        'FISHER',
        [
          'WROOOOAR! PEOPLE RUN WHEN I ROAR! BUT YOU CAME LOOKING!',
          'THAT PLEASES ME! NOW TAKE THIS!',
        ]
      ),
    ],
    route_32_poke_center: [
      makeNpc('r32_nurse_joy', 3, 1, 'DOWN', 'nurse', '👩‍⚕️ NURSE JOY', 
        [
          'Welcome to the ROUTE 32 POKéMON CENTER!',
          'We heal your POKéMON to full health in no time.',
          'Your team is fully restored. We hope to see you again!',
        ],
        { talkAcrossCounter: true, action: 'HEAL_AND_SAVE' }
      ),
      makeNpc('r32_cooltrainer', 1, 6, 'RIGHT', 'boy', '🧢 COOLTRAINER', 
        ['UNION CAVE ahead is labyrinthine! Make sure your team is rested and you have POTIONS ready!']
      ),
      makeNpc('r32_old_rod_fisherman', 1, 4, 'DOWN', 'fisherman', '🎣 FISHING GURU', [
        'This is a great fishing spot.',
        'You saw people fishing? How about you?',
        'Would you like one of my RODS?',
      ]),
      makeNpc('r32_gentleman', 6, 4, 'LEFT', 'fat_man', '🎩 GENTLEMAN', 
        ['A fisherman gave me an OLD ROD here. It works on MAGIKARP, but you can find rarer fish deeper in caves!']
      ),
    ],
    route_32_ruins_of_alph_gate: [
      makeNpc('alph_gate_officer', 5, 2, 'DOWN', 'fat_man', '👮 OFFICER', 
        ['RUINS OF ALPH are to the west. Strange radio signals and patterns have been reported inside!']
      ),
      makeNpc('alph_gate_youngster', 1, 6, 'UP', 'boy', '👦 TOURIST', 
        ['Have you heard the weird sounds on the POKéGEAR radio near the ruins? It gives me goosebumps!']
      ),
    ],
    ruins_of_alph_outside: [
      makeNpc('alph_scientist', 11, 15, 'DOWN', 'sage', '🔬 ARCHEOLOGIST', 
        ['The stone chambers contain sliding tile puzzles that awakened ancient hieroglyphic beings known as UNOWN!']
      ),
      makeNpc('alph_youngster', 4, 20, 'DOWN', 'boy', '👦 BOY', 
        ['I heard there are secret chambers behind hidden walls that open only if you use FLASH or ESCAPE ROPE!'],
        { wanders: true }
      ),
    ],
    ruins_of_alph_research_center: [
      makeNpc('research_scientist1', 4, 5, 'UP', 'sage', '🔬 HEAD RESEARCHER', 
        ['The ruins are quiet today... We are researching ancient glyphs, but our equipment detects no active signals from the chambers.'],
        { action: 'UNOWN_DEX_EVENT' }
      ),
      makeNpc('research_scientist2', 5, 2, 'LEFT', 'sage', '🔬 RESEARCH ASSISTANT', 
        ['The past and future intertwine in these ancient stones. They date back over 1,500 years!']
      ),
    ],
    ruins_of_alph_kabuto_chamber: [
      makeNpc('kabuto_chamber_guide', 5, 5, 'DOWN', 'sage', '🏛️ CHAMBER GUIDE', 
        [
          'Welcome to this chamber. There are sliding stone panels that depict a POKéMON drawn by the ancients. Slide the panels around to form the picture.',
        ]
      ),
    ],
    // maps__DarkCaveVioletEntrance.asm / maps__DarkCaveBlackthornEntrance.asm object events
    dark_cave_violet_entrance: ([[16, 14], [27, 6], [7, 14], [36, 31]] as const).map(([x, y], i) =>
      makeNpc(`dark_cave_violet_entrance_rock_${i + 1}`, x, y, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' })
    ),
    dark_cave_blackthorn_entrance: [
      makeNpc('dark_cave_blackthorn_pharmacist', 7, 3, 'DOWN', 'super_nerd', 'PHARMACIST', []),
    ],
    union_cave_1f: [
      makeNpc('hiker_daniel', 3, 6, 'RIGHT', 'fat_man', '🥾 HIKER DANIEL', 
        ['Whoa! You broke through my rock defenses!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'hiker_daniel',
          trainerClass: 'HIKER',
          trainerName: 'Hiker Daniel',
          visionRange: 2,
          challengePages: ['HIKER DANIEL: Whoa! A traveler! My rock POKéMON love tough challenges!'],
          trainerPokemon: { speciesId: 'onix', level: 11, moves: ['tackle', 'screech', 'rockthrow'] },
          trainerTeam: [
            { speciesId: 'onix', level: 11, moves: ['tackle', 'screech', 'rockthrow'] },
          ],
        }
      ),
      makeNpc('pokemaniac_larry', 4, 21, 'RIGHT', 'boy', '🎒 POKÉMANIAC LARRY', 
        ['My rare collection... beaten?! No way!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'pokemaniac_larry',
          trainerClass: 'POKEMANIAC',
          trainerName: 'Pokemaniac Larry',
          visionRange: 3,
          challengePages: ['POKÉMANIAC LARRY: I scour dark caves to find the rarest monsters! Check mine out!'],
          trainerPokemon: { speciesId: 'slowpoke', level: 10, moves: ['confusion', 'tackle', 'yawn'] },
          trainerTeam: [
            { speciesId: 'slowpoke', level: 10, moves: ['confusion', 'tackle', 'yawn'] },
          ],
        }
      ),
      makeNpc('firebreather_ray', 15, 27, 'LEFT', 'fat_man', '🔥 FIREBREATHER RAY', 
        ['Whew! You totally quenched my flames!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'firebreather_ray',
          trainerClass: 'FIREBREATHER',
          trainerName: 'Firebreather Ray',
          visionRange: 4,
          challengePages: ['FIREBREATHER RAY: In dark caves, a blazing flame keeps away the cold! Taste this heat!'],
          trainerPokemon: { speciesId: 'vulpix', level: 9, moves: ['ember', 'tailwhip', 'quickattack'] },
          trainerTeam: [
            { speciesId: 'vulpix', level: 9, moves: ['ember', 'tailwhip', 'quickattack'] },
          ],
        }
      ),
      makeNpc('hiker_russell', 11, 8, 'DOWN', 'fat_man', '🥾 HIKER RUSSELL',
        ["All right, then! I've decided. I'm not leaving until my POKéMON get tougher!"],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'hiker_russell',
          trainerClass: 'HIKER',
          trainerName: 'Hiker Russell',
          visionRange: 1,
          challengePages: ["You're headed to AZALEA, are you?", 'Let my POKéMON see if you are good enough to battle.'],
          defeatPages: ['Oh, oh, oh!'],
          trainerPokemon: { speciesId: 'geodude', level: 4, moves: ['tackle', 'defensecurl'] },
          trainerTeam: [
            { speciesId: 'geodude', level: 4, moves: ['tackle', 'defensecurl'] },
            { speciesId: 'geodude', level: 6, moves: ['tackle', 'defensecurl', 'mudsport'] },
            { speciesId: 'geodude', level: 8, moves: ['tackle', 'defensecurl', 'rockthrow'] },
          ],
        }
      ),
      makeNpc('firebreather_bill', 14, 19, 'UP', 'fat_man', '🔥 FIREBREATHER BILL',
        ['On weekends, you can hear strange roars from deep in the cave.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'firebreather_bill',
          trainerClass: 'FIREBREATHER',
          trainerName: 'Firebreather Bill',
          visionRange: 4,
          challengePages: ["ZUBAT's SUPERSONIC keeps confusing my POKéMON.", "I'm seriously upset about that!"],
          defeatPages: ['I flamed out!'],
          trainerPokemon: { speciesId: 'koffing', level: 6, moves: ['poison_gas', 'tackle'] },
          trainerTeam: [
            { speciesId: 'koffing', level: 6, moves: ['poison_gas', 'tackle'] },
            { speciesId: 'koffing', level: 6, moves: ['poison_gas', 'tackle'] },
          ],
        }
      ),
    ],
    union_cave_b1f: [
      makeNpc('union_cave_b1f_boulder', 7, 10, 'DOWN', 'boulder', '🪨 BOULDER', ['A large boulder blocks the path.', 'A Pokémon with STRENGTH could shove it aside!'], { action: 'STRENGTH_BOULDER' }),
      makeNpc('hiker_phillip', 9, 4, 'RIGHT', 'fat_man', '🥾 HIKER PHILLIP', 
        ['I need to train harder in the subterranean depths!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'hiker_phillip',
          trainerClass: 'HIKER',
          trainerName: 'Hiker Phillip',
          visionRange: 3,
          challengePages: ['HIKER PHILLIP: The lower you go, the tougher the rocks! Are you ready?!'],
          trainerPokemon: { speciesId: 'geodude', level: 23, moves: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'] },
          trainerTeam: [
            { speciesId: 'geodude', level: 23, moves: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'] },
            { speciesId: 'geodude', level: 23, moves: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'] },
            { speciesId: 'graveler', level: 23, moves: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'] },
          ],
        }
      ),
      makeNpc('pokemaniac_andrew', 5, 32, 'LEFT', 'boy', '🎒 POKÉMANIAC ANDREW', 
        ['My MARILL is totally out of energy!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'pokemaniac_andrew',
          trainerClass: 'POKEMANIAC',
          trainerName: 'Pokemaniac Andrew',
          visionRange: 3,
          challengePages: ['POKÉMANIAC ANDREW: Look at my adorable round water buddy! Go MARILL!'],
          trainerPokemon: { speciesId: 'marowak', level: 24, moves: ['boneclub', 'headbutt', 'leer', 'focusenergy'] },
          trainerTeam: [
            { speciesId: 'marowak', level: 24, moves: ['boneclub', 'headbutt', 'leer', 'focusenergy'] },
            { speciesId: 'marowak', level: 24, moves: ['boneclub', 'headbutt', 'leer', 'focusenergy'] },
          ],
        }
      ),
      makeNpc('hiker_leonard', 16, 7, 'DOWN', 'fat_man', '🥾 HIKER LEONARD',
        ["I live down here. You can, too, if you'd like. There's plenty of room, you see."],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'hiker_leonard',
          trainerClass: 'HIKER',
          trainerName: 'Hiker Leonard',
          visionRange: 3,
          challengePages: ['What do you know! A visitor!'],
          defeatPages: ["Wahahah! You're a feisty one!"],
          trainerPokemon: { speciesId: 'geodude', level: 23, moves: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'] },
          trainerTeam: [
            { speciesId: 'geodude', level: 23, moves: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'] },
            { speciesId: 'machop', level: 25, moves: ['lowkick', 'leer', 'focusenergy', 'karatechop'] },
          ],
        }
      ),
      makeNpc('pokemaniac_calvin', 17, 30, 'LEFT', 'boy', '🎒 POKÉMANIAC CALVIN',
        ['I should compile and announce my study findings. I might even become famous like PROF.ELM.'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'pokemaniac_calvin',
          trainerClass: 'POKEMANIAC',
          trainerName: 'Pokemaniac Calvin',
          visionRange: 3,
          challengePages: ['I came all the way here to conduct my POKéMON research.', 'Let me demonstrate my findings in a real battle!'],
          defeatPages: ['You demonstrated on me!'],
          trainerPokemon: { speciesId: 'kangaskhan', level: 26, moves: ['cometpunch', 'leer', 'bite', 'tailwhip'] },
          trainerTeam: [
            { speciesId: 'kangaskhan', level: 26, moves: ['cometpunch', 'leer', 'bite', 'tailwhip'] },
          ],
        }
      ),
    ],
    union_cave_b2f: [
      makeNpc('ace_trainer_nick', 15, 19, 'DOWN', 'boy', '⭐ ACE TRAINER NICK', 
        ["Incredible skill! You're ready for anything the LEAGUE can throw at you!"],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'ace_trainer_nick',
          trainerClass: 'COOLTRAINERM',
          trainerName: 'Ace Trainer Nick',
          visionRange: 3,
          challengePages: ['ACE TRAINER NICK: Only elite trainers explore the deepest cavern waters! Battle with me!'],
          trainerPokemon: { speciesId: 'charmander', level: 26, moves: ['ember', 'smokescreen', 'rage', 'scaryface'] },
          trainerTeam: [
            { speciesId: 'charmander', level: 26, moves: ['ember', 'smokescreen', 'rage', 'scaryface'] },
            { speciesId: 'squirtle', level: 26, moves: ['withdraw', 'watergun', 'bite', 'curse'] },
            { speciesId: 'bulbasaur', level: 26, moves: ['leechseed', 'poisonpowder', 'sleeppowder', 'razorleaf'] },
          ],
        }
      ),
      makeNpc('ace_trainer_gwen', 5, 13, 'RIGHT', 'girl', '⭐ ACE TRAINER GWEN', 
        ['You and your POKéMON are in perfect sync! Remarkable battle!'],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'ace_trainer_gwen',
          trainerClass: 'COOLTRAINERF',
          trainerName: 'Ace Trainer Gwen',
          visionRange: 1,
          challengePages: ["ACE TRAINER GWEN: I'm training with my partner POKéMON in these secluded caverns! Let's see your strength!"],
          trainerPokemon: { speciesId: 'eevee', level: 26, moves: ['tailwhip', 'sandattack', 'growl', 'quickattack'] },
          trainerTeam: [
            { speciesId: 'eevee', level: 26, moves: ['tailwhip', 'sandattack', 'growl', 'quickattack'] },
            { speciesId: 'flareon', level: 22, moves: ['tackle', 'tailwhip', 'sandattack', 'ember'] },
            { speciesId: 'vaporeon', level: 22, moves: ['tackle', 'tailwhip', 'sandattack', 'watergun'] },
            { speciesId: 'jolteon', level: 22, moves: ['tackle', 'tailwhip', 'sandattack', 'thundershock'] },
          ],
        }
      ),
      makeNpc('lapras_fan', 6, 26, 'UP', 'girl', '🌊 LAPRAS ENTHUSIAST', 
        [
          'Every Friday, a beautiful wild LAPRAS swims up in this underground lake!',
          'If you use SURF, you can meet it yourself!',
        ]
      ),
      makeNpc('union_cave_lapras', 11, 31, 'DOWN', 'lapras', '🌊 LAPRAS', 
        ['Gyaoo!'],
        {
          action: 'LAPRAS_EVENT',
        }
      ),
      makeNpc('ace_trainer_emma', 3, 30, 'UP', 'girl', '⭐ ACE TRAINER EMMA',
        ["Just once a week, a POKéMON comes to the water's edge. I wanted to see that POKéMON…"],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'ace_trainer_emma',
          trainerClass: 'COOLTRAINERF',
          trainerName: 'Ace Trainer Emma',
          visionRange: 3,
          challengePages: ["If the POKéMON I liked were there, I'd go anywhere.", "That's what a real trainer does."],
          defeatPages: ["I'd rather pet my babies than this!"],
          trainerPokemon: { speciesId: 'poliwhirl', level: 28, moves: ['bubble', 'hypnosis', 'watergun', 'doubleslap'] },
          trainerTeam: [
            { speciesId: 'poliwhirl', level: 28, moves: ['bubble', 'hypnosis', 'watergun', 'doubleslap'] },
          ],
        }
      ),
    ],
    route_33: [
      makeNpc('hiker_anthony', 6, 13, 'LEFT', 'fat_man', '🥾 HIKER ANTHONY', 
        ["A rainstorm or a tough loss won't stop me from hiking through Johto!"],
        {
          action: 'TRAINER_BATTLE',
          trainerId: 'hiker_anthony',
          trainerClass: 'HIKER',
          trainerName: 'Hiker Anthony',
          visionRange: 2,
          challengePages: ['HIKER ANTHONY: Route 33 is known for sudden rainstorms! Let\'s strike like lightning!'],
          trainerPokemon: { speciesId: 'geodude', level: 11, moves: ['tackle', 'rockthrow', 'magnitude'] },
          trainerTeam: [
            { speciesId: 'geodude', level: 11, moves: ['tackle', 'rockthrow', 'magnitude'] },
            { speciesId: 'machop', level: 11, moves: ['lowkick', 'leer', 'focusenergy'] },
          ],
        }
      ),
    ],
  };
}
