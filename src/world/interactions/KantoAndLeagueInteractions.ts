/**
 * @fileoverview KantoAndLeagueInteractions domain module implementation.
 * @module world/interactions/KantoAndLeagueInteractions
 * @role KantoAndLeagueInteractions Component
 * @exports getKantoAndLeagueInteractions
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-170: Implementation | L171-341: Handlers & Exports
 */

import type { NpcInteractionHandler, NpcInteractionRegistration } from '../../types/gameContext';
import { BattleAudio } from '../../audio/BattleAudio';
import { handleClairInteraction } from './BlackthornGymAndDragonDenInteractions';
import { getKantoPlainGiftInteractions } from './KantoPlainGiftInteractions';

// Canon text from maps__PewterCity.asm. Kept here, not imported from `../npcs/kantoPewterNpcs`:
// an import from an interaction module into an NPC module changes the bundle's module order and
// makes `npcsByMap` run before `makeNpc` exists (white screen at boot).
// `tests/world/pewterCitySilverWing.test.ts` checks these pages against the NPC module's copy.
const PEWTER_CITY_GRAMPS_TEXT: readonly string[] = [
  'Ah, you came all the way out here from JOHTO?',
  'That brings back memories. When I was young, I went to JOHTO to train.',
  'You remind me so much of what I was like as a young man.',
  'Here. I want you to have this item I found in JOHTO.',
];
const PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT: readonly string[] = [
  'Going to new, unknown places and seeing new people…',
  'Those are the joys of travel.',
];

/**
 * Pewter City Gramps — Silver Wing gift (`scripts/pokecrystal_raw/maps__PewterCity.asm`).
 * Grants `silver_wing` key item and sets `EVENT_GOT_SILVER_WING` (plus `has_silver_wing`) once,
 * with no other prerequisite conditions.
 */
export const handlePewterCityGramps: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  const speaker = targetNpc?.speaker || 'GRAMPS';
  if (ctx.storyFlags.has('EVENT_GOT_SILVER_WING')) {
    ctx.openDialogue([...PEWTER_CITY_GRAMPS_GOT_SILVER_WING_TEXT], speaker);
    return true;
  }

  ctx.storyFlags.add('EVENT_GOT_SILVER_WING');
  ctx.storyFlags.add('has_silver_wing');
  ctx.addOverworldItemToInventory('silver_wing');
  ctx.audioManager?.playSfx?.('sfx_badge_get');
  BattleAudio.playOverworldSound('KEY_ITEM');
  ctx.openDialogue(
    [
      ...PEWTER_CITY_GRAMPS_TEXT,
      `${ctx.playerName || 'Player'} received the SILVER WING!`,
    ],
    speaker,
    () => {
      ctx.saveCurrentGame?.();
      ctx.showToast?.('🪶 Received the SILVER WING!');
    }
  );
  return true;
};

// Canon text from maps__Route12SuperRodHouse.asm. Kept here (not imported from `../npcs/`)
// to preserve bundle init order. Verified against asm by `tests/world/fishingRods.test.ts`.
export const SUPER_ROD_GURU_OFFER_TEXT: readonly string[] = [
  "I'm the FISHING GURU's younger brother.",
  'I can see that you like fishing.',
  "There's no doubt in my mind at all!",
  "So? I know I'm right.",
];
export const SUPER_ROD_GURU_YES_TEXT: readonly string[] = [
  'Yes, yes. Just as I thought!',
  "Here, fishing fan! Take this--it's a SUPER ROD.",
];
export const SUPER_ROD_GURU_GAVE_TEXT: readonly string[] = [
  'Try your hand at fishing wherever there is water.',
  'Remember--you can catch different POKéMON using different RODS.',
];
export const SUPER_ROD_GURU_NO_TEXT: readonly string[] = [
  'Huh? My own eyes deceived me?',
];

/**
 * Route 12 Super Rod House — Fishing Guru's younger brother (`maps__Route12SuperRodHouse.asm`).
 * Grants `super_rod` key item and sets `EVENT_GOT_SUPER_ROD` (plus `has_super_rod`) once.
 */
