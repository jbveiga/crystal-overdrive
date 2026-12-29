/**
 * Headless replay: after the Hall of Fame -> S.S. Aqua -> eight Kanto badges -> Mt. Silver -> Red.
 *
 * The seed copies the end of `playthroughBlackthornToHallOfFame.test.ts` (dumped 2026-12-24).
 * Everything after it is earned through real movement, NPC talk, field actions and warps:
 * no teleports and no pushed flags or badges. Battles are forced to a win.
 */
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData, PokemonInstance } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { DIRS, DELTA } from './playthroughNavigator';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getPuzzleState, TRASH_CAN_COORDINATES } from '../../src/world/interactions/VermilionGymInteractions';
import { createHarness } from './playthroughHarness';
import { place, go, cross, talk, useTile, follow, findPath, why, type Harness } from './playthroughSteps';

vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playWarpSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});

/** Story flags set when the previous replay is back in New Bark Town. */
const SEED_FLAGS = `starter_chosen starter_totodile HAS_MYSTERY_EGG HAS_POKEDEX ELM_CALLED_ABOUT_THEFT
  EVENT_RIVAL_CHERRYGROVE_DEFEATED EVENT_RIVAL_NAMED EVENT_GAVE_MYSTERY_EGG_TO_ELM EVENT_ROUTE_30_BATTLE
  EVENT_DUDE_TALKED_TO_YOU route_31_entered falkner_defeated CAN_USE_FLASH ELM_CALLED_EGG_AIDE togepi_egg_received
  EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE received_miracle_seed route32_attendant_cleared route_32_entered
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
  ELM_CALLED_RADIO_TOWER entered_blackthorn_city entered_route_45 entered_route_46 entered_route_29_route_46_gate
  entered_route_29 entered_cherrygrove_city entered_route_30 entered_route_31 entered_route_31_violet_gate
  entered_violet_city entered_route_36 EVENT_SAW_SUICUNE_ON_ROUTE_36 entered_route_36_national_park_gate
  entered_national_park entered_route_35_national_park_gate entered_route_35 entered_route_35_goldenrod_gate
  entered_goldenrod_city entered_goldenrod_underground entered_radio_tower_1f rocket_guard_bluffed
  entered_radio_tower_2f rocket_disguise_exposed rival_radio_defeated entered_radio_tower_3f
  entered_radio_tower_4f entered_radio_tower_5f fake_director_defeated has_basement_key warehouse_unlocked
  entered_goldenrod_underground_switch_room_entrances entered_goldenrod_underground_warehouse card_key_obtained
  has_card_key EVENT_RECEIVED_CARD_KEY EVENT_GOLDENROD_DEPT_STORE_B1F_LAYOUT_1 EVENT_USED_CARD_KEY
  ariana_defeated archer_defeated radio_tower_liberated TEAM_ROCKET_DISBANDED reached_observation_deck
  has_clear_bell entered_route_37 entered_ecruteak_city entered_route_42_ecruteak_gate entered_route_42
  entered_mahogany_town entered_route_44 entered_ice_path_1f has_hm07_waterfall EVENT_GOT_HM07_WATERFALL
  entered_ice_path_b1f entered_ice_path_b2f_mahogany_side entered_ice_path_b3f entered_ice_path_b2f_blackthorn_side
  entered_blackthorn_gym_1f entered_blackthorn_gym_2f EVENT_BOULDER_IN_BLACKTHORN_GYM_3
  EVENT_BOULDER_IN_BLACKTHORN_GYM_5 EVENT_BOULDER_IN_BLACKTHORN_GYM_1 clair_defeated entered_dragons_den_1f
  entered_dragons_den_b1f entered_dragon_shrine dragon_elder_quiz_passed clair_conceded has_rising_badge
  CAN_USE_WATERFALL has_tm24_dragonbreath gift_dratini_extremespeed EVENT_GOT_DRATINI ELM_CALLED_MASTER_BALL
  entered_new_bark_town entered_route_27 entered_tohjo_falls entered_route_26 entered_victory_road_gate
  victory_road_gate_cleared entered_victory_road victory_road_rival_defeated entered_route_23
  entered_indigo_plateau_poke_center entered_wills_room will_defeated entered_kogas_room koga_defeated
  entered_brunos_room bruno_defeated entered_karens_room karen_defeated entered_lances_room champion_defeated
  lance_defeated champion_lance_defeated entered_hall_of_fame has_ss_ticket hall_of_fame_inducted`.split(/\s+/);

