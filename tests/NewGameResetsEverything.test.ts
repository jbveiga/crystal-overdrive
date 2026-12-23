/**
 * NEW GAME after a loaded save must save exactly what NEW GAME without one saves.
 * main.ts cannot be imported (it boots PixiJS), so its own load, New Game and save statements are
 * cut out of the source and run against the real managers, behind the real Title and Intro screens.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import ts from 'typescript';
import { MockDocument, MockElement, resetDefaultContainers } from './helpers/MockDomEnv';

Object.defineProperty(MockElement.prototype, 'classList', {
  get: () => ({ add() {}, remove() {}, toggle() {}, contains: () => false }),
});
const doc = new MockDocument();
const keyListeners: Array<(e: unknown) => void> = [];
(globalThis as any).document = doc;
(globalThis as any).window = {
  addEventListener: (type: string, fn: (e: unknown) => void) => {
    if (type === 'keydown') keyListeners.push(fn);
  },
  removeEventListener: (type: string, fn: (e: unknown) => void) => {
    const i = keyListeners.indexOf(fn);
    if (type === 'keydown' && i >= 0) keyListeners.splice(i, 1);
  },
  innerWidth: 1024,
  innerHeight: 768,
};

import { TitleScreenUI } from '../src/ui/TitleScreenUI';
import { IntroSequenceUI } from '../src/ui/IntroSequenceUI';
import { SaveManager, type SaveData } from '../src/core/SaveManager';
import { SaveStateReconciler } from '../src/core/SaveStateReconciler';
import { GameClock } from '../src/core/GameClock';
import { setDigWarp } from '../src/core/digWarp';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import { BoxManager, StorageManager } from '../src/world/StorageManager';
import { RoamingManager } from '../src/world/RoamingManager';
import { MissionManager } from '../src/world/MissionManager';
import { OverworldItemManager } from '../src/world/OverworldItemManager';
import { DayCareManager } from '../src/world/DayCareManager';
import { BugContestManager } from '../src/world/BugContestManager';
import { KurtCraftingManager } from '../src/world/KurtCraftingManager';

const main = readFileSync(resolve(__dirname, '../src/main.ts'), 'utf8');

/** The function starting after `start` and ending before `end` in main.ts, run with `scope` as its variables. */
function fromMain(start: string, end: string, scope: object): (...args: any[]) => any {
  const from = main.indexOf(start);
  const to = main.indexOf(end, from);
  expect(from, start).toBeGreaterThan(-1);
  expect(to, end).toBeGreaterThan(from);
  const source = `const fn = ${main.slice(from + start.length, to)}\n};`;
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function('scope', `with (scope) { ${js}\nreturn fn; }`)(scope);
}

const noop = () => {};
const uiStub = { setSpeedMultiplier: noop };

/** One page load: the variables of bootstrap(), filled from `existingSave` the way boot fills them. */
function boot(saveManager: SaveManager, existingSave: SaveData | null) {
  const { gameOptions, inventory } = SaveStateReconciler.createDefaultBootState();
  let mapId = 'new_bark_town';
  const scope: any = {
    SaveManager, SaveStateReconciler, StorageManager, MissionManager, setDigWarp, saveManager, gameOptions, inventory,
    playTimeSeconds: 0, playerName: 'CHRIS', rivalName: 'SILVER', playerGender: 'BOY', playerTrainerId: 1,
    initialMapId: 'players_house_2f', initialPlayerX: 7, initialPlayerY: 1, initialPlayerDir: 'DOWN', gameState: 'TITLE',
    lastVisitedPokecenter: { mapId: 'new_bark_town', x: 13, y: 6 },
    playerParty: [], playerBox: [],
    defeatedTrainers: new Set(), storyFlags: new Set(), seenSpecies: new Set(), caughtSpecies: new Set(),
    visitedMaps: new Set(['players_house_2f']),
    boxManager: new BoxManager(existingSave?.storage, existingSave?.box),
    roamingManager: new RoamingManager(),
    missionManager: new MissionManager(),
    overworldItemManager: new OverworldItemManager(),
    dayCareManager: new DayCareManager(existingSave?.dayCare),
    bugContestManager: new BugContestManager(existingSave?.bugContestRecords),
    kurtCraftingManager: new KurtCraftingManager(existingSave?.kurtCraftingOrder),
    gameClock: new GameClock(),
    player: { x: 7, y: 1, direction: 'DOWN' },
    npcsByMap: {}, createNpcsByMap: () => ({}), filterInitialMapNpcs: noop, applyStoryRecoveryFlags: noop,
    activeNpcCache: { invalidateAll: noop },
    mapManager: {
      setCurrentMap: (id: string) => { mapId = id; return { id, name: id }; },
      getCurrentMap: () => ({ id: mapId }),
      getEncounterRateMode: () => gameOptions.encounterRateMode ?? 'NORMAL',
    },
    overworldRenderer: { setPlayerGender: noop, ensureMapTilesLoaded: async () => {}, renderMap: noop },
    overworldHUD: {
      updateSpeedDisplay: noop, updateRouteName: noop, updatePokegear: noop, show: noop,
      getTouchControlStyle: () => gameOptions.touchControlStyle ?? 'DPAD',
      isGamepadActive: () => gameOptions.gamepadActive ?? false,
    },
    bagUI: uiStub, partyUI: uiStub, startMenuUI: uiStub,
    syncMapOverworldItems: noop, flushBootLoadToast: noop, lookupMap: noop,
    audioManager: {
      isMuted: () => gameOptions.muted ?? false, getBgmVolume: () => gameOptions.bgmVolume,
      getSfxVolume: () => gameOptions.soundVolume, isChiptuneMode: () => gameOptions.chiptuneMode ?? false, playMapBgm: noop,
    },
    BattleAudio: { lowHpBeepEnabled: true },
    displayThemeManager: {
      isCrtEnabled: () => gameOptions.crtScanlines ?? false, getPalette: () => gameOptions.gbcPalette ?? 'VIBRANT',
    },
  };
  scope.saveCurrentGame = fromMain('const saveCurrentGame = ', '\n  };\n  const syncStorageAndSave', scope);
  if (existingSave) fromMain('const hydrateFromSaveData = ', '\n  };\n  if (existingSave)', scope)(existingSave);
  return scope;
}

