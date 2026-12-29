/**
 * @fileoverview Party menu GIVE item picker, GIVE/TAKE buttons, and swap confirmation renderer (keyboard & touch usable).
 * @module ui/party/PartyItemPicker
 * @exports PartyItemPickerContext, renderPartyItemPicker, createPartyHeldItemButtons
 * @layer ui
 * @sections L1-28: Header & Types | L29-204: Item Picker | L205-260: Action Buttons
 */

import type { PokemonInstance } from '../../types/game';
import { BattleAudio } from '../../audio/BattleAudio';
import {
  getHoldableBagItems,
  giveHeldItem,
  takeHeldItem,
  type HeldItemPocket,
} from '../../core/heldItems';
import { formatBagItemName, type BagInventory } from '../bag/BagItemCatalogs';

export interface PartyItemPickerContext {
  pkmn: PokemonInstance;
  inventory: BagInventory;
  contentEl: HTMLElement;
  bannerEl: HTMLElement;
  onResult: (message: string, changed: boolean) => void;
  onCancel: () => void;
}

const POCKET_BADGE: Record<HeldItemPocket, { label: string; bg: string }> = {
  items: { label: 'ITEM', bg: '#475569' },
  berries: { label: 'BERRY', bg: '#BE123C' },
  balls: { label: 'BALL', bg: '#0284C7' },
};

export function renderPartyItemPicker(ctx: PartyItemPickerContext): void {
  const { pkmn, inventory, contentEl, bannerEl, onResult, onCancel } = ctx;
  contentEl.innerHTML = '';

  bannerEl.style.borderColor = '#2A75D3';
  bannerEl.style.color = '#38BDF8';
  bannerEl.innerText = `Give which item to ${pkmn.nickname}?`;

  const wrapper = document.createElement('div');
  wrapper.className = 'party-item-picker';
  wrapper.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

  const holdable = getHoldableBagItems(inventory, formatBagItemName);

  const renderSwapConfirm = (itemId: string, pocket: HeldItemPocket, promptText: string) => {
    contentEl.innerHTML = '';
    bannerEl.style.borderColor = '#FFD028';
    bannerEl.style.color = '#FFD028';
    bannerEl.innerText = promptText;

    const confirmBox = document.createElement('div');
    confirmBox.className = 'party-item-swap-confirm';
    confirmBox.style.cssText = `
      background: #141E33; border: 2px solid #FFD028; border-radius: 10px;
      padding: 16px; display: flex; flex-direction: column; gap: 12px;
      box-shadow: 0 4px 0 0 #070B14;
    `;

    const msg = document.createElement('div');
    msg.style.cssText = "font-family: 'Space Mono', monospace; font-size: 13px; font-weight: 800; color: #F6F8F3;";
    msg.textContent = promptText;

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display: flex; gap: 10px; flex-wrap: wrap;';

    const yesBtn = document.createElement('button');
    yesBtn.type = 'button';
    yesBtn.className = 'party-item-swap-yes-btn party-tactile-btn';
    yesBtn.style.cssText = `
      flex: 1; min-height: 44px; min-width: 100px; background: #15803D; color: #FFFFFF;
      border: 1.5px solid #22C55E; border-radius: 6px; padding: 10px 14px;
      font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 900;
      cursor: pointer; pointer-events: auto; box-shadow: 0 3px 0 0 #070B14;
    `;
    yesBtn.textContent = 'YES, SWITCH';
    yesBtn.addEventListener('click', () => {
      const res = giveHeldItem(pkmn, itemId, pocket, inventory, formatBagItemName, true);
      if (res.status === 'swapped' || res.status === 'given') {
        BattleAudio.playMenuSound('CONFIRM');
        onResult(res.message, true);
      } else {
        BattleAudio.playMenuSound('CANCEL');
        onResult(res.message, false);
      }
    });

    const noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.className = 'party-item-swap-no-btn party-tactile-btn';
    noBtn.style.cssText = `
      flex: 1; min-height: 44px; min-width: 100px; background: #1E293B; color: #F6F8F3;
      border: 1.5px solid #475569; border-radius: 6px; padding: 10px 14px;
      font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800;
      cursor: pointer; pointer-events: auto; box-shadow: 0 3px 0 0 #070B14;
    `;
    noBtn.textContent = 'NO, CANCEL';
    noBtn.addEventListener('click', () => {
      BattleAudio.playMenuSound('CANCEL');
      onCancel();
    });

    btnRow.appendChild(yesBtn);
    btnRow.appendChild(noBtn);
    confirmBox.appendChild(msg);
    confirmBox.appendChild(btnRow);
    contentEl.appendChild(confirmBox);
  };

  if (holdable.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'party-item-picker-empty';
    empty.style.cssText = `
      padding: 24px 16px; text-align: center; color: #94A3B8;
      font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 700;
      background: #141E33; border: 1px dashed #22324F; border-radius: 10px;
    `;
    empty.textContent = 'No holdable items in your Bag.';
    wrapper.appendChild(empty);
  } else {
    for (const entry of holdable) {
      const displayName = formatBagItemName(entry.id);
      const badge = POCKET_BADGE[entry.pocket];

      const row = document.createElement('div');
      row.className = 'party-item-picker-row';
      row.setAttribute('data-give-item-id', entry.id);
      row.setAttribute('data-give-pocket', entry.pocket);
      row.style.cssText = `
        background: #141E33; border: 1.5px solid #22324F; border-radius: 8px;
        padding: 10px 12px; display: flex; justify-content: space-between;
        align-items: center; gap: 10px; box-shadow: 0 3px 0 0 #070B14;
      `;

      const info = document.createElement('div');
      info.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1;';

      const nameEl = document.createElement('span');
      nameEl.style.cssText = "font-family: 'Space Mono', monospace; font-size: 13px; font-weight: 800; color: #F6F8F3;";
      nameEl.textContent = displayName;

      const pocketEl = document.createElement('span');
      pocketEl.style.cssText = `font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 800; background: ${badge.bg}; color: #FFFFFF; padding: 2px 6px; border-radius: 4px;`;
      pocketEl.textContent = badge.label;

      const countEl = document.createElement('span');
      countEl.style.cssText = "font-family: 'Space Mono', monospace; font-size: 12px; font-weight: 800; color: #FFD028;";
      countEl.textContent = `x${entry.count}`;

      info.appendChild(nameEl);
      info.appendChild(pocketEl);
      info.appendChild(countEl);

      const giveBtn = document.createElement('button');
      giveBtn.type = 'button';
      giveBtn.className = 'party-give-confirm-btn party-tactile-btn';
      giveBtn.setAttribute('data-item-id', entry.id);
      giveBtn.setAttribute('data-pocket', entry.pocket);
      giveBtn.style.cssText = `
        min-height: 44px; min-width: 72px; background: #2A75D3; color: #FFFFFF;
        border: 1.5px solid #38BDF8; border-radius: 6px; padding: 8px 14px;
        font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 900;
        cursor: pointer; pointer-events: auto; white-space: nowrap; box-shadow: 0 3px 0 0 #070B14;
      `;
      giveBtn.textContent = 'GIVE';
      giveBtn.addEventListener('click', () => {
        const res = giveHeldItem(pkmn, entry.id, entry.pocket, inventory, formatBagItemName, false);
        if (res.status === 'confirm_swap') {
          BattleAudio.playMenuSound('CURSOR');
          renderSwapConfirm(entry.id, entry.pocket, res.message);
        } else if (res.status === 'given') {
          BattleAudio.playMenuSound('CONFIRM');
          onResult(res.message, true);
        } else {
          BattleAudio.playMenuSound('CANCEL');
          onResult(res.message, false);
        }
      });

      row.appendChild(info);
      row.appendChild(giveBtn);
      wrapper.appendChild(row);
    }
  }

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.id = 'party-item-picker-back-btn';
  backBtn.className = 'party-tactile-btn';
  backBtn.style.cssText = `
    min-height: 44px; background: #1E293B; color: #F6F8F3; border: 1.5px solid #475569;
    border-radius: 8px; padding: 10px; font-family: 'Space Mono', monospace;
    font-size: 12px; font-weight: 800; cursor: pointer; pointer-events: auto;
    box-shadow: 0 3px 0 0 #070B14; margin-top: 4px;
  `;
  backBtn.textContent = '← CANCEL';
  backBtn.addEventListener('click', () => {
    BattleAudio.playMenuSound('CANCEL');
    onCancel();
  });
  wrapper.appendChild(backBtn);

  contentEl.appendChild(wrapper);
}

