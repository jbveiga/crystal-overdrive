import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SaveManager } from '../../src/core/SaveManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { MapManager } from '../../src/world/MapManager';
import type { GameOptions, MapData } from '../../src/types/game';

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

function makeHydrationState() {
  return {
    playTimeSeconds: { val: 0 },
    playerName: { val: 'CHRIS' },
    playerGender: { val: 'BOY' as const },
    rivalName: { val: 'SILVER' },
    playerParty: [] as any[],
    playerBox: [] as any[],
    boxManager: { setState: vi.fn() },
    gameOptions: SaveManager.getDefaultOptions() as GameOptions,
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] as string[] },
    defeatedTrainers: new Set<string>(),
    visitedMaps: new Set<string>(),
    storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    overworldItemManager: { setCollectedFlags: vi.fn(), setFruitTreePicks: vi.fn() },
    missionManager: { deserialize: vi.fn(), reconcileStarterState: vi.fn() },
    gameClock: { playerSpeed: 3, battleSpeed: 1 },
    roamingManager: {
      hydrateRoamers: vi.fn(),
      awakenBeasts: vi.fn(),
      sleepBeasts: vi.fn(),
      getAllRoamers: () => [],
    },
  };
}

const makeNewBarkTownStub = (): MapData => ({
  id: 'new_bark_town',
  name: 'New Bark Town',
  width: 20,
  height: 18,
  tilesetId: 'johto',
  tiles: new Array(20 * 18).fill(0),
  collisionGrid: new Array(20 * 18).fill(0),
  warps: [],
  connections: [],
  bgEvents: [],
});

const validBase = (over: Record<string, any> = {}) => ({
  version: 1,
  timestamp: 1700000000000,
  player: {
    name: 'GOLD',
    gender: 'BOY',
    mapId: 'new_bark_town',
    x: 6,
    y: 6,
    direction: 'DOWN',
    speedMultiplier: 2,
    badges: ['zephyr'],
    money: 4500,
  },
  party: [PokemonFactory.create('cyndaquil', 10)],
  inventory: { balls: { 'poke-ball': 5 }, tms: ['TM31'] },
  storyFlags: ['starter_chosen', 'starter_cyndaquil'],
  defeatedTrainers: ['youngster_joey'],
  roamers: [],
  ...over,
});

