import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SaveManager,
  LEGACY_STORAGE_KEYS,
  formatBootLoadRepairToast,
  type BootLoadRepair,
} from '../../src/core/SaveManager';
import { MapManager } from '../../src/world/MapManager';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { MapData } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const NEW_BARK_TOWN_MAP: MapData = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public/assets/data/maps/new_bark_town.json'), 'utf8')
);

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

function makeHealthySave(overrides: Record<string, any> = {}) {
  return {
    version: 1,
    timestamp: 1700000000000,
    player: {
      name: 'GOLD',
      gender: 'BOY',
      trainerId: 12345,
      mapId: 'new_bark_town',
      x: 13,
      y: 6,
      direction: 'DOWN',
      speedMultiplier: 3,
      battleSpeedMultiplier: 1,
      badges: ['zephyr'],
      money: 4500,
      ...(overrides.player || {}),
    },
    party: [],
    inventory: { balls: { 'poke-ball': 5 }, items: {}, tms: [] },
    storyFlags: [],
    defeatedTrainers: [],
    roamers: [],
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== 'player')),
  };
}

function createHud() {
  return new OverworldHUD('overworld-hud-container', {
    onSpeedCycle: () => 3,
    onMenuToggle: () => {},
    onPartyOpen: () => {},
    onBagOpen: () => {},
    onMartOpen: () => {},
    onSaveGame: () => {},
    onInteract: () => {},
    isModalOpen: () => false,
  });
}

describe('Boot load repair recording and OverworldHUD toast', () => {
  let ls: ReturnType<typeof fakeLocalStorage>;
  let doc: MockDocument;

  beforeEach(() => {
    vi.useFakeTimers();
    ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls);
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(
    LEGACY_STORAGE_KEYS.flatMap((storageKey) => [
      [storageKey, 'empty string', ''],
      [storageKey, 'literal null JSON', 'null'],
      [storageKey, 'invalid JSON', '{not valid json'],
      [storageKey, 'truncated JSON', '{"player": {"name": "GOLD"'],
      [storageKey, 'empty object {}', '{}'],
      [storageKey, 'player is null', JSON.stringify({ player: null })],
      [storageKey, 'player is string', JSON.stringify({ player: 'bad' })],
      [storageKey, 'player is array', JSON.stringify({ player: [] })],
      [storageKey, 'player is number', JSON.stringify({ player: 123 })],
    ])
  )(
    'records corrupt_save_discarded for %s (%s) and displays one plain HUD toast',
    async (storageKey, _label, raw) => {
      ls.setItem(storageKey, raw);
      const saveManager = new SaveManager();
      const loaded = await saveManager.loadGame();
      expect(loaded).toBeNull();

      const repairs = saveManager.getLastLoadRepairs();
      expect(repairs).toEqual(['corrupt_save_discarded']);

      // Simulate main.ts calling getSavePreview() right after capturing repairs
      await saveManager.getSavePreview();
      expect(repairs).toEqual(['corrupt_save_discarded']);

      const hud = createHud();
      const toastSpy = vi.spyOn(hud, 'showToast');
      const message = formatBootLoadRepairToast(repairs);
      expect(message).toBe('Saved game could not be read and was discarded.');

      hud.hide();
      hud.show();
      if (message) hud.showToast(message);

      expect(toastSpy).toHaveBeenCalledTimes(1);
      const banner = doc.querySelector('#overworld-toast-banner');
      expect(banner).not.toBeNull();
      expect(banner!.style.display).toBe('block');
      expect(banner!.innerText).toBe('Saved game could not be read and was discarded.');
    }
  );

  it.each([
    ['unknown mapId nonexistent_map_xyz', { mapId: 'nonexistent_map_xyz' }],
    ['unknown mapId old_beta_cave', { mapId: 'old_beta_cave' }],
    ['empty mapId', { mapId: '   ' }],
    ['missing mapId', { mapId: undefined }],
  ])('records unknown_map_fallback for %s using real new_bark_town.json and displays one plain HUD toast', async (_label, playerOverride) => {
    const save = makeHealthySave({ player: playerOverride });
    if (playerOverride.mapId === undefined) delete (save.player as any).mapId;
    ls.setItem('crystal-overdrive-save', JSON.stringify(save));

    const saveManager = new SaveManager();
    const loaded = await saveManager.loadGame();
    expect(loaded).not.toBeNull();

    const repairs: BootLoadRepair[] = saveManager.getLastLoadRepairs();
    const mapManager = new MapManager();
    mapManager.registerMap(NEW_BARK_TOWN_MAP);

    const initialMapId = loaded!.player.mapId;
    const initialMap = mapManager.getMap(initialMapId) ? mapManager.setCurrentMap(initialMapId) : null;
    if (!initialMap) {
      repairs.push('unknown_map_fallback');
      mapManager.setCurrentMap('new_bark_town');
    }

    expect(repairs).toContain('unknown_map_fallback');
    expect(repairs).not.toContain('corrupt_save_discarded');

    const hud = createHud();
    const toastSpy = vi.spyOn(hud, 'showToast');
    const message = formatBootLoadRepairToast(repairs);
    expect(message).toBe('Saved location was not found; returned to New Bark Town.');

    hud.hide();
    hud.show();
    if (message) hud.showToast(message);

    expect(toastSpy).toHaveBeenCalledTimes(1);
    const banner = doc.querySelector('#overworld-toast-banner');
    expect(banner).not.toBeNull();
    expect(banner!.style.display).toBe('block');
    expect(banner!.innerText).toBe('Saved location was not found; returned to New Bark Town.');
  });

  it('shows nothing when loading a healthy save on a real walkable map tile', async () => {
    const healthy = makeHealthySave();
    ls.setItem('crystal-overdrive-save', JSON.stringify(healthy));

    const saveManager = new SaveManager();
    const loaded = await saveManager.loadGame();
    expect(loaded).not.toBeNull();

    const repairs: BootLoadRepair[] = saveManager.getLastLoadRepairs();
    const mapManager = new MapManager();
    mapManager.registerMap(NEW_BARK_TOWN_MAP);
    const initialMap = mapManager.setCurrentMap(loaded!.player.mapId);
    expect(initialMap.id).toBe('new_bark_town');
    expect(mapManager.isWalkable(loaded!.player.x, loaded!.player.y)).toBe(true);
    expect(repairs).toEqual([]);

    const hud = createHud();
    const toastSpy = vi.spyOn(hud, 'showToast');
    const message = formatBootLoadRepairToast(repairs);
    expect(message).toBeNull();

    hud.hide();
    hud.show();
    if (message) hud.showToast(message);

    expect(toastSpy).not.toHaveBeenCalled();
    const banner = doc.querySelector('#overworld-toast-banner');
    expect(banner).not.toBeNull();
    expect(banner!.style.display).not.toBe('block');
  });

  it('shows nothing when no save exists in storage (brand-new player)', async () => {
    const saveManager = new SaveManager();
    const loaded = await saveManager.loadGame();
    expect(loaded).toBeNull();
    expect(saveManager.getLastLoadRepairs()).toEqual([]);
    expect(formatBootLoadRepairToast(saveManager.getLastLoadRepairs())).toBeNull();
  });

  it('deduplicates repeated repairs and combines distinct repairs into one plain toast', () => {
    expect(
      formatBootLoadRepairToast([
        'corrupt_save_discarded',
        'unknown_map_fallback',
        'corrupt_save_discarded',
        'unknown_map_fallback',
      ])
    ).toBe(
      'Saved game could not be read and was discarded. Saved location was not found; returned to New Bark Town.'
    );
  });
});
