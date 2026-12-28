/**
 * @fileoverview Olivine Port & Vermilion Port boarding scenes and Hall of Fame visibility helpers.
 * @module world/interactions/PortBoardingInteractions
 * @role Canonical S.S. Aqua port boarding coord_events, sailor scripts, and visibility rules
 * @exports isOlivinePortAfterHOF, hasSsTicketItem, getPortWeekdayRejection, handlePortWalkUpToShipStep, handleOlivinePortSailorAfterHOF, handlePortSailorAtGangway, OLIVINE_PORT_BOARDING_TEXT, VERMILION_PORT_BOARDING_TEXT
 * @layer world
 * @sections L1-25: Micro-Header & Imports | L26-85: Visibility, Ticket & Timetable | L86-210: Boarding Script Runner | L211-295: Coord Event & Talk Handlers
 */

import type { MapData } from '../../types/game';
import type { NpcInteractionHandler, OverworldTickerContext } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { ScriptedWalk, type ScriptedWalkScheduler } from '../ScriptedWalk';

export const PORT_FLAGS = {
  OLIVINE_BEFORE_HOF: 'EVENT_OLIVINE_PORT_SPRITES_BEFORE_HALL_OF_FAME',
  OLIVINE_AFTER_HOF: 'EVENT_OLIVINE_PORT_SPRITES_AFTER_HALL_OF_FAME',
  OLIVINE_GANGWAY: 'EVENT_OLIVINE_PORT_SAILOR_AT_GANGWAY',
  VERMILION_GANGWAY: 'EVENT_VERMILION_PORT_SAILOR_AT_GANGWAY',
  TEMP_NO_BOARD: 'EVENT_TEMPORARY_UNTIL_MAP_RELOAD_1',
  TEMP_BOARDING: 'EVENT_TEMPORARY_UNTIL_MAP_RELOAD_2',
  FIRST_TIME: 'EVENT_FAST_SHIP_FIRST_TIME',
} as const;

export const OLIVINE_PORT_BOARDING_TEXT = {
  getOnBoard: "We're departing soon. Please get on board.",
  cantBoard: "Sorry. You can't board now.",
  askBoard: ['Welcome to FAST SHIP S.S.AQUA.', 'Will you be boarding today?'],
  askTicket: 'May I see your S.S.TICKET?',
  comeAgain: 'We hope to see you again!',
  flashTicket: (playerName: string) => [`${playerName} flashed the S.S.TICKET.`, "That's it. Thank you!"],
  noTicket: (playerName: string) => [
    `${playerName} tried to show the S.S. TICKET…`,
    '…But no TICKET!',
    'Sorry! You may board only if you have an S.S.TICKET.',
  ],
  nextMonday: 'The FAST SHIP will sail next Monday.',
  nextFriday: 'The FAST SHIP will sail next Friday.',
  beforeHof: "We don't want you to fall into the sea, so you're not allowed in.",
} as const;

export const VERMILION_PORT_BOARDING_TEXT = {
  getOnBoard: "We're departing soon. Please get on board.",
  cantBoard: "Sorry. You can't board now.",
  askBoard: ['Welcome to FAST SHIP S.S.AQUA.', 'Will you be boarding today?'],
  askTicket: 'May I see your S.S.TICKET?',
  comeAgain: 'We hope to see you again!',
  flashTicket: (playerName: string) => [`${playerName} flashed the S.S.TICKET.`, "That's it. Thank you!"],
  noTicket: (playerName: string) => [
    `${playerName} tried to show the S.S. TICKET…`,
    '…But no TICKET!',
    'Sorry! You may board only if you have an S.S.TICKET.',
  ],
  nextWednesday: 'The FAST SHIP will sail on Wednesday.',
  nextSunday: 'The FAST SHIP will sail next Sunday.',
} as const;

