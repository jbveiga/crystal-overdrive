import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MockDocument } from './helpers/MockDomEnv';
import { getOverworldHudTemplateHtml } from '../src/ui/OverworldHUDTemplate';

const REPO_ROOT = path.resolve(__dirname, '..');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');
const ALLOWED_TOUCH_ACTIONS = new Set(['none', 'manipulation']);

interface ParsedRule {
  selector: string;
  declarations: Record<string, string>;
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
    const val = part.slice(colonIdx + 1).trim().toLowerCase();
    if (prop) decls[prop] = val;
  }
  return decls;
}

function parseCssRules(html: string): ParsedRule[] {
  const rules: ParsedRule[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match: RegExpExecArray | null;
  while ((match = styleRe.exec(html)) !== null) {
    const css = stripCssComments(match[1]);
    let i = 0;
    while (i < css.length) {
      const openIdx = css.indexOf('{', i);
      if (openIdx === -1) break;
      const header = css.slice(i, openIdx).trim();
      let depth = 1;
      let j = openIdx + 1;
      while (j < css.length && depth > 0) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}') depth--;
        j++;
      }
      const body = css.slice(openIdx + 1, j - 1).trim();
      i = j;
      if (!header || header.startsWith('@')) continue;
      const declarations = parseDeclarations(body);
      for (const selector of header.split(',')) {
        const trimmed = selector.trim();
        if (trimmed) rules.push({ selector: trimmed, declarations });
      }
    }
  }
  return rules;
}

function getViewportTokens(html: string): Map<string, string> {
  const metaMatch = html.match(/<meta\b[^>]*\bname\s*=\s*["']viewport["'][^>]*>/i);
  expect(metaMatch, 'Expected <meta name="viewport"> in index.html').not.toBeNull();
  const contentMatch = metaMatch![0].match(/\bcontent\s*=\s*["']([^"']+)["']/i);
  expect(contentMatch, 'Expected content attribute on viewport meta').not.toBeNull();

  const tokens = new Map<string, string>();
  for (const raw of contentMatch![1].split(',')) {
    const eqIdx = raw.indexOf('=');
    if (eqIdx === -1) continue;
    const key = raw.slice(0, eqIdx).trim().toLowerCase();
    const value = raw.slice(eqIdx + 1).trim().toLowerCase();
    tokens.set(key, value);
  }
  return tokens;
}

describe('index.html viewport pinch-zoom & gameplay touch-action', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const cssRules = parseCssRules(indexHtml);

  it('allows pinch-zoom in the viewport meta while keeping device-width, initial-scale, and viewport-fit', () => {
    const tokens = getViewportTokens(indexHtml);

    expect(tokens.get('width')).toBe('device-width');
    expect(tokens.get('initial-scale')).toBe('1.0');
    expect(tokens.get('viewport-fit')).toBe('cover');
    expect(tokens.has('user-scalable')).toBe(false);
    expect(tokens.has('maximum-scale')).toBe(false);
    expect(indexHtml).not.toMatch(/user-scalable\s*=\s*(no|0)/i);
    expect(indexHtml).not.toMatch(/maximum-scale\s*=/i);
  });

  it('keeps a touch-action rule on the game canvas container, canvas element, and layout shell in index.html', () => {
    const expectedSelectors = [
      { selector: 'html', required: 'manipulation' },
      { selector: 'body', required: 'manipulation' },
      { selector: '#app-container', required: 'manipulation' },
      { selector: '#canvas-container', required: 'none' },
      { selector: '#canvas-container canvas', required: 'none' },
    ];

    for (const { selector, required } of expectedSelectors) {
      const matching = cssRules.filter(
        (r) => r.selector === selector && 'touch-action' in r.declarations
      );
      expect(
        matching.length,
        `Expected ${selector} in index.html to declare touch-action`
      ).toBeGreaterThan(0);
      const effective = matching[matching.length - 1].declarations['touch-action'];
      expect(
        ALLOWED_TOUCH_ACTIONS.has(effective),
        `Expected ${selector} touch-action to be none or manipulation, got "${effective}"`
      ).toBe(true);
      expect(effective).toBe(required);
    }
  });

  it('carries touch-action: none and pointer-events: auto on every virtual gameplay touch control', () => {
    const doc = new MockDocument();
    doc.body.innerHTML = getOverworldHudTemplateHtml();

    const touchControls = [
      { id: 'virtual-dpad-base', label: 'D-pad base' },
      { id: 'virtual-btn-b', label: 'B button' },
      { id: 'virtual-btn-a', label: 'A button' },
    ];

    for (const { id, label } of touchControls) {
      const el = doc.getElementById(id);
      expect(el, `Expected ${label} (#${id}) to render in OverworldHUDTemplate`).not.toBeNull();
      const styleDecls = parseDeclarations(el!.getAttribute('style') ?? '');
      const touchAction = styleDecls['touch-action'];
      expect(
        touchAction,
        `Expected ${label} (#${id}) to declare inline touch-action`
      ).toBeDefined();
      expect(
        ALLOWED_TOUCH_ACTIONS.has(touchAction),
        `Expected ${label} (#${id}) touch-action to be none or manipulation, got "${touchAction}"`
      ).toBe(true);
      expect(touchAction).toBe('none');
      expect(styleDecls['pointer-events']).toBe('auto');
    }
  });
});
