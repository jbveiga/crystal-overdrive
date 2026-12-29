import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { MapData } from '../../src/types/game';
import { getNpcsForMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { isWhirlpoolTileName } from '../../src/world/whirlpools';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics } from '../../src/world/GridPhysics';

interface StageDef {
  name: string;
  flags: Set<string>;
  canSurf: boolean;
  canWhirlpool: boolean;
  canClearFieldObstacles: boolean;
}

const s0: string[] = [];
const s1 = [
  ...s0,
  'EVENT_GAVE_MYSTERY_EGG_TO_ELM',
  'HAS_MYSTERY_EGG',
  'HAS_POKEDEX',
  'EVENT_RIVAL_CHERRYGROVE_DEFEATED',
  'EVENT_RIVAL_NAMED',
  'has_map_card',
  'HAS_MAP_CARD',
  'EVENT_GUIDE_GENT_IN_HIS_HOUSE',
  'falkner_defeated',
  'CAN_USE_FLASH',
  'route32_attendant_cleared',
];
const s2 = [
  ...s1,
  'EVENT_KURT_LEFT_FOR_WELL',
  'slowpoke_well_cleared',
  'EVENT_CLEARED_SLOWPOKE_WELL',
  'bugsy_defeated',
  'CAN_USE_CUT',
  'azalea_rival_defeated',
  'EVENT_HERDED_FARFETCHD',
  'forest_farfetchd_herded',
  'has_hm01_cut',
  'EVENT_GOT_HM01_CUT',
];
const s3 = [...s2, 'whitney_defeated', 'sudowoodo_cleared', 'EVENT_FOUGHT_SUDOWOODO'];
const s4 = [
  ...s3,
  'EVENT_MET_BILL_IN_ECRUTEAK',
  'EVENT_BEAT_BURNED_TOWER_SILVER',
  'beasts_awakened',
  'EVENT_RELEASED_THE_BEASTS',
  'EVENT_SAW_SUICUNE_ON_ROUTE_36',
  'morty_defeated',
  'fog_badge',
  'CAN_USE_SURF',
];
const s5 = [...s4, 'chuck_defeated', 'CAN_USE_STRENGTH', 'CAN_USE_FLY'];
const s6 = [...s5, 'amphy_cured', 'jasmine_defeated'];
const s7Takeover = [
  ...s6,
  'red_gyarados_subdued',
  'lance_lake_talked',
  'rocket_base_generator_cleared',
  'EVENT_CLEARED_ROCKET_HIDEOUT',
  'EVENT_BEAT_ROCKET_EXECUTIVEF_2',
  'EVENT_BEAT_ROCKET_EXECUTIVEM_4',
  'pryce_defeated',
  'CAN_USE_WHIRLPOOL',
];
const s8 = [
  ...s7Takeover,
  'radio_tower_liberated',
  'EVENT_CLEARED_RADIO_TOWER',
  'fake_director_defeated',
  'card_key_obtained',
  'EVENT_USED_CARD_KEY',
  'ariana_defeated',
  'radio_tower_proton_defeated',
  'has_clear_bell',
  'EVENT_GOT_CLEAR_BELL',
  'EVENT_RANG_CLEAR_BELL_1',
  'clair_defeated',
  'dragon_elder_quiz_passed',
  'has_rising_badge',
  'CAN_USE_WATERFALL',
];
const s9 = [
  ...s8,
  'victory_road_rival_defeated',
  'will_defeated',
  'koga_defeated',
  'bruno_defeated',
  'karen_defeated',
  'champion_defeated',
  'granddaughter_found',
  'fast_ship_arrived_vermilion',
  'snorlax_cleared',
  'EVENT_RESTORED_POWER_TO_KANTO',
  'power_plant_restored',
  'EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM',
  'EVENT_DEFEATED_ROUTE24_GRUNT',
  'EVENT_MET_MISTY_AT_CERULEAN_CAPE',
  'blue_met_cinnabar',
  'mt_silver_cleared',
  'EVENT_RETURNED_LOST_ITEM_TO_COPYCAT',
  'got_magnet_train_pass',
  'vermilion_cut_tree_cleared',
  'celadon_cut_tree_cleared',
];
const s10 = [
  ...s9,
  'red_defeated',
  'suicune_caught_or_defeated',
  'ho_oh_defeated',
  'lugia_defeated',
  'blue_defeated',
];

