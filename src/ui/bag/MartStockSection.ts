/**
 * @fileoverview The BUY rows of one counter's original stock, in the original's order.
 * @module ui/bag/MartStockSection
 * @role MartStockSection Component
 * @exports renderMartStock
 * @layer ui
 */

import type { PokeballId } from '../../types/game';
import { BattleAudio } from '../../audio/BattleAudio';
import { MART_STOCK, type MartId } from '../../core/martStock';
import {
  CARD_STYLE,
  DEPT_STORE_5F_TM_CATALOG,
  MART_MEDICINE_CATALOG,
  MART_POKEBALL_CATALOG,
  MART_REPEL_CATALOG,
  deduplicateAndSortTms,
  formatBagItemName,
} from './BagItemCatalogs';
import { BAG_TM_HM_ITEMS } from './BagTMCatalog';
import { getBuyPrice } from './ItemSellPrices';
import type { MartRendererContext } from './PokeMartRenderer';

const CATALOG: ReadonlyMap<string, { name: string }> = new Map(
  [...MART_MEDICINE_CATALOG, ...MART_REPEL_CATALOG, ...MART_POKEBALL_CATALOG].map((i) => [i.id as string, i])
);
const BALL_IDS: ReadonlySet<string> = new Set(MART_POKEBALL_CATALOG.map((b) => b.id));

function tmName(id: string): string {
  const name =
    DEPT_STORE_5F_TM_CATALOG.find((t) => t.id === id)?.name ??
    BAG_TM_HM_ITEMS[id]?.name;
  return name ? `${id}: ${name}` : id;
}

export function renderMartStock(ctx: MartRendererContext, martId: MartId): void {
  const { container, inventory, updateHeaderDisplay, showFeedback, onInventoryChanged, reRender } = ctx;
  for (const id of MART_STOCK[martId]) {
    const isTm = id.startsWith('TM');
    const isBall = BALL_IDS.has(id);
    const price = getBuyPrice(id);
    const name = isTm ? tmName(id) : (CATALOG.get(id)?.name ?? formatBagItemName(id));
    const owned = isTm
      ? (inventory.tms ?? []).includes(id)
      : isBall
        ? (inventory.balls[id as PokeballId] ?? 0)
        : (inventory.items![id] ?? 0);
    const soldOut = isTm && Boolean(owned);

    const card = document.createElement('div');
    card.className = 'mart-stock-row';
    card.setAttribute('data-buy-id', id);
    card.style.cssText = CARD_STYLE;
    card.innerHTML = `
      <div style="flex: 1;">
        <span style="font-weight: 800; color: #F6F8F3; font-size: 14px;">${name}</span>
        <span style="font-family: 'Space Mono', monospace; font-size: 11px; color: #94A3B8;">${isTm ? '' : `Owned: x${owned}`}</span>
      </div>
      <button class="mart-buy-btn" style="background: ${soldOut ? '#334155' : '#16A34A'}; color: ${soldOut ? '#94A3B8' : 'white'}; border: 1.5px solid ${soldOut ? '#475569' : '#22C55E'}; border-radius: 6px; padding: 8px 12px; min-height: 44px; font-family: 'Space Mono', monospace; font-weight: 800; font-size: 11px; cursor: ${soldOut ? 'default' : 'pointer'}; white-space: nowrap; box-shadow: 0 3px 0 0 #070B14;" ${soldOut ? 'disabled' : ''}>${soldOut ? 'OWNED' : `BUY $${price}`}</button>
    `;

    if (!soldOut) {
      (card.querySelector('.mart-buy-btn') as HTMLButtonElement).addEventListener('click', () => {
        if (inventory.money < price) {
          BattleAudio.playMenuSound('CANCEL');
          showFeedback(`Not enough money to buy ${name}! ($${price} required)`, true);
          return;
        }
        BattleAudio.playMenuSound('CONFIRM');
        inventory.money -= price;
        if (isTm) inventory.tms = deduplicateAndSortTms([...(inventory.tms ?? []), id]);
        else if (isBall) inventory.balls[id as PokeballId] = (inventory.balls[id as PokeballId] ?? 0) + 1;
        else inventory.items![id] = (inventory.items![id] ?? 0) + 1;
        updateHeaderDisplay();
        showFeedback(`Purchased ${isTm ? '' : '1x '}${name}!`);
        reRender();
        onInventoryChanged?.();
      });
    }
    container.appendChild(card);
  }
}
