// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/game';
import type { FieldObstacleContext } from '../../src/types/gameContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import {
  getWhirlpoolFlag,
  isWhirlpoolCleared,
  isWhirlpoolTileName,
  LEGACY_ROUTE_41_WHIRLPOOL_FLAG_BY_COORD,
} from '../../src/world/whirlpools';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const BUNDLE_PATH = path.join(ROOT, 'public/assets/data/world_maps.json');

interface WhirlpoolHit {
  mapId: string;
  blkFile: string;
  bx: number;
  by: number;
  x: number;
  y: number;
}

function parseOriginalWhirlpools(): {
  tilesetsWithWhirlpool: Record<string, Array<{ metatile: number; cols: string[] }>>;
  whirlpools: WhirlpoolHit[];
  scannedMaps: number;
} {
  const tilesetsWithWhirlpool: Record<string, Array<{ metatile: number; cols: string[] }>> = {};
  for (const file of fs.readdirSync(RAW_DIR)) {
    const m = file.match(/^data__tilesets__(.+)_collision\.asm$/);
    if (!m) continue;
    const ts = m[1];
    const lines = fs.readFileSync(path.join(RAW_DIR, file), 'utf8').split('\n');
    let idx = 0;
    for (const line of lines) {
      const tm = line.match(/tilecoll\s+([^;]+)/);
      if (!tm) continue;
      const cols = tm[1].split(',').map((s) => s.trim());
      if (cols.includes('WHIRLPOOL')) {
        (tilesetsWithWhirlpool[ts] ??= []).push({ metatile: idx, cols });
      }
      idx++;
    }
  }

  const mapConstAsm = fs.readFileSync(path.join(RAW_DIR, 'constants__map_constants.asm'), 'utf8');
  const dimsByKey = new Map<string, { w: number; h: number; id: string }>();
  for (const line of mapConstAsm.split('\n')) {
    const m = line.match(/^\s*map_const\s+([A-Z0-9_]+),\s*(\d+),\s*(\d+)/);
    if (m) dimsByKey.set(m[1].replace(/_/g, ''), { w: Number(m[2]), h: Number(m[3]), id: m[1].toLowerCase() });
  }

  const blocksAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__blocks.asm'), 'utf8');
  const blkByName = new Map<string, string>();
  let curLabel: string | null = null;
  for (const line of blocksAsm.split('\n')) {
    const lm = line.match(/^([A-Za-z0-9_]+)_Blocks:/);
    if (lm) curLabel = lm[1];
    const im = line.match(/INCBIN\s+"maps\/([^"]+\.blk)"/);
    if (im && curLabel) blkByName.set(curLabel, im[1]);
  }

  const mapsAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__maps.asm'), 'utf8');
  const whirlpools: WhirlpoolHit[] = [];
  let scannedMaps = 0;

  for (const line of mapsAsm.split('\n')) {
    const m = line.match(/^\s*map\s+([A-Za-z0-9_]+),\s*([A-Za-z0-9_]+)/);
    if (!m) continue;
    const [, mapName, tsRaw] = m;
    const ts = tsRaw.replace('TILESET_', '').toLowerCase();
    const blkFile = blkByName.get(mapName);
    if (!blkFile) continue;
    const rawBlkPath = path.join(RAW_DIR, `maps__${blkFile}`);
    if (!fs.existsSync(rawBlkPath)) continue;
    scannedMaps++;

    const hits = tilesetsWithWhirlpool[ts];
    if (!hits) continue;
    const dims = dimsByKey.get(mapName.toUpperCase());
    if (!dims) continue;

    const buf = fs.readFileSync(rawBlkPath);
    for (const hit of hits) {
      hit.cols.forEach((col, q) => {
        if (col !== 'WHIRLPOOL') return;
        const qx = q % 2;
        const qy = Math.floor(q / 2);
        for (let i = 0; i < buf.length; i++) {
          if (buf[i] === hit.metatile) {
            const bx = i % dims.w;
            const by = Math.floor(i / dims.w);
            whirlpools.push({
              mapId: dims.id,
              blkFile,
              bx,
              by,
              x: bx * 2 + qx,
              y: by * 2 + qy,
            });
          }
        }
      });
    }
  }

  return { tilesetsWithWhirlpool, whirlpools, scannedMaps };
}

