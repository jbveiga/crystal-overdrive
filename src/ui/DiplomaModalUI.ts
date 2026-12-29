/**
 * @fileoverview Modal overlay for the Pokédex completion Diploma (Diploma / PrintDiplomaPage2).
 * Matches scripts/pokecrystal_raw/engine__events__diploma.asm:
 *   Page 1: PLAYER <name>, "This certifies that you have completed the new POKéDEX. Congratulations!"
 *   Page 2: GAME FREAK, PLAY TIME H:MM
 * @module ui/DiplomaModalUI
 * @layer ui
 */

import { BattleAudio } from '../audio/BattleAudio';
import { DIPLOMA_TEXT, formatDiplomaPlayTime } from '../core/diploma';
import { DialogFocusScope } from './dialogFocus';

export interface DiplomaModalOptions {
  playerName: string;
  playTimeSeconds?: number;
  showPage2?: boolean;
  onClose?: () => void;
}

export class DiplomaModalUI {
  private containerId: string;
  private modalEl: HTMLDivElement | null = null;
  private active = false;
  private page: 1 | 2 = 1;
  private options: DiplomaModalOptions | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private focusScope = new DialogFocusScope();

  constructor(containerId: string = 'modal-container') {
    this.containerId = containerId;
  }

  public isOpen(): boolean {
    return this.active;
  }

  public getPage(): 1 | 2 {
    return this.page;
  }

  public open(options: DiplomaModalOptions): void {
    this.close();
    this.active = true;
    this.options = options;
    this.page = 1;
    this.focusScope.begin();
    this.render();

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active) return;
      if (e.key === 'Enter' || e.key === ' ' || e.code === 'KeyZ') {
        e.preventDefault();
        e.stopPropagation();
        this.advance();
      } else if (e.key === 'Escape' || e.code === 'KeyX') {
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  private render(): void {
    if (!this.options) return;
    const container = document.getElementById(this.containerId) || document.body;
    if (this.modalEl) this.modalEl.remove();

    const safeName = this.options.playerName
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const playTime = formatDiplomaPlayTime(this.options.playTimeSeconds);

    const overlay = document.createElement('div');
    overlay.id = 'diploma-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Pokédex Completion Diploma');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(15,15,25,0.78);pointer-events:auto;padding:16px;';

    const bodyHtml =
      this.page === 1
        ? `
          <div style="font-size:13px;letter-spacing:0.14em;color:#6b4f1d;font-weight:700;margin-bottom:10px;">
            ★ DIPLOMA ★
          </div>
          <div id="diploma-player-line" style="font-size:16px;font-weight:700;color:#1e293b;margin-bottom:14px;">
            PLAYER ${safeName}
          </div>
          <div id="diploma-certification" style="font-size:14px;line-height:1.65;color:#1e293b;margin-bottom:18px;">
            ${DIPLOMA_TEXT.certification}
          </div>
        `
        : `
          <div id="diploma-game-freak" style="font-size:18px;letter-spacing:0.18em;font-weight:700;color:#1e293b;margin-bottom:20px;">
            ${DIPLOMA_TEXT.gameFreak}
          </div>
          <div id="diploma-play-time" style="font-size:15px;font-weight:700;color:#334155;margin-bottom:18px;">
            ${DIPLOMA_TEXT.playTimeLabel} ${playTime}
          </div>
        `;

    const btnLabel = this.page === 1 && this.options.showPage2 ? 'NEXT' : 'CLOSE';
    overlay.innerHTML = `
      <div class="diploma-card" style="
        background:#fffdf2;
        border:6px double #856817;
        border-radius:6px;
        padding:24px 28px;
        max-width:420px;
        width:92vw;
        box-shadow:6px 6px 0 rgba(0,0,0,0.65);
        text-align:center;
        font-family:'Space Mono',monospace;
        pointer-events:auto;
      ">
        ${bodyHtml}
        <button id="diploma-action-btn" type="button" style="
          padding:8px 20px;
          min-height:44px;
          background:#856817;
          color:#fffdf2;
          border:2px solid #6b4f1d;
          border-radius:4px;
          font-family:'Space Mono',monospace;
          font-size:12px;
          font-weight:700;
          cursor:pointer;
          pointer-events:auto;
        ">${btnLabel}</button>
      </div>
    `;

    container.appendChild(overlay);
    this.modalEl = overlay;
    this.focusScope.attach(overlay);

    const btn = overlay.querySelector<HTMLButtonElement>('#diploma-action-btn');
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.advance();
    });
    overlay.addEventListener('click', () => this.advance());
  }

  private advance(): void {
    if (!this.active) return;
    if (this.page === 1 && this.options?.showPage2) {
      BattleAudio.playMenuSound('CONFIRM');
      this.page = 2;
      this.render();
      return;
    }
    this.dismiss();
  }

  private dismiss(): void {
    if (!this.active) return;
    BattleAudio.playMenuSound('CONFIRM');
    const cb = this.options?.onClose;
    this.close();
    cb?.();
  }

  public close(): void {
    this.active = false;
    this.options = null;
    this.page = 1;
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
