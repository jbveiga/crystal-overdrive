/**
 * @fileoverview Title screen stylesheet injection (keyframes, focus ring, reduced-motion, touch targets).
 * @module ui/title/TitleScreenStyles
 * @role Style injector
 * @exports injectTitleScreenStyles
 * @layer ui
 */

/**
 * Injects keyframes and styles for the Crystal Overdrive Title Screen.
 */
export function injectTitleScreenStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('crystal-title-screen-styles')) return;

  const style = document.createElement('style');
  style.id = 'crystal-title-screen-styles';
  style.textContent = `
    @keyframes crystalFloatUp {
      0% { transform: translateY(105vh) rotate(0deg) scale(0.75); opacity: 0; }
      15% { opacity: 0.75; }
      85% { opacity: 0.65; }
      100% { transform: translateY(-15vh) rotate(220deg) scale(1.15); opacity: 0; }
    }
    @keyframes crystalLogoShimmer {
      0%, 100% {
        filter: drop-shadow(0 0 18px rgba(56, 189, 248, 0.65)) drop-shadow(0 0 36px rgba(168, 85, 247, 0.35));
      }
      50% {
        filter: drop-shadow(0 0 26px rgba(125, 211, 252, 0.95)) drop-shadow(0 0 48px rgba(232, 121, 249, 0.65));
      }
    }
    @keyframes crystalBlinkPrompt {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.6; transform: scale(1); }
    }
    .crystal-particle {
      position: absolute; pointer-events: none;
      background: linear-gradient(135deg, rgba(125, 211, 252, 0.85), rgba(192, 132, 252, 0.45));
      border: 1px solid rgba(224, 242, 254, 0.75);
      clip-path: polygon(50% 0%, 92% 50%, 50% 100%, 8% 50%);
      box-shadow: 0 0 12px rgba(56, 189, 248, 0.55);
      animation: crystalFloatUp linear infinite;
    }
    #title-logo-header {
      animation: crystalLogoShimmer 3.4s infinite ease-in-out;
    }
    #title-unlock-gate {
      animation: crystalBlinkPrompt 2.2s infinite ease-in-out;
    }
    #title-unlock-gate:focus-visible {
      outline: 2px solid #FFD028;
      outline-offset: 2px;
    }
    #title-main-menu button {
      font-family: inherit;
      width: 100%;
      text-align: left;
      box-sizing: border-box;
    }
    #title-main-menu button:focus-visible {
      outline: 2px solid #7dd3fc;
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      #title-screen-root .crystal-particle,
      #title-logo-header,
      #title-unlock-gate {
        animation: none;
      }
      #title-screen-root .crystal-particle {
        display: none;
      }
      #title-main-menu button {
        transition: none;
      }
    }
    @media (pointer: coarse) {
      #title-footer-bar {
        display: none !important;
      }
      #title-main-menu button,
      #title-options-modal button,
      #title-options-modal input[type="range"],
      #title-overwrite-modal button,
      #title-save-modal button,
      #title-save-modal input[type="file"] {
        min-height: 44px !important;
        min-width: 44px !important;
        box-sizing: border-box !important;
      }
      #title-options-modal input[type="range"] {
        height: 44px !important;
      }
    }
  `;
  document.head.appendChild(style);
}
