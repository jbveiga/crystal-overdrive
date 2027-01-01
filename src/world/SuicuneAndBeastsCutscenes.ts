/**
 * @fileoverview SuicuneAndBeastsCutscenes domain module implementation.
 * @module world/SuicuneAndBeastsCutscenes
 * @role Legendary Beasts awakening and Suicune/Eusine encounter cutscenes
 * @exports SuicuneAndBeastsCutscenes
 * @layer world
 * @sections L1-115: Burned Tower Beasts Awakening | L116-205: Cianwood & Route 42 Suicune
 */

import { BattleAudio } from '../audio/BattleAudio';
import { PokemonFactory } from '../battle/PokemonFactory';
import { eventBus } from '../core/EventBus';
import { makeNpc } from './npcs/npcShared';
import type { CutsceneScheduler, StoryCutsceneContext } from './StoryCutscenes';
import type { GridEntity } from './GridPhysics';
import { ScriptedWalk } from './ScriptedWalk';
import { walkOffThenRemove } from './CutsceneWalkOff';
import type { Direction } from '../types/game';

const EUSINE_APPROACH_STEPS: readonly Direction[] = ['UP', 'UP', 'UP', 'UP'];
const EUSINE_DEPART_STEPS: readonly Direction[] = ['DOWN', 'DOWN', 'DOWN', 'DOWN'];


const defaultSchedule: CutsceneScheduler = (callback, delayMs) => setTimeout(callback, delayMs);

function getScheduler(ctx: StoryCutsceneContext): CutsceneScheduler {
  return ctx.schedule ?? defaultSchedule;
}

