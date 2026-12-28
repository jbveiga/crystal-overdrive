/**
 * @fileoverview TitleScreenUI domain module implementation.
 * @module ui/TitleScreenUI
 * @role TitleScreenUI Component
 * @exports TitleScreenCallbacks, TitleMenuOptionId, TitleScreenUI
 * @layer ui
 * @sections L1-15: Micro-Header & Imports | L16-332: Implementation | L333-664: Handlers & Exports
 */

import type { GameOptions, SavePreview, SpeedMultiplier } from '../types/game';
import { SaveManager } from '../core/SaveManager';
import { BattleAudio } from '../audio/BattleAudio';
import { OfflineManager } from './offline/OfflineManager';
import { mountOfflinePlaySection } from './offline/OfflinePlaySection';
import { createTitleScreenDom } from './title/TitleScreenDomSetup';
import {
  injectTitleScreenStyles,
  renderMainMenu,
  renderOverwriteModal,
  renderOptionsModal,
  renderSaveDataModal,
} from './title/TitleScreenModalsAndStyles';
import { trapDialogFocus, type DialogFocusTrap } from './dialogFocus';
import { isMenuBackKey } from './menuBackKeys';

export interface TitleScreenCallbacks {
  onUnlockAudio?: () => Promise<void> | void;
  onContinue: () => Promise<void> | void;
  onNewGame: () => Promise<void> | void;
  onOptionsChanged?: (options: GameOptions) => void;
  onExportSave?: () => Promise<string>;
  onImportSave?: (raw: string) => Promise<boolean>;
}

export type TitleMenuOptionId = 'CONTINUE' | 'NEW_GAME' | 'OPTIONS' | 'SAVE_DATA';

/**
 * Crystal Overdrive Title Screen UI (Ticket 4.2).
 * Renders the crystalline midnight backdrop, iridescent title typography,
 * upward-drifting crystal particle field, audio unlock gate, Save Preview Card,
 * New Game overwrite confirmation modal, Options modal, and Save Data Management modal.
 * Supports both full browser DOM rendering and headless unit testing.
 */
export class TitleScreenUI {
  private container: HTMLElement | null = null;
  private rootElement: HTMLDivElement | null = null;
  private gateElement: HTMLButtonElement | null = null;
  private menuElement: HTMLDivElement | null = null;
  private overwriteModalElement: HTMLDivElement | null = null;
  private optionsModalElement: HTMLDivElement | null = null;
  private saveModalElement: HTMLDivElement | null = null;

  private savePreview: SavePreview | null;
  private options: GameOptions;
  private callbacks: TitleScreenCallbacks;
  private readonly offline: OfflineManager = OfflineManager.fromBrowser();

  private visible: boolean = true;
  private gateUnlocked: boolean = false;
  private cursorIndex: number = 0; // 0 = CONTINUE, 1 = NEW_GAME, 2 = OPTIONS, 3 = SAVE_DATA
  private overwriteConfirmOpen: boolean = false;
  private overwriteCursorIndex: number = 1; // 0 = YES (OVERWRITE), 1 = NO (CANCEL)
  private optionsModalOpen: boolean = false;
  private saveModalOpen: boolean = false;
  private overwriteFocusTrap: DialogFocusTrap | null = null;
  private optionsFocusTrap: DialogFocusTrap | null = null;
  private saveFocusTrap: DialogFocusTrap | null = null;

