/**
 * @fileoverview Builds the lazy RadioContext getter used by the Pokégear radio and field obstacle context.
 * @module radioContextFactory
 * @role Radio context binding
 * @exports createRadioContextGetter
 * @layer world
 */
import type { GridEntity } from '../GridPhysics';
import type { RadioContext, StationId } from './radioStations';
import { isNearSleepingSnorlax, isPokeFlutePlaying } from './radioEffects';

export interface RadioContextSources {
  getMapId: () => string | undefined;
  getFallbackMapId: () => string;
  getSimulatedHour: () => number | null | undefined;
  getDayOfWeek: () => RadioContext['weekday'];
  flags: RadioContext['flags'];
  getBadgeCount: () => number;
  caughtSpecies: RadioContext['caughtSpecies'];
  save: () => void;
  player: GridEntity;
  getSnorlax: (mapId: string) => GridEntity | undefined;
  closePokegear: () => void;
  wakeSnorlax: (snorlax: GridEntity) => void;
}

export function createRadioContextGetter(s: RadioContextSources): () => RadioContext {
  return () => ({
    mapId: s.getMapId() ?? s.getFallbackMapId(), hour: s.getSimulatedHour() ?? new Date().getHours(), weekday: s.getDayOfWeek(),
    date: new Date(), flags: s.flags, badgeCount: s.getBadgeCount(), caughtSpecies: s.caughtSpecies, save: s.save,
    onTune: (stationId: StationId | null) => {
      if (!isPokeFlutePlaying(stationId) || s.flags.has('snorlax_cleared') || s.flags.has('EVENT_FOUGHT_SNORLAX')) return;
      const mapId = s.getMapId() ?? '';
      const snorlax = s.getSnorlax(mapId);
      if (snorlax && isNearSleepingSnorlax(mapId, s.player.x, s.player.y, snorlax)) {
        s.closePokegear();
        s.wakeSnorlax(snorlax);
      }
    },
  });
}
