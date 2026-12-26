import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  BURNED_TOWER_FLOOR_TILE,
  BURNED_TOWER_HOLE_TILE,
  BURNED_TOWER_LADDER_DOWN_TILE,
  applyBurnedTower1FLayout,
  isBurnedTower1FWarpActive,
} from '../../src/world/burnedTower';
import { StoryCutscenes } from '../../src/world/StoryCutscenes';
import { createHarness } from './playthroughHarness';
import type { Direction, MapData } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');

const STEPS: Array<[Direction, number, number]> = [
  ['UP', 0, -1],
  ['DOWN', 0, 1],
  ['LEFT', -1, 0],
  ['RIGHT', 1, 0],
];

function loadFreshMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));
}

function readOriginalTileMapFromBlk(blkFile: string, bw: number, bh: number, tileset: string): string[] {
  const blk = fs.readFileSync(path.join(RAW_DIR, blkFile));
  const meta = fs.readFileSync(path.join(RAW_DIR, `data__tilesets__${tileset}_metatiles.bin`));
  const w = bw * 2;
  const h = bh * 2;
  const out = new Array<string>(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const b = blk[Math.floor(y / 2) * bw + Math.floor(x / 2)];
      const off = b * 16;
      const tx = x % 2;
      const ty = y % 2;
      const t = [0, 1, 4, 5].map((k) => meta[off + ty * 8 + tx * 2 + k].toString(16).padStart(2, '0'));
      out[y * w + x] = `in_${tileset}_${t.join('_')}`;
    }
  }
  return out;
}

function parseOriginalB1FWarpsFromAsm(): Array<{ x: number; y: number; inaccessible: boolean }> {
  const asm = fs.readFileSync(path.join(RAW_DIR, 'maps__BurnedTower1F.asm'), 'utf8');
  const out: Array<{ x: number; y: number; inaccessible: boolean }> = [];
  for (const line of asm.split(/\r?\n/)) {
    const m = line.match(/warp_event\s+(\d+),\s*(\d+),\s*BURNED_TOWER_B1F,\s*\d+(.*)$/);
    if (m) {
      out.push({
        x: Number(m[1]),
        y: Number(m[2]),
        inaccessible: /inaccessible/i.test(m[3]),
      });
    }
  }
  return out;
}

/** Collect every walkable floor tile on Burned Tower 1F that has at least one walkable neighbor. */
function getWalkableStepTargets(map: MapData): Array<{ tx: number; ty: number; sx: number; sy: number; dir: Direction }> {
  const targets: Array<{ tx: number; ty: number; sx: number; sy: number; dir: Direction }> = [];
  for (let ty = 0; ty < map.height; ty++) {
    for (let tx = 0; tx < map.width; tx++) {
      if (map.collisionGrid[ty * map.width + tx] !== 0) continue;
      // Find any walkable adjacent tile from which we can step onto (tx, ty)
      for (const [dir, dx, dy] of STEPS) {
        const sx = tx - dx;
        const sy = ty - dy;
        if (sx < 0 || sy < 0 || sx >= map.width || sy >= map.height) continue;
        if (map.collisionGrid[sy * map.width + sx] !== 0) continue;
        // Skip stepping onto Ecruteak exit carpets (9,15)/(10,15) facing DOWN
        if ((tx === 9 || tx === 10) && ty === 15 && dir === 'DOWN') continue;
        targets.push({ tx, ty, sx, sy, dir });
        break;
      }
    }
  }
  return targets;
}

