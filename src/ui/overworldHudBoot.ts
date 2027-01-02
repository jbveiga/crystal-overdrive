/**
 * @fileoverview Overworld HUD, mission toasts, A button and keyboard wiring done at boot (moved out of main.ts).
 * @module ui/overworldHudBoot
 * @role HUD & Input Wiring
 * @exports mountOverworldHud, createInteractHandler, bindOverworldKeys
 * @layer ui
 * @sections L1-26: Micro-Header & Imports | L27-108: HUD Mount | L110-143: A Button | L145-172: Keyboard
 */
import { OverworldHUD } from './OverworldHUD';
import { BattleAudio } from '../audio/BattleAudio';
import { formatBootLoadRepairToast, type BootLoadRepair } from '../core/SaveManager';
import type { AudioManager } from '../audio/AudioManager';
import type { GameClock } from '../core/GameClock';
import type { MissionManager } from '../world/MissionManager';
import type { RoamingManager } from '../world/RoamingManager';
import type { OverworldModalRegistry } from './OverworldModalRegistry';
import type { BagAndMartUI } from './BagAndMartUI';
import type { PartyManagementUI } from './PartyManagementUI';
import type { MissionLogUI } from './MissionLogUI';
import type { BattleHUD } from './BattleHUD';
import type { GameOptions, MapData, SpeedMultiplier } from '../types/game';
import type { FieldObstacleContext, NpcInteractionContext } from '../types/gameContext';
import type { MapManager } from '../world/MapManager';
import { GridPhysics, type GridEntity } from '../world/GridPhysics';
import { FieldObstacleDispatcher, createDefaultNpcInteractionRouter } from '../world/interactions';

export interface OverworldHudDeps {
  gameClock: GameClock;
  gameOptions: GameOptions;
  audioManager: AudioManager;
  missionManager: MissionManager;
  roamingManager: RoamingManager;
  modalRegistry: OverworldModalRegistry;
  missionLogUI: MissionLogUI;
  partyUI: PartyManagementUI;
  bagUI: BagAndMartUI;
  initialMapName: string;
  bootLoadRepairs: BootLoadRepair[];
  cyclePlayerSpeed: () => SpeedMultiplier;
  saveCurrentGame: () => Promise<void>;
  onInteract: () => void;
  onRadarToggle: () => boolean;
  isModalOpen: () => boolean;
  getGameState?: () => 'TITLE' | 'OVERWORLD' | 'BATTLE';
  isCutsceneLocked?: () => boolean;
}

/** Builds the overworld HUD (hidden) and returns it with the one-shot boot repair toast. */
export function mountOverworldHud(deps: OverworldHudDeps) {
  const {
    gameClock, gameOptions, audioManager, missionManager, modalRegistry, missionLogUI, partyUI, bagUI, saveCurrentGame,
  } = deps;
  const {
    boxManagementUI, townMapUI, ruinsPuzzleModalUI, dayCareModalUI, deptStoreElevatorUI, radioTowerQuizUI, startMenuUI,
  } = modalRegistry;

  const canOpenMenuOrSave = () =>
    (deps.getGameState ? deps.getGameState() === 'OVERWORLD' : true) &&
    !(deps.isCutsceneLocked?.() ?? false) &&
    !overworldHUD.isDialogueOpen();

  const overworldHUD = new OverworldHUD('overworld-hud-container', {
    onSpeedCycle: () => deps.cyclePlayerSpeed(),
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
      if (overworldHUD.isPokegearOpen()) return overworldHUD.closePokegear();
      if (deptStoreElevatorUI.isOpen()) return deptStoreElevatorUI.close();
      if (radioTowerQuizUI.isOpen()) return radioTowerQuizUI.close();
      if (modalRegistry.closeStationModal()) return;
      if (missionLogUI.isOpen()) return missionLogUI.close();
      if (partyUI.isOpen()) return partyUI.close();
      if (bagUI.isOpen()) return bagUI.close();
      if (startMenuUI.isOpen()) return startMenuUI.closeAll();
      if (!canOpenMenuOrSave()) return;
      startMenuUI.open();
    },
    onPartyOpen: () => {
      if (!canOpenMenuOrSave()) return;
      startMenuUI.closeAll(); bagUI.hide(); partyUI.open();
    },
    onBagOpen: () => {
      if (!canOpenMenuOrSave()) return;
      startMenuUI.closeAll(); partyUI.hide(); bagUI.open('ITEMS');
    },
    onMartOpen: () => {
      if (!canOpenMenuOrSave()) return;
      startMenuUI.closeAll(); partyUI.hide(); bagUI.openMart();
    },
    onSaveGame: () => {
      if (!canOpenMenuOrSave()) return;
      void saveCurrentGame();
    },
    onInteract: deps.onInteract,
    onRadarToggle: deps.onRadarToggle,
    isModalOpen: deps.isModalOpen,
  });
  overworldHUD.updateSpeedDisplay(gameClock.playerSpeed);
  overworldHUD.setTouchControlStyle(gameOptions.touchControlStyle || 'DPAD');
  if (gameOptions.gamepadActive !== undefined) overworldHUD.setGamepadVisible(gameOptions.gamepadActive);
  overworldHUD.setTextSpeed(gameOptions.textSpeed ?? 'MID');
  overworldHUD.updateMuteDisplay(audioManager.isMuted());
  overworldHUD.updateRouteName(deps.initialMapName);
  overworldHUD.updatePokegear(deps.roamingManager.getAllRoamers());
  overworldHUD.hide();

  let pendingBootLoadToast = formatBootLoadRepairToast(deps.bootLoadRepairs);
  const flushBootLoadToast = () => {
    if (!pendingBootLoadToast) return;
    overworldHUD.showToast(pendingBootLoadToast);
    pendingBootLoadToast = null;
  };
  missionManager.setCallbacks({
    onMissionUnlocked: (m) => overworldHUD.showMissionToast(m.title, m.summary, 'unlocked'),
    onMissionAdvanced: (m, s) => overworldHUD.showMissionToast(m.title, s.description, 'progress'),
    onMissionCompleted: (m) => {
      BattleAudio.playOverworldSound('KEY_ITEM');
      overworldHUD.showMissionToast(m.title, 'All objectives completed!', 'completed');
    },
  });
  return { overworldHUD, flushBootLoadToast };
}

