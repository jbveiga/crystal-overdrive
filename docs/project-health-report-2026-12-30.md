# Crystal Overdrive — Project Health & Optimization Report (2026-12-30)

Generated from `npm run review` (`scripts/project-optimization-review.cjs`) on 2026-12-30.

## Summary
- **Review Command Exit Code:** `0` (0 automated issues)
- **Automated Test Baseline:** **486 suites / 8,135 tests passed** (0 failures, 0 regressions)
- **Layer Boundary Violations (`src/core`, `src/world`, `src/battle`):** **0**
- **File Ceiling Audit (<= 800 lines, <= 42,000 bytes):** **855 files audited, 0 violations**
  - Largest by lines: `tests/world/mahoganyRocketHideout.test.ts` (**761 lines**)
  - Largest by bytes: `src/main.ts` (**41,705 bytes** — only **295 bytes** below the 42,000-byte ceiling)
- **Semantic Routing Index & `@sections` Headers:** **100% of `src/` files indexed** in `ARCHITECTURE.md` Section 0, 0 broken paths, and all files > 200 lines include `@fileoverview` and `@sections`.
- **NPC Walkability & Warp Integrity:** **100% passed** via `tests/world/mapEntityInvariants.test.ts` (5/5 tests).

## Bundle Chunk Sizes (`npm run build`)

| Chunk | Raw Size | Gzip Size | Status vs. Budget |
| :--- | ---: | ---: | :--- |
| `dist/assets/audio-DeDAKqPH.js` | 36.46 kB | 9.88 kB | Clean |
| `dist/assets/vendor-Bkg5w1TB.js` | 98.58 kB | 38.25 kB | Clean |
| `dist/assets/index-CGmKdW4v.js` | 392.41 kB | 111.49 kB | Under 500 kB limit |
| `dist/assets/world-data-DWVvQeDR.js` | 495.20 kB | 125.30 kB | Near 500 kB (data chunk) |
| `dist/assets/pixi-BFeVXJCL.js` | 568.25 kB | 163.07 kB | Third-party PixiJS chunk |
| `dist/assets/ui-BYIZuv24.js` | 1,443.77 kB | 381.46 kB | Large UI chunk (unsplit) |
| `dist/assets/dex-BuURAdgW.js` | 1,717.11 kB | 319.81 kB | Showdown Dex data chunk |
| `dist/assets/learnsets-EAOYSQJV-BZs3L5D2.js` | 3,170.55 kB | 405.16 kB | Showdown learnsets chunk |

## 10-Point Review Checklist Status

1. **Architectural Purity & Layer Boundary Scan:** PASS — 0 DOM/PixiJS/`ui`/`render` runtime imports in `src/core`, `src/world`, or `src/battle`.
2. **NPC Coordinates & Collision Integrity:** PASS — verified by `tests/world/mapEntityInvariants.test.ts`.
3. **Map Connectivity & Reciprocal Warps:** PASS — verified by `tests/world/mapEntityInvariants.test.ts`.
4. **Automated Test Suite:** PASS — 486 suites / 8,135 tests passed.
5. **Production Bundle Budgets & Code Splitting:** PASS — `index.js` is 392.41 kB (< 500 kB). Note: `ui` (1,443.77 kB) and `world-data` (495.20 kB) are worth monitoring in future splits.
6. **Mobile Ergonomics & Zero UI Collision:** Not re-tested in a live browser during this headless review (no server started per task rules).
7. **Memory & Zero-Allocation Ticker Guarantees:**
   - **Verified clean:** `src/main.ts` already reuses `cachedTickerContext` across frames; Bug Contest clock check in `OverworldTickerCoordinator.updateOverworldTick` performs no per-frame allocation.
   - **Fixed in this review:** Guarded `stepMovingBoulders(...)` in `src/world/OverworldTickerCoordinator.ts` with a zero-allocation `hasMovingBoulder(activeNpcs)` helper extracted into `src/world/strengthBoulders.ts` so the context object, 2 `.bind(overworldHUD)` calls, and 2 arrow functions are no longer allocated on every idle tick, while keeping `OverworldTickerCoordinator.ts` within the 750-line invariant (**749 lines**).
   - **Left open (reported, not refactored):**
     - `OverworldTickerCoordinator.updateOverworldTick` still creates per-frame arrow closures passed to `GridPhysics.updateEntity` for the player (`isWalkable`, `onTileEntered`, `onLedgeJump`, `onBump`, `onTryStepBlocked`) and one `isWalkable` closure per non-`STILL` NPC each tick.
     - `GridPhysics.updateEntity` allocates `{ x: entity.x, y: entity.y }` inside `onTileEntered` (on tile-entry transitions only, not every idle frame). Reusing a single mutable object across callers is unsafe if any callback retains the reference asynchronously, so it was left as-is.
8. **Algorithmic Efficiency & Performance Optimization Audit:** No new regressions found; `stepMovingBoulders` idle allocation removed.
9. **Continuous Test Fortification & Regression Invariant Analysis:** Existing universal invariant suite (`tests/world/mapEntityInvariants.test.ts`, `tests/MapData.test.ts`, `tests/world/strengthBouldersEveryMap.test.ts`, `tests/GridPhysics.test.ts`) ran and passed (66/66 tests in 1.68s).
10. **Agent Ergonomics & Modularization Compliance Audit:** PASS — 855/855 files under 800 lines and 42,000 bytes. Watchlist near ceilings:
    - `src/main.ts`: 599 lines, **41,705 bytes** (295 B headroom)
    - `src/ui/start-menu/PokedexModalRenderer.ts`: 733 lines, **39,278 bytes**
    - `tests/world/mahoganyRocketHideout.test.ts`: **761 lines** (39 lines headroom)
    - `tests/MapData.test.ts`: **751 lines**
    - `src/world/OverworldTickerCoordinator.ts`: **749 lines** (after extracting `hasMovingBoulder` helper)
    - `src/core/SaveStateReconciler.ts`: **750 lines**
    - `src/battle/state/BattleMoveAndItemExecutor.ts`: **749 lines**

## Code Optimization & Performance Refactorings
- `src/world/strengthBoulders.ts`: Added zero-allocation `hasMovingBoulder(activeNpcs)` helper.
- `src/world/OverworldTickerCoordinator.ts`: Guarded `stepMovingBoulders(...)` with `hasMovingBoulder(activeNpcs)`, eliminating 5 allocations per idle frame (1 options object + 2 `.bind()` calls + 2 arrow functions) while keeping the file at 749 lines (<= 750).

## New Invariant Tests Added
- None (existing tests already cover `GridPhysics`, `MapData`, `mapEntityInvariants`, and `strengthBouldersEveryMap`).

## Unfixed / Open Items
- Per-frame callback closures in `OverworldTickerCoordinator.updateOverworldTick` (player + non-`STILL` NPC `GridPhysics.updateEntity` calls).
- Tile-transition `{ x, y }` allocation in `GridPhysics.updateEntity` `onTileEntered`.
- `src/main.ts` byte ceiling headroom (41,705 / 42,000 bytes).
- Large unsplit `ui` chunk (1,443.77 kB raw / 381.46 kB gzip) and `world-data` chunk approaching 500 kB (495.20 kB raw).
- Live browser check for mobile ergonomics & UI collision (not run because servers are disallowed in this environment).
