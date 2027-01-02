/**
 * @fileoverview OverworldModalRegistry domain module implementation.
 * @module ui/OverworldModalRegistry
 * @role OverworldModalRegistry Component
 * @exports OverworldModalRegistryParams, OverworldModalRegistry
 * @layer ui
 * @sections L1-15: Micro-Header & Imports | L16-260: Implementation | L261-520: Handlers & Exports
 */

import { BoxManagementUI } from './BoxManagementUI';
import { TownMapUI } from './TownMapUI';
import { RuinsPuzzleModalUI } from './RuinsPuzzleModalUI';
import { DayCareModalUI } from './DayCareModalUI';
import { DeptStoreElevatorUI } from './DeptStoreElevatorUI';
import { RadioTowerQuizUI } from './RadioTowerQuizUI';
import { hasRadioCard } from '../world/radio/radioStations';
import { SlotMachineUI } from './SlotMachineUI';
import { CardFlipUI } from './CardFlipUI';
import { UnownWordsModalUI } from './UnownWordsModalUI';
import { DiplomaModalUI, type DiplomaModalOptions } from './DiplomaModalUI';
import { BugContestSpecimenSwapModal } from './BugContestSpecimenSwapModal';
import { StartMenuUI } from './StartMenuUI';
import { mountGitHubReportButton } from './BugReportModal';
import { DayCareManager } from '../world/DayCareManager';
import { KurtCraftingModalUI } from './KurtCraftingModalUI';
import { BattleAudio } from '../audio/BattleAudio';
import { ModernHMHandler } from '../world/ModernHMHandler';
import { trapDialogFocus, type DialogFocusTrap } from './dialogFocus';
import type { TownMapLandmark } from '../world/townMapData';
import type {
  SpeedMultiplier,
  ExpShareMode,
  EncounterRateMode,
  GbcPaletteMode,
} from '../types/game';

export interface OverworldModalRegistryParams {
  containerId?: string;
  dayCareManager: any;
  bugContestManager: any;
  stadiumArenaManager: any;
  audioManager: any;
  gameClock: any;
  gameOptions: any;
  displayThemeManager: any;
  mapManager: any;
  missionManager: any;
  roamingManager: any;
  kurtCraftingManager?: any;
  overworldItemManager?: any;
  inventory: any;
  playerParty: any[];
  storyFlags: Set<string>;
  visitedMaps: Set<string>;
  seenSpecies: Set<string>;
  playerName: string;
  getPlayerName?: () => string;
  getPlayerTrainerId?: () => number;
  initialMapId: string;
  getCaughtSpeciesSet: () => Set<string>;
  getPlayTimeSeconds: () => number;
  getOverworldHUD: () => any;
  getPartyUI: () => any;
  getBagUI: () => any;
  getMissionLogUI: () => any;
  getNamingModalUI: () => any;
  canSaveGame?: () => boolean;
  saveCurrentGame: () => Promise<void> | void;
  saveManager?: any;
  launchStadiumChallenge: (challengerId: string, cupId: string) => void;
  onFlyToLandmark?: (landmark: TownMapLandmark, pokemonName?: string) => Promise<void> | void;
  cyclePlayerSpeed: () => SpeedMultiplier;
  cycleBattleSpeed: () => SpeedMultiplier;
  setBattleSpeed: (spd: SpeedMultiplier) => void;
  cycleTextSpeed: () => 'SLOW' | 'MID' | 'FAST' | 'INSTANT';
  setTextSpeed: (spd: 'SLOW' | 'MID' | 'FAST' | 'INSTANT') => void;
}

