/**
 * Self-test of scripts/check-test-changes.cjs: each kind of edit in a throwaway git repository.
 * The checker must report the bad ones and stay quiet on the harmless ones.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createRequire } from 'module';

const { checkRepo } = createRequire(import.meta.url)('../scripts/check-test-changes.cjs') as {
  checkRepo: (repo: string, base: string, head?: string) => string[];
};

const TEST_FILE = `import { value } from '../src/main';

const SKIP = ['a'];

function helper() {
  return 7;
}

describe('suite', () => {
  it('first', () => {
    const expected = 5 + 2;
    const list = [
      'x',
      'y',
    ];
    for (let seed = 0; seed < 8; seed++) {
      expect(value()).toBe(expected);
    }
    expect(list.length).toBe(2);
  });

  it('second', () => {
    expect(helper()).toBe(7);
  });

  it.each([1, 5])('day %i', (day) => {
    expect(SKIP).not.toContain(day);
  });
});
`;
const BASE: Record<string, string> = {
  'tests/a.test.ts': TEST_FILE,
  'tests/setup/globals.ts': 'export {};\n',
  'tests/fixtures/data.json': '{}\n',
  'src/main.ts': 'export function value() {\n  return 7;\n}\n',
  'vite.config.ts': "export default { test: { setupFiles: ['./tests/setup/globals.ts'] }, base: './' };\n",
  'package.json': '{ "scripts": { "test": "vitest run", "dev": "vite" } }\n',
};

let repo = '';
let baseCommit = '';
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...args]);
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), text);
};
const edit = (file: string, from: string, to: string) => {
  const text = fs.readFileSync(path.join(repo, file), 'utf8');
  expect(text).toContain(from);
  write(file, text.replace(from, to));
};
const check = () => checkRepo(repo, 'HEAD').join('\n');

beforeAll(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'test-check-'));
  Object.entries(BASE).forEach(([file, text]) => write(file, text));
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  baseCommit = git('rev-parse', 'HEAD').toString().trim();
});
afterEach(() => {
  git('reset', '-q', '--hard', baseCommit);
  git('clean', '-qfd');
});
afterAll(() => fs.rmSync(repo, { recursive: true, force: true }));

describe('check-test-changes: reports edits that change what existing tests check', () => {
  const A = 'tests/a.test.ts';
  it.each<[string, string, string, string]>([
    ['computed expectation', 'const expected = 5 + 2;', 'const expected = value();', 'test line changed'],
    ['list entry removed', "      'y',\n", '', 'test line changed'],
    ['loop shortened', 'seed < 8', 'seed < 2', 'number changed'],
    ['expected value changed', 'toBe(expected)', 'toBeDefined()', 'assertion changed'],
    ['assertion removed', '    expect(list.length).toBe(2);\n', '', 'assertion removed'],
    ['early return', '    const expected', '    if (value()) return;\n    const expected', 'added inside existing test `first`'],
    ['test removed', "  it('second', () => {\n    expect(helper()).toBe(7);\n  });\n", '', 'test `suite > second` was removed'],
    ['test skipped', "it('second'", "it.skip('second'", 'is marked .skip'],
    ['suite focused', "describe('suite'", "describe.only('suite'", 'is marked .only'],
    ['table row removed', '[1, 5]', '[1]', 'in `day %i`'],
    ['helper changed', '  return 7;\n}', '  return value();\n}', '(shared test code) test line changed'],
    ['shared list entry added', "['a']", "['a', 'b']", '(shared test code) test line changed'],
  ])('%s', (_name, from, to, expected) => {
    edit(A, from, to);
    expect(check()).toContain(expected);
  });

  it('a module mock added to an existing test file', () => {
    edit(A, "const SKIP = ['a'];", "vi.mock('../src/main', () => ({ value: () => 7 }));\nconst SKIP = ['a'];");
    expect(check()).toContain('mock or stub added to an existing test file');
  });

  it('does not pair unrelated lines that only share punctuation', () => {
    edit(A, '  return 7;\n}', '  const other = box.indexOf(item);\n  return 7;\n}');
    edit(A, "const SKIP = ['a'];", "const SKIP = ['a'];\nconst found = text.match(pattern);");
    git('commit', '-qam', 'unrelated lines');
    edit(A, 'const found = text.match(pattern);\n', '');
    edit(A, '  const other = box.indexOf(item);\n', '  const other = box.indexOf(item);\n  const idx = keys.indexOf(fn);\n');
    expect(check()).toContain('test line removed: `const found = text.match(pattern);`');
  });

  it('a test-only branch in product code', () => {
    edit('src/main.ts', '  return 7;', "  if (process.env.NODE_ENV === 'test') return 7;\n  return 8;");
    expect(check()).toContain('behaves differently under test');
  });

  it('changed setup, data, settings and test script, and a deleted test file', () => {
    write('tests/setup/globals.ts', 'export const x = 1;\n');
    write('tests/fixtures/data.json', '{"a":1}\n');
    edit('vite.config.ts', 'setupFiles', 'retry: 3, setupFiles');
    edit('package.json', 'vitest run', 'vitest run --passWithNoTests');
    fs.rmSync(path.join(repo, A));
    const out = check();
    for (const expected of ['test setup file changed', 'test data file changed', 'test settings changed', 'test scripts changed', 'was removed']) {
      expect(out).toContain(expected);
    }
  });
});

describe('check-test-changes: stays quiet on harmless edits', () => {
  const A = 'tests/a.test.ts';
  it.each<[string, string, string]>([
    ['comment added', '    const expected', '    // note\n    const expected'],
    ['reformatted', "    const list = [\n      'x',\n      'y',\n    ];\n", "    const list = ['x', 'y'];\n"],
    ['new test added', "  it('second'", "  it('third', () => {\n    if (value() > 0) return;\n  });\n\n  it('second'"],
    ['assertion added', '    expect(list.length).toBe(2);\n', '    expect(list.length).toBe(2);\n    expect(list[0]).toBe(\'x\');\n'],
  ])('%s', (_name, from, to) => {
    edit(A, from, to);
    expect(check()).toBe('');
  });

  it('duplicate helpers merged into one exported helper', () => {
    const copy = 'function helper() {\n  return 7;\n}\n';
    write('tests/c.test.ts', copy);
    git('add', '-A');
    git('commit', '-qm', 'second copy');
    write('tests/helpers.ts', `export ${copy}`);
    fs.rmSync(path.join(repo, 'tests/c.test.ts'));
    edit(A, copy, '');
    expect(check()).toBe('');
  });

  it('tests moved to a new untracked file', () => {
    fs.renameSync(path.join(repo, A), path.join(repo, 'tests/b.test.ts'));
    expect(check()).toBe('');
  });

  it('product code and unrelated settings changes', () => {
    edit('src/main.ts', 'return 7;', 'return 8;');
    edit('vite.config.ts', "base: './'", "base: '/game/'");
    edit('package.json', '"dev": "vite"', '"dev": "vite --port 4000"');
    expect(check()).toBe('');
  });

  it('reports a bad base visibly instead of passing silently', () => {
    expect(() => checkRepo(repo, 'no-such-ref')).toThrow();
  });
});
