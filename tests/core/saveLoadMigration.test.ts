import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SaveManager, LEGACY_STORAGE_KEYS } from '../../src/core/SaveManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

/** In-memory localStorage (the node test env has none, and no IndexedDB, so this is the only persistent tier). */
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

const baseSave = (over: Record<string, any> = {}): any => ({
  version: 1,
  timestamp: 1,
  player: { name: 'GOLD', gender: 'BOY', mapId: 'new_bark_town', x: 6, y: 6, direction: 'DOWN', speedMultiplier: 1, badges: [], money: 3000 },
  party: [PokemonFactory.create('cyndaquil', 5)],
  inventory: { balls: {}, tms: [] },
  storyFlags: [],
  defeatedTrainers: [],
  ...over,
});

describe('SaveManager save/load, legacy migration and corrupt-data tolerance', () => {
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

  it('saveGame mirrors to localStorage, stamps the time, and a new manager loads the same game', async () => {
    const a = new SaveManager();
    const data = baseSave({ timestamp: 0 });
    expect(await a.saveGame(data)).toBe(true);
    expect(data.timestamp).toBeGreaterThan(0);
    expect(ls.m.has('crystal-overdrive-save')).toBe(true);

    const loaded = await new SaveManager().loadGame();
    expect(loaded!.player.name).toBe('GOLD');
    expect(loaded!.party[0].speciesId).toBe('cyndaquil');
    expect(loaded!.storage).toBeTruthy();
    expect((loaded as any).box).toBeUndefined();
    expect(loaded!.storyFlags).toEqual(expect.arrayContaining(['starter_chosen', 'starter_cyndaquil']));
    expect(await new SaveManager().hasSave()).toBe(true);
  });

  it('the saved snapshot is a copy: later mutation of the live object does not change what loads', async () => {
    vi.unstubAllGlobals(); // memory tier only
    const m = new SaveManager();
    const data = baseSave();
    await m.saveGame(data);
    data.player.money = 999999;
    data.party.length = 0;
    const loaded = await m.loadGame();
    expect(loaded!.player.money).toBe(3000);
    expect(loaded!.party).toHaveLength(1);
    // and each load hands out a fresh copy
    loaded!.player.money = 1;
    expect((await m.loadGame())!.player.money).toBe(3000);
  });

  it('a save survives localStorage refusing writes (quota full)', async () => {
    ls.setItem = () => { throw new Error('QuotaExceededError'); };
    const m = new SaveManager();
    expect(await m.saveGame(baseSave())).toBe(true);
    ls.getItem = () => null;
    expect((await m.loadGame())!.player.name).toBe('GOLD');
  });

  it.each(LEGACY_STORAGE_KEYS.map((k) => [k]))('loads a save stored under the legacy key %s', async (key) => {
    ls.setItem(key, JSON.stringify(baseSave({ player: { ...baseSave().player, name: 'KRIS' } })));
    expect((await new SaveManager().loadGame())!.player.name).toBe('KRIS');
  });

  it('skips corrupt legacy entries and still finds a valid save under an unknown key', async () => {
    ls.setItem(LEGACY_STORAGE_KEYS[0], '{not json');
    ls.setItem('unrelated', 'hello');
    ls.setItem('settings', JSON.stringify({ volume: 3 }));
    ls.setItem('some-old-slot', JSON.stringify(baseSave({ player: { ...baseSave().player, name: 'ETHAN' } })));
    expect((await new SaveManager().loadGame())!.player.name).toBe('ETHAN');
  });

  it('returns null (never throws) when storage holds only junk', async () => {
    ls.setItem(LEGACY_STORAGE_KEYS[0], '{broken');
    ls.setItem('x', '{"player":null}');
    ls.setItem('y', '[1,2,3]');
    const m = new SaveManager();
    expect(await m.loadGame()).toBeNull();
    expect(await m.hasSave()).toBe(false);
    expect(await m.getSavePreview()).toBeNull();
  });

  it('repairs a damaged party: drops nulls and entries without a species, tolerates a missing party', async () => {
    const good = PokemonFactory.create('totodile', 7);
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(baseSave({ party: [null, good, { nickname: 'ghost' }, 'junk'] })));
    const loaded = await new SaveManager().loadGame();
    expect(loaded!.party.map((p) => p.speciesId)).toEqual(['totodile']);

    ls.clear();
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(baseSave({ party: 'oops' })));
    expect((await new SaveManager().loadGame())!.party).toEqual([]);
  });

  it('fills in options missing from an old save', async () => {
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(baseSave()));
    const loaded = await new SaveManager().loadGame();
    expect(loaded!.options).toBeTruthy();
    for (const k of Object.keys(SaveManager.getDefaultOptions())) expect(loaded!.options).toHaveProperty(k);
  });

  it('keeps the rival name in sync between its two storage locations', async () => {
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(baseSave({ rivalName: 'KAMON' })));
    let loaded = await new SaveManager().loadGame();
    expect(loaded!.player.rivalName).toBe('KAMON');

    ls.clear();
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(baseSave({ player: { ...baseSave().player, rivalName: 'BLUE' } })));
    loaded = await new SaveManager().loadGame();
    expect(loaded!.rivalName).toBe('BLUE');
  });

  it('removes the non-canon TM70, grants HM05 only if Sprout Tower was cleared, and de-duplicates TMs', async () => {
    const withTms = (tms: string[], storyFlags: string[]) => baseSave({ inventory: { balls: {}, tms }, storyFlags });
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(withTms(['TM70', 'TM31', 'TM31'], ['sprout_tower_cleared'])));
    let tms = (await new SaveManager().loadGame())!.inventory.tms!;
    expect(tms).not.toContain('TM70');
    expect(tms).toContain('HM05');
    expect(tms.filter((t) => t === 'TM31')).toHaveLength(1);

    ls.clear();
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(withTms(['TM70'], [])));
    tms = (await new SaveManager().loadGame())!.inventory.tms!;
    expect(tms).toEqual([]);

    ls.clear();
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(withTms(['TM70', 'HM05'], ['sprout_tower_cleared'])));
    tms = (await new SaveManager().loadGame())!.inventory.tms!;
    expect(tms).toEqual(['HM05']);
  });

  it('deleteSave clears every tier, including legacy keys', async () => {
    const m = new SaveManager();
    await m.saveGame(baseSave());
    for (const k of LEGACY_STORAGE_KEYS) ls.setItem(k, JSON.stringify(baseSave()));
    await m.deleteSave();
    for (const k of LEGACY_STORAGE_KEYS) expect(ls.m.has(k)).toBe(false);
    expect(await m.loadGame()).toBeNull();
  });

  it('starter flags are inferred from an evolved starter or from the Pokedex, and never duplicated', async () => {
    const m = new SaveManager();
    const evolved = baseSave({ party: [PokemonFactory.create('feraligatr', 40)] });
    await m.saveGame(evolved);
    await m.saveGame(evolved);
    expect(evolved.storyFlags.filter((f: string) => f === 'starter_chosen')).toHaveLength(1);
    expect(evolved.storyFlags).toContain('starter_totodile');

    const seenOnly = baseSave({ party: [PokemonFactory.create('pidgey', 4)], seenSpecies: ['pidgey', 'bayleef'] });
    await m.saveGame(seenOnly);
    expect(seenOnly.storyFlags).toContain('starter_chikorita');

    const explicit = baseSave({ storyFlags: ['starter_chosen', 'starter_totodile'] });
    await m.saveGame(explicit);
    expect(explicit.storyFlags.filter((f: string) => f.startsWith('starter_') && f !== 'starter_chosen')).toEqual(['starter_totodile']);
  });

  it('a brand-new game with no Pokemon gets no starter flags', async () => {
    const m = new SaveManager();
    const fresh = baseSave({ party: [] });
    await m.saveGame(fresh);
    expect(fresh.storyFlags).toEqual([]);
  });
});
