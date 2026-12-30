import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap, getNpcsForMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import type { MapData } from '../../src/types/game';

interface OriginalObject {
  x: number;
  y: number;
  sprite: string;
  eventFlag: string;
}

function parseOriginalObjects(asmFile: string): OriginalObject[] {
  const fullPath = path.resolve(__dirname, '../../scripts/pokecrystal_raw', asmFile);
  const content = fs.readFileSync(fullPath, 'utf8');
  const objects: OriginalObject[] = [];
  for (const line of content.split('\n')) {
    const match = line.match(
      /^\s*object_event\s+(\d+),\s*(\d+),\s*(SPRITE_\w+),.*?,\s*(-1|EVENT_\w+)\s*$/
    );
    if (match) {
      objects.push({
        x: Number(match[1]),
        y: Number(match[2]),
        sprite: match[3],
        eventFlag: match[4],
      });
    }
  }
  return objects;
}

function canReach(
  map: MapData,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  blockedTiles: Set<string>
): boolean {
  const visited = new Set<string>();
  const queue: Array<[number, number]> = [[startX, startY]];
  visited.add(`${startX},${startY}`);
  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    if (cx === targetX && cy === targetY) return true;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key) || blockedTiles.has(key)) continue;
      if (map.collisionGrid[ny * map.width + nx] === 0) {
        visited.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return false;
}

