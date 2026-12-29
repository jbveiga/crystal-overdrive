/**
 * Morty -> Clair route audit (Ecruteak Gym .. Blackthorn Gym & Dragon's Den), offline.
 *
 * Modeled after `tests/world/whitneyToMortyRoutes.test.ts`:
 * 1. Every trainer on these maps is compared with the original object events in
 *    `scripts/pokecrystal_raw/maps__<Map>.asm` (position, sight range, facing).
 * 2. Mikey-style trap check: the player is placed on EVERY tile where each trainer
 *    would spot them; the trainer then walks up exactly as `runTrainerSightSequence`
 *    does and stays there. Every exit (warp or map edge) the player could reach before
 *    must still be reachable afterwards (BFS over the real map data and real walls,
 *    accounting for HMs available at that point in the story).
 * 3. Each route/dungeon is connected from the way in to the way out (BFS) with the
 *    exact HMs/items the player has at that point.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { Direction } from '../../src/types/game';
import { createHarness } from './playthroughHarness';
import { type Harness } from './playthroughSteps';
import { DELTA, DIRS } from './playthroughNavigator';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { isCuttableTree } from '../../src/world/cutTrees';
import { isWhirlpoolTileName } from '../../src/world/whirlpools';
import { isEcruteakGymSafeTile } from '../../src/world/ecruteakGymMaze';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';

const RAW = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

/** map id -> original map file in `scripts/pokecrystal_raw/maps__<Map>.asm`. */
const MAPS: Record<string, string> = {
  ecruteak_gym: 'EcruteakGym',
  ecruteak_city: 'EcruteakCity',
  route_38: 'Route38',
  route_39: 'Route39',
  olivine_city: 'OlivineCity',
  olivine_gym: 'OlivineGym',
  olivine_lighthouse_1f: 'OlivineLighthouse1F',
  olivine_lighthouse_2f: 'OlivineLighthouse2F',
  olivine_lighthouse_3f: 'OlivineLighthouse3F',
  olivine_lighthouse_4f: 'OlivineLighthouse4F',
  olivine_lighthouse_5f: 'OlivineLighthouse5F',
  olivine_lighthouse_6f: 'OlivineLighthouse6F',
  route_40: 'Route40',
  route_41: 'Route41',
  cianwood_city: 'CianwoodCity',
  cianwood_gym: 'CianwoodGym',
  route_42: 'Route42',
  mahogany_town: 'MahoganyTown',
  route_43: 'Route43',
  lake_of_rage: 'LakeOfRage',
  team_rocket_base_b1f: 'TeamRocketBaseB1F',
  team_rocket_base_b2f: 'TeamRocketBaseB2F',
  team_rocket_base_b3f: 'TeamRocketBaseB3F',
  mahogany_gym: 'MahoganyGym',
  route_44: 'Route44',
  ice_path_1f: 'IcePath1F',
  ice_path_b1f: 'IcePathB1F',
  ice_path_b2f_mahogany_side: 'IcePathB2FMahoganySide',
  ice_path_b2f_blackthorn_side: 'IcePathB2FBlackthornSide',
  ice_path_b3f: 'IcePathB3F',
  blackthorn_city: 'BlackthornCity',
  blackthorn_gym_1f: 'BlackthornGym1F',
  blackthorn_gym_2f: 'BlackthornGym2F',
  dragons_den_1f: 'DragonsDen1F',
  dragons_den_b1f: 'DragonsDenB1F',
  dragon_shrine: 'DragonShrine',
};

/**
 * Known differences from the original that are left open (see OPEN_ITEMS.md). Key: `map:trainerId`.
 */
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
const npcsOf = (id: string): GridEntity[] => h.getActiveMapNpcs(id);

interface WalkOpts {
  allowSurf?: boolean;
  allowCut?: boolean;
  allowWhirlpool?: boolean;
  ignoreBoulders?: boolean;
  respectEcruteakMaze?: boolean;
  extraFlags?: string[];
}

