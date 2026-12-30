/**
 * Parity tests for QA, Hygiene, Saves & Verification audit rows:
 * 1. S.S. Aqua arrivals (`VermilionPortLeaveShipScript` / `OlivinePortLeaveShipScript`)
 * 2. Newly vendored `.blk` layouts (`goldenrod_underground_warehouse`, `players_house_2f`)
 * 3. `dark_cave_blackthorn_entrance` original (3,25) reachability (26 cells)
 * 4. `playthroughHarness.ts` item ball filing matches the game (`hm_waterfall` -> `HM07`)
 */
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  evaluateFastShipWarp,
  runPortLeaveShipScript,
  PORT_LEAVE_SHIP_FLAGS,
} from '../../src/world/interactions/FastShipAndVermilionInteractions';
import { MapManager } from '../../src/world/MapManager';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { BagInventory, MapData } from '../../src/types/game';
import { createHarness } from './playthroughHarness';

const repoRoot = path.resolve(__dirname, '../..');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const rawDir = path.join(repoRoot, 'scripts/pokecrystal_raw');

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8')) as MapData;

const makePlayer = (x: number, y: number): GridEntity => ({
  id: 'player',
  x,
  y,
  gridX: x,
  gridY: y,
  targetX: x,
  targetY: y,
  renderX: x,
  renderY: y,
  direction: 'DOWN',
  isMoving: false,
  progress: 0,
  sprite: 'player',
  name: 'GOLD',
  dialogue: [],
});

const immediateSchedule = (cb: () => void) => {
  queueMicrotask(cb);
};

describe('S.S. Aqua LeaveShipScript arrival parity (vermilion_port & olivine_port)', () => {
  const cases = [
    {
      targetMapId: 'vermilion_port' as const,
      boundFlag: 'ship_bound_vermilion',
      nextBoundFlag: 'ship_bound_olivine',
      arrivedFlag: 'fast_ship_arrived_vermilion',
      doorX: 7,
      doorY: 17,
      pierY: 16,
      expectedFlags: PORT_LEAVE_SHIP_FLAGS.vermilion,
      clearsPokefan: true,
    },
    {
      targetMapId: 'olivine_port' as const,
      boundFlag: 'ship_bound_olivine',
      nextBoundFlag: 'ship_bound_vermilion',
      arrivedFlag: 'fast_ship_arrived_olivine',
      doorX: 7,
      doorY: 23,
      pierY: 22,
      expectedFlags: PORT_LEAVE_SHIP_FLAGS.olivine,
      clearsPokefan: false,
    },
  ];

  it.each(cases)(
    '$targetMapId: lands on ship door, walks 1 step UP to pier, and applies original flags',
    async (c) => {
      const inv: BagInventory = { items: {}, balls: {}, berries: {}, tms: [], keyItems: ['ss-ticket'], money: 0 };
      const flags = new Set<string>([
        c.boundFlag,
        c.arrivedFlag,
        'EVENT_OLIVINE_PORT_PASSAGE_POKEFAN_M',
      ]);

      const exitWarp = { x: 25, y: 1, targetMapId: 'vermilion_port', targetX: 7, targetY: 16 };
      const evalResult = evaluateFastShipWarp('fast_ship_1f', exitWarp, flags, inv);
      expect(evalResult.blocked).toBe(false);
      expect(exitWarp.targetMapId).toBe(c.targetMapId);
      expect(exitWarp.targetX).toBe(c.doorX);
      expect(exitWarp.targetY).toBe(c.doorY);
      expect(flags.has(c.nextBoundFlag)).toBe(true);
      expect(flags.has(c.arrivedFlag)).toBe(false);

      const mapManager = new MapManager();
      mapManager.registerMap(loadMap(c.targetMapId));
      mapManager.setCurrentMap(c.targetMapId);
      const player = makePlayer(c.doorX, c.doorY);
      const saveCurrentGame = vi.fn();
      const setCutsceneLocked = vi.fn();

      const walked = await runPortLeaveShipScript(
        c.targetMapId,
        {
          player,
          mapManager,
          storyFlags: flags,
          setCutsceneLocked,
          gameClock: { playerSpeed: 100 },
          saveCurrentGame,
        },
        { schedule: immediateSchedule }
      );

      expect(walked).toBe(true);
      expect(player.gridX).toBe(c.doorX);
      expect(player.gridY).toBe(c.pierY);
      expect(player.direction).toBe('UP');
      for (const f of c.expectedFlags) {
        expect(flags.has(f)).toBe(true);
      }
      expect(flags.has('EVENT_OLIVINE_PORT_PASSAGE_POKEFAN_M')).toBe(!c.clearsPokefan);
      expect(saveCurrentGame).toHaveBeenCalledTimes(1);
      expect(setCutsceneLocked).toHaveBeenNthCalledWith(1, true);
      expect(setCutsceneLocked).toHaveBeenLastCalledWith(false);
    }
  );

  it('returns null for non-port maps', () => {
    const mapManager = new MapManager();
    const res = runPortLeaveShipScript('new_bark_town', {
      player: makePlayer(1, 1),
      mapManager,
      storyFlags: new Set(),
    });
    expect(res).toBeNull();
  });
});

