import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * Narrow-screen / zoom layout contract (390px phone, 640x400 = 200% zoom of 1280x800).
 * The vitest DOM is a mock without layout, so this guards the CSS and markup rules that keep
 * the PC header, the move cards, the battle top-right controls and the Pokégear close button
 * inside their panels. The real rendering is checked with screenshots by the orchestrator.
 */
const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../../', p), 'utf8');

describe('PC screen header at 390px', () => {
  const src = read('src/ui/BoxManagementUI.ts');
  const css = read('src/ui/box/BoxStylesAndReleaseModal.ts');
  it('title cannot wrap and may shrink', () => {
    const title = src.match(/id="box-management-title" style="([^"]*)"/)![1];
    expect(title).toContain('white-space: nowrap');
    expect(title).toContain('min-width: 0');
  });
  it('close button cannot wrap or shrink; [ESC] hint is a keyboard-hint (hidden on phones)', () => {
    const btn = src.match(/id="box-close-btn" class="nk-btn" style="([^"]*)"/)![1];
    expect(btn).toContain('white-space: nowrap');
    expect(btn).toContain('flex-shrink: 0');
    expect(src).toMatch(/LOG OFF<span class="keyboard-hint"> \[ESC\]<\/span>/);
  });
  it('the SYSTEM LINKED pill is hidden in the mobile media block', () => {
    const mobile = css.slice(css.indexOf('@media (max-width: 767px)'));
    expect(mobile).toContain('.nk-pc-linked { display: none !important; }');
  });
});

describe('Battle HUD at 390px', () => {
  const css = read('src/ui/styles/battleHudStyles.ts');
  it('move cards do not clip their second row (no nowrap/overflow on the card text rows)', () => {
    const rule = css.match(/\.battle-move-btn \{([^}]*)\}/)![1];
    expect(rule).not.toContain('white-space: nowrap');
    expect(rule).not.toContain('text-overflow');
    const menu = read('src/ui/battle/BattleMoveMenuAndForgetModal.ts');
    expect(menu).toContain('flex-wrap: wrap; width: 100%; margin-top: 6px');
  });
  it('speed pill shrinks on narrow screens and the BUG button yields during battle', () => {
    expect(css).toContain('#battle-speed-btn { padding: 5px 8px !important; font-size: 11px !important;');
    expect(css).toContain('width: calc(100vw - 140px) !important; max-width: 250px !important;');
    expect(css).toMatch(/max-width: 768px\) \{\s*body:has\(#battle-hud-root\[style\*="display: flex"\]\) #github-report-issue-btn \{\s*display: none/);
  });
});

describe('Pokégear screen at 640x400 (200% zoom)', () => {
  const css = read('src/ui/town-map/TownMapStylesAndInspectorRenderer.ts');
  it('card never exceeds the viewport and the header with the close button stays on screen', () => {
    expect(css).toContain('#town-map-card { max-width: 100vw !important; max-height: 100dvh !important; }');
    expect(css).toContain('#town-map-header { flex-shrink: 0 !important; }');
  });
  it('close button keeps the BACK/CLOSE label with the ESC hint split out', () => {
    expect(read('src/ui/TownMapUI.ts')).toContain('<span class="keyboard-hint"> [ESC]</span>');
  });
});
