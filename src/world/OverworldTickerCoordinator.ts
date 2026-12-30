/**
 * @fileoverview Main overworld frame ticker coordinator managing player physics, wild encounters, and trainer sight.
 * @module world/OverworldTickerCoordinator
 * @role Overworld Frame Loop Coordinator
 * @exports OverworldTickerCoordinator
 * @layer world
 * @sections L1-7: Micro-Header & Types | L8-281: Core Implementation | L282-562: Public Interface & Exports
 */

import type { GridEntity } from './GridPhysics';
import type { Direction } from '../types/game';
import { GridPhysics } from './GridPhysics';
import { MapManager } from './MapManager';
import { BattleAudio } from '../audio/BattleAudio';
import { PokemonFactory } from '../battle/PokemonFactory';
import { applyWildHeldItem } from '../battle/wildHeldItems';
import { partyHasCleanseTag } from '../battle/state/HeldItemEffects';
import { ItemfinderRadar } from '../world/ItemfinderRadar';
import { isEcruteakGymSafeTile, ECRUTEAK_GYM_RESPAWN } from './ecruteakGymMaze';
import { handleVictoryRoadGateStep } from './interactions/VictoryRoadGateInteractions';
import { handleVictoryRoadStep } from './interactions/VictoryRoadInteractions';
import { handleClefairyDanceStep } from './MountMoonCutscenes';
import { handleRoute25MistyDateStep } from './Route25MistyDate';
import { handleEliteFourStep } from './interactions/EliteFourAndChampionInteractions';
import { handleRoute29TutorialStep } from './interactions/Route29TutorialInteractions';
import { handleElmsAidePotionStep } from './interactions/ElmsLabAideInteractions';
import { handlePortWalkUpToShipStep } from './interactions/PortBoardingInteractions';
import { canTriggerIndigoPlateauRival } from './IndigoPlateauRivalCutscene';
import { handleTrainerHouseStep } from './interactions/TrainerHouseInteractions';
import type { OverworldTickerContext } from '../types/gameContext';
import { OverworldItemfinderAndNpcStepper } from './OverworldItemfinderAndNpcStepper';
import { advanceGoldenrodDeptStoreB1FLayout } from './goldenrodDeptStoreB1F';
import { applyStepFriendship } from '../core/friendship';
import { applyPoisonStep, getPoisonFaintText, getPoisonWhiteoutPages } from '../core/overworldPoison';
import { getCaveLighting } from './caveLighting';
import { getRadioEncounterMultiplier } from './radio/radioEffects';
import { isBurnedTower1FWarpActive } from './burnedTower';
import { hasMovingBoulder, isStrengthBoulder, resolveBoulderPushStep, stepMovingBoulders } from './strengthBoulders';

export class OverworldTickerCoordinator {
  private static lastBumpSoundTime = 0;
  private static npcMoveTimer = 0;
  private static directions: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
  private static npcObstaclesScratch: GridEntity[] = [];
  private static emptyNpcs: GridEntity[] = [];

  public static handlePlayerBump(): void {
    const now = performance.now();
    if (now - this.lastBumpSoundTime > 260) {
      this.lastBumpSoundTime = now;
      BattleAudio.playOverworldSound('BUMP');
    }
  }

  public static isTileWalkableForPlayer(
    x: number, y: number, mapManager: MapManager, overworldItemManager: any, storyFlags: Set<string>
  ): boolean {
    return OverworldItemfinderAndNpcStepper.isTileWalkableForPlayer(x, y, mapManager, overworldItemManager, storyFlags);
  }

  public static isTileWalkableForActiveMapNpc(
    x: number, y: number, mapManager: MapManager, overworldItemManager: any, storyFlags: Set<string>,
    npcEntity?: GridEntity
  ): boolean {
    return OverworldItemfinderAndNpcStepper.isTileWalkableForActiveMapNpc(x, y, mapManager, overworldItemManager, storyFlags, npcEntity);
  }

  public static refreshItemfinderRadar(
    playSonar: boolean,
    ctx: { itemfinderHUD: any; mapManager: MapManager; overworldItemManager: any; storyFlags: Set<string>; player: GridEntity }
  ): void {
    OverworldItemfinderAndNpcStepper.refreshItemfinderRadar(playSonar, ctx);
  }

