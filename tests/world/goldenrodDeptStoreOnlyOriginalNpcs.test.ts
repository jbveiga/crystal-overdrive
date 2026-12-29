/**
 * Goldenrod Dept. Store (1F-6F, B1F, Elevator, Roof): only people from the original game stand there,
 * the drink vending machines are bg_events (as in the original), and they still sell through the real key path.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getNpcsForMap } from '../../src/world/npcData';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import type { MapData } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');
const RAW = path.join(ROOT, 'scripts/pokecrystal_raw');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const FLOORS: Record<string, string> = {
  goldenrod_dept_store_1f: 'GoldenrodDeptStore1F',
  goldenrod_dept_store_2f: 'GoldenrodDeptStore2F',
  goldenrod_dept_store_3f: 'GoldenrodDeptStore3F',
  goldenrod_dept_store_4f: 'GoldenrodDeptStore4F',
  goldenrod_dept_store_5f: 'GoldenrodDeptStore5F',
  goldenrod_dept_store_6f: 'GoldenrodDeptStore6F',
  goldenrod_dept_store_b1f: 'GoldenrodDeptStoreB1F',
  goldenrod_dept_store_elevator: 'GoldenrodDeptStoreElevator',
  goldenrod_dept_store_roof: 'GoldenrodDeptStoreRoof',
};

const originalObjects = (asmName: string): Set<string> => {
  const src = fs.readFileSync(path.join(RAW, `maps__${asmName}.asm`), 'utf8');
  const out = new Set<string>();
  for (const m of src.matchAll(/^\s*object_event\s+(\d+),\s*(\d+),/gm)) out.add(`${m[1]},${m[2]}`);
  return out;
};

describe('Goldenrod Dept. Store has only original NPCs', () => {
  for (const [mapId, asm] of Object.entries(FLOORS)) {
    it(`${mapId}: every NPC stands where an original object_event stands`, () => {
      const original = originalObjects(asm);
      const ours = getNpcsForMap(mapId).map((n) => `${n.x},${n.y}`);
      for (const pos of ours) expect(original.has(pos), `${mapId} ${pos}`).toBe(true);
    });
  }

  it('the removed extras are gone', () => {
    const all = Object.keys(FLOORS).flatMap((id) => getNpcsForMap(id).map((n) => n.id));
    for (const id of ['dept_girl_6f', 'rooftop_camper', 'dept_vending_roof', 'dept_vending_6f']) {
      expect(all).not.toContain(id);
    }
  });
});

describe('Goldenrod Dept. Store vending machines (real interaction path)', () => {
  const map6f = readMap('goldenrod_dept_store_6f');
  const originalVending = [...fs
    .readFileSync(path.join(RAW, 'maps__GoldenrodDeptStore6F.asm'), 'utf8')
    .matchAll(/bg_event\s+(\d+),\s*(\d+),\s*BGEVENT_UP,\s*GoldenrodVendingMachine/g)].map((m) => [+m[1], +m[2]]);

  it('the original has vending machines and every one of them opens the drink shop', () => {
    expect(originalVending.length).toBeGreaterThan(0);
    for (const [x, y] of originalVending) {
      const openMart = vi.fn();
      const ctx = {
        openDialogue: (_p: string[], _s?: string, onClose?: () => void) => onClose?.(),
        openMart,
        mapManager: { getCurrentMap: () => map6f, checkBgEvent: (bx: number, by: number) => map6f.bgEvents?.find((b) => b.x === bx && b.y === by) },
      } as any;
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map6f, x, y), `vending ${x},${y}`).toBe(true);
      expect(openMart, `vending ${x},${y}`).toHaveBeenCalledWith('goldenrod_dept_store_6f');
    }
  });

  it('the roof has no drink machine of its own (the original has only the Poké Doll machine)', () => {
    const roof = readMap('goldenrod_dept_store_roof');
    expect((roof.bgEvents ?? []).filter((b) => b.action === 'VENDING_MACHINE')).toHaveLength(0);
    expect(getNpcsForMap('goldenrod_dept_store_roof').some((n) => n.action === 'VENDING_MACHINE')).toBe(false);
  });
});
