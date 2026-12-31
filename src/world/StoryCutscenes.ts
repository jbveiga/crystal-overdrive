/**
 * @fileoverview StoryCutscenes domain module implementation.
 * @module world/StoryCutscenes
 * @role StoryCutscenes Component
 * @exports StoryCutsceneContext, StoryCutscenes
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-318: Implementation | L319-637: Handlers & Exports
 */

import type { Direction, PokemonInstance } from '../types/game';
import type { GridEntity } from './GridPhysics';
import { ScriptedWalk } from './ScriptedWalk';
import { BattleAudio } from '../audio/BattleAudio';
import type { AudioManager } from '../audio/AudioManager';
import { PokemonFactory } from '../battle/PokemonFactory';
import { buildRivalTeam, resolvePlayerStarter } from '../battle/RivalTeams';
import type { OverworldHUD } from '../ui/OverworldHUD';
import type { OverworldRenderer } from '../render/OverworldRenderer';
import type { MapManager } from './MapManager';
import type { RoamingManager } from './RoamingManager';
import type { MissionManager } from './MissionManager';
import { GUIDE_GENT_TOUR_LEGS, makeNpc, createNpcsByMap } from './npcData';
import { OverworldTrainerSightAndTourController } from './OverworldTrainerSightAndTourController';
import { SuicuneAndBeastsCutscenes } from './SuicuneAndBeastsCutscenes';
import { triggerMountMoonRival } from './MountMoonCutscenes';
import { triggerBurnedTowerEusineIntro } from './BurnedTowerEusineCutscene';
import { triggerIndigoPlateauRival } from './IndigoPlateauRivalCutscene';
import { eventBus } from '../core/EventBus';

/** Optional timer scheduler injected by tests to replace default `setTimeout`. */
export type CutsceneScheduler = (callback: () => void, delayMs: number) => unknown;

export interface StoryCutsceneContext {
  player: GridEntity;
  storyFlags: Set<string>;
  defeatedTrainers: Set<string>;
  playerParty: PokemonInstance[];
  rivalName?: string;
  playerName?: string;
  audioManager: AudioManager;
  overworldRenderer: OverworldRenderer;
  overworldHUD: OverworldHUD;
  npcsByMap: Record<string, GridEntity[]>;
  gameClock: { playerSpeed: number; battleSpeed: number };
  mapManager: MapManager;
  roamingManager: RoamingManager;
  missionManager?: MissionManager;
  executeWarpTransition?: (warp: any) => Promise<void> | void;
  triggerBattle: (
    initialOpponentPokemon: PokemonInstance,
    options?: {
      isRoamer?: boolean;
      isTrainer?: boolean;
      isGymLeader?: boolean;
      trainerId?: string;
      trainerClass?: string;
      trainerName?: string;
      trainerTeam?: PokemonInstance[];
      onVictory?: () => Promise<void> | void;
      onBattleEnd?: (result: any) => Promise<void> | void;
    }
  ) => void;
  buildTrainerTeamInstances: (entity: GridEntity) => PokemonInstance[];
  handleTrainerDefeatRewards: (entity: GridEntity) => void;
  saveCurrentGame: () => Promise<void> | void;
  setCutsceneLocked: (locked: boolean) => void;
  schedule?: CutsceneScheduler;
}

