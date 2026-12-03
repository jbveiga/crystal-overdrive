# Open items (noticed, not yet queued)

## Project review, 2026-11-28
- [ ] Enable TypeScript `strict` (33 errors when measured).
- [ ] Type-check `tests/` (about 140 errors when measured).
- [ ] Dev dependency advisories; fixing needs a major Vitest upgrade.
- [ ] Confirm two one-way warps: Goldenrod Underground switch room -> Goldenrod City; Underground warehouse -> Dept Store 1F.
- [ ] Not audited: mobile layout, ticker allocations, algorithm efficiency.
- [ ] Hygiene: unused `@pixi/tilemap`, two lockfiles (`bun.lock` was not updated for `playwright-core`), `window.syncGitHubIssues` shipped to players, `metadata.json` Gemini capability.

## agent-queue-kit adoption, 2026-11-29
- [ ] `SuicuneAndBeastsCutscenes.ts` returns early under test, so its timed sequences are never tested.
- [ ] Many tests read source text instead of testing behaviour.

## Route 28 and town map, 2026-12-03
- [ ] pokecrystal places a hidden Rare Candy at (25, 2) on Route 28; it is not in the item data.
- [ ] Town map links drawn through unrelated landmarks: Ecruteak-Route 38 over Burned Tower; Tohjo Falls-Route 26 over Route 27.
- [ ] Several older town map species lists differ from their map encounters (e.g. Routes 26, 27, 45).
- [ ] Town map: the Victory Road-Route 28 link crosses the Dark Cave-Route 46 and Route 45-46 links; no placement avoids this without moving older landmarks.
