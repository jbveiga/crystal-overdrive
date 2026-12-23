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

    // 10. Brock, Blaine and Blue: a badge and no TM (maps/*Gym.asm).
    // Misty, Surge, Erika, Janine and Sabrina have their own handlers, registered later,
    // so they replace any entry here.
    {
      actions: ['BROCK_EVENT', 'MISTY_EVENT', 'BLAINE_EVENT', 'BLUE_EVENT'],
      handler: (targetNpc, _map, ctx) => {
        const kantoLeaderConfigs: Record<
          string,
          { flag: string; badge: string; toast: string; victoryPages: string[]; fallbackChallenge: string }
        > = {
          BROCK_EVENT: {
            flag: 'brock_defeated',
            badge: 'boulder',
            toast: '🪨 Received BOULDER BADGE from Leader Brock!',
            victoryPages: [
              "BROCK: Your POKéMON's powerful attacks overcame my rock-hard defense…",
              "You're stronger than I expected…",
              'Go ahead--take this BADGE.',
              `${ctx.playerName} received BOULDERBADGE.`,
              `BROCK: ${ctx.playerName}, thanks. I enjoyed battling you, even though I am a bit upset.`,
              'That BOULDERBADGE will make your POKéMON even more powerful.',
            ],
            fallbackChallenge: 'BROCK: I am Brock, the Pewter Gym Leader! My rock Pokémon are solid defense!',
          },
          MISTY_EVENT: {
            flag: 'misty_defeated',
            badge: 'cascade',
            toast: '💧 Received CASCADE BADGE from Leader Misty!',
            victoryPages: [`${ctx.playerName} received CASCADEBADGE.`],
            fallbackChallenge: 'MISTY: I am Misty, the world-famous water Pokémon master!',
          },
          BLAINE_EVENT: {
            flag: 'blaine_defeated',
            badge: 'volcano',
            toast: '🌋 Received VOLCANO BADGE from Leader Blaine!',
            victoryPages: [
              "BLAINE: Awesome. I've burned out…",
              "You've earned VOLCANOBADGE!",
              `${ctx.playerName} received VOLCANOBADGE.`,
              "BLAINE: I did lose this time, but I'm going to win the next time.",
              "When I rebuild my CINNABAR GYM, we'll have to have a rematch.",
            ],
            fallbackChallenge: 'BLAINE: Hah! I am Blaine, the red-hot quiz master of Cinnabar!',
          },
          BLUE_EVENT: {
            flag: 'blue_defeated',
            badge: 'earth',
            toast: '🌍 Received EARTH BADGE from Leader Blue!',
            victoryPages: [
              'BLUE: What?',
              'How the heck did I lose to you?',
              '…',
              "Tch, all right… Here, take this--it's EARTHBADGE.",
              `${ctx.playerName} received EARTHBADGE.`,
              'BLUE: …',
              "All right, I was wrong. You're the real deal. You are a good trainer.",
              "But I'm going to beat you someday. Don't you forget it!",
            ],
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
                  ctx.audioManager.playSfx?.('sfx_badge_get');
                  BattleAudio.playOverworldSound('KEY_ITEM');
                  ctx.openDialogue(
                    leaderConfig.victoryPages,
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

    // RedsMom: the long greeting once, then the short one.
    {
      npcIds: ['reds_house_1f_reds_mom_5_3'],
      handler: (targetNpc, _map, ctx) => {
        const short = ["I worry about RED getting hurt or sick, but he's a boy. I'm proud that he is doing what he wants to do."];
        ctx.openDialogue(ctx.storyFlags.has('met_reds_mom') ? short : [...targetNpc.pages!], targetNpc.speaker, () => {
          ctx.storyFlags.add('met_reds_mom');
          ctx.saveCurrentGame?.();
        });
        return true;
      },
    },
    // ViridianCityGrampsNearGym: a different line once Blue is back from Cinnabar.
    {
      npcIds: ['viridian_city_gramps_30_8'],
      handler: (targetNpc, _map, ctx) => {
        const back = ctx.storyFlags.has('blue_met_cinnabar') || ctx.storyFlags.has('blue_defeated');
        ctx.openDialogue(back ? ['Are you going to battle the LEADER?', "Good luck to you. You'll need it."] : [...targetNpc.pages!], targetNpc.speaker);
        return true;
      },
    },
    // CeruleanCitySlowbro cries when spoken to.
    {
      npcIds: ['cerulean_city_slowbro_20_24'],
      handler: (targetNpc, _map, ctx) => {
        BattleAudio.playCry('slowbro');
        ctx.openDialogue([...targetNpc.pages!], targetNpc.speaker);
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