export class StoryCutscenes {
  /**
   * Slowpoke Well B1F: First Team Rocket Grunt Approaches & Blocks Corridor Path
   */
  public static async triggerSlowpokeWellGruntIntercept(
    grunt: GridEntity,
    ctx: StoryCutsceneContext
  ): Promise<void> {
    if (!grunt.trainerId || !grunt.trainerPokemon || ctx.defeatedTrainers.has(grunt.trainerId)) return;
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    let dialogueOpened = false;
    try {
      await ScriptedWalk.showExclamation(grunt, ctx);

      const targetY = Math.max(grunt.y, ctx.player.y - 1);
      const steps = ScriptedWalk.buildManhattanSteps(grunt.x, grunt.y, ctx.player.x, targetY);
      await ScriptedWalk.walkPath(grunt, steps, {
        speed: ctx.gameClock.playerSpeed,
        isWalkable: ScriptedWalk.createWalkabilityCheck(ctx.mapManager),
        schedule: ctx.schedule,
      });

      ScriptedWalk.faceEachOther(grunt, ctx.player);
      const dialoguePages =
        grunt.challengePages && grunt.challengePages.length > 0
          ? grunt.challengePages
          : grunt.pages || ["ROCKET GRUNT: Hold it right there, brat! You're not getting past me!"];

      dialogueOpened = true;
      ctx.overworldHUD.openDialogue(dialoguePages, grunt.speaker, () => {
        ctx.setCutsceneLocked(false);
        const team = ctx.buildTrainerTeamInstances(grunt);
        if (team.length === 0) return;
        ctx.triggerBattle(team[0], {
          isTrainer: true,
          trainerName: grunt.trainerName || grunt.speaker || 'Rocket Grunt',
          trainerTeam: team,
          onVictory: () => {
            ctx.defeatedTrainers.add(grunt.trainerId!);
            ctx.handleTrainerDefeatRewards(grunt);
            ctx.saveCurrentGame();
          },
        });
      });
    } finally {
      if (!dialogueOpened) {
        ctx.setCutsceneLocked(false);
      }
    }
  }

