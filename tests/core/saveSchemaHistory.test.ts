import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { SaveManager, LEGACY_STORAGE_KEYS } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { signSaveData } from '../../src/core/SaveIntegrity';
import { MapManager } from '../../src/world/MapManager';
import { BoxManager, StorageManager } from '../../src/world/StorageManager';
import { MissionManager } from '../../src/world/MissionManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { GameClock } from '../../src/core/GameClock';
import type { GameOptions, MapData, PokemonInstance } from '../../src/types/game';

/**
 * Oldest 5 distinct SaveData schemas reconstructed from git history of src/core/SaveManager.ts:
 *   schema1  f9cb819 (2026-10-18)  original slice: no name/gender/options/flags, flat `box`
 *   schema2  72b7695 (2026-10-24)  profile era: name/gender/flags/options/items/berries/keyItems, flat `box`
 *   schema3  524cb37 (2026-10-30)  caught-species era: adds `caughtSpecies` and 14-box `storage`, no `visitedMaps`/`trainerId`
 *   schema4  770cf81 (2026-10-31)  visited-maps era: adds `visitedMaps`, no `trainerId`
 *   schema5  82f0861 (2026-12-22)  trainer-id era: adds `player.trainerId`, no `digWarp`/`lastVisitedPokecenter`/`pokerusDay`
 */
const FIXTURE_DIR = path.resolve(__dirname, '../fixtures/saves-history');
const MAP_DIR = path.resolve(__dirname, '../../public/assets/data/maps');
const loadMap = (id: string): MapData => JSON.parse(fs.readFileSync(path.join(MAP_DIR, `${id}.json`), 'utf8'));
const readFixture = (name: string) => fs.readFileSync(path.join(FIXTURE_DIR, `${name}.json`), 'utf8');

interface SchemaExpectation {
  name: string;
  commit: string;
  mapId: string;
  x: number;
  y: number;
  badges: string[];
  money: number;
  party: Array<[string, number]>;
  boxed: string[];
  balls: Record<string, number>;
  items: Record<string, number>;
  berries: Record<string, number>;
  keyItems: string[];
  tms: string[];
  flags: string[];
  defeated: string[];
  trainerId?: number;
  expectedName: string;
  expectedGender: 'BOY' | 'GIRL';
  visitedMapsMustContain: string[];
}

