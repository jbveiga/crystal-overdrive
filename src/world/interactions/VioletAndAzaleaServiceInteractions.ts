/**
 * @fileoverview VioletAndAzaleaServiceInteractions domain module implementation.
 * Handles Union Cave Friday Lapras, Violet City Kyle Trade, Earl's Academy,
 * Azalea Town Charcoal Kiln, and Kurt's Apricorn Poké Ball Crafting House.
 * @module world/interactions/VioletAndAzaleaServiceInteractions
 * @role VioletAndAzaleaServiceInteractions Component
 * @exports getVioletAndAzaleaServiceInteractions
 * @layer world
 * @sections L1-16: Micro-Header & Imports | L17-155: Lapras, Kyle Trade & Earl's Academy | L156-325: Charcoal Kiln & Kurt's House
 */

import type { NpcInteractionRegistration } from '../../types/gameContext';
import { BattleAudio } from '../../audio/BattleAudio';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { ScriptedWalk, type ScriptedWalkScheduler } from '../ScriptedWalk';
import { npcTradeGender } from '../../core/fixedDvs';
import { applyTradeIdentity } from './npcTradeFlow';

// Canon text from maps__Route32Pokecenter1F.asm. Kept here (not imported from `../npcs/`)
// to preserve bundle init order. Verified against asm by `tests/world/fishingRods.test.ts`.
export const OLD_ROD_GURU_OFFER_TEXT: readonly string[] = [
  'This is a great fishing spot.',
  'You saw people fishing? How about you?',
  'Would you like one of my RODS?',
];
export const OLD_ROD_GURU_YES_TEXT: readonly string[] = [
  "Heh, that's good to hear.",
  "Now you're an angler too!",
];
export const OLD_ROD_GURU_GAVE_TEXT: readonly string[] = [
  'Fishing is great!',
  "If there's water, be it the sea or a stream, try out your ROD.",
];
export const OLD_ROD_GURU_NO_TEXT: readonly string[] = [
  "Oh. That's rather disappointing…",
];
export const OLD_ROD_GURU_AFTER_TEXT: readonly string[] = [
  'Yo, kid. How are they biting?',
];

