import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/game';
import { isCuttableTree } from '../../src/world/cutTrees';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { MissionManager } from '../../src/world/MissionManager';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');

const TILESET_ALIAS: Record<string, string> = {
  TILESET_JOHTO: 'johto',
  TILESET_JOHTO_MODERN: 'johto_modern',
  TILESET_KANTO: 'kanto',
  TILESET_BATTLE_TOWER_OUTSIDE: 'battle_tower_outside',
  TILESET_FOREST: 'forest',
};

function loadPascalToTileset(): Record<string, string> {
  const mapsAsm = fs.readFileSync(path.join(RAW_DIR, 'data__maps__maps.asm'), 'utf8');
  const out: Record<string, string> = {};
  for (const line of mapsAsm.split(/\r?\n/)) {
    const m = line.match(/^\s*map\s+([A-Za-z0-9_]+),\s*(TILESET_[A-Z_]+)/);
    if (m) {
      out[m[1]] = TILESET_ALIAS[m[2]] || m[2].toLowerCase().replace(/^tileset_/, '');
    }
  }
  return out;
}

function loadBlkLookup(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fs.readdirSync(RAW_DIR)) {
    if (f.startsWith('maps__') && f.endsWith('.blk')) {
      const pascal = f.slice('maps__'.length, -'.blk'.length);
      out[pascal.toLowerCase()] = pascal;
    }
  }
  return out;
}

function loadTilesetCollisions(tileset: string): string[][] {
  const file = path.join(RAW_DIR, `data__tilesets__${tileset}_collision.asm`);
  if (!fs.existsSync(file)) return [];
  const entries: string[][] = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*tilecoll\s+([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+)/);
    if (m) entries.push([m[1], m[2], m[3], m[4]]);
  }
  return entries;
}

function loadMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8')) as MapData;
}

function makeFieldCtx(map: MapData, x: number, y: number, opts: { canCut: boolean }) {
  const dialogues: Array<{ pages: string[]; speaker?: string }> = [];
  const storyFlags = new Set<string>(opts.canCut ? ['badge_hive'] : []);
  const party = opts.canCut
    ? [
        {
          nickname: 'SCYTHER',
          speciesId: 'scyther',
          types: ['Bug', 'Flying'],
          moves: [{ moveId: 'cut' }],
          isEgg: false,
        },
      ]
    : [
        {
          nickname: 'PIDGEY',
          speciesId: 'pidgey',
          types: ['Normal', 'Flying'],
          moves: [{ moveId: 'tackle' }],
          isEgg: false,
        },
      ];
  const ctx = {
    playerName: 'GOLD',
    playerParty: party,
    inventory: {
      balls: {},
      items: {},
      berries: {},
      keyItems: [],
      tms: opts.canCut ? ['HM01'] : [],
      badges: opts.canCut ? ['hive'] : [],
      money: 0,
    },
    storyFlags,
    player: { x, y, direction: 'UP' as const },
    mapManager: { getCurrentMap: () => map },
    overworldItemManager: {
      checkItemBall: () => null,
      checkHiddenItemInteraction: () => null,
      getFruitTreeAt: () => null,
      checkFruitTree: () => null,
    },
    missionManager: { checkStoryFlags: vi.fn() },
    npcsByMap: { [map.id]: [] },
    openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => {
      dialogues.push({ pages, speaker });
      onComplete?.();
    },
    showToast: vi.fn(),
    playCutSlashEffect: vi.fn(),
    saveCurrentGame: vi.fn(),
    renderMap: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    isItemfinderActive: () => false,
    playBgm: vi.fn(),
  } as any;
  return { ctx, dialogues };
}

