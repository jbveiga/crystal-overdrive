/**
 * @fileoverview PokeMartRenderer domain module implementation.
 * @module ui/bag/PokeMartRenderer
 * @role PokeMartRenderer Component
 * @exports MartRendererContext, PokeMartRenderer
 * @layer ui
 * @sections L1-15: Micro-Header & Imports | L16-135: Implementation | L136-270: Handlers & Exports
 */

import type { PokeballId } from '../../types/game';
import { BattleAudio } from '../../audio/BattleAudio';
import {
  CARD_STYLE,
  MART_MEDICINE_CATALOG,
  MART_REPEL_CATALOG,
  MART_POKEBALL_CATALOG,
  DEPT_STORE_5F_TM_CATALOG,
  deduplicateAndSortTms,
  type MedicineItemDef,
  type BagInventory,
} from './BagItemCatalogs';
import { PokeMartSellRenderer } from './PokeMartSellRenderer';
import { renderMartStock } from './MartStockSection';
import { MART_STOCK, type MartId } from '../../core/martStock';

export interface MartRendererContext {
  container: HTMLElement;
  inventory: BagInventory;
  updateHeaderDisplay: () => void;
  showFeedback: (msg: string, isError?: boolean) => void;
  onInventoryChanged?: () => void;
  reRender: () => void;
  martId?: string;
  /** The clerk's original list; anything else the counter sold before follows it. */
  stock?: MartId;
}

export class PokeMartRenderer {
  public static renderBallsTab(
    container: HTMLElement,
    inventory: BagInventory,
    options?: {
      renderPartyTargetSelector?: (container: HTMLElement) => void;
      giveButton?: (ballId: string) => HTMLButtonElement | null;
      tossButton?: (ballId: string) => HTMLButtonElement | null;
    }
  ): void {
    container.innerHTML = '';

    options?.renderPartyTargetSelector?.(container);

    const ballEntries = Object.entries(inventory.balls).filter(([, count]) => (count ?? 0) > 0) as Array<
      [PokeballId, number]
    >;
    if (ballEntries.length === 0) {
      container.innerHTML += `<div style="text-align: center; color: #94a3b8; padding: 24px; font-family: 'Space Mono', monospace; font-size: 12px; background: #141E33; border: 1px dashed #22324F; border-radius: 10px; box-shadow: 0 3px 0 0 #070B14;">No Pokéballs in bag. Visit a Poké Mart to stock up!</div>`;
      return;
    }

    for (const [ballId, count] of ballEntries) {
      const catalogInfo = MART_POKEBALL_CATALOG.find((b) => b.id === ballId);
      const formattedName =
        catalogInfo?.name || ballId.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
      const desc = catalogInfo?.desc || 'Guaranteed capture device.';
      const mult = catalogInfo?.multiplierLabel || '255x Guaranteed';

      const card = document.createElement('div');
      card.style.cssText = CARD_STYLE;

      card.innerHTML = `
        <div style="flex: 1;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">🔴 ${formattedName}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #0369A1; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${mult}</span>
          </div>
          <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${desc}</div>
        </div>
        <div style="font-family: 'Space Mono', monospace; font-size: 15px; font-weight: 800; color: #38BDF8;">x${count}</div>
      `;

      const gBtn = options?.giveButton?.(ballId);
      if (gBtn) card.appendChild(gBtn);
      const tBtn = options?.tossButton?.(ballId);
      if (tBtn) card.appendChild(tBtn);
      container.appendChild(card);
    }
  }

