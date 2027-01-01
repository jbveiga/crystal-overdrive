/**
 * @fileoverview Pure story-flag NPC visibility and single-presence rules.
 * @module world/npcs/npcStoryVisibility
 * @role Story-flag NPC activation evaluator extracted from npcShared.ts
 * @exports isNpcActiveForStoryFlags
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-115: Early Game & Violet Visibility | L116-225: Rocket Base & Radio Tower | L226-387: Beasts, Tin Tower & Kanto
 */

import { isRockBroken } from '../brokenRocks';
import type { TimeOfDay } from '../../core/GameClock';

// Unset (headless code, tests): time-gated people are not filtered.
let timeOfDayProvider: (() => TimeOfDay) | null = null;

/** main.ts points this at the game clock; maps re-read it on entry (resetMapNpcsToOrigin). */
export function setNpcTimeOfDayProvider(provider: (() => TimeOfDay) | null): void {
  timeOfDayProvider = provider;
}

// data/maps/maps' object_event time field (MountMoonGiftShop.asm): each person exists in one period only.
export const NPC_TIME_OF_DAY: Readonly<Record<string, TimeOfDay>> = {
  mount_moon_gift_shop_gramps_0: 'MORNING',
  mount_moon_gift_shop_lass_2: 'MORNING',
  mount_moon_gift_shop_gramps_1: 'DAY',
  mount_moon_gift_shop_lass_3: 'DAY',
};

/**
 * Enforces single-presence rules so moving NPCs (e.g., Guide Gent, Kurt) are never
 * present in two locations simultaneously.
 */
