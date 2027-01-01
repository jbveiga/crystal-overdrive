# Crystal Overdrive — Project Health & Optimization Report (2027-01-01)

Generated from `npm run review` (`scripts/project-optimization-review.cjs`) on 2027-01-01, following the 29 tasks completed since the previous periodic review (`418-periodic-project-review.md`).

## Summary
- **Review Command Exit Code:** `0` (0 automated issues)
- **Automated Test Baseline:** **508 suites / 8,315 tests passed** at `npm run review`; **509 suites / 8,318 tests** after adding `tests/world/npcReachabilityInvariants.test.ts` (+1 suite, +3 tests)
- **Layer Boundary Violations (`src/core`, `src/world`, `src/battle`):** **0**
- **File Ceiling Audit (<= 800 lines, <= 42,000 bytes):** **880 files audited, 0 violations**
  - Largest by lines: `tests/world/mahoganyRocketHideout.test.ts` (**761 lines**)
  - Largest by bytes: `src/main.ts` (**41,777 bytes** — only **223 bytes** below the 42,000-byte ceiling; **598 lines**)
- **Semantic Routing Index & `@sections` Headers:** **100% of `src/` files indexed** in `ARCHITECTURE.md` Section 0, 0 broken paths, and all files > 200 lines include `@fileoverview` and `@sections`.
- **NPC Walkability & Warp Integrity:** **100% passed** via `tests/world/mapEntityInvariants.test.ts` (5/5 tests) and new `tests/world/npcReachabilityInvariants.test.ts` (3/3 tests).

## Bundle Chunk Sizes (`npm run build`)

| Chunk | Raw Size | Gzip Size | Status vs. Budget |
| :--- | ---: | ---: | :--- |
| `dist/assets/audio-DeDAKqPH.js` | 36.46 kB | 9.88 kB | Clean |
| `dist/assets/vendor-Bkg5w1TB.js` | 98.58 kB | 38.25 kB | Clean |
| `dist/assets/index-Cr-q2KQl.js` | 394.81 kB | 112.18 kB | Under 500 kB limit |
| `dist/assets/world-data-B2u3n4Jl.js` | 495.37 kB | 125.46 kB | Near 500 kB (data chunk) |
| `dist/assets/pixi-BFeVXJCL.js` | 568.25 kB | 163.07 kB | Third-party PixiJS chunk |
| `dist/assets/ui-C6ZkNW-l.js` | 1,454.20 kB | 383.99 kB | Large UI chunk (unsplit) |
| `dist/assets/dex-BuURAdgW.js` | 1,717.11 kB | 319.81 kB | Showdown Dex data chunk |
| `dist/assets/learnsets-EAOYSQJV-BZs3L5D2.js` | 3,170.55 kB | 405.16 kB | Showdown learnsets chunk (lazy) |

## 10-Point Review Checklist Status

1. **Architectural Purity & Layer Boundary Scan:** PASS — 0 DOM/PixiJS/`ui`/`render` runtime imports in `src/core`, `src/world`, or `src/battle`.
2. **NPC Coordinates & Collision Integrity:** PASS — verified by `tests/world/mapEntityInvariants.test.ts` (5/5) and new `tests/world/npcReachabilityInvariants.test.ts` (3/3).
3. **Map Connectivity & Reciprocal Warps:** PASS — verified by `tests/world/mapEntityInvariants.test.ts`.
4. **Automated Test Suite:** PASS — **508 suites / 8,315 tests** passed in `npm run review`; **+1 suite / +3 tests** added in `tests/world/npcReachabilityInvariants.test.ts` (509 suites / 8,318 tests).
5. **Production Bundle Budgets & Code Splitting:** PASS — `index.js` is 394.81 kB (< 500 kB, +2.40 kB since 2026-12-30). `world-data` (495.37 kB) is just under 500 kB; `ui` (1,454.20 kB) remains unsplit.
6. **Mobile Ergonomics & Zero UI Collision:** Not re-tested in a live browser during this headless review (no server started per task rules). See `docs/browser-verify-2027-01-01.md` for the latest live headless Chrome verification pass.
7. **Memory & Zero-Allocation Ticker Guarantees:**
   - **Verified clean in `OverworldTickerCoordinator.ts`:** Previously open per-frame callback closures were eliminated (ticket `422-ticker-no-per-frame-closures.md`). `OverworldTickerCoordinator` now uses static cached callbacks (`playerWalkableCheck`, `npcWalkableCheck`, `playerLedgeJump`, `playerBump`, `playerBoulderDust`, `playerTryStepBlocked`, `playerTileEntered`) and guards `stepMovingBoulders` with `hasMovingBoulder(activeNpcs)`.
   - **Pure-logic ticker benchmark (`tests/OverworldTickerPerf.test.ts`):**
     - `goldenrod_city`: 10,000 frames in 19.01 ms (**0.00190 ms/frame avg**, 700 steps)
     - `route_32`: 10,000 frames in 24.79 ms (**0.00248 ms/frame avg**, 597 steps)
   - **Remaining minor allocations (left open, documented):**
     - `src/render/OverworldRenderer.ts:645-672` (`update()`): allocates an options object for `cullFrustumTilesAndItems({ ... })`, an options object for `updateNpcSprites({ ... })`, and 2 arrow closures (`ensureNpcSpriteLoaded`, `isEntityOnTallGrass`) per frame.
     - `src/world/GridPhysics.ts:601`: allocates `{ x: entity.x, y: entity.y }` on tile-entry transitions only (not every idle frame).
