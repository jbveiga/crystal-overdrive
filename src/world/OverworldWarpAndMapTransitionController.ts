/**
 * @fileoverview Coordinates map transitions, door/cave warps, veil fading, and reciprocal landing positioning.
 * @module world/OverworldWarpAndMapTransitionController
 * @role Overworld Warp & Transition Controller
 * @exports OverworldWarpAndMapTransitionController
 * @layer world
 * @sections L1-7: Micro-Header & Types | L8-328: Core Implementation | L329-656: Public Interface & Exports
 */

import type { Direction, MapData, WarpEvent } from '../types/game';
import type { GridEntity } from './GridPhysics';
import { MapManager } from './MapManager';
import { OverworldItemManager } from './OverworldItemManager';
import { applyMapNpcStoryMutations } from './npcData';
import { resetBrokenRocksForMap } from './npcs/npcShared';
import { BOX_FULL_FLAG, pickPokegearCall } from './PokegearCalls';
import { tryMomBuyItem } from '../core/bankOfMom';
import { BILLS_GRANDPA_FLAGS } from './interactions/BillsGrandpaInteractions';
import { BattleAudio } from '../audio/BattleAudio';
import { checkHasAllJohtoBadges } from './interactions/VictoryRoadGateInteractions';
import { evaluateFastShipWarp, runPortLeaveShipScript } from './interactions/FastShipAndVermilionInteractions';
import type { OverworldTransitionContext } from '../types/gameContext';
import { evaluateWarpProgressionGuards } from './OverworldWarpProgressionGuards';
import { TwoPointWarpLinkRegistry } from './map/TwoPointWarpLinkRegistry';
import { resolveCurrentLandmark } from './map/townMapResolvers';
import { recordDigWarp } from './escapeRope';
import { applyBlackthornGymBridges } from './blackthornGymBridges';
import { openRadioTowerShutter } from './radioTowerShutter';
import { applyTohjoFallsWaterfallGate } from './tohjoFalls';
import { applyUndergroundSwitchDoors } from './undergroundSwitchDoors';
import { isWhirlpoolCleared, isWhirlpoolTileName } from './whirlpools';
import { ModernHMHandler } from './ModernHMHandler';
import { syncMoveTutorPresence } from './interactions/MoveDeleterAndTutorInteractions';
import {
  B1F_BLOCKED_OFF_FLAG,
  applyGoldenrodDeptStoreB1FLayout,
} from './goldenrodDeptStoreB1F';
import { hideMountMoonSquareRockAndStone, MT_MOON_RIVAL_FLAG } from './MountMoonCutscenes';
import { shouldTriggerBurnedTowerEusineIntro } from './BurnedTowerEusineCutscene';
import { applyBurnedTower1FLayout } from './burnedTower';
import { resetStrengthActive } from './strengthBoulders';

export class OverworldWarpAndMapTransitionController {
  private static worldNpcsScratch: GridEntity[] = [];

  /** Runs map `scene_script` hooks that also fire when continuing a save on that map. */
  public static runMapEntryScripts(ctx: OverworldTransitionContext, mapId: string): boolean {
    // maps/MountMoon.asm scene 0: the rival battle runs on map entry and on Continue until won.
    if (mapId === 'mount_moon' && !ctx.storyFlags.has(MT_MOON_RIVAL_FLAG) && ctx.triggerMountMoonRival) {
      ctx.triggerMountMoonRival();
      return true;
    }
    // maps/BurnedTower1F.asm scene 0: Eusine walks over and introduces himself on first entry.
    if (
      mapId === 'burned_tower_1f' &&
      shouldTriggerBurnedTowerEusineIntro(ctx.storyFlags) &&
      ctx.triggerBurnedTowerEusineIntro
    ) {
      ctx.triggerBurnedTowerEusineIntro();
      return true;
    }
    return false;
  }

  public static async ensureMapAndNeighborsLoaded(
    ctx: OverworldTransitionContext,
    targetId: string
  ): Promise<MapData | undefined> {
    return ctx.mapManager.ensureZoneAndConnectionsLoaded(targetId);
  }

