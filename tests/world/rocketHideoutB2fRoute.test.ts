import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { MapData } from '../../src/world/mapTypes';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';

function loadB2fMap(): MapData {
  const filePath = resolve(__dirname, '../../public/assets/data/maps/team_rocket_base_b2f.json');
  return JSON.parse(readFileSync(filePath, 'utf-8')) as MapData;
}

function findGridPath(
  map: MapData,
  start: [number, number],
  goal: [number, number],
  blocked: ReadonlySet<string>
): Array<[number, number]> | null {
  const key = (x: number, y: number) => `${x},${y}`;
  const isOpen = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < map.width &&
    y < map.height &&
    (map.collisionGrid[y * map.width + x] === 0 || map.collisionGrid[y * map.width + x] === 2) &&
    !blocked.has(key(x, y));

  const queue: Array<[number, number]> = [start];
  const prev = new Map<string, [number, number] | null>();
  prev.set(key(start[0], start[1]), null);

  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    if (cx === goal[0] && cy === goal[1]) {
      const path: Array<[number, number]> = [];
      let cur: [number, number] | null = [cx, cy];
      while (cur) {
        path.push(cur);
        cur = prev.get(key(cur[0], cur[1])) ?? null;
      }
      return path.reverse();
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nk = key(nx, ny);
      if (prev.has(nk)) continue;
      if ((nx === goal[0] && ny === goal[1]) || isOpen(nx, ny)) {
        prev.set(nk, [cx, cy]);
        queue.push([nx, ny]);
      }
    }
  }
  return null;
}

function activeNpcBlockers(flags: ReadonlySet<string>, mapId: string): Set<string> {
  const blocked = new Set<string>();
  const roster = createNpcsByMap()[mapId] ?? [];
  for (const npc of roster) {
    if (isNpcActiveForStoryFlags(npc.id, flags)) {
      blocked.add(`${npc.x},${npc.y}`);
    }
  }
  return blocked;
}

describe('Rocket Hideout B2F real-path route ((3,14) -> (27,14))', () => {
  const b2f = loadB2fMap();

  it('has B1F entrance warp at (3,14) and B3F exit warp at (27,14)', () => {
    expect(b2f.warps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ x: 3, y: 14, targetMapId: 'team_rocket_base_b1f' }),
        expect.objectContaining({ x: 27, y: 14, targetMapId: 'team_rocket_base_b3f' }),
      ])
    );
  });

  it('matches TeamRocketBaseB2F.blk: row 16 is the sole static corridor between (3,14) and (27,14)', () => {
    const path = findGridPath(b2f, [3, 14], [27, 14], new Set());
    expect(path).not.toBeNull();
    expect(path!.some(([x, y]) => x === 20 && y === 16)).toBe(true);
  });

  it('keeps team_rocket_base_b2f_rocket_0 hidden from start and clears (20,16) after Ariana is defeated', () => {
    expect(isNpcActiveForStoryFlags('team_rocket_base_b2f_rocket_0', new Set())).toBe(false);

    const afterArianaFlags = new Set<string>(['EVENT_BEAT_ROCKET_EXECUTIVEF_2']);
    const blocked = activeNpcBlockers(afterArianaFlags, 'team_rocket_base_b2f');
    expect(blocked.has('20,16')).toBe(false);

    const path = findGridPath(b2f, [3, 14], [27, 14], blocked);
    expect(path).not.toBeNull();
  });

  it('documents that with empty flags Ariana blocks (20,16) (pinned by mahoganyRocketHideout.test.ts:539)', () => {
    const blocked = activeNpcBlockers(new Set<string>(), 'team_rocket_base_b2f');
    expect(blocked.has('20,16')).toBe(true);
    expect(findGridPath(b2f, [3, 14], [27, 14], blocked)).toBeNull();
  });
});
