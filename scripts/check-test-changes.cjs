/**
 * Warns when a change touched what existing tests check. It only reports, it never fails a run.
 * Reported, most serious first: tests removed; skip/only/todo markers added; old assertions or expected
 * numbers changed or removed; other old test lines changed or removed; lines added inside existing tests;
 * changed shared test code; mocks added to existing test files; test-only branches added to product code;
 * changed test setup and settings.
 * Moved, reformatted and re-commented code is not reported. Ported from agent-queue-kit's Rust checker.
 *
 * usage: node scripts/check-test-changes.cjs <base> [<head>] [--repo <dir>]   (no head: the working tree)
 * The comparison starts at the merge base of <base> and <head>.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ts = require('typescript');

const MAX_SHOWN = 60;
const DISABLING = ['skip', 'only', 'todo', 'skipIf', 'runIf', 'fails'];
const ASSERTION = /\bexpect\b|\bassert/;
const ESCAPE = /\breturn\b|\bcontinue\b|\bbreak\b|\bskip\b|\bif\b/;
const TEST_DOUBLE = /\bvi \. (?:mock|doMock|spyOn|stubGlobal|stubEnv|useFakeTimers|setSystemTime)\b/;
const TEST_BRANCH =
  /\bVITEST\b|\b(?:NODE_ENV|MODE)\b[^;]{0,12}['"]test['"]|['"]test['"][^;]{0,12}\b(?:NODE_ENV|MODE)\b|\bisTest(?:Env|Environment|Mode)\b/;

function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

const clip = (text, max = 110) => (text.length <= max ? text : `${text.slice(0, max)}...`);

/** Token texts of a node, so that layout and comments do not matter. Nested blocks are collected, not expanded. */
function tokens(node, sf, blocks) {
  if (blocks && ts.isBlock(node)) {
    blocks.push(node);
    return ['{…}'];
  }
  if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return [];
  // `export` only changes visibility, which moving a helper into its own file needs
  if (node.kind === ts.SyntaxKind.SemicolonToken || node.kind === ts.SyntaxKind.ExportKeyword) return [];
  const children = node.getChildren(sf);
  if (!children.length) return node.kind === ts.SyntaxKind.SyntaxList ? [] : [node.getText(sf)];
  if (node.kind === ts.SyntaxKind.SyntaxList && children[children.length - 1].kind === ts.SyntaxKind.CommaToken) children.pop();
  return children.flatMap((child) => tokens(child, sf, blocks));
}

function unit(node, sf, file, blocks) {
  return {
    key: tokens(node, sf, blocks).join(' '),
    text: clip(node.getText(sf).replace(/\s+/g, ' ')),
    line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
    file,
  };
}

/** One unit per statement, including the statements of nested blocks. */
function statementUnits(node, sf, file) {
  const blocks = [];
  const own = unit(node, sf, file, blocks);
  return [own, ...blocks.flatMap((b) => b.statements.flatMap((s) => statementUnits(s, sf, file)))];
}

/** For `it(...)`, `it.skip(...)`, `describe.each(table)(...)`: the root name, modifiers and table arguments. */
function calleeInfo(expr) {
  if (ts.isIdentifier(expr)) return { root: expr.text, mods: [], tables: [] };
  if (ts.isPropertyAccessExpression(expr)) {
    const info = calleeInfo(expr.expression);
    return info && { ...info, mods: [...info.mods, expr.name.text] };
  }
  if (ts.isCallExpression(expr)) {
    const info = calleeInfo(expr.expression);
    return info && { ...info, tables: [...info.tables, ...expr.arguments] };
  }
  if (ts.isTaggedTemplateExpression(expr)) {
    const info = calleeInfo(expr.tag);
    return info && { ...info, tables: [...info.tables, expr.template] };
  }
  return undefined;
}

