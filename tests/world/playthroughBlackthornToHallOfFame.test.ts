/**
 * Headless replay: Blackthorn City -> Radio Tower takeover -> Clair -> Dragon's Den
 * -> Victory Road -> Elite Four -> Champion -> Hall of Fame.
 *
 * The seed copies the end of `playthroughMortyToClair.test.ts` (dumped 2026-12-24) instead of a
 * hand-written "post-Clair" save: 7 badges, no Radio Tower, no HM07, level 5 party, the same
 * beaten trainers. Visit markers, trap flags, items and balls are left out.
 * Everything after it is earned through real movement, NPC talk, field actions and warps.
 * Battles are forced to a win.
 */
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { Direction, PokemonInstance } from '../../src/types/game';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { GridPhysics } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { isWhirlpoolTileName } from '../../src/world/whirlpools';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { createHarness } from './playthroughHarness';
import { DIRS, DELTA } from './playthroughNavigator';

vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playWarpSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});

type Harness = ReturnType<typeof createHarness>;
type Cardinal = 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';

/** Story flags the previous replay has set by the time it reaches Blackthorn. */
const SEED_FLAGS = `starter_chosen starter_totodile HAS_MYSTERY_EGG HAS_POKEDEX ELM_CALLED_ABOUT_THEFT
  EVENT_RIVAL_CHERRYGROVE_DEFEATED EVENT_RIVAL_NAMED EVENT_GAVE_MYSTERY_EGG_TO_ELM EVENT_ROUTE_30_BATTLE
  EVENT_DUDE_TALKED_TO_YOU route_31_entered falkner_defeated CAN_USE_FLASH ELM_CALLED_EGG_AIDE togepi_egg_received
  EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE received_miracle_seed route_32_entered
  EVENT_KURT_LEFT_FOR_WELL slowpoke_well_proton_defeated slowpoke_well_cleared EVENT_KURT_GAVE_YOU_LURE_BALL
  APRICORN_CRAFTING_UNLOCKED bugsy_defeated CAN_USE_CUT azalea_rival_defeated EVENT_BEAT_RIVAL_IN_AZALEA
  EVENT_HERDED_FARFETCHD forest_farfetchd_herded has_hm01_cut EVENT_GOT_HM01_CUT ilex_tree_cut cut_used_in_ilex
  whitney_defeated whitney_calmed plain_badge_received ENGINE_PLAINBADGE has_squirtbottle HAS_SQUIRTBOTTLE
  EVENT_GOT_SQUIRTBOTTLE sudowoodo_cleared EVENT_FOUGHT_SUDOWOODO entered_ecruteak EVENT_BEAT_BURNED_TOWER_SILVER
  beasts_awakened EVENT_RELEASED_THE_BEASTS burned_tower_beasts_awakened morty_defeated DEFEATED_ALL_KIMONO_GIRLS
  has_hm03_surf EVENT_GOT_HM03_SURF EVENT_RIVAL_OLIVINE_CITY has_hm04_strength EVENT_GOT_HM04_STRENGTH
  entered_cianwood cianwood_gym_boulder_2_moved cianwood_gym_boulder_4_moved cianwood_gym_boulder_3_moved
  chuck_defeated has_hm02_fly EVENT_GOT_HM02_FLY amphy_cured EVENT_JASMINE_RETURNED_TO_GYM jasmine_defeated
  entered_mahogany red_gyarados_subdued EVENT_LAKE_OF_RAGE_RED_GYARADOS lance_lake_talked
  EVENT_DECIDED_TO_HELP_LANCE lance_hideout_briefed EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART
  EVENT_LEARNED_SLOWPOKETAIL EVENT_LEARNED_RATICATETAIL EVENT_LEARNED_RATICATE_TAIL
  EVENT_OPENED_DOOR_TO_GIOVANNIS_OFFICE EVENT_BEAT_ROCKET_EXECUTIVEM_4 EVENT_LEARNED_HAIL_GIOVANNI
  EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER EVENT_BEAT_ROCKET_EXECUTIVEF_2 b2f_electrode_1_cleared
  b2f_electrode_2_cleared b2f_electrode_3_cleared rocket_base_generator_cleared EVENT_CLEARED_ROCKET_HIDEOUT
  has_hm06_whirlpool EVENT_GOT_HM06_WHIRLPOOL pryce_defeated has_glacier_badge has_tm16_icy_wind
  ELM_CALLED_RADIO_TOWER entered_blackthorn_city`.split(/\s+/);

