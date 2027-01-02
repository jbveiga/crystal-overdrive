/**
 * @fileoverview Application bootstrap, engine initialization, and top-level lifecycle coordination.
 * @module main
 * @role Application Root Coordinator
 * @exports bootstrap
 * @layer core
 * @sections Bootstrap
 */
import { GameClock } from './core/GameClock';
import { prepareEscapeRope } from './world/escapeRope';
import { useFlashFromParty } from './world/caveLighting';
import { useStrengthFromParty } from './world/strengthBoulders';
import { useSweetScentFromParty } from './world/sweetScent';
import { useHeadbuttFromParty } from './world/interactions/HeadbuttInteractions';
import { eventBus } from './core/EventBus';
import { AssetManifestQueue } from './core/AssetManifestQueue';
import { MapManager } from './world/MapManager';
import type { GridEntity } from './world/GridPhysics';
import { OverworldRenderer } from './render/OverworldRenderer';
import type { OverworldHUD } from './ui/OverworldHUD';
import { mountOverworldHud, bindOverworldKeys, createInteractHandler } from './ui/overworldHudBoot';
import { createGameSettingsControls } from './ui/gameSettingsControls';
import { BattleRenderer } from './render/BattleRenderer';
import { BattleHUD } from './ui/BattleHUD';
import { StadiumArenaManager } from './battle/StadiumArenaManager';
import { PokemonFactory } from './battle/PokemonFactory';
import { BattleSessionController } from './battle/BattleSessionController';
import { BattleSessionDebug } from './battle/state/BattleSessionDebug';
import { handleFishingRodUse, handleSleepingSnorlaxAwakening } from './world/interactions';
import { isNearSleepingSnorlax, isPokeFlutePlaying } from './world/radio/radioEffects';
import type {
  BattleSessionContext, FieldObstacleContext, NpcInteractionContext,
  TriggerBattleOptions, OverworldTransitionContext, OverworldTrainerSightContext, OverworldTickerContext,
} from './types/gameContext';
import { MoveReplacementModalUI } from './ui/MoveReplacementModalUI';
import { BattleAudio } from './audio/BattleAudio';
import { AudioManager } from './audio/AudioManager';
import { RoamingManager } from './world/RoamingManager';
import { SaveManager, type BootLoadRepair } from './core/SaveManager';
import { SaveStateReconciler } from './core/SaveStateReconciler';
import { BagAndMartUI } from './ui/BagAndMartUI';
import { PartyManagementUI } from './ui/PartyManagementUI';
import { TitleScreenUI } from './ui/TitleScreenUI';
import { IntroSequenceUI } from './ui/IntroSequenceUI';
import { MissionLogUI } from './ui/MissionLogUI';
import { MissionManager } from './world/MissionManager';
import { OverworldItemManager } from './world/OverworldItemManager';
import { ItemfinderHUD } from './ui/ItemfinderHUD';
import { ItemfinderRadar } from './world/ItemfinderRadar';
import { NamingModalUI } from './ui/NamingModalUI';
import { BoxManager } from './world/StorageManager';
import { DayCareManager } from './world/DayCareManager';
import { BugContestManager } from './world/BugContestManager';
import { finishBugContest } from './world/bugContestFinish';
import { BugContestHUDWidget } from './ui/BugContestHUDWidget';
import { KurtCraftingManager } from './world/KurtCraftingManager';
import { EvolutionSceneUI } from './ui/EvolutionSceneUI';
import { ensureGlobalNeoKantoStyles } from './ui/styles/globalNeoKantoStyles';
import { DisplayThemeManager } from './ui/DisplayThemeManager';
import type { MapData, WarpEvent, Direction, PokemonInstance, PlayerGender } from './types/game';
import {
  createNpcsByMap, DAY_SIBLINGS, GUIDE_GENT_TOUR_LEGS, isNpcActiveForStoryFlags, applyMapNpcStoryMutations,
  applyStoryRecoveryFlags, filterInitialMapNpcs,
} from './world/npcData';
import { TrackedStoryFlagSet, ActiveNpcCache } from './world/ActiveNpcCache';
import { setNpcTimeOfDayProvider } from './world/npcs/npcStoryVisibility';
import { AdjacentMapPrefetcher } from './world/AdjacentMapPrefetcher';
export { npcsByMap, createNpcsByMap, DAY_SIBLINGS, GUIDE_GENT_TOUR_LEGS, isNpcActiveForStoryFlags, applyMapNpcStoryMutations } from './world/npcData';
import { syncGitHubIssues } from './sync/githubSync';
import { StoryCutscenes, type StoryCutsceneContext } from './world/StoryCutscenes';import { OverworldWarpAndMapTransitionController } from './world/OverworldWarpAndMapTransitionController';
import { OverworldTrainerSightAndTourController } from './world/OverworldTrainerSightAndTourController';
import { OverworldTickerCoordinator } from './world/OverworldTickerCoordinator';
import { OverworldModalRegistry } from './ui/OverworldModalRegistry';
import { resolveFlyDestination } from './world/townMapData';
declare global {
  interface Window {
    updateLoaderProgress?: (pct: number, label: string) => void;
    dismissLoader?: () => void;
    syncGitHubIssues?: typeof syncGitHubIssues;
    __crystalDebug?: () => {
      gameState: 'TITLE' | 'OVERWORLD' | 'BATTLE';
      mapId: string | null;
      x: number;
      y: number;
      direction: Direction;
      isMoving: boolean;
      isCutsceneLocked: boolean;
      isAnyModalOpen: boolean;
      partyCount: number;
      party?: Array<{
        speciesId: string;
        level: number;
        hp: number;
        maxHp: number;
        isEgg: boolean;
        totalPp: number;
        totalMaxPp: number;
      }>;
      storyFlags: string[];
      battle?: import('./battle/state/BattleSessionDebug').BattleDebugSnapshot;
      npcs: Array<{ id: string; x: number; y: number }>;
    };
  }
}
async function bootstrap() {
  ensureGlobalNeoKantoStyles();
  console.log('⚡ Initializing Crystal Overdrive (Neo-Kanto Protocol)...');
  window.updateLoaderProgress?.(5, 'Parsing save state...');
  let gameState: 'TITLE' | 'OVERWORLD' | 'BATTLE' = 'TITLE';
  let isCutsceneLocked = false, playTimeSeconds = 0, playerName = 'CHRIS', rivalName = 'SILVER';
  let playerGender: PlayerGender = 'BOY', playerTrainerId = SaveManager.generateTrainerId(), initialMapId = 'players_house_2f', initialPlayerX = 7, initialPlayerY = 1, initialPlayerDir: Direction = 'DOWN';
  let playerParty: PokemonInstance[] = [], playerBox: PokemonInstance[] = [];
  const defeatedTrainers = new Set<string>(), storyFlags = new TrackedStoryFlagSet(), seenSpecies = new Set<string>(), caughtSpecies = new Set<string>(), activeNpcCache = new ActiveNpcCache();
  const visitedMaps = new Set<string>([initialMapId]);
  const audioManager = new AudioManager(), gameClock = new GameClock(), saveManager = new SaveManager();
  const existingSave = await saveManager.loadGame();
  const bootLoadRepairs: BootLoadRepair[] = saveManager.getLastLoadRepairs();
  const { gameOptions, inventory } = SaveStateReconciler.createDefaultBootState();
  const initialSavePreview = await saveManager.getSavePreview();
  const mapManager = new MapManager(), roamingManager = new RoamingManager(), missionManager = new MissionManager();
  const overworldItemManager = new OverworldItemManager(), boxManager = new BoxManager(existingSave?.storage, existingSave?.box);
  const dayCareManager = new DayCareManager(existingSave?.dayCare), bugContestManager = new BugContestManager(existingSave?.bugContestRecords);
  const kurtCraftingManager = new KurtCraftingManager(existingSave?.kurtCraftingOrder);
  let lastVisitedPokecenter = { mapId: 'new_bark_town', x: 13, y: 6 };
  const player: GridEntity = {
    id: 'player', x: initialPlayerX, y: initialPlayerY, targetX: initialPlayerX, targetY: initialPlayerY,
    renderX: initialPlayerX, renderY: initialPlayerY, direction: initialPlayerDir, isMoving: false, progress: 0, isPlayer: true,
  };
  const hydrateFromSaveData = (saveData: any) => {
    visitedMaps.clear();
    const pt = { val: playTimeSeconds }, pn = { val: playerName }, pg = { val: playerGender }, tid = { val: playerTrainerId }, rn = { val: rivalName };
    const loc = SaveManager.hydrateGameState(saveData, {
      playTimeSeconds: pt, playerName: pn, playerGender: pg, playerTrainerId: tid, rivalName: rn,
      playerParty, playerBox, boxManager, gameOptions, inventory, defeatedTrainers, visitedMaps, storyFlags, seenSpecies, caughtSpecies, overworldItemManager,
      missionManager, gameClock, roamingManager, dayCareManager, kurtCraftingManager, bugContestManager,
    });
    playTimeSeconds = pt.val; playerName = pn.val; playerGender = pg.val; playerTrainerId = tid.val; rivalName = rn.val;
    applyStoryRecoveryFlags(storyFlags, defeatedTrainers, inventory);
    activeNpcCache.invalidateAll();
    initialMapId = loc.mapId; initialPlayerX = loc.x; initialPlayerY = loc.y; initialPlayerDir = loc.direction; lastVisitedPokecenter = loc.lastVisitedPokecenter;
    Object.assign(player, { x: initialPlayerX, y: initialPlayerY, targetX: initialPlayerX, targetY: initialPlayerY, renderX: initialPlayerX, renderY: initialPlayerY, direction: initialPlayerDir });
  };
  if (existingSave) {
    hydrateFromSaveData(existingSave);
  }
  const displayThemeManager = new DisplayThemeManager(gameOptions.crtScanlines ?? false, gameOptions.gbcPalette ?? 'VIBRANT');
  BattleAudio.setLowHpBeepEnabled(gameOptions.lowHpBeepEnabled ?? true);
  audioManager.setChiptuneMode(gameOptions.chiptuneMode ?? false);
  if (gameOptions.bgmVolume !== undefined) audioManager.setBgmVolume(gameOptions.bgmVolume);
  if (gameOptions.soundVolume !== undefined) audioManager.setSfxVolume(gameOptions.soundVolume);
  if (gameOptions.muted !== undefined) audioManager.setMuted(gameOptions.muted);
  if (gameOptions.encounterRateMode) mapManager.setEncounterRateMode(gameOptions.encounterRateMode);
  let overworldRenderer!: OverworldRenderer, overworldHUD!: OverworldHUD, battleRenderer!: BattleRenderer;
  let battleHUD!: BattleHUD, itemfinderHUD!: ItemfinderHUD, bugContestHUD!: BugContestHUDWidget;
  let modalRegistry!: OverworldModalRegistry;
  let adjacentMapPrefetcher: AdjacentMapPrefetcher | null = null;
  const npcsByMap: Record<string, GridEntity[]> = createNpcsByMap();
  filterInitialMapNpcs(npcsByMap, storyFlags);
  applyStoryRecoveryFlags(storyFlags, defeatedTrainers, inventory);
  const stadiumArenaManager = new StadiumArenaManager();
  const lookupMap = (id: string) => mapManager.getMap(id);
  setNpcTimeOfDayProvider(() => gameClock.getTimeOfDay());
  const getActiveMapNpcs =(mapId: string): GridEntity[] => activeNpcCache.getActiveNpcs(mapId, npcsByMap[mapId], storyFlags, isNpcActiveForStoryFlags);
  const detectChosenStarterSpecies = () => OverworldTrainerSightAndTourController.detectChosenStarterSpecies(storyFlags, playerParty, boxManager.flatten(), seenSpecies);
  const healPlayerParty = (playSound: boolean = true) => OverworldTrainerSightAndTourController.healParty(playerParty, playSound);
  const getCaughtSpeciesSet = () => {
    const allIds = new Set<string>(caughtSpecies);
    for (const p of [...playerParty, ...boxManager.flatten()]) {
      for (const id of PokemonFactory.getOwnedAndEvolvedSpeciesIds(p)) allIds.add(id);
    }
    return allIds;
  };
  const buildTrainerTeamInstances = (trainer: GridEntity) => OverworldTrainerSightAndTourController.buildTrainerTeamInstances(trainer);
  const handleTrainerDefeatRewards = (trainer: GridEntity) => OverworldTrainerSightAndTourController.handleTrainerDefeatRewards(trainer, getTrainerSightContext());
  const getBattleSessionContext = (): BattleSessionContext => ({
    setGameState: (state) => { gameState = state; },
    overworldHUD: { hide: () => overworldHUD.hide(), show: () => overworldHUD.show(), showToast: (m) => overworldHUD.showToast(m), hideRoamerAlert: () => overworldHUD.hideRoamerAlert() },
    itemfinderHUD: { suspend: () => itemfinderHUD.suspend(), resume: () => itemfinderHUD.resume() },
    player, audioManager, seenSpecies, caughtSpecies, playerParty, playerBox,
    setPlayerBox: (box) => { playerBox = box; },
    healPlayerParty,
    battleHUD, battleRenderer, inventory, gameClock, gameOptions, eventBus, mapManager, boxManager, storyFlags,
    bugContestManager, roamingManager, missionManager, playerName,
    cycleBattleSpeed: () => cycleBattleSpeed(),
    saveCurrentGame,
    respawnAtLastPokecenter: async () => OverworldWarpAndMapTransitionController.respawnAtLastPokecenter(getTransitionContext(), lastVisitedPokecenter, audioManager, itemfinderHUD, healPlayerParty),
    promptBugContestSpecimenSwap: async (newCatch) => modalRegistry.promptBugContestSpecimenSwap(newCatch, bugContestHUD),
    playEvolutionScene: (pokemon, targetSpeciesId) => new EvolutionSceneUI('modal-container').play(pokemon, targetSpeciesId),
    openMoveReplacementModal: (pokemon, moveData) => new MoveReplacementModalUI('modal-container').open(pokemon, moveData),
  });
  const triggerBattle = async (initialOpponent: PokemonInstance, options: TriggerBattleOptions = {}) => {
    await BattleSessionController.runBattleSession(getBattleSessionContext(), initialOpponent, options);
  };
  const getCutsceneContext = (): StoryCutsceneContext => ({
    player, storyFlags, defeatedTrainers, playerParty, rivalName, playerName, audioManager, overworldRenderer,
    overworldHUD, npcsByMap, gameClock, mapManager, roamingManager, missionManager, executeWarpTransition, triggerBattle, buildTrainerTeamInstances,
    handleTrainerDefeatRewards, saveCurrentGame,
    setCutsceneLocked: (locked) => { isCutsceneLocked = locked; },
  });
  const SC = StoryCutscenes, cc = () => getCutsceneContext();
  const triggerSlowpokeWellGruntIntercept = async (g: GridEntity) => SC.triggerSlowpokeWellGruntIntercept(g, cc());
  const triggerAzaleaRivalAmbush = () => SC.triggerAzaleaRivalAmbush(cc());
  const triggerCherrygroveRivalAmbush = () => SC.triggerCherrygroveRivalAmbush(cc()), triggerBurnedTowerRivalBattle = () => SC.triggerBurnedTowerRivalBattle(cc());
  const triggerBeastsAwakeningCutscene = () => SC.triggerBeastsAwakeningCutscene(cc()), triggerOlivineRivalConfrontation = () => SC.triggerOlivineRivalConfrontation(cc());
  const triggerCianwoodSuicuneAndEusine = () => SC.triggerCianwoodSuicuneAndEusine(cc()), triggerRoute42Suicune = () => SC.triggerRoute42Suicune(cc());
  const triggerRoute36Suicune = () => SC.triggerRoute36Suicune(cc()), triggerVermilionPortSuicune = () => SC.triggerVermilionPortSuicune(cc());
  const saveCurrentGame = async () => {
    missionManager.checkStoryFlags(storyFlags);
    Object.assign(gameOptions, {
      playerSpeedDefault: gameClock.playerSpeed, battleSpeedMultiplier: gameClock.battleSpeed,
      muted: audioManager.isMuted(), bgmVolume: audioManager.getBgmVolume(), soundVolume: audioManager.getSfxVolume(),
      chiptuneMode: audioManager.isChiptuneMode(), lowHpBeepEnabled: BattleAudio.lowHpBeepEnabled,
      crtScanlines: displayThemeManager.isCrtEnabled(), gbcPalette: displayThemeManager.getPalette(),
      encounterRateMode: mapManager.getEncounterRateMode(),
      ...(overworldHUD ? { touchControlStyle: overworldHUD.getTouchControlStyle(), gamepadActive: overworldHUD.isGamepadActive() } : {}),
    });
    const saveData = SaveManager.createSaveSnapshot({
      playTimeSeconds, playerName, playerGender, playerTrainerId, rivalName,
      player: { x: player.x, y: player.y, direction: player.direction },
      mapId: mapManager.getCurrentMap()?.id || 'new_bark_town',
      gameClock, inventory, playerParty, boxManager, roamingManager,
      defeatedTrainers, visitedMaps, storyFlags, seenSpecies, caughtSpecies, overworldItemManager,
      gameOptions, missionManager, dayCareManager, kurtCraftingManager, bugContestManager,
      lastVisitedPokecenter,
    });
    await saveManager.saveGame(saveData);
  };
  const syncStorageAndSave = (p?: PokemonInstance[], s?: any) => {
    if (s) boxManager.setState(s);
    if (p && p !== playerParty) playerParty.splice(0, playerParty.length, ...p.filter(Boolean));
    playerBox.splice(0, playerBox.length, ...boxManager.flatten());
    void saveCurrentGame();
  };
  const shakeScreen = (ms = 400) => {
    const c = document.getElementById('game-canvas');
    if (c) { c.classList.add('screen-shake'); setTimeout(() => c.classList.remove('screen-shake'), ms); }
  };
  const getTransitionContext = (): OverworldTransitionContext => ({
    mapManager, overworldRenderer, overworldItemManager, missionManager, storyFlags, defeatedTrainers,
    playerParty, player, activeNpcCache, npcsByMap, roamingManager, boxManager,
    overworldHUD, isCutsceneLocked: () => isCutsceneLocked, visitedMaps, saveCurrentGame,
    detectChosenStarterSpecies, getLastVisitedPokecenter: () => lastVisitedPokecenter,
    setLastVisitedPokecenter: (loc) => { lastVisitedPokecenter = loc; },
    lookupMap, getActiveMapNpcs, eventBus, triggerAzaleaRivalAmbush, triggerMountMoonRival: () => SC.triggerMountMoonRival(cc()), triggerBurnedTowerEusineIntro: () => SC.triggerBurnedTowerEusineIntro(cc()), playerName, inventory, audioManager,
    adjacentMapPrefetcher: adjacentMapPrefetcher || undefined,
    setCutsceneLocked: (locked: boolean) => { isCutsceneLocked = locked; },
    triggerCanvasEarthquake: () => shakeScreen(1200),
  });
  const TC = OverworldWarpAndMapTransitionController;
  const ensureMapAndNeighborsLoaded = (targetId: string) => TC.ensureMapAndNeighborsLoaded(getTransitionContext(), targetId);
  const resetMapNpcsToOrigin = (mapId: string) => TC.resetMapNpcsToOrigin(getTransitionContext(), mapId);
  const applyMapStoryMutations = (map: MapData | null) => TC.applyMapStoryMutations(getTransitionContext(), map), syncMapOverworldItems = (map: MapData | null) => TC.syncMapOverworldItems(getTransitionContext(), map);
  const populateWorldNpcs = (map: MapData | null) => TC.populateWorldNpcs(getTransitionContext(), map), handleMapTransition = (entity: GridEntity) => TC.handleMapTransition(getTransitionContext(), entity);
  const executeWarpTransition = (warp: WarpEvent) => TC.executeWarpTransition(getTransitionContext(), warp), handleRuinsPuzzleSolve = (puzzleId: string) => TC.handleRuinsPuzzleSolve(getTransitionContext(), puzzleId);
  // Maps: ./assets/data/world_maps.json
  const criticalBootMapIds = Array.from(new Set([initialMapId, 'new_bark_town', 'players_house_2f', 'players_house_1f']));
  const bootMapManifest = new AssetManifestQueue();
  for (const mapId of criticalBootMapIds) bootMapManifest.enqueue({ id: `boot_map:${mapId}`, label: `Loading map ${mapId}.json`, category: 'MAP_JSON', execute: async () => { await ensureMapAndNeighborsLoaded(mapId); } });
  await bootMapManifest.run({ startPercent: 12, endPercent: 40, concurrency: 4, onProgress: (s) => { window.updateLoaderProgress?.(s.percent, s.currentLabel); } });
  let initialMap;
  ({ initialMap, initialMapId, initialPlayerX, initialPlayerY } = SaveStateReconciler.resolveBootInitialMap(mapManager, player, initialMapId, initialPlayerX, initialPlayerY, bootLoadRepairs, storyFlags));
  missionManager.registerMapEntry(initialMap.id, storyFlags);
  mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
  if (gameOptions.encounterRateMode) mapManager.setEncounterRateMode(gameOptions.encounterRateMode);
  const getTrainerSightContext = (): OverworldTrainerSightContext => ({
    inventory, storyFlags, missionManager, playerParty, defeatedTrainers, player, overworldHUD,
    isCutsceneLocked: () => isCutsceneLocked, setCutsceneLocked: (locked) => { isCutsceneLocked = locked; },
    triggerBattle, stadiumArenaManager, saveCurrentGame,
    playerName, rivalName, npcsByMap, gameState: () => gameState, audioManager, overworldRenderer,
    roamingManager, gameClock, healPlayerParty, lookupMap, syncMapOverworldItems, mapManager,
  });
  const TST = OverworldTrainerSightAndTourController;
  const addOverworldItemToInventory = (id: string) => TST.addOverworldItemToInventory(getTrainerSightContext(), id), getApricornCount = (id: string) => TST.getApricornCount(getTrainerSightContext(), id);
  const deductApricorn = (id: string, q: number) => TST.deductApricorn(getTrainerSightContext(), id, q), launchStadiumChallenge = (c: string, cup: string) => TST.launchStadiumChallenge(c, cup, getTrainerSightContext());
  const runTrainerSightSequence = (t: GridEntity) => TST.runTrainerSightSequence(t, getCutsceneContext()), completeSlowpokeWellProtonVictory = () => TST.completeSlowpokeWellProtonVictory(getTrainerSightContext()), runGuideGentWalkingTour = (g: GridEntity) => TST.runGuideGentWalkingTour(g, getCutsceneContext());
  const bagUI = new BagAndMartUI('modal-container', inventory, playerParty, saveCurrentGame, () => { OverworldTickerCoordinator.triggerItemfinderScan(getTickerContext()); }, (steps, itemName) => {
    mapManager.setRepelSteps(steps);
    if (overworldHUD) overworldHUD.showToast(`🛡️ ${itemName} active! Wild encounters warded off for ${steps} steps.`);
  });
  bagUI.fieldHooks = { getTimeOfDay: () => gameClock.getTimeOfDay(), getCurrentMapId: () => mapManager.getCurrentMap()?.id, onUseEscapeRope: () => prepareEscapeRope(getTransitionContext()), onEvolved: (id) => { seenSpecies.add(id); caughtSpecies.add(id); }, hasItemfinder: () => ItemfinderRadar.hasItemfinder(inventory, storyFlags) };
  bagUI.setOnUseFishingRod((rod) => handleFishingRodUse(rod, {
    player, playerTrainerId, currentMap: mapManager.getCurrentMap(), isSurfEnabled: () => mapManager.isSurfEnabled(), storyFlags,
    getTimeOfDay: () => gameClock.getTimeOfDay(), getSpeedMultiplier: () => gameClock.playerSpeed,
    isCutsceneLocked: () => isCutsceneLocked,
    setCutsceneLocked: (v) => { isCutsceneLocked = v; },
    openDialogue: (pages, speaker, onComplete) => overworldHUD.openDialogue(pages, speaker, onComplete), triggerBattle,
  }));
  const partyUI = new PartyManagementUI('modal-container', playerParty, saveCurrentGame, inventory);
  partyUI.onEvolved = bagUI.fieldHooks.onEvolved;
  partyUI.onUseFlash = (u) => useFlashFromParty(u, getFieldObstacleContext(), () => modalRegistry.startMenuUI.closeAll());
  partyUI.onUseStrength = (u) => useStrengthFromParty(u, getFieldObstacleContext(), () => modalRegistry.startMenuUI.closeAll());
  partyUI.onUseHeadbutt = (u) => useHeadbuttFromParty(u, getFieldObstacleContext(), () => modalRegistry.startMenuUI.closeAll());
  partyUI.onUseSweetScent = (u) => useSweetScentFromParty(u, {
    getCurrentMap: () => mapManager.getCurrentMap(), getPlayerTileType: () => mapManager.getTileType(player.x, player.y),
    getTimeOfDay: () => gameClock.getTimeOfDay(), storyFlags,
    getRoamer: () => { const id = mapManager.getCurrentMap()?.id; return id ? roamingManager.getActiveRoamerOnRoute(id) : undefined; },
    isBugContestActive: () => Boolean(bugContestManager.state?.isActive),
    openDialogue: (p, s, cb) => overworldHUD.openDialogue(p, s, cb), startWildBattle: triggerBattle,
    createWild: (id, lv) => PokemonFactory.create(id, lv),
  }, () => modalRegistry.startMenuUI.closeAll());
  const missionLogUI = new MissionLogUI('modal-container', missionManager);
  itemfinderHUD = new ItemfinderHUD('overworld-hud-container');
  const namingModalUI = new NamingModalUI('overworld-hud-container');
  bugContestHUD = new BugContestHUDWidget('overworld-hud-container');
  const settings = createGameSettingsControls({
    gameClock, gameOptions, audioManager, displayThemeManager, bagUI, partyUI, saveCurrentGame,
    getStartMenuUI: () => modalRegistry.startMenuUI, getOverworldHUD: () => overworldHUD,
    getBattleHUD: () => battleHUD, getBattleRenderer: () => battleRenderer,
  });
  const { setBattleSpeed, cycleBattleSpeed, setTextSpeed, cycleTextSpeed, cyclePlayerSpeed } = settings;
  modalRegistry = new OverworldModalRegistry({
    dayCareManager, kurtCraftingManager, bugContestManager, stadiumArenaManager, audioManager, gameClock, gameOptions,
    displayThemeManager, mapManager, missionManager, roamingManager, overworldItemManager, inventory,
    playerParty, storyFlags, visitedMaps, seenSpecies, playerName, initialMapId, getCaughtSpeciesSet,
    getPlayerName: () => playerName, getPlayerTrainerId: () => playerTrainerId,
    getPlayTimeSeconds: () => playTimeSeconds, getOverworldHUD: () => overworldHUD,
    getPartyUI: () => partyUI, getBagUI: () => bagUI, getMissionLogUI: () => missionLogUI,
    getNamingModalUI: () => namingModalUI,
    canSaveGame: () => gameState === 'OVERWORLD' && !isCutsceneLocked && !overworldHUD?.isDialogueOpen(),
    saveCurrentGame, saveManager, launchStadiumChallenge,
    onFlyToLandmark: async (landmark, pokemonName) => {
      const dest = resolveFlyDestination(landmark.id);
      if (!dest) return;
      lastVisitedPokecenter = { mapId: dest.pokecenterMapId, x: dest.pokecenterX, y: dest.pokecenterY };
      overworldHUD.showToast(`🦅 ${pokemonName || 'POKéMON'} used FLY to ${landmark.name.toUpperCase()}!`);
      await executeWarpTransition({ x: player.x, y: player.y, targetMapId: dest.mapId, targetX: dest.x, targetY: dest.y, direction: 'DOWN' });
    },
    cyclePlayerSpeed, cycleBattleSpeed, setBattleSpeed, cycleTextSpeed, setTextSpeed,
  });
  const { boxManagementUI, townMapUI, deptStoreElevatorUI, radioTowerQuizUI, startMenuUI } = modalRegistry;
  const isAnyOverworldModalOpen = () => modalRegistry.isAnyModalOpen(() => gameState);
  bagUI.setSpeedMultiplier(gameClock.playerSpeed);
  partyUI.setSpeedMultiplier(gameClock.playerSpeed);
  startMenuUI.setSpeedMultiplier(gameClock.playerSpeed);
  const hud = mountOverworldHud({
    gameClock, gameOptions, audioManager, missionManager, roamingManager, modalRegistry, missionLogUI, partyUI, bagUI,
    initialMapName: initialMap.name, bootLoadRepairs, cyclePlayerSpeed, saveCurrentGame,
    onInteract: () => { handleInteract(); },
    onRadarToggle: () => OverworldTickerCoordinator.toggleLiveItemfinderRadar(getTickerContext()),
    isModalOpen: isAnyOverworldModalOpen,
    getGameState: () => gameState,
    isCutsceneLocked: () => isCutsceneLocked,
  });
  overworldHUD = hud.overworldHUD;
  const getRadioContext = () => ({
    mapId: mapManager.getCurrentMap()?.id ?? initialMapId, hour: gameClock.getSimulatedHour() ?? new Date().getHours(), weekday: gameClock.getDayOfWeek(),
    date: new Date(), flags: storyFlags, badgeCount: inventory.badges.length, caughtSpecies, save: () => void saveCurrentGame(),
    onTune: (stationId: import('./world/radio/radioStations').StationId | null) => {
      if (!isPokeFlutePlaying(stationId) || storyFlags.has('snorlax_cleared') || storyFlags.has('EVENT_FOUGHT_SNORLAX')) return;
      const mapId = mapManager.getCurrentMap()?.id ?? '';
      const snorlax = getActiveMapNpcs(mapId).find((n) => n.id === 'vermilion_city_snorlax');
      if (snorlax && isNearSleepingSnorlax(mapId, player.x, player.y, snorlax)) {
        overworldHUD.closePokegear();
        handleSleepingSnorlaxAwakening(snorlax, getNpcInteractionContext());
      }
    },
  });
  overworldHUD.setRadioContext(getRadioContext);
  const { flushBootLoadToast } = hud;
  window.updateLoaderProgress?.(40, 'Mounting overworld engine...');
  const canvasContainer = (document.getElementById('canvas-container') || document.getElementById('game-container') || document.body) as HTMLElement;
  overworldRenderer = new OverworldRenderer();
  await overworldRenderer.init(canvasContainer, { startPercent: 40, endPercent: 72, concurrency: 6, onProgress: (snap) => { window.updateLoaderProgress?.(snap.percent, snap.currentLabel); } });
  overworldRenderer.setPlayerGender(playerGender);
  mapManager.setNpcLifecycleCallbacks({
    onMapLoaded: (map) => { resetMapNpcsToOrigin(map.id); getActiveMapNpcs(map.id); },
    onMapEvicted: (mapId) => { activeNpcCache.invalidate(mapId); },
  });
  overworldRenderer.setNpcLookup((id) => getActiveMapNpcs(id));
  resetMapNpcsToOrigin(initialMap.id);
  await overworldRenderer.ensureMapTilesLoaded(initialMap, lookupMap, { startPercent: 72, endPercent: 95, concurrency: 8, onProgress: (snap) => { window.updateLoaderProgress?.(snap.percent, snap.currentLabel); } });
  applyMapStoryMutations(initialMap);
  overworldRenderer.renderMap(initialMap, lookupMap);
  syncMapOverworldItems(initialMap);
  adjacentMapPrefetcher = new AdjacentMapPrefetcher({
    mapManager, activeNpcCache,
    prepareMapNpcs: (id) => { resetMapNpcsToOrigin(id); return getActiveMapNpcs(id); },
    onWarmNpcSprites: (types) => overworldRenderer?.warmNpcSpriteTypes(types),
    onWarmMapTiles: (m) => (overworldRenderer ? overworldRenderer.ensureMapTilesLoaded(m, lookupMap) : undefined),
  });
  mapManager.setPrefetcher(adjacentMapPrefetcher);
  void adjacentMapPrefetcher.prefetchAroundMap(initialMap.id);
  window.updateLoaderProgress?.(97, 'Initializing battle engine...');
  battleRenderer = new BattleRenderer(overworldRenderer.app);
  battleRenderer.setSpeedMultiplier(gameClock.battleSpeed);
  battleHUD = new BattleHUD('battle-hud-container');
  battleHUD.setSpeedMultiplier(gameClock.battleSpeed);
  battleHUD.setTextSpeed(gameOptions.textSpeed ?? 'MID');
  window.updateLoaderProgress?.(100, 'Ready!');
  window.dismissLoader?.();
  const introSequenceUI = new IntroSequenceUI('modal-container', {
    onComplete: async ({ name, gender }) => {
      playerName = name;
      playerGender = gender;
      overworldRenderer.setPlayerGender(gender);
      const fresh = SaveManager.createFreshSaveData(name, gender);
      playerTrainerId = SaveManager.normalizeTrainerId(fresh.player.trainerId);
      playTimeSeconds = 0; playerParty.length = 0; playerBox.length = 0;
      Object.assign(inventory, SaveStateReconciler.createEmptyBag());
      defeatedTrainers.clear(); visitedMaps.clear(); visitedMaps.add('players_house_2f'); storyFlags.clear(); seenSpecies.clear(); caughtSpecies.clear();
      rivalName = 'SILVER';
      Object.assign(npcsByMap, createNpcsByMap()); filterInitialMapNpcs(npcsByMap, storyFlags);
      activeNpcCache.invalidateAll(); lastVisitedPokecenter = { mapId: 'new_bark_town', x: 13, y: 6 };
      SaveStateReconciler.resetSavedWorld({ boxManager, overworldItemManager, roamingManager, missionManager, dayCareManager, kurtCraftingManager, bugContestManager });
      gameClock.playerSpeed = gameOptions.playerSpeedDefault;
      overworldHUD.updateSpeedDisplay(gameClock.playerSpeed);
      bagUI.setSpeedMultiplier(gameClock.playerSpeed); partyUI.setSpeedMultiplier(gameClock.playerSpeed); startMenuUI.setSpeedMultiplier(gameClock.playerSpeed);
      const startMap = mapManager.setCurrentMap('players_house_2f');
      Object.assign(player, { x: 7, y: 1, targetX: 7, targetY: 1, renderX: 7, renderY: 1, direction: 'DOWN', isMoving: false, progress: 0 });
      await overworldRenderer.ensureMapTilesLoaded(startMap, lookupMap);
      overworldRenderer.renderMap(startMap, lookupMap);
      syncMapOverworldItems(startMap);
      overworldHUD.updateRouteName(startMap.name);
      overworldHUD.updatePokegear(roamingManager.getAllRoamers());
      await saveCurrentGame();
      gameState = 'OVERWORLD';
      overworldHUD.show();
      flushBootLoadToast();
      audioManager.playMapBgm(startMap.id, 0.6);
    },
  });
  const titleScreenUI = new TitleScreenUI('modal-container', initialSavePreview, gameOptions, {
    onUnlockAudio: async () => { await audioManager.unlockAudio(); },
    onContinue: async () => {
      titleScreenUI.hide();
      overworldRenderer.setPlayerGender(playerGender);
      gameState = 'OVERWORLD';
      overworldHUD.show();
      flushBootLoadToast();
      const activeMap = mapManager.setCurrentMap(initialMapId) || mapManager.getCurrentMap();
      if (activeMap) {
        SaveStateReconciler.rescueFromRebuiltTerrain(activeMap, player);
        await overworldRenderer.ensureMapTilesLoaded(activeMap, lookupMap);
        overworldRenderer.renderMap(activeMap, lookupMap);
        syncMapOverworldItems(activeMap);
        overworldHUD.updateRouteName(activeMap.name);
        audioManager.playMapBgm(activeMap.id, 0.6);
        TC.runMapEntryScripts(getTransitionContext(), activeMap.id);
      }
    },
    onNewGame: () => { titleScreenUI.hide(); introSequenceUI.start(); },
    onExportSave: () => saveManager.exportSaveJson(),
    onImportSave: async (raw: string) => {
      const ok = await saveManager.importSaveJson(raw);
      if (ok) {
        const u = await saveManager.loadGame();
        if (u) {
          hydrateFromSaveData(u);
          Object.assign(npcsByMap, createNpcsByMap());
          filterInitialMapNpcs(npcsByMap, storyFlags);
          activeNpcCache.invalidateAll();
        }
        titleScreenUI.setSavePreview(await saveManager.getSavePreview());
      }
      return ok;
    },
    onOptionsChanged: (opts) => {
      Object.assign(gameOptions, opts);
      settings.applyOptions(opts);
    },
  });
  bindOverworldKeys({
    getGameState: () => gameState, isCutsceneLocked: () => isCutsceneLocked, isAnyModalOpen: isAnyOverworldModalOpen,
    battleHUD, overworldHUD, modalRegistry, missionLogUI,
  });
  const openPcStorage = () => boxManagementUI.open(playerParty, boxManager, { onSave: syncStorageAndSave, onClose: syncStorageAndSave });
  const openDeptElevatorModal = (id: string, onSel: (mapId: string) => void) =>
    deptStoreElevatorUI.open({ currentMapId: id, onSelectFloor: (f) => onSel(f.mapId), onClose: () => {} });
  const cachedTickerContext: OverworldTickerContext & {
    dayCareManager: any; playerParty: any[]; seenSpecies: Set<string>; defeatedTrainers: Set<string>; overworldRenderer: any;
  } = {
    getGameState: () => gameState, isCutsceneLocked: () => isCutsceneLocked, setCutsceneLocked: (l: boolean) => { isCutsceneLocked = l; },
    isDialogueOpen: () => overworldHUD.isDialogueOpen(), isMenuOpen: () => startMenuUI.isOpen(), isAnyModalOpen: isAnyOverworldModalOpen,
    player, mapManager, overworldItemManager, gameClock, storyFlags, visitedMaps,
    roamingManager, missionManager, itemfinderHUD, overworldHUD, audioManager, overworldRenderer,
    getActiveMapNpcs, populateWorldNpcs, handleMapTransition, executeWarpTransition, runTrainerSightSequence,
    triggerSlowpokeWellGruntIntercept, triggerBeastsAwakeningCutscene, triggerBurnedTowerRivalBattle,
    triggerCherrygroveRivalAmbush, triggerAzaleaRivalAmbush, triggerOlivineRivalConfrontation,
    triggerIndigoPlateauRival: (coordX: number) => SC.triggerIndigoPlateauRival(cc(), coordX),
    triggerCianwoodSuicuneAndEusine, triggerRoute42Suicune, triggerRoute36Suicune, triggerVermilionPortSuicune,
    saveCurrentGame, triggerWildEncounter: async (wildPkmn, options) => triggerBattle(wildPkmn, options),
    respawnAtLastPokecenter: async () => OverworldWarpAndMapTransitionController.respawnAtLastPokecenter(getTransitionContext(), lastVisitedPokecenter, audioManager, itemfinderHUD, healPlayerParty),
    triggerBattle, addPlayTimeDelta: (dtSec) => { playTimeSeconds += dtSec; },
    isSurfEnabled: () => mapManager.isSurfEnabled(), openDeptElevatorModal,
    dayCareManager, bugContestManager, inventory, playerParty, seenSpecies, defeatedTrainers,
    onBugContestClock: () => bugContestHUD.update(bugContestManager.state.ballsRemaining, bugContestManager.state.timeRemainingSec, bugContestManager.state.bestCaughtPokemon),
    onBugContestOver: (reason) => finishBugContest(reason, {
      openDialogue: (p, s, cb) => overworldHUD.openDialogue(p, s, cb), executeWarpTransition,
      getNpcContext: getNpcInteractionContext, destroyHud: () => bugContestHUD.destroy(),
    }),
    buildTrainerTeamInstances, npcsByMap,
    lookupMap, invalidateNpcCache: (id: string) => activeNpcCache.invalidate(id),
  };
  const getTickerContext = (): typeof cachedTickerContext => {
    cachedTickerContext.player = player; cachedTickerContext.inventory = inventory; cachedTickerContext.playerParty = playerParty; cachedTickerContext.playerName = playerName; cachedTickerContext.playerTrainerId = playerTrainerId;
    return cachedTickerContext;
  };
  overworldRenderer.attachHealMachine(overworldHUD, mapManager, npcsByMap);
  const getFieldObstacleContext = (): FieldObstacleContext => ({
    playerName, playerTrainerId, playerParty, inventory, storyFlags, seenSpecies, caughtSpecies, player, mapManager, overworldItemManager,
    missionManager, visitedMaps, roamingManager,
    detectChosenStarterSpecies: () => detectChosenStarterSpecies() || null,
    openStarterChoiceModal: (id, name, type, ok, cancel) => overworldHUD.openStarterChoiceModal(id, name, type, ok, cancel),
    openDialogue: (p, s, cb) => overworldHUD.openDialogue(p, s, cb),
    openChoiceDialogue: (...a) => overworldHUD.openChoiceDialogue(...a),
    openMenuDialogue: (...a) => overworldHUD.openMenuDialogue(...a),
    showToast: (m) => overworldHUD.showToast(m),
    openPcStorage,
    openTownMap: (m, v, r) => townMapUI.open(m, v, r),
    ...modalRegistry.fieldModals(),
    handleRuinsPuzzleSolve,
    openMart: (id, s) => bagUI.openMart(id || mapManager.getCurrentMap()?.id, s),
    healPlayerParty,
    playHealingAnimation: (c) => overworldHUD.playHealingAnimation(c),
    playFieldRestAnimation: (cb) => overworldHUD.playFieldRestAnimation(cb),
    playFlashEffect: () => overworldRenderer.playFlashEffect(),
    playCutSlashEffect: (x, y) => overworldRenderer.playCutSlashEffect(x, y),
    addOverworldItemToInventory,
    removeItemBall: (f) => overworldRenderer.removeItemBall(f),
    syncMapOverworldItems,
    refreshItemfinderRadar: (s) => OverworldTickerCoordinator.refreshItemfinderRadar(s ?? false, getTickerContext()),
    saveCurrentGame,
    renderMap: (m) => overworldRenderer.renderMap(m, lookupMap),
    setSurfEnabled: (e) => mapManager.setSurfEnabled(e),
    triggerBattle,
    isItemfinderActive: () => itemfinderHUD.isActive(),
    openDeptElevatorModal,
    executeWarpTransition,
    getRadioContext,
  });
  const getNpcInteractionContext = (): NpcInteractionContext => ({
    playerName, playerGender, playerTrainerId, seenSpecies, caughtSpecies, playerBox, playerParty, inventory, storyFlags, defeatedTrainers,
    player, npcsByMap, mapManager, gameClock, audioManager, missionManager, bugContestManager, dayCareManager,
    kurtCraftingManager, boxManager, lastVisitedPokecenter,
    getRivalName: () => rivalName, setRivalName: (name: string) => { rivalName = name; }, setLastVisitedPokecenter: (loc) => { lastVisitedPokecenter = loc; },
    openDialogue: (p, s, cb) => overworldHUD.openDialogue(p, s, cb), openChoiceDialogue: (p, s, cb, o) => overworldHUD.openChoiceDialogue(p, s, cb, o),
    openMenuDialogue: (p, s, opts, cb) => overworldHUD.openMenuDialogue(p, s, opts, cb),
    playTradeAnimation: (p, cb) => overworldHUD.playTradeAnimation(p, cb), showToast: (m) => overworldHUD.showToast(m),
    healPlayerParty, playHealingAnimation: (c, cb) => overworldHUD.playHealingAnimation(c ?? 1, cb), playFieldRestAnimation: (cb) => overworldHUD.playFieldRestAnimation(cb),
    saveCurrentGame, openMart: (id, s) => bagUI.openMart(id || mapManager.getCurrentMap()?.id, s),
    openPcStorage,
    openTownMap: (m, v, r) => townMapUI.open(m, v, r), addOverworldItemToInventory, renderMap: (m) => overworldRenderer.renderMap(m, lookupMap), syncMapOverworldItems,
    setSurfEnabled: (e) => mapManager.setSurfEnabled(e), openDayCareModal: () => modalRegistry.openDayCareModal(),
    openNamingModal: (_t, d, cb) => { namingModalUI.open({ onConfirm: cb }, d); },
    openDeptElevatorModal,
    openRadioTowerQuizModal: (cb) => { radioTowerQuizUI.open({ onComplete: cb.onComplete, onClose: () => {} }); },
    openKurtCraftingModal: (cb) => modalRegistry.openKurtCraftingModal(getApricornCount, deductApricorn, cb),
    openKyleTradeModal: (cb) => modalRegistry.openKyleTradeModal(cb),
    openDiplomaModal: (opts) => modalRegistry.openDiplomaModal(opts),
    getPlayTimeSeconds: () => playTimeSeconds,
    shakeScreen,
    mountBugContestHUD: (b, t) => bugContestHUD.mount(b, t), destroyBugContestHUD: () => bugContestHUD.destroy(),
    executeWarpTransition, triggerBattle, buildTrainerTeamInstances, handleTrainerDefeatRewards,
    getOppositeDirection: (d) => OverworldTrainerSightAndTourController.getOppositeDirection(d),
    launchStadiumChallenge, runGuideGentWalkingTour, triggerBeastsAwakeningCutscene, triggerBurnedTowerRivalBattle, triggerAzaleaRivalAmbush, triggerCherrygroveRivalAmbush,
    triggerSlowpokeWellGruntIntercept, setCutsceneLocked: (l) => { isCutsceneLocked = l; }, getCutsceneContext,
  });
  const handleInteract = createInteractHandler({
    getGameState: () => gameState, isCutsceneLocked: () => isCutsceneLocked, player, mapManager, overworldHUD,
    populateWorldNpcs, getNpcInteractionContext, getFieldObstacleContext,
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { document.hidden ? overworldRenderer.app.ticker.stop() : overworldRenderer.app.ticker.start(); });
  }
  overworldRenderer.app.ticker.add((ticker) => { OverworldTickerCoordinator.updateOverworldTick(ticker.deltaMS / 1000, getTickerContext()); });
  modalRegistry.mountReportButton({
    uiOverlay: document.getElementById('ui-overlay') || document.body, mapManager, player, getGameState: () => gameState, inventory, playerParty,
  });
  window.__crystalDebug = () => {
    const map = mapManager.getCurrentMap();
    return {
      gameState,
      mapId: map?.id ?? null,
      x: player.x,
      y: player.y,
      direction: player.direction,
      isMoving: player.isMoving,
      isCutsceneLocked,
      isAnyModalOpen: isAnyOverworldModalOpen(),
      partyCount: playerParty.length,
      party: playerParty.map((p) => ({
        speciesId: p.speciesId,
        level: p.level,
        hp: p.currentHp,
        maxHp: p.stats.hp,
        isEgg: !!p.isEgg,
        totalPp: (p.moves || []).reduce((sum, m) => sum + (m.currentPp || 0), 0),
        totalMaxPp: (p.moves || []).reduce((sum, m) => sum + (m.maxPp || 0), 0),
      })),
      storyFlags: Array.from(storyFlags),
      battle: BattleSessionDebug.get(),
      npcs: map
        ? (npcsByMap[map.id] ?? [])
            .filter((n) => isNpcActiveForStoryFlags(n.id, storyFlags))
            .map((n) => ({ id: n.id, x: n.x, y: n.y }))
        : [],
    };
  };
  if (import.meta.env.DEV) { window.syncGitHubIssues = syncGitHubIssues; }
  console.log('⚡ Crystal Overdrive 100% playable & booted!');
}
window.addEventListener('DOMContentLoaded', bootstrap);
