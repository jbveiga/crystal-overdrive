import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/game';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { JOHTO_LANDMARKS } from '../../src/world/townMapData';
import { FLY_LANDING_COORDS, resolveFlyDestination } from '../../src/world/map/townMapResolvers';
import {
  WATERFALL_RECTS_BY_MAP,
  hasWaterfallTiles,
  isWaterfallTile,
} from '../../src/world/waterfalls';
import { isWhirlpoolTileName } from '../../src/world/whirlpools';
import { getCaveLighting } from '../../src/world/caveLighting';
import { isDigEnvironment, isTownOrRoute } from '../../src/world/map/mapEnvironment';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { MockDocument, MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const BUNDLE_PATH = path.join(ROOT, 'public/assets/data/world_maps.json');

const allMaps: MapData[] = fs
  .readdirSync(MAPS_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(MAPS_DIR, f), 'utf8')) as MapData);
const mapsById = new Map(allMaps.map((m) => [m.id, m]));
const bundleById = new Map(
  (JSON.parse(fs.readFileSync(BUNDLE_PATH, 'utf8')) as MapData[]).map((m) => [m.id, m])
);

/** Map id -> original tileset and block file, parsed from the two map generators. */
const SOURCES = new Map<string, { tileset: string; blk: string }>();
for (const script of ['generate-authentic-tiles.cjs', 'build-tin-tower-maps.cjs']) {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', script), 'utf8');
  for (const m of src.matchAll(/\bid:\s*'(\w+)',(?:(?!\bid:)[\s\S])*?blkFile:\s*'([^']+)'/g)) {
    SOURCES.set(m[1], { tileset: /tileset:\s*'(\w+)'/.exec(m[0])?.[1] ?? 'tower', blk: m[2] });
  }
}

const collisionCache = new Map<string, string[][]>();
function getTileCollisions(tileset: string): string[][] | null {
  if (!collisionCache.has(tileset)) {
    const file = path.join(RAW_DIR, `data__tilesets__${tileset}_collision.asm`);
    if (!fs.existsSync(file)) {
      collisionCache.set(tileset, []);
      return null;
    }
    const rows = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('tilecoll'))
      .map((l) => l.split(';')[0].replace('tilecoll', '').split(',').map((t) => t.trim()));
    collisionCache.set(tileset, rows);
  }
  const rows = collisionCache.get(tileset)!;
  return rows.length > 0 ? rows : null;
}

const HOPS: Record<number, string[]> = {
  4: ['DOWN'],
  5: ['UP'],
  6: ['LEFT'],
  7: ['RIGHT'],
  8: ['DOWN', 'LEFT'],
  9: ['DOWN', 'RIGHT'],
};
const STEP: Record<string, [number, number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
};
const hopsIn = (token: string) => (token.startsWith('HOP_') ? token.slice(4).split('_') : []);

function parseOriginalFlypoints() {
  const spawnAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__spawn_points.asm'), 'utf8');
  const spawns = [...spawnAsm.matchAll(/^\s*spawn\s+([A-Z0-9_]+),\s*(-?\d+),\s*(-?\d+)/gm)].map(
    (m) => ({ mapId: m[1].toLowerCase(), x: Number(m[2]), y: Number(m[3]) })
  );

  const constAsm = fs.readFileSync(path.join(RAW_DIR, 'constants__map_data_constants.asm'), 'utf8');
  const spawnNames = [...constAsm.matchAll(/^\s*const\s+(SPAWN_[A-Z0-9_]+)/gm)].map((m) => m[1]);
  const spawnByName = new Map(spawnNames.map((name, idx) => [name, spawns[idx]]));

  const flyAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__flypoints.asm'), 'utf8');
  return [...flyAsm.matchAll(/^\s*db\s+(LANDMARK_[A-Z0-9_]+),\s*(SPAWN_[A-Z0-9_]+)/gm)].map((m) => ({
    landmark: m[1],
    spawn: m[2],
    dest: spawnByName.get(m[2])!,
  }));
}

/**
 * Intentional water override kept under "Extras to confirm":
 * - union_cave_b2f (11,31): Friday Lapras cell set to 2 by generate-authentic-tiles.cjs
 *   (documented in tests/world/battleTowerOutsideArt.test.ts).
 */
const INTENTIONAL_WATER_OVERRIDES = new Set(['union_cave_b2f 11,31']);

/**
 * Kanto flypoints not yet represented in the Johto-only TownMapUI grid (11 total).
 * Listed under OPEN_ITEMS.md.
 */
