/**
 * @fileoverview Poké Mart Sell list with quantity and confirmation.
 * @module ui/bag/PokeMartSellRenderer
 * @role PokeMartSellRenderer Component
 * @exports PokeMartSellRenderer
 * @layer ui
 */

import { BattleAudio } from '../../audio/BattleAudio';
import { CARD_STYLE, formatBagItemName } from './BagItemCatalogs';
import { getSellableStock, getSellableTms, removeSellable, removeSellableTm, type SellEntry } from './ItemSellPrices';
import { BAG_TM_HM_ITEMS } from './BagTMCatalog';
import type { MartRendererContext } from './PokeMartRenderer';

const MAX_MONEY = 999999; // original wallet cap

function displayName(id: string): string {
  const tm = BAG_TM_HM_ITEMS[id];
  return tm ? `${id} ${tm.name}` : formatBagItemName(id);
}

const BUTTON_STYLE =
  "min-height:44px;min-width:44px;background:#1E293B;color:#F6F8F3;border:1.5px solid #475569;border-radius:6px;padding:8px 14px;font-family:'Space Mono',monospace;font-weight:800;font-size:11px;cursor:pointer;box-shadow:0 3px 0 0 #070B14;";

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.style.cssText = BUTTON_STYLE;
  el.textContent = label;
  el.addEventListener('click', onClick);
  return el;
}

function text(label: string, className: string, style: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  el.style.cssText = style;
  el.textContent = label;
  return el;
}

function row(className: string, ...children: HTMLElement[]): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
  for (const child of children) el.appendChild(child);
  return el;
}

export class PokeMartSellRenderer {
  /** BUY / SELL switch shown at the top of a shop counter. */
  public static renderModeBar(ctx: MartRendererContext, mode: 'BUY' | 'SELL'): void {
    const buy = button('BUY', 'mart-mode-buy', () => {
      BattleAudio.playMenuSound('CURSOR');
      ctx.reRender();
    });
    const sell = button('SELL', 'mart-mode-sell', () => {
      BattleAudio.playMenuSound('CURSOR');
      PokeMartSellRenderer.renderList(ctx);
    });
    const active = mode === 'BUY' ? buy : sell;
    active.style.background = '#FFD028';
    active.style.color = '#070B14';
    active.setAttribute('aria-pressed', 'true');
    ctx.container.appendChild(row('mart-mode-bar', buy, sell));
  }

  public static renderList(ctx: MartRendererContext): void {
    ctx.container.innerHTML = '';
    PokeMartSellRenderer.renderModeBar(ctx, 'SELL');

    const stock = [...getSellableStock(ctx.inventory), ...getSellableTms(ctx.inventory)].sort((a, b) =>
      displayName(a.id).localeCompare(displayName(b.id))
    );
    if (stock.length === 0) {
      ctx.container.appendChild(
        text('You have nothing to sell.', 'mart-sell-empty', 'text-align:center;color:#94a3b8;padding:24px;')
      );
      return;
    }

    for (const entry of stock) {
      const card = row(
        'mart-sell-row',
        text(displayName(entry.id), 'mart-sell-name', 'flex:1;font-weight:800;color:#F6F8F3;font-size:14px;'),
        text(`x${entry.count}`, 'mart-sell-count', "font-family:'Space Mono',monospace;font-weight:800;color:#FFD028;"),
        text(`$${entry.unitPrice} each`, 'mart-sell-price', "font-family:'Space Mono',monospace;color:#38BDF8;font-size:12px;"),
        button('SELL', 'mart-sell-btn', () => {
          BattleAudio.playMenuSound('CURSOR');
          PokeMartSellRenderer.renderConfirm(ctx, entry);
        })
      );
      card.setAttribute('data-sell-id', entry.id);
      card.style.cssText = CARD_STYLE + 'flex-wrap:wrap;';
      ctx.container.appendChild(card);
    }
  }

  private static renderConfirm(ctx: MartRendererContext, entry: SellEntry): void {
    let quantity = 1;
    const name = displayName(entry.id);
    const quantityEl = text('', 'mart-sell-qty', "font-family:'Space Mono',monospace;font-weight:800;min-width:40px;text-align:center;");
    const totalEl = text('', 'mart-sell-total', "font-family:'Space Mono',monospace;font-weight:800;color:#FFD028;");
    const setQuantity = (next: number) => {
      quantity = Math.min(Math.max(next, 1), entry.count);
      quantityEl.textContent = String(quantity);
      totalEl.textContent = `I can pay you $${quantity * entry.unitPrice}.`;
    };
    setQuantity(1);

    const panel = document.createElement('div');
    panel.className = 'mart-sell-confirm';
    panel.style.cssText = CARD_STYLE + 'flex-direction:column;align-items:stretch;';
    const parts = [
      text(`Sell ${name} (you have ${entry.count})?`, 'mart-sell-question', 'font-weight:800;color:#F6F8F3;'),
      row(
        'mart-sell-stepper',
        button('−10', 'mart-qty-minus10', () => setQuantity(quantity - 10)),
        button('−', 'mart-qty-minus', () => setQuantity(quantity - 1)),
        quantityEl,
        button('+', 'mart-qty-plus', () => setQuantity(quantity + 1)),
        button('+10', 'mart-qty-plus10', () => setQuantity(quantity + 10))
      ),
      totalEl,
      row(
        'mart-sell-actions',
        button('CONFIRM', 'mart-sell-confirm-btn', () => {
          const sold = BAG_TM_HM_ITEMS[entry.id]
            ? removeSellableTm(ctx.inventory, entry.id)
            : removeSellable(ctx.inventory, entry.id, quantity);
          const earned = sold * entry.unitPrice;
          ctx.inventory.money = Math.max(ctx.inventory.money, Math.min(MAX_MONEY, ctx.inventory.money + earned));
          BattleAudio.playMenuSound('CONFIRM');
          ctx.updateHeaderDisplay();
          ctx.showFeedback(`Sold ${sold}x ${name} for $${earned}.`);
          PokeMartSellRenderer.renderList(ctx);
          ctx.onInventoryChanged?.();
        }),
        button('CANCEL', 'mart-sell-cancel-btn', () => {
          BattleAudio.playMenuSound('CANCEL');
          PokeMartSellRenderer.renderList(ctx);
        })
      ),
    ];
    for (const part of parts) panel.appendChild(part);

    ctx.container.innerHTML = '';
    ctx.container.appendChild(panel);
  }
}
