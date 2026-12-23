import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const CREDITS_PATH = path.join(ROOT, 'CREDITS.md');
const SCRIPTS_DIR = path.join(ROOT, 'scripts');

function listSubdirs(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

describe('CREDITS.md public/assets coverage', () => {
  const credits = fs.readFileSync(CREDITS_PATH, 'utf8');
  const topLevelFolders = listSubdirs(ASSETS_DIR);
  const secondLevelFolders = topLevelFolders.flatMap((top) =>
    listSubdirs(path.join(ASSETS_DIR, top)).map((sub) => `${top}/${sub}`),
  );

  it('finds top-level and second-level asset folders under public/assets/', () => {
    expect(topLevelFolders.length).toBeGreaterThan(0);
    expect(secondLevelFolders.length).toBeGreaterThan(0);
  });

  it.each(topLevelFolders)('mentions top-level folder public/assets/%s/ in CREDITS.md', (folder) => {
    expect(credits).toContain(`public/assets/${folder}/`);
  });

  it.each(secondLevelFolders)('mentions second-level folder public/assets/%s/ in CREDITS.md', (folder) => {
    expect(credits).toContain(`public/assets/${folder}/`);
  });

  it('lists every asset-fetching script in scripts/ inside CREDITS.md', () => {
    const fetchScripts = fs
      .readdirSync(SCRIPTS_DIR)
      .filter((name) => /^fetch-.*\.(cjs|ts)$/.test(name))
      .sort();

    expect(fetchScripts.length).toBeGreaterThan(0);
    const missing = fetchScripts.filter((script) => !credits.includes(script));
    expect(missing).toEqual([]);
  });
});