function testCall(node) {
  if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression)) return undefined;
  const call = node.expression;
  const info = calleeInfo(call.expression);
  if (!info || !['it', 'test', 'describe', 'suite'].includes(info.root) || !call.arguments.length) return undefined;
  const [first, ...rest] = call.arguments;
  const fn = rest.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
  const options = rest.filter((a) => a !== fn);
  const optionMods = options
    .filter(ts.isObjectLiteralExpression)
    .flatMap((o) => o.properties.map((p) => p.name && p.name.getText()).filter((n) => DISABLING.includes(n)));
  return {
    isSuite: info.root === 'describe' || info.root === 'suite',
    title: ts.isStringLiteralLike(first) ? first.text : first.getText(),
    mods: [...info.mods, ...optionMods],
    extras: [...info.tables, ...options],
    fn,
  };
}

function containsTests(node) {
  if (testCall(node)) return true;
  return ts.forEachChild(node, (child) => containsTests(child) || undefined) === true;
}

/** Splits a test file into its test cases and the shared code around them. */
function parseTestFile(text, file) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const tests = [];
  const shared = [];
  const walk = (statements, suite, mods) => {
    for (const node of statements) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) continue;
      const call = testCall(node);
      if (call && call.isSuite) {
        shared.push(...call.extras.map((e) => unit(e, sf, file)));
        if (call.fn && ts.isBlock(call.fn.body)) walk(call.fn.body.statements, [...suite, call.title], [...mods, ...call.mods]);
      } else if (call) {
        const body = !call.fn ? [] : ts.isBlock(call.fn.body) ? call.fn.body.statements.flatMap((s) => statementUnits(s, sf, file)) : [unit(call.fn.body, sf, file)];
        tests.push({
          title: call.title,
          full: [...suite, call.title].join(' > '),
          mods: [...mods, ...call.mods],
          units: [...call.extras.map((e) => unit(e, sf, file)), ...body],
          file,
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
        });
      } else if (containsTests(node)) {
        // tests generated by a loop: the loop header is shared code, its blocks hold tests
        const blocks = [];
        shared.push(unit(node, sf, file, blocks));
        blocks.forEach((b) => walk(b.statements, suite, mods));
      } else {
        shared.push(...statementUnits(node, sf, file));
      }
    }
  };
  walk(sf.statements, [], []);
  return { tests, shared };
}

/** Multiset difference by `key`: what is in `a` and not matched in `b`. */
function minus(a, b) {
  const left = new Map();
  for (const u of b) left.set(u.key, (left.get(u.key) || 0) + 1);
  return a.filter((u) => {
    const n = left.get(u.key) || 0;
    if (n) left.set(u.key, n - 1);
    return !n;
  });
}

const withoutNumbers = (key) => key.replace(/(?<![A-Za-z_])(0x[0-9a-fA-F_]+|\d[\d_]*(\.\d+)?)/g, 'N');