export class OverworldModalRegistry {
  private _boxManagementUI: BoxManagementUI | null = null;
  private _townMapUI: TownMapUI | null = null;
  private _ruinsPuzzleModalUI: RuinsPuzzleModalUI | null = null;
  private _dayCareModalUI: DayCareModalUI | null = null;
  private _deptStoreElevatorUI: DeptStoreElevatorUI | null = null;
  private _radioTowerQuizUI: RadioTowerQuizUI | null = null;
  private _kurtCraftingModalUI: KurtCraftingModalUI | null = null;
  private kyleTradeKeyListener: ((e: KeyboardEvent) => void) | null = null;
  private kyleTradeFocusTrap: DialogFocusTrap | null = null;
  public startMenuUI!: StartMenuUI;
  public readonly slotMachineUI: SlotMachineUI;
  public readonly cardFlipUI: CardFlipUI;
  public readonly unownWordsModalUI: UnownWordsModalUI;
  public readonly diplomaModalUI: DiplomaModalUI;

  public readonly boxManagementUI = {
    isOpen: () => this._boxManagementUI?.isOpen() ?? false,
    open: (...args: Parameters<BoxManagementUI['open']>) => this.getBoxManagementUI().open(...args),
    close: () => this._boxManagementUI?.close(),
  };

  public readonly townMapUI = {
    isOpen: () => this._townMapUI?.isOpen() ?? false,
    open: (...args: Parameters<TownMapUI['open']>) => this.getTownMapUI().open(...args),
    close: () => this._townMapUI?.close(),
    handleKeyDown: (e: KeyboardEvent) => this._townMapUI?.handleKeyDown(e) ?? false,
  };

  public readonly ruinsPuzzleModalUI = {
    isOpen: () => this._ruinsPuzzleModalUI?.isOpen() ?? false,
    open: (...args: Parameters<RuinsPuzzleModalUI['open']>) => this.getRuinsPuzzleModalUI().open(...args),
    close: () => this._ruinsPuzzleModalUI?.close(),
  };

  public readonly dayCareModalUI = {
    isOpen: () => this._dayCareModalUI?.isOpen() ?? false,
    open: (...args: Parameters<DayCareModalUI['open']>) => this.getDayCareModalUI().open(...args),
    close: () => this._dayCareModalUI?.close(),
  };

  public readonly deptStoreElevatorUI = {
    isOpen: () => this._deptStoreElevatorUI?.isOpen() ?? false,
    open: (...args: Parameters<DeptStoreElevatorUI['open']>) => this.getDeptStoreElevatorUI().open(...args),
    close: () => this._deptStoreElevatorUI?.close(),
  };

  public readonly radioTowerQuizUI = {
    isOpen: () => this._radioTowerQuizUI?.isOpen() ?? false,
    open: (...args: Parameters<RadioTowerQuizUI['open']>) => this.getRadioTowerQuizUI().open(...args),
    close: () => this._radioTowerQuizUI?.close(),
  };

  constructor(private params: OverworldModalRegistryParams) {
    this.slotMachineUI = new SlotMachineUI(params.containerId || 'modal-container');
    this.cardFlipUI = new CardFlipUI(params.containerId || 'modal-container');
    this.unownWordsModalUI = new UnownWordsModalUI(params.containerId || 'modal-container');
    this.diplomaModalUI = new DiplomaModalUI(params.containerId || 'modal-container');
    this.initStartMenu();
  }

  /** The screens a field interaction opens directly. */
  public fieldModals() {
    return {
      openRuinsPuzzleModal: (cb: Parameters<RuinsPuzzleModalUI['open']>[0]) => this.ruinsPuzzleModalUI.open(cb),
      openUnownWordsModal: (word: string, onClose?: () => void) => this.unownWordsModalUI.open(word, onClose),
      openSlotMachine: (lucky: boolean) => this.openSlotMachine(lucky),
      openCardFlip: () => this.openCardFlip(),
    };
  }

  public openDiplomaModal(options: DiplomaModalOptions): void {
    this.diplomaModalUI.open(options);
  }