const SEED_TRAINERS = `rival_cherrygrove youngster_mikey bug_catcher_don bird_keeper_abe bird_keeper_rod falkner
  hiker_daniel firebreather_bill rocket_grunt_1 rocket_grunt_3 rocket_grunt_2 executive_proton twins_amy bugsy
  rival_azalea picnicker_gina youngster_ian camper_todd beauty_samantha lass_bridget whitney picnicker_kim
  firebreather_walt psychic_mark silver_burned medium_grace sage_ping medium_martha sage_jeffrey morty
  kimono_naoko kimono_sayo kimono_zuki kimono_kuni kimono_miki lass_dana sailor_eugene gentleman_alfred
  bird_keeper_theo gentleman_preston lass_connie sailor_terrell swimmerm_simon swimmerm_randall blackbelt_yoshi
  blackbelt_nob blackbelt_lung chuck blackbelt_lao swimmerf_elaine jasmine pokemaniac_shane route_43_tiffany
  route_43_ben route_43_ron route_43_spencer team_rocket_base_b1f_gruntm_16 team_rocket_base_b2f_gruntm_19
  team_rocket_base_b2f_gruntm_17 team_rocket_base_b2f_gruntm_18 mahogany_gym_roxanne pryce route_44_phil
  route_44_vance route_45_erik hiker_erik hiker_timothy hiker_bailey schoolboy_alan picnicker_brooke
  camper_elliot rival_radio_2f petrel super_nerd_teru
  takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_13
  takeover_goldenrod_underground_switch_room_entrances_grunt_gruntf_3
  takeover_goldenrod_underground_warehouse_grunt_gruntm_14 ariana_radio archer blackthorn_gym_1f_paul
  blackthorn_gym_2f_fran blackthorn_gym_2f_cody blackthorn_gym_1f_lola clair dragons_den_b1f_darin
  cooltrainer_f_megan cooltrainer_f_reena psychic_richard cooltrainer_m_gaven cooltrainer_m_jake
  rival_victory_road will koga bruno karen lance`.split(/\s+/);

function seedAfterHallOfFame(h: Harness) {
  for (const f of SEED_FLAGS) h.storyFlags.add(f);
  for (const t of SEED_TRAINERS) h.defeatedTrainers.add(t);
  h.inventory.badges = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];
  h.inventory.tms = ['TM31', 'TM49', 'HM01', 'TM45', 'TM30', 'HM03', 'HM04', 'TM01', 'HM02', 'TM23', 'HM06', 'TM16', 'HM07', 'TM24'];
  h.inventory.keyItems = ['POKéDEX', 'SQUIRTBOTTLE', 'CARD KEY', 'clear-bell', 'ss-ticket'];
  h.inventory.items = { 'basement-key': 1 };
  h.inventory.money = 3000;
  h.playerParty.push(
    PokemonFactory.create('totodile', 5, ['scratch', 'leer', 'surf', 'strength']) as PokemonInstance,
    PokemonFactory.create('togepi', 5, ['growl', 'charm']) as PokemonInstance,
    PokemonFactory.create('dratini', 15, ['extremespeed', 'wrap', 'leer', 'thunderwave']) as PokemonInstance
  );
  place(h, 'new_bark_town', 13, 6);
}

