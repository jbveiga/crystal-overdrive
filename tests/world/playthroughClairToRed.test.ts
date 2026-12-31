/**
 * End-to-end headless playthrough test: Badge 8 (Clair / Rising Badge) through
 * Elite Four, Champion Lance, Hall of Fame, all 8 Kanto badges, Prof. Oak
 * 16-badge clearance, and Red on Mt. Silver Summit.
 *
 * Starts from a save right after obtaining the 8th Johto badge (Rising Badge)
 * in Blackthorn City, and drives the player through the real game systems
 * (OverworldTickerCoordinator, GridPhysics, NpcInteractionRouter,
 * FieldObstacleDispatcher, and warp/transition controllers) with no internal
 * shortcuts to set story flags inside the segment.
 * Battles are forced to a win.
 */
import { describe, it, expect, vi } from 'vitest';
import type { Direction, MapData, PokemonInstance } from '../../src/types/game';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import {
  getPuzzleState,
  resetPuzzleState,
  TRASH_CAN_COORDINATES,
} from '../../src/world/interactions/VermilionGymInteractions';
import { createHarness } from './playthroughHarness';
import { DIRS, DELTA } from './playthroughNavigator';

vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playWarpSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});

/** Set up a valid post-Clair (8 Johto badges) save state in Blackthorn City. */
function seedPostClairSave(h: ReturnType<typeof createHarness>) {
  h.inventory.badges = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];
  h.inventory.tms = ['HM01', 'HM02', 'HM03', 'HM04', 'HM05', 'HM06', 'HM07', 'TM24'];
  h.inventory.keyItems = ['SQUIRTBOTTLE'];
  h.inventory.money = 50000;

  // Story flags normally earned before leaving Blackthorn with the 8th badge
  const preSegmentFlags = [
    'starter_totodile',
    'falkner_defeated',
    'bugsy_defeated',
    'whitney_defeated',
    'morty_defeated',
    'chuck_defeated',
    'jasmine_defeated',
    'pryce_defeated',
    'clair_defeated',
    'has_rising_badge',
    'beasts_awakened',
    'slowpoke_well_cleared',
    'sudowoodo_cleared',
    'amphy_cured',
    'red_gyarados_subdued',
    'rocket_base_generator_cleared',
    'EVENT_CLEARED_ROCKET_HIDEOUT',
    'radio_tower_liberated',
    'EVENT_CLEARED_RADIO_TOWER',
    'dragon_elder_quiz_passed',
    'EVENT_GOT_HM01_CUT',
    'EVENT_GOT_HM02_FLY',
    'EVENT_GOT_HM03_SURF',
    'EVENT_GOT_HM04_STRENGTH',
    'EVENT_GOT_HM05_FLASH',
    'EVENT_GOT_HM06_WHIRLPOOL',
    'EVENT_GOT_HM07_WATERFALL',
  ];
  for (const f of preSegmentFlags) h.storyFlags.add(f);

  const feraligatr: PokemonInstance = {
    uid: 'p1',
    speciesId: 'feraligatr',
    name: 'Feraligatr',
    nickname: 'FERALIGATR',
    level: 65,
    exp: 0,
    types: ['Water'],
    currentHp: 210,
    stats: { hp: 210, atk: 165, def: 155, spa: 130, spd: 130, spe: 130 },
    ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    status: 'NONE',
    moves: [
      { moveId: 'surf', name: 'Surf', type: 'Water', category: 'Special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { moveId: 'waterfall', name: 'Waterfall', type: 'Water', category: 'Physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { moveId: 'strength', name: 'Strength', type: 'Normal', category: 'Physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { moveId: 'cut', name: 'Cut', type: 'Normal', category: 'Physical', power: 50, accuracy: 95, pp: 30, maxPp: 30 },
    ],
  } as any;
  h.playerParty.push(feraligatr);

  h.mapManager.getMap('blackthorn_city');
  h.mapManager.setCurrentMap('blackthorn_city');
  h.player.x = 18;
  h.player.y = 13;
  h.player.gridX = 18;
  h.player.gridY = 13;
  h.player.targetX = 18;
  h.player.targetY = 13;
  h.player.renderX = 18;
  h.player.renderY = 13;
  h.player.direction = 'DOWN';
  h.activeNpcCache.invalidateAll();
}

/** Place the player on a map entrance tile and run resetMapNpcsToOrigin like a real map transition. */
function placePlayer(h: ReturnType<typeof createHarness>, mapId: string, x: number, y: number) {
  h.mapManager.getMap(mapId);
  h.mapManager.setCurrentMap(mapId);
  h.player.x = x;
  h.player.y = y;
  h.player.gridX = x;
  h.player.gridY = y;
  h.player.targetX = x;
  h.player.targetY = y;
  h.player.renderX = x;
  h.player.renderY = y;
  h.player.direction = 'DOWN';
  h.activeNpcCache.invalidateAll();
}

/** BFS across land OR water (when allowWater is true). */
function findSurfAwarePath(
  h: ReturnType<typeof createHarness>,
  m: MapData,
  sx: number,
  sy: number,
  isGoal: (x: number, y: number) => boolean,
  allowWater: boolean,
  allowWarpAtGoal = false
): Direction[] | null {
  const visited = new Set<string>([`${sx},${sy}`]);
  const queue: Array<{ x: number; y: number; path: Direction[] }> = [{ x: sx, y: sy, path: [] }];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (isGoal(cur.x, cur.y)) return cur.path;
    for (const dir of DIRS) {
      const [dx, dy] = DELTA[dir];
      const tx = cur.x + dx;
      const ty = cur.y + dy;
      if (tx < 0 || ty < 0 || tx >= m.width || ty >= m.height) continue;
      if (GridPhysics.isStepWalled(cur.x, cur.y, dx, dy, h.mapManager.getTileType)) continue;
      const tile = h.mapManager.getTileType(tx, ty);
      let nx = tx;
      let ny = ty;
      if (tile === 0 || tile === 2 || (allowWater && tile === 3)) {
        const npcs = h.getActiveMapNpcs(m.id);
        if (npcs.some((n) => n.x === tx && n.y === ty && !n.isHidden)) continue;
      } else if (GridPhysics.canJumpLedge(dir, tile)) {
        const probe: GridEntity = { ...h.player, x: cur.x, y: cur.y };
        const hop = GridPhysics.resolveLedgeHopDistance(
          probe, dir, dx, dy,
          (lx, ly) => h.mapManager.isWalkable(lx, ly),
          h.mapManager.getTileType
        );
        if (hop <= 0) continue;
        nx = cur.x + dx * hop;
        ny = cur.y + dy * hop;
        const npcs = h.getActiveMapNpcs(m.id);
        if (npcs.some((n) => n.x === nx && n.y === ny && !n.isHidden)) continue;
      } else {
        continue;
      }
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      if (!allowWarpAtGoal || !isGoal(nx, ny)) {
        const w = m.warps?.find((ww) => ww.x === nx && ww.y === ny);
        if (w && !isGoal(nx, ny)) continue;
      }
      visited.add(key);
      queue.push({ x: nx, y: ny, path: [...cur.path, dir] });
    }
  }
  return null;
}

