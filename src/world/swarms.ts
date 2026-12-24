/**
 * @fileoverview swarms: the three original one-day swarms started by phone calls (pure data and state).
 * @module world/swarms
 * @role Swarm callers (Anthony, Arnie, Ralph), date-stamped swarm flags and the grass swarm tables
 * @exports SWARM_CALLERS, SwarmCallerDef, SwarmId, SWARM_CALL_CHANCE, swarmFlag, isSwarmActive, staleSwarmFlags, GrassSwarm, GRASS_SWARMS, getGrassSwarm
 * @layer world
 */

import type { WildEncounterSlot } from '../types/game';

export type SwarmId = 'DUNSPARCE' | 'YANMA' | 'QWILFISH';

export interface SwarmCallerDef {
  swarm: SwarmId;
  npcId: string;
  trainerId: string;
  /** The caller's own map: GetAvailableCallers never rings from the map the player stands on. */
  mapId: string;
  speaker: string;
  phoneSpeaker: string;
  phoneFlag: string;
  registerPages: string[];
  /** engine/phone/scripts/*.asm: the swarm call (data/phone/text/*_caller.asm). */
  callPages: (playerName: string) => string[];
  /** The map script's after-battle text while the swarm is on. */
  swarmTalkPages: string[];
}

/** PhoneScript_Random5 == 0 starts the swarm. */
export const SWARM_CALL_CHANCE = 1 / 5;

export const SWARM_CALLERS: readonly SwarmCallerDef[] = [
  {
    swarm: 'DUNSPARCE',
    npcId: 'hiker_anthony',
    trainerId: 'hiker_anthony',
    mapId: 'route_33',
    speaker: '🥾 HIKER ANTHONY',
    phoneSpeaker: '📻 ANTHONY (POKéGEAR)',
    phoneFlag: 'PHONE_HIKER_ANTHONY',
    registerPages: [
      "HIKER ANTHONY: We HIKERS are at our best in the mountains.",
      "I registered my phone number in your POKéGEAR!",
    ],
    callPages: (name) => [
      `ANTHONY: ${name}! It's mind-blowing!`,
      'I took a hike in DARK CAVE yesterday, see?',
      'Well, there were tons of DUNSPARCE around! You have to see it!',
      "I get this feeling that DUNSPARCE may be timid. I didn't see any where there are strong POKéMON.",
    ],
    swarmTalkPages: [
      'HIKER ANTHONY: Hey, did you get a DUNSPARCE?',
      "I caught one too. Take a look at it in the light. It's got a funny face!",
    ],
  },
  {
    swarm: 'YANMA',
    npcId: 'bug_catcher_arnie',
    trainerId: 'bug_catcher_arnie',
    mapId: 'route_35',
    speaker: '🐛 BUG CATCHER ARNIE',
    phoneSpeaker: '📻 ARNIE (POKéGEAR)',
    phoneFlag: 'PHONE_BUG_CATCHER_ARNIE',
    registerPages: [
      'BUG CATCHER ARNIE: My VENONAT won me the Bug-Catching Contest at the NATIONAL PARK.',
      "I registered my phone number in your POKéGEAR!",
    ],
    callPages: () => [
      'ARNIE: Boy, am I glad I caught you!',
      'A whole bunch of YANMA have appeared around ROUTE 35!',
      'You have to see this!',
    ],
    swarmTalkPages: ["BUG CATCHER ARNIE: Wow… Look at all those YANMA! I'm so blown away, I can't move."],
  },
  {
    swarm: 'QWILFISH',
    npcId: 'fisher_ralph',
    trainerId: 'fisher_ralph',
    mapId: 'route_32',
    speaker: '🎣 FISHER RALPH',
    phoneSpeaker: '📻 RALPH (POKéGEAR)',
    phoneFlag: 'PHONE_FISHER_RALPH',
    registerPages: [
      'FISHER RALPH: Fishing is a life-long passion. POKéMON are life-long friends!',
      "I registered my phone number in your POKéGEAR!",
    ],
    callPages: (name) => [
      'RALPH: Listen, I… Yowch!',
      'Uh, sorry! See, QWILFISH are biting like there is no tomorrow over here on ROUTE 32!',
      'Aiyee! Ouch! One jabbed me! Heh, they\'re some kind of feisty!',
      `${name}, you have to see this rare sight! Get ready to fish!`,
    ],
    swarmTalkPages: [
      "FISHER RALPH: One, two, three… Muahahaha, what a great haul! I'm done! Go ahead and catch as many as you can, kid!",
    ],
  },
];

