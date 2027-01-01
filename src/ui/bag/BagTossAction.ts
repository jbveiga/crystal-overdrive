/**
 * @fileoverview Bag TOSS button and quantity confirmation matching original Pokémon Crystal.
 * @module ui/bag/BagTossAction
 * @exports BagTossContext, isItemTossable, createBagTossButton, appendBagTossButton, handleBagTossItem
 * @layer ui
 * @sections L1-16: Header & Imports | L17-105: Types, Styles & Button Builders | L106-201: Toss Confirmation Flow
 *
 * Verified against scripts/pokecrystal_raw/:
 * - engine__items__pack.asm (ItemBallsKey_LoadSubmenu, TossMenu, TMHMPocketMenu):
 *   ITEMS/BALLS offer TOSS unless CANT_TOSS is set; KEY_ITEMS all have CANT_TOSS;
 *   TM_HM pocket never offers TOSS.
 * - engine__items__items.asm (_CheckTossableItem): checks bit CANT_TOSS_F.
 * - engine__items__buy_sell_toss.asm (SelectQuantityToToss): clamps quantity to 1..owned, steps by 1 or 10.
 */

import { BattleAudio } from '../../audio/BattleAudio';
import { isItemHoldable, type HeldItemPocket } from '../../core/heldItems';
import { formatBagItemName, type BagInventory } from './BagItemCatalogs';

export interface BagTossContext {
  inventory: BagInventory;
  feedbackBanner: HTMLElement;
  showFeedback: (msg: string, isError?: boolean) => void;
  onInventoryChanged?: () => void;
  reRender: () => void;
}

const TOSS_BUTTON_STYLE = `
  min-height: 44px;
  min-width: 64px;
  background: #7F1D1D;
  color: #FEE2E2;
  border: 1.5px solid #EF4444;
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

const STEP_BUTTON_STYLE = `
  min-height: 44px;
  min-width: 44px;
  background: #1E293B;
  color: #F6F8F3;
  border: 1.5px solid #475569;
  border-radius: 6px;
  padding: 8px 12px;
  font-family: 'Space Mono', monospace;
  font-weight: 800;
  font-size: 11px;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 2px 0 0 #070B14;
`;

function pocketRecord(inventory: BagInventory, pocket: HeldItemPocket): Record<string, number | undefined> {
  if (pocket === 'balls') return inventory.balls as Record<string, number | undefined>;
  if (pocket === 'berries') return (inventory.berries ??= {}) as Record<string, number | undefined>;
  return (inventory.items ??= {}) as Record<string, number | undefined>;
}

/**
 * Matches original Crystal's tossability rule:
 * - ITEM, BALL (and berry) pockets: tossable unless key item (`CANT_TOSS`).
 * - TM_HM pocket and key items: never tossable.
 */
export function isItemTossable(
  itemId: string,
  pocket: HeldItemPocket | 'keyItems' | 'tms',
  ownedKeyItems?: string[]
): boolean {
  if (pocket === 'keyItems' || pocket === 'tms') return false;
  return isItemHoldable(itemId, pocket, ownedKeyItems);
}

export function appendBagTossButton(
  card: HTMLElement,
  itemId: string,
  pocket: HeldItemPocket,
  ctx: BagTossContext
): void {
  const btn = createBagTossButton(itemId, pocket, ctx);
  if (btn) card.appendChild(btn);
}

export function createBagTossButton(
  itemId: string,
  pocket: HeldItemPocket,
  ctx: BagTossContext
): HTMLButtonElement | null {
  if (!isItemTossable(itemId, pocket, ctx.inventory.keyItems)) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toss-item-btn';
  btn.setAttribute('data-toss-item-id', itemId);
  btn.setAttribute('data-toss-pocket', pocket);
  btn.style.cssText = TOSS_BUTTON_STYLE;
  btn.textContent = 'TOSS';
  btn.addEventListener('click', () => {
    handleBagTossItem(itemId, pocket, ctx);
  });
  return btn;
}

function makeButton(label: string, className: string, style: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.style.cssText = style;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

export function handleBagTossItem(
  itemId: string,
  pocket: HeldItemPocket,
  ctx: BagTossContext
): void {
  const slots = pocketRecord(ctx.inventory, pocket);
  const owned = slots[itemId] ?? 0;
  if (owned <= 0) return;

  const name = formatBagItemName(itemId);
  let quantity = 1;

  BattleAudio.playMenuSound('CURSOR');
  const { feedbackBanner } = ctx;
  feedbackBanner.style.display = 'block';
  feedbackBanner.style.background = '#1F131D';
  feedbackBanner.style.borderColor = '#EF4444';
  feedbackBanner.style.color = '#FEE2E2';
  feedbackBanner.innerHTML = '';

  const msgEl = document.createElement('div');
  msgEl.className = 'bag-toss-confirm-text';
  msgEl.style.cssText = 'margin-bottom: 8px; font-weight: 800;';

  const qtyEl = document.createElement('span');
  qtyEl.className = 'toss-qty-value';
  qtyEl.style.cssText = "font-family: 'Space Mono', monospace; font-weight: 800; min-width: 32px; text-align: center; align-self: center;";

  const setQty = (next: number) => {
    quantity = Math.min(Math.max(next, 1), owned);
    qtyEl.textContent = String(quantity);
    msgEl.textContent = `Throw away ${quantity}x ${name}? (You have ${owned})`;
  };
  setQty(1);

  const stepper = document.createElement('div');
  stepper.style.cssText = 'display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 8px;';
  stepper.appendChild(makeButton('−10', 'toss-qty-minus10', STEP_BUTTON_STYLE, () => setQty(quantity - 10)));
  stepper.appendChild(makeButton('−', 'toss-qty-minus', STEP_BUTTON_STYLE, () => setQty(quantity - 1)));
  stepper.appendChild(qtyEl);
  stepper.appendChild(makeButton('+', 'toss-qty-plus', STEP_BUTTON_STYLE, () => setQty(quantity + 1)));
  stepper.appendChild(makeButton('+10', 'toss-qty-plus10', STEP_BUTTON_STYLE, () => setQty(quantity + 10)));

  const actions = document.createElement('div');
  actions.style.cssText = 'display: flex; gap: 8px; flex-wrap: wrap;';
  actions.appendChild(
    makeButton(
      'CONFIRM',
      'toss-confirm-btn',
      "min-height: 44px; min-width: 88px; background: #B91C1C; color: #FFFFFF; border: 1.5px solid #EF4444; border-radius: 6px; padding: 8px 14px; font-family: 'Space Mono', monospace; font-size: 11px; font-weight: 900; cursor: pointer; pointer-events: auto; box-shadow: 0 2px 0 0 #070B14;",
      () => {
        const current = slots[itemId] ?? 0;
        const removed = Math.min(current, quantity);
        if (removed <= 0) {
          feedbackBanner.style.display = 'none';
          return;
        }
        if (current === removed) delete slots[itemId];
        else slots[itemId] = current - removed;
        BattleAudio.playMenuSound('CONFIRM');
        ctx.reRender();
        ctx.showFeedback(`Threw away ${removed}x ${name}.`);
        ctx.onInventoryChanged?.();
      }
    )
  );
  actions.appendChild(
    makeButton(
      'CANCEL',
      'toss-cancel-btn',
      STEP_BUTTON_STYLE,
      () => {
        BattleAudio.playMenuSound('CANCEL');
        feedbackBanner.style.display = 'none';
      }
    )
  );

  feedbackBanner.appendChild(msgEl);
  feedbackBanner.appendChild(stepper);
  feedbackBanner.appendChild(actions);
}
