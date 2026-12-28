import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../src/types/game';
import { applyTohjoFallsWaterfallGate, isTohjoWaterfallTile } from '../src/world/tohjoFalls';
import { ModernHMHandler } from '../src/world/ModernHMHandler';
import {
  UNDERGROUND_DOORS,
  applyUndergroundSwitchDoors,
  getSwitchPosition,
  toggleUndergroundSwitch,
  type UndergroundSwitchId,
} from '../src/world/undergroundSwitchDoors';

function loadMap(mapId: string): MapData {
  const filePath = path.resolve(process.cwd(), `public/assets/data/maps/${mapId}.json`);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as MapData;
}

function canReach(
  map: MapData,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  passable: Set<number>,
  maxY = map.height - 1
): boolean {
  const seen = new Set<number>([startY * map.width + startX]);
  const q: [number, number][] = [[startX, startY]];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    if (x === goalX && y === goalY) return true;
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= map.width || ny > maxY) continue;
      const idx = ny * map.width + nx;
      if (seen.has(idx)) continue;
      if (!passable.has(map.collisionGrid[idx])) continue;
      seen.add(idx);
      q.push([nx, ny]);
    }
  }
  return false;
}

describe('Tohjo Falls Waterfall Gate', () => {
  it('blocks crossing without Waterfall and allows crossing with Waterfall', () => {
    const blocked = loadMap('tohjo_falls');
    applyTohjoFallsWaterfallGate(blocked, false);
    expect(isTohjoWaterfallTile(9, 9)).toBe(true);
    expect(isTohjoWaterfallTile(20, 7)).toBe(true);
    expect(blocked.collisionGrid[9 * blocked.width + 9]).toBe(1);
    expect(blocked.collisionGrid[7 * blocked.width + 20]).toBe(1);
    expect(canReach(blocked, 13, 15, 25, 15, new Set([0, 3]), 15)).toBe(false);

    const open = loadMap('tohjo_falls');
    applyTohjoFallsWaterfallGate(open, true);
    expect(open.collisionGrid[9 * open.width + 9]).toBe(3);
    expect(open.collisionGrid[7 * open.width + 20]).toBe(3);
    expect(canReach(open, 13, 15, 25, 15, new Set([0, 3]), 15)).toBe(true);
  });

  it('does not trap a save already standing on an east waterfall tile without Waterfall', () => {
    const map = loadMap('tohjo_falls');
    applyTohjoFallsWaterfallGate(map, false, 20, 7);
    expect(map.collisionGrid[7 * map.width + 20]).toBe(3);
    expect(map.collisionGrid[7 * map.width + 21]).toBe(1);
  });

  it('accepts every canonical HM07 Waterfall learner from pokecrystal_raw (including Dratini line and Mew)', () => {
    const tmhm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__pokemon__base_stats__tmhm.asm'),
      'utf-8'
    );
    const waterfallLearners: string[] = [];
    for (const line of tmhm.split('\n')) {
      const m = line.match(/^([a-z0-9_]+):\s*tmhm\s*(.*)$/);
      if (!m) continue;
      const moves = m[2].split(',').map((s) => s.trim());
      if (moves.includes('WATERFALL')) waterfallLearners.push(m[1].replace(/_/g, ''));
    }
    expect(waterfallLearners.length).toBeGreaterThan(20);
    const missing = waterfallLearners.filter(
      (sp) => !ModernHMHandler.canSpeciesUseFieldHM(sp, 'waterfall')
    );
    expect(missing).toEqual([]);
  });
});

describe('Goldenrod Underground Switch Doors', () => {
  it('matches all 11 ugdoor_def coordinates from pokecrystal_raw', () => {
    const asm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/maps__GoldenrodUndergroundSwitchRoomEntrances.asm'),
      'utf-8'
    );
    expect(UNDERGROUND_DOORS).toHaveLength(11);
    for (const door of UNDERGROUND_DOORS) {
      expect(asm).toMatch(new RegExp(`ugdoor_def\\s+${door.x},\\s*${door.y === 8 || door.y === 12 ? door.y - 2 : door.y},`));
    }
  });

  it('keeps warehouse blocked initially and opens with canonical order 3 -> 2 -> 1', () => {
    const map = loadMap('goldenrod_underground_switch_room_entrances');
    const flags = new Set<string>();
    applyUndergroundSwitchDoors(map, flags);
    expect(canReach(map, 23, 3, 22, 10, new Set([0]))).toBe(false);

    toggleUndergroundSwitch(flags, 3);
    toggleUndergroundSwitch(flags, 2);
    toggleUndergroundSwitch(flags, 1);
    applyUndergroundSwitchDoors(map, flags);

    expect(getSwitchPosition(flags)).toBe(6);
    expect(canReach(map, 23, 3, 22, 10, new Set([0]))).toBe(true);
    expect(canReach(map, 23, 3, 23, 10, new Set([0]))).toBe(true);
  });

  it('handles Emergency Switch ON -> position 6 reset and OFF -> all closed', () => {
    const map = loadMap('goldenrod_underground_switch_room_entrances');
    const flags = new Set<string>();
    const onResult = toggleUndergroundSwitch(flags, 'EMERGENCY');
    expect(onResult.isOn).toBe(true);
    expect(onResult.position).toBe(6);
    applyUndergroundSwitchDoors(map, flags);
    expect(canReach(map, 23, 3, 22, 10, new Set([0]))).toBe(true);

    const offResult = toggleUndergroundSwitch(flags, 'EMERGENCY');
    expect(offResult.isOn).toBe(false);
    expect(offResult.position).toBe(0);
    applyUndergroundSwitchDoors(map, flags);
    expect(canReach(map, 23, 3, 22, 10, new Set([0]))).toBe(false);
  });

  it('never traps the player under any switch order', () => {
    const switches: UndergroundSwitchId[] = [1, 2, 3];
    const switchStanding: Record<1 | 2 | 3, [number, number]> = {
      1: [16, 2],
      2: [10, 2],
      3: [2, 2],
    };
    const perms: (1 | 2 | 3)[][] = [
      [1, 2, 3],
      [1, 3, 2],
      [2, 1, 3],
      [2, 3, 1],
      [3, 1, 2],
      [3, 2, 1],
    ];
    for (const order of perms) {
      const map = loadMap('goldenrod_underground_switch_room_entrances');
      const flags = new Set<string>();
      for (const s of order) {
        toggleUndergroundSwitch(flags, s);
        applyUndergroundSwitchDoors(map, flags);
        const [px, py] = switchStanding[s];
        // The top corridor (y=2..5) is always walkable between entry (23,3) and all 3 switches
        expect(canReach(map, px, py, 23, 3, new Set([0]))).toBe(true);
      }
      void switches;
    }
  });
});