/**
 * In `maps__HallOfFame.asm:37-38`:
 *   setevent EVENT_OLIVINE_PORT_SPRITES_BEFORE_HALL_OF_FAME
 *   clearevent EVENT_OLIVINE_PORT_SPRITES_AFTER_HALL_OF_FAME
 * Older saves may only have `hall_of_fame_inducted`.
 */
export function isOlivinePortAfterHOF(storyFlags: ReadonlySet<string>): boolean {
  if (storyFlags.has(PORT_FLAGS.OLIVINE_BEFORE_HOF)) return true;
  if (storyFlags.has('hall_of_fame_inducted')) return true;
  return false;
}

/**
 * Strict S.S. TICKET item check matching `checkitem S_S_TICKET` in
 * `maps__OlivinePort.asm:97` and `maps__VermilionPort.asm:99`.
 * Deliberately does NOT treat `hall_of_fame_inducted` alone as holding the ticket.
 */
export function hasSsTicketItem(
  inventory: { keyItems?: string[]; items?: Partial<Record<string, number>> } | undefined,
  storyFlags: ReadonlySet<string>
): boolean {
  const keyItems = inventory?.keyItems ?? [];
  return (
    keyItems.includes('ss-ticket') ||
    keyItems.includes('ss_ticket') ||
    keyItems.includes('S.S. TICKET') ||
    Boolean(inventory?.items?.['ss-ticket']) ||
    Boolean(inventory?.items?.['ss_ticket']) ||
    storyFlags.has('has_ss_ticket') ||
    storyFlags.has('EVENT_GOT_SS_TICKET')
  );
}

/**
 * Canonical weekday rejection message for `OlivinePort` and `VermilionPort`.
 * - Olivine (`maps__OlivinePort.asm:85-92`): before `EVENT_FAST_SHIP_FIRST_TIME`, sails any day.
 *   Afterward: Sun(0)/Sat(6) -> next Monday; Tue(2)/Wed(3)/Thu(4) -> next Friday; Mon(1)/Fri(5) -> sails.
 * - Vermilion (`maps__VermilionPort.asm:87-93`): always checks weekday.
 *   Mon(1)/Tue(2) -> on Wednesday; Thu(4)/Fri(5)/Sat(6) -> next Sunday; Sun(0)/Wed(3) -> sails.
 */
export function getPortWeekdayRejection(
  port: 'olivine' | 'vermilion',
  dayOfWeek: number,
  storyFlags: ReadonlySet<string>
): string | null {
  if (port === 'olivine') {
    if (!storyFlags.has(PORT_FLAGS.FIRST_TIME)) return null;
    if (dayOfWeek === 0 || dayOfWeek === 6) return OLIVINE_PORT_BOARDING_TEXT.nextMonday;
    if (dayOfWeek === 2 || dayOfWeek === 3 || dayOfWeek === 4) return OLIVINE_PORT_BOARDING_TEXT.nextFriday;
    return null;
  }
  if (dayOfWeek === 1 || dayOfWeek === 2) return VERMILION_PORT_BOARDING_TEXT.nextWednesday;
  if (dayOfWeek === 4 || dayOfWeek === 5 || dayOfWeek === 6) return VERMILION_PORT_BOARDING_TEXT.nextSunday;
  return null;
}

type PortStepCtx = Pick<
  OverworldTickerContext,
  | 'player'
  | 'mapManager'
  | 'storyFlags'
  | 'inventory'
  | 'gameClock'
  | 'playerName'
  | 'overworldHUD'
  | 'getActiveMapNpcs'
  | 'npcsByMap'
  | 'invalidateNpcCache'
  | 'setCutsceneLocked'
  | 'executeWarpTransition'
> & { schedule?: ScriptedWalkScheduler };

interface PortBoardingSpec {
  port: 'olivine' | 'vermilion';
  mapId: 'olivine_port' | 'vermilion_port';
  gangwayNpcId: string;
  gangwayFlag: string;
  doorY: number;
  sailorId: string;
  texts: typeof OLIVINE_PORT_BOARDING_TEXT | typeof VERMILION_PORT_BOARDING_TEXT;
}