const SCHEMAS: SchemaExpectation[] = [
  {
    name: 'schema1-f9cb819-original-slice',
    commit: 'f9cb819',
    mapId: 'violet_city',
    x: 6,
    y: 3,
    badges: ['zephyr'],
    money: 1234,
    party: [['cyndaquil', 12], ['pidgey', 7]],
    boxed: ['hooh', 'rattata'],
    balls: { 'poke-ball': 5, 'great-ball': 2 },
    items: {},
    berries: {},
    keyItems: [],
    tms: ['TM01', 'TM31'],
    flags: ['starter_chosen', 'starter_cyndaquil'],
    defeated: ['bug_catcher_wade', 'youngster_joey'],
    expectedName: 'GOLD',
    expectedGender: 'BOY',
    visitedMapsMustContain: ['new_bark_town', 'violet_city'],
  },
  {
    name: 'schema2-72b7695-profile-era',
    commit: '72b7695',
    mapId: 'azalea_town',
    x: 6,
    y: 3,
    badges: ['zephyr', 'hive'],
    money: 9000,
    party: [['totodile', 18], ['hoothoot', 9]],
    boxed: ['sentret'],
    balls: { 'poke-ball': 10 },
    items: { potion: 3, antidote: 1 },
    berries: { oran: 2 },
    keyItems: ['bicycle'],
    tms: ['HM01', 'TM01'],
    flags: ['starter_chosen', 'starter_totodile', 'falkner_defeated', 'bugsy_defeated'],
    defeated: ['bugsy', 'falkner', 'youngster_joey'],
    expectedName: 'KRIS',
    expectedGender: 'GIRL',
    visitedMapsMustContain: ['new_bark_town', 'violet_city', 'azalea_town'],
  },
  {
    name: 'schema3-524cb37-caught-species-era',
    commit: '524cb37',
    mapId: 'goldenrod_city',
    x: 15,
    y: 15,
    badges: ['zephyr', 'hive', 'plain'],
    money: 14200,
    party: [['quilava', 30], ['noctowl', 25], ['pikachu', 20]],
    boxed: ['geodude', 'mareep'],
    balls: { 'poke-ball': 20, 'ultra-ball': 4 },
    items: { 'super-potion': 6 },
    berries: {},
    keyItems: ['bicycle', 'old-rod'],
    tms: ['HM01', 'HM05', 'TM01', 'TM04'],
    flags: ['starter_chosen', 'starter_cyndaquil', 'falkner_defeated', 'bugsy_defeated', 'whitney_defeated'],
    defeated: ['bugsy', 'falkner', 'whitney', 'youngster_joey'],
    expectedName: 'ETHAN',
    expectedGender: 'BOY',
    visitedMapsMustContain: ['new_bark_town', 'violet_city', 'azalea_town', 'goldenrod_city'],
  },
  {
    name: 'schema4-770cf81-visited-maps-era',
    commit: '770cf81',
    mapId: 'ecruteak_city',
    x: 9,
    y: 3,
    badges: ['zephyr', 'hive', 'plain', 'fog'],
    money: 25000,
    party: [['quilava', 30], ['noctowl', 25], ['pikachu', 20]],
    boxed: ['geodude', 'mareep'],
    balls: { 'poke-ball': 20, 'ultra-ball': 4 },
    items: { 'super-potion': 6 },
    berries: {},
    keyItems: ['bicycle', 'old-rod'],
    tms: ['HM01', 'HM05', 'TM01', 'TM04'],
    flags: ['starter_chosen', 'starter_cyndaquil', 'whitney_defeated', 'morty_defeated', 'sprout_tower_cleared'],
    defeated: ['bugsy', 'falkner', 'morty', 'whitney', 'youngster_joey'],
    expectedName: 'ETHAN',
    expectedGender: 'BOY',
    visitedMapsMustContain: ['new_bark_town', 'violet_city', 'azalea_town', 'goldenrod_city', 'ecruteak_city'],
  },
  {
    name: 'schema5-82f0861-trainer-id-era',
    commit: '82f0861',
    mapId: 'olivine_city',
    x: 13,
    y: 21,
    badges: ['zephyr', 'hive', 'plain', 'fog', 'storm'],
    money: 31000,
    party: [['quilava', 30], ['noctowl', 25], ['pikachu', 20]],
    boxed: ['geodude', 'mareep'],
    balls: { 'poke-ball': 20, 'ultra-ball': 4 },
    items: { 'super-potion': 6 },
    berries: {},
    keyItems: ['bicycle', 'old-rod'],
    tms: ['HM01', 'HM05', 'TM01', 'TM04'],
    flags: ['starter_chosen', 'starter_cyndaquil', 'falkner_defeated', 'bugsy_defeated', 'whitney_defeated', 'morty_defeated', 'chuck_defeated'],
    defeated: ['bugsy', 'chuck', 'falkner', 'morty', 'whitney', 'youngster_joey'],
    trainerId: 12345,
    expectedName: 'ETHAN',
    expectedGender: 'BOY',
    visitedMapsMustContain: ['new_bark_town', 'violet_city', 'azalea_town', 'goldenrod_city', 'ecruteak_city', 'olivine_city'],
  },
];

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

function makeFreshState() {
  return {
    playTimeSeconds: { val: 0 },
    playerName: { val: 'CHRIS' },
    playerGender: { val: 'BOY' as const },
    playerTrainerId: { val: 0 },
    rivalName: { val: 'SILVER' },
    playerParty: [] as PokemonInstance[],
    playerBox: [] as PokemonInstance[],
    boxManager: new BoxManager(),
    gameOptions: SaveManager.getDefaultOptions() as GameOptions,
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [] as string[], tms: [] as string[], money: 3000, badges: [] as string[] },
    defeatedTrainers: new Set<string>(),
    visitedMaps: new Set<string>(),
    storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    overworldItemManager: new OverworldItemManager(),
    missionManager: new MissionManager(),
    gameClock: new GameClock(),
    roamingManager: new RoamingManager(),
  };
}