  /** The MENU button on a Game Corner game or at Kurt's: true when it was theirs. */
  public closeStationModal(): boolean {
    if (this.slotMachineUI.isOpen()) this.slotMachineUI.requestClose();
    else if (this.cardFlipUI.isOpen()) this.cardFlipUI.requestClose();
    else if (this.isKurtCraftingOpen()) this.closeKurtCrafting();
    else return false;
    return true;
  }

  public openSlotMachine(lucky: boolean): void {
    this.slotMachineUI.open({ lucky, ...this.coinTable() });
  }

  public openCardFlip(): void {
    this.cardFlipUI.open(this.coinTable());
  }

  /** What a Game Corner game needs: the coins, and a save on leaving. */
  private coinTable() {
    const { inventory, saveCurrentGame } = this.params;
    return {
      getCoins: (): number => inventory.items?.['coins'] || 0,
      setCoins: (coins: number): void => {
        inventory.items['coins'] = coins;
      },
      onClose: () => void saveCurrentGame(),
    };
  }

  public getBoxManagementUI(): BoxManagementUI {
    if (!this._boxManagementUI) {
      this._boxManagementUI = new BoxManagementUI(this.params.containerId || 'modal-container');
    }
    return this._boxManagementUI;
  }

  public getTownMapUI(): TownMapUI {
    if (!this._townMapUI) {
      this._townMapUI = new TownMapUI({
        containerId: this.params.containerId || 'modal-container',
        onFly: (landmark) => this.handleTownMapFly(landmark),
        hasRadio: () => hasRadioCard(this.params.storyFlags),
        onOpenRadio: (onClose) => this.params.getOverworldHUD().openPokegear(onClose ? { onClose } : undefined),
      });
    }
    return this._townMapUI;
  }

  private handleTownMapFly(landmark: TownMapLandmark): void {
    const autoHm = this.params.gameOptions?.autoHm ?? true;
    const flyCheck = ModernHMHandler.checkFly(
      this.params.inventory,
      this.params.storyFlags,
      this.params.playerParty,
      autoHm
    );

    if (!flyCheck.canUse) {
      BattleAudio.playMenuSound('CANCEL');
      this.params
        .getOverworldHUD()
        ?.showToast(flyCheck.missingReason || 'Cannot use FLY right now!');
      return;
    }

    this._townMapUI?.close();
    this.startMenuUI?.closeAll();
    void this.params.onFlyToLandmark?.(landmark, flyCheck.compatiblePokemonName);
  }

  public getRuinsPuzzleModalUI(): RuinsPuzzleModalUI {
    if (!this._ruinsPuzzleModalUI) {
      this._ruinsPuzzleModalUI = new RuinsPuzzleModalUI(this.params.containerId || 'modal-container');
    }
    return this._ruinsPuzzleModalUI;
  }

  public getDayCareModalUI(): DayCareModalUI {
    if (!this._dayCareModalUI) {
      this._dayCareModalUI = new DayCareModalUI(this.params.dayCareManager, this.params.containerId || 'modal-container');
    }
    return this._dayCareModalUI;
  }

  public getDeptStoreElevatorUI(): DeptStoreElevatorUI {
    if (!this._deptStoreElevatorUI) {
      this._deptStoreElevatorUI = new DeptStoreElevatorUI(this.params.containerId || 'modal-container');
    }
    return this._deptStoreElevatorUI;
  }

  public getRadioTowerQuizUI(): RadioTowerQuizUI {
    if (!this._radioTowerQuizUI) {
      this._radioTowerQuizUI = new RadioTowerQuizUI(this.params.containerId || 'modal-container');
    }
    return this._radioTowerQuizUI;
  }

