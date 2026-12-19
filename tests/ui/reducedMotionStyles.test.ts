import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ensureGlobalNeoKantoStyles } from '../../src/ui/styles/globalNeoKantoStyles';
import { injectTitleScreenStyles } from '../../src/ui/title/TitleScreenModalsAndStyles';
import { injectIntroStyles } from '../../src/ui/intro/IntroStageRenderersAndStyles';
import { injectTownMapStyles } from '../../src/ui/town-map/TownMapStylesAndInspectorRenderer';
import { injectBoxNeoKantoStyles } from '../../src/ui/box/BoxStylesAndReleaseModal';
import { injectKeyframeStyles } from '../../src/ui/styles/battleHudStyles';
import { injectNeoKantoEvolutionStyles } from '../../src/ui/styles/evolutionStyles';
import { injectRuinsPuzzleStyles } from '../../src/ui/styles/ruinsPuzzleStyles';
import { ensureNeoKantoPartyStyles } from '../../src/ui/styles/partyStylesAndSummary';
import { injectNeoKantoStartMenuStyles } from '../../src/ui/start-menu/StartMenuDomSetup';
import { getOverworldHudResponsiveStyles } from '../../src/ui/OverworldHUDTemplate';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import {
  MockDocument,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_DIR = path.join(REPO_ROOT, 'src/ui');
const INDEX_HTML = path.join(REPO_ROOT, 'index.html');

interface CssRule {
  selector: string;
  body: string;
  declarations: Record<string, string>;
}

interface MediaBlock {
  query: string;
  body: string;
}

interface OpacityZeroHit {
  file: string;
  line: number;
  enclosing: string;
}

interface ImportantMotionHit {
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

function parseTopLevelRules(css: string): CssRule[] {
  const cleaned = stripCssComments(css);
  const rules: CssRule[] = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(cleaned)) !== null) {
    const selector = match[1].trim();
    const body = match[2].trim();
    if (!selector || selector.startsWith('@')) continue;
    rules.push({ selector, body, declarations: parseDeclarations(body) });
  }
  return rules;
}

function parseKeyframes(css: string): Map<string, CssRule[]> {
  const cleaned = stripCssComments(css);
  const map = new Map<string, CssRule[]>();
  const kfRe = /@keyframes\s+([a-zA-Z0-9_-]+)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = kfRe.exec(cleaned)) !== null) {
    const name = match[1];
    let depth = 1;
    let i = match.index + match[0].length;
    const bodyStart = i;
    while (i < cleaned.length && depth > 0) {
      if (cleaned[i] === '{') depth++;
      else if (cleaned[i] === '}') depth--;
      i++;
    }
    const body = cleaned.slice(bodyStart, i - 1);
    map.set(name, parseTopLevelRules(body));
  }
  return map;
}

function findEnclosingHeader(source: string, index: number): string {
  let depth = 0;
  let openIdx = -1;
  for (let i = index - 1; i >= 0; i--) {
    const ch = source[i];
    if (ch === '}') depth++;
    else if (ch === '{') {
      if (depth === 0) {
        openIdx = i;
        break;
      }
      depth--;
    }
  }
  if (openIdx === -1) return '<top>';
  let start = openIdx - 1;
  while (start >= 0 && !'}{;>`'.includes(source[start])) {
    start--;
  }
  return source.slice(start + 1, openIdx).replace(/\s+/g, ' ').trim();
}

function isInsideKeyframes(source: string, index: number): boolean {
  const prefix = source.slice(0, index);
  const kfRe = /@keyframes\s+[a-zA-Z0-9_-]+\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = kfRe.exec(prefix)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    if (index >= match.index && index < i) return true;
  }
  return false;
}

function findRestingOpacityZeroHits(source: string, fileLabel: string): OpacityZeroHit[] {
  const hits: OpacityZeroHit[] = [];
  const opacityZeroRe = /\bopacity\s*:\s*0(?:\.0+)?(?:\s*!important)?\s*(?:;|}|$|"|')/gim;
  let match: RegExpExecArray | null;
  while ((match = opacityZeroRe.exec(source)) !== null) {
    if (isInsideKeyframes(source, match.index)) continue;
    const line = source.slice(0, match.index).split('\n').length;
    const enclosing = findEnclosingHeader(source, match.index);
    hits.push({ file: fileLabel, line, enclosing });
  }
  return hits;
}

function findImportantMotionDeclarations(source: string, fileLabel: string): ImportantMotionHit[] {
  const hits: ImportantMotionHit[] = [];
  const importantRe =
    /\b(?:animation|animation-duration|animation-iteration-count|transition|transition-duration)\s*:[^;\n]*!important/gi;
  let match: RegExpExecArray | null;
  while ((match = importantRe.exec(source)) !== null) {
    // Allow rules inside the global @media (prefers-reduced-motion: reduce) block itself
    if (fileLabel === 'src/ui/styles/globalNeoKantoStyles.ts') {
      const before = source.slice(0, match.index);
      if (before.includes('@media (prefers-reduced-motion: reduce)')) continue;
    }
    const line = source.slice(0, match.index).split('\n').length;
    hits.push({ file: fileLabel, line, snippet: match[0].trim() });
  }
  return hits;
}

