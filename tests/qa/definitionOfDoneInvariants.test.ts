/**
 * @fileoverview Continuous invariants for Quality and document Accessibility checks
 * audited in docs/definition-of-done-audit-2027-01-02.md.
 *
 * Scans the real file tree on disk:
 * - Zero runtime imports from pixi.js, @pixi/, render/, or ui/ in src/core, src/world, src/battle.
 * - Single-window file ceiling (<= 800 lines, <= 42,000 bytes) across all src/ files.
 * - Document-level accessibility metadata in index.html (lang, title, description).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SRC_ROOT = path.join(REPO_ROOT, 'src');
const PURE_DIRS = ['core', 'world', 'battle'] as const;
const MAX_LINES = 800;
const MAX_BYTES = 42_000;

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx|js)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Definition of Done invariants (Quality & Accessibility)', () => {
  it('keeps zero runtime PixiJS, render/, or ui/ imports across all src/core, src/world, and src/battle files', () => {
    const violations: Array<{ file: string; line: number; text: string }> = [];
    const files = PURE_DIRS.flatMap((dir) => walkSourceFiles(path.join(SRC_ROOT, dir)));
    expect(files.length).toBeGreaterThan(200);

    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\s*(import|export)\s+type\b/.test(line)) continue;
        if (/from\s+['"](pixi\.js|@pixi\/|.*\/render\/|.*\/ui\/)/.test(line)) {
          violations.push({
            file: path.relative(REPO_ROOT, file),
            line: i + 1,
            text: line.trim(),
          });
        }
      }
    }

    expect(
      violations,
      violations.map((v) => `${v.file}:${v.line}: ${v.text}`).join('\n')
    ).toEqual([]);
  });

  it('keeps every production file in src/ within <= 800 lines and <= 42,000 bytes', () => {
    const files = walkSourceFiles(SRC_ROOT);
    expect(files.length).toBeGreaterThan(300);

    const violations: Array<{ file: string; lines: number; bytes: number }> = [];
    for (const file of files) {
      const bytes = fs.statSync(file).size;
      const lines = fs.readFileSync(file, 'utf8').split('\n').length;
      if (lines > MAX_LINES || bytes > MAX_BYTES) {
        violations.push({
          file: path.relative(REPO_ROOT, file),
          lines,
          bytes,
        });
      }
    }

    expect(
      violations,
      violations.map((v) => `${v.file}: ${v.lines} lines, ${v.bytes} bytes`).join('\n')
    ).toEqual([]);
  });

  it('declares lang, non-empty <title>, and non-empty meta description in index.html', () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const langMatch = html.match(/<html\b[^>]*\blang="([^"]+)"/i);
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    const descMatch = html.match(/<meta\b[^>]*name="description"[^>]*content="([^"]+)"/i);

    expect(langMatch?.[1].trim().length ?? 0).toBeGreaterThan(0);
    expect(titleMatch?.[1].trim().length ?? 0).toBeGreaterThan(0);
    expect(descMatch?.[1].trim().length ?? 0).toBeGreaterThan(0);
  });
});
