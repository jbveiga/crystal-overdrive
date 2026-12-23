/**
 * @fileoverview Static DOM scaffolding for the TitleScreenUI overlay.
 * @module ui/title/TitleScreenDomSetup
 * @role TitleScreen DOM Setup Helper
 * @exports TitleScreenDomElements, createTitleScreenDom
 * @sections types, createDialogBackdrop, createTitleScreenDom
 * @layer ui
 */

import { getBuildId } from '../buildId';

export interface TitleScreenDomElements {
  rootElement: HTMLDivElement;
  gateElement: HTMLDivElement;
  menuElement: HTMLDivElement;
  overwriteModalElement: HTMLDivElement;
  optionsModalElement: HTMLDivElement;
  saveModalElement: HTMLDivElement;
}

const MODAL_BACKDROP_CSS = `
  display: none;
  position: absolute;
  inset: 0;
  background: rgba(9, 13, 22, 0.85);
  backdrop-filter: blur(8px);
  align-items: center;
  justify-content: center;
  z-index: 20;
  padding: 20px;
`;

function createDialogBackdrop(id: string, labelledById: string): HTMLDivElement {
  const modal = document.createElement('div');
  modal.id = id;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', labelledById);
  modal.style.cssText = MODAL_BACKDROP_CSS;
  return modal;
}

/**
 * Builds the root title screen DOM tree, particle layer, logo, audio gate,
 * main menu container, and accessible dialog backdrops.
 */
