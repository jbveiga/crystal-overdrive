import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { ensureGlobalNeoKantoStyles, GLOBAL_NEO_KANTO_CSS } from '../../src/ui/styles/globalNeoKantoStyles';
import { injectKeyframeStyles } from '../../src/ui/styles/battleHudStyles';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_DIR = path.join(REPO_ROOT, 'src/ui');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');

interface MediaBlock {
  query: string;
  body: string;
}

interface ParsedRule {
  selector: string;
  declarations: Record<string, string>;
}

interface WidthTransitionHit {
  file: string;
  line: number;
  snippet: string;
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(fullPath));
    else if (entry.isFile()) results.push(fullPath);
  }
  return results.sort();
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseDeclarations(body: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const part of body.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (prop) decls[prop] = val;
  }
  return decls;
}

function extractMediaBlocks(css: string): MediaBlock[] {
  const cleaned = stripCssComments(css);
  const blocks: MediaBlock[] = [];
  const mediaRe = /@media\s*([^{]+)\{/gi;
  let match: RegExpExecArray | null;
  while ((match = mediaRe.exec(cleaned)) !== null) {
    const query = match[1].trim();
    let depth = 1;
    let i = match.index + match[0].length;
    const bodyStart = i;
    while (i < cleaned.length && depth > 0) {
      if (cleaned[i] === '{') depth++;
      else if (cleaned[i] === '}') depth--;
      i++;
    }
    blocks.push({ query, body: cleaned.slice(bodyStart, i - 1).trim() });
  }
  return blocks;
}

function parseTopLevelRules(css: string): ParsedRule[] {
  const cleaned = stripCssComments(css);
  const rules: ParsedRule[] = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(cleaned)) !== null) {
    const selector = match[1].trim();
    const body = match[2].trim();
    if (!selector || selector.startsWith('@')) continue;
    rules.push({ selector, declarations: parseDeclarations(body) });
  }
  return rules;
}

function extractStyleBlocks(html: string): string[] {
  const blocks: string[] = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    blocks.push(match[1]);
  }
  return blocks;
}

function extractInlineScripts(html: string): string[] {
  const scripts: string[] = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    scripts.push(match[1]);
  }
  return scripts;
}

function findWidthTransitions(source: string, fileLabel: string): WidthTransitionHit[] {
  const hits: WidthTransitionHit[] = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/transition\s*:\s*[^;'"`]*\bwidth\b/i.test(line) || /style\.transition\s*=\s*`width\b/i.test(line)) {
      hits.push({ file: fileLabel, line: i + 1, snippet: line.trim() });
    }
  }
  return hits;
}

function findImportantAnimatedOverrides(source: string, fileLabel: string): string[] {
  const hits: string[] = [];
  const re =
    /\b(?:animation|animation-duration|animation-iteration-count|animation-delay|transition|transition-property|transition-duration|transition-delay)\s*:[^;\n]*!important/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    if (fileLabel === 'src/ui/styles/globalNeoKantoStyles.ts') {
      const before = source.slice(0, match.index);
      if (before.includes('@media (prefers-reduced-motion: reduce)')) continue;
    }
    const line = source.slice(0, match.index).split('\n').length;
    hits.push(`${fileLabel}:${line}: ${match[0].trim()}`);
  }
  return hits;
}