// Explicit allowlist of non-content / JS-toggled phase-state opacity: 0 declarations.
// None of these are overlay content hidden at rest waiting for a CSS animation to reveal it.
const ALLOWED_RESTING_OPACITY_ZERO = [
  // Evolution scene toggles opacity directly via phase classes (not CSS animation reveal)
  { file: 'src/ui/styles/evolutionStyles.ts', selector: '.nk-evo-sprite-target' },
  { file: 'src/ui/styles/evolutionStyles.ts', selector: '.nk-evo-sprite-target.phase-prompt' },
  { file: 'src/ui/styles/evolutionStyles.ts', selector: '.nk-evo-sprite-base.phase-transform' },
  { file: 'src/ui/styles/evolutionStyles.ts', selector: '.nk-evo-sprite-base.phase-triumph' },
  { file: 'src/ui/styles/evolutionStyles.ts', selector: '.nk-evo-sprite-target.phase-cancelled' },
  { file: 'src/ui/styles/evolutionStyles.ts', selector: '.nk-evo-whiteout-flash' },
  // Full-screen white flash overlay toggled synchronously via JS display/opacity
  { file: 'src/ui/hud/OverworldCutsceneAndPokegearModals.ts', selector: 'if (!overlay)' },
  // Post-load dismissed state of the boot loader
  { file: 'index.html', selector: '#retro-loader.loaded' },
] as const;

// Decorative or phase-transient keyframes allowed to hit opacity: 0 at 100%
const ALLOWED_ZERO_END_KEYFRAMES = new Set([
  'crystalFloatUp', // decorative background shards on title screen
  'neoRadarPing', // decorative expanding radar ring on town map
  'nkEvoTargetOscillate', // evolution oscillation phase (revealed via .phase-transform/.phase-triumph)
]);

const UI_STYLESHEET_INJECTORS: Array<{
  name: string;
  inject: () => string;
}> = [
  {
    name: 'globalNeoKantoStyles',
    inject: () => {
      ensureGlobalNeoKantoStyles();
      return document.getElementById('global-neo-kanto-styles')?.textContent ?? '';
    },
  },
  {
    name: 'TitleScreenModalsAndStyles',
    inject: () => {
      injectTitleScreenStyles();
      return document.getElementById('crystal-title-screen-styles')?.textContent ?? '';
    },
  },
  {
    name: 'IntroStageRenderersAndStyles',
    inject: () => {
      injectIntroStyles();
      return document.getElementById('crystal-intro-sequence-styles')?.textContent ?? '';
    },
  },
  {
    name: 'TownMapStylesAndInspectorRenderer',
    inject: () => {
      injectTownMapStyles();
      return document.getElementById('neo-kanto-town-map-styles')?.textContent ?? '';
    },
  },
  {
    name: 'BoxStylesAndReleaseModal',
    inject: () => {
      injectBoxNeoKantoStyles();
      return document.getElementById('neo-kanto-box-styles')?.textContent ?? '';
    },
  },
  {
    name: 'battleHudStyles',
    inject: () => {
      injectKeyframeStyles();
      return document.getElementById('crystal-battle-hud-styles')?.textContent ?? '';
    },
  },
  {
    name: 'evolutionStyles',
    inject: () => {
      injectNeoKantoEvolutionStyles();
      return document.getElementById('nk-evolution-scene-styles')?.textContent ?? '';
    },
  },
  {
    name: 'ruinsPuzzleStyles',
    inject: () => {
      injectRuinsPuzzleStyles();
      return document.getElementById('ruins-puzzle-styles')?.textContent ?? '';
    },
  },
  {
    name: 'partyStylesAndSummary',
    inject: () => {
      ensureNeoKantoPartyStyles();
      return document.getElementById('neo-kanto-party-styles')?.textContent ?? '';
    },
  },
  {
    name: 'StartMenuDomSetup',
    inject: () => {
      injectNeoKantoStartMenuStyles();
      return document.getElementById('neo-kanto-startmenu-styles')?.textContent ?? '';
    },
  },
  {
    name: 'OverworldHUDTemplate',
    inject: () => getOverworldHudResponsiveStyles(),
  },
];

