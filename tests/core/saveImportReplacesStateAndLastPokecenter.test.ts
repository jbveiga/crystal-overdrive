/**
 * Importing a save (and Continue) must replace all game state with the imported save's,
 * never merging old trainers, flags, Pokédex, visited maps, key items, roamers, missions,
 * Day-Care, Kurt's order, Bug Contest records, or Escape Rope / Pokémon Center spawns.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import ts from 'typescript';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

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

import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import { SaveManager, type SaveData } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { GameClock } from '../../src/core/GameClock';
import { getDigWarp, setDigWarp } from '../../src/core/digWarp';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager, StorageManager } from '../../src/world/StorageManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { MissionManager } from '../../src/world/MissionManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { BugContestManager } from '../../src/world/BugContestManager';
import { KurtCraftingManager } from '../../src/world/KurtCraftingManager';
import { FLY_LANDING_COORDS } from '../../src/world/map/townMapResolvers';

const mainSource = readFileSync(resolve(__dirname, '../../src/main.ts'), 'utf8');

function fromMain(start: string, end: string, scope: object): (...args: any[]) => any {
  const from = mainSource.indexOf(start);
  const to = mainSource.indexOf(end, from);
  expect(from, start).toBeGreaterThan(-1);
  expect(to, end).toBeGreaterThan(from);
  const source = `const fn = ${mainSource.slice(from + start.length, to)}\n};`;
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function('scope', `with (scope) { ${js}\nreturn fn; }`)(scope);
}

const noop = () => {};
const flush = () => new Promise((r) => setTimeout(r, 0));

function makeFullSaveA(): SaveData {
  const party = [PokemonFactory.create('typhlosion', 50)];
  const dayCareMon = PokemonFactory.create('ditto', 30);
  const save = SaveManager.createFreshSaveData('ALICE', 'GIRL');
  save.playTimeSeconds = 12345;
  save.player.trainerId = 11111;
  save.player.rivalName = 'RIVALA';
  save.rivalName = 'RIVALA';
  save.player.mapId = 'goldenrod_city';
  save.player.x = 12;
  save.player.y = 14;
  save.player.direction = 'UP';
  save.player.money = 99999;
  save.player.badges = ['zephyr', 'hive', 'plain', 'fog'];
  save.party = party;
  save.storage = StorageManager.createDefaultStorage([PokemonFactory.create('lugia', 70)]);
  save.inventory = {
    balls: { 'ultra-ball': 25 },
    items: { 'full-restore': 10 },
    berries: { oran_berry: 5 },
    tms: ['TM26'],
    keyItems: ['bicycle', 'coin_case', 'squirtbottle'],
  };
  save.defeatedTrainers = ['youngster_joey', 'falkner', 'bugsy', 'whitney', 'morty'];
  save.storyFlags = [
    'starter_chosen',
    'starter_cyndaquil',
    'falkner_defeated',
    'bugsy_defeated',
    'whitney_defeated',
    'morty_defeated',
    'sudowoodo_cleared',
    'beasts_awakened',
  ];
  save.seenSpecies = ['cyndaquil', 'quilava', 'typhlosion', 'lugia', 'raikou', 'ditto'];
  save.caughtSpecies = ['typhlosion', 'lugia', 'raikou', 'ditto'];
  save.visitedMaps = ['new_bark_town', 'cherrygrove_city', 'violet_city', 'azalea_town', 'goldenrod_city', 'ecruteak_city'];
  save.collectedItems = ['item_route_29_potion', 'item_violet_pp_up'];
  save.collectedItemFlags = ['item_route_29_potion', 'item_violet_pp_up'];
  save.fruitTreePicks = { tree_route_29: 1700000000000 };
  save.harvestedFruitTrees = ['tree_route_29'];
  save.digWarp = { mapId: 'union_cave_1f', x: 17, y: 19, direction: 'DOWN' };
  save.lastVisitedPokecenter = { mapId: 'goldenrod_poke_center', x: 3, y: 8 };
  save.dayCare = {
    slot1: { pokemon: dayCareMon, depositLevel: 25, initialExp: 15625, stepsWalked: 500 },
    slot2: null,
    hasEgg: true,
    eggSpeciesId: 'pichu',
    stepCounter: 120,
  };
  save.kurtCraftingOrder = {
    apricornId: 'blk_apricorn',
    ballId: 'heavy-ball',
    quantity: 3,
    orderTimestamp: 1700000001000,
    isReady: true,
  };
  save.bugContestRecords = [
    {
      id: 'player_record_a',
      trainerName: 'ALICE',
      speciesId: 'scyther',
      level: 14,
      score: 350,
      grade: 'GRADE S',
      rank: 1,
      prizeName: 'SUN STONE',
      timestamp: 1700000002000,
      isPlayer: true,
    },
  ];
  const rm = new RoamingManager();
  rm.awakenBeasts();
  rm.markCaught('raikou');
  rm.markDefeated('entei');
  save.roamers = rm.getAllRoamers();
  const mm = new MissionManager();
  mm.completeMission('main_01_elm_errand');
  save.missions = mm.serialize();
  return save;
}

function makeFullSaveB(): SaveData {
  const party = [PokemonFactory.create('totodile', 12)];
  const dayCareMon = PokemonFactory.create('pikachu', 15);
  const save = SaveManager.createFreshSaveData('BOB', 'BOY');
  save.playTimeSeconds = 456;
  save.player.trainerId = 22222;
  save.player.rivalName = 'RIVALB';
  save.rivalName = 'RIVALB';
  save.player.mapId = 'violet_city';
  save.player.x = 31;
  save.player.y = 25;
  save.player.direction = 'LEFT';
  save.player.money = 4200;
  save.player.badges = ['zephyr'];
  save.party = party;
  save.storage = StorageManager.createDefaultStorage([]);
  save.inventory = {
    balls: { 'poke-ball': 7 },
    items: { potion: 2 },
    berries: {},
    tms: ['TM31'],
    keyItems: ['town_map'],
  };
  save.defeatedTrainers = ['sage_nico'];
  save.storyFlags = ['starter_chosen', 'starter_totodile', 'falkner_defeated'];
  save.seenSpecies = ['totodile', 'pikachu', 'bellsprout'];
  save.caughtSpecies = ['totodile', 'pikachu'];
  save.visitedMaps = ['new_bark_town', 'cherrygrove_city', 'route_29', 'route_30', 'route_31', 'violet_city'];
  save.collectedItems = ['item_sprout_tower_parlyz_heal'];
  save.collectedItemFlags = ['item_sprout_tower_parlyz_heal'];
  save.fruitTreePicks = {};
  save.harvestedFruitTrees = [];
  save.digWarp = { mapId: 'sprout_tower_1f', x: 9, y: 15, direction: 'UP' };
  save.lastVisitedPokecenter = { mapId: 'violet_poke_center', x: 3, y: 7 };
  save.dayCare = {
    slot1: { pokemon: dayCareMon, depositLevel: 10, initialExp: 1000, stepsWalked: 42 },
    slot2: null,
    hasEgg: false,
    stepCounter: 10,
  };
  save.kurtCraftingOrder = {
    apricornId: 'red_apricorn',
    ballId: 'level-ball',
    quantity: 1,
    orderTimestamp: 1700000009000,
    isReady: false,
  };
  save.bugContestRecords = [
    {
      id: 'player_record_b',
      trainerName: 'BOB',
      speciesId: 'caterpie',
      level: 8,
      score: 180,
      grade: 'GRADE C',
      rank: 3,
      prizeName: 'GOLD BERRY',
      timestamp: 1700000009500,
      isPlayer: true,
    },
  ];
  const rm = new RoamingManager();
  save.roamers = rm.getAllRoamers();
  const mm = new MissionManager();
  save.missions = mm.serialize();
  return save;
}

function bootWithMain(saveManager: SaveManager, existingSave: SaveData | null) {
  const { gameOptions, inventory } = SaveStateReconciler.createDefaultBootState();
  let mapId = existingSave?.player.mapId ?? 'new_bark_town';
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
    npcsByMap: { route_36: [{ id: 'sudowoodo' }] },
    createNpcsByMap: () => ({ route_36: [{ id: 'sudowoodo' }] }),
    filterInitialMapNpcs: (npcs: any, flags: Set<string>) => {
      if (flags.has('sudowoodo_cleared')) npcs.route_36 = [];
    },
    applyStoryRecoveryFlags: noop,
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
    bagUI: { setSpeedMultiplier: noop },
    partyUI: { setSpeedMultiplier: noop },
    startMenuUI: { setSpeedMultiplier: noop },
    syncMapOverworldItems: noop, flushBootLoadToast: noop, lookupMap: noop,
    audioManager: {
      isMuted: () => gameOptions.muted ?? false,
      getBgmVolume: () => gameOptions.bgmVolume,
      getSfxVolume: () => gameOptions.soundVolume,
      isChiptuneMode: () => gameOptions.chiptuneMode ?? false,
      playMapBgm: noop,
    },
    BattleAudio: { lowHpBeepEnabled: true },
    displayThemeManager: {
      isCrtEnabled: () => gameOptions.crtScanlines ?? false,
      getPalette: () => gameOptions.gbcPalette ?? 'VIBRANT',
    },
    titleScreenUI: { setSavePreview: noop },
  };
  scope.hydrateFromSaveData = fromMain('const hydrateFromSaveData = ', '\n  };\n  if (existingSave)', scope);
  scope.saveCurrentGame = fromMain('const saveCurrentGame = ', '\n  };\n  const syncStorageAndSave', scope);
  scope.onImportSave = fromMain('onImportSave: ', ',\n    onOptionsChanged:', scope);
  if (existingSave) {
    scope.hydrateFromSaveData(existingSave);
    scope.filterInitialMapNpcs(scope.npcsByMap, scope.storyFlags);
    mapId = scope.initialMapId;
  }
  return scope;
}

describe('Save import replaces all state and saves lastVisitedPokecenter', () => {
  beforeEach(() => {
    resetDefaultContainers(doc);
    keyListeners.length = 0;
    setDigWarp(null);
  });

  it('loads full Save A, imports full Save B through the real Title Screen UI modal, saves, and matches Save B with zero leakage', async () => {
    const saveManager = new SaveManager();
    const saveA = makeFullSaveA();
    const saveB = makeFullSaveB();
    await saveManager.saveGame(saveA);

    const scope = bootWithMain(saveManager, await saveManager.loadGame());
    expect(scope.playerName).toBe('ALICE');
    expect(scope.defeatedTrainers.has('whitney')).toBe(true);
    expect(scope.dayCareManager.isEggReady()).toBe(true);
    expect(scope.kurtCraftingManager.activeOrder?.ballId).toBe('heavy-ball');
    expect(scope.bugContestManager.getPersonalBestScore()).toBe(350);
    expect(scope.lastVisitedPokecenter).toEqual({ mapId: 'goldenrod_poke_center', x: 3, y: 8 });
    expect(scope.npcsByMap.route_36).toHaveLength(0);

    // Mount real TitleScreenUI and drive import through real DOM clicks/input
    let pendingImport: Promise<boolean> | null = null;
    const titleUI = new TitleScreenUI('modal-container', await saveManager.getSavePreview(), scope.gameOptions, {
      onImportSave: (raw) => {
        pendingImport = scope.onImportSave(raw);
        return pendingImport;
      },
      onExportSave: () => saveManager.exportSaveJson(),
    });
    scope.titleScreenUI = titleUI;

    // Show TitleScreenUI, unlock gate with Enter, and click SAVE DATA
    titleUI.show();
    for (const fn of [...keyListeners]) fn({ key: 'Enter', code: 'Enter', preventDefault: noop });
    await flush();
    const openBtn = doc.getElementById('title-opt-save-data')!;
    expect(openBtn).toBeTruthy();
    openBtn.click();
    await flush();

    const textarea = doc.getElementById('title-save-import-textarea') as unknown as HTMLTextAreaElement;
    const confirmBtn = doc.getElementById('title-confirm-import-btn')!;
    expect(textarea).toBeTruthy();
    expect(confirmBtn).toBeTruthy();

    const exporter = new SaveManager();
    await exporter.saveGame(saveB);
    textarea.value = await exporter.exportSaveJson();
    confirmBtn.click();
    expect(pendingImport).not.toBeNull();
    expect(await pendingImport).toBe(true);
    await flush();

    // Simulate Continue updating the current map to the hydrated initialMapId and saving
    scope.mapManager.setCurrentMap(scope.initialMapId);
    await scope.saveCurrentGame();

    const afterSave = await saveManager.loadGame();
    expect(afterSave).toBeTruthy();

    // Player & location
    expect(afterSave!.player.name).toBe('BOB');
    expect(afterSave!.player.gender).toBe('BOY');
    expect(afterSave!.player.trainerId).toBe(22222);
    expect(afterSave!.player.rivalName).toBe('RIVALB');
    expect(afterSave!.player.mapId).toBe('violet_city');
    expect(afterSave!.player.x).toBe(31);
    expect(afterSave!.player.y).toBe(25);
    expect(afterSave!.player.direction).toBe('LEFT');
    expect(afterSave!.player.money).toBe(4200);
    expect(afterSave!.player.badges).toEqual(['zephyr']);
    expect(afterSave!.playTimeSeconds).toBe(456);

    // Last visited Pokémon Center & Escape Rope
    expect(afterSave!.lastVisitedPokecenter).toEqual(saveB.lastVisitedPokecenter);
    expect(afterSave!.digWarp).toEqual(saveB.digWarp);

    // Day-Care, Kurt's order, Bug Contest records
    expect(afterSave!.dayCare?.slot1?.pokemon.speciesId).toBe('pikachu');
    expect(afterSave!.dayCare?.hasEgg).toBe(false);
    expect(afterSave!.dayCare?.eggSpeciesId).toBeUndefined();
    expect(afterSave!.dayCare?.stepCounter).toBe(10);
    expect(afterSave!.kurtCraftingOrder).toEqual(saveB.kurtCraftingOrder);
    expect(afterSave!.bugContestRecords).toEqual(saveB.bugContestRecords);

    // Sets replaced, never merged
    expect(new Set(afterSave!.defeatedTrainers)).toEqual(new Set(saveB.defeatedTrainers));
    expect(new Set(afterSave!.storyFlags)).toEqual(new Set(saveB.storyFlags));
    expect(new Set(afterSave!.seenSpecies)).toEqual(new Set(saveB.seenSpecies));
    expect(new Set(afterSave!.caughtSpecies)).toEqual(new Set(saveB.caughtSpecies));
    expect(new Set(afterSave!.visitedMaps)).toEqual(new Set(saveB.visitedMaps));
    expect(afterSave!.inventory.keyItems).toEqual(saveB.inventory.keyItems);
    expect(new Set(afterSave!.collectedItems)).toEqual(
      new Set([...(saveB.collectedItems || []), ...(saveB.storyFlags || [])])
    );
    expect(afterSave!.fruitTreePicks).toEqual({});

    // Roamers & missions replaced
    expect(afterSave!.roamers.find((r) => r.speciesId === 'raikou')?.isCaught).toBe(false);
    expect(afterSave!.roamers.find((r) => r.speciesId === 'entei')?.isDefeated).toBe(false);
    expect(afterSave!.roamers.find((r) => r.speciesId === 'raikou')?.isAwakened).toBe(false);
    expect(afterSave!.missions?.['main_01_elm_errand']?.status).not.toBe('COMPLETED');

    // Boot-filtered NPCs restored for Save B
    expect(scope.npcsByMap.route_36).toHaveLength(1);
    expect(getDigWarp()).toEqual(saveB.digWarp);
  });

  it('clears Save A completely and keeps legacy fallback for lastVisitedPokecenter when importing an older save', async () => {
    const saveManager = new SaveManager();
    const saveA = makeFullSaveA();
    await saveManager.saveGame(saveA);

    const legacyOutside = SaveManager.createFreshSaveData('OLD', 'BOY');
    legacyOutside.player.mapId = 'route_29';
    legacyOutside.player.x = 10;
    legacyOutside.player.y = 5;
    delete legacyOutside.lastVisitedPokecenter;
    delete legacyOutside.dayCare;
    delete legacyOutside.kurtCraftingOrder;
    delete legacyOutside.bugContestRecords;
    delete legacyOutside.digWarp;
    delete legacyOutside.inventory.keyItems;
    delete legacyOutside.missions;
    legacyOutside.roamers = [];

    const scope = bootWithMain(saveManager, await saveManager.loadGame());
    const legacyExporter = new SaveManager();
    await legacyExporter.saveGame(legacyOutside);
    expect(await scope.onImportSave(await legacyExporter.exportSaveJson())).toBe(true);
    scope.mapManager.setCurrentMap(scope.initialMapId);
    await scope.saveCurrentGame();

    const saved = await saveManager.loadGame();
    expect(saved!.lastVisitedPokecenter).toEqual({ mapId: 'new_bark_town', x: 13, y: 6 });
    expect(saved!.dayCare).toEqual({ slot1: null, slot2: null, hasEgg: false, stepCounter: 0 });
    expect(saved!.kurtCraftingOrder).toBeUndefined();
    expect(saved!.bugContestRecords).toEqual([]);
    expect(saved!.inventory.keyItems).toEqual([]);
    expect(saved!.defeatedTrainers).toEqual([]);
    expect(saved!.storyFlags).toEqual([]);
    expect(saved!.seenSpecies).toEqual([]);
    expect(saved!.caughtSpecies).toEqual([]);
    expect(saved!.roamers.every((r) => !r.isCaught && !r.isDefeated && !r.isAwakened)).toBe(true);

    // Older save saved inside a Pokémon Center keeps the *_poke_center fallback
    const legacyInsideCenter = SaveManager.createFreshSaveData('CENTER', 'GIRL');
    legacyInsideCenter.player.mapId = 'azalea_poke_center';
    legacyInsideCenter.player.x = 4;
    legacyInsideCenter.player.y = 4;
    delete legacyInsideCenter.lastVisitedPokecenter;

    await legacyExporter.saveGame(legacyInsideCenter);
    expect(await scope.onImportSave(await legacyExporter.exportSaveJson())).toBe(true);
    expect(scope.lastVisitedPokecenter).toEqual({ mapId: 'azalea_poke_center', x: 3, y: 3 });
  });

  it('round-trips lastVisitedPokecenter for every Fly destination Pokémon Center', async () => {
    for (const dest of Object.values(FLY_LANDING_COORDS)) {
      const saveManager = new SaveManager();
      const expected = { mapId: dest.pokecenterMapId, x: dest.pokecenterX, y: dest.pokecenterY };
      const snapshot = SaveStateReconciler.createSaveSnapshot({
        playTimeSeconds: 100,
        playerName: 'GOLD',
        playerGender: 'BOY',
        rivalName: 'SILVER',
        player: { x: 10, y: 10, direction: 'DOWN' },
        mapId: 'route_29',
        gameClock: { playerSpeed: 3, battleSpeed: 1 },
        inventory: SaveStateReconciler.createEmptyBag(),
        playerParty: [],
        boxManager: { getState: () => StorageManager.createDefaultStorage() },
        roamingManager: new RoamingManager(),
        defeatedTrainers: new Set(),
        visitedMaps: new Set(['route_29']),
        storyFlags: new Set(),
        seenSpecies: new Set(),
        caughtSpecies: new Set(),
        overworldItemManager: new OverworldItemManager(),
        gameOptions: SaveManager.getDefaultOptions(),
        missionManager: new MissionManager(),
        dayCareManager: new DayCareManager(),
        kurtCraftingManager: new KurtCraftingManager(),
        bugContestManager: new BugContestManager(),
        lastVisitedPokecenter: expected,
      });

      await saveManager.saveGame(snapshot);
      const loaded = await saveManager.loadGame();
      const loc = SaveStateReconciler.hydrateGameState(loaded!, {
        playTimeSeconds: { val: 0 },
        playerName: { val: '' },
        playerGender: { val: 'BOY' },
        rivalName: { val: '' },
        playerParty: [],
        gameOptions: SaveManager.getDefaultOptions(),
        inventory: SaveStateReconciler.createEmptyBag(),
        defeatedTrainers: new Set(),
        visitedMaps: new Set(),
        storyFlags: new Set(),
        seenSpecies: new Set(),
        caughtSpecies: new Set(),
        overworldItemManager: new OverworldItemManager(),
        missionManager: new MissionManager(),
        gameClock: new GameClock(),
        roamingManager: new RoamingManager(),
      });

      expect(loc.lastVisitedPokecenter, dest.mapId).toEqual(expected);
    }
  });
});
