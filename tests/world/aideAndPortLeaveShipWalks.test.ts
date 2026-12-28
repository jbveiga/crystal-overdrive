import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BagInventory, MapData } from '../../src/types/game';
import { createNpcsByMap } from '../../src/world/npcData';
import { MapManager } from '../../src/world/MapManager';
import { ScriptedWalk } from '../../src/world/ScriptedWalk';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import {
  ELMS_AIDE_POTION_FLAG,
  getElmsAideWalkSteps,
} from '../../src/world/interactions/ElmsLabAideInteractions';
import {
  PORT_LEAVE_SHIP_FLAGS,
  evaluateFastShipWarp,
} from '../../src/world/interactions/FastShipAndVermilionInteractions';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import {
  installMockDomGlobals,
  resetDefaultContainers,
  type MockDocument,
  type MockElement,
} from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const ELMS_LAB_ASM = read('scripts/pokecrystal_raw/maps__ElmsLab.asm');
const VERMILION_PORT_ASM = read('scripts/pokecrystal_raw/maps__VermilionPort.asm');
const OLIVINE_PORT_ASM = read('scripts/pokecrystal_raw/maps__OlivinePort.asm');
const FAST_SHIP_1F_ASM = read('scripts/pokecrystal_raw/maps__FastShip1F.asm');

const ELMS_LAB_MAP: MapData = JSON.parse(read('public/assets/data/maps/elms_lab.json'));
const FAST_SHIP_1F_MAP: MapData = JSON.parse(read('public/assets/data/maps/fast_ship_1f.json'));
const VERMILION_PORT_MAP: MapData = JSON.parse(read('public/assets/data/maps/vermilion_port.json'));
const OLIVINE_PORT_MAP: MapData = JSON.parse(read('public/assets/data/maps/olivine_port.json'));

let doc: MockDocument;
beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const emptyBag = (): BagInventory => ({
  money: 0,
  badges: [],
  items: {},
  balls: {},
  berries: {},
  tms: [],
  keyItems: ['ss-ticket'],
});

function parseMovementSteps(asm: string, label: string): string[] {
  const match = asm.match(new RegExp(`${label}:\\s*([\\s\\S]*?)\\bstep_end\\b`));
  if (!match) throw new Error(`Missing movement label ${label}`);
  return [...match[1].matchAll(/^\s*step\s+(UP|DOWN|LEFT|RIGHT)/gm)].map((m) => m[1]);
}

function createElmsLabRig(startX: 4 | 5, speed: number = 1) {
  const hud = new OverworldHUD('overworld-hud-container', {});
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const globals = globalThis as any;
  const previousWindow = globals.window;
  const previousRaf = globals.requestAnimationFrame;
  globals.requestAnimationFrame = undefined;
  globals.window = {
    addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] ??= []).push(fn),
  };
  const keys = new OverworldTouchAndKeyController({
    rootElement: { querySelector: () => null } as unknown as HTMLElement,
    isDialogueOpen: () => hud.isDialogueOpen(),
    isVisible: () => true,
  });
  keys.initDOM();
  globals.window = previousWindow;

  const mapManager = new MapManager();
  mapManager.registerMap(ELMS_LAB_MAP);
  mapManager.setCurrentMap('elms_lab');
  const npcsByMap = createNpcsByMap();
  const aide = npcsByMap.elms_lab.find((n) => n.id === 'elm_aide')!;
  const player = {
    id: 'player',
    x: startX,
    y: 7,
    gridX: startX,
    gridY: 7,
    renderX: startX,
    renderY: 7,
    targetX: startX,
    targetY: 7,
    direction: 'DOWN' as const,
    isMoving: false,
    progress: 0,
    speed: 4,
    spriteType: 'boy' as const,
    isPlayer: true,
  };
  let cutsceneLocked = false;
  const noop = () => {};
  const inventory = emptyBag();
  const storyFlags = new Set<string>(['starter_chosen']);
  const saveCurrentGame = vi.fn();
  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => cutsceneLocked,
    setCutsceneLocked: (v: boolean) => {
      cutsceneLocked = v;
    },
    player,
    mapManager,
    npcsByMap,
    inventory,
    storyFlags,
    saveCurrentGame,
    playerName: 'GOLD',
    playerParty: [] as unknown[],
    gameClock: {
      playerSpeed: speed,
      tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
      getTimeOfDay: () => 'DAY',
    },
    overworldRenderer: {
      updateAmbientLighting: noop,
      spawnGrassRustle: noop,
      updateCamera: noop,
      updatePlayerSprite: noop,
      updateNpcSprites: noop,
    },
    overworldHUD: {
      getHeldDirection: () => keys.getHeldDirection(),
      consumePendingTouchTurnDirection: () => null,
      setPlayerDirection: noop,
      isDialogueOpen: () => hud.isDialogueOpen(),
      showToast: noop,
      openDialogue: (p: string[], s?: string, c?: () => void) => hud.openDialogue(p, s, c),
    },
    getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
    populateWorldNpcs: noop,
    handleMapTransition: noop,
    addPlayTimeDelta: noop,
    overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
    itemfinderHUD: { isActive: () => false },
    dayCareManager: { onStepTaken: () => 1 },
    seenSpecies: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    roamingManager: { getActiveRoamerOnRoute: () => undefined },
    bugContestManager: { state: { isActive: false } },
    executeWarpTransition: noop,
  };

  const emitKey = (type: 'keydown' | 'keyup', code: string) =>
    listeners[type]?.forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: noop }));

  const stepDown = () => {
    emitKey('keydown', 'ArrowDown');
    OverworldTickerCoordinator.updateOverworldTick(0.01, ctx as any);
    emitKey('keyup', 'ArrowDown');
    for (let i = 0; i < 20 && player.isMoving; i++) {
      OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
    }
  };

  const readAllDialogue = () => {
    const pages: string[] = [];
    for (let i = 0; i < 12 && hud.isDialogueOpen(); i++) {
      hud.advanceDialogue();
      const text = (doc.getElementById('dialogue-text') as MockElement | null)?.innerText ?? '';
      if (text && pages[pages.length - 1] !== text) pages.push(text);
    }
    return pages;
  };

  return {
    player,
    aide,
    inventory,
    storyFlags,
    saveCurrentGame,
    hud,
    stepDown,
    readAllDialogue,
    isCutsceneLocked: () => cutsceneLocked,
    cleanup: () => {
      globals.requestAnimationFrame = previousRaf;
    },
  };
}