describe('Vendored .blk layout parity (goldenrod_underground_warehouse & players_house_2f)', () => {
  const mapConstantsSrc = fs.readFileSync(
    path.join(rawDir, 'constants__map_constants.asm'),
    'utf8'
  );

  const cases = [
    {
      mapId: 'goldenrod_underground_warehouse',
      blkFile: 'maps__GoldenrodUndergroundWarehouse.blk',
      constant: 'GOLDENROD_UNDERGROUND_WAREHOUSE',
      blockW: 10,
      blockH: 9,
    },
    {
      mapId: 'players_house_2f',
      blkFile: 'maps__PlayersHouse2F.blk',
      constant: 'PLAYERS_HOUSE_2F',
      blockW: 4,
      blockH: 3,
    },
  ];

  it.each(cases)(
    '$mapId: matches vendored .blk byte size and map_constants dimensions',
    (c) => {
      const blk = fs.readFileSync(path.join(rawDir, c.blkFile));
      expect(blk.length).toBe(c.blockW * c.blockH);

      const constMatch = mapConstantsSrc.match(
        new RegExp(`map_const\\s+${c.constant},\\s*(\\d+),\\s*(\\d+)`)
      );
      expect(constMatch).not.toBeNull();
      expect(Number(constMatch![1])).toBe(c.blockW);
      expect(Number(constMatch![2])).toBe(c.blockH);

      const map = loadMap(c.mapId);
      expect(map.width).toBe(c.blockW * 2);
      expect(map.height).toBe(c.blockH * 2);
    }
  );
});

describe('dark_cave_blackthorn_entrance original reachability from (3,25)', () => {
  it('reaches exactly 26 land tiles from (3,25) in scripts/pokecrystal_raw/', () => {
    const blk = fs.readFileSync(path.join(rawDir, 'maps__DarkCaveBlackthornEntrance.blk'));
    const colSrc = fs.readFileSync(path.join(rawDir, 'data__tilesets__cave_collision.asm'), 'utf8');
    const tiles: string[][] = [];
    for (const line of colSrc.split('\n')) {
      const m = line.match(/tilecoll\s+(\w+),\s*(\w+),\s*(\w+),\s*(\w+)/);
      if (m) tiles.push(m.slice(1, 5));
    }

    const W = 15;
    const H = 18;
    const isLand = (t: string) =>
      t === 'FLOOR' || t === 'CAVE' || t === 'LADDER' || t === 'STAIRCASE';
    const getCol = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W * 2 || y >= H * 2) return 'WALL';
      const block = blk[Math.floor(y / 2) * W + Math.floor(x / 2)];
      const sub = (y % 2) * 2 + (x % 2);
      return tiles[block]?.[sub] ?? 'WALL';
    };

    const q: Array<[number, number]> = [[3, 25]];
    const seen = new Set<string>(['3,25']);
    while (q.length > 0) {
      const [x, y] = q.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        const key = `${nx},${ny}`;
        if (!seen.has(key) && isLand(getCol(nx, ny))) {
          seen.add(key);
          q.push([nx, ny]);
        }
      }
    }

    expect(seen.size).toBe(26);
    expect(seen.has('23,3')).toBe(false);
    expect(seen.has('7,22')).toBe(false);
    expect(seen.has('21,24')).toBe(false);
  });
});

describe('playthroughHarness item ball filing matches the real game', () => {
  it('files hm_waterfall as HM07 and sets progression flags', () => {
    const h = createHarness();
    h.makeFieldCtx().addOverworldItemToInventory('hm_waterfall');
    expect(h.inventory.tms).toContain('HM07');
    expect(h.inventory.tms).not.toContain('HM_WATERFALL');
    expect(h.storyFlags.has('has_hm07_waterfall')).toBe(true);
    expect(h.storyFlags.has('EVENT_GOT_HM07_WATERFALL')).toBe(true);
  });

  it('routes key items and balls into their canonical pockets', () => {
    const h = createHarness();
    const fieldCtx = h.makeFieldCtx();
    fieldCtx.addOverworldItemToInventory('basement_key');
    fieldCtx.addOverworldItemToInventory('great_ball');
    expect(h.inventory.keyItems).toContain('basement_key');
    expect(h.inventory.balls['great-ball']).toBe(1);
    expect(h.storyFlags.has('has_basement_key')).toBe(true);
  });
});