const flagPrefix = (swarm: SwarmId): string => `ENGINE_${swarm}_SWARM:`;

/** The original clears the swarm flags when the day changes, so the flag carries its date. */
export function swarmFlag(swarm: SwarmId, today: Date = new Date()): string {
  return flagPrefix(swarm) + today.toDateString();
}

export function isSwarmActive(
  flags: ReadonlySet<string>,
  swarm: SwarmId,
  today: Date = new Date()
): boolean {
  return flags.has(swarmFlag(swarm, today));
}

/** Flags of this swarm left over from other days. */
export function staleSwarmFlags(
  flags: ReadonlySet<string>,
  swarm: SwarmId,
  today: Date = new Date()
): string[] {
  const prefix = flagPrefix(swarm);
  const current = swarmFlag(swarm, today);
  return [...flags].filter((f) => f.startsWith(prefix) && f !== current);
}

/** GrassWildmon slot probabilities (same weights as the normal map tables). */
const SLOT_WEIGHTS = [30, 30, 20, 10, 5, 4, 1];
const TIMES = ['MORNING', 'DAY', 'NIGHT'] as const;

type SlotList = readonly (readonly [level: number, speciesId: string])[];

function buildSlots(morning: SlotList, day: SlotList, night: SlotList): WildEncounterSlot[] {
  return [morning, day, night].flatMap((list, t) =>
    list.map(([level, speciesId], i) => ({
      speciesId,
      minLevel: level,
      maxLevel: level,
      weight: SLOT_WEIGHTS[i],
      timeOfDay: TIMES[t],
    }))
  );
}

const DUNSPARCE_SLOTS: SlotList = [
  [3, 'geodude'], [3, 'dunsparce'], [2, 'zubat'], [2, 'geodude'],
  [2, 'dunsparce'], [4, 'dunsparce'], [4, 'dunsparce'],
];

const yanmaSlots = (bird: string): SlotList => [
  [12, 'nidoranm'], [12, 'nidoranf'], [12, 'yanma'], [14, 'yanma'],
  [14, bird], [10, 'ditto'], [10, 'ditto'],
];

export interface GrassSwarm {
  swarm: SwarmId;
  mapId: string;
  /** Percent encounter rates from the swarm entry. */
  rates: { MORNING: number; DAY: number; NIGHT: number };
  slots: WildEncounterSlot[];
}

/** data/wild/swarm_grass.asm. swarm_water.asm is empty, so water encounters never change. */
export const GRASS_SWARMS: readonly GrassSwarm[] = [
  {
    swarm: 'DUNSPARCE',
    mapId: 'dark_cave_violet_entrance',
    rates: { MORNING: 4, DAY: 4, NIGHT: 4 },
    slots: buildSlots(DUNSPARCE_SLOTS, DUNSPARCE_SLOTS, DUNSPARCE_SLOTS),
  },
  {
    swarm: 'YANMA',
    mapId: 'route_35',
    rates: { MORNING: 10, DAY: 10, NIGHT: 10 },
    slots: buildSlots(yanmaSlots('pidgey'), yanmaSlots('pidgey'), yanmaSlots('hoothoot')),
  },
];

export function getGrassSwarm(
  mapId: string,
  flags: ReadonlySet<string> | undefined,
  today?: Date
): GrassSwarm | undefined {
  if (!flags) return undefined;
  return GRASS_SWARMS.find((s) => s.mapId === mapId && isSwarmActive(flags, s.swarm, today));
}