export function getVioletAndAzaleaServiceInteractions(): NpcInteractionRegistration[] {
  return [
    // 0a. Route 32 Pokémon Center: Fishing Guru gifts the Old Rod
    {
      npcIds: ['r32_old_rod_fisherman'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc.speaker || '🎣 FISHING GURU';
        if (ctx.storyFlags.has('has_old_rod') || ctx.storyFlags.has('EVENT_GOT_OLD_ROD')) {
          ctx.openDialogue([...OLD_ROD_GURU_AFTER_TEXT], speaker);
          return true;
        }
        const grantOldRod = () => {
          ctx.storyFlags.add('has_old_rod');
          ctx.storyFlags.add('EVENT_GOT_OLD_ROD');
          if (ctx.addOverworldItemToInventory) {
            ctx.addOverworldItemToInventory('old_rod');
          } else {
            if (!ctx.inventory.keyItems) ctx.inventory.keyItems = [];
            if (!ctx.inventory.keyItems.includes('old_rod')) ctx.inventory.keyItems.push('old_rod');
          }
          ctx.audioManager?.playSfx?.('sfx_badge_get');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              ...OLD_ROD_GURU_YES_TEXT,
              `${ctx.playerName} received OLD ROD!`,
              ...OLD_ROD_GURU_GAVE_TEXT,
            ],
            speaker,
            () => {
              ctx.saveCurrentGame();
              ctx.showToast('🎣 Received OLD ROD from Fishing Guru!');
            }
          );
        };
        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue([...OLD_ROD_GURU_OFFER_TEXT], speaker, (choice) => {
            if (choice === 'YES') {
              grantOldRod();
            } else {
              ctx.openDialogue([...OLD_ROD_GURU_NO_TEXT], speaker);
            }
          });
        } else {
          grantOldRod();
        }
        return true;
      },
    },
    // 0. Route 32 CooltrainerM: original Miracle Seed giver (maps__Route32.asm)
    {
      npcIds: ['route_32_cooltrainer_m_19_8'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc.speaker || 'COOLTRAINER';
        const alreadyGot =
          ctx.storyFlags.has('EVENT_GOT_MIRACLE_SEED_IN_ROUTE_32') ||
          ctx.storyFlags.has('received_miracle_seed');
        if (alreadyGot) {
          ctx.openDialogue(
            ['Your experiences in VIOLET CITY should be useful for your journey.'],
            speaker
          );
          return true;
        }
        const hasBadge =
          ctx.storyFlags.has('falkner_defeated') || ctx.inventory.badges?.includes('zephyr');
        if (!hasBadge) {
          ctx.openDialogue(
            [
              'Have you gone to the POKéMON GYM?',
              'You can test your POKéMON and yourself there.',
              "It's a rite of passage for all trainers!",
            ],
            speaker
          );
          return true;
        }
        const hasEgg =
          ctx.storyFlags.has('togepi_egg_received') ||
          ctx.storyFlags.has('EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE');
        if (!hasEgg) {
          ctx.openDialogue(
            [
              `${ctx.playerName}, right? Some guy wearing glasses was looking for you.`,
              "See for yourself. He's waiting for you at the POKéMON CENTER.",
            ],
            speaker
          );
          return true;
        }
        ctx.storyFlags.add('EVENT_GOT_MIRACLE_SEED_IN_ROUTE_32');
        ctx.storyFlags.add('received_miracle_seed');
        if (!ctx.inventory.items) ctx.inventory.items = {};
        ctx.inventory.items['miracle_seed'] = (ctx.inventory.items['miracle_seed'] || 0) + 1;
        BattleAudio.playOverworldSound('FANFARE');
        ctx.openDialogue(
          [
            'You have some good POKéMON there.',
            'It must be from the training you gave them around VIOLET CITY.',
            'The training at the GYM must have been especially helpful.',
            'As a souvenir of VIOLET CITY, take this.',
            'It increases the power of grass-type moves.',
            `${ctx.playerName} received MIRACLE SEED!`,
            'Your experiences in VIOLET CITY should be useful for your journey.',
          ],
          speaker,
          () => {
            ctx.saveCurrentGame();
            ctx.showToast('🌱 Received MIRACLE SEED!');
          }
        );
        return true;
      },
    },
    // 9. Union Cave B2F: Friday Lapras
    {
      actions: ['LAPRAS_EVENT'],
      npcIds: ['union_cave_lapras'],
      handler: (_targetNpc, _map, ctx) => {
        BattleAudio.playCry('lapras');
        ctx.openDialogue(['LAPRAS: Gyaoo!'], '🌊 LAPRAS', () => {
          const laprasPkmn = PokemonFactory.create('lapras', 20, ['watergun', 'growl', 'sing', 'mist']);
          ctx.triggerBattle(laprasPkmn, {
            onBattleEnd: () => {
              ctx.storyFlags.add('defeated_lapras_union_cave');
              ctx.storyFlags.add('caught_friday_lapras');
              ctx.missionManager?.checkStoryFlags?.(ctx.storyFlags);
              if (ctx.npcsByMap.union_cave_b2f) {
                ctx.npcsByMap.union_cave_b2f = ctx.npcsByMap.union_cave_b2f.filter(
                  (n) => n.id !== 'union_cave_lapras'
                );
              }
              const mapNow = ctx.mapManager.getCurrentMap();
              if (mapNow) {
                ctx.renderMap?.(mapNow);
                ctx.syncMapOverworldItems?.(mapNow);
              }
              ctx.saveCurrentGame();
            },
          });
        });
        return true;
      },
    },

    // 10. Violet City: Kyle's Trade
    {
      npcIds: ['kyle'],
      handler: (targetNpc, _map, ctx) => {
        if (ctx.storyFlags.has('traded_onix_rocky')) {
          ctx.openDialogue(
            ['KYLE: How is that ONIX I traded you doing? ROCKY loves battling strong Gym Leaders!'],
            targetNpc.speaker
          );
          return true;
        }

        const findBellsprout = () => {
          const partyIdx = ctx.playerParty.findIndex((p) => p.speciesId === 'bellsprout');
          const boxState = ctx.boxManager?.getState();
          let boxFound: { boxIdx: number; slotIdx: number; level: number } | null = null;
          if (partyIdx === -1 && boxState) {
            for (let b = 0; b < boxState.boxes.length; b++) {
              const idx = boxState.boxes[b].pokemon.findIndex((p) => p?.speciesId === 'bellsprout');
              if (idx !== -1) {
                const found = boxState.boxes[b].pokemon[idx];
                if (found) {
                  boxFound = { boxIdx: b, slotIdx: idx, level: found.level };
                  break;
                }
              }
            }
          }
          return { partyIdx, boxState, boxFound };
        };

        const executeKyleTrade = () => {
          const { partyIdx, boxState, boxFound } = findBellsprout();
          if (partyIdx === -1 && !boxFound) {
            BattleAudio.playMenuSound('CANCEL');
            ctx.openDialogue(
              [
                "KYLE: Awww! You don't have a BELLSPROUT!",
                'You can catch wild BELLSPROUT in the tall grass on ROUTE 31 or ROUTE 32. Come back when you have one!',
              ],
              targetNpc.speaker
            );
            return;
          }

          const tradeLevel =
            partyIdx !== -1 ? Math.max(5, ctx.playerParty[partyIdx].level) : Math.max(5, boxFound!.level);
          const rockyOnix = PokemonFactory.create('onix', tradeLevel);
          rockyOnix.gender = npcTradeGender('ROCKY');
          applyTradeIdentity(rockyOnix, 'ROCKY');

          if (partyIdx !== -1) {
            ctx.playerParty[partyIdx] = rockyOnix;
          } else if (boxFound && boxState) {
            boxState.boxes[boxFound.boxIdx].pokemon[boxFound.slotIdx] = rockyOnix;
          }

          ctx.storyFlags.add('traded_onix_rocky');
          ctx.missionManager.checkStoryFlags(ctx.storyFlags);

          const finishTradeDialogue = () => {
            BattleAudio.playOverworldSound('FANFARE');
            ctx.showToast('🪨 Traded BELLSPROUT for ONIX ("ROCKY")!');
            ctx.saveCurrentGame();

            ctx.openDialogue(
              [
                'KYLE: Yay! Thanks! We traded BELLSPROUT for ONIX!',
                'Take good care of ROCKY! Rock-type moves are super effective against FALKNER at the VIOLET GYM!',
              ],
              targetNpc.speaker
            );
          };

          if (ctx.playTradeAnimation) {
            ctx.playTradeAnimation(
              {
                givenSpeciesId: 'bellsprout',
                givenName: 'BELLSPROUT',
                receivedSpeciesId: 'onix',
                receivedName: 'ONIX (ROCKY)',
                traderName: 'KYLE',
              },
              finishTradeDialogue
            );
          } else {
            finishTradeDialogue();
          }
        };

        const cancelKyleTrade = () => {
          BattleAudio.playMenuSound('CANCEL');
          ctx.openDialogue(["KYLE: Oh, you don't want to trade? That's okay then."], targetNpc.speaker);
        };

        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue(
            ['KYLE: I collect POKéMON! Do you have a BELLSPROUT?', 'Want to trade your BELLSPROUT for my ONIX?'],
            targetNpc.speaker,
            (choice) => {
              if (choice === 'YES') {
                executeKyleTrade();
              } else {
                cancelKyleTrade();
              }
            }
          );
          return true;
        }

        ctx.openDialogue(
          ['KYLE: I collect POKéMON! Do you have a BELLSPROUT?', 'Want to trade your BELLSPROUT for my ONIX?'],
          targetNpc.speaker,
          () => {
            const { partyIdx } = findBellsprout();
            ctx.openKyleTradeModal({
              bellsproutIndex: partyIdx,
              onConfirm: executeKyleTrade,
              onCancel: cancelKyleTrade,
            });
          }
        );
        return true;
      },
    },

    // 11. Violet City: Earl's Academy
    {
      npcIds: ['earl_teacher'],
      handler: (targetNpc, _map, ctx) => {
        if (!ctx.storyFlags.has('earls_academy_graduated')) {
          ctx.storyFlags.add('earls_academy_graduated');
          if (!ctx.inventory.items) ctx.inventory.items = {};
          ctx.inventory.items['parlyz-heal'] = (ctx.inventory.items['parlyz-heal'] || 0) + 1;
          ctx.inventory.items['antidote'] = (ctx.inventory.items['antidote'] || 0) + 1;
          ctx.inventory.items['awakening'] = (ctx.inventory.items['awakening'] || 0) + 1;
          ctx.missionManager.checkStoryFlags(ctx.storyFlags);
          BattleAudio.playOverworldSound('FANFARE');
          ctx.showToast('🎓 Received Status Cure Kit (Parlyz Heal, Antidote & Awakening)!');
          ctx.saveCurrentGame();
          ctx.openDialogue(
            [
              "Twirl! Welcome to EARL'S POKéMON ACADEMY!",
              "In battle, a move matching your POKéMON's own type deals 1.5x damage! And always carry cures for status conditions!",
              'Received the STATUS CURE KIT (PARLYZ HEAL, ANTIDOTE, and AWAKENING) from PROF. EARL!',
            ],
            targetNpc.speaker
          );
          return true;
        }
        return false;
      },
    },

    // 12. Azalea Town: Charcoal Kiln Boss & Apprentice (maps__CharcoalKiln.asm)
    {
      npcIds: ['kiln_boss'],
      handler: (targetNpc, _map, ctx) => {
        const hasCut =
          ctx.storyFlags.has('has_hm01_cut') || ctx.storyFlags.has('EVENT_GOT_HM01_CUT');
        const isWellCleared =
          ctx.storyFlags.has('slowpoke_well_cleared') ||
          ctx.storyFlags.has('cleared_slowpoke_well') ||
          ctx.storyFlags.has('EVENT_CLEARED_SLOWPOKE_WELL');
        if (hasCut) {
          ctx.openDialogue(
            [
              'You chased off TEAM ROCKET and went to ILEX FOREST alone?',
              'That takes guts! I like that. Come train with us.',
            ],
            targetNpc.speaker
          );
          return true;
        }
        if (isWellCleared) {
          ctx.openDialogue(
            [
              'The SLOWPOKE have returned…',
              "But my APPRENTICE hasn't come back from ILEX FOREST.",
              'Where in the world is that lazy guy?',
            ],
            targetNpc.speaker
          );
          return true;
        }
        ctx.openDialogue(
          [
            'All the SLOWPOKE have disappeared from the town.',
            "The forest's protector may be angry with us…",
            'It may be a bad omen. We should stay in.',
          ],
          targetNpc.speaker
        );
        return true;
      },
    },
    {
      actions: ['CHARCOAL_KILN_APPRENTICE_EVENT'],
      npcIds: ['kiln_apprentice'],
      handler: (targetNpc, _map, ctx) => {
        const hasCharcoal =
          ctx.storyFlags.has('got_charcoal_from_kiln') ||
          ctx.storyFlags.has('EVENT_GOT_CHARCOAL_IN_CHARCOAL_KILN');
        const hasCut =
          ctx.storyFlags.has('has_hm01_cut') || ctx.storyFlags.has('EVENT_GOT_HM01_CUT');
        if (hasCharcoal) {
          ctx.openDialogue(
            [
              "The SLOWPOKE came back, and you even found FARFETCH'D.",
              "You're the coolest, man!",
            ],
            targetNpc.speaker
          );
          return true;
        }
        if (!hasCut) {
          ctx.openDialogue(
            [
              'Where have all the SLOWPOKE gone?',
              'Are they out playing somewhere?',
            ],
            targetNpc.speaker
          );
          return true;
        }
        ctx.storyFlags.add('got_charcoal_from_kiln');
        ctx.storyFlags.add('EVENT_GOT_CHARCOAL_IN_CHARCOAL_KILN');
        if (!ctx.inventory.items) ctx.inventory.items = {};
        ctx.inventory.items['charcoal'] = (ctx.inventory.items['charcoal'] || 0) + 1;
        BattleAudio.playOverworldSound('KEY_ITEM');
        ctx.openDialogue(
          [
            "I'm sorry--I forgot to thank you.",
            'This is CHARCOAL that I made.',
            'Fire-type POKéMON would be happy to hold that.',
            `${ctx.playerName} received CHARCOAL!`,
          ],
          targetNpc.speaker,
          () => {
            ctx.saveCurrentGame();
            ctx.showToast('🔥 Received CHARCOAL from the Charcoal Kiln!');
          }
        );
        return true;
      },
    },

    // 13. Azalea Town: Kurt's House (Granddaughter & Kurt)
    {
      npcIds: ['kurt_granddaughter'],
      handler: (targetNpc, _map, ctx) => {
        const isWellCleared =
          ctx.storyFlags.has('slowpoke_well_cleared') ||
          ctx.storyFlags.has('cleared_slowpoke_well') ||
          ctx.storyFlags.has('EVENT_CLEARED_SLOWPOKE_WELL');
        if (ctx.storyFlags.has('EVENT_KURT_LEFT_FOR_WELL') && !isWellCleared) {
          ctx.openDialogue(
            [
              'GRANDDAUGHTER: Grandpa dashed off to SLOWPOKE WELL all by himself!',
              "I'm so worried about him—please go to SLOWPOKE WELL and help Grandpa!",
            ],
            targetNpc.speaker
          );
          return true;
        }
        return false;
      },
    },
    {
      npcIds: ['kurt_house_kurt'],
      handler: (targetNpc, _map, ctx) => {
        const isWellCleared =
          ctx.storyFlags.has('slowpoke_well_cleared') ||
          ctx.storyFlags.has('cleared_slowpoke_well') ||
          ctx.storyFlags.has('EVENT_CLEARED_SLOWPOKE_WELL');

        if (!isWellCleared) {
          // Matches maps__KurtsHouse.asm Kurt1: dialogue completes while Kurt is visible,
          // then KurtsHouseKurtExitHouseMovement (DOWN x5) or
          // KurtsHouseKurtGoAroundPlayerThenExitHouseMovement (RIGHT, DOWN x5),
          // then disappear KURTSHOUSE_KURT1 (via EVENT_KURT_LEFT_FOR_WELL).
          ctx.openDialogue(
            [
              'KURT: Hmph! TEAM ROCKET is back and chopping off priceless SLOWPOKE tails at the well!',
              "I won't let them get away with this! I'm going to SLOWPOKE WELL to drive them off myself! Follow me, kid!",
              'Kurt grabbed his walking stick and bolted out the door towards SLOWPOKE WELL!',
            ],
            targetNpc.speaker,
            () => {
              const finalizeKurtExit = () => {
                BattleAudio.playOverworldSound('DOOR');
                ctx.storyFlags.add('EVENT_KURT_LEFT_FOR_WELL');
                if (ctx.npcsByMap.azalea_town) {
                  ctx.npcsByMap.azalea_town = ctx.npcsByMap.azalea_town.filter((n) => n.id !== 'azalea_well_grunt');
                }
                (ctx.storyFlags as { bumpVersion?: () => void }).bumpVersion?.();
                ctx.setCutsceneLocked?.(false);
                ctx.saveCurrentGame();
                ctx.showToast('👴 Kurt rushed into Slowpoke Well!');
              };

              if (typeof targetNpc.x === 'number' && typeof targetNpc.y === 'number') {
                ctx.setCutsceneLocked?.(true);
                const playerDirectlyBelow =
                  ctx.player?.x === targetNpc.x && ctx.player?.y === targetNpc.y + 1;
                const exitSteps = playerDirectlyBelow
                  ? (['RIGHT', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN'] as const)
                  : (['DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN'] as const);
                const schedule = (ctx as { schedule?: ScriptedWalkScheduler }).schedule;
                void ScriptedWalk.walkPath(targetNpc, exitSteps, {
                  speed: ctx.gameClock?.playerSpeed,
                  // Allow Kurt to step onto the exit doorway warp tile (3, 7) / (4, 7).
                  isWalkable:
                    typeof ctx.mapManager?.isWalkable === 'function'
                      ? (x, y) => ctx.mapManager.isWalkable(x, y)
                      : undefined,
                  schedule,
                  onComplete: () => finalizeKurtExit(),
                });
              } else {
                finalizeKurtExit();
              }
            }
          );
          return true;
        }

        if (!ctx.storyFlags.has('EVENT_KURT_GAVE_YOU_LURE_BALL')) {
          if (!ctx.inventory.balls) ctx.inventory.balls = {};
          ctx.inventory.balls['lure-ball'] = (ctx.inventory.balls['lure-ball'] || 0) + 1;
          ctx.storyFlags.add('EVENT_KURT_GAVE_YOU_LURE_BALL');
          ctx.storyFlags.add('APRICORN_CRAFTING_UNLOCKED');
          ctx.missionManager.checkStoryFlags(ctx.storyFlags);
          BattleAudio.playOverworldSound('FANFARE');
          ctx.showToast('Received LURE BALL!');
          ctx.saveCurrentGame();
          ctx.openDialogue(
            [
              "KURT: You drove off TEAM ROCKET from SLOWPOKE WELL? You're a wonderful trainer!",
              'Take this LURE BALL as my thanks!',
              "Bring me any APRICORNS you find on trees, and I'll gladly craft custom POKé BALLS for you free of charge!",
            ],
            targetNpc.speaker
          );
          return true;
        }

        const hasGsBall =
          ctx.inventory.keyItems?.includes('GS_BALL') ||
          ctx.inventory.keyItems?.includes('gs_ball') ||
          ctx.storyFlags.has('HAS_GS_BALL');

        if (hasGsBall && !ctx.storyFlags.has('KURT_CHECKED_GS_BALL')) {
          ctx.storyFlags.add('KURT_CHECKED_GS_BALL');
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.openDialogue(
            [
              'KURT: Wh-what is that?! ...A GS BALL?!',
              'I have never seen anything like this in all my years of ball crafting! The metal and latch are completely seamless...',
              'Wait! An ancient legend in AZALEA speaks of a golden ball and the guardian deity of ILEX FOREST!',
              'Take this GS BALL to the ILEX FOREST SHRINE! If the forest spirit senses its presence, a miracle may occur!',
            ],
            targetNpc.speaker,
            () => {
              ctx.saveCurrentGame();
              ctx.showToast('⛩️ Kurt inspected the GS BALL! Take it to Ilex Forest Shrine!');
            }
          );
          return true;
        }

        if (ctx.kurtCraftingManager?.activeOrder?.isReady) {
          const finished = ctx.kurtCraftingManager.collectOrder()!;
          if (!ctx.inventory.balls) ctx.inventory.balls = {};
          ctx.inventory.balls[finished.ballId] = (ctx.inventory.balls[finished.ballId] || 0) + finished.quantity;
          ctx.storyFlags.delete('ENGINE_KURT_MAKING_BALLS');
          ctx.storyFlags.add('kurt_crafted_ball');
          ctx.missionManager?.checkStoryFlags?.(ctx.storyFlags);
          targetNpc.x = 3;
          targetNpc.y = 2;
          targetNpc.renderX = 3;
          targetNpc.renderY = 2;
          targetNpc.direction = 'DOWN';
          BattleAudio.playOverworldSound('FANFARE');
          const ballName = finished.ballId.toUpperCase().replace(/-/g, ' ');
          ctx.showToast(`Received ${finished.quantity}x ${ballName}!`);
          ctx.saveCurrentGame();
          ctx.openDialogue(
            [
              'KURT: Thanks for waiting! Your custom Poké Balls are ready!',
              `Handed over ${finished.quantity}x ${ballName}!`,
              "Bring me more Apricorns whenever you'd like another batch!",
            ],
            targetNpc.speaker
          );
          return true;
        }

        if (ctx.storyFlags.has('ENGINE_KURT_MAKING_BALLS')) {
          ctx.openDialogue(
            [
              "KURT: I'm working! Don't bother me!",
              'Crafting custom Poké Balls takes intense focus and delicate hammer work!',
            ],
            targetNpc.speaker
          );
          return true;
        }

        ctx.openKurtCraftingModal({
          onOrderPlaced: () => {
            targetNpc.x = 14;
            targetNpc.y = 3;
            targetNpc.renderX = 14;
            targetNpc.renderY = 3;
            targetNpc.direction = 'UP';
          },
        });
        return true;
      },
    },
    {
      // Route 32 Roar TM Guy — TM05 ROAR (`scripts/pokecrystal_raw/maps__Route32.asm`, `Route32RoarTMGuyScript`).
      npcIds: ['route_32_roar_tm_guy'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc?.speaker || 'FISHER';
        if (ctx.storyFlags.has('EVENT_GOT_TM05_ROAR')) {
          ctx.openDialogue(
            [
              "WROOOAR! IT'S ROAR!",
              'EVEN POKéMON RUN FROM A GOOD ROAR!',
            ],
            speaker
          );
          return true;
        }
        ctx.storyFlags.add('EVENT_GOT_TM05_ROAR');
        if (ctx.addOverworldItemToInventory) {
          ctx.addOverworldItemToInventory('tm05');
        } else {
          if (!ctx.inventory.tms) ctx.inventory.tms = [];
          if (!ctx.inventory.tms.includes('TM05')) ctx.inventory.tms.push('TM05');
        }
        ctx.audioManager?.playSfx?.('sfx_badge_get');
        ctx.openDialogue(
          [
            'WROOOOAR! PEOPLE RUN WHEN I ROAR! BUT YOU CAME LOOKING!',
            'THAT PLEASES ME! NOW TAKE THIS!',
            `${ctx.playerName || 'Player'} received TM05 ROAR!`,
            "WROOOAR! IT'S ROAR!",
            'EVEN POKéMON RUN FROM A GOOD ROAR!',
          ],
          speaker,
          () => {
            ctx.saveCurrentGame?.();
            ctx.showToast?.('📀 Received TM05 ROAR!');
          }
        );
        return true;
      },
    },
  ];
}