describe('Playthrough: Hall of Fame to Red', () => {
  it('takes the S.S. Aqua, earns all eight Kanto badges and beats Red', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    // A Monday: S.S. AQUA sails from Olivine on Monday and Friday.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 5, 12, 0, 0));
    try {
      const h = createHarness();
      seedAfterHallOfFame(h);

      // 1. New Bark -> Olivine
      await cross(h, 'WEST', 'route_29');
      await cross(h, 'WEST', 'cherrygrove_city');
      await cross(h, 'NORTH', 'route_30');
      await cross(h, 'NORTH', 'route_31');
      await go(h, 'route_31_violet_gate', 'violet_city');
      await cross(h, 'WEST', 'route_36');
      await cross(h, 'NORTH', 'route_37');
      await cross(h, 'NORTH', 'ecruteak_city');
      await go(h, 'route_38_ecruteak_gate', 'route_38');
      await cross(h, 'WEST', 'route_39');
      await cross(h, 'SOUTH', 'olivine_city');

      // 2. S.S. Aqua: find the granddaughter, which brings the ship in
      await go(h, 'olivine_port_passage', 'olivine_port_passage@15,4','olivine_port');
      // After the Hall of Fame, stepping onto (7,15) runs OlivinePortWalkUpToShipScript and boards.
      const toBoarding = findPath(h, (x, y) => x === 7 && y === 15);
      expect(toBoarding, `no path to olivine_port (7,15); ${why(h)}`).not.toBeNull();
      await follow(h, toBoarding!);
      for (let i = 0; i < 20 && h.mapManager.getCurrentMap()?.id !== 'fast_ship_1f'; i++) {
        await Promise.resolve();
      }
      expect(h.mapManager.getCurrentMap()?.id, why(h)).toBe('fast_ship_1f');
      await talk(h, 'fast_ship_1f_gentleman_3');
      // The captain's cabin is at the far end of the deck, reached through B1F.
      await go(h, 'fast_ship_b1f@30,14', 'fast_ship_1f@5,11', 'fast_ship_cabins_se_sse_captains_cabin@3,13');
      await talk(h, 'fast_ship_cabins_se_sse_captains_cabin_twin_2');
      expect(h.storyFlags.has('granddaughter_found')).toBe(true);
      await go(h, 'fast_ship_1f', 'fast_ship_b1f@6,12', 'fast_ship_1f@31,13');
      // Grandpa has gone back to his cabin.
      await go(h, 'fast_ship_cabins_se_sse_captains_cabin@23,15');
      await talk(h, 'fast_ship_cabins_se_sse_captains_cabin_gentleman_cabin');
      expect(h.storyFlags.has('fast_ship_arrived_vermilion'), why(h)).toBe(true);
      await go(h, 'fast_ship_1f');
      await go(h, 'vermilion_port');
      // Down the gangway: the ship's door only takes a DOWN step, so walking up passes it.
      await h.stepDir('UP');
      await h.stepDir('UP');
      await go(h, 'vermilion_port_passage', 'vermilion_port_passage@3,2', 'vermilion_city');

      // 3. Vermilion Gym: Cut tree, the two trash-can switches, LT. SURGE
      await useTile(h, 13, 18); // the original Cut tree that opens the way to the gym
      await go(h, 'vermilion_gym');
      for (const i of [getPuzzleState().firstSwitchIndex, getPuzzleState().secondSwitchIndex]) {
        await useTile(h, TRASH_CAN_COORDINATES[i].x, TRASH_CAN_COORDINATES[i].y);
      }
      await talk(h, 'vermilion_gym_surge');
      expect(h.inventory.badges, why(h)).toContain('thunder');

      // 4. Saffron Gym: four teleporter pads to SABRINA
      await go(h, 'vermilion_city');
      await cross(h, 'NORTH', 'route_6');
      await go(h, 'route_6_saffron_gate', 'saffron_city', 'saffron_gym',
        'saffron_gym@11,15', 'saffron_gym@15,15', 'saffron_gym@15,5', 'saffron_gym@1,5');
      await talk(h, 'saffron_gym_sabrina');
      expect(h.inventory.badges, why(h)).toContain('marsh');
      await go(h, 'saffron_gym@11,9', 'saffron_gym@1,3', 'saffron_gym@19,3', 'saffron_gym@19,17', 'saffron_city');

      // 5. Celadon Gym: ERIKA
      await go(h, 'route_7_saffron_gate', 'route_7');
      await cross(h, 'WEST', 'celadon_city');
      await useTile(h, 28, 35); // the original Cut tree that opens the way round to the gym
      await go(h, 'celadon_gym');
      await talk(h, 'celadon_gym_erika');
      expect(h.inventory.badges, why(h)).toContain('rainbow');

      // 6. Fuchsia Gym: east through Lavender and down Routes 12-15
      await go(h, 'celadon_city');
      await cross(h, 'EAST', 'route_7');
      await go(h, 'route_7_saffron_gate', 'saffron_city', 'route_8_saffron_gate', 'route_8');
      await cross(h, 'EAST', 'lavender_town');
      await cross(h, 'SOUTH', 'route_12');
      await cross(h, 'SOUTH', 'route_13');
      await cross(h, 'SOUTH', 'route_14');
      await cross(h, 'WEST', 'route_15');
      await go(h, 'route_15_fuchsia_gate', 'fuchsia_city', 'fuchsia_gym');
      await talk(h, 'fuchsia_gym_janine');
      expect(h.inventory.badges, why(h)).toContain('soul');

      // 7. Power Plant crisis -> Rocket grunts -> Misty at the Cape -> Cerulean Gym
      await go(h, 'fuchsia_city', 'route_15_fuchsia_gate', 'route_15');
      await cross(h, 'EAST', 'route_14');
      await cross(h, 'NORTH', 'route_13');
      await cross(h, 'NORTH', 'route_12');
      await cross(h, 'NORTH', 'lavender_town');
      await cross(h, 'WEST', 'route_8');
      await go(h, 'route_8_saffron_gate', 'saffron_city', 'route_5_saffron_gate', 'route_5');
      await cross(h, 'NORTH', 'cerulean_city');
      expect(h.getActiveMapNpcs('cerulean_gym').map((n) => n.id)).not.toContain('cerulean_gym_misty');
      // Route 9's only way through from the west is past a Cut tree at (5,8).
      const cutRoute9Tree = async () => {
        if (!h.mapManager.isWalkable(5, 8)) await useTile(h, 5, 8);
      };
      const toPowerPlant = async () => {
        await cross(h, 'EAST', 'route_9');
        await cutRoute9Tree();
        // Surf down the water on the east side, as in the original.
        await cross(h, 'SOUTH', 'route_10_north', (x) => x >= 55);
        await go(h, 'power_plant');
        await talk(h, 'power_plant_manager');
        await go(h, 'route_10_north');
        await cross(h, 'NORTH', 'route_9', (x) => x >= 15);
        await cutRoute9Tree();
        await cross(h, 'WEST', 'cerulean_city');
      };
      await toPowerPlant();
      await go(h, 'cerulean_gym');
      await talk(h, 'cerulean_gym_rocket_grunt');
      await go(h, 'cerulean_city');
      await cross(h, 'NORTH', 'route_24');
      await talk(h, 'route_24_rocket_grunt');
      await cross(h, 'NORTH', 'route_25');
      await talk(h, 'route_25_misty');
      await cross(h, 'SOUTH', 'route_24');
      await cross(h, 'SOUTH', 'cerulean_city');
      await go(h, 'cerulean_gym');
      await talk(h, 'cerulean_gym_misty');
      expect(h.inventory.badges, why(h)).toContain('cascade');
      // The stolen part is in the gym pool; returning it restores Kanto's power.
      await useTile(h, 3, 8);
      await go(h, 'cerulean_city');
      await toPowerPlant();
      expect(h.storyFlags.has('EVENT_RESTORED_POWER_TO_KANTO'), why(h)).toBe(true);

      // 8. EXPN CARD at Lavender, wake SNORLAX, DIGLETT'S CAVE to Route 2 and Pewter Gym
      await cross(h, 'SOUTH', 'route_5');
      await go(h, 'route_5_saffron_gate', 'saffron_city', 'route_8_saffron_gate', 'route_8');
      await cross(h, 'EAST', 'lavender_town');
      await go(h, 'lavender_radio_tower_1f');
      await talk(h, 'lavender_radio_tower_director');
      expect(h.storyFlags.has('has_expn_card'), why(h)).toBe(true);
      await go(h, 'lavender_town');
      await cross(h, 'WEST', 'route_8');
      await go(h, 'route_8_saffron_gate', 'saffron_city', 'route_6_saffron_gate', 'route_6');
      await cross(h, 'SOUTH', 'vermilion_city');
      await talk(h, 'vermilion_city_snorlax');
      expect(h.storyFlags.has('snorlax_cleared'), why(h)).toBe(true);
      await go(h, 'digletts_cave', 'digletts_cave@5,31', 'digletts_cave@3,3', 'route_2');
      await cross(h, 'NORTH', 'pewter_city');
      await go(h, 'pewter_gym');
      await talk(h, 'pewter_gym_brock_0');
      expect(h.inventory.badges, why(h)).toContain('boulder');

      // 9. Cinnabar: meet BLUE, then BLAINE in the Seafoam Islands
      const has = (map: string, id: string) => h.getActiveMapNpcs(map).some((n) => n.id === id);
      expect(has('viridian_gym', 'viridian_gym_blue_0')).toBe(false);
      await go(h, 'pewter_city');
      await cross(h, 'SOUTH', 'route_2');
      await cross(h, 'SOUTH', 'viridian_city');
      await cross(h, 'SOUTH', 'route_1');
      await cross(h, 'SOUTH', 'pallet_town');
      await cross(h, 'SOUTH', 'route_21');
      await cross(h, 'SOUTH', 'cinnabar_island');
      await talk(h, 'cinnabar_island_blue');
      expect(h.storyFlags.has('blue_met_cinnabar'), why(h)).toBe(true);
      await cross(h, 'EAST', 'route_20');
      await go(h, 'seafoam_gym');
      await talk(h, 'seafoam_gym_boy_0');
      expect(h.inventory.badges, why(h)).toContain('volcano');

      // 10. Viridian Gym: BLUE, the eighth Kanto badge
      await go(h, 'route_20');
      expect([h.player.x, h.player.y], 'in front of the gym door, not behind it').toEqual([38, 8]);
      await cross(h, 'WEST', 'cinnabar_island');
      await cross(h, 'NORTH', 'route_21');
      await cross(h, 'NORTH', 'pallet_town');
      await cross(h, 'NORTH', 'route_1');
      await cross(h, 'NORTH', 'viridian_city');
      // PROF.OAK is not satisfied yet, so the way to Mt. Silver is still guarded.
      expect(has('victory_road_gate', 'victory_road_gate_mt_silver_guard')).toBe(true);
      await go(h, 'viridian_gym');
      await talk(h, 'viridian_gym_blue_0');
      for (const badge of ['boulder', 'cascade', 'thunder', 'rainbow', 'soul', 'marsh', 'volcano', 'earth']) {
        expect(h.inventory.badges, why(h)).toContain(badge);
      }
      expect(h.inventory.badges).toHaveLength(16);

      // 11. PROF.OAK opens Mt. Silver
      await go(h, 'viridian_city');
      await cross(h, 'SOUTH', 'route_1');
      await cross(h, 'SOUTH', 'pallet_town');
      await go(h, 'oaks_lab');
      await talk(h, 'oaks_lab_oak');
      expect(h.storyFlags.has('mt_silver_cleared'), why(h)).toBe(true);
      expect(has('victory_road_gate', 'victory_road_gate_mt_silver_guard')).toBe(false);

      // 12. Victory Road Gate -> Route 28 -> Silver Cave -> RED
      await go(h, 'pallet_town');
      await cross(h, 'NORTH', 'route_1');
      await cross(h, 'NORTH', 'viridian_city');
      await cross(h, 'WEST', 'route_22');
      await go(h, 'victory_road_gate', 'route_28');
      await cross(h, 'WEST', 'silver_cave_outside');
      await go(h, 'silver_cave_room_1', 'silver_cave_room_2', 'silver_cave_room_3');
      await talk(h, 'silver_cave_room_3_red_0');
      expect(h.storyFlags.has('red_defeated'), why(h)).toBe(true);
      expect(has('silver_cave_room_3', 'silver_cave_room_3_red_0')).toBe(false);
    } finally {
      vi.useRealTimers();
      randSpy.mockRestore();
    }
  }, 60000);
});

