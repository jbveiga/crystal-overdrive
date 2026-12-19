# Open items (noticed, not yet queued)

## Project review, 2026-11-28
- [ ] Enable TypeScript `strict` (33 errors when measured on 2026-11-28 and 2026-12-19; **5 errors remain in 4 files** after fixing 28 with real types, so `strict` is still off in `tsconfig.json`). All 5 remaining errors are pinned by existing tests that assert the current runtime values:
  - `src/world/interactions/FastShipAndVermilionInteractions.ts:131` (`p.status = undefined`, TS2322; `tests/world/ssAquaAndVermilion.test.ts:194` expects `toBeUndefined()`, whereas `StatusCondition` uses `'NONE'` and `BattleMoveAndItemExecutor.ts:436` checks `defender.status === 'NONE'`).
  - `src/world/interactions/MahoganyRocketHideoutInteractions.ts:65` (`p.status = undefined`, TS2322; `tests/world/mahoganyRocketHideout.test.ts:347` expects `toBeUndefined()`).
  - `src/world/interactions/Route27AndTohjoFallsInteractions.ts:78` (`p.status = undefined`, TS2322; `tests/world/route27AndTohjoFalls.test.ts:269` expects `toBeUndefined()`).
  - `src/world/interactions/FieldObstacleDispatcher.ts:222` (2 errors: `ctx.inventory.balls['master_ball']`, TS2551; `tests/world/ruinsOfAlphAndCelebiStoryArc.test.ts:188` expects `balls['master_ball']` to be `1`, whereas `PokeballId` uses `'master-ball'`).
  - Also noticed while aligning `AudioManager['playSfx']`: `src/world/OverworldItemfinderAndNpcStepper.ts:407` calls `ctx.audioManager?.playSfx?.('sfx_alarm')` (hidden by `OverworldTickerContext.audioManager: any`), and no `sfx_alarm` asset exists in `public/assets/audio/sfx/`.
- [ ] Type-check `tests/` (about 140 errors when measured).
- [ ] Dev dependency advisories; fixing needs a major Vitest upgrade.
- [ ] Confirm two one-way warps: Goldenrod Underground switch room -> Goldenrod City; Underground warehouse -> Dept Store 1F.
- [ ] Not audited: mobile layout, ticker allocations, algorithm efficiency.
- [ ] Hygiene: two lockfiles (`bun.lock` was not updated for `playwright-core`), `metadata.json` Gemini capability.

## agent-queue-kit adoption, 2026-11-29
- [ ] `SuicuneAndBeastsCutscenes.ts` returns early under test, so its timed sequences are never tested.
- [ ] Many tests read source text instead of testing behaviour.

## Town map wild species, 2026-12-03
- [ ] No wild table anywhere contains mareep, flaaffy, girafarig, vulpix, mankey, pinsir or scyther, so they were removed from the town map; decide whether to add them to map encounters.
- [ ] Fishing rods (`old_rod`, `good_rod`, `super_rod`), Headbutt trees, and a Bug-Catching Contest encounter pool (`butterfree`, `beedrill`, `pinsir`, `scyther` in National Park) have no wild encounter mechanics yet.

## Water encounters parity, 2026-12-19
- [ ] `scripts/pokecrystal_raw/data__wild__kanto_water.asm` is not present in the local snapshot (only `data__wild__johto_water.asm`, `data__wild__johto_grass.asm`, and `data__wild__kanto_grass.asm` exist). `tohjo_falls.json` and `route_27.json` (plus other Kanto water maps such as `route_19`–`route_26`, `pallet_town`, `vermilion_city`, `cerulean_city`, `fuchsia_city`, `cinnabar_island`) have no `waterEncounters` because they are not in `data__wild__johto_water.asm`; `TOHJO_FALLS` and `ROUTE_27` appear in `data__wild__kanto_grass.asm`, so their water tables belong to the missing `kanto_water.asm` rather than `johto_water.asm`.
- [ ] `dark_cave_violet_entrance.json`, `dark_cave_blackthorn_entrance.json`, and `blackthorn_city.json` have canonical `waterEncounters` from `data__wild__johto_water.asm`, but currently contain `0` water tiles (`collisionGrid === 3`) in their map files.
- [ ] Unlisted static/gift species at landmarks with `wildSpecies` (`celebi` in `ilex_forest`, `suicune`/`ho-oh` in `tin_tower`, Odd Egg in `route_34`/`day_care`, Kenya `spearow` in `route_35`) are not in `wildSpecies`.

