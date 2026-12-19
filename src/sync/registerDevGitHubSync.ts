/**
 * @fileoverview Dev-only lazy loader that attaches window.syncGitHubIssues outside production builds.
 * @module sync/registerDevGitHubSync
 * @role Dev GitHub Sync Loader
 * @exports registerDevGitHubSync
 * @layer sync
 * @sections L1-8: Micro-Header | L10-24: Dev-Only Lazy Registration
 */

import type { syncGitHubIssues } from './githubSync';

export interface DevGitHubSyncTarget {
  syncGitHubIssues?: typeof syncGitHubIssues;
}

/**
 * Lazily imports `githubSync` and exposes `syncGitHubIssues` on `target` only in dev builds.
 */
export async function registerDevGitHubSync(target: DevGitHubSyncTarget): Promise<boolean> {
  if (!import.meta.env.DEV) {
    return false;
  }
  const { syncGitHubIssues } = await import('./githubSync');
  target.syncGitHubIssues = syncGitHubIssues;
  return true;
}
