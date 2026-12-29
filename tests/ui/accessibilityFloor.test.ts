import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { prefersReducedMotion } from '../../src/render/reducedMotion';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_ROOT = path.join(REPO_ROOT, 'src/ui');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');

type RGBA = [number, number, number, number];

function walkUiFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkUiFiles(full, out);
    else if (/\.(ts|js|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function parseColor(raw: string): RGBA | null {
  const s = raw.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  if (s === 'transparent' || s === 'inherit' || s === 'currentcolor' || s === 'none') return null;

  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) {
    return [
      parseInt(m[1][0] + m[1][0], 16),
      parseInt(m[1][1] + m[1][1], 16),
      parseInt(m[1][2] + m[1][2], 16),
      1,
    ];
  }
  m = s.match(/^#([0-9a-f]{6})$/);
  if (m) {
    return [
      parseInt(m[1].slice(0, 2), 16),
      parseInt(m[1].slice(2, 4), 16),
      parseInt(m[1].slice(4, 6), 16),
      1,
    ];
  }
  m = s.match(/^#([0-9a-f]{8})$/);
  if (m) {
    return [
      parseInt(m[1].slice(0, 2), 16),
      parseInt(m[1].slice(2, 4), 16),
      parseInt(m[1].slice(4, 6), 16),
      parseInt(m[1].slice(6, 8), 16) / 255,
    ];
  }
  m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (m) {
    return [
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      m[4] === undefined ? 1 : Number(m[4]),
    ];
  }
  return null;
}

function alphaBlend(fg: RGBA, bg: RGBA): RGBA {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
    1,
  ];
}

function relativeLuminance([r, g, b]: RGBA): number {
  const toLinear = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fg: RGBA, bg: RGBA): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseDeclarations(body: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const part of body.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (prop && val) decls[prop] = val;
  }
  return decls;
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

const DEFAULT_DARK_BG: RGBA = [13, 19, 34, 1]; // #0D1322 Neo-Kanto canvas

interface ContrastFailure {
  file: string;
  where: string;
  fg: string;
  bg: string;
  ratio: number;
}

function collectFontSizeFailures(files: string[]): Array<{ file: string; line: number; px: number; snippet: string }> {
  const failures: Array<{ file: string; line: number; px: number; snippet: string }> = [];
  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((lineText, idx) => {
      const cssRe = /font-size\s*:\s*(\d+(?:\.\d+)?)px/gi;
      let m: RegExpExecArray | null;
      while ((m = cssRe.exec(lineText)) !== null) {
        const px = Number(m[1]);
        if (px < 11) failures.push({ file: rel, line: idx + 1, px, snippet: lineText.trim().slice(0, 120) });
      }
      const jsRe = /fontSize\s*[:=]\s*['"](\d+(?:\.\d+)?)px['"]/gi;
      while ((m = jsRe.exec(lineText)) !== null) {
        const px = Number(m[1]);
        if (px < 11) failures.push({ file: rel, line: idx + 1, px, snippet: lineText.trim().slice(0, 120) });
      }
    });
  }
  return failures;
}

function collectContrastFailures(files: string[]): ContrastFailure[] {
  const failures: ContrastFailure[] = [];

  const checkDecls = (decls: Record<string, string>, rel: string, where: string, fallbackBg: RGBA) => {
    const fgRaw = decls['color'];
    const bgRaw = decls['background-color'] || decls['background'];
    if (!fgRaw || !bgRaw) return;
    if (bgRaw.includes('gradient') || bgRaw.includes('${') || fgRaw.includes('${')) return;
    const fg = parseColor(fgRaw);
    const bg = parseColor(bgRaw.split(/\s+/)[0]);
    if (!fg || !bg) return;
    const effectiveBg = bg[3] < 1 ? alphaBlend(bg, fallbackBg) : bg;
    const effectiveFg = fg[3] < 1 ? alphaBlend(fg, effectiveBg) : fg;
    const ratio = contrastRatio(effectiveFg, effectiveBg);
    if (ratio < 4.5) {
      failures.push({ file: rel, where, fg: fgRaw, bg: bgRaw, ratio: Number(ratio.toFixed(2)) });
    }
  };

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    const txt = fs.readFileSync(file, 'utf8');

    // Inline style="..."
    const styleAttrRe = /style="([^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = styleAttrRe.exec(txt)) !== null) {
      checkDecls(parseDeclarations(m[1]), rel, `line:${lineNumberAt(txt, m.index)}`, DEFAULT_DARK_BG);
    }

    // JS style.cssText assignments
    const cssTextRe = /cssText\s*=\s*`([^`]+)`|cssText\s*=\s*'([^']+)'|cssText\s*=\s*"([^"]+)"/gi;
    while ((m = cssTextRe.exec(txt)) !== null) {
      checkDecls(parseDeclarations(m[1] || m[2] || m[3]), rel, `cssText:${lineNumberAt(txt, m.index)}`, DEFAULT_DARK_BG);
    }

    // CSS rule blocks in index.html and style modules
    if (file === INDEX_HTML_PATH || file.includes(`${path.sep}styles${path.sep}`) || file.includes('Styles')) {
      const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
      while ((m = ruleRe.exec(txt)) !== null) {
        const selector = m[1].trim().split(/\r?\n/).pop()?.trim() ?? '';
        if (
          !selector ||
          selector.startsWith('@') ||
          selector.includes('${') ||
          selector.includes('export ') ||
          selector.includes('function ')
        ) {
          continue;
        }
        checkDecls(parseDeclarations(m[2]), rel, `${selector} (L${lineNumberAt(txt, m.index)})`, DEFAULT_DARK_BG);
      }
    }
  }

  return failures;
}

describe('Accessibility floor (AGENTS.md 10.3): font size, contrast, and reduced motion', () => {
  const allUiFiles = [INDEX_HTML_PATH, ...walkUiFiles(UI_ROOT)];

  it('has zero font-size declarations below 11px across index.html and src/ui/', () => {
    const failures = collectFontSizeFailures(allUiFiles);
    expect(
      failures,
      failures.map((f) => `${f.file}:${f.line} (${f.px}px): ${f.snippet}`).join('\n')
    ).toEqual([]);
  });

  it('maintains >= 4.5:1 WCAG contrast on all explicit text/background pairs in index.html and src/ui/', () => {
    const failures = collectContrastFailures(allUiFiles);
    expect(
      failures,
      failures.map((f) => `${f.file} ${f.where}: fg=${f.fg} bg=${f.bg} (${f.ratio}:1)`).join('\n')
    ).toEqual([]);
  });

  it('covers CSS and JS-driven animations with prefers-reduced-motion checks', () => {
    const reducedMotionFiles = [
      'index.html',
      'src/ui/styles/globalNeoKantoStyles.ts',
      'src/ui/title/TitleScreenStyles.ts',
      'src/render/reducedMotion.ts',
      'src/render/BattleRenderer.ts',
      'src/render/BattlePokeballAndSwitchAnimations.ts',
      'src/render/OverworldParticleAndVfxPool.ts',
      'src/render/HealMachineEffect.ts',
      'src/ui/BattleHUD.ts',
    ];

    for (const rel of reducedMotionFiles) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      const hasCheck =
        /prefers-reduced-motion\s*:\s*reduce/i.test(content) ||
        /\bprefersReducedMotion\s*\(/.test(content);
      expect(hasCheck, `${rel} must honor prefers-reduced-motion`).toBe(true);
    }
  });

  describe('prefersReducedMotion helper behavior', () => {
    const origMatchMedia = (globalThis as { window?: { matchMedia?: unknown } }).window?.matchMedia;
    const origWindow = (globalThis as { window?: unknown }).window;

    afterEach(() => {
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window: { matchMedia?: unknown } }).window.matchMedia = origMatchMedia;
      }
    });

    it('returns true/false based on matchMedia and false when unavailable', () => {
      (globalThis as { window: { matchMedia?: unknown } }).window = {
        matchMedia: (q: string) => ({ matches: q.includes('reduce') }),
      };
      expect(prefersReducedMotion()).toBe(true);

      (globalThis as { window: { matchMedia?: unknown } }).window = {
        matchMedia: () => ({ matches: false }),
      };
      expect(prefersReducedMotion()).toBe(false);

      (globalThis as { window: { matchMedia?: unknown } }).window = {};
      expect(prefersReducedMotion()).toBe(false);
    });
  });
});