  public static resetMapNpcsToOrigin(
    ctx: OverworldTransitionContext,
    mapId: string
  ): void {
    resetBrokenRocksForMap(mapId);
    if (ctx.npcsByMap[mapId]) {
      // Remove any temporary cutscene-only NPCs (e.g. *_cutscene) on map change/reload
      ctx.npcsByMap[mapId] = ctx.npcsByMap[mapId].filter((n) => !n.id.endsWith('_cutscene'));
      // Reset active NPC coordinates in place without dropping currently inactive
      // NPCs from ctx.npcsByMap[mapId]; otherwise visiting a map before an NPC's
      // unlock flag (e.g., Cerulean Gym before meeting Misty on Route 25) deletes
      // that NPC for the rest of the session. Active filtering is handled dynamically
      // by activeNpcCache.getActiveNpcs(..., isNpcActiveForStoryFlags).
      applyMapNpcStoryMutations(
        mapId,
        ctx.npcsByMap[mapId],
        ctx.storyFlags,
        ctx.defeatedTrainers
      );
    }
    ctx.activeNpcCache.invalidate(mapId);
  }

  public static applyMapStoryMutations(ctx: OverworldTransitionContext, map: MapData | null): void {
    if (!map) return;
    if (map.id === 'radio_tower_3f' && ctx.storyFlags.has('EVENT_USED_CARD_KEY')) openRadioTowerShutter(map);
    if (map.id === 'blackthorn_gym_1f') applyBlackthornGymBridges(map, ctx.storyFlags);
    if (map.id === 'burned_tower_1f') applyBurnedTower1FLayout(map, ctx.storyFlags);
    if (map.id === 'goldenrod_dept_store_b1f') {
      ctx.storyFlags.delete(B1F_BLOCKED_OFF_FLAG);
      applyGoldenrodDeptStoreB1FLayout(map, ctx.storyFlags);
    }
    if (map.id === 'goldenrod_underground_switch_room_entrances') {
      applyUndergroundSwitchDoors(map, ctx.storyFlags);
    }
    if (map.id === 'tohjo_falls') {
      const canWaterfall = ModernHMHandler.canUseWaterfall(
        ctx.playerParty ?? [],
        ctx.inventory ?? {},
        ctx.storyFlags
      ).canUse;
      applyTohjoFallsWaterfallGate(map, canWaterfall, ctx.player?.x, ctx.player?.y);
    }
    if (map.id === 'goldenrod_city' || map.id === 'goldenrod_game_corner') syncMoveTutorPresence(ctx);
    if (map.id === 'route_31') ctx.storyFlags.add('route_31_entered');
    if (map.id === 'route_32') ctx.storyFlags.add('route_32_entered');
    if (map.id === 'ilex_forest' && ctx.storyFlags.has('ilex_tree_cut')) {
      map.collisionGrid[25 * map.width + 8] = 0;
      if (map.tileMap) map.tileMap[25 * map.width + 8] = 'in_forest_05_05_05_05';
    }
    if (map.id === 'mahogany_mart' && map.tileMap) {
      const stairsRevealed =
        ctx.storyFlags.has('EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART') ||
        ctx.storyFlags.has('lance_hideout_briefed') ||
        ctx.storyFlags.has('EVENT_DECIDED_TO_HELP_LANCE') ||
        ctx.storyFlags.has('rocket_base_generator_cleared') ||
        ctx.storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT');
      map.tileMap[3 * map.width + 7] = stairsRevealed
        ? 'in_traditional_house_4c_4d_5c_5d'
        : 'in_traditional_house_44_45_54_55';
    }
    if (map.id === 'team_rocket_base_b3f' && ctx.storyFlags.has('EVENT_OPENED_DOOR_TO_GIOVANNIS_OFFICE')) {
      map.collisionGrid[9 * map.width + 10] = 0; map.collisionGrid[9 * map.width + 11] = 0;
      if (map.tileMap) { map.tileMap[9 * map.width + 10] = 'in_facility_01_26_26_01'; map.tileMap[9 * map.width + 11] = 'in_facility_01_26_26_01'; }
    }
    if (map.id === 'team_rocket_base_b2f' && ctx.storyFlags.has('EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER')) {
      map.collisionGrid[12 * map.width + 14] = 0; map.collisionGrid[12 * map.width + 15] = 0;
      if (map.tileMap) { map.tileMap[12 * map.width + 14] = 'in_facility_01_26_26_01'; map.tileMap[12 * map.width + 15] = 'in_facility_01_26_26_01'; }
    }
    if (map.tileMap) {
      for (let i = 0; i < map.tileMap.length; i++) {
        if (isWhirlpoolTileName(map.tileMap[i])) {
          const wx = i % map.width;
          const wy = Math.floor(i / map.width);
          map.collisionGrid[i] = isWhirlpoolCleared(map.id, wx, wy, ctx.storyFlags) ? 3 : 1;
        }
      }
    }
    if (map.id === 'vermilion_gym') {
      const open = ctx.storyFlags.has('vermilion_gym_barrier_open') || ctx.storyFlags.has('surge_defeated');
      map.collisionGrid[4 * map.width + 4] = open ? 0 : 1; map.collisionGrid[4 * map.width + 5] = open ? 0 : 1;
    } else if (map.id === 'celadon_city') {
      map.collisionGrid[31 * map.width + 10] = ctx.storyFlags.has('celadon_cut_tree_cleared') ? 0 : 1;
    }
  }