function parseAnimatedPropertiesFromSource(source: string): Set<string> {
  const props = new Set<string>();
  const cssTransitionRe = /\btransition\s*:\s*([^;'"`}\n]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = cssTransitionRe.exec(source)) !== null) {
    const raw = m[1].trim();
    if (raw === 'none') continue;
    for (const part of raw.split(',')) {
      const prop = part.trim().split(/\s+/)[0]?.toLowerCase();
      if (prop && prop !== 'none') props.add(`transition:${prop}`);
    }
  }

  const jsTransitionRe = /style\.transition\s*=\s*(['"`])([^'"`]+)\1/gi;
  while ((m = jsTransitionRe.exec(source)) !== null) {
    const raw = m[2].trim();
    if (raw === 'none') continue;
    for (const part of raw.split(',')) {
      const prop = part.trim().split(/\s+/)[0]?.toLowerCase();
      if (prop && prop !== 'none' && !prop.startsWith('${')) {
        props.add(`transition:${prop}`);
      }
    }
  }

  const cssAnimationRe = /\banimation\s*:\s*([^;'"`}\n]+)/gi;
  while ((m = cssAnimationRe.exec(source)) !== null) {
    const raw = m[1].trim();
    if (raw === 'none') continue;
    const name = raw.split(/\s+/)[0];
    if (name && name !== 'none') props.add(`animation:${name}`);
  }

  return props;
}

function parseDurationMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/!important/i, '').trim();
  const match = cleaned.match(/^(\d*\.?\d+)(ms|s)$/i);
  if (!match) return null;
  const num = Number(match[1]);
  return match[2].toLowerCase() === 's' ? num * 1000 : num;
}

describe('Reduced-motion disables all width transitions and covers every animated property', () => {
  let doc: MockDocument;

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;
    if (!('classList' in MockElement.prototype)) {
      Object.defineProperty(MockElement.prototype, 'classList', {
        configurable: true,
        get(this: MockElement) {
          const getSet = () => new Set((this.className || '').split(/\s+/).filter(Boolean));
          return {
            add: (...names: string[]) => {
              const s = getSet();
              for (const n of names) s.add(n);
              this.className = Array.from(s).join(' ');
            },
            remove: (...names: string[]) => {
              const s = getSet();
              for (const n of names) s.delete(n);
              this.className = Array.from(s).join(' ');
            },
            contains: (name: string) => getSet().has(name),
          };
        },
      });
    }
    const origCreateElement = doc.createElement.bind(doc);
    doc.createElement = (tag: string) => {
      const el = origCreateElement(tag) as MockElement & { dataset?: Record<string, string> };
      if (!el.dataset) el.dataset = {};
      return el;
    };
  });

  it('disables transition-property, transition-delay, and transition-duration in globalNeoKantoStyles reduced-motion block', () => {
    ensureGlobalNeoKantoStyles();
    const styleEl = doc.getElementById('global-neo-kanto-styles');
    expect(styleEl).not.toBeNull();

    const reducedBlocks = extractMediaBlocks(GLOBAL_NEO_KANTO_CSS).filter((m) =>
      /prefers-reduced-motion\s*:\s*reduce/i.test(m.query)
    );
    expect(reducedBlocks).toHaveLength(1);

    const rules = parseTopLevelRules(reducedBlocks[0].body);
    expect(rules).toHaveLength(1);
    expect(rules[0].selector.split(',').map((s) => s.trim())).toEqual(['*', '*::before', '*::after']);

    const decls = rules[0].declarations;
    expect(decls['transition-property']).toBe('none !important');
    expect(decls['transition-delay']).toBe('0ms !important');
    expect(decls['transition-duration']).toBe('0.01ms !important');
    expect(decls['animation-duration']).toBe('0.01ms !important');
    expect(decls['animation-iteration-count']).toBe('1 !important');
  });

  it('disables #loader-progress-fill width transition in index.html under prefers-reduced-motion: reduce', () => {
    const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
    const styleCss = extractStyleBlocks(indexHtml).join('\n');
    const reducedBlocks = extractMediaBlocks(styleCss).filter((m) =>
      /prefers-reduced-motion\s*:\s*reduce/i.test(m.query)
    );
    expect(reducedBlocks).toHaveLength(1);

    const rules = parseTopLevelRules(reducedBlocks[0].body);
    const fillRule = rules.find((r) => r.selector === '#loader-progress-fill');
    expect(fillRule).toBeDefined();
    expect(fillRule!.declarations['animation']).toBe('none');
    expect(fillRule!.declarations['transition-property']).toBe('none');
    expect(parseDurationMs(fillRule!.declarations['transition-duration'])).toBeLessThanOrEqual(0.01);
  });

  it('covers every animated property and every transition: width across src/ui and index.html with reduced-motion rules and zero defeating !important overrides', () => {
    const filesToScan = [...walkFiles(UI_DIR), INDEX_HTML_PATH];
    const widthHits: WidthTransitionHit[] = [];
    const importantOverrides: string[] = [];
    const allAnimatedProps = new Map<string, string[]>();

    for (const filePath of filesToScan) {
      const rel = path.relative(REPO_ROOT, filePath);
      const src = fs.readFileSync(filePath, 'utf8');
      widthHits.push(...findWidthTransitions(src, rel));
      importantOverrides.push(...findImportantAnimatedOverrides(src, rel));

      const props = parseAnimatedPropertiesFromSource(src);
      for (const p of props) {
        const list = allAnimatedProps.get(p) ?? [];
        list.push(rel);
        allAnimatedProps.set(p, list);
      }
    }

    // Verify zero !important overrides outside the global reduced-motion rule
    expect(importantOverrides).toEqual([]);

    // Confirm all 13 static transition: width declarations + 3 dynamic BattleHUD width assignments are found
    const staticWidthHits = widthHits.filter((h) => !h.snippet.includes('style.transition'));
    const dynamicWidthHits = widthHits.filter((h) => h.snippet.includes('style.transition'));
    expect(staticWidthHits.length).toBe(13);
    expect(dynamicWidthHits.length).toBe(3);

    const hitFiles = new Set(widthHits.map((h) => h.file));
    expect(hitFiles).toEqual(
      new Set([
        'index.html',
        'src/ui/PartyManagementUI.ts',
        'src/ui/styles/battleHudStyles.ts',
        'src/ui/start-menu/PokedexModalRenderer.ts',
        'src/ui/BattleHUD.ts',
      ])
    );

    // Every animated property across src/ui is covered by the global *, *::before, *::after reduced-motion rule
    const globalReduced = parseTopLevelRules(
      extractMediaBlocks(GLOBAL_NEO_KANTO_CSS).find((m) =>
        /prefers-reduced-motion\s*:\s*reduce/i.test(m.query)
      )!.body
    )[0];
    const globalCoversTransitions =
      globalReduced.declarations['transition-property'] === 'none !important' &&
      (parseDurationMs(globalReduced.declarations['transition-duration']) ?? Infinity) <= 0.01 &&
      (parseDurationMs(globalReduced.declarations['transition-delay']) ?? Infinity) === 0;
    const globalCoversAnimations =
      (parseDurationMs(globalReduced.declarations['animation-duration']) ?? Infinity) <= 0.01 &&
      globalReduced.declarations['animation-iteration-count'] === '1 !important';

    expect(globalCoversTransitions).toBe(true);
    expect(globalCoversAnimations).toBe(true);
    expect(allAnimatedProps.has('transition:width')).toBe(true);

    // Every animated property discovered in index.html has its own selector-level reduced-motion rule
    const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
    const indexCss = extractStyleBlocks(indexHtml).join('\n');
    const indexReducedRules = parseTopLevelRules(
      extractMediaBlocks(indexCss).find((m) =>
        /prefers-reduced-motion\s*:\s*reduce/i.test(m.query)
      )!.body
    );
    const indexBaseRules = parseTopLevelRules(
      stripCssComments(indexCss).replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '')
    );

    for (const rule of indexBaseRules) {
      const hasTransition = 'transition' in rule.declarations;
      const hasAnimation = 'animation' in rule.declarations && rule.declarations['animation'] !== 'none';
      if (!hasTransition && !hasAnimation) continue;

      const covering = indexReducedRules.find((r) => r.selector === rule.selector);
      expect(
        covering,
        `index.html ${rule.selector} lacks a @media (prefers-reduced-motion: reduce) rule`
      ).toBeDefined();

      if (hasTransition) {
        expect(parseDurationMs(covering!.declarations['transition-duration'])).toBeLessThanOrEqual(0.01);
      }
      if (hasAnimation) {
        expect(covering!.declarations['animation']).toBe('none');
      }
    }
  });

  it('updates all 13 width-transition bars cleanly across every screen and finishes battle HP drain / turn flow without waiting on transitionend', () => {
    ensureGlobalNeoKantoStyles();
    injectKeyframeStyles();

    const verifiedBars: Array<{ screen: string; barId: string; widthAfter: string }> = [];

    // 1. index.html loader progress bar
    {
      const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
      const loaderMatch = indexHtml.match(/<div\s+id="retro-loader"[\s\S]*?(?=\s*<script>)/i);
      const loaderDoc = new MockDocument();
      loaderDoc.body.innerHTML = loaderMatch![0];
      const scripts = extractInlineScripts(indexHtml);
      const win: Record<string, unknown> = {};
      vm.runInNewContext(scripts.join('\n'), {
        window: win,
        document: loaderDoc,
        setTimeout,
        clearTimeout,
      });
      (win.updateLoaderProgress as (pct: number, label: string) => void)(50, 'Loading...');
      const fill = loaderDoc.getElementById('loader-progress-fill')!;
      expect(fill.style.width).toBe('50%');
      verifiedBars.push({ screen: 'index.html', barId: '#loader-progress-fill', widthAfter: fill.style.width });
    }

    // 2. PartyManagementUI HP bar
    {
      createMockContainer('modal-container', doc);
      const cyndaquil = PokemonFactory.create('cyndaquil', 10);
      cyndaquil.currentHp = Math.floor(cyndaquil.stats.hp / 2);
      const partyUI = new PartyManagementUI('modal-container', [cyndaquil]);
      partyUI.open();

      const modalEl = doc.getElementById('party-management-modal');
      expect(modalEl).not.toBeNull();
      const expectedPct = (cyndaquil.currentHp / cyndaquil.stats.hp) * 100;
      expect(modalEl!.innerHTML).toContain('transition: width 0.3s ease');
      expect(modalEl!.innerHTML).toContain(`width: ${expectedPct}%`);
      verifiedBars.push({ screen: 'PartyManagementUI', barId: 'party-slot-hp-bar', widthAfter: `${expectedPct}%` });
      partyUI.hide();
    }

    // 3. PokedexModalRenderer all 6 stat bars via StartMenuUI click
    {
      createMockContainer('modal-container', doc);
      const startMenu = new StartMenuUI(
        'modal-container',
        {
          getTrainerName: () => 'GOLD',
          getMoney: () => 3000,
          getBadges: () => [],
          getPartyCount: () => 1,
          getCaughtCount: () => 1,
          getCaughtSpeciesIds: () => new Set(['chikorita']),
          getSeenSpeciesIds: () => new Set(['chikorita', 'cyndaquil']),
          getKeyItems: () => ['POKéGEAR'],
          getPlayTimeSeconds: () => 600,
          getMapName: () => 'New Bark Town',
          getSettings: () => ({
            playerSpeed: 1,
            battleSpeed: 1,
            expShareMode: 'MODERN',
            masterVolume: 0.7,
            isMuted: false,
            textSpeed: 'FAST',
          }),
        },
        {
          onResume: () => {},
          onOpenParty: () => {},
          onOpenBag: () => {},
          onOpenPokegear: () => {},
          onOpenMissions: () => {},
          onSaveGame: () => {},
          onSettingChange: () => {},
        }
      );
      startMenu.open();
      const dexBtn = doc.getElementById('start-opt-pokedex') as MockElement;
      expect(dexBtn).not.toBeNull();
      dexBtn.click();

      const dexBarIds = [
        '#dex-bar-hp',
        '#dex-bar-atk',
        '#dex-bar-def',
        '#dex-bar-spa',
        '#dex-bar-spd',
        '#dex-bar-spe',
      ];
      for (const barId of dexBarIds) {
        const bar = doc.querySelector(barId) as MockElement | null;
        expect(bar, `${barId} should exist in rendered Pokédex modal`).not.toBeNull();
        expect(bar!.getAttribute('style') ?? '').toContain('transition: width 0.3s ease');
        verifiedBars.push({ screen: 'PokedexModalRenderer', barId, widthAfter: bar!.style.width || 'set' });
      }
      startMenu.closeAll();
    }

    // 4. BattleHUD all 5 bars + BattleStateMachine turn continuation without transitionend
    {
      createMockContainer('battle-container', doc);
      const player = PokemonFactory.create('totodile', 12);
      const enemy = PokemonFactory.create('sentret', 4);
      const playerPartner = PokemonFactory.create('pidgey', 10);
      const enemyPartner = PokemonFactory.create('rattata', 4);
      const battleHud = new BattleHUD('battle-container');

      battleHud.initBattle(player, enemy, {
        onMoveSelect: () => {},
        onBagSelect: () => {},
        onPartySelect: () => {},
        onRunSelect: () => {},
      });

      const sm = new BattleStateMachine(player, enemy, true);
      const round = sm.executeRound({ type: 'FIGHT', moveIndex: 0 });
      expect(round.events.length).toBeGreaterThan(0);

      // Update every HP/EXP bar directly without dispatching any transitionend event
      const damagedHp = Math.max(0, Math.floor(enemy.stats.hp * 0.4));
      battleHud.updateHp(false, damagedHp, enemy.stats.hp);
      battleHud.updateHp(true, Math.max(0, player.stats.hp - 5), player.stats.hp);
      battleHud.updatePartnerHp(false, Math.floor(enemyPartner.stats.hp * 0.5), enemyPartner.stats.hp);
      battleHud.updatePartnerHp(true, Math.floor(playerPartner.stats.hp * 0.7), playerPartner.stats.hp);
      player.exp = (player.level * player.level * player.level) + 50;
      battleHud.updateExp(player);

      const battleBarIds = [
        '#enemy-hp-bar',
        '#enemy-partner-hp-bar',
        '#player-hp-bar',
        '#player-partner-hp-bar',
        '#player-exp-bar',
      ];
      for (const barId of battleBarIds) {
        const bar = doc.querySelector(barId) as MockElement | null;
        expect(bar, `${barId} should exist in rendered BattleHUD`).not.toBeNull();
        expect(bar!.style.width).toMatch(/^\d+(\.\d+)?%$/);
        verifiedBars.push({ screen: 'BattleHUD', barId, widthAfter: bar!.style.width });
      }

      // Faint enemy and confirm HP bar reaches 0% cleanly
      battleHud.updateHp(false, 0, enemy.stats.hp);
      expect((doc.querySelector('#enemy-hp-bar') as MockElement).style.width).toBe('0%');
    }

    // All 13 bars verified across all 4 screens
    expect(verifiedBars).toHaveLength(13);
  });
});