  /**
   * Azalea Town West Gate: Rival Silver Ambush Encounter (Rival Battle 2)
   */
  public static triggerAzaleaRivalAmbush(ctx: StoryCutsceneContext): void {
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;
    ctx.player.direction = 'LEFT';

    const rivalNpc = makeNpc(
      'azalea_rival_cutscene',
      Math.min(11, ctx.player.x + 6),
      ctx.player.y,
      'LEFT',
      'silver',
      `❓ RIVAL ${ctx.rivalName || 'SILVER'}`,
      []
    );
    if (!ctx.npcsByMap.azalea_town) ctx.npcsByMap.azalea_town = [];
    ctx.npcsByMap.azalea_town = ctx.npcsByMap.azalea_town.filter((n) => n.id !== 'azalea_rival_cutscene');
    ctx.npcsByMap.azalea_town.push(rivalNpc);
    (ctx.storyFlags as any).bumpVersion?.();

    const cleanupAzaleaRival = () => {
      if (ctx.npcsByMap.azalea_town) {
        ctx.npcsByMap.azalea_town = ctx.npcsByMap.azalea_town.filter(
          (n) => n.id !== 'azalea_rival_cutscene'
        );
      }
      (ctx.storyFlags as any).bumpVersion?.();
    };

    const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
    const speed = ctx.gameClock?.playerSpeed || 1;
    const approachTargetX = ctx.player.x + 1;
    const approachSteps = ScriptedWalk.buildManhattanSteps(rivalNpc.x, rivalNpc.y, approachTargetX, ctx.player.y);

    // Matches AzaleaTown.asm: showemote EMOTE_SHOCK, PLAYER, 15 then rival walks LEFT to meet player
    void ScriptedWalk.showExclamation(ctx.player, ctx, 450);

    const openAzaleaDialogue = () => {
      ScriptedWalk.faceEachOther(rivalNpc, ctx.player);
      let starterSpeciesId: 'croconaw' | 'bayleef' | 'quilava' = 'croconaw';
      let starterMoves = ['scratch', 'leer', 'rage', 'watergun'];

      if (
        ctx.storyFlags.has('starter_cyndaquil') ||
        ctx.playerParty.some((p) => p.speciesId === 'cyndaquil' || p.speciesId === 'quilava' || p.speciesId === 'typhlosion')
      ) {
        starterSpeciesId = 'croconaw';
        starterMoves = ['scratch', 'leer', 'rage', 'watergun'];
      } else if (
        ctx.storyFlags.has('starter_totodile') ||
        ctx.playerParty.some((p) => p.speciesId === 'totodile' || p.speciesId === 'croconaw' || p.speciesId === 'feraligatr')
      ) {
        starterSpeciesId = 'bayleef';
        starterMoves = ['tackle', 'growl', 'razorleaf', 'reflect'];
      } else {
        starterSpeciesId = 'quilava';
        starterMoves = ['tackle', 'leer', 'smokescreen', 'ember'];
      }

      const rivalTeam = [
        PokemonFactory.create('gastly', 12, ['lick', 'spite', 'meanlook', 'curse']),
        PokemonFactory.create('zubat', 14, ['leechlife', 'supersonic', 'bite']),
        PokemonFactory.create(starterSpeciesId, 16, starterMoves),
      ];

      ctx.audioManager.playBattleBgm('trainer');
      ctx.overworldHUD.openDialogue(
        [
          `${ctx.rivalName || 'SILVER'}: …Tell me something. Is it true that TEAM ROCKET has returned?`,
          "What? You beat them? Hah! Quit lying!",
          "You're not joking? Then let's see how good you really are!",
        ],
        `❓ RIVAL ${ctx.rivalName || 'SILVER'}`,
        () => {
          ctx.triggerBattle(rivalTeam[0], {
            isTrainer: true,
            trainerName: `Rival ${ctx.rivalName || 'Silver'}`,
            trainerTeam: rivalTeam,
            onVictory: () => {
              ctx.storyFlags.add('azalea_rival_defeated');
              ctx.storyFlags.add('EVENT_BEAT_RIVAL_IN_AZALEA');
              ctx.defeatedTrainers.add('rival_azalea');
              ctx.overworldHUD.openDialogue(
                [
                  `${ctx.rivalName || 'SILVER'}: …Humph! Useless POKéMON!`,
                  'Listen, you. You only won because my POKéMON were weak!',
                  "I hate the weak. POKéMON, trainers. It doesn't matter who or what.",
                  "I'm going to be strong and wipe out the weak. That goes for TEAM ROCKET too.",
                  `Rival ${ctx.rivalName || 'Silver'} glared coldly and strode away!`,
                ],
                `❓ RIVAL ${ctx.rivalName || 'SILVER'}`,
                () => {
                  ctx.player.direction = 'LEFT';
                  const exitSteps: Direction[] = ['LEFT', 'LEFT', 'LEFT'];
                  void ScriptedWalk.walkPath(rivalNpc, exitSteps, {
                    speed,
                    isWalkable,
                    schedule: ctx.schedule,
                    shouldContinue: () => Boolean(ctx.npcsByMap.azalea_town?.some((n) => n.id === 'azalea_rival_cutscene')),
                    onComplete: () => {
                      cleanupAzaleaRival();
                      ctx.setCutsceneLocked(false);
                      ctx.saveCurrentGame();
                      ctx.overworldHUD.showToast(`⚔️ Defeated Rival ${ctx.rivalName || 'Silver'}! The way to Ilex Forest is open!`);
                    },
                  });
                }
              );
            },
            onBattleEnd: (res: any) => {
              if (res?.winner !== 'PLAYER') {
                cleanupAzaleaRival();
                ctx.setCutsceneLocked(false);
              }
            },
          });
        }
      );
    };

    try {
      void ScriptedWalk.walkPath(rivalNpc, approachSteps, {
        speed,
        isWalkable,
        schedule: ctx.schedule,
        shouldContinue: () => Boolean(ctx.npcsByMap.azalea_town?.some((n) => n.id === 'azalea_rival_cutscene')),
        onComplete: (completed) => {
          if (!completed) {
            cleanupAzaleaRival();
            ctx.setCutsceneLocked(false);
            return;
          }
          openAzaleaDialogue();
        },
      });
    } catch {
      cleanupAzaleaRival();
      ctx.setCutsceneLocked(false);
    }
  }

