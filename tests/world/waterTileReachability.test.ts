import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { createMahoganyToIndigoNpcs } from '../../src/world/npcs/mahoganyToIndigoNpcs';
import { EAST_JOHTO_GENERATED_NPCS } from '../../src/world/generated-npcs/eastJohtoGeneratedNpcs';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const repoRoot = path.resolve(__dirname, '../..');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');
const rawDir = path.join(repoRoot, 'scripts/pokecrystal_raw');
const tilesDir = path.join(repoRoot, 'public/assets/tiles');

/**
 * Maps whose canonical waterEncounters exist in scripts/pokecrystal_raw/data__wild__johto_water.asm
 * but whose canonical .blk map geometry is absent from the local scripts/pokecrystal_raw/ snapshot.
 * Remove an entry as soon as its canonical .blk is added and regenerated.
 */
const MISSING_CANONICAL_BLK_ALLOWLIST: Record<
  string,
  { expectedMissingBlk: string; reason: string }
> = {
  dark_cave_violet_entrance: {
    expectedMissingBlk: 'maps__DarkCaveVioletEntrance.blk',
    reason: 'Placeholder 20x18 map with 0 water tiles; canonical .blk not in scripts/pokecrystal_raw/',
  },
  dark_cave_blackthorn_entrance: {
    expectedMissingBlk: 'maps__DarkCaveBlackthornEntrance.blk',
    reason: 'Placeholder 20x18 map with 0 water tiles; canonical .blk not in scripts/pokecrystal_raw/',
  },
  silver_cave_outside: {
    expectedMissingBlk: 'maps__SilverCaveOutside.blk',
    reason:
      'Built from maps__unused__BetaSilverCaveOutside.blk whose 4 water tiles are walled off even under raw kanto_collision.asm; canonical .blk not in scripts/pokecrystal_raw/',
  },
};