describe("Elm's aide scripted walk (maps__ElmsLab.asm AideWalksRight1/2 & AideWalksLeft1/2)", () => {
  it('matches the original movement step tables and dialogue text', () => {
    expect(parseMovementSteps(ELMS_LAB_ASM, 'AideWalksRight1')).toEqual(getElmsAideWalkSteps(4).approach);
    expect(parseMovementSteps(ELMS_LAB_ASM, 'AideWalksLeft1')).toEqual(getElmsAideWalkSteps(4).retreat);
    expect(parseMovementSteps(ELMS_LAB_ASM, 'AideWalksRight2')).toEqual(getElmsAideWalkSteps(5).approach);
    expect(parseMovementSteps(ELMS_LAB_ASM, 'AideWalksLeft2')).toEqual(getElmsAideWalkSteps(5).retreat);
    expect(ELMS_LAB_ASM).toMatch(/AideWalksRight1:[\s\S]*?turn_head UP/);
    expect(ELMS_LAB_ASM).toMatch(/AideWalksRight2:[\s\S]*?turn_head UP/);
    expect(ELMS_LAB_ASM).toMatch(/AideWalksLeft1:[\s\S]*?turn_head DOWN/);
    expect(ELMS_LAB_ASM).toMatch(/AideWalksLeft2:[\s\S]*?turn_head DOWN/);
    expect(ELMS_LAB_ASM).toContain('text "<PLAY_G>, I want"');
    expect(ELMS_LAB_ASM).toContain('text "There are only two"');
  });

  it.each([
    [4 as const, 1],
    [5 as const, 1],
    [4 as const, 2],
    [5 as const, 3],
  ])('walks tile-by-tile on coord (%i, 8) at %ix speed before and after giving POTION', async (coordX, speed) => {
    const rig = createElmsLabRig(coordX, speed);
    const stepMs = ScriptedWalk.getStepDurationMs(speed);
    const expectedSteps = coordX === 4 ? 2 : 3;

    try {
      rig.stepDown();
      expect([rig.player.x, rig.player.y, rig.player.direction]).toEqual([coordX, 8, 'DOWN']);
      expect(rig.isCutsceneLocked()).toBe(true);
      expect(rig.storyFlags.has(ELMS_AIDE_POTION_FLAG)).toBe(true);
      expect(rig.hud.isDialogueOpen()).toBe(false);
      expect(rig.inventory.items).toEqual({});

      // Advance one step at a time rightwards
      for (let s = 1; s <= expectedSteps; s++) {
        await vi.advanceTimersByTimeAsync(stepMs);
        expect([rig.aide.x, rig.aide.y]).toEqual([2 + s, 9]);
      }
      expect(rig.aide.direction).toBe('UP');
      expect(rig.inventory.items).toEqual({ potion: 1 });
      expect(rig.hud.isDialogueOpen()).toBe(true);

      const pages = rig.readAllDialogue();
      expect(pages).toEqual([
        'GOLD, I want you to have this for your errand.',
        'GOLD received POTION!',
        "There are only two of us, so we're always busy.",
      ]);
      expect(rig.hud.isDialogueOpen()).toBe(false);
      expect(rig.isCutsceneLocked()).toBe(true);
      expect(rig.saveCurrentGame).not.toHaveBeenCalled();

      // Advance one step at a time back leftwards
      for (let s = 1; s <= expectedSteps; s++) {
        await vi.advanceTimersByTimeAsync(stepMs);
        expect([rig.aide.x, rig.aide.y]).toEqual([coordX - s, 9]);
      }
      expect(rig.aide.direction).toBe('DOWN');
      expect(rig.isCutsceneLocked()).toBe(false);
      expect(rig.saveCurrentGame).toHaveBeenCalledTimes(1);
    } finally {
      rig.cleanup();
    }
  });
});

