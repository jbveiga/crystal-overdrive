import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { MockDocument, MockElement } from './helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '..');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');

interface ParsedRule {
  selector: string;
  order: number;
  declarations: Record<string, string>;
  mediaQuery: string | null;
}

interface Specificity {
  ids: number;
  classes: number;
  types: number;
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

function parseRulesWithMedia(css: string): ParsedRule[] {
  const cleaned = stripCssComments(css);
  const rules: ParsedRule[] = [];
  let order = 0;

  const walk = (src: string, mediaQuery: string | null) => {
    let i = 0;
    while (i < src.length) {
      const openIdx = src.indexOf('{', i);
      if (openIdx === -1) break;

      const header = src.slice(i, openIdx).trim();
      let depth = 1;
      let j = openIdx + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === '{') depth++;
        else if (src[j] === '}') depth--;
        j++;
      }
      const body = src.slice(openIdx + 1, j - 1).trim();
      i = j;

      if (!header) continue;
      if (/^@media\b/i.test(header)) {
        const query = header.replace(/^@media\s*/i, '').trim();
        walk(body, query);
      } else if (header.startsWith('@')) {
        continue;
      } else {
        for (const singleSelector of header.split(',')) {
          const selector = singleSelector.trim();
          if (!selector) continue;
          rules.push({
            selector,
            order: order++,
            declarations: parseDeclarations(body),
            mediaQuery,
          });
        }
      }
    }
  };

  walk(cleaned, null);
  return rules;
}

