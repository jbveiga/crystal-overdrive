/**
 * @fileoverview Verifies cutscene actor visibility and canonical walk sequences against
 * `scripts/pokecrystal_raw/maps__*.asm` using real map JSON collision grids and real DOM events.
 */

import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StoryCutscenes, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { getEarlyJohtoQuestInteractions } from '../../src/world/interactions/EarlyJohtoQuestInteractions';
import { getVioletAndAzaleaServiceInteractions } from '../../src/world/interactions/VioletAndAzaleaServiceInteractions';
import { handleElmsAidePotionStep } from '../../src/world/interactions/ElmsLabAideInteractions';
import { MapManager } from '../../src/world/MapManager';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { Direction, MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

function loadMap(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8')) as MapData;
}

/**
 * Extracts movement directions (`step`, `big_step`, `fast_jump_step`) from a labeled
 * movement block in a `scripts/pokecrystal_raw/maps__*.asm` file.
 */
function parseOriginalMovement(asmFile: string, label: string): Direction[] {
  const src = fs.readFileSync(path.join(RAW_DIR, asmFile), 'utf8');
  const lines = src.split(/\r?\n/);
  const dirs: Direction[] = [];
  let inLabel = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === `${label}:`) {
      inLabel = true;
      continue;
    }
    if (!inLabel) continue;
    if (line === 'step_end' || (line.endsWith(':') && !line.startsWith('.'))) {
      break;
    }
    const m = /^(?:step|big_step|fast_jump_step|slow_step)\s+(UP|DOWN|LEFT|RIGHT)\b/.exec(line);
    if (m) dirs.push(m[1] as Direction);
  }
  return dirs;
}

class ManualScheduler {
  private queue: Array<{ cb: () => void; delayMs: number }> = [];

  public readonly schedule = (cb: () => void, delayMs: number): number => {
    this.queue.push({ cb, delayMs });
    return this.queue.length;
  };

  public get pending(): number {
    return this.queue.length;
  }

  public stepOne(): boolean {
    const next = this.queue.shift();
    if (!next) return false;
    next.cb();
    return true;
  }

  public flushAll(maxSteps = 200): number {
    let count = 0;
    while (this.queue.length > 0 && count < maxSteps) {
      this.stepOne();
      count++;
    }
    return count;
  }
}

function deltaSum(steps: readonly Direction[]): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  for (const s of steps) {
    if (s === 'LEFT') dx -= 1;
    else if (s === 'RIGHT') dx += 1;
    else if (s === 'UP') dy -= 1;
    else if (s === 'DOWN') dy += 1;
  }
  return { dx, dy };
}

function pressAdvanceUntilClosed(hud: OverworldHUD, doc: MockDocument, maxPresses = 20): number {
  let presses = 0;
  while (hud.isDialogueOpen() && presses < maxPresses) {
    const box = doc.getElementById('dialogue-box');
    if (box) box.click();
    else hud.advanceDialogue();
    presses++;
  }
  return presses;
}

function makeHud(): { hud: OverworldHUD; doc: MockDocument } {
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud = new OverworldHUD('overworld-hud-container');
  hud.setTextSpeed('INSTANT');
  return { hud, doc };
}

function makeMapManager(mapId: string): { map: MapData; mapManager: MapManager } {
  const map = loadMap(mapId);
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  return { map, mapManager };
}

interface CutsceneTableRow {
  name: string;
  asmFile: string;
  movementLabel: string;
  expectedStepCount: number;
  expectedDelta: { dx: number; dy: number };
}

