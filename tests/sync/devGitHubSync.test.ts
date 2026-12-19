import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { registerDevGitHubSync, type DevGitHubSyncTarget } from '../../src/sync/registerDevGitHubSync';
import { syncGitHubIssues } from '../../src/sync/githubSync';
import { mountGitHubReportButton } from '../../src/ui/BugReportModal';
import { MockDocument, createMockContainer } from '../helpers/MockDomEnv';

describe('Dev-only window.syncGitHubIssues registration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const buildModeCases: Array<{ mode: string; dev: boolean; expectedAttached: boolean }> = [
    { mode: 'production', dev: false, expectedAttached: false },
    { mode: 'development', dev: true, expectedAttached: true },
  ];

  it.each(buildModeCases)(
    '$mode build (DEV=$dev): attached=$expectedAttached',
    async ({ dev, expectedAttached }) => {
      vi.stubEnv('DEV', dev);
      const target: DevGitHubSyncTarget = {};

      const registered = await registerDevGitHubSync(target);

      expect(registered).toBe(expectedAttached);
      expect(Object.prototype.hasOwnProperty.call(target, 'syncGitHubIssues')).toBe(expectedAttached);
      if (expectedAttached) {
        expect(target.syncGitHubIssues).toBe(syncGitHubIssues);
        expect(typeof target.syncGitHubIssues).toBe('function');
      } else {
        expect(target.syncGitHubIssues).toBeUndefined();
      }
    }
  );

  it('guards window.syncGitHubIssues registration in src/main.ts behind import.meta.env.DEV with type-only githubSync import', () => {
    const mainTs = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');

    expect(mainTs).toContain("import type { syncGitHubIssues } from './sync/githubSync';");
    expect(mainTs).not.toMatch(/^import\s+\{\s*syncGitHubIssues\s*\}\s+from\s+['"]\.\/sync\/githubSync['"]/m);
    expect(mainTs).not.toContain('window.syncGitHubIssues =');
    expect(mainTs).toMatch(/if\s*\(\s*import\.meta\.env\.DEV\s*\)\s*\{\s*void\s+registerDevGitHubSync\(\s*window\s*\);\s*\}/);
  });

  it('keeps the BUG report button working via real DOM click when window.syncGitHubIssues is absent', async () => {
    const doc = new MockDocument();
    const fakeWindow: Record<string, unknown> = {
      innerWidth: 1280,
      innerHeight: 800,
    };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('navigator', {});

    const uiOverlay = createMockContainer('ui-overlay', doc);

    mountGitHubReportButton({
      uiOverlay: uiOverlay as unknown as HTMLElement,
      mapManager: { getCurrentMap: () => ({ id: 'new_bark_town' }) } as any,
      player: { x: 5, y: 7, direction: 'DOWN' } as any,
      getGameState: () => 'OVERWORLD',
      inventory: { badges: ['zephyr'] } as any,
      playerParty: [],
    });

    expect('syncGitHubIssues' in fakeWindow).toBe(false);

    const reportBtn = doc.getElementById('github-report-issue-btn');
    expect(reportBtn).toBeTruthy();
    reportBtn!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const modalCard = doc.getElementById('github-report-modal-card');
    expect(modalCard).toBeTruthy();
    const issueLink = doc.getElementById('github-issues-redirect-link');
    expect(issueLink).toBeTruthy();
    const href = issueLink!.getAttribute('href') || '';
    expect(href).toContain('https://github.com/jbveiga/crystal-overdrive/issues/new?title=');
    expect(decodeURIComponent(href)).toContain('new_bark_town');
    expect(decodeURIComponent(href)).toContain('(5, 7)');

    const closeBtn = doc.getElementById('close-report-card-btn');
    expect(closeBtn).toBeTruthy();
    closeBtn!.click();
    expect(doc.getElementById('github-report-modal-card')).toBeNull();
  });
});
