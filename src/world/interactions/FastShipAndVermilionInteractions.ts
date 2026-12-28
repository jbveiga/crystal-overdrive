/**
 * @fileoverview FastShipAndVermilionInteractions domain module implementation.
 * @module world/interactions/FastShipAndVermilionInteractions
 * @role S.S. Aqua Fast Ship & Vermilion City Interactions Component
 * @exports getFastShipAndVermilionInteractions, handlePortSailorGuard, handleFastShipSailorExit, handleFastShipCabinRest, handleFastShipGrandpa, handleFastShipGranddaughter, handleFastShipCaptain, handleVermilionPortSailor, handleSleepingSnorlax, evaluateFastShipWarp, runPortLeaveShipScript, PORT_LEAVE_SHIP_FLAGS
 * @layer world
 * @sections L1-35: Micro-Header & Imports | L36-95: Port Guard & Sailor Exit | L96-180: Cabin Rest & Grandpa Quest | L181-255: Vermilion Lore & Snorlax | L256-340: Dynamic Warp Gate Evaluator & Registrations
 */

import type {
  NpcInteractionHandler,
  NpcInteractionRegistration,
} from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { ScriptedWalk, type ScriptedWalkScheduler } from '../ScriptedWalk';
import { BattleAudio } from '../../audio/BattleAudio';
import {
  handleOlivinePortSailorAfterHOF,
  handlePortSailorAtGangway,
} from './PortBoardingInteractions';

/**
 * Checks whether the player holds a valid S.S. Ticket in keyItems, items, or story flags.
 */
export function hasValidSsTicket(ctx: {
  inventory: { keyItems?: string[]; items?: Partial<Record<string, number>> };
  storyFlags: ReadonlySet<string>;
}): boolean {
  return (
    (ctx.inventory.keyItems || []).includes('ss-ticket') ||
    (ctx.inventory.keyItems || []).includes('ss_ticket') ||
    (ctx.inventory.keyItems || []).includes('S.S. TICKET') ||
    Boolean(ctx.inventory.items?.['ss-ticket']) ||
    Boolean(ctx.inventory.items?.['ss_ticket']) ||
    ctx.storyFlags.has('has_ss_ticket') ||
    ctx.storyFlags.has('hall_of_fame_inducted') ||
    ctx.storyFlags.has('EVENT_GOT_SS_TICKET')
  );
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** S.S. AQUA timetable (appendix A.2): departs Olivine on Mon/Fri and Vermilion on Sun/Wed. */
export const SS_AQUA_DEPARTURES: Record<'olivine' | 'vermilion', number[]> = { olivine: [1, 5], vermilion: [0, 3] };
export function ssAquaDepartsToday(port: 'olivine' | 'vermilion', day: number): boolean {
  return SS_AQUA_DEPARTURES[port].includes(day);
}
export function ssAquaScheduleMessage(port: 'olivine' | 'vermilion'): string[] {
  const days = SS_AQUA_DEPARTURES[port].map((d) => DAY_NAMES[d]).join(' and ');
  const name = port === 'olivine' ? 'OLIVINE' : 'VERMILION';
  return [`SAILOR: FAST SHIP S.S. AQUA only sails from ${name} PORT on ${days}.`, 'Please come back on one of those days!'];
}
const todayIndex = (ctx: { gameClock?: { getDayOfWeek?: () => number } }): number =>
  ctx.gameClock?.getDayOfWeek ? ctx.gameClock.getDayOfWeek() : new Date().getDay();

/**
 * 1. Olivine Port Sailor Guard (S.S. Ticket Verification & Pier Passage)
 */
export const handlePortSailorGuard: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  if (!hasValidSsTicket(ctx)) {
    ctx.openDialogue(
      [
        "SAILOR: We don't want you to fall into the sea, so you're not allowed onto the pier without an S.S. TICKET!",
        'Only certified trainers who have conquered the JOHTO LEAGUE receive a ticket from PROF. ELM.',
      ],
      targetNpc.speaker || '⚓ SAILOR'
    );
    return true;
  }

  if (!ssAquaDepartsToday('olivine', todayIndex(ctx as any))) {
    ctx.openDialogue(ssAquaScheduleMessage('olivine'), targetNpc.speaker || '⚓ SAILOR');
    return true;
  }

  // Clear barrier and welcome player
  targetNpc.x = 6;
  if (targetNpc.originX !== undefined) targetNpc.originX = 6;
  ctx.storyFlags.add('port_barrier_cleared');
  ctx.storyFlags.add('ship_bound_vermilion');
  ctx.storyFlags.delete('ship_bound_olivine');

  ctx.openDialogue(
    [
      'SAILOR: Welcome aboard the FAST SHIP S.S. AQUA!',
      'Your S.S. TICKET is confirmed! Please proceed down the gangway ahead to board the ship.',
    ],
    targetNpc.speaker || '⚓ SAILOR'
  );
  return true;
};

