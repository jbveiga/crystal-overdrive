/**
 * @fileoverview Field move buttons (FLASH, SWEET SCENT) of a party card.
 * @module ui/partyFlashButton
 * @exports createPartyFlashButton, appendPartyFieldMoveButtons
 * @layer ui
 */

import { BattleAudio } from '../audio/BattleAudio';
import type { PokemonInstance } from '../types/game';

/** `use` returns why FLASH cannot be used (shown in `banner`), or nothing once it has started. */
export function createPartyFlashButton(
  cssText: string,
  use: () => string | null | undefined,
  banner: HTMLElement,
  close: () => void,
  look = { className: 'party-action-flash-btn', label: '💡 FLASH' }
): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = `${look.className} party-tactile-btn`;
  button.style.cssText = cssText;
  button.innerText = look.label;
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    const refusal = use();
    if (refusal) {
      BattleAudio.playMenuSound('CANCEL');
      banner.innerText = refusal;
      return;
    }
    BattleAudio.playMenuSound('CONFIRM');
    close();
  });
  return button;
}

/** Appends FLASH, SWEET SCENT, STRENGTH, and/or HEADBUTT buttons for a non-egg party member that knows them. */
export function appendPartyFieldMoveButtons(
  actionRow: HTMLElement,
  pkmn: PokemonInstance,
  cssText: string,
  banner: HTMLElement,
  close: () => void,
  onUseFlash?: (user: PokemonInstance) => string | null,
  onUseSweetScent?: (user: PokemonInstance) => string | null,
  onUseStrength?: (user: PokemonInstance) => string | null,
  onUseHeadbutt?: (user: PokemonInstance) => string | null
): void {
  if (pkmn.isEgg) return;
  if (pkmn.moves.some((m) => m.moveId === 'flash')) {
    actionRow.appendChild(createPartyFlashButton(cssText, () => onUseFlash?.(pkmn), banner, close));
  }
  if (pkmn.moves.some((m) => m.moveId === 'sweetscent')) {
    actionRow.appendChild(
      createPartyFlashButton(cssText, () => onUseSweetScent?.(pkmn), banner, close, {
        className: 'party-action-sweetscent-btn',
        label: '🌸 SWEET SCENT',
      })
    );
  }
  if (pkmn.moves.some((m) => m.moveId === 'strength')) {
    actionRow.appendChild(
      createPartyFlashButton(cssText, () => onUseStrength?.(pkmn), banner, close, {
        className: 'party-action-strength-btn',
        label: '🪨 STRENGTH',
      })
    );
  }
  if (pkmn.moves.some((m) => m.moveId.toLowerCase() === 'headbutt')) {
    actionRow.appendChild(
      createPartyFlashButton(cssText, () => onUseHeadbutt?.(pkmn), banner, close, {
        className: 'party-action-headbutt-btn',
        label: '🌳 HEADBUTT',
      })
    );
  }
}
