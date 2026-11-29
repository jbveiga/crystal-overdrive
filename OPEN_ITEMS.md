# Open items (noticed, not yet queued)

## Project review, 2026-11-28
- [ ] Release gate: `main` is unprotected, so pushes deploy without tests (against issue #56). Choose: protect `main` and require the CI check, or leave it.
- [ ] Enable TypeScript `strict` (33 errors when measured).
- [ ] Type-check `tests/` (about 140 errors when measured).
- [ ] Dev dependency advisories; fixing needs a major Vitest upgrade.
- [ ] Confirm two one-way warps: Goldenrod Underground switch room -> Goldenrod City; Underground warehouse -> Dept Store 1F.
- [ ] Not audited: mobile layout, ticker allocations, algorithm efficiency.
- [ ] Hygiene: unused `@pixi/tilemap`, two lockfiles (`bun.lock` was not updated for `playwright-core`), `window.syncGitHubIssues` shipped to players, `metadata.json` Gemini capability.

## agent-queue-kit adoption, 2026-11-29
- [ ] `SuicuneAndBeastsCutscenes.ts` returns early under test, so its timed sequences are never tested.
- [ ] Many tests read source text instead of testing behaviour.
- [ ] Smoke check and test warning have not yet run on GitHub.
