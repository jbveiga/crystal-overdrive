/**
 * Victory Road -> Kanto route audit (Victory Road, League, Elite Four, Champion, Vermilion .. Celadon), offline.
 *
 * 1. Every trainer on these maps is compared with the original object events in
 *    `scripts/pokecrystal_raw/maps__<Map>.asm` (position, sight range, facing).
 * 2. Mikey-style trap check: the player is placed on EVERY tile where each trainer would spot them; the
 *    trainer walks up as `runTrainerSightSequence` does. Every exit (warp or map edge) reachable before must
 *    still be reachable afterwards (BFS over the real map data and walls).
 *
 * Model: tests/world/whitneyToMortyRoutes.test.ts.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createHarness } from './playthroughHarness';
import { findPath, place, type Harness } from './playthroughSteps';
import { DELTA } from './playthroughNavigator';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';

const RAW = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

/** map id -> original map file. */
const MAPS: Record<string, string> = {
  route_22: 'Route22',
  victory_road_gate: 'VictoryRoadGate',
  victory_road: 'VictoryRoad',
  indigo_plateau_poke_center: 'IndigoPlateauPokecenter1F',
  wills_room: 'WillsRoom',
  kogas_room: 'KogasRoom',
  brunos_room: 'BrunosRoom',
  karens_room: 'KarensRoom',
  lances_room: 'LancesRoom',
  hall_of_fame: 'HallOfFame',
  vermilion_city: 'VermilionCity',
  vermilion_gym: 'VermilionGym',
  route_6: 'Route6',
  saffron_city: 'SaffronCity',
  saffron_gym: 'SaffronGym',
  route_5: 'Route5',
  cerulean_city: 'CeruleanCity',
  cerulean_gym: 'CeruleanGym',
  bills_house: 'BillsHouse',
  route_24: 'Route24',
  route_25: 'Route25',
  route_9: 'Route9',
  route_10_north: 'Route10North',
  route_10_south: 'Route10South',
  rock_tunnel_1f: 'RockTunnel1F',
  rock_tunnel_b1f: 'RockTunnelB1F',
  lavender_town: 'LavenderTown',
  route_8: 'Route8',
  celadon_city: 'CeladonCity',
  celadon_gym: 'CeladonGym',
};

/** Known differences left open (see OPEN_ITEMS.md). Key: `map:trainerId`. */
const LEFT_OPEN: Record<string, string> = {};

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
/** Misty's Gym trainers only appear once Misty is back from Cerulean Cape. */
h.storyFlags.add('EVENT_MET_MISTY_AT_CERULEAN_CAPE');
const npcsOf = (id: string): GridEntity[] => { h.activeNpcCache.invalidateAll(); return h.getActiveMapNpcs(id).filter((n) => n.trainerId); };