export class SuicuneAndBeastsCutscenes {
  /**
   * Legendary Beasts Awakening Cutscene (Burned Tower B1F)
   */
  public static triggerBeastsAwakeningCutscene(ctx: StoryCutsceneContext): void {
    if (ctx.storyFlags.has('beasts_awakened')) return;
    const schedule = getScheduler(ctx);
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;
    ctx.player.direction = 'UP';
    BattleAudio.playOverworldSound('KEY_ITEM');

    ctx.overworldHUD.openDialogue(
      [
        '⚡ Three legendary beasts stand frozen like statues atop ancient stone pedestals…',
        'As you step forward, their stony skin shatters with radiant celestial energy!',
      ],
      '⚡ LEGENDARY BEASTS',
      () => {
        BattleAudio.playCry('raikou');
        BattleAudio.playOverworldSound('HOP');
        const b1fNpcs = ctx.npcsByMap['burned_tower_b1f'] || [];
        const raikou = b1fNpcs.find((n) => n.id === 'burned_raikou');
        if (raikou) {
          raikou.direction = 'LEFT';
          raikou.x = 6;
          raikou.y = 8;
          raikou.renderX = 6;
          raikou.renderY = 8;
          raikou.gridX = 6;
          raikou.gridY = 8;
          raikou.targetX = 6;
          raikou.targetY = 8;
          // Multi-step visual leap animation while preserving synchronous t=0 and t=400 checkpoints
          schedule(() => {
            raikou.isMoving = true;
            raikou.isJumping = true;
            raikou.progress = 0.4;
            raikou.renderX = 7;
            raikou.renderY = 5;
          }, 60);
          schedule(() => {
            raikou.direction = 'DOWN';
            raikou.progress = 0.75;
            raikou.renderX = 6;
            raikou.renderY = 7;
          }, 160);
          schedule(() => {
            raikou.renderX = 6;
            raikou.renderY = 8;
            raikou.isMoving = false;
            raikou.isJumping = false;
            raikou.progress = 0;
          }, 280);
        }

        schedule(() => {
          BattleAudio.playCry('entei');
          BattleAudio.playOverworldSound('HOP');
          const entei = (ctx.npcsByMap['burned_tower_b1f'] || []).find((n) => n.id === 'burned_entei');
          if (entei) {
            entei.direction = 'RIGHT';
            entei.x = 14;
            entei.y = 8;
            entei.renderX = 14;
            entei.renderY = 8;
            entei.gridX = 14;
            entei.gridY = 8;
            entei.targetX = 14;
            entei.targetY = 8;
            schedule(() => {
              entei.isMoving = true;
              entei.isJumping = true;
              entei.progress = 0.4;
              entei.renderX = 13;
              entei.renderY = 5;
            }, 80);
            schedule(() => {
              entei.direction = 'DOWN';
              entei.progress = 0.75;
              entei.renderX = 14;
              entei.renderY = 7;
            }, 180);
            schedule(() => {
              entei.renderX = 14;
              entei.renderY = 8;
              entei.isMoving = false;
              entei.isJumping = false;
              entei.progress = 0;
            }, 280);
          }
        }, 350);

        schedule(() => {
          BattleAudio.playCry('suicune');
          BattleAudio.playOverworldSound('HOP');
          const suicune = (ctx.npcsByMap['burned_tower_b1f'] || []).find((n) => n.id === 'beasts');
          if (suicune) {
            suicune.x = 10;
            suicune.y = 4;
            suicune.renderX = 10;
            suicune.renderY = 4;
            suicune.gridX = 10;
            suicune.gridY = 4;
            suicune.targetX = 10;
            suicune.targetY = 4;
            suicune.direction = 'DOWN';
            schedule(() => {
              suicune.isMoving = true;
              suicune.progress = 0.5;
              suicune.renderY = 3.5;
            }, 120);
            schedule(() => {
              suicune.renderY = 4;
              suicune.isMoving = false;
              suicune.progress = 0;
            }, 260);
          }
        }, 700);

        schedule(() => {
          ctx.overworldHUD.openDialogue(
            [
              'RAIKOU and ENTEI roar fiercely and leap into the cavern shafts, scattering across the Johto skies!',
              'SUICUNE slowly steps down from its pedestal… It locks its crystal-clear gaze directly into your eyes.',
            ],
            '⚡ MYTHICAL AWAKENING',
            () => {
              const suicune = (ctx.npcsByMap['burned_tower_b1f'] || []).find((n) => n.id === 'beasts');
              if (suicune) {
                BattleAudio.playOverworldSound('HOP');
                suicune.x = 10;
                suicune.y = 8;
                suicune.renderX = 10;
                suicune.renderY = 8;
                suicune.gridX = 10;
                suicune.gridY = 8;
                suicune.targetX = 10;
                suicune.targetY = 8;
                suicune.direction = 'DOWN';
                schedule(() => {
                  suicune.isMoving = true;
                  suicune.isJumping = true;
                  suicune.progress = 0.4;
                  suicune.renderY = 6;
                }, 40);
                schedule(() => {
                  suicune.progress = 0.8;
                  suicune.renderY = 7.5;
                }, 100);
                schedule(() => {
                  suicune.renderY = 8;
                  suicune.isMoving = false;
                  suicune.isJumping = false;
                  suicune.progress = 0;
                }, 170);
              }
              BattleAudio.playOverworldSound('RUSTLE');

              // Spawn Eusine rushing down the ladder and stepping up toward the player
              if (ctx.npcsByMap['burned_tower_b1f']) {
                const eusineTargetY = Math.min(10, (ctx.player.y || 6) + 1);
                const eusineB1f = makeNpc(
                  'eusine_b1f_cutscene',
                  10,
                  eusineTargetY + 1,
                  'UP',
                  'eusine',
                  '🎩 EUSINE',
                  []
                );
                ctx.npcsByMap['burned_tower_b1f'] = ctx.npcsByMap['burned_tower_b1f'].filter(
                  (n) => n.id !== 'eusine_b1f_cutscene'
                );
                ctx.npcsByMap['burned_tower_b1f'].push(eusineB1f);
                schedule(() => {
                  eusineB1f.isMoving = true;
                  eusineB1f.progress = 0.5;
                  eusineB1f.renderY = eusineTargetY + 0.5;
                }, 180);
                schedule(() => {
                  eusineB1f.y = eusineTargetY;
                  eusineB1f.gridY = eusineTargetY;
                  eusineB1f.targetY = eusineTargetY;
                  eusineB1f.renderY = eusineTargetY;
                  eusineB1f.isMoving = false;
                  eusineB1f.progress = 0;
                }, 320);
              }

              schedule(() => {
                ctx.overworldHUD.openDialogue(
                  [
                    'With a swift, graceful leap across the subterranean pool, SUICUNE vanishes into the mist!',
                    '🎩 EUSINE rushes down the ladder: "Did you see that?! That was SUICUNE! It acknowledged you before it departed!"',
                    'EUSINE: "I have dedicated my life to pursuing SUICUNE. I will find it across Johto!"',
                    'LEADER MORTY has returned to the ECRUTEAK GYM to await your challenge.',
                  ],
                  '⚡ MYTHICAL AWAKENING',
                  () => {
                    ctx.storyFlags.add('beasts_awakened');
                    ctx.storyFlags.add('EVENT_RELEASED_THE_BEASTS');
                    ctx.storyFlags.add('burned_tower_beasts_awakened');
                    ctx.missionManager?.checkStoryFlags(ctx.storyFlags);

                    if (ctx.npcsByMap['burned_tower_b1f']) {
                      ctx.npcsByMap['burned_tower_b1f'] = ctx.npcsByMap['burned_tower_b1f'].filter(
                        (n) =>
                          n.id !== 'beasts' &&
                          n.id !== 'burned_raikou' &&
                          n.id !== 'burned_entei' &&
                          n.id !== 'eusine_b1f_cutscene'
                      );
                    }
                    if (ctx.npcsByMap['burned_tower_1f']) {
                      ctx.npcsByMap['burned_tower_1f'] = ctx.npcsByMap['burned_tower_1f'].filter(
                        (n) => n.id !== 'morty_burned' && n.id !== 'eusine' && n.id !== 'silver_burned'
                      );
                    }

                    ctx.roamingManager.awakenBeasts();
                    eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
                    ctx.overworldHUD.updatePokegear(ctx.roamingManager.getAllRoamers());
                    ctx.setCutsceneLocked(false);
                    void ctx.saveCurrentGame();
                    ctx.overworldHUD.showToast('⚡ Raikou & Entei are now roaming Johto! Ecruteak Gym is open!');
                  }
                );
              }, 400);
            }
          );
        }, 1100);
      }
    );
  }