const PORT_SPECS: Record<'olivine' | 'vermilion', PortBoardingSpec> = {
  olivine: {
    port: 'olivine',
    mapId: 'olivine_port',
    gangwayNpcId: 'olivine_port_sailor_0',
    gangwayFlag: PORT_FLAGS.OLIVINE_GANGWAY,
    doorY: 23,
    sailorId: 'olivine_port_sailor_2',
    texts: OLIVINE_PORT_BOARDING_TEXT,
  },
  vermilion: {
    port: 'vermilion',
    mapId: 'vermilion_port',
    gangwayNpcId: 'vermilion_port_sailor_0',
    gangwayFlag: PORT_FLAGS.VERMILION_GANGWAY,
    doorY: 17,
    sailorId: 'vermilion_port_sailor_1',
    texts: VERMILION_PORT_BOARDING_TEXT,
  },
};

function getDayOfWeek(ctx: { gameClock?: { getDayOfWeek?: () => number } }): number {
  return ctx.gameClock?.getDayOfWeek ? ctx.gameClock.getDayOfWeek() : new Date().getDay();
}

function findNpc(
  ctx: Pick<PortStepCtx, 'npcsByMap' | 'getActiveMapNpcs'>,
  mapId: string,
  npcId: string
): GridEntity | undefined {
  const active = ctx.getActiveMapNpcs?.(mapId) ?? [];
  return active.find((n) => n.id === npcId) ?? ctx.npcsByMap?.[mapId]?.find((n) => n.id === npcId);
}

function applyBoardingDestinationFlags(port: 'olivine' | 'vermilion', storyFlags: Set<string>): void {
  if (port === 'olivine') {
    storyFlags.add('port_barrier_cleared');
    storyFlags.add('ship_bound_vermilion');
    storyFlags.delete('ship_bound_olivine');
    storyFlags.delete('fast_ship_arrived_olivine');
    storyFlags.delete('fast_ship_arrived_vermilion');
  } else {
    storyFlags.add('ship_bound_olivine');
    storyFlags.delete('ship_bound_vermilion');
    storyFlags.delete('fast_ship_arrived_olivine');
    storyFlags.delete('fast_ship_arrived_vermilion');
  }
}

async function runMoveAway(
  ctx: PortStepCtx,
  schedule?: ScriptedWalkScheduler
): Promise<void> {
  const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
  await ScriptedWalk.walkPath(ctx.player, ['RIGHT'], {
    speed: ctx.gameClock?.playerSpeed,
    isWalkable,
    endDirection: 'LEFT',
    schedule,
  });
  ctx.setCutsceneLocked?.(false);
}

async function runApproachAndBoard(
  spec: PortBoardingSpec,
  approachSteps: Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'>,
  ctx: PortStepCtx,
  schedule?: ScriptedWalkScheduler
): Promise<void> {
  const isWalkable = ScriptedWalk.createWalkabilityCheck(ctx.mapManager);
  await ScriptedWalk.walkPath(ctx.player, approachSteps, {
    speed: ctx.gameClock?.playerSpeed,
    isWalkable,
    endDirection: 'DOWN',
    schedule,
  });

  ctx.overworldHUD.openDialogue([spec.texts.getOnBoard], '⚓ SAILOR', () => {
    void (async () => {
      const gangway = findNpc(ctx, spec.mapId, spec.gangwayNpcId);
      if (gangway) gangway.direction = 'DOWN';
      ctx.storyFlags.add(spec.gangwayFlag);
      ctx.invalidateNpcCache?.(spec.mapId);

      await ScriptedWalk.walkPath(ctx.player, ['DOWN'], {
        speed: ctx.gameClock?.playerSpeed,
        isWalkable,
        endDirection: 'DOWN',
        schedule,
      });

      ctx.storyFlags.delete(spec.gangwayFlag);
      ctx.invalidateNpcCache?.(spec.mapId);
      ctx.setCutsceneLocked?.(false);

      await ctx.executeWarpTransition({
        x: 7,
        y: spec.doorY,
        targetMapId: 'fast_ship_1f',
        targetX: 25,
        targetY: 1,
        direction: 'DOWN',
      });
    })();
  });
}