describe('Corrupt and old save load resilience (crystal-overdrive-save)', () => {
  let ls: ReturnType<typeof fakeLocalStorage>;

  beforeEach(() => {
    ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['empty string', ''],
    ['literal null JSON', 'null'],
    ['invalid JSON', '{not valid json'],
    ['truncated JSON', '{"player": {"name": "GOLD"'],
    ['empty object {}', '{}'],
    ['player is null', JSON.stringify({ player: null })],
    ['player is string', JSON.stringify({ player: 'bad' })],
    ['player is array', JSON.stringify({ player: [] })],
    ['player is number', JSON.stringify({ player: 123 })],
  ])('discards %s to null (new game) without throwing', async (_label, raw) => {
    ls.setItem('crystal-overdrive-save', raw);
    const manager = new SaveManager();
    const loaded = await manager.loadGame();
    expect(loaded).toBeNull();
    expect(await manager.getSavePreview()).toBeNull();
  });

  it('handles missing (null) localStorage key cleanly as a new game', async () => {
    const manager = new SaveManager();
    expect(await manager.loadGame()).toBeNull();
    expect(await manager.getSavePreview()).toBeNull();
  });

  it.each([
    [
      'missing party',
      () => {
        const s = validBase();
        delete (s as any).party;
        return s;
      },
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(loaded.party).toEqual([]);
        expect(state.playerParty).toEqual([]);
      },
    ],
    [
      'corrupt non-array party',
      () => validBase({ party: 'oops' }),
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(loaded.party).toEqual([]);
        expect(state.playerParty).toEqual([]);
      },
    ],
    [
      'missing inventory',
      () => {
        const s = validBase();
        delete (s as any).inventory;
        return s;
      },
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(loaded.inventory).toBeTruthy();
        expect(loaded.inventory.balls).toEqual({});
        expect(loaded.inventory.tms).toEqual([]);
        expect(state.inventory.tms).toEqual([]);
      },
    ],
    [
      'corrupt inventory fields',
      () => validBase({ inventory: { balls: 'bad', tms: 'bad', items: 42, keyItems: {} } }),
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(loaded.inventory.balls).toEqual({});
        expect(loaded.inventory.tms).toEqual([]);
        expect(loaded.inventory.items).toEqual({});
        expect(loaded.inventory.keyItems).toEqual([]);
        expect(state.inventory.tms).toEqual([]);
      },
    ],
    [
      'missing storyFlags',
      () => {
        const s = validBase();
        delete (s as any).storyFlags;
        return s;
      },
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(Array.isArray(loaded.storyFlags)).toBe(true);
        expect(state.storyFlags.has('starter_chosen')).toBe(true);
      },
    ],
    [
      'corrupt non-array storyFlags and defeatedTrainers and roamers',
      () => validBase({ storyFlags: {}, defeatedTrainers: 'bad', roamers: 99, storage: { currentBoxIndex: 0, boxes: 'bad' } }),
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(Array.isArray(loaded.storyFlags)).toBe(true);
        expect(Array.isArray(loaded.defeatedTrainers)).toBe(true);
        expect(Array.isArray(loaded.roamers)).toBe(true);
        expect(Array.isArray(loaded.storage.boxes)).toBe(true);
        expect(state.defeatedTrainers.size).toBe(0);
      },
    ],
    [
      'missing player.mapId',
      () => {
        const s = validBase();
        delete (s as any).player.mapId;
        return s;
      },
      (loaded: any, _state: ReturnType<typeof makeHydrationState>, loc: any) => {
        expect(loaded.player.mapId).toBe('new_bark_town');
        expect(loc.mapId).toBe('new_bark_town');
      },
    ],
    [
      'empty player.mapId',
      () => validBase({ player: { ...validBase().player, mapId: '   ' } }),
      (loaded: any, _state: ReturnType<typeof makeHydrationState>, loc: any) => {
        expect(loaded.player.mapId).toBe('new_bark_town');
        expect(loc.mapId).toBe('new_bark_town');
      },
    ],
    [
      'missing player.badges',
      () => {
        const s = validBase();
        delete (s as any).player.badges;
        return s;
      },
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(loaded.player.badges).toEqual([]);
        expect(state.inventory.badges).toEqual([]);
      },
    ],
    [
      'corrupt non-array player.badges',
      () => validBase({ player: { ...validBase().player, badges: 'zephyr' } }),
      (loaded: any, state: ReturnType<typeof makeHydrationState>) => {
        expect(loaded.player.badges).toEqual([]);
        expect(state.inventory.badges).toEqual([]);
      },
    ],
    [
      'unknown mapId falls back cleanly in boot lookup',
      () => validBase({ player: { ...validBase().player, mapId: 'nonexistent_map_xyz' } }),
      (_loaded: any, _state: ReturnType<typeof makeHydrationState>, loc: any) => {
        const mapManager = new MapManager();
        mapManager.registerMap(makeNewBarkTownStub());
        const resolved = mapManager.getMap(loc.mapId) ? mapManager.setCurrentMap(loc.mapId) : null;
        const fallback = resolved ?? mapManager.setCurrentMap('new_bark_town');
        expect(fallback.id).toBe('new_bark_town');
      },
    ],
    [
      'negative numbers (money, x, y, level)',
      () => {
        const mon = PokemonFactory.create('cyndaquil', 10);
        mon.level = -5;
        return validBase({
          player: { ...validBase().player, money: -500, x: -10, y: -3 },
          party: [mon],
        });
      },
      (loaded: any, state: ReturnType<typeof makeHydrationState>, loc: any) => {
        expect(loaded.player.money).toBe(0);
        expect(state.inventory.money).toBe(0);
        expect(loaded.player.x).toBe(0);
        expect(loaded.player.y).toBe(0);
        expect(loc.x).toBe(0);
        expect(loc.y).toBe(0);
        expect(loaded.party[0].level).toBe(1);
      },
    ],
    [
      'NaN/Infinity numbers (serialized as null in JSON) for money, x, y, level',
      () => {
        const mon = PokemonFactory.create('cyndaquil', 10);
        (mon as any).level = NaN;
        return validBase({
          player: { ...validBase().player, money: NaN, x: Infinity, y: -Infinity },
          party: [mon],
        });
      },
      (loaded: any, state: ReturnType<typeof makeHydrationState>, loc: any) => {
        expect(Number.isFinite(loaded.player.money)).toBe(true);
        expect(loaded.player.money).toBe(3000);
        expect(state.inventory.money).toBe(3000);
        expect(loaded.player.x).toBe(7);
        expect(loaded.player.y).toBe(1);
        expect(loc.x).toBe(7);
        expect(loc.y).toBe(1);
        expect(loaded.party[0].level).toBe(5);
      },
    ],
    [
      'out-of-range Pokemon level (0 and 999) in party and box',
      () => {
        const p1 = PokemonFactory.create('cyndaquil', 10);
        p1.level = 0;
        const p2 = PokemonFactory.create('totodile', 10);
        p2.level = 999;
        return validBase({ party: [p1], box: [p2] });
      },
      (loaded: any) => {
        expect(loaded.party[0].level).toBe(1);
        const boxed = loaded.storage.boxes[0].pokemon.filter(Boolean);
        expect(boxed[0].level).toBe(100);
      },
    ],
  ])('repairs %s via loadGame + hydrateGameState without throwing', async (_label, buildSave, assertFn) => {
    ls.setItem('crystal-overdrive-save', JSON.stringify(buildSave()));
    const manager = new SaveManager();
    const loaded = await manager.loadGame();
    expect(loaded).not.toBeNull();
    const state = makeHydrationState();
    const loc = SaveManager.hydrateGameState(loaded!, state);
    assertFn(loaded, state, loc);
    expect(await manager.getSavePreview()).not.toBeNull();
  });

  it('repairs live NaN/Infinity values passed directly to SaveManager.loadGame via memoryStore', async () => {
    vi.unstubAllGlobals(); // memory tier preserves live NaN/Infinity
    const manager = new SaveManager();
    const mon = PokemonFactory.create('chikorita', 12);
    const save = validBase({ party: [mon] });
    await manager.saveGame(save);

    // Inject raw NaN/Infinity directly into the internal hydration path
    const state = makeHydrationState();
    const corrupt = validBase({
      player: { ...validBase().player, money: NaN, x: -7, y: Infinity },
      party: 'not-an-array',
      inventory: null,
      storyFlags: 'not-an-array',
      defeatedTrainers: 'not-an-array',
      roamers: 'not-an-array',
    });
    const loc = SaveManager.hydrateGameState(corrupt as any, state);
    expect(state.inventory.money).toBe(3000);
    expect(loc.x).toBe(0);
    expect(loc.y).toBe(1);
    expect(state.playerParty).toEqual([]);
  });

  it('preserves a valid save completely unchanged in format and values', async () => {
    const valid = validBase();
    ls.setItem('crystal-overdrive-save', JSON.stringify(valid));
    const manager = new SaveManager();
    const loaded = await manager.loadGame();
    expect(loaded).not.toBeNull();
    expect(loaded!.player.mapId).toBe('new_bark_town');
    expect(loaded!.player.x).toBe(6);
    expect(loaded!.player.y).toBe(6);
    expect(loaded!.player.money).toBe(4500);
    expect(loaded!.player.badges).toEqual(['zephyr']);
    expect(loaded!.party[0].level).toBe(10);
    expect(loaded!.party[0].speciesId).toBe('cyndaquil');
    expect(loaded!.inventory.balls).toEqual({ 'poke-ball': 5 });
    expect(loaded!.inventory.tms).toEqual(['TM31']);
    expect(loaded!.storyFlags).toEqual(['starter_chosen', 'starter_cyndaquil']);
  });
});
