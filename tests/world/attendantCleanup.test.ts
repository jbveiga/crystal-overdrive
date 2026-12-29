import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/game';
import { createNpcsByMap } from '../../src/world/npcData';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { getVioletAndAzaleaServiceInteractions } from '../../src/world/interactions/VioletAndAzaleaServiceInteractions';
import { DEPT_STORE_FLOORS, DeptStoreElevatorUI } from '../../src/ui/DeptStoreElevatorUI';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

vi.mock('../../src/audio/BattleAudio', () => ({
  BattleAudio: new Proxy({}, { get: () => () => {} }),
}));

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

function toPascalMapName(mapId: string): string {
  return mapId
    .split('_')
    .map((p) => {
      if (/^\d+f$/i.test(p) || /^b\d+f$/i.test(p)) return p.toUpperCase();
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join('');
}

function parseOriginalObjectCoords(asmContent: string): Set<string> {
  const coords = new Set<string>();
  const re = /^\s*object_event\s+(\d+),\s*(\d+),/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(asmContent)) !== null) {
    coords.add(`${m[1]},${m[2]}`);
  }
  return coords;
}

function loadMapJson(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8'));
}

describe('Non-original ATTENDANT NPC cleanup', () => {
  it('dataset invariant: no NPC in any map has ATTENDANT in its speaker label unless the original has an object_event at that coordinate', () => {
    const allNpcs = createNpcsByMap();
    const attendants: Array<{ mapId: string; id: string; x: number; y: number; speaker: string }> = [];

    for (const [mapId, list] of Object.entries(allNpcs)) {
      for (const npc of list) {
        if ((npc.speaker || '').toUpperCase().includes('ATTENDANT')) {
          attendants.push({ mapId, id: npc.id, x: npc.x, y: npc.y, speaker: npc.speaker || '' });
        }
      }
    }

    expect(attendants.length).toBeGreaterThan(0);

    for (const npc of attendants) {
      const asmFile = `maps__${toPascalMapName(npc.mapId)}.asm`;
      const asmPath = path.join(RAW_DIR, asmFile);
      expect(fs.existsSync(asmPath), `Missing original asm ${asmFile} for ${npc.mapId}/${npc.id}`).toBe(true);
      const originalCoords = parseOriginalObjectCoords(fs.readFileSync(asmPath, 'utf8'));
      expect(
        originalCoords.has(`${npc.x},${npc.y}`),
        `NPC ${npc.id} ("${npc.speaker}") on ${npc.mapId} at (${npc.x},${npc.y}) has no matching object_event in ${asmFile}`
      ).toBe(true);
    }
  });

  it('real-path Dept. Store elevator: panel bg_event at (3,0) in goldenrod_dept_store_elevator reaches every floor in DEPT_STORE_FLOORS via real DOM clicks', () => {
    const { doc } = installMockDomGlobals();
    resetDefaultContainers(doc);
    const ui = new DeptStoreElevatorUI('modal-container');
    const elevatorMap = loadMapJson('goldenrod_dept_store_elevator');
    const panel = elevatorMap.bgEvents?.find((b) => b.x === 3 && b.y === 0);
    expect(panel?.action).toBe('DEPT_ELEVATOR_PANEL');

    const storyFlags = new Set<string>();
    for (const floor of DEPT_STORE_FLOORS) {
      let warpedTo: string | null = null;
      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
        {
          player: { x: 3, y: 1, direction: 'UP', isMoving: false },
          storyFlags,
          mapManager: { getCurrentMap: () => elevatorMap },
          openDeptElevatorModal: (id: string, onSelect: (mapId: string) => void) => {
            ui.open({ currentMapId: id, onSelectFloor: (f) => onSelect(f.mapId), onClose: () => {} });
          },
          executeWarpTransition: (warp: { targetMapId: string }) => {
            warpedTo = warp.targetMapId;
          },
          openDialogue: vi.fn(),
        } as any,
        elevatorMap,
        3,
        0
      );
      expect(handled).toBe(true);
      const modal = doc.getElementById('dept-store-elevator-overlay');
      expect(modal).toBeTruthy();
      const floorBtn = modal!.querySelector(`#elevator-floor-btn-${floor.id}`);
      expect(floorBtn, `Missing button for floor ${floor.id}`).toBeTruthy();
      floorBtn!.click();
      doc.getElementById('dept-store-elevator-overlay')!.querySelector('#elevator-travel-btn')!.click();
      expect(warpedTo).toBe(floor.mapId);
    }
  });

  it('real-path Dept. Store floors 1F-6F: every floor has no elevator attendant NPC and its panel button (3,0) opens the elevator modal', () => {
    const allNpcs = createNpcsByMap();
    const floors = ['1f', '2f', '3f', '4f', '5f', '6f'];
    for (const f of floors) {
      const mapId = `goldenrod_dept_store_${f}`;
      const npcs = allNpcs[mapId] || [];
      expect(npcs.some((n) => n.id.startsWith('dept_elevator_'))).toBe(false);
      const mapData = loadMapJson(mapId);
      let opened = false;
      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
        {
          player: { x: 3, y: 1, direction: 'UP', isMoving: false },
          storyFlags: new Set<string>(),
          mapManager: { getCurrentMap: () => mapData },
          openDeptElevatorModal: () => { opened = true; },
          executeWarpTransition: vi.fn(),
          openDialogue: vi.fn(),
        } as any,
        mapData,
        3,
        0
      );
      expect(handled).toBe(true);
      expect(opened).toBe(true);
    }
  });

  it('real-path Route 32 Miracle Seed: original CooltrainerM at (19,8) grants MIRACLE_SEED once with badge+egg and sets both original and legacy flags', () => {
    const mapData = loadMapJson('route_32');
    const giver = createNpcsByMap().route_32.find((n) => n.id === 'route_32_cooltrainer_m_19_8');
    expect(giver).toBeDefined();
    expect(giver!.x).toBe(19);
    expect(giver!.y).toBe(8);
    expect([0, 2]).toContain(mapData.collisionGrid[giver!.y * mapData.width + giver!.x]);

    const reg = getVioletAndAzaleaServiceInteractions().find((r) => r.npcIds?.includes('route_32_cooltrainer_m_19_8'))!;
    expect(reg).toBeDefined();

    const sf = new Set<string>(['falkner_defeated', 'togepi_egg_received']);
    const ctx: any = {
      storyFlags: sf,
      inventory: { balls: {}, items: {}, badges: [], tms: [] },
      playerName: 'GOLD',
      openDialogue: vi.fn((_p: string[], _s: string, cb?: () => void) => cb?.()),
      showToast: vi.fn(),
      saveCurrentGame: vi.fn(),
    };
    expect(reg.handler(giver as any, mapData, ctx)).toBe(true);
    expect(ctx.inventory.items.miracle_seed).toBe(1);
    expect(sf.has('EVENT_GOT_MIRACLE_SEED_IN_ROUTE_32')).toBe(true);
    expect(sf.has('received_miracle_seed')).toBe(true);

    // Subsequent talk does not grant a second seed
    expect(reg.handler(giver as any, mapData, ctx)).toBe(true);
    expect(ctx.inventory.items.miracle_seed).toBe(1);
  });

  it('real-path Vermilion Port Passage: original teacher at (17,1) remains on a walkable tile and passage warps connect Vermilion City and Vermilion Port', () => {
    const mapData = loadMapJson('vermilion_port_passage');
    const teacher = createNpcsByMap().vermilion_port_passage.find((n) => n.id === 'vermilion_port_passage_teacher_0');
    expect(teacher).toBeDefined();
    expect(teacher!.x).toBe(17);
    expect(teacher!.y).toBe(1);
    expect([0, 2]).toContain(mapData.collisionGrid[teacher!.y * mapData.width + teacher!.x]);
    expect(mapData.warps.some((w) => w.targetMapId === 'vermilion_city')).toBe(true);
    expect(mapData.warps.some((w) => w.targetMapId === 'vermilion_port')).toBe(true);
  });
});
