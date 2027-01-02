# Crystal Overdrive — Project Health & Optimization Report (Review 4, 2027-01-01)

Generated from `npm run review` (`scripts/project-optimization-review.cjs`) on 2027-01-01, following the 40 most recent commits (`524cc72..7b01376`).

## Summary
- **Review Command Exit Code:** `0` (0 automated issues)
- **Automated Test Baseline:** **521 suites / 8,458 tests passed** at `npm run review`; **522 suites / 8,460 tests** after adding `tests/qa/review4Invariants.test.ts` (+1 suite, +2 tests)
- **Layer Boundary Violations (`src/core`, `src/world`, `src/battle`):** **0**
- **File Ceiling Audit (<= 800 lines, <= 42,000 bytes):** **898 files audited, 0 violations**
  - Largest by lines: `tests/world/mahoganyRocketHideout.test.ts` (**761 lines**; `src/render/OverworldRenderer.ts` is now **755 lines** after caching frame options)
  - Largest by bytes: `src/main.ts` (**41,791 bytes** — only **209 bytes** below the 42,000-byte ceiling; `src/render/OverworldRenderer.ts` is **32,378 bytes**)
- **Semantic Routing Index & `@sections` Headers:** **100% of `src/` files indexed** in `ARCHITECTURE.md` Section 0, 0 broken paths, and all files > 200 lines include `@fileoverview` and `@sections`.
- **NPC Walkability & Warp Integrity:** **100% passed** via `tests/world/mapEntityInvariants.test.ts` and `tests/world/npcReachabilityInvariants.test.ts`.

## Bundle Chunk Sizes (`npm run build` during `npm run review`)

| Chunk | Raw Size | Gzip Size | Status vs. Budget |
| :--- | ---: | ---: | :--- |
| `dist/assets/audio-DeDAKqPH.js` | 36.46 kB | 9.88 kB | Clean |
| `dist/assets/vendor-Bkg5w1TB.js` | 98.58 kB | 38.25 kB | Clean |
| `dist/assets/index-CMIv0zOU.js` | 395.92 kB | 112.39 kB | Under 500 kB limit (+1.11 kB since Review 3) |
| `dist/assets/world-data-BAllhii2.js` | 498.90 kB | 126.60 kB | Very close to 500 kB (+3.53 kB since Review 3) |
| `dist/assets/pixi-BFeVXJCL.js` | 568.25 kB | 163.07 kB | Third-party PixiJS chunk |
| `dist/assets/ui-DxN2RbPx.js` | 1,456.62 kB | 384.85 kB | Large UI chunk (unsplit, +2.42 kB) |
| `dist/assets/dex-BuURAdgW.js` | 1,717.11 kB | 319.81 kB | Showdown Dex data chunk |
| `dist/assets/learnsets-EAOYSQJV-BZs3L5D2.js` | 3,170.55 kB | 405.16 kB | Showdown learnsets chunk (lazy) |

## 10-Point Review Checklist Status

1. **Architectural Purity & Layer Boundary Scan:** PASS — 0 DOM/PixiJS/`ui`/`render` runtime imports in `src/core`, `src/world`, or `src/battle`.
2. **NPC Coordinates & Collision Integrity:** PASS — verified by `tests/world/mapEntityInvariants.test.ts` and `tests/world/npcReachabilityInvariants.test.ts`.
3. **Map Connectivity & Reciprocal Warps:** PASS — verified by `tests/world/mapEntityInvariants.test.ts`.
4. **Automated Test Suite:** PASS — **521 suites / 8,458 tests** passed in `npm run review`; **+1 suite / +2 tests** added in `tests/qa/review4Invariants.test.ts` (522 suites / 8,460 tests).
5. **Production Bundle Budgets & Code Splitting:** PASS — `index.js` is 395.92 kB (< 500 kB). `world-data` (498.90 kB) is 1.10 kB under 500 kB; `ui` (1,456.62 kB) remains unsplit.
6. **Mobile Ergonomics & Zero UI Collision:** Not re-tested in a live browser during this headless review (no server started per task rules).
7. **Memory & Zero-Allocation Ticker Guarantees:**
   - **Fixed in `src/render/OverworldRenderer.ts`:** Cached `cullFrustumOpts`, `npcUpdateOpts`, `boundEnsureNpcSpriteLoaded`, and `boundIsEntityOnTallGrass` so `update()` mutates existing options objects in place and allocates **0 options objects and 0 closures** per frame (closing the open item from Review 3).
   - **Pure-logic ticker benchmark (`tests/OverworldTickerPerf.test.ts`):**
     - `goldenrod_city`: 10,000 frames in 19.74 ms (**0.00197 ms/frame avg**, 700 steps)
     - `route_32`: 10,000 frames in 25.33 ms (**0.00253 ms/frame avg**, 597 steps)
   - **Remaining minor allocation (left open):** `src/world/GridPhysics.ts:601` allocates `{ x: entity.x, y: entity.y }` on tile-entry transitions only (not every idle frame).