const STAGES: StageDef[] = [
  { name: '0_start', flags: new Set(s0), canSurf: false, canWhirlpool: false, canClearFieldObstacles: false },
  { name: '1_zephyr', flags: new Set(s1), canSurf: false, canWhirlpool: false, canClearFieldObstacles: false },
  { name: '2_hive', flags: new Set(s2), canSurf: false, canWhirlpool: false, canClearFieldObstacles: false },
  { name: '3_plain', flags: new Set(s3), canSurf: false, canWhirlpool: false, canClearFieldObstacles: true },
  { name: '4_fog', flags: new Set(s4), canSurf: true, canWhirlpool: false, canClearFieldObstacles: true },
  { name: '5_storm', flags: new Set(s5), canSurf: true, canWhirlpool: false, canClearFieldObstacles: true },
  { name: '6_mineral', flags: new Set(s6), canSurf: true, canWhirlpool: false, canClearFieldObstacles: true },
  { name: '7_glacier_takeover', flags: new Set(s7Takeover), canSurf: true, canWhirlpool: true, canClearFieldObstacles: true },
  { name: '8_rising', flags: new Set(s8), canSurf: true, canWhirlpool: true, canClearFieldObstacles: true },
  { name: '9_champion_kanto', flags: new Set(s9), canSurf: true, canWhirlpool: true, canClearFieldObstacles: true },
  { name: '10_postgame', flags: new Set(s10), canSurf: true, canWhirlpool: true, canClearFieldObstacles: true },
];

const DIRS = [
  { dx: 0, dy: -1, dir: 'UP' },
  { dx: 0, dy: 1, dir: 'DOWN' },
  { dx: -1, dy: 0, dir: 'LEFT' },
  { dx: 1, dy: 0, dir: 'RIGHT' },
] as const;

const CLEARABLE_OBSTACLE_ACTIONS = new Set([
  'SMASHABLE_ROCK',
  'STRENGTH_BOULDER',
  'BLACKTHORN_BOULDER',
]);

// Canonical story gates that block a door/corridor until their original event flag is set
// (verified to CLEAR at `clearedByStage` below).
const EXPECTED_STORY_GATED_MAPS: Record<string, string> = {
  azalea_town: '2_hive',
  blackthorn_city: '8_rising',
  ecruteak_tin_tower_entrance: '8_rising',
  mahogany_town: '7_glacier_takeover',
  radio_tower_1f: '8_rising',
  route_36: '3_plain',
  route_5: '9_champion_kanto',
  route_6: '9_champion_kanto',
  vermilion_city: '9_champion_kanto',
  victory_road_gate: '9_champion_kanto',
  // Route 32 south-gate attendants (violet_r32_attendant_w/e) fill the only 2-tile corridor until 'route32_attendant_cleared'.
  // They are not in the original object list (maps__VioletCity.asm); kept as a deliberate gate and reported to the orchestrator.
  violet_city: '1_zephyr',
  wise_trios_room: '8_rising',
};

// Documented exceptions that remain blocked even at 10_postgame:
// - olivine_port: `olivine_port_sailor_0` at (7,23) temporarily disappears on boarding in
//   maps__OlivinePort.asm (OlivinePortSailorAtGangwayScript).
// - vermilion_port: `vermilion_port_sailor_0` at (7,17) temporarily disappears on boarding in
//   maps__VermilionPort.asm (VermilionPortSailorAtGangwayScript).
// - dark_cave_violet_entrance / ice_path_b1f / mount_mortar_b1f / whirl_island_b1f: breakable rocks / Strength boulders.
const DOCUMENTED_PERMANENT_OR_INTERACTIVE_MAPS = new Set([
  'olivine_port',
  'vermilion_port',
  'dark_cave_violet_entrance',
  'ice_path_b1f',
  'mount_mortar_b1f',
  'blackthorn_gym_2f',
  'whirl_island_b1f',
]);

