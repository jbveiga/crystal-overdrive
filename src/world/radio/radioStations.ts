/**
 * @fileoverview The radio dial (`engine/pokegear/pokegear.asm` RadioChannels and AnimateTuningKnob):
 * which station each frequency carries, depending on place, time, cards and story.
 * @layer world
 */

import { KANTO_MAPS, LAKE_SIGNAL_MAPS, RUINS_MAPS } from './radioReception';

export type StationId =
  | 'oak' | 'pokedex' | 'music' | 'lucky' | 'buena' | 'unown'
  | 'places' | 'sing' | 'flute' | 'evolution' | 'rocket';

export interface RadioContext {
  mapId: string;
  hour: number;
  /** 0 = Sunday */
  weekday: number;
  date: Date;
  flags: Set<string>;
  badgeCount: number;
  caughtSpecies: Iterable<string>;
  save?: () => void;
  /** Called when the player tunes the dial to a station (or null for static). */
  onTune?: (stationId: StationId | null) => void;
}

/** The knob runs from 0 to 80 in steps of 2. */
export const KNOB_MAX = 80;
export const KNOB_STEP = 2;
export const frequencyOf = (knob: number): string => ((knob + 2) / 4).toFixed(1).padStart(4, '0');

export const hasRadioCard = (flags: Set<string>): boolean =>
  flags.has('has_radio_card') || flags.has('ENGINE_RADIO_CARD') || flags.has('HAS_RADIO_CARD');
const hasExpnCard = (flags: Set<string>): boolean => flags.has('has_expn_card') || flags.has('EVENT_GOT_EXPN_CARD');
/** Team Rocket holds the Radio Tower from the seventh badge until the Director is freed. */
export const rocketsInRadioTower = (flags: Set<string>): boolean => flags.has('pryce_defeated') && !flags.has('radio_tower_liberated');
/** The signal behind the Lake of Rage airs until the Mahogany hideout's generator is off. */
const rocketSignal = (flags: Set<string>): boolean =>
  !flags.has('rocket_base_generator_cleared') && !flags.has('EVENT_CLEARED_ROCKET_HIDEOUT');

export interface Station {
  id: StationId;
  /** Name shown on the Pokégear; Buena's show writes its own while it airs. */
  name: string;
}

const station = (id: StationId, name: string): Station => ({ id, name });

/** What the dial picks up at `knob`, or null for static. */
export function stationAt(knob: number, ctx: RadioContext): Station | null {
  const kanto = KANTO_MAPS.has(ctx.mapId);
  const takeover = !kanto && rocketsInRadioTower(ctx.flags);
  // Team Rocket broadcasts over every ordinary Johto station; the name on the dial stays.
  const aired = (id: StationId, name: string): Station => station(takeover ? 'rocket' : id, name);
  const kantoOnly = (id: StationId, name: string): Station | null =>
    kanto && hasExpnCard(ctx.flags) ? station(id, name) : null;

  switch (knob) {
    case 16: {
      if (kanto) return null;
      const morning = ctx.hour >= 4 && ctx.hour < 10;
      return morning ? aired('pokedex', 'POKéDEX Show') : aired('oak', "OAK's PKMN Talk");
    }
    case 28: return kanto ? null : aired('music', 'POKéMON Music');
    case 32: return kanto ? null : aired('lucky', 'Lucky Channel');
    case 40: return kanto ? null : aired('buena', takeover ? "BUENA'S PASSWORD" : '');
    case 52: return RUINS_MAPS.has(ctx.mapId) ? station('unown', '?????') : null;
    case 64: return kantoOnly('places', 'Places & People');
    case 72: return kantoOnly('sing', "Let's All Sing!");
    case 78: return kantoOnly('flute', 'POKé FLUTE');
    case 80: return rocketSignal(ctx.flags) && LAKE_SIGNAL_MAPS.has(ctx.mapId) ? station('evolution', '?????') : null;
    default: return null;
  }
}
