import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/game';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import {
  handlePortWalkUpToShipStep,
  OLIVINE_PORT_BOARDING_TEXT,
  PORT_FLAGS,
  VERMILION_PORT_BOARDING_TEXT,
} from '../../src/world/interactions/PortBoardingInteractions';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import type { GridEntity } from '../../src/world/GridPhysics';

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const OLIVINE_PORT_ASM = read('scripts/pokecrystal_raw/maps__OlivinePort.asm');
const VERMILION_PORT_ASM = read('scripts/pokecrystal_raw/maps__VermilionPort.asm');
const OLIVINE_PORT_MAP: MapData = JSON.parse(read('public/assets/data/maps/olivine_port.json'));
const VERMILION_PORT_MAP: MapData = JSON.parse(read('public/assets/data/maps/vermilion_port.json'));

const instantSchedule = (cb: () => void) => {
  queueMicrotask(cb);
};

async function flushMicrotasks(ticks = 40): Promise<void> {
  for (let i = 0; i < ticks; i++) {
    await Promise.resolve();
  }
}

function makePortHarness(options: {
  map: MapData;
  startX: number;
  startY: number;
  dayOfWeek: number;
  storyFlags?: Iterable<string>;
  keyItems?: string[];
  choice?: 'YES' | 'NO';
}) {
  const storyFlags = new Set<string>(options.storyFlags ?? []);
  const npcsByMap = createNpcsByMap();
  const dialogueLog: string[][] = [];
  const warpedTo: any[] = [];
  const gangwaySeenHidden: boolean[] = [];

  const player: GridEntity = {
    id: 'player',
    x: options.startX,
    y: options.startY,
    renderX: options.startX,
    renderY: options.startY,
    direction: 'DOWN',
    isMoving: false,
    progress: 0,
    spriteType: 'player',
  };

  const getActiveMapNpcs = (mapId: string) =>
    (npcsByMap[mapId] ?? []).filter((n) => isNpcActiveForStoryFlags(n.id, storyFlags));

  const mapManager = {
    getCurrentMap: () => options.map,
    isWalkableInBounds: (x: number, y: number) =>
      x >= 0 && y >= 0 && x < options.map.width && y < options.map.height &&
      [0, 2].includes(options.map.collisionGrid[y * options.map.width + x]),
    isWalkable: (x: number, y: number) =>
      x >= 0 && y >= 0 && x < options.map.width && y < options.map.height &&
      [0, 2].includes(options.map.collisionGrid[y * options.map.width + x]),
  };

  let locked = false;
  const ctx: any = {
    player,
    playerName: 'GOLD',
    mapManager,
    storyFlags,
    inventory: { keyItems: options.keyItems ?? [], items: {} },
    gameClock: { getDayOfWeek: () => options.dayOfWeek, playerSpeed: 10 },
    npcsByMap,
    getActiveMapNpcs,
    invalidateNpcCache: () => {
      if (storyFlags.has(PORT_FLAGS.OLIVINE_GANGWAY) || storyFlags.has(PORT_FLAGS.VERMILION_GANGWAY)) {
        gangwaySeenHidden.push(true);
      }
    },
    setCutsceneLocked: (v: boolean) => {
      locked = v;
    },
    isCutsceneLocked: () => locked,
    executeWarpTransition: async (warp: any) => {
      warpedTo.push(warp);
    },
    overworldHUD: {
      openDialogue: (pages: string[], _speaker?: string, onComplete?: () => void) => {
        dialogueLog.push(pages);
        onComplete?.();
      },
      openChoiceDialogue: (
        pages: string[],
        _speaker: string | undefined,
        onSelect: (choice: 'YES' | 'NO') => void
      ) => {
        dialogueLog.push(pages);
        onSelect(options.choice ?? 'YES');
      },
    },
  };

  return {
    player,
    storyFlags,
    npcsByMap,
    getActiveMapNpcs,
    dialogueLog,
    warpedTo,
    gangwaySeenHidden,
    ctx,
    isLocked: () => locked,
  };
}