/**
 * 2. Fast Ship Sailor Exit / Gangway Attendant
 */
export const handleFastShipSailorExit: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  const boundToOlivine = ctx.storyFlags.has('ship_bound_olivine');
  const hasArrived = boundToOlivine
    ? ctx.storyFlags.has('fast_ship_arrived_olivine')
    : (ctx.storyFlags.has('fast_ship_arrived_vermilion') || ctx.storyFlags.has('EVENT_FAST_SHIP_ARRIVED_VERMILION'));

  const destCity = boundToOlivine ? 'OLIVINE CITY' : 'VERMILION CITY';
  const regionName = boundToOlivine ? 'JOHTO' : 'KANTO';

  if (!hasArrived) {
    ctx.openDialogue(
      [
        `SAILOR: FAST SHIP S.S. AQUA is en route to ${destCity}.`,
        'We will make an announcement when we arrive. Feel free to relax in your cabin or explore the deck!',
      ],
      targetNpc.speaker || '⚓ SAILOR'
    );
    return true;
  }

  ctx.openDialogue(
    [
      `SAILOR: FAST SHIP S.S. AQUA has arrived in ${destCity}.`,
      `Have a wonderful time in ${regionName}! Watch your step as you disembark.`,
    ],
    targetNpc.speaker || '⚓ SAILOR'
  );
  return true;
};

/** `checkevent EVENT_FAST_SHIP_FOUND_GIRL` / `EVENT_FAST_SHIP_FIRST_TIME` of FastShipBed. */
export function fastShipBedCanArrive(flags: ReadonlySet<string>): boolean {
  return (
    flags.has('EVENT_FAST_SHIP_FIRST_TIME') ||
    flags.has('EVENT_FAST_SHIP_FOUND_GIRL') ||
    flags.has('granddaughter_returned') ||
    flags.has('got_metal_coat')
  );
}

/**
 * 3. Fast Ship Cabin SW Rest (Field Rest, Party Healing & Arrival Trigger)
 */
export const handleFastShipCabinRest: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  ctx.openDialogue(
    ['A comfortable ship cabin bed. Time for a quick rest!'],
    targetNpc.speaker || '🛏️ CABIN BED',
    () => {
      ctx.healPlayerParty(false);
      if (ctx.playerParty) {
        for (const p of ctx.playerParty) {
          p.currentHp = p.stats.hp;
          p.status = undefined;
          if (p.moves) {
            for (const m of p.moves) {
              m.currentPp = m.maxPp;
            }
          }
        }
      }
      ctx.saveCurrentGame?.();
      BattleAudio.playMenuSound('HEAL');

      const boundToOlivine = ctx.storyFlags.has('ship_bound_olivine');
      const isAlreadyArrived = boundToOlivine
        ? ctx.storyFlags.has('fast_ship_arrived_olivine')
        : (ctx.storyFlags.has('fast_ship_arrived_vermilion') || ctx.storyFlags.has('EVENT_FAST_SHIP_ARRIVED_VERMILION'));

      const onDone = () => {
        ctx.showToast?.('Your Pokémon were fully restored!');
        // FastShipBed (`maps__FastShipCabins_SW_SSW_NW.asm:82-87`): already arrived does nothing; otherwise
        // arrive if EVENT_FAST_SHIP_FOUND_GIRL (coat handed over) or EVENT_FAST_SHIP_FIRST_TIME (not the first trip).
        if (!isAlreadyArrived && fastShipBedCanArrive(ctx.storyFlags)) {
          if (boundToOlivine) {
            ctx.storyFlags.add('fast_ship_arrived_olivine');
            ctx.openDialogue(
              [
                'DING-DONG!',
                'FAST SHIP S.S. AQUA has arrived in OLIVINE CITY, JOHTO!',
              ],
              '📢 SHIP ANNOUNCER'
            );
          } else {
            ctx.storyFlags.add('fast_ship_arrived_vermilion');
            ctx.storyFlags.add('EVENT_FAST_SHIP_ARRIVED_VERMILION');
            ctx.openDialogue(
              [
                'DING-DONG!',
                'FAST SHIP S.S. AQUA has arrived in VERMILION CITY, KANTO!',
              ],
              '📢 SHIP ANNOUNCER'
            );
          }
        }
      };

      if (ctx.playFieldRestAnimation) {
        ctx.playFieldRestAnimation(onDone);
      } else {
        onDone();
      }
    }
  );
  return true;
};

