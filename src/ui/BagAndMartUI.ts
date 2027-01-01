/**
 * @fileoverview BagAndMartUI domain module implementation.
 * @module ui/BagAndMartUI
 * @role BagAndMartUI Component
 * @exports BagAndMartUI
 * @layer ui
 * @sections L1-15: Micro-Header & Imports | L16-325: Implementation | L326-651: Handlers & Exports
 */

import type { PokemonInstance, SpeedMultiplier } from '../types/game';
import type { FishingRod } from '../world/fishingData';
import { BattleAudio } from '../audio/BattleAudio';
import { EvolutionManager } from '../world/EvolutionManager';
import { ItemfinderRadar } from '../world/ItemfinderRadar';
import {
  CARD_STYLE,
  MART_MEDICINE_CATALOG,
  MART_REPEL_CATALOG,
  MART_POKEBALL_CATALOG,
  INFINITE_TMS,
  EVOLUTION_STONE_CATALOG,
  CATALOG_RENDERED_ITEM_IDS,
  formatBagItemName,
  normalizeTmId,
  deduplicateAndSortTms,
  type BagInventory,
  type TMDefinition,
  type MartBallItem,
  type MedicineItemDef,
  type RepelItemDef,
  type EvolutionStoneItemDef,
  type BagTabId,
} from './bag/BagItemCatalogs';
import { BagPartyTargetRenderer } from './bag/BagPartyTargetRenderer';
import { PokeMartRenderer } from './bag/PokeMartRenderer';
import type { MartId } from '../core/martStock';
import { BagTMTabRenderer } from './bag/BagTMTabRenderer';
import { BagFieldItems, type FieldHooks } from './bag/BagFieldItems';
import { appendBagGiveButton, createBagGiveButton, resolveStoneGiveKey, type BagGiveContext } from './bag/BagHeldItemActions';
import { appendBagTossButton, createBagTossButton, type BagTossContext } from './bag/BagTossAction';
import { isMenuBackKey, bindMenuBackKeyListener } from './menuBackKeys';
import { trapDialogFocus, type DialogFocusTrap } from './dialogFocus';

// Re-export catalogs and types for 100% backward compatibility
export type {
  BagInventory,
  TMDefinition,
  MartBallItem,
  MedicineItemDef,
  RepelItemDef,
  EvolutionStoneItemDef,
  BagTabId,
};
export {
  MART_MEDICINE_CATALOG,
  MART_REPEL_CATALOG,
  MART_POKEBALL_CATALOG,
  INFINITE_TMS,
  EVOLUTION_STONE_CATALOG,
  CATALOG_RENDERED_ITEM_IDS,
  formatBagItemName,
  normalizeTmId,
  deduplicateAndSortTms,
};

export class BagAndMartUI {
  private container: HTMLElement;
  private bagModal!: HTMLDivElement;
  private feedbackBanner!: HTMLDivElement;
  private inventory: BagInventory;
  private party: PokemonInstance[];
  private selectedPartyIndex: number = 0;
  private activeTeachingTM: TMDefinition | null = null;
  private speedMultiplier: SpeedMultiplier = 1;
  private activeMartId?: string;
  private activeStock?: MartId;
  private onInventoryChanged?: () => void;
  private onUseItemfinder?: () => void;
  private onUseRepel?: (steps: number, itemName: string) => void;
  private onUseFishingRod?: (rod: FishingRod) => void;
  public fieldHooks: FieldHooks = {};
  private onCloseReturn: (() => void) | null = null;
  private detachBackKey: (() => void) | null = null;
  private focusTrap: DialogFocusTrap | null = null;

  constructor(
    containerId: string = 'modal-container',
    inventory: BagInventory,
    party: PokemonInstance[],
    onInventoryChanged?: () => void,
    onUseItemfinder?: () => void,
    onUseRepel?: (steps: number, itemName: string) => void
  ) {
    const el = document.getElementById(containerId);
    if (!el) throw new Error(`UI Container #${containerId} not found`);
    this.container = el;
    this.inventory = inventory;
    if (!this.inventory.items) {
      this.inventory.items = {};
    }
    if (!this.inventory.berries) {
      this.inventory.berries = {};
    }
    this.party = party;
    this.onInventoryChanged = onInventoryChanged;
    this.onUseItemfinder = onUseItemfinder;
    this.onUseRepel = onUseRepel;
    this.createUI();
  }