describe('Olivine Port & Vermilion Port boarding scenes (original parity)', () => {
  it('matches coord_events and gangway/boarding sailor coordinates in pokecrystal_raw', () => {
    expect(OLIVINE_PORT_ASM).toContain('coord_event  7, 15, SCENE_OLIVINEPORT_ASK_ENTER_SHIP, OlivinePortWalkUpToShipScript');
    expect(OLIVINE_PORT_ASM).toContain('object_event  7, 23, SPRITE_SAILOR, SPRITEMOVEDATA_STANDING_UP');
    expect(OLIVINE_PORT_ASM).toContain('object_event  7, 15, SPRITE_SAILOR, SPRITEMOVEDATA_STANDING_UP');
    expect(OLIVINE_PORT_ASM).toContain('object_event  6, 15, SPRITE_SAILOR, SPRITEMOVEDATA_STANDING_RIGHT');

    expect(VERMILION_PORT_ASM).toContain('coord_event  7, 11, SCENE_VERMILIONPORT_ASK_ENTER_SHIP, VermilionPortWalkUpToShipScript');
    expect(VERMILION_PORT_ASM).toContain('object_event  7, 17, SPRITE_SAILOR, SPRITEMOVEDATA_STANDING_UP');
    expect(VERMILION_PORT_ASM).toContain('object_event  6, 11, SPRITE_SAILOR, SPRITEMOVEDATA_STANDING_RIGHT');
    expect(VERMILION_PORT_ASM).toContain('object_event 11, 11, SPRITE_SUPER_NERD, SPRITEMOVEDATA_WALK_LEFT_RIGHT');
  });

  describe('Olivine Port NPC visibility', () => {
    it('shows BeforeHOF sailors & fishers before Hall of Fame and hides AfterHOF NPCs', () => {
      const npcs = createNpcsByMap().olivine_port;
      const visible = npcs
        .filter((n) => isNpcActiveForStoryFlags(n.id, new Set()))
        .map((n) => [n.id, n.x, n.y]);

      expect(visible).toEqual(
        expect.arrayContaining([
          ['olivine_port_sailor_0', 7, 23],
          ['port_sailor_guard', 7, 15],
          ['port_fisher_1', 4, 14],
          ['port_fisher_2', 13, 14],
        ])
      );
      expect(visible.length).toBe(4);
    });

    it('swaps to AfterHOF sailor, youngster, and cooltrainer_f after Hall of Fame, freeing (7,15)', () => {
      const flags = new Set(['hall_of_fame_inducted']);
      const npcs = createNpcsByMap().olivine_port;
      const visible = npcs
        .filter((n) => isNpcActiveForStoryFlags(n.id, flags))
        .map((n) => [n.id, n.x, n.y]);

      expect(visible).toEqual(
        expect.arrayContaining([
          ['olivine_port_sailor_0', 7, 23],
          ['olivine_port_sailor_2', 6, 15],
          ['olivine_port_youngster_5', 4, 15],
          ['olivine_port_cooltrainer_f_6', 11, 15],
        ])
      );
      expect(visible.length).toBe(4);
      expect(visible.some(([, x, y]) => x === 7 && y === 15)).toBe(false);
    });

    it('hides the gangway sailor while EVENT_OLIVINE_PORT_SAILOR_AT_GANGWAY is set', () => {
      const flags = new Set(['hall_of_fame_inducted', PORT_FLAGS.OLIVINE_GANGWAY]);
      expect(isNpcActiveForStoryFlags('olivine_port_sailor_0', flags)).toBe(false);
    });
  });

  describe('Olivine Port (7,15) boarding scene', () => {
    it('does not trigger before Hall of Fame', () => {
      const h = makePortHarness({
        map: OLIVINE_PORT_MAP,
        startX: 7,
        startY: 15,
        dayOfWeek: 1,
        storyFlags: [],
        keyItems: ['ss-ticket'],
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 15 }, OLIVINE_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(false);
      expect(h.dialogueLog).toHaveLength(0);
      expect(h.warpedTo).toHaveLength(0);
    });

    it.each([0, 1, 2, 3, 4, 5, 6])('boards on first trip regardless of weekday (%i)', async (day) => {
      const h = makePortHarness({
        map: OLIVINE_PORT_MAP,
        startX: 7,
        startY: 15,
        dayOfWeek: day,
        storyFlags: ['hall_of_fame_inducted'],
        keyItems: ['ss-ticket'],
        choice: 'YES',
      });

      const triggered = handlePortWalkUpToShipStep(
        { x: 7, y: 15 },
        OLIVINE_PORT_MAP,
        h.ctx,
        { schedule: instantSchedule }
      );
      expect(triggered).toBe(true);
      await flushMicrotasks();

      expect(h.player.x).toBe(7);
      expect(h.player.y).toBe(23);
      expect(h.warpedTo).toEqual([
        { x: 7, y: 23, targetMapId: 'fast_ship_1f', targetX: 25, targetY: 1, direction: 'DOWN' },
      ]);
      expect(h.storyFlags.has('port_barrier_cleared')).toBe(true);
      expect(h.storyFlags.has('ship_bound_vermilion')).toBe(true);
      expect(h.storyFlags.has(PORT_FLAGS.TEMP_BOARDING)).toBe(true);
      expect(h.storyFlags.has(PORT_FLAGS.OLIVINE_GANGWAY)).toBe(false);
      expect(h.gangwaySeenHidden.length).toBeGreaterThan(0);
      expect(h.isLocked()).toBe(false);
    });

    it.each([
      [0, OLIVINE_PORT_BOARDING_TEXT.nextMonday],
      [6, OLIVINE_PORT_BOARDING_TEXT.nextMonday],
      [2, OLIVINE_PORT_BOARDING_TEXT.nextFriday],
      [3, OLIVINE_PORT_BOARDING_TEXT.nextFriday],
      [4, OLIVINE_PORT_BOARDING_TEXT.nextFriday],
    ])('on repeat trip, rejects non-sailing day %i and moves player right facing left', async (day, expectedMsg) => {
      const h = makePortHarness({
        map: OLIVINE_PORT_MAP,
        startX: 7,
        startY: 15,
        dayOfWeek: day,
        storyFlags: ['hall_of_fame_inducted', PORT_FLAGS.FIRST_TIME],
        keyItems: ['ss-ticket'],
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 15 }, OLIVINE_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(true);
      await flushMicrotasks();

      expect(h.dialogueLog[0]).toEqual([expectedMsg]);
      expect(h.player.x).toBe(8);
      expect(h.player.y).toBe(15);
      expect(h.player.direction).toBe('LEFT');
      expect(h.warpedTo).toHaveLength(0);
      expect(h.isLocked()).toBe(false);
    });

    it('rejects player without S.S. TICKET (even after Hall of Fame) and moves right facing left', async () => {
      const h = makePortHarness({
        map: OLIVINE_PORT_MAP,
        startX: 7,
        startY: 15,
        dayOfWeek: 1,
        storyFlags: ['hall_of_fame_inducted', PORT_FLAGS.FIRST_TIME],
        keyItems: [],
        choice: 'YES',
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 15 }, OLIVINE_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(true);
      await flushMicrotasks();

      expect(h.dialogueLog.flat().join(' ')).toContain('But no TICKET!');
      expect(h.player.x).toBe(8);
      expect(h.player.y).toBe(15);
      expect(h.player.direction).toBe('LEFT');
      expect(h.warpedTo).toHaveLength(0);
    });

    it('steps player away when answering NO', async () => {
      const h = makePortHarness({
        map: OLIVINE_PORT_MAP,
        startX: 7,
        startY: 15,
        dayOfWeek: 1,
        storyFlags: ['hall_of_fame_inducted'],
        keyItems: ['ss-ticket'],
        choice: 'NO',
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 15 }, OLIVINE_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(true);
      await flushMicrotasks();

      expect(h.dialogueLog[1]).toEqual([OLIVINE_PORT_BOARDING_TEXT.comeAgain]);
      expect(h.player.x).toBe(8);
      expect(h.player.y).toBe(15);
      expect(h.player.direction).toBe('LEFT');
      expect(h.warpedTo).toHaveLength(0);
    });

    it.each([PORT_FLAGS.TEMP_NO_BOARD, PORT_FLAGS.TEMP_BOARDING])('skips coord event when %s is set', (tempFlag) => {
      const h = makePortHarness({
        map: OLIVINE_PORT_MAP,
        startX: 7,
        startY: 15,
        dayOfWeek: 1,
        storyFlags: ['hall_of_fame_inducted', tempFlag],
        keyItems: ['ss-ticket'],
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 15 }, OLIVINE_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(false);
    });
  });

  describe('Vermilion Port NPCs & (7,11) boarding scene', () => {
    it('places gangway sailor at (7,17), boarding sailor at (6,11), and leaves (8,11) clear', () => {
      const npcs = createNpcsByMap().vermilion_port;
      expect(npcs.find((n) => n.id === 'vermilion_port_sailor_0')).toMatchObject({ x: 7, y: 17, direction: 'UP' });
      expect(npcs.find((n) => n.id === 'vermilion_port_sailor_1')).toMatchObject({ x: 6, y: 11, direction: 'RIGHT' });
      expect(npcs.find((n) => n.id === 'vermilion_port_super_nerd_2')).toMatchObject({ x: 11, y: 11 });
      expect(npcs.some((n) => n.x === 8 && n.y === 11)).toBe(false);
      expect(
        isNpcActiveForStoryFlags('vermilion_port_sailor_0', new Set([PORT_FLAGS.VERMILION_GANGWAY]))
      ).toBe(false);
    });

    it.each([0, 3])('boards on sailing day %i (Sun/Wed) and warps to fast_ship_1f', async (day) => {
      const h = makePortHarness({
        map: VERMILION_PORT_MAP,
        startX: 7,
        startY: 11,
        dayOfWeek: day,
        keyItems: ['ss-ticket'],
        choice: 'YES',
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 11 }, VERMILION_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(true);
      await flushMicrotasks();

      expect(h.player.x).toBe(7);
      expect(h.player.y).toBe(17);
      expect(h.warpedTo).toEqual([
        { x: 7, y: 17, targetMapId: 'fast_ship_1f', targetX: 25, targetY: 1, direction: 'DOWN' },
      ]);
      expect(h.storyFlags.has('ship_bound_olivine')).toBe(true);
    });

    it.each([
      [1, VERMILION_PORT_BOARDING_TEXT.nextWednesday],
      [2, VERMILION_PORT_BOARDING_TEXT.nextWednesday],
      [4, VERMILION_PORT_BOARDING_TEXT.nextSunday],
      [5, VERMILION_PORT_BOARDING_TEXT.nextSunday],
      [6, VERMILION_PORT_BOARDING_TEXT.nextSunday],
    ])('rejects non-sailing day %i and moves player right facing left', async (day, expectedMsg) => {
      const h = makePortHarness({
        map: VERMILION_PORT_MAP,
        startX: 7,
        startY: 11,
        dayOfWeek: day,
        keyItems: ['ss-ticket'],
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 11 }, VERMILION_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(true);
      await flushMicrotasks();

      expect(h.dialogueLog[0]).toEqual([expectedMsg]);
      expect(h.player.x).toBe(8);
      expect(h.player.y).toBe(11);
      expect(h.player.direction).toBe('LEFT');
      expect(h.warpedTo).toHaveLength(0);
    });

    it('rejects player without S.S. TICKET and moves right facing left', async () => {
      const h = makePortHarness({
        map: VERMILION_PORT_MAP,
        startX: 7,
        startY: 11,
        dayOfWeek: 0,
        keyItems: [],
        choice: 'YES',
      });

      expect(handlePortWalkUpToShipStep({ x: 7, y: 11 }, VERMILION_PORT_MAP, h.ctx, { schedule: instantSchedule })).toBe(true);
      await flushMicrotasks();

      expect(h.dialogueLog.flat().join(' ')).toContain('But no TICKET!');
      expect(h.player.x).toBe(8);
      expect(h.player.y).toBe(11);
      expect(h.player.direction).toBe('LEFT');
      expect(h.warpedTo).toHaveLength(0);
    });
  });

  it('dispatches all Olivine & Vermilion port sailor handlers through the default NPC router', () => {
    const router = createDefaultNpcInteractionRouter();
    expect(router).toBeDefined();
    for (const [map, id] of [
      [OLIVINE_PORT_MAP, 'port_sailor_guard'],
      [OLIVINE_PORT_MAP, 'olivine_port_sailor_0'],
      [OLIVINE_PORT_MAP, 'olivine_port_sailor_2'],
      [VERMILION_PORT_MAP, 'vermilion_port_sailor_0'],
      [VERMILION_PORT_MAP, 'vermilion_port_sailor_1'],
    ] as const) {
      const h = makePortHarness({
        map,
        startX: 7,
        startY: 14,
        dayOfWeek: 1,
        storyFlags: ['hall_of_fame_inducted', PORT_FLAGS.TEMP_NO_BOARD],
        keyItems: [],
      });
      const handled = router.dispatch({ id, speaker: '⚓ SAILOR' } as any, map, {
        ...h.ctx,
        getOppositeDirection: () => 'UP',
        openDialogue: h.ctx.overworldHUD.openDialogue,
        openChoiceDialogue: h.ctx.overworldHUD.openChoiceDialogue,
      });
      expect(handled, `router should dispatch ${id}`).toBe(true);
    }
  });
});