/**
 * 4. Fast Ship Grandpa Quest (Lost Granddaughter Search & Metal Coat Reward)
 */
export const handleFastShipGrandpa: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  const granddaughterFound =
    ctx.storyFlags.has('granddaughter_found') ||
    ctx.storyFlags.has('granddaughter_returned');

  if (!granddaughterFound) {
    ctx.openDialogue(
      [
        'Oh dear, oh dear! Where did my little granddaughter wander off to?',
        'She was right beside me a moment ago! Please help an old man find her on this huge ship!',
      ],
      targetNpc.speaker || '👴 WORRIED GENTLEMAN'
    );
    return true;
  }

  if (!ctx.storyFlags.has('got_metal_coat')) {
    ctx.openDialogue(
      [
        'Ah! My granddaughter is safe! Thank you so much, young trainer!',
        'I was so worried about her. Please take this as a token of my gratitude!',
      ],
      targetNpc.speaker || '👴 WORRIED GENTLEMAN',
      () => {
        ctx.storyFlags.add('got_metal_coat');
        ctx.storyFlags.add('granddaughter_returned');

        // Award exactly once via addOverworldItemToInventory only
        if (ctx.addOverworldItemToInventory) {
          ctx.addOverworldItemToInventory('metal_coat');
        } else {
          if (!ctx.inventory.items) ctx.inventory.items = {};
          ctx.inventory.items['metal-coat'] = (ctx.inventory.items['metal-coat'] || 0) + 1;
        }

        const boundToOlivine = ctx.storyFlags.has('ship_bound_olivine');
        if (boundToOlivine) {
          ctx.storyFlags.add('fast_ship_arrived_olivine');
        } else {
          ctx.storyFlags.add('fast_ship_arrived_vermilion');
          ctx.storyFlags.add('EVENT_FAST_SHIP_ARRIVED_VERMILION');
        }
        ctx.saveCurrentGame?.();

        BattleAudio.playOverworldSound('KEY_ITEM');
        ctx.showToast?.('Received METAL COAT from Grandpa!');

        // Ship PA arrival chime
        const dest = boundToOlivine ? 'OLIVINE CITY, JOHTO' : 'VERMILION CITY, KANTO';
        ctx.openDialogue(
          [
            'DING-DONG!',
            `FAST SHIP S.S. AQUA has arrived in ${dest}!`,
          ],
          '📢 SHIP ANNOUNCER'
        );
      }
    );
    return true;
  }

  ctx.openDialogue(
    ['Thank you again for looking after my granddaughter! Have a wonderful trip!'],
    targetNpc.speaker || '👴 WORRIED GENTLEMAN'
  );
  return true;
};

/**
 * 5. Fast Ship Lost Granddaughter (Captain's Cabin / Cabin SE)
 */
export const handleFastShipGranddaughter: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  if (!ctx.storyFlags.has('granddaughter_found')) {
    ctx.openDialogue(
      [
        "I'm playing with the Captain!",
        "...Oh? Grandpa is worried about me? I'd better get back to our cabin right away!",
      ],
      targetNpc.speaker || '👧 LITTLE GIRL',
      () => {
        ctx.storyFlags.add('granddaughter_found');
        BattleAudio.playOverworldSound('FANFARE');
        ctx.showToast?.('Found Grandpa’s granddaughter!');
      }
    );
    return true;
  }

  ctx.openDialogue(
    ['Grandpa was so relieved! Thank you for finding me!'],
    targetNpc.speaker || '👧 LITTLE GIRL'
  );
  return true;
};

