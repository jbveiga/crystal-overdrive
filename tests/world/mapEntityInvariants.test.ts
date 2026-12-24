import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap } from '../../src/world/npcData';
import { stripMarkupChars } from '../../src/core/textSanitizer';

const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
const maps = new Map<string, any>(
  fs
    .readdirSync(mapsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => [f.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8'))])
);
const npcs = Object.entries(createNpcsByMap());

const WATER = 3;
/** Swimmers and surfing encounters that legitimately stand on water. */
const allowsWater = (mapId: string, npcId: string) =>
  ['route_40', 'route_41', 'route_19', 'route_20', 'route_21', 'cerulean_gym'].includes(mapId) ||
  mapId.includes('whirl_island') ||
  npcId === 'lake_of_rage_red_gyarados';

/**
 * Routes that currently have no direct return warp. The test compares the full list, so a new
 * one-way warp fails and so does a stale entry here.
 */
const ONE_WAY_WARPS = [
  // Elevators: the exit floor is chosen at runtime
  ...['celadon', 'goldenrod'].flatMap((city) =>
    [2, 3, 4, 5, 6].map((floor) => `${city}_dept_store_${floor}f -> ${city}_dept_store_elevator`)
  ),
  'goldenrod_dept_store_b1f -> goldenrod_dept_store_elevator',
  // Fast Ship: the gangway returns through the port the ship is bound for
  'olivine_port -> fast_ship_1f',
  // Ruins of Alph: puzzle chambers drop into the shared inner chamber
  ...['aerodactyl', 'ho_oh', 'kabuto', 'omanyte'].map(
    (c) => `ruins_of_alph_${c}_chamber -> ruins_of_alph_inner_chamber`
  ),
  // Goldenrod Underground exit shortcut (present in the data; design intent not confirmed)
  'goldenrod_underground_switch_room_entrances -> goldenrod_city',
];

describe('Map entity invariants (every NPC and warp on every map)', () => {
  it('registers NPCs only on maps that exist', () => {
    const orphans = npcs.filter(([id, list]) => list.length > 0 && !maps.has(id)).map(([id]) => id);
    expect(orphans).toEqual([]);
  });

  it('keeps persisted IDs free of characters the save sanitizer strips', () => {
    // Defeated trainers are saved by ID; a stripped ID would no longer match after loading
    const ids = [...maps.keys(), ...npcs.flatMap(([, list]) => list.flatMap((n) => [n.id, n.trainerId ?? '']))];
    expect(ids.filter((id) => stripMarkupChars(id) !== id)).toEqual([]);
  });

  it('places every NPC on a walkable tile (0 or 2), or water where allowed', () => {
    const offenders: string[] = [];
    for (const [mapId, list] of npcs) {
      const m = maps.get(mapId);
      if (!m) continue;
      for (const npc of list) {
        const inBounds = npc.x >= 0 && npc.y >= 0 && npc.x < m.width && npc.y < m.height;
        const tile = inBounds ? m.collisionGrid[npc.y * m.width + npc.x] : 'out of bounds';
        if (tile === 0 || tile === 2 || (tile === WATER && allowsWater(mapId, npc.id))) continue;
        offenders.push(`${mapId}: ${npc.id} at (${npc.x},${npc.y}) tile ${tile}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('points every warp at a map that exists', () => {
    const offenders: string[] = [];
    for (const [mapId, m] of maps) {
      for (const w of m.warps ?? []) {
        if (!maps.has(w.targetMapId)) offenders.push(`${mapId} (${w.x},${w.y}) -> missing ${w.targetMapId}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('gives every warp destination a return warp, except the listed one-way routes', () => {
    const offenders = new Set<string>();
    for (const [mapId, m] of maps) {
      for (const w of m.warps ?? []) {
        const target = maps.get(w.targetMapId);
        if (!target || w.targetMapId === mapId) continue;
        const returns =
          (target.warps ?? []).some((r: any) => r.targetMapId === mapId) ||
          Object.values(target.connections ?? {}).some((c: any) => (c?.targetMapId ?? c?.mapId ?? c) === mapId);
        if (!returns) offenders.add(`${mapId} -> ${w.targetMapId}`);
      }
    }
    expect([...offenders].sort()).toEqual([...ONE_WAY_WARPS].sort());
  });
});