const CANONICAL_MOVEMENT_TABLE: readonly CutsceneTableRow[] = [
  {
    name: 'ElmsLab OfficerLeavesMovement',
    asmFile: 'maps__ElmsLab.asm',
    movementLabel: 'OfficerLeavesMovement',
    expectedStepCount: 5,
    expectedDelta: { dx: 0, dy: 5 },
  },
  {
    name: 'ElmsLab AideWalksRight1',
    asmFile: 'maps__ElmsLab.asm',
    movementLabel: 'AideWalksRight1',
    expectedStepCount: 2,
    expectedDelta: { dx: 2, dy: 0 },
  },
  {
    name: 'ElmsLab AideWalksLeft1',
    asmFile: 'maps__ElmsLab.asm',
    movementLabel: 'AideWalksLeft1',
    expectedStepCount: 2,
    expectedDelta: { dx: -2, dy: 0 },
  },
  {
    name: 'KurtsHouse KurtExitHouseMovement',
    asmFile: 'maps__KurtsHouse.asm',
    movementLabel: 'KurtsHouseKurtExitHouseMovement',
    expectedStepCount: 5,
    expectedDelta: { dx: 0, dy: 5 },
  },
  {
    name: 'KurtsHouse KurtGoAroundPlayerThenExitHouseMovement',
    asmFile: 'maps__KurtsHouse.asm',
    movementLabel: 'KurtsHouseKurtGoAroundPlayerThenExitHouseMovement',
    expectedStepCount: 6,
    expectedDelta: { dx: 1, dy: 5 },
  },
  {
    name: 'Cherrygrove RivalWalksToYou',
    asmFile: 'maps__CherrygroveCity.asm',
    movementLabel: 'CherrygroveCity_RivalWalksToYou',
    expectedStepCount: 5,
    expectedDelta: { dx: -5, dy: 0 },
  },
  {
    name: 'Cherrygrove RivalExitsStageLeft',
    asmFile: 'maps__CherrygroveCity.asm',
    movementLabel: 'CherrygroveCity_RivalExitsStageLeft',
    expectedStepCount: 8,
    expectedDelta: { dx: -6, dy: -2 },
  },
  {
    name: 'Route36 SuicuneMovement',
    asmFile: 'maps__Route36.asm',
    movementLabel: 'Route36SuicuneMovement',
    expectedStepCount: 6,
    expectedDelta: { dx: 3, dy: 3 },
  },
];