8. **Algorithmic Efficiency & Performance Optimization Audit:** PASS — no regressions found; `OverworldTickerCoordinator` remains under 0.003 ms/frame average on busy maps.
9. **Continuous Test Fortification & Regression Invariant Analysis:**
   - Audited the last 40 commits (`524cc72..7b01376`).
   - Found that `461-cosmetic-rows-batch-h.md` only guarded `#box-release-btn` for inline `!important` on `background`/`color`/`border`. Added a `src/ui/`-wide invariant test in `tests/qa/review4Invariants.test.ts`, which immediately caught **`#box-swap-btn`** in `src/ui/BoxManagementUI.ts` (blocking `.nk-btn-primary:hover` and `.nk-btn-danger:hover`!). Fixed `#box-swap-btn`.
   - Added a second invariant in `tests/qa/review4Invariants.test.ts` verifying `OverworldRenderer.update()` reuses its options objects and bound callbacks across frames.
   - Found **54 out of 59** directional `bg_event`s (`BGEVENT_UP`/`DOWN`/`LEFT`/`RIGHT`) from `scripts/pokecrystal_raw/maps__*.asm` exist in map JSONs without a facing field (only the 5 `team_rocket_base_b1f` cameras have an ad-hoc guard). Logged in `OPEN_ITEMS.md` rather than modifying 54 map JSONs during a periodic review.
10. **Agent Ergonomics & Modularization Compliance Audit:** PASS — 898/898 files under 800 lines and 42,000 bytes. Watchlist near ceilings:
    - `src/main.ts`: 598 lines, **41,791 bytes** (**209 B headroom**)
    - `src/ui/start-menu/PokedexModalRenderer.ts`: 732 lines, **39,278 bytes**
    - `tests/world/mahoganyRocketHideout.test.ts`: **761 lines**
    - `src/render/OverworldRenderer.ts`: **755 lines**, **32,378 bytes**
    - `src/core/SaveStateReconciler.ts`: **749 lines**
    - `src/battle/state/BattleMoveAndItemExecutor.ts`: **748 lines**
    - `src/world/npcs/ecruteakToRoute39Npcs.ts`: **749 lines**
    - `src/ui/BoxManagementUI.ts`: **744 lines**

## Fixes Made in This Review
- `src/render/OverworldRenderer.ts`: cached `cullFrustumOpts`, `npcUpdateOpts`, `boundEnsureNpcSpriteLoaded`, and `boundIsEntityOnTallGrass` to eliminate 2 object allocations and 2 arrow-closure allocations per frame in `update()`.
- `src/ui/BoxManagementUI.ts`: removed inline `!important` from `#box-swap-btn` (`background`, `color`, `border`) so `.nk-btn-primary:hover` and `.nk-btn-danger:hover` apply cleanly.

## New Invariant Tests Added
- `tests/qa/review4Invariants.test.ts` (2 tests, 12 ms):
  1. `OverworldRenderer.update` reuses `cullFrustumOpts` / `npcUpdateOpts` and bound callbacks across frames while updating `cameraTargetX` in place.
  2. Every `<button>` inline `style="..."` across all `src/ui/**/*.ts` files omits `!important` on `background`, `color`, and `border`.

## Open Items Left Unchanged
- **54 directional `bg_event`s lack facing metadata** in map JSONs (`BGEVENT_UP`/`DOWN`/`LEFT`/`RIGHT`, vs. `scripts/pokecrystal_raw/maps__*.asm`). Only the 5 `team_rocket_base_b1f` security cameras are guarded in code (`CosmeticBgEventGuards.ts`).
- **Leftover temporary test `tests/world/zz_tmp_pair.test.ts`** (writes `/tmp/me176b.txt`; brought back by the revert of `451-cosmetic-rows-batch-c.md`).
- **Modals checking `Escape` directly instead of shared `isMenuBackKey(e)`** (`OverworldModalRegistry.ts`, `BugReportModal.ts`, `DiplomaModalUI.ts`, `BugContestSpecimenSwapModal.ts`, `DayCareModalUI.ts`, `BoxManagementUI.ts`, `RuinsPuzzleModalUI.ts`, `UnownWordsModalUI.ts`, `EvolutionSceneUI.ts`, `BoxStylesAndReleaseModal.ts`).
- **Tile-transition `{ x, y }` allocation** in `src/world/GridPhysics.ts:601`.
- **`src/main.ts` byte ceiling headroom:** 41,791 / 42,000 bytes (209 B remaining).
- **Bundle chunk monitoring:** `dist/assets/world-data-*.js` (498.90 kB raw — 1.10 kB under 500 kB) and `dist/assets/ui-*.js` (1,456.62 kB raw / 384.85 kB gzip).
- **Live browser check** for mobile ergonomics & UI collision (not run because servers are disallowed in this review).