  public promptBugContestSpecimenSwap(newCatch: any, bugContestHUD: any): void {
    const { bugContestManager, containerId } = this.params;
    const catchResult = bugContestManager.recordCatch(newCatch);
    if (catchResult.promptSwap && bugContestManager.state.bestCaughtPokemon) {
      new BugContestSpecimenSwapModal(containerId || 'modal-container', {
        currentSpecimen: bugContestManager.state.bestCaughtPokemon,
        newCatch,
        ballsRemaining: bugContestManager.state.ballsRemaining,
        timeRemainingSec: bugContestManager.state.timeRemainingSec,
        onDecision: (choice) => {
          if (choice === 'replace') bugContestManager.swapSpecimen(newCatch);
          else bugContestManager.keepCurrentSpecimen();
          bugContestHUD.update(
            bugContestManager.state.ballsRemaining,
            bugContestManager.state.timeRemainingSec,
            bugContestManager.state.bestCaughtPokemon
          );
        },
      });
    } else {
      bugContestHUD.update(
        bugContestManager.state.ballsRemaining,
        bugContestManager.state.timeRemainingSec,
        bugContestManager.state.bestCaughtPokemon
      );
    }
  }

  public isAnyModalOpen(getGameState: () => string): boolean {
    const { getPartyUI, getBagUI, getMissionLogUI, getNamingModalUI } = this.params;
    const partyUI = getPartyUI();
    const bagUI = getBagUI();
    const missionLogUI = getMissionLogUI();
    const namingModalUI = getNamingModalUI();

    return (
      getGameState() === 'TITLE' ||
      this.startMenuUI.isOpen() ||
      partyUI.isOpen() ||
      bagUI.isOpen() ||
      missionLogUI.isOpen() ||
      Boolean(this._boxManagementUI?.isOpen()) ||
      Boolean(namingModalUI?.isOpen()) ||
      Boolean(this._townMapUI?.isOpen()) ||
      Boolean(this._ruinsPuzzleModalUI?.isOpen()) ||
      Boolean(this._dayCareModalUI?.isOpen()) ||
      Boolean(this._deptStoreElevatorUI?.isOpen()) ||
      Boolean(this._radioTowerQuizUI?.isOpen()) ||
      this.slotMachineUI.isOpen() ||
      this.cardFlipUI.isOpen() ||
      this.unownWordsModalUI.isOpen() ||
      this.diplomaModalUI.isOpen() ||
      Boolean(this._kurtCraftingModalUI?.isOpen()) ||
      Boolean(typeof document !== 'undefined' && document.getElementById('bug-contest-swap-modal-overlay')) ||
      Boolean(typeof document !== 'undefined' && document.getElementById('kyle-trade-confirm-modal')) ||
      Boolean(typeof document !== 'undefined' && document.getElementById('evolution-scene-modal')) ||
      Boolean(typeof document !== 'undefined' && document.getElementById('move-replacement-modal'))
    );
  }

  public mountReportButton(options: {
    uiOverlay: HTMLElement;
    mapManager: any;
    player: any;
    getGameState: () => string;
    inventory: any;
    playerParty: any[];
  }): void {
    mountGitHubReportButton(options);
  }

  public openDayCareModal(): void {
    const { dayCareManager, inventory, playerParty, saveCurrentGame, getOverworldHUD } = this.params;
    const overworldHUD = getOverworldHUD();
    this.dayCareModalUI.open({
      onClose: () => {},
      onDeposit: (pkmn) => {
        if (pkmn.isEgg) return false;
        if (playerParty.length <= 1) return false;
        const slotIdx = dayCareManager.deposit(pkmn, this.params.getPlayerTrainerId?.());
        if (slotIdx >= 0) {
          const idx = playerParty.indexOf(pkmn);
          if (idx >= 0) playerParty.splice(idx, 1);
          saveCurrentGame();
          return true;
        }
        return false;
      },
      onWithdraw: (slotIdx) => {
        const slot = dayCareManager.getSlot(slotIdx);
        if (!slot) return null;
        const fee = DayCareManager.calculateFee(slot);
        if (inventory.money < fee || playerParty.length >= 6) return null;
        inventory.money -= fee;
        const pkmn = dayCareManager.withdraw(slotIdx);
        if (pkmn) {
          playerParty.push(pkmn);
          saveCurrentGame();
        }
        return pkmn;
      },
      onCollectEgg: () => {
        if (playerParty.length >= 6) return null;
        const egg = dayCareManager.collectEgg();
        if (egg) {
          playerParty.push(egg);
          saveCurrentGame();
          overworldHUD.showToast('🥚 Received an Egg from the Day-Care!');
        }
        return egg;
      },
      getPlayerMoney: () => inventory.money,
      getPlayerParty: () => playerParty,
    });
  }