/**
 * 6. Fast Ship Captain
 */
export const handleFastShipCaptain: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  ctx.openDialogue(
    [
      'Ahoy! I was just keeping this little girl entertained while her grandfather was busy.',
      'Thanks for looking after her, trainer! S.S. AQUA is sailing smoothly on schedule.',
    ],
    targetNpc.speaker || '👨‍✈️ SHIP CAPTAIN'
  );
  return true;
};

/**
 * 7. Vermilion Port Sailor (Return Boarding to Olivine City)
 */
export const handleVermilionPortSailor: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  if (!hasValidSsTicket(ctx)) {
    ctx.openDialogue(
      ['SAILOR: You need an S.S. TICKET to board FAST SHIP S.S. AQUA!'],
      targetNpc.speaker || '⚓ SAILOR'
    );
    return true;
  }

  if (!ssAquaDepartsToday('vermilion', todayIndex(ctx as any))) {
    ctx.openDialogue(ssAquaScheduleMessage('vermilion'), targetNpc.speaker || '⚓ SAILOR');
    return true;
  }

  ctx.storyFlags.add('ship_bound_olivine');
  ctx.storyFlags.delete('ship_bound_vermilion');
  ctx.storyFlags.delete('fast_ship_arrived_olivine');
  ctx.storyFlags.delete('fast_ship_arrived_vermilion');

  ctx.openDialogue(
    [
      'SAILOR: Welcome to VERMILION PORT!',
      'FAST SHIP S.S. AQUA is preparing to sail for OLIVINE CITY in JOHTO.',
      'Please proceed down the gangway ahead to board the ship whenever you are ready!',
    ],
    targetNpc.speaker || '⚓ SAILOR'
  );
  return true;
};

import { handleSleepingSnorlaxAwakening } from './CeruleanPowerPlantAndMistyInteractions';

/**
 * 8. Sleeping Snorlax Diglett's Cave Obstacle
 */
export const handleSleepingSnorlax: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  return handleSleepingSnorlaxAwakening(targetNpc, ctx);
};

export interface FastShipWarpEvaluation {
  blocked: boolean;
  blockedMessages?: string[];
  blockedSpeaker?: string;
}

/**
 * Evaluates dynamic Fast Ship warps for exit gating, destination switching, and boarding tickets.
 */
