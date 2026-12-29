/**
 * @fileoverview MapClassificationAndWarpRules domain module implementation.
 * @module world/map/MapClassificationAndWarpRules
 * @role MapClassificationAndWarpRules Component
 * @exports isOutdoorMap, isCaveMap, isDungeonOrCaveMap
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-133: Implementation | L134-266: Handlers & Exports
 */

import type { Direction, MapData, WarpEvent, WarpSoundCue, WarpTransitionConfig } from '../../types/game';
import { isDigEnvironment } from './mapEnvironment';

/**
 * Checks whether a map ID represents an outdoor overworld environment (town, route, park, lake, etc.).
 */
export function isOutdoorMap(mapId: string): boolean {
  return [
    'new_bark_town',
    'route_29',
    'cherrygrove_city',
    'route_30',
    'route_31',
    'violet_city',
    'route_32',
    'ruins_of_alph_outside',
    'route_33',
    'azalea_town',
    'ilex_forest',
    'route_34',
    'goldenrod_city',
    'goldenrod_dept_store_roof',
    'route_35',
    'national_park',
    'route_36',
    'route_37',
    'ecruteak_city',
    'route_38',
    'route_39',
    'olivine_city',
    'route_40',
    'route_41',
    'cianwood_city',
    'route_42',
    'mahogany_town',
    'route_43',
    'lake_of_rage',
    'route_44',
    'blackthorn_city',
    'route_45',
    'route_46',
    'route_26',
    'route_27',
    'route_22',
    'route_23',
    'route_28',
    'silver_cave_outside',
    // Phase 13: Western & Central Kanto
    'pallet_town',
    'route_1',
    'viridian_city',
    'route_2',
    'pewter_city',
    'route_3',
    'mount_moon_square',
    'route_4',
    'cerulean_city',
    'route_24',
    'route_25',
    // Phase 14: Central & Eastern Kanto
    'route_5',
    'route_6',
    'vermilion_city',
    'vermilion_port',
    'olivine_port',
    'route_11',
    'route_9',
    'route_10_north',
    'route_10_south',
    'lavender_town',
    'route_8',
    'route_7',
    'celadon_city',
    // Phase 15: Southern Kanto, Saffron & Sea Routes
    'saffron_city',
    'route_16',
    'route_17',
    'route_18',
    'fuchsia_city',
    'route_12',
    'route_13',
    'route_14',
    'route_15',
    'route_19',
    'route_20',
    'cinnabar_island',
    'route_21',
  ].includes(mapId);
}

/**
 * Checks whether a map ID represents a cave, well, tunnel, or subterranean interior.
 */
export function isCaveMap(mapId: string): boolean {
  if (NOT_CAVE_ENVIRONMENT.has(mapId)) return false;
  return (
    mapId === 'ilex_forest' ||
    mapId.startsWith('mount_mortar') ||
    /cave|well|tunnel|burned_tower_b1f|whirl_island|ice_path|dragons_den|rock_tunnel|digletts_cave|mount_moon|victory_road|silver_cave|tohjo_falls/i.test(
      mapId
    )
  );
}

// Outdoor, gate and indoor maps whose ids match the cave pattern above (not `CAVE` in data/maps/maps.asm)
const NOT_CAVE_ENVIRONMENT = new Set([
  'silver_cave_outside',
  'silver_cave_poke_center',
  'mount_moon_square',
  'mount_moon_gift_shop',
  'victory_road_gate',
]);

/**
 * Whether the Dusk Ball counts a map as a cave: `CAVE` environment in data/maps/maps.asm.
 */
export function isDuskBallCave(mapId: string): boolean {
  return isCaveMap(mapId);
}

/**
 * Checks whether a map ID represents a cave or dungeon environment from data/maps/maps.asm
 * (`CAVE` or `DUNGEON`). Used with encounter tables to allow wild encounters on walkable floor tiles.
 */
export function isDungeonOrCaveMap(mapId: string): boolean {
  // Contradicts data/maps/maps.asm (RuinsOfAlphKabutoChamber is DUNGEON), pinned false by
  // tests/bugfixes/dungeonsAndInventoryFixes.test.ts:137 until that test receives a written exception.
  if (mapId === 'ruins_of_alph_kabuto_chamber') return false;
  return isCaveMap(mapId) || isDigEnvironment(mapId);
}

/**
 * Unified check for whether stepping on a tileType in a given map can roll a wild encounter.
 * Supports tall grass (2), surfing water (3), and walkable dungeon/forest floors (0).
 */