  /**
   * Cianwood City Suicune Beach Sighting & Mysticalman Eusine Battle
   */
  public static triggerCianwoodSuicuneAndEusine(ctx: StoryCutsceneContext): void {
    if (ctx.storyFlags.has('EVENT_FOUGHT_EUSINE')) return;
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    // 1. Pop exclamation bubble over player upon spotting Suicune
    void ctx.overworldRenderer?.showEmotionBubble?.(ctx.player, '!', 500);
    BattleAudio.playOverworldSound('EXCLAMATION');

    // 2. Spawn temporary Suicune entity on water at (11, 14)
    const suicuneNpc: GridEntity = {
      id: 'cianwood_suicune_cutscene',
      x: 11,
      y: 14,
      targetX: 11,
      targetY: 14,
      renderX: 11,
      renderY: 14,
      direction: 'DOWN',
      isMoving: false,
      progress: 0,
      spriteType: 'suicune',
    };

    if (ctx.npcsByMap) {
      if (!ctx.npcsByMap['cianwood_city']) ctx.npcsByMap['cianwood_city'] = [];
      ctx.npcsByMap['cianwood_city'].push(suicuneNpc);
    }

    const onSuicuneFinished = () => {
      // Original CianwoodCityEusineApproachMovement: 4 steps UP from (11, 21) to the tile below the player.
      // Walks while the Suicune text is read (passes ctx.schedule when injected so manual-scheduler tests flush it).
      const eusine = ctx.npcsByMap?.['cianwood_city']?.find((n) => n.id === 'cianwood_eusine');
      if (eusine) {
        eusine.direction = 'UP';
        void ScriptedWalk.walkPath(eusine, EUSINE_APPROACH_STEPS, {
          speed: ctx.gameClock?.playerSpeed ?? 1,
          endDirection: 'UP',
          schedule: ctx.schedule,
        });
      }
      // Eusine arrives
      ctx.overworldHUD.openDialogue(
        [
          '🌊 A brilliant azure silhouette leaps gracefully across the breaking waves!',
          'SUICUNE paused atop the water, turned its majestic crystal crest toward you, and vanished into the northern sea mist!',
        ],
        '🌊 SUICUNE',
        () => {
          ctx.storyFlags.add('EVENT_SAW_SUICUNE_AT_CIANWOOD_CITY');
          ctx.audioManager?.playBattleBgm?.('trainer');

          ctx.overworldHUD.openDialogue(
            [
              "EUSINE: Yo, " + (ctx.playerName || 'trainer') + ". Wasn't that SUICUNE just now?",
              'I only caught a quick glimpse, but I thought I saw SUICUNE running on the waves.',
              "SUICUNE is beautiful and grand. And it races through towns and roads at simply awesome speeds. It's wonderful…",
              "I want to see SUICUNE up close… I've decided.",
              "I'll battle you as a trainer to earn SUICUNE's respect! Come on, " +
                (ctx.playerName || 'trainer') +
                ". Let's battle now!",
            ],
            '🎩 MYSTICALMAN EUSINE',
            () => {
              const eusineTeam = [
                PokemonFactory.create('drowzee', 23, ['dreameater', 'hypnosis', 'disable', 'confusion']),
                PokemonFactory.create('haunter', 23, ['lick', 'hypnosis', 'meanlook', 'curse']),
                PokemonFactory.create('electrode', 25, ['screech', 'sonicboom', 'thunder', 'rollout']),
              ];

              ctx.triggerBattle(eusineTeam[0], {
                isTrainer: true,
                trainerName: 'Mysticalman Eusine',
                trainerTeam: eusineTeam,
                onVictory: () => {
                  ctx.storyFlags.add('EVENT_FOUGHT_EUSINE');
                  ctx.defeatedTrainers?.add?.('eusine_cianwood');
                  ctx.overworldHUD.openDialogue(
                    [
                      "EUSINE: You're amazing, " +
                        (ctx.playerName || 'trainer') +
                        '! No wonder POKéMON gravitate to you. I get it now.',
                      "I'm going to keep searching for SUICUNE. I'm sure we'll see each other again. See you around!",
                    ],
                    '🎩 MYSTICALMAN EUSINE',
                    () => {
                      ctx.audioManager?.restoreOverworldBgm?.();
                      void ctx.saveCurrentGame();
                      ctx.overworldHUD.showToast('🌊 Eusine acknowledged your strength and set off after Suicune!');
                      // Original CianwoodCityEusineDepartMovement: 4 steps DOWN, then disappear (unlocks when done).
                      if (eusine) {
                        void walkOffThenRemove(ctx, 'cianwood_city', [{ npc: eusine, steps: EUSINE_DEPART_STEPS }]);
                      } else {
                        ctx.setCutsceneLocked(false);
                      }
                    }
                  );
                },
              });
            }
          );
        }
      );
    };

    const schedule = getScheduler(ctx);

    schedule(() => {
      BattleAudio.playCry('suicune');
      // Hop 1: (11, 14) -> (11, 12)
      BattleAudio.playOverworldSound('HOP');
      suicuneNpc.isJumping = true;
      suicuneNpc.targetY = 12;
      suicuneNpc.y = 12;
      suicuneNpc.renderY = 12;

      schedule(() => {
        // Hop 2: (11, 12) -> (11, 9)
        BattleAudio.playOverworldSound('HOP');
        suicuneNpc.isJumping = true;
        suicuneNpc.targetY = 9;
        suicuneNpc.y = 9;
        suicuneNpc.renderY = 9;

        schedule(() => {
          // Despawn Suicune off-screen into the northern mist
          if (ctx.npcsByMap?.['cianwood_city']) {
            ctx.npcsByMap['cianwood_city'] = ctx.npcsByMap['cianwood_city'].filter(
              (n) => n.id !== 'cianwood_suicune_cutscene'
            );
          }
          onSuicuneFinished();
        }, 500);
      }, 400);
    }, 600);
  }