  public static syncMapOverworldItems(
    ctx: OverworldTransitionContext,
    map: MapData | null
  ): void {
    if (!map) return;
    this.applyMapStoryMutations(ctx, map);
    const itemBalls = [...ctx.overworldItemManager.getActiveItemBalls(map.id)];
    if (map.id === 'elms_lab') {
      itemBalls.push(
        ...OverworldItemManager.getStarterBallsForLab(
          ctx.storyFlags,
          ctx.detectChosenStarterSpecies()
        )
      );
    }
    ctx.overworldRenderer.renderOverworldItems?.(
      itemBalls,
      ctx.overworldItemManager.getFruitTreesForMap(map.id),
      new Set(ctx.overworldItemManager.getHarvestedTreeIds())
    );
  }

  public static populateWorldNpcs(
    ctx: OverworldTransitionContext,
    map: MapData | null
  ): GridEntity[] {
    const scratch = this.worldNpcsScratch;
    scratch.length = 0;
    if (!map) return scratch;

    const currentList = ctx.getActiveMapNpcs(map.id);
    for (let i = 0; i < currentList.length; i++) {
      const n = currentList[i];
      n.worldOffsetX = 0;
      n.worldOffsetY = 0;
      scratch.push(n);
    }

    if (map.connections.WEST) {
      const conn = map.connections.WEST;
      const westMap = ctx.mapManager.getMap(conn.mapId);
      if (westMap) {
        const westList = ctx.getActiveMapNpcs(westMap.id);
        for (let i = 0; i < westList.length; i++) {
          const n = westList[i];
          n.worldOffsetX = -westMap.width;
          n.worldOffsetY = conn.offset;
          scratch.push(n);
        }
      }
    }

    if (map.connections.EAST) {
      const conn = map.connections.EAST;
      const eastMap = ctx.mapManager.getMap(conn.mapId);
      if (eastMap) {
        const eastList = ctx.getActiveMapNpcs(eastMap.id);
        for (let i = 0; i < eastList.length; i++) {
          const n = eastList[i];
          n.worldOffsetX = map.width;
          n.worldOffsetY = conn.offset;
          scratch.push(n);
        }
      }
    }

    if (map.connections.NORTH) {
      const conn = map.connections.NORTH;
      const northMap = ctx.mapManager.getMap(conn.mapId);
      if (northMap) {
        const northList = ctx.getActiveMapNpcs(northMap.id);
        for (let i = 0; i < northList.length; i++) {
          const n = northList[i];
          n.worldOffsetX = conn.offset;
          n.worldOffsetY = -northMap.height;
          scratch.push(n);
        }
      }
    }

    if (map.connections.SOUTH) {
      const conn = map.connections.SOUTH;
      const southMap = ctx.mapManager.getMap(conn.mapId);
      if (southMap) {
        const southList = ctx.getActiveMapNpcs(southMap.id);
        for (let i = 0; i < southList.length; i++) {
          const n = southList[i];
          n.worldOffsetX = conn.offset;
          n.worldOffsetY = map.height;
          scratch.push(n);
        }
      }
    }

    return scratch;
  }

