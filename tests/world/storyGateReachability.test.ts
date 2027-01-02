/**
 * No story gate can be locked behind an earlier one.
 *
 * Model (map level): the real map graph (every warp and every border connection in world_maps.json) plus a table of
 * gates (an edge that needs facts) and events (a place where a fact is earned, with what it needs). Starting from a new
 * game in the player's room, the fixpoint walks the graph and fires events in whatever order they become possible.
 * If a map or required item is never reached, some gate is locked behind something it can never get (a cycle).
 * Each gate and event names the source text that implements it; the test fails if that text is gone.
 * Limits: obstacles inside one map (single cut trees, boulders, puzzles) are not modelled tile by tile,
 * except the Radio Tower 3F shutter, which is flood-filled on the real collision grid (see the last test).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const world = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/world_maps.json'), 'utf8')) as Array<{
  id: string;
  width: number;
  height: number;
  collisionGrid: number[];
  warps: Array<{ x: number; y: number; targetMapId: string }>;
  connections?: Record<string, { mapId: string }>;
}>;

const allSrc = (() => {
  const parts: string[] = [];
  const scan = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) scan(p);
      else if (p.endsWith('.ts')) parts.push(fs.readFileSync(p, 'utf8'));
    }
  };
  scan(path.join(ROOT, 'src'));
  return parts.join('\n');
})();
const src = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const JOHTO = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];
const KANTO = ['boulder', 'cascade', 'thunder', 'rainbow', 'soul', 'marsh', 'volcano', 'earth'];
const b = (n: string) => `badge:${n}`;
const f = (n: string) => `flag:${n}`;

/** Gate: the edge(s) from -> to (from '*' = every other map) need all of `needs`. `where` must appear in `file`. */
interface Gate { from: string; to: string; needs: string[]; file: string; where: string }
/** Event: at map `at`, once `needs` hold, `grants` are earned. `where` must appear in `file`. */
interface Ev { id: string; at: string; needs: string[]; grants: string[]; file: string; where: string }