  public setOnUseRepel(handler: (steps: number, itemName: string) => void): void { this.onUseRepel = handler; }
  public setOnUseFishingRod(handler: (rod: FishingRod) => void): void { this.onUseFishingRod = handler; }

  public setSpeedMultiplier(speed: SpeedMultiplier): void {
    this.speedMultiplier = speed;
    if (this.bagModal) {
      const dur = (0.18 / this.speedMultiplier).toFixed(2);
      this.bagModal.style.transition = `opacity ${dur}s ease`;
    }
  }

  public isOpen(): boolean {
    return this.bagModal?.style.display === 'flex';
  }

  private createUI(): void {
    const modal = document.createElement('div');
    modal.id = 'bag-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'bag-modal-title');
    modal.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 620px;
      max-width: 94vw;
      max-height: 88vh;
      background: #0D1322;
      border: 2px solid #22324F;
      border-radius: 12px;
      padding: 18px 20px;
      box-shadow: 0 6px 0 0 #070B14, 0 16px 48px rgba(0, 0, 0, 0.9);
      display: none;
      flex-direction: column;
      gap: 12px;
      z-index: 50;
      pointer-events: auto;
      color: #dde2f7;
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      box-sizing: border-box;
    `;

    modal.innerHTML = `
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #22324F; padding-bottom: 12px; flex-wrap: wrap; gap: 10px;">
        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
          <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #FFD028; box-shadow: 0 0 8px #FFD028;"></span>
          <div>
            <h2 id="bag-modal-title" style="font-family: 'Space Mono', monospace; margin: 0; font-size: 19px; font-weight: 900; color: #F6F8F3; letter-spacing: -0.5px;">BAG</h2>
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span id="bag-money" style="font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; background: #141E33; color: #FFD028; padding: 5px 10px; border-radius: 6px; border: 1.5px solid #FFD028; box-shadow: 0 2px 0 0 #070B14;">$3,000</span>
          <span id="bag-badges" style="font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 800; background: #141E33; color: #38BDF8; padding: 5px 10px; border-radius: 6px; border: 1.5px solid #22324F; box-shadow: 0 2px 0 0 #070B14;">🏅 0 Badges</span>
          <button id="close-bag-modal-btn" style="background: #1E293B; color: #F6F8F3; border: 1.5px solid #475569; border-radius: 6px; padding: 5px 12px; font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 800; cursor: pointer; box-shadow: 0 3px 0 0 #070B14;">✕ CLOSE</button>
        </div>
      </div>

      <!-- Feedback Banner -->
      <div id="bag-feedback-banner" style="
        display: none;
        background: #141E33;
        border: 1.5px solid #10b981;
        color: #a7f3d0;
        padding: 9px 14px;
        border-radius: 8px;
        font-family: 'Space Mono', monospace;
        font-size: 11px;
        font-weight: 700;
        box-shadow: 0 2px 0 0 #070B14;
      "></div>

      <!-- Tab Buttons -->
      <div id="bag-tabs-bar" style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button id="tab-items" style="flex: 1; padding: 8px 10px; border: 1.5px solid #FFD028; border-radius: 6px; background: #FFD028; color: #070B14; font-family: 'Space Mono', monospace; font-weight: 800; font-size: 11px; cursor: pointer; box-shadow: 0 3px 0 0 #070B14;">🧪 ITEMS</button>
        <button id="tab-tms" style="flex: 1; padding: 8px 10px; border: 1.5px solid #22324F; border-radius: 6px; background: #141E33; color: #94a3b8; font-family: 'Space Mono', monospace; font-weight: 800; font-size: 11px; cursor: pointer; box-shadow: 0 2px 0 0 #070B14;">💿 TMS & HMS</button>
        <button id="tab-balls" style="flex: 1; padding: 8px 10px; border: 1.5px solid #22324F; border-radius: 6px; background: #141E33; color: #94a3b8; font-family: 'Space Mono', monospace; font-weight: 800; font-size: 11px; cursor: pointer; box-shadow: 0 2px 0 0 #070B14;">🔴 MY BALLS</button>
        <button id="tab-mart" style="flex: 1; padding: 8px 10px; border: 1.5px solid #22324F; border-radius: 6px; background: #141E33; color: #94a3b8; font-family: 'Space Mono', monospace; font-weight: 800; font-size: 11px; cursor: pointer; box-shadow: 0 2px 0 0 #070B14;">🏪 POKÉ MART</button>
      </div>

      <!-- Content Container -->
      <div id="bag-content" style="
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-height: 56vh;
        overflow-y: auto;
        padding-right: 4px;
      "></div>
    `;

    this.container.appendChild(modal);
    this.bagModal = modal;
    this.feedbackBanner = modal.querySelector('#bag-feedback-banner') as HTMLDivElement;

    modal.querySelector('#close-bag-modal-btn')!.addEventListener('click', () => {
      this.close();
    });

    const tabItems = modal.querySelector('#tab-items') as HTMLButtonElement;
    const tabTms = modal.querySelector('#tab-tms') as HTMLButtonElement;
    const tabBalls = modal.querySelector('#tab-balls') as HTMLButtonElement;
    const tabMart = modal.querySelector('#tab-mart') as HTMLButtonElement;

    tabItems.addEventListener('click', () => { BattleAudio.playMenuSound('CURSOR'); this.switchTab('ITEMS'); });
    tabTms.addEventListener('click', () => { BattleAudio.playMenuSound('CURSOR'); this.switchTab('TMS'); });
    tabBalls.addEventListener('click', () => { BattleAudio.playMenuSound('CURSOR'); this.switchTab('BALLS'); });
    tabMart.addEventListener('click', () => { BattleAudio.playMenuSound('CURSOR'); this.switchTab('MART'); });
  }

  private switchTab(tab: BagTabId): void {
    const tabItems = this.bagModal.querySelector('#tab-items') as HTMLButtonElement;
    const tabTms = this.bagModal.querySelector('#tab-tms') as HTMLButtonElement;
    const tabBalls = this.bagModal.querySelector('#tab-balls') as HTMLButtonElement;
    const tabMart = this.bagModal.querySelector('#tab-mart') as HTMLButtonElement;

    const setActive = (btn: HTMLButtonElement, active: boolean) => {
      if (active) {
        btn.style.background = '#FFD028';
        btn.style.color = '#070B14';
        btn.style.borderColor = '#FFD028';
        btn.style.boxShadow = '0 3px 0 0 #070B14';
      } else {
        btn.style.background = '#141E33';
        btn.style.color = '#94a3b8';
        btn.style.borderColor = '#22324F';
        btn.style.boxShadow = '0 2px 0 0 #070B14';
      }
    };

    setActive(tabItems, tab === 'ITEMS');
    setActive(tabTms, tab === 'TMS');
    setActive(tabBalls, tab === 'BALLS');
    setActive(tabMart, tab === 'MART');

    this.updateHeaderDisplay();
    if (tab === 'ITEMS') this.renderItemsTab();
    else if (tab === 'TMS') this.renderTMsTab();
    else if (tab === 'BALLS') this.renderBallsTab();
    else this.renderMartTab();
  }

  public open(initialTab: BagTabId = 'ITEMS', options?: { onClose?: () => void }): void {
    BattleAudio.playMenuSound('CONFIRM');
    this.onCloseReturn = options?.onClose ?? null;
    this.updateCloseButtonLabel();
    this.bagModal.style.display = 'flex';
    this.feedbackBanner.style.display = 'none';

    const titleEl = this.bagModal.querySelector('#bag-modal-title') as HTMLElement;
    if (titleEl) titleEl.innerText = 'BAG';

    const tabsBar = this.bagModal.querySelector('#bag-tabs-bar') as HTMLElement;
    if (tabsBar) tabsBar.style.display = 'flex';

    const tabMart = this.bagModal.querySelector('#tab-mart') as HTMLElement;
    if (tabMart) tabMart.style.display = 'none';

    const safeTab = initialTab === 'MART' ? 'ITEMS' : initialTab;
    if (this.selectedPartyIndex >= this.party.length) {
      this.selectedPartyIndex = 0;
    }
    this.switchTab(safeTab);
    this.attachKeyHandler();
  }

  public openMart(martId?: string, stock?: MartId): void {
    this.activeMartId = martId;
    this.activeStock = stock;
    this.onCloseReturn = null;
    this.updateCloseButtonLabel();
    BattleAudio.playMenuSound('CONFIRM');
    this.bagModal.style.display = 'flex';
    this.feedbackBanner.style.display = 'none';

    const titleEl = this.bagModal.querySelector('#bag-modal-title') as HTMLElement;
    if (titleEl) {
      if (martId === 'goldenrod_dept_store_3f' || martId === 'celadon_dept_store_3f') titleEl.innerText = '🏪 DEPT. STORE 3F (TMS)';
      else if (martId === 'goldenrod_dept_store_4f' || martId === 'celadon_dept_store_4f') titleEl.innerText = '🏪 DEPT. STORE 4F (GIFTS)';
      else if (martId === 'goldenrod_dept_store_5f' || martId === 'celadon_dept_store_5f') titleEl.innerText = '🏪 DEPT. STORE 5F (STONES & VITAMINS)';
      else if (martId === 'goldenrod_dept_store_6f' || martId === 'goldenrod_dept_store_roof' || martId === 'celadon_dept_store_6f') titleEl.innerText = '🥤 VENDING MACHINE';
      else titleEl.innerText = '🏪 POKé MART';
    }

    const tabsBar = this.bagModal.querySelector('#bag-tabs-bar') as HTMLElement;
    if (tabsBar) tabsBar.style.display = 'none';

    this.updateHeaderDisplay();
    this.renderMartTab();
    this.attachKeyHandler();
  }

  /** Closes via user back action and invokes the caller's return callback (e.g. reopen Start Menu). */
  public close(): void {
    BattleAudio.playMenuSound('CANCEL');
    const cb = this.onCloseReturn;
    this.hide();
    cb?.();
  }

  public hide(): void {
    this.focusTrap?.release(); this.focusTrap = null;
    this.detachBackKey?.(); this.detachBackKey = null;
    this.onCloseReturn = null;
    this.bagModal.style.display = 'none';
  }

  private updateCloseButtonLabel(): void {
    const closeBtn = this.bagModal.querySelector('#close-bag-modal-btn') as HTMLElement | null;
    if (closeBtn) closeBtn.textContent = this.onCloseReturn ? '← BACK TO MENU' : '✕ CLOSE';
  }

  private attachKeyHandler(): void {
    this.focusTrap?.release({ restoreFocus: false });
    this.focusTrap = trapDialogFocus(this.bagModal);
    this.detachBackKey?.();
    this.detachBackKey = bindMenuBackKeyListener((e: KeyboardEvent) => {
      if (!this.isOpen() || !isMenuBackKey(e)) return;
      e.preventDefault();
      // Match original Crystal: B cancels Toss confirmation back to the Bag list
      // (engine/items/pack.asm TossMenu) before exiting. Sell-confirm Escape still closes the
      // mart because tests/ui/martSelling.test.ts pins it (the original returns to the list).
      if (this.feedbackBanner.style.display !== 'none') {
        const tossCancel = this.feedbackBanner.querySelector('.toss-cancel-btn') as HTMLButtonElement | null;
        if (tossCancel) { tossCancel.click(); return; }
      }
      this.close();
    });
  }

  private showFeedback(message: string, isError: boolean = false): void {
    this.feedbackBanner.style.display = 'block';
    this.feedbackBanner.style.background = isError ? '#1F131D' : '#0B1F1C';
    this.feedbackBanner.style.borderColor = isError ? '#EE4238' : '#10B981';
    this.feedbackBanner.style.color = isError ? '#FCA5A5' : '#A7F3D0';
    this.feedbackBanner.innerText = message;
  }

  private updateHeaderDisplay(): void {
    const moneyEl = this.bagModal.querySelector('#bag-money') as HTMLElement;
    if (moneyEl) moneyEl.innerText = `$${this.inventory.money.toLocaleString()}`;
    const badgesEl = this.bagModal.querySelector('#bag-badges') as HTMLElement;
    if (badgesEl) badgesEl.innerText = `🏅 ${this.inventory.badges.length} Badges`;
  }

  private renderPartyTargetSelector(container: HTMLElement, onSelect: () => void): void {
    BagPartyTargetRenderer.renderPartyTargetSelector({
      container,
      party: this.party,
      selectedPartyIndex: this.selectedPartyIndex,
      inventory: this.inventory,
      onSelect: (idx) => {
        this.selectedPartyIndex = idx;
        onSelect();
      },
    });
  }

  public getOwnedStoneCount(stone: EvolutionStoneItemDef): number {
    return BagPartyTargetRenderer.getOwnedStoneCount(this.inventory, stone);
  }

  public async useEvolutionStoneOnTarget(
    stone: EvolutionStoneItemDef,
    target: PokemonInstance | undefined
  ): Promise<boolean> {
    return BagPartyTargetRenderer.useEvolutionStoneOnTarget({
      stone,
      target,
      inventory: this.inventory,
      hideModal: () => this.hide(),
      showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      onInventoryChanged: this.onInventoryChanged, onEvolved: this.fieldHooks.onEvolved,
    });
  }

  public useMedicineOnTarget(med: MedicineItemDef, target: PokemonInstance | undefined): boolean {
    return BagPartyTargetRenderer.useMedicineOnTarget({
      med,
      target,
      inventory: this.inventory,
      showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      onInventoryChanged: this.onInventoryChanged,
      reRender: () => this.renderItemsTab(),
    });
  }

  public useRepelItem(repel: RepelItemDef): boolean {
    return BagPartyTargetRenderer.useRepelItem({
      repel,
      inventory: this.inventory,
      showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      onUseRepel: this.onUseRepel,
      onInventoryChanged: this.onInventoryChanged,
      reRender: () => this.renderItemsTab(),
    });
  }

  private makeGiveContext(reRender: () => void): BagGiveContext {
    return {
      inventory: this.inventory, party: this.party, target: this.party[this.selectedPartyIndex] || this.party[0],
      feedbackBanner: this.feedbackBanner, showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      onInventoryChanged: this.onInventoryChanged, reRender,
    };
  }

  private makeTossContext(reRender: () => void): BagTossContext {
    return {
      inventory: this.inventory,
      feedbackBanner: this.feedbackBanner, showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      onInventoryChanged: this.onInventoryChanged, reRender,
    };
  }

  private renderItemsTab(): void {
    const container = this.bagModal.querySelector('#bag-content') as HTMLDivElement;
    container.innerHTML = '';

    this.renderPartyTargetSelector(container, () => this.renderItemsTab());

    if (!this.inventory.items) {
      this.inventory.items = {};
    }

    const ownedItems = MART_MEDICINE_CATALOG.filter((m) => (this.inventory.items?.[m.id] ?? 0) > 0);
    const ownedRepels = MART_REPEL_CATALOG.filter((r) => (this.inventory.items?.[r.id] ?? 0) > 0);
    const ownedStones = EVOLUTION_STONE_CATALOG.filter((s) => this.getOwnedStoneCount(s) > 0);
    const otherItems = Object.entries(this.inventory.items || {})
      .filter((entry): entry is [string, number] => (entry[1] ?? 0) > 0 && !CATALOG_RENDERED_ITEM_IDS.has(entry[0]))
      .sort(([a], [b]) => formatBagItemName(a).localeCompare(formatBagItemName(b)));
    const showItemfinder = Boolean(
      this.onUseItemfinder &&
        (this.fieldHooks.hasItemfinder
          ? this.fieldHooks.hasItemfinder()
          : ItemfinderRadar.hasItemfinder(this.inventory))
    );
    const ownedKeyItems = BagPartyTargetRenderer.getUniqueKeyItems(this.inventory, showItemfinder);
    const hasBerries = Object.values(this.inventory.berries || {}).some((c) => (c ?? 0) > 0);
    if (
      ownedItems.length === 0 &&
      ownedRepels.length === 0 &&
      ownedStones.length === 0 &&
      otherItems.length === 0 &&
      ownedKeyItems.length === 0 &&
      !showItemfinder &&
      !hasBerries
    ) {
      container.innerHTML += `<div style="text-align: center; color: #94a3b8; padding: 24px; font-family: 'Space Mono', monospace; font-size: 12px; background: #141E33; border: 1px dashed #22324F; border-radius: 10px; box-shadow: 0 3px 0 0 #070B14;">No medicine items in bag. Visit a Poké Mart to stock up!</div>`;
      return;
    }

    const targetPkmn = this.party[this.selectedPartyIndex] || this.party[0];
    const itemsGiveCtx = this.makeGiveContext(() => this.renderItemsTab());
    const itemsTossCtx = this.makeTossContext(() => this.renderItemsTab());

    for (const repel of ownedRepels) {
      const count = this.inventory.items[repel.id] ?? 0;
      const card = document.createElement('div');
      card.style.cssText = CARD_STYLE;
      card.innerHTML = `
        <div style="flex: 1;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">${repel.icon} ${repel.name}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #0369A1; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${repel.badgeLabel}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #FFD028;">x${count}</span>
          </div>
          <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${repel.desc}</div>
        </div>
        <button class="use-repel-btn" style="
          background: #0369A1;
          color: white;
          border: 1.5px solid #38BDF8;
          border-radius: 6px;
          padding: 8px 14px;
          font-family: 'Space Mono', monospace;
          font-weight: 800;
          font-size: 11px;
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 3px 0 0 #070B14;
        ">SPRAY (${repel.steps} STEPS)</button>
      `;
      const useRepelBtn = card.querySelector('.use-repel-btn') as HTMLButtonElement;
      useRepelBtn.addEventListener('click', () => { this.useRepelItem(repel); });
      appendBagGiveButton(card, repel.id, 'items', itemsGiveCtx);
      appendBagTossButton(card, repel.id, 'items', itemsTossCtx);
      container.appendChild(card);
    }

    for (const stone of ownedStones) {
      const count = this.getOwnedStoneCount(stone);
      const evoCandidate =
        targetPkmn && !targetPkmn.isEgg
          ? EvolutionManager.canEvolve(targetPkmn, {
              trigger: 'ITEM',
              itemId: stone.altId,
            })
          : null;

      const card = document.createElement('div');
      card.style.cssText = CARD_STYLE;

      const compatHtml = evoCandidate
        ? `<span class="stone-compat-badge" data-compat="ABLE" style="font-family: 'Space Mono', monospace; font-size: 11px; background: #047857; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">ABLE → ${evoCandidate.targetSpeciesName.toUpperCase()}</span>`
        : `<span class="stone-compat-badge" data-compat="UNABLE" style="font-family: 'Space Mono', monospace; font-size: 11px; background: #475569; color: #F8FAFC; padding: 2px 6px; border-radius: 4px; font-weight: 800;">UNABLE</span>`;

      card.innerHTML = `
        <div style="flex: 1;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">${stone.icon} ${stone.name}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: ${stone.isLinkStone ? '#7C3AED' : '#B45309'}; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${stone.badgeLabel}</span>
            ${compatHtml}
            <span style="font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #FFD028;">x${count}</span>
          </div>
          <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${stone.desc}</div>
        </div>
        <button class="use-stone-btn" style="
          background: ${evoCandidate ? '#047857' : '#334155'};
          color: white;
          border: 1.5px solid ${evoCandidate ? '#34D399' : '#64748B'};
          border-radius: 6px;
          padding: 8px 14px;
          font-family: 'Space Mono', monospace;
          font-weight: 800;
          font-size: 11px;
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 3px 0 0 #070B14;
        ">USE ON ${targetPkmn ? targetPkmn.nickname.toUpperCase() : 'PARTY'}</button>
      `;

      const useBtn = card.querySelector('.use-stone-btn') as HTMLButtonElement;
      useBtn.addEventListener('click', async () => { await this.useEvolutionStoneOnTarget(stone, targetPkmn); });
      const stoneKey = resolveStoneGiveKey(this.inventory, stone);
      appendBagGiveButton(card, stoneKey, 'items', itemsGiveCtx);
      appendBagTossButton(card, stoneKey, 'items', itemsTossCtx);
      container.appendChild(card);
    }

    for (const med of ownedItems) {
      const count = this.inventory.items[med.id] ?? 0;

      const card = document.createElement('div');
      card.style.cssText = CARD_STYLE;

      card.innerHTML = `
        <div style="flex: 1;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">${med.icon} ${med.name}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #047857; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${med.badgeLabel}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #FFD028;">x${count}</span>
          </div>
          <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${med.desc}</div>
        </div>
        <button class="use-med-btn" style="
          background: #15803D;
          color: white;
          border: 1.5px solid #22C55E;
          border-radius: 6px;
          padding: 8px 14px;
          font-family: 'Space Mono', monospace;
          font-weight: 800;
          font-size: 11px;
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 3px 0 0 #070B14;
        ">USE ON ${targetPkmn ? targetPkmn.nickname.toUpperCase() : 'PARTY'}</button>
      `;

      const useBtn = card.querySelector('.use-med-btn') as HTMLButtonElement;
      useBtn.addEventListener('click', () => { this.useMedicineOnTarget(med, targetPkmn); });
      appendBagGiveButton(card, med.id, 'items', itemsGiveCtx);
      appendBagTossButton(card, med.id, 'items', itemsTossCtx);
      container.appendChild(card);
    }

    if (showItemfinder && this.onUseItemfinder) {
      BagPartyTargetRenderer.renderItemfinderCard(container, () => { this.hide(); this.onUseItemfinder?.(); });
    }

    BagPartyTargetRenderer.renderKeyItemCards(container, ownedKeyItems, { onUseFishingRod: this.onUseFishingRod, onHideBag: () => this.hide() });
    const healButton = (bucket: Partial<Record<string, number>>) => BagPartyTargetRenderer.healButtons({ bucket, party: this.party, target: targetPkmn, onInventoryChanged: this.onInventoryChanged, showFeedback: (msg, isErr) => this.showFeedback(msg, isErr), reRender: () => this.renderItemsTab() });
    const fieldItems = (bucket: Partial<Record<string, number>>) => BagFieldItems.decorator({ ...this.fieldHooks, bucket, target: targetPkmn,
      onInventoryChanged: this.onInventoryChanged, showFeedback: (msg, isErr) => this.showFeedback(msg, isErr), hideBag: () => this.hide(), reRender: () => { if (this.isOpen()) this.renderItemsTab(); } });
    BagPartyTargetRenderer.renderOtherItemCards(
      container,
      otherItems,
      healButton(this.inventory.items),
      fieldItems(this.inventory.items),
      (id) => createBagGiveButton(id, 'items', itemsGiveCtx),
      (id) => createBagTossButton(id, 'items', itemsTossCtx)
    );
    const berries = (this.inventory.berries ||= {});
    BagPartyTargetRenderer.renderBerryCards(
      container,
      Object.entries(berries).filter(([, c]) => (c ?? 0) > 0),
      healButton(berries),
      fieldItems(berries),
      (id) => createBagGiveButton(id, 'berries', itemsGiveCtx),
      (id) => createBagTossButton(id, 'berries', itemsTossCtx)
    );
  }

  public setActiveTeachingTM(tm: TMDefinition | null): void {
    this.activeTeachingTM = tm;
    this.renderTMsTab();
  }

  private async renderTMsTab(): Promise<void> {
    const container = this.bagModal.querySelector('#bag-content') as HTMLDivElement;
    await BagTMTabRenderer.renderTMsTab({
      container,
      party: this.party,
      selectedPartyIndex: this.selectedPartyIndex,
      inventory: this.inventory,
      activeTeachingTM: this.activeTeachingTM,
      setActiveTeachingTM: (tm) => {
        this.activeTeachingTM = tm;
      },
      renderPartyTargetSelector: (c, onSel) => this.renderPartyTargetSelector(c, onSel),
      reRender: () => this.renderTMsTab(),
      teachTM: (tm, pkmn) => this.teachTM(tm, pkmn),
    });
  }

  private renderBallsTab(): void {
    const container = this.bagModal.querySelector('#bag-content') as HTMLDivElement;
    const ballsGiveCtx = this.makeGiveContext(() => this.renderBallsTab());
    const ballsTossCtx = this.makeTossContext(() => this.renderBallsTab());
    PokeMartRenderer.renderBallsTab(container, this.inventory, {
      renderPartyTargetSelector: (c) => this.renderPartyTargetSelector(c, () => this.renderBallsTab()),
      giveButton: (id) => createBagGiveButton(id, 'balls', ballsGiveCtx),
      tossButton: (id) => createBagTossButton(id, 'balls', ballsTossCtx),
    });
  }

  private renderMartTab(): void {
    const container = this.bagModal.querySelector('#bag-content') as HTMLDivElement;
    PokeMartRenderer.renderMartTab({
      container,
      inventory: this.inventory,
      updateHeaderDisplay: () => this.updateHeaderDisplay(),
      showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      onInventoryChanged: this.onInventoryChanged,
      reRender: () => this.renderMartTab(),
      martId: this.activeMartId,
      stock: this.activeStock,
    });
  }

  public async teachTM(tm: TMDefinition, target: PokemonInstance | undefined = this.party[0]): Promise<void> {
    return BagTMTabRenderer.teachTM({
      modalContainer: this.container,
      tm,
      target,
      showFeedback: (msg, isErr) => this.showFeedback(msg, isErr),
      reRender: () => this.renderTMsTab(),
      onInventoryChanged: this.onInventoryChanged,
    });
  }
}