describe('Burned Tower 1F hole & ladder callback (pokecrystal maps__BurnedTower1F.asm)', () => {
  const origBlkTiles = readOriginalTileMapFromBlk('maps__BurnedTower1F.blk', 10, 9, 'tower');
  const origWarps = parseOriginalB1FWarpsFromAsm();

  it('matches all 12 B1F warp_events from BurnedTower1F.asm and keeps inaccessible warps inactive', () => {
    expect(origWarps.length).toBe(12);
    const activeBefore = origWarps.filter((w) =>
      isBurnedTower1FWarpActive('burned_tower_1f', { x: w.x, y: w.y, targetMapId: 'burned_tower_b1f' }, new Set())
    );
    expect(activeBefore).toEqual([]);

    const afterRival = new Set(['EVENT_BEAT_BURNED_TOWER_SILVER', 'EVENT_HOLE_IN_BURNED_TOWER']);
    const activeAfterRival = origWarps.filter((w) =>
      isBurnedTower1FWarpActive('burned_tower_1f', { x: w.x, y: w.y, targetMapId: 'burned_tower_b1f' }, afterRival)
    );
    expect(activeAfterRival).toEqual([{ x: 10, y: 9, inaccessible: false }]);

    const afterBeasts = new Set([
      'EVENT_BEAT_BURNED_TOWER_SILVER',
      'EVENT_HOLE_IN_BURNED_TOWER',
      'EVENT_RELEASED_THE_BEASTS',
    ]);
    const activeAfterBeasts = origWarps.filter((w) =>
      isBurnedTower1FWarpActive('burned_tower_1f', { x: w.x, y: w.y, targetMapId: 'burned_tower_b1f' }, afterBeasts)
    );
    expect(activeAfterBeasts).toEqual([
      { x: 10, y: 9, inaccessible: false },
      { x: 7, y: 15, inaccessible: true },
    ]);
  });

  it('draws floor at (10,9) and (7,15) before events and matches BurnedTower1F.blk for all 360 tiles', () => {
    const cases: Array<{ name: string; flags: string[]; holeTile: string; ladderTile: string }> = [
      {
        name: 'fresh save',
        flags: [],
        holeTile: BURNED_TOWER_FLOOR_TILE,
        ladderTile: BURNED_TOWER_FLOOR_TILE,
      },
      {
        name: 'after rival fight (hole open, ladder hidden)',
        flags: ['EVENT_HOLE_IN_BURNED_TOWER'],
        holeTile: BURNED_TOWER_HOLE_TILE,
        ladderTile: BURNED_TOWER_FLOOR_TILE,
      },
      {
        name: 'legacy save with EVENT_BEAT_BURNED_TOWER_SILVER only',
        flags: ['EVENT_BEAT_BURNED_TOWER_SILVER'],
        holeTile: BURNED_TOWER_HOLE_TILE,
        ladderTile: BURNED_TOWER_FLOOR_TILE,
      },
      {
        name: 'after beasts released (hole open, ladder visible)',
        flags: ['EVENT_HOLE_IN_BURNED_TOWER', 'EVENT_RELEASED_THE_BEASTS'],
        holeTile: BURNED_TOWER_HOLE_TILE,
        ladderTile: BURNED_TOWER_LADDER_DOWN_TILE,
      },
    ];

    for (const c of cases) {
      const m = loadFreshMap('burned_tower_1f');
      applyBurnedTower1FLayout(m, new Set(c.flags));
      expect(m.tileMap![9 * m.width + 10], `${c.name} hole (10,9)`).toBe(c.holeTile);
      expect(m.tileMap![15 * m.width + 7], `${c.name} ladder (7,15)`).toBe(c.ladderTile);
      for (let i = 0; i < m.tileMap!.length; i++) {
        if (i === 9 * m.width + 10 || i === 15 * m.width + 7) continue;
        expect(m.tileMap![i], `${c.name} tile ${i}`).toBe(origBlkTiles[i]);
      }
    }
  });

  it('walking the whole 1F floor with held-direction steps drops ONLY on the drawn hole (and ladder after beasts)', async () => {
    const baseMap = loadFreshMap('burned_tower_1f');
    const stepTargets = getWalkableStepTargets(baseMap);
    expect(stepTargets.length).toBeGreaterThan(100);

    // Phase 1: Before rival fight — no tile outside rival ambush drops to B1F; (7,15) stays on 1F as floor
    {
      const bt1f = loadFreshMap('burned_tower_1f');
      const btb1f = loadFreshMap('burned_tower_b1f');
      const dropped: string[] = [];
      const h = createHarness();
      h.mapManager.registerMap(bt1f);
      h.mapManager.registerMap(btb1f);
      h.mapManager.setCurrentMap('burned_tower_1f');
      applyBurnedTower1FLayout(bt1f, h.storyFlags);

      for (const { tx, ty, sx, sy, dir } of stepTargets) {
        if (Math.abs(tx - 10) + Math.abs(ty - 10) <= 2) continue;
        h.mapManager.setCurrentMap('burned_tower_1f');
        Object.assign(h.player, { x: sx, y: sy, targetX: sx, targetY: sy, renderX: sx, renderY: sy, direction: dir, isMoving: false, progress: 0 });
        await h.stepDir(dir);
        if (h.mapManager.getCurrentMap()?.id === 'burned_tower_b1f') {
          dropped.push(`(${tx},${ty})`);
        }
      }
      expect(dropped).toEqual([]);
      expect(bt1f.tileMap![9 * bt1f.width + 10]).toBe(BURNED_TOWER_FLOOR_TILE);
      expect(bt1f.tileMap![15 * bt1f.width + 7]).toBe(BURNED_TOWER_FLOOR_TILE);
    }

    // Phase 2: After rival fight (before beasts released) — ONLY (10,9) drops, and (10,9) is drawn as hole
    {
      const bt1f = loadFreshMap('burned_tower_1f');
      const btb1f = loadFreshMap('burned_tower_b1f');
      const dropped: string[] = [];
      const h = createHarness();
      h.storyFlags.add('EVENT_BEAT_BURNED_TOWER_SILVER');
      h.storyFlags.add('EVENT_HOLE_IN_BURNED_TOWER');
      h.mapManager.registerMap(bt1f);
      h.mapManager.registerMap(btb1f);
      h.mapManager.setCurrentMap('burned_tower_1f');
      applyBurnedTower1FLayout(bt1f, h.storyFlags);

      for (const { tx, ty, sx, sy, dir } of stepTargets) {
        h.mapManager.setCurrentMap('burned_tower_1f');
        Object.assign(h.player, { x: sx, y: sy, targetX: sx, targetY: sy, renderX: sx, renderY: sy, direction: dir, isMoving: false, progress: 0 });
        await h.stepDir(dir);
        if (h.mapManager.getCurrentMap()?.id === 'burned_tower_b1f') {
          dropped.push(`(${tx},${ty})`);
        }
      }
      expect(dropped).toEqual(['(10,9)']);
      expect(bt1f.tileMap![9 * bt1f.width + 10]).toBe(BURNED_TOWER_HOLE_TILE);
      expect(bt1f.tileMap![15 * bt1f.width + 7]).toBe(BURNED_TOWER_FLOOR_TILE);
    }

    // Phase 3: After beasts released — ONLY (10,9) hole and (7,15) ladder transition to B1F
    {
      const bt1f = loadFreshMap('burned_tower_1f');
      const btb1f = loadFreshMap('burned_tower_b1f');
      const dropped: string[] = [];
      const h = createHarness();
      h.storyFlags.add('EVENT_BEAT_BURNED_TOWER_SILVER');
      h.storyFlags.add('EVENT_HOLE_IN_BURNED_TOWER');
      h.storyFlags.add('EVENT_RELEASED_THE_BEASTS');
      h.mapManager.registerMap(bt1f);
      h.mapManager.registerMap(btb1f);
      h.mapManager.setCurrentMap('burned_tower_1f');
      applyBurnedTower1FLayout(bt1f, h.storyFlags);

      for (const { tx, ty, sx, sy, dir } of stepTargets) {
        h.mapManager.setCurrentMap('burned_tower_1f');
        Object.assign(h.player, { x: sx, y: sy, targetX: sx, targetY: sy, renderX: sx, renderY: sy, direction: dir, isMoving: false, progress: 0 });
        await h.stepDir(dir);
        if (h.mapManager.getCurrentMap()?.id === 'burned_tower_b1f') {
          dropped.push(`(${tx},${ty})`);
        }
      }
      expect(dropped.sort()).toEqual(['(10,9)', '(7,15)']);
      expect(bt1f.tileMap![9 * bt1f.width + 10]).toBe(BURNED_TOWER_HOLE_TILE);
      expect(bt1f.tileMap![15 * bt1f.width + 7]).toBe(BURNED_TOWER_LADDER_DOWN_TILE);
    }
  });

  it('sets EVENT_HOLE_IN_BURNED_TOWER and swaps (10,9) to the hole tile when the rival cutscene collapses the floor', () => {
    const bt1f = loadFreshMap('burned_tower_1f');
    const storyFlags = new Set<string>();
    const renderMapMock = vi.fn();
    let dialogueCb: (() => void) | undefined;
    let battleVictoryCb: (() => void) | undefined;

    const ctx: any = {
      player: { x: 10, y: 11, direction: 'UP' },
      storyFlags,
      defeatedTrainers: new Set<string>(),
      playerParty: [],
      audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn(), playSfx: vi.fn() },
      overworldRenderer: { renderMap: renderMapMock },
      overworldHUD: {
        openDialogue: (_pages: string[], _speaker?: string, cb?: () => void) => {
          dialogueCb = cb;
        },
      },
      npcsByMap: { burned_tower_1f: [{ id: 'silver_burned', x: 10, y: 10 }] },
      mapManager: {
        getCurrentMap: () => bt1f,
        getMap: () => undefined,
        checkWarp: ({ x, y }: { x: number; y: number }) =>
          x === 10 && y === 9 ? { x: 10, y: 9, targetMapId: 'burned_tower_b1f', targetX: 10, targetY: 9 } : null,
      },
      executeWarpTransition: vi.fn(),
      triggerBattle: (_opp: any, opts: any) => {
        battleVictoryCb = opts.onVictory;
      },
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: vi.fn(),
    };

    StoryCutscenes.triggerBurnedTowerRivalBattle(ctx);
    dialogueCb?.();
    battleVictoryCb?.();
    dialogueCb?.();
    expect(bt1f.tileMap![9 * bt1f.width + 10]).toBe(BURNED_TOWER_HOLE_TILE);
    expect(renderMapMock).toHaveBeenCalledTimes(1);
    dialogueCb?.();
    expect(storyFlags.has('EVENT_HOLE_IN_BURNED_TOWER')).toBe(true);
    expect(storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')).toBe(true);
  });
});