describe('Mahogany Town & Mahogany Mart 1F original parity', () => {
  const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
  const townMap: MapData = JSON.parse(fs.readFileSync(path.join(mapsDir, 'mahogany_town.json'), 'utf8'));
  const martMap: MapData = JSON.parse(fs.readFileSync(path.join(mapsDir, 'mahogany_mart.json'), 'utf8'));

  it('mahogany_town has only the 4 original object_event coordinates from maps__MahoganyTown.asm', () => {
    const original = parseOriginalObjects('maps__MahoganyTown.asm');
    expect(original.map((o) => `${o.x},${o.y}`)).toEqual(['19,8', '6,9', '6,14', '12,8']);

    const npcs = createNpcsByMap().mahogany_town;
    const coords = npcs.map((n) => `${n.x},${n.y}`).sort();
    expect(coords).toEqual(original.map((o) => `${o.x},${o.y}`).sort());
    expect(npcs.find((n) => n.id === 'mahogany_town_rocket_1')).toBeUndefined();
  });

  it('mahogany_mart has no non-original NPCs and matches maps__MahoganyMart1F.asm coordinates', () => {
    const original = parseOriginalObjects('maps__MahoganyMart1F.asm');
    const originalCoordSet = new Set(original.map((o) => `${o.x},${o.y}`));

    const npcs = createNpcsByMap().mahogany_mart;
    expect(npcs.find((n) => n.id === 'mahogany_mart_rocket')).toBeUndefined();
    for (const npc of npcs) {
      expect(originalCoordSet.has(`${npc.x},${npc.y}`), `${npc.id} @ ${npc.x},${npc.y}`).toBe(true);
    }
  });

  it('uses original sprites where available and original dialogue for Gramps, Lass, and Black Belt', () => {
    const all = createNpcsByMap();
    const town = all.mahogany_town;
    const mart = all.mahogany_mart;

    expect(town.find((n) => n.id === 'mahogany_rage_candy_bar_salesman')?.spriteType).toBe('pokefan_m');
    expect(town.find((n) => n.id === 'mahogany_town_gramps_1')?.spriteType).toBe('gramps');
    expect(town.find((n) => n.id === 'mahogany_gym_blocker')?.spriteType).toBe('fisherman');
    expect(town.find((n) => n.id === 'mahogany_town_lass_3')?.spriteType).toBe('girl');

    expect(town.find((n) => n.id === 'mahogany_town_gramps_1')?.pages?.join(' ')).toContain(
      'GYARADOS rampage'
    );
    expect(town.find((n) => n.id === 'mahogany_town_lass_3')?.pages?.join(' ')).toContain(
      "Visit Grandma's shop."
    );

    expect(mart.find((n) => n.id === 'mahogany_mart_black_belt_1')?.spriteType).toBe('black_belt');
    expect(mart.find((n) => n.id === 'mahogany_mart_black_belt_1')?.pages?.join(' ')).toContain(
      'MAGIKARP are just worthless'
    );
    expect(mart.find((n) => n.id === 'mahogany_mart_granny_2')?.spriteType).toBe('granny');
    expect(mart.find((n) => n.id === 'mahogany_mart_lance')?.spriteType).toBe('lance');
  });

  it('player can walk from the Route 43 entrance (9, 2) straight into the Mart door (11, 7) on a new game', () => {
    const martWarp = townMap.warps.find((w) => w.targetMapId === 'mahogany_mart');
    expect(martWarp).toMatchObject({ x: 11, y: 7 });

    const active = getNpcsForMap('mahogany_town', new Set());
    const blocked = new Set(active.map((n) => `${n.x},${n.y}`));
    expect(blocked.has('11,8')).toBe(false);
    expect(canReach(townMap, 9, 2, 11, 7, blocked)).toBe(true);
    expect(martMap.warps.some((w) => w.targetMapId === 'mahogany_town')).toBe(true);
  });

  it('Gym blocker blocks (6, 13) until the Rocket Hideout is cleared, then despawns', () => {
    const gymWarp = townMap.warps.find((w) => w.targetMapId === 'mahogany_gym');
    expect(gymWarp).toMatchObject({ x: 6, y: 13 });

    const beforeActive = getNpcsForMap('mahogany_town', new Set());
    const beforeBlocked = new Set(beforeActive.map((n) => `${n.x},${n.y}`));
    expect(beforeBlocked.has('6,14')).toBe(true);
    expect(canReach(townMap, 9, 2, 6, 13, beforeBlocked)).toBe(false);

    for (const flag of ['rocket_base_generator_cleared', 'EVENT_CLEARED_ROCKET_HIDEOUT', 'EVENT_MAHOGANY_TOWN_POKEFAN_M_BLOCKS_GYM']) {
      const afterActive = getNpcsForMap('mahogany_town', new Set([flag]));
      const afterBlocked = new Set(afterActive.map((n) => `${n.x},${n.y}`));
      expect(afterBlocked.has('6,14'), flag).toBe(false);
      expect(canReach(townMap, 9, 2, 6, 13, afterBlocked), flag).toBe(true);
    }
  });

  it('Pokefan M stays until Pryce/Radio Tower takeover flag, and Lance/Granny/Pharmacist/Black Belt follow story flags', () => {
    expect(isNpcActiveForStoryFlags('mahogany_rage_candy_bar_salesman', new Set())).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_rage_candy_bar_salesman', new Set(['EVENT_CLEARED_ROCKET_HIDEOUT']))).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_rage_candy_bar_salesman', new Set(['pryce_defeated']))).toBe(false);
    expect(
      isNpcActiveForStoryFlags('mahogany_rage_candy_bar_salesman', new Set(['EVENT_MAHOGANY_TOWN_POKEFAN_M_BLOCKS_EAST']))
    ).toBe(false);

    const beforeLake = new Set<string>();
    expect(isNpcActiveForStoryFlags('mahogany_mart_pharmacist_0', beforeLake)).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_mart_black_belt_1', beforeLake)).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', beforeLake)).toBe(false);
    expect(isNpcActiveForStoryFlags('mahogany_mart_granny_2', beforeLake)).toBe(false);
    expect(isNpcActiveForStoryFlags('mahogany_town_lass_3', beforeLake)).toBe(false);

    const afterLake = new Set<string>(['red_gyarados_subdued']);
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', afterLake)).toBe(true);

    const afterHideout = new Set<string>(['EVENT_CLEARED_ROCKET_HIDEOUT']);
    expect(isNpcActiveForStoryFlags('mahogany_mart_pharmacist_0', afterHideout)).toBe(false);
    expect(isNpcActiveForStoryFlags('mahogany_mart_black_belt_1', afterHideout)).toBe(false);
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', afterHideout)).toBe(false);
    expect(isNpcActiveForStoryFlags('mahogany_mart_granny_2', afterHideout)).toBe(true);
    expect(isNpcActiveForStoryFlags('mahogany_town_lass_3', afterHideout)).toBe(true);
  });

  it('old saves referencing removed NPC ids are harmless', () => {
    const legacySaveFlags = new Set(['mahogany_town_rocket_1', 'mahogany_mart_rocket', 'red_gyarados_subdued']);
    expect(getNpcsForMap('mahogany_town', legacySaveFlags).some((n) => n.id === 'mahogany_town_rocket_1')).toBe(false);
    expect(getNpcsForMap('mahogany_mart', legacySaveFlags).some((n) => n.id === 'mahogany_mart_rocket')).toBe(false);
    expect(isNpcActiveForStoryFlags('mahogany_mart_lance', legacySaveFlags)).toBe(true);
  });
});