const mapFiles = fs
  .readdirSync(mapsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const allMapsById = new Map<string, MapData>(
  mapFiles.map((f) => {
    const id = f.slice(0, -'.json'.length);
    return [id, JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')) as MapData];
  })
);

const worldBundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as MapData[];
const bundleById = new Map<string, MapData>(worldBundle.map((m) => [m.id, m]));

const waterMapIds = [...allMapsById.entries()]
  .filter(([, map]) => Array.isArray(map.waterEncounters) && map.waterEncounters.length > 0)
  .map(([id]) => id)
  .sort();

interface EntryTile {
  x: number;
  y: number;
  isWaterConn: boolean;
}

function isPassable(v: number): boolean {
  return v === 0 || v === 2 || v === 3;
}

function collectEntryTiles(map: MapData): EntryTile[] {
  const entries: EntryTile[] = [];
  const W = map.width;
  const H = map.height;

  // Incoming warps from every other map
  for (const other of allMapsById.values()) {
    for (const w of other.warps ?? []) {
      if (w.targetMapId === map.id && w.targetX >= 0 && w.targetX < W && w.targetY >= 0 && w.targetY < H) {
        entries.push({ x: w.targetX, y: w.targetY, isWaterConn: false });
      }
    }
  }

  // Boundary tiles aligned with connected maps
  for (const [side, conn] of Object.entries(map.connections ?? {})) {
    const other = allMapsById.get(conn.mapId);
    if (!other) continue;
    const off = (conn.offset ?? 0) * 2;
    if (side === 'NORTH') {
      for (let x = 0; x < W; x++) {
        const ox = x - off;
        if (ox >= 0 && ox < other.width) {
          const ov = other.collisionGrid[(other.height - 1) * other.width + ox];
          if (isPassable(ov)) entries.push({ x, y: 0, isWaterConn: ov === 3 });
        }
      }
    } else if (side === 'SOUTH') {
      for (let x = 0; x < W; x++) {
        const ox = x - off;
        if (ox >= 0 && ox < other.width) {
          const ov = other.collisionGrid[ox];
          if (isPassable(ov)) entries.push({ x, y: H - 1, isWaterConn: ov === 3 });
        }
      }
    } else if (side === 'WEST') {
      for (let y = 0; y < H; y++) {
        const oy = y - off;
        if (oy >= 0 && oy < other.height) {
          const ov = other.collisionGrid[oy * other.width + (other.width - 1)];
          if (isPassable(ov)) entries.push({ x: 0, y, isWaterConn: ov === 3 });
        }
      }
    } else if (side === 'EAST') {
      for (let y = 0; y < H; y++) {
        const oy = y - off;
        if (oy >= 0 && oy < other.height) {
          const ov = other.collisionGrid[oy * other.width];
          if (isPassable(ov)) entries.push({ x: W - 1, y, isWaterConn: ov === 3 });
        }
      }
    }
  }

  return entries;
}

interface ReachabilityResult {
  totalWater: number;
  reachableWater: number;
  shoreAdjacentTiles: Array<{ x: number; y: number; shoreX: number; shoreY: number }>;
  enteredViaWaterConn: boolean;
  entryCount: number;
}

function analyzeWaterReachability(map: MapData, seedCoords?: Array<{ x: number; y: number }>): ReachabilityResult {
  const W = map.width;
  const H = map.height;
  const g = map.collisionGrid;
  const totalWater = g.filter((v) => v === 3).length;

  const entries = seedCoords
    ? seedCoords.map((c) => ({ x: c.x, y: c.y, isWaterConn: false }))
    : collectEntryTiles(map);

  const visited = new Uint8Array(W * H);
  const queue: number[] = [];
  let head = 0;
  let enteredViaWaterConn = false;

  for (const e of entries) {
    const idx = e.y * W + e.x;
    if (isPassable(g[idx]) && !visited[idx]) {
      visited[idx] = 1;
      queue.push(idx);
      if (e.isWaterConn && g[idx] === 3) enteredViaWaterConn = true;
    }
  }

  const dirs: ReadonlyArray<[number, number, number]> = [
    [0, -1, 5], // UP (HOP_UP)
    [0, 1, 4],  // DOWN (HOP_DOWN)
    [-1, 0, 6], // LEFT (HOP_LEFT)
    [1, 0, 7],  // RIGHT (HOP_RIGHT)
  ];

  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % W;
    const y = (idx - x) / W;

    for (const [dx, dy, ledge] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const nidx = ny * W + nx;
      const v = g[nidx];

      if (isPassable(v)) {
        if (!visited[nidx]) {
          visited[nidx] = 1;
          queue.push(nidx);
        }
      } else if (v === ledge) {
        const lx = nx + dx;
        const ly = ny + dy;
        if (lx >= 0 && lx < W && ly >= 0 && ly < H) {
          const lidx = ly * W + lx;
          if (isPassable(g[lidx]) && !visited[lidx]) {
            visited[lidx] = 1;
            queue.push(lidx);
          }
        }
      }
    }
  }

  let reachableWater = 0;
  const shoreAdjacentTiles: Array<{ x: number; y: number; shoreX: number; shoreY: number }> = [];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (g[idx] === 3 && visited[idx]) {
        reachableWater++;
        for (const [dx, dy] of dirs) {
          const sx = x + dx;
          const sy = y + dy;
          if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
          const sidx = sy * W + sx;
          if ((g[sidx] === 0 || g[sidx] === 2) && visited[sidx]) {
            shoreAdjacentTiles.push({ x, y, shoreX: sx, shoreY: sy });
            break;
          }
        }
      }
    }
  }

  return {
    totalWater,
    reachableWater,
    shoreAdjacentTiles,
    enteredViaWaterConn,
    entryCount: entries.length,
  };
}

