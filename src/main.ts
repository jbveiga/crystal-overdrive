/**
 * @fileoverview Application bootstrap, engine initialization, and top-level lifecycle coordination.
 * @module main
 * @role Application Root Coordinator
 * @exports bootstrap
 * @layer core
 * @sections L1-7: Micro-Header & Types | L8-372: Core Implementation | L373-744: Public Interface & Exports
 */
import { GameClock } from './core/GameClock';
import { prepareEscapeRope } from './world/escapeRope';
import { useFlashFromParty } from './world/caveLighting';
import { eventBus } from './core/EventBus';
import { AssetManifestQueue } from './core/AssetManifestQueue';
import { MapManager } from './world/MapManager';
import { GridPhysics, type GridEntity } from './world/GridPhysics';
import { OverworldRenderer } from './render/OverworldRenderer';
import { OverworldHUD } from './ui/OverworldHUD';
import { BattleRenderer } from './render/BattleRenderer';
import { BattleHUD } from './ui/BattleHUD';
import { StadiumArenaManager } from './battle/StadiumArenaManager';
import { PokemonFactory } from './battle/PokemonFactory';
import { BattleSessionController } from './battle/BattleSessionController';
import { FieldObstacleDispatcher, createDefaultNpcInteractionRouter, handleFishingRodUse } from './world/interactions';
import type {
  BattleSessionContext, FieldObstacleContext, NpcInteractionContext,
  TriggerBattleOptions, OverworldTransitionContext, OverworldTrainerSightContext, OverworldTickerContext,
} from './types/gameContext';
import { MoveReplacementModalUI } from './ui/MoveReplacementModalUI';
import { BattleAudio } from './audio/BattleAudio';
import { AudioManager } from './audio/AudioManager';
import { RoamingManager } from './world/RoamingManager';
import {
  SaveManager,
  formatBootLoadRepairToast,
  type BootLoadRepair,
} from './core/SaveManager';
import { SaveStateReconciler } from './core/SaveStateReconciler';
import { BagAndMartUI } from './ui/BagAndMartUI';
import { PartyManagementUI } from './ui/PartyManagementUI';
import { TitleScreenUI } from './ui/TitleScreenUI';
import { IntroSequenceUI } from './ui/IntroSequenceUI';
import { MissionLogUI } from './ui/MissionLogUI';
import { MissionManager } from './world/MissionManager';
import { OverworldItemManager } from './world/OverworldItemManager';
import { ItemfinderHUD } from './ui/ItemfinderHUD';
import { NamingModalUI } from './ui/NamingModalUI';
import { BoxManager } from './world/StorageManager';
import { DayCareManager } from './world/DayCareManager';
import { BugContestManager } from './world/BugContestManager';
import { BugContestHUDWidget } from './ui/BugContestHUDWidget';
import { KurtCraftingManager } from './world/KurtCraftingManager';
import { EvolutionSceneUI } from './ui/EvolutionSceneUI';
import { ensureGlobalNeoKantoStyles } from './ui/styles/globalNeoKantoStyles';
import { DisplayThemeManager } from './ui/DisplayThemeManager';
import type { MapData, WarpEvent, Direction, PokemonInstance, PlayerGender, GameOptions, SpeedMultiplier } from './types/game';
import {
  createNpcsByMap, DAY_SIBLINGS, GUIDE_GENT_TOUR_LEGS, isNpcActiveForStoryFlags, applyMapNpcStoryMutations,
  applyStoryRecoveryFlags, filterInitialMapNpcs,
} from './world/npcData';
import { TrackedStoryFlagSet, ActiveNpcCache } from './world/ActiveNpcCache';
import { AdjacentMapPrefetcher } from './world/AdjacentMapPrefetcher';
export { npcsByMap, createNpcsByMap, DAY_SIBLINGS, GUIDE_GENT_TOUR_LEGS, isNpcActiveForStoryFlags, applyMapNpcStoryMutations } from './world/npcData';
import { syncGitHubIssues } from './sync/githubSync';
import { StoryCutscenes, type StoryCutsceneContext } from './world/StoryCutscenes';
import { OverworldWarpAndMapTransitionController } from './world/OverworldWarpAndMapTransitionController';
import { OverworldTrainerSightAndTourController } from './world/OverworldTrainerSightAndTourController';
import { OverworldTickerCoordinator } from './world/OverworldTickerCoordinator';
import { OverworldModalRegistry } from './ui/OverworldModalRegistry';
import { resolveFlyDestination } from './world/townMapData';
declare global {
  interface Window {
    updateLoaderProgress?: (pct: number, label: string) => void;
    dismissLoader?: () => void;
    syncGitHubIssues?: typeof syncGitHubIssues;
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
  let modalRegistry!: OverworldModalRegistry, cycleBattleSpeed!: () => SpeedMultiplier;
  let adjacentMapPrefetcher: AdjacentMapPrefetcher | null = null;
  let setBattleSpeed!: (speed: SpeedMultiplier) => SpeedMultiplier, cyclePlayerSpeed!: () => SpeedMultiplier;
  let setTextSpeed!: (speed: GameOptions['textSpeed']) => GameOptions['textSpeed'], cycleTextSpeed!: () => GameOptions['textSpeed'];
  const npcsByMap: Record<string, GridEntity[]> = createNpcsByMap();
  filterInitialMapNpcs(npcsByMap, storyFlags);
  applyStoryRecoveryFlags(storyFlags, defeatedTrainers, inventory);
  const stadiumArenaManager = new StadiumArenaManager();
  const lookupMap = (id: string) => mapManager.getMap(id);
  const getActiveMapNpcs = (mapId: string): GridEntity[] => activeNpcCache.getActiveNpcs(mapId, npcsByMap[mapId], storyFlags, isNpcActiveForStoryFlags);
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
    lookupMap, getActiveMapNpcs, eventBus, triggerAzaleaRivalAmbush, playerName, inventory, audioManager,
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
  // Pre-loads critical maps (standalone/from ./assets/data/world_maps.json)
  const criticalBootMapIds = Array.from(new Set([initialMapId, 'new_bark_town', 'players_house_2f', 'players_house_1f']));
  const bootMapManifest = new AssetManifestQueue();
  for (const mapId of criticalBootMapIds) bootMapManifest.enqueue({ id: `boot_map:${mapId}`, label: `Loading map ${mapId}.json`, category: 'MAP_JSON', execute: async () => { await ensureMapAndNeighborsLoaded(mapId); } });
  await bootMapManifest.run({ startPercent: 12, endPercent: 40, concurrency: 4, onProgress: (s) => { window.updateLoaderProgress?.(s.percent, s.currentLabel); } });
  let initialMap;
  ({ initialMap, initialMapId, initialPlayerX, initialPlayerY } = SaveStateReconciler.resolveBootInitialMap(mapManager, player, initialMapId, initialPlayerX, initialPlayerY, bootLoadRepairs));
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
  const bagUI = new BagAndMartUI('modal-container', inventory, playerParty, () => { saveCurrentGame(); }, () => { OverworldTickerCoordinator.triggerItemfinderScan(getTickerContext()); }, (steps, itemName) => {
    mapManager.setRepelSteps(steps);
    if (overworldHUD) overworldHUD.showToast(`🛡️ ${itemName} active! Wild encounters warded off for ${steps} steps.`);
  });
  bagUI.fieldHooks = { getTimeOfDay: () => gameClock.getTimeOfDay(), onUseEscapeRope: () => prepareEscapeRope(getTransitionContext()), onEvolved: (id) => { seenSpecies.add(id); caughtSpecies.add(id); } };
  bagUI.setOnUseFishingRod((rod) => handleFishingRodUse(rod, {
    player, currentMap: mapManager.getCurrentMap(), isSurfEnabled: () => mapManager.isSurfEnabled(),
    getTimeOfDay: () => gameClock.getTimeOfDay(), getSpeedMultiplier: () => gameClock.playerSpeed,
    isCutsceneLocked: () => isCutsceneLocked,
    setCutsceneLocked: (locked) => { isCutsceneLocked = locked; },
    openDialogue: (pages, speaker, onComplete) => overworldHUD.openDialogue(pages, speaker, onComplete), triggerBattle,
  }));
  const partyUI = new PartyManagementUI('modal-container', playerParty, () => { saveCurrentGame(); });
  partyUI.onUseFlash = (u) => useFlashFromParty(u, getFieldObstacleContext(), () => modalRegistry.startMenuUI.closeAll());
  const missionLogUI = new MissionLogUI('modal-container', missionManager);
  itemfinderHUD = new ItemfinderHUD('overworld-hud-container');
  const namingModalUI = new NamingModalUI('overworld-hud-container');
  bugContestHUD = new BugContestHUDWidget('overworld-hud-container');
  setBattleSpeed = (speed: SpeedMultiplier): SpeedMultiplier => {
    gameClock.battleSpeed = speed; gameOptions.battleSpeedMultiplier = speed;
    if (battleRenderer) battleRenderer.setSpeedMultiplier(speed);
    if (battleHUD) battleHUD.setSpeedMultiplier(speed);
    void saveCurrentGame();
    return speed;
  };
  cycleBattleSpeed = (): SpeedMultiplier => setBattleSpeed(gameClock.battleSpeed === 1 ? 2 : gameClock.battleSpeed === 2 ? 3 : 1);
  setTextSpeed = (speed: GameOptions['textSpeed']): GameOptions['textSpeed'] => {
    gameOptions.textSpeed = speed;
    if (overworldHUD) overworldHUD.setTextSpeed(speed);
    if (battleHUD) battleHUD.setTextSpeed(speed);
    void saveCurrentGame();
    return speed;
  };
  cycleTextSpeed = (): GameOptions['textSpeed'] => {
    const speeds: Array<GameOptions['textSpeed']> = ['SLOW', 'MID', 'FAST', 'INSTANT'];
    return setTextSpeed(speeds[(speeds.indexOf(gameOptions.textSpeed ?? 'MID') + 1) % speeds.length]);
  };
  cyclePlayerSpeed = (): SpeedMultiplier => {
    const newSpeed = gameClock.cyclePlayerSpeed();
    gameOptions.playerSpeedDefault = newSpeed;
    bagUI.setSpeedMultiplier(newSpeed);
    partyUI.setSpeedMultiplier(newSpeed);
    modalRegistry.startMenuUI.setSpeedMultiplier(newSpeed);
    if (overworldHUD) overworldHUD.updateSpeedDisplay(newSpeed);
    eventBus.emit('player:speedChanged', { playerSpeed: newSpeed });
    void saveCurrentGame();
    return newSpeed;
  };
  modalRegistry = new OverworldModalRegistry({
    dayCareManager, kurtCraftingManager, bugContestManager, stadiumArenaManager, audioManager, gameClock, gameOptions,
    displayThemeManager, mapManager, missionManager, roamingManager, overworldItemManager, inventory,
    playerParty, storyFlags, visitedMaps, seenSpecies, playerName, initialMapId, getCaughtSpeciesSet,
    getPlayerName: () => playerName,
    getPlayTimeSeconds: () => playTimeSeconds, getOverworldHUD: () => overworldHUD,
    getPartyUI: () => partyUI, getBagUI: () => bagUI, getMissionLogUI: () => missionLogUI,
    getNamingModalUI: () => namingModalUI, saveCurrentGame, saveManager, launchStadiumChallenge,
    onFlyToLandmark: async (landmark, pokemonName) => {
      const dest = resolveFlyDestination(landmark.id);
      if (!dest) return;
      lastVisitedPokecenter = { mapId: dest.pokecenterMapId, x: dest.pokecenterX, y: dest.pokecenterY };
      overworldHUD.showToast(`🦅 ${pokemonName || 'POKéMON'} used FLY to ${landmark.name.toUpperCase()}!`);
      await executeWarpTransition({ x: player.x, y: player.y, targetMapId: dest.mapId, targetX: dest.x, targetY: dest.y, direction: 'DOWN' });
    },
    cyclePlayerSpeed, cycleBattleSpeed, setBattleSpeed, cycleTextSpeed, setTextSpeed,
  });
  const { boxManagementUI, townMapUI, ruinsPuzzleModalUI, dayCareModalUI, deptStoreElevatorUI, radioTowerQuizUI, startMenuUI } = modalRegistry;
  const isAnyOverworldModalOpen = () => modalRegistry.isAnyModalOpen(() => gameState);
  bagUI.setSpeedMultiplier(gameClock.playerSpeed);
  partyUI.setSpeedMultiplier(gameClock.playerSpeed);
  startMenuUI.setSpeedMultiplier(gameClock.playerSpeed);
  overworldHUD = new OverworldHUD('overworld-hud-container', {
    onSpeedCycle: () => cyclePlayerSpeed(),
    onMuteToggle: () => {
      const m = audioManager.toggleMute();
      gameOptions.muted = m;
      void saveCurrentGame();
      return m;
    },
    onMenuToggle: () => {
      if (dayCareModalUI.isOpen()) return dayCareModalUI.close();
      if (ruinsPuzzleModalUI.isOpen()) return ruinsPuzzleModalUI.close();
      if (boxManagementUI.isOpen()) return boxManagementUI.close();
      if (townMapUI.isOpen()) return townMapUI.close();
      if (deptStoreElevatorUI.isOpen()) return deptStoreElevatorUI.close();
      if (radioTowerQuizUI.isOpen()) return radioTowerQuizUI.close();
      if (modalRegistry.isKurtCraftingOpen()) return modalRegistry.closeKurtCrafting();
      if (missionLogUI.isOpen()) return missionLogUI.hide();
      if (partyUI.isOpen()) return partyUI.hide();
      if (bagUI.isOpen()) return bagUI.hide();
      startMenuUI.toggle();
    },
    onPartyOpen: () => { startMenuUI.closeAll(); bagUI.hide(); partyUI.open(); },
    onBagOpen: () => { startMenuUI.closeAll(); partyUI.hide(); bagUI.open('ITEMS'); },
    onMartOpen: () => { startMenuUI.closeAll(); partyUI.hide(); bagUI.openMart(); },
    onSaveGame: () => { saveCurrentGame(); },
    onInteract: () => { handleInteract(); },
    onRadarToggle: () => OverworldTickerCoordinator.toggleLiveItemfinderRadar(getTickerContext()),
    isModalOpen: isAnyOverworldModalOpen,
  });
  overworldHUD.updateSpeedDisplay(gameClock.playerSpeed);
  overworldHUD.setTouchControlStyle(gameOptions.touchControlStyle || 'DPAD');
  if (gameOptions.gamepadActive !== undefined) overworldHUD.setGamepadVisible(gameOptions.gamepadActive);
  overworldHUD.setTextSpeed(gameOptions.textSpeed ?? 'MID');
  overworldHUD.updateMuteDisplay(audioManager.isMuted());
  overworldHUD.updateRouteName(initialMap.name);
  overworldHUD.updatePokegear(roamingManager.getAllRoamers());
  overworldHUD.hide();
  let pendingBootLoadToast = formatBootLoadRepairToast(bootLoadRepairs);
  const flushBootLoadToast = () => {
    if (!pendingBootLoadToast) return;
    overworldHUD.showToast(pendingBootLoadToast);
    pendingBootLoadToast = null;
  };
  missionManager.setCallbacks({
    onMissionUnlocked: (m) => overworldHUD.showMissionToast(m.title, m.summary, 'unlocked'),
    onMissionAdvanced: (m, s) => overworldHUD.showMissionToast(m.title, s.description, 'progress'),
    onMissionCompleted: (m) => { BattleAudio.playOverworldSound('KEY_ITEM'); overworldHUD.showMissionToast(m.title, 'All objectives completed!', 'completed'); },
  });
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
      audioManager.setBgmVolume(opts.bgmVolume); audioManager.setSfxVolume(opts.soundVolume);
      gameClock.playerSpeed = opts.playerSpeedDefault;
      if (opts.battleSpeedMultiplier) setBattleSpeed(opts.battleSpeedMultiplier);
      if (opts.textSpeed) setTextSpeed(opts.textSpeed);
      if (opts.touchControlStyle) overworldHUD.setTouchControlStyle(opts.touchControlStyle);
      if (opts.crtScanlines !== undefined) displayThemeManager.setCrtScanlines(opts.crtScanlines);
      if (opts.gbcPalette) displayThemeManager.setPalette(opts.gbcPalette);
      if (opts.lowHpBeepEnabled !== undefined) BattleAudio.setLowHpBeepEnabled(opts.lowHpBeepEnabled);
      if (opts.chiptuneMode !== undefined) audioManager.setChiptuneMode(opts.chiptuneMode);
      overworldHUD.updateSpeedDisplay(gameClock.playerSpeed);
      bagUI.setSpeedMultiplier(gameClock.playerSpeed); partyUI.setSpeedMultiplier(gameClock.playerSpeed); startMenuUI.setSpeedMultiplier(gameClock.playerSpeed);
      void saveCurrentGame();
    },
  });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Shift' && !e.repeat && gameState === 'BATTLE') return battleHUD.triggerSpeedToggle();
    if (gameState === 'OVERWORLD') {
      if (e.defaultPrevented) return;
      if (townMapUI.isOpen()) return townMapUI.handleKeyDown(e);
      if (missionLogUI.isOpen()) return missionLogUI.handleKeyDown(e);
      if (startMenuUI.isOpen()) return startMenuUI.handleKeyDown(e);
      if (!isAnyOverworldModalOpen() && !overworldHUD.isDialogueOpen() && !isCutsceneLocked && !e.repeat) {
        if (startMenuUI.handleOverworldShortcutKey(e.code, e.shiftKey)) e.preventDefault();
      }
    }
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
    triggerCianwoodSuicuneAndEusine, triggerRoute42Suicune, triggerRoute36Suicune, triggerVermilionPortSuicune,
    saveCurrentGame, triggerWildEncounter: async (wildPkmn, options) => triggerBattle(wildPkmn, options),
    triggerBattle, addPlayTimeDelta: (dtSec) => { playTimeSeconds += dtSec; },
    isSurfEnabled: () => mapManager.isSurfEnabled(), openDeptElevatorModal,
    dayCareManager, bugContestManager, inventory, playerParty, seenSpecies, defeatedTrainers,
    buildTrainerTeamInstances, npcsByMap,
  };
  const getTickerContext = (): typeof cachedTickerContext => {
    cachedTickerContext.player = player; cachedTickerContext.inventory = inventory; cachedTickerContext.playerParty = playerParty; cachedTickerContext.playerName = playerName;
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
    openRuinsPuzzleModal: (cb) => ruinsPuzzleModalUI.open(cb),
    handleRuinsPuzzleSolve,
    openMart: (id?: string) => bagUI.openMart(id || mapManager.getCurrentMap()?.id),
    healPlayerParty,
    playHealingAnimation: (c) => overworldHUD.playHealingAnimation(c),
    playFieldRestAnimation: () => overworldHUD.playFieldRestAnimation(),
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
  });
  const npcInteractionRouter = createDefaultNpcInteractionRouter();
  const getNpcInteractionContext = (): NpcInteractionContext => ({
    playerName, seenSpecies, caughtSpecies, playerBox, playerParty, inventory, storyFlags, defeatedTrainers,
    player, npcsByMap, mapManager, gameClock, audioManager, missionManager, bugContestManager, dayCareManager,
    kurtCraftingManager, boxManager, lastVisitedPokecenter,
    getRivalName: () => rivalName, setRivalName: (name: string) => { rivalName = name; }, setLastVisitedPokecenter: (loc) => { lastVisitedPokecenter = loc; },
    openDialogue: (p, s, cb) => overworldHUD.openDialogue(p, s, cb), openChoiceDialogue: (p, s, cb, o) => overworldHUD.openChoiceDialogue(p, s, cb, o),
    openMenuDialogue: (p, s, opts, cb) => overworldHUD.openMenuDialogue(p, s, opts, cb),
    playTradeAnimation: (p, cb) => overworldHUD.playTradeAnimation(p, cb), showToast: (m) => overworldHUD.showToast(m),
    healPlayerParty, playHealingAnimation: (c, cb) => overworldHUD.playHealingAnimation(c ?? 1, cb), playFieldRestAnimation: (cb) => overworldHUD.playFieldRestAnimation(cb),
    saveCurrentGame, openMart: (id?: string) => bagUI.openMart(id || mapManager.getCurrentMap()?.id),
    openPcStorage,
    openTownMap: (m, v, r) => townMapUI.open(m, v, r), addOverworldItemToInventory, renderMap: (m) => overworldRenderer.renderMap(m, lookupMap), syncMapOverworldItems,
    setSurfEnabled: (e) => mapManager.setSurfEnabled(e), openDayCareModal: () => modalRegistry.openDayCareModal(),
    openNamingModal: (_t, d, cb) => { namingModalUI.open({ onConfirm: cb }, d); },
    openDeptElevatorModal,
    openRadioTowerQuizModal: (cb) => { radioTowerQuizUI.open({ onComplete: cb.onComplete, onClose: () => {} }); },
    openKurtCraftingModal: (cb) => modalRegistry.openKurtCraftingModal(getApricornCount, deductApricorn, cb),
    openKyleTradeModal: (cb) => modalRegistry.openKyleTradeModal(cb),
    shakeScreen,
    mountBugContestHUD: (b, t) => bugContestHUD.mount(b, t), destroyBugContestHUD: () => bugContestHUD.destroy(),
    executeWarpTransition, triggerBattle, buildTrainerTeamInstances, handleTrainerDefeatRewards,
    getOppositeDirection: (d) => OverworldTrainerSightAndTourController.getOppositeDirection(d),
    launchStadiumChallenge, runGuideGentWalkingTour, triggerBeastsAwakeningCutscene, triggerBurnedTowerRivalBattle, triggerAzaleaRivalAmbush, triggerCherrygroveRivalAmbush,
    triggerSlowpokeWellGruntIntercept, setCutsceneLocked: (l) => { isCutsceneLocked = l; }, getCutsceneContext,
  });
  const handleInteract = () => {
    if (gameState !== 'OVERWORLD' || isCutsceneLocked || player.isMoving || overworldHUD.isDialogueOpen()) return;
    const currentMap = mapManager.getCurrentMap();
    if (!currentMap) return;
    const { dx, dy } = GridPhysics.getDirectionDelta(player.direction);
    const facingX = player.x + dx, facingY = player.y + dy;
    const acrossX = player.x + dx * 2, acrossY = player.y + dy * 2;
    const visibleWorldNpcs = populateWorldNpcs(currentMap);
    for (let i = 0; i < visibleWorldNpcs.length; i++) {
      const targetNpc = visibleWorldNpcs[i];
      const npcWorldX = targetNpc.x + (targetNpc.worldOffsetX || 0), npcWorldY = targetNpc.y + (targetNpc.worldOffsetY || 0);
      if ((npcWorldX === facingX && npcWorldY === facingY) || (targetNpc.talkAcrossCounter === true && npcWorldX === acrossX && npcWorldY === acrossY)) {
        npcInteractionRouter.dispatch(targetNpc, currentMap, getNpcInteractionContext());
        return;
      }
    }
    if (FieldObstacleDispatcher.handleFieldAndBgInteraction(getFieldObstacleContext(), currentMap, facingX, facingY)) return;
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { document.hidden ? overworldRenderer.app.ticker.stop() : overworldRenderer.app.ticker.start(); });
  }
  overworldRenderer.app.ticker.add((ticker) => { OverworldTickerCoordinator.updateOverworldTick(ticker.deltaMS / 1000, getTickerContext()); });
  modalRegistry.mountReportButton({
    uiOverlay: document.getElementById('ui-overlay') || document.body, mapManager, player, getGameState: () => gameState, inventory, playerParty,
  });
  if (import.meta.env.DEV) { window.syncGitHubIssues = syncGitHubIssues; }
  console.log('⚡ Crystal Overdrive Vertical Slice 100% playable & booted!');
}
window.addEventListener('DOMContentLoaded', bootstrap);