  public static toggleLiveItemfinderRadar(ctx: {
    getGameState: () => string; isCutsceneLocked: () => boolean; overworldHUD: any;
    itemfinderHUD: any; mapManager: MapManager; overworldItemManager: any; storyFlags: Set<string>; player: GridEntity;
    inventory?: { keyItems?: string[] };
  }): boolean {
    return OverworldItemfinderAndNpcStepper.toggleLiveItemfinderRadar(ctx);
  }

  public static triggerItemfinderScan(ctx: {
    getGameState: () => string; isCutsceneLocked: () => boolean; overworldHUD: any;
    itemfinderHUD: any; mapManager: MapManager; overworldItemManager: any; storyFlags: Set<string>; player: GridEntity;
    inventory?: { keyItems?: string[] };
  }): void {
    OverworldItemfinderAndNpcStepper.triggerItemfinderScan(ctx);
  }

  public static stepNeighborNpcs(
    neighborMapId: string | undefined, triggerNewWanderStep: boolean, dtWorld: number,
    mapManager: MapManager, getActiveMapNpcs: (id: string) => GridEntity[]
  ): void {
    OverworldItemfinderAndNpcStepper.stepNeighborNpcs(neighborMapId, triggerNewWanderStep, dtWorld, mapManager, getActiveMapNpcs);
  }