export const handleRoute12SuperRodGuru: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  const speaker = targetNpc?.speaker || '🎣 FISHING GURU';
  if (ctx.storyFlags.has('has_super_rod') || ctx.storyFlags.has('EVENT_GOT_SUPER_ROD')) {
    ctx.openDialogue([...SUPER_ROD_GURU_GAVE_TEXT], speaker);
    return true;
  }

  const grantSuperRod = () => {
    ctx.storyFlags.add('has_super_rod');
    ctx.storyFlags.add('EVENT_GOT_SUPER_ROD');
    if (ctx.addOverworldItemToInventory) {
      ctx.addOverworldItemToInventory('super_rod');
    } else {
      if (!ctx.inventory.keyItems) ctx.inventory.keyItems = [];
      if (!ctx.inventory.keyItems.includes('super_rod')) ctx.inventory.keyItems.push('super_rod');
    }
    ctx.audioManager?.playSfx?.('sfx_badge_get');
    BattleAudio.playOverworldSound('KEY_ITEM');
    ctx.openDialogue(
      [
        ...SUPER_ROD_GURU_YES_TEXT,
        `${ctx.playerName} received SUPER ROD!`,
        ...SUPER_ROD_GURU_GAVE_TEXT,
      ],
      speaker,
      () => {
        ctx.saveCurrentGame();
        ctx.showToast('🎣 Received SUPER ROD from Fishing Guru!');
      }
    );
  };

  if (ctx.openChoiceDialogue) {
    ctx.openChoiceDialogue([...SUPER_ROD_GURU_OFFER_TEXT], speaker, (choice) => {
      if (choice === 'YES') {
        grantSuperRod();
      } else {
        ctx.openDialogue([...SUPER_ROD_GURU_NO_TEXT], speaker);
      }
    });
  } else {
    grantSuperRod();
  }
  return true;
};

/**
 * KantoAndLeagueInteractions — Handlers for Late Johto (Pryce, Clair), Kanto Gym Leaders, Elite Four, Champion Lance, Red & Stadium Host.
 *
 * Strict Layer Purity: Zero DOM and zero PixiJS imports.
 */