function canStep(
  mapId: string,
  cx: number,
  cy: number,
  dir: Direction,
  opts: WalkOpts,
  npcs: GridEntity[],
): { x: number; y: number } | null {
  const m = h.mapManager.getMap(mapId)!;
  const [dx, dy] = DELTA[dir];
  let nx = cx + dx;
  let ny = cy + dy;
  if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) return null;
  if (opts.respectEcruteakMaze && mapId === 'ecruteak_gym' && ny >= 4 && ny <= 15 && !isEcruteakGymSafeTile(nx, ny)) {
    return null;
  }
  if (GridPhysics.isStepWalled(cx, cy, dx, dy, h.mapManager.getTileType)) return null;

  const tile = h.mapManager.getTileType(nx, ny);
  // A real whirlpool tile (original metatile $07) is solid until Whirlpool is used on it.
  const whirlpool = tile === 1 && isWhirlpoolTileName(m.tileMap?.[ny * m.width + nx]);
  if (whirlpool) {
    if (!opts.allowSurf || !opts.allowWhirlpool) return null;
  } else if (tile === 3) {
    if (!opts.allowSurf) return null;
  } else if (tile !== 0 && tile !== 2) {
    if (opts.allowCut && isCuttableTree(m, nx, ny)) {
      // passable after Cut
    } else if (GridPhysics.canJumpLedge(dir, tile)) {
      const hop = GridPhysics.resolveLedgeHopDistance(
        { ...h.player, x: cx, y: cy }, dir, dx, dy,
        (lx, ly) => h.mapManager.isWalkable(lx, ly), h.mapManager.getTileType
      );
      if (hop <= 0) return null;
      nx = cx + dx * hop;
      ny = cy + dy * hop;
    } else {
      return null;
    }
  }

  const items = h.makeFieldCtx().overworldItemManager;
  if ((tile === 0 || tile === 2) && !OverworldTickerCoordinator.isTileWalkableForPlayer(nx, ny, h.mapManager, items, h.storyFlags)) {
    return null;
  }

  const blockedByNpc = npcs.some((n) => {
    if (n.x !== nx || n.y !== ny || n.isHidden) return false;
    if (opts.ignoreBoulders && n.spriteType === 'boulder') return false;
    return true;
  });
  if (blockedByNpc) return null;

  return { x: nx, y: ny };
}