// Documented maps where some warps remain unreachable from static warp-table entries even with sideWalls + Surf + Whirlpool
// (both are also unreachable without sideWalls; neither is blocked solely by sideWalls):
// - goldenrod_dept_store_b1f: in scripts/pokecrystal_raw/maps__GoldenrodDeptStoreB1F.asm,
//   GoldenRodDeptStoreB1FClearBoxesCallback clears block (16,4) only after EVENT_RECEIVED_CARD_KEY,
//   separating stair entry (17,2) from the elevator (9,4),(10,4); elevator entry is scripted via
//   DeptStoreElevatorUI / prepareDeptStoreElevatorWarp (src/world/goldenrodDeptStoreB1F.ts).
// - goldenrod_underground_switch_room_entrances: the map packs 3 disconnected sub-rooms separated
//   by solid walls on rows 14-21. In original maps__GoldenrodCity.asm & maps__GoldenrodUnderground.asm,
//   Goldenrod City warps (9,5)/(11,29) and Underground warps (3,2)/(3,34) enter the bottom two
//   vestibule rooms (5,25),(4,29),(5,29),(21,25),(20,29),(21,29); our map JSONs connect Goldenrod City
//   directly to goldenrod_underground, bypassing those two vestibule sub-rooms (tracked in OPEN_ITEMS.md).
const DOCUMENTED_STATIC_UNREACHABLE_WARPS = new Set([
  'goldenrod_dept_store_b1f',
  'goldenrod_underground_switch_room_entrances',
]);

function isStepWalled(m: MapData, x: number, y: number, dx: number, dy: number): boolean {
  if (!m.sideWalls) return false;
  const leaving = dy < 0 ? 1 : dy > 0 ? 2 : dx < 0 ? 4 : 8;
  const entering = dy < 0 ? 2 : dy > 0 ? 1 : dx < 0 ? 8 : 4;
  return (
    ((m.sideWalls[y * m.width + x] ?? 0) & leaving) !== 0 ||
    ((m.sideWalls[(y + dy) * m.width + (x + dx)] ?? 0) & entering) !== 0
  );
}

function canJumpLedge(dir: string, t: number): boolean {
  if (dir === 'DOWN') return t === 4 || t === 8 || t === 9;
  if (dir === 'UP') return t === 5;
  if (dir === 'LEFT') return t === 6 || t === 8;
  return t === 7 || t === 9;
}

function isWalkable(m: MapData, x: number, y: number, canSurf: boolean, canWhirlpool = false): boolean {
  if (x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
  const i = y * m.width + x;
  const t = m.collisionGrid[i];
  if (t === 0 || t === 2) return true;
  if (canSurf && t === 3) return true;
  if (canSurf && canWhirlpool && t === 1 && isWhirlpoolTileName(m.tileMap?.[i])) return true;
  return false;
}

function bfs(
  m: MapData,
  startX: number,
  startY: number,
  canSurf: boolean,
  blocked: Set<string> | null,
  canWhirlpool = false
): Uint8Array {
  const visited = new Uint8Array(m.width * m.height);
  if (startX < 0 || startY < 0 || startX >= m.width || startY >= m.height) return visited;
  if (blocked && blocked.has(`${startX},${startY}`)) return visited;
  visited[startY * m.width + startX] = 1;
  const qx = [startX];
  const qy = [startY];
  let head = 0;
  while (head < qx.length) {
    const cx = qx[head];
    const cy = qy[head];
    head++;
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
      if (isWalkable(m, nx, ny, canSurf, canWhirlpool) && !isStepWalled(m, cx, cy, d.dx, d.dy)) {
        if (!blocked || !blocked.has(`${nx},${ny}`)) {
          const ni = ny * m.width + nx;
          if (!visited[ni]) {
            visited[ni] = 1;
            qx.push(nx);
            qy.push(ny);
          }
        }
      } else {
        const nt = m.collisionGrid[ny * m.width + nx];
        if (canJumpLedge(d.dir, nt)) {
          const t2x = cx + d.dx * 2;
          const t2y = cy + d.dy * 2;
          if (isWalkable(m, t2x, t2y, canSurf, canWhirlpool) && (!blocked || !blocked.has(`${t2x},${t2y}`))) {
            const ni = t2y * m.width + t2x;
            if (!visited[ni]) {
              visited[ni] = 1;
              qx.push(t2x);
              qy.push(t2y);
            }
          } else {
            const t3x = cx + d.dx * 3;
            const t3y = cy + d.dy * 3;
            if (
              t2x >= 0 &&
              t2y >= 0 &&
              t2x < m.width &&
              t2y < m.height &&
              m.collisionGrid[t2y * m.width + t2x] === 1 &&
              isWalkable(m, t3x, t3y, canSurf, canWhirlpool) &&
              (!blocked || !blocked.has(`${t3x},${t3y}`))
            ) {
              const ni = t3y * m.width + t3x;
              if (!visited[ni]) {
                visited[ni] = 1;
                qx.push(t3x);
                qy.push(t3y);
              }
            }
          }
        }
      }
    }
  }
  return visited;
}