function startBoardingDialogue(
  spec: PortBoardingSpec,
  ctx: PortStepCtx,
  moveAwayOnReject: boolean,
  approachSteps: Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'>,
  options?: { schedule?: ScriptedWalkScheduler }
): void {
  const playerName = ctx.playerName || 'GOLD';
  const reject = (pages: string[]) => {
    ctx.overworldHUD.openDialogue(pages, '⚓ SAILOR', () => {
      if (moveAwayOnReject) {
        void runMoveAway(ctx, options?.schedule);
      } else {
        ctx.setCutsceneLocked?.(false);
      }
    });
  };

  const weekdayMsg = getPortWeekdayRejection(spec.port, getDayOfWeek(ctx), ctx.storyFlags);
  if (weekdayMsg) {
    reject([weekdayMsg]);
    return;
  }

  const onChoice = (choice: 'YES' | 'NO') => {
    if (choice !== 'YES') {
      reject([spec.texts.comeAgain]);
      return;
    }

    if (!hasSsTicketItem(ctx.inventory, ctx.storyFlags)) {
      reject([spec.texts.askTicket, ...spec.texts.noTicket(playerName)]);
      return;
    }

    ctx.overworldHUD.openDialogue(
      [spec.texts.askTicket, ...spec.texts.flashTicket(playerName)],
      '⚓ SAILOR',
      () => {
        ctx.storyFlags.add(PORT_FLAGS.TEMP_BOARDING);
        applyBoardingDestinationFlags(spec.port, ctx.storyFlags);
        void runApproachAndBoard(spec, approachSteps, ctx, options?.schedule);
      }
    );
  };

  if (ctx.overworldHUD.openChoiceDialogue) {
    ctx.overworldHUD.openChoiceDialogue([...spec.texts.askBoard], '⚓ SAILOR', onChoice, {
      defaultChoice: 'YES',
    });
  } else {
    ctx.overworldHUD.openDialogue([...spec.texts.askBoard], '⚓ SAILOR', () => onChoice('YES'));
  }
}

/**
 * `coord_event` handler for:
 * - `olivine_port` (7, 15): `OlivinePortWalkUpToShipScript` (`maps__OlivinePort.asm:74`)
 * - `vermilion_port` (7, 11): `VermilionPortWalkUpToShipScript` (`maps__VermilionPort.asm:77`)
 */
export function handlePortWalkUpToShipStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: PortStepCtx,
  options?: { schedule?: ScriptedWalkScheduler }
): boolean {
  let spec: PortBoardingSpec | null = null;
  let downSteps = 0;

  if (currentMap?.id === 'olivine_port' && coord.x === 7 && coord.y === 15) {
    if (!isOlivinePortAfterHOF(ctx.storyFlags)) return false;
    spec = PORT_SPECS.olivine;
    downSteps = 7; // (7,15) -> (7,22)
  } else if (currentMap?.id === 'vermilion_port' && coord.x === 7 && coord.y === 11) {
    spec = PORT_SPECS.vermilion;
    downSteps = 5; // (7,11) -> (7,16)
  }

  if (!spec) return false;
  if (
    ctx.storyFlags.has(PORT_FLAGS.TEMP_NO_BOARD) ||
    ctx.storyFlags.has(PORT_FLAGS.TEMP_BOARDING)
  ) {
    return false;
  }

  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'LEFT';
  const sailor = findNpc(ctx, spec.mapId, spec.sailorId);
  if (sailor) sailor.direction = 'RIGHT';
  ctx.setCutsceneLocked?.(true);

  const approachSteps = Array.from({ length: downSteps }, () => 'DOWN' as const);
  startBoardingDialogue(
    spec,
    ctx,
    true,
    approachSteps,
    options ?? (ctx.schedule ? { schedule: ctx.schedule } : undefined)
  );
  return true;
}

