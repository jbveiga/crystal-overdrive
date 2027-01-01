/**
 * @fileoverview PokegearCalls: story-triggered incoming Pokégear phone calls (pure decision logic).
 * @module world/PokegearCalls
 * @role Decides which phone call (if any) rings after a map transition, with one-shot flags
 * @exports PokegearCall, BOX_FULL_FLAG, pickPokegearCall
 * @layer world
 * @sections L1-12: Header | L13-70: Call table | L71-90: Picker
 */

import {
  PHONE_CALLER_GIFTS,
  getCallerItemClearFlags,
  rollCallerGiftItem,
} from './phoneCallerGifts';
import {
  SWARM_CALLERS,
  SWARM_CALL_CHANCE,
  isSwarmActive,
  staleSwarmFlags,
  swarmFlag,
} from './swarms';
import { CAUGHT_POKERUS_FLAG, ELM_CALLED_POKERUS_FLAG } from '../core/pokerus';

export interface PokegearCall {
  /** Flag recorded when the call has rung (prevents repeats). */
  flag: string;
  speaker: string;
  pages: string[];
  /** Additional flags to add when the call rings (e.g. Wade/Wilton specific item variant). */
  extraFlags?: string[];
  /** Flags to clear when the call rings (e.g. previous Wade/Wilton item variant flags). */
  clearFlags?: string[];
}

export const BOX_FULL_FLAG = 'BILL_CALLED_BOX_FULL';
const BOX_CAPACITY = 20;
const ELM = '📻 PROF. ELM (POKéGEAR)';
const RING = '📻 *BEEP! BEEP! Your POKéGEAR is ringing!*';

/** Chance on a map transition that one registered gift caller rings (if eligible). */
export const CALLER_GIFT_CALL_CHANCE = 0.25;

export interface CallState {
  storyFlags: ReadonlySet<string>;
  /** Number of Pokémon in the active PC box, when known. */
  activeBoxCount?: number;
  /** Optional RNG for deterministic testing of caller gift rings. */
  rng?: () => number;
  /** Optional override for the per-transition caller ring chance (defaults to CALLER_GIFT_CALL_CHANCE). */
  callerChance?: number;
  /** Elm's Pokérus call only rings outdoors (SpecialCallOnlyWhenOutside). */
  isOutdoors?: boolean;
  /** The player's map: a swarm caller never rings from the map they are on. */
  currentMapId?: string;
  playerName?: string;
  /** Date a swarm is stamped with (defaults to now). */
  today?: Date;
}

/**
 * Returns the next call that should ring, or null. Conditions are legacy-safe: a call is skipped
 * once the story has already moved past the point it announces.
 */