export interface InteractDeps {
  getGameState: () => 'TITLE' | 'OVERWORLD' | 'BATTLE';
  isCutsceneLocked: () => boolean;
  player: GridEntity;
  mapManager: MapManager;
  overworldHUD: OverworldHUD;
  populateWorldNpcs: (map: MapData) => GridEntity[];
  getNpcInteractionContext: () => NpcInteractionContext;
  getFieldObstacleContext: () => FieldObstacleContext;
}

/** The A button: talk to the faced NPC (or across a counter), else use the faced tile. */
export function createInteractHandler(deps: InteractDeps): () => void {
  const { player, mapManager, overworldHUD } = deps;
  const npcInteractionRouter = createDefaultNpcInteractionRouter();
  return () => {
    if (deps.getGameState() !== 'OVERWORLD' || deps.isCutsceneLocked() || player.isMoving || overworldHUD.isDialogueOpen()) return;
    const currentMap = mapManager.getCurrentMap();
    if (!currentMap) return;
    const { dx, dy } = GridPhysics.getDirectionDelta(player.direction);
    const facingX = player.x + dx, facingY = player.y + dy;
    const acrossX = player.x + dx * 2, acrossY = player.y + dy * 2;
    const visibleWorldNpcs = deps.populateWorldNpcs(currentMap);
    for (let i = 0; i < visibleWorldNpcs.length; i++) {
      const targetNpc = visibleWorldNpcs[i];
      const npcWorldX = targetNpc.x + (targetNpc.worldOffsetX || 0), npcWorldY = targetNpc.y + (targetNpc.worldOffsetY || 0);
      if ((npcWorldX === facingX && npcWorldY === facingY) || (targetNpc.talkAcrossCounter === true && npcWorldX === acrossX && npcWorldY === acrossY)) {
        npcInteractionRouter.dispatch(targetNpc, currentMap, deps.getNpcInteractionContext());
        return;
      }
    }
    FieldObstacleDispatcher.handleFieldAndBgInteraction(deps.getFieldObstacleContext(), currentMap, facingX, facingY);
  };
}

export interface OverworldKeyDeps {
  getGameState: () => 'TITLE' | 'OVERWORLD' | 'BATTLE';
  isCutsceneLocked: () => boolean;
  isAnyModalOpen: () => boolean;
  battleHUD: BattleHUD;
  overworldHUD: OverworldHUD;
  modalRegistry: OverworldModalRegistry;
  missionLogUI: MissionLogUI;
}

/** Registers the window keydown listener; call order matters (after the HUD's own listeners). */
export function bindOverworldKeys(deps: OverworldKeyDeps): void {
  const { battleHUD, overworldHUD, missionLogUI } = deps;
  const { townMapUI, startMenuUI } = deps.modalRegistry;
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const gameState = deps.getGameState();
    if (e.key === 'Shift' && !e.repeat && gameState === 'BATTLE') return battleHUD.triggerSpeedToggle();
    if (gameState === 'OVERWORLD') {
      if (e.defaultPrevented) return;
      if (townMapUI.isOpen()) return townMapUI.handleKeyDown(e);
      if (missionLogUI.isOpen()) return missionLogUI.handleKeyDown(e);
      if (startMenuUI.isOpen()) return startMenuUI.handleKeyDown(e);
      if (!deps.isAnyModalOpen() && !overworldHUD.isPokegearOpen() && !overworldHUD.isDialogueOpen() && !deps.isCutsceneLocked() && !e.repeat) {
        if (startMenuUI.handleOverworldShortcutKey(e.code, e.shiftKey)) e.preventDefault();
      }
    }
  });
}