function computeSpecificity(selector: string): Specificity {
  const ids = (selector.match(/#[a-zA-Z0-9_-]+/g) ?? []).length;
  const classes = (selector.match(/\.[a-zA-Z0-9_-]+/g) ?? []).length;
  const attrs = (selector.match(/\[[^\]]+\]/g) ?? []).length;
  const pseudoClasses = (selector.match(/(?<!:):[a-zA-Z-]+/g) ?? []).length;
  const stripped = selector
    .replace(/#[a-zA-Z0-9_-]+/g, '')
    .replace(/\.[a-zA-Z0-9_-]+/g, '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, '')
    .replace(/[>+~*]/g, ' ')
    .trim();
  const types = stripped ? stripped.split(/\s+/).filter(Boolean).length : 0;
  return { ids, classes: classes + attrs + pseudoClasses, types };
}

function compareSpecificity(a: Specificity, b: Specificity): number {
  if (a.ids !== b.ids) return a.ids - b.ids;
  if (a.classes !== b.classes) return a.classes - b.classes;
  return a.types - b.types;
}

function overridesRule(override: ParsedRule, base: ParsedRule): boolean {
  if (override.selector !== base.selector) return false;
  const cmp = compareSpecificity(
    computeSpecificity(override.selector),
    computeSpecificity(base.selector)
  );
  return cmp > 0 || (cmp === 0 && override.order > base.order);
}

function parseDurationMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/^(\d*\.?\d+)(ms|s)$/i);
  if (!match) return null;
  const num = Number(match[1]);
  return match[2].toLowerCase() === 's' ? num * 1000 : num;
}

function isAnimationStopped(decls: Record<string, string>): boolean {
  const anim = decls['animation']?.toLowerCase();
  const animName = decls['animation-name']?.toLowerCase();
  const iterCount = decls['animation-iteration-count']?.toLowerCase();
  const durMs = parseDurationMs(decls['animation-duration']);

  return (
    anim === 'none' ||
    animName === 'none' ||
    iterCount === '1' ||
    (durMs !== null && durMs <= 0.01)
  );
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

function attachDomClassAndParentHelpers(el: MockElement): void {
  const classes = new Set(el.className.split(/\s+/).filter(Boolean));
  Object.defineProperty(el, 'classList', {
    configurable: true,
    value: {
      add: (...names: string[]) => {
        for (const n of names) classes.add(n);
        el.className = Array.from(classes).join(' ');
      },
      remove: (...names: string[]) => {
        for (const n of names) classes.delete(n);
        el.className = Array.from(classes).join(' ');
      },
      contains: (name: string) => classes.has(name),
    },
  });
  Object.defineProperty(el, 'parentNode', {
    configurable: true,
    get: () => el.parent,
  });
  Object.defineProperty(el, 'removeChild', {
    configurable: true,
    value: (child: MockElement) => {
      const idx = el.children.indexOf(child);
      if (idx >= 0) {
        el.children.splice(idx, 1);
        child.parent = null;
      }
      return child;
    },
  });
  for (const child of el.children) {
    attachDomClassAndParentHelpers(child);
  }
}

describe('index.html reduced-motion loader rules', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const styleBlocks = extractStyleBlocks(indexHtml);
  const allRules = styleBlocks.flatMap((css) => parseRulesWithMedia(css));
  const baseRules = allRules.filter(
    (r) => !(r.mediaQuery && /prefers-reduced-motion\s*:\s*reduce/i.test(r.mediaQuery))
  );
  const reducedRules = allRules.filter(
    (r) => r.mediaQuery !== null && /prefers-reduced-motion\s*:\s*reduce/i.test(r.mediaQuery)
  );

  it('defines a @media (prefers-reduced-motion: reduce) block in index.html without !important', () => {
    expect(styleBlocks.length).toBeGreaterThan(0);
    expect(reducedRules.length).toBeGreaterThan(0);

    for (const rule of reducedRules) {
      for (const [prop, val] of Object.entries(rule.declarations)) {
        expect(
          val,
          `${rule.selector} { ${prop}: ${val} } should not use !important`
        ).not.toMatch(/!important/i);
      }
    }
  });

  it('covers every infinite animation declaration in index.html with a reduced-motion rule that stops it', () => {
    const infiniteRules = baseRules.filter((r) => {
      const anim = r.declarations['animation'] ?? '';
      const iter = r.declarations['animation-iteration-count'] ?? '';
      return /\binfinite\b/i.test(anim) || /\binfinite\b/i.test(iter);
    });

    // Guard against vacuous passes and verify the known loader animations are present.
    expect(infiniteRules.map((r) => r.selector)).toEqual(
      expect.arrayContaining(['.loader-pokeball', '#loader-progress-fill'])
    );

    const coverageTable = infiniteRules.map((base) => {
      const covering = reducedRules.filter(
        (rr) => overridesRule(rr, base) && isAnimationStopped(rr.declarations)
      );
      return {
        selector: base.selector,
        animation: base.declarations['animation'] ?? base.declarations['animation-iteration-count'],
        coveredBy: covering.map((c) => c.declarations),
      };
    });

    for (const row of coverageTable) {
      expect(
        row.coveredBy.length,
        `Expected ${row.selector} (${row.animation}) to be stopped inside @media (prefers-reduced-motion: reduce)`
      ).toBeGreaterThan(0);
    }
  });

  it('shortens every transition in index.html under reduced motion while keeping the loader visible and fade intact', () => {
    const transitionRules = baseRules.filter((r) => 'transition' in r.declarations);
    expect(transitionRules.map((r) => r.selector)).toEqual(
      expect.arrayContaining(['#retro-loader', '#loader-progress-fill'])
    );

    for (const base of transitionRules) {
      const covering = reducedRules.filter((rr) => {
        if (!overridesRule(rr, base)) return false;
        const durMs = parseDurationMs(rr.declarations['transition-duration']);
        return durMs !== null && durMs > 0 && durMs <= 0.01;
      });
      expect(
        covering.length,
        `Expected ${base.selector} transition (${base.declarations['transition']}) to get a short transition-duration (<= 0.01ms) under reduced motion`
      ).toBeGreaterThan(0);
    }

    const loaderBase = baseRules.find((r) => r.selector === '#retro-loader');
    expect(loaderBase?.declarations['transition']).toMatch(/\bopacity\b/i);
    expect(loaderBase?.declarations['transition']).toMatch(/\bvisibility\b/i);
    expect(loaderBase?.declarations['opacity']).not.toBe('0');
    expect(loaderBase?.declarations['visibility']).not.toBe('hidden');
    expect(loaderBase?.declarations['display']).not.toBe('none');

    const loaderReduced = reducedRules.filter((r) => r.selector === '#retro-loader');
    for (const rr of loaderReduced) {
      expect(rr.declarations['transition']).not.toBe('none');
      expect(rr.declarations['opacity']).not.toBe('0');
      expect(rr.declarations['visibility']).not.toBe('hidden');
      expect(rr.declarations['display']).not.toBe('none');
    }
  });

  it('keeps #retro-loader visible until dismissLoader() adds .loaded and removes it after the fade window', () => {
    vi.useFakeTimers();

    const loaderMatch = indexHtml.match(/<div\s+id="retro-loader"[\s\S]*?(?=\s*<script>)/i);
    expect(loaderMatch).not.toBeNull();

    const doc = new MockDocument();
    doc.body.innerHTML = loaderMatch![0];
    attachDomClassAndParentHelpers(doc.body);

    const scripts = extractInlineScripts(indexHtml);
    expect(scripts.length).toBeGreaterThan(0);

    const win: Record<string, unknown> = {};
    vm.runInNewContext(scripts.join('\n'), {
      window: win,
      document: doc,
      setTimeout,
      clearTimeout,
    });

    const loader = doc.getElementById('retro-loader') as MockElement & {
      classList: { contains: (name: string) => boolean };
    };
    const fill = doc.getElementById('loader-progress-fill')!;
    const status = doc.getElementById('loader-status-text')!;

    expect(loader).not.toBeNull();
    expect(fill).not.toBeNull();
    expect(status).not.toBeNull();
    expect(loader.classList.contains('loaded')).toBe(false);

    const updateLoaderProgress = win.updateLoaderProgress as (pct: number, label: string) => void;
    const dismissLoader = win.dismissLoader as () => void;

    updateLoaderProgress(65, 'Loading tiles...');
    expect(fill.style.width).toBe('65%');
    expect(status.textContent).toBe('Loading tiles...');

    dismissLoader();
    expect(loader.classList.contains('loaded')).toBe(true);
    expect(doc.getElementById('retro-loader')).not.toBeNull();

    vi.advanceTimersByTime(459);
    expect(doc.getElementById('retro-loader')).not.toBeNull();

    vi.advanceTimersByTime(1);
    expect(doc.getElementById('retro-loader')).toBeNull();
  });
});
