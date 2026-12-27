/**
 * @fileoverview Cutscene actor parity for Ecruteak..Blackthorn maps: the speaker is on the map while the text shows,
 * and an actor that leaves walks (or teleports) away BEFORE it disappears, per `scripts/pokecrystal_raw/maps__*.asm`.
 * Real map JSON collision grids, real OverworldHUD DOM clicks, real visibility rules.
 */

import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  handleLakeLance,
  handleLanceMartReveal,
  LANCE_MART_EXIT_STEPS,
} from '../../src/world/interactions/MahoganyTownAndLakeInteractions';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { createNpcsByMap } from '../../src/world/npcData';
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

function parseMovement(asmFile: string, label: string): string[] {
  const lines = fs.readFileSync(path.join(RAW_DIR, asmFile), 'utf8').split(/\r?\n/);
  const out: string[] = [];
  let inLabel = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === `${label}:`) {
      inLabel = true;
      continue;
    }
    if (!inLabel) continue;
    if (line === 'step_end') break;
    const m = /^(?:step|big_step|slow_step|fast_jump_step)\s+(UP|DOWN|LEFT|RIGHT)\b/.exec(line);
    if (m) out.push(m[1]);
    else if (line.startsWith('teleport_from')) out.push('TELEPORT');
  }
  return out;
}

class ManualScheduler {
  private queue: Array<() => void> = [];
  public readonly schedule = (cb: () => void): number => this.queue.push(cb);
  public get pending(): number {
    return this.queue.length;
  }
  public stepOne(): boolean {
    const next = this.queue.shift();
    if (!next) return false;
    next();
    return true;
  }
  public flushAll(max = 200): number {
    let n = 0;
    while (this.queue.length > 0 && n < max) {
      this.stepOne();
      n++;
    }
    return n;
  }
}

function makeHud(): { hud: OverworldHUD; doc: MockDocument } {
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud = new OverworldHUD('overworld-hud-container');
  hud.setTextSpeed('INSTANT');
  return { hud, doc };
}

function clickDialogueClosed(hud: OverworldHUD, doc: MockDocument, max = 20): void {
  let presses = 0;
  while (hud.isDialogueOpen() && presses < max) {
    doc.getElementById('dialogue-box')?.click();
    presses++;
  }
}

function buildCtx(mapId: string, hud: OverworldHUD, sched: ManualScheduler, flags: Set<string>) {
  const map = loadMap(mapId);
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const lockHistory: boolean[] = [];
  const npcsByMap = createNpcsByMap();
  const ctx: any = {
    storyFlags: flags,
    mapManager,
    gameClock: { playerSpeed: 1 },
    schedule: sched.schedule,
    npcsByMap,
    playerName: 'GOLD',
    openDialogue: (pages: string[], speaker?: string, cb?: () => void) => hud.openDialogue(pages, speaker, cb),
    setCutsceneLocked: (l: boolean) => lockHistory.push(l),
    saveCurrentGame: () => undefined,
    showToast: () => undefined,
    renderMap: () => undefined,
    syncMapOverworldItems: () => undefined,
    missionManager: { checkStoryFlags: () => undefined },
  };
  return { ctx, map, lockHistory, npcsByMap };
}

describe('Original movement table (maps__LakeOfRage.asm / maps__MahoganyMart1F.asm)', () => {
  it('Lake of Rage Lance leaves by teleport_from (no walk steps)', () => {
    expect(parseMovement('maps__LakeOfRage.asm', 'LakeOfRageLanceTeleportIntoSkyMovement')).toEqual(['TELEPORT']);
  });

  it('Mahogany Mart Lance: our exit steps are the original four movements, in script order', () => {
    const original = [
      'MahoganyMart1FLanceApproachPlayerMovement',
      'MahoganyMart1FLanceApproachPharmacistMovement',
      'MahoganyMart1FLanceApproachHiddenStairsMovement',
      'MahoganyMart1FLanceGoDownStairsMovement',
    ].flatMap((label) => parseMovement('maps__MahoganyMart1F.asm', label));
    expect(original).toHaveLength(8);
    expect([...LANCE_MART_EXIT_STEPS]).toEqual(original);
  });
});

