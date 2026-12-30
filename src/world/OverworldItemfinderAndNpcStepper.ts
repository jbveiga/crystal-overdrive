/**
 * @fileoverview OverworldItemfinderAndNpcStepper — Itemfinder radar sweeps, step-triggered Rocket/Mahogany events, and NPC wandering step helpers.
 * @module world/OverworldItemfinderAndNpcStepper
 * @role Overworld Step & NPC Wander Helper
 * @exports OverworldItemfinderAndNpcStepper
 * @layer world
 * @sections L1-20: Micro-Header & Imports | L21-155: Itemfinder & Walkability | L156-345: Step Events & NPC Wandering
 */

import type { GridEntity } from './GridPhysics';
import type { Direction, MapData } from '../types/game';
import { GridPhysics } from './GridPhysics';
import { ScriptedWalk } from './ScriptedWalk';
import { MapManager } from './MapManager';
import { BattleAudio } from '../audio/BattleAudio';
import { PokemonFactory } from '../battle/PokemonFactory';
import { buildRivalTeam, resolvePlayerStarter } from '../battle/RivalTeams';
import { ItemfinderRadar } from './ItemfinderRadar';
import type { OverworldTickerContext } from '../types/gameContext';

import { isEcruteakGymSafeTile } from './ecruteakGymMaze';
import { handleMahoganyExecutiveAriana } from './interactions/MahoganyRocketHideoutInteractions';

export type TeamRocketBaseB1FTrapSpecies = 'voltorb' | 'geodude' | 'koffing';

export interface TeamRocketBaseB1FTrap {
  readonly x: number;
  readonly y: number;
  readonly flag: string;
  readonly speciesId: TeamRocketBaseB1FTrapSpecies;
  readonly level: number;
  readonly moves: readonly string[];
}

const TRAP_MOVES: Record<TeamRocketBaseB1FTrapSpecies, readonly string[]> = {
  voltorb: ['tackle', 'screech', 'sonicboom', 'selfdestruct'],
  geodude: ['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct'],
  koffing: ['tackle', 'smog', 'selfdestruct', 'sludge'],
};

/**
 * Canonical floor traps from scripts/pokecrystal_raw/maps__TeamRocketBaseB1F.asm
 * (ExplodingTrap1..ExplodingTrap22 on SCENE_TEAMROCKETBASEB1F_TRAPS).
 */
