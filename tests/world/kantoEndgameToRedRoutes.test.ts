/**
 * Kanto endgame -> Red route audit (Routes 12-15, Fuchsia, Routes 19-21, Seafoam, Cinnabar,
 * Pewter, Routes 3-4, Mt. Moon, Viridian, Routes 22-23, Indigo Plateau, Victory Road from
 * the Kanto side, Routes 26-28, Tohjo Falls, and Mt. Silver up to Red), offline.
 *
 * 1. Every trainer on these maps is compared with the original object events in
 *    `scripts/pokecrystal_raw/maps__<Map>.asm` (position, sight range, facing).
 * 2. Mikey-style trap check: the player is placed on EVERY tile where each trainer would spot them; the
 *    trainer walks up as `runTrainerSightSequence` does. Every exit (warp or map edge) reachable before must
 *    still be reachable afterwards (BFS over the real map data and walls).
 * 3. Forward BFS connectivity across every route leg and multi-floor cave (Mt. Moon, Silver Cave,
 *    Tohjo Falls, Victory Road from the Kanto side) with the HMs available at that point in the story.
 *
 * Model: tests/world/victoryRoadToKantoRoutes.test.ts & tests/world/mortyToClairRoutes.test.ts.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { Direction } from '../../src/types/game';
import { createHarness } from './playthroughHarness';
import { findPath, place, type Harness } from './playthroughSteps';
import { DELTA } from './playthroughNavigator';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';

const RAW = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

/** map id -> original map file in `scripts/pokecrystal_raw/maps__<Map>.asm`. */
const MAPS: Record<string, string> = {
  route_12: 'Route12',
  route_13: 'Route13',
  route_14: 'Route14',
  route_15: 'Route15',
  route_15_fuchsia_gate: 'Route15FuchsiaGate',
  fuchsia_city: 'FuchsiaCity',
  fuchsia_gym: 'FuchsiaGym',
  route_19_fuchsia_gate: 'Route19FuchsiaGate',
  route_19: 'Route19',
  route_20: 'Route20',
  seafoam_gym: 'SeafoamGym',
  cinnabar_island: 'CinnabarIsland',
  route_21: 'Route21',
  pewter_city: 'PewterCity',
  pewter_gym: 'PewterGym',
  route_3: 'Route3',
  mount_moon: 'MountMoon',
  mount_moon_square: 'MountMoonSquare',
  mount_moon_gift_shop: 'MountMoonGiftShop',
  route_4: 'Route4',
  viridian_city: 'ViridianCity',
  viridian_gym: 'ViridianGym',
  route_22: 'Route22',
  route_23: 'Route23',
  indigo_plateau_poke_center: 'IndigoPlateauPokecenter1F',
  victory_road_gate: 'VictoryRoadGate',
  victory_road: 'VictoryRoad',
  route_26: 'Route26',
  route_27: 'Route27',
  tohjo_falls: 'TohjoFalls',
  route_28: 'Route28',
  silver_cave_outside: 'SilverCaveOutside',
  silver_cave_poke_center: 'SilverCavePokecenter1F',
  silver_cave_room_1: 'SilverCaveRoom1',
  silver_cave_room_2: 'SilverCaveRoom2',
  silver_cave_room_3: 'SilverCaveRoom3',
  silver_cave_item_rooms: 'SilverCaveItemRooms',
};

/**
 * Known temporary blocks matching original Crystal (see OPEN_ITEMS.md).
 * Key: `map:trainerId`.
 */
const KNOWN_ORIGINAL_TEMP_BLOCKS = new Set<string>([
  // maps__Route13.asm:208 — Pokefanm Joshua (32,8) LEFT sight 3.
  // Spotting player at (30,8) walks him to (31,8), temporarily blocking SOUTH until map reload (WEST stays open).
  'route_13:route_13_fat_man_2',
]);

interface OrigTrainer { x: number; y: number; move: string; sight: number; label: string }

function originalTrainers(file: string): OrigTrainer[] {
  return fs.readFileSync(path.join(RAW, `maps__${file}.asm`), 'utf8').split('\n')
    .filter((l) => /^\s*object_event/.test(l) && l.includes('OBJECTTYPE_TRAINER'))
    .map((l) => {
      const a = l.replace(/;.*/, '').replace('object_event', '').split(',').map((s) => s.trim());
      return { x: +a[0], y: +a[1], move: a[3].replace('SPRITEMOVEDATA_', ''), sight: +a[10], label: a[12] };
    });
}

