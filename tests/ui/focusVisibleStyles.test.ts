import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ensureGlobalNeoKantoStyles } from '../../src/ui/styles/globalNeoKantoStyles';
import { NamingModalUI } from '../../src/ui/NamingModalUI';
import { PokedexModalRenderer } from '../../src/ui/start-menu/PokedexModalRenderer';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_DIR = path.join(REPO_ROOT, 'src/ui');
const INDEX_HTML = path.join(REPO_ROOT, 'index.html');
const FOCUS_VISIBLE_SELECTORS = ['button', 'input', 'select', 'textarea', 'a', '[tabindex]'] as const;
const OUTLINE_SUPPRESSION_RE = /\boutline\s*:\s*(?:none|0(?:[a-z%]+)?)\b(?:\s*!important)?/gi;

interface CssRule {
  selectors: string[];
  declarations: Record<string, string>;
}

interface OutlineViolation {
  file: string;
  line: number;
  snippet: string;
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseCssRules(css: string): CssRule[] {
  const cleaned = stripCssComments(css);
  const rules: CssRule[] = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(cleaned)) !== null) {
    const selectorRaw = match[1].trim();
    const bodyRaw = match[2].trim();
    if (!selectorRaw || selectorRaw.startsWith('@')) continue;

    const declarations: Record<string, string> = {};
    for (const part of bodyRaw.split(';')) {
      const colonIdx = part.indexOf(':');
      if (colonIdx <= 0) continue;
      const prop = part.slice(0, colonIdx).trim().toLowerCase();
      const val = part.slice(colonIdx + 1).trim();
      if (prop) declarations[prop] = val;
    }

    rules.push({
      selectors: selectorRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      declarations,
    });
  }
  return rules;
}

function findEnclosingBlock(source: string, index: number): { selector: string; body: string } | null {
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
  if (openIdx === -1) return null;

  depth = 0;
  let closeIdx = -1;
  for (let i = openIdx + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      if (depth === 0) {
        closeIdx = i;
        break;
      }
      depth--;
    }
  }
  if (closeIdx === -1) return null;

  let headerStart = openIdx - 1;
  while (headerStart >= 0 && !'}{;>`'.includes(source[headerStart])) {
    headerStart--;
  }
  const selector = source.slice(headerStart + 1, openIdx).trim();
  const body = source.slice(openIdx + 1, closeIdx);
  return { selector, body };
}

function hasFocusVisibleReplacement(source: string, matchIndex: number): boolean {
  const block = findEnclosingBlock(source, matchIndex);
  if (!block) return false;
  // Inline style attribute inside a JS/HTML snippet has no selector to attach :focus-visible
  if (/\bstyle\s*=/i.test(block.selector)) return false;

  // Selector explicitly limits suppression to non-focus-visible states (e.g. :focus:not(:focus-visible))
  if (/:not\(\s*:focus-visible\s*\)/i.test(block.selector)) return true;

  // Nested &:focus-visible replacement inside the exact same CSS rule block
  const nestedMatch = block.body.match(/&:focus-visible\s*\{([^}]*)\}/i);
  if (nestedMatch) {
    const nestedBody = nestedMatch[1];
    const setsVisibleOutline =
      /\boutline\s*:\s*(?!none\b|0(?:[a-z%]+)?\b)[^;]+/i.test(nestedBody) ||
      /\bbox-shadow\s*:\s*(?!none\b)[^;]+/i.test(nestedBody);
    if (setsVisibleOutline) return true;
  }

  return false;
}

function findOutlineViolations(source: string, fileLabel: string): OutlineViolation[] {
  const violations: OutlineViolation[] = [];
  const regex = new RegExp(OUTLINE_SUPPRESSION_RE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    const idx = match.index;
    const line = source.slice(0, idx).split('\n').length;
    if (hasFocusVisibleReplacement(source, idx)) continue;
    const lineText = source.split('\n')[line - 1]?.trim() ?? match[0];
    violations.push({ file: fileLabel, line, snippet: lineText });
  }
  return violations;
}