export const TEAM_ROCKET_BASE_B1F_TRAPS: readonly TeamRocketBaseB1FTrap[] = [
  { x: 2, y: 7, flag: 'EVENT_EXPLODING_TRAP_1', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 3, y: 7, flag: 'EVENT_EXPLODING_TRAP_2', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 4, y: 7, flag: 'EVENT_EXPLODING_TRAP_3', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 1, y: 8, flag: 'EVENT_EXPLODING_TRAP_4', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 3, y: 8, flag: 'EVENT_EXPLODING_TRAP_5', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 5, y: 8, flag: 'EVENT_EXPLODING_TRAP_6', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 3, y: 9, flag: 'EVENT_EXPLODING_TRAP_7', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 4, y: 9, flag: 'EVENT_EXPLODING_TRAP_8', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 1, y: 10, flag: 'EVENT_EXPLODING_TRAP_9', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 2, y: 10, flag: 'EVENT_EXPLODING_TRAP_10', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 3, y: 10, flag: 'EVENT_EXPLODING_TRAP_11', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 5, y: 10, flag: 'EVENT_EXPLODING_TRAP_12', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 2, y: 11, flag: 'EVENT_EXPLODING_TRAP_13', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 4, y: 11, flag: 'EVENT_EXPLODING_TRAP_14', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 1, y: 12, flag: 'EVENT_EXPLODING_TRAP_15', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 2, y: 12, flag: 'EVENT_EXPLODING_TRAP_16', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 4, y: 12, flag: 'EVENT_EXPLODING_TRAP_17', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 5, y: 12, flag: 'EVENT_EXPLODING_TRAP_18', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 1, y: 13, flag: 'EVENT_EXPLODING_TRAP_19', speciesId: 'geodude', level: 21, moves: TRAP_MOVES.geodude },
  { x: 3, y: 13, flag: 'EVENT_EXPLODING_TRAP_20', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
  { x: 4, y: 13, flag: 'EVENT_EXPLODING_TRAP_21', speciesId: 'koffing', level: 21, moves: TRAP_MOVES.koffing },
  { x: 5, y: 13, flag: 'EVENT_EXPLODING_TRAP_22', speciesId: 'voltorb', level: 23, moves: TRAP_MOVES.voltorb },
];

const TEAM_ROCKET_BASE_B1F_TRAP_MAP = new Map<string, TeamRocketBaseB1FTrap>(
  TEAM_ROCKET_BASE_B1F_TRAPS.map((trap) => [`${trap.x},${trap.y}`, trap])
);

export function getTeamRocketBaseB1FTrap(x: number, y: number): TeamRocketBaseB1FTrap | undefined {
  return TEAM_ROCKET_BASE_B1F_TRAP_MAP.get(`${x},${y}`);
}

export class OverworldItemfinderAndNpcStepper {
  private static directions: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
  private static horizontalDirs: Direction[] = ['LEFT', 'RIGHT'];
  private static verticalDirs: Direction[] = ['UP', 'DOWN'];

  public static isTileWalkableForPlayer(
    x: number, y: number, mapManager: MapManager, overworldItemManager: any, storyFlags: Set<string>
  ): boolean {
    if (!mapManager.isWalkable(x, y)) return false;
    const activeMap = mapManager.getCurrentMap();
    if (activeMap && overworldItemManager.isSolidObstacle(activeMap.id, x, y, storyFlags)) {
      return false;
    }
    return true;
  }

  public static isTileWalkableForActiveMapNpc(
    x: number, y: number, mapManager: MapManager, overworldItemManager: any, storyFlags: Set<string>,
    npcEntity?: GridEntity
  ): boolean {
    if (!mapManager.isWalkableInBounds(x, y)) return false;
    const activeMap = mapManager.getCurrentMap();
    if (activeMap && overworldItemManager.isSolidObstacle(activeMap.id, x, y, storyFlags)) {
      return false;
    }
    // Never allow wandering NPCs to step onto warp/door/staircase/hole tiles
    if (mapManager.checkWarp({ x, y })) {
      return false;
    }
    // Never allow wandering NPCs in Ecruteak Gym to step off the safe path
    if (activeMap?.id === 'ecruteak_gym' && y >= 4 && y <= 15 && !isEcruteakGymSafeTile(x, y)) {
      return false;
    }
    // Enforce Gen 2 origin bounding box (wanderRadius around originX/originY)
    if (npcEntity) {
      const ox = npcEntity.originX ?? npcEntity.x;
      const oy = npcEntity.originY ?? npcEntity.y;
      const radius = npcEntity.wanderRadius ?? 1;
      if (Math.abs(x - ox) > radius || Math.abs(y - oy) > radius) {
        return false;
      }
      // Prevent NPCs from stepping into a 1-tile-wide choke point where opposite sides are solid walls
      const leftWalk = mapManager.isWalkableInBounds(x - 1, y);
      const rightWalk = mapManager.isWalkableInBounds(x + 1, y);
      const upWalk = mapManager.isWalkableInBounds(x, y - 1);
      const downWalk = mapManager.isWalkableInBounds(x, y + 1);
      const walkableNeighbors = (leftWalk ? 1 : 0) + (rightWalk ? 1 : 0) + (upWalk ? 1 : 0) + (downWalk ? 1 : 0);
      if (walkableNeighbors <= 2 && ((!leftWalk && !rightWalk) || (!upWalk && !downWalk))) {
        return false;
      }
    }
    return true;
  }

  public static pickNpcWanderDirection(npcEntity: GridEntity): Direction | null {
    const moveType = npcEntity.movementType ?? (npcEntity.wanders ? 'WANDER' : 'STILL');
    if (moveType === 'STILL') return null;
    if (moveType === 'WALK_LEFT_RIGHT') {
      return this.horizontalDirs[Math.floor(Math.random() * 2)];
    }
    if (moveType === 'WALK_UP_DOWN') {
      return this.verticalDirs[Math.floor(Math.random() * 2)];
    }
    return this.directions[Math.floor(Math.random() * 4)];
  }

  public static refreshItemfinderRadar(
    playSonar: boolean,
    ctx: { itemfinderHUD: any; mapManager: MapManager; overworldItemManager: any; storyFlags: Set<string>; player: GridEntity }
  ): void {
    const { itemfinderHUD, mapManager, overworldItemManager, storyFlags, player } = ctx;
    if (!itemfinderHUD.isActive()) return;
    const currentMap = mapManager.getCurrentMap();
    if (!currentMap) return;
    const hiddenItems = overworldItemManager.getHiddenItemsForMap(currentMap.id, storyFlags);
    const ping = ItemfinderRadar.scan(player.x, player.y, player.direction, hiddenItems, storyFlags);
    itemfinderHUD.update(ping);
    if (playSonar && ping.hasItemInRange) {
      BattleAudio.playItemfinderSonar(ping.distance, ping.isFacingDirectly);
    }
  }

  public static toggleLiveItemfinderRadar(ctx: {
    getGameState: () => string; isCutsceneLocked: () => boolean; overworldHUD: any;
    itemfinderHUD: any; mapManager: MapManager; overworldItemManager: any; storyFlags: Set<string>; player: GridEntity;
    inventory?: { keyItems?: string[] };
  }): boolean {
    const { getGameState, isCutsceneLocked, overworldHUD, itemfinderHUD, inventory, storyFlags } = ctx;

    if (getGameState() !== 'OVERWORLD' || isCutsceneLocked() || overworldHUD.isDialogueOpen()) {
      return itemfinderHUD.isActive();
    }
    if (!ItemfinderRadar.hasItemfinder(inventory, storyFlags)) {
      BattleAudio.playMenuSound('CANCEL');
      return false;
    }
    const active = itemfinderHUD.toggle();
    overworldHUD.updateRadarDisplay(active);
    if (active) {
      this.refreshItemfinderRadar(true, ctx);
      const ping = itemfinderHUD.getLastPing();
      if (!ping?.hasItemInRange) {
        BattleAudio.playItemfinderSonar(null, false);
      }
    } else {
      BattleAudio.playMenuSound('CANCEL');
    }
    return active;
  }

  public static triggerItemfinderScan(ctx: {
    getGameState: () => string;
    isCutsceneLocked: () => boolean;
    overworldHUD: any;
    itemfinderHUD: any;
    mapManager: MapManager;
    overworldItemManager: any;
    storyFlags: Set<string>;
    player: GridEntity;
    inventory?: { keyItems?: string[] };
  }): void {
    const {
      getGameState,
      isCutsceneLocked,
      overworldHUD,
      itemfinderHUD,
      mapManager,
      overworldItemManager,
      storyFlags,
      player,
      inventory,
    } = ctx;

    if (getGameState() !== 'OVERWORLD' || isCutsceneLocked() || overworldHUD.isDialogueOpen()) return;
    if (!ItemfinderRadar.hasItemfinder(inventory, storyFlags)) return;
    const currentMap = mapManager.getCurrentMap();
    if (!currentMap) return;
    itemfinderHUD.show();
    overworldHUD.updateRadarDisplay(true);
    const hiddenItems = overworldItemManager.getHiddenItemsForMap(currentMap.id, storyFlags);
    const ping = ItemfinderRadar.scan(player.x, player.y, player.direction, hiddenItems, storyFlags);
    itemfinderHUD.update(ping);
    BattleAudio.playItemfinderSonar(ping.distance, ping.isFacingDirectly);
    const result = overworldItemManager.scanItemfinder(currentMap.id, player.x, player.y, 8);
    if (result && result.direction) {
      overworldHUD.openDialogue(
        [`Yes! ITEMFINDER indicates there's an item nearby! It's ${result.direction}!`],
        '📡 ITEMFINDER'
      );
    } else {
      overworldHUD.openDialogue(["... ... Nope! There's no response."], '📡 ITEMFINDER');
    }
  }

  public static stepNeighborNpcs(
    neighborMapId: string | undefined,
    triggerNewWanderStep: boolean,
    dtWorld: number,
    mapManager: MapManager,
    getActiveMapNpcs: (id: string) => GridEntity[]
  ): void {
    if (!neighborMapId) return;
    const neighborMap = mapManager.getMap(neighborMapId);
    const neighborNpcs = neighborMap ? getActiveMapNpcs(neighborMap.id) : undefined;
    if (!neighborMap || !neighborNpcs) return;

    mapManager.setNeighborScratchMap(neighborMap);
    for (let i = 0; i < neighborNpcs.length; i++) {
      const npcEntity = neighborNpcs[i];
      const moveType = npcEntity.movementType ?? (npcEntity.wanders ? 'WANDER' : 'STILL');
      if (moveType === 'STILL' && !npcEntity.isMoving) continue;

      if (moveType === 'SPINRANDOM') {
        if (triggerNewWanderStep && !npcEntity.isMoving && Math.random() < 0.55) {
          npcEntity.direction = this.directions[Math.floor(Math.random() * 4)];
        }
        continue;
      }

      const desiredDir =
        triggerNewWanderStep && !npcEntity.isMoving && Math.random() < 0.55
          ? this.pickNpcWanderDirection(npcEntity)
          : null;

      GridPhysics.updateEntity(
        npcEntity, dtWorld, desiredDir,
        (x, y) => {
          if (!mapManager.isWalkableInNeighborBounds(x, y)) return false;
          const ox = npcEntity.originX ?? npcEntity.x;
          const oy = npcEntity.originY ?? npcEntity.y;
          const radius = npcEntity.wanderRadius ?? 1;
          return Math.abs(x - ox) <= radius && Math.abs(y - oy) <= radius;
        },
        mapManager.getTileType, undefined, neighborNpcs
      );
    }
    mapManager.setNeighborScratchMap(null);
  }

  public static handleRocketAndMahoganyStepEvents(
    coord: { x: number; y: number },
    currentMap: MapData | null,
    ctx: OverworldTickerContext
  ): boolean {
    const {
      player,
      storyFlags,
      overworldHUD,
      saveCurrentGame,
      defeatedTrainers,
      getActiveMapNpcs,
      triggerSlowpokeWellGruntIntercept,
    } = ctx;
          // Goldenrod Gym Whitney Cry Step Trigger
          if (
            currentMap?.id === 'goldenrod_gym' &&
            coord.x === 8 &&
            coord.y === 5 &&
            storyFlags.has('whitney_defeated') &&
            !storyFlags.has('whitney_calmed')
          ) {
            storyFlags.add('whitney_calmed');
            overworldHUD.openDialogue(
              [
                'LASS BRIDGET: Oh, no. You made WHITNEY cry.',
                "It's OK. She'll stop soon. She always cries when she loses.",
                'Go on back and talk to her now. She should be calmed down.',
              ],
              '👧 LASS BRIDGET',
              () => void saveCurrentGame()
            );
            return true;
          }

          // Underground Switch Room Rival Silver 4th Ambush
          if (
            currentMap?.id === 'goldenrod_underground_switch_room_entrances' &&
            coord.x === 19 &&
            (coord.y === 4 || coord.y === 5) &&
            !storyFlags.has('EVENT_RIVAL_GOLDENROD_UNDERGROUND')
          ) {
            BattleAudio.playOverworldSound('KEY_ITEM');
            const rName = String(ctx.rivalName || 'SILVER').toUpperCase();
            const startUndergroundBattle = () => {
              const team = buildRivalTeam('goldenrod_underground', resolvePlayerStarter(storyFlags, ctx.playerParty ?? []));
              void ctx.triggerBattle?.(team[0], {
                isTrainer: true,
                trainerName: `Rival ${rName}`,
                trainerTeam: team,
                onVictory: () => {
                  storyFlags.add('EVENT_RIVAL_GOLDENROD_UNDERGROUND');
                  defeatedTrainers?.add('rival_underground_4');
                  overworldHUD.openDialogue(
                    [`${rName}: …Humph! You got lucky again. But don't think you're better than me!`, "I'll wipe out TEAM ROCKET myself! Just stay out of my way!"],
                    '🔴 RIVAL SILVER',
                    () => void saveCurrentGame()
                  );
                },
              });
            };
            overworldHUD.openDialogue(
              [
                `${rName}: Hold it right there!`,
                "You again?! You're trying to bust TEAM ROCKET all by yourself?",
                "Don't make me laugh! You're nowhere near tough enough. I'll prove it to you right now!",
              ],
              '🔴 RIVAL SILVER',
              startUndergroundBattle
            );
            return true;
          }

          // Radio Tower 3F Card Key Shutter
          if (
            currentMap?.id === 'radio_tower_3f' &&
            coord.x === 0 &&
            coord.y === 7 &&
            !storyFlags.has('EVENT_USED_CARD_KEY')
          ) {
            const hasCardKey =
              storyFlags.has('card_key_obtained') ||
              storyFlags.has('has_card_key') ||
              Boolean(ctx.inventory?.keyItems?.some((k: string) => k.toLowerCase().includes('card')));
            if (hasCardKey) {
              storyFlags.add('EVENT_USED_CARD_KEY');
              currentMap.collisionGrid[7 * currentMap.width + 0] = 0;
              BattleAudio.playOverworldSound('KEY_ITEM');
              overworldHUD.openDialogue(
                ['Inserted the CARD KEY!', 'The 3F security shutter opened!', 'Two TEAM ROCKET EXECUTIVES, ARIANA and ARCHER, step out of the shadows!'],
                '💳 CARD KEY SHUTTER',
                () => void saveCurrentGame()
              );
            } else {
              overworldHUD.openDialogue(
                ['A heavy security shutter blocks the way. A CARD KEY is required to open it.'],
                '💳 CARD KEY SHUTTER'
              );
            }
            return true;
          }

          // Mahogany Town Route 44 East Blocker
          if (
            currentMap?.id === 'mahogany_town' &&
            coord.x === 19 &&
            (coord.y === 8 || coord.y === 9) &&
            !storyFlags.has('rocket_base_generator_cleared') &&
            !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
          ) {
            player.x = 18;
            player.targetX = 18;
            player.renderX = 18;
            player.direction = 'LEFT';
            player.isMoving = false;
            overworldHUD.openDialogue(
              [
                'Hiya, kid! I see you are new in MAHOGANY TOWN.',
                'Since you are new, you should try a yummy RAGECANDYBAR!',
                'Right now, it can be yours for just ¥300! Want one?',
              ],
              '🍬 RAGECANDYBAR SALESMAN',
              () => void saveCurrentGame()
            );
            return true;
          }

          // Route 43 Gate Rocket Extortion
          if (
            currentMap?.id === 'route_43_gate' &&
            coord.y === 4 &&
            !storyFlags.has('rocket_base_generator_cleared') &&
            !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
          ) {
            // The toll is paid once; a player who cannot pay is turned back (the western grass trail is the free detour)
            if (storyFlags.has('route_43_toll_paid')) return false;
            const wallet = ctx.inventory as { money?: number } | undefined;
            const currentMoney = wallet?.money ?? 0;
            if (currentMoney >= 1000 && wallet) {
              wallet.money = currentMoney - 1000;
              storyFlags.add('route_43_toll_paid');
              overworldHUD.openDialogue(
                [
                  'TEAM ROCKET: Hold it right there! This is a toll gate!',
                  'Pay the toll fee of ¥1000!',
                  'Hehehe, thank you for your generous contribution to TEAM ROCKET!',
                ],
                '⚡ TEAM ROCKET',
                () => void saveCurrentGame()
              );
              return true;
            }
            const back = { UP: [0, 1], DOWN: [0, -1], LEFT: [1, 0], RIGHT: [-1, 0] }[player.direction as 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'] ?? [0, 0];
            player.x = coord.x + back[0];
            player.y = coord.y + back[1];
            player.targetX = player.x;
            player.targetY = player.y;
            player.renderX = player.x;
            player.renderY = player.y;
            player.isMoving = false;
            player.progress = 0;
            overworldHUD.openDialogue(
              [
                'TEAM ROCKET: Hold it right there! This is a toll gate!',
                'Pay the toll fee of ¥1000... What, you are short on cash? Then scram!',
                'Go around through the grass maze to the west if you cannot pay!',
              ],
              '⚡ TEAM ROCKET'
            );
            return true;
          }

          // Team Rocket Hideout B2F Executive Ariana ambush (maps__TeamRocketBaseB2F.asm:46-119, 918-919)
          if (
            currentMap?.id === 'team_rocket_base_b2f' &&
            (coord.x === 14 || coord.x === 15) &&
            coord.y === 11 &&
            storyFlags.has('EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER') &&
            !storyFlags.has('EVENT_BEAT_ROCKET_EXECUTIVEF_2') &&
            !storyFlags.has('rocket_base_generator_cleared') &&
            !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
          ) {
            if (typeof ctx.triggerBattle !== 'function') return false;
            player.isMoving = false;
            player.progress = 0;
            const arianaNpc = (ctx.npcsByMap?.team_rocket_base_b2f ?? []).find(
              (n) => n.id === 'team_rocket_base_b2f_ariana'
            ) ?? ({ id: 'team_rocket_base_b2f_ariana', x: 20, y: 16 } as GridEntity);
            const handled = handleMahoganyExecutiveAriana(arianaNpc, currentMap, {
              ...ctx,
              storyFlags,
              openDialogue: overworldHUD.openDialogue.bind(overworldHUD),
              showToast: overworldHUD.showToast.bind(overworldHUD),
              saveCurrentGame: () => void saveCurrentGame(),
            } as any);
            return handled !== false;
          }

          // Team Rocket Hideout B1F Exploding Floor Traps (ExplodingTrap1..ExplodingTrap22)
          if (currentMap?.id === 'team_rocket_base_b1f') {
            const trap = getTeamRocketBaseB1FTrap(coord.x, coord.y);
            if (trap && !storyFlags.has(trap.flag)) {
              player.isMoving = false;
              player.progress = 0;
              ctx.setCutsceneLocked?.(true);
              storyFlags.add(trap.flag);
              BattleAudio.playCry(trap.speciesId);
              const wildTrapMon = PokemonFactory.create(trap.speciesId, trap.level, [...trap.moves]);
              ctx.setCutsceneLocked?.(false);
              ctx.triggerBattle?.(wildTrapMon, {
                isRoamer: false,
                battleType: 'TRAP',
                onBattleEnd: () => {
                  void saveCurrentGame();
                },
              });
              return true;
            }
          }

          // Team Rocket Hideout B1F Persian Surveillance Cameras
          if (
            currentMap?.id === 'team_rocket_base_b1f' &&
            !storyFlags.has('EVENT_SECURITY_CAMERA_DISABLED') &&
            !storyFlags.has('rocket_base_generator_cleared') &&
            !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
          ) {
            let cameraFlag: string | null = null;
            if (coord.x === 24 && (coord.y === 2 || coord.y === 3)) {
              cameraFlag = 'EVENT_SECURITY_CAMERA_1';
            } else if (coord.x === 6 && (coord.y === 2 || coord.y === 3)) {
              cameraFlag = 'EVENT_SECURITY_CAMERA_2';
            } else if (coord.x === 24 && (coord.y === 6 || coord.y === 7)) {
              cameraFlag = 'EVENT_SECURITY_CAMERA_3';
            } else if (coord.x === 22 && coord.y === 16) {
              cameraFlag = 'EVENT_SECURITY_CAMERA_4';
            } else if (coord.x === 8 && coord.y === 16) {
              cameraFlag = 'EVENT_SECURITY_CAMERA_5';
            }

            if (cameraFlag && !storyFlags.has(cameraFlag)) {
              const activeCameraFlag = cameraFlag;
              ctx.audioManager?.playSfx?.('sfx_alarm');
              player.isMoving = false;
              player.progress = 0;
              player.direction = 'LEFT';

              const startX = Math.max(1, coord.x - 4);
              const stopX = Math.max(1, coord.x - 1);
              const gruntY = coord.y;
              const cameraGrunt: GridEntity = {
                id: 'team_rocket_base_b1f_camera_grunt',
                x: startX,
                y: gruntY,
                gridX: startX,
                gridY: gruntY,
                targetX: startX,
                targetY: gruntY,
                renderX: startX,
                renderY: gruntY,
                direction: 'RIGHT',
                isMoving: false,
                progress: 0,
                spriteType: 'rocket_grunt_m',
                speaker: '⚡ ROCKET GRUNT',
                pages: ['ROCKET GRUNT: Hey! Intruder detected!'],
              };

              const npcsByMap = ctx.npcsByMap;
              if (npcsByMap) {
                if (!npcsByMap.team_rocket_base_b1f) npcsByMap.team_rocket_base_b1f = [];
                npcsByMap.team_rocket_base_b1f = npcsByMap.team_rocket_base_b1f.filter(
                  (n) => n.id !== 'team_rocket_base_b1f_camera_grunt'
                );
                npcsByMap.team_rocket_base_b1f.push(cameraGrunt);
                (storyFlags as any).bumpVersion?.();
              }

              const cleanupCameraGrunt = () => {
                if (npcsByMap?.team_rocket_base_b1f) {
                  npcsByMap.team_rocket_base_b1f = npcsByMap.team_rocket_base_b1f.filter(
                    (n) => n.id !== 'team_rocket_base_b1f_camera_grunt'
                  );
                  (storyFlags as any).bumpVersion?.();
                }
              };

              const openAlarmDialogueAndBattle = () => {
                overworldHUD.openDialogue(
                  [
                    'A secret surveillance camera is embedded in the PERSIAN statue!',
                    'The alarm blares loudly!',
                    'ROCKET GRUNT: Hey! Intruder detected! You are not getting past me!',
                  ],
                  '🚨 SECURITY CAMERA',
                  () => {
                    ctx.setCutsceneLocked?.(false);
                    storyFlags.add(activeCameraFlag);
                    const gruntTeam = [
                      PokemonFactory.create('drowzee', 20, ['pound', 'hypnosis']),
                      PokemonFactory.create('zubat', 20, ['leechlife', 'bite']),
                    ];
                    ctx.triggerBattle?.(gruntTeam[0], {
                      isTrainer: true,
                      trainerName: 'Rocket Grunt',
                      trainerTeam: gruntTeam,
                      onBattleEnd: () => {
                        cleanupCameraGrunt();
                        void saveCurrentGame();
                      },
                    });
                  }
                );
              };

              if (typeof ctx.setCutsceneLocked === 'function' && typeof requestAnimationFrame === 'function') {
                ctx.setCutsceneLocked(true);
                void (async () => {
                  try {
                    await ScriptedWalk.showExclamation(player, ctx, 360);
                    const approachSteps = ScriptedWalk.buildManhattanSteps(cameraGrunt.x, cameraGrunt.y, stopX, gruntY);
                    await ScriptedWalk.walkPath(cameraGrunt, approachSteps, {
                      speed: ctx.gameClock?.playerSpeed || 1,
                      isWalkable: ScriptedWalk.createWalkabilityCheck(ctx.mapManager),
                    });
                    ScriptedWalk.faceEachOther(cameraGrunt, player);
                    openAlarmDialogueAndBattle();
                  } catch {
                    ctx.setCutsceneLocked?.(false);
                  }
                })();
              } else {
                ScriptedWalk.snapToTile(cameraGrunt, stopX, gruntY, 'RIGHT');
                ScriptedWalk.faceEachOther(cameraGrunt, player);
                openAlarmDialogueAndBattle();
              }
              return true;
            }
          }

          // Team Rocket Hideout B3F Rival Silver Ambush
          if (
            currentMap?.id === 'team_rocket_base_b3f' &&
            coord.y === 2 &&
            (coord.x === 8 || coord.x === 9 || coord.x === 10) &&
            !storyFlags.has('EVENT_RIVAL_TEAM_ROCKET_BASE')
          ) {
            storyFlags.add('EVENT_RIVAL_TEAM_ROCKET_BASE');
            overworldHUD.openDialogue(
              [
                'SILVER: ...Tell me something.',
                'Is it true that TEAM ROCKET has returned? What a pathetic bunch of weaklings.',
                'Some guy in a black cape with a dragon lectured me earlier about love and trust with Pokémon.',
                'Hmph! Love? Trust? As if that ever won a battle! Absolute power is all that matters!',
                'Out of my way!',
              ],
              '🔴 RIVAL SILVER',
              () => void saveCurrentGame()
            );
            return true;
          }
    return false;
  }
}
