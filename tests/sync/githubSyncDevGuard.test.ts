import { describe, it, expect } from 'vitest';
import { listTsFilesRecursive, readRepoFile } from '../helpers/SourceInspector';

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('Dev-only window.syncGitHubIssues guard', () => {
  it('keeps the static import and guards every window.syncGitHubIssues assignment in src/main.ts with import.meta.env.DEV', () => {
    const code = stripComments(readRepoFile('src/main.ts'));

    expect(code).toMatch(/import\s*\{\s*syncGitHubIssues\s*\}\s*from\s*['"]\.\/sync\/githubSync['"]/);

    const assignments = Array.from(code.matchAll(/window\.syncGitHubIssues\s*=/g));
    expect(assignments.length).toBe(1);

    for (const match of assignments) {
      const idx = match.index!;
      const guardMatch = /if\s*\(\s*import\.meta\.env\.DEV\s*\)\s*\{[^}]*$/.exec(code.slice(0, idx));
      expect(
        guardMatch,
        'Expected window.syncGitHubIssues assignment to be directly inside if (import.meta.env.DEV) { ... }'
      ).not.toBeNull();
    }
  });

  it('verifies no other src/ file exposes window.syncGitHubIssues or embeds api.github.com', () => {
    const tsFiles = listTsFilesRecursive('src');
    expect(tsFiles.length).toBeGreaterThan(0);

    const unexpectedWindowAssigns: string[] = [];
    const unexpectedApiRefs: string[] = [];
    let sawGithubSyncApi = false;

    for (const rel of tsFiles) {
      const norm = rel.replace(/\\/g, '/');
      const code = stripComments(readRepoFile(rel));

      if (norm !== 'src/main.ts' && /window\.syncGitHubIssues\s*=/.test(code)) {
        unexpectedWindowAssigns.push(norm);
      }
      if (code.includes('api.github.com')) {
        if (norm === 'src/sync/githubSync.ts') {
          sawGithubSyncApi = true;
        } else {
          unexpectedApiRefs.push(norm);
        }
      }
    }

    expect(sawGithubSyncApi).toBe(true);
    expect(unexpectedWindowAssigns).toEqual([]);
    expect(unexpectedApiRefs).toEqual([]);
  });
});