const h: Harness = createHarness();
// Post-E4 story flags so gym leaders/guards/NPCs reflect postgame access when auditing maps.
h.storyFlags.add('champion_defeated');
h.storyFlags.add('blue_met_cinnabar');
h.storyFlags.add('mt_silver_cleared');

const npcsOf = (id: string): GridEntity[] => {
  h.activeNpcCache.invalidateAll();
  return h.getActiveMapNpcs(id).filter((n) => n.trainerId);
};

describe('Kanto endgame -> Red: trainers match the original', () => {
  for (const [mapId, file] of Object.entries(MAPS)) {
    it(`${mapId}: every original trainer is present with the original sight range and facing`, () => {
      h.mapManager.getMap(mapId);
      const ours = npcsOf(mapId);
      const diffs: string[] = [];
      for (const o of originalTrainers(file)) {
        const n = ours.find((e) => e.x === o.x && e.y === o.y);
        if (!n) {
          diffs.push(`${o.label} (${o.x},${o.y}) missing`);
          continue;
        }
        const dir = o.move.replace('STANDING_', '');
        const facingChecked = ['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(dir);
        if ((n.visionRange ?? 0) !== o.sight || (facingChecked && n.direction !== dir)) {
          diffs.push(`${n.trainerId} ours ${n.direction} v${n.visionRange ?? 0} vs original ${o.move} s${o.sight}`);
        }
      }
      expect(diffs).toEqual([]);
    });
  }
});

/** Edge tiles and warps as separate "exits". */
function exitsOf(mapId: string): { id: string; test: (x: number, y: number) => boolean }[] {
  const m = h.mapManager.getMap(mapId)!;
  const out: { id: string; test: (x: number, y: number) => boolean }[] = [];
  (m.warps || []).forEach((w) => out.push({ id: `warp ${w.x},${w.y}`, test: (x, y) => x === w.x && y === w.y }));
  for (const dir of Object.keys(m.connections || {})) {
    out.push({
      id: `edge ${dir}`,
      test: (x, y) =>
        dir === 'NORTH' ? y === 0 : dir === 'SOUTH' ? y === m.height - 1 : dir === 'WEST' ? x === 0 : x === m.width - 1,
    });
  }
  return out;
}

describe('Kanto endgame -> Red: no trainer can wall the player in', () => {
  for (const mapId of Object.keys(MAPS)) {
    it(`${mapId}: from every spotting tile every exit stays reachable after the trainer walks up`, () => {
      const m = h.mapManager.getMap(mapId)!;
      h.mapManager.setCurrentMap(mapId);
      h.activeNpcCache.invalidateAll();
      const npcs = h.getActiveMapNpcs(mapId);
      const exits = exitsOf(mapId);
      const none = new Set<string>();
      const trapped: string[] = [];

      for (const t of npcs.filter((n) => n.trainerId && (n.visionRange || 0) > 0)) {
        if (KNOWN_ORIGINAL_TEMP_BLOCKS.has(`${mapId}:${t.trainerId}`)) continue;
        for (let y = 0; y < m.height; y++) {
          for (let x = 0; x < m.width; x++) {
            if (!h.mapManager.isWalkable(x, y) || npcs.some((n) => n !== t && n.x === x && n.y === y)) continue;
            const probe = { x, y } as GridEntity;
            if (GridPhysics.checkTrainerLineOfSight(probe, [t], none, h.mapManager.getTileType) !== t) continue;

            const ox = t.x, oy = t.y;
            place(h, mapId, x, y);
            const before = exits.filter((e) => findPath(h, e.test) !== null).map((e) => e.id);

            const [dx, dy] = DELTA[t.direction];
            const steps = Math.abs(x - ox) + Math.abs(y - oy) - 1;
            for (let i = 0; i < steps; i++) {
              const nx = t.x + dx, ny = t.y + dy;
              if (!h.mapManager.isWalkable(nx, ny)) break;
              t.x = nx; t.y = ny;
            }
            const after = exits.filter((e) => findPath(h, e.test) !== null).map((e) => e.id);
            t.x = ox; t.y = oy;

            const lost = before.filter((id) => !after.includes(id));
            if (lost.length) trapped.push(`${t.trainerId}: spotted at (${x},${y}) loses ${lost.join(', ')}`);
          }
        }
      }
      expect(trapped).toEqual([]);
    });
  }
});

describe('Kanto endgame -> Red: Fuchsia Safari Zone is closed as in the original', () => {
  it('has no accessible Safari Zone warp at (18,3) and retains the closed notice sign', () => {
    const m = h.mapManager.getMap('fuchsia_city')!;
    const betaWarp = (m.warps || []).find((w) => w.x === 18 && w.y === 3);
    expect(betaWarp).toBeUndefined();
    const closedSign = (m.bgEvents || []).find((b) => b.x === 17 && b.y === 5);
    expect(closedSign).toBeDefined();
    expect((closedSign!.pages || []).join(' ').toLowerCase()).toContain('closed');
  });
});

describe('Kanto endgame -> Red: every route leads from the way in to the way out', () => {
  type Entry = { warp: [number, number] } | { from: string; dir: Direction };
  const isLandOrWater = (mapId: string, x: number, y: number): boolean => {
    const m = h.mapManager.getMap(mapId)!;
    if (x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
    const t = m.collisionGrid[y * m.width + x];
    return t === 0 || t === 2 || t === 3;
  };
  const edgeLanding = (mapId: string, e: Extract<Entry, { from: string }>) => {
    const m = h.mapManager.getMap(mapId)!;
    const src = h.mapManager.getMap(e.from)!;
    const conn = src.connections![e.dir]!;
    const tiles: { x: number; y: number }[] = [];
    for (let i = 0; i < (e.dir === 'NORTH' || e.dir === 'SOUTH' ? src.width : src.height); i++) {
      const o = i - (conn.offset ?? 0);
      const t = e.dir === 'NORTH' ? { x: o, y: m.height - 1 } : e.dir === 'SOUTH' ? { x: o, y: 0 }
        : e.dir === 'WEST' ? { x: m.width - 1, y: o } : { x: 0, y: o };
      if (isLandOrWater(mapId, t.x, t.y)) tiles.push(t);
    }
    return tiles;
  };
  const warpTo = (x: number, y: number) => ({ id: `warp ${x},${y}`, test: (px: number, py: number) => px === x && py === y });
  const edgeTo = (mapId: string, dir: Direction) => exitsOf(mapId).find((e) => e.id === `edge ${dir}`)!;

  const routes: { map: string; entry: Entry; label: string; targets: (m: string) => { id: string; test: (x: number, y: number) => boolean }[] }[] = [
    // Soul Badge: Routes 12-15 & Fuchsia City
    { map: 'route_12', label: 'Lavender -> Route 13', entry: { from: 'lavender_town', dir: 'SOUTH' }, targets: (m) => [edgeTo(m, 'SOUTH')] },
    { map: 'route_13', label: 'Route 12 -> Route 14', entry: { from: 'route_12', dir: 'SOUTH' }, targets: (m) => [edgeTo(m, 'SOUTH')] },
    { map: 'route_14', label: 'Route 13 -> Route 15', entry: { from: 'route_13', dir: 'SOUTH' }, targets: (m) => [edgeTo(m, 'WEST')] },
    { map: 'route_15', label: 'Route 14 -> Fuchsia gate', entry: { from: 'route_14', dir: 'WEST' }, targets: () => [warpTo(2, 4)] },
    { map: 'fuchsia_city', label: 'Route 15 gate -> Gym, Poké Center, Mart, Route 19 gate',
      entry: { warp: [37, 22] }, targets: () => [warpTo(8, 27), warpTo(19, 27), warpTo(5, 13), warpTo(7, 35)] },
    // Volcano Badge: Routes 19-21, Seafoam, Cinnabar
    { map: 'route_19', label: 'Fuchsia gate -> Route 20', entry: { warp: [7, 3] }, targets: (m) => [edgeTo(m, 'WEST')] },
    { map: 'route_20', label: 'Route 19 -> Seafoam Gym & Cinnabar', entry: { from: 'route_19', dir: 'WEST' }, targets: (m) => [warpTo(38, 7), edgeTo(m, 'WEST')] },
    { map: 'cinnabar_island', label: 'Route 20 -> Poké Center & Route 21', entry: { from: 'route_20', dir: 'WEST' }, targets: (m) => [warpTo(11, 11), edgeTo(m, 'NORTH')] },
    { map: 'route_21', label: 'Cinnabar -> Pallet Town', entry: { from: 'cinnabar_island', dir: 'NORTH' }, targets: (m) => [edgeTo(m, 'NORTH')] },
    // Boulder Badge: Pewter, Routes 3-4, Mt. Moon
    { map: 'pewter_city', label: 'Route 2 -> Gym, Poké Center, Mart, Route 3',
      entry: { from: 'route_2', dir: 'NORTH' }, targets: (m) => [warpTo(16, 17), warpTo(13, 25), warpTo(23, 17), edgeTo(m, 'EAST')] },
    { map: 'route_3', label: 'Pewter -> Mt. Moon', entry: { from: 'pewter_city', dir: 'EAST' }, targets: () => [warpTo(52, 5)] },
    { map: 'route_4', label: 'Mt. Moon -> Cerulean City', entry: { warp: [2, 5] }, targets: (m) => [edgeTo(m, 'EAST')] },
    // Earth Badge: Viridian
    { map: 'viridian_city', label: 'Route 2 -> Gym, Poké Center, Mart, Route 22, Route 1',
      entry: { from: 'route_2', dir: 'SOUTH' }, targets: (m) => [warpTo(32, 7), warpTo(23, 25), warpTo(29, 19), edgeTo(m, 'WEST'), edgeTo(m, 'SOUTH')] },
    // Victory Road gate, Routes 26-28, Indigo Plateau, Silver Cave
    { map: 'route_22', label: 'Viridian -> Victory Road gate', entry: { from: 'viridian_city', dir: 'WEST' }, targets: () => [warpTo(13, 5)] },
    { map: 'victory_road_gate', label: 'Route 22 -> Victory Road (north), Route 26 (south), Route 28 (west)',
      entry: { warp: [17, 7] }, targets: () => [warpTo(9, 0), warpTo(9, 17), warpTo(1, 7)] },
    { map: 'route_23', label: 'Victory Road -> Indigo Plateau Poké Center', entry: { warp: [9, 5] }, targets: () => [warpTo(9, 5)] },
    { map: 'route_27', label: 'New Bark -> Tohjo Falls west door; Tohjo east door -> Route 26',
      entry: { from: 'new_bark_town', dir: 'EAST' }, targets: () => [warpTo(26, 5)] },
    { map: 'route_27', label: 'Tohjo Falls east door -> Route 26 edge',
      entry: { warp: [36, 5] }, targets: (m) => [edgeTo(m, 'EAST')] },
    { map: 'route_26', label: 'Route 27 -> Victory Road gate', entry: { from: 'route_27', dir: 'EAST' }, targets: () => [warpTo(7, 5)] },
    { map: 'route_28', label: 'Victory Road gate -> Silver Cave Outside', entry: { warp: [33, 5] }, targets: (m) => [edgeTo(m, 'WEST')] },
    { map: 'silver_cave_outside', label: 'Route 28 -> Silver Cave Poké Center & Room 1',
      entry: { from: 'route_28', dir: 'WEST' }, targets: () => [warpTo(23, 19), warpTo(18, 11)] },
  ];

  for (const r of routes) {
    it(`${r.map}: ${r.label}`, () => {
      h.mapManager.getMap(r.map);
      h.mapManager.setCurrentMap(r.map);
      h.activeNpcCache.invalidateAll();
      const trees = h.getActiveMapNpcs(r.map).filter((n) => n.id.includes('cut_tree'));
      trees.forEach((n) => { n.isHidden = true; });
      const starts = 'warp' in r.entry ? [{ x: r.entry.warp[0], y: r.entry.warp[1] }] : edgeLanding(r.map, r.entry);
      expect(starts.length, 'the neighbouring map lands the player on at least one walkable/surfable tile').toBeGreaterThan(0);
      const targets = r.targets(r.map);
      const missing = starts.map((s) => {
        place(h, r.map, s.x, s.y);
        return targets.filter((t) => !findPath(h, t.test)).map((t) => t.id);
      });
      trees.forEach((n) => { n.isHidden = false; });
      expect(Math.min(...missing.map((x) => x.length)), JSON.stringify(missing[0])).toBe(0);
    });
  }
});

describe('Kanto endgame -> Red: multi-room dungeons are connected', () => {
  it('Mt. Moon: Route 3 entrance reaches Route 4 exit and Mt. Moon Square through internal warps', () => {
    const m = h.mapManager.getMap('mount_moon')!;
    h.mapManager.setCurrentMap('mount_moon');
    h.activeNpcCache.invalidateAll();
    const entry = m.warps!.find((w) => w.targetMapId === 'route_3')!;
    const route4Exit = m.warps!.find((w) => w.targetMapId === 'route_4')!;
    const seen = new Set<string>();
    const queue: { x: number; y: number }[] = [{ x: entry.x, y: entry.y }];
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      const key = `${cur.x},${cur.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      place(h, 'mount_moon', cur.x, cur.y);
      for (const w of m.warps ?? []) {
        if (w.targetMapId !== 'mount_moon' || (w.x === cur.x && w.y === cur.y)) continue;
        if (findPath(h, (px, py) => px === w.x && py === w.y) !== null) {
          queue.push({ x: w.targetX, y: w.targetY });
        }
      }
    }
    const squareWarps = m.warps!.filter((w) => w.targetMapId === 'mount_moon_square');
    const reachedSquare = [...seen].some((k) => {
      const [x, y] = k.split(',').map(Number);
      place(h, 'mount_moon', x, y);
      return squareWarps.some((w) => findPath(h, (px, py) => px === w.x && py === w.y) !== null);
    });
    const reachedRoute4 = [...seen].some((k) => {
      const [x, y] = k.split(',').map(Number);
      place(h, 'mount_moon', x, y);
      return findPath(h, (px, py) => px === route4Exit.x && py === route4Exit.y) !== null;
    });
    expect(reachedSquare).toBe(true);
    expect(reachedRoute4).toBe(true);
  });

  it('Tohjo Falls: west entrance (13,15) reaches east exit (25,15) with Surf', () => {
    h.mapManager.getMap('tohjo_falls');
    h.mapManager.setCurrentMap('tohjo_falls');
    h.activeNpcCache.invalidateAll();
    place(h, 'tohjo_falls', 13, 15);
    expect(findPath(h, (px, py) => px === 25 && py === 15)).not.toBeNull();
  });

  it('Silver Cave: Room 1 entrance reaches Room 3 (Red) through real warps', () => {
    const FLOORS = ['silver_cave_room_1', 'silver_cave_room_2', 'silver_cave_room_3', 'silver_cave_item_rooms'];
    const m1 = h.mapManager.getMap('silver_cave_room_1')!;
    const entry = m1.warps!.find((w) => w.targetMapId === 'silver_cave_outside')!;
    const seen = new Set<string>();
    const queue: { map: string; x: number; y: number }[] = [{ map: 'silver_cave_room_1', x: entry.x, y: entry.y }];
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      const key = `${cur.map}:${cur.x},${cur.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const m = h.mapManager.getMap(cur.map)!;
      h.mapManager.setCurrentMap(cur.map);
      h.activeNpcCache.invalidateAll();
      place(h, cur.map, cur.x, cur.y);
      for (const w of m.warps ?? []) {
        if (!FLOORS.includes(w.targetMapId) || (w.x === cur.x && w.y === cur.y)) continue;
        if (findPath(h, (px, py) => px === w.x && py === w.y) !== null) {
          queue.push({ map: w.targetMapId, x: w.targetX, y: w.targetY });
        }
      }
    }
    const reachedRoom3 = [...seen].some((k) => k.startsWith('silver_cave_room_3:'));
    expect(reachedRoom3, [...seen].join(' ')).toBe(true);
  });

  it('Victory Road (Kanto side): Route 22/23 gate warp reaches Indigo Plateau exit warp', () => {
    const m = h.mapManager.getMap('victory_road')!;
    h.mapManager.setCurrentMap('victory_road');
    h.activeNpcCache.invalidateAll();
    const gateWarp = m.warps!.find((w) => w.targetMapId === 'victory_road_gate')!;
    const plateauWarp = m.warps!.find((w) => w.targetMapId === 'route_23')!;
    expect(gateWarp).toBeDefined();
    expect(plateauWarp).toBeDefined();
    const seen = new Set<string>();
    const queue: { x: number; y: number }[] = [{ x: gateWarp.x, y: gateWarp.y }];
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      const key = `${cur.x},${cur.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      place(h, 'victory_road', cur.x, cur.y);
      for (const w of m.warps ?? []) {
        if (w.targetMapId !== 'victory_road' || (w.x === cur.x && w.y === cur.y)) continue;
        if (findPath(h, (px, py) => px === w.x && py === w.y) !== null) {
          queue.push({ x: w.targetX, y: w.targetY });
        }
      }
    }
    const reached = [...seen].some((k) => {
      const [x, y] = k.split(',').map(Number);
      place(h, 'victory_road', x, y);
      return findPath(h, (px, py) => px === plateauWarp.x && py === plateauWarp.y) !== null;
    });
    expect(reached).toBe(true);
  });
});
