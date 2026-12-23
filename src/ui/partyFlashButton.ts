/**
 * @fileoverview The FLASH field move button of a party card.
 * @module ui/partyFlashButton
 * @exports createPartyFlashButton
 * @layer ui
 */

import { BattleAudio } from '../audio/BattleAudio';

/** `use` returns why FLASH cannot be used (shown in `banner`), or nothing once it has started. */
export function createPartyFlashButton(
  cssText: string,
  use: () => string | null | undefined,
  banner: HTMLElement,
  close: () => void
): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'party-action-flash-btn party-tactile-btn';
  button.style.cssText = cssText;
  button.innerText = '💡 FLASH';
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