  public isKurtCraftingOpen(): boolean {
    return Boolean(this._kurtCraftingModalUI?.isOpen());
  }

  public closeKurtCrafting(): void {
    this._kurtCraftingModalUI?.destroy();
    this._kurtCraftingModalUI = null;
  }

  public openKurtCraftingModal(
    getApricornCount: (id: string) => number,
    deductApricorn: (id: string, qty: number) => void,
    callbacks: { onOrderPlaced: () => void }
  ): void {
    const { containerId, kurtCraftingManager, storyFlags, saveCurrentGame, getOverworldHUD } = this.params;
    const overworldHUD = getOverworldHUD();
    this._kurtCraftingModalUI?.destroy();
    this._kurtCraftingModalUI = new KurtCraftingModalUI(containerId || 'modal-container', {
      getApricornCount,
      onSubmitOrder: (apricornId, quantity) => {
        this._kurtCraftingModalUI = null;
        deductApricorn(apricornId, quantity);
        kurtCraftingManager?.placeOrder(apricornId, quantity);
        storyFlags.add('ENGINE_KURT_MAKING_BALLS');
        callbacks.onOrderPlaced();
        BattleAudio.playOverworldSound('KEY_ITEM');
        overworldHUD.showToast(`Kurt accepted ${quantity}x Apricorn!`);
        saveCurrentGame();
        overworldHUD.openDialogue(
          [
            "KURT: Now that my granddaughter is helping me, I can work much faster.",
            "I'll get to hammering right away! Check back soon!",
          ],
          '👴 KURT'
        );
      },
      onClose: () => {
        this._kurtCraftingModalUI = null;
      },
    });
  }

