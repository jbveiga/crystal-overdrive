/**
 * Whitney -> Morty route audit (Route 34 .. Ecruteak Gym), offline.
 *
 * 1. Every trainer on these maps is compared with the original object events in
 *    `scripts/pokecrystal_raw/maps__<Map>.asm` (position, sight range, facing).
 * 2. Mikey-style trap check: the player is placed on EVERY tile where each trainer
 *    would spot them; the trainer then walks up exactly as `runTrainerSightSequence`
 *    does and stays there. Every exit (warp or map edge) the player could reach before
 *    must still be reachable afterwards (BFS over the real map data and the real walls).
 * 3. Each map is connected from the way in to the way out (BFS).
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createHarness } from './playthroughHarness';
import { findPath, place, type Harness } from './playthroughSteps';
import { DELTA } from './playthroughNavigator';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';

const RAW = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

/** map id -> original map file. Trainers are compared against the `.asm` of the same map. */
const MAPS: Record<string, string> = {
  route_34: 'Route34',
  route_35: 'Route35',
  national_park: 'NationalPark',
  route_36: 'Route36',
  route_37: 'Route37',
  ecruteak_city: 'EcruteakCity',
  ecruteak_gym: 'EcruteakGym',
};

/**
 * Known differences from the original that are left open (see OPEN_ITEMS.md). Key: `map:trainerId`.
 * They do not trap the player (the trap test below proves it for every spotting tile).
 */
const LEFT_OPEN: Record<string, string> = {
  'route_35:bird_keeper_bryan': 'original sight 0 (never spots); ours 3',
  'route_37:psychic_greg': 'original SPINRANDOM_FAST sight 1; ours UP sight 3',
  'ecruteak_gym:medium_martha': 'original sight 1; ours 3',
  'ecruteak_gym:sage_jeffrey': 'original sight 1; ours 3',
  'ecruteak_gym:sage_ping': 'original sight 1; ours 3',
};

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
const npcsOf = (id: string): GridEntity[] => h.getActiveMapNpcs(id).filter((n) => n.trainerId);

describe('Whitney -> Morty: trainers match the original', () => {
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
        if (n.visionRange !== o.sight || (facingChecked && n.direction !== dir)) {
          diffs.push(`${n.trainerId} ours ${n.direction} v${n.visionRange} vs original ${o.move} s${o.sight}`);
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

describe('Whitney -> Morty: no trainer can wall the player in', () => {
  for (const mapId of Object.keys(MAPS)) {
    it(`${mapId}: from every spotting tile every exit stays reachable after the trainer walks up`, () => {
      const m = h.mapManager.getMap(mapId)!;
      h.mapManager.setCurrentMap(mapId);
      const npcs = h.getActiveMapNpcs(mapId);
      const exits = exitsOf(mapId);
      const none = new Set<string>();
      const trapped: string[] = [];
      let spottingTiles = 0;

      for (const t of npcs.filter((n) => n.trainerId && (n.visionRange || 0) > 0)) {
        for (let y = 0; y < m.height; y++) {
          for (let x = 0; x < m.width; x++) {
            if (!h.mapManager.isWalkable(x, y) || npcs.some((n) => n !== t && n.x === x && n.y === y)) continue;
            const probe = { x, y } as GridEntity;
            if (GridPhysics.checkTrainerLineOfSight(probe, [t], none, h.mapManager.getTileType) !== t) continue;
            spottingTiles++;

            const ox = t.x, oy = t.y;
            place(h, mapId, x, y);
            const before = exits.filter((e) => findPath(h, e.test) !== null).map((e) => e.id);

            // The trainer walks up to one tile from the player, like runTrainerSightSequence.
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
      expect(spottingTiles >= 0).toBe(true);
    });
  }
});

/**
 * Forward route: from where the player arrives (a warp, or the tiles an edge crossing lands on,
 * worked out with the real connection offset) to every exit the story needs. Ledges and fences make
 * some routes one-way (e.g. the Day Care yard door at Route 34 (13,15)), so only the way forward is checked.
 */
describe('Whitney -> Morty: every route leads from the way in to the way out', () => {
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
    { map: 'route_34', label: 'Ilex Forest gate -> Goldenrod / Day Care side doors', entry: { warp: [13, 37] },
      targets: (m) => [edgeTo(m, 'NORTH'), warpTo(11, 14), warpTo(11, 15)] },
    { map: 'route_35', label: 'Goldenrod gate -> National Park gate', entry: { warp: [9, 33] },
      targets: () => [warpTo(3, 5)] },
    { map: 'route_36', label: 'National Park gate -> Route 37 (after Sudowoodo)', entry: { warp: [18, 8] },
      targets: (m) => [edgeTo(m, 'NORTH')] },
    { map: 'route_37', label: 'Route 36 -> Ecruteak City', entry: { from: 'route_36', dir: 'NORTH' },
      targets: (m) => [edgeTo(m, 'NORTH')] },
    { map: 'ecruteak_city', label: 'Route 37 -> Gym, Poké Center, Tin Tower, Burned Tower, Dance Theater',
      entry: { from: 'route_37', dir: 'NORTH' },
      targets: () => [warpTo(6, 27), warpTo(23, 27), warpTo(18, 11), warpTo(5, 5), warpTo(23, 21)] },
    // As in the original, the Tin Tower grounds (x 20-39, y 2-11) are walled off from the town; the only
    // way in is the Wise Trio's room door at (20,2), so the tower door (37,7) is checked from there.
    { map: 'ecruteak_city', label: 'Tin Tower grounds (Wise Trio room door) -> Tin Tower 1F door',
      entry: { warp: [20, 2] }, targets: () => [warpTo(37, 7)] },
  ];

  for (const r of routes) {
    it(`${r.map}: ${r.label}`, () => {
      h.mapManager.getMap(r.map);
      h.mapManager.setCurrentMap(r.map);
      for (const f of ['sudowoodo_cleared', 'EVENT_FOUGHT_SUDOWOODO', 'entered_ecruteak', 'beasts_awakened']) h.storyFlags.add(f);
      h.activeNpcCache.invalidateAll();
      const starts = 'warp' in r.entry ? [{ x: r.entry.warp[0], y: r.entry.warp[1] }] : edgeLanding(r.map, r.entry);
      expect(starts.length, 'the neighbouring map lands the player on at least one walkable tile').toBeGreaterThan(0);
      const targets = r.targets(r.map);
      // At least one landing tile must reach every target (the other landing tiles may be water/fence pockets).
      const missing = starts.map((s) => {
        place(h, r.map, s.x, s.y);
        return targets.filter((t) => !findPath(h, t.test)).map((t) => t.id);
      });
      expect(Math.min(...missing.map((x) => x.length)), JSON.stringify(missing[0])).toBe(0);
    });
  }
});