describe('Victory Road -> Kanto: trainers match the original', () => {
  for (const [mapId, file] of Object.entries(MAPS)) {
    it(`${mapId}: every original trainer is present with the original sight range and facing`, () => {
      h.mapManager.getMap(mapId);
      const ours = npcsOf(mapId);
      const diffs: string[] = [];
      for (const o of originalTrainers(file)) {
        const n = ours.find((e) => e.x === o.x && e.y === o.y);
        if (!n) { diffs.push(`${o.label} (${o.x},${o.y}) missing`); continue; }
        if (LEFT_OPEN[`${mapId}:${n.trainerId}`]) continue;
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

describe('Victory Road -> Kanto: no trainer can wall the player in', () => {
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

/**
 * Connectivity: from the first warp of each map (interiors) or from the way in (outdoors), every other
 * warp and map edge must be reachable on foot (Cut and Surf available, as in `findPath`).
 * `UNREACHABLE_BY_DESIGN` lists exits the original also walls off, with the reason.
 */
describe('Victory Road -> Kanto: every route leads from the way in to the way out', () => {
  type Entry = { warp: [number, number] } | { from: string; dir: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST' };
  const edgeLanding = (mapId: string, e: Extract<Entry, { from: string }>) => {
    const m = h.mapManager.getMap(mapId)!;
    const src = h.mapManager.getMap(e.from)!;
    const conn = src.connections![e.dir]!;
    const tiles: { x: number; y: number }[] = [];
    for (let i = 0; i < (e.dir === 'NORTH' || e.dir === 'SOUTH' ? src.width : src.height); i++) {
      const o = i - (conn.offset ?? 0);
      const t = e.dir === 'NORTH' ? { x: o, y: m.height - 1 } : e.dir === 'SOUTH' ? { x: o, y: 0 }
        : e.dir === 'WEST' ? { x: m.width - 1, y: o } : { x: 0, y: o };
      if (t.x >= 0 && t.y >= 0 && t.x < m.width && t.y < m.height && h.mapManager.isWalkable(t.x, t.y)) tiles.push(t);
    }
    return tiles;
  };
  const warpTo = (x: number, y: number) => ({ id: `warp ${x},${y}`, test: (px: number, py: number) => px === x && py === y });
  const edgeTo = (mapId: string, dir: string) => exitsOf(mapId).find((e) => e.id === `edge ${dir}`)!;

  const routes: { map: string; entry: Entry; label: string; targets: (m: string) => { id: string; test: (x: number, y: number) => boolean }[] }[] = [
    { map: 'route_22', label: 'Viridian -> Victory Road gate', entry: { from: 'viridian_city', dir: 'WEST' }, targets: () => [warpTo(13, 5)] },
    { map: 'victory_road_gate', label: 'Route 22 door -> Victory Road door (north)', entry: { warp: [9, 17] }, targets: () => [warpTo(9, 0)] },
    { map: 'vermilion_city', label: 'Route 11 -> Gym, Poké Center, Mart, port, Route 6',
      entry: { from: 'route_11', dir: 'WEST' }, targets: (m) => [warpTo(10, 19), warpTo(13, 13), warpTo(7, 13), edgeTo(m, 'NORTH')] },
    { map: 'route_6', label: 'Vermilion -> Saffron gate', entry: { from: 'vermilion_city', dir: 'NORTH' }, targets: () => [warpTo(6, 1)] },
    { map: 'saffron_city', label: 'Route 6 gate -> Route 5 gate, Route 7, Route 8, Gym, Poké Center',
      entry: { warp: [16, 33] }, targets: () => [warpTo(18, 3), warpTo(0, 18), warpTo(39, 18), warpTo(26, 3), warpTo(25, 11)] },
    { map: 'route_5', label: 'Saffron gate -> Cerulean', entry: { warp: [8, 17] }, targets: (m) => [edgeTo(m, 'NORTH')] },
    { map: 'cerulean_city', label: 'Route 5 -> Gym, Poké Center, Route 24, Route 9',
      entry: { from: 'route_5', dir: 'NORTH' }, targets: (m) => [warpTo(28, 17), warpTo(19, 21), edgeTo(m, 'NORTH'), edgeTo(m, 'EAST')] },
    { map: 'route_24', label: 'Cerulean -> Route 25', entry: { from: 'cerulean_city', dir: 'NORTH' }, targets: (m) => [edgeTo(m, 'NORTH')] },
    { map: 'route_25', label: "Route 24 -> Bill's house", entry: { from: 'route_24', dir: 'NORTH' }, targets: () => [warpTo(47, 5)] },
    { map: 'route_9', label: 'Cerulean -> Route 10', entry: { from: 'cerulean_city', dir: 'EAST' }, targets: (m) => [edgeTo(m, 'SOUTH')] },
    { map: 'route_10_north', label: 'Route 9 -> Rock Tunnel / Poké Center', entry: { from: 'route_9', dir: 'SOUTH' }, targets: () => [warpTo(11, 1)] },
    { map: 'route_10_south', label: 'Rock Tunnel -> Lavender', entry: { warp: [6, 1] }, targets: (m) => [edgeTo(m, 'SOUTH')] },
    { map: 'lavender_town', label: 'Route 10 -> Poké Center, Mart, Tower, Route 8, Route 12',
      entry: { from: 'route_10_south', dir: 'SOUTH' }, targets: (m) => [warpTo(5, 5), warpTo(3, 13), edgeTo(m, 'WEST'), edgeTo(m, 'SOUTH')] },
    { map: 'route_8', label: 'Lavender -> Saffron gate', entry: { from: 'lavender_town', dir: 'WEST' }, targets: () => [warpTo(4, 4)] },
    { map: 'celadon_city', label: 'Route 7 -> Department Store, Game Corner, Gym, Poké Center, Route 16',
      entry: { from: 'route_7', dir: 'EAST' }, targets: (m) => [warpTo(16, 9), warpTo(4, 9), warpTo(10, 29), warpTo(18, 19), edgeTo(m, 'WEST')] },
  ];

  for (const r of routes) {
    it(`${r.map}: ${r.label}`, () => {
      h.mapManager.getMap(r.map);
      h.mapManager.setCurrentMap(r.map);
      h.activeNpcCache.invalidateAll();
      // The player has Cut by now: Cut tree objects (Vermilion Gym door) do not block the way.
      const trees = h.getActiveMapNpcs(r.map).filter((n) => n.id.includes('cut_tree'));
      trees.forEach((n) => { n.isHidden = true; });
      const starts = 'warp' in r.entry ? [{ x: r.entry.warp[0], y: r.entry.warp[1] }] : edgeLanding(r.map, r.entry);
      expect(starts.length, 'the neighbouring map lands the player on at least one walkable tile').toBeGreaterThan(0);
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

/**
 * Rock Tunnel: one-sided cave walls split each floor into pockets, so the way from the Route 9 door (15,3)
 * to the Route 10 door (11,25) goes up and down the stairs. Walk on a floor, take a stair (using the real
 * warp targets), repeat; the exit must be reachable.
 */
describe('Victory Road -> Kanto: Rock Tunnel can be crossed through its stairs', () => {
  const FLOORS = ['rock_tunnel_1f', 'rock_tunnel_b1f'];
  it('Route 9 door (rock_tunnel_1f 15,3) reaches the Route 10 door (rock_tunnel_1f 11,25)', () => {
    const seen = new Set<string>();
    const queue: { map: string; x: number; y: number }[] = [{ map: 'rock_tunnel_1f', x: 15, y: 3 }];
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
    // The Route 10 door is one of the warps of rock_tunnel_1f; it is reached when its tile is reachable from some arrival.
    const m1 = h.mapManager.getMap('rock_tunnel_1f')!;
    const exit = m1.warps!.find((w) => w.x === 11 && w.y === 25)!;
    const reached = [...seen].some((k) => {
      const [map, xy] = k.split(':');
      if (map !== 'rock_tunnel_1f') return false;
      const [x, y] = xy.split(',').map(Number);
      h.mapManager.setCurrentMap(map);
      place(h, map, x, y);
      return findPath(h, (px, py) => px === exit.x && py === exit.y) !== null;
    });
    expect(reached, [...seen].join(' ')).toBe(true);
  });
});