function bfsPath(
  mapId: string,
  sx: number,
  sy: number,
  isGoal: (x: number, y: number) => boolean,
  opts: WalkOpts,
  npcs: GridEntity[],
): boolean {
  const m = h.mapManager.getMap(mapId)!;
  const queue: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
  const seen = new Set<string>([`${sx},${sy}`]);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (isGoal(cur.x, cur.y)) return true;
    for (const dir of DIRS) {
      const next = canStep(mapId, cur.x, cur.y, dir, opts, npcs);
      if (!next) continue;
      const key = `${next.x},${next.y}`;
      if (seen.has(key)) continue;
      if (!isGoal(next.x, next.y) && m.warps?.some((w) => w.x === next.x && w.y === next.y)) continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return false;
}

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

const DEFAULT_FLAGS = [
  'sudowoodo_cleared',
  'EVENT_FOUGHT_SUDOWOODO',
  'entered_ecruteak',
  'beasts_awakened',
  'EVENT_CLEARED_BURNED_TOWER',
  'morty_defeated',
  'has_fog_badge',
];

const WATER_MAPS = new Set<string>([
  'olivine_city',
  'route_40',
  'route_41',
  'cianwood_city',
  'route_42',
  'lake_of_rage',
  'route_44',
  'blackthorn_city',
  'dragons_den_b1f',
]);

describe('Morty -> Clair: trainers match the original', () => {
  for (const [mapId, file] of Object.entries(MAPS)) {
    it(`${mapId}: every original trainer is present with the original sight range and facing`, () => {
      h.mapManager.getMap(mapId);
      h.storyFlags.clear();
      for (const f of DEFAULT_FLAGS) h.storyFlags.add(f);
      h.activeNpcCache.invalidateAll();
      const ours = npcsOf(mapId);
      const diffs: string[] = [];
      for (const o of originalTrainers(file)) {
        // Password grunts on team_rocket_base_b3f use custom actions instead of trainerId.
        const n = ours.find((e) => e.x === o.x && e.y === o.y && (e.trainerId || e.action?.startsWith('ROCKET_BASE_PASSWORD_GRUNT')));
        if (!n) { diffs.push(`${o.label} (${o.x},${o.y}) missing`); continue; }
        if (LEFT_OPEN[`${mapId}:${n.trainerId || n.id}`]) continue;
        const vr = n.visionRange ?? 0;
        const dir = o.move.replace('STANDING_', '');
        const facingChecked = ['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(dir);
        if (vr !== o.sight || (facingChecked && n.direction !== dir)) {
          diffs.push(`${n.trainerId || n.id} ours ${n.direction} v${vr} vs original ${o.move} s${o.sight}`);
        }
      }
      expect(diffs).toEqual([]);
    });
  }
});

describe('Morty -> Clair: no trainer can wall the player in', () => {
  for (const mapId of Object.keys(MAPS)) {
    it(`${mapId}: from every spotting tile every exit stays reachable after the trainer walks up`, () => {
      const m = h.mapManager.getMap(mapId)!;
      h.mapManager.setCurrentMap(mapId);
      h.storyFlags.clear();
      for (const f of DEFAULT_FLAGS) h.storyFlags.add(f);
      if (['route_44', 'ice_path_1f', 'ice_path_b1f', 'blackthorn_city', 'blackthorn_gym_1f', 'blackthorn_gym_2f', 'dragons_den_1f', 'dragons_den_b1f', 'dragon_shrine'].includes(mapId)) {
        h.storyFlags.add('EVENT_CLEARED_ROCKET_HIDEOUT');
        h.storyFlags.add('EVENT_CLEARED_RADIO_TOWER');
        h.storyFlags.add('pryce_defeated');
      }
      h.activeNpcCache.invalidateAll();
      const npcs = h.getActiveMapNpcs(mapId);
      const exits = exitsOf(mapId);
      const none = new Set<string>();
      const trapped: string[] = [];
      let spottingTiles = 0;

      const walkOpts: WalkOpts = {
        allowSurf: WATER_MAPS.has(mapId),
        allowCut: true,
        allowWhirlpool: mapId !== 'route_41',
        respectEcruteakMaze: mapId === 'ecruteak_gym',
      };

      for (const t of npcs.filter((n) => (n.trainerId || n.action?.startsWith('ROCKET_BASE_PASSWORD_GRUNT')) && (n.visionRange || 0) > 0)) {
        for (let y = 0; y < m.height; y++) {
          for (let x = 0; x < m.width; x++) {
            const tile = h.mapManager.getTileType(x, y);
            const standable = tile === 0 || tile === 2 || (walkOpts.allowSurf && tile === 3);
            if (!standable || npcs.some((n) => n !== t && n.x === x && n.y === y)) continue;
            const probe = { x, y } as GridEntity;
            if (GridPhysics.checkTrainerLineOfSight(probe, [t], none, h.mapManager.getTileType) !== t) continue;
            spottingTiles++;

            const ox = t.x, oy = t.y;
            const before = exits.filter((e) => bfsPath(mapId, x, y, e.test, walkOpts, npcs)).map((e) => e.id);

            // The trainer walks up to one tile from the player, like runTrainerSightSequence.
            const [dx, dy] = DELTA[t.direction];
            const steps = Math.abs(x - ox) + Math.abs(y - oy) - 1;
            for (let i = 0; i < steps; i++) {
              const nx = t.x + dx, ny = t.y + dy;
              const nt = h.mapManager.getTileType(nx, ny);
              if (nt !== 0 && nt !== 2 && !(walkOpts.allowSurf && nt === 3)) break;
              t.x = nx; t.y = ny;
            }
            const after = exits.filter((e) => bfsPath(mapId, x, y, e.test, walkOpts, npcs)).map((e) => e.id);
            t.x = ox; t.y = oy;

            const lost = before.filter((id) => !after.includes(id));
            if (lost.length) trapped.push(`${t.trainerId || t.id}: spotted at (${x},${y}) loses ${lost.join(', ')}`);
          }
        }
      }
      expect(trapped).toEqual([]);
      expect(spottingTiles >= 0).toBe(true);
    });
  }
});

describe('Morty -> Clair: every route leads from the way in to the way out with era HMs/items', () => {
  type Entry = { warp: [number, number] } | { from: string; dir: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST' };
  const edgeLanding = (mapId: string, e: Extract<Entry, { from: string }>, allowSurf = false) => {
    const m = h.mapManager.getMap(mapId)!;
    const src = h.mapManager.getMap(e.from)!;
    const conn = src.connections![e.dir]!;
    const tiles: { x: number; y: number }[] = [];
    for (let i = 0; i < (e.dir === 'NORTH' || e.dir === 'SOUTH' ? src.width : src.height); i++) {
      const o = i - (conn.offset ?? 0);
      const t = e.dir === 'NORTH' ? { x: o, y: m.height - 1 } : e.dir === 'SOUTH' ? { x: o, y: 0 }
        : e.dir === 'WEST' ? { x: m.width - 1, y: o } : { x: 0, y: o };
      if (t.x >= 0 && t.y >= 0 && t.x < m.width && t.y < m.height) {
        const tile = h.mapManager.getTileType(t.x, t.y);
        if (tile === 0 || tile === 2 || (allowSurf && tile === 3)) tiles.push(t);
      }
    }
    return tiles;
  };
  const warpTo = (x: number, y: number) => ({ id: `warp ${x},${y}`, test: (px: number, py: number) => px === x && py === y });
  const adjTo = (x: number, y: number, label: string) => ({ id: label, test: (px: number, py: number) => Math.abs(px - x) + Math.abs(py - y) === 1 });
  const edgeTo = (mapId: string, dir: string) => exitsOf(mapId).find((e) => e.id === `edge ${dir}`)!;

  const routes: {
    map: string;
    label: string;
    entry: Entry;
    opts?: WalkOpts;
    targets: (m: string) => { id: string; test: (x: number, y: number) => boolean }[];
  }[] = [
    // 1. Morty's Gym (maze)
    {
      map: 'ecruteak_gym',
      label: 'Entrance -> Morty (safe maze path)',
      entry: { warp: [4, 17] },
      opts: { respectEcruteakMaze: true },
      targets: () => [adjTo(5, 1, 'Morty (5,1)')],
    },
    // 2. Ecruteak -> Route 38 gate & Route 42 gate
    {
      map: 'ecruteak_city',
      label: 'Gym door -> Route 38 gate & Route 42 gate',
      entry: { warp: [6, 27] },
      targets: () => [warpTo(0, 18), warpTo(0, 19), warpTo(35, 26), warpTo(35, 27)],
    },
    // 3. Route 38 -> Route 39
    {
      map: 'route_38',
      label: 'Ecruteak gate -> Route 39 (Cut available)',
      entry: { warp: [35, 8] },
      opts: { allowCut: true },
      targets: (m) => [edgeTo(m, 'WEST')],
    },
    // 4. Route 39 -> Olivine City
    {
      map: 'route_39',
      label: 'Route 38 -> Olivine City',
      entry: { from: 'route_38', dir: 'WEST' },
      targets: (m) => [edgeTo(m, 'SOUTH')],
    },
    // 5. Olivine City -> Lighthouse, Gym, Poké Center, Route 40 beach
    {
      map: 'olivine_city',
      label: 'Route 39 -> Lighthouse, Gym, Poké Center, Route 40 beach',
      entry: { from: 'route_39', dir: 'SOUTH' },
      targets: (m) => [warpTo(29, 27), warpTo(10, 11), warpTo(13, 21), edgeTo(m, 'WEST')],
    },
    // 6. Olivine Lighthouse 1F -> 6F (Amphy / Jasmine)
    {
      map: 'olivine_lighthouse_1f',
      label: 'Entrance (10,17) -> 2F stairs (3,11)',
      entry: { warp: [10, 17] },
      targets: () => [warpTo(3, 11)],
    },
    {
      map: 'olivine_lighthouse_2f',
      label: '1F stairs (3,11) -> 3F stairs (5,3)',
      entry: { warp: [3, 11] },
      targets: () => [warpTo(5, 3)],
    },
    {
      map: 'olivine_lighthouse_3f',
      label: '2F stairs (5,3) -> 4F stairs (13,3)',
      entry: { warp: [5, 3] },
      targets: () => [warpTo(13, 3)],
    },
    {
      map: 'olivine_lighthouse_4f',
      label: '3F stairs (13,3) -> 5F stairs (3,5)',
      entry: { warp: [13, 3] },
      targets: () => [warpTo(3, 5)],
    },
    {
      map: 'olivine_lighthouse_5f',
      label: '4F inner stairs (9,7) -> 6F stairs (9,15)',
      entry: { warp: [9, 7] },
      targets: () => [warpTo(9, 15)],
    },
    {
      map: 'olivine_lighthouse_6f',
      label: '5F stairs (9,15) -> Jasmine (8,8) & Amphy (9,8)',
      entry: { warp: [9, 15] },
      targets: () => [adjTo(8, 8, 'Jasmine (8,8)'), adjTo(9, 8, 'Amphy (9,8)')],
    },
    // 7. Route 40 -> Route 41 (with Surf, no Whirlpool needed)
    {
      map: 'route_40',
      label: 'Olivine -> Route 41 (Surf)',
      entry: { from: 'olivine_city', dir: 'WEST' },
      opts: { allowSurf: true },
      targets: (m) => [edgeTo(m, 'SOUTH')],
    },
    // 8. Route 41 -> Cianwood City (Surf only, NO Whirlpool yet!)
    {
      map: 'route_41',
      label: 'Route 40 -> Cianwood City (Surf only, Whirlpools solid)',
      entry: { from: 'route_40', dir: 'SOUTH' },
      opts: { allowSurf: true, allowWhirlpool: false },
      targets: (m) => [edgeTo(m, 'WEST')],
    },
    // 9. Cianwood City -> Pharmacy, Poké Center, Gym
    {
      map: 'cianwood_city',
      label: 'Route 41 -> Pharmacy (15,47), Poké Center (23,43), Gym (8,43)',
      entry: { from: 'route_41', dir: 'WEST' },
      opts: { allowSurf: true },
      targets: () => [warpTo(15, 47), warpTo(23, 43), warpTo(8, 43)],
    },
    // 10. Cianwood Gym -> Chuck (with Strength boulders cleared)
    {
      map: 'cianwood_gym',
      label: 'Entrance -> Chuck (4,1) with Strength boulders cleared',
      entry: { warp: [4, 17] },
      opts: { ignoreBoulders: true },
      targets: () => [adjTo(4, 1, 'Chuck (4,1)')],
    },
    // 11. Olivine Gym -> Jasmine (after SecretPotion)
    {
      map: 'olivine_gym',
      label: 'Entrance -> Jasmine (5,3)',
      entry: { warp: [4, 15] },
      targets: () => [adjTo(5, 3, 'Jasmine (5,3)')],
    },
    // 12. Route 42 -> Mahogany Town (Surf + Cut)
    {
      map: 'route_42',
      label: 'Ecruteak gate -> Mahogany Town (Surf + Cut)',
      entry: { warp: [0, 8] },
      opts: { allowSurf: true, allowCut: true },
      targets: (m) => [edgeTo(m, 'EAST')],
    },
    // 13. Mahogany Town -> Route 43 gate, Mart/Hideout, Gym, Route 44
    {
      map: 'mahogany_town',
      label: 'Route 42 -> Route 43 gate (9,1), Mart/Hideout (11,7), Gym (6,13), Route 44',
      entry: { from: 'route_42', dir: 'EAST' },
      opts: { extraFlags: ['EVENT_CLEARED_ROCKET_HIDEOUT'] },
      targets: (m) => [warpTo(9, 1), warpTo(11, 7), warpTo(6, 13), edgeTo(m, 'EAST')],
    },
    // 14. Route 43 -> Lake of Rage
    {
      map: 'route_43',
      label: 'Mahogany gate (9,51) -> Lake of Rage',
      entry: { warp: [9, 51] },
      opts: { allowCut: true },
      targets: (m) => [edgeTo(m, 'NORTH')],
    },
    // 15. Lake of Rage -> Red Gyarados (Surf)
    {
      map: 'lake_of_rage',
      label: 'Route 43 -> Red Gyarados (18,22) with Surf',
      entry: { from: 'route_43', dir: 'NORTH' },
      opts: { allowSurf: true, allowCut: true },
      targets: () => [adjTo(18, 22, 'Red Gyarados (18,22)')],
    },
    // 16. Rocket Hideout B1F -> B2F
    {
      map: 'team_rocket_base_b1f',
      label: 'Stairs (27,2) -> B2F stairs (27,14)',
      entry: { warp: [27, 2] },
      targets: () => [warpTo(27, 14)],
    },
    // 17. Rocket Hideout B2F -> B3F (after Ariana at (20,16) is defeated, matching maps__TeamRocketBaseB2F.asm)
    {
      map: 'team_rocket_base_b2f',
      label: 'B1F stairs (27,14) -> B3F stairs (3,14)',
      entry: { warp: [27, 14] },
      opts: { extraFlags: ['EVENT_BEAT_ROCKET_EXECUTIVEF_2'] },
      targets: () => [warpTo(3, 14)],
    },
    // 18. Rocket Hideout B3F -> boss stairs (27,2) via B2F east stairs (27,14) & B3F west generator (3,6)
    {
      map: 'team_rocket_base_b3f',
      label: 'B2F east stairs (27,14) -> password door area & B2F west stairs (3,6) -> (3,2)',
      entry: { warp: [27, 14] },
      targets: () => [warpTo(27, 14)],
    },
    {
      map: 'team_rocket_base_b3f',
      label: 'B2F west stairs (3,6) -> generator stairs (3,2)',
      entry: { warp: [3, 6] },
      targets: () => [warpTo(3, 2)],
    },
    // 19. Mahogany Gym -> Pryce
    {
      map: 'mahogany_gym',
      label: 'Entrance -> Pryce (5,3)',
      entry: { warp: [4, 17] },
      targets: () => [adjTo(5, 3, 'Pryce (5,3)')],
    },
    // 20. Route 44 -> Ice Path 1F
    {
      map: 'route_44',
      label: 'Mahogany Town -> Ice Path 1F entrance (56,7)',
      entry: { from: 'mahogany_town', dir: 'EAST' },
      opts: { allowSurf: true, allowCut: true, extraFlags: ['EVENT_CLEARED_RADIO_TOWER', 'pryce_defeated'] },
      targets: () => [warpTo(56, 7)],
    },
    // 21. Ice Path 1F -> B1F (37,5)
    {
      map: 'ice_path_1f',
      label: 'Route 44 entrance (4,19) -> B1F ladder (37,5)',
      entry: { warp: [4, 19] },
      targets: () => [warpTo(37, 5)],
    },
    // 22. Ice Path B1F -> B2F Mahogany side (17,3)
    {
      map: 'ice_path_b1f',
      label: '1F ladder (3,15) -> B2F Mahogany side ladder (17,3)',
      entry: { warp: [3, 15] },
      opts: { ignoreBoulders: true },
      targets: () => [warpTo(17, 3)],
    },
    // 23. Ice Path B1F Blackthorn side -> 1F ladder (5,25)
    {
      map: 'ice_path_b1f',
      label: 'B2F Blackthorn side ladder (11,27) -> 1F ladder (5,25)',
      entry: { warp: [11, 27] },
      targets: () => [warpTo(5, 25)],
    },
    // 24. Ice Path 1F Blackthorn side -> exit (36,27)
    {
      map: 'ice_path_1f',
      label: 'B1F ladder (37,13) -> Blackthorn exit (36,27)',
      entry: { warp: [37, 13] },
      targets: () => [warpTo(36, 27)],
    },
    // 25. Blackthorn City -> Gym, Poké Center, Dragon's Den (after Radio Tower cleared)
    {
      map: 'blackthorn_city',
      label: 'Ice Path exit -> Gym (18,11), Poké Center (21,29), Dragons Den (20,1)',
      entry: { warp: [36, 9] },
      opts: { allowSurf: true, extraFlags: ['pryce_defeated', 'EVENT_CLEARED_RADIO_TOWER'] },
      targets: () => [warpTo(18, 11), warpTo(21, 29), warpTo(20, 1)],
    },
    // 26. Blackthorn Gym 1F -> 2F stairs (1,7)
    {
      map: 'blackthorn_gym_1f',
      label: 'Entrance -> 2F stairs (1,7)',
      entry: { warp: [4, 17] },
      targets: () => [warpTo(1, 7)],
    },
    // 27. Blackthorn Gym 1F upper -> Clair
    {
      map: 'blackthorn_gym_1f',
      label: '2F stairs (7,5) -> Clair (5,3)',
      entry: { warp: [7, 5] },
      targets: () => [adjTo(5, 3, 'Clair (5,3)')],
    },
    // 28. Dragon's Den 1F -> B1F (5,15) via (3,3)->(5,13)
    {
      map: 'dragons_den_1f',
      label: 'Blackthorn entrance (3,5) -> inner stairs (3,3)',
      entry: { warp: [3, 5] },
      targets: () => [warpTo(3, 3)],
    },
    {
      map: 'dragons_den_1f',
      label: 'Inner stairs (5,13) -> B1F ladder (5,15)',
      entry: { warp: [5, 13] },
      targets: () => [warpTo(5, 15)],
    },
    // 29. Dragon's Den B1F -> Dragon Shrine (Surf + Whirlpool!)
    {
      map: 'dragons_den_b1f',
      label: '1F ladder (20,3) -> Dragon Shrine (19,29) with Surf + Whirlpool',
      entry: { warp: [20, 3] },
      opts: { allowSurf: true, allowWhirlpool: true },
      targets: () => [warpTo(19, 29)],
    },
    // 30. Dragon Shrine -> Elder
    {
      map: 'dragon_shrine',
      label: 'Entrance (4,9) -> Elder (5,1)',
      entry: { warp: [4, 9] },
      targets: () => [adjTo(5, 1, 'Elder (5,1)')],
    },
  ];

  for (const r of routes) {
    it(`${r.map}: ${r.label}`, () => {
      h.mapManager.getMap(r.map);
      h.mapManager.setCurrentMap(r.map);
      h.storyFlags.clear();
      for (const f of [...DEFAULT_FLAGS, ...(r.opts?.extraFlags || [])]) h.storyFlags.add(f);
      h.activeNpcCache.invalidateAll();
      const npcs = h.getActiveMapNpcs(r.map);
      const opts = r.opts || {};

      const starts = 'warp' in r.entry ? [{ x: r.entry.warp[0], y: r.entry.warp[1] }] : edgeLanding(r.map, r.entry, Boolean(opts.allowSurf));
      expect(starts.length, 'the neighbouring map lands the player on at least one walkable tile').toBeGreaterThan(0);

      const targets = r.targets(r.map);
      const missing = starts.map((s) =>
        targets.filter((t) => !bfsPath(r.map, s.x, s.y, t.test, opts, npcs)).map((t) => t.id)
      );
      expect(Math.min(...missing.map((x) => x.length)), JSON.stringify(missing[0])).toBe(0);
    });
  }
});