async function surfCrossBorder(
  h: ReturnType<typeof createHarness>,
  cardinal: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST',
  expectedMapId: string
): Promise<boolean> {
  const dir: Direction =
    cardinal === 'NORTH' ? 'UP' : cardinal === 'SOUTH' ? 'DOWN' : cardinal === 'EAST' ? 'RIGHT' : 'LEFT';
  for (let attempt = 0; attempt < 6; attempt++) {
    const m = h.mapManager.getCurrentMap()!;
    if (m.id === expectedMapId) return true;
    const isEdge = (x: number, y: number) =>
      cardinal === 'WEST' ? x === 0 : cardinal === 'EAST' ? x === m.width - 1 : cardinal === 'NORTH' ? y === 0 : y === m.height - 1;
    const path = findSurfAwarePath(h, m, h.player.x, h.player.y, isEdge, true);
    if (!path) return false;
    for (const d of path) {
      const [dx, dy] = DELTA[d];
      const nextTile = h.mapManager.getTileType(h.player.x + dx, h.player.y + dy);
      if (nextTile === 3 && !h.mapManager.isSurfEnabled()) {
        h.player.direction = d;
        FieldObstacleDispatcher.handleFieldAndBgInteraction(
          { ...h.makeFieldCtx(), setSurfEnabled: (v: boolean) => h.mapManager.setSurfEnabled(v) },
          m, h.player.x + dx, h.player.y + dy
        );
        if (!h.mapManager.isSurfEnabled()) return false;
      }
      const curMapId = h.mapManager.getCurrentMap()!.id;
      await h.stepDir(d);
      if (h.mapManager.getCurrentMap()!.id === expectedMapId) return true;
      if (h.mapManager.getCurrentMap()!.id !== curMapId) break;
    }
    const curNow = h.mapManager.getCurrentMap()!;
    if (curNow.id === m.id && isEdge(h.player.x, h.player.y)) {
      await h.stepDir(dir);
      if (h.mapManager.getCurrentMap()!.id === expectedMapId) return true;
    }
  }
  return h.mapManager.getCurrentMap()!.id === expectedMapId;
}