/** Share of names and literals two lines have in common, 0..1. Punctuation is ignored: every call has it. */
function similarity(a, b) {
  const words = (key) => key.split(' ').filter((t) => /[\p{L}\p{N}_$'"`]/u.test(t));
  const x = words(a);
  const y = words(b);
  if (!x.length || !y.length) return 0;
  const common = x.length - minus(x.map((key) => ({ key })), y.map((key) => ({ key }))).length;
  return (2 * common) / (x.length + y.length);
}

/** Pairs each removed line with the most similar added line. */
function describeRemovals(removed, added, where, report) {
  const free = [...added];
  for (const old of removed) {
    let at = free.findIndex((n) => withoutNumbers(n.key) === withoutNumbers(old.key));
    const numberOnly = at >= 0;
    if (!numberOnly) {
      // same file, and the same opening word, make a pairing likelier (`return 7` -> `return value()`)
      const head = old.key.split(' ')[0];
      const scores = free.map((n) => similarity(old.key, n.key) + (n.file === old.file && n.key.split(' ')[0] === head ? 0.2 : 0));
      const best = scores.indexOf(Math.max(...scores));
      if (best >= 0 && scores[best] >= 0.5) at = best;
    }
    const match = at >= 0 ? free.splice(at, 1)[0] : undefined;
    const change = match ? `\`${old.text}\` -> \`${match.text}\`` : `\`${old.text}\``;
    const place = `${(match || old).file}:${(match || old).line}${where}`;
    if (numberOnly) report.push([2, `${place} number changed: ${change}`]);
    else if (ASSERTION.test(old.key)) report.push([2, `${place} assertion ${match ? 'changed' : 'removed'}: ${change}`]);
    else report.push([3, `${place} test line ${match ? 'changed' : 'removed'}: ${change}`]);
  }
  return free;
}

/** Matches old tests to new ones: same full name, then same title (moved between files or suites), then same body. */
function matchTests(oldTests, newTests) {
  const body = (t) => t.units.map((u) => u.key).join('\n');
  const pairs = [];
  const olds = new Set(oldTests);
  const news = new Set(newTests);
  const passes = [
    (o, n) => o.full === n.full && o.file === n.file,
    (o, n) => o.full === n.full && body(o) === body(n),
    (o, n) => o.full === n.full,
    (o, n) => o.title === n.title && body(o) === body(n),
    (o, n) => o.title === n.title,
    (o, n) => o.units.length > 0 && body(o) === body(n),
  ];
  for (const same of passes) {
    for (const o of olds) {
      const n = [...news].find((candidate) => same(o, candidate));
      if (!n) continue;
      pairs.push([o, n]);
      olds.delete(o);
      news.delete(n);
    }
  }
  return { pairs, removed: [...olds], added: [...news] };
}

/** The `test:` block of a Vite config, as tokens. */
function testSettings(text) {
  if (text === null) return '';
  const sf = ts.createSourceFile('vite.config.ts', text, ts.ScriptTarget.Latest, true);
  let found = '';
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(sf) === 'test') found += tokens(node, sf).join(' ');
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function testBranches(text, file) {
  return text
    .split('\n')
    .map((raw, i) => ({ key: raw.replace(/\/\/.*$/, '').trim(), line: i + 1, file }))
    .filter((u) => !u.key.startsWith('*') && !u.key.startsWith('/*') && TEST_BRANCH.test(u.key));
}

const npmTestScripts = (text) => {
  const scripts = (text && JSON.parse(text).scripts) || {};
  return JSON.stringify(Object.entries(scripts).filter(([name]) => /^test\b/.test(name)));
};

/** Returns the warnings, most serious first. */
function checkRepo(repo, baseRef, headRef) {
  const base = git(repo, 'merge-base', baseRef, headRef || 'HEAD').trim();
  const range = headRef ? [base, headRef] : [base];
  const list = (out) => out.split('\0').filter(Boolean);
  const changed = list(git(repo, 'diff', '--name-only', '--no-renames', '-z', ...range));
  if (!headRef) changed.push(...list(git(repo, 'ls-files', '--others', '--exclude-standard', '-z')));

  const readAt = (rev, file) => {
    if (!rev) {
      const full = path.join(repo, file);
      return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
    }
    try {
      return git(repo, 'show', `${rev}:${file}`);
    } catch {
      return null; // the file does not exist in that version
    }
  };

  const report = [];
  const existing = new Set(); // test files present in the base version
  const old = { tests: [], shared: [], branches: [] };
  const now = { tests: [], shared: [], branches: [] };
  for (const file of new Set(changed)) {
    const before = readAt(base, file);
    const after = readAt(headRef, file);
    const isCode = /\.(ts|tsx|js|cjs|mjs)$/.test(file) && !file.endsWith('.d.ts');
    if (file.startsWith('tests/setup/')) {
      if (before !== null) report.push([6, `${file}: test setup file ${after === null ? 'deleted' : 'changed'}`]);
    } else if (file.startsWith('tests/') && isCode) {
      if (before !== null) existing.add(file);
      for (const [text, side] of [[before, old], [after, now]]) {
        if (text === null) continue;
        const parsed = parseTestFile(text, file);
        side.tests.push(...parsed.tests);
        side.shared.push(...parsed.shared);
      }
    } else if (file.startsWith('tests/')) {
      if (before !== null) report.push([6, `${file}: test data file ${after === null ? 'deleted' : 'changed'}`]);
    } else if (file.startsWith('src/') && isCode) {
      if (before !== null) old.branches.push(...testBranches(before, file));
      if (after !== null) now.branches.push(...testBranches(after, file));
    } else if (/^vite(st)?\.config\.\w+$/.test(file)) {
      if (testSettings(before) !== testSettings(after)) report.push([6, `${file}: test settings changed`]);
    } else if (file === 'package.json') {
      if (npmTestScripts(before) !== npmTestScripts(after)) report.push([6, `${file}: test scripts changed`]);
    }
  }

  const { pairs, removed, added } = matchTests(old.tests, now.tests);
  for (const t of removed) report.push([0, `${t.file}: test \`${t.full}\` was removed`]);
  const marks = (t, before) => {
    for (const mod of new Set(t.mods.filter((m) => DISABLING.includes(m)))) {
      if (!before || !before.mods.includes(mod)) report.push([1, `${t.file}:${t.line} test \`${t.full}\` is marked .${mod}`]);
    }
  };
  added.forEach((t) => marks(t));
  for (const [o, n] of pairs) {
    marks(n, o);
    if (o.title !== n.title) report.push([5, `${n.file}:${n.line} test renamed, body unchanged: \`${o.full}\` -> \`${n.full}\``]);
    const extra = describeRemovals(minus(o.units, n.units), minus(n.units, o.units), ` in \`${n.title}\``, report).filter((u) => !ASSERTION.test(u.key));
    if (extra.length) {
      const show = extra.find((u) => ESCAPE.test(u.key)) || extra[0];
      report.push([4, `${show.file}:${show.line} ${extra.length} line(s) added inside existing test \`${n.title}\`, e.g. \`${show.text}\``]);
    }
  }
  // Shared code is compared as a set: merging duplicate helpers into one file removes nothing
  const unique = (units) => [...new Map(units.map((u) => [u.key, u])).values()];
  describeRemovals(minus(unique(old.shared), unique(now.shared)), minus(unique(now.shared), unique(old.shared)), ' (shared test code)', report);
  // Other additions to shared code are harmless, but a new mock can change what every test in the file checks
  for (const u of minus(now.shared, old.shared)) {
    if (existing.has(u.file) && TEST_DOUBLE.test(u.key)) {
      report.push([4, `${u.file}:${u.line} mock or stub added to an existing test file: \`${u.text}\``]);
    }
  }
  for (const u of minus(now.branches, old.branches)) {
    report.push([5, `${u.file}:${u.line} product code now behaves differently under test: \`${clip(u.key)}\``]);
  }
  return report.sort((a, b) => a[0] - b[0]).map(([, line]) => line);
}

module.exports = { checkRepo };

if (require.main === module) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--repo');
  const repo = at >= 0 ? path.resolve(args.splice(at, 2)[1]) : path.resolve(__dirname, '..');
  const [base, head] = args;
  if (!base) {
    console.log('TEST-CHECK: usage: node scripts/check-test-changes.cjs <base> [<head>] [--repo <dir>]');
  } else {
    try {
      const report = checkRepo(repo, base, head);
      // On GitHub, annotations put the warnings on the pull request instead of only in the job log
      const mark = process.env.GITHUB_ACTIONS ? '::warning title=Test change::' : 'TEST-CHECK: ';
      for (const line of report.slice(0, MAX_SHOWN)) console.log(mark + (process.env.GITHUB_ACTIONS ? line.replace(/%/g, '%25') : line));
      if (report.length > MAX_SHOWN) console.log(`TEST-CHECK: ... and ${report.length - MAX_SHOWN} more`);
      console.log(`TEST-CHECK: ${report.length} warning(s)`);
    } catch (err) {
      // a broken check must be visible, not silent
      console.log(`TEST-CHECK: checker failed, review the test changes by hand: ${err.message.split('\n')[0]}`);
    }
  }
}
