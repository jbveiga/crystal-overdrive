/**
 * BugContestHUDWidget.ts
 * Persistent overworld telemetry HUD widget for the active Bug-Catching Contest.
 * Neo-Kanto Protocol styling (Space Mono typography, hard block shadows).
 * Positioned below the top-right MENU / SPEED / LOG / BUG control stack via BELOW_BUG_REPORT_BUTTON_TOP_CSS.
 */
import type { PokemonInstance } from '../types/game';
import { BELOW_BUG_REPORT_BUTTON_TOP_CSS } from './BugReportModal';

export const BUG_CONTEST_HUD_STYLE_ID = 'bug-contest-hud-styles';

function ensureBugContestHudStyles(): void {
  if (typeof document === 'undefined' || !document.head || typeof document.head.appendChild !== 'function') return;
  if (document.getElementById(BUG_CONTEST_HUD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = BUG_CONTEST_HUD_STYLE_ID;
  style.textContent = `
    #bug-contest-hud-widget {
      position: fixed;
      top: ${BELOW_BUG_REPORT_BUTTON_TOP_CSS};
      right: max(12px, env(safe-area-inset-right, 12px));
      max-width: calc(100vw - 24px);
      box-sizing: border-box;
      background: rgba(13, 19, 34, 0.94);
      backdrop-filter: blur(8px);
      border: 1px solid #2A3A5E;
      border-top: 3px solid #48C774;
      box-shadow: 0 4px 0 0 #070B14;
      border-radius: 4px;
      padding: 8px 14px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 8px 14px;
      z-index: 100;
      font-family: 'Space Mono', 'Courier New', monospace;
      font-size: 11px;
      color: #F6F8F3;
      pointer-events: auto !important;
    }
    #bug-contest-hud-widget .bug-contest-hud-item {
      display: flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    #bug-contest-hud-widget .bug-contest-hud-divider {
      width: 1px;
      height: 16px;
      background: #2A3A5E;
    }
    @media (max-width: 500px) {
      #bug-contest-hud-widget {
        padding: 6px 10px;
        gap: 6px 10px;
        font-size: 11px;
      }
      #bug-contest-hud-widget .bug-contest-hud-divider {
        display: none;
      }
    }
  `;
  document.head.appendChild(style);
}

export class BugContestHUDWidget {
  private containerId: string;
  private rootElement: HTMLElement | null = null;

  constructor(containerId: string) {
    this.containerId = containerId;
  }

  public mount(balls: number, timeSec: number, specimen?: PokemonInstance): void {
    if (this.rootElement) return;
    const parent = document.getElementById(this.containerId);
    if (!parent) return;

    ensureBugContestHudStyles();

    this.rootElement = document.createElement('div');
    this.rootElement.id = 'bug-contest-hud-widget';
    this.rootElement.style.cssText = `
      position: fixed;
      top: ${BELOW_BUG_REPORT_BUTTON_TOP_CSS};
      right: max(12px, env(safe-area-inset-right, 12px));
      max-width: calc(100vw - 24px);
      box-sizing: border-box;
      background: rgba(13, 19, 34, 0.94);
      backdrop-filter: blur(8px);
      border: 1px solid #2A3A5E;
      border-top: 3px solid #48C774;
      box-shadow: 0 4px 0 0 #070B14;
      border-radius: 4px;
      padding: 8px 14px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 8px 14px;
      z-index: 100;
      font-family: 'Space Mono', 'Courier New', monospace;
      font-size: 11px;
      color: #F6F8F3;
      pointer-events: auto !important;
    `;

    parent.appendChild(this.rootElement);
    this.update(balls, timeSec, specimen);
  }

  public update(balls: number, timeSec: number, specimen?: PokemonInstance): void {
    if (!this.rootElement) return;

    const m = Math.floor(timeSec / 60);
    const s = timeSec % 60;
    const timeFormatted = `${m}:${s.toString().padStart(2, '0')}`;

    const specimenLabel = specimen
      ? `<span style="color: #48C774; font-weight: 700;">${(specimen.nickname || specimen.speciesId).toUpperCase()} LV.${specimen.level}</span>`
      : `<span style="color: #8A9DBF;">NONE</span>`;

    const ballColor = balls <= 3 ? '#EE4238' : '#FFD028';
    const timerColor = timeSec <= 120 ? '#EE4238' : '#F6F8F3';

    this.rootElement.innerHTML = `
      <div class="bug-contest-hud-item">
        <span style="font-weight: 700; color: ${ballColor};">⚾ BALLS:</span>
        <span style="font-weight: 700;">${balls}/20</span>
      </div>

      <div class="bug-contest-hud-divider"></div>

      <div class="bug-contest-hud-item">
        <span>⏱️</span>
        <span style="font-weight: 700; color: ${timerColor};">${timeFormatted}</span>
      </div>

      <div class="bug-contest-hud-divider"></div>

      <div class="bug-contest-hud-item">
        <span style="color: #8A9DBF;">POKéMON:</span>
        ${specimenLabel}
      </div>
    `;
  }

  public destroy(): void {
    if (this.rootElement && this.rootElement.parentNode) {
      this.rootElement.parentNode.removeChild(this.rootElement);
      this.rootElement = null;
    }
  }
}
