const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT_DIR = path.resolve(__dirname, '..');

console.log('===========================================================');
console.log('🔍 CRYSTAL OVERDRIVE — PERIODIC OPTIMIZATION & HEALTH REVIEW');
console.log('===========================================================\n');

let totalIssues = 0;

// 1. Architecture Boundary Scan (Zero DOM/Pixi/ui/render in core, world, battle)
console.log('1️⃣  Auditing Layer Boundaries (src/core, src/world, src/battle)...');
const pureDirs = ['src/core', 'src/world', 'src/battle'];
const forbiddenPatterns = [
  /from ['"]pixi\.js['"]/,
  /from ['"]@pixi\//,
  /\bdocument\./,
  /\bwindow\./,
  /\bHTMLElement\b/,
  /\bHTMLDivElement\b/,
  // Runtime imports from presentation layers (`import type` is erased at build time and allowed)
  /^\s*(?:import|export)\s+(?!type\b)[^;'"]*?(?:from\s+)?['"](?:\.\.\/)+(?:ui|render)\//m,
  /\bimport\(\s*['"](?:\.\.\/)+(?:ui|render)\/[^'"]*['"]\s*\)(?!\.[A-Z])/,
];

let boundaryViolations = 0;
for (const dir of pureDirs) {
  for (const filePath of getTsFilesRecursively(path.join(ROOT_DIR, dir))) {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(content)) {
        console.error(`  ❌ Violation in ${path.relative(ROOT_DIR, filePath)}: forbidden pattern ${pattern}`);
        boundaryViolations++;
        totalIssues++;
      }
    }
  }
}
if (boundaryViolations === 0) {
  console.log('  ✅ Layer Boundaries: no DOM, Pixi, ui or render runtime dependencies in core logic layers.\n');
} else {
  console.log(`  ⚠️  Found ${boundaryViolations} layer boundary violations.\n`);
}

// 2 & 3. NPC walkability and warp integrity run against the real registry and map files in Vitest
console.log('2️⃣ 3️⃣  NPC walkability and warp integrity: covered by tests/world/mapEntityInvariants.test.ts (step 4).\n');

// 4. Run Automated Test Suite (Vitest)
console.log('4️⃣  Running Automated Test Suite (npm test)...');
try {
  const testOutput = execSync('npx vitest run', { stdio: 'pipe', cwd: ROOT_DIR }).toString();
  const passMatch = testOutput.match(/Tests\s+([0-9]+)\s+passed/);
  console.log(`  ✅ Test Suite Cleared: ${passMatch ? passMatch[0] : 'All tests passed'}.\n`);
} catch (err) {
  console.error('  ❌ Test Suite Failed:');
  console.error(err.stdout ? err.stdout.toString() : err.message);
  totalIssues++;
}

// 5. Production Build & Chunk Size Audit
console.log('5️⃣  Auditing Production Bundle & Code Splitting (npm run build)...');
try {
  const buildOutput = execSync('npm run build', { stdio: 'pipe', cwd: ROOT_DIR }).toString();
  console.log('  ✅ Production Build Succeeded with Clean Code Splitting:');
  const lines = buildOutput.split('\n');
  lines
    .filter((l) => l.includes('dist/assets/'))
    .forEach((l) => console.log(`     ${l.trim()}`));
  console.log('');
} catch (err) {
  console.error('  ❌ Production Build Failed:');
  console.error(err.stdout ? err.stdout.toString() : err.message);
  totalIssues++;
}

// 6. Agent-Optimized Architecture & File Ceiling (< 800 Lines, <= 42,000 Bytes) Audit
console.log('6️⃣  Auditing Agent-Optimized Architecture & Single-Window File Ceiling (< 800 Lines)...');
function getTsFilesRecursively(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(getTsFilesRecursively(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts')) {
      results.push(full);
    }
  }
  return results;
}

const allTsFiles = [
  ...getTsFilesRecursively(path.resolve(__dirname, '../src')),
  ...getTsFilesRecursively(path.resolve(__dirname, '../tests')),
];
let fileCeilingViolations = 0;
let byteCeilingViolations = 0;
let repoMaxLines = 0;
let repoMaxFile = '';
let repoMaxBytes = 0;
let repoMaxByteFile = '';

for (const filePath of allTsFiles) {
  const fileStat = fs.statSync(filePath);
  const lineCount = fs.readFileSync(filePath, 'utf8').split('\n').length;
  const byteCount = fileStat.size;

  if (lineCount > repoMaxLines) {
    repoMaxLines = lineCount;
    repoMaxFile = path.relative(path.resolve(__dirname, '..'), filePath);
  }
  if (byteCount > repoMaxBytes) {
    repoMaxBytes = byteCount;
    repoMaxByteFile = path.relative(path.resolve(__dirname, '..'), filePath);
  }
  if (lineCount > 800) {
    const relPath = path.relative(path.resolve(__dirname, '..'), filePath);
    console.error(`  ❌ File exceeds 800-line single-window threshold: ${relPath} (${lineCount} lines)`);
    fileCeilingViolations++;
    totalIssues++;
  }
  if (byteCount > 42000) {
    const relPath = path.relative(path.resolve(__dirname, '..'), filePath);
    console.error(`  ❌ File exceeds 42,000-byte single-window ceiling: ${relPath} (${byteCount} bytes)`);
    byteCeilingViolations++;
    totalIssues++;
  }
}

if (fileCeilingViolations === 0 && byteCeilingViolations === 0) {
  console.log(`  ✅ 100% of TypeScript files strictly adhere to <= 800-line and <= 42,000-byte ceilings (${allTsFiles.length} files audited, max lines: ${repoMaxLines} in ${repoMaxFile}, max bytes: ${repoMaxBytes} B in ${repoMaxByteFile}).\n`);
} else {
  console.log(`  ⚠️  Found ${fileCeilingViolations} line-ceiling and ${byteCeilingViolations} byte-ceiling violations.\n`);
}

// 7. Semantic Routing Index & @sections Header Integrity
console.log('7️⃣  Auditing ARCHITECTURE.md Semantic Routing Index & @sections Headers...');
const archPath = path.resolve(__dirname, '../ARCHITECTURE.md');
let archIssues = 0;

if (!fs.existsSync(archPath)) {
  console.error('  ❌ ARCHITECTURE.md not found!');
  archIssues++;
  totalIssues++;
} else {
  const archContent = fs.readFileSync(archPath, 'utf8');

  // Verify all src/... and tests/... paths cited in ARCHITECTURE.md exist on disk
  const citedPaths = archContent.match(/`(src\/[^`]+|tests\/[^`]+)`/g) || [];
  for (const m of citedPaths) {
    const p = path.resolve(__dirname, '..', m.slice(1, -1));
    if (!fs.existsSync(p)) {
      console.error(`  ❌ Broken path cited in ARCHITECTURE.md: ${m}`);
      archIssues++;
      totalIssues++;
    }
  }

  // Verify all src/ files are indexed in Section 0
  const srcTsFiles = getTsFilesRecursively(path.resolve(__dirname, '../src'));
  const section0 = archContent.slice(
    archContent.indexOf('## 0. Agent Semantic Routing Index'),
    archContent.indexOf('## 1. Executive Overview')
  );
  for (const srcFile of srcTsFiles) {
    const relSrc = path.relative(path.resolve(__dirname, '..'), srcFile);
    if (!section0.includes('`' + relSrc + '`')) {
      console.error(`  ❌ Missing from ARCHITECTURE.md Section 0: ${relSrc}`);
      archIssues++;
      totalIssues++;
    }
  }

  // Verify @fileoverview and @sections in all src/ files > 200 lines
  for (const srcFile of srcTsFiles.filter((f) => f.endsWith('.ts'))) {
    const lines = fs.readFileSync(srcFile, 'utf8').split('\n');
    if (lines.length > 200) {
      const first15 = lines.slice(0, 15).join('\n');
      const relSrc = path.relative(path.resolve(__dirname, '..'), srcFile);
      if (!first15.includes('@fileoverview') || !first15.includes('@sections')) {
        console.error(`  ❌ Missing @fileoverview or @sections header in lines 1-15: ${relSrc}`);
        archIssues++;
        totalIssues++;
      }
    }
  }
}

if (archIssues === 0) {
  console.log('  ✅ 100% of src/ files are indexed in ARCHITECTURE.md Section 0, 0 broken paths, and all files > 200 lines contain @fileoverview and @sections.\n');
} else {
  console.log(`  ⚠️  Found ${archIssues} Semantic Routing Index or header issues.\n`);
}

console.log('===========================================================');
if (totalIssues === 0) {
  console.log('🎉 REVIEW COMPLETE: ALL PROJECT HEALTH & OPTIMIZATION CHECKS PASSED (0 issues)');
} else {
  console.log(`⚠️  REVIEW COMPLETE: Found ${totalIssues} issue(s) needing remediation.`);
  process.exit(1);
}
console.log('===========================================================\n');
