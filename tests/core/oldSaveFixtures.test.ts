import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { SaveManager, LEGACY_STORAGE_KEYS } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { MapManager } from '../../src/world/MapManager';
import { BoxManager, StorageManager } from '../../src/world/StorageManager';
import { MissionManager } from '../../src/world/MissionManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { GameClock } from '../../src/core/GameClock';
import type { GameOptions, MapData, PokemonInstance } from '../../src/types/game';

/**
 * The save `version` field has always been 1, so the "formats" are the shapes the SaveData
 * interface had over time (git history of src/core/SaveManager.ts):
 *   format1 f9cb819  original slice: no name/gender, flat `box`, no flags, no options
 *   format2 72b7695  profile era: name/gender/flags/options, still a flat `box`, no trainerId
 *   format3 9a460ef  14-box `storage`, trainerId, visitedMaps, caughtSpecies; no dayCare/Pokécenter
 */
const FIXTURE_DIR = path.resolve(__dirname, '../fixtures/saves');
const MAP_DIR = path.resolve(__dirname, '../../public/assets/data/maps');
const loadMap = (id: string): MapData => JSON.parse(fs.readFileSync(path.join(MAP_DIR, `${id}.json`), 'utf8'));
const readFixture = (name: string) => fs.readFileSync(path.join(FIXTURE_DIR, `${name}.json`), 'utf8');

interface Expect {
  mapId: string;
  badges: string[];
  money: number;
  party: Array<[string, number]>;
  boxed: string[];
  balls: Record<string, number>;
  tms: string[];
  flags: string[];
  defeated: string[];
}
const FIXTURES: Array<{ name: string; want: Expect }> = [
  {
    name: 'format1-original-slice',
    want: {
      mapId: 'violet_city', badges: ['zephyr'], money: 1234,
      party: [['cyndaquil', 12], ['pidgey', 7]], boxed: ['rattata', 'hooh'],
      balls: { 'poke-ball': 5, 'great-ball': 2 }, tms: ['TM01', 'TM31'],
      flags: ['starter_chosen', 'starter_cyndaquil'], defeated: ['youngster_joey', 'bug_catcher_wade'],
    },
  },
  {
    name: 'format2-profile-era',
    want: {
      mapId: 'azalea_town', badges: ['zephyr', 'hive'], money: 9000,
      party: [['totodile', 18], ['hoothoot', 9]], boxed: ['sentret'],
      balls: { 'poke-ball': 10 }, tms: ['TM01', 'HM01'],
      flags: ['starter_chosen', 'starter_totodile', 'falkner_defeated', 'bugsy_defeated'], defeated: ['youngster_joey', 'falkner', 'bugsy'],
    },
  },
  {
    name: 'format3-storage-era',
    want: {
      mapId: 'ecruteak_city', badges: ['zephyr', 'hive', 'plain', 'fog'], money: 25000,
      party: [['quilava', 30], ['noctowl', 25], ['pikachu', 20]], boxed: ['geodude', 'mareep'],
      balls: { 'poke-ball': 20, 'ultra-ball': 4 }, tms: ['TM01', 'TM04', 'HM01', 'HM05'],
      flags: ['starter_chosen', 'starter_cyndaquil', 'whitney_defeated', 'morty_defeated', 'sprout_tower_cleared'],
      defeated: ['youngster_joey', 'falkner', 'bugsy', 'whitney', 'morty'],
    },
  },
];
/** Every place an older build could have left the save: each legacy key, plus an unknown key found by the scan. */
const SLOTS = [...LEGACY_STORAGE_KEYS, 'some-old-slot-name'];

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

/** Runs what main.ts bootstrap runs: loadGame, hydrateGameState, then resolveBootInitialMap on real maps. */
async function boot(raw: string, slot: string) {
  const ls = fakeLocalStorage();
  ls.setItem(slot, raw);
  vi.stubGlobal('localStorage', ls);
  const manager = new SaveManager();
  const save = await manager.loadGame();
  expect(save).not.toBeNull();
  const state = {
    playTimeSeconds: { val: 0 }, playerName: { val: 'CHRIS' }, playerGender: { val: 'BOY' as const },
    playerTrainerId: { val: 0 }, rivalName: { val: 'SILVER' },
    playerParty: [] as PokemonInstance[], playerBox: [] as PokemonInstance[],
    boxManager: new BoxManager(), gameOptions: SaveManager.getDefaultOptions() as GameOptions,
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [] as string[], tms: [] as string[], money: 3000, badges: [] as string[] },
    defeatedTrainers: new Set<string>(), visitedMaps: new Set<string>(), storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(), caughtSpecies: new Set<string>(),
    overworldItemManager: new OverworldItemManager(), missionManager: new MissionManager(),
    gameClock: new GameClock(), roamingManager: new RoamingManager(),
  };
  const loc = SaveManager.hydrateGameState(save!, state);
  const mapManager = new MapManager();
  const target = loadMap(loc.mapId);
  for (const link of Object.values(target.connections ?? {})) mapManager.registerMap(loadMap(link!.mapId));
  mapManager.registerMap(target);
  mapManager.registerMap(loadMap('new_bark_town'));
  const player = { x: loc.x, y: loc.y, targetX: loc.x, targetY: loc.y, renderX: loc.x, renderY: loc.y };
  const repairs = manager.getLastLoadRepairs();
  const spawn = SaveStateReconciler.resolveBootInitialMap(mapManager, player, loc.mapId, loc.x, loc.y, repairs, state.storyFlags);
  return { save: save!, state, spawn, mapManager, repairs };
}