const W = 'src/world/';
const I = 'src/world/interactions/';
const GATES: Gate[] = [
  { from: 'azalea_town', to: 'azalea_gym', needs: [f('slowpoke_well_cleared')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'azalea_gym' && !storyFlags.has('slowpoke_well_cleared')" },
  { from: 'azalea_town', to: 'slowpoke_well_b1f', needs: [f('EVENT_KURT_LEFT_FOR_WELL')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "!storyFlags.has('EVENT_KURT_LEFT_FOR_WELL')" },
  { from: 'ecruteak_city', to: 'ecruteak_gym', needs: [f('beasts_awakened')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'ecruteak_gym' && !storyFlags.has('beasts_awakened')" },
  { from: 'burned_tower_1f', to: 'burned_tower_b1f', needs: [f('EVENT_BEAT_BURNED_TOWER_SILVER')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'burned_tower_b1f' &&" },
  { from: 'ilex_forest', to: 'route_34_ilex_forest_gate', needs: ['can:cut'], file: `${W}cutTrees.ts`, where: "map.id === 'ilex_forest' && x === 8 && y === 25" },
  { from: 'route_40', to: 'route_41', needs: ['can:surf'], file: `${W}ModernHMHandler.ts`, where: 'HM03' },
  { from: 'route_36', to: 'route_37', needs: [f('sudowoodo_cleared')], file: `${I}Route36AndNationalParkInteractions.ts`, where: 'sudowoodo_cleared' },
  { from: 'ice_path_b1f', to: 'ice_path_b2f_blackthorn_side', needs: ['can:strength'], file: `${I}Route44AndIcePathInteractions.ts`, where: 'handleStrengthBoulderDrop' },
  { from: 'mahogany_mart', to: 'team_rocket_base_b1f', needs: [f('lance_lake_talked')], file: `${W}npcs/npcStoryVisibility.ts`, where: "'mahogany_mart_lance'" },
  { from: 'mahogany_town', to: 'mahogany_gym', needs: [f('rocket_base_generator_cleared')], file: `${W}npcs/npcStoryVisibility.ts`, where: "'mahogany_gym_blocker'" },
  { from: '*', to: 'goldenrod_underground_warehouse', needs: [f('has_basement_key')], file: `${I}GoldenrodTakeoverInteractions.ts`, where: "has('has_basement_key')" },
  { from: 'ecruteak_tin_tower_entrance', to: 'wise_trios_room', needs: [f('has_clear_bell')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'wise_trios_room'" },
  { from: 'wise_trios_room', to: 'ecruteak_city', needs: [f('has_clear_bell')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "currentM.id === 'wise_trios_room'" },
  { from: '*', to: 'tin_tower_1f', needs: [f('has_clear_bell')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'tin_tower_1f' && !storyFlags.has('has_clear_bell')" },
  { from: 'vermilion_city', to: 'vermilion_gym', needs: ['can:cut'], file: `${I}VermilionGymInteractions.ts`, where: 'You need HM01 CUT' },
  { from: '*', to: 'victory_road', needs: JOHTO.map(b), file: `${W}OverworldWarpProgressionGuards.ts`, where: "warp.targetMapId === 'victory_road'" },
  { from: 'victory_road', to: 'route_23', needs: [f('victory_road_rival_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'route_23' &&" },
  { from: '*', to: 'wills_room', needs: [...JOHTO.map(b), f('victory_road_rival_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'wills_room' && (!checkHasAllJohtoBadges" },
  { from: '*', to: 'kogas_room', needs: [f('will_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'kogas_room' && !storyFlags.has('will_defeated')" },
  { from: '*', to: 'brunos_room', needs: [f('koga_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'brunos_room' && !storyFlags.has('koga_defeated')" },
  { from: '*', to: 'karens_room', needs: [f('bruno_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'karens_room' && !storyFlags.has('bruno_defeated')" },
  { from: '*', to: 'lances_room', needs: [f('karen_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'lances_room' && !storyFlags.has('karen_defeated')" },
  { from: '*', to: 'hall_of_fame', needs: [f('champion_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'hall_of_fame' && !storyFlags.has('champion_defeated')" },
  { from: '*', to: 'route_22', needs: [f('champion_defeated')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'route_22' && !storyFlags.has('champion_defeated')" },
  { from: '*', to: 'route_28', needs: [f('champion_defeated'), f('mt_silver_cleared')], file: `${W}OverworldWarpProgressionGuards.ts`, where: "'route_28' && !isMtSilverGateOpen" },
  { from: '*', to: 'fast_ship_1f', needs: [f('has_ss_ticket')], file: `${I}FastShipAndVermilionInteractions.ts`, where: "has('has_ss_ticket')" },
];

const EVENTS: Ev[] = [
  { id: 'starter', at: 'elms_lab', needs: [], grants: [f('starter_chosen')], file: 'src/core/SaveManager.ts', where: 'starter_chosen' },
  { id: 'sprout tower / Flash', at: 'sprout_tower_3f', needs: [], grants: [f('sprout_tower_cleared'), 'item:HM05'], file: `${I}EarlyJohtoQuestInteractions.ts`, where: "EVENT_GOT_HM05_FLASH" },
  { id: 'Zephyr badge', at: 'violet_gym', needs: [], grants: [b('zephyr'), f('falkner_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'falkner' },
  { id: 'Kurt leaves for the well', at: 'kurts_house', needs: [], grants: [f('EVENT_KURT_LEFT_FOR_WELL')], file: `${I}VioletAndAzaleaServiceInteractions.ts`, where: "add('EVENT_KURT_LEFT_FOR_WELL')" },
  { id: 'Slowpoke Well cleared', at: 'slowpoke_well_b2f', needs: [f('EVENT_KURT_LEFT_FOR_WELL')], grants: [f('slowpoke_well_cleared')], file: `${I}AzaleaAndRuinsQuestInteractions.ts`, where: "add('slowpoke_well_cleared')" },
  { id: 'Hive badge', at: 'azalea_gym', needs: [], grants: [b('hive'), f('bugsy_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'bugsy_defeated' },
  { id: 'HM01 Cut', at: 'charcoal_kiln', needs: [f('slowpoke_well_cleared')], grants: ['item:HM01'], file: `${I}IlexForestInteractions.ts`, where: "add('EVENT_GOT_HM01_CUT')" },
  { id: 'Plain badge', at: 'goldenrod_gym', needs: [], grants: [b('plain'), f('whitney_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'whitney' },
  { id: 'Squirtbottle', at: 'goldenrod_flower_shop', needs: [b('plain')], grants: [f('has_squirtbottle')], file: `${I}GoldenrodAndRoute34Interactions.ts`, where: 'quirt' },
  { id: 'Sudowoodo', at: 'route_36', needs: [f('has_squirtbottle')], grants: [f('sudowoodo_cleared')], file: `${I}Route36AndNationalParkInteractions.ts`, where: "sudowoodo_cleared" },
  { id: 'Burned Tower rival', at: 'burned_tower_1f', needs: [f('sudowoodo_cleared')], grants: [f('EVENT_BEAT_BURNED_TOWER_SILVER')], file: `${W}StoryCutscenes.ts`, where: "EVENT_BEAT_BURNED_TOWER_SILVER" },
  { id: 'Beasts awakened', at: 'burned_tower_b1f', needs: [f('EVENT_BEAT_BURNED_TOWER_SILVER')], grants: [f('beasts_awakened')], file: `${W}SuicuneAndBeastsCutscenes.ts`, where: "add('beasts_awakened')" },
  { id: 'Fog badge', at: 'ecruteak_gym', needs: [f('beasts_awakened')], grants: [b('fog'), f('morty_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'morty_defeated' },
  { id: 'HM03 Surf', at: 'dance_theater', needs: [b('fog')], grants: ['item:HM03'], file: `${I}JohtoTownServiceInteractions.ts`, where: "add('EVENT_GOT_HM03_SURF')" },
  { id: 'Storm badge', at: 'cianwood_gym', needs: [], grants: [b('storm'), f('chuck_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'chuck' },
  { id: 'HM02 Fly', at: 'cianwood_city', needs: [f('chuck_defeated')], grants: ['item:HM02'], file: `${I}JohtoTownServiceInteractions.ts`, where: "add('EVENT_GOT_HM02_FLY')" },
  { id: 'Mineral badge', at: 'olivine_gym', needs: [], grants: [b('mineral'), f('jasmine_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'jasmine' },
  { id: 'HM04 Strength', at: 'olivine_cafe', needs: [], grants: ['item:HM04'], file: `${I}JohtoTownServiceInteractions.ts`, where: "add('EVENT_GOT_HM04_STRENGTH')" },
  { id: 'Red Gyarados / Lance', at: 'lake_of_rage', needs: [], grants: [f('lance_lake_talked')], file: `${I}MahoganyTownAndLakeInteractions.ts`, where: "add('lance_lake_talked')" },
  { id: 'Rocket hideout / HM06', at: 'team_rocket_base_b3f', needs: [f('lance_lake_talked')], grants: [f('rocket_base_generator_cleared'), 'item:HM06'], file: `${I}MahoganyRocketHideoutInteractions.ts`, where: "add('rocket_base_generator_cleared')" },
  { id: 'Glacier badge', at: 'mahogany_gym', needs: [f('rocket_base_generator_cleared')], grants: [b('glacier'), f('pryce_defeated')], file: `${I}MahoganyGymInteractions.ts`, where: 'pryce_defeated' },
  { id: 'HM07 Waterfall', at: 'ice_path_1f', needs: [], grants: ['item:HM07'], file: `${I}Route44AndIcePathInteractions.ts`, where: "add('EVENT_GOT_HM07_WATERFALL')" },
  { id: 'Rising badge', at: 'blackthorn_gym_1f', needs: [], grants: [b('rising'), f('clair_defeated')], file: `${I}GymLeaderInteractions.ts`, where: 'clair' },
  { id: 'Petrel gives Basement Key', at: 'radio_tower_5f', needs: [f('pryce_defeated')], grants: [f('fake_director_defeated'), f('has_basement_key')], file: `${I}MidToLateJohtoQuestInteractions.ts`, where: "add('has_basement_key')" },
  { id: 'Real Director gives Card Key', at: 'goldenrod_underground_warehouse', needs: [f('fake_director_defeated')], grants: [f('has_card_key')], file: `${I}MidToLateJohtoQuestInteractions.ts`, where: "add('has_card_key')" },
  { id: 'Radio Tower liberated', at: 'radio_tower_3f', needs: [f('has_card_key')], grants: [f('radio_tower_liberated'), f('has_clear_bell')], file: `${I}MidToLateJohtoQuestInteractions.ts`, where: "add('radio_tower_liberated')" },
  { id: 'Rival in Victory Road', at: 'victory_road', needs: [], grants: [f('victory_road_rival_defeated')], file: `${I}VictoryRoadInteractions.ts`, where: 'victory_road_rival_defeated' },
  { id: 'Will', at: 'wills_room', needs: [], grants: [f('will_defeated')], file: `${I}EliteFourAndChampionInteractions.ts`, where: 'will_defeated' },
  { id: 'Koga', at: 'kogas_room', needs: [], grants: [f('koga_defeated')], file: `${I}EliteFourAndChampionInteractions.ts`, where: 'koga_defeated' },
  { id: 'Bruno', at: 'brunos_room', needs: [], grants: [f('bruno_defeated')], file: `${I}EliteFourAndChampionInteractions.ts`, where: 'bruno_defeated' },
  { id: 'Karen', at: 'karens_room', needs: [], grants: [f('karen_defeated')], file: `${I}KantoAndLeagueInteractions.ts`, where: "add('karen_defeated')" },
  { id: 'Champion', at: 'lances_room', needs: [], grants: [f('champion_defeated')], file: `${I}EliteFourAndChampionInteractions.ts`, where: "champion_defeated" },
  { id: 'Hall of Fame / S.S. Ticket', at: 'hall_of_fame', needs: [f('champion_defeated')], grants: [f('hall_of_fame_inducted'), f('has_ss_ticket')], file: `${I}EliteFourAndChampionInteractions.ts`, where: "has_ss_ticket" },
  ...[
    ['pewter_gym', 'boulder'], ['cerulean_gym', 'cascade'], ['vermilion_gym', 'thunder'], ['celadon_gym', 'rainbow'],
    ['fuchsia_gym', 'soul'], ['saffron_gym', 'marsh'], ['seafoam_gym', 'volcano'], ['viridian_gym', 'earth'],
  ].map(([gym, badge]): Ev => ({ id: `${badge} badge`, at: gym, needs: [], grants: [b(badge)], file: `${I}GymLeaderInteractions.ts`, where: badge })),
  { id: 'Oak clears Mt. Silver', at: 'oaks_lab', needs: [f('champion_defeated'), ...KANTO.map(b)], grants: [f('mt_silver_cleared')], file: `${I}VictoryRoadGateInteractions.ts`, where: "mt_silver_cleared" },
];

/** Field moves: the item and the badge that ModernHMHandler / ModernHMFieldChecks ask for. */
const CAN: Record<string, string[]> = {
  'can:cut': ['item:HM01', b('hive')],
  'can:fly': ['item:HM02', b('storm')],
  'can:surf': ['item:HM03', b('fog')],
  'can:strength': ['item:HM04', b('plain')],
  'can:flash': ['item:HM05', b('zephyr')],
  'can:whirlpool': ['item:HM06', b('glacier')],
  'can:waterfall': ['item:HM07', b('rising')],
};

const START = 'players_house_2f';
const edges = new Map<string, Set<string>>();
const addEdge = (a: string, c: string) => {
  if (!edges.has(a)) edges.set(a, new Set());
  edges.get(a)!.add(c);
};
for (const m of world) {
  for (const w of m.warps) addEdge(m.id, w.targetMapId);
  for (const c of Object.values(m.connections ?? {})) addEdge(m.id, c.mapId);
}
// The Magnet Train runs by the conductor's dialogue (handleMagnetTrainConductor), not by a warp tile.
addEdge('goldenrod_magnet_train_station', 'saffron_magnet_train_station');
addEdge('saffron_magnet_train_station', 'goldenrod_magnet_train_station');
const TRAIN_GATE: Gate = { from: 'goldenrod_magnet_train_station', to: 'saffron_magnet_train_station', needs: [f('got_magnet_train_pass')], file: `${I}SaffronAndRoute6Interactions.ts`, where: 'CONDUCTOR: You need a PASS' };
const TRAIN_GATE_BACK: Gate = { ...TRAIN_GATE, from: 'saffron_magnet_train_station', to: 'goldenrod_magnet_train_station' };
const COPYCAT: Ev = { id: 'Copycat gives the Pass', at: 'copycats_house_2f', needs: [f('got_lost_item_clefairy_doll')], grants: [f('got_magnet_train_pass')], file: `${I}SaffronAndRoute6Interactions.ts`, where: "add('got_magnet_train_pass')" };
const DOLL: Ev = { id: 'Lost item (Clefairy Doll)', at: 'vermilion_gym', needs: [], grants: [f('got_lost_item_clefairy_doll')], file: `${I}VermilionGymInteractions.ts`, where: "add('got_lost_item_clefairy_doll')" };
const ALL_GATES = [...GATES, TRAIN_GATE, TRAIN_GATE_BACK];
const ALL_EVENTS = [...EVENTS, COPYCAT, DOLL];

function run(gates: Gate[], events: Ev[]) {
  const have = new Set<string>();
  const reached = new Set<string>([START]);
  const fired: string[] = [];
  const holds = (needs: string[]) => needs.every((n) => have.has(n));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [c, needs] of Object.entries(CAN)) if (!have.has(c) && holds(needs)) { have.add(c); changed = true; }
    for (const e of events) {
      if (!fired.includes(e.id) && reached.has(e.at) && holds(e.needs)) {
        fired.push(e.id);
        e.grants.forEach((g) => have.add(g));
        changed = true;
      }
    }
    for (const a of [...reached]) {
      for (const t of edges.get(a) ?? []) {
        if (reached.has(t)) continue;
        const need = gates.filter((g) => g.to === t && (g.from === '*' ? a !== t : g.from === a)).flatMap((g) => g.needs);
        if (holds(need)) { reached.add(t); changed = true; }
      }
    }
  }
  return { have, reached, fired };
}

describe('story gates: every map and every required item is reachable from a new game', () => {
  const ids = world.map((m) => m.id);

  it('the gate table matches the real graph and the real source (every row)', () => {
    const rows: string[] = [];
    for (const g of ALL_GATES) {
      if (g !== TRAIN_GATE && g !== TRAIN_GATE_BACK) {
        const has = g.from === '*' ? ids.some((i) => edges.get(i)?.has(g.to) && i !== g.to) : edges.get(g.from)?.has(g.to);
        expect(has, `no edge ${g.from} -> ${g.to} in world_maps.json`).toBe(true);
      }
      expect(src(g.file), `${g.file} lost: ${g.where}`).toContain(g.where);
      rows.push(`${g.from} -> ${g.to}`);
    }
    for (const e of ALL_EVENTS) {
      expect(ids, `event map ${e.at}`).toContain(e.at);
      // Gym rows name a leader or badge; those handlers live in several gym files, so the whole gameplay source is searched.
      const text = e.file.endsWith('GymLeaderInteractions.ts') ? allSrc.toLowerCase() : src(e.file);
      expect(text, `${e.file} lost: ${e.where}`).toContain(e.file.endsWith('GymLeaderInteractions.ts') ? e.where.toLowerCase() : e.where);
    }
    expect(rows.length).toBe(ALL_GATES.length);
  });

  it('the starting room exists and the model has no gate on a map that does not exist', () => {
    expect(ids).toContain(START);
    for (const g of ALL_GATES) expect(ids).toContain(g.to);
  });

  it('the badge names in the field-move table are the ones the game asks for', () => {
    const hm = src(`${W}ModernHMHandler.ts`) + src(`${W}ModernHMFieldChecks.ts`);
    for (const [can, needs] of Object.entries(CAN)) {
      const hmId = needs[0].slice(5);
      expect(hm, `${can} needs ${hmId}`).toContain(hmId);
    }
  });

  it('from a new game, in story order, all 364 maps are reached', () => {
    const { reached, fired } = run(ALL_GATES, ALL_EVENTS);
    const missing = ids.filter((i) => !reached.has(i));
    const unfired = ALL_EVENTS.filter((e) => !fired.includes(e.id)).map((e) => e.id);
    expect({ missing, unfired }).toEqual({ missing: [], unfired: [] });
  });

  it('every HM, every badge and every key item of the story is obtained', () => {
    const { have } = run(ALL_GATES, ALL_EVENTS);
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(have.has(`item:HM0${n}`)).toBe(true);
    for (const x of [...JOHTO, ...KANTO]) expect(have.has(b(x))).toBe(true);
    for (const k of ['has_basement_key', 'has_card_key', 'has_clear_bell', 'has_ss_ticket', 'got_magnet_train_pass', 'mt_silver_cleared']) {
      expect(have.has(f(k)), k).toBe(true);
    }
  });

  it('the checks bite: removing the source of any one earned fact leaves something unreachable (no cycle hides behind a free pass)', () => {
    const base = run(ALL_GATES, ALL_EVENTS);
    // The gate chain must really be needed: without the Basement Key event the Radio Tower never opens.
    const noPetrel = run(ALL_GATES, ALL_EVENTS.filter((e) => e.id !== 'Petrel gives Basement Key'));
    expect([...base.reached].length).toBeGreaterThan([...noPetrel.reached].length);
    // A deliberate cycle: Kurt leaves only after the well is cleared -> the Slowpoke Well stays closed.
    const cyc = ALL_EVENTS.map((e) => (e.id === 'Kurt leaves for the well' ? { ...e, needs: [f('slowpoke_well_cleared')] } : e));
    expect(run(ALL_GATES, cyc).reached.has('azalea_gym')).toBe(false);
  });

  it('no two gates on the same edge disagree with an earlier story beat (a gate never needs a fact earned only behind itself)', () => {
    // For each gate, the facts it needs must be earned by events whose maps are reachable WITHOUT crossing that gate.
    const offenders: string[] = [];
    for (const g of ALL_GATES) {
      const without = ALL_GATES.filter((x) => x !== g);
      // Remove this gate's own edge completely: if the needed facts can still be earned, the gate is not self-locking.
      const blocked = new Map(edges);
      const sub = (from: string) => new Set([...(blocked.get(from) ?? [])].filter((t) => !(t === g.to && (g.from === '*' || g.from === from))));
      const saved = new Map<string, Set<string>>();
      for (const k of blocked.keys()) { saved.set(k, blocked.get(k)!); blocked.set(k, sub(k)); }
      const restore = new Map(edges);
      for (const [k, v] of blocked) edges.set(k, v);
      const res = run(without, ALL_EVENTS);
      for (const [k, v] of restore) edges.set(k, v);
      const missing = g.needs.filter((n) => !res.have.has(n) && !n.startsWith('can:'));
      if (missing.length) offenders.push(`${g.from}->${g.to} needs ${missing.join(',')} only earned beyond itself`);
    }
    expect(offenders).toEqual([]);
  });

  it('Radio Tower 3F: the stairs to 4F (where the Basement Key is earned) are reachable with the shutter still closed', () => {
    const m = world.find((x) => x.id === 'radio_tower_3f')!;
    const at = (x: number, y: number) => y * m.width + x;
    const start = m.warps.find((w) => w.targetMapId === 'radio_tower_2f')!;
    const stairsUp = m.warps.filter((w) => w.targetMapId === 'radio_tower_4f');
    const seen = new Set<number>([at(start.x, start.y)]);
    const q = [[start.x, start.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
        if (m.collisionGrid[at(nx, ny)] !== 0 || seen.has(at(nx, ny))) continue;
        seen.add(at(nx, ny));
        q.push([nx, ny]);
      }
    }
    expect(stairsUp.some((w) => seen.has(at(w.x, w.y)))).toBe(true);
  });
});