  public static renderMartTab(ctx: MartRendererContext): void {
    const { container, inventory, updateHeaderDisplay, showFeedback, onInventoryChanged, reRender, martId, stock } = ctx;
    const listed: ReadonlySet<string> = new Set(stock ? MART_STOCK[stock] : []);
    container.innerHTML = '';

    if (!inventory.items) {
      inventory.items = {};
    }

    // Shop clerks buy and sell; the 6F / Roof vending machines only sell drinks.
    const isVendingMachine =
      martId === 'goldenrod_dept_store_6f' ||
      martId === 'goldenrod_dept_store_roof' ||
      martId === 'celadon_dept_store_6f';
    if (!isVendingMachine) PokeMartSellRenderer.renderModeBar(ctx, 'BUY');

    if (stock) renderMartStock(ctx, stock);
    // These counters had no shop screen before the original lists: nothing else to keep there.
    if (stock && /^(cianwood_pharmacy|mahogany_mart|mount_moon_gift_shop)$/.test(martId ?? '')) return;

    const renderMedSection = (all: MedicineItemDef[], headerTitle: string) => {
      const items = all.filter((m) => !listed.has(m.id));
      if (items.length === 0) return;
      const header = document.createElement('div');
      header.style.cssText =
        "font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #38BDF8; margin-top: 4px; letter-spacing: 0.5px;";
      header.innerText = headerTitle;
      container.appendChild(header);

      for (const med of items) {
        const ownedCount = inventory.items![med.id] ?? 0;
        const card = document.createElement('div');
        card.style.cssText = CARD_STYLE;

        card.innerHTML = `
          <div style="flex: 1;">
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">${med.icon} ${med.name}</span>
              <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #047857; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${med.badgeLabel}</span>
              <span style="font-family: 'Space Mono', monospace; font-size: 11px; color: #94A3B8;">Owned: x${ownedCount}</span>
            </div>
            <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${med.desc}</div>
          </div>
          <button class="buy-med-btn" style="
            background: #15803D;
            color: white;
            border: 1.5px solid #22C55E;
            border-radius: 6px;
            padding: 8px 12px;
            font-family: 'Space Mono', monospace;
            font-weight: 800;
            font-size: 11px;
            cursor: pointer;
            white-space: nowrap;
            box-shadow: 0 3px 0 0 #070B14;
          ">BUY $${med.price}</button>
        `;

        const buyMedBtn = card.querySelector('.buy-med-btn') as HTMLButtonElement;
        buyMedBtn.addEventListener('click', () => {
          if (inventory.money < med.price) {
            BattleAudio.playMenuSound('CANCEL');
            showFeedback(`Not enough money to buy ${med.name}! ($${med.price} required)`, true);
            return;
          }
          BattleAudio.playMenuSound('CONFIRM');
          inventory.money -= med.price;
          inventory.items![med.id] = (inventory.items![med.id] ?? 0) + 1;
          updateHeaderDisplay();
          showFeedback(`Purchased 1x ${med.name}! (Now holding x${inventory.items![med.id]})`);
          reRender();
          if (onInventoryChanged) onInventoryChanged();
        });

        container.appendChild(card);
      }
    };

    if (martId === 'goldenrod_dept_store_3f') {
      renderMedSection(
        MART_MEDICINE_CATALOG.filter((m) => m.deptStoreFloor === '3F'),
        '⚔️ 3F BATTLE COLLECTION (BATTLE ENHANCERS)'
      );
      return;
    }

    if (martId === 'goldenrod_dept_store_4f') {
      renderMedSection(
        MART_MEDICINE_CATALOG.filter((m) => m.deptStoreFloor === '4F'),
        '❤️ 4F MEDICINE BOX (PERMANENT STAT VITAMINS)'
      );
      return;
    }

    if (isVendingMachine) {
      renderMedSection(
        MART_MEDICINE_CATALOG.filter((m) => m.deptStoreFloor === '6F'),
        '🥤 VENDING MACHINE REFRESHMENTS'
      );
      return;
    }

    if (martId === 'goldenrod_dept_store_5f') {
      if (!inventory.tms) inventory.tms = [];
      const extraTms = DEPT_STORE_5F_TM_CATALOG.filter((t) => !listed.has(t.id));
      if (extraTms.length === 0) return;

      const header = document.createElement('div');
      header.style.cssText =
        "font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #38BDF8; margin-top: 4px; letter-spacing: 0.5px;";
      header.innerText = '💿 5F TM CORNER (INFINITE USE)';
      container.appendChild(header);

      for (const tm of extraTms) {
        const isOwned = inventory.tms.includes(tm.id);
        const card = document.createElement('div');
        card.style.cssText = CARD_STYLE;

        card.innerHTML = `
          <div style="flex: 1;">
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">💿 ${tm.id}: ${tm.name}</span>
              <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #0369A1; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${tm.type.toUpperCase()}</span>
            </div>
            <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${tm.desc}</div>
          </div>
          <button class="buy-tm-btn" style="
            background: ${isOwned ? '#334155' : '#16A34A'};
            color: ${isOwned ? '#94A3B8' : 'white'};
            border: 1.5px solid ${isOwned ? '#475569' : '#22C55E'};
            border-radius: 6px;
            padding: 8px 12px;
            font-family: 'Space Mono', monospace;
            font-weight: 800;
            font-size: 11px;
            cursor: ${isOwned ? 'default' : 'pointer'};
            white-space: nowrap;
            box-shadow: 0 3px 0 0 #070B14;
          " ${isOwned ? 'disabled' : ''}>${isOwned ? 'OWNED' : `BUY $${tm.price}`}</button>
        `;

        if (!isOwned) {
          const buyBtn = card.querySelector('.buy-tm-btn') as HTMLButtonElement;
          buyBtn.addEventListener('click', () => {
            if (inventory.money < tm.price) {
              BattleAudio.playMenuSound('CANCEL');
              showFeedback(`Not enough money to buy ${tm.id}! ($${tm.price} required)`, true);
              return;
            }
            BattleAudio.playMenuSound('CONFIRM');
            inventory.money -= tm.price;
            inventory.tms.push(tm.id);
            inventory.tms = deduplicateAndSortTms(inventory.tms);
            updateHeaderDisplay();
            showFeedback(`Purchased ${tm.id} ${tm.name}!`);
            reRender();
            if (onInventoryChanged) onInventoryChanged();
          });
        }

        container.appendChild(card);
      }
      return;
    }

    const currentBadges = inventory.badges.length;

    // Badge Progression Display
    const badgeBar = document.createElement('div');
    badgeBar.style.cssText = `
      background: #080E1D;
      border: 1.5px solid #22324F;
      border-radius: 10px;
      padding: 10px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      box-shadow: 0 3px 0 0 #070B14;
    `;

    badgeBar.innerHTML = `
      <div style="font-size: 12px; font-weight: 700; color: #CBD5E1;">
        🏅 Gym Badges Earned: <strong style="color: #38BDF8; font-family: 'Space Mono', monospace;">${currentBadges} / 8</strong>
      </div>
      <div style="font-size: 11px; color: #94A3B8; font-family: 'Space Mono', monospace;">
        New badges unlock specialty Pokéballs.
      </div>
    `;
    container.appendChild(badgeBar);

    renderMedSection(
      MART_MEDICINE_CATALOG.filter((m) => !m.farmExclusive),
      '🧪 MEDICINE & STATUS HEALERS'
    );

    // Field Repels Section Header
    const extraRepels = MART_REPEL_CATALOG.filter((r) => !listed.has(r.id));
    if (extraRepels.length > 0) {
      const repelHeader = document.createElement('div');
      repelHeader.style.cssText =
        "font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #38BDF8; margin-top: 8px; letter-spacing: 0.5px;";
      repelHeader.innerText = '🛡️ FIELD REPELS (WARD OFF WILD POKÉMON)';
      container.appendChild(repelHeader);
    }

    for (const repel of extraRepels) {
      const ownedCount = inventory.items[repel.id] ?? 0;
      const card = document.createElement('div');
      card.style.cssText = CARD_STYLE;

      card.innerHTML = `
        <div style="flex: 1;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">${repel.icon} ${repel.name}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #0369A1; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${repel.badgeLabel}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; color: #94A3B8;">Owned: x${ownedCount}</span>
          </div>
          <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${repel.desc}</div>
        </div>
        <button class="buy-repel-btn" style="
          background: #15803D;
          color: white;
          border: 1.5px solid #22C55E;
          border-radius: 6px;
          padding: 8px 12px;
          font-family: 'Space Mono', monospace;
          font-weight: 800;
          font-size: 11px;
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 3px 0 0 #070B14;
        ">BUY $${repel.price}</button>
      `;

      const buyRepelBtn = card.querySelector('.buy-repel-btn') as HTMLButtonElement;
      buyRepelBtn.addEventListener('click', () => {
        if (inventory.money < repel.price) {
          BattleAudio.playMenuSound('CANCEL');
          showFeedback(`Not enough money to buy ${repel.name}! ($${repel.price} required)`, true);
          return;
        }
        BattleAudio.playMenuSound('CONFIRM');
        inventory.money -= repel.price;
        inventory.items![repel.id] = (inventory.items![repel.id] ?? 0) + 1;
        updateHeaderDisplay();
        showFeedback(`Purchased 1x ${repel.name}! (Now holding x${inventory.items![repel.id]})`);
        reRender();
        if (onInventoryChanged) onInventoryChanged();
      });

      container.appendChild(card);
    }

    // Only render available balls unlocked by badge count (completely hide locked items)
    const availableBalls = MART_POKEBALL_CATALOG.filter((item) => currentBadges >= item.requiredBadges && !listed.has(item.id));
    if (availableBalls.length > 0) {
      // Pokéball Section Header
      const ballHeader = document.createElement('div');
      ballHeader.style.cssText =
        "font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #38BDF8; margin-top: 8px; letter-spacing: 0.5px;";
      ballHeader.innerText = '🔴 SPECIALTY & STANDARD POKÉ BALLS';
      container.appendChild(ballHeader);
    }

    for (const item of availableBalls) {
      const ownedCount = inventory.balls[item.id] ?? 0;

      const card = document.createElement('div');
      card.style.cssText = CARD_STYLE;

      card.innerHTML = `
        <div style="flex: 1;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">🔴 ${item.name}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; background: #0369A1; color: white; padding: 2px 6px; border-radius: 4px; font-weight: 800;">${item.multiplierLabel}</span>
            <span style="font-family: 'Space Mono', monospace; font-size: 11px; color: #94A3B8;">Owned: x${ownedCount}</span>
          </div>
          <div style="font-size: 12px; color: #94A3B8; margin-top: 4px; line-height: 1.4;">${item.desc}</div>
        </div>
        <button class="buy-ball-btn" style="
          background: #15803D;
          color: white;
          border: 1.5px solid #22C55E;
          border-radius: 6px;
          padding: 8px 12px;
          font-family: 'Space Mono', monospace;
          font-weight: 800;
          font-size: 11px;
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 3px 0 0 #070B14;
        ">BUY $${item.price}</button>
      `;

      const buyBtn = card.querySelector('.buy-ball-btn') as HTMLButtonElement;
      buyBtn.addEventListener('click', () => {
        if (inventory.money < item.price) {
          BattleAudio.playMenuSound('CANCEL');
          showFeedback(`Not enough money to buy ${item.name}! ($${item.price} required)`, true);
          return;
        }
        BattleAudio.playMenuSound('CONFIRM');
        inventory.money -= item.price;
        inventory.balls[item.id] = (inventory.balls[item.id] ?? 0) + 1;
        updateHeaderDisplay();
        showFeedback(`Purchased 1x ${item.name}! (Now holding x${inventory.balls[item.id]})`);
        reRender();
        if (onInventoryChanged) onInventoryChanged();
      });

      container.appendChild(card);
    }
  }
}