function makeFieldCtx(storyFlags: Set<string>, badges: string[], partyMoves: string[]): {
  ctx: FieldObstacleContext;
  pages: string[];
  saved: () => boolean;
} {
  let pages: string[] = [];
  let wasSaved = false;
  const ctx: FieldObstacleContext = {
    player: { x: 0, y: 0, facing: 'UP' } as any,
    playerName: 'GOLD',
    playerParty: [PokemonFactory.create('feraligatr', 45, partyMoves)],
    inventory: {
      items: {},
      keyItems: [],
      balls: {},
      tms: ['HM06_WHIRLPOOL'],
      badges,
    } as any,
    storyFlags,
    overworldItemManager: {
      checkItemBall: () => null,
      checkHiddenItemInteraction: () => null,
      getFruitTreeAt: () => null,
      checkFruitTree: () => null,
      checkBerryTree: () => null,
    } as any,
    audioManager: { playSfx: vi.fn() } as any,
    isSurfing: true,
    setSurfing: vi.fn(),
    openDialogue: (p, _speaker, onComplete) => {
      pages = p;
      onComplete?.();
    },
    showToast: vi.fn(),
    renderMap: vi.fn(),
    saveCurrentGame: () => {
      wasSaved = true;
    },
    updateHud: vi.fn(),
    addItemToInventory: vi.fn(),
    openBagOrPrompt: vi.fn(),
  } as any;
  return { ctx, get pages() { return pages; }, saved: () => wasSaved };
}