export function canTriggerWildEncounter(mapId: string, tileType: number): boolean {
  const isWater = tileType === 3;
  const isGrass = tileType === 2;
  const isDungeonFloor = tileType === 0 && isDungeonOrCaveMap(mapId);
  return isGrass || isWater || isDungeonFloor;
}

/**
 * Determines the required player direction to trigger a boundary or doorway warp in an indoor map.
 * - North doorway (warp.y <= 1): requires 'UP'
 * - South doorway (warp.y >= currentMap.height - 2): requires 'DOWN'
 * - West doorway (warp.x <= 1): requires 'LEFT'
 * - East doorway (warp.x >= currentMap.width - 2): requires 'RIGHT'
 * - Interior warps (stairs/holes): null (triggered from any direction)
 */
export function getRequiredWarpDirection(warp: WarpEvent, currentMap: MapData): Direction | null {
  // A direction set on the warp counts outdoors too: the S.S. Aqua gangways only board on a DOWN step,
  // so the walk off the ship passes up through them.
  if (warp.direction) return warp.direction;
  if (isOutdoorMap(currentMap.id)) return null;
  // Saffron Gym teleport pads (maps__SaffronGym.asm) fire on a step from any side, including the pads on the
  // outer wall columns and bottom row that the doorway rules below would only open from one direction.
  if (currentMap.id === 'saffron_gym' && warp.targetMapId === 'saffron_gym') return null;

  // Check lateral West/East doorway thresholds first when not on the top/bottom boundary row
  // Fixes Issue #50 & #61: horizontal gatehouses and day_care (10x8) have lateral warps at (0, 5) and (0, 6)
  // A doorway that could only be entered out of a wall is a stair or ladder (S.S. Aqua B1F stairs,
  // Victory Road (1,35)): it fires on the step, from any direction.
  const wallAt = (x: number) => {
    const t = currentMap.collisionGrid?.[warp.y * currentMap.width + x];
    return t !== undefined && t !== 0 && t !== 2 && t !== 3;
  };
  if (warp.x <= 1 && warp.y > 1 && warp.y < currentMap.height - 1) {
    const interiorStair = warp.x === 1 && !isOutdoorMap(warp.targetMapId) && !wallAt(warp.x - 1);
    return wallAt(warp.x + 1) || interiorStair ? null : 'LEFT';
  }
  if (warp.x >= currentMap.width - 2 && warp.y > 1 && warp.y < currentMap.height - 1) {
    const interiorStair = warp.x === currentMap.width - 2 && !isOutdoorMap(warp.targetMapId) && !wallAt(warp.x + 1);
    return wallAt(warp.x - 1) || interiorStair ? null : 'RIGHT';
  }

  // Check cardinal boundary edge thresholds on indoor/gate maps
  if (warp.y <= 1) {
    return 'UP';
  }
  // Stairs between interior floors can sit near the bottom of a map with open floor below them
  // (e.g. Sprout Tower 2F/3F at row 14 of 16). Those trigger from any direction, like all stairs.
  const rowBelow = (warp.y + 1) * currentMap.width + warp.x;
  const tileBelow = warp.y + 1 < currentMap.height ? currentMap.collisionGrid?.[rowBelow] : undefined;
  const isInteriorStair = !isOutdoorMap(warp.targetMapId) && (tileBelow === 0 || tileBelow === 2);
  if (!isInteriorStair && (warp.y >= currentMap.height - 2 || (warp.y >= currentMap.height - 3 && isOutdoorMap(warp.targetMapId)))) {
    return 'DOWN';
  }
  if (warp.x <= 1) {
    return 'LEFT';
  }
  if (warp.x >= currentMap.width - 2) {
    return 'RIGHT';
  }

  return null;
}

/**
 * Identifies whether a warp tile acts as an authentic GBC exit carpet (COLL_WARP_CARPET_DOWN).
 * In indoor maps, entrance/exit carpets are situated at the bottom doorway threshold.
 */
export function isCarpetWarp(warp: WarpEvent, currentMap: MapData): boolean {
  if (isOutdoorMap(currentMap.id)) return false;
  if ((warp.x <= 1 || warp.x >= currentMap.width - 2) && warp.y > 1 && warp.y < currentMap.height - 1) {
    return false;
  }
  return warp.y >= currentMap.height - 2 || (warp.y >= currentMap.height - 3 && isOutdoorMap(warp.targetMapId));
}