describe('S.S. Aqua arrival LeaveShipScript (maps__VermilionPort.asm & maps__OlivinePort.asm)', () => {
  it('matches the original warp coordinates and LeaveFastShipMovement step', () => {
    expect(FAST_SHIP_1F_ASM).toContain('warp VERMILION_PORT, 7, 17');
    expect(FAST_SHIP_1F_ASM).toContain('warp OLIVINE_PORT, 7, 23');
    expect(parseMovementSteps(VERMILION_PORT_ASM, 'VermilionPortLeaveFastShipMovement')).toEqual(['UP']);
    expect(parseMovementSteps(OLIVINE_PORT_ASM, 'OlivinePortLeaveFastShipMovement')).toEqual(['UP']);
    for (const flag of PORT_LEAVE_SHIP_FLAGS.vermilion) {
      expect(VERMILION_PORT_ASM).toContain(`setevent ${flag}`);
    }
    expect(VERMILION_PORT_ASM).toContain('clearevent EVENT_OLIVINE_PORT_PASSAGE_POKEFAN_M');
    for (const flag of PORT_LEAVE_SHIP_FLAGS.olivine) {
      expect(OLIVINE_PORT_ASM).toContain(`setevent ${flag}`);
    }
  });

  it.each([
    {
      portId: 'vermilion_port',
      portMap: VERMILION_PORT_MAP,
      boundFlag: 'ship_bound_vermilion',
      arrivedFlag: 'fast_ship_arrived_vermilion',
      doorY: 17,
      pierY: 16,
      expectedFlags: PORT_LEAVE_SHIP_FLAGS.vermilion,
      clearedFlag: 'EVENT_OLIVINE_PORT_PASSAGE_POKEFAN_M',
    },
    {
      portId: 'olivine_port',
      portMap: OLIVINE_PORT_MAP,
      boundFlag: 'ship_bound_olivine',
      arrivedFlag: 'fast_ship_arrived_olivine',
      doorY: 23,
      pierY: 22,
      expectedFlags: PORT_LEAVE_SHIP_FLAGS.olivine,
      clearedFlag: null,
    },
  ])('$portId: lands at door (7,$doorY) and walks 1 step UP to pier (7,$pierY)', async (variant) => {
    const globals = globalThis as any;
    const previousRaf = globals.requestAnimationFrame;
    globals.requestAnimationFrame = undefined;

    try {
      const mapManager = new MapManager();
      mapManager.registerMap(FAST_SHIP_1F_MAP);
      mapManager.registerMap(variant.portMap);
      mapManager.setCurrentMap('fast_ship_1f');

      const storyFlags = new Set<string>([variant.boundFlag, variant.arrivedFlag]);
      if (variant.clearedFlag) storyFlags.add(variant.clearedFlag);
      const inventory = emptyBag();
      const warp = { x: 25, y: 1, targetMapId: variant.portId, targetX: 7, targetY: variant.doorY };
      expect(evaluateFastShipWarp('fast_ship_1f', warp, storyFlags, inventory).blocked).toBe(false);
      expect([warp.targetMapId, warp.targetX, warp.targetY]).toEqual([variant.portId, 7, variant.doorY]);

      let cutsceneLocked = false;
      const player = {
        id: 'player',
        x: 25,
        y: 1,
        gridX: 25,
        gridY: 1,
        renderX: 25,
        renderY: 1,
        targetX: 25,
        targetY: 1,
        direction: 'UP' as const,
        isMoving: false,
        progress: 0,
        speed: 4,
        spriteType: 'boy' as const,
        isPlayer: true,
      };
      const npcsByMap = createNpcsByMap();
      const saveCurrentGame = vi.fn();
      const noop = () => {};
      const ctx = {
        mapManager,
        storyFlags,
        player,
        inventory,
        playerParty: [],
        playerName: 'GOLD',
        gameClock: { playerSpeed: 1 },
        visitedMaps: new Set<string>(),
        defeatedTrainers: new Set<string>(),
        npcsByMap,
        activeNpcCache: { invalidate: noop, evictMapsNotIn: noop, getActiveNpcs: () => [] },
        overworldItemManager: { getActiveItemBalls: () => [], getFruitTreesForMap: () => [], getHarvestedTreeIds: () => [] },
        detectChosenStarterSpecies: () => null,
        lookupMap: (id: string) => mapManager.getMap(id),
        missionManager: { registerMapEntry: noop },
        audioManager: { playMapBgm: noop },
        overworldHUD: { updateRouteName: noop, showRoamerAlert: noop, hideRoamerAlert: noop, openDialogue: noop, showToast: noop },
        overworldRenderer: {
          playDoorwayFade: async (cb: () => Promise<void>) => {
            await cb();
          },
          ensureMapTilesLoaded: async () => {},
          renderMap: noop,
          evictDistantTileTextures: noop,
          renderOverworldItems: noop,
        },
        getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
        setCutsceneLocked: (v: boolean) => {
          cutsceneLocked = v;
        },
        setLastVisitedPokecenter: noop,
        saveCurrentGame,
        triggerAzaleaRivalAmbush: noop,
      };

      // Re-arm clean voyage flags for executeWarpTransition since we already verified evaluateFastShipWarp above.
      storyFlags.delete('ship_bound_olivine');
      storyFlags.delete('ship_bound_vermilion');
      storyFlags.add(variant.boundFlag);
      storyFlags.add(variant.arrivedFlag);
      if (variant.clearedFlag) storyFlags.add(variant.clearedFlag);
      await OverworldWarpAndMapTransitionController.executeWarpTransition(
        ctx as any,
        { x: 25, y: 1, targetMapId: variant.portId, targetX: 7, targetY: variant.doorY }
      );
      for (let i = 0; i < 10; i++) await Promise.resolve();

      // Immediately after fade completes, player starts at the ship door and input is locked for the UP step.
      expect(mapManager.getCurrentMap()?.id).toBe(variant.portId);
      expect([player.x, player.y]).toEqual([7, variant.doorY]);
      expect(cutsceneLocked).toBe(true);

      await vi.advanceTimersByTimeAsync(ScriptedWalk.getStepDurationMs(1));
      expect([player.x, player.y, player.direction]).toEqual([7, variant.pierY, 'UP']);
      expect(cutsceneLocked).toBe(false);
      for (const flag of variant.expectedFlags) {
        expect(storyFlags.has(flag), `${variant.portId} should set ${flag}`).toBe(true);
      }
      if (variant.clearedFlag) {
        expect(storyFlags.has(variant.clearedFlag)).toBe(false);
      }
      expect(saveCurrentGame).toHaveBeenCalledTimes(1);
    } finally {
      globals.requestAnimationFrame = previousRaf;
    }
  });

  it('keeps static fast_ship_1f exit warp aligned with maps__FastShip1F.asm and has no gangway sailor walk', () => {
    const exitWarp = (FAST_SHIP_1F_MAP.warps ?? []).find((w) => w.x === 25 && w.y === 1);
    expect(exitWarp).toEqual({ x: 25, y: 1, targetMapId: 'vermilion_port', targetX: 7, targetY: 17 });
    // Original port scripts only call `appear` on the gangway sailor after the player steps UP; no applymovement.
    expect(VERMILION_PORT_ASM).toContain('appear VERMILIONPORT_SAILOR1');
    expect(VERMILION_PORT_ASM).not.toContain('applymovement VERMILIONPORT_SAILOR1');
    expect(OLIVINE_PORT_ASM).toContain('appear OLIVINEPORT_SAILOR1');
    expect(OLIVINE_PORT_ASM).not.toContain('applymovement OLIVINEPORT_SAILOR1');
  });

  it.each([
    {
      portId: 'vermilion_port',
      portMap: VERMILION_PORT_MAP,
      boundFlag: 'ship_bound_vermilion',
      arrivedFlag: 'fast_ship_arrived_vermilion',
      doorY: 17,
      pierY: 16,
      expectedFlags: PORT_LEAVE_SHIP_FLAGS.vermilion,
      clearedFlag: 'EVENT_OLIVINE_PORT_PASSAGE_POKEFAN_M',
    },
    {
      portId: 'olivine_port',
      portMap: OLIVINE_PORT_MAP,
      boundFlag: 'ship_bound_olivine',
      arrivedFlag: 'fast_ship_arrived_olivine',
      doorY: 23,
      pierY: 22,
      expectedFlags: PORT_LEAVE_SHIP_FLAGS.olivine,
      clearedFlag: null,
    },
  ])('$portId: keeps input locked continuously across fade and step, and unlocks on blocked step', async (variant) => {
    const globals = globalThis as any;
    const previousRaf = globals.requestAnimationFrame;
    globals.requestAnimationFrame = undefined;

    const runScenario = async (blockPierTile: boolean) => {
      const mapCopy: MapData = {
        ...variant.portMap,
        collisionGrid: [...variant.portMap.collisionGrid],
      };
      if (blockPierTile) {
        mapCopy.collisionGrid[variant.pierY * mapCopy.width + 7] = 1;
      }

      const mapManager = new MapManager();
      mapManager.registerMap(FAST_SHIP_1F_MAP);
      mapManager.registerMap(mapCopy);
      mapManager.setCurrentMap('fast_ship_1f');

      const storyFlags = new Set<string>([variant.boundFlag, variant.arrivedFlag]);
      if (variant.clearedFlag) storyFlags.add(variant.clearedFlag);
      const lockHistory: boolean[] = [];
      let cutsceneLocked = false;
      const player = {
        id: 'player',
        x: 25,
        y: 1,
        gridX: 25,
        gridY: 1,
        renderX: 25,
        renderY: 1,
        targetX: 25,
        targetY: 1,
        direction: 'UP' as const,
        isMoving: false,
        progress: 0,
        speed: 4,
        spriteType: 'boy' as const,
        isPlayer: true,
      };
      const npcsByMap = createNpcsByMap();
      const noop = () => {};
      const ctx = {
        mapManager,
        storyFlags,
        player,
        inventory: emptyBag(),
        playerParty: [],
        playerName: 'GOLD',
        gameClock: { playerSpeed: 1 },
        visitedMaps: new Set<string>(),
        defeatedTrainers: new Set<string>(),
        npcsByMap,
        activeNpcCache: { invalidate: noop, evictMapsNotIn: noop, getActiveNpcs: () => [] },
        overworldItemManager: { getActiveItemBalls: () => [], getFruitTreesForMap: () => [], getHarvestedTreeIds: () => [] },
        detectChosenStarterSpecies: () => null,
        lookupMap: (id: string) => mapManager.getMap(id),
        missionManager: { registerMapEntry: noop },
        audioManager: { playMapBgm: noop },
        overworldHUD: { updateRouteName: noop, showRoamerAlert: noop, hideRoamerAlert: noop, openDialogue: noop, showToast: noop },
        overworldRenderer: {
          playDoorwayFade: async (cb: () => Promise<void>) => {
            await cb();
          },
          ensureMapTilesLoaded: async () => {},
          renderMap: noop,
          evictDistantTileTextures: noop,
          renderOverworldItems: noop,
        },
        getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
        setCutsceneLocked: (v: boolean) => {
          cutsceneLocked = v;
          lockHistory.push(v);
        },
        setLastVisitedPokecenter: noop,
        saveCurrentGame: vi.fn(),
        triggerAzaleaRivalAmbush: noop,
      };

      await OverworldWarpAndMapTransitionController.executeWarpTransition(
        ctx as any,
        { x: 25, y: 1, targetMapId: variant.portId, targetX: 7, targetY: variant.doorY }
      );
      for (let i = 0; i < 10; i++) await Promise.resolve();
      if (!blockPierTile) {
        expect(lockHistory).not.toContain(false);
        expect(cutsceneLocked).toBe(true);
        await vi.advanceTimersByTimeAsync(ScriptedWalk.getStepDurationMs(1));
        expect([player.x, player.y, player.direction]).toEqual([7, variant.pierY, 'UP']);
      } else {
        expect([player.x, player.y, player.direction]).toEqual([7, variant.doorY, 'UP']);
      }
      expect(cutsceneLocked).toBe(false);
      expect(lockHistory[lockHistory.length - 1]).toBe(false);
      expect(lockHistory.slice(0, -1).every((v) => v === true)).toBe(true);
      for (const flag of variant.expectedFlags) {
        expect(storyFlags.has(flag)).toBe(true);
      }
    };

    try {
      await runScenario(false);
      await runScenario(true);
    } finally {
      globals.requestAnimationFrame = previousRaf;
    }
  });
});
