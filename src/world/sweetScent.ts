/**
 * @fileoverview SWEET SCENT as a field move, from the original engine/events/sweet_scent.asm
 * (SweetScentFromMenu, SweetScentEncounter) and engine/pokemon/mon_menu.asm (MonMenu_SweetScent).
 * The move always works: it prints "<MON> used SWEET SCENT!", then starts a wild battle from the
 * current map's table (the step rate only decides whether a table applies: 0 means none; Repel,
 * the grace steps and the Cleanse Tag do not count), or prints "Looks like there's nothing here…".
 * @module world/sweetScent
 * @exports SWEET_SCENT_MOVE_ID, rollSweetScentEncounter, useSweetScentFromParty
 * @layer world
 */

import type { MapData, PokemonInstance } from '../types/game';
import type { WildEncounterResult } from './MapManager';
import { MapEncounterAndSpatialLookup } from './map/MapEncounterAndSpatialLookup';
import { getGrassSwarm } from './swarms';

export const SWEET_SCENT_MOVE_ID = 'sweetscent';

type TimeOfDay = 'MORNING' | 'DAY' | 'NIGHT';

/**
 * One wild encounter for the tile the player stands on, or null where the original finds none
 * (not grass, cave floor or water; the rate for this time of day is 0; or the map has no table).
 */
export function rollSweetScentEncounter(opts: {
  map: MapData | null | undefined;
  tileType: number;
  timeOfDay: TimeOfDay;
  storyFlags?: ReadonlySet<string>;
  roamerSpeciesId?: string;
  isBugContestActive?: boolean;
  rng?: () => number;
}): WildEncounterResult | null {
  let map = opts.map;
  if (!map) return null;
  const swarm = getGrassSwarm(map.id, opts.storyFlags);
  if (swarm) map = { ...map, grassEncounters: swarm.slots, encounterRates: { ...map.encounterRates, grass: swarm.rates } };
  const rate = opts.tileType === 3 ? map.encounterRates?.water : map.encounterRates?.grass?.[opts.timeOfDay];
  if (rate === 0) return null;
  return MapEncounterAndSpatialLookup.rollWildEncounter({
    currentMap: map,
    tileType: opts.tileType,
    activeRoamerSpeciesId: opts.roamerSpeciesId,
    rng: opts.rng ?? Math.random,
    timeOfDay: opts.timeOfDay,
    repelStepsRemaining: 0,
    graceStepsRemaining: 0,
    stepsSinceGraceEnd: 0,
    pacingEnabled: false,
    graceStepsDefault: 0,
    getEncounterProbabilityForStep: () => 1,
    setGraceAndStepState: () => {},
    isBugContestActive: opts.isBugContestActive,
  });
}

/** The part of the game's field context SWEET SCENT needs. */
export interface UseSweetScentContext {
  getCurrentMap: () => MapData | null | undefined;
  getPlayerTileType: () => number;
  getTimeOfDay: () => TimeOfDay;
  storyFlags: ReadonlySet<string>;
  getRoamer?: () => { speciesId: string; pokemon: PokemonInstance } | undefined;
  isBugContestActive?: () => boolean;
  openDialogue: (pages: string[], speaker: string, onComplete: () => void) => void;
  /** Starts the wild battle (the game's triggerBattle). */
  startWildBattle: (wild: PokemonInstance, options: { isRoamer: boolean }) => unknown;
  createWild: (speciesId: string, level: number) => PokemonInstance;
}

/** SWEET SCENT chosen in the party menu. Always succeeds; the menu closes. */
export function useSweetScentFromParty(user: PokemonInstance, ctx: UseSweetScentContext, closeMenus: () => void): null {
  closeMenus();
  const speaker = user.nickname.toUpperCase();
  ctx.openDialogue([`${speaker} used SWEET SCENT!`], speaker, () => {
    const roamer = ctx.getRoamer?.();
    const encounter = rollSweetScentEncounter({
      map: ctx.getCurrentMap(),
      tileType: ctx.getPlayerTileType(),
      timeOfDay: ctx.getTimeOfDay(),
      storyFlags: ctx.storyFlags,
      roamerSpeciesId: roamer?.speciesId,
      isBugContestActive: ctx.isBugContestActive?.(),
    });
    if (!encounter) {
      ctx.openDialogue(["Looks like there's nothing here…"], speaker, () => {});
      return;
    }
    void ctx.startWildBattle(encounter.isRoamer && roamer ? roamer.pokemon : ctx.createWild(encounter.speciesId, encounter.level), { isRoamer: Boolean(encounter.isRoamer) });
  });
  return null;
}
