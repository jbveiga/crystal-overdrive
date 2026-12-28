import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/game';
import { HEADBUTT_TREE_TILES } from '../../src/world/interactions/HeadbuttInteractions';
import { HEADBUTT_DATA } from '../../src/world/headbuttData';

const root = path.resolve(__dirname, '../..');
const raw = (f: string) => path.join(root, 'scripts/pokecrystal_raw', f);

/** Maps listed in TreeMonMaps with a real (non-NONE) set, read from the original asm. */
function originalTreeMonMaps(): Array<{ mapId: string; set: string }> {
  const asm = fs.readFileSync(raw('data__wild__treemon_maps.asm'), 'utf8');
  const block = asm.split('RockMonMaps:')[0].split('TreeMonMaps:')[1];
  return [...block.matchAll(/treemon_map\s+(\w+),\s*TREEMON_SET_(\w+)/g)].map((m) => ({
    mapId: m[1].toLowerCase(),
    set: m[2].toLowerCase(),
  }));
}

/** Count of blocks in the original .blk whose johto collision row has a HEADBUTT_TREE quadrant. */
function originalTreeBlocks(blkFile: string): number {
  const rows = fs
    .readFileSync(raw('data__tilesets__johto_collision.asm'), 'utf8')
    .split('\n')
    .filter((l) => l.trim().startsWith('tilecoll '));
  const blk = fs.readFileSync(raw(blkFile));
  let n = 0;
  for (const b of blk) if (rows[b]?.includes('HEADBUTT_TREE')) n++;
  return n;
}

function treeTiles(mapId: string): number {
  const map = JSON.parse(
    fs.readFileSync(path.join(root, 'public/assets/data/maps', `${mapId}.json`), 'utf8')
  ) as MapData;
  let n = 0;
  map.tileMap?.forEach((t, i) => {
    if (map.collisionGrid[i] === 1 && HEADBUTT_TREE_TILES.has(t)) n++;
  });
  return n;
}

// Routes 45 and 46 are in TreeMonMaps (canyon set) but the original maps place no HEADBUTT_TREE
// metatile (checked against maps__Route4{5,6}.blk + johto collision), so no tree can be added.
const ORIGINAL_TREELESS = ['route_45', 'route_46'];

describe('TreeMonMaps vs Headbutt trees placed on the maps', () => {
  const listed = originalTreeMonMaps();
  const withSet = listed.filter((m) => m.set !== 'none');

  it('headbutt.json lists exactly the original TreeMonMaps and sets', () => {
    expect(listed.length).toBe(34);
    expect(Object.fromEntries(listed.map((m) => [m.mapId, m.set]))).toEqual(HEADBUTT_DATA.maps);
  });

  it.each(withSet.map((m) => [m.mapId, m.set]))(
    '%s (%s): trees on the map match the original map',
    (mapId) => {
      if (ORIGINAL_TREELESS.includes(mapId)) {
        const file = `maps__${mapId.replace(/^route_/, 'Route')}.blk`;
        expect(originalTreeBlocks(file), `${mapId} original`).toBe(0);
        expect(treeTiles(mapId), `${mapId} ours`).toBe(0);
      } else {
        expect(treeTiles(mapId), mapId).toBeGreaterThan(0);
      }
    }
  );
});