8. **Algorithmic Efficiency & Performance Optimization Audit:** PASS — no regressions found; `OverworldTickerCoordinator` runs under 0.003 ms/frame average on busy maps.
9. **Continuous Test Fortification & Regression Invariant Analysis:**
   - Audited the 29 tasks completed since `418-periodic-project-review.md` (`e1aa275..HEAD`).
   - Found that bug 4 in `447-browser-verify-batch-and-menus.md` (`goldenrod_dept_store_2f_clerk_13_6` missing `talkAcrossCounter: true`) had no dataset-wide invariant test.
   - Added `tests/world/npcReachabilityInvariants.test.ts` (3 tests, 10 ms), which immediately uncovered **3 more counter NPCs missing `talkAcrossCounter: true`**. All 3 were fixed.
   - Also audited `Escape` vs `isMenuBackKey` across `src/ui/` (inspired by Kurt Crafting Modal in `447`): 9 modals still check `e.key === 'Escape'` directly instead of `isMenuBackKey(e)` (listed in Open Items).
10. **Agent Ergonomics & Modularization Compliance Audit:** PASS — 880/880 files under 800 lines and 42,000 bytes. Watchlist near ceilings:
    - `src/main.ts`: 598 lines, **41,777 bytes** (223 B headroom — down from 295 B on 2026-12-30)
    - `src/ui/start-menu/PokedexModalRenderer.ts`: 732 lines, **39,278 bytes**
    - `tests/world/mahoganyRocketHideout.test.ts`: **761 lines** (39 lines headroom)
    - `src/core/SaveStateReconciler.ts`: **749 lines**
    - `src/battle/state/BattleMoveAndItemExecutor.ts`: **748 lines**
    - `src/world/npcs/ecruteakToRoute39Npcs.ts`: **744 lines**
    - `src/ui/BoxManagementUI.ts`: **744 lines**
    - `src/world/StoryCutscenes.ts`: **742 lines**
    - `src/ui/BattleHUD.ts`: **742 lines**

## Fixes Made in This Review
- `src/world/npcs/goldenrodCityNpcs.ts`: added `talkAcrossCounter: true` to `goldenrod_bike_shop_clerk` (`(7,2)` facing `LEFT` behind counter).
- `src/world/npcs/kantoCeladonNpcs.ts`: added `talkAcrossCounter: true` to `celadon_dept_store_1f_receptionist` (`(10,1)` facing `DOWN` behind counter; verified against `scripts/pokecrystal_raw/maps__CeladonDeptStore1F.asm`) and `celadon_game_corner_receptionist` (`(3,2)` facing `DOWN` behind counter).

## New Invariant Tests Added
- `tests/world/npcReachabilityInvariants.test.ts` (3 tests, ~10 ms):
  1. Every non-water NPC (excluding `isObstacle`, `HIDDEN`, and water-surrounded `union_cave_lapras`) has either an orthogonally adjacent walkable tile (`0`/`2`) or `talkAcrossCounter: true` across a solid tile (`1`).
  2. Every `OPEN_MART` and `HEAL_AND_SAVE` NPC is reachable adjacently or across a counter.
  3. Every `clerk`, `nurse`, and `receptionist` facing a solid tile (`1`) with a walkable tile (`0`/`2`) directly beyond it has `talkAcrossCounter: true`.

## Unfixed / Open Items
- **Modals bypassing shared `isMenuBackKey(e)`** (`Escape` only, missing `X`/`Backspace` parity): `OverworldModalRegistry.ts`, `BugReportModal.ts`, `DiplomaModalUI.ts`, `BugContestSpecimenSwapModal.ts`, `DayCareModalUI.ts`, `BoxManagementUI.ts`, `RuinsPuzzleModalUI.ts`, `UnownWordsModalUI.ts`, `EvolutionSceneUI.ts`.
- **Minor per-frame allocations in `src/render/OverworldRenderer.ts:645-672`** (`cullFrustumTilesAndItems` / `updateNpcSprites` options objects + 2 arrow closures).
- **Tile-transition `{ x, y }` allocation** in `src/world/GridPhysics.ts:601`.
- **`src/main.ts` byte ceiling headroom:** 41,777 / 42,000 bytes (223 B remaining).
- **Large unsplit `ui` chunk** (1,454.20 kB raw / 383.99 kB gzip) and `world-data` chunk near 500 kB (495.37 kB raw).
- **Live browser check** for mobile ergonomics & UI collision (not run because servers are disallowed in this review).