const UNIMPLEMENTED_KANTO_FLYPOINTS = new Set([
  'LANDMARK_PALLET_TOWN',
  'LANDMARK_VIRIDIAN_CITY',
  'LANDMARK_PEWTER_CITY',
  'LANDMARK_CERULEAN_CITY',
  'LANDMARK_VERMILION_CITY',
  'LANDMARK_ROCK_TUNNEL',
  'LANDMARK_LAVENDER_TOWN',
  'LANDMARK_CELADON_CITY',
  'LANDMARK_SAFFRON_CITY',
  'LANDMARK_FUCHSIA_CITY',
  'LANDMARK_CINNABAR_ISLAND',
]);

/**
 * Original spawn point is route_23 (9,6); ours flies directly inside indigo_plateau_poke_center (5,12).
 * Listed under "Extras to confirm".
 */
const FLY_DEST_OVERRIDES = new Set(['indigo_plateau']);

const JOHTO_FLYPOINT_LANDMARK_MAP: Record<string, string> = {
  LANDMARK_NEW_BARK_TOWN: 'new_bark_town',
  LANDMARK_CHERRYGROVE_CITY: 'cherrygrove_city',
  LANDMARK_VIOLET_CITY: 'violet_city',
  LANDMARK_AZALEA_TOWN: 'azalea_town',
  LANDMARK_GOLDENROD_CITY: 'goldenrod_city',
  LANDMARK_ECRUTEAK_CITY: 'ecruteak_city',
  LANDMARK_OLIVINE_CITY: 'olivine_city',
  LANDMARK_CIANWOOD_CITY: 'cianwood_city',
  LANDMARK_MAHOGANY_TOWN: 'mahogany_town',
  LANDMARK_LAKE_OF_RAGE: 'lake_of_rage',
  LANDMARK_BLACKTHORN_CITY: 'blackthorn_city',
  LANDMARK_SILVER_CAVE: 'silver_cave_outside',
  LANDMARK_INDIGO_PLATEAU: 'indigo_plateau',
};

