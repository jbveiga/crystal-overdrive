import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  BugContestHUDWidget,
  BUG_CONTEST_HUD_STYLE_ID,
} from '../../src/ui/BugContestHUDWidget';
import {
  mountGitHubReportButton,
  BUG_REPORT_BUTTON_ESTIMATED_HEIGHT_PX,
} from '../../src/ui/BugReportModal';
import { getOverworldHudTemplateHtml } from '../../src/ui/OverworldHUDTemplate';
import { createBattleHUDTemplateHtml } from '../../src/ui/styles/battleHudStyles';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BugContestManager } from '../../src/world/BugContestManager';
import { runPostBattleEvolutions } from '../../src/battle/state/PostBattleEvolutionHelper';
import { GameClock } from '../../src/core/GameClock';
import { EventBus } from '../../src/core/EventBus';
import {
  MockDocument,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';
import type { PokemonInstance } from '../../src/types/game';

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
      if (term.startsWith('(') && term.endsWith(')')) return acc + sgn * evalExpr(term.slice(1, -1));
      if (/^(max|min|calc)\(/.test(term)) return acc + sgn * evalExpr(term);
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

function readInlineProp(cssText: string, prop: string): string {
  const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i');
  const m = cssText.match(re);
  if (!m) throw new Error(`Missing CSS property "${prop}" in: ${cssText}`);
  return m[1].trim();
}

function readRawAsm(name: string): string {
  return fs.readFileSync(path.join(process.cwd(), 'scripts/pokecrystal_raw', name), 'utf8');
}

describe('BugContestHUDWidget layout clearance (overworld & battle)', () => {
  let doc: MockDocument;

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    createMockContainer('overworld-hud-container', doc);
    createMockContainer('modal-container', doc);
    createMockContainer('battle-hud-container', doc);
  });

  const widths = [360, 448, 768, 1280] as const;

  it.each(widths)(
    'does not intersect overworld MENU, battle SPEED/LOG, or BUG buttons at %dpx width',
    (viewportWidth) => {
      const uiOverlay = createMockContainer('ui-overlay', doc);
      mountGitHubReportButton({
        uiOverlay: uiOverlay as unknown as HTMLElement,
        mapManager: { getCurrentMap: () => ({ id: 'national_park', name: 'National Park' }) } as any,
        player: { x: 10, y: 10 } as any,
        getGameState: () => 'OVERWORLD',
        inventory: { balls: {}, items: {}, keyItems: {}, tms: {}, berries: {} } as any,
        playerParty: [],
      });

      const widget = new BugContestHUDWidget('overworld-hud-container');
      widget.mount(19, 1185, PokemonFactory.create('scyther', 14));

      const widgetEl = doc.getElementById('bug-contest-hud-widget');
      const bugBtnEl = doc.getElementById('github-report-issue-btn');
      const styleEl = doc.getElementById(BUG_CONTEST_HUD_STYLE_ID);
      expect(widgetEl).not.toBeNull();
      expect(bugBtnEl).not.toBeNull();
      expect(styleEl).not.toBeNull();

      // Verify Neo-Kanto Protocol tokens preserved
      const widgetCss = widgetEl!.style.cssText;
      expect(widgetCss).toContain('rgba(13, 19, 34, 0.94)');
      expect(widgetCss).toContain('#2A3A5E');
      expect(widgetCss).toContain('#48C774');
      expect(widgetCss).toContain('#070B14');
      expect(widgetCss).toContain('Space Mono');
      expect(widgetCss).toContain('#F6F8F3');
      expect(styleEl!.textContent).toContain('@media (max-width: 500px)');

      // Verify real overworld and battle templates still contain the target buttons
      const owHtml = getOverworldHudTemplateHtml();
      const battleHtml = createBattleHUDTemplateHtml();
      expect(owHtml).toContain('id="start-menu-btn"');
      expect(owHtml).toContain('id="top-menu-capsule"');
      expect(battleHtml).toContain('id="battle-speed-btn"');
      expect(battleHtml).toContain('id="battle-top-right-controls"');

      for (const safeAreaTop of [0, 44]) {
        const env: EnvVars = {
          viewportWidth,
          viewportHeight: viewportWidth < 768 ? 740 : 720,
          safeAreaTop,
          safeAreaRight: 0,
        };

        const widgetTop = evalCssLength(readInlineProp(widgetCss, 'top'), env);
        const widgetRightOffset = evalCssLength(readInlineProp(widgetCss, 'right'), env);
        const widgetMaxWidth = evalCssLength(readInlineProp(widgetCss, 'max-width'), env);
        const widgetHeight = viewportWidth <= 500 ? 52 : 38;
        const widgetWidth = Math.min(viewportWidth <= 500 ? 310 : 340, widgetMaxWidth);
        const widgetRect: Rect = {
          left: env.viewportWidth - widgetRightOffset - widgetWidth,
          top: widgetTop,
          right: env.viewportWidth - widgetRightOffset,
          bottom: widgetTop + widgetHeight,
        };

        // Must stay inside horizontal viewport bounds
        expect(widgetRect.left).toBeGreaterThanOrEqual(0);
        expect(widgetRect.right).toBeLessThanOrEqual(env.viewportWidth);

        // Overworld top-right MENU capsule (~16px top, ~48px tall)
        const menuRect: Rect = {
          left: env.viewportWidth - 240,
          top: Math.max(12, safeAreaTop),
          right: env.viewportWidth - 12,
          bottom: Math.max(12, safeAreaTop) + 48,
        };
        expect(rectsIntersect(widgetRect, menuRect)).toBe(false);

        // Floating BUG button (exact formula from BugReportModal)
        const bugTop = evalCssLength(readInlineProp(bugBtnEl!.style.cssText, 'top'), env);
        const bugRightOffset = evalCssLength(readInlineProp(bugBtnEl!.style.cssText, 'right'), env);
        const bugRect: Rect = {
          left: env.viewportWidth - bugRightOffset - 78,
          top: bugTop,
          right: env.viewportWidth - bugRightOffset,
          bottom: bugTop + BUG_REPORT_BUTTON_ESTIMATED_HEIGHT_PX,
        };
        expect(rectsIntersect(widgetRect, bugRect)).toBe(false);

        // Battle top-right SPEED button (~16px top, ~38px tall)
        const speedRect: Rect = {
          left: env.viewportWidth - (viewportWidth <= 500 ? 120 : 190),
          top: Math.max(16, safeAreaTop),
          right: env.viewportWidth - 16,
          bottom: Math.max(16, safeAreaTop) + 38,
        };
        expect(rectsIntersect(widgetRect, speedRect)).toBe(false);

        // Battle LOG button (stacked below SPEED button with 6px gap + 4px margin)
        const logRect: Rect = {
          left: env.viewportWidth - 110,
          top: speedRect.bottom + 10,
          right: env.viewportWidth - 16,
          bottom: speedRect.bottom + 10 + 34,
        };
        expect(rectsIntersect(widgetRect, logRect)).toBe(false);
      }

      widget.destroy();
    }
  );
});