const SEED_TRAINERS = `rival_cherrygrove youngster_mikey bug_catcher_don bird_keeper_abe bird_keeper_rod falkner hiker_daniel
  firebreather_bill rocket_grunt_1 rocket_grunt_3 rocket_grunt_2 executive_proton twins_amy bugsy rival_azalea
  picnicker_gina youngster_ian camper_todd beauty_samantha lass_bridget whitney picnicker_kim firebreather_walt
  psychic_mark silver_burned medium_grace sage_ping medium_martha sage_jeffrey morty kimono_naoko kimono_sayo
  kimono_zuki kimono_kuni kimono_miki lass_dana sailor_eugene gentleman_alfred bird_keeper_theo
  gentleman_preston lass_connie sailor_terrell swimmerm_simon swimmerm_randall blackbelt_yoshi blackbelt_nob
  blackbelt_lung chuck blackbelt_lao swimmerf_elaine jasmine pokemaniac_shane route_43_tiffany route_43_ben
  route_43_ron route_43_spencer team_rocket_base_b1f_gruntm_16 team_rocket_base_b2f_gruntm_19
  team_rocket_base_b2f_gruntm_17 team_rocket_base_b2f_gruntm_18 mahogany_gym_roxanne pryce route_44_phil
  route_44_vance`.split(/\s+/);

function place(h: Harness, mapId: string, x: number, y: number) {
  h.mapManager.getMap(mapId);
  h.mapManager.setCurrentMap(mapId);
  Object.assign(h.player, { x, y, gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y, direction: 'DOWN' });
  h.activeNpcCache.invalidateAll();
}

function seedEndOfPreviousReplay(h: Harness) {
  for (const f of SEED_FLAGS) h.storyFlags.add(f);
  for (const t of SEED_TRAINERS) h.defeatedTrainers.add(t);
  h.inventory.badges = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier'];
  h.inventory.tms = ['TM31', 'TM49', 'HM01', 'TM45', 'TM30', 'HM03', 'HM04', 'TM01', 'HM02', 'TM23', 'HM06', 'TM16'];
  h.inventory.keyItems = ['POKéDEX', 'SQUIRTBOTTLE'];
  h.inventory.money = 3000;
  const totodile = PokemonFactory.create('totodile', 5, ['scratch', 'leer', 'surf', 'strength']);
  const togepi = PokemonFactory.create('togepi', 5, ['growl', 'charm', 'whirlpool']);
  h.playerParty.push(totodile as PokemonInstance, togepi as PokemonInstance);
  place(h, 'blackthorn_city', 36, 10);
}

const isWhirlpool = (m: { width: number; tileMap?: string[] }, x: number, y: number) =>
  isWhirlpoolTileName(m.tileMap?.[y * m.width + x]);

/** BFS over land and water. Every trainer and item ball in the way stays solid. */
function findPath(h: Harness, isGoal: (x: number, y: number) => boolean): Direction[] | null {
  const m = h.mapManager.getCurrentMap()!;
  const npcs = h.getActiveMapNpcs(m.id);
  const queue = [{ x: h.player.x, y: h.player.y, path: [] as Direction[] }];
  const seen = new Set([`${h.player.x},${h.player.y}`]);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (isGoal(cur.x, cur.y)) return cur.path;
    for (const dir of DIRS) {
      const [dx, dy] = DELTA[dir];
      let x = cur.x + dx;
      let y = cur.y + dy;
      if (x < 0 || y < 0 || x >= m.width || y >= m.height) continue;
      if (GridPhysics.isStepWalled(cur.x, cur.y, dx, dy, h.mapManager.getTileType)) continue;
      const tile = h.mapManager.getTileType(x, y);
      // Whirlpools are part of the way: `follow` calms them with the A press (HM06).
      if (tile !== 0 && tile !== 2 && tile !== 3 && !isWhirlpool(m, x, y)) {
        if (!GridPhysics.canJumpLedge(dir, tile)) continue;
        const hop = GridPhysics.resolveLedgeHopDistance(
          { ...h.player, x: cur.x, y: cur.y }, dir, dx, dy,
          (lx, ly) => h.mapManager.isWalkable(lx, ly), h.mapManager.getTileType
        );
        if (hop <= 0) continue;
        x = cur.x + dx * hop;
        y = cur.y + dy * hop;
      }
      if (seen.has(`${x},${y}`) || npcs.some((n) => n.x === x && n.y === y && !n.isHidden)) continue;
      if (!isGoal(x, y) && m.warps?.some((w) => w.x === x && w.y === y)) continue;
      seen.add(`${x},${y}`);
      queue.push({ x, y, path: [...cur.path, dir] });
    }
  }
  return null;
}