describe('Global prefers-reduced-motion CSS & visibility invariants', () => {
  let doc: MockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;
    keyListeners = globals.keyListeners;
  });

  it('injects exactly one @media (prefers-reduced-motion: reduce) block in the shared stylesheet reducing durations and iterations to near zero', () => {
    ensureGlobalNeoKantoStyles();
    ensureGlobalNeoKantoStyles();

    const styleNodes = doc.head.querySelectorAll('#global-neo-kanto-styles');
    expect(styleNodes).toHaveLength(1);

    const mediaBlocks = extractMediaBlocks(styleNodes[0].textContent);
    const reducedBlocks = mediaBlocks.filter((m) =>
      /prefers-reduced-motion\s*:\s*reduce/i.test(m.query)
    );
    expect(reducedBlocks).toHaveLength(1);

    const rules = parseTopLevelRules(reducedBlocks[0].body);
    expect(rules).toHaveLength(1);

    const selectors = rules[0].selector.split(',').map((s) => s.trim());
    expect(selectors).toEqual(['*', '*::before', '*::after']);

    const decls = rules[0].declarations;
    expect(decls['animation-duration']).toBe('0.01ms !important');
    expect(decls['animation-iteration-count']).toBe('1 !important');
    expect(decls['transition-duration']).toBe('0.01ms !important');
  });

  it('has zero !important animation/transition overrides outside the reduced-motion rule across all src/ui files and index.html', () => {
    const filesToScan = [...walkFiles(UI_DIR), INDEX_HTML];
    const hits: ImportantMotionHit[] = [];
    for (const filePath of filesToScan) {
      const src = fs.readFileSync(filePath, 'utf8');
      hits.push(...findImportantMotionDeclarations(src, path.relative(REPO_ROOT, filePath)));
    }
    expect(hits).toEqual([]);
  });

  it.each(UI_STYLESHEET_INJECTORS.map((s) => [s.name, s.inject] as const))(
    'stylesheet %s has no !important motion overrides and leaves no content keyframe ending at opacity: 0',
    (name, inject) => {
      const css = inject();
      expect(css.length, `${name} should produce CSS`).toBeGreaterThan(0);

      // No !important motion declaration outside the global reduced-motion rule
      if (name !== 'globalNeoKantoStyles') {
        expect(findImportantMotionDeclarations(css, name)).toEqual([]);
      }

      // Every @keyframes block (except decorative/phase-transient allowlist) must not end hidden at opacity: 0
      const keyframes = parseKeyframes(css);
      for (const [kfName, kfRules] of keyframes.entries()) {
        if (ALLOWED_ZERO_END_KEYFRAMES.has(kfName)) continue;
        const endRule = kfRules.find((r) => /\b(?:100%|to)\b/.test(r.selector));
        if (!endRule) continue;
        const endOpacity = endRule.declarations['opacity'];
        expect(
          endOpacity,
          `${name} @keyframes ${kfName} must not end at opacity: 0`
        ).not.toMatch(/^0(?:\.0+)?$/);
      }
    }
  );

  it('finds no overlay element starting hidden at opacity: 0 waiting for an animation across all src/ui files and index.html', () => {
    const filesToScan = [...walkFiles(UI_DIR), INDEX_HTML];
    const unexpected: OpacityZeroHit[] = [];

    for (const filePath of filesToScan) {
      const rel = path.relative(REPO_ROOT, filePath);
      const src = fs.readFileSync(filePath, 'utf8');
      const hits = findRestingOpacityZeroHits(src, rel);
      for (const hit of hits) {
        const isAllowed = ALLOWED_RESTING_OPACITY_ZERO.some(
          (entry) => entry.file === hit.file && hit.enclosing.includes(entry.selector)
        );
        if (!isAllowed) unexpected.push(hit);
      }
    }

    expect(unexpected).toEqual([]);
  });

  it('keeps the title screen "PRESS ANY KEY OR CLICK TO START" prompt visible and functional under reduced motion (click & key)', async () => {
    ensureGlobalNeoKantoStyles();
    createMockContainer('modal-container', doc);

    // 1. Click path
    const titleClick = new TitleScreenUI('modal-container', null);
    titleClick.show();

    const gateEl = doc.getElementById('title-unlock-gate');
    const menuEl = doc.getElementById('title-main-menu');
    expect(gateEl).not.toBeNull();
    expect(gateEl!.textContent).toContain('PRESS ANY KEY OR CLICK TO START');
    expect(gateEl!.style.display).not.toBe('none');
    expect(gateEl!.style.opacity).not.toBe('0');
    expect(titleClick.isGateUnlocked()).toBe(false);

    // Verify crystalBlinkPrompt rests fully visible at 0% and 100%
    const titleCss = doc.getElementById('crystal-title-screen-styles')?.textContent ?? '';
    const titleKeyframes = parseKeyframes(titleCss);
    const blinkStops = titleKeyframes.get('crystalBlinkPrompt') ?? [];
    const restStop = blinkStops.find((r) => r.selector.includes('0%') && r.selector.includes('100%'));
    expect(restStop?.declarations['opacity']).toBe('1');
    expect(restStop?.declarations['transform']).toBe('scale(1)');

    gateEl!.click();
    await Promise.resolve();
    expect(titleClick.isGateUnlocked()).toBe(true);
    expect(menuEl!.style.display).not.toBe('none');
    titleClick.destroy();

    // 2. Keyboard path
    const titleKey = new TitleScreenUI('modal-container', null);
    titleKey.show();
    expect(titleKey.isGateUnlocked()).toBe(false);
    expect(keyListeners.length).toBeGreaterThan(0);

    for (const listener of [...keyListeners]) {
      listener({ code: 'Enter', key: 'Enter', preventDefault: () => {} });
    }
    await Promise.resolve();
    expect(titleKey.isGateUnlocked()).toBe(true);
    titleKey.destroy();
  });
});
