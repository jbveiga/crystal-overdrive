import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('index.html preload assets', () => {
  it('every <link rel="preload"> href in index.html exists under public/', () => {
    const rootDir = path.resolve(__dirname, '..');
    const publicDir = path.join(rootDir, 'public');
    const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

    const linkTags = indexHtml.match(/<link\b[^>]*>/gi) ?? [];
    const preloadTags = linkTags.filter((tag) => /\brel\s*=\s*["']preload["']/i.test(tag));

    expect(preloadTags.length).toBeGreaterThan(0);

    for (const tag of preloadTags) {
      const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      expect(hrefMatch, `Expected <link rel="preload"> to have an href attribute: ${tag}`).not.toBeNull();

      const rawHref = hrefMatch![1];
      const cleanRelPath = rawHref.split(/[?#]/)[0].replace(/^\.\//, '').replace(/^\/+/, '');
      const resolvedPath = path.resolve(publicDir, cleanRelPath);

      expect(
        resolvedPath.startsWith(publicDir + path.sep),
        `Expected preload href "${rawHref}" to stay inside public/`
      ).toBe(true);
      expect(
        fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile(),
        `Expected preloaded file "${rawHref}" to exist at ${resolvedPath}`
      ).toBe(true);
    }
  });
});