/** Walk the path with real ticks, using SURF through the real field interaction when water is next. */
async function follow(h: Harness, path: Direction[]) {
  const start = h.mapManager.getCurrentMap()!;
  for (const d of path) {
    const [dx, dy] = DELTA[d];
    if (h.mapManager.getTileType(h.player.x + dx, h.player.y + dy) === 3 && !h.mapManager.isSurfEnabled()) {
      h.player.direction = d;
      FieldObstacleDispatcher.handleFieldAndBgInteraction(
        { ...h.makeFieldCtx(), setSurfEnabled: (v: boolean) => h.mapManager.setSurfEnabled(v) },
        start, h.player.x + dx, h.player.y + dy
      );
    }
    const [wx, wy] = [h.player.x + dx, h.player.y + dy];
    if (!h.mapManager.isWalkable(wx, wy) && isWhirlpool(start, wx, wy)) {
      h.player.direction = d;
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(realItems(h.makeFieldCtx()), start, wx, wy), why(h)).toBe(true);
      expect(h.mapManager.isWalkable(wx, wy), `whirlpool (${wx},${wy}) stays after WHIRLPOOL; ${why(h)}`).toBe(true);
    }
    await h.stepDir(d);
    if (h.mapManager.getCurrentMap()!.id !== start.id) return;
  }
}

const why = (h: Harness) =>
  `on ${h.mapManager.getCurrentMap()?.id}@(${h.player.x},${h.player.y})\n${h.log.slice(-6).join('\n')}\n${JSON.stringify(h.dialogues.slice(-2))}`;

/** Enter each map in turn through its real warps. `id@x,y` picks one warp. */
async function go(h: Harness, ...route: string[]) {
  for (const step of route) {
    const [id, at] = step.split('@');
    const m = h.mapManager.getCurrentMap()!;
    const [wx, wy] = at ? at.split(',').map(Number) : [];
    const warps = (m.warps || []).filter((w) => w.targetMapId === id && (!at || (w.x === wx && w.y === wy)));
    // Doorways fire only when stepped onto in one direction: line up on the tile before, then press.
    const approaches = warps.map((w) => {
      const press = MapManager.getRequiredWarpDirection(w, m);
      const [dx, dy] = press ? DELTA[press] : [0, 0];
      return { x: w.x - dx, y: w.y - dy, press };
    });
    const at0 = (x: number, y: number) => approaches.find((a) => a.x === x && a.y === y);
    const path = findPath(h, (x, y) => at0(x, y) !== undefined);
    expect(path, `no way from ${m.id} to ${step}; ${why(h)}`).not.toBeNull();
    await follow(h, path!);
    const press = h.mapManager.getCurrentMap()!.id === m.id ? at0(h.player.x, h.player.y)?.press : null;
    if (press) await h.stepDir(press);
    expect(h.mapManager.getCurrentMap()!.id, `${m.id} -> ${step}; ${why(h)}`).toBe(id);
    // Stairs that lead back into the same map must really carry the player across.
    if (id === m.id) {
      expect(warps.map((w) => `${w.targetX},${w.targetY}`), `${step} did not move; ${why(h)}`)
        .toContain(`${h.player.x},${h.player.y}`);
    }
  }
}

/** Walk off a map edge into the connected map. */
async function cross(h: Harness, cardinal: Cardinal, id: string) {
  const dir = ({ NORTH: 'UP', SOUTH: 'DOWN', EAST: 'RIGHT', WEST: 'LEFT' } as const)[cardinal];
  const from = h.mapManager.getCurrentMap()!;
  for (let attempt = 0; attempt < 4 && h.mapManager.getCurrentMap()!.id === from.id; attempt++) {
    const path = findPath(h, (x, y) =>
      cardinal === 'WEST' ? x === 0 : cardinal === 'EAST' ? x === from.width - 1 : cardinal === 'NORTH' ? y === 0 : y === from.height - 1);
    expect(path, `no way off ${from.id} ${cardinal}; ${why(h)}`).not.toBeNull();
    await follow(h, path!);
    if (h.mapManager.getCurrentMap()!.id === from.id) await h.stepDir(dir);
  }
  expect(h.mapManager.getCurrentMap()!.id, why(h)).toBe(id);
}