async function surfWarpTo(
  h: ReturnType<typeof createHarness>,
  targetMapId: string,
  warpAt?: { x: number; y: number }
): Promise<boolean> {
  const m = h.mapManager.getCurrentMap()!;
  const warps = (m.warps || []).filter(
    (w) => w.targetMapId === targetMapId && (!warpAt || (w.x === warpAt.x && w.y === warpAt.y))
  );
  if (warps.length === 0) return false;
  const path = findSurfAwarePath(h, m, h.player.x, h.player.y, (x, y) => warps.some((w) => w.x === x && w.y === y), true, true);
  if (!path) return false;
  for (const d of path) {
    const [dx, dy] = DELTA[d];
    const nextTile = h.mapManager.getTileType(h.player.x + dx, h.player.y + dy);
    if (nextTile === 3 && !h.mapManager.isSurfEnabled()) {
      h.player.direction = d;
      FieldObstacleDispatcher.handleFieldAndBgInteraction(
        { ...h.makeFieldCtx(), setSurfEnabled: (v: boolean) => h.mapManager.setSurfEnabled(v) },
        m, h.player.x + dx, h.player.y + dy
      );
      if (!h.mapManager.isSurfEnabled()) return false;
    }
    const curId = h.mapManager.getCurrentMap()!.id;
    await h.stepDir(d);
    if (h.mapManager.getCurrentMap()!.id === targetMapId) return true;
    if (h.mapManager.getCurrentMap()!.id !== curId) break;
  }
  if (h.mapManager.getCurrentMap()!.id === m.id) {
    const w = warps.find((ww) => ww.x === h.player.x && ww.y === h.player.y);
    if (w) await h.executeWarpTransition(w);
  }
  return h.mapManager.getCurrentMap()!.id === targetMapId;
}

