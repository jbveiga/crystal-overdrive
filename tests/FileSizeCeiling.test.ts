import { describe, expect, it } from 'vitest';
import { countRepoFileLines, listTsFilesRecursive } from './helpers/SourceInspector';

const MAX_LINES = 800;

interface FileLineCount {
  file: string;
  lines: number;
}

function measureSrcFiles(): FileLineCount[] {
  return listTsFilesRecursive('src')
    .map((file) => ({
      file,
      lines: countRepoFileLines(file),
    }))
    .sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file));
}

function formatTopFive(measured: FileLineCount[]): string {
  return measured
    .slice(0, 5)
    .map((entry, idx) => `  ${idx + 1}. ${entry.file} (${entry.lines} lines)`)
    .join('\n');
}

describe('Source file size ceiling', () => {
  it(`keeps every .ts file under src/ at most ${MAX_LINES} lines`, () => {
    const measured = measureSrcFiles();
    expect(measured.length).toBeGreaterThan(0);

    const overCeiling = measured.filter((entry) => entry.lines > MAX_LINES);
    const failureMessage =
      `Found ${overCeiling.length} file(s) under src/ exceeding ${MAX_LINES} lines:\n` +
      overCeiling.map((entry) => `  - ${entry.file} (${entry.lines} lines)`).join('\n') +
      `\n\nFive largest files under src/:\n${formatTopFive(measured)}`;

    expect(overCeiling, failureMessage).toEqual([]);
  });
});