describe('Original pokecrystal WHIRLPOOL parity (dataset-wide)', () => {
  const { tilesetsWithWhirlpool, whirlpools, scannedMaps } = parseOriginalWhirlpools();
  const expectedByMap = new Map<string, Set<string>>();
  for (const w of whirlpools) {
    if (!expectedByMap.has(w.mapId)) expectedByMap.set(w.mapId, new Set());
    expectedByMap.get(w.mapId)!.add(`${w.x},${w.y}`);
  }

  it('finds the exact canonical WHIRLPOOL metatile positions across all raw .blk maps', () => {
    expect(scannedMaps).toBeGreaterThan(100);
    expect(tilesetsWithWhirlpool.cave).toBeUndefined();
    expect(tilesetsWithWhirlpool.johto).toEqual([
      { metatile: 7, cols: ['WHIRLPOOL', 'BUOY', 'WATER', 'BUOY'] },
    ]);

    expect([...expectedByMap.keys()].sort()).toEqual([
      'dragons_den_b1f',
      'route_27',
      'route_41',
    ]);
    expect([...expectedByMap.get('route_41')!].sort()).toEqual([
      '22,12',
      '28,48',
      '42,24',
      '6,30',
    ]);
    expect([...expectedByMap.get('dragons_den_b1f')!]).toEqual(['10,20']);
    expect([...expectedByMap.get('route_27')!]).toEqual(['66,14']);
  });

  it('matches every map JSON and world_maps.json exactly (collision=1 and whirlpool tile detection)', () => {
    const mapFiles = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json'));
    const bundle = JSON.parse(fs.readFileSync(BUNDLE_PATH, 'utf8')) as MapData[];
    const bundleById = new Map(bundle.map((m) => [m.id, m]));

    for (const file of mapFiles) {
      const map = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, file), 'utf8')) as MapData;
      const bundled = bundleById.get(map.id);
      expect(bundled, `${map.id} missing in world_maps.json`).toBeDefined();

      const expected = expectedByMap.get(map.id) ?? new Set<string>();
      const actual = new Set<string>();

      for (let i = 0; i < (map.tileMap?.length ?? 0); i++) {
        const tileName = map.tileMap![i];
        if (isWhirlpoolTileName(tileName)) {
          const x = i % map.width;
          const y = Math.floor(i / map.width);
          const key = `${x},${y}`;
          actual.add(key);
          expect(map.collisionGrid[i], `${map.id} (${key}) must start blocked (1)`).toBe(1);
          expect(bundled!.collisionGrid[i], `bundle ${map.id} (${key}) must start blocked (1)`).toBe(1);
        }
      }

      expect([...actual].sort(), `${map.id} whirlpool tile set mismatch`).toEqual([...expected].sort());
    }
  });

  it('does NOT treat the four Route 41 cave doors as whirlpools', () => {
    const route41 = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, 'route_41.json'), 'utf8')) as MapData;
    const wrongDoors: Array<[number, number]> = [
      [12, 17],
      [36, 19],
      [12, 37],
      [36, 45],
    ];
    for (const [x, y] of wrongDoors) {
      const idx = y * route41.width + x;
      expect(isWhirlpoolTileName(route41.tileMap![idx]), `door (${x},${y}) must not be a whirlpool`).toBe(false);
    }

    const flags = new Set<string>(['whirlpool_cleared_12_17', 'whirlpool_cleared_36_19']);
    OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags: flags } as any, route41);

    // Cave doors remain walkable cave warps (0), while the mapped real whirlpools clear to water (3)
    expect(route41.collisionGrid[17 * route41.width + 12]).toBe(0);
    expect(route41.collisionGrid[19 * route41.width + 36]).toBe(0);
    expect(route41.collisionGrid[12 * route41.width + 22]).toBe(3);
    expect(route41.collisionGrid[24 * route41.width + 42]).toBe(3);
    expect(route41.collisionGrid[30 * route41.width + 6]).toBe(1);
    expect(route41.collisionGrid[48 * route41.width + 28]).toBe(1);
  });

  it('blocks without Glacier Badge/move and clears+saves every real whirlpool via HM06 interaction', () => {
    for (const w of whirlpools) {
      const map = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${w.mapId}.json`), 'utf8')) as MapData;
      const idx = w.y * map.width + w.x;

      // Without Glacier Badge -> blocked
      const noBadge = makeFieldCtx(new Set(), ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral'], ['surf', 'whirlpool']);
      noBadge.ctx.player.x = w.x;
      noBadge.ctx.player.y = w.y + 1;
      noBadge.ctx.player.facing = 'UP';
      expect(handleOverworldItemsAndHMObstacles(noBadge.ctx, map, w.x, w.y)).toBe(true);
      expect(noBadge.pages[1]).toContain('GLACIER BADGE');
      expect(map.collisionGrid[idx]).toBe(1);
      expect(noBadge.saved()).toBe(false);

      // With Glacier Badge + Whirlpool -> clears to water (3) and saves flag
      const canUse = makeFieldCtx(new Set(), ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier'], ['surf', 'whirlpool']);
      canUse.ctx.player.x = w.x;
      canUse.ctx.player.y = w.y + 1;
      canUse.ctx.player.facing = 'UP';
      expect(handleOverworldItemsAndHMObstacles(canUse.ctx, map, w.x, w.y)).toBe(true);
      expect(canUse.pages[1]).toContain('used WHIRLPOOL');
      expect(map.collisionGrid[idx]).toBe(3);
      expect(canUse.ctx.storyFlags.has(getWhirlpoolFlag(w.x, w.y))).toBe(true);
      expect(isWhirlpoolCleared(w.mapId, w.x, w.y, canUse.ctx.storyFlags)).toBe(true);
      expect(canUse.saved()).toBe(true);

      // Reloading map with saved flag keeps it cleared (3)
      const reloaded = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${w.mapId}.json`), 'utf8')) as MapData;
      OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags: canUse.ctx.storyFlags } as any, reloaded);
      expect(reloaded.collisionGrid[idx]).toBe(3);
    }
  });

  it('maps all 4 legacy Route 41 whirlpool_cleared_* save keys to the canonical real coordinates', () => {
    for (const [coord, legacyFlag] of LEGACY_ROUTE_41_WHIRLPOOL_FLAG_BY_COORD.entries()) {
      const [x, y] = coord.split('_').map(Number);
      const flags = new Set<string>([legacyFlag]);
      expect(isWhirlpoolCleared('route_41', x, y, flags)).toBe(true);
    }
  });
});