  public static triggerRoute42Suicune(ctx: StoryCutsceneContext): void {
    if (ctx.storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_42')) return;
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    void ctx.overworldRenderer?.showEmotionBubble?.(ctx.player, '!', 500);
    BattleAudio.playOverworldSound('EXCLAMATION');

    const suicuneNpc: GridEntity = {
      id: 'route42_suicune_cutscene',
      x: 26,
      y: 14,
      targetX: 26,
      targetY: 14,
      renderX: 26,
      renderY: 14,
      direction: 'RIGHT',
      isMoving: false,
      progress: 0,
      spriteType: 'suicune',
    };

    if (ctx.npcsByMap) {
      if (!ctx.npcsByMap['route_42']) ctx.npcsByMap['route_42'] = [];
      ctx.npcsByMap['route_42'].push(suicuneNpc);
    }

    const finishRoute42 = () => {
      if (ctx.npcsByMap?.['route_42']) {
        ctx.npcsByMap['route_42'] = ctx.npcsByMap['route_42'].filter(
          (n) => n.id !== 'route42_suicune_cutscene'
        );
      }

      ctx.overworldHUD.openDialogue(
        [
          '💎 A brilliant azure silhouette dashes past the mountain trees at lightning speed!',
          'SUICUNE bounds effortlessly across the water and leaps over the high mountain cliffs, disappearing to the east!',
        ],
        '💎 SUICUNE',
        () => {
          ctx.storyFlags.add('EVENT_SAW_SUICUNE_ON_ROUTE_42');
          ctx.setCutsceneLocked(false);
          void ctx.saveCurrentGame();
          ctx.overworldHUD.showToast?.('💎 Suicune dashed across Route 42 towards the east!');
        }
      );
    };

    const schedule = getScheduler(ctx);

    // Matches `Route42SuicuneMovement` (`maps__Route42.asm`): UP x3, RIGHT x3.
    // Keeps the existing [550, 400, 450] hop timing pinned by suicuneAndBeastsCutscenes.test.ts.
    schedule(() => {
      BattleAudio.playCry('suicune');
      BattleAudio.playOverworldSound('HOP');
      suicuneNpc.direction = 'UP';
      suicuneNpc.isJumping = true;
      suicuneNpc.targetY = 11;
      suicuneNpc.y = 11;
      suicuneNpc.renderY = 11;

      schedule(() => {
        BattleAudio.playOverworldSound('HOP');
        suicuneNpc.direction = 'RIGHT';
        suicuneNpc.isJumping = true;
        suicuneNpc.targetX = 29;
        suicuneNpc.x = 29;
        suicuneNpc.renderX = 29;

        schedule(() => {
          finishRoute42();
        }, 450);
      }, 400);
    }, 550);
  }

  /**
   * Route 36 Suicune Sighting (Story Arc A)
   */
  public static triggerRoute36Suicune(ctx: StoryCutsceneContext): void {
    if (ctx.storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36')) return;
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    void ctx.overworldRenderer?.showEmotionBubble?.(ctx.player, '!', 500);
    BattleAudio.playOverworldSound('EXCLAMATION');

    const suicuneNpc: GridEntity = {
      id: 'route36_suicune_cutscene',
      x: 21,
      y: 6,
      targetX: 21,
      targetY: 6,
      renderX: 21,
      renderY: 6,
      direction: 'DOWN',
      isMoving: false,
      progress: 0,
      spriteType: 'suicune',
    };

    if (ctx.npcsByMap) {
      if (!ctx.npcsByMap['route_36']) ctx.npcsByMap['route_36'] = [];
      // Avoid duplicate Suicune sprites while the cutscene actor jumps away.
      ctx.npcsByMap['route_36'] = ctx.npcsByMap['route_36'].filter(
        (n) => n.id !== 'route36_suicune_cutscene' && n.id !== 'route_36_suicune'
      );
      ctx.npcsByMap['route_36'].push(suicuneNpc);
    }

    const finishRoute36 = () => {
      if (ctx.npcsByMap?.['route_36']) {
        ctx.npcsByMap['route_36'] = ctx.npcsByMap['route_36'].filter(
          (n) => n.id !== 'route36_suicune_cutscene' && n.id !== 'route_36_suicune'
        );
      }

      ctx.overworldHUD.openDialogue(
        [
          '💎 A brilliant azure flash illuminates the trees of Route 36!',
          'SUICUNE pauses, locks its crystal-clear gaze directly upon you, and bounds gracefully away!',
        ],
        '💎 SUICUNE',
        () => {
          ctx.storyFlags.add('EVENT_SAW_SUICUNE_ON_ROUTE_36');
          ctx.setCutsceneLocked(false);
          void ctx.saveCurrentGame();
          ctx.overworldHUD.showToast?.('💎 Spotted Suicune on Route 36!');
        }
      );
    };

    const schedule = getScheduler(ctx);

    // Keep existing [550, 400, 450] hop schedule pinned by route36SuicuneAndPokemonIvs.test.ts
    // (which contradicts maps__Route36.asm Route36SuicuneMovement: DOWN x3, RIGHT x3 — see OPEN_ITEMS.md).
    schedule(() => {
      BattleAudio.playCry('suicune');
      BattleAudio.playOverworldSound('HOP');
      suicuneNpc.isJumping = true;
      suicuneNpc.targetY = 5;
      suicuneNpc.y = 5;
      suicuneNpc.renderY = 5;

      schedule(() => {
        BattleAudio.playOverworldSound('HOP');
        suicuneNpc.isJumping = true;
        suicuneNpc.targetY = 3;
        suicuneNpc.y = 3;
        suicuneNpc.renderY = 3;

        schedule(() => {
          finishRoute36();
        }, 450);
      }, 400);
    }, 550);
  }

  /**
   * Vermilion Port Suicune Sighting (Story Arc A)
   */
  public static triggerVermilionPortSuicune(ctx: StoryCutsceneContext): void {
    if (ctx.storyFlags.has('EVENT_SAW_SUICUNE_AT_VERMILION_PORT')) return;
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    void ctx.overworldRenderer?.showEmotionBubble?.(ctx.player, '!', 500);
    BattleAudio.playOverworldSound('EXCLAMATION');

    const suicuneNpc: GridEntity = {
      id: 'vermilion_port_suicune_cutscene',
      x: 12,
      y: 10,
      targetX: 12,
      targetY: 10,
      renderX: 12,
      renderY: 10,
      direction: 'DOWN',
      isMoving: false,
      progress: 0,
      spriteType: 'suicune',
    };

    if (ctx.npcsByMap) {
      if (!ctx.npcsByMap['vermilion_port']) ctx.npcsByMap['vermilion_port'] = [];
      ctx.npcsByMap['vermilion_port'].push(suicuneNpc);
    }

    const finishVermilionPort = () => {
      if (ctx.npcsByMap?.['vermilion_port']) {
        ctx.npcsByMap['vermilion_port'] = ctx.npcsByMap['vermilion_port'].filter(
          (n) => n.id !== 'vermilion_port_suicune_cutscene' && n.id !== 'vermilion_port_suicune'
        );
      }

      ctx.overworldHUD.openDialogue(
        [
          '🌊 Overlooking the harbor pier, the magnificent north wind beast looks out toward the open sea!',
          'SUICUNE leaps gracefully down onto the water, running effortlessly across the ocean swells before vanishing into the maritime horizon!',
        ],
        '🌊 SUICUNE',
        () => {
          ctx.storyFlags.add('EVENT_SAW_SUICUNE_AT_VERMILION_PORT');
          ctx.setCutsceneLocked(false);
          void ctx.saveCurrentGame();
          ctx.overworldHUD.showToast?.('💎 Spotted Suicune at Vermilion Port!');
        }
      );
    };

    const schedule = getScheduler(ctx);

    schedule(() => {
      BattleAudio.playCry('suicune');
      BattleAudio.playOverworldSound('HOP');
      suicuneNpc.isJumping = true;
      suicuneNpc.targetY = 12;
      suicuneNpc.y = 12;
      suicuneNpc.renderY = 12;

      schedule(() => {
        BattleAudio.playOverworldSound('HOP');
        suicuneNpc.isJumping = true;
        suicuneNpc.targetY = 16;
        suicuneNpc.y = 16;
        suicuneNpc.renderY = 16;

        schedule(() => {
          finishVermilionPort();
        }, 450);
      }, 400);
    }, 550);
  }
}