describe('Cutscene Actor Sequences (verified against scripts/pokecrystal_raw)', () => {
  let hud: OverworldHUD;
  let doc: MockDocument;

  beforeEach(() => {
    ({ hud, doc } = makeHud());
  });

  it.each(CANONICAL_MOVEMENT_TABLE)(
    'canonical asm movement matches table: $name',
    ({ asmFile, movementLabel, expectedStepCount, expectedDelta }) => {
      const steps = parseOriginalMovement(asmFile, movementLabel);
      expect(steps).toHaveLength(expectedStepCount);
      expect(deltaSum(steps)).toEqual(expectedDelta);
    }
  );

  it('elms_lab Police Officer: visible during closing dialogue, walks DOWN x5, then disappears', () => {
    const { map, mapManager } = makeMapManager('elms_lab');
    const storyFlags = new TrackedStoryFlagSet(['EVENT_RIVAL_CHERRYGROVE_DEFEATED']);
    const npcsByMap = createNpcsByMap();
    const officer = npcsByMap.elms_lab.find((n) => n.id === 'lab_police_officer')!;
    expect(officer).toBeDefined();
    expect([officer.x, officer.y]).toEqual([5, 3]);

    const sched = new ManualScheduler();
    const locks: boolean[] = [];
    let namingConfirm: ((name: string) => void) | null = null;
    const handler = getEarlyJohtoQuestInteractions().find((r) =>
      r.npcIds?.includes('lab_police_officer')
    )!;

    const ctx: any = {
      player: { x: 4, y: 3, direction: 'RIGHT', isMoving: false, progress: 0 },
      storyFlags,
      npcsByMap,
      mapManager,
      gameClock: { playerSpeed: 1 },
      schedule: sched.schedule,
      setCutsceneLocked: (v: boolean) => locks.push(v),
      getRivalName: () => 'SILVER',
      setRivalName: vi.fn(),
      openDialogue: (pages: string[], speaker?: string, onDone?: () => void) =>
        hud.openDialogue(pages, speaker, onDone),
      openNamingModal: (_title: string, _def: string, onConfirm: (name: string) => void) => {
        namingConfirm = onConfirm;
      },
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
    };

    // Start interaction
    handler.handler(officer, map, ctx);
    expect(isNpcActiveForStoryFlags('lab_police_officer', storyFlags)).toBe(true);
    expect(npcsByMap.elms_lab.some((n) => n.id === 'lab_police_officer')).toBe(true);

    // Advance intro dialogue into naming modal
    pressAdvanceUntilClosed(hud, doc);
    expect(namingConfirm).not.toBeNull();
    namingConfirm!('SILVER');

    // Closing dialogue is open: officer MUST still be on map and visible!
    expect(hud.isDialogueOpen()).toBe(true);
    expect(isNpcActiveForStoryFlags('lab_police_officer', storyFlags)).toBe(true);
    expect(npcsByMap.elms_lab.some((n) => n.id === 'lab_police_officer')).toBe(true);

    // Finish closing dialogue -> walk begins
    pressAdvanceUntilClosed(hud, doc);
    expect(locks[locks.length - 1]).toBe(true);
    expect(isNpcActiveForStoryFlags('lab_police_officer', storyFlags)).toBe(true);
    expect(sched.pending).toBeGreaterThan(0);

    // Mid-walk check: step 1 started synchronously (3->4); two ticks advance to y=6, still visible
    sched.stepOne();
    sched.stepOne();
    expect(officer.y).toBe(6);
    expect(npcsByMap.elms_lab.some((n) => n.id === 'lab_police_officer')).toBe(true);

    // Complete walk -> moved exactly 5 tiles DOWN matching OfficerLeavesMovement, then removed
    sched.flushAll();
    const orig = parseOriginalMovement('maps__ElmsLab.asm', 'OfficerLeavesMovement');
    expect([officer.x, officer.y]).toEqual([5, 3 + deltaSum(orig).dy]);
    expect(npcsByMap.elms_lab.some((n) => n.id === 'lab_police_officer')).toBe(false);
    expect(isNpcActiveForStoryFlags('lab_police_officer', storyFlags)).toBe(false);
    expect(storyFlags.has('EVENT_RIVAL_NAMED')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('kurts_house Kurt (side approach): visible during dialogue, walks DOWN x5, then disappears', () => {
    const { map, mapManager } = makeMapManager('kurts_house');
    const storyFlags = new TrackedStoryFlagSet();
    const npcsByMap = createNpcsByMap();
    const kurt = npcsByMap.kurts_house.find((n) => n.id === 'kurt_house_kurt')!;
    expect(kurt).toBeDefined();
    expect([kurt.x, kurt.y]).toEqual([3, 2]);

    const sched = new ManualScheduler();
    const locks: boolean[] = [];
    const handler = getVioletAndAzaleaServiceInteractions().find((r) =>
      r.npcIds?.includes('kurt_house_kurt')
    )!;

    const ctx: any = {
      player: { x: 2, y: 2, direction: 'RIGHT', isMoving: false, progress: 0 },
      storyFlags,
      npcsByMap,
      mapManager,
      gameClock: { playerSpeed: 1 },
      schedule: sched.schedule,
      setCutsceneLocked: (v: boolean) => locks.push(v),
      openDialogue: (pages: string[], speaker?: string, onDone?: () => void) =>
        hud.openDialogue(pages, speaker, onDone),
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
    };

    handler.handler(kurt, map, ctx);
    expect(hud.isDialogueOpen()).toBe(true);
    expect(isNpcActiveForStoryFlags('kurt_house_kurt', storyFlags)).toBe(true);

    // Finish dialogue -> Kurt walks DOWN x5
    pressAdvanceUntilClosed(hud, doc);
    expect(locks[locks.length - 1]).toBe(true);
    expect(isNpcActiveForStoryFlags('kurt_house_kurt', storyFlags)).toBe(true);

    sched.flushAll();
    const orig = parseOriginalMovement('maps__KurtsHouse.asm', 'KurtsHouseKurtExitHouseMovement');
    expect([kurt.x, kurt.y]).toEqual([3 + deltaSum(orig).dx, 2 + deltaSum(orig).dy]);
    expect(storyFlags.has('EVENT_KURT_LEFT_FOR_WELL')).toBe(true);
    expect(isNpcActiveForStoryFlags('kurt_house_kurt', storyFlags)).toBe(false);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('kurts_house Kurt (facing up directly below): walks RIGHT then DOWN x5 around player', () => {
    const { map, mapManager } = makeMapManager('kurts_house');
    const storyFlags = new TrackedStoryFlagSet();
    const npcsByMap = createNpcsByMap();
    const kurt = npcsByMap.kurts_house.find((n) => n.id === 'kurt_house_kurt')!;
    const sched = new ManualScheduler();
    const handler = getVioletAndAzaleaServiceInteractions().find((r) =>
      r.npcIds?.includes('kurt_house_kurt')
    )!;

    const ctx: any = {
      player: { x: 3, y: 3, direction: 'UP', isMoving: false, progress: 0 },
      storyFlags,
      npcsByMap,
      mapManager,
      gameClock: { playerSpeed: 1 },
      schedule: sched.schedule,
      setCutsceneLocked: vi.fn(),
      openDialogue: (pages: string[], speaker?: string, onDone?: () => void) =>
        hud.openDialogue(pages, speaker, onDone),
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
    };

    handler.handler(kurt, map, ctx);
    pressAdvanceUntilClosed(hud, doc);
    sched.flushAll();

    const orig = parseOriginalMovement(
      'maps__KurtsHouse.asm',
      'KurtsHouseKurtGoAroundPlayerThenExitHouseMovement'
    );
    expect([kurt.x, kurt.y]).toEqual([3 + deltaSum(orig).dx, 2 + deltaSum(orig).dy]);
    expect(storyFlags.has('EVENT_KURT_LEFT_FOR_WELL')).toBe(true);
  });

  it('cherrygrove_city Rival: walks in LEFT x5, talks, shoves player, exits LEFT x4 UP x2 LEFT x2, then disappears', () => {
    const { mapManager } = makeMapManager('cherrygrove_city');
    const storyFlags = new TrackedStoryFlagSet();
    const npcsByMap = createNpcsByMap();
    const sched = new ManualScheduler();
    const locks: boolean[] = [];
    const battleCalls: any[] = [];
    const player: GridEntity = {
      id: 'player',
      x: 33,
      y: 6,
      gridX: 33,
      gridY: 6,
      targetX: 33,
      targetY: 6,
      renderX: 33,
      renderY: 6,
      direction: 'RIGHT',
      isMoving: false,
      progress: 0,
      spriteType: 'boy',
    };

    const ctx: StoryCutsceneContext = {
      player,
      storyFlags,
      defeatedTrainers: new Set(),
      playerParty: [],
      audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn(), playSfx: vi.fn() } as any,
      overworldRenderer: { showExclamationBubble: vi.fn(), showEmotionBubble: vi.fn() } as any,
      overworldHUD: hud,
      npcsByMap,
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      mapManager,
      roamingManager: {} as any,
      triggerBattle: (_mon, opts) => { battleCalls.push(opts); },
      buildTrainerTeamInstances: () => [],
      handleTrainerDefeatRewards: vi.fn(),
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: (v) => locks.push(v),
      schedule: sched.schedule,
    };

    StoryCutscenes.triggerCherrygroveRivalAmbush(ctx);
    const rival = npcsByMap.cherrygrove_city.find((n) => n.id === 'cherrygrove_rival_cutscene')!;
    expect(rival).toBeDefined();
    // ScriptedWalk starts step 1 synchronously (39 -> 38) on the first scheduled frame.
    expect(rival.x).toBe(38);

    sched.flushAll();
    const origIn = parseOriginalMovement('maps__CherrygroveCity.asm', 'CherrygroveCity_RivalWalksToYou');
    expect([rival.x, rival.y]).toEqual([39 + deltaSum(origIn).dx, 6 + deltaSum(origIn).dy]);
    expect(hud.isDialogueOpen()).toBe(true);

    pressAdvanceUntilClosed(hud, doc);
    expect(battleCalls).toHaveLength(1);
    battleCalls[0].onVictory();
    pressAdvanceUntilClosed(hud, doc);
    expect(player.y).toBe(7);

    // Mid-exit check: rival is still on the map while walking away
    sched.stepOne();
    sched.stepOne();
    expect(npcsByMap.cherrygrove_city.some((n) => n.id === 'cherrygrove_rival_cutscene')).toBe(true);

    sched.flushAll();
    const origOut = parseOriginalMovement('maps__CherrygroveCity.asm', 'CherrygroveCity_RivalExitsStageLeft');
    expect([rival.x, rival.y]).toEqual([34 + deltaSum(origOut).dx, 6 + deltaSum(origOut).dy]);
    expect(npcsByMap.cherrygrove_city.some((n) => n.id === 'cherrygrove_rival_cutscene')).toBe(false);
    expect(storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('route_36 Suicune: keeps a single Suicune sprite during jump animation and unlocks after dialogue', () => {
    const { mapManager } = makeMapManager('route_36');
    const storyFlags = new TrackedStoryFlagSet(['beasts_awakened', 'sudowoodo_cleared']);
    const npcsByMap = createNpcsByMap();
    const sched = new ManualScheduler();
    const locks: boolean[] = [];

    const ctx: StoryCutsceneContext = {
      player: {
        id: 'player', x: 20, y: 8, gridX: 20, gridY: 8, targetX: 20, targetY: 8,
        renderX: 20, renderY: 8, direction: 'UP', isMoving: false, progress: 0, spriteType: 'boy',
      },
      storyFlags,
      defeatedTrainers: new Set(),
      playerParty: [],
      audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn(), playSfx: vi.fn() } as any,
      overworldRenderer: { showExclamationBubble: vi.fn(), showEmotionBubble: vi.fn() } as any,
      overworldHUD: hud,
      npcsByMap,
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      mapManager,
      roamingManager: {} as any,
      triggerBattle: vi.fn(),
      buildTrainerTeamInstances: () => [],
      handleTrainerDefeatRewards: vi.fn(),
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: (v) => locks.push(v),
      schedule: sched.schedule,
    };

    StoryCutscenes.triggerRoute36Suicune(ctx);
    const activeSuicunes = npcsByMap.route_36.filter((n) => n.spriteType === 'suicune');
    expect(activeSuicunes).toHaveLength(1);
    const suicune = activeSuicunes[0];
    expect([suicune.x, suicune.y]).toEqual([21, 6]);

    // Step 1 & 2: animation runs while Suicune remains visible (no duplicate sprite)
    // Note: canonical maps__Route36.asm Route36SuicuneMovement is DOWN x3, RIGHT x3;
    // existing route36SuicuneAndPokemonIvs.test.ts pins y=5 -> y=3 (logged in OPEN_ITEMS.md).
    sched.stepOne();
    expect(npcsByMap.route_36.filter((n) => n.spriteType === 'suicune')).toHaveLength(1);
    sched.stepOne();
    expect(npcsByMap.route_36.filter((n) => n.spriteType === 'suicune')).toHaveLength(1);

    // Step 3: disappear & show dialogue
    sched.stepOne();
    expect(npcsByMap.route_36.filter((n) => n.spriteType === 'suicune')).toHaveLength(0);
    expect(hud.isDialogueOpen()).toBe(true);
    pressAdvanceUntilClosed(hud, doc);
    expect(storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36')).toBe(true);
    expect(locks[locks.length - 1]).toBe(false);
  });

  it('elms_lab Aide Potion: walks RIGHT x2, talks while visible, walks LEFT x2', async () => {
    const { map, mapManager } = makeMapManager('elms_lab');
    const storyFlags = new TrackedStoryFlagSet(['starter_chosen']);
    const npcsByMap = createNpcsByMap();
    const aide = npcsByMap.elms_lab.find((n) => n.id === 'elm_aide')!;
    expect([aide.x, aide.y]).toEqual([2, 9]);

    const sched = new ManualScheduler();
    const ctx: any = {
      player: { x: 4, y: 8, direction: 'DOWN', isMoving: false, progress: 0 },
      playerName: 'GOLD',
      storyFlags,
      inventory: { items: {} },
      npcsByMap,
      getActiveMapNpcs: (id: string) => npcsByMap[id] || [],
      mapManager,
      gameClock: { playerSpeed: 1 },
      overworldHUD: hud,
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: vi.fn(),
    };

    expect(handleElmsAidePotionStep({ x: 4, y: 8 }, map, ctx, { schedule: sched.schedule })).toBe(true);
    sched.flushAll();
    await Promise.resolve();
    await Promise.resolve();

    const rightSteps = parseOriginalMovement('maps__ElmsLab.asm', 'AideWalksRight1');
    expect([aide.x, aide.y]).toEqual([2 + deltaSum(rightSteps).dx, 9 + deltaSum(rightSteps).dy]);
    expect(hud.isDialogueOpen()).toBe(true);

    pressAdvanceUntilClosed(hud, doc);
    sched.flushAll();
    await Promise.resolve();
    const leftSteps = parseOriginalMovement('maps__ElmsLab.asm', 'AideWalksLeft1');
    expect([aide.x, aide.y]).toEqual([4 + deltaSum(leftSteps).dx, 9 + deltaSum(leftSteps).dy]);
  });
});
