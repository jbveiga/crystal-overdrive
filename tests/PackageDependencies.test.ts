import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'pokecrystal_raw']);

interface PackageJson {
  dependencies?: Record<string, string>;
}

const packageJson: PackageJson = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')
);
const dependencies = Object.keys(packageJson.dependencies ?? {}).sort();

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        collectSourceFiles(path.join(dir, entry.name), out);
      }
      continue;
    }
    if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function extractImportedSpecifiers(source: string): string[] {
  const code = stripComments(source);
  const specifiers: string[] = [];
  const patterns = [
    /(?:^|[\s;])import\s+['"]([^'"]+)['"]/g,
    /(?:^|[\s;])(?:import|export)\s+[^;'"]*\bfrom\s+['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(code)) !== null) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

function isPackageSpecifier(specifier: string, depName: string): boolean {
  return specifier === depName || specifier.startsWith(`${depName}/`);
}

const sourceFiles = [
  ...collectSourceFiles(path.join(ROOT_DIR, 'src')),
  ...collectSourceFiles(path.join(ROOT_DIR, 'scripts')),
];

const importedSpecifiersByFile = sourceFiles.map((filePath) => ({
  relativePath: path.relative(ROOT_DIR, filePath),
  specifiers: extractImportedSpecifiers(fs.readFileSync(filePath, 'utf8')),
}));

describe('package.json dependencies usage', () => {
  it('lists at least one runtime dependency in package.json', () => {
    expect(dependencies.length).toBeGreaterThan(0);
  });

  it.each(dependencies)(
    'dependency %s is imported somewhere under src/ or scripts/',
    (depName) => {
      const matchingFiles = importedSpecifiersByFile
        .filter((entry) =>
          entry.specifiers.some((spec) => isPackageSpecifier(spec, depName))
        )
        .map((entry) => entry.relativePath);

      expect(
        matchingFiles.length,
        `Dependency "${depName}" is not imported anywhere under src/ or scripts/`
      ).toBeGreaterThan(0);
    }
  );
});

describe('package.json and lockfile sync for removed @pixi/tilemap', () => {
  it('does not list @pixi/tilemap in package.json, package-lock.json, or bun.lock', () => {
    const packageLock = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'package-lock.json'), 'utf8')
    ) as {
      packages?: Record<string, { dependencies?: Record<string, string> }>;
    };
    const bunLockText = fs.readFileSync(path.join(ROOT_DIR, 'bun.lock'), 'utf8');

    expect(packageJson.dependencies?.['@pixi/tilemap']).toBeUndefined();
    expect(packageLock.packages?.['']?.dependencies?.['@pixi/tilemap']).toBeUndefined();
    expect(packageLock.packages?.['node_modules/@pixi/tilemap']).toBeUndefined();
    expect(bunLockText).not.toContain('"@pixi/tilemap"');
  });
});