function extractRawStyleAttr(html: string, id: string): string | null {
  const tagRe = new RegExp(`<([a-z0-9-]+)[^>]*\\bid="${id}"[^>]*>`, 'i');
  const tagMatch = html.match(tagRe);
  if (!tagMatch) return null;
  const styleMatch = tagMatch[0].match(/\bstyle="([^"]*)"/i);
  return styleMatch ? styleMatch[1] : '';
}

function parseInlineDecls(styleRaw: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const part of styleRaw.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    decls[part.slice(0, colonIdx).trim().toLowerCase()] = part.slice(colonIdx + 1).trim();
  }
  return decls;
}

describe('Global :focus-visible outline & outline suppression guard', () => {
  let doc: MockDocument;

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;
  });

  it('injects the global :focus-visible rule once into document.head covering every interactive selector', () => {
    ensureGlobalNeoKantoStyles();
    ensureGlobalNeoKantoStyles();

    const styleNodes = doc.head.querySelectorAll('#global-neo-kanto-styles');
    expect(styleNodes).toHaveLength(1);

    const injectedCss = styleNodes[0].textContent;
    const rules = parseCssRules(injectedCss);

    const townMapSrc = fs.readFileSync(
      path.join(UI_DIR, 'town-map/TownMapStylesAndInspectorRenderer.ts'),
      'utf8'
    );
    expect(townMapSrc).toContain('outline: 2px solid #FFD028');

    const matchingRules = rules.filter((rule) =>
      FOCUS_VISIBLE_SELECTORS.every((sel) => rule.selectors.includes(`${sel}:focus-visible`))
    );
    expect(matchingRules).toHaveLength(1);

    const focusRule = matchingRules[0];
    for (const sel of FOCUS_VISIBLE_SELECTORS) {
      expect(focusRule.selectors, `missing ${sel}:focus-visible`).toContain(`${sel}:focus-visible`);
    }
    expect(focusRule.declarations['outline']).toBe('2px solid #FFD028');
    expect(focusRule.declarations['outline-offset']).toBe('2px');
  });

  it.each([
    ['inline style outline: none', '<input style="outline: none; border: none;" />', 1],
    ['inline style outline: 0', '<button style="outline:0;">OK</button>', 1],
    ['CSS rule outline: none without :focus-visible', 'input { outline: none; color: #fff; }', 1],
    ['CSS rule outline: 0px without :focus-visible', 'select { outline: 0px !important; }', 1],
    [':focus-visible rule suppressing outline without replacement', 'button:focus-visible { outline: none; }', 1],
    [':not(:focus-visible) suppression rule', 'button:focus:not(:focus-visible) { outline: none; }', 0],
    ['nested &:focus-visible replacement in same rule', 'input { outline: none; &:focus-visible { outline: 2px solid #FFD028; } }', 0],
  ])('outline scanner handles: %s', (_label, sample, expectedCount) => {
    expect(findOutlineViolations(sample, 'sample.css')).toHaveLength(expectedCount);
  });

  it('finds zero outline: none / outline: 0 declarations without :focus-visible replacement across all src/ui files and index.html', () => {
    const filesToScan = [...walkFiles(UI_DIR), INDEX_HTML];
    const relPaths = filesToScan.map((f) => path.relative(REPO_ROOT, f));

    expect(relPaths).toContain('src/ui/NamingModalUI.ts');
    expect(relPaths).toContain('src/ui/start-menu/PokedexModalRenderer.ts');
    expect(relPaths).toContain('src/ui/styles/globalNeoKantoStyles.ts');
    expect(relPaths).toContain('index.html');

    const violations: OutlineViolation[] = [];
    for (const filePath of filesToScan) {
      const content = fs.readFileSync(filePath, 'utf8');
      violations.push(...findOutlineViolations(content, path.relative(REPO_ROOT, filePath)));
    }

    expect(violations).toEqual([]);
  });

  it('renders NamingModalUI #rival-name-input without outline: none while preserving styling and input handling', () => {
    const container = createMockContainer('overworld-hud-container', doc);
    const modal = new NamingModalUI('overworld-hud-container');
    modal.open({ defaultName: 'SILVER', onConfirm: () => {} });

    const rawStyle = extractRawStyleAttr(container.innerHTML, 'rival-name-input');
    expect(rawStyle).not.toBeNull();
    expect(rawStyle!).not.toMatch(OUTLINE_SUPPRESSION_RE);

    const decls = parseInlineDecls(rawStyle!);
    expect(decls['font-size']).toBe('16px');
    expect(decls['border']).toBe('none');

    const inputEl = container.querySelector('#rival-name-input') as MockElement | null;
    expect(inputEl).not.toBeNull();
    expect(inputEl!.getAttribute('inputmode')).toBe('text');

    inputEl!.dispatchInput('kamon');
    expect(inputEl!.value).toBe('KAMON');
  });

  it('renders PokedexModalRenderer #dex-search-input and #dex-sort-select without outline: none while preserving styling and controls', () => {
    const pokedexModal = createMockContainer('pokedex-modal', doc);
    const menuPanel = createMockContainer('start-menu-panel', doc);
    const caughtSet = new Set(['cyndaquil', 'pidgey']);
    const seenSet = new Set(['cyndaquil', 'pidgey', 'chikorita']);

    const renderer = new PokedexModalRenderer(
      pokedexModal as unknown as HTMLDivElement,
      menuPanel as unknown as HTMLDivElement,
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 5000,
        getBadges: () => ['zephyr'],
        getPartyCount: () => 2,
        getCaughtCount: () => caughtSet.size,
        getCaughtSpeciesIds: () => caughtSet,
        getSeenSpeciesIds: () => seenSet,
        getKeyItems: () => ['POKéGEAR'],
        getPlayTimeSeconds: () => 1200,
        getMapName: () => 'Violet City',
      },
      {
        onOpenParty: () => {},
        onOpenBag: () => {},
        onOpenPokegear: () => {},
        onSaveGame: async () => {},
      },
      () => {},
      () => {}
    );

    renderer.openPokedex();

    const controls = [
      {
        id: 'dex-search-input',
        expected: {
          background: '#080E1D',
          border: '1px solid #22324F',
          'font-size': '16px',
          color: '#F6F8F3',
        },
      },
      {
        id: 'dex-sort-select',
        expected: {
          background: '#080E1D',
          border: '1px solid #22324F',
          color: '#FFD028',
          cursor: 'pointer',
        },
      },
    ];

    for (const control of controls) {
      const rawStyle = extractRawStyleAttr(pokedexModal.innerHTML, control.id);
      expect(rawStyle, `missing #${control.id}`).not.toBeNull();
      expect(rawStyle!, `#${control.id} must not suppress outline`).not.toMatch(OUTLINE_SUPPRESSION_RE);

      const decls = parseInlineDecls(rawStyle!);
      for (const [prop, value] of Object.entries(control.expected)) {
        expect(decls[prop], `#${control.id} ${prop}`).toBe(value);
      }
    }

    const searchInput = pokedexModal.querySelector('#dex-search-input');
    const sortSelect = pokedexModal.querySelector('#dex-sort-select');
    expect(searchInput).not.toBeNull();
    expect(sortSelect).not.toBeNull();

    searchInput!.dispatchInput('cynda');
    expect(pokedexModal.querySelector('#dex-roster-count')?.textContent).toBe('1');

    searchInput!.dispatchInput('');
    sortSelect!.dispatchChange('name');
    expect(pokedexModal.querySelector('#dex-roster-count')?.textContent).toBe('251');
  });
});