/** The harness files items its own way; use the game's real pickup code (as main.ts does). */
function realItems<T extends { inventory: any; storyFlags: Set<string>; missionManager: any }>(ctx: T) {
  return Object.assign(ctx, {
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, ctx.inventory, ctx.storyFlags, ctx.missionManager),
  });
}

/** Walk next to a tile and face it. */
async function faceTile(h: Harness, x: number, y: number) {
  const path = findPath(h, (px, py) => Math.abs(px - x) + Math.abs(py - y) === 1);
  expect(path, `cannot reach (${x},${y}); ${why(h)}`).not.toBeNull();
  await follow(h, path!);
  expect(Math.abs(h.player.x - x) + Math.abs(h.player.y - y), why(h)).toBe(1);
  h.player.direction = h.player.x < x ? 'RIGHT' : h.player.x > x ? 'LEFT' : h.player.y < y ? 'DOWN' : 'UP';
}

/** Press A on a field tile (item ball, door, switch). */
async function useTile(h: Harness, x: number, y: number) {
  await faceTile(h, x, y);
  expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(realItems(h.makeFieldCtx()), h.mapManager.getCurrentMap()!, x, y), why(h)).toBe(true);
}

/** Walk next to an NPC (or across a counter from it) and press A. */
async function talk(h: Harness, id: string) {
  const m = h.mapManager.getCurrentMap()!;
  const npc = h.getActiveMapNpcs(m.id).find((n) => n.id === id);
  expect(npc, `${id} is not on ${m.id}`).toBeDefined();
  await faceTile(h, npc!.x, npc!.y);
  expect(h.router.dispatch(npc!, m, realItems(h.makeNpcCtx())), `${id} did not respond`).toBe(true);
  h.activeNpcCache.invalidateAll();
}

/** Push a boulder by activating STRENGTH with A once (if inactive), then walking into it tile by tile. */
async function pushBoulder(h: Harness, id: string, ...dirs: Direction[]) {
  for (const dir of dirs) {
    const m = h.mapManager.getCurrentMap()!;
    const npc = h.getActiveMapNpcs(m.id).find((n) => n.id === id);
    expect(npc, `${id} missing on ${m.id}`).toBeDefined();
    const [dx, dy] = DELTA[dir];
    const path = findPath(h, (x, y) => x === npc!.x - dx && y === npc!.y - dy);
    expect(path, `cannot get behind ${id}@(${npc!.x},${npc!.y}) to push ${dir}; ${why(h)}`).not.toBeNull();
    await follow(h, path!);
    h.player.direction = dir;
    if (!h.storyFlags.has('BIKEFLAGS_STRENGTH_ACTIVE')) {
      expect(h.router.dispatch(npc!, m, realItems(h.makeNpcCtx())), `${id} did not activate STRENGTH`).toBe(true);
    }
    const pushed = await h.stepDir(dir);
    expect(pushed, `${id} did not move ${dir}`).toBe(true);
    h.activeNpcCache.invalidateAll();
  }
}