export function isNpcActiveForStoryFlags(
  npcId: string,
  storyFlags: ReadonlySet<string> = new Set(),
  isFriday?: boolean
): boolean {
  if (isRockBroken(npcId)) {
    return false;
  }

  const activeTime = NPC_TIME_OF_DAY[npcId];
  if (activeTime && timeOfDayProvider && activeTime !== timeOfDayProvider()) return false;

  // Appears only with that visit's Clefairy dance (MountMoonCutscenes).
  if (npcId === 'mount_moon_square_rock_1') return !storyFlags.has('EVENT_MT_MOON_SQUARE_ROCK');

  // Goldenrod Move Tutor: one person, outside or inside the Game Corner (syncMoveTutorPresence).
  if (npcId === 'goldenrod_city_move_tutor') return storyFlags.has('EVENT_GOLDENROD_MOVE_TUTOR_OUTSIDE');
  if (npcId === 'goldenrod_game_corner_move_tutor') return !storyFlags.has('EVENT_GOLDENROD_MOVE_TUTOR_OUTSIDE');

  if (npcId === 'union_cave_lapras') {
    const friday =
      isFriday !== undefined ? isFriday : storyFlags.has('FORCE_FRIDAY') || new Date().getDay() === 5;
    return (
      friday &&
      !storyFlags.has('defeated_lapras_union_cave') &&
      !storyFlags.has('caught_lapras')
    );
  }

  const hasMapCard =
    storyFlags.has('has_map_card') ||
    storyFlags.has('HAS_MAP_CARD') ||
    storyFlags.has('EVENT_GUIDE_GENT_IN_HIS_HOUSE');

  // Guide Gent (Mission S02): Outside in Cherrygrove City BEFORE Map Card; inside his house AFTER Map Card
  if (npcId === 'cg_guide_gent') return !hasMapCard;
  if (npcId === 'house_guide_gent') return hasMapCard;

  // New Bark Town Rival peeking into Elm's Lab window: only before receiving Mystery Egg
  if (npcId === 'nbt_rival') return (
      !storyFlags.has('HAS_MYSTERY_EGG') &&
      !storyFlags.has('mystery_egg_received') &&
      !storyFlags.has('rival_1_defeated') &&
      !storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED') &&
      !storyFlags.has('EVENT_RIVAL_NAMED')
    );

  // Mr. Pokémon's House: Prof. Oak departs after granting the Pokédex
  if (npcId === 'prof_oak_npc') return !storyFlags.has('HAS_MYSTERY_EGG') && !storyFlags.has('HAS_POKEDEX');

  // Prof. Elm's Lab Police Officer: Strictly present ONLY after Cherrygrove Rival battle and BEFORE naming Rival
  if (npcId === 'lab_police_officer') return (
      storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED') &&
      !storyFlags.has('EVENT_RIVAL_NAMED')
    );

  // Kurt (Mission M03): Strictly in one place at one time:
  // 1) Before EVENT_KURT_LEFT_FOR_WELL -> inside Kurt's House (kurt_house_kurt)
  // 2) After EVENT_KURT_LEFT_FOR_WELL & before slowpoke_well_cleared -> inside Slowpoke Well B1F (well_kurt)
  // 3) After slowpoke_well_cleared -> back inside Kurt's House (kurt_house_kurt)
  const isWellCleared =
    storyFlags.has('slowpoke_well_cleared') ||
    storyFlags.has('cleared_slowpoke_well') ||
    storyFlags.has('EVENT_CLEARED_SLOWPOKE_WELL');
  const kurtInWell = storyFlags.has('EVENT_KURT_LEFT_FOR_WELL') && !isWellCleared;

  if (npcId === 'azalea_kurt') return false;
  if (npcId === 'kurt_house_kurt') return !kurtInWell;
  if (npcId === 'well_kurt') return kurtInWell;

  // Azalea Town & Slowpoke Well Rocket Siege lifecycle
  if (npcId === 'azalea_well_grunt') return !storyFlags.has('EVENT_KURT_LEFT_FOR_WELL') && !isWellCleared;
  if (npcId === 'azalea_gym_grunt') return !isWellCleared;
  if (
    npcId === 'rocket_grunt_1' ||
    npcId === 'rocket_grunt_2' ||
    npcId === 'rocket_grunt_3' ||
    npcId === 'executive_proton'
  ) {
    return !isWellCleared;
  }
  if (npcId === 'azalea_slowpoke' || npcId === 'azalea_slowpoke_2') return isWellCleared;

  // Charcoal Kiln & Ilex Forest Farfetch'd lifecycle
  // Matches engine__events__std_scripts.asm:485-487, maps__SlowpokeWellB1F.asm:59-62,
  // maps__IlexForest.asm:306,357-362, and maps__CharcoalKiln.asm:164-166.
  const isFarfetchdReturned =
    storyFlags.has('has_hm01_cut') || storyFlags.has('EVENT_GOT_HM01_CUT');
  const isFarfetchdHerded =
    storyFlags.has('EVENT_HERDED_FARFETCHD') || storyFlags.has('forest_farfetchd_herded');
  if (npcId === 'kiln_apprentice' || npcId === 'kiln_farfetchd') {
    return isFarfetchdReturned || !isWellCleared;
  }
  if (npcId === 'kiln_boss') {
    return isFarfetchdReturned || !isFarfetchdHerded;
  }
  if (npcId === 'forest_farfetchd' || npcId === 'forest_apprentice' || npcId === 'cut_master') {
    return !isFarfetchdReturned;
  }

  // Route 30 west fork battling youngster (blocks path to Route 31 until Mystery Egg is delivered; ElmsLab.asm:341-345)
  if (npcId === 'r30_battle_youngster' || npcId.startsWith('r30_battle_monster_')) {
    const cleared =
      storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM') ||
      storyFlags.has('EVENT_ROUTE_30_BATTLE');
    // Save safety: players who are already past Route 30 are never blocked
    const alreadyPast =
      storyFlags.has('route_31_entered') ||
      storyFlags.has('route_32_entered') ||
      storyFlags.has('falkner_defeated') ||
      storyFlags.has('bugsy_defeated') ||
      storyFlags.has('slowpoke_well_cleared') ||
      storyFlags.has('EVENT_CLEARED_SLOWPOKE_WELL');
    return !cleared && !alreadyPast;
  }

  // EVENT_GOLDENROD_CITY_CIVILIANS: the original townspeople hide during the Rocket takeover
  if (npcId.startsWith('origciv_')) return !(storyFlags.has('pryce_defeated') && !storyFlags.has('radio_tower_liberated'));
  if (npcId === 'goldenrod_rocket_scout') return !storyFlags.has('radio_tower_liberated');
  // EVENT_RUINS_OF_ALPH_INNER_CHAMBER_TOURISTS is set by the four puzzle chambers
  if (npcId.startsWith('ruins_tourist_')) {
    return !(
      storyFlags.has('EVENT_SOLVED_KABUTO_PUZZLE') ||
      storyFlags.has('EVENT_SOLVED_OMANYTE_PUZZLE') ||
      storyFlags.has('EVENT_SOLVED_AERODACTYL_PUZZLE') ||
      storyFlags.has('EVENT_SOLVED_HO_OH_PUZZLE')
    );
  }

  // Goldenrod Dept Store Roof: twin & super nerd leave during bargain sales (maps__GoldenrodDeptStoreRoof.asm)
  if (npcId === 'roof_twin' || npcId === 'roof_super_nerd') {
    return !storyFlags.has('EVENT_GOLDENROD_SALE_ON');
  }

  // EVENT_RADIO_TOWER_BLACKBELT_BLOCKS_STAIRS (engine/events/std_scripts.asm:300): set on takeover start
  if (npcId === 'radio_tower_2f_black_belt_blocks_stairs') {
    return !storyFlags.has('pryce_defeated') && !storyFlags.has('radio_tower_liberated');
  }
  // Flags the original scripts clear once and leave cleared
  if (npcId.startsWith('after_tower_')) return storyFlags.has('radio_tower_liberated'); // RadioTower5F
  if (npcId.startsWith('after_well_')) return isWellCleared; // SlowpokeWellB1F
  if (npcId === 'after_beasts_gramps') return storyFlags.has('beasts_awakened') || storyFlags.has('EVENT_RELEASED_THE_BEASTS');
  if (npcId === 'after_egg_neighbor') return storyFlags.has('HAS_MYSTERY_EGG') || storyFlags.has('mystery_egg_received'); // MrPokemonsHouse
  if (npcId === 'after_squirtbottle_floria') return storyFlags.has('EVENT_GOT_SQUIRTBOTTLE') || storyFlags.has('has_squirtbottle');
  if (npcId.startsWith('after_unown_dex_')) return storyFlags.has('ENGINE_UNOWN_DEX') || storyFlags.has('unown_dex_upgraded');
  if (npcId === 'after_puzzle_fisher') {
    return ['KABUTO', 'OMANYTE', 'AERODACTYL', 'HO_OH'].some((p) => storyFlags.has(`EVENT_SOLVED_${p}_PUZZLE`));
  }

  // Mt. Silver Summit: Red vanishes after his defeat
  if (npcId === 'silver_cave_room_3_red_0') return !storyFlags.has('red_defeated');

  // Route 36 Sudowoodo
  if (npcId === 'sudowoodo') return !storyFlags.has('sudowoodo_cleared') && !storyFlags.has('EVENT_FOUGHT_SUDOWOODO');

  // Phase 11: Lake of Rage, Mahogany Town, and Team Rocket Base
  const isRedGyaradosSubdued =
    storyFlags.has('red_gyarados_subdued') ||
    storyFlags.has('EVENT_LAKE_OF_RAGE_RED_GYARADOS') ||
    storyFlags.has('received_exp_share') ||
    storyFlags.has('EVENT_GOT_EXP_SHARE_FROM_MR_POKEMON');
  if (npcId === 'lake_of_rage_red_gyarados') return !isRedGyaradosSubdued;
  if (npcId === 'lake_of_rage_lance') return (
      isRedGyaradosSubdued &&
      !storyFlags.has('lance_lake_talked') &&
      !storyFlags.has('EVENT_DECIDED_TO_HELP_LANCE') &&
      !storyFlags.has('rocket_base_generator_cleared') &&
      !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  // Removed non-original Mahogany grunts (maps__MahoganyTown.asm / maps__MahoganyMart1F.asm)
  if (npcId === 'mahogany_town_rocket_1' || npcId === 'mahogany_mart_rocket') return false;
  if (npcId === 'mahogany_gym_blocker') {
    return (
      !storyFlags.has('EVENT_MAHOGANY_TOWN_POKEFAN_M_BLOCKS_GYM') &&
      !storyFlags.has('rocket_base_generator_cleared') &&
      !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  }
  if (npcId === 'mahogany_rage_candy_bar_salesman') {
    // Original maps__MahoganyTown.asm: hidden by EVENT_MAHOGANY_TOWN_POKEFAN_M_BLOCKS_EAST
    // (set in RadioTowerRocketsScript after Pryce's badge, std_scripts.asm:303).
    return (
      !storyFlags.has('EVENT_MAHOGANY_TOWN_POKEFAN_M_BLOCKS_EAST') &&
      !storyFlags.has('pryce_defeated')
    );
  }
  if (npcId === 'mahogany_town_lass_3' || npcId === 'mahogany_mart_granny_2') {
    // Original maps__MahoganyTown.asm / maps__MahoganyMart1F.asm: EVENT_MAHOGANY_MART_OWNERS.
    // Aligned with src/core/martStock.ts:82 where Granny opens MART_MAHOGANY_2 after Rocket Hideout.
    return (
      storyFlags.has('radio_tower_liberated') ||
      storyFlags.has('rocket_base_generator_cleared') ||
      storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  }
  if (npcId === 'mahogany_mart_lance') return (
      (isRedGyaradosSubdued || storyFlags.has('lance_lake_talked') || storyFlags.has('EVENT_DECIDED_TO_HELP_LANCE')) &&
      !storyFlags.has('rocket_base_generator_cleared') &&
      !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  if (npcId === 'team_rocket_base_b2f_rocket_0') {
    // Hidden from game start per InitializeEvents (EVENT_TEAM_ROCKET_BASE_B2F_GRUNT_WITH_EXECUTIVE)
    // and TeamRocketBaseB2F.asm:102,956; standing at (20,16) permanently blocks the 1-tile corridor to B3F.
    return false;
  }
  if (
    npcId === 'mahogany_mart_pharmacist_0' ||
    npcId === 'mahogany_mart_black_belt_1' ||
    npcId.startsWith('team_rocket_base_b1f_') ||
    npcId === 'team_rocket_base_b3f_rocket_0' ||
    npcId === 'team_rocket_base_b3f_scientist_3' ||
    npcId === 'team_rocket_base_b3f_scientist_4' ||
    npcId === 'team_rocket_base_b3f_rocket_5'
  ) {
    return !storyFlags.has('rocket_base_generator_cleared') && !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT');
  }
  if (npcId === 'team_rocket_base_b2f_lance') return !storyFlags.has('rocket_base_generator_cleared') && !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT');
  if (npcId === 'team_rocket_base_b2f_ariana') return (
      // Hidden at game start per InitializeEventsScript (EVENT_TEAM_ROCKET_BASE_B2F_EXECUTIVE,
      // engine__events__std_scripts.asm:490) and TeamRocketBaseB2F.asm:957; only appears after
      // the transmitter door is opened (RocketBaseBossFScript, TeamRocketBaseB2F.asm:46-119).
      storyFlags.has('EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER') &&
      !storyFlags.has('EVENT_BEAT_ROCKET_EXECUTIVEF_2') &&
      !storyFlags.has('rocket_base_generator_cleared') &&
      !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  if (npcId.startsWith('b3f_electrode_') || npcId.startsWith('b2f_electrode_')) {
    if (storyFlags.has('rocket_base_generator_cleared') || storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')) return false;
    return !storyFlags.has(npcId + '_cleared');
  }
  if (npcId.startsWith('b2f_voltorb_copy_')) {
    if (storyFlags.has('rocket_base_generator_cleared') || storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')) return false;
    return !storyFlags.has(`b2f_electrode_${npcId.slice(-1)}_cleared`);
  }
  if (npcId === 'team_rocket_base_b3f_petrel') return (
      !storyFlags.has('EVENT_BEAT_ROCKET_EXECUTIVEM_4') &&
      !storyFlags.has('rocket_base_generator_cleared') &&
      !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  if (
    npcId === 'team_rocket_base_b3f_murkrow' ||
    npcId === 'team_rocket_base_b3f_grunt_f' ||
    npcId === 'team_rocket_base_b3f_grunt_m'
  ) {
    return (
      !storyFlags.has('rocket_base_generator_cleared') &&
      !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT')
    );
  }
  if (npcId === 'route_43_gate_rocket_1' || npcId === 'route_43_gate_rocket_2') return !storyFlags.has('rocket_base_generator_cleared') && !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT');

  // Radio Tower & Underground Takeover (Act 7)
  // EVENT_RADIO_TOWER_ROCKET_TAKEOVER / EVENT_GOLDENROD_CITY_ROCKET_TAKEOVER objects of the original maps
  // EVENT_TEAM_ROCKET_BASE_POPULATION objects of the original maps
  if (npcId.startsWith('hideout_')) return !storyFlags.has('rocket_base_generator_cleared') && !storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT');
  if (npcId.startsWith('takeover_')) return storyFlags.has('pryce_defeated') && !storyFlags.has('radio_tower_liberated');
  if (npcId === 'petrel_radio_5f') return storyFlags.has('pryce_defeated') && !storyFlags.has('fake_director_defeated');
  if (npcId === 'executive_proton_radio_4f') return storyFlags.has('card_key_obtained') && !storyFlags.has('radio_tower_proton_defeated') && !storyFlags.has('radio_tower_liberated');
  // Blue (11.3): waits on Cinnabar Island, then returns to Viridian Gym after you meet him there
  if (npcId === 'cinnabar_island_blue') return !storyFlags.has('blue_met_cinnabar') && !storyFlags.has('blue_defeated');
  if (npcId === 'viridian_gym_blue_0') return storyFlags.has('blue_met_cinnabar') || storyFlags.has('blue_defeated');
  // Disguise infiltration (7.1): photo-studio operative, 1F guard, Rival unmasking on 2F
  if (npcId === 'rocket_disguise_operative') return storyFlags.has('pryce_defeated') && !storyFlags.has('radio_tower_liberated');
  if (npcId === 'radio_tower_1f_guard') {
    return (
      storyFlags.has('pryce_defeated') &&
      !storyFlags.has('rocket_guard_bluffed') &&
      !storyFlags.has('fake_director_defeated') &&
      !storyFlags.has('EVENT_USED_BASEMENT_KEY') &&
      !storyFlags.has('radio_tower_liberated')
    );
  }
  // Removed from Radio Tower 2F per original maps__RadioTower2F.asm (Goldenrod rival battle is in Underground Switch Room)
  if (npcId === 'rival_radio_2f') return false;
  // Executives Ariana & Archer on 5F (original maps__RadioTower5F.asm:441-442) once the Card Key shutter has been opened
  if (npcId === 'executive_ariana_radio_3f') return storyFlags.has('EVENT_USED_CARD_KEY') && !storyFlags.has('ariana_defeated') && !storyFlags.has('radio_tower_liberated');
  if (npcId === 'archer_radio_3f') return storyFlags.has('EVENT_USED_CARD_KEY') && !storyFlags.has('radio_tower_liberated');
  if (npcId === 'liberated_director_radio_5f' || npcId === 'radio_director') return !storyFlags.has('fake_director_defeated') || storyFlags.has('radio_tower_liberated');
  if (npcId === 'true_director' || npcId === 'real_director_warehouse') return storyFlags.has('fake_director_defeated') && !storyFlags.has('radio_tower_liberated');

  // Seafoam Gym Guide appears only after Blaine is beaten (original maps__SeafoamGym.asm:26 `appear SEAFOAMGYM_GYM_GUIDE`).
  if (npcId === 'seafoam_gym_boy_1') return storyFlags.has('blaine_defeated') || storyFlags.has('EVENT_BEAT_BLAINE');

  // Bill Lifecycle: In Ecruteak Poke Center until spoken to, then returns home to Goldenrod City
  if (npcId === 'bill_cameo') return !storyFlags.has('EVENT_MET_BILL_IN_ECRUTEAK') && !storyFlags.has('met_bill_ecruteak');
  if (npcId === 'goldenrod_bill') return storyFlags.has('EVENT_MET_BILL_IN_ECRUTEAK') || storyFlags.has('met_bill_ecruteak');

  // Burned Tower 1F Rival Silver: despawn once defeated or beasts awaken
  if (npcId === 'silver_burned') {
    return (
      !storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER') &&
      !storyFlags.has('beasts_awakened') &&
      !storyFlags.has('EVENT_RELEASED_THE_BEASTS')
    );
  }

  // Ecruteak Gym Leader Morty: away at Burned Tower until beasts awaken (when active story flags are tracked)
  if (npcId === 'morty' && storyFlags.size > 0) {
    return (
      storyFlags.has('beasts_awakened') ||
      storyFlags.has('EVENT_RELEASED_THE_BEASTS') ||
      storyFlags.has('morty_defeated')
    );
  }

  // Burned Tower B1F Legendary Beasts & 1F Morty/Eusine: despawn once beasts awaken
  if (
    npcId === 'beasts' ||
    npcId === 'burned_raikou' ||
    npcId === 'burned_entei' ||
    npcId === 'morty_burned' ||
    npcId === 'eusine'
  ) {
    return !storyFlags.has('beasts_awakened') && !storyFlags.has('EVENT_RELEASED_THE_BEASTS');
  }

  const isSuicuneResolved =
    storyFlags.has('suicune_caught_or_defeated') ||
    storyFlags.has('EVENT_CAUGHT_SUICUNE') ||
    storyFlags.has('EVENT_FOUGHT_SUICUNE');

  // Route 36 Suicune (Story Arc A)
  if (npcId === 'route_36_suicune') {
    return (
      !isSuicuneResolved &&
      (storyFlags.has('sudowoodo_cleared') || storyFlags.has('EVENT_FOUGHT_SUDOWOODO')) &&
      (storyFlags.has('beasts_awakened') || storyFlags.has('EVENT_RELEASED_THE_BEASTS')) &&
      !storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_36')
    );
  }

  // Cianwood City Suicune & Eusine
  if (npcId === 'cianwood_suicune') return !isSuicuneResolved && !storyFlags.has('EVENT_SAW_SUICUNE_AT_CIANWOOD_CITY');
  if (npcId === 'cianwood_eusine') return !isSuicuneResolved && !storyFlags.has('EVENT_FOUGHT_EUSINE');

  // Route 42 Suicune
  if (npcId === 'route_42_suicune') return !isSuicuneResolved && !storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_42');

  // Vermilion Port Suicune (Story Arc A)
  if (npcId === 'vermilion_port_suicune') return !isSuicuneResolved && !storyFlags.has('EVENT_SAW_SUICUNE_AT_VERMILION_PORT');

  // Olivine Lighthouse 6F & Olivine Gym Jasmine lifecycle
  if (npcId === 'lighthouse_jasmine') return !storyFlags.has('amphy_cured');
  if (npcId === 'leader_jasmine') return storyFlags.has('amphy_cured');

  // Ecruteak Tin Tower Entrance & Wise Trio's Room lifecycle (canonical pokecrystal flags)
  if (npcId === 'tin_tower_entrance_sage_1') {
    if (storyFlags.has('EVENT_RANG_CLEAR_BELL_1')) return false;
    if (isSuicuneResolved || storyFlags.has('EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER')) return false;
    return true;
  }
  if (npcId === 'tin_tower_entrance_sage_2') {
    if (storyFlags.has('EVENT_RANG_CLEAR_BELL_2')) return false;
    if (isSuicuneResolved || storyFlags.has('EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER')) return false;
    return true;
  }
  if (npcId === 'tin_tower_entrance_wandering_sage' || npcId === 'tin_tower_entrance_gramps') {
    return !storyFlags.has('EVENT_ECRUTEAK_TIN_TOWER_ENTRANCE_WANDERING_SAGE');
  }
  if (
    npcId === 'wise_trio_room_sage_1' ||
    npcId === 'wise_trio_room_sage_2' ||
    npcId === 'wise_trio_room_sage_3'
  ) {
    if (isSuicuneResolved) return false;
    if (storyFlags.has('EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER')) return false;
    if (storyFlags.has('has_clear_bell') || storyFlags.has('EVENT_GOT_CLEAR_BELL')) return false;
    return !storyFlags.has('EVENT_WISE_TRIOS_ROOM_WISE_TRIO_1');
  }
  if (
    npcId === 'wise_trio_room_gaku' ||
    npcId === 'wise_trio_room_masa' ||
    npcId === 'wise_trio_room_koji'
  ) {
    if (isSuicuneResolved) return false;
    if (storyFlags.has('EVENT_WISE_TRIOS_ROOM_WISE_TRIO_2')) return false;
    return (
      storyFlags.has('EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER') ||
      storyFlags.has('has_clear_bell') ||
      storyFlags.has('EVENT_GOT_CLEAR_BELL')
    );
  }

  // Tin Tower Suicune Altar, Eusine Cameo & Ho-Oh Roof (Act 8 / Arc A)
  if (npcId === 'suicune_altar') return storyFlags.has('has_clear_bell') && !isSuicuneResolved;
  // TinTower1F.asm .FaceBeasts: Raikou and Entei wait beside Suicune unless the player owns them
  if (npcId === 'tin_tower_1f_raikou') return storyFlags.has('has_clear_bell') && !isSuicuneResolved && !storyFlags.has('caught_raikou');
  if (npcId === 'tin_tower_1f_entei') return storyFlags.has('has_clear_bell') && !isSuicuneResolved && !storyFlags.has('caught_entei');
  if (npcId === 'tin_tower_eusine') return isSuicuneResolved;
  if (npcId === 'tin_tower_1f_sage_4' || npcId === 'tin_tower_1f_sage_6') {
    return isSuicuneResolved;
  }
  if (npcId === 'ho_oh_boss') {
    return (
      !storyFlags.has('ho_oh_defeated') &&
      !storyFlags.has('EVENT_FOUGHT_HO_OH') &&
      !storyFlags.has('EVENT_CAUGHT_HO_OH')
    );
  }

  // Whirl Islands Lugia Chamber (Act 8 / Post-Radio Tower)
  if (npcId === 'whirl_island_lugia') {
    return (
      !storyFlags.has('lugia_defeated') &&
      !storyFlags.has('EVENT_FOUGHT_LUGIA') &&
      !storyFlags.has('EVENT_CAUGHT_LUGIA')
    );
  }

  // Ice Path B1F & B2F Strength Boulders
  if (npcId.startsWith('ice_path_b1f_boulder_')) {
    const num = npcId.split('_').pop();
    return !storyFlags.has(`EVENT_BOULDER_IN_ICE_PATH_${num}`);
  }
  if (npcId.startsWith('ice_path_b2f_boulder_')) {
    const num = npcId.split('_').pop();
    return storyFlags.has(`EVENT_BOULDER_IN_ICE_PATH_${num}`);
  }

  // Blackthorn Gym 2F Strength Boulders (only boulders 1..3 have event flags & fall into holes)
  if (
    npcId === 'blackthorn_gym_2f_boulder_1' ||
    npcId === 'blackthorn_gym_2f_boulder_2' ||
    npcId === 'blackthorn_gym_2f_boulder_3'
  ) {
    const num = npcId.split('_').pop();
    return !storyFlags.has(`EVENT_BOULDER_IN_BLACKTHORN_GYM_${num}`);
  }
  // Blackthorn City door guards: each original event swaps one NPC for its neighbour
  // (maps__BlackthornCity.asm:338-341). Gym: RadioTower5F.asm:112-113. Den: BlackthornGym1F.asm:54-55.
  if (npcId.startsWith('blackthorn_city_super_nerd_') || npcId.startsWith('blackthorn_city_gramps_')) {
    const clairBeaten =
      storyFlags.has('clair_defeated') ||
      storyFlags.has('clair_conceded') ||
      storyFlags.has('has_rising_badge') ||
      storyFlags.has('dragon_elder_quiz_passed');
    if (npcId === 'blackthorn_city_gramps_2') return !clairBeaten;
    if (npcId === 'blackthorn_city_gramps_3') return clairBeaten;
    // Beating Clair implies the tower: covers older saves without a tower flag
    const towerCleared =
      clairBeaten ||
      storyFlags.has('radio_tower_liberated') ||
      storyFlags.has('radio_tower_cleared') ||
      storyFlags.has('EVENT_CLEARED_RADIO_TOWER') ||
      storyFlags.has('TEAM_ROCKET_DISBANDED');
    if (npcId === 'blackthorn_city_super_nerd_0') return !towerCleared;
    if (npcId === 'blackthorn_city_super_nerd_1') return towerCleared;
  }

  // Route 5/6 Underground Path guards leave once Kanto's power is back (PowerPlant.asm:165)
  if (npcId === 'route_5_pokefan_m' || npcId === 'route_6_pokefan_m_0') {
    return !storyFlags.has('EVENT_RESTORED_POWER_TO_KANTO') && !storyFlags.has('power_plant_restored');
  }

  if (npcId === 'dragon_shrine_clair_3') return storyFlags.has('dragon_elder_quiz_passed');

  // Victory Road Rival, Gate Guards & Indigo Plateau Elite Four (Act 9)
  // Gate guards disappear once their passage opens per maps__VictoryRoadGate.asm:118-119
  // (row y=5 is a 1-tile-wide corridor, so leaving them visible permanently blocks Route 22 / Route 28).
  if (npcId === 'victory_road_gate_mt_silver_guard') {
    return !(storyFlags.has('champion_defeated') && storyFlags.has('mt_silver_cleared'));
  }
  if (npcId === 'victory_road_gate_kanto_guard') {
    return !storyFlags.has('champion_defeated');
  }
  if (npcId === 'victory_road_rival') return true;
  if (npcId === 'e4_will') return true;
  if (npcId === 'e4_koga') return true;
  if (npcId === 'e4_bruno') return true;
  if (npcId === 'e4_karen') return true;
  if (npcId === 'champion_lance') return true;

  // Fast Ship S.S. Aqua & Copycat lifecycle
  // Olivine Port & Vermilion Port visibility (maps__OlivinePort.asm:399-405, maps__VermilionPort.asm:313-315)
  const olivineAfterHOF =
    storyFlags.has('EVENT_OLIVINE_PORT_SPRITES_BEFORE_HALL_OF_FAME') ||
    storyFlags.has('hall_of_fame_inducted');
  if (npcId === 'olivine_port_sailor_0') return !storyFlags.has('EVENT_OLIVINE_PORT_SAILOR_AT_GANGWAY');
  if (npcId === 'port_sailor_guard' || npcId === 'port_fisher_1' || npcId === 'port_fisher_2') {
    return !olivineAfterHOF;
  }
  if (
    npcId === 'olivine_port_sailor_2' ||
    npcId === 'olivine_port_youngster_5' ||
    npcId === 'olivine_port_cooltrainer_f_6'
  ) {
    return olivineAfterHOF;
  }
  if (npcId === 'vermilion_port_sailor_0') return !storyFlags.has('EVENT_VERMILION_PORT_SAILOR_AT_GANGWAY');

  // Fast Ship B1F corridor guard pair (maps__FastShipB1F.asm:464-465):
  // Only one of the two sailors is ever visible; default leaves (30,6) open
  // so the corridor between (5,11) and (31,13) is never permanently sealed.
  if (npcId === 'fast_ship_b1f_sailor_0') {
    return storyFlags.has('EVENT_FAST_SHIP_B1F_SAILOR_RIGHT') && !storyFlags.has('EVENT_FAST_SHIP_B1F_SAILOR_LEFT');
  }
  if (npcId === 'fast_ship_b1f_sailor_1') {
    return !storyFlags.has('EVENT_FAST_SHIP_B1F_SAILOR_RIGHT');
  }
  const fastShipArrived =
    storyFlags.has('granddaughter_found') ||
    storyFlags.has('granddaughter_returned') ||
    storyFlags.has('fast_ship_arrived_vermilion');
  if (npcId === 'fast_ship_cabins_se_sse_captains_cabin_gentleman_cabin' || npcId === 'fast_ship_cabins_se_sse_captains_cabin_twin_cabin') return fastShipArrived;
  if (npcId === 'fast_ship_twin_meg' || npcId === 'fast_ship_twin_peg') return !fastShipArrived;
  if (npcId === 'fast_ship_cabins_se_sse_captains_cabin_twin_2' ||npcId === 'fast_ship_1f_gentleman_3') return !fastShipArrived;
  if (npcId === 'copycats_doll') return storyFlags.has('got_magnet_train_pass') || storyFlags.has('copycat_doll_returned') || storyFlags.has('EVENT_RETURNED_LOST_ITEM_TO_COPYCAT');
  // maps__PokemonFanClub.asm: the doll leaves with the Lost Item.
  if (npcId === 'pokemon_fan_club_clefairy_doll') return !storyFlags.has('got_lost_item_clefairy_doll');
  // maps__SaffronMagnetTrainStation.asm: EVENT_SAFFRON_TRAIN_STATION_POPULATION is cleared with the Machine Part.
  if (npcId === 'saffron_train_station_lass' || npcId === 'saffron_train_station_teacher') {
    return storyFlags.has('EVENT_RESTORED_POWER_TO_KANTO') || storyFlags.has('power_plant_restored');
  }

  // Kanto Cut Trees
  if (npcId === 'celadon_city_cut_tree') return !storyFlags.has('celadon_cut_tree_cleared');

  // Kanto Snorlax & Cerulean Questline NPCs
  if (npcId === 'vermilion_city_snorlax') return !storyFlags.has('snorlax_cleared') && !storyFlags.has('EVENT_FOUGHT_SNORLAX');
  if (npcId === 'cerulean_gym_rocket_grunt') {
    return (
      (storyFlags.has('EVENT_LEARNED_ABOUT_MACHINE_PART') ||
        storyFlags.has('power_plant_investigated')) &&
      !storyFlags.has('EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM')
    );
  }
  if (npcId === 'route_24_rocket_grunt') return storyFlags.has('EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM') && !storyFlags.has('EVENT_DEFEATED_ROUTE24_GRUNT');
  if (npcId === 'route_25_misty' || npcId === 'route_25_misty_date') return !storyFlags.has('EVENT_MET_MISTY_AT_CERULEAN_CAPE');
  if (npcId === 'cerulean_gym_misty') return storyFlags.has('EVENT_MET_MISTY_AT_CERULEAN_CAPE');
  if (npcId === 'cerulean_gym_swimmer_diana' || npcId === 'cerulean_gym_swimmer_briana' || npcId === 'cerulean_gym_swimmer_parker') {
    return storyFlags.has('EVENT_MET_MISTY_AT_CERULEAN_CAPE');
  }

  return true;
}