async function bootRaw(raw: string, slot: string) {
  const ls = fakeLocalStorage();
  ls.setItem(slot, raw);
  vi.stubGlobal('localStorage', ls);
  const manager = new SaveManager();
  const save = await manager.loadGame();
  const repairs = manager.getLastLoadRepairs();
  if (!save) return { save: null, repairs, manager };

  const state = makeFreshState();
  const loc = SaveManager.hydrateGameState(save, state);
  const mapManager = new MapManager();
  const target = loadMap(loc.mapId);
  for (const link of Object.values(target.connections ?? {})) {
    if (link?.mapId) mapManager.registerMap(loadMap(link.mapId));
  }
  mapManager.registerMap(target);
  mapManager.registerMap(loadMap('new_bark_town'));
  const player = { x: loc.x, y: loc.y, targetX: loc.x, targetY: loc.y, renderX: loc.x, renderY: loc.y };
  const spawn = SaveStateReconciler.resolveBootInitialMap(mapManager, player, loc.mapId, loc.x, loc.y, repairs, state.storyFlags);
  return { save, state, loc, spawn, mapManager, repairs, manager };
}

describe('oldest 5 historical save schemas load cleanly through the real boot path', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('contains exactly the 5 distinct historical schemas in ascending order', () => {
    const files = fs.readdirSync(FIXTURE_DIR).filter((f) => f.endsWith('.json')).sort();
    expect(files).toEqual(SCHEMAS.map((s) => `${s.name}.json`).sort());

    const s1 = JSON.parse(readFixture('schema1-f9cb819-original-slice'));
    const s2 = JSON.parse(readFixture('schema2-72b7695-profile-era'));
    const s3 = JSON.parse(readFixture('schema3-524cb37-caught-species-era'));
    const s4 = JSON.parse(readFixture('schema4-770cf81-visited-maps-era'));
    const s5 = JSON.parse(readFixture('schema5-82f0861-trainer-id-era'));

    expect(s1.player.name).toBeUndefined();
    expect(s2.player.name).toBeDefined();
    expect(s2.caughtSpecies).toBeUndefined();
    expect(s3.caughtSpecies).toBeDefined();
    expect(s3.visitedMaps).toBeUndefined();
    expect(s4.visitedMaps).toBeDefined();
    expect(s4.player.trainerId).toBeUndefined();
    expect(s5.player.trainerId).toBe(12345);
    expect(s5.digWarp).toBeUndefined();
    expect(s5.lastVisitedPokecenter).toBeUndefined();
    expect(s5.pokerusDay).toBeUndefined();
  });

  for (const schema of SCHEMAS) {
    it(`${schema.name} (${schema.commit}): preserves party/bag/badges/flags, defaults missing keys, lands on walkable tile`, async () => {
      const result = await bootRaw(readFixture(schema.name), LEGACY_STORAGE_KEYS[0]);
      expect(result.save).not.toBeNull();
      const { save, state, loc, spawn, mapManager, repairs } = result as Required<typeof result> & {
        save: NonNullable<typeof result.save>;
      };

      expect(repairs).toEqual([]);
      expect(spawn.initialMapId).toBe(schema.mapId);
      expect([spawn.initialPlayerX, spawn.initialPlayerY]).toEqual([schema.x, schema.y]);
      expect(mapManager.isWalkable(spawn.initialPlayerX, spawn.initialPlayerY)).toBe(true);

      // Party & boxed Pokémon
      expect(state.playerParty.map((p) => [p.speciesId, p.level])).toEqual(schema.party);
      const boxed = StorageManager.flattenStorage(state.boxManager.getState()).map((p) => p.speciesId).sort();
      expect(boxed).toEqual(schema.boxed);

      // Bag, badges, money
      expect(state.inventory.badges).toEqual(schema.badges);
      expect(state.inventory.money).toBe(schema.money);
      expect(state.inventory.balls).toEqual(schema.balls);
      expect(state.inventory.items).toEqual(schema.items);
      expect(state.inventory.berries).toEqual(schema.berries);
      expect(state.inventory.keyItems).toEqual(schema.keyItems);
      expect([...state.inventory.tms].sort()).toEqual(schema.tms);

      // Flags & defeated trainers
      for (const flag of schema.flags) {
        expect(state.storyFlags.has(flag)).toBe(true);
      }
      expect([...state.defeatedTrainers].sort()).toEqual(schema.defeated);

      // Missing keys defaulted
      expect(state.playerName.val).toBe(schema.expectedName);
      expect(state.playerGender.val).toBe(schema.expectedGender);
      expect(save.storage!.boxes).toHaveLength(StorageManager.TOTAL_BOXES);
      expect(save.box).toBeUndefined();
      expect(loc.lastVisitedPokecenter).toEqual({ mapId: 'new_bark_town', x: 13, y: 6 });

      const defaultOpts = SaveManager.getDefaultOptions();
      for (const key of Object.keys(defaultOpts)) {
        expect(save.options).toHaveProperty(key);
        expect(state.gameOptions).toHaveProperty(key);
      }

      if (schema.trainerId !== undefined) {
        expect(state.playerTrainerId.val).toBe(schema.trainerId);
      } else {
        expect(Number.isInteger(state.playerTrainerId.val)).toBe(true);
        expect(state.playerTrainerId.val).toBeGreaterThanOrEqual(0);
        expect(state.playerTrainerId.val).toBeLessThanOrEqual(65535);
        expect(save.player.trainerId).toBe(state.playerTrainerId.val);
      }

      for (const mapId of schema.visitedMapsMustContain) {
        expect(state.visitedMaps.has(mapId)).toBe(true);
      }
      for (const [species] of schema.party) {
        expect(state.seenSpecies.has(species)).toBe(true);
        expect(state.caughtSpecies.has(species)).toBe(true);
      }
    });
  }

  it('imports a signed envelope containing the oldest schema (schema1) cleanly', async () => {
    const ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls);
    const manager = new SaveManager();
    const s1 = JSON.parse(readFixture('schema1-f9cb819-original-slice'));
    const envelope = await signSaveData(s1);
    const ok = await manager.importSaveJson(JSON.stringify(envelope));
    expect(ok).toBe(true);

    const loaded = await new SaveManager().loadGame();
    expect(loaded).not.toBeNull();
    expect(loaded!.party.map((p) => [p.speciesId, p.level])).toEqual([['cyndaquil', 12], ['pidgey', 7]]);
    expect(loaded!.storage!.boxes).toHaveLength(StorageManager.TOTAL_BOXES);
    expect(loaded!.box).toBeUndefined();
    expect(loaded!.player.badges).toEqual(['zephyr']);
    expect(loaded!.storyFlags).toEqual(expect.arrayContaining(['starter_chosen', 'starter_cyndaquil']));
  });

  it('handles empty saves (missing key, "", "{}", "null") without crashing', async () => {
    for (const raw of [undefined, '', '{}', 'null']) {
      const ls = fakeLocalStorage();
      if (raw !== undefined) ls.setItem(LEGACY_STORAGE_KEYS[0], raw);
      vi.stubGlobal('localStorage', ls);
      const manager = new SaveManager();
      expect(await manager.loadGame()).toBeNull();
      expect(await manager.getSavePreview()).toBeNull();
    }
  });

  it('handles corrupt saves cleanly without crashing and records corrupt_save_discarded', async () => {
    for (const raw of ['{not valid json', '{"player": {"name": "GOLD"', '{"player":"invalid"}']) {
      const result = await bootRaw(raw, LEGACY_STORAGE_KEYS[0]);
      expect(result.save).toBeNull();
      expect(result.repairs).toContain('corrupt_save_discarded');
    }
  });

  it('loads a save with unknown keys without crashing, preserves core data, and strips unknown option keys', async () => {
    const base = JSON.parse(readFixture('schema5-82f0861-trainer-id-era'));
    base.futureTopLevelFlag = { enabled: true, version: 99 };
    base.legacyObsoleteArray = [1, 2, 3];
    base.player.futureBadgeRank = 'platinum';
    base.inventory.futurePocket = { 'magic-wand': 4 };
    base.options.futureExperimentalToggle = true;
    base.party[0].futureRibbon = 'champ-2099';

    const result = await bootRaw(JSON.stringify(base), LEGACY_STORAGE_KEYS[0]);
    expect(result.save).not.toBeNull();
    const { save, state, repairs } = result as Required<typeof result> & {
      save: NonNullable<typeof result.save>;
    };

    expect(repairs).toEqual([]);
    expect(state.playerParty.map((p) => [p.speciesId, p.level])).toEqual([
      ['quilava', 30],
      ['noctowl', 25],
      ['pikachu', 20],
    ]);
    expect(state.inventory.badges).toEqual(['zephyr', 'hive', 'plain', 'fog', 'storm']);
    expect(state.inventory.money).toBe(31000);
    expect(state.inventory.balls).toEqual({ 'poke-ball': 20, 'ultra-ball': 4 });
    expect(state.storyFlags.has('chuck_defeated')).toBe(true);
    expect((save.options as Record<string, unknown>).futureExperimentalToggle).toBeUndefined();
    expect(await result.manager.getSavePreview()).not.toBeNull();
  });
});