describe('Dataset-wide field obstacles, Fly points, and Escape Rope parity', () => {
  it('1. Surf WATER tiles, WHIRLPOOL, WATERFALL, and HOP_* ledges match pokecrystal_raw across every generated map', () => {
    const waterMissing: string[] = [];
    const waterExtra: string[] = [];
    const whirlpoolMismatch: string[] = [];
    const waterfallByMap = new Map<string, Set<string>>();
    const inventedLedges: string[] = [];
    const lostLedges: string[] = [];
    let scannedMaps = 0;

    for (const map of allMaps) {
      const source = SOURCES.get(map.id);
      if (!source) continue;
      const blkPath = path.join(RAW_DIR, source.blk);
      if (!fs.existsSync(blkPath)) continue;
      const colls = getTileCollisions(source.tileset);
      if (!colls) continue;
      scannedMaps++;

      const blk = fs.readFileSync(blkPath);
      const W = map.width;

      for (let i = 0; i < map.collisionGrid.length; i++) {
        const x = i % W;
        const y = Math.floor(i / W);
        const block = colls[blk[(y >> 1) * (W / 2) + (x >> 1)]];
        if (!block) continue;
        const qx = x & 1;
        const qy = y & 1;
        const token = block[qy * 2 + qx];
        const value = map.collisionGrid[i];

        // WATER (SURF)
        const isOrigWater = token === 'WATER' || token === 'WATER_21';
        const isOrigWaterfall = token === 'WATERFALL' || token === 'WATERFALL_UP';
        if (isOrigWater && value !== 3 && !INTENTIONAL_WATER_OVERRIDES.has(`${map.id} ${x},${y}`)) {
          waterMissing.push(`${map.id} ${x},${y} (${token}->${value})`);
        }
        if (!isOrigWater && !isOrigWaterfall && value === 3) {
          waterExtra.push(`${map.id} ${x},${y} (${token}->${value})`);
        }

        // WHIRLPOOL
        const tileName = map.tileMap?.[i];
        const isOurWhirlpool = isWhirlpoolTileName(tileName);
        if ((token === 'WHIRLPOOL') !== isOurWhirlpool) {
          whirlpoolMismatch.push(`${map.id} ${x},${y} orig=${token} ours=${tileName}`);
        }
        if (token === 'WHIRLPOOL' && value !== 1) {
          whirlpoolMismatch.push(`${map.id} ${x},${y} whirlpool must start blocked (got ${value})`);
        }

        // WATERFALL
        if (isOrigWaterfall) {
          if (!waterfallByMap.has(map.id)) waterfallByMap.set(map.id, new Set());
          waterfallByMap.get(map.id)!.add(`${x},${y}`);
        }

        // One-way ledges (HOP_*)
        for (const dir of HOPS[value] ?? []) {
          const [dx, dy] = STEP[dir];
          const inBlock = qx - dx >= 0 && qx - dx < 2 && qy - dy >= 0 && qy - dy < 2;
          const before = inBlock ? block[(qy - dy) * 2 + (qx - dx)] : '';
          const diagonal = value >= 8 && block.some((t) => hopsIn(t).join() === HOPS[value].join());
          if (!diagonal && !hopsIn(token).includes(dir) && !(inBlock && hopsIn(before).includes(dir))) {
            inventedLedges.push(`${map.id} ${x},${y}=${value}`);
          }
        }
        for (const dir of hopsIn(token)) {
          const [dx, dy] = STEP[dir];
          const next =
            qx + dx >= 0 && qx + dx < 2 && qy + dy >= 0 && qy + dy < 2
              ? map.collisionGrid[i + dy * W + dx]
              : 0;
          if (!HOPS[value]?.includes(dir) && !HOPS[next]?.includes(dir)) {
            lostLedges.push(`${map.id} ${x},${y} ${dir}`);
          }
        }
      }
    }

    expect(scannedMaps).toBeGreaterThanOrEqual(330);
    expect(waterMissing).toEqual([]);
    expect(waterExtra).toEqual([]);
    expect(whirlpoolMismatch).toEqual([]);
    expect(inventedLedges).toEqual([]);
    expect(lostLedges).toEqual([]);

    // Every map with canonical WATERFALL tiles is registered in WATERFALL_RECTS_BY_MAP with exact tile sets
    const origWaterfallMaps = [...waterfallByMap.keys()].sort();
    expect(origWaterfallMaps).toEqual([
      'mount_mortar_1f_outside',
      'silver_cave_room_2',
      'tohjo_falls',
      'whirl_island_b2f',
    ]);
    expect(Object.keys(WATERFALL_RECTS_BY_MAP).sort()).toEqual(origWaterfallMaps);

    for (const mapId of origWaterfallMaps) {
      expect(hasWaterfallTiles(mapId)).toBe(true);
      const map = mapsById.get(mapId)!;
      const actual = new Set<string>();
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (isWaterfallTile(mapId, x, y)) actual.add(`${x},${y}`);
        }
      }
      expect([...actual].sort(), `${mapId} waterfall rects mismatch`).toEqual(
        [...waterfallByMap.get(mapId)!].sort()
      );
    }
  });

  it('2. Every canonical WATERFALL map blocks crossing without HM07/Rising Badge, opens with it, and never traps a save', () => {
    for (const mapId of Object.keys(WATERFALL_RECTS_BY_MAP).sort()) {
      const rect = WATERFALL_RECTS_BY_MAP[mapId][0];
      const testX = rect.x0;
      const testY = rect.y0;

      // Without Rising Badge -> blocked (1)
      const blockedMap = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8')) as MapData;
      OverworldWarpAndMapTransitionController.applyMapStoryMutations(
        {
          storyFlags: new Set<string>(),
          playerParty: [PokemonFactory.create('feraligatr', 45, ['surf', 'waterfall'])],
          inventory: { badges: ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier'], tms: ['HM07_WATERFALL'] },
          player: { x: 0, y: 0 },
        } as any,
        blockedMap
      );
      expect(blockedMap.collisionGrid[testY * blockedMap.width + testX], `${mapId} blocked without Rising Badge`).toBe(1);

      // Save standing on waterfall tile without Rising Badge -> player's tile stays passable (3)
      const saveMap = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8')) as MapData;
      OverworldWarpAndMapTransitionController.applyMapStoryMutations(
        {
          storyFlags: new Set<string>(),
          playerParty: [],
          inventory: { badges: [], tms: [] },
          player: { x: testX, y: testY },
        } as any,
        saveMap
      );
      expect(saveMap.collisionGrid[testY * saveMap.width + testX], `${mapId} save rescue`).toBe(3);

      // With Rising Badge + HM07 Waterfall -> passable water (3)
      const openMap = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8')) as MapData;
      OverworldWarpAndMapTransitionController.applyMapStoryMutations(
        {
          storyFlags: new Set<string>(),
          playerParty: [PokemonFactory.create('feraligatr', 45, ['surf', 'waterfall'])],
          inventory: {
            badges: ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'],
            tms: ['HM07_WATERFALL'],
          },
          player: { x: 0, y: 0 },
        } as any,
        openMap
      );
      expect(openMap.collisionGrid[testY * openMap.width + testX], `${mapId} open with Rising Badge + HM07`).toBe(3);

      // World bundle matches disk JSON
      expect(bundleById.get(mapId)?.collisionGrid).toEqual(mapsById.get(mapId)?.collisionGrid);
    }
  });

  it('3. Flash-needed PALETTE_DARK areas match data__maps__maps.asm across all matched maps', () => {
    const mapsAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__maps.asm'), 'utf8');
    const originalPalettes = new Map(
      [...mapsAsm.matchAll(/^\s*map\s+(\w+),.*\b(PALETTE_\w+),/gm)].map((m) => [
        m[1].toLowerCase(),
        m[2],
      ])
    );
    const mismatches: string[] = [];
    for (const map of allMaps) {
      const pal = originalPalettes.get(map.id.replace(/_/g, ''));
      if (!pal) continue;
      const wantDark = pal === 'PALETTE_DARK';
      const gotDark = getCaveLighting(map.id, new Set()) === 'dark';
      if (gotDark !== wantDark) mismatches.push(`${map.id}: got=${gotDark} want=${wantDark} (${pal})`);
    }
    expect(mismatches).toEqual([]);
  });

  it('4. Escape Rope CAVE/DUNGEON & TOWN/ROUTE tables match data__maps__maps.asm', () => {
    const mapsAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__maps.asm'), 'utf8');
    const rows = [...mapsAsm.matchAll(/^\tmap\s+(\w+),\s*\w+,\s*(\w+),/gm)].map((m) => [
      m[1].toLowerCase(),
      m[2],
    ]);
    expect(rows.length).toBeGreaterThan(350);
    for (const [name, env] of rows) {
      expect(isDigEnvironment(name), `${name} isDigEnvironment`).toBe(env === 'CAVE' || env === 'DUNGEON');
      expect(isTownOrRoute(name), `${name} isTownOrRoute`).toBe(env === 'TOWN' || env === 'ROUTE');
    }
  });

  it('5. Canonical Flypoints match flypoints.asm + spawn_points.asm (Johto + Indigo Plateau exact, 11 Kanto listed)', () => {
    const flypoints = parseOriginalFlypoints();
    expect(flypoints).toHaveLength(24);

    for (const fp of flypoints) {
      if (UNIMPLEMENTED_KANTO_FLYPOINTS.has(fp.landmark)) {
        expect(FLY_LANDING_COORDS[JOHTO_FLYPOINT_LANDMARK_MAP[fp.landmark] ?? '']).toBeUndefined();
        continue;
      }

      const lmId = JOHTO_FLYPOINT_LANDMARK_MAP[fp.landmark];
      expect(lmId, `unmapped flypoint ${fp.landmark}`).toBeDefined();
      expect(JOHTO_LANDMARKS[lmId]?.flyable, `${lmId} must be flyable`).toBe(true);

      const dest = resolveFlyDestination(lmId);
      expect(dest, `${lmId} missing FLY_LANDING_COORDS`).not.toBeNull();

      const landingMap = mapsById.get(dest!.mapId)!;
      expect(landingMap, `${dest!.mapId} missing map JSON`).toBeDefined();
      expect(landingMap.collisionGrid[dest!.y * landingMap.width + dest!.x], `${lmId} landing walkable`).toBe(0);

      if (!FLY_DEST_OVERRIDES.has(lmId)) {
        expect([dest!.mapId, dest!.x, dest!.y], `${lmId} spawn mismatch`).toEqual([
          fp.dest.mapId,
          fp.dest.x,
          fp.dest.y,
        ]);
      }

      const pcMap = mapsById.get(dest!.pokecenterMapId)!;
      expect(pcMap, `${dest!.pokecenterMapId} missing pokecenter map`).toBeDefined();
      expect(pcMap.collisionGrid[dest!.pokecenterY * pcMap.width + dest!.pokecenterX], `${lmId} PC walkable`).toBe(0);
    }

    // No extra flyable landmarks beyond canonical flypoints
    const flyableIds = Object.values(JOHTO_LANDMARKS)
      .filter((lm) => lm.flyable)
      .map((lm) => lm.id)
      .sort();
    expect(flyableIds).toEqual(Object.values(JOHTO_FLYPOINT_LANDMARK_MAP).sort());
  });
});

describe('TownMapUI Fly button executes every Johto + Indigo Plateau flypoint', () => {
  let doc: MockDocument;
  beforeEach(() => {
    doc = installMockDomGlobals().doc;
    resetDefaultContainers(doc);
  });

  it('clicks FLY on every flyable landmark and receives the matching destination', () => {
    const flyableIds = Object.values(JOHTO_FLYPOINT_LANDMARK_MAP).sort();
    const visited = new Set<string>(flyableIds);
    const onFly = vi.fn();
    const ui = new TownMapUI({ containerId: 'modal-container', onFly });

    for (const lmId of flyableIds) {
      onFly.mockClear();
      ui.open(lmId, visited);
      const modal = doc.getElementById('modal-container') as MockElement;
      const flyBtn = modal.querySelector('#town-map-fly-btn');
      expect(flyBtn, `${lmId} must render #town-map-fly-btn`).not.toBeNull();
      flyBtn!.click();
      expect(onFly).toHaveBeenCalledTimes(1);
      expect(onFly.mock.calls[0][0].id).toBe(lmId);
      expect(resolveFlyDestination(lmId)).not.toBeNull();
    }
  });
});