  public openKyleTradeModal(callbacks: { onConfirm: () => void; onCancel: () => void }): void {
    const existingTradeModal = document.getElementById('kyle-trade-confirm-modal');
    existingTradeModal?.remove();
    if (this.kyleTradeKeyListener) {
      window.removeEventListener('keydown', this.kyleTradeKeyListener);
      this.kyleTradeKeyListener = null;
    }
    this.kyleTradeFocusTrap?.release({ restoreFocus: false });
    this.kyleTradeFocusTrap = null;
    const tradeModal = document.createElement('div');
    tradeModal.id = 'kyle-trade-confirm-modal';
    tradeModal.setAttribute('role', 'dialog');
    tradeModal.setAttribute('aria-modal', 'true');
    tradeModal.setAttribute('aria-labelledby', 'kyle-trade-modal-title');
    tradeModal.style.cssText =
      'position: fixed; inset: 0; background: rgba(2, 6, 23, 0.78); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; z-index: 95; pointer-events: auto;';
    tradeModal.innerHTML =
      '<div style="width: 380px; max-width: 92vw; background: rgba(15, 23, 42, 0.98); border: 3px solid #38bdf8; border-radius: 14px; padding: 20px; color: #f8fafc; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.85); display: flex; flex-direction: column; gap: 14px;"><div id="kyle-trade-modal-title" style="font-size: 16px; font-weight: 900; color: #38bdf8;">🔄 KYLE\'S POKéMON TRADE</div><div style="font-size: 13px; line-height: 1.5; color: #e2e8f0;">Trade your <strong>BELLSPROUT</strong> for Kyle\'s <strong>ONIX (\"ROCKY\")</strong> holding a Bitter Berry?</div><div style="display: flex; gap: 10px;"><button id="kyle-trade-yes-btn" style="flex: 1; background: #0369a1; color: #fff; border: 1px solid #38bdf8; border-radius: 8px; padding: 10px 12px; font-size: 13px; font-weight: 800; cursor: pointer;">YES, TRADE</button><button id="kyle-trade-no-btn" style="flex: 1; background: #334155; color: #f8fafc; border: 1px solid rgba(148, 163, 184, 0.4); border-radius: 8px; padding: 10px 12px; font-size: 13px; font-weight: 800; cursor: pointer;">NO THANKS</button></div></div>';
    document.body.appendChild(tradeModal);

    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (this.kyleTradeKeyListener === onKeyDown) {
        window.removeEventListener('keydown', this.kyleTradeKeyListener);
        this.kyleTradeKeyListener = null;
      }
      tradeModal.remove();
      this.kyleTradeFocusTrap?.release();
      this.kyleTradeFocusTrap = null;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup();
        callbacks.onCancel();
      }
    };
    this.kyleTradeKeyListener = onKeyDown;
    window.addEventListener('keydown', onKeyDown);
    this.kyleTradeFocusTrap = trapDialogFocus(tradeModal);

    tradeModal.querySelector('#kyle-trade-yes-btn')?.addEventListener('click', () => {
      cleanup();
      callbacks.onConfirm();
    });
    tradeModal.querySelector('#kyle-trade-no-btn')?.addEventListener('click', () => {
      cleanup();
      callbacks.onCancel();
    });
  }

  private initStartMenu(): void {
    const {
      containerId,
      playerName,
      inventory,
      playerParty,
      getCaughtSpeciesSet,
      seenSpecies,
      storyFlags,
      getPlayTimeSeconds,
      mapManager,
      audioManager,
      gameClock,
      gameOptions,
      getOverworldHUD,
      displayThemeManager,
      bugContestManager,
      getPartyUI,
      getBagUI,
      getMissionLogUI,
      initialMapId,
      visitedMaps,
      roamingManager,
      missionManager,
      launchStadiumChallenge,
      saveCurrentGame,
      cyclePlayerSpeed,
      cycleBattleSpeed,
      setBattleSpeed,
      cycleTextSpeed,
      setTextSpeed,
    } = this.params;

    this.startMenuUI = new StartMenuUI(
      containerId || 'modal-container',
      {
        getTrainerName: () => (this.params.getPlayerName ? this.params.getPlayerName() : playerName),
        getMoney: () => inventory.money,
        getBadges: () => inventory.badges,
        getPartyCount: () => playerParty.length,
        getCaughtCount: () => getCaughtSpeciesSet().size,
        getCaughtSpeciesIds: () => getCaughtSpeciesSet(),
        getSeenSpeciesIds: () => {
          const set = new Set(seenSpecies);
          for (const id of getCaughtSpeciesSet()) set.add(id);
          return set;
        },
        getKeyItems: () => {
          const items = ['POKéGEAR'];
          if (storyFlags.has('HAS_MYSTERY_EGG') && !storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM')) {
            items.push('🥚 MYSTERY EGG');
          }
          if (storyFlags.has('HAS_POKEDEX')) items.push('📕 POKéDEX');
          if (storyFlags.has('has_squirtbottle')) items.push('💧 SQUIRTBOTTLE');
          if (storyFlags.has('has_secret_potion')) items.push('💊 SECRETPOTION');
          return items;
        },
        getPlayTimeSeconds: () => getPlayTimeSeconds(),
        getMapName: () => mapManager.getCurrentMap()?.name || 'New Bark Town',
        isMuted: () => audioManager.isMuted(),
        getBgmVolume: () => gameOptions.bgmVolume ?? audioManager.getBgmVolume(),
        getSoundVolume: () => gameOptions.soundVolume ?? audioManager.getSfxVolume(),
        getBattleAnimations: () => gameOptions.battleAnimations ?? true,
        getBattleStyle: () => gameOptions.battleStyle ?? 'SHIFT',
        getSpeedMultiplier: () => gameClock.playerSpeed,
        getBattleSpeedMultiplier: () => gameClock.battleSpeed,
        getTextSpeed: () => gameOptions.textSpeed ?? 'MID',
        isGamepadActive: () => getOverworldHUD()?.isGamepadActive() ?? false,
        getTouchControlStyle: () => getOverworldHUD()?.getTouchControlStyle() ?? gameOptions.touchControlStyle ?? 'DPAD',
        getExpShareMode: () => gameOptions.expShare ?? 'CAPPED',
        getEncounterRateMode: () => mapManager.getEncounterRateMode(),
        getAutoHm: () => gameOptions.autoHm ?? true,
        getCrtScanlines: () => displayThemeManager.isCrtEnabled(),
        getGbcPalette: () => displayThemeManager.getPalette(),
        getLowHpBeep: () => gameOptions.lowHpBeepEnabled ?? true,
        getChiptuneMode: () => audioManager.isChiptuneMode(),
        getBugContestLeaderboard: () => bugContestManager.getTopLeaderboard(5),
        getBugContestPersonalBest: () => bugContestManager.getPersonalBestRecord(),
      },
      {
        onOpenParty: () => {
          getBagUI().hide();
          getPartyUI().open({ onClose: () => this.startMenuUI.reopenMenu() });
        },
        onOpenBag: () => {
          getPartyUI().hide();
          getBagUI().open('ITEMS', { onClose: () => this.startMenuUI.reopenMenu() });
        },
        onOpenPokegear: () => {
          getPartyUI().hide();
          getBagUI().hide();
          getMissionLogUI().hide();
          const returnToMenu = () => this.startMenuUI.reopenMenu();
          if (!storyFlags.has('has_map_card')) {
            if (hasRadioCard(storyFlags)) return getOverworldHUD().openPokegear({ onClose: returnToMenu });
            getOverworldHUD().showToast(
              "⚠️ Your POKéGEAR doesn't have a MAP CARD installed yet! Talk to the GUIDE GENT in CHERRYGROVE CITY."
            );
            return;
          }
          this.getTownMapUI().open(
            mapManager.getCurrentMap()?.id || initialMapId,
            visitedMaps,
            roamingManager.getAllRoamers(),
            undefined,
            { onClose: returnToMenu }
          );
        },
        onOpenTownMapAtLandmark: (landmarkId: string) => {
          getPartyUI().hide();
          getBagUI().hide();
          getMissionLogUI().hide();
          this.getTownMapUI().open(
            mapManager.getCurrentMap()?.id || initialMapId,
            visitedMaps,
            roamingManager.getAllRoamers(),
            landmarkId,
            { onClose: () => this.startMenuUI.reopenMenu() }
          );
        },
        onOpenMissions: () => {
          getPartyUI().hide();
          getBagUI().hide();
          missionManager.checkStoryFlags(storyFlags);
          getMissionLogUI().open(undefined, { onClose: () => this.startMenuUI.reopenMenu() });
        },
        onLaunchStadiumBattle: (challengerId: string, cupId: string) => {
          launchStadiumChallenge(challengerId, cupId);
        },
        canSaveGame: this.params.canSaveGame,
        onSaveGame: async () => {
          if (this.params.canSaveGame && !this.params.canSaveGame()) return false;
          await saveCurrentGame();
          return true;
        },
        onExportSave: async () => {
          return (await this.params.saveManager?.exportSaveJson()) || '';
        },
        onImportSave: async (raw: string) => {
          return (await this.params.saveManager?.importSaveJson(raw)) ?? false;
        },
        onToggleMute: () => {
          const muted = audioManager.toggleMute();
          gameOptions.muted = muted;
          getOverworldHUD().updateMuteDisplay(muted);
          void saveCurrentGame();
          return muted;
        },
        onSetBgmVolume: (vol: number) => {
          gameOptions.bgmVolume = vol;
          audioManager.setBgmVolume(vol);
          void saveCurrentGame();
        },
        onSetSoundVolume: (vol: number) => {
          gameOptions.soundVolume = vol;
          audioManager.setSfxVolume(vol);
          void saveCurrentGame();
        },
        onToggleBattleAnimations: (enabled: boolean) => {
          gameOptions.battleAnimations = enabled;
          void saveCurrentGame();
          return enabled;
        },
        onSetBattleStyle: (style: 'SHIFT' | 'SET') => {
          gameOptions.battleStyle = style;
          void saveCurrentGame();
          return style;
        },
        onCycleSpeed: () => {
          return cyclePlayerSpeed();
        },
        onCycleBattleSpeed: () => {
          return cycleBattleSpeed();
        },
        onSetBattleSpeed: (spd: SpeedMultiplier) => {
          return setBattleSpeed(spd);
        },
        onCycleTextSpeed: () => {
          return cycleTextSpeed();
        },
        onSetTextSpeed: (spd: 'SLOW' | 'MID' | 'FAST' | 'INSTANT') => {
          return setTextSpeed(spd);
        },
        onToggleGamepad: () => {
          const active = getOverworldHUD().toggleGamepad();
          gameOptions.gamepadActive = active;
          void saveCurrentGame();
          return active;
        },
        onToggleTouchControlStyle: () => {
          const nextStyle = getOverworldHUD().toggleTouchControlStyle();
          gameOptions.touchControlStyle = nextStyle;
          void saveCurrentGame();
          return nextStyle;
        },
        onCycleExpShareMode: () => {
          const modes: ExpShareMode[] = ['OFF', 'ALL', 'CAPPED'];
          const current = gameOptions.expShare ?? 'CAPPED';
          const next = modes[(modes.indexOf(current) + 1) % modes.length];
          gameOptions.expShare = next;
          void saveCurrentGame();
          return next;
        },
        onSetExpShareMode: (mode: ExpShareMode) => {
          gameOptions.expShare = mode;
          void saveCurrentGame();
          return mode;
        },
        onSetEncounterRateMode: (mode: EncounterRateMode) => {
          gameOptions.encounterRateMode = mode;
          mapManager.setEncounterRateMode(mode);
          void saveCurrentGame();
          return mode;
        },
        onToggleAutoHm: (enabled: boolean) => {
          gameOptions.autoHm = enabled;
          const surfCheck = ModernHMHandler.checkSurf(inventory, storyFlags, playerParty);
          mapManager.setSurfEnabled(enabled && surfCheck.canUse);
          void saveCurrentGame();
          getOverworldHUD().showToast(
            enabled ? '🌊 Auto-HM Mode: ON (Unbound Style)' : '💬 Auto-HM Mode: OFF (Classic Prompts)'
          );
          return enabled;
        },
        onToggleCrtScanlines: () => {
          const next = displayThemeManager.toggleCrtScanlines();
          gameOptions.crtScanlines = next;
          void saveCurrentGame();
          return next;
        },
        onSetGbcPalette: (palette: GbcPaletteMode) => {
          const next = displayThemeManager.setPalette(palette);
          gameOptions.gbcPalette = next;
          void saveCurrentGame();
          return next;
        },
        onToggleLowHpBeep: (enabled: boolean) => {
          gameOptions.lowHpBeepEnabled = enabled;
          BattleAudio.setLowHpBeepEnabled(enabled);
          void saveCurrentGame();
          return enabled;
        },
        onToggleChiptuneMode: (enabled: boolean) => {
          gameOptions.chiptuneMode = enabled;
          audioManager.setChiptuneMode(enabled);
          void saveCurrentGame();
          return enabled;
        },
      }
    );
  }
}