describe('Dataset-wide water tile reachability for maps with waterEncounters', () => {
  it('scans all maps with non-empty waterEncounters and keeps world_maps.json in sync', () => {
    expect(waterMapIds.length).toBe(38);
    for (const id of waterMapIds) {
      const fileMap = allMapsById.get(id)!;
      const bundleMap = bundleById.get(id);
      expect(bundleMap, `Missing ${id} in world_maps.json`).toBeDefined();
      expect(bundleMap!.width).toBe(fileMap.width);
      expect(bundleMap!.height).toBe(fileMap.height);
      expect(bundleMap!.collisionGrid).toEqual(fileMap.collisionGrid);
      expect(bundleMap!.waterEncounters).toEqual(fileMap.waterEncounters);
    }
  });

  it('keeps MISSING_CANONICAL_BLK_ALLOWLIST tight and free of stale entries', () => {
    const allowlistIds = Object.keys(MISSING_CANONICAL_BLK_ALLOWLIST).sort();
    for (const id of allowlistIds) {
      const entry = MISSING_CANONICAL_BLK_ALLOWLIST[id];
      expect(
        fs.existsSync(path.join(rawDir, entry.expectedMissingBlk)),
        `${entry.expectedMissingBlk} now exists in scripts/pokecrystal_raw/ — fix ${id} and remove from allowlist`
      ).toBe(false);

      const map = allMapsById.get(id)!;
      const result = analyzeWaterReachability(map);
      expect(
        result.reachableWater,
        `${id} now has reachable water tiles — remove from MISSING_CANONICAL_BLK_ALLOWLIST`
      ).toBe(0);
    }
  });

  it.each(waterMapIds.filter((id) => !(id in MISSING_CANONICAL_BLK_ALLOWLIST)))(
    '%s: has reachable water tiles (from shore or water connection) and rolls water encounters',
    (mapId) => {
      const map = allMapsById.get(mapId)!;
      const result = analyzeWaterReachability(map);

      expect(result.totalWater, `${mapId} has 0 water tiles (collisionGrid === 3)`).toBeGreaterThan(0);
      expect(
        result.reachableWater,
        `${mapId} has ${result.totalWater} water tiles but 0 reachable from ${result.entryCount} entries`
      ).toBeGreaterThan(0);
      expect(
        result.shoreAdjacentTiles.length > 0 || result.enteredViaWaterConn,
        `${mapId} water tiles cannot be entered from a reachable shore or water connection`
      ).toBe(true);

      const mm = new MapManager();
      mm.registerMap(map);
      mm.setCurrentMap(mapId);
      const rolls = [0.3, 0.75, 0.95];
      for (let i = 0; i < map.waterEncounters!.length; i++) {
        let call = 0;
        const enc = mm.rollWildEncounter(
          3,
          undefined,
          () => (++call === 1 ? 0.001 : call === 2 ? rolls[i] : 0.5),
          'DAY'
        );
        expect(enc).not.toBeNull();
        expect(enc!.speciesId).toBe(map.waterEncounters![i].speciesId);
      }
    }
  );
});