export function getKantoAndLeagueInteractions(): NpcInteractionRegistration[] {
  return [
    // Route 12 Super Rod House: Fishing Guru's younger brother
    {
      npcIds: ['route_12_super_rod_guru'],
      handler: handleRoute12SuperRodGuru,
    },

    // 9. Blackthorn Gym: Clair
    {
      actions: ['CLAIR_EVENT'],
      handler: handleClairInteraction,
    },

    // 10. Kanto Gym Leaders (Brock, Misty, Surge, Erika, Janine, Sabrina, Blaine, Blue)
    {
      actions: [
        'BROCK_EVENT',
        'MISTY_EVENT',
        'SURGE_EVENT',
        'ERIKA_EVENT',
        'JANINE_EVENT',
        'SABRINA_EVENT',
        'BLAINE_EVENT',
        'BLUE_EVENT',
      ],
      handler: (targetNpc, _map, ctx) => {
        const kantoLeaderConfigs: Record<
          string,
          { flag: string; badge: string; tm: string; toast: string; dialogue: string; fallbackChallenge: string }
        > = {
          BROCK_EVENT: {
            flag: 'brock_defeated',
            badge: 'boulder',
            tm: 'TM34',
            toast: '🪨 Received BOULDER BADGE & TM34 from Leader Brock!',
            dialogue: 'BROCK: My rock-hard willpower was shaken! Take the BOULDERBADGE and TM34 ROLLOUT!',
            fallbackChallenge: 'BROCK: I am Brock, the Pewter Gym Leader! My rock Pokémon are solid defense!',
          },
          MISTY_EVENT: {
            flag: 'misty_defeated',
            badge: 'cascade',
            tm: 'TM03',
            toast: '💧 Received CASCADE BADGE & TM03 from Leader Misty!',
            dialogue: 'MISTY: You really are an exceptional trainer! Take the CASCADEBADGE and TM03 WATER PULSE!',
            fallbackChallenge: 'MISTY: I am Misty, the world-famous water Pokémon master!',
          },
          SURGE_EVENT: {
            flag: 'surge_defeated',
            badge: 'thunder',
            tm: 'TM25',
            toast: '⚡ Received THUNDER BADGE & TM25 from Leader Lt. Surge!',
            dialogue: 'LT. SURGE: Ten-hut! You zapped right through my defenses! Take the THUNDERBADGE and TM25 THUNDER!',
            fallbackChallenge: 'LT. SURGE: Hey kid, what do you think you are doing? Electric Pokémon will shock you!',
          },
          ERIKA_EVENT: {
            flag: 'erika_defeated',
            badge: 'rainbow',
            tm: 'TM19',
            toast: '🌸 Received RAINBOW BADGE & TM19 from Leader Erika!',
            dialogue: 'ERIKA: Oh, what a splendid battle. You deserve this RAINBOWBADGE and TM19 GIGA DRAIN.',
            fallbackChallenge: "ERIKA: Hello... Lovely weather, isn't it? I only study grass-type Pokémon.",
          },
          JANINE_EVENT: {
            flag: 'janine_defeated',
            badge: 'soul',
            tm: 'TM06',
            toast: '🥷 Received SOUL BADGE & TM06 from Leader Janine!',
            dialogue: 'JANINE: Fooled by my poison techniques? No, you saw right through them! Take the SOULBADGE and TM06 TOXIC!',
            fallbackChallenge: 'JANINE: Fufufu! I am the poison ninja master Janine! Try to hit what you cannot see!',
          },
          SABRINA_EVENT: {
            flag: 'sabrina_defeated',
            badge: 'marsh',
            tm: 'TM29',
            toast: '🔮 Received MARSH BADGE & TM29 from Leader Sabrina!',
            dialogue: 'SABRINA: I foresaw your victory... Take the MARSHBADGE and TM29 PSYCHIC.',
            fallbackChallenge: 'SABRINA: I knew you would challenge me. Psychic power cannot be overcome so easily.',
          },
          BLAINE_EVENT: {
            flag: 'blaine_defeated',
            badge: 'volcano',
            tm: 'TM38',
            toast: '🌋 Received VOLCANO BADGE & TM38 from Leader Blaine!',
            dialogue: 'BLAINE: Hah! My fiery spirit was extinguished! Take the VOLCANOBADGE and TM38 FIRE BLAST!',
            fallbackChallenge: 'BLAINE: Hah! I am Blaine, the red-hot quiz master of Cinnabar!',
          },
          BLUE_EVENT: {
            flag: 'blue_defeated',
            badge: 'earth',
            tm: 'TM26',
            toast: '🌍 Received EARTH BADGE & TM26 from Leader Blue!',
            dialogue: 'BLUE: Unbelievable... You really are something else! Take the EARTHBADGE and TM26 EARTHQUAKE!',
            fallbackChallenge: 'BLUE: Yo! You finally made it to the Viridian Gym. Show me what Johto trainers are made of!',
          },
        };

        const leaderConfig = kantoLeaderConfigs[targetNpc.action || ''];
        if (leaderConfig && !ctx.storyFlags.has(leaderConfig.flag)) {
          ctx.openDialogue(
            targetNpc.challengePages && targetNpc.challengePages.length > 0
              ? targetNpc.challengePages
              : [leaderConfig.fallbackChallenge],
            targetNpc.speaker,
            () => {
              const team = ctx.buildTrainerTeamInstances(targetNpc);
              if (team.length === 0) return;
              ctx.triggerBattle(team[0], {
                isTrainer: true,
                isGymLeader: true,
                trainerName: targetNpc.trainerName || 'Gym Leader',
                trainerTeam: team,
                onVictory: () => {
                  ctx.defeatedTrainers.add(targetNpc.trainerId || leaderConfig.flag);
                  ctx.storyFlags.add(leaderConfig.flag);
                  if (!ctx.inventory.badges.includes(leaderConfig.badge)) ctx.inventory.badges.push(leaderConfig.badge);
                  if (!ctx.inventory.tms.includes(leaderConfig.tm)) ctx.inventory.tms.push(leaderConfig.tm);
                  ctx.audioManager.playSfx?.('sfx_badge_get');
                  BattleAudio.playOverworldSound('KEY_ITEM');
                  ctx.openDialogue(
                    [leaderConfig.dialogue],
                    targetNpc.speaker,
                    () => {
                      ctx.saveCurrentGame();
                      ctx.showToast(leaderConfig.toast);
                    }
                  );
                },
              });
            }
          );
          return true;
        }
        return false;
      },
    },

    // 11b. Blue on Cinnabar: tells you he is heading back to Viridian Gym
    {
      actions: ['BLUE_CINNABAR_MEET'],
      npcIds: ['cinnabar_island_blue'],
      handler: (targetNpc, _map, ctx) => {
        ctx.openDialogue(targetNpc.pages ?? ['BLUE: …'], targetNpc.speaker, () => {
          ctx.storyFlags.add('blue_met_cinnabar');
          ctx.showToast?.('📍 Blue returned to VIRIDIAN GYM!');
          ctx.saveCurrentGame?.();
        });
        return true;
      },
    },

    // 12. Mt. Silver Summit: Red (silent final duel; he vanishes after defeat)
    {
      actions: ['RED_EVENT'],
      npcIds: ['silver_cave_room_3_red_0'],
      handler: (targetNpc, currentMap, ctx) => {
        if (ctx.storyFlags.has('red_defeated')) return true;
        ctx.openDialogue(['...'], targetNpc.speaker, () => {
          const team = ctx.buildTrainerTeamInstances(targetNpc);
          if (team.length === 0) return;
          ctx.triggerBattle(team[0], {
            isTrainer: true,
            isGymLeader: true,
            trainerName: targetNpc.trainerName || 'Trainer Red',
            trainerTeam: team,
            onVictory: () => {
              ctx.defeatedTrainers.add('red');
              ctx.storyFlags.add('red_defeated');
              ctx.storyFlags.add('EVENT_BEAT_RED');
              ctx.audioManager?.playSfx?.('sfx_badge_get');
              BattleAudio.playOverworldSound('KEY_ITEM');
              ctx.missionManager?.checkStoryFlags?.(ctx.storyFlags);
              ctx.openDialogue(
                [
                  '...',
                  'RED silently turned away... and vanished into the swirling snow.',
                  `${ctx.playerName} is now the master of JOHTO and KANTO!`,
                ],
                targetNpc.speaker,
                () => {
                  ctx.showToast?.('🏔️ You defeated RED! Master of JOHTO and KANTO!');
                  ctx.saveCurrentGame?.();
                  if (currentMap) ctx.renderMap?.(currentMap);
                }
              );
            },
          });
        });
        return true;
      },
    },

    // 11. Elite Four, Champion Lance & Red
    {
      actions: [
        'E4_EVENT',
        'CHAMPION_LANCE_EVENT',
        'E4_WILL_EVENT',
        'E4_KOGA_EVENT',
        'E4_BRUNO_EVENT',
        'E4_KAREN_EVENT',
        'CHAMPION_EVENT',
      ],
      handler: (targetNpc, _map, ctx) => {
        if (!ctx.storyFlags.has(`${targetNpc.trainerId}_defeated`)) {
          ctx.openDialogue(
            targetNpc.challengePages && targetNpc.challengePages.length > 0 ? targetNpc.challengePages : ['Prepare yourself!'],
            targetNpc.speaker,
            () => {
              const team = ctx.buildTrainerTeamInstances(targetNpc);
              if (team.length === 0) return;
              ctx.triggerBattle(team[0], {
                isTrainer: true,
                isGymLeader: true,
                trainerName: targetNpc.trainerName || 'Elite Trainer',
                trainerTeam: team,
                onVictory: () => {
                  ctx.defeatedTrainers.add(targetNpc.trainerId || 'e4');
                  ctx.storyFlags.add(`${targetNpc.trainerId}_defeated`);
                  if (targetNpc.trainerId === 'karen') {
                    ctx.storyFlags.add('karen_defeated');
                  }
                  ctx.audioManager.playSfx?.('sfx_badge_get');
                  BattleAudio.playOverworldSound('KEY_ITEM');
                  const champion = targetNpc.trainerId === 'lance';
                  if (champion) {
                    ctx.storyFlags.add('lance_defeated');
                    ctx.storyFlags.add('champion_lance_defeated');
                    ctx.storyFlags.add('champion_defeated');
                    ctx.addOverworldItemToInventory('ss-ticket');
                    ctx.missionManager.checkStoryFlags(ctx.storyFlags);
                    ctx.missionManager.completeMission('M12');
                  }
                  ctx.openDialogue(
                    [
                      champion
                        ? 'LANCE: ...It is over. You and your Pokémon possess unbreakable spirit and mutual trust! Welcome to the HALL OF FAME! You are the new POKéMON LEAGUE CHAMPION! Please accept this S.S. AQUA TICKET for your travels to Kanto!'
                        : `${targetNpc.speaker}: You have defeated me! Proceed to the next chamber!`,
                    ],
                    targetNpc.speaker,
                    () => {
                      ctx.saveCurrentGame();
                      ctx.showToast(
                        champion
                          ? '👑 INDUCTED INTO THE HALL OF FAME! YOU ARE THE LEAGUE CHAMPION!'
                          : `⭐ Defeated ${targetNpc.trainerName || targetNpc.speaker}!`
                      );
                    }
                  );
                },
              });
            }
          );
          return true;
        }
        return false;
      },
    },

    // 12. Stadium Host Interaction
    {
      actions: ['STADIUM_HOST_EVENT'],
      handler: (targetNpc, _map, ctx) => {
        ctx.openDialogue(
          [
            'STADIUM HOST: Welcome to the POKéMON STADIUM Arena!',
            'Here trainers engage in standard and double battles under special rules.',
          ],
          targetNpc.speaker,
          () => {
            if (targetNpc.trainerId) {
              ctx.launchStadiumChallenge(targetNpc.trainerId, 'prime_cup');
            }
          }
        );
        return true;
      },
    },

    // 13. Pewter City Gramps — Silver Wing Gift
    {
      npcIds: ['pewter_city_gramps_2'],
      handler: handlePewterCityGramps,
    },

    // 14–16. Plain-gift Kanto NPCs (Route 28 TM47, Viridian City TM42, Route 2 Nugget)
    ...getKantoPlainGiftInteractions(),
  ];
}