/**
 * Resolves canonical building/cave/stair transition configuration adhering to pret/pokecrystal:
 * - Exiting to overworld spawns 1 tile in front of the door (targetX, targetY + 1) facing DOWN,
 *   or on the north apron (targetX, targetY - 1) facing UP for North gate exits
 * - Entering indoor spawns at door facing UP
 * - Selects authentic sound cues (DOOR_ENTER, DOOR_EXIT, STAIRS_STEP, CAVE_WARP)
 * - Enforces 160ms/160ms transition pacing
 */
export function resolveWarpTransition(
  warp: WarpEvent,
  currentMap: MapData,
  targetMap?: MapData
): WarpTransitionConfig {
  const currentOutdoor = isOutdoorMap(currentMap.id);
  const targetOutdoor = isOutdoorMap(warp.targetMapId);
  const isEnteringIndoor = currentOutdoor && !targetOutdoor;
  const isExitingToOverworld = !currentOutdoor && targetOutdoor;
  // Ilex Forest is a CAVE environment but an outdoor map here: its gate warps keep the door landing.
  const isCave =
    (isCaveMap(currentMap.id) && !currentOutdoor) || (isCaveMap(warp.targetMapId) && !targetOutdoor);
  const isStairs = !isCave && !isEnteringIndoor && !isExitingToOverworld;

  let soundCue: WarpSoundCue = 'DOOR_ENTER';
  if (isCave) {
    soundCue = 'CAVE_WARP';
  } else if (isStairs) {
    soundCue = 'STAIRS_STEP';
  } else if (isExitingToOverworld) {
    soundCue = 'DOOR_EXIT';
  } else if (isEnteringIndoor) {
    soundCue = 'DOOR_ENTER';
  }

  let landingX = warp.targetX;
  let landingY = warp.targetY;
  let landingFacing: Direction = 'DOWN';

  if (warp.direction) {
    landingFacing = warp.direction;
  } else if (isCave) {
    landingFacing = 'DOWN';
  } else if (isExitingToOverworld) {
    // Fast Ship LeaveShipScript (`maps__VermilionPort.asm`, `maps__OlivinePort.asm`)
    // spawns on the ship door (`(7,17)` / `(7,23)`) and animates 1 step UP onto the pier.
    const isFastShipDisembark =
      currentMap.id === 'fast_ship_1f' &&
      (warp.targetMapId === 'vermilion_port' || warp.targetMapId === 'olivine_port');
    if (isFastShipDisembark) {
      landingFacing = 'UP';
    } else if (warp.y <= 1) {
      // Cardinal Doorstep Landings for Gatehouses & Buildings:
      landingFacing = 'UP';
      const isDoorTile = targetMap
        ? targetMap.warps?.some((w) => w.x === warp.targetX && w.y === warp.targetY) ?? true
        : true;
      if (isDoorTile) {
        landingY = Math.max(0, warp.targetY - 1);
      }
    } else if (warp.x <= 1) {
      landingFacing = 'LEFT';
      const isDoorTile = targetMap
        ? targetMap.warps?.some((w) => w.x === warp.targetX && w.y === warp.targetY) ?? true
        : true;
      if (isDoorTile) {
        landingX = Math.max(0, warp.targetX - 1);
      }
    } else if (warp.x >= currentMap.width - 2) {
      landingFacing = 'RIGHT';
      const isDoorTile = targetMap
        ? targetMap.warps?.some((w) => w.x === warp.targetX && w.y === warp.targetY) ?? true
        : true;
      if (isDoorTile) {
        landingX = warp.targetX + 1;
      }
    } else {
      // Standard South doorway exit
      landingFacing = 'DOWN';
      const isDoorTile = targetMap
        ? targetMap.warps?.some((w) => w.x === warp.targetX && w.y === warp.targetY) ?? true
        : true;
      if (isDoorTile) {
        landingY = warp.targetY + 1;
      }
    }
  } else if (isEnteringIndoor) {
    landingFacing = 'UP';
  } else if (isStairs) {
    landingFacing = warp.targetY <= 1 ? 'DOWN' : 'UP';
  }

  return {
    previousMapId: currentMap.id,
    targetMapId: warp.targetMapId,
    isEnteringIndoor,
    isExitingToOverworld,
    isStairs,
    isCave,
    landingX,
    landingY,
    landingFacing,
    soundCue,
    fadeDurationMs: 160,
  };
}