describe('Canonical Blackthorn City water moat restoration', () => {
  const blackthorn = allMapsById.get('blackthorn_city')!;

  it('uses canonical maps__BlackthornCity.blk in generate-authentic-tiles.cjs', () => {
    const genSrc = fs.readFileSync(path.join(repoRoot, 'scripts/generate-authentic-tiles.cjs'), 'utf8');
    const blockMatch = genSrc.match(/buildMapFromBlk\(\{[\s\S]*?id:\s*'blackthorn_city'[\s\S]*?\}\);/);
    expect(blockMatch).not.toBeNull();
    expect(blockMatch![0]).toContain("blkFile: 'maps__BlackthornCity.blk'");
    expect(blockMatch![0]).not.toContain('BetaBlackthornCity');
  });

  it('exposes all 80 moat water tiles reachable from Poke Center, Gym, Dragons Den, and Ice Path', () => {
    const origins = [
      { x: 21, y: 29 }, // Poke Center
      { x: 18, y: 11 }, // Gym
      { x: 20, y: 1 },  // Dragon's Den
      { x: 36, y: 9 },  // Ice Path
    ];
    for (const origin of origins) {
      const r = analyzeWaterReachability(blackthorn, [origin]);
      expect(r.totalWater).toBe(80);
      expect(r.reachableWater).toBe(80);
      expect(r.shoreAdjacentTiles.length).toBeGreaterThanOrEqual(1);
    }

    for (const w of blackthorn.warps) {
      expect(blackthorn.collisionGrid[w.y * blackthorn.width + w.x]).toBe(0);
    }
  });

  it('places all Blackthorn City NPCs (including Santos at canonical 22, 20) on walkable tiles', () => {
    const manualNpcs = createMahoganyToIndigoNpcs(() => ({})).blackthorn_city ?? [];
    const generatedNpcs = EAST_JOHTO_GENERATED_NPCS.blackthorn_city ?? [];
    const allNpcs = [...manualNpcs, ...generatedNpcs];
    expect(allNpcs.length).toBeGreaterThanOrEqual(8);

    for (const npc of allNpcs) {
      expect(
        blackthorn.collisionGrid[npc.y * blackthorn.width + npc.x],
        `NPC ${npc.id} at (${npc.x}, ${npc.y}) must stand on walkable tile 0`
      ).toBe(0);
    }
    const santos = manualNpcs.find((n) => n.id === 'santos_of_saturday');
    expect(santos).toBeDefined();
    expect(santos!.x).toBe(22);
    expect(santos!.y).toBe(20);
  });

  it('has base and animated water tile PNGs on disk for every Blackthorn water tile', () => {
    const waterTileNames = new Set<string>();
    for (let i = 0; i < blackthorn.collisionGrid.length; i++) {
      if (blackthorn.collisionGrid[i] === 3) waterTileNames.add(blackthorn.tileMap[i]);
    }
    expect(waterTileNames.size).toBeGreaterThan(0);
    for (const tileName of waterTileNames) {
      expect(fs.existsSync(path.join(tilesDir, `${tileName}.png`)), `${tileName}.png`).toBe(true);
      expect(fs.existsSync(path.join(tilesDir, `${tileName}__w1.png`)), `${tileName}__w1.png`).toBe(true);
      expect(fs.existsSync(path.join(tilesDir, `${tileName}__w2.png`)), `${tileName}__w2.png`).toBe(true);
    }
  });

  it('allows initiating Surf from the Blackthorn shore with HM03 + Fog Badge', () => {
    const r = analyzeWaterReachability(blackthorn);
    const shore = r.shoreAdjacentTiles[0];
    expect(shore).toBeDefined();

    let surfEnabled = false;
    let dialoguePages: string[] = [];
    const handled = handleOverworldItemsAndHMObstacles(
      {
        playerName: 'GOLD',
        player: { x: shore.shoreX, y: shore.shoreY },
        isSurfing: false,
        overworldItemManager: new OverworldItemManager(),
        playerParty: [PokemonFactory.create('feraligatr', 40, ['surf', 'bite', 'slash', 'scaryface'])],
        inventory: {
          money: 0,
          badges: ['fog'],
          items: {},
          balls: {},
          tms: ['HM03'],
          keyItems: [],
        },
        storyFlags: new Set<string>(),
        openDialogue: (pages, _speaker, onComplete) => {
          dialoguePages = pages;
          onComplete?.();
        },
        showToast: () => {},
        saveCurrentGame: () => {},
        setSurfEnabled: (enabled) => {
          surfEnabled = enabled;
        },
      } as any,
      blackthorn,
      shore.x,
      shore.y
    );

    expect(handled).toBe(true);
    expect(surfEnabled).toBe(true);
    expect(dialoguePages.some((p) => p.includes('SURF'))).toBe(true);
  });
});