  public static handleMapTransition(
    ctx: OverworldTransitionContext,
    entity: GridEntity
  ): void {
    const {
      mapManager,
      playerParty,
      playerName,
      overworldHUD,
      lookupMap,
      overworldRenderer,
      visitedMaps,
      missionManager,
      storyFlags,
      roamingManager,
      eventBus,
      audioManager,
      activeNpcCache,
      saveCurrentGame,
      npcsByMap,
      defeatedTrainers,
      overworldItemManager,
      detectChosenStarterSpecies,
    } = ctx;

    const current = mapManager.getCurrentMap();
    if (!current) return;

    let nextMapId: string | null = null;
    let targetX = entity.x;
    let targetY = entity.y;

    // Transitioning West
    if (entity.x < 0 && current.connections.WEST) {
      const conn = current.connections.WEST;

      // Prevent leaving New Bark Town into Route 29 without a partner Pokémon (Ticket 6.1)
      if (current.id === 'new_bark_town' && conn.mapId === 'route_29' && playerParty.length === 0) {
        entity.x = 0;
        entity.targetX = 0;
        entity.renderX = 0;
        entity.progress = 0;
        entity.isMoving = false;
        BattleAudio.playOverworldSound('EXCLAMATION');
        overworldHUD.openDialogue(
          [
            `Wait, ${playerName}!`,
            "Wild POKéMON live in tall grass! It's dangerous to go out without a POKéMON of your own!",
            "Visit PROF. ELM's LAB first to receive your partner POKéMON!",
          ],
          "🔬 PROF. ELM'S AIDE"
        );
        return;
      }

      nextMapId = conn.mapId;
      ctx.adjacentMapPrefetcher?.recordTransitionLookup(conn.mapId);
      const nextMap = mapManager.setCurrentMap(conn.mapId);
      targetX = nextMap.width - 1;
      targetY -= conn.offset;
      this.applyMapStoryMutations(ctx, nextMap);
      overworldRenderer.renderMap(nextMap, lookupMap);
      this.syncMapOverworldItems(ctx, nextMap);
      overworldHUD.updateRouteName(nextMap.name);
    }
    // Transitioning East
    else if (entity.x >= current.width && current.connections.EAST) {
      const conn = current.connections.EAST;
      nextMapId = conn.mapId;
      ctx.adjacentMapPrefetcher?.recordTransitionLookup(conn.mapId);
      const nextMap = mapManager.setCurrentMap(conn.mapId);
      targetX = 0;
      targetY -= conn.offset;
      this.applyMapStoryMutations(ctx, nextMap);
      overworldRenderer.renderMap(nextMap, lookupMap);
      this.syncMapOverworldItems(ctx, nextMap);
      overworldHUD.updateRouteName(nextMap.name);
    }
    // Transitioning North
    else if (entity.y < 0 && current.connections.NORTH) {
      const conn = current.connections.NORTH;
      nextMapId = conn.mapId;
      ctx.adjacentMapPrefetcher?.recordTransitionLookup(conn.mapId);
      const nextMap = mapManager.setCurrentMap(conn.mapId);
      targetX -= conn.offset;
      targetY = nextMap.height - 1;
      this.applyMapStoryMutations(ctx, nextMap);
      overworldRenderer.renderMap(nextMap, lookupMap);
      this.syncMapOverworldItems(ctx, nextMap);
      overworldHUD.updateRouteName(nextMap.name);
    }
    // Transitioning South
    else if (entity.y >= current.height && current.connections.SOUTH) {
      const conn = current.connections.SOUTH;
      nextMapId = conn.mapId;
      ctx.adjacentMapPrefetcher?.recordTransitionLookup(conn.mapId);
      const nextMap = mapManager.setCurrentMap(conn.mapId);
      targetX -= conn.offset;
      targetY = 0;
      this.applyMapStoryMutations(ctx, nextMap);
      overworldRenderer.renderMap(nextMap, lookupMap);
      this.syncMapOverworldItems(ctx, nextMap);
      overworldHUD.updateRouteName(nextMap.name);
    }

    if (nextMapId) {
      resetStrengthActive(storyFlags);
      visitedMaps.add(nextMapId);
      const landmark = resolveCurrentLandmark(nextMapId);
      if (landmark) visitedMaps.add(landmark.id);
      missionManager.registerMapEntry(nextMapId, storyFlags);
      this.resetMapNpcsToOrigin(ctx, nextMapId);
      const nextMapObj = mapManager.getMap(nextMapId);
      if (nextMapObj) {
        overworldRenderer.evictDistantTileTextures(nextMapObj, lookupMap);
      }
      entity.x = targetX;
      entity.targetX = targetX;
      entity.renderX = targetX;
      entity.y = targetY;
      entity.targetY = targetY;
      entity.renderY = targetY;

      // Roaming Beast Markov Transition Roll on Route Change
      roamingManager.onPlayerRouteChange(nextMapId);
      eventBus.emit('roamer:updated', { roamers: roamingManager.getAllRoamers() });
      audioManager.playMapBgm(nextMapId, 0.8);

      const roamerOnRoute = roamingManager.getActiveRoamerOnRoute(nextMapId);
      if (roamerOnRoute) {
        overworldHUD.showRoamerAlert(roamerOnRoute.speciesId, nextMapId);
      } else {
        overworldHUD.hideRoamerAlert();
      }

      // Prefetch newly connected neighbor maps in the background and re-render if any neighbor was missing
      void this.ensureMapAndNeighborsLoaded(ctx, nextMapId).then(async (loadedMap) => {
        if (loadedMap) {
          mapManager.evictDistantMaps(nextMapId, 16);
          activeNpcCache.evictMapsNotIn(mapManager.getProtectedMapIds(nextMapId));
          overworldRenderer.evictDistantTileTextures(loadedMap, lookupMap);
          await overworldRenderer.ensureMapTilesLoaded(loadedMap, lookupMap);
          // If the player remains on this map, re-render to stitch newly resolved neighbors seamlessly
          if (mapManager.getCurrentMap()?.id === nextMapId) {
            overworldRenderer.renderMap(loadedMap, lookupMap);
          }
        }
      });
      void ctx.adjacentMapPrefetcher?.prefetchAroundMap(nextMapId);

      // Reset 4-step grace period on route transition
      mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);

      // Autosave on route transition
      saveCurrentGame();
    }
  }

  public static async executeWarpTransition(
    ctx: OverworldTransitionContext,
    warp: WarpEvent,
    /** `scripted` warps (Escape Rope) skip story guards and keep the remembered entrance. */
    opts?: { scripted?: boolean; onArrive?: () => void }
  ): Promise<void> {
    const {
      mapManager,
      storyFlags,
      player,
      setCutsceneLocked,
      overworldHUD,
      inventory,
      triggerAzaleaRivalAmbush,
      visitedMaps,
      missionManager,
      npcsByMap,
      defeatedTrainers,
      activeNpcCache,
      lookupMap,
      overworldRenderer,
      audioManager,
      saveCurrentGame,
      setLastVisitedPokecenter,
    } = ctx;

    const currentM = mapManager.getCurrentMap();
    if (!currentM) return;

    ctx.adjacentMapPrefetcher?.recordTransitionLookup(warp.targetMapId);

    let targetMapExists = mapManager.getMap(warp.targetMapId);
    if (!targetMapExists) {
      targetMapExists = await this.ensureMapAndNeighborsLoaded(ctx, warp.targetMapId);
    }
    if (!targetMapExists) {
      player.isMoving = false;
      player.progress = 0;
      setCutsceneLocked(false);
      BattleAudio.playMenuSound('CANCEL');
      overworldHUD.openDialogue(
        [
          'The way ahead is closed for construction!',
          'Workers and road crews are currently preparing this route. Please check back later!',
        ],
        '🚧 ROADBLOCK'
      );
      return;
    }

    if (!opts?.scripted && evaluateWarpProgressionGuards(ctx, currentM, warp)) {
      return;
    }
    if (!opts?.scripted) recordDigWarp(currentM, targetMapExists, warp);

    const previousMapId = currentM.id;
    const transitionConfig = mapManager.resolveWarpTransition(warp);

    player.isMoving = false;
    player.progress = 0;
    setCutsceneLocked(true);
    BattleAudio.playWarpSound(transitionConfig.soundCue);

    return overworldRenderer
      .playDoorwayFade(async () => {
        await this.ensureMapAndNeighborsLoaded(ctx, transitionConfig.targetMapId);
        const targetMap = mapManager.setCurrentMap(transitionConfig.targetMapId);
        resetStrengthActive(storyFlags);
        visitedMaps.add(targetMap.id);
        const landmark = resolveCurrentLandmark(targetMap.id);
        if (landmark) visitedMaps.add(landmark.id);
        missionManager.registerMapEntry(targetMap.id, storyFlags);
        if (targetMap.id === 'mount_moon_square') hideMountMoonSquareRockAndStone(ctx);
        this.resetMapNpcsToOrigin(ctx, targetMap.id);
        if (targetMap.id.endsWith('_poke_center')) {
          setLastVisitedPokecenter({
            mapId: targetMap.id,
            x: transitionConfig.landingX,
            y: Math.max(2, transitionConfig.landingY - 1),
          });
        }
        TwoPointWarpLinkRegistry.registerMapLinks(currentM);
        TwoPointWarpLinkRegistry.registerMapLinks(targetMap);
        TwoPointWarpLinkRegistry.applyTeleportPreservingPlayerState(player, transitionConfig);

        // Strictly await 100% texture hydration while transition veil is 100% black (BUGFIX-ASYNC-TILE-TEXTURE-FADE-SYNC-01)
        // Story changes first: they can swap in tiles the preload would otherwise miss.
        this.applyMapStoryMutations(ctx, targetMap);
        await overworldRenderer.ensureMapTilesLoaded(targetMap, lookupMap);
        overworldRenderer.renderMap(targetMap, lookupMap);
        overworldRenderer.evictDistantTileTextures(targetMap, lookupMap);
        mapManager.evictDistantMaps(targetMap.id, 16);
        activeNpcCache.evictMapsNotIn(mapManager.getProtectedMapIds(targetMap.id));
        this.syncMapOverworldItems(ctx, targetMap);
        overworldHUD.updateRouteName(targetMap.name);
        const roamerOnTarget = ctx.roamingManager?.getActiveRoamerOnRoute(targetMap.id);
        if (roamerOnTarget) overworldHUD.showRoamerAlert(roamerOnTarget.speciesId, targetMap.id);
        else overworldHUD.hideRoamerAlert();
        audioManager.playMapBgm(targetMap.id, 0.8);
        void ctx.adjacentMapPrefetcher?.prefetchAroundMap(targetMap.id);
      }, transitionConfig.fadeDurationMs)
      .then(() => {
        const isFastShipDisembark =
          previousMapId === 'fast_ship_1f' &&
          (transitionConfig.targetMapId === 'vermilion_port' || transitionConfig.targetMapId === 'olivine_port');
        if (!isFastShipDisembark) {
          setCutsceneLocked(false);
        }
        opts?.onArrive?.();

        // Save at home in New Bark Town upon returning from Hall of Fame (halloffame.asm / intro_menu.asm)
        if (previousMapId === 'hall_of_fame' && transitionConfig.targetMapId === 'new_bark_town') {
          saveCurrentGame();
        }

        // Clear temporary per-map-reload flag for Bill's Grandpa when leaving/re-entering
        if (previousMapId === 'bills_house' && transitionConfig.targetMapId !== 'bills_house') {
          storyFlags.delete(BILLS_GRANDPA_FLAGS.justShowedTemp);
        }
        // Clear temporary per-map-reload flags for ports when leaving/re-entering
        if (
          (previousMapId === 'vermilion_port' || previousMapId === 'olivine_port') &&
          transitionConfig.targetMapId !== previousMapId
        ) {
          storyFlags.delete('EVENT_TEMPORARY_UNTIL_MAP_RELOAD_1');
          storyFlags.delete('EVENT_TEMPORARY_UNTIL_MAP_RELOAD_2');
        }

        // maps/VermilionPort.asm & maps/OlivinePort.asm LeaveShipScript:
        // disembarking from fast_ship_1f lands on the door and walks 1 step UP onto the pier.
        if (isFastShipDisembark) {
          void runPortLeaveShipScript(transitionConfig.targetMapId, ctx);
          return;
        }

        // maps/MountMoon.asm scene 0: the rival battle starts on entry until it is won.
        if (this.runMapEntryScripts(ctx, transitionConfig.targetMapId)) {
          return;
        }

        // Trigger Prof. Elm's emergency Pokégear phone call upon stepping out of Mr. Pokémon's House with the Mystery Egg
        if (
          previousMapId === 'mr_pokemons_house' &&
          storyFlags.has('HAS_MYSTERY_EGG') &&
          !storyFlags.has('ELM_CALLED_ABOUT_THEFT')
        ) {
          storyFlags.add('ELM_CALLED_ABOUT_THEFT');
          BattleAudio.playOverworldSound('PHONE_RING');
          overworldHUD.openDialogue(
            [
              '📻 *BEEP! BEEP! Your POKéGEAR is ringing!*',
              `PROF. ELM: H-hello? ${ctx.playerName || 'GOLD'}? It's a disaster here at the LAB!`,
              'A red-haired boy broke in! Please bring that MYSTERY EGG back to NEW BARK TOWN when you can!',
            ],
            '📻 PROF. ELM (POKéGEAR)',
            () => {
              saveCurrentGame();
            }
          );
        } else if (
          storyFlags.has('has_rising_badge') &&
          !storyFlags.has('ELM_CALLED_MASTER_BALL')
        ) {
          storyFlags.add('ELM_CALLED_MASTER_BALL');
          BattleAudio.playOverworldSound('PHONE_RING');
          overworldHUD.openDialogue(
            [
              '📻 *BEEP! BEEP! Your POKéGEAR is ringing!*',
              `PROF. ELM: Hello! ${ctx.playerName || 'GOLD'}? I heard from CLAIR in BLACKTHORN CITY!`,
              'You conquered the DRAGON DEN and earned all 8 JOHTO BADGES!',
              'Please come see me at the LAB in NEW BARK TOWN. I have something special for you!',
            ],
            '📻 PROF. ELM (POKéGEAR)',
            () => {
              saveCurrentGame();
            }
          );
        } else {
          const box = ctx.boxManager?.getCurrentBox?.();
          const activeBoxCount = box ? box.pokemon.filter((p) => p !== null).length : 0;
          // Re-arm Bill's call once the box has room again
          if (activeBoxCount < 20) storyFlags.delete(BOX_FULL_FLAG);
          const isOutdoors = mapManager.isCurrentMapOutdoor?.() ?? false;
          const call = pickPokegearCall({ storyFlags, activeBoxCount, isOutdoors, currentMapId: mapManager.getCurrentMap()?.id, playerName: ctx.playerName });
          if (call) {
            storyFlags.add(call.flag);
            if (call.clearFlags) {
              for (const f of call.clearFlags) storyFlags.delete(f);
            }
            if (call.extraFlags) {
              for (const f of call.extraFlags) storyFlags.add(f);
            }
            BattleAudio.playOverworldSound('PHONE_RING');
            overworldHUD.openDialogue(call.pages, call.speaker, () => {
              saveCurrentGame();
            });
          } else if (isOutdoors && ctx.inventory) {
            const momPurchase = tryMomBuyItem(storyFlags, ctx.inventory, ctx.playerName || 'GOLD');
            if (momPurchase) {
              BattleAudio.playOverworldSound('PHONE_RING');
              overworldHUD.openDialogue(
                ['📻 *BEEP! BEEP! Your POKéGEAR is ringing!*', ...momPurchase.pages],
                '📻 MOM (POKéGEAR)',
                () => {
                  saveCurrentGame();
                }
              );
            }
          }
        }
      });
  }

  public static handleRuinsPuzzleSolve(
    ctx: OverworldTransitionContext,
    puzzleId: string
  ): void {
    const { storyFlags, overworldHUD, triggerCanvasEarthquake } = ctx;

    const normId = (puzzleId || 'kabuto').toLowerCase();
    storyFlags.add(`unown_awakened_${normId}`);
    storyFlags.add(`EVENT_SOLVED_${normId.toUpperCase()}_PUZZLE`);
    storyFlags.add('EVENT_MADE_UNOWN_APPEAR_IN_RUINS');

    // Trigger Screen shake tremor via delegate to preserve layer purity
    triggerCanvasEarthquake?.();
    BattleAudio.playWarpSound('CAVE_WARP');

    overworldHUD.openDialogue(
      [
        'The ancient stone tiles clicked perfectly into place!',
        'A rumbling tremor shakes the chamber!',
        'The stone floor collapsed beneath your feet!',
      ],
      '🏛️ RUINS OF ALPH',
      () => {
        void this.executeWarpTransition(
          ctx,
          {
            x: 4,
            y: 6,
            targetMapId: 'ruins_of_alph_inner_chamber',
            targetX: 10,
            targetY: 11,
          }
        );
      }
    );
  }

  public static async respawnAtLastPokecenter(
    ctx: OverworldTransitionContext,
    lastVisitedPokecenter: { mapId: string; x: number; y: number },
    audioManager: any,
    itemfinderHUD: any,
    healPlayerParty: (playAnim?: boolean) => void
  ): Promise<void> {
    const { mapManager, player, overworldRenderer, overworldHUD, playerParty, saveCurrentGame } = ctx;
    ctx.setCutsceneLocked(false);
    const lookupMap = (id: string) => mapManager.getMap(id);
    let respawnMapId = lastVisitedPokecenter.mapId;
    if (!mapManager.getMap(respawnMapId) && typeof mapManager.ensureMapLoaded === 'function') {
      await mapManager.ensureMapLoaded(respawnMapId);
    }
    if (!mapManager.getMap(respawnMapId)) {
      respawnMapId = 'new_bark_town';
      if (typeof mapManager.ensureMapLoaded === 'function') {
        await mapManager.ensureMapLoaded(respawnMapId);
      }
    }
    const respawnMap = mapManager.setCurrentMap(respawnMapId);
    resetStrengthActive(ctx.storyFlags); // HandleNewMap → ResetBikeFlags also runs after a whiteout
    player.x = player.targetX = player.renderX = lastVisitedPokecenter.x;
    player.y = player.targetY = player.renderY = lastVisitedPokecenter.y;
    player.direction = 'DOWN';
    player.isMoving = false;
    player.progress = 0;
    await overworldRenderer.ensureMapTilesLoaded(respawnMap, lookupMap);
    overworldRenderer.renderMap(respawnMap, lookupMap);
    OverworldWarpAndMapTransitionController.syncMapOverworldItems(ctx, respawnMap);
    overworldHUD.updateRouteName(respawnMap.name);
    audioManager.playMapBgm(respawnMap.id, 0.8);
    overworldHUD.show?.();
    itemfinderHUD.resume();
    healPlayerParty(false);
    await saveCurrentGame();
    if (respawnMap.id.endsWith('_poke_center')) {
      overworldHUD.playHealingAnimation?.(playerParty.length, () =>
        overworldHUD.showToast?.('💖 Your party was restored to full HP & PP at the Pokémon Center!')
      );
    } else {
      overworldHUD.playFieldRestAnimation?.(() =>
        overworldHUD.showToast?.('💖 Your party was restored to full HP & PP at home!')
      );
    }
  }
}
