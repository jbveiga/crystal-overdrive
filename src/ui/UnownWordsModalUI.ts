/**
 * @fileoverview Modal overlay for Ruins of Alph wall words (DisplayUnownWords).
 * Displays the carved stone box with individual Unown glyph tiles matching
 * engine/events/unown_walls.asm and closes on Enter, Space, Escape, or click.
 * @module ui/UnownWordsModalUI
 * @layer ui
 */

import { BattleAudio } from '../audio/BattleAudio';
import { splitUnownWordGlyphs } from '../core/unownWords';
import { DialogFocusScope } from './dialogFocus';

export class UnownWordsModalUI {
  private containerId: string;
  private modalEl: HTMLDivElement | null = null;
  private active = false;
  private onCloseCb: (() => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private focusScope = new DialogFocusScope();

  constructor(containerId: string = 'modal-container') {
    this.containerId = containerId;
  }

  public isOpen(): boolean {
    return this.active;
  }

  public open(word: string, onClose?: () => void): void {
    this.close();
    this.focusScope.begin();
    this.active = true;
    this.onCloseCb = onClose ?? null;

    const container = document.getElementById(this.containerId) || document.body;
    const overlay = document.createElement('div');
    overlay.id = 'unown-words-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `Ancient Unown wall word: ${word}`);
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(15,12,8,0.68);pointer-events:auto;padding:16px;';

    const glyphs = splitUnownWordGlyphs(word);
    const glyphCells = glyphs
      .map(
        (ch) =>
          `<div class="unown-glyph-cell" aria-hidden="true" style="` +
          `width:44px;height:44px;display:flex;align-items:center;justify-content:center;` +
          `background:#e8dcc0;border:2px solid #5c3d22;border-radius:4px;` +
          `color:#3d2410;font-family:'Space Mono',monospace;font-weight:700;font-size:24px;` +
          `box-shadow:inset 0 2px 0 rgba(255,255,255,0.4),2px 2px 0 #3d2410;">${ch}</div>`
      )
      .join('');

    overlay.innerHTML = `
      <div class="unown-words-frame" style="
        background:#f5ecd6;
        border:4px solid #3d2410;
        border-radius:8px;
        padding:20px 24px;
        box-shadow:6px 6px 0 rgba(0,0,0,0.65);
        text-align:center;
        max-width:92vw;
        pointer-events:auto;
      ">
        <div class="unown-words-row" style="display:flex;gap:8px;justify-content:center;flex-wrap:nowrap;">
          ${glyphCells}
        </div>
        <div class="unown-words-caption" style="
          margin-top:12px;
          font-family:'Space Mono',monospace;
          font-size:12px;
          letter-spacing:0.12em;
          color:#5c3d22;
        ">${word}</div>
        <button id="unown-words-close-btn" type="button" style="
          margin-top:14px;
          padding:8px 18px;
          min-height:44px;
          background:#5c3d22;
          color:#f5ecd6;
          border:2px solid #3d2410;
          border-radius:4px;
          font-family:'Space Mono',monospace;
          font-size:12px;
          font-weight:700;
          cursor:pointer;
          pointer-events:auto;
        ">CLOSE</button>
      </div>
    `;

    container.appendChild(overlay);
    this.modalEl = overlay;
    this.focusScope.attach(overlay);

    const closeBtn = overlay.querySelector<HTMLButtonElement>('#unown-words-close-btn');
    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dismiss();
    });
    overlay.addEventListener('click', () => this.dismiss());

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape' || e.code === 'KeyZ' || e.code === 'KeyX') {
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  private dismiss(): void {
    if (!this.active) return;
    BattleAudio.playMenuSound('CONFIRM');
    const cb = this.onCloseCb;
    this.close();
    cb?.();
  }

  public close(): void {
    this.active = false;
    this.onCloseCb = null;
    this.focusScope.close();
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }
}