describe('old save formats still load through the boot path (AGENTS.md 10.3)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('has one fixture per format and each is a pre-current shape', () => {
    expect(fs.readdirSync(FIXTURE_DIR).filter((f) => f.endsWith('.json')).sort()).toEqual(FIXTURES.map((f) => `${f.name}.json`).sort());
    expect(JSON.parse(readFixture('format1-original-slice')).player.name).toBeUndefined();
    expect(JSON.parse(readFixture('format1-original-slice')).box).toHaveLength(2);
    expect(JSON.parse(readFixture('format2-profile-era')).storage).toBeUndefined();
    expect(JSON.parse(readFixture('format3-storage-era')).dayCare).toBeUndefined();
  });

  for (const { name, want } of FIXTURES) {
    for (const slot of SLOTS) {
      it(`${name} saved under "${slot}": player lands on a walkable tile with party, bag, flags and badges intact`, async () => {
        const { save, state, spawn, mapManager, repairs } = await boot(readFixture(name), slot);

        // Valid map and a tile the player can stand on, with no fallback repair.
        expect(repairs).not.toContain('unknown_map_fallback');
        expect(spawn.initialMapId).toBe(want.mapId);
        expect(mapManager.getMap(spawn.initialMapId)).toBeTruthy();
        expect(mapManager.isWalkable(spawn.initialPlayerX, spawn.initialPlayerY)).toBe(true);
        const original = JSON.parse(readFixture(name)).player;
        expect([spawn.initialPlayerX, spawn.initialPlayerY]).toEqual([original.x, original.y]);

        // Party, boxed Pokémon, bag, flags, badges, money, defeated trainers: nothing dropped.
        expect(state.playerParty.map((p) => [p.speciesId, p.level])).toEqual(want.party);
        const boxed = StorageManager.flattenStorage(state.boxManager.getState()).map((p) => p.speciesId).sort();
        expect(boxed).toEqual([...want.boxed].sort());
        expect(state.inventory.badges).toEqual(want.badges);
        expect(state.inventory.money).toBe(want.money);
        expect(state.inventory.balls).toEqual(want.balls);
        expect([...state.inventory.tms].sort()).toEqual([...want.tms].sort());
        for (const f of want.flags) expect(state.storyFlags.has(f)).toBe(true);
        expect([...state.defeatedTrainers].sort()).toEqual([...want.defeated].sort());

        // Loaded data is the current shape: 14 boxes, a trainer ID, a name and a gender.
        expect(save.storage!.boxes).toHaveLength(StorageManager.TOTAL_BOXES);
        expect(save.box).toBeUndefined();
        expect(state.playerTrainerId.val).toBeGreaterThanOrEqual(0);
        expect(state.playerName.val.length).toBeGreaterThan(0);
        for (const p of state.playerParty) {
          expect(p.currentHp).toBeGreaterThan(0);
          expect(['M', 'F', 'N']).toContain(p.gender);
        }
      });
    }
  }

  it('format3 keeps its trainer ID and visited towns; formats 1 and 2 get a trainer ID that stays the same on the next load', async () => {
    const f3 = await boot(readFixture('format3-storage-era'), 'crystal-overdrive-save');
    expect(f3.state.playerTrainerId.val).toBe(4321);
    for (const m of ['violet_city', 'azalea_town', 'goldenrod_city', 'ecruteak_city']) expect(f3.state.visitedMaps.has(m)).toBe(true);

    for (const name of ['format1-original-slice', 'format2-profile-era']) {
      const first = await boot(readFixture(name), 'crystal-overdrive-save');
      // main.ts saves on map change; the id handed out on first load is what that save carries.
      expect(first.save.player.trainerId).toBe(first.state.playerTrainerId.val);
    }
  });
});
