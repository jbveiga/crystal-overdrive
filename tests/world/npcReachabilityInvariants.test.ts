import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap } from '../../src/world/npcData';

const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
const maps = new Map<string, any>(
  fs
    .readdirSync(mapsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => [f.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8'))])
);
const npcsByMap = createNpcsByMap();

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

const tileAt = (m: any, x: number, y: number): number => {
  if (x < 0 || y < 0 || x >= m.width || y >= m.height) return -1;
  return m.collisionGrid[y * m.width + x];
};

const isWalkable = (t: number): boolean => t === 0 || t === 2;

const isWaterSwimmer = (mapId: string, npcId: string): boolean =>
  ['route_40', 'route_41', 'route_19', 'route_20', 'route_21', 'cerulean_gym'].includes(mapId) ||
  mapId.includes('whirl_island') ||
  npcId === 'lake_of_rage_red_gyarados' ||
  npcId === 'union_cave_lapras';

const DIR_DELTA: Record<string, readonly [number, number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
};

/** Counter NPCs facing a solid tile with a walkable tile on the other side must allow talking across the counter. */
const COUNTER_SPRITE_TYPES = new Set(['clerk', 'nurse', 'receptionist']);

/** NPCs that are deliberately unreachable on foot (scenery, dolls, behind glass, water, etc.). */
const KNOWN_NON_ADJACENT_NPCS = new Set<string>([]);

describe('NPC talkability & counter reachability invariants', () => {
  it('ensures every non-water NPC is talkable either adjacently or across a counter', () => {
    const unreachable: string[] = [];

    for (const [mapId, list] of Object.entries(npcsByMap)) {
      const m = maps.get(mapId);
      if (!m) continue;

      for (const npc of list) {
        if (isWaterSwimmer(mapId, npc.id)) continue;
        if (npc.isObstacle || npc.action === 'HIDDEN') continue;
        if (KNOWN_NON_ADJACENT_NPCS.has(`${mapId}:${npc.id}`)) continue;

        const hasAdjacentWalkable = DIRS.some(([dx, dy]) => isWalkable(tileAt(m, npc.x + dx, npc.y + dy)));
        const hasCounterWalkable =
          Boolean(npc.talkAcrossCounter) &&
          DIRS.some(([dx, dy]) => {
            const between = tileAt(m, npc.x + dx, npc.y + dy);
            const playerTile = tileAt(m, npc.x + dx * 2, npc.y + dy * 2);
            return between === 1 && isWalkable(playerTile);
          });

        if (!hasAdjacentWalkable && !hasCounterWalkable) {
          unreachable.push(
            `${mapId}: ${npc.id} (${npc.spriteType}, action=${npc.action ?? 'none'}, talkAcrossCounter=${Boolean(npc.talkAcrossCounter)}) at (${npc.x},${npc.y})`
          );
        }
      }
    }

    expect(unreachable).toEqual([]);
  });

  it('ensures every OPEN_MART and HEAL_AND_SAVE NPC is reachable adjacently or across a counter', () => {
    const unreachable: string[] = [];

    for (const [mapId, list] of Object.entries(npcsByMap)) {
      const m = maps.get(mapId);
      if (!m) continue;

      for (const npc of list) {
        if (npc.action !== 'OPEN_MART' && npc.action !== 'HEAL_AND_SAVE') continue;

        const hasAdjacentWalkable = DIRS.some(([dx, dy]) => isWalkable(tileAt(m, npc.x + dx, npc.y + dy)));
        const hasCounterWalkable =
          Boolean(npc.talkAcrossCounter) &&
          DIRS.some(([dx, dy]) => {
            const between = tileAt(m, npc.x + dx, npc.y + dy);
            const playerTile = tileAt(m, npc.x + dx * 2, npc.y + dy * 2);
            return between === 1 && isWalkable(playerTile);
          });

        if (!hasAdjacentWalkable && !hasCounterWalkable) {
          unreachable.push(`${mapId}: ${npc.id} (${npc.action}) at (${npc.x},${npc.y})`);
        }
      }
    }

    expect(unreachable).toEqual([]);
  });

  it('sets talkAcrossCounter on every clerk, nurse, and receptionist facing across a solid counter', () => {
    const missing: string[] = [];

    for (const [mapId, list] of Object.entries(npcsByMap)) {
      const m = maps.get(mapId);
      if (!m) continue;

      for (const npc of list) {
        if (!COUNTER_SPRITE_TYPES.has(npc.spriteType)) continue;
        const delta = DIR_DELTA[npc.direction];
        if (!delta) continue;
        const [dx, dy] = delta;
        const between = tileAt(m, npc.x + dx, npc.y + dy);
        const across = tileAt(m, npc.x + dx * 2, npc.y + dy * 2);
        if (between === 1 && isWalkable(across) && !npc.talkAcrossCounter) {
          missing.push(
            `${mapId}: ${npc.id} (${npc.spriteType}, facing ${npc.direction}) at (${npc.x},${npc.y})`
          );
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