const press = (key: string) => {
  for (const fn of [...keyListeners]) fn({ key, code: key, preventDefault() {} });
};
const settle = () => new Promise((r) => setTimeout(r, 0));

/** Title screen -> NEW GAME (-> YES on overwrite) -> every intro page, by keyboard only. */
async function playNewGame(scope: any, hasSave: boolean): Promise<void> {
  resetDefaultContainers(doc);
  keyListeners.length = 0;
  let finished = false;
  const onComplete = fromMain("new IntroSequenceUI('modal-container', {\n    onComplete: ", '\n    },\n  });', scope);
  const intro = new IntroSequenceUI('modal-container', {
    onComplete: async (profile) => {
      await onComplete(profile);
      finished = true;
    },
  });
  const preview = hasSave
    ? ({ playerName: 'KRIS', gender: 'GIRL', badgeCount: 1, pokedexCount: 1, playTimeFormatted: '01:00', currentLocationName: 'Violet City', timestamp: 1 } as any)
    : null;
  const title = new TitleScreenUI('modal-container', preview, undefined, {
    onUnlockAudio: noop,
    onContinue: noop,
    onNewGame: () => {
      title.hide();
      intro.start();
    },
  });
  title.show();
  for (const key of hasSave ? ['Enter', 'ArrowDown', 'Enter', 'ArrowLeft', 'Enter'] : ['Enter', 'Enter']) {
    press(key);
    await settle();
  }
  expect(intro.isActive()).toBe(true);
  for (let i = 0; i < 20 && !finished; i++) {
    press('Enter');
    await settle();
  }
  expect(finished).toBe(true);
  intro.destroy();
}