describe('Playthrough: Badge 8 (Clair / Rising Badge) through Elite Four, Kanto Badges & Red', () => {
  it('replays Blackthorn City -> Victory Road -> Elite Four -> Champion Lance -> Hall of Fame return to New Bark Town', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const h = createHarness();
      seedPostClairSave(h);

      // 1. Blackthorn City -> Route 45 -> Route 46 -> Route 29 -> New Bark Town
      expect(await h.crossBorder('SOUTH', 'route_45')).toBe(true);
      expect(await h.crossBorder('WEST', 'route_46')).toBe(true);
      expect(await h.warpTo('route_29_route_46_gate')).toBe(true);
      expect(await h.warpTo('route_29')).toBe(true);
      expect(await h.crossBorder('EAST', 'new_bark_town')).toBe(true);

      // 2. New Bark Town -> Surf Route 27 -> Tohjo Falls -> Route 27 -> Route 26 -> Victory Road Gate
      expect(await surfCrossBorder(h, 'EAST', 'route_27')).toBe(true);
      expect(await surfWarpTo(h, 'tohjo_falls')).toBe(true);
      await surfWarpTo(h, 'route_27', { x: 25, y: 15 });
      expect(h.mapManager.getCurrentMap()?.id).toBe('route_27');
      expect(await surfCrossBorder(h, 'EAST', 'route_26')).toBe(true);
      expect(await surfWarpTo(h, 'victory_road_gate')).toBe(true);

      // 3. Victory Road Gate -> Victory Road (1F -> 2F -> 3F -> Rival Silver) -> Route 23 -> Indigo Plateau
      expect(await h.warpTo('victory_road')).toBe(true);
      expect(await h.warpTo('victory_road', { x: 1, y: 49 })).toBe(true);
      expect(await h.warpTo('victory_road', { x: 13, y: 31 })).toBe(true);
      expect(await h.talkToNpc('victory_road_rival')).toBe(true);
      expect(h.storyFlags.has('victory_road_rival_defeated')).toBe(true);
      expect(await h.warpTo('route_23')).toBe(true);
      expect(await h.warpTo('indigo_plateau_poke_center')).toBe(true);

      // 4. Elite Four Gauntlet: Will -> Koga -> Bruno -> Karen -> Champion Lance
      expect(await h.warpTo('wills_room')).toBe(true);
      expect(await h.talkToNpc('e4_will')).toBe(true);
      expect(h.storyFlags.has('will_defeated')).toBe(true);

      expect(await h.warpTo('kogas_room')).toBe(true);
      expect(await h.talkToNpc('e4_koga')).toBe(true);
      expect(h.storyFlags.has('koga_defeated')).toBe(true);

      expect(await h.warpTo('brunos_room')).toBe(true);
      expect(await h.talkToNpc('e4_bruno')).toBe(true);
      expect(h.storyFlags.has('bruno_defeated')).toBe(true);

      expect(await h.warpTo('karens_room')).toBe(true);
      expect(await h.talkToNpc('e4_karen')).toBe(true);
      expect(h.storyFlags.has('karen_defeated')).toBe(true);

      expect(await h.warpTo('lances_room')).toBe(true);
      expect(await h.talkToNpc('champion_lance')).toBe(true);
      expect(h.storyFlags.has('champion_defeated')).toBe(true);

      // 5. Hall of Fame induction heals party, grants S.S. Ticket, and returns home to New Bark Town
      expect(await h.warpTo('hall_of_fame')).toBe(true);
      expect(await h.talkToNpc('hall_of_fame_lance')).toBe(true);
      expect(h.storyFlags.has('hall_of_fame_inducted')).toBe(true);
      expect(h.storyFlags.has('has_ss_ticket')).toBe(true);
      expect(h.inventory.keyItems).toContain('ss-ticket');
      expect(h.mapManager.getCurrentMap()?.id).toBe('new_bark_town');
    } finally {
      randSpy.mockRestore();
    }
  });

  it('replays Kanto gym progression (including Cerulean Gym revisit after Route 25 Misty), Oak 16-badge clearance, Mt. Silver Gate & Red', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const h = createHarness();
      seedPostClairSave(h);
      h.storyFlags.add('victory_road_gate_cleared');
      h.storyFlags.add('victory_road_rival_defeated');
      h.storyFlags.add('will_defeated');
      h.storyFlags.add('koga_defeated');
      h.storyFlags.add('bruno_defeated');
      h.storyFlags.add('karen_defeated');
      h.storyFlags.add('champion_defeated');
      h.storyFlags.add('hall_of_fame_inducted');
      h.storyFlags.add('has_ss_ticket');
      h.inventory.keyItems.push('ss-ticket');

      // 1. Victory Road Gate -> Route 22 -> Viridian City (guard yields after champion_defeated)
      placePlayer(h, 'victory_road_gate', 9, 5);
      expect(h.getActiveMapNpcs('victory_road_gate').some((n) => n.id === 'victory_road_gate_kanto_guard')).toBe(false);
      expect(await h.warpTo('route_22')).toBe(true);
      expect(await h.crossBorder('EAST', 'viridian_city')).toBe(true);

      // 2. Celadon Gym (Erika -> rainbow)
      placePlayer(h, 'celadon_city', 10, 30);
      expect(await h.warpTo('celadon_gym')).toBe(true);
      expect(await h.talkToNpc('celadon_gym_erika')).toBe(true);
      expect(h.inventory.badges).toContain('rainbow');

      // 3. Fuchsia Gym (Janine -> soul)
      placePlayer(h, 'fuchsia_city', 8, 28);
      expect(await h.warpTo('fuchsia_gym')).toBe(true);
      expect(await h.talkToNpc('fuchsia_gym_janine')).toBe(true);
      expect(h.inventory.badges).toContain('soul');

      // 4. Cerulean Gym revisit regression check: talk to Power Plant Manager first, enter before Misty returns, do Grunt -> Route 24 -> Route 25 Misty, then revisit Gym
      placePlayer(h, 'power_plant', 14, 11);
      expect(await h.talkToNpc('power_plant_manager')).toBe(true);
      placePlayer(h, 'cerulean_city', 30, 24);
      expect(await h.warpTo('cerulean_gym')).toBe(true);
      expect(await h.talkToNpc('cerulean_gym_rocket_grunt')).toBe(true);
      placePlayer(h, 'route_24', 10, 10);
      expect(await h.talkToNpc('route_24_rocket_grunt')).toBe(true);
      placePlayer(h, 'route_25', 10, 10);
      expect(await h.talkToNpc('route_25_misty')).toBe(true);
      expect(h.storyFlags.has('EVENT_MET_MISTY_AT_CERULEAN_CAPE')).toBe(true);
      placePlayer(h, 'cerulean_city', 30, 24);
      expect(await h.warpTo('cerulean_gym')).toBe(true);
      expect(h.getActiveMapNpcs('cerulean_gym').some((n) => n.id === 'cerulean_gym_misty')).toBe(true);
      expect(await h.talkToNpc('cerulean_gym_misty')).toBe(true);
      expect(h.inventory.badges).toContain('cascade');

      // 5. Pewter Gym (Brock -> boulder)
      placePlayer(h, 'pewter_city', 16, 18);
      expect(await h.warpTo('pewter_gym')).toBe(true);
      expect(await h.talkToNpc('pewter_gym_brock_0')).toBe(true);
      expect(h.inventory.badges).toContain('boulder');

      // 6. Cinnabar Island Blue -> Seafoam Gym (Blaine -> volcano) -> Viridian Gym (Blue -> earth)
      placePlayer(h, 'cinnabar_island', 11, 12);
      expect(await h.talkToNpc('cinnabar_island_blue')).toBe(true);
      expect(h.storyFlags.has('blue_met_cinnabar')).toBe(true);
      placePlayer(h, 'route_20', 22, 10);
      expect(await surfWarpTo(h, 'seafoam_gym')).toBe(true);
      expect(await h.talkToNpc('seafoam_gym_boy_0')).toBe(true);
      expect(h.inventory.badges).toContain('volcano');
      placePlayer(h, 'viridian_city', 32, 8);
      expect(await h.warpTo('viridian_gym')).toBe(true);
      expect(await h.talkToNpc('viridian_gym_blue_0')).toBe(true);
      expect(h.inventory.badges).toContain('earth');

      // 7. Vermilion Gym (trash-can puzzle + Lt. Surge -> thunder) & Saffron Gym (warp-pad chain + Sabrina -> marsh)
      resetPuzzleState();
      placePlayer(h, 'vermilion_city', 10, 20);
      expect(await h.warpTo('vermilion_gym')).toBe(true);
      const { firstSwitchIndex, secondSwitchIndex } = getPuzzleState();
      for (const idx of [firstSwitchIndex, secondSwitchIndex]) {
        const can = TRASH_CAN_COORDINATES[idx];
        const m = h.mapManager.getCurrentMap()!;
        FieldObstacleDispatcher.handleFieldAndBgInteraction(
          { ...h.makeFieldCtx(), setSurfEnabled: (v: boolean) => h.mapManager.setSurfEnabled(v) },
          m, can.x, can.y
        );
      }
      expect(getPuzzleState().barrierOpen).toBe(true);
      expect(await h.talkToNpc('vermilion_gym_surge')).toBe(true);
      expect(h.inventory.badges).toContain('thunder');

      placePlayer(h, 'saffron_city', 28, 8);
      expect(await h.warpTo('saffron_gym')).toBe(true);
      for (const pad of [
        { x: 11, y: 15 },
        { x: 15, y: 15 },
        { x: 15, y: 5 },
        { x: 1, y: 5 },
      ]) {
        const gym = h.mapManager.getCurrentMap()!;
        const startX = h.player.x;
        const startY = h.player.y;
        const path = findSurfAwarePath(h, gym, startX, startY, (x, y) => x === pad.x && y === pad.y, true);
        expect(path, `path to saffron_gym pad (${pad.x},${pad.y}) from (${startX},${startY})`).not.toBeNull();
        for (const d of path!) {
          await h.stepDir(d);
          if (h.player.x !== startX || h.player.y !== startY) {
            const w = gym.warps?.find((ww) => ww.x === pad.x && ww.y === pad.y);
            if (w && h.player.x === w.targetX && h.player.y === w.targetY) break;
          }
        }
        if (h.player.x === pad.x && h.player.y === pad.y) {
          const w = gym.warps?.find((ww) => ww.x === pad.x && ww.y === pad.y);
          if (w) await h.executeWarpTransition(w);
        }
      }
      expect(await h.talkToNpc('saffron_gym_sabrina')).toBe(true);
      expect(h.inventory.badges).toContain('marsh');

      // 8. Prof. Oak 16-badge verification in Pallet Town unlocks Mt. Silver Gate
      placePlayer(h, 'pallet_town', 12, 12);
      expect(await h.warpTo('oaks_lab')).toBe(true);
      expect(await h.talkToNpc('oaks_lab_oak')).toBe(true);
      expect(h.storyFlags.has('mt_silver_cleared')).toBe(true);

      // 9. Victory Road Gate -> Route 28 -> Silver Cave Outside -> Room 1 -> Room 2 -> Room 3 -> RED
      placePlayer(h, 'victory_road_gate', 9, 5);
      expect(h.getActiveMapNpcs('victory_road_gate').some((n) => n.id === 'victory_road_gate_mt_silver_guard')).toBe(false);
      expect(await h.warpTo('route_28')).toBe(true);
      expect(await h.crossBorder('WEST', 'silver_cave_outside')).toBe(true);
      expect(await h.warpTo('silver_cave_room_1')).toBe(true);
      expect(await h.warpTo('silver_cave_room_2')).toBe(true);
      expect(await h.warpTo('silver_cave_room_3')).toBe(true);
      expect(await h.talkToNpc('silver_cave_room_3_red_0')).toBe(true);
      expect(h.storyFlags.has('red_defeated')).toBe(true);
      expect(h.getActiveMapNpcs('silver_cave_room_3').some((n) => n.id === 'silver_cave_room_3_red_0')).toBe(false);
    } finally {
      randSpy.mockRestore();
    }
  });
});