export function pickPokegearCall(state: CallState): PokegearCall | null {
  const f = state.storyFlags;
  const player = state.playerName || 'GOLD';

  if (f.has('falkner_defeated') && !f.has('togepi_egg_received') && !f.has('ELM_CALLED_EGG_AIDE')) {
    return {
      flag: 'ELM_CALLED_EGG_AIDE',
      speaker: ELM,
      pages: [
        RING,
        `PROF. ELM: Hello, ${player}? I heard you beat FALKNER in VIOLET CITY!`,
        "My AIDE is waiting at the POKéMON CENTER in VIOLET CITY. He has something for you. Please go see him!",
      ],
    };
  }

  if (
    f.has('pryce_defeated') &&
    !f.has('fake_director_defeated') &&
    !f.has('radio_tower_liberated') &&
    !f.has('ELM_CALLED_RADIO_TOWER')
  ) {
    return {
      flag: 'ELM_CALLED_RADIO_TOWER',
      speaker: ELM,
      pages: [
        RING,
        `PROF. ELM: ${player}! Terrible news! TEAM ROCKET has seized the RADIO TOWER in GOLDENROD CITY!`,
        'They are broadcasting a signal to summon their boss! Please hurry to GOLDENROD CITY!',
      ],
    };
  }

  if (state.isOutdoors && f.has(CAUGHT_POKERUS_FLAG) && !f.has(ELM_CALLED_POKERUS_FLAG)) {
    return {
      flag: ELM_CALLED_POKERUS_FLAG,
      speaker: ELM,
      pages: [
        RING,
        `PROF. ELM: Hello, ${player}?`,
        'I discovered an odd thing.',
        "Apparently there's something called POKéRUS that infects POKéMON.",
        "Yes, it's like a virus, so it's called POKéRUS.",
        "It multiplies fast and infects other POKéMON too. But that's all.",
        "It doesn't seem to do anything, and it goes away over time.",
        "I guess it's nothing to worry about. Bye!",
      ],
    };
  }

  // Bill rings whenever the active box reaches capacity (and again after it has been freed up and refilled)
  if (f.has('PHONE_BILL') && (state.activeBoxCount ?? 0) >= BOX_CAPACITY && !f.has(BOX_FULL_FLAG)) {
    return {
      flag: BOX_FULL_FLAG,
      speaker: '📻 BILL (POKéGEAR)',
      pages: [
        RING,
        "BILL: Hi, it's BILL! Your POKéMON BOX is full now!",
        "Don't worry, I'll switch your PC to the next BOX. Just keep on catching 'em!",
      ],
    };
  }

  // Original phone caller gift rings (verified against .pokecrystal-ref/engine/phone/scripts/*.asm)
  const eligibleCallers = PHONE_CALLER_GIFTS.filter(
    (c) => f.has(c.phoneFlag) && !f.has(c.hasItemFlag)
  );
  const swarmCallers = SWARM_CALLERS.filter(
    (c) => f.has(c.phoneFlag) && c.mapId !== state.currentMapId
  );
  const callerCount = eligibleCallers.length + swarmCallers.length;
  if (callerCount === 0) {
    return null;
  }

  const rng = state.rng ?? Math.random;
  const ringChance = state.callerChance ?? CALLER_GIFT_CALL_CHANCE;
  if (rng() >= ringChance) {
    return null;
  }

  const callerIdx = Math.min(callerCount - 1, Math.floor(Math.max(0, rng()) * callerCount));
  if (callerIdx >= eligibleCallers.length) {
    const swarmCaller = swarmCallers[callerIdx - eligibleCallers.length];
    const today = state.today ?? new Date();
    // Otherwise it is only small talk, which is not modelled.
    if (isSwarmActive(f, swarmCaller.swarm, today) || rng() >= SWARM_CALL_CHANCE) {
      return null;
    }
    const stale = staleSwarmFlags(f, swarmCaller.swarm, today);
    return {
      flag: swarmFlag(swarmCaller.swarm, today),
      speaker: swarmCaller.phoneSpeaker,
      pages: [RING, ...swarmCaller.callPages(player)],
      ...(stale.length > 0 ? { clearFlags: stale } : {}),
    };
  }
  const caller = eligibleCallers[callerIdx];
  const giftChance =
    caller.gaveOnceFlag && f.has(caller.gaveOnceFlag)
      ? (caller.repeatGiftChance ?? caller.firstGiftChance)
      : caller.firstGiftChance;

  // Original order (tiffany.asm): family call, rematch ("wants to battle"), then the gift rolls. The gift roll is
  // drawn first and the others use 0-safe hits (draw >= 1 - p, same odds), which keeps seeded rng sequences stable.
  const hit = (p: number): boolean => rng() >= 1 - p;
  const gaveBefore = Boolean(caller.gaveOnceFlag && f.has(caller.gaveOnceFlag));
  let gift = rng() < giftChance;
  if (!gift && caller.retryRepeatRollOnMiss && !gaveBefore && caller.repeatGiftChance) {
    gift = rng() < caller.repeatGiftChance;
  }
  if (caller.familyCallChance && hit(caller.familyCallChance)) return null;
  if (caller.wantsBattleChance && hit(caller.wantsBattleChance)) return null;
  if (!gift) return null;

  const rolled = rollCallerGiftItem(caller, rng);
  const clearFlags = getCallerItemClearFlags(caller);
  const extraFlags = rolled.eventFlag ? [rolled.eventFlag] : undefined;

  return {
    flag: caller.hasItemFlag,
    speaker: caller.phoneSpeaker,
    pages: caller.foundItemPages,
    ...(clearFlags.length > 0 ? { clearFlags } : {}),
    ...(extraFlags ? { extraFlags } : {}),
  };
}