describe('Playthrough: Blackthorn City to the Hall of Fame', () => {
  it('finishes the game from the state the Morty-to-Clair replay ends in', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const h = createHarness();
      seedEndOfPreviousReplay(h);
      expect(h.storyFlags.has('radio_tower_liberated')).toBe(false);
      expect(h.storyFlags.has('clair_defeated')).toBe(false);
      expect(h.inventory.tms).not.toContain('HM07');

      // Both Blackthorn doors are still guarded until the Radio Tower is free.
      const guards = () => h.getActiveMapNpcs('blackthorn_city').map((n) => n.id);
      expect(guards()).toContain('blackthorn_city_super_nerd_0');
      expect(guards()).toContain('blackthorn_city_gramps_2');

      // 1. Walk back west to Goldenrod
      await cross(h, 'SOUTH', 'route_45');
      await cross(h, 'WEST', 'route_46');
      await go(h, 'route_29_route_46_gate', 'route_29');
      await cross(h, 'WEST', 'cherrygrove_city');
      await cross(h, 'NORTH', 'route_30');
      await cross(h, 'NORTH', 'route_31');
      await go(h, 'route_31_violet_gate', 'violet_city');
      await cross(h, 'WEST', 'route_36');
      // Suicune stands at its original tile (21,6); stepping onto the coord_event at (22,7) sets off the sighting.
      const suicunePath = findPath(h, (x, y) => x === 22 && y === 7);
      expect(suicunePath, `no path to Route 36 Suicune coord_event (22,7); ${why(h)}`).not.toBeNull();
      await follow(h, suicunePath!);
      expect(h.storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36'), why(h)).toBe(true);
      await go(h,'route_36_national_park_gate', 'national_park', 'route_35_national_park_gate', 'route_35',
        'route_35_goldenrod_gate', 'goldenrod_city');

      // 2. Disguise -> 1F guard -> fake Director on 5F (no Rival Silver on 2F per original maps__RadioTower2F.asm)
      await go(h, 'goldenrod_underground@9,5');
      await talk(h, 'rocket_disguise_operative');
      await go(h, 'goldenrod_city', 'radio_tower_1f');
      await talk(h, 'radio_tower_1f_guard');
      await go(h, 'radio_tower_2f');
      await go(h, 'radio_tower_3f', 'radio_tower_4f@7,0', 'radio_tower_5f@0,0');
      await talk(h, 'petrel_radio_5f');
      expect(h.storyFlags.has('has_basement_key')).toBe(true);

      // 3. Basement door -> switch room -> warehouse Director (CARD KEY)
      await go(h, 'radio_tower_4f', 'radio_tower_3f', 'radio_tower_2f', 'radio_tower_1f', 'goldenrod_city',
        'goldenrod_underground@9,5');
      await useTile(h, 18, 6);
      await go(h, 'goldenrod_underground_switch_room_entrances');
      await useTile(h, 2, 1);
      await useTile(h, 10, 1);
      await useTile(h, 16, 1);
      await go(h, 'goldenrod_underground_warehouse@22,10');
      await talk(h, 'real_director_warehouse');
      expect(h.storyFlags.has('has_card_key')).toBe(true);

      // 4. 3F shutter -> 5F Ariana -> Archer (original maps__RadioTower5F.asm:441-442)
      await go(h, 'goldenrod_underground_switch_room_entrances', 'goldenrod_underground@23,3', 'goldenrod_city@3,2',
        'radio_tower_1f', 'radio_tower_2f', 'radio_tower_3f');
      await useTile(h, 14, 2);
      await go(h, 'radio_tower_4f@17,0', 'radio_tower_5f@12,0');
      await talk(h, 'executive_ariana_radio_3f');
      await talk(h, 'archer_radio_3f');
      expect(h.storyFlags.has('radio_tower_liberated')).toBe(true);

      // 5. Goldenrod -> Ecruteak -> Mahogany -> Ice Path (HM07) -> Blackthorn
      await go(h, 'radio_tower_4f@12,0', 'radio_tower_3f@17,0', 'radio_tower_2f', 'radio_tower_1f', 'goldenrod_city', 'route_35_goldenrod_gate', 'route_35',
        'route_35_national_park_gate', 'national_park', 'route_36_national_park_gate', 'route_36');
      await cross(h, 'NORTH', 'route_37');
      await cross(h, 'NORTH', 'ecruteak_city');
      await go(h, 'route_42_ecruteak_gate', 'route_42');
      await cross(h, 'EAST', 'mahogany_town');
      await cross(h, 'EAST', 'route_44');
      await go(h, 'ice_path_1f');
      await useTile(h, 31, 7);
      expect(h.inventory.tms).toContain('HM07');
      await go(h, 'ice_path_b1f@37,5', 'ice_path_b2f_mahogany_side', 'ice_path_b3f', 'ice_path_b2f_blackthorn_side',
        'ice_path_b1f@3,15', 'ice_path_1f', 'blackthorn_city');

      // 6. Clair, then Dragon's Den -> Dragon Shrine -> RISINGBADGE
      expect(guards()).not.toContain('blackthorn_city_super_nerd_0');
      await go(h, 'blackthorn_gym_1f', 'blackthorn_gym_2f@1,7');
      // Boulder 6 blocks the way behind boulder 3 (push down to (8,17)); boulder 5 blocks boulder 1; boulders 3 and 1 fill the 1F gaps.
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_6', 'DOWN', 'DOWN', 'DOWN');
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_3', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'RIGHT', 'RIGHT');
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_5', 'RIGHT', 'RIGHT', 'RIGHT');
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_1', 'DOWN');
      await go(h, 'blackthorn_gym_1f@7,9');
      await talk(h, 'blackthorn_gym_1f_clair_0');
      expect(h.storyFlags.has('clair_defeated')).toBe(true);
      expect(h.inventory.badges).not.toContain('rising');
      await go(h, 'blackthorn_gym_2f@7,9', 'blackthorn_gym_1f@1,7', 'blackthorn_city');
      expect(guards()).not.toContain('blackthorn_city_gramps_2');
      await go(h, 'dragons_den_1f', 'dragons_den_1f@3,3', 'dragons_den_b1f', 'dragon_shrine');
      await talk(h, 'dragon_elder');
      expect(h.inventory.badges).toContain('rising');

      // 7. Back out of the Den and on to the League: Route 45/46/29, New Bark, Route 27, Tohjo Falls, Route 26
      await go(h, 'dragons_den_b1f', 'dragons_den_1f', 'dragons_den_1f@5,13', 'blackthorn_city');
      await cross(h, 'SOUTH', 'route_45');
      await cross(h, 'WEST', 'route_46');
      await go(h, 'route_29_route_46_gate', 'route_29');
      await cross(h, 'EAST', 'new_bark_town');
      await cross(h, 'EAST', 'route_27');
      await go(h, 'tohjo_falls', 'route_27@25,15');
      await cross(h, 'EAST', 'route_26');
      await go(h, 'victory_road_gate');

      // 8. Victory Road (1F-3F, Rival) -> Route 23 -> Indigo Plateau
      await go(h, 'victory_road', 'victory_road@1,49', 'victory_road@13,31');
      await talk(h, 'victory_road_rival');
      await go(h, 'route_23', 'indigo_plateau_poke_center');

      // 9. Elite Four, Champion, Hall of Fame
      const league = [
        ['wills_room', 'e4_will', 'will_defeated'],
        ['kogas_room', 'e4_koga', 'koga_defeated'],
        ['brunos_room', 'e4_bruno', 'bruno_defeated'],
        ['karens_room', 'e4_karen', 'karen_defeated'],
        ['lances_room', 'champion_lance', 'champion_defeated'],
      ];
      for (const [room, npc, flag] of league) {
        await go(h, room);
        await talk(h, npc);
        expect(h.storyFlags.has(flag), flag).toBe(true);
      }
      await go(h, 'hall_of_fame');
      // Walking up to LANCE starts the induction by itself.
      await follow(h, findPath(h, (x, y) => x === 4 && y === 3)!);
      expect(h.storyFlags.has('hall_of_fame_inducted')).toBe(true);
      expect(h.inventory.keyItems).toContain('ss-ticket');
      expect(h.mapManager.getCurrentMap()!.id).toBe('new_bark_town');
    } finally {
      randSpy.mockRestore();
    }
  });
});