/** A save in which every field differs from a new game's. */
function fullSave(): SaveData {
  const mon = (id: string) => PokemonFactory.create(id, 20);
  const save = SaveManager.createFreshSaveData('KRIS', 'GIRL');
  const storage = StorageManager.createDefaultStorage();
  storage.currentBoxIndex = 3;
  storage.boxes[3].name = 'FAVOURITES';
  storage.boxes[3].pokemon[0] = mon('pidgey');
  const roamers = new RoamingManager();
  roamers.awakenBeasts();
  roamers.markCaught('raikou');
  roamers.markDefeated('entei');
  const missions = new MissionManager().serialize();
  Object.values(missions)[0].status = 'COMPLETED';
  Object.assign(save.player, {
    trainerId: 4242, mapId: 'violet_poke_center', x: 4, y: 5, direction: 'LEFT', badges: ['zephyr'], money: 99999, rivalName: 'GARY',
  });
  const slot = (id: string) => ({ pokemon: mon(id), depositLevel: 20, initialExp: 8000, stepsWalked: 77 });
  const rest: Partial<SaveData> = {
    playTimeSeconds: 3600,
    rivalName: 'GARY',
    digWarp: { mapId: 'route_32', x: 3, y: 4, direction: 'UP' },
    party: [mon('cyndaquil')],
    storage,
    inventory: { balls: { 'poke-ball': 5 }, items: { potion: 2 }, berries: { berry: 1 }, tms: ['TM01'], keyItems: ['BICYCLE'] },
    roamers: roamers.getAllRoamers(),
    defeatedTrainers: ['youngster_joey'],
    visitedMaps: ['violet_city'],
    storyFlags: ['starter_chosen'],
    seenSpecies: ['hoothoot'],
    caughtSpecies: ['hoothoot'],
    collectedItems: ['item_route_29_potion'],
    collectedItemFlags: ['item_route_29_potion'],
    harvestedFruitTrees: ['tree_route_29'],
    fruitTreePicks: { tree_route_29: Date.now() },
    missions,
    dayCare: { slot1: slot('rattata'), slot2: slot('ditto'), hasEgg: true, eggSpeciesId: 'rattata', stepCounter: 200 },
    kurtCraftingOrder: { apricornId: 'red_apricorn', ballId: 'level-ball', quantity: 3, orderTimestamp: 1, isReady: false },
    bugContestRecords: [{ name: 'KRIS', speciesId: 'scyther', score: 357, level: 14, isPlayer: true }],
    options: { ...SaveManager.getDefaultOptions(), textSpeed: 'FAST', expShare: 'ALL', playerSpeedDefault: 2, battleSpeedMultiplier: 3 },
  };
  return Object.assign(save, rest);
}

/** Every saved field by name; random values (trainer ID, the beasts' stats, time of saving) left out. */
function fields(save: SaveData): Record<string, unknown> {
  const { player, inventory, roamers, timestamp: _t, ...rest } = save;
  const { trainerId: _id, ...who } = player;
  return {
    ...rest,
    ...Object.fromEntries(Object.entries(who).map(([k, v]) => [`player.${k}`, v])),
    ...Object.fromEntries(Object.entries(inventory).map(([k, v]) => [`inventory.${k}`, v])),
    roamers: roamers.map(({ pokemon, ...r }) => ({ ...r, hurt: pokemon.currentHp < pokemon.maxHp })),
  };
}

describe('NEW GAME resets every saved field', () => {
  it('after loading a full save, saves what a first NEW GAME saves; options stay', async () => {
    const saveManager = new SaveManager();
    await saveManager.saveGame(fullSave());
    const loaded = (await saveManager.loadGame())!;

    const session = boot(saveManager, loaded);
    await session.saveCurrentGame();
    const before = (await saveManager.loadGame())!;
    expect(session.lastVisitedPokecenter.mapId).toBe('violet_poke_center');

    await playNewGame(session, true);
    const after = (await saveManager.loadGame())!;

    const firstManager = new SaveManager();
    const first = boot(firstManager, null);
    await playNewGame(first, false);
    const fresh = (await firstManager.loadGame())!;

    const [was, now, want] = [fields(before), fields(after), fields(fresh)];
    const names = [...new Set([...Object.keys(was), ...Object.keys(want)])];
    const notReset: string[] = [];
    const notDirtied: string[] = [];
    for (const name of names) {
      // Options and their speed mirrors on the player are kept, checked below
      if (name === 'options' || name.endsWith('peedMultiplier')) continue;
      // The full save really held something else here (the save version is fixed)
      if (name !== 'version' && JSON.stringify(was[name]) === JSON.stringify(want[name])) notDirtied.push(name);
      if (JSON.stringify(now[name]) !== JSON.stringify(want[name])) notReset.push(name);
    }
    expect(notDirtied).toEqual([]);
    expect(notReset).toEqual([]);
    // ...and agrees with the fresh-save factory wherever the factory states a value
    const factory = fields(SaveManager.createFreshSaveData(fresh.player.name, fresh.player.gender));
    for (const [name, value] of Object.entries(factory)) {
      // The factory lists no beasts; options and their speed mirrors are the player's
      if (name === 'roamers' || name === 'options' || name.endsWith('peedMultiplier')) continue;
      expect(now[name], name).toEqual(value);
    }
    expect(session.lastVisitedPokecenter).toEqual(first.lastVisitedPokecenter);
    expect(after.player.trainerId).not.toBe(4242);
    // As in the original, the options chosen earlier are kept
    expect(after.options).toEqual(before.options);
    expect(after.options?.expShare).toBe('ALL');
    expect([after.player.speedMultiplier, after.player.battleSpeedMultiplier]).toEqual([2, 3]);
  });
});