  private readonly menuOptions: TitleMenuOptionId[] = ['CONTINUE', 'NEW_GAME', 'OPTIONS', 'SAVE_DATA'];
  private boundKeyDownHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    containerId: string = 'modal-container',
    savePreview: SavePreview | null = null,
    initialOptions?: GameOptions,
    callbacks: TitleScreenCallbacks = {
      onContinue: () => {},
      onNewGame: () => {},
    }
  ) {
    this.savePreview = savePreview;
    void this.offline.refreshIfStale().catch(() => false); // keep an existing offline copy current when online
    this.options = initialOptions
      ? { ...initialOptions }
      : SaveManager.getDefaultOptions();
    this.callbacks = callbacks;

    // Default cursor focus: CONTINUE (0) when save exists, NEW_GAME (1) when no save exists
    this.cursorIndex = this.hasSave() ? 0 : 1;

    if (typeof document !== 'undefined') {
      const el = document.getElementById(containerId);
      if (el) {
        this.container = el;
        injectTitleScreenStyles();
        this.createDOM();
        this.attachKeyboardListeners();
      }
    }
  }

  public hasSave(): boolean {
    return this.savePreview !== null;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public isGateUnlocked(): boolean {
    return this.gateUnlocked;
  }

  public getCursorIndex(): number {
    return this.cursorIndex;
  }

  public getFocusedOption(): TitleMenuOptionId {
    return this.menuOptions[this.cursorIndex];
  }

  public isOverwriteConfirmOpen(): boolean {
    return this.overwriteConfirmOpen;
  }

  public getOverwriteCursorIndex(): number {
    return this.overwriteCursorIndex;
  }

  public isOptionsModalOpen(): boolean {
    return this.optionsModalOpen;
  }

  public isSaveModalOpen(): boolean {
    return this.saveModalOpen;
  }

  public openSaveModal(): void {
    this.saveModalOpen = true;
    BattleAudio.playMenuSound('CONFIRM');
    this.syncDOM();
  }

  public closeSaveModal(): void {
    if (!this.saveModalOpen) return;
    this.saveModalOpen = false;
    BattleAudio.playMenuSound('CANCEL');
    this.syncDOM();
  }

  public async exportSave(): Promise<string> {
    return (await this.callbacks.onExportSave?.()) ?? '';
  }

  public async importSave(raw: string): Promise<boolean> {
    const ok = (await this.callbacks.onImportSave?.(raw)) ?? false;
    if (ok) {
      this.cursorIndex = 0;
      this.syncDOM();
    }
    return ok;
  }

  public getOptions(): GameOptions {
    return { ...this.options };
  }

  public getSavePreview(): SavePreview | null {
    return this.savePreview;
  }

  public setSavePreview(preview: SavePreview | null): void {
    this.savePreview = preview;
    this.cursorIndex = this.hasSave() ? 0 : 1;
    this.syncDOM();
  }

  /**
   * Formats a human-readable summary string for the Save Preview Card.
   */
  public formatSavePreviewSummary(): string {
    if (!this.savePreview) {
      return 'No Saved Data';
    }
    const genderSymbol = this.savePreview.gender === 'GIRL' ? '♀' : '♂';
    const leadInfo = this.savePreview.partyLeadSpeciesId
      ? ` • Lead: ${this.savePreview.partyLeadSpeciesId.toUpperCase()} Lv.${this.savePreview.partyLeadLevel ?? 5}`
      : '';
    return `${this.savePreview.playerName} ${genderSymbol} | ${this.savePreview.currentLocationName} | Badges: ${this.savePreview.badgeCount} / 8 | Pokédex: ${this.savePreview.pokedexCount} | Time: ${this.savePreview.playTimeFormatted}${leadInfo}`;
  }

  /**
   * Unlocks the "PRESS START" / "TAP TO START" gate, triggers AudioManager unlock,
   * plays confirm SFX, and reveals the Main Menu.
   */
  public async unlockGate(): Promise<void> {
    if (this.gateUnlocked) return;
    this.gateUnlocked = true;
    BattleAudio.playMenuSound('CONFIRM');
    if (this.callbacks.onUnlockAudio) {
      await this.callbacks.onUnlockAudio();
    }
    this.syncDOM();
    this.focusActiveMenuButton();
  }

  /**
   * Moves the main menu cursor (or overwrite confirmation cursor), automatically
   * skipping disabled CONTINUE when no save exists.
   */
  public moveCursor(delta: -1 | 1): void {
    if (!this.gateUnlocked) {
      void this.unlockGate();
      return;
    }

    if (this.optionsModalOpen || this.saveModalOpen) {
      return;
    }

    if (this.overwriteConfirmOpen) {
      this.overwriteCursorIndex = this.overwriteCursorIndex === 0 ? 1 : 0;
      BattleAudio.playMenuSound('CURSOR');
      this.syncDOM();
      const targetId = this.overwriteCursorIndex === 0 ? '#overwrite-confirm-yes' : '#overwrite-confirm-no';
      const btn = this.overwriteModalElement?.querySelector(targetId) as HTMLElement | null;
      if (btn && typeof btn.focus === 'function') {
        try { btn.focus(); } catch { /* ignore detached focus errors */ }
      }
      return;
    }

    const validIndices = this.hasSave() ? [0, 1, 2, 3] : [1, 2, 3];
    const currentPos = validIndices.indexOf(this.cursorIndex);
    const nextPos = (currentPos + delta + validIndices.length) % validIndices.length;
    this.cursorIndex = validIndices[nextPos];
    BattleAudio.playMenuSound('CURSOR');
    this.syncDOM();
    this.focusActiveMenuButton();
  }

  /**
   * Confirms the currently focused option or modal prompt.
   */
  public async confirmSelection(): Promise<void> {
    if (!this.gateUnlocked) {
      await this.unlockGate();
      return;
    }

    if (this.optionsModalOpen) {
      this.closeOptionsModal();
      return;
    }

    if (this.saveModalOpen) {
      return;
    }

    if (this.overwriteConfirmOpen) {
      if (this.overwriteCursorIndex === 0) {
        this.overwriteConfirmOpen = false;
        BattleAudio.playMenuSound('CONFIRM');
        this.hide();
        await this.callbacks.onNewGame();
      } else {
        this.cancelModal();
      }
      return;
    }

    const selected = this.getFocusedOption();
    if (selected === 'CONTINUE') {
      if (!this.hasSave()) {
        BattleAudio.playMenuSound('CANCEL');
        return;
      }
      BattleAudio.playMenuSound('CONFIRM');
      this.hide();
      await this.callbacks.onContinue();
    } else if (selected === 'NEW_GAME') {
      if (this.hasSave()) {
        this.overwriteConfirmOpen = true;
        this.overwriteCursorIndex = 1;
        BattleAudio.playMenuSound('CONFIRM');
        this.syncDOM();
      } else {
        BattleAudio.playMenuSound('CONFIRM');
        this.hide();
        await this.callbacks.onNewGame();
      }
    } else if (selected === 'OPTIONS') {
      this.optionsModalOpen = true;
      BattleAudio.playMenuSound('CONFIRM');
      this.syncDOM();
    } else if (selected === 'SAVE_DATA') {
      this.openSaveModal();
    }
  }

  /**
   * Cancels / closes any active sub-modal (`Overwrite Confirmation`, `Options`, or `Save Data`).
   */
  public cancelModal(): void {
    if (this.overwriteConfirmOpen) {
      this.overwriteConfirmOpen = false;
      BattleAudio.playMenuSound('CANCEL');
      this.syncDOM();
    } else if (this.optionsModalOpen) {
      this.closeOptionsModal();
    } else if (this.saveModalOpen) {
      this.closeSaveModal();
    }
  }

  public openOptionsModal(): void {
    this.optionsModalOpen = true;
    BattleAudio.playMenuSound('CONFIRM');
    this.syncDOM();
  }

  public closeOptionsModal(): void {
    if (!this.optionsModalOpen) return;
    this.optionsModalOpen = false;
    BattleAudio.playMenuSound('CANCEL');
    this.syncDOM();
  }

  /**
   * Updates one or more GameOptions fields and notifies `onOptionsChanged`.
   */
  public updateOptions(patch: Partial<GameOptions>): GameOptions {
    if (patch.bgmVolume !== undefined) {
      this.options.bgmVolume = Math.max(0, Math.min(1, Number(patch.bgmVolume)));
    }
    if (patch.soundVolume !== undefined) {
      this.options.soundVolume = Math.max(0, Math.min(1, Number(patch.soundVolume)));
    }
    if (patch.textSpeed !== undefined) {
      this.options.textSpeed = patch.textSpeed;
    }
    if (patch.battleAnimations !== undefined) {
      this.options.battleAnimations = Boolean(patch.battleAnimations);
    }
    if (patch.playerSpeedDefault !== undefined) {
      this.options.playerSpeedDefault = patch.playerSpeedDefault;
    }
    if (patch.battleSpeedMultiplier !== undefined) {
      this.options.battleSpeedMultiplier = patch.battleSpeedMultiplier;
    }
    if (patch.chiptuneMode !== undefined) {
      this.options.chiptuneMode = patch.chiptuneMode;
    }
    if (patch.lowHpBeepEnabled !== undefined) {
      this.options.lowHpBeepEnabled = patch.lowHpBeepEnabled;
    }

    if (this.callbacks.onOptionsChanged) {
      this.callbacks.onOptionsChanged({ ...this.options });
    }
    this.syncDOM();
    return { ...this.options };
  }

  /**
   * Handles keyboard events (`ArrowUp`, `ArrowDown`, `KeyW`, `KeyS`, `ArrowLeft`, `ArrowRight`,
   * `Enter`, `Space`, `KeyZ`, `Escape`, `KeyX`, `Backspace`).
   */
  public handleKeyDown(e: { code?: string; key?: string; target?: EventTarget | null; preventDefault?: () => void }): void {
    if (!this.visible) return;

    const code = e.code || '';
    const key = e.key || '';

    if (!this.gateUnlocked) {
      if (code === 'Tab' || key === 'Tab' || key === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight') {
        return;
      }
      e.preventDefault?.();
      void this.unlockGate();
      return;
    }

    const target = e.target as { tagName?: string; type?: string; getAttribute?: (name: string) => string | null } | null | undefined;
    const tag = (target?.tagName || '').toUpperCase();
    const inputType = (target?.type || target?.getAttribute?.('type') || '').toLowerCase();
    const isTypingField =
      tag === 'TEXTAREA' ||
      (tag === 'INPUT' &&
        (inputType === '' ||
          inputType === 'text' ||
          inputType === 'search' ||
          inputType === 'password' ||
          inputType === 'email' ||
          inputType === 'url' ||
          inputType === 'tel' ||
          inputType === 'number'));

    if (this.optionsModalOpen || this.saveModalOpen) {
      if (isMenuBackKey(e as KeyboardEvent)) {
        if (isTypingField && (code === 'Backspace' || key === 'Backspace' || code === 'KeyX' || key === 'x' || key === 'X')) {
          return;
        }
        e.preventDefault?.();
        this.cancelModal();
      }
      return;
    }

    if (
      code === 'ArrowUp' ||
      code === 'KeyW' ||
      key === 'ArrowUp' ||
      key === 'w' ||
      key === 'W' ||
      (this.overwriteConfirmOpen && (code === 'ArrowLeft' || key === 'ArrowLeft' || code === 'KeyA'))
    ) {
      e.preventDefault?.();
      this.moveCursor(-1);
      return;
    }

    if (
      code === 'ArrowDown' ||
      code === 'KeyS' ||
      key === 'ArrowDown' ||
      key === 's' ||
      key === 'S' ||
      (this.overwriteConfirmOpen && (code === 'ArrowRight' || key === 'ArrowRight' || code === 'KeyD'))
    ) {
      e.preventDefault?.();
      this.moveCursor(1);
      return;
    }

    if (
      code === 'Enter' ||
      code === 'Space' ||
      code === 'KeyZ' ||
      key === 'Enter' ||
      key === ' ' ||
      key === 'z' ||
      key === 'Z'
    ) {
      e.preventDefault?.();
      void this.confirmSelection();
      return;
    }

    if (isMenuBackKey(e as KeyboardEvent)) {
      e.preventDefault?.();
      this.cancelModal();
    }
  }

  public show(): void {
    this.visible = true;
    this.syncDOM();
  }

  public hide(): void {
    this.visible = false;
    this.overwriteConfirmOpen = false;
    this.optionsModalOpen = false;
    this.saveModalOpen = false;
    this.overwriteFocusTrap?.release({ restoreFocus: false });
    this.overwriteFocusTrap = null;
    this.optionsFocusTrap?.release({ restoreFocus: false });
    this.optionsFocusTrap = null;
    this.saveFocusTrap?.release({ restoreFocus: false });
    this.saveFocusTrap = null;
    this.syncDOM();
  }

  public destroy(): void {
    this.overwriteFocusTrap?.release({ restoreFocus: false });
    this.overwriteFocusTrap = null;
    this.optionsFocusTrap?.release({ restoreFocus: false });
    this.optionsFocusTrap = null;
    this.saveFocusTrap?.release({ restoreFocus: false });
    this.saveFocusTrap = null;
    if (typeof window !== 'undefined' && this.boundKeyDownHandler) {
      window.removeEventListener('keydown', this.boundKeyDownHandler);
      this.boundKeyDownHandler = null;
    }
    if (this.rootElement && this.rootElement.parentNode) {
      this.rootElement.parentNode.removeChild(this.rootElement);
    }
  }

  private createDOM(): void {
    if (!this.container || typeof document === 'undefined') return;

    const elements = createTitleScreenDom(
      this.container,
      () => {
        void this.unlockGate();
      },
      () => this.gateUnlocked
    );
    this.rootElement = elements.rootElement;
    this.gateElement = elements.gateElement;
    this.menuElement = elements.menuElement;
    this.overwriteModalElement = elements.overwriteModalElement;
    this.optionsModalElement = elements.optionsModalElement;
    this.saveModalElement = elements.saveModalElement;
    this.syncDOM();
  }

  private attachKeyboardListeners(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    this.boundKeyDownHandler = (e: KeyboardEvent) => {
      if (!this.visible) return;
      this.handleKeyDown(e);
    };
    window.addEventListener('keydown', this.boundKeyDownHandler);
  }

  private handleMenuButtonFocus = (idx: number): void => {
    if (this.cursorIndex === idx) return;
    this.cursorIndex = idx;
    this.renderMainMenuInPlace();
  };

  private renderMainMenuInPlace(): void {
    if (!this.menuElement) return;
    renderMainMenu({
      menuElement: this.menuElement,
      hasSaveData: this.hasSave(),
      preview: this.savePreview,
      cursorIndex: this.cursorIndex,
      onSelectOption: (idx) => {
        this.cursorIndex = idx;
        void this.confirmSelection();
      },
      onFocusOption: this.handleMenuButtonFocus,
    });
  }

  private focusActiveMenuButton(): void {
    if (!this.menuElement) return;
    const ids = ['title-opt-continue', 'title-opt-new-game', 'title-opt-options', 'title-opt-save-data'];
    const active = this.menuElement.querySelector(`#${ids[this.cursorIndex]}`) as HTMLElement | null;
    if (active && typeof active.focus === 'function') {
      try { active.focus(); } catch { /* ignore detached focus errors */ }
    }
  }

  private syncDOM(): void {
    if (!this.rootElement || !this.gateElement || !this.menuElement) return;

    this.rootElement.style.display = this.visible ? 'flex' : 'none';
    if (!this.visible) return;

    this.gateElement.style.display = this.gateUnlocked ? 'none' : 'inline-flex';
    this.menuElement.style.display = this.gateUnlocked ? 'flex' : 'none';

    const anyModalOpen = this.overwriteConfirmOpen || this.optionsModalOpen || this.saveModalOpen;
    if (!anyModalOpen || !this.menuElement.querySelector('#title-opt-new-game')) {
      this.renderMainMenuInPlace();
    }

    renderOverwriteModal({
      overwriteModalElement: this.overwriteModalElement,
      overwriteConfirmOpen: this.overwriteConfirmOpen,
      overwriteCursorIndex: this.overwriteCursorIndex,
      savePreview: this.savePreview,
      onSelectOption: (idx) => {
        this.overwriteCursorIndex = idx;
        void this.confirmSelection();
      },
    });
    if (this.overwriteConfirmOpen && this.overwriteModalElement) {
      if (!this.overwriteFocusTrap) {
        this.overwriteFocusTrap = trapDialogFocus(this.overwriteModalElement);
      }
    } else if (this.overwriteFocusTrap) {
      this.overwriteFocusTrap.release();
      this.overwriteFocusTrap = null;
    }

    renderOptionsModal({
      optionsModalElement: this.optionsModalElement,
      optionsModalOpen: this.optionsModalOpen,
      options: this.options,
      onClose: () => this.closeOptionsModal(),
      onUpdateOptions: (patch) => this.updateOptions(patch),
      onRendered: (modal) => mountOfflinePlaySection(modal, this.offline),
    });
    if (this.optionsModalOpen && this.optionsModalElement) {
      if (!this.optionsFocusTrap) {
        this.optionsFocusTrap = trapDialogFocus(this.optionsModalElement);
      }
    } else if (this.optionsFocusTrap) {
      this.optionsFocusTrap.release();
      this.optionsFocusTrap = null;
    }

    renderSaveDataModal({
      saveModalElement: this.saveModalElement,
      saveModalOpen: this.saveModalOpen,
      savePreview: this.savePreview,
      onExportSave: () => this.exportSave(),
      onImportSave: (raw) => this.importSave(raw),
      onClose: () => this.closeSaveModal(),
    });
    if (this.saveModalOpen && this.saveModalElement) {
      if (!this.saveFocusTrap) {
        this.saveFocusTrap = trapDialogFocus(this.saveModalElement);
      }
    } else if (this.saveFocusTrap) {
      this.saveFocusTrap.release();
      this.saveFocusTrap = null;
    }
  }
}