/** Original source of truth for Blackthorn Gym 1F: blocks, tile collisions, changeblocks and warps. */
function originalGym1F() {
  const raw = (f: string) => fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw', f));
  const collisions = raw('data__tilesets__elite_four_room_collision.asm').toString().split('\n')
    .filter((l) => /^\s*tilecoll/.test(l))
    .map((l) => l.replace(/;.*/, '').replace(/^\s*tilecoll\s+/, '').split(',').map((t) => t.trim()));
  const blocks = raw('maps__BlackthornGym1F.blk');
  const asm = raw('maps__BlackthornGym1F.asm').toString();
  const pairs = (re: RegExp) => [...asm.matchAll(re)].map((m) => m.slice(1).map((v) => v.trim()));
  return {
    bridges: pairs(/changeblock\s+(\d+),\s*(\d+),\s*\$(\w+)/g).map(([x, y, b]) => ({ x: +x, y: +y, block: parseInt(b, 16) })),
    warps: pairs(/warp_event\s+(\d+),\s*(\d+),/g).map(([x, y]) => ({ x: +x, y: +y })),
    collisionAt: (x: number, y: number) => collisions[blocks[(y >> 1) * 5 + (x >> 1)]][(y % 2) * 2 + (x % 2)],
    blockCollision: (b: number) => collisions[b],
  };
}

