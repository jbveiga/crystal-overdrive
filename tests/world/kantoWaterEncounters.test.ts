import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import type { MapData, WildEncounterSlot } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const require = createRequire(import.meta.url);
const {
  WATER_WEIGHTS,
  normalizeSpecies,
  parseWaterAsm,
} = require('../../scripts/sync-canonical-wild-encounters.cjs') as {
  WATER_WEIGHTS: number[];
  normalizeSpecies: (raw: string) => string;
  parseWaterAsm: (filePath: string) => Record<string, WildEncounterSlot[]>;
};

const repoRoot = path.resolve(__dirname, '../..');
const kantoWaterAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__kanto_water.asm');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');

interface RawAsmWaterBlock {
  mapId: string;
  ratePercent: number;
  slots: Array<{ speciesId: string; level: number; weight: number }>;
}

function readRawKantoWaterBlocks(): RawAsmWaterBlock[] {
  const content = fs.readFileSync(kantoWaterAsmPath, 'utf8');
  const blocks: RawAsmWaterBlock[] = [];
  const rawBlocks = content.split(/def_water_wildmons\s+/);

  for (let i = 1; i < rawBlocks.length; i++) {
    const lines = rawBlocks[i].split('\n').map((l) => l.trim());
    const mapId = lines[0].toLowerCase();
    let ratePercent = 0;
    const slots: Array<{ speciesId: string; level: number; weight: number }> = [];
    let slotIndex = 0;

    for (let j = 1; j < lines.length; j++) {
      const line = lines[j];
      if (line.startsWith('end_water_wildmons')) break;

      const rateMatch = line.match(/^db\s+(\d+)\s+percent/);
      if (rateMatch) {
        ratePercent = parseInt(rateMatch[1], 10);
        continue;
      }

      const monMatch = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)/);
      if (monMatch) {
        slots.push({
          speciesId: normalizeSpecies(monMatch[2]),
          level: parseInt(monMatch[1], 10),
          weight: WATER_WEIGHTS[slotIndex % WATER_WEIGHTS.length],
        });
        slotIndex++;
      }
    }

    blocks.push({ mapId, ratePercent, slots });
  }

  return blocks;
}

const rawBlocks = readRawKantoWaterBlocks();
const parsedKantoWater = parseWaterAsm(kantoWaterAsmPath);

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

const WATER_SLOT_MIDPOINT_ROLLS = [0.3, 0.75, 0.95] as const;

function isPassable(v: number): boolean {
  return v === 0 || v === 2 || v === 3;
}

/**
 * Water reachability using exact tile-unit connection offsets matching
 * MapManager.ts and OverworldWarpAndMapTransitionController.ts.
 */
function hasReachableWater(map: MapData): {
  totalWater: number;
  reachableWater: number;
  shoreAdjacentCount: number;
  enteredViaWaterConn: boolean;
} {
  const W = map.width;
  const H = map.height;
  const g = map.collisionGrid;
  const totalWater = g.filter((v) => v === 3).length;
  const entries: Array<{ x: number; y: number; isWaterConn: boolean }> = [];

  for (const other of allMapsById.values()) {
    for (const w of other.warps ?? []) {
      if (w.targetMapId === map.id && w.targetX >= 0 && w.targetX < W && w.targetY >= 0 && w.targetY < H) {
        entries.push({ x: w.targetX, y: w.targetY, isWaterConn: false });
      }
    }
  }

  for (const [side, conn] of Object.entries(map.connections ?? {})) {
    const other = allMapsById.get(conn.mapId);
    if (!other) continue;
    const off = conn.offset ?? 0;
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
    [0, -1, 5],
    [0, 1, 4],
    [-1, 0, 6],
    [1, 0, 7],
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
  let shoreAdjacentCount = 0;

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
            shoreAdjacentCount++;
            break;
          }
        }
      }
    }
  }

  return { totalWater, reachableWater, shoreAdjacentCount, enteredViaWaterConn };
}

describe('Kanto water encounters parity with data__wild__kanto_water.asm', () => {
  it('loads data__wild__kanto_water.asm with all 24 maps present locally', () => {
    expect(fs.existsSync(kantoWaterAsmPath)).toBe(true);
    expect(rawBlocks).toHaveLength(24);
    expect(Object.keys(parsedKantoWater).sort()).toEqual(rawBlocks.map((b) => b.mapId).sort());

    const missingMaps = rawBlocks
      .map((b) => b.mapId)
      .filter((id) => !allMapsById.has(id) || !bundleById.has(id));
    expect(missingMaps).toEqual([]);
  });

  it.each(rawBlocks.map((b) => [b.mapId, b] as const))(
    '%s: matches every asm water slot, rolls via MapManager, and has reachable water',
    (mapId, block) => {
      const expectedSlots: WildEncounterSlot[] = block.slots.map((s) => ({
        speciesId: s.speciesId,
        minLevel: s.level,
        maxLevel: s.level,
        weight: s.weight,
      }));
      expect(expectedSlots).toHaveLength(3);
      expect(parsedKantoWater[mapId]).toEqual(expectedSlots);

      const fileMap = allMapsById.get(mapId)!;
      const bundleMap = bundleById.get(mapId)!;
      expect(fileMap.waterEncounters).toEqual(expectedSlots);
      expect(bundleMap.waterEncounters).toEqual(expectedSlots);

      const mm = new MapManager();
      mm.registerMap(bundleMap);
      mm.setCurrentMap(mapId);

      for (let i = 0; i < expectedSlots.length; i++) {
        let call = 0;
        const enc = mm.rollWildEncounter(
          3,
          undefined,
          () => (++call === 1 ? 0.001 : call === 2 ? WATER_SLOT_MIDPOINT_ROLLS[i] : 0.5),
          'DAY'
        );
        expect(enc).not.toBeNull();
        expect(enc!.speciesId).toBe(expectedSlots[i].speciesId);
        expect(enc!.level).toBe(expectedSlots[i].minLevel);

        const mon = PokemonFactory.create(enc!.speciesId, enc!.level);
        expect(mon.speciesId).toBe(enc!.speciesId);
        expect(mon.level).toBe(enc!.level);
      }

      const reach = hasReachableWater(fileMap);
      expect(reach.totalWater, `${mapId} should contain water tiles`).toBeGreaterThan(0);
      expect(reach.reachableWater, `${mapId} should have reachable water tiles`).toBeGreaterThan(0);
      expect(
        reach.shoreAdjacentCount > 0 || reach.enteredViaWaterConn,
        `${mapId} water should be enterable from a shore or water connection`
      ).toBe(true);
    }
  );
});
