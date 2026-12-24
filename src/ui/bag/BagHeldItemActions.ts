/**
 * @fileoverview Bag GIVE button and swap confirmation helpers for held items (keyboard & touch usable).
 * @module ui/bag/BagHeldItemActions
 * @exports BagGiveContext, createBagGiveButton, handleBagGiveItem
 * @layer ui
 */

import type { PokemonInstance } from '../../types/game';
import { BattleAudio } from '../../audio/BattleAudio';
import {
  giveHeldItem,
  isItemHoldable,
  type HeldItemPocket,
} from '../../core/heldItems';
import { formatBagItemName, type BagInventory, type EvolutionStoneItemDef } from './BagItemCatalogs';

export interface BagGiveContext {
  inventory: BagInventory;
  party: PokemonInstance[];
  target: PokemonInstance | undefined;
  feedbackBanner: HTMLElement;
  showFeedback: (msg: string, isError?: boolean) => void;
  onInventoryChanged?: () => void;
  reRender: () => void;
}

const GIVE_BUTTON_STYLE = `
  min-height: 44px;
  min-width: 64px;
  background: #2A75D3;
  color: #FFFFFF;
  border: 1.5px solid #38BDF8;
  border-radius: 6px;
  padding: 8px 12px;
  font-family: 'Space Mono', monospace;
  font-weight: 800;
  font-size: 11px;
  cursor: pointer;
  pointer-events: auto;
  white-space: nowrap;
  box-shadow: 0 3px 0 0 #070B14;
`;

export function resolveStoneGiveKey(inventory: BagInventory, stone: EvolutionStoneItemDef): string {
  const items = inventory.items;
  if ((items?.[stone.id] ?? 0) > 0) return stone.id;
  if ((items?.[stone.altId] ?? 0) > 0) return stone.altId;
  if ((items?.['linking_cord'] ?? 0) > 0) return 'linking_cord';
  if ((items?.['linking-cord'] ?? 0) > 0) return 'linking-cord';
  return stone.id;
}

export function appendBagGiveButton(
  card: HTMLElement,
  itemId: string,
  pocket: HeldItemPocket,
  ctx: BagGiveContext
): void {
  const btn = createBagGiveButton(itemId, pocket, ctx);
  if (btn) card.appendChild(btn);
}

export function createBagGiveButton(
  itemId: string,
  pocket: HeldItemPocket,
  ctx: BagGiveContext
): HTMLButtonElement | null {
  if (!isItemHoldable(itemId, pocket, ctx.inventory.keyItems)) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'give-item-btn';
  btn.setAttribute('data-give-item-id', itemId);
  btn.setAttribute('data-give-pocket', pocket);
  btn.style.cssText = GIVE_BUTTON_STYLE;
  btn.textContent = 'GIVE';
  btn.addEventListener('click', () => {
    handleBagGiveItem(itemId, pocket, ctx);
  });
  return btn;
}

export function handleBagGiveItem(
  itemId: string,
  pocket: HeldItemPocket,
  ctx: BagGiveContext
): void {
  const { party, target, inventory, feedbackBanner, showFeedback, onInventoryChanged, reRender } = ctx;
  if (party.length === 0 || !target) {
    BattleAudio.playMenuSound('CANCEL');
    showFeedback("You don't have a POKéMON!", true);
    return;
  }

  const res = giveHeldItem(target, itemId, pocket, inventory, formatBagItemName, false);
  if (res.status === 'given') {
    BattleAudio.playMenuSound('CONFIRM');
    reRender();
    showFeedback(res.message);
    onInventoryChanged?.();
    return;
  }

  if (res.status === 'confirm_swap') {
    BattleAudio.playMenuSound('CURSOR');
    feedbackBanner.style.display = 'block';
    feedbackBanner.style.background = '#1A1F33';
    feedbackBanner.style.borderColor = '#FFD028';
    feedbackBanner.style.color = '#FFD028';
    feedbackBanner.innerHTML = '';

    const msgEl = document.createElement('div');
    msgEl.className = 'bag-swap-confirm-text';
    msgEl.style.cssText = 'margin-bottom: 8px; font-weight: 800;';
    msgEl.textContent = res.message;

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display: flex; gap: 8px; flex-wrap: wrap;';

    const yesBtn = document.createElement('button');
    yesBtn.type = 'button';
    yesBtn.className = 'bag-swap-yes-btn';
    yesBtn.style.cssText = `
      min-height: 44px; min-width: 88px; background: #16A34A; color: #FFFFFF;
      border: 1.5px solid #22C55E; border-radius: 6px; padding: 8px 14px;
      font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 900;
      cursor: pointer; pointer-events: auto; box-shadow: 0 2px 0 0 #070B14;
    `;
    yesBtn.textContent = 'YES';
    yesBtn.addEventListener('click', () => {
      const swapRes = giveHeldItem(target, itemId, pocket, inventory, formatBagItemName, true);
      if (swapRes.status === 'swapped' || swapRes.status === 'given') {
        BattleAudio.playMenuSound('CONFIRM');
        reRender();
        showFeedback(swapRes.message);
        onInventoryChanged?.();
      } else {
        BattleAudio.playMenuSound('CANCEL');
        showFeedback(swapRes.message, true);
      }
    });

    const noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.className = 'bag-swap-no-btn';
    noBtn.style.cssText = `
      min-height: 44px; min-width: 88px; background: #1E293B; color: #F6F8F3;
      border: 1.5px solid #475569; border-radius: 6px; padding: 8px 14px;
      font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 800;
      cursor: pointer; pointer-events: auto; box-shadow: 0 2px 0 0 #070B14;
    `;
    noBtn.textContent = 'NO';
    noBtn.addEventListener('click', () => {
      BattleAudio.playMenuSound('CANCEL');
      feedbackBanner.style.display = 'none';
    });

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);
    feedbackBanner.appendChild(msgEl);
    feedbackBanner.appendChild(btnRow);
    return;
  }

  BattleAudio.playMenuSound('CANCEL');
  showFeedback(res.message, true);
}
