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

/** Map tilesets from data__maps__maps.asm (normalized without underscores). */
function originalMapTilesets(): Record<string, string> {
  const asm = fs.readFileSync(raw('data__maps__maps.asm'), 'utf8');
  const out: Record<string, string> = {};
  for (const m of asm.matchAll(/^\s*map\s+(\w+),\s*(\w+),/gm)) {
    out[m[1].toLowerCase().replace(/_/g, '')] = m[2].replace(/^TILESET_/, '').toLowerCase();
  }
  return out;
}

/** Map block dimensions (width, height in 2x2 metatiles) from constants__map_constants.asm. */
function originalMapDims(): Record<string, { bw: number; bh: number }> {
  const asm = fs.readFileSync(raw('constants__map_constants.asm'), 'utf8');
  const out: Record<string, { bw: number; bh: number }> = {};
  for (const m of asm.matchAll(/map_const\s+(\w+),\s*(\d+),\s*(\d+)/g)) {
    out[m[1].toLowerCase().replace(/_/g, '')] = {
      bw: parseInt(m[2], 10),
      bh: parseInt(m[3], 10),
    };
  }
  return out;
}

/** Exact set of "x,y" HEADBUTT_TREE tile coordinates in the original .blk file. */
function originalTreeCoords(
  mapId: string,
  tilesets: Record<string, string>,
  dims: Record<string, { bw: number; bh: number }>,
  blkByCompact: Record<string, string>,
  collisionRowsByTileset: Record<string, string[]>
): string[] {
  const compact = mapId.replace(/_/g, '');
  const tsName = tilesets[compact];
  const dim = dims[compact];
  const blkFile = blkByCompact[compact];
  expect(tsName, `${mapId} tileset`).toBeDefined();
  expect(dim, `${mapId} dimensions`).toBeDefined();
  expect(blkFile, `${mapId} .blk file`).toBeDefined();

  const rows = collisionRowsByTileset[tsName];
  if (!rows) return []; // tileset defines no HEADBUTT_TREE metatiles

  const blk = fs.readFileSync(raw(blkFile));
  expect(blk.length, `${mapId} .blk size`).toBe(dim.bw * dim.bh);
  const coords: string[] = [];
  for (let by = 0; by < dim.bh; by++) {
    for (let bx = 0; bx < dim.bw; bx++) {
      const blockId = blk[by * dim.bw + bx];
      const cols = rows[blockId]
        .trim()
        .replace(/;.*$/, '')
        .replace('tilecoll ', '')
        .split(',')
        .map((s) => s.trim());
      for (let qi = 0; qi < 4; qi++) {
        if (cols[qi] === 'HEADBUTT_TREE') {
          const tx = bx * 2 + (qi % 2);
          const ty = by * 2 + Math.floor(qi / 2);
          coords.push(`${tx},${ty}`);
        }
      }
    }
  }
  return coords.sort();
}

function ourTreeCoords(mapId: string): string[] {
  const map = JSON.parse(
    fs.readFileSync(path.join(root, 'public/assets/data/maps', `${mapId}.json`), 'utf8')
  ) as MapData;
  const coords: string[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const i = y * map.width + x;
      if (map.collisionGrid[i] === 1 && HEADBUTT_TREE_TILES.has(map.tileMap?.[i] ?? '')) {
        coords.push(`${x},${y}`);
      }
    }
  }
  return coords.sort();
}

// Routes 45 and 46 are in TreeMonMaps (canyon set) but the original maps place no HEADBUTT_TREE
// metatile (checked against maps__Route4{5,6}.blk + johto collision), so no tree can be added.
const ORIGINAL_TREELESS = ['route_45', 'route_46'];

describe('TreeMonMaps vs Headbutt trees placed on the maps', () => {
  const listed = originalTreeMonMaps();
  const withSet = listed.filter((m) => m.set !== 'none');
  const tilesets = originalMapTilesets();
  const dims = originalMapDims();
  const blkByCompact: Record<string, string> = {};
  for (const f of fs.readdirSync(raw('')).filter((f) => f.endsWith('.blk'))) {
    blkByCompact[f.replace(/^maps__/, '').replace(/\.blk$/, '').toLowerCase()] = f;
  }
  const collisionRowsByTileset: Record<string, string[]> = {};
  for (const ts of ['johto', 'johto_modern', 'forest', 'battle_tower_outside']) {
    collisionRowsByTileset[ts] = fs
      .readFileSync(raw(`data__tilesets__${ts}_collision.asm`), 'utf8')
      .split('\n')
      .filter((l) => l.trim().startsWith('tilecoll '));
  }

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

  it.each(listed.map((m) => [m.mapId, m.set]))(
    '%s (%s): every Headbutt tree coordinate matches the original .blk',
    (mapId) => {
      const expected = originalTreeCoords(
        mapId,
        tilesets,
        dims,
        blkByCompact,
        collisionRowsByTileset
      );
      const actual = ourTreeCoords(mapId);
      expect(actual, `${mapId} Headbutt tree coordinates`).toEqual(expected);
    }
  );

  it('matches original .blk HEADBUTT_TREE coordinates on every map JSON (incl. non-TreeMon maps)', () => {
    const mapsDir = path.join(root, 'public/assets/data/maps');
    const mapIds = fs
      .readdirSync(mapsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort();

    const mismatches: string[] = [];
    let compared = 0;
    const nonZeroMaps: Record<string, number> = {};

    for (const mapId of mapIds) {
      const compact = mapId.replace(/_/g, '');
      const tsName = tilesets[compact];
      const dim = dims[compact];
      const blkFile = blkByCompact[compact];
      const actual = ourTreeCoords(mapId);

      if (!tsName || !dim || !blkFile) {
        if (actual.length > 0) {
          mismatches.push(`${mapId}: has ${actual.length} trees but missing original ref`);
        }
        continue;
      }

      compared++;
      const expected = originalTreeCoords(
        mapId,
        tilesets,
        dims,
        blkByCompact,
        collisionRowsByTileset
      );
      if (expected.length > 0) nonZeroMaps[mapId] = expected.length;
      if (actual.length !== expected.length || actual.some((c, i) => c !== expected[i])) {
        const expSet = new Set(expected);
        const actSet = new Set(actual);
        const missing = expected.filter((c) => !actSet.has(c)).length;
        const extra = actual.filter((c) => !expSet.has(c)).length;
        mismatches.push(`${mapId}: expected=${expected.length} actual=${actual.length} missing=${missing} extra=${extra}`);
      }
    }

    expect(compared).toBeGreaterThanOrEqual(217);
    expect(nonZeroMaps.battle_tower_outside).toBe(34);
    expect(nonZeroMaps.dragons_den_b1f).toBe(4);
    expect(Object.keys(nonZeroMaps).length).toBe(26);
    expect(mismatches).toEqual([]);
  });
});