## Preload asset cleanup, 2026-12-03
- [ ] `public/assets/sprites/pokeballs/` (34 PNGs) is unused at runtime (the game loads Poké Ball sprites from `public/assets/sprites/items/`), though `tests/MapData.test.ts` and `scripts/fetch-pokeballs-and-vfx.cjs` still reference it; decide whether to prune the unused folder.

## Pokédex modal styles, 2026-12-19
- [x] `src/ui/start-menu/TrainerCardAndSaveRenderer.ts` still has literal `"${S.flexBetween}"` and `"${S.backBtn}"` placeholder strings in `S` (restored from `6c2e874^` and `KNOWN_STYLE_PLACEHOLDER_FILES` emptied in `tests/ui/pokedexModalStyles.test.ts`).
- [x] `tests/helpers/MockDomEnv.ts` `MockElement.innerHTML` attribute parser (`[^"']*`) truncates double-quoted `style="..."` values at embedded single quotes (e.g. `font-family: 'Space Mono'`). (Fixed via paired quote matching `(?:"([^"]*)"|'([^']*)')`; covered by `tests/helpers/MockDomEnv.test.ts`.)

## Pokédex roster typography & contrast, 2026-12-19
- [ ] Live browser visual verification at `1280x800` (actual rendered row count, scrolling, wrapping of long dual-types, and visual dimming of unseen rows without `opacity: 0.6`) and at `375px` (stacked 3-column layout, header pill wrap, filter ribbon scroll, habitat chips, and stage bay pills) has not been performed yet.
- [ ] `scripts/pokecrystal_raw/` contains maps, tilesets, trainers, and wild encounter files only (no Pokédex UI/engine asm files).

## Trainer Card & Save styles, 2026-12-19
- [ ] `StartMenuUI.openBugContestLeaderboard()` has no button or keyboard shortcut wired in `src/` (only callable programmatically or via tests).
- [ ] Unused `S` entries (`cardSection`, `telemetryPill`, `subMono`) remain in `src/ui/start-menu/TrainerCardAndSaveRenderer.ts`.
- [ ] Visual appearance of the Trainer Card, Contest Leaderboard, and Save Confirm modals has not yet been inspected in a live browser.

## Start menu & BUG button layout, 2026-12-19
- [ ] Other panels (`#party-management-modal`, `#bag-modal`, `#pokedex-modal`, `#town-map-modal`) were not checked visually at 375 wide for overlap with `#github-report-issue-btn`. Because `mountGitHubReportButton` appends `#github-report-issue-btn` (`z-index: 50`) to `#ui-overlay` after `#modal-container` (`z-index: 50`), `#modal-container`'s stacking context traps all child modals behind the BUG button even when their own `z-index` is higher (e.g. `55`, `65`, `1000`).
- [ ] Start menu position below the BUG button and 9-row fit at `375x700` were proved by CSS/rect evaluation tests only; not yet visually verified in a live browser.

## Keyboard focus-visible styles, 2026-12-19
- [ ] Visual appearance of the `#FFD028` `:focus-visible` outline while tabbing through live buttons, inputs, and selects has not yet been inspected in a real browser.

## Reduced motion styles, 2026-12-19
- [ ] Non-reduced-motion CSS still contains `transition: all` declarations and layout-property animations across `src/ui` (out of scope for the reduced-motion media override).
- [ ] Reduced-motion rendering (and the `#title-unlock-gate` prompt resting at `opacity: 1`) has not yet been visually inspected in a real browser with `prefers-reduced-motion: reduce` enabled.

## Pewter City Silver Wing, 2026-12-19
- [ ] `tests/world/townMapWildSpecies.test.ts:89` still mentions "no in-game Silver Wing giver yet — see OPEN_ITEMS.md" inside its `mechanism` text (left untouched to avoid editing existing tests).
- [ ] Pewter City Gramps overworld sprite/dialogue and the `SILVER WING` `KEY ITEM` card in `BagAndMartUI` have not yet been visually inspected in a live browser.