/**
 * Direct talk handler for `OLIVINEPORT_SAILOR3` (`olivine_port_sailor_2` at (6, 15))
 * matching `OlivinePortSailorAfterHOFScript` (`maps__OlivinePort.asm:142`).
 */
export const handleOlivinePortSailorAfterHOF: NpcInteractionHandler = (_targetNpc, _map, ctx) => {
  if (ctx.storyFlags.has(PORT_FLAGS.TEMP_NO_BOARD)) {
    ctx.openDialogue([OLIVINE_PORT_BOARDING_TEXT.cantBoard], '⚓ SAILOR');
    return true;
  }

  const downSteps = 8; // (7,14) -> (7,22)
  const approachSteps: Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> =
    ctx.player.direction === 'RIGHT'
      ? ['UP', 'RIGHT', 'RIGHT', ...Array.from({ length: downSteps }, () => 'DOWN' as const)]
      : ['RIGHT', ...Array.from({ length: downSteps }, () => 'DOWN' as const)];

  ctx.setCutsceneLocked?.(true);
  startBoardingDialogue(
    PORT_SPECS.olivine,
    {
      player: ctx.player,
      mapManager: ctx.mapManager,
      storyFlags: ctx.storyFlags,
      inventory: ctx.inventory,
      gameClock: ctx.gameClock,
      playerName: ctx.playerName,
      overworldHUD: {
        openDialogue: ctx.openDialogue,
        openChoiceDialogue: ctx.openChoiceDialogue,
      } as PortStepCtx['overworldHUD'],
      getActiveMapNpcs: (mapId) => ctx.npcsByMap[mapId] ?? [],
      npcsByMap: ctx.npcsByMap,
      setCutsceneLocked: ctx.setCutsceneLocked,
      executeWarpTransition: async (warp) => {
        ctx.executeWarpTransition?.(warp);
      },
    },
    false,
    approachSteps
  );
  return true;
};

/**
 * Direct talk handler for the gangway sailors (`olivine_port_sailor_0` at (7, 23),
 * `vermilion_port_sailor_0` at (7, 17)).
 */
export const handlePortSailorAtGangway: NpcInteractionHandler = (targetNpc, currentMap, ctx) => {
  const isVermilion = currentMap?.id === 'vermilion_port' || targetNpc.id === 'vermilion_port_sailor_0';
  const spec = isVermilion ? PORT_SPECS.vermilion : PORT_SPECS.olivine;

  if (ctx.storyFlags.has(PORT_FLAGS.TEMP_NO_BOARD)) {
    ctx.openDialogue([spec.texts.cantBoard], targetNpc.speaker || '⚓ SAILOR');
    return true;
  }

  ctx.setCutsceneLocked?.(true);
  void runApproachAndBoard(spec, [], {
    player: ctx.player,
    mapManager: ctx.mapManager,
    storyFlags: ctx.storyFlags,
    inventory: ctx.inventory,
    gameClock: ctx.gameClock,
    playerName: ctx.playerName,
    overworldHUD: {
      openDialogue: ctx.openDialogue,
      openChoiceDialogue: ctx.openChoiceDialogue,
    } as PortStepCtx['overworldHUD'],
    getActiveMapNpcs: (mapId) => ctx.npcsByMap[mapId] ?? [],
    npcsByMap: ctx.npcsByMap,
    setCutsceneLocked: ctx.setCutsceneLocked,
    executeWarpTransition: async (warp) => {
      ctx.executeWarpTransition?.(warp);
    },
  });
  return true;
};
