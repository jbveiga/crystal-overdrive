import { describe, it, expect, beforeEach } from 'vitest';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import { SaveManager } from '../../src/core/SaveManager';
import type { SavePreview, SpeedMultiplier } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const MOCK_PREVIEW: SavePreview = {
  playerName: 'KRIS',
  gender: 'GIRL',
  badgeCount: 3,
  pokedexCount: 14,
  playTimeFormatted: '02:45',
  currentLocationName: 'Violet City',
  partyLeadSpeciesId: 'cyndaquil',
  partyLeadLevel: 16,
  timestamp: 1700000000000,
};

const REMOVED_ENGINEERING_STRINGS = [
  '60FPS PIXI v8 ENGINE',
  'A HIGH-PERFORMANCE 2D REIMAGINATION',
  'DEFAULT OVERDRIVE SPEED',
];

const REMOVED_EMOJIS = ['💎', '🏅', '📕', '⏱️', '⚔️', '👤', '📍', '🎵', '🔊', '💬', '✨', '🚨', '⚡'];

const EXPECTED_CONTINUE_FIELDS = [
  { label: 'location', text: 'Violet City' },
  { label: 'player', text: 'KRIS' },
  { label: 'badges', text: 'BADGES:' },
  { label: 'pokedex', text: 'POKéDEX:' },
  { label: 'time', text: 'TIME:' },
  { label: 'lead', text: 'LEAD:' },
];

const EXPECTED_OPTIONS_ROWS = [
  'BGM VOLUME',
  'SFX VOLUME',
  'TEXT SPEED',
  'BATTLE ANIMATIONS',
  '8-BIT APU CHIPTUNE BGM',
  'LOW-HP WARNING BEEP',
  'BATTLE SPEED',
  'GAME SPEED',
];

describe('Title screen copy and styling cleanup', () => {
  let doc: MockDocument;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
  });

  it('removes engineering talk and top-left emoji while keeping solid two-tone logo and sky background', () => {
    const ui = new TitleScreenUI('modal-container', MOCK_PREVIEW);
    const root = doc.getElementById('title-screen-root')!;
    const rootText = root.innerHTML;

    expect(rootText).toContain('JOHTO GEN II REIMAGINED');
    expect(rootText).not.toContain('💎');
    for (const removed of REMOVED_ENGINEERING_STRINGS) {
      expect(rootText, `removed string "${removed}" should not appear`).not.toContain(removed);
    }

    // Sky gradient background preserved
    expect(root.style.background).toContain('linear-gradient');

    // Logo has the vertical gradient fill (clipped to text) and the shimmer glow
    const logoHeader = doc.getElementById('title-logo-header')!;
    expect(logoHeader).not.toBeNull();
    expect(logoHeader.innerHTML).toContain('CRYSTAL OVERDRIVE');
    expect(logoHeader.innerHTML).toContain('linear-gradient(180deg, #ffffff 0%, #bae6fd 38%, #38bdf8 70%, #c084fc 100%)');
    expect(logoHeader.innerHTML).toContain('-webkit-text-fill-color: transparent');
    expect(logoHeader.innerHTML).toContain('-webkit-background-clip: text');

    const styleText = doc.getElementById('crystal-title-screen-styles')?.textContent ?? '';
    expect(styleText).toContain('crystalLogoShimmer');
    expect(styleText).toContain('drop-shadow(');

    ui.destroy();
  });

  it('renders every CONTINUE card field with plain text labels and no emojis', async () => {
    const ui = new TitleScreenUI('modal-container', MOCK_PREVIEW);
    await ui.unlockGate();

    const continueBtn = doc.getElementById('title-opt-continue')!;
    const html = continueBtn.innerHTML;

    for (const field of EXPECTED_CONTINUE_FIELDS) {
      expect(html, `CONTINUE field "${field.label}"`).toContain(field.text);
    }
    for (const emoji of REMOVED_EMOJIS) {
      expect(html, `emoji "${emoji}" should not appear on CONTINUE card`).not.toContain(emoji);
    }

    ui.destroy();
  });

  it('renders every Options row without emojis, renames default speed to GAME SPEED, and highlights selected speed in blue', async () => {
    const ui = new TitleScreenUI('modal-container', MOCK_PREVIEW, SaveManager.getDefaultOptions());
    await ui.unlockGate();

    const optionsBtn = doc.getElementById('title-opt-options')!;
    optionsBtn.click();

    const modal = doc.getElementById('title-options-modal')!;
    const html = modal.innerHTML;

    for (const row of EXPECTED_OPTIONS_ROWS) {
      expect(html, `Options row "${row}"`).toContain(row);
    }
    expect(html).not.toContain('DEFAULT OVERDRIVE SPEED');
    for (const emoji of REMOVED_EMOJIS) {
      expect(html, `emoji "${emoji}" should not appear in Options modal`).not.toContain(emoji);
    }

    // Verify every speed button uses blue (#2563eb / #60a5fa) when selected, never purple (#7c3aed / #a855f7)
    const speeds: SpeedMultiplier[] = [1, 2, 3, 4];
    for (const spd of speeds) {
      const btn = modal.querySelectorAll(`[data-default-speed="${spd}"]`)[0] ?? null;
      expect(btn, `speed button ${spd}x`).not.toBeNull();
      btn.click();

      const updatedBtn = modal.querySelectorAll(`[data-default-speed="${spd}"]`)[0] ?? null;
      expect(updatedBtn.style.background).toBe('#2563eb');
      expect(updatedBtn.style.border).toBe('1px solid #60a5fa');
      expect(ui.getOptions().playerSpeedDefault).toBe(spd);
    }

    ui.destroy();
  });
});