describe('Cut trees match pokecrystal across all maps', () => {
  it('matches every CUT_TREE cell in scripts/pokecrystal_raw/*.blk and tileset collision files', () => {
    const pascalToTileset = loadPascalToTileset();
    const normToPascal = loadBlkLookup();
    const collCache = new Map<string, string[][]>();
    const getColl = (ts: string) => {
      if (!collCache.has(ts)) collCache.set(ts, loadTilesetCollisions(ts));
      return collCache.get(ts)!;
    };

    const files = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).sort();
    const mismatches: string[] = [];
    let matchedMaps = 0;
    let totalOrigCutTrees = 0;
    const mapsWithCut = new Set<string>();
    const quadrantCoords: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];

    for (const file of files) {
      const id = file.slice(0, -5);
      const map = loadMap(id);
      const pascal = normToPascal[id.replace(/_/g, '').toLowerCase()];

      const ourCut = new Set<string>();
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (isCuttableTree(map, x, y)) ourCut.add(`${x},${y}`);
        }
      }

      if (!pascal) {
        if (ourCut.size > 0) {
          mismatches.push(`${id}: unmatched interior map has cuttable cells [${[...ourCut].join(' ')}]`);
        }
        continue;
      }

      const ts = pascalToTileset[pascal];
      if (!ts) continue;
      const coll = getColl(ts);
      const blk = fs.readFileSync(path.join(RAW_DIR, `maps__${pascal}.blk`));
      const bw = map.width / 2;
      const bh = map.height / 2;
      expect(blk.length, `${id} blk size mismatch`).toBe(bw * bh);
      matchedMaps++;

      const origCut = new Set<string>();
      if (coll.some((c) => c.includes('CUT_TREE'))) {
        for (let by = 0; by < bh; by++) {
          for (let bx = 0; bx < bw; bx++) {
            const mt = blk[by * bw + bx];
            const c = coll[mt];
            if (!c) continue;
            for (let q = 0; q < 4; q++) {
              if (c[q] === 'CUT_TREE') {
                const x = bx * 2 + quadrantCoords[q][0];
                const y = by * 2 + quadrantCoords[q][1];
                origCut.add(`${x},${y}`);
              }
            }
          }
        }
      }

      if (origCut.size > 0) {
        mapsWithCut.add(id);
        totalOrigCutTrees += origCut.size;
      }

      const missing = [...origCut].filter((k) => !ourCut.has(k));
      const extra = [...ourCut].filter((k) => !origCut.has(k));
      if (missing.length > 0 || extra.length > 0) {
        mismatches.push(
          `${id} (${pascal}/${ts}): missing=[${missing.join(' ')}] extra=[${extra.join(' ')}]`
        );
      }
    }

    expect(matchedMaps).toBe(219);
    expect(mapsWithCut.size).toBe(23);
    expect(totalOrigCutTrees).toBe(40);
    expect(mismatches).toEqual([]);
  });

  it.each([
    [23, 4],
    [18, 9],
    [11, 12],
    [5, 14],
    [6, 21],
  ])('cuts the Lake of Rage tree at (%i, %i) via the real field interaction and replaces it with grass', (tx, ty) => {
    const map = loadMap('lake_of_rage');
    const idx = ty * map.width + tx;

    // Before cutting: solid, recognized as a cuttable tree
    expect(map.collisionGrid[idx]).toBe(1);
    expect(isCuttableTree(map, tx, ty)).toBe(true);

    // Without Cut/badge: still prompts as a cuttable tree and stays solid
    const withoutCut = makeFieldCtx(map, tx, ty + 1, { canCut: false });
    expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(withoutCut.ctx, map, tx, ty)).toBe(true);
    expect(withoutCut.dialogues[0]?.pages[0]).toContain('CUT down');
    expect(map.collisionGrid[idx]).toBe(1);

    // With HM01 Cut + Hive Badge: slashes, opens dialogue, removes collision, swaps to matching grass
    const withCut = makeFieldCtx(map, tx, ty + 1, { canCut: true });
    expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(withCut.ctx, map, tx, ty)).toBe(true);
    expect(withCut.ctx.playCutSlashEffect).toHaveBeenCalledWith(tx, ty);
    expect(withCut.dialogues[0]?.pages.join(' ')).toContain('hacked away with CUT');
    expect(map.collisionGrid[idx]).toBe(0);
    expect(map.tileMap![idx]).toBe('jt_05_05_05_05');
    expect(isCuttableTree(map, tx, ty)).toBe(false);
    expect(withCut.ctx.renderMap).toHaveBeenCalledWith(map);
    expect(withCut.ctx.saveCurrentGame).toHaveBeenCalled();
  });

  it('loads old saves on lake_of_rage cleanly', () => {
    const state = {
      playTimeSeconds: { val: 0 },
      playerName: { val: 'GOLD' },
      playerGender: { val: 'BOY' },
      playerTrainerId: { val: 12345 },
      rivalName: { val: 'SILVER' },
      playerParty: [],
      playerBox: [],
      gameOptions: {},
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: ['HM01'], money: 0, badges: ['hive'] },
      storyFlags: new Set<string>(),
      visitedMaps: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      overworldItemManager: { setCollectedFlags: vi.fn(), setFruitTreePicks: vi.fn(), setHarvestedTreeIds: vi.fn() },
      boxManager: { setState: vi.fn(), getState: () => ({ currentBoxIndex: 0, boxes: [] }) },
      roamingManager: { hydrateRoamers: vi.fn(), awakenBeasts: vi.fn(), sleepBeasts: vi.fn(), getAllRoamers: () => [] },
      missionManager: new MissionManager(),
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
    } as any;

    expect(() =>
      SaveStateReconciler.hydrateGameState(
        {
          storyFlags: ['badge_hive'],
          player: { name: 'GOLD', x: 23, y: 5, direction: 'UP', mapId: 'lake_of_rage', money: 0, badges: ['hive'] },
          party: [],
          inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: ['HM01'] },
        } as any,
        state
      )
    ).not.toThrow();
  });
});