  /**
   * Passerby Rival 1 Ambush Encounter (Cherrygrove East Exit)
   */
  public static triggerCherrygroveRivalAmbush(ctx: StoryCutsceneContext): void {
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;
    ctx.player.direction = 'RIGHT';

    const startX = Math.min(39, ctx.player.x + 6);
    const rivalNpc = makeNpc(
      'cherrygrove_rival_cutscene',
      startX,
      ctx.player.y,
      'LEFT',
      'silver',
      '❓ PASSERBY BOY',
      []
    );
    if (!ctx.npcsByMap.cherrygrove_city) ctx.npcsByMap.cherrygrove_city = [];
    ctx.npcsByMap.cherrygrove_city = ctx.npcsByMap.cherrygrove_city.filter(
      (n) => n.id !== 'cherrygrove_rival_cutscene'
    );
    ctx.npcsByMap.cherrygrove_city.push(rivalNpc);
    (ctx.storyFlags as any).bumpVersion?.();

    const cleanupCherrygroveRival = () => {
      if (ctx.npcsByMap.cherrygrove_city) {
        ctx.npcsByMap.cherrygrove_city = ctx.npcsByMap.cherrygrove_city.filter(
          (n) => n.id !== 'cherrygrove_rival_cutscene'
        );
        (ctx.storyFlags as any).bumpVersion?.();
      }
    };

    const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
    const speed = ctx.gameClock?.playerSpeed || 1;
    const approachTargetX = Math.min(39, ctx.player.x + 1);
    const approachSteps = ScriptedWalk.buildManhattanSteps(rivalNpc.x, rivalNpc.y, approachTargetX, ctx.player.y);

    // Matches CherrygroveCity.asm: showemote EMOTE_SHOCK, PLAYER, 15 then rival walks LEFT
    void ScriptedWalk.showExclamation(ctx.player, ctx, 450);

    const openCherrygroveDialogue = () => {
      ScriptedWalk.faceEachOther(rivalNpc, ctx.player);

      let rivalSpeciesId: 'totodile' | 'chikorita' | 'cyndaquil' = 'totodile';
      let rivalMoves = ['scratch', 'leer'];
      if (ctx.storyFlags.has('starter_cyndaquil') || ctx.playerParty.some((p) => p.speciesId === 'cyndaquil')) {
        rivalSpeciesId = 'totodile';
        rivalMoves = ['scratch', 'leer'];
      } else if (ctx.storyFlags.has('starter_totodile') || ctx.playerParty.some((p) => p.speciesId === 'totodile')) {
        rivalSpeciesId = 'chikorita';
        rivalMoves = ['tackle', 'growl'];
      } else if (ctx.storyFlags.has('starter_chikorita') || ctx.playerParty.some((p) => p.speciesId === 'chikorita')) {
        rivalSpeciesId = 'cyndaquil';
        rivalMoves = ['tackle', 'leer'];
      }

      const rivalPokemon = PokemonFactory.create(rivalSpeciesId, 5, rivalMoves);
      ctx.audioManager.playBattleBgm('trainer');
      ctx.overworldHUD.openDialogue(
        [
          '❓ PASSERBY BOY: <……> <……> <……>',
          'You got a POKéMON at the LAB. What a waste. A wimp like you.',
          '<……> <……> <……>',
          "Don't you get what I'm saying?",
          "Well, I too, have a good POKéMON. I'll show you what I mean!",
        ],
        '❓ PASSERBY BOY',
        () => {
          ctx.triggerBattle(rivalPokemon, {
            isTrainer: true,
            trainerName: 'Passerby ???',
            trainerTeam: [rivalPokemon],
            onVictory: () => {
              ctx.overworldHUD.openDialogue(
                [
                  '❓ PASSERBY BOY: Humph. Are you happy you won?',
                  '<……> <……> <……>',
                  "My name's ???. I'm going to be the world's greatest POKéMON trainer.",
                  'Get out of my way!',
                  `*BUMP!* The boy shoved past ${ctx.playerName || 'Gold'} and bolted toward Route 29!`,
                  'As the boy shoved past, a card slipped from his jacket pocket!',
                  `${ctx.playerName || 'Gold'} picked up the dropped TRAINER CARD!`,
                  'The name printed on the card reads: SILVER!',
                ],
                '❓ PASSERBY BOY',
                () => {
                  BattleAudio.playOverworldSound('BUMP');
                  // Matches CherrygroveCity_RivalPushesYouOutOfTheWay (step DOWN, turn UP)
                  if (!isWalkable || isWalkable(ctx.player.x, ctx.player.y + 1)) {
                    ScriptedWalk.snapToTile(ctx.player, ctx.player.x, ctx.player.y + 1, 'LEFT');
                  } else {
                    ctx.player.direction = 'LEFT';
                  }
                  // Matches CherrygroveCity_RivalExitsStageLeft (LEFT to x=30, UPx2, LEFTx2)
                  const leftToTurn = Math.max(0, rivalNpc.x - 30);
                  const exitSteps: Direction[] = [
                    ...new Array<Direction>(leftToTurn).fill('LEFT'),
                    'UP',
                    'UP',
                    'LEFT',
                    'LEFT',
                  ];
                  void ScriptedWalk.walkPath(rivalNpc, exitSteps, {
                    speed,
                    fast: true,
                    isWalkable,
                    schedule: ctx.schedule,
                    shouldContinue: () =>
                      Boolean(ctx.npcsByMap.cherrygrove_city?.some((n) => n.id === 'cherrygrove_rival_cutscene')),
                    onComplete: () => {
                      cleanupCherrygroveRival();
                      BattleAudio.playOverworldSound('KEY_ITEM');
                      ctx.storyFlags.add('EVENT_RIVAL_CHERRYGROVE_DEFEATED');
                      ctx.defeatedTrainers.add('rival_cherrygrove');
                      ctx.setCutsceneLocked(false);
                      const freshNpcs = createNpcsByMap();
                      if (freshNpcs.elms_lab && ctx.npcsByMap.elms_lab) {
                        const officer = freshNpcs.elms_lab.find((n) => n.id === 'lab_police_officer');
                        if (officer && !ctx.npcsByMap.elms_lab.some((n) => n.id === 'lab_police_officer')) {
                          ctx.npcsByMap.elms_lab.push(officer);
                        }
                      }
                      ctx.saveCurrentGame();
                      ctx.overworldHUD.showToast('Dropped TRAINER CARD acquired! Suspect: SILVER');
                    },
                  });
                }
              );
            },
            onBattleEnd: (res: any) => {
              if (res?.winner !== 'PLAYER') {
                cleanupCherrygroveRival();
                ctx.setCutsceneLocked(false);
              }
            },
          });
        }
      );
    };

    try {
      void ScriptedWalk.walkPath(rivalNpc, approachSteps, {
        speed,
        isWalkable,
        schedule: ctx.schedule,
        shouldContinue: () =>
          Boolean(ctx.npcsByMap.cherrygrove_city?.some((n) => n.id === 'cherrygrove_rival_cutscene')),
        onComplete: (completed) => {
          if (!completed) {
            cleanupCherrygroveRival();
            ctx.setCutsceneLocked(false);
            return;
          }
          openCherrygroveDialogue();
        },
      });
    } catch {
      cleanupCherrygroveRival();
      ctx.setCutsceneLocked(false);
    }
  }