describe('Bug-Catching Contest evolution vs judging parity (pokecrystal)', () => {
  it('matches original pokecrystal wEvolvableFlags, ExitBattle, and wContestMon order', () => {
    const startBattle = readRawAsm('engine__battle__start_battle.asm');
    const core = readRawAsm('engine__battle__core.asm');
    const evolve = readRawAsm('engine__pokemon__evolve.asm');
    const contest = readRawAsm('engine__events__bug_contest__contest.asm');
    const caughtMon = readRawAsm('engine__events__bug_contest__caught_mon.asm');

    // wEvolvableFlags cleared at battle start, set only on level-up, checked in EvolveAfterBattle
    expect(startBattle).toContain('ld [wEvolvableFlags], a');
    expect(core).toContain('ld hl, wEvolvableFlags');
    expect(evolve).toContain('ld hl, wEvolvableFlags');

    // ExitBattle runs EvolveAfterBattle before returning to map script
    expect(core).toMatch(/ExitBattle:[\s\S]*predef EvolveAfterBattle/);

    // Contest battle script reloads map after battle before checking Park Balls & ending contest
    expect(contest).toMatch(
      /BugCatchingContestBattleScript::[\s\S]*startbattle[\s\S]*reloadmapafterbattle[\s\S]*readmem wParkBallsRemaining[\s\S]*iffalse BugCatchingContestOutOfBallsScript/
    );

    // Caught contest specimen is written to wContestMon (not wPartyMon)
    expect(caughtMon).toContain('ld hl, wContestMon');
  });

  it('does not trigger an evolution prompt for a newly caught Kakuna in the Bug-Catching Contest', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const lead = PokemonFactory.create('cyndaquil', 10);
    const wildKakuna = PokemonFactory.create('kakuna', 14);
    wildKakuna.currentHp = 1;

    const manager = new BugContestManager();
    manager.startContest();

    const playEvolutionScene = vi.fn(async (_p: PokemonInstance, to: string) => ({
      evolved: true,
      targetSpecies: to,
    }));

    const battleHUD = {
      show: noop,
      hide: noop,
      setCallbacks: noop,
      setDoubleBattlePeers: noop,
      setBagInventory: noop,
      setParty: noop,
      updateSpeedDisplay: noop,
      updateTurnCounter: noop,
      updatePlayerCard: noop,
      updateEnemyCard: noop,
      updateHp: noop,
      updateExp: noop,
      updateStatus: noop,
      updateStatStages: noop,
      showMessage: vi.fn(async () => {}),
      slideInHealthCard: noop,
      logEvent: noop,
      clearLog: noop,
      setMenuLocked: noop,
      setInputDisabled: noop,
      resetMenus: noop,
      setPlayerPokemon: noop,
      setEnemyPokemon: noop,
      updateBattleConditions: noop,
      hideTrainerPartyBar: noop,
      setMenuVisible: noop,
      setActionMenuLocked: noop,
      updatePartnerCards: noop,
      updatePartyDots: noop,
      playBallThrow: noop,
      bindPokemon: noop,
      setupDoubleBattle: noop,
      hideActionMenu: noop,
      showActionMenu: noop,
    } as any;

    const battleRenderer = {
      setSpeedMultiplier: noop,
      startBattle: anim,
      animateAttack: anim,
      animateDamage: anim,
      animateFaint: anim,
      animateStatChange: anim,
      animateSwitchPlayerPokemon: anim,
      animateSendOutNextPokemon: anim,
      animateThrowBall: anim,
      animateShake: anim,
      animateBreakout: anim,
      endBattle: noop,
    } as any;

    const ctx = {
      playerParty: [lead],
      playerBox: [],
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      storyFlags: new Set<string>(),
      gameClock: new GameClock(),
      gameOptions: { expShare: 'OFF' },
      eventBus: new EventBus(),
      inventory: { money: 0, balls: { 'poke-ball': 5 }, items: {}, keyItems: {}, tms: {}, berries: {}, badges: [] },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => ({ id: 'national_park', name: 'National Park' }) },
      bugContestManager: manager,
      roamingManager: { markCaught: noop, markDefeated: noop, getAllRoamers: () => [] },
      missionManager: { recordEvent: noop, updateProgress: noop },
      playerName: 'GOLD',
      player: { x: 10, y: 10, isMoving: false, progress: 0, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      overworldHUD: { show: noop, hide: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      battleHUD,
      battleRenderer,
      setGameState: noop,
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      respawnAtLastPokecenter: vi.fn(async () => {}),
      promptBugContestSpecimenSwap: vi.fn(async (c: PokemonInstance) => {
        manager.recordCatch(c);
      }),
      playEvolutionScene,
      openMoveReplacementModal: vi.fn(async () => null),
    } as any;

    let capturedCbs: any = null;
    battleHUD.initBattle = vi.fn((_p: any, _o: any, cbs: any) => {
      capturedCbs = cbs;
    });

    await BattleSessionController.runBattleSession(ctx, wildKakuna, { isWild: true });
    expect(capturedCbs).not.toBeNull();
    await capturedCbs.onBagSelected('park-ball');
    for (let i = 0; i < 10; i++) await Promise.resolve();

    expect(playEvolutionScene).not.toHaveBeenCalled();
    expect(manager.state.bestCaughtPokemon?.speciesId).toBe('kakuna');
    expect(ctx.playerParty.some((p: PokemonInstance) => p.speciesId === 'kakuna')).toBe(true);
    vi.restoreAllMocks();
  });

  it('runPostBattleEvolutions skips excludeUids while keeping leveled-up evolutions intact', async () => {
    const caughtKakuna = PokemonFactory.create('kakuna', 14);
    const leveledCaterpie = PokemonFactory.create('caterpie', 7);
    const playEvolutionScene = vi.fn(async (_p: PokemonInstance, to: string) => ({
      evolved: true,
      targetSpecies: to,
    }));
    const ctx = {
      playerParty: [caughtKakuna, leveledCaterpie],
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      gameClock: new GameClock(),
      playEvolutionScene,
      openMoveReplacementModal: vi.fn(async () => null),
      overworldHUD: { showToast: vi.fn() },
    } as any;

    await runPostBattleEvolutions(ctx, new Set([leveledCaterpie.uid]), new Set([caughtKakuna.uid]));

    expect(playEvolutionScene).toHaveBeenCalledTimes(1);
    expect(playEvolutionScene).toHaveBeenCalledWith(leveledCaterpie, 'metapod');
    expect(caughtKakuna.speciesId).toBe('kakuna');
    expect(leveledCaterpie.speciesId).toBe('metapod');
  });
});