  public static updateOverworldTick(
    rawDeltaSec: number,
    ctx: OverworldTickerContext & {
      dayCareManager: any; playerParty: any[]; seenSpecies: Set<string>;
      defeatedTrainers: Set<string>; overworldRenderer: any;
    }
  ): void {
    const {
      getGameState, isCutsceneLocked, player, mapManager, gameClock, overworldRenderer, overworldHUD,
      getActiveMapNpcs, populateWorldNpcs, handleMapTransition, executeWarpTransition, runTrainerSightSequence,
      triggerSlowpokeWellGruntIntercept, triggerBeastsAwakeningCutscene, triggerBurnedTowerRivalBattle,
      triggerCherrygroveRivalAmbush, triggerAzaleaRivalAmbush, triggerOlivineRivalConfrontation, triggerIndigoPlateauRival,
      triggerCianwoodSuicuneAndEusine, triggerRoute42Suicune, triggerRoute36Suicune, triggerVermilionPortSuicune, saveCurrentGame, triggerWildEncounter,
      addPlayTimeDelta, overworldItemManager, storyFlags, itemfinderHUD, dayCareManager, playerParty,
      seenSpecies, defeatedTrainers, roamingManager, inventory, bugContestManager,
    } = ctx as any;

    const { dtWorld, dtPlayer } = gameClock.tick(rawDeltaSec);
    if (getGameState() !== 'TITLE') {
      addPlayTimeDelta(dtWorld);
    }
    const currentMap = mapManager.getCurrentMap();
    const isOutdoor = mapManager.isCurrentMapOutdoor();
    const currentTimeOfDay = gameClock.getTimeOfDay();
    overworldRenderer.updateAmbientLighting(currentTimeOfDay, isOutdoor);
    if (currentMap) overworldRenderer.setCaveLighting?.(getCaveLighting(currentMap.id, storyFlags));

    if (getGameState() === 'OVERWORLD') {
      // Bug-Catching Contest: real-time 20-minute clock, paused while a dialogue or menu is up;
      // time up / last ball hands over to the results (no per-frame allocation)
      if (bugContestManager?.takeFinishReason && (bugContestManager.state.isActive || bugContestManager.finishReason !== null)
          && !isCutsceneLocked() && !overworldHUD.isDialogueOpen() && !(ctx as any).isAnyModalOpen?.()) {
        const secBefore = bugContestManager.state.timeRemainingSec;
        if (bugContestManager.state.isActive) bugContestManager.tick(Math.min(rawDeltaSec, 0.25));
        const finish = bugContestManager.takeFinishReason();
        if (finish !== null) (ctx as any).onBugContestOver?.(finish);
        else if (secBefore !== bugContestManager.state.timeRemainingSec) (ctx as any).onBugContestClock?.();
      }
      // Active NPCs on this map retrieved via memoized cache (zero per-frame array allocation)
      const activeNpcs = currentMap ? getActiveMapNpcs(currentMap.id) : this.emptyNpcs;
      const prevPlayerDir = player.direction;
      const wasPlayerMoving = player.isMoving;
      if (!isCutsceneLocked() && !player.isMoving) {
        const touchTurn = overworldHUD.consumePendingTouchTurnDirection?.();
        if (touchTurn && touchTurn !== player.direction) {
          player.direction = touchTurn;
          player.turnDelayTimer = 0;
        }
      }
      overworldHUD.setPlayerDirection?.(player.direction);
      const heldDir = isCutsceneLocked() ? null : overworldHUD.getHeldDirection();

      GridPhysics.updateEntity(
        player,
        dtPlayer,
        heldDir,
        (x, y) => this.isTileWalkableForPlayer(x, y, mapManager, overworldItemManager, storyFlags),
        mapManager.getTileType,
        (_entity, coord, tileType) => {
          handleMapTransition(player);

          // Burned Tower 1F Rival Ambush (coord_event 11, 9, SCENE_BURNEDTOWER1F_RIVAL_BATTLE) & B1F Beasts Awakening Cutscene
          if (
            currentMap?.id === 'burned_tower_1f' &&
            coord.x === 11 &&
            coord.y === 9 &&
            !storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER') &&
            !storyFlags.has('EVENT_RIVAL_BURNED_TOWER')
          ) {
            triggerBurnedTowerRivalBattle(); return;
          }
          if (currentMap?.id === 'burned_tower_b1f' && coord.y <= 6 && coord.x >= 7 && coord.x <= 12 && !storyFlags.has('beasts_awakened')) {
            triggerBeastsAwakeningCutscene(); return;
          }

          // Check Building Door Warps with smooth fade & Safe Warp Interceptor
          const warp = mapManager.checkWarp(coord);
          if (warp) {
            if (currentMap && !isBurnedTower1FWarpActive(currentMap.id, warp, storyFlags)) {
              return;
            }
            const reqDir = currentMap ? MapManager.getRequiredWarpDirection(warp, currentMap) : null;
            if (reqDir && player.direction !== reqDir) {
              return;
            }

            void executeWarpTransition(warp);
            return;
          }

          // Ecruteak Gym Invisible Floor Pitfall Maze
          if (currentMap?.id === 'ecruteak_gym' && coord.y >= 4 && coord.y <= 15 && !isEcruteakGymSafeTile(coord.x, coord.y)) {
            BattleAudio.playOverworldSound('CAVE_WARP');
            const rx = ECRUTEAK_GYM_RESPAWN.x, ry = ECRUTEAK_GYM_RESPAWN.y;
            player.isMoving = false; player.progress = 0;
            player.x = rx; player.y = ry; player.renderX = rx; player.renderY = ry;
            player.gridX = rx; player.gridY = ry; player.targetX = rx; player.targetY = ry;
            player.direction = ECRUTEAK_GYM_RESPAWN.direction;
            overworldHUD.showToast('Whoa! Stepped off the invisible path! Returned to entrance.');
            return;
          }

          // Goldenrod Dept. Store Elevator Step Trigger
          if (
            (currentMap?.id.startsWith('goldenrod_dept_store_') &&
              currentMap.id !== 'goldenrod_dept_store_roof' &&
              currentMap.id !== 'goldenrod_dept_store_b1f' &&
              coord.x === 2 &&
              coord.y === 0) ||
            (currentMap?.id === 'goldenrod_dept_store_b1f' &&
              (coord.x === 9 || coord.x === 10) &&
              coord.y === 4) ||
            (currentMap?.id === 'goldenrod_underground_warehouse' &&
              coord.x === 17 &&
              coord.y === 0)
          ) {
            ctx.openDeptElevatorModal?.(currentMap.id, (targetMapId) => {
              if (targetMapId !== currentMap.id) {
                if (
                  targetMapId.startsWith('goldenrod_dept_store_') ||
                  targetMapId === 'goldenrod_underground_warehouse'
                ) {
                  advanceGoldenrodDeptStoreB1FLayout(ctx.storyFlags);
                }
                void executeWarpTransition({
                  x: player.x,
                  y: player.y,
                  targetMapId,
                  targetX:
                    targetMapId === 'goldenrod_dept_store_roof'
                      ? 13
                      : targetMapId === 'goldenrod_dept_store_b1f'
                        ? 9
                        : targetMapId === 'goldenrod_underground_warehouse'
                          ? 17
                          : 2,
                  targetY:
                    targetMapId === 'goldenrod_dept_store_roof'
                      ? 2
                      : targetMapId === 'goldenrod_dept_store_b1f'
                        ? 5
                        : targetMapId === 'goldenrod_underground_warehouse'
                          ? 2
                          : 1,
                  direction: 'DOWN',
                });
              }
            });
            return;
          }

          // Passerby Rival 1 Ambush (Cherrygrove City East Exit)
          // Matches CherrygroveCity.asm coord_event (33,6) and (33,7)
          if (
            currentMap?.id === 'cherrygrove_city' &&
            coord.x === 33 &&
            (coord.y === 6 || coord.y === 7) &&
            storyFlags.has('HAS_MYSTERY_EGG') &&
            !storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')
          ) {
            player.isMoving = false; player.progress = 0;
            triggerCherrygroveRivalAmbush?.();
            return;
          }

          // Azalea Town West Gate Rival 2 Ambush
          if (
            currentMap?.id === 'azalea_town' &&
            coord.x <= 4 &&
            (coord.y === 10 || coord.y === 11) &&
            (storyFlags.has('slowpoke_well_cleared') || storyFlags.has('bugsy_defeated')) &&
            !storyFlags.has('azalea_rival_defeated')
          ) {
            player.isMoving = false; player.progress = 0;
            triggerAzaleaRivalAmbush?.();
            return;
          }

          // Olivine City Rival Confrontation
          if (
            currentMap?.id === 'olivine_city' &&
            coord.x === 13 &&
            (coord.y === 12 || coord.y === 13) &&
            !storyFlags.has('EVENT_RIVAL_OLIVINE_CITY') &&
            triggerOlivineRivalConfrontation
          ) {
            triggerOlivineRivalConfrontation();
            return;
          }

          // Indigo Plateau PokéCenter 1F Mon/Wed Rival Battle (coord_event 16,4 / 17,4)
          if (
            currentMap?.id === 'indigo_plateau_poke_center' &&
            coord.y === 4 &&
            (coord.x === 16 || coord.x === 17) &&
            canTriggerIndigoPlateauRival(storyFlags) &&
            triggerIndigoPlateauRival
          ) {
            player.isMoving = false; player.progress = 0;
            triggerIndigoPlateauRival(coord.x);
            return;
          }

          const isSuicuneResolved =
            storyFlags.has('suicune_caught_or_defeated') ||
            storyFlags.has('EVENT_CAUGHT_SUICUNE') ||
            storyFlags.has('EVENT_FOUGHT_SUICUNE');

          // Cianwood City Suicune & Eusine Encounter
          if (
            !isSuicuneResolved &&
            currentMap?.id === 'cianwood_city' &&
            coord.x === 11 &&
            coord.y === 16 &&
            !storyFlags.has('EVENT_FOUGHT_EUSINE') &&
            triggerCianwoodSuicuneAndEusine
          ) {
            triggerCianwoodSuicuneAndEusine();
            return;
          }

          // Route 42 Suicune Sprint
          if (
            !isSuicuneResolved &&
            currentMap?.id === 'route_42' &&
            coord.x === 24 &&
            coord.y === 14 &&
            !storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_42') &&
            triggerRoute42Suicune
          ) {
            triggerRoute42Suicune();
            return;
          }

          // Route 36 Suicune Sighting (Story Arc A; maps__Route36.asm coord_events at 20,7 and 22,7)
          if (
            !isSuicuneResolved &&
            currentMap?.id === 'route_36' &&
            ((coord.x === 20 && coord.y === 7) ||
             (coord.x === 22 && coord.y === 7)) &&
            (storyFlags.has('sudowoodo_cleared') || storyFlags.has('EVENT_FOUGHT_SUDOWOODO')) &&
            (storyFlags.has('beasts_awakened') || storyFlags.has('EVENT_RELEASED_THE_BEASTS')) &&
            !storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36') &&
            triggerRoute36Suicune
          ) {
            triggerRoute36Suicune();
            return;
          }

          // Vermilion Port Suicune Sighting (Story Arc A)
          if (
            !isSuicuneResolved &&
            currentMap?.id === 'vermilion_port' &&
            ((coord.x === 12 && coord.y === 11) ||
             (coord.x === 11 && coord.y === 10) ||
             (coord.x === 13 && coord.y === 10)) &&
            !storyFlags.has('EVENT_SAW_SUICUNE_AT_VERMILION_PORT') &&
            triggerVermilionPortSuicune
          ) {
            triggerVermilionPortSuicune();
            return;
          }

          // Slowpoke Well B1F: First Team Rocket Grunt Intercept
          if (
            currentMap?.id === 'slowpoke_well_b1f' &&
            (coord.x === 14 || coord.x === 15) &&
            coord.y <= 10 &&
            !defeatedTrainers.has('rocket_grunt_1') &&
            !storyFlags.has('slowpoke_well_cleared')
          ) {
            const wellNpcs = getActiveMapNpcs('slowpoke_well_b1f');
            const grunt1 = wellNpcs.find((n: GridEntity) => n.id === 'rocket_grunt_1');
            if (grunt1) {
              void triggerSlowpokeWellGruntIntercept(grunt1);
              return;
            }
          }


          if (handleElmsAidePotionStep(coord, currentMap, ctx)) {
            return;
          }

          if (handlePortWalkUpToShipStep(coord, currentMap, ctx)) {
            return;
          }

          if (handleRoute29TutorialStep(coord, currentMap, ctx)) {
            return;
          }

          if (handleTrainerHouseStep(coord, currentMap, ctx)) {
            return;
          }

          if (handleClefairyDanceStep(coord, currentMap, ctx as any)) return;
          if (handleRoute25MistyDateStep(coord, currentMap, { ...(ctx as any), npcsByMap: ctx.npcsByMap ?? {} })) return;

          if (OverworldItemfinderAndNpcStepper.handleRocketAndMahoganyStepEvents(coord, currentMap, ctx)) {
            return;
          }

          // Victory Road Gate, Victory Road Ambush & Elite Four Step Checks
          if (currentMap?.id === 'victory_road_gate' && handleVictoryRoadGateStep(coord, currentMap, { player, inventory, storyFlags, openDialogue: (p, s, c) => overworldHUD.openDialogue(p, s, c), showToast: (m) => overworldHUD.showToast(m) })) return;
          if (currentMap?.id === 'victory_road' && handleVictoryRoadStep(coord, currentMap, ctx as any)) return;
          if (handleEliteFourStep(coord, currentMap, ctx as any)) return;

          // Tall Grass Rustle FX + Sound
          if (tileType === 2) {
            overworldRenderer.spawnGrassRustle(coord.x, coord.y);
            BattleAudio.playOverworldSound('RUSTLE');
          }

          // Live Itemfinder Radar Step Sweep
          if (itemfinderHUD.isActive()) {
            this.refreshItemfinderRadar(true, {
              itemfinderHUD,
              mapManager,
              overworldItemManager,
              storyFlags,
              player,
            });
          }

          // Advance Day-Care growth & egg checks; its saved step count also paces friendship and overworld poison
          const totalStepCount = dayCareManager.onStepTaken();
          applyStepFriendship(playerParty, totalStepCount);

          // Overworld Poison Step (engine/events/poisonstep.asm: every 4 steps, 1 HP damage, faint + whiteout)
          const poisonResult = applyPoisonStep(playerParty, totalStepCount);
          if (poisonResult.damaged) {
            BattleAudio.playOverworldSound('POISON');
            overworldHUD.playPoisonFlash?.();
          }
          if (poisonResult.fainted.length > 0) {
            player.isMoving = false;
            player.progress = 0;
            const faintPages = poisonResult.fainted.map((mon) => getPoisonFaintText(mon.nickname));
            if (poisonResult.whitedOut) {
              const pName = ctx.playerName || 'GOLD';
              overworldHUD.openDialogue(
                [...faintPages, ...getPoisonWhiteoutPages(pName)],
                undefined,
                () => {
                  if (inventory && typeof inventory.money === 'number') {
                    inventory.money = Math.floor(inventory.money / 2);
                  }
                  if (ctx.respawnAtLastPokecenter) {
                    void ctx.respawnAtLastPokecenter();
                  } else {
                    void saveCurrentGame();
                  }
                }
              );
              return;
            }
            overworldHUD.openDialogue(faintPages, undefined, () => {
              void saveCurrentGame();
            });
            return;
          }

          // Step-based Egg Hatching
          for (let i = 0; i < playerParty.length; i++) {
            const p = playerParty[i];
            if (p.isEgg && typeof p.eggSteps === 'number') {
              p.eggSteps--;
              if (p.eggSteps <= 0) {
                p.isEgg = false;
                p.eggSteps = 0;

                const oddEggMoves: Record<string, string[]> = {
                  pichu: ['thundershock', 'charm', 'dizzypunch'], cleffa: ['pound', 'charm', 'dizzypunch'],
                  igglybuff: ['sing', 'charm', 'dizzypunch'], tyrogue: ['tackle', 'dizzypunch'],
                  smoochum: ['pound', 'lick', 'dizzypunch'], elekid: ['quickattack', 'leer', 'dizzypunch'],
                  magby: ['ember', 'leer', 'dizzypunch'],
                };

                const isOdd = Boolean(p.isOddEgg);
                const hatchSpecies = p.speciesId || (isOdd ? 'pichu' : 'togepi');
                const existingMoves = Array.isArray(p.moves)
                  ? p.moves.map((m: { moveId?: string }) => m.moveId).filter((id: string | undefined): id is string => Boolean(id))
                  : [];
                const movesToSet =
                  existingMoves.length > 0
                    ? existingMoves
                    : isOdd
                      ? oddEggMoves[hatchSpecies] || ['tackle', 'dizzypunch']
                      : undefined;

                p.nickname = PokemonFactory.formatSpeciesName(hatchSpecies);

                const hatchedTemplate = PokemonFactory.create(hatchSpecies, PokemonFactory.EGG_LEVEL, movesToSet);
                p.moves = hatchedTemplate.moves;
                p.level = hatchedTemplate.level;
                p.exp = hatchedTemplate.exp;
                p.nextLevelExp = hatchedTemplate.nextLevelExp;
                p.baseStats = hatchedTemplate.baseStats;
                p.stats = hatchedTemplate.stats;
                p.currentHp = hatchedTemplate.stats.hp;
                seenSpecies.add(hatchSpecies);

                player.isMoving = false;
                player.progress = 0;
                BattleAudio.playCry(hatchSpecies);
                BattleAudio.playOverworldSound('KEY_ITEM');

                const hatchMsg = isOdd
                  ? `Huh? The EGG hatched! ... A lively ${p.nickname} hatched from the ODD EGG! It knows DIZZY PUNCH!`
                  : `Huh? The EGG hatched! ... A lively ${p.nickname} hatched from the EGG!`;

                overworldHUD.openDialogue(
                  [hatchMsg],
                  '🥚 MYSTERY EGG',
                  () => {
                    saveCurrentGame();
                    overworldHUD.showToast(`🐣 ${p.nickname} hatched from the Egg!`);
                  }
                );
                return;
              }
            }
          }

          // Check Line-of-Sight Trainer Encounters on active map
          const latestMap = mapManager.getCurrentMap();
          const latestNpcs = latestMap ? getActiveMapNpcs(latestMap.id) : this.emptyNpcs;
          const spottedTrainer = GridPhysics.checkTrainerLineOfSight(
            player,
            latestNpcs,
            defeatedTrainers,
            mapManager.getTileType
          );
          if (spottedTrainer) {
            if (spottedTrainer.id === 'officer_keith' && gameClock.getTimeOfDay() !== 'NIGHT') {
              // Officer Keith only challenges at night
            } else {
              void runTrainerSightSequence(spottedTrainer);
              return;
            }
          }

          // Decrement active Repel step counter and alert when it expires
          const repelStepStatus = mapManager.decrementRepelStep();
          if (repelStepStatus.expiredJustNow) {
            BattleAudio.playMenuSound('CANCEL');
            overworldHUD.showToast("🛡️ Repel's effect wore off!");
          }

          // Wild Encounter Check in Tall Grass (2), Surfing Water (3), or Cave / Dungeon / Forest floors (0)
          // Matches LoadWildMonData (engine/overworld/wildmons.asm): maps with no wild encounter table skip encounter/roamer checks.
          const isBugContestActive = Boolean(bugContestManager?.state?.isActive);
          const hasEncounterTable =
            tileType === 3
              ? Boolean(latestMap?.waterEncounters?.length)
              : Boolean(latestMap?.grassEncounters?.length) ||
                (isBugContestActive && latestMap?.id === 'national_park');
          const canEncounter = latestMap
            ? MapManager.canTriggerWildEncounter(latestMap.id, tileType) && hasEncounterTable
            : false;

          if (canEncounter && playerParty.length > 0) {
            if (
              latestMap?.id === 'ruins_of_alph_inner_chamber' &&
              !storyFlags.has('unown_awakened_kabuto') &&
              !storyFlags.has('unown_awakened_omanyte') &&
              !storyFlags.has('unown_awakened_aerodactyl') &&
              !storyFlags.has('unown_awakened_ho_oh') &&
              !storyFlags.has('EVENT_MADE_UNOWN_APPEAR_IN_RUINS')
            ) {
              // Chamber is quiet until puzzle is solved
            } else {
              const roamer = latestMap ? roamingManager.getActiveRoamerOnRoute(latestMap.id) : undefined;
              const activeRadioStation = overworldHUD.getActiveRadioStation?.() ?? null;
              const radioEncounterMultiplier =
                activeRadioStation === null
                  ? 1
                  : getRadioEncounterMultiplier(
                      activeRadioStation,
                      typeof gameClock.getDayOfWeek === 'function' ? gameClock.getDayOfWeek() : new Date().getDay()
                    );
              const encounter = mapManager.rollWildEncounter(
                tileType,
                roamer?.speciesId,
                Math.random,
                currentTimeOfDay,
                isBugContestActive,
                partyHasCleanseTag(playerParty),
                storyFlags,
                radioEncounterMultiplier
              );

              if (encounter) {
                console.log(`[Wild Encounter] Wild ${encounter.speciesId} (Lv. ${encounter.level}) appeared!`);
                const wildPkmn =
                  encounter.isRoamer && roamer
                    ? roamer.pokemon
                    : applyWildHeldItem(PokemonFactory.create(encounter.speciesId, encounter.level));
                void triggerWildEncounter(wildPkmn, { isRoamer: encounter.isRoamer });
              }
            }
          }
        },
        activeNpcs,
        () => {
          BattleAudio.playOverworldSound('HOP');
        },
        () => {
          this.handlePlayerBump();
        },
        currentMap
          ? (_entity, nextX, nextY, dx, dy) => {
              const { result } = resolveBoulderPushStep(
                nextX,
                nextY,
                dx,
                dy,
                player.direction,
                currentMap,
                activeNpcs,
                storyFlags,
                mapManager.getTileType,
                (x, y) => this.isTileWalkableForPlayer(x, y, mapManager, overworldItemManager, storyFlags),
                (boulder, dir) => overworldRenderer?.spawnBoulderDust?.(boulder, dir)
              );
              return result === 'NOT_BOULDER' ? false : 'WAIT';
            }
          : undefined
      );

      // Advance smoothly-sliding Strength boulders at player speed (zero allocations when idle)
      if (hasMovingBoulder(activeNpcs)) {
        stepMovingBoulders(activeNpcs, dtPlayer, currentMap, {
          storyFlags,
          openDialogue: overworldHUD.openDialogue?.bind(overworldHUD),
          showToast: overworldHUD.showToast?.bind(overworldHUD),
          renderMap: (m) => overworldRenderer?.renderMap?.(m, (ctx as any).lookupMap),
          saveCurrentGame,
          invalidateNpcCache: (id) => (ctx as any).invalidateNpcCache?.(id) ?? (ctx as any).activeNpcCache?.invalidate?.(id),
        });
      }

      // Refresh Itemfinder Radar if player rotated in place without stepping
      if (!wasPlayerMoving && !player.isMoving && player.direction !== prevPlayerDir && itemfinderHUD.isActive()) {
        this.refreshItemfinderRadar(false, { itemfinderHUD, mapManager, overworldItemManager, storyFlags, player });
      }

      // Directional Doorway Threshold (Issue #51: Never auto-retrigger interior/cave warps on non-exit directions)
      if (!player.isMoving && !isCutsceneLocked() && heldDir && currentMap) {
        const currentTileWarp = mapManager.checkWarp({ x: player.x, y: player.y });
        if (currentTileWarp) {
          const reqDir = MapManager.getRequiredWarpDirection(currentTileWarp, currentMap);
          const thresholdDir =
            reqDir ??
            (MapManager.isCaveMap(currentMap.id) && MapManager.isOutdoorMap(currentTileWarp.targetMapId)
              ? 'DOWN'
              : null);
          if (thresholdDir && heldDir === thresholdDir) {
            void executeWarpTransition(currentTileWarp);
          }
        }
      }

      // Update NPCs with dtWorld (strictly 1.0x world speed)
      if (!overworldHUD.isDialogueOpen() && !isCutsceneLocked()) {
        this.npcMoveTimer += dtWorld;
        const triggerNewWanderStep = this.npcMoveTimer > 1.8;
        if (triggerNewWanderStep) {
          this.npcMoveTimer = 0;
        }

        // Populate shared obstacle scratch array with player + all active NPCs (zero allocation)
        this.npcObstaclesScratch.length = 0;
        this.npcObstaclesScratch.push(player);
        for (let i = 0; i < activeNpcs.length; i++) {
          this.npcObstaclesScratch.push(activeNpcs[i]);
        }

        let anyNpcRotatedOrStepped = false;
        for (let i = 0; i < activeNpcs.length; i++) {
          const npcEntity = activeNpcs[i];
          if (isStrengthBoulder(npcEntity)) continue;
          const moveType = npcEntity.movementType ?? (npcEntity.wanders ? 'WANDER' : 'STILL');
          if (moveType === 'STILL' && !npcEntity.isMoving) continue;

          if (moveType === 'SPINRANDOM') {
            if (triggerNewWanderStep && !npcEntity.isMoving && Math.random() < 0.55) {
              const nextDir = this.directions[Math.floor(Math.random() * 4)];
              if (nextDir !== npcEntity.direction) {
                npcEntity.direction = nextDir;
                anyNpcRotatedOrStepped = true;
              }
            }
            continue;
          }

          const desiredDir =
            triggerNewWanderStep && !npcEntity.isMoving && Math.random() < 0.55
              ? OverworldItemfinderAndNpcStepper.pickNpcWanderDirection(npcEntity)
              : null;

          const prevX = npcEntity.x;
          const prevY = npcEntity.y;
          const prevDir = npcEntity.direction;
          GridPhysics.updateEntity(
            npcEntity,
            dtWorld,
            desiredDir,
            (x, y) => this.isTileWalkableForActiveMapNpc(x, y, mapManager, overworldItemManager, storyFlags, npcEntity),
            mapManager.getTileType,
            undefined,
            this.npcObstaclesScratch
          );
          if (npcEntity.x !== prevX || npcEntity.y !== prevY || npcEntity.direction !== prevDir) {
            anyNpcRotatedOrStepped = true;
          }
        }

        // If an undefeated trainer rotated or stepped into line-of-sight of an idle player, trigger challenge
        if (anyNpcRotatedOrStepped && !player.isMoving && !isCutsceneLocked() && !overworldHUD.isDialogueOpen()) {
          const spottedByRotation = GridPhysics.checkTrainerLineOfSight(
            player,
            activeNpcs,
            defeatedTrainers,
            mapManager.getTileType
          );
          if (spottedByRotation) {
            if (spottedByRotation.id === 'officer_keith' && gameClock.getTimeOfDay() !== 'NIGHT') {
              // Officer Keith only challenges at night
            } else {
              void runTrainerSightSequence(spottedByRotation);
            }
          }
        }

        // Update wandering NPCs on connected neighbor maps
        this.stepNeighborNpcs(currentMap?.connections?.WEST?.mapId, triggerNewWanderStep, dtWorld, mapManager, getActiveMapNpcs);
        this.stepNeighborNpcs(currentMap?.connections?.EAST?.mapId, triggerNewWanderStep, dtWorld, mapManager, getActiveMapNpcs);
        this.stepNeighborNpcs(currentMap?.connections?.NORTH?.mapId, triggerNewWanderStep, dtWorld, mapManager, getActiveMapNpcs);
        this.stepNeighborNpcs(currentMap?.connections?.SOUTH?.mapId, triggerNewWanderStep, dtWorld, mapManager, getActiveMapNpcs);
      }

      // Render active & connected map NPCs after any border/warp transitions
      overworldHUD.setPlayerDirection?.(player.direction);
      const mapAfterMove = mapManager.getCurrentMap();
      const npcsToRender = populateWorldNpcs(mapAfterMove);
      overworldRenderer?.update?.(player, npcsToRender, dtWorld);
    }
  }
}