describe('Lake of Rage: Lance stays visible while he talks and spins away, then disappears', () => {
  it('real dialogue clicks; hidden only after the teleport spin finishes', () => {
    const { hud, doc } = makeHud();
    const sched = new ManualScheduler();
    const flags = new Set<string>(['red_gyarados_subdued']);
    const { ctx, lockHistory, npcsByMap } = buildCtx('lake_of_rage', hud, sched, flags);
    const lance = npcsByMap.lake_of_rage.find((n: GridEntity) => n.id === 'lake_of_rage_lance') as GridEntity;
    expect(lance).toBeDefined();
    expect(isNpcActiveForStoryFlags('lake_of_rage_lance', flags)).toBe(true);

    handleLakeLance(lance, loadMap('lake_of_rage'), ctx);
    expect(hud.isDialogueOpen()).toBe(true);
    expect(isNpcActiveForStoryFlags('lake_of_rage_lance', flags)).toBe(true); // speaker is there for the text
    clickDialogueClosed(hud, doc);

    // Dialogue over, but Lance is still on the map, spinning, until the teleport finishes
    expect(sched.pending).toBeGreaterThan(0);
    expect(flags.has('lance_lake_talked')).toBe(false);
    expect(isNpcActiveForStoryFlags('lake_of_rage_lance', flags)).toBe(true);
    const seen = new Set<Direction>();
    while (sched.pending > 0) {
      seen.add(lance.direction as Direction);
      expect(isNpcActiveForStoryFlags('lake_of_rage_lance', flags)).toBe(true);
      sched.stepOne();
    }
    expect(seen.size).toBeGreaterThanOrEqual(3); // actually turned around, not a teleport pop
    expect(flags.has('lance_lake_talked')).toBe(true);
    expect(isNpcActiveForStoryFlags('lake_of_rage_lance', flags)).toBe(false);
    expect(lockHistory).toEqual([true, false]);
  });
});

describe('Mahogany Mart: Lance walks the original steps to the stairs, then disappears', () => {
  it('real dialogue clicks; walks 8 steps on real collision; flag (and hiding) only at the end', () => {
    const { hud, doc } = makeHud();
    const sched = new ManualScheduler();
    const flags = new Set<string>(['red_gyarados_subdued', 'lance_lake_talked', 'EVENT_DECIDED_TO_HELP_LANCE']);
    const { ctx, map, lockHistory, npcsByMap } = buildCtx('mahogany_mart', hud, sched, flags);
    const lance = npcsByMap.mahogany_mart.find((n: GridEntity) => n.id === 'mahogany_mart_lance') as GridEntity;
    expect(lance).toBeDefined();
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', flags)).toBe(true);
    const start = { x: lance.x, y: lance.y };

    handleLanceMartReveal(lance, map, ctx);
    expect(hud.isDialogueOpen()).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', flags)).toBe(true);
    clickDialogueClosed(hud, doc);

    // Now he walks: visible and moving, flag not yet set
    let steps = 0;
    let movedWhileVisible = false;
    while (sched.pending > 0) {
      expect(isNpcActiveForStoryFlags('mahogany_mart_lance', flags)).toBe(true);
      expect(flags.has('EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART')).toBe(false);
      sched.stepOne();
      steps++;
      if (sched.pending > 0 && (lance.x !== start.x || lance.y !== start.y)) movedWhileVisible = true;
    }
    expect(movedWhileVisible).toBe(true);
    // 8 walk steps, ending on the stairs tile (7, 3) with the same net displacement as the original movements
    expect(steps).toBeGreaterThanOrEqual(LANCE_MART_EXIT_STEPS.length);
    expect({ x: lance.x, y: lance.y }).toEqual({ x: 7, y: 3 });
    expect(flags.has('EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART')).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', flags)).toBe(false);
    expect(lockHistory).toEqual([true, false]);
  });
});