describe('S.S. Aqua gangways', () => {
  // Wednesday: a Vermilion sailing day. Monday: an Olivine one.
  it.each([
    ['vermilion_port', 18, 7, 'EVENT_VERMILION_PORT_SAILOR_AT_GANGWAY'],
    ['olivine_port', 24, 5, 'EVENT_OLIVINE_PORT_SAILOR_AT_GANGWAY'],
  ])('%s: walking off on a sailing day stays ashore; walking down boards', async (port, y, date, gangwayFlag) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, date, 12, 0, 0));
    try {
      const h = createHarness();
      seedAfterHallOfFame(h);
      // Gangway sailor disappears during boarding/disembark in maps__OlivinePort.asm / maps__VermilionPort.asm.
      h.storyFlags.add(gangwayFlag);
      place(h, port, 7, y);
      await h.stepDir('UP');
      await h.stepDir('UP');
      expect([h.mapManager.getCurrentMap()!.id, h.player.x, h.player.y]).toEqual([port, 7, y - 2]);
      await h.stepDir('DOWN');
      expect(h.mapManager.getCurrentMap()!.id).toBe('fast_ship_1f');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Stairs beside a wall fire on the step', () => {
  const open = (m: MapData, x: number, y: number) => [0, 2, 3].includes(m.collisionGrid[y * m.width + x]);

  it('no warp on any map asks for a press that could only come out of a wall', () => {
    const dir = path.resolve(__dirname, '../../public/assets/data/maps');
    const stuck: string[] = [];
    for (const file of fs.readdirSync(dir)) {
      const m = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as MapData;
      for (const w of m.warps || []) {
        const press = MapManager.getRequiredWarpDirection(w, m);
        if (press && !open(m, w.x - DELTA[press][0], w.y - DELTA[press][1])) stuck.push(`${m.id} (${w.x},${w.y}) ${press}`);
      }
    }
    expect(stuck).toEqual([]);
  });

  it.each([
    ['fast_ship_1f', 30, 14, 'fast_ship_b1f'],
    ['victory_road', 1, 35, 'victory_road'],
  ])('%s (%i,%i) carries the player off on a plain step', async (mapId, x, y, target) => {
    const h = createHarness();
    const m = h.mapManager.getMap(mapId)!;
    const from = DIRS.find((d) => open(m, x - DELTA[d][0], y - DELTA[d][1]))!;
    place(h, mapId, x - DELTA[from][0], y - DELTA[from][1]);
    // Victory Road turns away anyone without the Johto badges.
    h.inventory.badges = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];
    await h.stepDir(from);
    const warp = m.warps!.find((w) => w.x === x && w.y === y)!;
    expect([h.mapManager.getCurrentMap()!.id, h.player.x, h.player.y]).toEqual([target, warp.targetX, warp.targetY]);
  });
});