  /**
   * Rival Silver Ambush Encounter (Burned Tower 1F)
   * pokecrystal maps/BurnedTower1F.asm BurnedTowerRivalBattleScript:
   * - Triggered by coord_event (11, 9) while SCENE_BURNEDTOWER1F_RIVAL_BATTLE is active.
   * - Rival starts at (8, 9) facing LEFT; player steps LEFT to (10, 9), rival steps RIGHT to (9, 9).
   * - After the battle the floor gives way under the player, the rival stays on 1F, and the player lands in B1F.
   */
  public static triggerBurnedTowerRivalBattle(ctx: StoryCutsceneContext): void {
    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;
    const silver = (ctx.npcsByMap['burned_tower_1f'] || []).find((n) => n.id === 'silver_burned');
    const rName = (ctx.rivalName || 'SILVER').toUpperCase();
    const rSpeaker = `❓ RIVAL ${rName}`;

    const rivalTeam = buildRivalTeam('burned_tower', resolvePlayerStarter(ctx.storyFlags, ctx.playerParty));

    const fallThroughFloor = () => {
      // The flag is set here, not at victory, so the rival stays visible until the player has fallen.
      ctx.storyFlags.add('EVENT_BEAT_BURNED_TOWER_SILVER');
      ctx.storyFlags.add('EVENT_RIVAL_BURNED_TOWER');
      ctx.storyFlags.add('EVENT_HOLE_IN_BURNED_TOWER');
      ctx.setCutsceneLocked(false);
      ctx.audioManager.restoreOverworldBgm();
      void ctx.saveCurrentGame();
      const hole = ctx.mapManager?.checkWarp?.({ x: 10, y: 9 });
      if (hole && ctx.executeWarpTransition) void ctx.executeWarpTransition(hole);
    };

    const startRivalDialogue = () => {
      ctx.audioManager.playBattleBgm('trainer');
      ctx.overworldHUD.openDialogue(
        [
          `${rName}: …… …… …… …Oh, it's you.`,
          'I came looking for some legendary POKéMON that they say roosts here.',
          "But there's nothing here!",
          'Nothing after all the trouble of coming to this dump? No way!',
          "It's all your fault!",
        ],
        rSpeaker,
        () => {
          ctx.triggerBattle(rivalTeam[0], {
            isTrainer: true,
            trainerName: ctx.rivalName || 'Rival Silver',
            trainerTeam: rivalTeam,
            onBattleEnd: (res: any) => {
              // The live battle session passes a BattleTurnResult here, before onVictory.
              if (res?.winner !== 'PLAYER' && res !== 'VICTORY') {
                ctx.setCutsceneLocked(false);
                ctx.audioManager.restoreOverworldBgm();
              }
            },
            onVictory: () => {
              ctx.setCutsceneLocked(true);
              ctx.defeatedTrainers.add('silver_burned');
              ctx.audioManager.playSfx('sfx_badge_get');
              BattleAudio.playOverworldSound('KEY_ITEM');
              ctx.overworldHUD.openDialogue(
                [
                  `${rName}: …Aw, whatever.`,
                  'You would never be able to catch a legendary POKéMON anyway.',
                ],
                rSpeaker,
                () => {
                  // The floor gives way: reveal the hole tile (matches changeblock 10, 8, $25 in BurnedTower1F.asm).
                  const bt1f = ctx.mapManager?.getCurrentMap?.();
                  if (bt1f?.id === 'burned_tower_1f' && bt1f.tileMap) {
                    bt1f.tileMap[9 * bt1f.width + 10] = 'in_tower_5e_5e_01_01';
                    ctx.overworldRenderer?.renderMap?.(bt1f, (id) => ctx.mapManager?.getMap?.(id));
                  }
                  // The floor gives way: the player drops onto the hole tile; the rival stays in place.
                  ScriptedWalk.snapToTile(ctx.player, 10, 9, 'DOWN');
                  void ScriptedWalk.showExclamation(ctx.player, ctx, 450);
                  ctx.overworldHUD.openDialogue(
                    [
                      `${rName}: Humph!`,
                      'What are you doing falling into a hole? Some genius you are!',
                      'Serves you right!',
                    ],
                    rSpeaker,
                    fallThroughFloor
                  );
                }
              );
            },
          });
        }
      );
    };

    if (silver) {
      ScriptedWalk.faceEachOther(silver, ctx.player);
      // Matches BurnedTower1F.asm: showemote EMOTE_SHOCK, BURNEDTOWER1F_RIVAL, 15
      void ScriptedWalk.showExclamation(silver, ctx, 450);
    }

    // Matches BurnedTower1F.asm:
    //   applymovement PLAYER, BurnedTowerMovement_PlayerWalksToRival   (step LEFT: 11,9 -> 10,9)
    //   applymovement BURNEDTOWER1F_RIVAL, BurnedTowerMovement_RivalWalksToPlayer (step RIGHT: 8,9 -> 9,9)
    if (silver && ctx.player.x === 11 && ctx.player.y === 9 && silver.x === 8 && silver.y === 9) {
      const speed = Math.max(1, ctx.gameClock?.playerSpeed || 1);
      // Use mapManager.isWalkable (not isWalkableInBounds) because (10, 9) holds the future hole warp
      // even while it is still plain floor during the rival approach.
      const isWalkable =
        typeof ctx.mapManager?.isWalkable === 'function'
          ? (x: number, y: number) => ctx.mapManager!.isWalkable!(x, y)
          : undefined;
      ctx.player.direction = 'LEFT';
      silver.direction = 'RIGHT';
      void ScriptedWalk.walkPath(ctx.player, ['LEFT'], {
        speed,
        isWalkable,
        schedule: ctx.schedule,
        onComplete: () => {
          void ScriptedWalk.walkPath(silver, ['RIGHT'], {
            speed,
            isWalkable,
            schedule: ctx.schedule,
            endDirection: 'RIGHT',
            onComplete: () => {
              startRivalDialogue();
            },
          });
        },
      });
      return;
    }

    startRivalDialogue();
  }

