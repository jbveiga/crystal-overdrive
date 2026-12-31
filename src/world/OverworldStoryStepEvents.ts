/**
 * @fileoverview Step-triggered rival ambushes, Suicune sightings, and Slowpoke Well grunt intercept.
 * @module world/OverworldStoryStepEvents
 * @role Overworld Story Coord-Event Handler
 * @exports handleStoryAmbushAndSuicuneStep
 * @layer world
 */

import type { GridEntity } from './GridPhysics';
import type { MapData, TileCoord } from '../types/game';
import { canTriggerIndigoPlateauRival } from './IndigoPlateauRivalCutscene';

export function handleStoryAmbushAndSuicuneStep(
  coord: TileCoord,
  currentMap: MapData | null,
  ctx: any
): boolean {
  const {
    player,
    storyFlags,
    defeatedTrainers,
    getActiveMapNpcs,
    triggerSlowpokeWellGruntIntercept,
    triggerCherrygroveRivalAmbush,
    triggerAzaleaRivalAmbush,
    triggerOlivineRivalConfrontation,
    triggerIndigoPlateauRival,
    triggerCianwoodSuicuneAndEusine,
    triggerRoute42Suicune,
    triggerRoute36Suicune,
    triggerVermilionPortSuicune,
  } = ctx;

  // Passerby Rival 1 Ambush (Cherrygrove City East Exit)
  // Matches CherrygroveCity.asm coord_event (33,6) and (33,7)
  if (
    currentMap?.id === 'cherrygrove_city' &&
    coord.x === 33 &&
    (coord.y === 6 || coord.y === 7) &&
    storyFlags.has('HAS_MYSTERY_EGG') &&
    !storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')
  ) {
    player.isMoving = false;
    player.progress = 0;
    triggerCherrygroveRivalAmbush?.();
    return true;
  }

  // Azalea Town West Gate Rival 2 Ambush
  if (
    currentMap?.id === 'azalea_town' &&
    coord.x <= 4 &&
    (coord.y === 10 || coord.y === 11) &&
    (storyFlags.has('slowpoke_well_cleared') || storyFlags.has('bugsy_defeated')) &&
    !storyFlags.has('azalea_rival_defeated')
  ) {
    player.isMoving = false;
    player.progress = 0;
    triggerAzaleaRivalAmbush?.();
    return true;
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
    return true;
  }

  // Indigo Plateau PokéCenter 1F Mon/Wed Rival Battle (coord_event 16,4 / 17,4)
  if (
    currentMap?.id === 'indigo_plateau_poke_center' &&
    coord.y === 4 &&
    (coord.x === 16 || coord.x === 17) &&
    canTriggerIndigoPlateauRival(storyFlags) &&
    triggerIndigoPlateauRival
  ) {
    player.isMoving = false;
    player.progress = 0;
    triggerIndigoPlateauRival(coord.x);
    return true;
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
    return true;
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
    return true;
  }

  // Route 36 Suicune Sighting (Story Arc A; maps__Route36.asm coord_events at 20,7 and 22,7)
  if (
    !isSuicuneResolved &&
    currentMap?.id === 'route_36' &&
    ((coord.x === 20 && coord.y === 7) || (coord.x === 22 && coord.y === 7)) &&
    (storyFlags.has('sudowoodo_cleared') || storyFlags.has('EVENT_FOUGHT_SUDOWOODO')) &&
    (storyFlags.has('beasts_awakened') || storyFlags.has('EVENT_RELEASED_THE_BEASTS')) &&
    !storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36') &&
    triggerRoute36Suicune
  ) {
    triggerRoute36Suicune();
    return true;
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
    return true;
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
      return true;
    }
  }

  return false;
}
