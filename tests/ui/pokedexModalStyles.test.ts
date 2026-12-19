import { describe, it, expect, beforeEach } from 'vitest';
import ts from 'typescript';
import { PokedexModalRenderer } from '../../src/ui/start-menu/PokedexModalRenderer';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
} from '../helpers/MockDomEnv';
import { listTsFilesRecursive, readRepoFile } from '../helpers/SourceInspector';

/**
 * Known style-constant placeholder files tracked for follow-up remediation.
 * The next task (TrainerCardAndSaveRenderer.ts) should empty this list.
 */
const KNOWN_STYLE_PLACEHOLDER_FILES = new Set<string>([
  'src/ui/start-menu/TrainerCardAndSaveRenderer.ts',
]);

const FILTER_BUTTONS = [
  { id: '#dex-filter-all', filter: 'ALL' },
  { id: '#dex-filter-johto', filter: 'JOHTO' },
  { id: '#dex-filter-kanto', filter: 'KANTO' },
  { id: '#dex-filter-caught', filter: 'CAUGHT' },
  { id: '#dex-filter-seen', filter: 'SEEN' },
  { id: '#dex-filter-habitat', filter: 'HABITAT' },
] as const;

const STAT_IDS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;

function collectElements(root: MockElement): MockElement[] {
  const result: MockElement[] = [root];
  for (const child of root.children) {
    result.push(...collectElements(child));
  }
  return result;
}

function parseCssDeclarations(cssText: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const decl of cssText.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

interface ParsedTag {
  tag: string;
  id: string;
  styleRaw: string;
  styles: Record<string, string>;
}

/**
 * Quote-aware HTML start-tag scanner.
 * Needed because MockElement.innerHTML splits attributes at embedded single quotes
 * inside double-quoted style="..." values (e.g. font-family: 'Space Mono').
 */
function parseStartTags(html: string): ParsedTag[] {
  const tags: ParsedTag[] = [];
  const tagRegex = /<([a-z0-9]+)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(html)) !== null) {
    const tag = tagMatch[1].toLowerCase();
    const attrsStr = tagMatch[2];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(attrsStr)) !== null) {
      attrs[attrMatch[1].toLowerCase()] = attrMatch[2] ?? attrMatch[3] ?? '';
    }
    const styleRaw = attrs['style'] ?? '';
    tags.push({
      tag,
      id: attrs['id'] ?? '',
      styleRaw,
      styles: parseCssDeclarations(styleRaw),
    });
  }
  return tags;
}