export function evaluateFastShipWarp(
  currentMapId: string,
  warp: { x: number; y: number; targetMapId: string; targetX: number; targetY: number },
  storyFlags: Set<string>,
  inventory: { keyItems?: string[]; items?: Partial<Record<string, number>> },
  dayOfWeek: number = new Date().getDay()
): FastShipWarpEvaluation {
  // 1. Disembarking from Fast Ship 1F at (25, 1)
  if (currentMapId === 'fast_ship_1f' && warp.x === 25 && warp.y === 1) {
    const boundToOlivine = storyFlags.has('ship_bound_olivine');
    const isArrived = boundToOlivine
      ? storyFlags.has('fast_ship_arrived_olivine')
      : (storyFlags.has('fast_ship_arrived_vermilion') || storyFlags.has('EVENT_FAST_SHIP_ARRIVED_VERMILION'));

    const dest = boundToOlivine ? 'OLIVINE CITY' : 'VERMILION CITY';

    if (!isArrived) {
      return {
        blocked: true,
        blockedMessages: [
          `SAILOR: FAST SHIP S.S. AQUA is en route to ${dest}.`,
          'We will make an announcement when we arrive. Feel free to relax in your cabin or explore the deck!',
        ],
        blockedSpeaker: '⚓ SAILOR',
      };
    }

    // Set destination and flip state for next voyage.
    // Land on the ship door (`maps__FastShip1F.asm:73,86`); the port's LeaveShipScript
    // walks the player one step UP onto the pier (`(7, 16)` / `(7, 22)`).
    if (boundToOlivine) {
      warp.targetMapId = 'olivine_port';
      warp.targetX = 7;
      warp.targetY = 23;
      storyFlags.delete('fast_ship_arrived_olivine');
      storyFlags.delete('ship_bound_olivine');
      storyFlags.add('ship_bound_vermilion');
    } else {
      warp.targetMapId = 'vermilion_port';
      warp.targetX = 7;
      warp.targetY = 17;
      storyFlags.delete('fast_ship_arrived_vermilion');
      storyFlags.delete('EVENT_FAST_SHIP_ARRIVED_VERMILION');
      storyFlags.delete('ship_bound_vermilion');
      storyFlags.add('ship_bound_olivine');
    }
    return { blocked: false };
  }

  // 2. Boarding from Vermilion Port
  if (currentMapId === 'vermilion_port' && warp.targetMapId === 'fast_ship_1f') {
    if (!hasValidSsTicket({ inventory, storyFlags })) {
      return {
        blocked: true,
        blockedMessages: ['SAILOR: You need an S.S. TICKET to board FAST SHIP S.S. AQUA!'],
        blockedSpeaker: '⚓ SAILOR',
      };
    }
    if (!ssAquaDepartsToday('vermilion', dayOfWeek)) {
      return { blocked: true, blockedMessages: ssAquaScheduleMessage('vermilion'), blockedSpeaker: '⚓ SAILOR' };
    }
    storyFlags.add('ship_bound_olivine');
    storyFlags.delete('ship_bound_vermilion');
    storyFlags.delete('fast_ship_arrived_olivine');
    storyFlags.delete('fast_ship_arrived_vermilion');
    return { blocked: false };
  }

  // 3. Boarding from Olivine Port
  if (currentMapId === 'olivine_port' && warp.targetMapId === 'fast_ship_1f') {
    if (!ssAquaDepartsToday('olivine', dayOfWeek)) {
      return { blocked: true, blockedMessages: ssAquaScheduleMessage('olivine'), blockedSpeaker: '⚓ SAILOR' };
    }
    storyFlags.add('ship_bound_vermilion');
    storyFlags.delete('ship_bound_olivine');
    storyFlags.delete('fast_ship_arrived_olivine');
    storyFlags.delete('fast_ship_arrived_vermilion');
    return { blocked: false };
  }

  return { blocked: false };
}

export const PORT_LEAVE_SHIP_FLAGS = {
  vermilion: [
    'EVENT_FAST_SHIP_CABINS_SE_SSE_CAPTAINS_CABIN_TWIN_1',
    'EVENT_FAST_SHIP_CABINS_SE_SSE_GENTLEMAN',
    'EVENT_FAST_SHIP_PASSENGERS_FIRST_TRIP',
    'EVENT_FAST_SHIP_FIRST_TIME',
    'EVENT_TEMPORARY_UNTIL_MAP_RELOAD_1',
  ],
  olivine: [
    'EVENT_TEMPORARY_UNTIL_MAP_RELOAD_1',
  ],
} as const;

/**
 * Runs `VermilionPortLeaveShipScript` (`maps__VermilionPort.asm`) or
 * `OlivinePortLeaveShipScript` (`maps__OlivinePort.asm`):
 * walks the player one step UP from the ship door (`(7,17)` / `(7,23)`)
 * onto the pier (`(7,16)` / `(7,22)`) and applies the canonical arrival flags.
 */
export function runPortLeaveShipScript(
  targetMapId: string,
  ctx: {
    player: GridEntity;
    mapManager: { isWalkableInBounds?: (x: number, y: number) => boolean; isWalkable?: (x: number, y: number) => boolean };
    storyFlags: Set<string>;
    setCutsceneLocked?: (locked: boolean) => void;
    gameClock?: { playerSpeed?: number };
    saveCurrentGame?: () => void | Promise<void>;
  },
  options?: { schedule?: ScriptedWalkScheduler }
): Promise<boolean> | null {
  if (targetMapId !== 'vermilion_port' && targetMapId !== 'olivine_port') return null;
  const isVermilion = targetMapId === 'vermilion_port';
  const flagsToAdd = isVermilion ? PORT_LEAVE_SHIP_FLAGS.vermilion : PORT_LEAVE_SHIP_FLAGS.olivine;
  const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);

  return ScriptedWalk.withCutsceneLock(
    (locked) => ctx.setCutsceneLocked?.(locked),
    ctx.player,
    async () => {
      const walked = await ScriptedWalk.walkPath(ctx.player, ['UP'], {
        speed: ctx.gameClock?.playerSpeed,
        isWalkable,
        endDirection: 'UP',
        schedule: options?.schedule,
      });
      for (const flag of flagsToAdd) {
        ctx.storyFlags.add(flag);
      }
      if (isVermilion) {
        ctx.storyFlags.delete('EVENT_OLIVINE_PORT_PASSAGE_POKEFAN_M');
      }
      void ctx.saveCurrentGame?.();
      return walked;
    }
  );
}

