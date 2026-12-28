/**
 * Headless game harness for end-to-end playthrough tests.
 * Loads real MapData from disk, real NPCs, real interaction routers,
 * real warp/transition controllers, and real StoryCutscenes (with battles forced to win).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Direction, MapData, PokemonInstance, WarpEvent } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import type { GridEntity } from '../../src/world/GridPhysics';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { MissionManager } from '../../src/world/MissionManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { BugContestManager } from '../../src/world/BugContestManager';
import { ActiveNpcCache, TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { createNpcsByMap, filterInitialMapNpcs, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { StoryCutscenes } from '../../src/world/StoryCutscenes';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { eventBus } from '../../src/core/EventBus';
import { createPlaythroughNavigator, opposite, type DialogueEntry } from './playthroughNavigator';

const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

function loadMapFromDisk(mapId: string): MapData | null {
  const filePath = path.join(MAPS_DIR, `${mapId}.json`);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as MapData;
}

export function createHarness() {
  const mapManager = new MapManager();
  const missingIds = new Set<string>();
  const origGetMap = mapManager.getMap.bind(mapManager);
  const ensureLoaded = (id: string): MapData | undefined => {
    const existing = origGetMap(id);
    if (existing) return existing;
    if (missingIds.has(id)) return undefined;
    const data = loadMapFromDisk(id);
    if (data) {
      mapManager.registerMap(data);
      return data;
    }
    missingIds.add(id);
    return undefined;
  };
  mapManager.getMap = (id: string) => origGetMap(id) ?? ensureLoaded(id);
  mapManager.ensureZoneAndConnectionsLoaded = async (id: string) => {
    const m = mapManager.getMap(id);
    if (m?.connections) {
      for (const c of Object.values(m.connections)) {
        if (c?.mapId) mapManager.getMap(c.mapId);
      }
    }
    return m;
  };

  const storyFlags = new TrackedStoryFlagSet();
  const defeatedTrainers = new Set<string>();
  const visitedMaps = new Set<string>(['players_house_2f']);
  const seenSpecies = new Set<string>();
  const caughtSpecies = new Set<string>();
  const playerParty: PokemonInstance[] = [];
  const inventory: any = SaveStateReconciler.createEmptyBag();
  const npcsByMap = createNpcsByMap();
  filterInitialMapNpcs(npcsByMap, storyFlags);

  const activeNpcCache = new ActiveNpcCache();
  const overworldItemManager = new OverworldItemManager();
  const missionManager = new MissionManager();
  const roamingManager = new RoamingManager();
  const dayCareManager = new DayCareManager();
  const bugContestManager = new BugContestManager();
  const router = createDefaultNpcInteractionRouter();

  const dialogues: DialogueEntry[] = [];
  const toasts: string[] = [];
  const battles: Array<{ name: string; isTrainer: boolean; isGymLeader: boolean }> = [];
  const log: string[] = [];

  let heldDir: Direction | null = null;
  let cutsceneLocked = false;
  let rivalName = 'SILVER';
  const playerName = 'GOLD';
  let lastVisitedPokecenter = { mapId: 'new_bark_town', x: 13, y: 6 };

  const player: GridEntity = {
    id: 'player',
    isPlayer: true,
    x: 7,
    y: 1,
    gridX: 7,
    gridY: 1,
    targetX: 7,
    targetY: 1,
    renderX: 7,
    renderY: 1,
    direction: 'DOWN',
    isMoving: false,
    progress: 0,
    turnDelayTimer: 0,
  };

  const startMap = ensureLoaded('players_house_2f')!;
  mapManager.setCurrentMap(startMap.id);

  const getActiveMapNpcs = (mapId: string): GridEntity[] => {
    const raw = npcsByMap[mapId] || [];
    return activeNpcCache.getActiveNpcs(mapId, raw, storyFlags, isNpcActiveForStoryFlags);
  };

  const lookupMap = (id: string) => mapManager.getMap(id);

  const flushDialogueQueue = () => {
    // Dialogues invoke onComplete synchronously in the harness (player presses A through pages)
  };

  const overworldHUD: any = {
    getHeldDirection: () => heldDir,
    consumePendingTouchTurnDirection: () => null,
    isDialogueOpen: () => false,
    setPlayerDirection: () => {},
    updateRouteName: () => {},
    updatePokegear: () => {},
    showRoamerAlert: () => {},
    hideRoamerAlert: () => {},
    showToast: (msg: string) => {
      toasts.push(msg);
    },
    openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => {
      dialogues.push({ speaker, pages });
      if (onComplete) onComplete();
    },
    openChoicePrompt: (_title: string, _opts: any[], onSelect: (idx: number) => void) => {
      onSelect(0);
    },
    openYesNoPrompt: (_msg: string, onYes: () => void) => {
      onYes();
    },
    playHealingAnimation: (_n: number, cb?: () => void) => cb?.(),
    playFieldRestAnimation: (cb?: () => void) => cb?.(),
    openStarterChoiceModal: (_speciesId: string, _name: string, _type: string, onConfirm: () => void) => onConfirm(),
    openRivalNamingModal: (cb: (name: string) => void) => cb('SILVER'),
  };

  const overworldRenderer: any = {
    updateAmbientLighting: () => {},
    setCaveLighting: () => {},
    renderMap: () => {},
    renderOverworldItems: () => {},
    evictDistantTileTextures: () => {},
    ensureMapTilesLoaded: async () => {},
    spawnGrassRustle: () => {},
    showExclamationBubble: async () => {},
    animateNpcMove: async (npc: GridEntity, tx: number, ty: number) => {
      npc.x = tx; npc.y = ty; npc.gridX = tx; npc.gridY = ty;
      npc.targetX = tx; npc.targetY = ty; npc.renderX = tx; npc.renderY = ty;
      npc.isMoving = false; npc.progress = 0;
    },
    playDoorwayFade: async (midCb: () => Promise<void> | void) => {
      await midCb();
    },
    playScreenShake: async () => {},
    setCutsceneCameraOffset: () => {},
    setBeastsVisible: () => {},
  };

  const audioManager: any = {
    playMapBgm: () => {},
    playSfx: () => {},
    playBattleBgm: () => {},
    restoreOverworldBgm: () => {},
  };

  const itemfinderHUD: any = {
    isActive: () => false,
    updateReading: () => {},
  };

  const gameClock: any = {
    playerSpeed: 1,
    battleSpeed: 1,
    tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
    getTimeOfDay: () => 'DAY',
  };

  const detectChosenStarterSpecies = () => {
    if (storyFlags.has('starter_chikorita')) return 'chikorita';
    if (storyFlags.has('starter_cyndaquil')) return 'cyndaquil';
    if (storyFlags.has('starter_totodile')) return 'totodile';
    return null;
  };

  const addOverworldItemToInventory = (itemId: string) => {
    const lower = itemId.toLowerCase();
    if (lower.startsWith('tm') || lower.startsWith('hm')) {
      if (!inventory.tms) inventory.tms = [];
      const upper = itemId.toUpperCase();
      if (!inventory.tms.includes(upper)) inventory.tms.push(upper);
      return;
    }
    if (!inventory.items) inventory.items = {};
    inventory.items[itemId] = (inventory.items[itemId] || 0) + 1;
  };

  const healPlayerParty = () => {
    for (const p of playerParty) {
      p.currentHp = p.stats.hp;
      p.status = 'NONE';
      for (const m of p.moves) m.pp = m.maxPp;
    }
  };

  const saveCurrentGame = async () => {};

  const buildTrainerTeamInstances = (npc: GridEntity): PokemonInstance[] =>
    OverworldTrainerSightAndTourController.buildTrainerTeamInstances(npc);

  const handleTrainerDefeatRewards = (npc: GridEntity) => {
    if (npc.trainerId) defeatedTrainers.add(npc.trainerId);
    if (typeof npc.moneyReward === 'number') {
      inventory.money = (inventory.money || 0) + npc.moneyReward;
    }
  };

  const triggerBattle = (opponent: PokemonInstance, options?: any) => {
    battles.push({
      name: options?.trainerName || opponent.speciesId,
      isTrainer: Boolean(options?.isTrainer),
      isGymLeader: Boolean(options?.isGymLeader),
    });
    // Force battle to a win immediately (player beats opponent)
    options?.onVictory?.();
    options?.onBattleEnd?.({ outcome: 'VICTORY', winner: 'PLAYER' });
  };

  const triggerWildEncounter = () => {
    // Skip random wild battles by winning/fleeing during traversal
  };

  let pendingWarp: Promise<void> | null = null;
  let lastBlockedWarp: { mapId: string; warp: WarpEvent; dialogue: DialogueEntry | undefined } | null = null;

  const cutsceneCtx: any = {
    player,
    storyFlags,
    defeatedTrainers,
    playerParty,
    rivalName,
    playerName,
    audioManager,
    overworldRenderer,
    overworldHUD,
    npcsByMap,
    gameClock,
    mapManager,
    roamingManager,
    missionManager,
    executeWarpTransition: (w: WarpEvent) => executeWarpTransition(w),
    triggerBattle,
    buildTrainerTeamInstances,
    handleTrainerDefeatRewards,
    saveCurrentGame,
    setCutsceneLocked: (v: boolean) => { cutsceneLocked = v; },
    schedule: (cb: () => void) => { cb(); return 0; },
  };

  const transitionCtx: any = {
    mapManager,
    player,
    storyFlags,
    defeatedTrainers,
    visitedMaps,
    inventory,
    playerParty,
    playerName,
    overworldHUD,
    overworldRenderer,
    overworldItemManager,
    missionManager,
    roamingManager,
    eventBus,
    audioManager,
    activeNpcCache,
    lookupMap,
    npcsByMap,
    getActiveMapNpcs,
    getRivalName: () => rivalName,
    setCutsceneLocked: (v: boolean) => { cutsceneLocked = v; },
    saveCurrentGame,
    setLastVisitedPokecenter: (v: any) => { lastVisitedPokecenter = v; },
    detectChosenStarterSpecies,
    triggerAzaleaRivalAmbush: () => StoryCutscenes.triggerAzaleaRivalAmbush(cutsceneCtx),
    triggerCanvasEarthquake: () => {},
    boxManager: { getCurrentBox: () => ({ pokemon: [] }) },
  };

  const executeWarpTransition = (warp: WarpEvent): Promise<void> => {
    const beforeMap = mapManager.getCurrentMap()?.id;
    const beforeDialogues = dialogues.length;
    const p = OverworldWarpAndMapTransitionController.executeWarpTransition(transitionCtx, warp).then(() => {
      const afterMap = mapManager.getCurrentMap()?.id;
      if (afterMap === beforeMap && dialogues.length > beforeDialogues) {
        lastBlockedWarp = { mapId: beforeMap!, warp, dialogue: dialogues[dialogues.length - 1] };
      }
      activeNpcCache.invalidateAll();
    });
    pendingWarp = p;
    return p;
  };

  const handleMapTransition = (entity: GridEntity) => {
    OverworldWarpAndMapTransitionController.handleMapTransition(transitionCtx, entity);
  };

  const tickerCtx: any = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => cutsceneLocked,
    player,
    mapManager,
    gameClock,
    overworldRenderer,
    overworldHUD,
    playerName,
    npcsByMap,
    invalidateNpcCache: (mapId: string) => activeNpcCache.invalidate(mapId),
    setCutsceneLocked: (v: boolean) => { cutsceneLocked = v; },
    schedule: (cb: () => void) => { cb(); return 0; },
    getActiveMapNpcs,
    populateWorldNpcs: (m: MapData | null) => OverworldWarpAndMapTransitionController.populateWorldNpcs(transitionCtx, m),
    handleMapTransition,
    executeWarpTransition,
    runTrainerSightSequence: async (trainer: GridEntity) => {
      if (trainer.trainerId) defeatedTrainers.add(trainer.trainerId);
      const team = buildTrainerTeamInstances(trainer);
      if (team.length > 0) {
        triggerBattle(team[0], {
          isTrainer: true,
          trainerName: trainer.trainerName || trainer.speaker || trainer.id,
          trainerTeam: team,
          onVictory: () => handleTrainerDefeatRewards(trainer),
        });
      }
    },
    triggerSlowpokeWellGruntIntercept: async (grunt: GridEntity) => {
      if (grunt.trainerId) defeatedTrainers.add(grunt.trainerId);
      const team = buildTrainerTeamInstances(grunt);
      if (team.length > 0) {
        triggerBattle(team[0], {
          isTrainer: true,
          trainerName: grunt.trainerName || grunt.speaker || grunt.id,
          trainerTeam: team,
          onVictory: () => handleTrainerDefeatRewards(grunt),
        });
      }
    },
    triggerBeastsAwakeningCutscene: () => {
      StoryCutscenes.triggerBeastsAwakeningCutscene(cutsceneCtx);
      cutsceneLocked = false;
    },
    triggerBurnedTowerRivalBattle: () => StoryCutscenes.triggerBurnedTowerRivalBattle(cutsceneCtx),
    triggerCherrygroveRivalAmbush: () => StoryCutscenes.triggerCherrygroveRivalAmbush(cutsceneCtx),
    triggerAzaleaRivalAmbush: () => StoryCutscenes.triggerAzaleaRivalAmbush(cutsceneCtx),
    triggerOlivineRivalConfrontation: () => StoryCutscenes.triggerOlivineRivalConfrontation(cutsceneCtx),
    triggerCianwoodSuicuneAndEusine: () => StoryCutscenes.triggerCianwoodSuicuneAndEusine(cutsceneCtx),
    triggerRoute42Suicune: () => StoryCutscenes.triggerRoute42Suicune(cutsceneCtx),
    triggerRoute36Suicune: () => StoryCutscenes.triggerRoute36Suicune(cutsceneCtx),
    triggerVermilionPortSuicune: () => StoryCutscenes.triggerVermilionPortSuicune(cutsceneCtx),
    saveCurrentGame,
    triggerWildEncounter,
    addPlayTimeDelta: () => {},
    overworldItemManager,
    storyFlags,
    itemfinderHUD,
    dayCareManager,
    playerParty,
    seenSpecies,
    defeatedTrainers,
    roamingManager,
    inventory,
    bugContestManager,
    audioManager,
  };

  const makeNpcCtx = (): any => ({
    player,
    playerName,
    rivalName,
    getRivalName: () => rivalName,
    setRivalName: (n: string) => { rivalName = n; },
    openNamingModal: (_title: string, defaultName: string, cb: (name: string) => void) => cb(defaultName || 'SILVER'),
    storyFlags,
    defeatedTrainers,
    playerParty,
    inventory,
    npcsByMap,
    mapManager,
    missionManager,
    overworldItemManager,
    roamingManager,
    dayCareManager,
    bugContestManager,
    audioManager,
    overworldRenderer,
    overworldHUD,
    getOppositeDirection: opposite,
    openDialogue: overworldHUD.openDialogue,
    showToast: overworldHUD.showToast,
    saveCurrentGame,
    healPlayerParty,
    playHealingAnimation: (_n: number, cb?: () => void) => cb?.(),
    playFieldRestAnimation: (cb?: () => void) => cb?.(),
    openMart: () => {},
    setLastVisitedPokecenter: (v: any) => { lastVisitedPokecenter = v; },
    buildTrainerTeamInstances,
    handleTrainerDefeatRewards,
    triggerBattle,
    addOverworldItemToInventory,
    openStarterChoiceModal: (cb: (speciesId: string) => void) => cb('cyndaquil'),
    openRivalNamingModal: (cb: (name: string) => void) => cb('SILVER'),
    setCutsceneLocked: (v: boolean) => { cutsceneLocked = v; },
    schedule: (cb: () => void) => { cb(); return 0; },
    renderMap: () => {},
    syncMapOverworldItems: (m: MapData) => OverworldWarpAndMapTransitionController.syncMapOverworldItems(transitionCtx, m),
    executeWarpTransition,
    activeNpcCache,
  });

  const makeFieldCtx = (): any => ({
    ...makeNpcCtx(),
    playerName,
    playerTrainerId: '12345',
    playerParty,
    inventory,
    storyFlags,
    player,
    mapManager,
    overworldItemManager,
    missionManager,
    overworldRenderer: {
      ...overworldRenderer,
      spawnCutSlash: () => {},
    },
    playCutSlashEffect: () => {},
    detectChosenStarterSpecies,
    openStarterChoiceModal: (_speciesId: string, _name: string, _type: string, onConfirm: () => void) => {
      onConfirm();
    },
    removeItemBall: () => {},
    addOverworldItemToInventory,
    openDialogue: overworldHUD.openDialogue,
    showToast: overworldHUD.showToast,
    saveCurrentGame,
    renderMap: () => {},
    syncMapOverworldItems: (m: MapData) => OverworldWarpAndMapTransitionController.syncMapOverworldItems(transitionCtx, m),
  });

  const nav = createPlaythroughNavigator({
    mapManager,
    player,
    storyFlags,
    overworldItemManager,
    activeNpcCache,
    playerParty,
    seenSpecies,
    caughtSpecies,
    router,
    tickerCtx,
    log,
    getActiveMapNpcs,
    makeNpcCtx,
    makeFieldCtx,
    executeWarpTransition,
    setHeldDir: (d) => { heldDir = d; },
    setCutsceneLocked: (v) => { cutsceneLocked = v; },
    getPendingWarp: () => pendingWarp,
    clearPendingWarp: () => { pendingWarp = null; },
    getLastBlockedWarp: () => lastBlockedWarp,
    clearLastBlockedWarp: () => { lastBlockedWarp = null; },
  });

  const debugState = () => ({
    mapId: mapManager.getCurrentMap()?.id,
    x: player.x,
    y: player.y,
    badges: [...(inventory.badges || [])],
    storyFlags: [...storyFlags],
    defeatedCount: defeatedTrainers.size,
    battles: battles.length,
    keyItems: [...(inventory.keyItems || [])],
    tms: [...(inventory.tms || [])],
    log,
  });

  return {
    mapManager,
    player,
    storyFlags,
    defeatedTrainers,
    inventory,
    playerParty,
    npcsByMap,
    activeNpcCache,
    getActiveMapNpcs,
    ...nav,
    executeWarpTransition,
    router,
    makeNpcCtx,
    makeFieldCtx,
    flushDialogueQueue,
    log,
    battles,
    dialogues,
    toasts,
    debugState,
  };
}
