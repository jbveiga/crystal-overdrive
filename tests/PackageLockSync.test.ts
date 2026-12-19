import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT_DIR = path.resolve(__dirname, '..');

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface PackageLockEntry {
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface PackageLock {
  lockfileVersion?: number;
  packages?: Record<string, PackageLockEntry>;
}

const packageJson: PackageJson = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')
);
const packageLock: PackageLock = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'package-lock.json'), 'utf8')
);

const rootLockEntry = packageLock.packages?.[''];
const runtimeDeps = Object.entries(packageJson.dependencies ?? {}).sort(([a], [b]) =>
  a.localeCompare(b)
);
const devDeps = Object.entries(packageJson.devDependencies ?? {}).sort(([a], [b]) =>
  a.localeCompare(b)
);

describe('package.json and package-lock.json dependency range sync', () => {
  it('uses lockfileVersion 3 with a root package entry', () => {
    expect(packageLock.lockfileVersion).toBe(3);
    expect(rootLockEntry).toBeDefined();
  });

  it('matches the exact key sets for dependencies and devDependencies', () => {
    expect(Object.keys(rootLockEntry?.dependencies ?? {}).sort()).toEqual(
      runtimeDeps.map(([name]) => name)
    );
    expect(Object.keys(rootLockEntry?.devDependencies ?? {}).sort()).toEqual(
      devDeps.map(([name]) => name)
    );
  });

  it.each(runtimeDeps)(
    'dependency %s appears in package-lock.json at range %s with a locked package entry',
    (name, range) => {
      expect(rootLockEntry?.dependencies?.[name]).toBe(range);
      expect(packageLock.packages?.[`node_modules/${name}`]?.version).toEqual(
        expect.any(String)
      );
    }
  );

  it.each(devDeps)(
    'devDependency %s appears in package-lock.json at range %s with a locked package entry',
    (name, range) => {
      expect(rootLockEntry?.devDependencies?.[name]).toBe(range);
      expect(packageLock.packages?.[`node_modules/${name}`]?.version).toEqual(
        expect.any(String)
      );
    }
  );
});