export function createTitleScreenDom(
  container: HTMLElement,
  onUnlockGate: () => void,
  isGateUnlocked: () => boolean
): TitleScreenDomElements {
  const rootElement = document.createElement('div');
  rootElement.id = 'title-screen-root';
  rootElement.style.cssText = `
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background: linear-gradient(135deg, #090d16 0%, #0f172a 50%, #1e1b4b 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: max(20px, env(safe-area-inset-top, 20px)) max(20px, env(safe-area-inset-right, 20px)) max(24px, env(safe-area-inset-bottom, 24px)) max(20px, env(safe-area-inset-left, 20px));
    box-sizing: border-box;
    pointer-events: auto;
    overflow: hidden;
    z-index: 100;
    user-select: none;
    font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  `;

  // Upward drifting crystal particles layer
  const particleLayer = document.createElement('div');
  particleLayer.style.cssText = `
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: hidden;
  `;

  const particleSpecs = [
    { left: '8%', size: 16, dur: 9.5, delay: -1.2 },
    { left: '18%', size: 11, dur: 12.0, delay: -4.5 },
    { left: '29%', size: 20, dur: 10.8, delay: -7.1 },
    { left: '42%', size: 13, dur: 8.6, delay: -2.8 },
    { left: '55%', size: 22, dur: 11.4, delay: -6.0 },
    { left: '67%', size: 14, dur: 9.2, delay: -3.4 },
    { left: '78%', size: 18, dur: 12.6, delay: -8.3 },
    { left: '89%', size: 12, dur: 10.1, delay: -5.0 },
    { left: '94%', size: 15, dur: 11.0, delay: -0.7 },
  ];
  for (const p of particleSpecs) {
    const shard = document.createElement('div');
    shard.className = 'crystal-particle';
    shard.style.width = `${p.size}px`;
    shard.style.height = `${Math.round(p.size * 1.45)}px`;
    shard.style.left = p.left;
    shard.style.animationDuration = `${p.dur}s`;
    shard.style.animationDelay = `${p.delay}s`;
    particleLayer.appendChild(shard);
  }
  rootElement.appendChild(particleLayer);

  // Top Version Badge
  const topBar = document.createElement('div');
  topBar.style.cssText = `
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    z-index: 2;
    font-size: 12px;
    font-weight: 700;
    color: #94a3b8;
    letter-spacing: 1px;
  `;
  topBar.innerHTML = `
    <span>💎 JOHTO GEN II REIMAGINED</span>
    <span>60FPS PIXI v8 ENGINE</span>
  `;
  rootElement.appendChild(topBar);

  // Center Content Wrapper (Logo + Gate or Main Menu)
  const centerWrapper = document.createElement('div');
  centerWrapper.style.cssText = `
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 22px;
    width: min(560px, 94vw);
    z-index: 2;
    margin: auto 0;
  `;

  // Iridescent Logo Typography
  const headerBlock = document.createElement('div');
  headerBlock.style.cssText = `
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    animation: crystalLogoShimmer 3.4s infinite ease-in-out;
  `;
  headerBlock.innerHTML = `
    <h1 style="
      margin: 0;
      font-size: clamp(32px, 6.5vw, 54px);
      font-weight: 900;
      letter-spacing: 2px;
      line-height: 1.05;
      background: linear-gradient(180deg, #ffffff 0%, #bae6fd 38%, #38bdf8 70%, #c084fc 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      text-transform: uppercase;
    ">CRYSTAL OVERDRIVE</h1>
    <div style="
      font-size: clamp(11px, 2.2vw, 13px);
      font-weight: 800;
      letter-spacing: 2.5px;
      color: #cbd5e1;
      text-transform: uppercase;
    ">A HIGH-PERFORMANCE 2D REIMAGINATION</div>
  `;
  centerWrapper.appendChild(headerBlock);

  // Audio Unlock Gate ("PRESS ANY KEY OR CLICK TO START")
  const gateElement = document.createElement('div');
  gateElement.id = 'title-unlock-gate';
  gateElement.style.cssText = `
    margin-top: 24px;
    max-width: 92vw;
    width: fit-content;
    box-sizing: border-box;
    padding: 12px clamp(14px, 4vw, 28px);
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.78);
    border: 2px solid rgba(56, 189, 248, 0.65);
    box-shadow: 0 0 24px rgba(56, 189, 248, 0.35);
    color: #f8fafc;
    font-size: clamp(11px, 3.2vw, 15px);
    font-weight: 800;
    letter-spacing: clamp(0.6px, 0.35vw, 1.8px);
    line-height: 1.35;
    white-space: normal;
    cursor: pointer;
    text-align: center;
    font-family: 'Space Mono', monospace;
    animation: crystalBlinkPrompt 1.4s infinite ease-in-out;
  `;
  gateElement.textContent = '⚡ PRESS ANY KEY OR CLICK TO START ⚡';
  gateElement.addEventListener('click', (e) => {
    e.stopPropagation();
    onUnlockGate();
  });
  centerWrapper.appendChild(gateElement);

  // Main Menu Container (revealed after gate unlock)
  const menuElement = document.createElement('div');
  menuElement.id = 'title-main-menu';
  menuElement.style.cssText = `
    display: none;
    flex-direction: column;
    gap: 12px;
    width: 100%;
  `;
  centerWrapper.appendChild(menuElement);

  rootElement.appendChild(centerWrapper);

  // Accessible Dialog Backdrops
  const overwriteModalElement = createDialogBackdrop('title-overwrite-modal', 'title-overwrite-title');
  rootElement.appendChild(overwriteModalElement);

  const optionsModalElement = createDialogBackdrop('title-options-modal', 'title-options-title');
  rootElement.appendChild(optionsModalElement);

  const saveModalElement = createDialogBackdrop('title-save-modal', 'title-save-title');
  rootElement.appendChild(saveModalElement);

  // Footer Controls Legend
  const footerBar = document.createElement('div');
  footerBar.style.cssText = `
    font-size: 12px;
    font-weight: 600;
    color: #94a3b8;
    text-align: center;
    z-index: 2;
  `;
  footerBar.textContent = 'Navigate: W/S or Up/Down • Confirm: Enter / Space / Z / Tap • Back: Esc / X';
  rootElement.appendChild(footerBar);

  // Build tag, so a screenshot identifies the running version
  const buildTag = document.createElement('div');
  buildTag.id = 'title-build-tag';
  buildTag.style.cssText = "font: 10px 'Space Mono', monospace; color: #64748b; text-align: center; z-index: 2;";
  buildTag.textContent = `Build ${getBuildId()}`;
  rootElement.appendChild(buildTag);

  // Clicking anywhere on the root while locked unlocks the gate
  rootElement.addEventListener('click', () => {
    if (!isGateUnlocked()) {
      onUnlockGate();
    }
  });

  container.appendChild(rootElement);

  return {
    rootElement,
    gateElement,
    menuElement,
    overwriteModalElement,
    optionsModalElement,
    saveModalElement,
  };
}
