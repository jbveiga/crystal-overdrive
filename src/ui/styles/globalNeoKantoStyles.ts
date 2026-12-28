/**
 * @fileoverview Global Neo-Kanto UI styles and layout rules.
 * @module ui/styles/globalNeoKantoStyles
 * @layer ui
 * @sections L1-9: Header & Imports | L10-206: Global, touch-target and responsive CSS strings
 */

import { BELOW_BUG_REPORT_BUTTON_TOP_CSS } from '../BugReportModal';

export const GLOBAL_NEO_KANTO_CSS = `
  button:focus-visible,
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible,
  a:focus-visible,
  [tabindex]:focus-visible {
    outline: 2px solid #FFD028;
    outline-offset: 2px;
  }
  .neo-kanto-tactile-btn {
    transition: transform 0.08s ease, filter 0.08s ease, box-shadow 0.08s ease;
  }
  .neo-kanto-tactile-btn:hover {
    filter: brightness(1.15) !important;
  }
  .neo-kanto-tactile-btn:active {
    transform: translateY(2px) !important;
    box-shadow: 0 1px 0 0 #070B14 !important;
  }
  .neo-kanto-pulse-dot {
    animation: neoKantoPulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
  }
  @keyframes neoKantoPulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.85); }
  }
  .neo-kanto-scrollbar::-webkit-scrollbar,
  .party-scrollbar::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  .neo-kanto-scrollbar::-webkit-scrollbar-track,
  .party-scrollbar::-webkit-scrollbar-track {
    background: #080E1D;
    border-radius: 4px;
  }
  .neo-kanto-scrollbar::-webkit-scrollbar-thumb,
  .party-scrollbar::-webkit-scrollbar-thumb {
    background: #22324F;
    border-radius: 4px;
  }
  .neo-kanto-scrollbar::-webkit-scrollbar-thumb:hover,
  .party-scrollbar::-webkit-scrollbar-thumb:hover {
    background: #2A75D3;
  }
  .party-tactile-btn {
    transition: transform 0.08s ease, box-shadow 0.08s ease, filter 0.12s ease;
  }
  .party-tactile-btn:hover {
    filter: brightness(1.12);
  }
  .party-tactile-btn:active {
    transform: translateY(2px) !important;
    box-shadow: 0 1px 0 0 #070B14 !important;
  }
  .nk-save-slot-card {
    transition: border-color 0.15s ease, background 0.15s ease, transform 0.1s ease;
  }
  .trainer-badges-rack {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
  }
  @media (max-width: 768px) {
    #party-management-modal, #settings-modal-panel, #pokedex-modal, #trainer-card-modal {
      width: 95vw !important;
      max-height: 92dvh !important;
      padding: 12px !important;
    }
    #pokedex-modal {
      height: 92dvh !important;
    }
    #party-slot-grid {
      grid-template-columns: 1fr !important;
    }
    #start-menu-panel {
      top: ${BELOW_BUG_REPORT_BUTTON_TOP_CSS} !important;
      right: max(10px, env(safe-area-inset-right, 10px)) !important;
      width: min(220px, calc(100vw - 20px)) !important;
      padding: 10px !important;
      gap: 4px !important;
    }
    #start-menu-items {
      gap: 4px !important;
    }
    #start-menu-items > button {
      padding: 7px 10px !important;
      font-size: 12px !important;
    }
    #save-confirm-modal {
      width: 94vw !important;
      padding: 14px !important;
    }
    #settings-modal {
      width: 95vw !important;
      max-height: 92dvh !important;
      padding: 12px !important;
    }
    #settings-category-tabs {
      overflow-x: auto !important;
      -webkit-overflow-scrolling: touch !important;
    }
    #pokedex-modal-workstation {
      flex-direction: column !important;
      overflow-y: auto !important;
    }
    #dex-roster-column {
      max-width: 100% !important;
      flex: none !important;
      max-height: 200px !important;
    }
    #dex-stage-column {
      max-width: 100% !important;
      flex: none !important;
      min-height: auto !important;
      overflow-y: visible !important;
    }
    #dex-telemetry-column {
      max-width: 100% !important;
      flex: none !important;
      overflow-y: visible !important;
    }
    #trainer-card-bento {
      grid-template-columns: 1fr !important;
      gap: 12px !important;
    }
    #bug-contest-leaderboard-modal {
      width: 95vw !important;
      max-height: 92dvh !important;
      padding: 12px !important;
    }
    [data-contest-rank] {
      grid-template-columns: 50px 1fr 1fr !important;
      gap: 6px !important;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      transition-delay: 0ms !important;
      transition-property: none !important;
    }
  }
`;

/** Screens whose controls must be 44px touch targets on phones (AGENTS.md 10.3). */
export const TOUCH_TARGET_MODAL_IDS = [
  'pokedex-modal', 'settings-modal', 'trainer-card-modal', 'bag-modal',
  'mission-log-modal', 'party-management-modal', 'save-confirm-modal',
] as const;

const touchSel = (tail: string) => TOUCH_TARGET_MODAL_IDS.map((id) => `#${id} ${tail}`).join(',\n    ');

export const TOUCH_TARGET_CSS = `
  @media (pointer: coarse), (max-width: 768px) {
    ${touchSel('button')},
    ${touchSel('select')},
    ${touchSel('[role="tab"]')},
    ${touchSel('[role="switch"]')},
    ${touchSel('input[type="checkbox"]')} {
      min-height: 44px !important;
      min-width: 44px !important;
      box-sizing: border-box !important;
      max-width: 100% !important;
    }
    #pokedex-modal, #settings-modal, #bag-modal, #mission-log-modal, #trainer-card-modal { max-width: 100vw !important; overflow-x: hidden !important; }
    #move-replacement-card button,
    #move-learn-modal button {
      min-height: 44px !important;
      min-width: 44px !important;
      box-sizing: border-box !important;
      max-width: 100% !important;
    }
    #move-replacement-card, #move-learn-modal {
      max-width: calc(100vw - 16px) !important;
      box-sizing: border-box !important;
      overflow-x: hidden !important;
    }
    #pokedex-modal-workstation, #dex-roster-column, #dex-stage-column, #dex-telemetry-column { min-width: 0 !important; max-width: 100% !important; }
    #pokedex-modal [id^="dex-filter-"] { flex: 0 0 auto !important; white-space: nowrap !important; }
    #pokedex-modal div:has(> [id^="dex-filter-"]) { flex-wrap: wrap !important; overflow-x: visible !important; }
  }
`;

export function ensureGlobalNeoKantoStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('global-neo-kanto-styles')) return;
  const styleEl = document.createElement('style');
  styleEl.id = 'global-neo-kanto-styles';
  styleEl.textContent = GLOBAL_NEO_KANTO_CSS + TOUCH_TARGET_CSS;
  document.head?.appendChild(styleEl);
}