## Map species ID normalization, 2026-12-19
- [ ] `route_38.json` and `route_39.json` still contain `farfetchd` (already documented as `KNOWN_EXTRAS` in `tests/world/wildEncounterTimeOfDayCanon.test.ts` and asserted in `tests/world/route38AndRoute39Completion.test.ts`, though absent from `scripts/pokecrystal_raw/data__wild__johto_grass.asm`).
- [ ] Live browser visual verification of Nidoran♂/♀/Farfetch’d wild battles, Town Map cards, and Pokédex habitat chips has not been performed.

## Moon Stone evolvers & trainer species IDs, 2026-12-19
- [ ] `src/world/npcs/newBarkToSproutTowerNpcs.ts` lines 522 (`sage_troy`, Lv. 7) and 546 (`elder_li`, Lv. 10) still use `'hoot-hoot'` instead of canonical `'hoothoot'`. `tests/MapData.test.ts:607` asserts `speciesId: 'hoot-hoot', level: 10`, so changing `elder_li` requires a written exception to update that test.
- [ ] `src/world/npcs/goldenrodCityNpcs.ts:147` (`cooltrainer_kate` on `route_34`) has an invalid move `'spikedepp'` on her Cloyster, which throws `Move "spikedepp" does not exist in Dex.` inside `BattleController.buildTrainerTeamInstances`.
- [ ] `src/ui/start-menu/pokedexData.ts:19` uses `id: 'hoot-hoot'` instead of `'hoothoot'`.
- [ ] `src/ui/battle/BattleBagAndPartySubModal.ts:367-380` (`allBallMeta`) omits Kurt's custom Apricorn balls (`moon-ball`, `lure-ball`, `level-ball`, `heavy-ball`, `love-ball`, `friend-ball`), so players cannot select a Moon Ball from the Battle Bag UI even though `CatchCalculator` supports it and `KurtCraftingManager` crafts it.
- [ ] `scripts/pokecrystal_raw/` does not include `data__pokemon__evos_attacks.asm` or item-effect asm files to compare Gen 2 Moon Ball / Moon Stone rules directly against the disassembly (checked via `@pkmn/dex` Gen 2 evolution data instead).

## Pokédex roster keyboard buttons, 2026-12-19
- [ ] ArrowUp/ArrowDown keyboard navigation between Pokédex roster rows is not implemented (only `Tab`/`Shift+Tab` through `<button>` rows and the `PREV`/`NEXT` buttons exist).
- [ ] Full-app live browser verification of the Pokédex modal (`npm run smoke` / interactive session) was not run in this task; only standalone headless Chrome DOM verification and Vitest suites were run.

## MockDomEnv attribute parser, 2026-12-19
- [ ] 5 legacy test files keep private `MockElement` clones using the old `([a-z0-9_-]+)=["']([^"']*)["']` attribute regex: `tests/RuinsPuzzleModalUI.test.ts`, `tests/DoubleBattles.test.ts`, `tests/PartyManagementUI.test.ts`, `tests/AgentModularArchitectureSlice4.test.ts`, and `tests/BugContestTournaments.test.ts`.
- [ ] 5 UI test files keep local quote-aware `parseHtmlTree` / tag-scanner helpers (also needed for nested DOM tree parsing) whose comments still reference the old `MockElement.innerHTML` truncation: `tests/ui/pokedexRosterTypography.test.ts`, `tests/ui/pokedexRosterKeyboard.test.ts`, `tests/ui/pokedexModalTypography.test.ts`, `tests/ui/trainerCardAndSaveStyles.test.ts`, and `tests/ui/pokedexModalStyles.test.ts`.
- [ ] `MockElement.getAttribute` still returns `this.attributes[attr] || null`, so empty-string attributes (`data-x=""` / `data-x=''`) return `null` from `getAttribute` even though `attributes['data-x']` is `""`.
- [ ] `MockElement.innerHTML` still parses tags flatly with `/<([a-z0-9]+)([^>]*)>/gi` (it does not build a nested tree or allow literal `>` inside quoted attribute values).
