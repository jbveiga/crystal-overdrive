/**
 * @fileoverview olivineToIndigoNpcs domain module implementation.
 * @module world/npcs/olivineToIndigoNpcs
 * @role olivineToIndigoNpcs Component
 * @exports createOlivineToIndigoNpcs
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-166: Implementation | L167-332: Handlers & Exports
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';
import { createMahoganyToIndigoNpcs } from './mahoganyToIndigoNpcs';
import { createSeaRoutesNpcs } from './seaRoutesNpcs';

export { createMahoganyToIndigoNpcs, createSeaRoutesNpcs };

export function createOlivineToIndigoNpcs(): Record<string, GridEntity[]> {
  return {
    olivine_city: [
      makeNpc('olivine_sailor_1', 26, 27, 'DOWN', 'fisherman', '⚓ SAILOR', [
        'The S.S. AQUA sails from this port all the way to Vermilion City in Kanto.',
      ]),
      makeNpc('olivine_youngster', 20, 13, 'DOWN', 'boy', '👦 YOUNGSTER', [
        'Have you visited the glittering Olivine Lighthouse? It shines bright over the sea!',
      ]),
      makeNpc('olivine_sailor_2', 17, 21, 'DOWN', 'fisherman', '⚓ SAILOR', [
        'Rough seas separate Olivine and Cianwood. Only strong swimmers or Surfers can cross!',
      ]),
    ],

    olivine_poke_center: [
      makeNpc('olivine_nurse', 3, 1, 'DOWN', 'nurse', '👩‍⚕️ NURSE JOY', 
        ['Welcome to the Olivine Pokémon Center!', 'We can heal your Pokémon to full health.'],
        { talkAcrossCounter: true, action: 'HEAL_AND_SAVE' }
      ),
      makeNpc('olivine_fisher', 2, 3, 'DOWN', 'fisherman', '🎣 FISHER', [
        'Fishing off the piers here can net you some rare sea POKéMON!',
      ]),
    ],

    olivine_mart: [
      makeNpc('olivine_clerk', 1, 3, 'DOWN', 'boy', '🏪 CLERK', 
        ['Welcome to Olivine Poké Mart! How may I help you?'],
        { talkAcrossCounter: true, action: 'OPEN_MART' }
      ),
    ],

    olivine_gym: [
      makeNpc('leader_jasmine', 5, 3, 'DOWN', 'girl', '🔩 LEADER JASMINE', 
        [
          'JASMINE: …Thank you for your kindness at the LIGHTHOUSE.',
          'Steel-clad determination will illuminate your path across Johto!',
        ],
        {
          action: 'JASMINE_EVENT',
          trainerId: 'jasmine', trainerClass: 'JASMINE',
          trainerName: 'Leader Jasmine',
          challengePages: [
            'JASMINE: …Thank you for your help at the LIGHTHOUSE. But as a GYM LEADER, I will use my full power!',
            'POKéMON of steel… Clad in diamond-hard scales! Steelix, let us begin!',
          ],
          trainerPokemon: { speciesId: 'magnemite', level: 30, moves: ['thunderbolt', 'thunderwave', 'sonicboom', 'supersonic'] },
          trainerTeam: [
            { speciesId: 'magnemite', level: 30, moves: ['thunderbolt', 'thunderwave', 'sonicboom', 'supersonic'] },
            { speciesId: 'magnemite', level: 30, moves: ['thunderbolt', 'thunderwave', 'sonicboom', 'supersonic'] },
            { speciesId: 'steelix', level: 35, moves: ['irontail', 'rockthrow', 'sunnyday', 'screech'] },
          ],
        }
      ),
      makeNpc('olivine_gym_guide', 7, 13, 'DOWN', 'gym_guide', '🏆 GYM GUIDE', 
        [
          'Yo! CHAMP in the making!',
          'Jasmine specializes in the newly discovered STEEL type!',
          'Steel Pokémon have impenetrable defenses against Normal, Flying, Rock, Bug, Ghost, Steel, Grass, Psychic, Ice, and Dragon!',
          'Strike them with FIRE, FIGHTING, or GROUND attacks to crack their armor!',
        ]
      ),
    ],

    olivine_cafe: [
      makeNpc('cafe_chef', 1, 2, 'DOWN', 'fat_man', '👨‍🍳 CHEF', [
        'Welcome to the Olivine Café! Our sailors love hearty stew after long voyages.',
      ]),
      makeNpc('cafe_sailor', 4, 3, 'LEFT', 'fisherman', '⚓ SAILOR', [
        'Gulp! Nothing beats a hot meal after surviving the waves!',
      ]),
    ],

    olivine_tims_house: [
      makeNpc('olivine_tim', 2, 3, 'DOWN', 'boy', '👦 TIM', [
        'My dad is a sailor. He travels all over the world and brings back amazing stories!',
      ], { action: 'TIM_TRADE' }),
    ],

    olivine_punishment_speech_house: [
      makeNpc('punishment_dad', 1, 2, 'DOWN', 'fat_man', '👨 FATHER', [
        'Along the way to CIANWOOD, there are four deserted islands.',
        'Bad kids are taken to the Whirl Islands for punishment!',
      ]),
      makeNpc('punishment_daughter', 5, 5, 'LEFT', 'girl', '👧 DAUGHTER', [
        'Whenever I do something bad, Dad scolds me!',
        'He tells me sea monsters will carry me away to the Whirl Islands!',
      ]),
    ],

    olivine_port_passage: [
      makeNpc('port_passage_pokefan_m', 17, 1, 'LEFT', 'fat_man', '🧢 POKéFAN', [
        'FAST SHIP S.S. AQUA sails from here to VERMILION CITY in KANTO!',
        'It departs regularly on Mondays and Fridays.',
      ]),
    ],

    olivine_port: [
      makeNpc('port_sailor_guard', 7, 15, 'UP', 'fisherman', '⚓ SAILOR', [
        "We don't want you to fall into the sea, so you're not allowed onto the pier without an S.S. TICKET!",
      ], { action: 'PORT_SAILOR_GUARD' }),
      makeNpc('port_fisher_1', 4, 14, 'UP', 'fisherman', '🎣 FISHER', [
        'The ocean air in the harbor is brisk! Water POKéMON bite well near the shipping piers.',
      ]),
      makeNpc('port_fisher_2', 13, 14, 'UP', 'fisherman', '🎣 FISHER', [
        "I've seen massive TENTACRUEL swimming beneath the S.S. AQUA!",
      ]),
    ],

    olivine_good_rod_house: [
      makeNpc('good_rod_guru', 2, 3, 'DOWN', 'fisherman', '🎣 FISHING GURU', [
        'OLIVINE is on the sea!',
        "And if it's on the sea, there are bound to be fish!",
        "I've fished here for 30 years.",
        'Would you like to face the sea and fish?',
      ]),
    ],

    olivine_lighthouse_1f: [
      makeNpc('lighthouse_sailor_1f', 8, 2, 'DOWN', 'fisherman', '⚓ SAILOR', [
        'People and POKéMON train by climbing up and down this lighthouse!',
      ]),
      makeNpc('lighthouse_lady_1f', 16, 9, 'DOWN', 'teacher', '👩 LADY', [
        'At the very top of the tower rests Amphy, the Ampharos whose light guides our port.',
      ]),
    ],

    olivine_lighthouse_2f: [
      makeNpc('sailor_huey', 9, 3, 'RIGHT', 'fisherman', '⚓ SAILOR HUEY', [
        'Men of the sea are always spoiling for a good fight!'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'sailor_huey', trainerClass: 'SAILOR',
        trainerName: 'Sailor Huey',
        visionRange: 3,
        challengePages: ['HUEY: Men of the sea are always spoiling for a good fight!'],
        trainerPokemon: { speciesId: 'poliwag', level: 18, moves: ['watergun', 'hypnosis', 'bubble'] },
        trainerTeam: [
          { speciesId: 'poliwag', level: 18, moves: ['watergun', 'hypnosis', 'bubble'] },
          { speciesId: 'poliwhirl', level: 18, moves: ['watergun', 'hypnosis', 'doubleslap'] },
        ],
      }),
      makeNpc('gentleman_alfred', 17, 8, 'LEFT', 'gentleman', '🎩 GENTLEMAN ALFRED', [
        'Up top is a POKéMON that keeps the LIGHTHOUSE lit. But I hear that it is sick now and cannot be cured by ordinary medicine.'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'gentleman_alfred', trainerClass: 'GENTLEMAN',
        trainerName: 'Gentleman Alfred',
        visionRange: 3,
        challengePages: ['ALFRED: Hm? This is no place for playing.'],
        trainerPokemon: { speciesId: 'noctowl', level: 20, moves: ['peck', 'hypnosis', 'reflect', 'confusion'] },
        trainerTeam: [
          { speciesId: 'noctowl', level: 20, moves: ['peck', 'hypnosis', 'reflect', 'confusion'] },
        ],
      }),
    ],

    olivine_lighthouse_3f: [
      makeNpc('bird_keeper_theo', 3, 9, 'UP', 'bird_keeper', '🦅 BIRD KEEPER THEO', ['Fearow soars above the sea.'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'bird_keeper_theo', trainerClass: 'BIRD_KEEPER',
        trainerName: 'Bird Keeper Theo',
        visionRange: 3,
        challengePages: ['THEO: The sea breeze from up high is perfect for Flying Pokémon!'],
        trainerPokemon: { speciesId: 'pidgey', level: 17, moves: ['tackle', 'sandattack', 'gust', 'quickattack'] },
        trainerTeam: [
          { speciesId: 'pidgey', level: 17, moves: ['tackle', 'sandattack', 'gust', 'quickattack'] },
          { speciesId: 'pidgey', level: 15, moves: ['tackle', 'sandattack', 'gust', 'quickattack'] },
          { speciesId: 'pidgey', level: 19, moves: ['tackle', 'sandattack', 'gust', 'quickattack'] },
          { speciesId: 'pidgey', level: 15, moves: ['tackle', 'sandattack', 'gust', 'quickattack'] },
          { speciesId: 'pidgey', level: 15, moves: ['tackle', 'sandattack', 'gust', 'quickattack'] },
        ],
      }),
      makeNpc('sailor_terrell', 9, 2, 'DOWN', 'fisherman', '⚓ SAILOR TERRELL', ['Anchors away!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'sailor_terrell', trainerClass: 'SAILOR',
        trainerName: 'Sailor Terrell',
        visionRange: 1,
        challengePages: ['TERRELL: Sailor muscles never rest! Prepare yourself!'],
        trainerPokemon: { speciesId: 'poliwhirl', level: 20, moves: ['watergun', 'hypnosis', 'doubleslap'] },
        trainerTeam: [
          { speciesId: 'poliwhirl', level: 20, moves: ['watergun', 'hypnosis', 'doubleslap'] },
        ],
      }),
      makeNpc('gentleman_preston', 13, 5, 'RIGHT', 'gentleman', '🎩 GENTLEMAN PRESTON', [
        'JASMINE used to use rock POKéMON like ONIX.'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'gentleman_preston', trainerClass: 'GENTLEMAN',
        trainerName: 'Gentleman Preston',
        visionRange: 4,
        challengePages: ['PRESTON: I travel the world to train my POKéMON. I wish to battle with you.'],
        trainerPokemon: { speciesId: 'growlithe', level: 18, moves: ['bite', 'roar', 'ember'] },
        trainerTeam: [
          { speciesId: 'growlithe', level: 18, moves: ['bite', 'roar', 'ember'] },
          { speciesId: 'growlithe', level: 18, moves: ['bite', 'roar', 'ember'] },
        ],
      }),
    ],

    olivine_lighthouse_4f: [
      makeNpc('lass_connie', 11, 2, 'DOWN', 'girl', '🎀 LASS CONNIE', [
        'Right. Anybody would be worried if his or her own POKéMON were hurt. I will pray for the POKéMON here, so JASMINE can come back to the GYM.'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'lass_connie', trainerClass: 'LASS',
        trainerName: 'Lass Connie',
        visionRange: 1,
        challengePages: ['CONNIE: JASMINE is this city’s GYM LEADER. I mean to bring her back with me. Nobody had better get in my way!'],
        trainerPokemon: { speciesId: 'marill', level: 21, moves: ['tackle', 'watergun', 'rollout'] },
        trainerTeam: [{ speciesId: 'marill', level: 21, moves: ['tackle', 'watergun', 'rollout'] }],
      }),
      makeNpc('sailor_kent', 7, 14, 'LEFT', 'fisherman', '⚓ SAILOR KENT', [
        'Speaking of sick, I have heard there is a good PHARMACY in CIANWOOD across the sea.'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'sailor_kent', trainerClass: 'SAILOR',
        trainerName: 'Sailor Kent',
        visionRange: 3,
        challengePages: ['KENT: JASMINE must be worried sick about the POKéMON here. She will not even smile these days.'],
        trainerPokemon: { speciesId: 'krabby', level: 18, moves: ['bubble', 'leer', 'vicegrip', 'harden'] },
        trainerTeam: [
          { speciesId: 'krabby', level: 18, moves: ['bubble', 'leer', 'vicegrip', 'harden'] },
          { speciesId: 'krabby', level: 20, moves: ['bubblebeam', 'leer', 'vicegrip', 'harden'] },
        ],
      }),
    ],

    olivine_lighthouse_5f: [
      makeNpc('sailor_ernest', 8, 11, 'DOWN', 'fisherman', '⚓ SAILOR ERNEST', [
        'A GYM LEADER is not just about being strong. A LEADER also needs to be compassionate.'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'sailor_ernest', trainerClass: 'SAILOR',
        trainerName: 'Sailor Ernest',
        visionRange: 3,
        challengePages: ['ERNEST: I wanted to battle JASMINE, but she is not up to it now. So, how about you?'],
        trainerPokemon: { speciesId: 'machop', level: 18, moves: ['karatechop', 'lowkick', 'leer'] },
        trainerTeam: [
          { speciesId: 'machop', level: 18, moves: ['karatechop', 'lowkick', 'leer'] },
          { speciesId: 'machop', level: 18, moves: ['karatechop', 'lowkick', 'leer'] },
          { speciesId: 'poliwhirl', level: 18, moves: ['watergun', 'hypnosis', 'doubleslap'] },
        ],
      }),
      makeNpc('bird_keeper_denis', 8, 3, 'LEFT', 'bird_keeper', '🦅 BIRD KEEPER DENIS', [
        'My POKéMON learned how to use FLY in CIANWOOD. Well, since I lost, I will FLY across the sea…'
      ], {
        action: 'TRAINER_BATTLE',
        trainerId: 'bird_keeper_denis', trainerClass: 'BIRD_KEEPER',
        trainerName: 'Bird Keeper Denis',
        visionRange: 4,
        challengePages: ['DENIS: We are pretty high up here. My bird POKéMON are in prime form!'],
        trainerPokemon: { speciesId: 'spearow', level: 18, moves: ['peck', 'leer', 'furyattack', 'aerialace'] },
        trainerTeam: [
          { speciesId: 'spearow', level: 18, moves: ['peck', 'leer', 'furyattack', 'aerialace'] },
          { speciesId: 'fearow', level: 20, moves: ['peck', 'leer', 'furyattack', 'pursuit'] },
          { speciesId: 'spearow', level: 18, moves: ['peck', 'leer', 'furyattack', 'aerialace'] },
        ],
      }),
    ],

    olivine_lighthouse_6f: [
      makeNpc('lighthouse_jasmine', 8, 8, 'DOWN', 'girl', '🔩 JASMINE', 
        [
          'JASMINE: …Amphy is sick. It used to shine so brightly across the dark sea…',
          'I heard there is a pharmacy in CIANWOOD CITY across the sea that carries miracle medicine…',
        ],
        { action: 'AMPHY_EVENT' }
      ),
      makeNpc('lighthouse_amphy', 9, 8, 'DOWN', 'ampharos', '💡 AMPHAROS', 
        ['AMPHAROS: …Palu… (It looks pale and feverish…)'],
        { action: 'AMPHY_EVENT' }
      ),
    ],

    ...createSeaRoutesNpcs(),


    cianwood_city: [
      makeNpc('cianwood_city_rock_1', 8, 16, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('cianwood_city_rock_2', 9, 17, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('cianwood_city_rock_3', 4, 25, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('cianwood_city_rock_4', 5, 29, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('cianwood_city_rock_5', 10, 27, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('cianwood_city_rock_6', 4, 19, 'DOWN', 'boulder', '🪨 ROCK', ['Maybe a POKéMON can break this.'], { action: 'SMASHABLE_ROCK' }),
      makeNpc('cianwood_suicune', 10, 14, 'DOWN', 'suicune', '💎 SUICUNE', [
        'SUICUNE: Gurr-oooh!',
      ]),
      makeNpc('cianwood_youngster', 21, 37, 'DOWN', 'boy', '👦 YOUNGSTER', [
        'Cianwood City is isolated across the sea. We get goods delivered from Olivine!',
      ]),
      makeNpc('cianwood_pokefan_m', 17, 33, 'DOWN', 'fat_man', '🧢 POKéFAN', [
        'The crashing waves here are invigorating. Perfect for rigorous martial arts training!',
      ]),
      makeNpc('cianwood_lass', 14, 42, 'DOWN', 'girl', '👧 LASS', [
        'Leader Chuck trains all day long under the crashing waterfall!',
      ]),
      makeNpc('chucks_wife', 10, 46, 'DOWN', 'teacher', '👩 CHUCK’S WIFE', [
        'My husband Chuck is always doing push-ups and breaking boulders!',
      ]),
      makeNpc('cianwood_eusine', 11, 21, 'UP', 'eusine', '🎩 EUSINE', [
        'EUSINE: Suicune! I caught a glimpse of its crystal silhouette leaping gracefully across the waves!',
        'Its crystal-clear aura purifies all waters… One day, I will prove myself worthy to witness its majesty!',
      ]),
    ],

    manias_house: [
      makeNpc('cianwood_kirk', 2, 4, 'DOWN', 'boy', '🐢 KIRK', [
        'I, I am in shock! A guy with mean eyes and red hair barged in on me and took my prized POKéMON!',
      ], { action: 'MANIA_SHUCKLE_EVENT' }),
    ],

    poke_seers_house: [
      makeNpc('poke_seer', 2, 3, 'DOWN', 'gramps', '🔮 POKé SEER', [
        'POKé SEER: …I see all. I know all… Your partner POKéMON was raised with immense affection!',
      ]),
    ],

    cianwood_poke_center: [
      makeNpc('cianwood_nurse', 3, 1, 'DOWN', 'nurse', '👩‍⚕️ NURSE JOY', 
        ['Welcome to the Cianwood Pokémon Center!', 'We can heal your Pokémon to full health.'],
        { talkAcrossCounter: true, action: 'HEAL_AND_SAVE' }
      ),
    ],

    cianwood_gym: [
      makeNpc('leader_chuck', 4, 1, 'DOWN', 'fat_man', '🥋 LEADER CHUCK', 
        [
          'CHUCK: WAHAHA! The STORMBADGE proves you have true fighting spirit!',
          'From now on, I am going to train 24 hours a day!',
        ],
        {
          action: 'CHUCK_EVENT',
          trainerId: 'chuck', trainerClass: 'CHUCK',
          trainerName: 'Leader Chuck',
          challengePages: [
            'CHUCK: WAHAHA! So you’ve come this far! Let me tell you, I’m tough!',
            'My POKéMON will crush stones and shatter bones! Watch this!',
            'CHUCK: Urggh! … Oooarrgh!',
            'There! Scared now, are you? What? It has nothing to do with POKéMON? That’s true! Come on. We shall do battle!',
          ],
          trainerPokemon: { speciesId: 'primeape', level: 27, moves: ['leer', 'rage', 'karatechop', 'furyswipes'] },
          trainerTeam: [
            { speciesId: 'primeape', level: 27, moves: ['leer', 'rage', 'karatechop', 'furyswipes'] },
            { speciesId: 'poliwrath', level: 30, moves: ['hypnosis', 'mindreader', 'surf', 'dynamicpunch'] },
          ],
        }
      ),
      makeNpc('cianwood_gym_guide', 7, 14, 'DOWN', 'boy', '🏆 GYM GUIDE', 
        [
          'Yo! CHAMP in the making!',
          'Chuck is a master of FIGHTING-type POKéMON!',
          'FIGHTING attacks will smash through NORMAL, ROCK, STEEL, and ICE types!',
          'Counter them with FLYING and PSYCHIC moves to dodge their physical blows and strike from above!',
        ]
      ),
      makeNpc('blackbelt_yoshi', 2, 12, 'RIGHT', 'boy', '🥋 BLACKBELT YOSHI', ['Our bond will never be broken!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'blackbelt_yoshi', trainerClass: 'BLACKBELT_T',
        trainerName: 'Blackbelt Yoshi',
        visionRange: 3,
        challengePages: ['YOSHI: My POKéMON and I are bound together by friendship. Our bond will never be broken!'],
        trainerPokemon: { speciesId: 'hitmonlee', level: 27, moves: ['doublekick', 'meditate', 'jumpkick', 'focusenergy'] },
        trainerTeam: [{ speciesId: 'hitmonlee', level: 27, moves: ['doublekick', 'meditate', 'jumpkick', 'focusenergy'] }],
      }),
      makeNpc('blackbelt_lao', 7, 12, 'LEFT', 'boy', '🥋 BLACKBELT LAO', ['Fighting POKéMON are afraid of psychics…'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'blackbelt_lao', trainerClass: 'BLACKBELT_T',
        trainerName: 'Blackbelt Lao',
        visionRange: 3,
        challengePages: ['LAO: We martial artists fear nothing!'],
        trainerPokemon: { speciesId: 'hitmonchan', level: 27, moves: ['cometpunch', 'thunderpunch', 'icepunch', 'firepunch'] },
        trainerTeam: [{ speciesId: 'hitmonchan', level: 27, moves: ['cometpunch', 'thunderpunch', 'icepunch', 'firepunch'] }],
      }),
      makeNpc('blackbelt_nob', 3, 9, 'RIGHT', 'boy', '🥋 BLACKBELT NOB', ['I lost! I am speechless!'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'blackbelt_nob', trainerClass: 'BLACKBELT_T',
        trainerName: 'Blackbelt Nob',
        visionRange: 2,
        challengePages: ['NOB: Words are useless. Let your fists do the talking!'],
        trainerPokemon: { speciesId: 'machop', level: 25, moves: ['leer', 'focusenergy', 'karatechop', 'seismictoss'] },
        trainerTeam: [
          { speciesId: 'machop', level: 25, moves: ['leer', 'focusenergy', 'karatechop', 'seismictoss'] },
          { speciesId: 'machoke', level: 25, moves: ['leer', 'karatechop', 'seismictoss', 'rockslide'] },
        ],
      }),
      makeNpc('blackbelt_lung', 5, 5, 'LEFT', 'boy', '🥋 BLACKBELT LUNG', ['My POKéMON lost… My pride is shattered…'], {
        action: 'TRAINER_BATTLE',
        trainerId: 'blackbelt_lung', trainerClass: 'BLACKBELT_T',
        trainerName: 'Blackbelt Lung',
        visionRange: 1,
        challengePages: ['LUNG: My raging fists will shatter your POKéMON!'],
        trainerPokemon: { speciesId: 'mankey', level: 23, moves: ['scratch', 'leer', 'karatechop', 'focusenergy'] },
        trainerTeam: [
          { speciesId: 'mankey', level: 23, moves: ['scratch', 'leer', 'karatechop', 'focusenergy'] },
          { speciesId: 'mankey', level: 23, moves: ['scratch', 'leer', 'karatechop', 'focusenergy'] },
          { speciesId: 'primeape', level: 25, moves: ['karatechop', 'furyswipes', 'rage', 'seismictoss'] },
        ],
      }),
      makeNpc('cianwood_gym_boulder_1', 5, 1, 'DOWN', 'boulder', '🪨 BOULDER', ['A giant boulder! It can be moved with STRENGTH.']),
      makeNpc('cianwood_gym_boulder_2', 3, 7, 'DOWN', 'boulder', '🪨 BOULDER', ['A giant boulder! It can be moved with STRENGTH.']),
      makeNpc('cianwood_gym_boulder_3', 4, 7, 'DOWN', 'boulder', '🪨 BOULDER', ['A giant boulder! It can be moved with STRENGTH.']),
      makeNpc('cianwood_gym_boulder_4', 5, 7, 'DOWN', 'boulder', '🪨 BOULDER', ['A giant boulder! It can be moved with STRENGTH.']),
    ],

    cianwood_pharmacy: [
      makeNpc('cianwood_pharmacist', 2, 3, 'DOWN', 'fat_man', '💊 PHARMACIST', 
        ['Welcome to Cianwood Pharmacy! 500 years of herbal tradition in every bottle.'],
        { action: 'PHARMACY_SECRET_POTION_EVENT' }
      ),
    ],

    cianwood_photo_studio: [
      makeNpc('cianwood_photographer', 2, 3, 'DOWN', 'fisherman', '📸 CAMERAMAN', [
        'Say cheese! I take commemorative photos for trainers and their beloved POKéMON!',
      ], { action: 'PHOTO_STUDIO_EVENT' }),
    ],

    cianwood_lugia_speech_house: [
      makeNpc('lugia_storyteller', 2, 4, 'DOWN', 'teacher', '📜 STORYTELLER', [
        'Long ago, a majestic silver dragon guardian rested in the deep ocean whirlpools…',
        'When the world falls into peril, its wings stir hurricanes to quell the fury of the sea.',
      ]),
    ],

    ...createMahoganyToIndigoNpcs(),
  };
}