describe('Badge-stage dataset-wide warp reachability with solid active NPCs', () => {
  const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
  const mapFiles = fs.readdirSync(mapsDir).filter((f) => f.endsWith('.json')).sort();
  const maps = new Map<string, MapData>();
  for (const f of mapFiles) {
    const m: MapData = JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8'));
    maps.set(m.id, m);
  }

  const entriesByMap = new Map<string, Array<{ x: number; y: number }>>();
  for (const m of maps.values()) {
    for (const w of m.warps) {
      let list = entriesByMap.get(w.targetMapId);
      if (!list) {
        list = [];
        entriesByMap.set(w.targetMapId, list);
      }
      if (!list.some((e) => e.x === w.targetX && e.y === w.targetY)) {
        list.push({ x: w.targetX, y: w.targetY });
      }
    }
  }
  // Entry points that are not warp targets: the new-game spawn and every walkable tile on a connected edge.
  const addEntry = (mapId: string, x: number, y: number) => {
    let list = entriesByMap.get(mapId);
    if (!list) {
      list = [];
      entriesByMap.set(mapId, list);
    }
    if (!list.some((e) => e.x === x && e.y === y)) list.push({ x, y });
  };
  addEntry('players_house_2f', 7, 1); // SaveManager new-game spawn
  for (const m of maps.values()) {
    for (const side of Object.keys(m.connections ?? {}) as Array<'NORTH' | 'SOUTH' | 'EAST' | 'WEST'>) {
      const horizontal = side === 'NORTH' || side === 'SOUTH';
      const n = horizontal ? m.width : m.height;
      for (let a = 0; a < n; a++) {
        const x = horizontal ? a : side === 'WEST' ? 0 : m.width - 1;
        const y = horizontal ? (side === 'NORTH' ? 0 : m.height - 1) : a;
        if (isWalkable(m, x, y, true, false)) addEntry(m.id, x, y);
      }
    }
  }

  it('keeps Fast Ship B1F corridor mutually exclusive (only one sailor visible at any flag state)', () => {
    const cases = [
      { label: 'default (no flags)', flags: new Set<string>() },
      { label: 'EVENT_FAST_SHIP_B1F_SAILOR_LEFT', flags: new Set(['EVENT_FAST_SHIP_B1F_SAILOR_LEFT']) },
      { label: 'EVENT_FAST_SHIP_B1F_SAILOR_RIGHT', flags: new Set(['EVENT_FAST_SHIP_B1F_SAILOR_RIGHT']) },
    ];
    const b1f = maps.get('fast_ship_b1f')!;
    for (const c of cases) {
      const s0Visible = isNpcActiveForStoryFlags('fast_ship_b1f_sailor_0', c.flags);
      const s1Visible = isNpcActiveForStoryFlags('fast_ship_b1f_sailor_1', c.flags);
      expect(s0Visible && s1Visible, `${c.label}: both sailors visible simultaneously`).toBe(false);

      const blocked = new Set(getNpcsForMap('fast_ship_b1f', c.flags).map((n) => `${n.x},${n.y}`));
      const reach = bfs(b1f, 5, 11, false, blocked);
      expect(reach[13 * b1f.width + 31], `${c.label}: (5,11) -> (31,13) blocked`).toBe(1);
    }
  });

  it('reports zero unexpected NPC-blocked warps across all maps at every badge stage', () => {
    const stageIndex = new Map(STAGES.map((s, i) => [s.name, i]));
    const unexpected: string[] = [];

    for (let si = 0; si < STAGES.length; si++) {
      const stage = STAGES[si];
      for (const m of maps.values()) {
        const entries = entriesByMap.get(m.id);
        if (!entries) continue;

        const activeNpcs = getNpcsForMap(m.id, stage.flags);
        const blocked = new Set<string>();
        for (const n of activeNpcs) {
          if (stage.canClearFieldObstacles && n.action && CLEARABLE_OBSTACLE_ACTIONS.has(n.action)) {
            continue;
          }
          blocked.add(`${n.x},${n.y}`);
        }

        for (const entry of entries) {
          // The player cannot arrive on a tile a solid NPC stands on (the neighbouring edge tile is used instead).
          if (blocked.has(`${entry.x},${entry.y}`)) continue;
          const baseReach = bfs(m, entry.x, entry.y, stage.canSurf, null, stage.canWhirlpool);
          const npcReach = bfs(m, entry.x, entry.y, stage.canSurf, blocked, stage.canWhirlpool);
          for (const w of m.warps) {
            const wi = w.y * m.width + w.x;
            if (baseReach[wi] === 1 && npcReach[wi] === 0) {
              if (DOCUMENTED_PERMANENT_OR_INTERACTIVE_MAPS.has(m.id)) continue;
              const expectedClearedAt = EXPECTED_STORY_GATED_MAPS[m.id];
              if (expectedClearedAt && si < stageIndex.get(expectedClearedAt)!) continue;
              unexpected.push(
                `[${stage.name}] ${m.id} (${entry.x},${entry.y}) -> (${w.x},${w.y})->${w.targetMapId}`
              );
            }
          }
        }
      }
    }

    expect(unexpected).toEqual([]);
  });

  it('verifies every documented story-gated map actually opens by its expected badge stage', () => {
    const byName = new Map(STAGES.map((s) => [s.name, s]));
    for (const [mapId, clearStageName] of Object.entries(EXPECTED_STORY_GATED_MAPS)) {
      const stage = byName.get(clearStageName)!;
      const m = maps.get(mapId)!;
      const entries = entriesByMap.get(mapId)!;
      const activeNpcs = getNpcsForMap(mapId, stage.flags);
      const blocked = new Set(activeNpcs.map((n) => `${n.x},${n.y}`));

      for (const entry of entries) {
        if (blocked.has(`${entry.x},${entry.y}`)) continue;
        const baseReach = bfs(m, entry.x, entry.y, stage.canSurf, null, stage.canWhirlpool);
        const npcReach = bfs(m, entry.x, entry.y, stage.canSurf, blocked, stage.canWhirlpool);
        for (const w of m.warps) {
          const wi = w.y * m.width + w.x;
          expect(
            baseReach[wi] === 1 && npcReach[wi] === 0,
            `${mapId} still blocked at ${clearStageName}: (${entry.x},${entry.y}) -> (${w.x},${w.y})->${w.targetMapId}`
          ).toBe(false);
        }
      }
    }
  });

  it('keeps Dragon\'s Den B1F Dragon Shrine reachable with sideWalls once HM06 Whirlpool clears (10,20)', () => {
    const den = maps.get('dragons_den_b1f')!;
    const shrineIdx = 29 * den.width + 19;
    expect(isWhirlpoolTileName(den.tileMap?.[20 * den.width + 10])).toBe(true);

    // Before HM06 Whirlpool (6_mineral): whirlpool (10,20) + authentic UP_WALL sideWalls block the shrine.
    const before = bfs(den, 20, 3, true, null, false);
    expect(before[shrineIdx]).toBe(0);

    // After HM06 Whirlpool (7_glacier_takeover): clearing (10,20) makes the shrine reachable via real MapManager + GridPhysics.
    const cloned: MapData = { ...den, collisionGrid: [...den.collisionGrid] };
    cloned.collisionGrid[20 * cloned.width + 10] = 3;
    const manager = new MapManager();
    manager.registerMap(cloned);
    manager.setCurrentMap(cloned.id);
    manager.setSurfEnabled(true);

    const visited = new Uint8Array(cloned.width * cloned.height);
    const q: Array<[number, number]> = [[20, 3]];
    visited[3 * cloned.width + 20] = 1;
    while (q.length > 0) {
      const [cx, cy] = q.shift()!;
      for (const d of DIRS) {
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        if (nx < 0 || ny < 0 || nx >= cloned.width || ny >= cloned.height) continue;
        if (GridPhysics.isStepWalled(cx, cy, d.dx, d.dy, manager.getTileType)) continue;
        if (!manager.isWalkable(nx, ny)) continue;
        const ni = ny * cloned.width + nx;
        if (!visited[ni]) {
          visited[ni] = 1;
          q.push([nx, ny]);
        }
      }
    }
    expect(visited[shrineIdx]).toBe(1);
  });

  it('keeps every non-documented warp reachable from an entry point with sideWalls, Surf, and Whirlpool', () => {
    const unexpected: string[] = [];
    for (const m of maps.values()) {
      const entries = entriesByMap.get(m.id);
      if (!entries) continue;
      if (DOCUMENTED_STATIC_UNREACHABLE_WARPS.has(m.id)) continue;

      const reach = new Uint8Array(m.width * m.height);
      for (const entry of entries) {
        const r = bfs(m, entry.x, entry.y, true, null, true);
        for (let i = 0; i < r.length; i++) reach[i] |= r[i];
      }
      for (const w of m.warps) {
        if (reach[w.y * m.width + w.x] === 0) {
          unexpected.push(`${m.id} (${w.x},${w.y})->${w.targetMapId}`);
        }
      }
    }
    expect(unexpected).toEqual([]);
  });

  it('walks via real GridPhysics input into all 4 Route 41 Whirl Island cave warps once whirlpools are cleared', () => {
    const r41 = maps.get('route_41')!;
    const expectedCaves = [
      { x: 12, y: 17, targetMapId: 'whirl_island_nw' },
      { x: 36, y: 19, targetMapId: 'whirl_island_ne' },
      { x: 12, y: 37, targetMapId: 'whirl_island_sw' },
      { x: 36, y: 45, targetMapId: 'whirl_island_se' },
    ];
    const whirlpools = [
      [22, 12],
      [42, 24],
      [6, 30],
      [28, 48],
    ] as const;

    // Without clearing whirlpools, none of the 4 cave warps are reachable from the north Route 40 sea edge.
    const before = bfs(r41, 32, 0, true, null, false);
    for (const cave of expectedCaves) {
      expect(before[cave.y * r41.width + cave.x]).toBe(0);
    }

    // With whirlpools cleared (HM06 Whirlpool + HM03 Surf), real MapManager + GridPhysics reaches every cave warp.
    const cloned: MapData = { ...r41, collisionGrid: [...r41.collisionGrid] };
    for (const [wx, wy] of whirlpools) {
      cloned.collisionGrid[wy * cloned.width + wx] = 3;
    }
    const manager = new MapManager();
    manager.registerMap(cloned);
    manager.setCurrentMap(cloned.id);
    manager.setSurfEnabled(true);

    // Find shortest walkable path from north sea entry (32,0) to each cave warp and walk it with GridPhysics.updateEntity.
    const findPath = (sx: number, sy: number, tx: number, ty: number) => {
      const prev = new Map<string, { x: number; y: number; dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' } | null>([
        [`${sx},${sy}`, null],
      ]);
      const q: Array<[number, number]> = [[sx, sy]];
      while (q.length > 0) {
        const [cx, cy] = q.shift()!;
        if (cx === tx && cy === ty) {
          const dirs: Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> = [];
          let curKey = `${tx},${ty}`;
          while (true) {
            const p = prev.get(curKey);
            if (!p) break;
            dirs.push(p.dir);
            curKey = `${p.x},${p.y}`;
          }
          return dirs.reverse();
        }
        for (const d of DIRS) {
          const nx = cx + d.dx;
          const ny = cy + d.dy;
          const nk = `${nx},${ny}`;
          if (prev.has(nk)) continue;
          if (nx < 0 || ny < 0 || nx >= cloned.width || ny >= cloned.height) continue;
          if (GridPhysics.isStepWalled(cx, cy, d.dx, d.dy, manager.getTileType)) continue;
          if (!manager.isWalkable(nx, ny)) continue;
          prev.set(nk, { x: cx, y: cy, dir: d.dir });
          q.push([nx, ny]);
        }
      }
      return null;
    };

    for (const cave of expectedCaves) {
      const pathDirs = findPath(32, 0, cave.x, cave.y);
      expect(pathDirs, `No path from Route 41 (32,0) to ${cave.targetMapId}`).not.toBeNull();
      const player = {
        id: 'player',
        isPlayer: true,
        x: 32,
        y: 0,
        targetX: 32,
        targetY: 0,
        visualX: 32,
        visualY: 0,
        direction: 'DOWN' as const,
        isMoving: false,
        progress: 0,
      };
      for (const dir of pathDirs!) {
        const d = DIRS.find((item) => item.dir === dir)!;
        const tx = player.x + d.dx;
        const ty = player.y + d.dy;
        for (let tick = 0; tick < 60 && (player.x !== tx || player.y !== ty || player.isMoving); tick++) {
          GridPhysics.updateEntity(player as any, 0.02, player.isMoving ? null : dir, manager.isWalkable, manager.getTileType);
        }
      }
      expect(player.x).toBe(cave.x);
      expect(player.y).toBe(cave.y);
      expect(manager.checkWarp({ x: player.x, y: player.y })?.targetMapId).toBe(cave.targetMapId);
    }
  });

  it('walks via real GridPhysics input from Saffron City south gate to the authentic north gate warp (18,3) and has no bogus (16..17,0) warps', () => {
    const saffron = maps.get('saffron_city')!;
    expect(saffron.warps.filter((w) => w.y === 0 && (w.x === 16 || w.x === 17))).toEqual([]);

    const manager = new MapManager();
    manager.registerMap(saffron);
    manager.setCurrentMap(saffron.id);

    const prev = new Map<string, { x: number; y: number; dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' } | null>([
      ['16,33', null],
    ]);
    const q: Array<[number, number]> = [[16, 33]];
    let found = false;
    while (q.length > 0) {
      const [cx, cy] = q.shift()!;
      if (cx === 18 && cy === 3) {
        found = true;
        break;
      }
      for (const d of DIRS) {
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        const nk = `${nx},${ny}`;
        if (prev.has(nk)) continue;
        if (nx < 0 || ny < 0 || nx >= saffron.width || ny >= saffron.height) continue;
        if (GridPhysics.isStepWalled(cx, cy, d.dx, d.dy, manager.getTileType)) continue;
        if (!manager.isWalkable(nx, ny)) continue;
        prev.set(nk, { x: cx, y: cy, dir: d.dir });
        q.push([nx, ny]);
      }
    }
    expect(found).toBe(true);
    const dirs: Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> = [];
    let cur = '18,3';
    while (true) {
      const p = prev.get(cur);
      if (!p) break;
      dirs.push(p.dir);
      cur = `${p.x},${p.y}`;
    }
    dirs.reverse();

    const player = {
      id: 'player',
      isPlayer: true,
      x: 16,
      y: 33,
      targetX: 16,
      targetY: 33,
      visualX: 16,
      visualY: 33,
      direction: 'UP' as const,
      isMoving: false,
      progress: 0,
    };
    for (const dir of dirs) {
      const d = DIRS.find((item) => item.dir === dir)!;
      const tx = player.x + d.dx;
      const ty = player.y + d.dy;
      for (let tick = 0; tick < 60 && (player.x !== tx || player.y !== ty || player.isMoving); tick++) {
        GridPhysics.updateEntity(player as any, 0.02, player.isMoving ? null : dir, manager.isWalkable, manager.getTileType);
      }
    }
    expect(player.x).toBe(18);
    expect(player.y).toBe(3);
    expect(manager.checkWarp({ x: player.x, y: player.y })?.targetMapId).toBe('route_5_saffron_gate');
  });
});
