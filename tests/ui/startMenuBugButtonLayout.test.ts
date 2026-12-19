import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  mountGitHubReportButton,
  BUG_REPORT_BUTTON_TOP_CSS,
  BUG_REPORT_BUTTON_ESTIMATED_HEIGHT_PX,
} from '../../src/ui/BugReportModal';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { ensureGlobalNeoKantoStyles } from '../../src/ui/styles/globalNeoKantoStyles';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

interface EnvVars {
  viewportWidth: number;
  viewportHeight: number;
  safeAreaTop: number;
  safeAreaRight: number;
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * Evaluates a subset of CSS length expressions used by BugReportModal & StartMenuUI:
 * px, vw, env(safe-area-inset-top|right, fallback), calc(...), min(...), max(...).
 */
function evalCssLength(raw: string, env: EnvVars): number {
  const expr = raw.replace(/!important/g, '').trim();

  const resolveEnv = (input: string): string =>
    input.replace(/env\(\s*([a-z-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, name: string, fallback?: string) => {
      if (name === 'safe-area-inset-top') return `${env.safeAreaTop}px`;
      if (name === 'safe-area-inset-right') return `${env.safeAreaRight}px`;
      return fallback ? fallback.trim() : '0px';
    });

  const splitTopLevelArgs = (inside: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < inside.length; i++) {
      if (inside[i] === '(') depth++;
      else if (inside[i] === ')') depth--;
      else if (inside[i] === ',' && depth === 0) {
        parts.push(inside.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(inside.slice(start).trim());
    return parts;
  };

  const evalExpr = (input: string): number => {
    const s = input.trim();
    const fnMatch = s.match(/^(max|min|calc)\((.*)\)$/);
    if (fnMatch) {
      const fn = fnMatch[1];
      const inside = fnMatch[2];
      if (fn === 'max') return Math.max(...splitTopLevelArgs(inside).map(evalExpr));
      if (fn === 'min') return Math.min(...splitTopLevelArgs(inside).map(evalExpr));
      return evalSum(inside);
    }
    return evalSum(s);
  };

  const evalSum = (input: string): number => {
    const terms: Array<{ sign: number; term: string }> = [];
    let depth = 0;
    let start = 0;
    let sign = 1;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (
        depth === 0 &&
        (ch === '+' || ch === '-') &&
        i > start &&
        input[i - 1] === ' ' &&
        input[i + 1] === ' '
      ) {
        terms.push({ sign, term: input.slice(start, i).trim() });
        sign = ch === '+' ? 1 : -1;
        start = i + 1;
      }
    }
    terms.push({ sign, term: input.slice(start).trim() });

    return terms.reduce((acc, { sign: sgn, term }) => {
      if (term.startsWith('(') && term.endsWith(')')) {
        return acc + sgn * evalExpr(term.slice(1, -1));
      }
      if (/^(max|min|calc)\(/.test(term)) {
        return acc + sgn * evalExpr(term);
      }
      const pxMatch = term.match(/^(-?\d+(?:\.\d+)?)px$/);
      if (pxMatch) return acc + sgn * parseFloat(pxMatch[1]);
      const vwMatch = term.match(/^(-?\d+(?:\.\d+)?)vw$/);
      if (vwMatch) return acc + sgn * ((parseFloat(vwMatch[1]) / 100) * env.viewportWidth);
      const numMatch = term.match(/^(-?\d+(?:\.\d+)?)$/);
      if (numMatch) return acc + sgn * parseFloat(numMatch[1]);
      throw new Error(`Unsupported CSS length term: "${term}" in "${raw}"`);
    }, 0);
  };

  return evalExpr(resolveEnv(expr));
}

function parseMediaRuleDeclarations(cssText: string, maxWidthPx: number, selector: string): Record<string, string> {
  const mediaRegex = /@media\s*\(\s*max-width:\s*(\d+)px\s*\)\s*\{/g;
  const result: Record<string, string> = {};
  let match: RegExpExecArray | null;
  while ((match = mediaRegex.exec(cssText)) !== null) {
    if (parseInt(match[1], 10) !== maxWidthPx) continue;
    let depth = 1;
    let i = match.index + match[0].length;
    const blockStart = i;
    while (i < cssText.length && depth > 0) {
      if (cssText[i] === '{') depth++;
      else if (cssText[i] === '}') depth--;
      i++;
    }
    const mediaBody = cssText.slice(blockStart, i - 1);
    const ruleRegex = new RegExp(
      selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}',
      'g'
    );
    let ruleMatch: RegExpExecArray | null;
    while ((ruleMatch = ruleRegex.exec(mediaBody)) !== null) {
      for (const decl of ruleMatch[1].split(';')) {
        const colon = decl.indexOf(':');
        if (colon <= 0) continue;
        const prop = decl.slice(0, colon).trim().toLowerCase();
        const val = decl.slice(colon + 1).trim();
        result[prop] = val;
      }
    }
  }
  return result;
}

function parseVerticalPadding(paddingValue: string): { top: number; bottom: number } {
  const clean = paddingValue.replace(/!important/g, '').trim().split(/\s+/);
  const num = (v: string) => parseFloat(v.replace('px', '')) || 0;
  if (clean.length === 1) return { top: num(clean[0]), bottom: num(clean[0]) };
  if (clean.length === 2) return { top: num(clean[0]), bottom: num(clean[0]) };
  return { top: num(clean[0]), bottom: num(clean[2]) };
}

function parseBorderWidth(borderValue: string): number {
  const m = borderValue.match(/(\d+(?:\.\d+)?)px/);
  return m ? parseFloat(m[1]) : 0;
}

function parseFontSize(fontSizeValue: string): number {
  const m = fontSizeValue.replace(/!important/g, '').trim().match(/(\d+(?:\.\d+)?)px/);
  return m ? parseFloat(m[1]) : 16;
}

describe('Start Menu & BUG report button layout invariants', () => {
  let doc: MockDocument;
  let uiOverlay: MockElement;
  let modalContainer: MockElement;

  const createStartMenu = () =>
    new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 12345,
        getBadges: () => ['zephyr', 'hive'],
        getPartyCount: () => 3,
        getCaughtCount: () => 10,
        getPlayTimeSeconds: () => 3600,
        getMapName: () => 'Violet City',
      },
      {
        onOpenParty: vi.fn(),
        onOpenBag: vi.fn(),
        onOpenPokegear: vi.fn(),
        onSaveGame: vi.fn().mockResolvedValue(undefined),
      }
    );

  const mountBugBtn = () =>
    mountGitHubReportButton({
      uiOverlay: uiOverlay as unknown as HTMLElement,
      mapManager: { getCurrentMap: () => ({ id: 'violet_city' }) } as any,
      player: { x: 10, y: 8, direction: 'down' } as any,
      getGameState: () => 'OVERWORLD',
      inventory: { badges: ['zephyr'] } as any,
      playerParty: [],
    });

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    uiOverlay = createMockContainer('ui-overlay', doc);
    modalContainer = createMockContainer('modal-container', doc);
    uiOverlay.appendChild(modalContainer);
    ensureGlobalNeoKantoStyles();
  });

  it('keeps the BUG button untouched and positions the start menu strictly below it without intersection across viewports and safe areas', () => {
    mountBugBtn();
    const startMenu = createStartMenu();
    startMenu.open();

    const reportBtn = doc.getElementById('github-report-issue-btn')!;
    const menuPanel = doc.getElementById('start-menu-panel')!;
    const menuItemsContainer = doc.getElementById('start-menu-items')!;
    const startMenuStyleEl = doc.getElementById('neo-kanto-startmenu-styles')!;
    const globalStyleEl = doc.getElementById('global-neo-kanto-styles')!;

    expect(reportBtn).toBeTruthy();
    expect(menuPanel).toBeTruthy();
    expect(menuItemsContainer).toBeTruthy();

    // BUG button must keep its original fixed position, layering, and clickability
    expect(reportBtn.style.position).toBe('fixed');
    expect(reportBtn.style.top).toBe(BUG_REPORT_BUTTON_TOP_CSS);
    expect(reportBtn.style.top).toBe('max(88px, calc(env(safe-area-inset-top, 12px) + 76px))');
    expect(reportBtn.style.right).toBe('max(12px, env(safe-area-inset-right, 12px))');
    expect(reportBtn.style.zIndex).toBe('50');
    expect(reportBtn.style.pointerEvents).toBe('auto');

    // Both stylesheets must agree on mobile #start-menu-panel rules so order cannot regress
    const smMobilePanel = parseMediaRuleDeclarations(startMenuStyleEl.textContent, 768, '#start-menu-panel');
    const glMobilePanel = parseMediaRuleDeclarations(globalStyleEl.textContent, 768, '#start-menu-panel');
    expect(smMobilePanel.top).toBeTruthy();
    expect(glMobilePanel.top).toBe(smMobilePanel.top);
    expect(glMobilePanel.right).toBe(smMobilePanel.right);
    expect(glMobilePanel.width).toBe(smMobilePanel.width);
    expect(glMobilePanel.padding).toBe(smMobilePanel.padding);
    expect(glMobilePanel.gap).toBe(smMobilePanel.gap);

    const smMobileItems = parseMediaRuleDeclarations(startMenuStyleEl.textContent, 768, '#start-menu-items');
    const glMobileItems = parseMediaRuleDeclarations(globalStyleEl.textContent, 768, '#start-menu-items');
    expect(glMobileItems.gap).toBe(smMobileItems.gap);

    const smMobileBtn = parseMediaRuleDeclarations(startMenuStyleEl.textContent, 768, '#start-menu-items > button');
    const glMobileBtn = parseMediaRuleDeclarations(globalStyleEl.textContent, 768, '#start-menu-items > button');
    expect(glMobileBtn.padding).toBe(smMobileBtn.padding);
    expect(glMobileBtn['font-size']).toBe(smMobileBtn['font-size']);

    // Real rendered start menu has all 9 rows
    const rowButtons = menuItemsContainer.children;
    expect(rowButtons.length).toBe(9);

    // Measure BUG button and Start Menu rects across desktop & narrow mobile viewports and safe areas
    const viewports: EnvVars[] = [
      { viewportWidth: 375, viewportHeight: 700, safeAreaTop: 0, safeAreaRight: 0 },
      { viewportWidth: 375, viewportHeight: 700, safeAreaTop: 12, safeAreaRight: 0 },
      { viewportWidth: 375, viewportHeight: 700, safeAreaTop: 44, safeAreaRight: 0 },
      { viewportWidth: 375, viewportHeight: 740, safeAreaTop: 0, safeAreaRight: 0 },
      { viewportWidth: 768, viewportHeight: 1024, safeAreaTop: 0, safeAreaRight: 0 },
      { viewportWidth: 1280, viewportHeight: 800, safeAreaTop: 0, safeAreaRight: 0 },
      { viewportWidth: 1280, viewportHeight: 800, safeAreaTop: 12, safeAreaRight: 0 },
    ];

    const bugBtnWidthPx = 70;
    const bugBtnHeightPx = BUG_REPORT_BUTTON_ESTIMATED_HEIGHT_PX; // conservative upper bound (actual ~32px)

    for (const env of viewports) {
      const isMobile = env.viewportWidth <= 768;

      const bugTop = evalCssLength(reportBtn.style.top, env);
      const bugRightOffset = evalCssLength(reportBtn.style.right, env);
      const bugRect: Rect = {
        left: env.viewportWidth - bugRightOffset - bugBtnWidthPx,
        top: bugTop,
        right: env.viewportWidth - bugRightOffset,
        bottom: bugTop + bugBtnHeightPx,
      };

      const menuTopCss = isMobile ? smMobilePanel.top : menuPanel.style.top;
      const menuRightCss = isMobile ? smMobilePanel.right : menuPanel.style.right;
      const menuWidthCss = isMobile ? smMobilePanel.width : menuPanel.style.width;
      const menuPaddingCss = isMobile ? smMobilePanel.padding : menuPanel.style.padding;
      const menuGapCss = isMobile ? smMobilePanel.gap : menuPanel.style.gap;
      const itemsGapCss = isMobile ? smMobileItems.gap : menuItemsContainer.style.gap;
      const rowPaddingCss = isMobile ? smMobileBtn.padding : rowButtons[0].style.padding;
      const rowFontCss = isMobile ? smMobileBtn['font-size'] : rowButtons[0].style.fontSize;

      const menuTop = evalCssLength(menuTopCss, env);
      const menuRightOffset = evalCssLength(menuRightCss, env);
      const menuWidth = evalCssLength(menuWidthCss, env);

      // Compute conservative rendered panel height from real DOM values (border-box)
      const panelPad = parseVerticalPadding(menuPaddingCss);
      const panelBorder = parseBorderWidth(menuPanel.style.border) * 2;
      const panelGap = evalCssLength(menuGapCss, env);
      const itemsGap = evalCssLength(itemsGapCss, env);
      const rowPad = parseVerticalPadding(rowPaddingCss);
      const rowBorder = parseBorderWidth(rowButtons[0].style.border) * 2;
      const rowLineHeight = Math.max(18, Math.ceil(parseFontSize(rowFontCss) * 1.45));
      const rowHeight = rowPad.top + rowPad.bottom + rowBorder + rowLineHeight;
      const itemsHeight = rowButtons.length * rowHeight + (rowButtons.length - 1) * itemsGap;
      // Header (2 lines of 11px + 3px gap + 10px pad-bottom + 2px border + 4px margin) & hint bar (1 line 10px + 8px pad-top + 1px border + 4px margin)
      const headerHeight = 52;
      const hintBarHeight = 29;
      const menuOutlineBottom = parseBorderWidth(menuPanel.style.outline);
      const menuHeight =
        panelBorder + panelPad.top + panelPad.bottom + headerHeight + panelGap + itemsHeight + panelGap + hintBarHeight;

      const menuRect: Rect = {
        left: env.viewportWidth - menuRightOffset - menuWidth,
        top: menuTop,
        right: env.viewportWidth - menuRightOffset,
        bottom: menuTop + menuHeight + menuOutlineBottom,
      };

      // Start menu starts strictly below the BUG button and never intersects it
      expect(menuRect.top).toBeGreaterThanOrEqual(bugRect.bottom);
      expect(rectsIntersect(bugRect, menuRect)).toBe(false);

      // All 9 rows + header + hint bar fit cleanly inside the viewport height (including 375x700)
      expect(menuRect.bottom).toBeLessThanOrEqual(env.viewportHeight);
      expect(menuRect.left).toBeGreaterThanOrEqual(0);
      expect(menuRect.right).toBeLessThanOrEqual(env.viewportWidth);
    }

    // Clicking the real BUG button opens the diagnostic card below the button too
    reportBtn.click();
    const reportCard = doc.getElementById('github-report-modal-card')!;
    expect(reportCard).toBeTruthy();
    const desktopEnv: EnvVars = { viewportWidth: 1280, viewportHeight: 800, safeAreaTop: 0, safeAreaRight: 0 };
    expect(evalCssLength(reportCard.style.top, desktopEnv)).toBeGreaterThanOrEqual(
      evalCssLength(reportBtn.style.top, desktopEnv) + bugBtnHeightPx
    );
  });

  it('preserves OverworldModalRegistry.isAnyModalOpen() behavior with BUG button and start menu mounted', () => {
    let gameState = 'OVERWORLD';
    let partyOpen = false;
    let bagOpen = false;
    let missionOpen = false;
    let namingOpen = false;

    const registry = new OverworldModalRegistry({
      containerId: 'modal-container',
      dayCareManager: {} as any,
      bugContestManager: { getTopLeaderboard: () => [], getPersonalBestRecord: () => null } as any,
      stadiumArenaManager: {} as any,
      audioManager: { isMuted: () => false, getBgmVolume: () => 0.5, getSfxVolume: () => 0.5, isChiptuneMode: () => false } as any,
      gameClock: { playerSpeed: 1, battleSpeed: 1 } as any,
      gameOptions: {} as any,
      displayThemeManager: { isCrtEnabled: () => false, getPalette: () => 'DEFAULT' } as any,
      mapManager: { getCurrentMap: () => ({ id: 'violet_city', name: 'Violet City' }), getEncounterRateMode: () => 'NORMAL' } as any,
      missionManager: { checkStoryFlags: vi.fn() } as any,
      roamingManager: { getAllRoamers: () => [] } as any,
      inventory: { money: 3000, badges: ['zephyr'] } as any,
      playerParty: [],
      storyFlags: new Set<string>(),
      visitedMaps: new Set<string>(),
      seenSpecies: new Set<string>(),
      playerName: 'GOLD',
      initialMapId: 'violet_city',
      getCaughtSpeciesSet: () => new Set<string>(),
      getPlayTimeSeconds: () => 120,
      getOverworldHUD: () => ({ isGamepadActive: () => false, getTouchControlStyle: () => 'DPAD', showToast: vi.fn() }),
      getPartyUI: () => ({ isOpen: () => partyOpen, open: vi.fn(), hide: vi.fn() }),
      getBagUI: () => ({ isOpen: () => bagOpen, open: vi.fn(), hide: vi.fn() }),
      getMissionLogUI: () => ({ isOpen: () => missionOpen, open: vi.fn(), hide: vi.fn() }),
      getNamingModalUI: () => ({ isOpen: () => namingOpen }),
      saveCurrentGame: vi.fn(),
      launchStadiumChallenge: vi.fn(),
      cyclePlayerSpeed: () => 1,
      cycleBattleSpeed: () => 1,
      setBattleSpeed: vi.fn(),
      cycleTextSpeed: () => 'MID',
      setTextSpeed: vi.fn(),
    });

    registry.mountReportButton({
      uiOverlay: uiOverlay as unknown as HTMLElement,
      mapManager: { getCurrentMap: () => ({ id: 'violet_city' }) },
      player: { x: 10, y: 8, direction: 'down' },
      getGameState: () => gameState,
      inventory: { badges: ['zephyr'] },
      playerParty: [],
    });

    const isAnyOpen = () => registry.isAnyModalOpen(() => gameState);

    // Closed overworld with BUG button mounted (and even after clicking it)
    expect(isAnyOpen()).toBe(false);
    doc.getElementById('github-report-issue-btn')!.click();
    expect(doc.getElementById('github-report-modal-card')).toBeTruthy();
    expect(isAnyOpen()).toBe(false);

    // TITLE state reports open
    gameState = 'TITLE';
    expect(isAnyOpen()).toBe(true);
    gameState = 'OVERWORLD';
    expect(isAnyOpen()).toBe(false);

    // Start menu drawer and each sub-modal
    registry.startMenuUI.open();
    expect(isAnyOpen()).toBe(true);
    registry.startMenuUI.closeAll();
    expect(isAnyOpen()).toBe(false);

    const subModalOpeners: Array<[string, () => void]> = [
      ['openPokedex', () => registry.startMenuUI.openPokedex()],
      ['openTrainerCard', () => registry.startMenuUI.openTrainerCard()],
      ['openSaveConfirm', () => registry.startMenuUI.openSaveConfirm()],
      ['openSettings', () => registry.startMenuUI.openSettings()],
    ];
    for (const [, openFn] of subModalOpeners) {
      openFn();
      expect(isAnyOpen()).toBe(true);
      registry.startMenuUI.closeAll();
      expect(isAnyOpen()).toBe(false);
    }

    // Other registered modals
    const toggles: Array<[(v: boolean) => void]> = [
      [(v) => { partyOpen = v; }],
      [(v) => { bagOpen = v; }],
      [(v) => { missionOpen = v; }],
      [(v) => { namingOpen = v; }],
    ];
    for (const [setOpen] of toggles) {
      setOpen(true);
      expect(isAnyOpen()).toBe(true);
      setOpen(false);
      expect(isAnyOpen()).toBe(false);
    }
  });
});