/**
 * Returns all interaction registrations for S.S. Aqua and Vermilion City.
 */
export function getFastShipAndVermilionInteractions(): NpcInteractionRegistration[] {
  return [
    {
      actions: ['PORT_SAILOR_GUARD'],
      npcIds: ['port_sailor_guard'],
      handler: handlePortSailorGuard,
    },
    {
      actions: ['FAST_SHIP_SAILOR_EXIT'],
      npcIds: ['fast_ship_1f_sailor_0'],
      handler: handleFastShipSailorExit,
    },
    {
      actions: ['FAST_SHIP_CABIN_REST'],
      handler: handleFastShipCabinRest,
    },
    {
      actions: ['FAST_SHIP_GRANDPA', 'FAST_SHIP_GRANDPA_CABIN'],
      npcIds: [
        'fast_ship_1f_gentleman_3',
        'fast_ship_cabins_se_sse_captains_cabin_gentleman_cabin',
      ],
      handler: handleFastShipGrandpa,
    },
    {
      actions: ['FAST_SHIP_GRANDDAUGHTER', 'FAST_SHIP_GRANDDAUGHTER_CABIN'],
      npcIds: [
        'fast_ship_cabins_se_sse_captains_cabin_twin_2',
        'fast_ship_cabins_se_sse_captains_cabin_twin_cabin',
      ],
      handler: handleFastShipGranddaughter,
    },
    {
      actions: ['FAST_SHIP_CAPTAIN'],
      npcIds: ['fast_ship_cabins_se_sse_captains_cabin_gentleman_0'],
      handler: handleFastShipCaptain,
    },
    {
      actions: ['VERMILION_PORT_SAILOR'],
      npcIds: ['vermilion_port_sailor', 'vermilion_port_sailor_1'],
      handler: handleVermilionPortSailor,
    },
    {
      actions: ['OLIVINE_PORT_SAILOR_AFTER_HOF'],
      npcIds: ['olivine_port_sailor_2'],
      handler: handleOlivinePortSailorAfterHOF,
    },
    {
      actions: ['PORT_SAILOR_GANGWAY'],
      npcIds: ['olivine_port_sailor_0', 'vermilion_port_sailor_0'],
      handler: handlePortSailorAtGangway,
    },
    {
      actions: ['SNORLAX_OBSTACLE'],
      npcIds: ['vermilion_city_snorlax'],
      handler: handleSleepingSnorlax,
    },
    {
      actions: ['VERMILION_PORT_SUICUNE_EVENT'],
      npcIds: ['vermilion_port_suicune'],
      handler: (targetNpc, _map, ctx) => {
        if (typeof (ctx as any).triggerVermilionPortSuicune === 'function') {
          (ctx as any).triggerVermilionPortSuicune();
          return true;
        }
        BattleAudio.playCry('suicune');
        ctx.storyFlags.add('EVENT_SAW_SUICUNE_AT_VERMILION_PORT');
        ctx.openDialogue(
          [
            'SUICUNE: Gurr-oooh!',
            'SUICUNE leaps down from the pier, galloping gracefully across the ocean waves before disappearing toward the horizon!',
          ],
          targetNpc.speaker || '🌊 SUICUNE',
          () => {
            ctx.showToast?.('💎 Spotted Suicune at Vermilion Port!');
            if (_map) ctx.renderMap?.(_map);
          }
        );
        return true;
      },
    },
  ];
}