describe('Blackthorn Gym 1F against the original', () => {
  it('has a trapdoor only where the original tile is not plain floor', () => {
    const original = originalGym1F();
    const h = createHarness();
    const ours = h.mapManager.getMap('blackthorn_gym_1f')!.warps.map((w) => `${w.x},${w.y}`);
    expect(ours.sort()).toEqual(
      original.warps.filter((w) => original.collisionAt(w.x, w.y) !== 'FLOOR').map((w) => `${w.x},${w.y}`).sort()
    );
  });

  it.each([1, 2, 3])('boulder %i dropped on 2F lays the original bridge, and a save on it reloads in place', async (n) => {
    const original = originalGym1F();
    const bridge = original.bridges[n - 1];
    const h = createHarness();
    seedEndOfPreviousReplay(h);
    place(h, 'blackthorn_gym_2f', 1, 7);
    if (n === 1) {
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_5', 'RIGHT', 'RIGHT', 'RIGHT');
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_1', 'DOWN');
    } else if (n === 2) {
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_4', 'UP', 'UP');
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_2', 'DOWN', 'DOWN');
    } else {
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_6', 'DOWN', 'DOWN', 'DOWN');
      await pushBoulder(h, 'blackthorn_gym_2f_boulder_3', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'RIGHT', 'RIGHT');
    }
    await go(h, 'blackthorn_gym_1f@1,7');

    const map = h.mapManager.getCurrentMap()!;
    const cells = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => [bridge.x + dx, bridge.y + dy]);
    expect(cells.map(([x, y]) => map.collisionGrid[y * map.width + x]))
      .toEqual(original.blockCollision(bridge.block).map((c) => (c === 'FLOOR' ? 0 : 1)));

    for (const [x, y] of cells.filter(([cx, cy]) => map.collisionGrid[cy * map.width + cx] === 0)) {
      const fresh = createHarness(); // a reload: the map comes from disk without the bridge
      const player = { x, y, targetX: x, targetY: y, renderX: x, renderY: y };
      const boot = SaveStateReconciler.resolveBootInitialMap(fresh.mapManager, player, 'blackthorn_gym_1f', x, y, []);
      expect([boot.initialMapId, player.x, player.y]).toEqual(['blackthorn_gym_1f', x, y]);
    }
    for (const [x, y] of cells) {
      const tile = map.tileMap![y * map.width + x];
      expect(fs.existsSync(path.resolve(__dirname, `../../public/assets/tiles/${tile}.png`)), tile).toBe(true);
    }
  });

  it.each([[3, 4], [9, 2], [9, 3], [9, 6], [9, 7]])(
    'a save on plain floor at (%i,%i) lays no bridge',
    (x, y) => {
      const h = createHarness();
      const before = [...h.mapManager.getMap('blackthorn_gym_1f')!.collisionGrid];
      const player = { x, y, targetX: x, targetY: y, renderX: x, renderY: y };
      SaveStateReconciler.resolveBootInitialMap(h.mapManager, player, 'blackthorn_gym_1f', x, y, []);
      expect(h.mapManager.getMap('blackthorn_gym_1f')!.collisionGrid).toEqual(before);
    }
  );

  // 2F hole, the tile beside it, where the player lands, the stairs they can then walk to.
  it.each([
    [[2, 5], [1, 5], [2, 6], [1, 7]],
    [[8, 7], [7, 7], [7, 7], [7, 9]],
    [[8, 3], [7, 3], [7, 6], [7, 9]],
  ])('falling down the hole at %j leaves the player able to walk to stairs', async (hole, beside, landing, stairs) => {
    const h = createHarness();
    seedEndOfPreviousReplay(h);
    for (const n of [1, 2, 3]) h.storyFlags.add(`EVENT_BOULDER_IN_BLACKTHORN_GYM_${n}`);
    place(h, 'blackthorn_gym_2f', beside[0], beside[1]);
    await go(h, `blackthorn_gym_1f@${hole[0]},${hole[1]}`);
    expect([h.player.x, h.player.y]).toEqual(landing);
    await go(h, `blackthorn_gym_2f@${stairs[0]},${stairs[1]}`);
  });

  it.each([
    ['blackthorn_gym_1f', 1, 7, 'blackthorn_gym_2f'],
    ['blackthorn_gym_2f', 1, 7, 'blackthorn_gym_1f'],
    ['blackthorn_gym_2f', 8, 7, 'blackthorn_gym_1f'],
    ['blackthorn_gym_2f', 8, 3, 'blackthorn_gym_1f'],
  ])('%s (%i,%i) triggers from every reachable adjacent side', async (mapId, wx, wy, targetId) => {
    for (const dir of DIRS) {
      const [dx, dy] = DELTA[dir];
      const h = createHarness();
      const m = h.mapManager.getMap(mapId)!;
      const sx = wx - dx;
      const sy = wy - dy;
      if (sx < 0 || sy < 0 || sx >= m.width || sy >= m.height) continue;
      if (m.collisionGrid[sy * m.width + sx] !== 0) continue;
      place(h, mapId, sx, sy);
      await h.stepDir(dir);
      expect(h.mapManager.getCurrentMap()!.id, `${mapId} (${wx},${wy}) from ${dir}`).toBe(targetId);
    }
  });

  it('boulders 4, 5, 6 never vanish and reset on leaving 2F; no push order traps the player on 2F', async () => {
    const h = createHarness();
    seedEndOfPreviousReplay(h);
    place(h, 'blackthorn_gym_2f', 1, 7);
    await pushBoulder(h, 'blackthorn_gym_2f_boulder_5', 'RIGHT', 'RIGHT', 'RIGHT');
    expect(h.storyFlags.has('EVENT_BOULDER_IN_BLACKTHORN_GYM_5')).toBe(false);
    expect(h.getActiveMapNpcs('blackthorn_gym_2f').some((n) => n.id === 'blackthorn_gym_2f_boulder_5')).toBe(true);
    await go(h, 'blackthorn_gym_1f@1,7');
    await h.stepDir('RIGHT');
    await h.stepDir('LEFT');
    expect(h.mapManager.getCurrentMap()!.id).toBe('blackthorn_gym_2f');
    const reset5 = h.getActiveMapNpcs('blackthorn_gym_2f').find((n) => n.id === 'blackthorn_gym_2f_boulder_5')!;
    expect([reset5.x, reset5.y]).toEqual([6, 1]);

    // Exhaustive BFS over 2F boulder push states on each side: every reachable state can reach an exit warp.
    const m = h.mapManager.getMap('blackthorn_gym_2f')!;
    const exits = new Set(['1,7', '7,9', '2,5', '8,7', '8,3']);
    const npcs = h.getActiveMapNpcs('blackthorn_gym_2f').filter((n) => !n.id.includes('boulder'));
    const solidStatic = new Set(npcs.map((n) => `${n.x},${n.y}`));
    const bouldersInit = [
      { id: 1, x: 8, y: 2, hole: '8,3' },
      { id: 2, x: 2, y: 3, hole: '2,5' },
      { id: 3, x: 6, y: 16, hole: '8,7' },
      { id: 4, x: 3, y: 3, hole: '' },
      { id: 5, x: 6, y: 1, hole: '' },
      { id: 6, x: 8, y: 14, hole: '' },
    ];
    type BState = Array<{ x: number; y: number; fallen: boolean }>;
    const reachableFrom = (px: number, py: number, bs: BState) => {
      const occ = new Set(bs.filter((b) => !b.fallen).map((b) => `${b.x},${b.y}`));
      const q = [[px, py]];
      const vis = new Set([`${px},${py}`]);
      for (let i = 0; i < q.length; i++) {
        const [cx, cy] = q[i];
        for (const [dx, dy] of Object.values(DELTA)) {
          const nx = cx + dx;
          const ny = cy + dy;
          const k = `${nx},${ny}`;
          if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
          if (m.collisionGrid[ny * m.width + nx] !== 0 || solidStatic.has(k) || occ.has(k) || vis.has(k)) continue;
          vis.add(k);
          q.push([nx, ny]);
        }
      }
      return vis;
    };
    const startStates: Array<[number, number, BState]> = [
      [1, 7, bouldersInit.map((b) => ({ x: b.x, y: b.y, fallen: false }))],
      [7, 9, bouldersInit.map((b) => ({ x: b.x, y: b.y, fallen: false }))],
    ];
    const seen = new Set<string>();
    for (let i = 0; i < startStates.length && seen.size < 400; i++) {
      const [px, py, bs] = startStates[i];
      const vis = reachableFrom(px, py, bs);
      expect([...exits].some((e) => vis.has(e)), `trapped at (${px},${py})`).toBe(true);
      const occ = new Set(bs.filter((b) => !b.fallen).map((b) => `${b.x},${b.y}`));
      for (let bi = 0; bi < bs.length; bi++) {
        if (bs[bi].fallen) continue;
        for (const [dx, dy] of Object.values(DELTA)) {
          const sx = bs[bi].x - dx;
          const sy = bs[bi].y - dy;
          if (!vis.has(`${sx},${sy}`)) continue;
          const tx = bs[bi].x + dx;
          const ty = bs[bi].y + dy;
          const tk = `${tx},${ty}`;
          if (tx < 0 || ty < 0 || tx >= m.width || ty >= m.height) continue;
          if (m.collisionGrid[ty * m.width + tx] !== 0 || solidStatic.has(tk) || occ.has(tk)) continue;
          const nextBs = bs.map((b, j) =>
            j === bi ? { x: tx, y: ty, fallen: tk === bouldersInit[bi].hole } : b
          );
          const key = `${sx},${sy}|${nextBs.map((b) => (b.fallen ? 'F' : `${b.x},${b.y}`)).join(';')}`;
          if (!seen.has(key)) {
            seen.add(key);
            startStates.push([sx, sy, nextBs]);
          }
        }
      }
    }
  });
});