  /**
   * Rival Silver Confrontation Outside Olivine Gym
   * Matches pokecrystal maps/OlivineCity.asm:
   * - OlivineCityRivalSceneTop (player at 13, 12)
   * - OlivineCityRivalSceneBottom (player at 13, 13)
   */
  public static triggerOlivineRivalConfrontation(ctx: StoryCutsceneContext): void {
    if (ctx.storyFlags.has('EVENT_RIVAL_OLIVINE_CITY')) return;
    if (ctx.npcsByMap?.olivine_city?.some((n) => n.id === 'olivine_rival_cutscene')) return;

    ctx.setCutsceneLocked(true);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;
    ctx.player.direction = 'LEFT';

    const rivalPages = [
      "RIVAL: …You again?",
      "There's no need to panic. I don't bother with wimps like you.",
      "Speaking of weaklings, the city's GYM LEADER isn't here.",
      "Supposedly taking care of a sick POKéMON at the LIGHTHOUSE.",
      "Humph! Boo-hoo! Just let sick POKéMON go! A POKéMON that can't battle is worthless!",
      "Why don't you go train at the LIGHTHOUSE? Who knows. It may make you a bit less weak!",
    ];

    const cleanupOlivineRival = () => {
      if (ctx.npcsByMap?.olivine_city) {
        ctx.npcsByMap.olivine_city = ctx.npcsByMap.olivine_city.filter(
          (n) => n.id !== 'olivine_rival_cutscene'
        );
        (ctx.storyFlags as any).bumpVersion?.();
      }
    };

    const finishCutscene = (withCompletion: boolean) => {
      cleanupOlivineRival();
      if (withCompletion) {
        ctx.storyFlags.add('EVENT_RIVAL_OLIVINE_CITY');
      }
      ctx.setCutsceneLocked(false);
      ctx.audioManager.restoreOverworldBgm();
      if (withCompletion) {
        void ctx.saveCurrentGame();
        ctx.overworldHUD.showToast('⚔️ Rival Silver departed for the Lighthouse!');
      }
    };

    // Fallback for minimal headless contexts without map NPC storage
    if (!ctx.npcsByMap) {
      ctx.audioManager.playBattleBgm('trainer');
      ctx.overworldHUD.openDialogue(rivalPages, '🥊 RIVAL SILVER', () => {
        finishCutscene(true);
      });
      return;
    }

    const schedule: CutsceneScheduler = ctx.schedule ?? ((cb, ms) => setTimeout(cb, ms));
    const speed = Math.max(1, ctx.gameClock?.playerSpeed || 1);
    const isBottom = ctx.player.y === 13;

    const approachSteps: Direction[] = isBottom
      ? ['DOWN', 'DOWN', 'RIGHT', 'RIGHT']
      : ['DOWN', 'RIGHT', 'RIGHT'];
    const playerStepAsideDir: Direction = isBottom ? 'UP' : 'DOWN';
    const leaveSteps: Direction[] = isBottom
      ? ['RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'UP', 'UP', 'UP', 'UP', 'UP']
      : ['RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP'];

    const rivalNpc = makeNpc(
      'olivine_rival_cutscene',
      10,
      11,
      'DOWN',
      'silver',
      '🥊 RIVAL SILVER',
      []
    );
    if (!ctx.npcsByMap.olivine_city) ctx.npcsByMap.olivine_city = [];
    ctx.npcsByMap.olivine_city = ctx.npcsByMap.olivine_city.filter(
      (n) => n.id !== 'olivine_rival_cutscene'
    );
    ctx.npcsByMap.olivine_city.push(rivalNpc);
    (ctx.storyFlags as any).bumpVersion?.();

    void ScriptedWalk.showExclamation(ctx.player, ctx, 450);

    const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
    const isRivalStillPresent = () =>
      Boolean(ctx.npcsByMap?.olivine_city?.some((n) => n.id === 'olivine_rival_cutscene'));

    try {
      void ScriptedWalk.walkPath(rivalNpc, approachSteps, {
        speed,
        isWalkable,
        shouldContinue: isRivalStillPresent,
        schedule,
        onComplete: (completed) => {
          if (!completed) {
            finishCutscene(false);
            return;
          }
          try {
            ScriptedWalk.faceEachOther(rivalNpc, ctx.player);
            ctx.audioManager.playBattleBgm('trainer');
            ctx.overworldHUD.openDialogue(rivalPages, '🥊 RIVAL SILVER', () => {
              try {
                const asideY = ctx.player.y + (playerStepAsideDir === 'UP' ? -1 : 1);
                ScriptedWalk.snapToTile(ctx.player, ctx.player.x, asideY, 'RIGHT');
                void ScriptedWalk.walkPath(rivalNpc, leaveSteps, {
                  speed,
                  isWalkable,
                  shouldContinue: isRivalStillPresent,
                  schedule,
                  onComplete: (leftCompleted) => {
                    finishCutscene(leftCompleted);
                  },
                });
              } catch {
                finishCutscene(true);
              }
            });
          } catch {
            finishCutscene(false);
          }
        },
      });
    } catch {
      finishCutscene(false);
    }
  }

  /** Mt. Moon rival battle, started by the warp into `mount_moon`. */
  public static triggerMountMoonRival(ctx: StoryCutsceneContext): void {
    void triggerMountMoonRival(ctx);
  }

  /** Burned Tower 1F Eusine intro (`BurnedTower1FMeetEusineScript`), started on entering `burned_tower_1f`. */
  public static triggerBurnedTowerEusineIntro(ctx: StoryCutsceneContext): void {
    void triggerBurnedTowerEusineIntro(ctx);
  }

  /** Indigo Plateau PokéCenter 1F Mon/Wed rival battle (`PlateauRivalBattle1` / `PlateauRivalBattle2`). */
  public static triggerIndigoPlateauRival(ctx: StoryCutsceneContext, coordX: number, now?: Date): void {
    void triggerIndigoPlateauRival(ctx, coordX, now);
  }

  /**
   * Legendary Beasts Awakening Cutscene (Burned Tower B1F)
   */
  public static triggerBeastsAwakeningCutscene(ctx: StoryCutsceneContext): void {
    SuicuneAndBeastsCutscenes.triggerBeastsAwakeningCutscene(ctx);
  }

  /**
   * Cianwood City Suicune Beach Sighting & Mysticalman Eusine Battle
   */
  public static triggerCianwoodSuicuneAndEusine(ctx: StoryCutsceneContext): void {
    SuicuneAndBeastsCutscenes.triggerCianwoodSuicuneAndEusine(ctx);
  }

  public static triggerRoute42Suicune(ctx: StoryCutsceneContext): void {
    SuicuneAndBeastsCutscenes.triggerRoute42Suicune(ctx);
  }

  public static triggerRoute36Suicune(ctx: StoryCutsceneContext): void {
    SuicuneAndBeastsCutscenes.triggerRoute36Suicune(ctx);
  }

  public static triggerVermilionPortSuicune(ctx: StoryCutsceneContext): void {
    SuicuneAndBeastsCutscenes.triggerVermilionPortSuicune(ctx);
  }

  /**
   * Authentic Gen 2 Cherrygrove City Guide Gent Scripted Walking Tour
   */
  public static async runGuideGentWalkingTour(guide: GridEntity, ctx: StoryCutsceneContext): Promise<void> {
    return OverworldTrainerSightAndTourController.runGuideGentWalkingTour(guide, ctx);
  }
}

