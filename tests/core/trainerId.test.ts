import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SaveManager, type SaveData } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { StorageManager } from '../../src/world/StorageManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { MissionManager } from '../../src/world/MissionManager';
import { RoamingManager } from '../../src/world/RoamingManager';

function createMemoryLocalStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Player Trainer ID lifecycle (0-65535)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryLocalStorage());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('creates a Trainer ID in [0, 65535] at new game and preserves it across save and load', async () => {
    const manager = new SaveManager();
    const fresh = SaveManager.createFreshSaveData('GOLD', 'BOY');
    const tid = fresh.player.trainerId;

    expect(typeof tid).toBe('number');
    expect(Number.isInteger(tid)).toBe(true);
    expect(tid!).toBeGreaterThanOrEqual(0);
    expect(tid!).toBeLessThanOrEqual(65535);

    expect(await manager.saveGame(fresh)).toBe(true);
    const loaded = await manager.loadGame();
    expect(loaded).not.toBeNull();
    expect(loaded!.player.trainerId).toBe(tid);

    // Hydrate -> snapshot -> save -> load preserves the exact Trainer ID
    const tidBox = { val: 0 };
    SaveStateReconciler.hydrateGameState(loaded!, {
      playTimeSeconds: { val: 0 },
      playerName: { val: '' },
      playerGender: { val: 'BOY' },
      playerTrainerId: tidBox,
      rivalName: { val: 'SILVER' },
      playerParty: [],
      gameOptions: SaveManager.getDefaultOptions(),
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] },
      defeatedTrainers: new Set(),
      storyFlags: new Set(),
      seenSpecies: new Set(),
      overworldItemManager: new OverworldItemManager(),
      missionManager: new MissionManager(),
      gameClock: { playerSpeed: 3, battleSpeed: 1 },
      roamingManager: new RoamingManager(),
    });
    expect(tidBox.val).toBe(tid);

    const snapshot = SaveStateReconciler.createSaveSnapshot({
      playTimeSeconds: 10,
      playerName: 'GOLD',
      playerGender: 'BOY',
      playerTrainerId: tidBox.val,
      rivalName: 'SILVER',
      player: { x: 7, y: 1, direction: 'DOWN' },
      mapId: 'players_house_2f',
      gameClock: { playerSpeed: 3, battleSpeed: 1 },
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] },
      playerParty: [],
      boxManager: { getState: () => StorageManager.createDefaultStorage() },
      roamingManager: { getAllRoamers: () => [] },
      defeatedTrainers: new Set(),
      storyFlags: new Set(),
      seenSpecies: new Set(),
      overworldItemManager: new OverworldItemManager(),
      gameOptions: SaveManager.getDefaultOptions(),
      missionManager: new MissionManager(),
      dayCareManager: undefined,
      kurtCraftingManager: undefined,
      bugContestManager: undefined,
    });
    expect(snapshot.player.trainerId).toBe(tid);
    await manager.saveGame(snapshot);
    const reloaded = await manager.loadGame();
    expect(reloaded!.player.trainerId).toBe(tid);
  });

  it('assigns a Trainer ID on load to an older save without one and keeps it on subsequent loads', async () => {
    const legacySave = SaveManager.createFreshSaveData('KRIS', 'GIRL') as SaveData;
    delete legacySave.player.trainerId;
    localStorage.setItem('crystal-overdrive-save', JSON.stringify(legacySave));

    const manager = new SaveManager();
    const firstLoad = await manager.loadGame();
    expect(firstLoad).not.toBeNull();
    const assigned = firstLoad!.player.trainerId;
    expect(typeof assigned).toBe('number');
    expect(Number.isInteger(assigned)).toBe(true);
    expect(assigned!).toBeGreaterThanOrEqual(0);
    expect(assigned!).toBeLessThanOrEqual(65535);

    // Loading again (including from a fresh SaveManager instance) keeps the same assigned ID
    const secondManager = new SaveManager();
    const secondLoad = await secondManager.loadGame();
    expect(secondLoad).not.toBeNull();
    expect(secondLoad!.player.trainerId).toBe(assigned);
  });
});