function parseFontSizePx(rawFontSize: string | undefined): number | null {
  if (!rawFontSize) return null;
  const match = rawFontSize.match(/([\d.]+)px/i);
  return match ? Number(match[1]) : null;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function findPlaceholderStyleLiterals(sourceText: string, filePath: string): string[] {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
  const hits: string[] = [];

  function unwrapExpr(expr: ts.Expression): ts.Expression {
    let curr = expr;
    while (
      ts.isAsExpression(curr) ||
      ts.isSatisfiesExpression(curr) ||
      ts.isParenthesizedExpression(curr) ||
      ts.isTypeAssertionExpression(curr)
    ) {
      curr = curr.expression;
    }
    return curr;
  }

  function visit(node: ts.Node): void {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrapExpr(node.initializer);
      if (ts.isObjectLiteralExpression(init)) {
        const objName = ts.isIdentifier(node.name) ? node.name.text : '<object>';
        for (const prop of init.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const propInit = unwrapExpr(prop.initializer);
          if (ts.isStringLiteral(propInit) && /^\$\{[^}]+\}$/.test(propInit.text)) {
            const propName = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)
              ? prop.name.text
              : prop.name.getText(sourceFile);
            const { line } = sourceFile.getLineAndCharacterOfPosition(propInit.getStart(sourceFile));
            hits.push(`${filePath}:${line + 1} (${objName}.${propName} = "${propInit.text}")`);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return hits;
}

describe('PokedexModalRenderer — Restored Style Constants & UI Placeholder Scan', () => {
  let doc: MockDocument;
  let pokedexModal: MockElement;
  let menuPanel: MockElement;
  let renderer: PokedexModalRenderer;

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;

    pokedexModal = doc.createElement('div');
    pokedexModal.id = 'pokedex-modal';
    menuPanel = doc.createElement('div');
    menuPanel.id = 'start-menu-panel';
    doc.body.appendChild(pokedexModal);
    doc.body.appendChild(menuPanel);
    doc.register(pokedexModal);
    doc.register(menuPanel);

    const caughtSet = new Set(['cyndaquil', 'pidgey', 'bellsprout']);
    const seenSet = new Set(['cyndaquil', 'pidgey', 'bellsprout', 'chikorita', 'totodile', 'sentret']);

    renderer = new PokedexModalRenderer(
      pokedexModal as unknown as HTMLDivElement,
      menuPanel as unknown as HTMLDivElement,
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 14500,
        getBadges: () => ['zephyr', 'hive'],
        getPartyCount: () => 3,
        getCaughtCount: () => caughtSet.size,
        getCaughtSpeciesIds: () => caughtSet,
        getSeenSpeciesIds: () => seenSet,
        getKeyItems: () => ['POKéGEAR'],
        getPlayTimeSeconds: () => 3725,
        getMapName: () => 'Azalea Town',
      },
      {
        onOpenParty: () => {},
        onOpenBag: () => {},
        onOpenPokegear: () => {},
        onSaveGame: async () => {},
      },
      () => {
        menuPanel.style.display = 'none';
      },
      () => {
        pokedexModal.style.display = 'none';
        menuPanel.style.display = 'none';
      }
    );
  });

  it('renders no unresolved ${ placeholders in any style attribute on initial render and after cycling species', () => {
    renderer.openPokedex();

    const checkNoPlaceholderStyles = (context: string) => {
      const tags = parseStartTags(pokedexModal.innerHTML);
      const htmlStyleAttrs = tags.map((t) => t.styleRaw).filter((s) => s.length > 0);
      expect(htmlStyleAttrs.length, `${context}: expected rendered style attributes`).toBeGreaterThan(20);
      const badHtmlAttrs = htmlStyleAttrs.filter((attr) => attr.includes('${'));
      expect(badHtmlAttrs, `${context}: raw HTML style attrs with \${`).toEqual([]);

      const allElements = collectElements(pokedexModal);
      const badElAttrs = allElements
        .map((el) => ({ id: el.id, tag: el.tagName, attr: el.getAttribute('style') || '', cssText: el.style.cssText || '' }))
        .filter((item) => item.attr.includes('${') || item.cssText.includes('${'));
      expect(badElAttrs, `${context}: element style attrs with \${`).toEqual([]);
    };

    checkNoPlaceholderStyles('initial caught species (cyndaquil)');

    const nextBtn = pokedexModal.querySelector('#dex-next-btn');
    const prevBtn = pokedexModal.querySelector('#dex-prev-btn');
    expect(nextBtn).not.toBeNull();
    expect(prevBtn).not.toBeNull();

    nextBtn!.click();
    checkNoPlaceholderStyles('after clicking NEXT');

    prevBtn!.click();
    checkNoPlaceholderStyles('after clicking PREV');
  });

  it('gives every filter chip, PREV, and NEXT real background, >=11px font, and >=4.5:1 contrast across all filter clicks', () => {
    renderer.openPokedex();

    const tags = parseStartTags(pokedexModal.innerHTML);
    const byId = new Map(tags.filter((t) => t.id).map((t) => [t.id, t]));

    for (const id of ['dex-prev-btn', 'dex-next-btn'] as const) {
      const parsed = byId.get(id);
      expect(parsed, `missing #${id} in rendered HTML`).toBeDefined();
      expect(parsed!.styles['background'], `#${id} background`).toBe('#080E1D');
      expect(parsed!.styles['color'], `#${id} color`).toBe('#F6F8F3');
      expect(parseFontSizePx(parsed!.styles['font-size']), `#${id} font-size`).toBeGreaterThanOrEqual(11);
      expect(parsed!.styles['cursor'], `#${id} cursor`).toBe('pointer');
      expect(contrastRatio(parsed!.styles['color'], parsed!.styles['background']), `#${id} contrast`).toBeGreaterThanOrEqual(4.5);
      expect(parsed!.styleRaw).not.toContain('${');
    }

    // Initial render check for every filter chip before any click
    for (const chipEntry of FILTER_BUTTONS) {
      const parsed = byId.get(chipEntry.id.slice(1));
      expect(parsed, `missing ${chipEntry.id} in rendered HTML`).toBeDefined();
      const isActive = chipEntry.filter === 'ALL';
      const expectedBg = isActive ? '#FFD028' : '#151B2B';
      const expectedFg = isActive ? '#0D1322' : '#94A3B8';
      expect(parsed!.styles['background'], `${chipEntry.id} initial background`).toBe(expectedBg);
      expect(parsed!.styles['color'], `${chipEntry.id} initial color`).toBe(expectedFg);
      expect(parseFontSizePx(parsed!.styles['font-size']), `${chipEntry.id} initial font-size`).toBeGreaterThanOrEqual(11);
      expect(parsed!.styles['cursor'], `${chipEntry.id} initial cursor`).toBe('pointer');
      expect(parsed!.styleRaw).not.toContain('${');
    }

    // Click every filter chip in turn and verify live style.cssText updates on all 6 chips
    for (const activeEntry of FILTER_BUTTONS) {
      const targetBtn = pokedexModal.querySelector(activeEntry.id);
      expect(targetBtn, `missing ${activeEntry.id}`).not.toBeNull();
      targetBtn!.click();

      for (const chipEntry of FILTER_BUTTONS) {
        const chip = pokedexModal.querySelector(chipEntry.id)!;
        const isActive = chipEntry.filter === activeEntry.filter;
        const expectedBg = isActive ? '#FFD028' : '#151B2B';
        const expectedFg = isActive ? '#0D1322' : '#94A3B8';

        expect(chip.style.background, `${chipEntry.id} when ${activeEntry.filter} active`).toBe(expectedBg);
        expect(chip.style.color, `${chipEntry.id} color when ${activeEntry.filter} active`).toBe(expectedFg);
        expect(parseFontSizePx(chip.style.fontSize), `${chipEntry.id} font-size when ${activeEntry.filter} active`).toBeGreaterThanOrEqual(11);
        expect(chip.style.cursor, `${chipEntry.id} cursor`).toBe('pointer');
        expect(chip.style.cssText || '').not.toContain('${');
        expect(contrastRatio(chip.style.color, chip.style.background), `${chipEntry.id} contrast`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('styles all 6 base stat rows and all 3 vitals cards with layout, >=11px text, and >=4.5:1 contrast', () => {
    renderer.openPokedex();

    const tags = parseStartTags(pokedexModal.innerHTML);
    const byId = new Map(tags.filter((t) => t.id).map((t) => [t.id, t]));

    for (const stat of STAT_IDS) {
      const parsed = byId.get(`dex-val-${stat}`);
      expect(parsed, `missing #dex-val-${stat}`).toBeDefined();
      expect(parsed!.styles['font-size'], `#dex-val-${stat} font-size`).toBe('11px');
      expect(parsed!.styles['color'], `#dex-val-${stat} color`).toBe('#DDE2F7');
      expect(contrastRatio(parsed!.styles['color'], '#080E1D')).toBeGreaterThanOrEqual(4.5);
      expect(parsed!.styleRaw).not.toContain('${');
    }

    const statRows = tags.filter(
      (t) =>
        t.tag === 'div' &&
        t.styles['display'] === 'flex' &&
        t.styles['align-items'] === 'center' &&
        t.styles['justify-content'] === 'space-between' &&
        t.styles['gap'] === '8px'
    );
    expect(statRows.length).toBe(6);

    const statLabels = tags.filter(
      (t) =>
        t.tag === 'span' &&
        t.styles['font-size'] === '11px' &&
        t.styles['font-weight'] === '700' &&
        t.styles['color'] === '#DDE2F7' &&
        t.styles['width'] === '44px'
    );
    expect(statLabels.length).toBe(6);
    for (const lbl of statLabels) {
      expect(contrastRatio(lbl.styles['color'], '#080E1D')).toBeGreaterThanOrEqual(4.5);
    }

    const statTracks = tags.filter(
      (t) =>
        t.tag === 'div' &&
        t.styles['flex'] === '1' &&
        t.styles['height'] === '6px' &&
        t.styles['background'] === '#141E33'
    );
    expect(statTracks.length).toBe(6);

    const vitalsCards = tags.filter(
      (t) =>
        t.tag === 'div' &&
        t.styles['background'] === '#080E1D' &&
        t.styles['padding'] === '6px' &&
        t.styles['text-align'] === 'center'
    );
    expect(vitalsCards.length).toBe(3);

    const vitalsLabels = tags.filter(
      (t) =>
        t.tag === 'div' &&
        t.styles['font-size'] === '11px' &&
        t.styles['color'] === '#94A3B8' &&
        t.styles['font-weight'] === '700'
    );
    expect(vitalsLabels.length).toBe(3);
    for (const lbl of vitalsLabels) {
      expect(contrastRatio(lbl.styles['color'], '#080E1D')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('universal src/ui scan: no style-constant object literal holds a literal "${...}" placeholder', () => {
    const uiFiles = listTsFilesRecursive('src/ui');
    expect(uiFiles.length).toBeGreaterThan(20);

    const unexpectedHits: string[] = [];
    const seenKnownHits = new Set<string>();

    for (const relPath of uiFiles) {
      const normalized = relPath.replace(/\\/g, '/');
      const hits = findPlaceholderStyleLiterals(readRepoFile(relPath), normalized);
      if (hits.length > 0) {
        if (KNOWN_STYLE_PLACEHOLDER_FILES.has(normalized)) {
          seenKnownHits.add(normalized);
        } else {
          unexpectedHits.push(...hits);
        }
      }
    }

    expect(unexpectedHits, 'Unexpected placeholder style literals found under src/ui').toEqual([]);
    expect(
      [...KNOWN_STYLE_PLACEHOLDER_FILES].filter((f) => !seenKnownHits.has(f)),
      'Known placeholder file was fixed — remove it from KNOWN_STYLE_PLACEHOLDER_FILES'
    ).toEqual([]);
  });
});