export function createPartyHeldItemButtons(opts: {
  pkmn: PokemonInstance;
  inventory: BagInventory;
  onOpenGive: () => void;
  onTakeResult: (message: string, changed: boolean) => void;
}): [HTMLButtonElement, HTMLButtonElement] {
  const { pkmn, inventory, onOpenGive, onTakeResult } = opts;

  const giveBtn = document.createElement('button');
  giveBtn.type = 'button';
  giveBtn.className = 'party-action-give-btn party-tactile-btn';
  giveBtn.style.cssText =
    "flex: 1; min-height: 44px; background: #2A75D3; color: #FFFFFF; border: 1.5px solid #38BDF8; border-radius: 6px; padding: 6px 8px; font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 900; cursor: pointer; pointer-events: auto; box-shadow: 0 2px 0 0 #070B14;";
  giveBtn.innerText = 'GIVE';
  giveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    BattleAudio.playMenuSound('CONFIRM');
    onOpenGive();
  });

  const takeBtn = document.createElement('button');
  takeBtn.type = 'button';
  takeBtn.className = 'party-action-take-btn party-tactile-btn';
  takeBtn.style.cssText =
    "flex: 1; min-height: 44px; background: #0F766E; color: #FFFFFF; border: 1.5px solid #2DD4BF; border-radius: 6px; padding: 6px 8px; font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 900; cursor: pointer; pointer-events: auto; box-shadow: 0 2px 0 0 #070B14;";
  takeBtn.innerText = 'TAKE';
  takeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const res = takeHeldItem(pkmn, inventory, formatBagItemName);
    if (res.status === 'taken') {
      BattleAudio.playMenuSound('CONFIRM');
      onTakeResult(res.message, true);
    } else {
      BattleAudio.playMenuSound('CANCEL');
      onTakeResult(res.message, false);
    }
  });

  return [giveBtn, takeBtn];
}
