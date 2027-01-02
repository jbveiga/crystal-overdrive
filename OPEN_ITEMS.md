# Open items (noticed, not yet queued)

## Final sweep of MISSING rows (2027-01-02)
- **Done (docs only — zero production code or tests changed):** Re-verified all **29** remaining raw `**MISSING**` rows in [docs/open-items-triage.md](docs/open-items-triage.md) across every area against current code and `scripts/pokecrystal_raw/`, and reconciled Summary Counts + Counts by Area against the actual 413 raw table rows.
  - **Marked `ALREADY FIXED` (2):** 2026-11-28 review note (audited in Periodic Project Reviews 1–4, `docs/project-health-report-2027-01-01-review-4.md`); Second Johto map events pass L440 (`azalea_poke_center_gentleman_9_6`, `olivine_cafe_fishing_guru_7_3`, `goldenrod_dept_store_6f_lass_10_2`, `dj_mary` at `(14,6)`, captain's cabin trash can `(4,25)` in `bgEvents`).
  - **Reclassified (2):** Corrupt & old save live browser/IndexedDB check → `COSMETIC`; Trainer House CAL2 (Mystery Gift IR/link) → `WON'T COPY` (CAL3 DVs already applied).
  - **Partially fixed note updated (1):** `copycats_house_2f` `(2,1)` (`copycats_monster_doll`) is already placed in `src/world/npcs/kantoSaffronNpcs.ts:306`; `(6,1)` & `(7,1)` are solid `col=1` tiles blocked by `tests/NpcPathAndSpriteAudit.test.ts:377`.
- **Left open (`25` remaining `MISSING` rows, each with a one-line reason in `docs/open-items-triage.md`):**
  - **19 blocked by contradicting existing tests** (left untouched per policy without written exception): post-battle evolution (`friendshipLocationsAndTriggers.test.ts:310-323`), Slowpoke Well Lure Ball (`aidePotionAndSingleGifts.test.ts:227,269-277`), Master Ball sell / HM sell list (`martSelling.test.ts:71,147-164`), unreachable `MISTY_EVENT` (`MapDataEndgameAndDoors.test.ts:134`), walkable `WALL` warps, town map wild/static species (`townMapWildSpecies.test.ts`, `tinTowerWildEncounters.test.ts:190`), `goldenrod_dept_store_elevator` 3×3 vs 2×2 (`githubIssues27Through34.test.ts:153`), Dance Theater stage edge (`danceTheaterStage.test.ts:116-120`), Copycat dolls `(6,1)`/`(7,1)` (`NpcPathAndSpriteAudit.test.ts:377`), Johto pass 3 contradictions, Ruins of Alph warp order (`fiveGameplayBugsAudit.test.ts`, `dungeonsAndInventoryFixes.test.ts`), Cianwood Eusine walk (`suicuneAndBeastsCutscenes.test.ts:64`), Rooftop Super Nerd `(14,6)` (`earlyJohtoOriginalEvents.test.ts`), Union Cave/Underground count-pinned trainers (`UnionCaveMapping.test.ts:222,234`), Ecruteak Gym gramps (`burnedTowerAndEcruteakGym20Bugs.test.ts` EG-01), Goldenrod Machop OT ID `25740` (`githubIssues27Through34.test.ts`, `npcTrades.test.ts`).
  - **6 large scope / missing assets / deliberate extras:** bedroom decorations (`ToggleMaptileDecorations` — no assets & `players_house_2f` `bgEvents` pinned), partial specials (`BattleTower`, `MapRadio`, `MagnetTrain`, `PhotoStudio`, `SweetScent`), `executive_proton` / `victory_road_rival` alias/dynamic trainer entries, Game Corner machine `bgEvents` (work from code) & captain's cabin trash can, early Johto phone rematches, Johto pass 5 remaining summary.

## Definition of Done audit (2027-01-02)
- **Done:** Wrote [docs/definition-of-done-audit-2027-01-02.md](docs/definition-of-done-audit-2027-01-02.md) across all six prompt areas (**Story**, **Content**, **Mechanics**, **Quality**, **Open items**, **Accessibility**) and added `tests/qa/definitionOfDoneInvariants.test.ts` (3 tests, 35 ms).
- **Note:** `AGENTS.md` in this worktree ends at section 9 (`## 9. Queue workflow`); section 10.3 is absent from `AGENTS.md` here, so items were audited against the six named areas rather than invented 10.3 text.
- **Left open:**
  - **Live-browser mechanics verification (`unproven`):** Run `node scripts/browser-playthrough.cjs --mechanics` (Fishing, Headbutt trees, Bug-Catching Contest) against a built `dist/` bundle and record the report.
  - **Uninterrupted New Game → Red browser playthrough (`partly`):** Resolve the `Vermilion Gym: Cut tree and trash-can switches` timeout in `scripts/browser-playthrough.cjs` and run end-to-end.
  - **Mobile viewport checks (`partly`):** Re-verify touch targets (`>= 44×44px`), screen layout, and real-device frame times (hardware WebGL) in a live mobile browser.
  - **Leftover temp test & baseline diffs (`partly`):** Remove `tests/world/zz_tmp_pair.test.ts`, add facing metadata for the 54 remaining directional `bg_event`s, migrate the 10 remaining modals from raw `Escape` to `isMenuBackKey(e)`, and resolve remaining `MISSING` rows blocked by existing tests (see full table in `docs/definition-of-done-audit-2027-01-02.md`).

## Story gate reachability audit (2027-01-02)
- **Done:** `tests/world/storyGateReachability.test.ts` (8 tests, ~0.14 s): 28 gates and 44 events walked from a new game reach all 364 maps with no cycle; every row is pinned to its source text. Table: [docs/story-gate-reachability.md](docs/story-gate-reachability.md). No unreachable or cyclic gate was found, so no game code changed.
- **Left open:**
  - Obstacles inside one map (single Cut trees, Strength boulders, Rock Smash rocks, Whirlpool and Waterfall tiles, Flash caves, invisible floors) are not modelled tile by tile; only the Radio Tower 3F shutter is flood-filled on the real collision grid. A tile-level pass over all maps is the next step.
  - `OverworldWarpProgressionGuards.ts` guards `azalea_town -> ilex_forest`, but no such warp exists in `world_maps.json` (the path goes through `ilex_forest_azalea_gate`), so that guard never fires; the Rival ambush there runs from `OverworldStoryStepEvents.ts` instead.
  - `EVENT_CLEARED_RADIO_TOWER` is read by the Tin Tower guard but never set (`radio_tower_liberated` does the same job).

## TM/HM obtainability audit (2027-01-02)
- **Fixed:**
  - `src/world/interactions/GoldenrodExpansionInteractions.ts`: `dept_5f_receptionist` now tracks per-TM flags (`got_dept_5f_tm21_frustration` / `got_dept_5f_tm27_return`) alongside `ENGINE_GOLDENROD_DEPT_STORE_TM27_RETURN`, so players can obtain both TM21 (Frustration) and TM27 (Return) on the same save while still preventing re-grants of an already-received TM.
  - Added `tests/world/tmHmObtainability.test.ts` (8 tests, 24 ms) covering all 57 TMs/HMs against `scripts/pokecrystal_raw/`.
  - Logged 2 extra TM shortcuts in `docs/extras-to-confirm.md` (rows 155–156: Route 16 Speech House TM02, Goldenrod Game Corner ¥5,500 / 500-coin promo TM).
- **Left open:**
  - **Goldenrod Dept. Store 5F receptionist (`dept_5f_receptionist`)** still lacks the original Sunday weekday gate and the `50–149` "somewhat happy" neutral branch (`maps__GoldenrodDeptStore5F.asm`), because existing tests (`goldenrodExpansionAndGateFixes.test.ts`, `tmGiftResell.test.ts`) invoke the handler without a Sunday clock.
  - **TM09 (PSYCH_UP)** is unobtainable in both original Crystal maps/shops (only reachable via Time Capsule Abra catch-rate quirk per `docs/design_flaws.md`) and our game.
  - **Raw ID strings** `TM37_SANDSTORM` (`Route27AndTohjoFallsInteractions.ts:51`, pinned by `tests/world/route27AndTohjoFalls.test.ts`) and `TM12_SWEET_SCENT` (`IlexForestInteractions.ts:377`, alongside `TM12`) remain non-canonical strings normalized downstream by `normalizeTmId`.
  - **Missing raw snapshot** `maps__NationalParkBugContest.asm` in `scripts/pokecrystal_raw/` (duplicate `TM_DIG` item ball; `maps__NationalPark.asm` is already present).
  - **Brock, Lt. Surge, Blaine, Blue** give no TM (owner decision, kept).

## Periodic Project Review 4 (2027-01-01)
- **Fixed / added:**
  - Wrote [docs/project-health-report-2027-01-01-review-4.md](docs/project-health-report-2027-01-01-review-4.md) from `npm run review` (exit 0: 521 suites / 8,458 tests, 0 boundary violations, 898/898 files <= 800 lines & <= 42,000 bytes, 100% `ARCHITECTURE.md` index integrity).
  - `src/render/OverworldRenderer.ts`: cached `cullFrustumOpts`, `npcUpdateOpts`, `boundEnsureNpcSpriteLoaded`, and `boundIsEntityOnTallGrass` in `update()` (eliminates 2 per-frame options objects and 2 arrow closures; closes the Review 3 open item).
  - `src/ui/BoxManagementUI.ts`: removed inline `!important` from `#box-swap-btn` (`background`, `color`, `border`) so `.nk-btn-primary:hover` and `.nk-btn-danger:hover` apply.
  - Added `tests/qa/review4Invariants.test.ts` (2 tests, 12 ms).
- **Left open:**
  - **54 directional `bg_event`s lack facing metadata** in map JSONs (`BGEVENT_UP`/`DOWN`/`LEFT`/`RIGHT` in `scripts/pokecrystal_raw/maps__*.asm`). Only the 5 `team_rocket_base_b1f` security cameras are guarded in code (`CosmeticBgEventGuards.ts`).
  - **Leftover temporary test `tests/world/zz_tmp_pair.test.ts`** (writes `/tmp/me176b.txt`; restored by the revert of `451-cosmetic-rows-batch-c.md`).
  - **Modals checking `Escape` directly instead of shared `isMenuBackKey(e)`** (`OverworldModalRegistry.ts`, `BugReportModal.ts`, `DiplomaModalUI.ts`, `BugContestSpecimenSwapModal.ts`, `DayCareModalUI.ts`, `BoxManagementUI.ts`, `RuinsPuzzleModalUI.ts`, `UnownWordsModalUI.ts`, `EvolutionSceneUI.ts`, `BoxStylesAndReleaseModal.ts`).
  - **Tile-transition `{ x, y }` allocation** in `src/world/GridPhysics.ts:601`.
  - **`src/main.ts` byte ceiling headroom:** 41,791 / 42,000 bytes (**209 bytes** remaining).
  - **Bundle chunk monitoring:** `dist/assets/world-data-*.js` (498.90 kB raw — 1.10 kB under 500 kB) and `dist/assets/ui-*.js` (1,456.62 kB raw / 384.85 kB gzip).
  - **Live browser check** for mobile ergonomics & UI collision (not run because servers are disallowed in this review).

## Remaining MISSING rows audit: Battle, Items & QA (2027-01-01)
- **Fixed (3 — Radio Tower 4F/5F executive teams vs `scripts/pokecrystal_raw/data__trainers__parties.asm`, `maps__RadioTower4F.asm`, `maps__RadioTower5F.asm`):**
  - `src/world/npcs/goldenrodBuildingsAndParkNpcs.ts` & `src/world/interactions/GoldenrodTakeoverInteractions.ts`:
    - `executive_proton_radio_4f` (`EXECUTIVEM_2`): changed Lv 33 Weezing → canonical Lv 36 Golbat (`leechlife`, `bite`, `confuseray`, `wingattack`).
    - `archer_radio_3f` (`EXECUTIVEM_1`): added `trainerClass: 'EXECUTIVEM'` and fixed all 3 movesets (`houndour` 33, `koffing` 33, `houndoom` 35) in NPC data and handler fallback.
    - `petrel_radio_5f` (`EXECUTIVEM_3`): added `trainerClass: 'EXECUTIVEM'` and restored full 6-mon team (`koffing` 30 ×4 with `selfdestruct`, `weezing` 32 with `explosion`, `koffing` 30 with `smog`).
  - Added `tests/world/radioTowerExecutivesParity.test.ts` (5 tests).
- **Reclassified / verified already matching:**
  - Beat Up Gen 2 base stats (`VariablePowerMoves.ts:135`): reclassified `MISSING` → `EXTRA` in `docs/open-items-triage.md` (Beat Up matches original; modern stats/move data elsewhere are deliberate Unbound-style extras).
  - `executive_ariana_radio_3f` (`EXECUTIVEF_1`), `route_24_rocket_grunt` (`GRUNTM_31`), `rocket_grunt_1/2/3` (`GRUNTM_29/2`, `GRUNTF_1`): verified exact match to `data__trainers__parties.asm`.
  - `pokepic.asm`: already completed (2027-01-01); `firebreather_richard` already replaced by `psychic_richard`; `route_6_debby` already listed in `docs/extras-to-confirm.md` row 140.
- **Left open — blocked by contradicting existing tests / missing assets / live browser only:**
  - Post-battle evolution check (`PostBattleEvolutionHelper.ts:66`): blocked by `tests/ui/friendshipLocationsAndTriggers.test.ts:310-323`.
  - Kurt's Lure Ball given on the spot at Slowpoke Well (`AzaleaAndRuinsQuestInteractions.ts:40,50`): blocked by `tests/world/aidePotionAndSingleGifts.test.ts:227,269-277`.
  - Master Ball sellable ($0) and HMs listed/refused when selling: blocked by `tests/ui/martSelling.test.ts:71,147-164`.
  - Unreachable `MISTY_EVENT` in `KantoAndLeagueInteractions.ts:154,174`: pinned by `tests/MapDataEndgameAndDoors.test.ts:134`.
  - Remaining walkable warps on original `WALL` tiles (Goldenrod `(20,1)`, Mahogany `(3,13)`, Saffron edges): pinned by existing tests.
  - `goldenrod_dept_store_elevator` 3×3 blocks (6×6 tiles) vs 2×2: pinned by `tests/bugfixes/githubIssues27Through34.test.ts:153`.
  - Town map wild species (`mareep`/`flaaffy`/`girafarig`/`vulpix`/`mankey` omitted in Crystal; `scyther`/`pinsir` Bug Contest) and unlisted static/gift species (`celebi`, `suicune`/`ho-oh`, Odd Egg, Kenya `spearow`): pinned by `tests/world/townMapWildSpecies.test.ts` and `tests/world/tinTowerWildEncounters.test.ts:190`.
  - `ToggleMaptileDecorations`/`ToggleDecorationsVisibility`, partial specials/families follow-ups, 2026-11-28 review note (mobile/ticker/algorithm audit), and live browser/IndexedDB corrupt save verification.

## COSMETIC World batch f (2027-01-01)
- **Fixed (3):**
  - `src/world/interactions/FieldObstacleDispatcher.ts`: all 5 `team_rocket_base_b1f` Persian statue security cameras (`(24,1)`, `(6,1)`, `(8,15)`, `(22,15)`, `(24,5)`) now enforce `BGEVENT_UP` (`direction === 'UP'`) per `maps__TeamRocketBaseB1F.asm:774-778`.
  - `src/world/interactions/FieldObstacleDispatcher.ts`: `ruins_of_alph_kabuto_chamber` right wall `(4,0)` now shows `RuinsOfAlphKabutoChamberWallHoleText` (`"There's a big hole\nin the wall!"`) once `EVENT_WALL_OPENED_IN_KABUTO_CHAMBER` or `ruins_kabuto_vault_opened` is set per `maps__RuinsOfAlphKabutoChamber.asm:139,235-238`.
  - `src/world/interactions/GoldenrodAndRoute34Interactions.ts`: `origciv_goldenrod_cooltrainer_f_2` now uses `GoldenrodCityCooltrainerF2Text_GotRadioCard` (`"Oh, your POKéGEAR\nworks as a radio!"`) once the player has the Radio Card per `maps__GoldenrodCity.asm:190-194,333-336`.
- **Verified already matching original:** all 10 `tin_tower_1f` NPCs (`suicune_altar`, `raikou`, `entei`, `eusine`, `wise_trio_gaku/masa/koji`, `sage_4`, `tin_tower_sage`, `sage_6`) and `whirl_island_lugia` `(9,5)`.
- **Left open — blocked by contradicting existing tests / missing sprites / repo hygiene:**
  - `DifficultBookshelfText` (`data__text__std_text.asm:117-120`): blocked by `tests/world/missingKantoHouses.test.ts:176`.
  - Pewter/Viridian gym statue text (`maps__PewterGym.asm`, newly vendored `maps__ViridianGym.asm`): blocked by `tests/world/kantoWestOriginalEvents.test.ts:228-229` pinning `WINNING TRAINERS: SILVER`.
  - Forest's trade (`power_plant` 5,5, Magneton "MAGGIE"): blocked by `tests/ui/imgAltText.test.ts:492` (`expect(trades).toHaveLength(5)`).
  - Underground merchant facings: pinned by `tests/world/goldenrodSignsAndUnderground.test.ts`.
  - `tests/world/zz_tmp_pair.test.ts`: leftover temporary test writing to `/tmp/me176b.txt`.
  - Unown-letter wall window, Route 30 battle Pokémon sprite scene, Rocket scout & Radio Card woman multi-line/quiz, and missing stand-in character sprites.

## Remaining World MISSING rows audit (2027-01-01)
- **Fixed (1 — Oak's Lab assistants movement & canonical text):**
  - `src/world/generatedNpcs.ts` & `src/world/npcData.ts`: added optional `movementType` and `wanderRadius` to `GeneratedNpc` and forwarded them in `buildGeneratedNpcsForMap`.
  - `src/world/generated-npcs/eastJohtoGeneratedNpcs.ts`: set `oaks_lab_scientist_0` to `WALK_LEFT_RIGHT` (`wanderRadius: 1`) with canonical `OaksAssistant1Text`, `oaks_lab_scientist_1` to `WALK_UP_DOWN` (`wanderRadius: 1`) with `OaksAssistant2Text`, and `oaks_lab_scientist_2` to `WANDER` (`wanderRadius: 1`) with `OaksAssistant3Text` (`scripts/pokecrystal_raw/maps__OaksLab.asm:286-288`).
  - Added `tests/world/oaksLabAssistantParity.test.ts` (4 tests, 3 ms).
- **Verified already fixed in code:**
  - All 19 original `SPRITEMOVEDATA_STRENGTH_BOULDER` objects across 9 maps in `scripts/pokecrystal_raw/maps__*.asm` are present in `src/world/npcs/`.
  - `olivine_port_sailor_0` `(7,23)` is present and gated by `EVENT_OLIVINE_PORT_SAILOR_AT_GANGWAY`.
  - `fast_ship_cabins_se_sse_captains_cabin` trash can `(4,25)` is in `bgEvents` (surrounding `(3,25)`, `(3,26)`, `(4,26)` are all `col=1`).
- **Left open — blocked by contradicting existing tests / wall tiles / hardware-only features:**
  - Dance Theater stage edge `(0..11,3)` (`HOP_DOWN` walked sideways): blocked by `tests/world/danceTheaterStage.test.ts:116-120`.
  - `copycats_house_2f` dolls `(6,1)` / `(7,1)` (and `goldenrod_poke_center (7,5)`, `captains_cabin (3,25)`): `collisionGrid === 1` wall tiles, blocked by `tests/NpcPathAndSpriteAudit.test.ts:377`.
  - `CianwoodCity.asm` Eusine 4-step approach/depart: blocked by `tests/world/suicuneAndBeastsCutscenes.test.ts:64`.
  - `goldenrod_dept_store_roof` Super Nerd `(14,6)`: blocks sign `(15,6)` (`tests/world/earlyJohtoOriginalEvents.test.ts`).
  - `goldenrod_dept_store_roof` sale clerk `(1,4)`: `col=1` in non-sale JSON (requires dynamic `changeblock`).
  - Union Cave / Goldenrod Underground count-pinned trainers: `tests/UnionCaveMapping.test.ts:222,234`.
  - Ecruteak Gym gramps `(4,14)`: blocked by `tests/world/burnedTowerAndEcruteakGym20Bugs.test.ts` EG-01.
  - Ruins of Alph chamber warp ordering: blocked by `tests/qa/fiveGameplayBugsAudit.test.ts:113-115` and `tests/bugfixes/dungeonsAndInventoryFixes.test.ts:114-116`.
  - `fast_ship_1f_sailor_0` `(24,2)`: pinned by `tests/world/ssAquaAndVermilion.test.ts`.
  - Goldenrod Machop OT ID `25740`: pinned by `tests/bugfixes/githubIssues27Through34.test.ts` and `tests/world/npcTrades.test.ts`.
  - 15 trainer phone contacts without caller/rematch scripts, 30 Game Corner machine map `bgEvents` (machines work from code), CAL2 (Mystery Gift), `azalea_kurt` (cutscene-only in original).

## Periodic Project Review (2027-01-01)
- **Fixed / added:**
  - Wrote [docs/project-health-report-2027-01-01.md](docs/project-health-report-2027-01-01.md) from `npm run review` (exit 0: 508 suites / 8,315 tests, 0 boundary violations, 880/880 files <= 800 lines & <= 42,000 bytes, 100% `ARCHITECTURE.md` index integrity).
  - Added `tests/world/npcReachabilityInvariants.test.ts` (3 tests, 10 ms) guarding the `talkAcrossCounter` bug class from `447-browser-verify-batch-and-menus.md` across all maps and NPCs.
  - Fixed 3 counter NPCs missing `talkAcrossCounter: true` caught by the new test: `goldenrod_bike_shop_clerk` (`src/world/npcs/goldenrodCityNpcs.ts`), `celadon_dept_store_1f_receptionist`, and `celadon_game_corner_receptionist` (`src/world/npcs/kantoCeladonNpcs.ts`).
- **Left open:**
  - **Modals checking `Escape` directly instead of shared `isMenuBackKey(e)`** (`X`/`Backspace` back-key parity): `OverworldModalRegistry.ts`, `BugReportModal.ts`, `DiplomaModalUI.ts`, `BugContestSpecimenSwapModal.ts`, `DayCareModalUI.ts`, `BoxManagementUI.ts`, `RuinsPuzzleModalUI.ts`, `UnownWordsModalUI.ts`, `EvolutionSceneUI.ts`.
  - **Minor per-frame allocations in `src/render/OverworldRenderer.ts:645-672`** (`cullFrustumTilesAndItems` / `updateNpcSprites` options objects + 2 arrow closures) and tile-transition `{ x, y }` allocation in `src/world/GridPhysics.ts:601`.
  - **`src/main.ts` byte ceiling headroom:** 41,777 / 42,000 bytes (**223 bytes** remaining).
  - **Bundle chunk monitoring:** `dist/assets/ui-*.js` (1,454.20 kB raw / 383.99 kB gzip) and `dist/assets/world-data-*.js` (495.37 kB raw / 125.46 kB gzip).

## Magikarp length filtering & remaining single-player specials (2027-01-01)
- **Fixed / verified:**
  - `src/world/magikarpLength.ts`: ported `LoadEnemyMon.Magikarp` (`scripts/pokecrystal_raw/engine__battle__core.asm:6161-6217`, `percent` macro from `.pokecrystal-ref/macros/data.asm:23`) via `MAGIKARP_FILTER_CONSTANTS`, `dvWordToIvs`, `shouldRerollMagikarpLength`, and `applyWildMagikarpLengthFilter` — including the original unit-conversion bugs (`HIGH(1536)=6`, `LOW(1616)=80`, `LOW(1600)=64`, `HIGH(1024)=4`) and skipping the floor on `lake_of_rage`.
  - Wired `applyWildMagikarpLengthFilter` into `src/world/interactions/FishingInteractions.ts` and `src/world/OverworldTickerCoordinator.ts` (passing `playerTrainerId` through `src/types/worldContext.d.ts` and `src/main.ts`).
  - Verified all three `pokepic` calls in `scripts/pokecrystal_raw/maps__ElmsLab.asm` (`cyndaquil`, `totodile`, `chikorita`) — the only `pokepic` usages in the entire original game — already render the verified front PNG sprites inside `#starter-choice-modal` (`src/ui/hud/OverworldCutsceneAndPokegearModals.ts`).
  - Verified remaining single-player specials in the list are already complete: `BankOfMom` (`src/core/bankOfMom.ts`), `BillsGrandfather`, `PokeSeer` (`src/core/pokeSeer.ts`, `src/world/interactions/PokeSeerInteractions.ts`), `ActivateFishingSwarm`, and `ReturnShuckie` (`tests/world/returnShuckieParity.test.ts`).
  - Added `tests/world/magikarpFilterAndPokepicParity.test.ts` (18 tests, 12 ms).
- **Left open:**
  - `ToggleMaptileDecorations` / `ToggleDecorationsVisibility` (bedroom decorations menu & visual display, `engine/overworld/decorations.asm`, 1,189 lines): no decoration tile/doll sprites exist in `public/assets/`, and `players_house_2f.json` `bgEvents` is pinned to 4 (`tests/MapData.test.ts`) with `(4,2)` occupied by the N64 and `(0,1)` by the PC fallback. Mom's doll purchases still set `DECO_*_DOLL` flags in `src/core/bankOfMom.ts`.
  - `InitialSetDSTFlag` / `InitialClearDSTFlag`: hardware clock DST flag, intentionally not copied.

## Post-battle evolution checks parity (2027-01-01)
- **Fixed:**
  - `src/battle/state/PostBattleEvolutionHelper.ts`: narrowed non-`leveledUids` conscious party checks from `trigger: 'LEVEL_UP'` to `trigger: 'FRIENDSHIP'` so `EVOLVE_LEVEL` and `EVOLVE_STAT` (Tyrogue) evolutions run **only** for Pokémon in `leveledUids` (`wEvolvableFlags` in `scripts/pokecrystal_raw/engine__battle__start_battle.asm:171`, `engine__battle__core.asm:7338`, `engine__pokemon__evolve.asm:37-42`), including ones that fainted after leveling up.
  - Added `tests/battle/postBattleEvolutionParity.test.ts` (6 tests): ASM control-flow assertions, table tests over all 86 `EVOLVE_LEVEL` / `EVOLVE_STAT` entries and all `EVOLVE_ITEM` / `EVOLVE_TRADE` entries in `data__pokemon__evos_attacks.asm` (plus Everstone), and an end-to-end `BattleSessionController.runBattleSession` DOM click test.
- **Left open — blocked by contradicting existing test (left untouched per policy; requires a narrow written exception to remove):**
  - Conscious non-`leveledUids` party members are still checked with `trigger: 'FRIENDSHIP'` after a won battle because `tests/ui/friendshipLocationsAndTriggers.test.ts` lines 310-323 (`checks every conscious party member for friendship evolution after winning a battle even with no level-up`) asserts `benchReady` (Golbat, friendship 220, no level-up) evolves into Crobat.

## Single-run new-game-to-Red browser playthrough (2026-12-31)
- **Done (scripts only, zero game-code edits):**
  - `scripts/playthrough-diagnostics.cjs`: replaced `queue.sort()` + `shift()` in `findPath` with a binary min-heap backed by `Float64Array`.
  - `scripts/browser-playthrough.cjs`: replaced per-tile IPC polling/sleeps with `requestAnimationFrame`-based `waitIdle`/`stepDir`, added `runStraight` (holds arrow key continuously across straight non-ledge, non-warp segments), cached `collectedItems` per `walkTo`, combined debug/modal/battle-menu reads into `readStateAndUi()` (fixing the `route_33` `#dialogue-box` exit miss), and tightened battle/dialogue `press` waits.
  - `scripts/playthrough-falkner-to-whitney.cjs`: cleared pending modals and handled post-Proton warp to `kurts_house` cleanly; skipped re-talking to `cut_master` when `has_hm01_cut` is already set.
  - `scripts/playthrough-jasmine-to-pryce.cjs` and `scripts/playthrough-nav.cjs`: fixed `warpExitDir` to check map boundaries (`x === 0`, `x === width - 1`, `y === 0`, `y === height - 1`) before falling back to `closed[0]` (fixed `mahogany_mart` east staircase `(7,3)` exit direction `DOWN` -> `RIGHT`).
- **Left open:**
  - `Vermilion Gym: Cut tree and trash-can switches` timed out after 120 s at `pos=(5,6) dir=DOWN` during the resumed tail run (`test-results/playthrough-fast/after-jasmine-wip-staircase.save.json` -> Vermilion Gym, 1041.8 s, zero page errors).
  - Once `Vermilion Gym` (and any subsequent Kanto stages) pass, run one uninterrupted `node scripts/browser-playthrough.cjs` from New Game to defeating Red.

## Sell, toss, and field-use rules audit (2026-12-31)
- **Fixed:**
  - Added Bag `TOSS` action (`src/ui/bag/BagTossAction.ts`) matching `scripts/pokecrystal_raw/engine__items__pack.asm` (`ItemBallsKey_LoadSubmenu`, `TossMenu`, `TMHMPocketMenu`), `engine__items__items.asm` (`_CheckTossableItem`), and `engine__items__buy_sell_toss.asm` (`SelectQuantityToToss`), wired into `BagAndMartUI.ts`, `BagPartyTargetRenderer.ts`, and `PokeMartRenderer.ts`.
  - Copied `engine/items/buy_sell_toss.asm` to `scripts/pokecrystal_raw/engine__items__buy_sell_toss.asm`.
  - Added `tests/ui/bagSellTossFieldParity.test.ts` (5 tests) covering all 222 items in `data__items__attributes.asm` plus 8 custom added items through the real Bag and Poké Mart `SELL` DOM.
- **Left open — blocked by contradicting existing tests (left untouched per policy):**
  - **Master Ball sellable ($0) at Poké Marts** (`data__items__attributes.asm:11-12` has price 0 and no `CANT_TOSS`, so original allows selling it for $0): forbidden by `tests/ui/martSelling.test.ts:74,145`.
  - **Park Ball sellable ($0) at Poké Marts** (`data__items__attributes.asm` has price 0 and no `CANT_TOSS`): currently refused (Bug-Catching Contest-only ball).
  - **HMs listed and refused when selling** (`engine__items__mart.asm:746-768` lists `TM_HM` pocket and refuses `CANT_TOSS` HMs with `_MartCantBuyText`): `tests/ui/martSelling.test.ts:158` asserts `tms: ['HM01']` renders 0 sell rows and `.mart-sell-empty`.
  - **X-items (`x-attack`, `x-defend`, `x-speed`, `x-special`, `dire-hit`, `guard-spec`) usable from the Bag**: `data__items__attributes.asm` sets `ITEMMENU_NOUSE` for field use, but `tests/world/goldenrodExpansionAndGateFixes.test.ts:299-312` asserts `useMedicineOnTarget` consumes `x-attack` and raises friendship in the Bag.
- **Left open — unwired field-use Bag buttons:**
  - `bicycle`, `coin-case`, `blue-card`, `card-key`, `basement-key`, `squirtbottle` (key items; map interactions handle doors/Squirtbottle), and `normal-box` / `gorgeous-box` (Mystery Gift decoration boxes) have no clickable field-use button inside the Bag UI.

## Battle, Moves & Mechanics + Items, Marts, Gifts & Prizes MISSING re-check (2026-12-31)
- **Fixed (1):**
  - Updated the stale doc comment in `tests/world/GiftAndStaticEncountersAudit.test.ts:51-59` to cite the exact dedicated feature test files covering the 7 keys moved out of that file (`tests/world/celadonGameCornerPrizeRoom.test.ts`, `tests/world/route29CatchingTutorial.test.ts`, `tests/world/teamRocketBaseB1FTraps.test.ts`, and cross-check `tests/world/giftsStaticsTradesMartsParity.test.ts`).
- **Left open — blocked by contradicting existing tests (left untouched per policy; require a narrow written test exception to change):**
  - **Post-battle evolution check** (`src/battle/state/PostBattleEvolutionHelper.ts:66`): original `scripts/pokecrystal_raw/engine__pokemon__evolve.asm:37-42` checks `wEvolvableFlags` only. Blocked by `tests/ui/friendshipLocationsAndTriggers.test.ts:310-323` (`checks every conscious party member for friendship evolution after winning a battle even with no level-up`).
  - **Kurt's Lure Ball given on the spot at Slowpoke Well** (`src/world/interactions/AzaleaAndRuinsQuestInteractions.ts:40,50`): original `scripts/pokecrystal_raw/maps__SlowpokeWellB1F.asm:40-72` warps to Kurt's House without giving the ball in the well. Blocked by `tests/world/aidePotionAndSingleGifts.test.ts:227,269-277` (`Well victory Lure Ball`, `gives one Lure Ball in total across the well victory and Kurt at home`).
  - **Master Ball sellable ($0) at Poké Marts** (`engine__items__mart.asm:746-768`, `data__items__attributes.asm:11-12`): `MASTER_BALL` has no `CANT_TOSS`, so original allows selling it for $0. Blocked by `tests/ui/martSelling.test.ts:71,147-164`.
  - **HMs listed and refused when selling at Poké Marts** (`engine__items__mart.asm:746-768`): original lists `TM_HM` pocket items and refuses `CANT_TOSS` HMs with `_MartCantBuyText`. Blocked by `tests/ui/martSelling.test.ts:147-164`.
  - **Dead `MISTY_EVENT` in `KantoAndLeagueInteractions.ts:154,174`**: overridden at runtime by `CeruleanPowerPlantAndMistyInteractions.ts`. Pinned by `tests/MapDataEndgameAndDoors.test.ts:134` (`expect(mainSrc).toContain('MISTY_EVENT:')`).
- **Extras to confirm / deliberate Unbound-style difference:**
  - **Beat Up** (`src/battle/state/VariablePowerMoves.ts:135`): uses `Dex.forGen(2)` base Atk/Def matching original `engine__battle__move_effects__beat_up.asm`; modern stats and move data elsewhere in the game are deliberate Unbound-style extras.

## QA, Hygiene, Saves & Verification MISSING audit (2026-12-31)
- **Fixed (4 rows across 3 subsystems):**
  - **`ReturnShuckie` (`engine__events__shuckle.asm` & `maps__ManiasHouse.asm`)**: added `evaluateReturnShuckie()` and the full return flow in `src/world/interactions/OlivineAndVictoryRoadQuestInteractions.ts` (same-day guard via `shuckie_got_day:<key>`/`ENGINE_GOT_SHUCKIE_TODAY`, Yes/No prompt via `ctx.openChoiceDialogue`, OT ID `518`, fainted quirk, last-mon softlock guard, `<150` return vs `>=150` keep, `EVENT_MANIA_TOOK_SHUCKIE_OR_LET_YOU_KEEP_HIM`). `GiveShuckle` kept at `Lv. 20` / OT `KIRK` (pinned by `cianwoodCityAndPharmacy.test.ts`). Verified in `tests/world/returnShuckieParity.test.ts` (9 tests).
  - **`tests/world/playthroughClairToRed.test.ts` (2 rows resolved)**: replaced `h.inventory.badges.push('thunder', 'marsh')` with the real Vermilion Gym trash-can puzzle (`TRASH_CAN_COORDINATES` + `FieldObstacleDispatcher`) → Lt. Surge battle and real Saffron Gym 4-pad warp chain → Sabrina battle.
  - **Outdoor tile art parity**: added `tests/world/outdoorTileArtMatchesTileset.test.ts` (6 tests, 88 ms) verifying every outdoor tile (`jt`, `jt_m`, `kt`, `park`, `bto`) referenced by any map JSON is 64×64 and pixel-identical to the vendored original tilesets (`bg_tiles.pal` `; day` + `; overworld water`).
- **Verified already matching original:**
  - **Fast Ship S.S. Aqua schedule** (`src/world/interactions/FastShipAndVermilionInteractions.ts:43`): `olivine: [1, 5]` (Mon/Fri) and `vermilion: [0, 3]` (Sun/Wed) match `maps__OlivinePort.asm:86-90` and `maps__VermilionPort.asm:88-92`.
- **Left open / extras to confirm:**
  - **50 unused orphan `jt_*.png` tiles** in `public/assets/tiles/` (not referenced by any map JSON) do not match `johto_palette_map.asm` (left on disk untouched; e.g. `jt_01_01_01_01`, `jt_4f_4f_4f_4f`, `jt_3a_3b_4a_4b`).
  - Remaining `QA, Hygiene, Saves & Verification` MISSING rows: remaining single-player specials (`ToggleMaptileDecorations` / `ToggleDecorationsVisibility`, `pokepic.asm`), partial specials follow-ups, `goldenrod_dept_store_elevator` 3×3 vs 2×2 size, pinned WALL warps, town map wild species / unlisted static species, 13 unmatched/alias-only trainer entries, and live browser IndexedDB corrupt-save verification.

## World, Maps, NPCs & Puzzles MISSING audit (second half re-check), 2026-12-31
- Re-checked the second half of `MISSING` rows in `docs/open-items-triage.md` "World, Maps, NPCs & Puzzles" against code and `scripts/pokecrystal_raw/`:
  - **Fixed (`tests/world/worldSecondHalfAuditFixes.test.ts`, 7 tests, 6 ms):**
    - `src/world/npcs/npcStoryVisibility.ts`: Ilex Forest / Charcoal Kiln lifecycle now matches `maps__IlexForest.asm:306,357-362`, `maps__SlowpokeWellB1F.asm:59-62`, and `maps__CharcoalKiln.asm:164-166` — receiving `HM01 CUT` hides all three forest NPCs (`forest_farfetchd`, `forest_apprentice`, `cut_master`); `kiln_boss` leaves during `EVENT_HERDED_FARFETCHD` until `HM01 CUT`; `kiln_apprentice`/`kiln_farfetchd` show before Slowpoke Well clear or after `HM01 CUT`. (Pre-well `forest_farfetchd` stays visible when `storyFlags` is empty because `tests/NpcMapLifecycleSync.test.ts:210` pins it.)
    - `src/world/interactions/VioletAndAzaleaServiceInteractions.ts` & `src/world/npcs/azaleaToIlexNpcs.ts`: canonical 3-state `CharcoalKilnBoss` and `CharcoalKilnApprentice` dialogues (`EVENT_GOT_CHARCOAL_IN_CHARCOAL_KILN` + `got_charcoal_from_kiln`) and `"FARFETCH'D: Kwaa!"` (`maps__CharcoalKiln.asm`).
    - `src/world/interactions/IlexForestInteractions.ts`: `cut_master` and `forest_farfetchd` `grantCutReward()` now set `EVENT_ILEX_FOREST_FARFETCHD`, `EVENT_ILEX_FOREST_APPRENTICE`, and `EVENT_ILEX_FOREST_CHARCOAL_MASTER` on HM01 grant.
    - `src/core/martStock.ts`: added `ROOFTOP_SALE_STOCK` (`RooftopSaleMart1`, `RooftopSaleMart2`) and `rooftopSaleForFlags()` matching `scripts/pokecrystal_raw/data__items__rooftop_sale.asm` and `engine__items__mart.asm:78-86` (kept separate from `MART_STOCK` so `MART_STOCK` remains 1:1 with `data__items__marts.asm`).
  - **Left open (blocked by contradicting existing tests or dynamic map tile swap):**
    - `celadon_game_corner_prize_room` gentleman at `(0,2)` (`action: 'CELADON_PRIZE_MON_VENDOR'`): pinned by `tests/world/celadonGameCornerPrizeRoom.test.ts:116`.
    - `goldenrod_dept_store_roof` sale clerk NPC at `(1,4)`: tile `(1,4)` is `collisionGrid === 1` in the default non-sale JSON (requires dynamic `changeblock 0,4,$0f` callback; `tests/NpcPathAndSpriteAudit.test.ts:377` forbids non-obstacle NPCs on `col=1`).
    - `goldenrod_dept_store_roof` Super Nerd `(14,6)`: blocks sign `(15,6)` (`tests/world/earlyJohtoOriginalEvents.test.ts`).
    - Union Cave / Goldenrod Underground count-pinned trainers, Ecruteak Gym gramps (`burnedTowerAndEcruteakGym20Bugs.test.ts` EG-01), Copycat bird doll `(7,1)` (wall tile), Goldenrod Machop OT ID `25740`, and Trainer House CAL2 (Mystery Gift).

## World, Maps, NPCs & Puzzles MISSING audit (first half re-check), 2026-12-30
- Re-checked the first 10 `MISSING` rows of `docs/open-items-triage.md` "World, Maps, NPCs & Puzzles" against code and `scripts/pokecrystal_raw/`:
  - **Fixed (`tests/world/worldMissingRowsAuditFixes.test.ts`, 5 tests, 26 ms):**
    - `src/world/ScriptedWalk.ts`: added `fast?: boolean` option (`big_step` double-speed stride, half step duration) in both `schedule` and real-time modes.
    - `src/world/StoryCutscenes.ts` (`triggerCherrygroveRivalAmbush`): enabled `fast: true` for `CherrygroveCity_RivalExitsStageLeft` (8 `big_step` moves in `maps__CherrygroveCity.asm:325-334`).
    - `src/world/StoryCutscenes.ts` (`triggerAzaleaRivalAmbush`): updated rival spawn to `Math.min(11, ctx.player.x + 6)` matching `coord_event 5, 10/11` and `object_event 11, 10` in `maps__AzaleaTown.asm:469-470,489` (5-step LEFT approach to `x=6`).
  - **Verified already fixed in earlier passes:** `copycats_monster_doll` at `(2,1)` (`kantoSaffronNpcs.ts:306`); all 5 pass-3 Pokémon NPCs (`blackthorn_dragon_speech_house`, `dance_theater`, `radio_tower_2f`, `radio_tower_4f`, `violet_nickname_speech_house`); Early Johto trainer moves (`trainersFullParity.test.ts`).
  - **Left open (blocked by contradicting existing tests or layout constraints):**
    - Dance Theater stage edge `(0..11, 3)` (`HOP_DOWN`): `tests/world/danceTheaterStage.test.ts` asserts columns `2..9` hop straight from `y=2` to `y=5` (only `1, 10` are walkable stairs via `STAIR_LEDGES`).
    - `copycats_house_2f` bird doll `(7, 1)`: `collisionGrid[1*10+7] === 1` (wall tile); `tests/NpcPathAndSpriteAudit.test.ts:377` forbids non-obstacle NPCs in walls. Clefairy doll `(6, 1)` is hidden until returned.
    - `union_cave_b2f (11, 31)`: allowlisted in `tests/world/battleTowerOutsideArt.test.ts:50` for the Friday Lapras.
    - `CianwoodCity.asm` Eusine 4-step approach/depart: blocked by `tests/world/suicuneAndBeastsCutscenes.test.ts:64`.
    - Magikarp length filtering in `LoadEnemyMon`: original `engine__battle__core.asm:6161-6217` has unit-conversion bugs making Lake of Rage Magikarp shorter; Guru measuring is in `src/world/magikarpLength.ts`.
    - 15 trainer phone contacts without caller/rematch scripts (larger feature).
    - `goldenrod_game_corner` map `bgEvents` (machines work from code) and captain's cabin trash can `(4,25)` (all adjacent tiles are `col=1`).

## Field obstacles, Fly points & Escape Rope dataset-wide parity audit, 2026-12-30
- Added `tests/world/fieldObstaclesAndFlypointsParity.test.ts` (6 tests) scanning all 333 generated maps against `scripts/pokecrystal_raw/` (copied `data__maps__flypoints.asm`, `data__maps__spawn_points.asm`, and `constants__map_data_constants.asm` into `scripts/pokecrystal_raw/`).
- **Counts per kind:**
  - **Surf `WATER`/`WATER_21` tiles**: 13,738 original tiles scanned; 1 intentional override (`union_cave_b2f (11,31)` Friday Lapras cell set to `2`), 0 other missing, 0 non-waterfall extra.
  - **Whirlpool**: 6/6 exact match (`route_41`: 4, `dragons_den_b1f`: 1, `route_27`: 1), all starting blocked (`1`).
  - **Waterfall**: 4 maps / 164 tiles (`mount_mortar_1f_outside`: 48, `silver_cave_room_2`: 52, `tohjo_falls`: 40, `whirl_island_b2f`: 24).
  - **Flash-needed (`PALETTE_DARK`)**: 13/13 exact match with `data__maps__maps.asm`.
  - **One-way ledges (`HOP_*`)**: 0 invented, 0 lost across all generated maps.
  - **Fly points (`flypoints.asm` + `spawn_points.asm`)**: 24 original (12 Johto + 12 Kanto); 13 Johto + Indigo Plateau matched in `JOHTO_LANDMARKS` / `FLY_LANDING_COORDS`, 11 Kanto left open (Town Map UI is Johto-only).
  - **Dig / Teleport / Escape Rope return tables**: Escape Rope `CAVE`/`DUNGEON` and `TOWN`/`ROUTE` tables match `data__maps__maps.asm` 100%.
- **Fixed:**
  - Added `src/world/waterfalls.ts` (`WATERFALL_RECTS_BY_MAP`, `hasWaterfallTiles`, `isWaterfallTile`, `applyWaterfallGate`) and wired it in `src/world/OverworldWarpAndMapTransitionController.ts` so all 4 canonical `WATERFALL` maps (not just `tohjo_falls`) require HM07 + Rising Badge while keeping a save's occupied tile passable (`3`).
  - `src/world/townMapData.ts`: added `flyable: true` to `lake_of_rage` and `silver_cave_outside`.
  - `src/world/map/townMapResolvers.ts`: fixed `new_bark_town` Fly landing from `(6,4)` to canonical `(13,6)`; added `lake_of_rage` `(21,29)` and `silver_cave_outside` `(23,20)` (PC respawn `silver_cave_poke_center` `(3,6)`).
- **Extras to confirm / left open:**
  - `union_cave_b2f (11,31)` is `2` instead of `3` (intentional Friday Lapras cell, documented in `tests/world/battleTowerOutsideArt.test.ts`).
  - `indigo_plateau` flies directly inside `indigo_plateau_poke_center (5,12)` instead of `route_23 (9,6)`.
  - 11 Kanto flypoints (`pallet_town`, `viridian_city`, `pewter_city`, `cerulean_city`, `vermilion_city`, `rock_tunnel`/`route_10_north`, `lavender_town`, `celadon_city`, `saffron_city`, `fuchsia_city`, `cinnabar_island`) are not yet in the Johto-only `TownMapUI`.
  - Field `Dig` and `Teleport` moves are not yet implemented in the Party menu / overworld (only Escape Rope uses `digWarp`).

## Gifts, static encounters, trades & Poké Marts dataset-wide parity audit, 2026-12-30
- Added `tests/world/giftsStaticsTradesMartsParity.test.ts` (6 tests) scanning every `scripts/pokecrystal_raw/maps__*.asm` snapshot plus `data__events__npc_trades.asm`, `data__items__marts.asm`, `data__items__bargain_shop.asm`, `data__items__buena_prizes.asm`, `data__items__rooftop_sale.asm`, and `engine__events__shuckle.asm` (reads strictly from `scripts/pokecrystal_raw/`).
- Counts verified across all 362 `maps__*.asm` snapshots:
  - **Gifts**: 13 `givepoke` + 1 `giveegg` + `special GiveOddEgg` + `special GiveShuckle` (16 total). Game Corner coin costs and species/levels match (`GOLDENROD_PRIZE_MONS`, `CELADON_PRIZE_MONS`).
  - **Static encounters**: 17 `loadwildmon` calls across 11 maps (including `Route29` catching tutorial `RATTATA` Lv. 5 and all 22 `TeamRocketBaseB1F` floor traps: `VOLTORB` Lv. 23, `GEODUDE` Lv. 21, `KOFFING` Lv. 21). 0 missing, 0 wrong species/level.
  - **In-game trades**: 7 `trade` map scripts and all 7 rows of `NPC_TRADES` (`src/core/npcTrades.ts`) match `data__events__npc_trades.asm` 100%.
  - **Poké Marts**: 36 `pokemart` map scripts; all 34 `MART_*` lists match `MART_STOCK` (and `BITTER_HERB_SHOP_ITEMS` for `MART_UNDERGROUND`) item-for-item and in exact order. `BARGAIN_SHOP_ITEMS` (5 items) and `BUENA_PRIZES` (9 items) match original prices/costs.
- **Contradicting existing tests (left untouched per policy):**
  - **Shuckie (`GiveShuckle`)** (`maps__ManiasHouse.asm:19` / `engine__events__shuckle.asm`): original gives `SHUCKLE` **Lv. 15**, OT **`"MANIA"`**, OT ID `00518`, nickname `"SHUCKIE"`, holding `BERRY`. Ours (`src/world/interactions/OlivineAndVictoryRoadQuestInteractions.ts:266-270`) gives **Lv. 20**, OT **`"KIRK"`**. Pinned by `tests/world/cianwoodCityAndPharmacy.test.ts:262,265` and `tests/world/worldSecondHalfMissingParity.test.ts:167`.
  - **`MUSCLE` trade** (`maps__GoldenrodDeptStore5F.asm:127`): original requests `ABRA`, gives `MACHOP` nicknamed `MUSCLE`, OT ID `37460`, OT `MIKE`, item `GOLD_BERRY`. Ours asks for `drowzee`, gives `machop` Lv. 15 nicknamed `CHRIS`, OT ID `'25740'`. Pinned by `tests/bugfixes/githubIssues27Through34.test.ts` and `tests/world/npcTrades.test.ts`.
  - **`VOLTY` trade** (`maps__OlivineTimsHouse.asm:12`): original holds `PRZCUREBERRY`. Ours holds `'cheri-berry'`. Pinned by `tests/world/olivineComplete.test.ts:200` and `tests/world/npcTrades.test.ts`.
- **Extras to confirm / left open:**
  - **Missing**: `MARTTYPE_ROOFTOP` (`maps__GoldenrodDeptStoreRoof.asm:42`, stock in `data__items__rooftop_sale.asm`: `RooftopSaleMart1` & `RooftopSaleMart2`) — clerk NPC not implemented (skipped in `tests/world/originalMapEventsSkips.ts:23`).
  - **Deliberate extras (kept)**: Standard marts (except `cianwood_pharmacy`, `mahogany_mart`, `mount_moon_gift_shop`) show badge-gated extra sections below the original `MART_STOCK` rows (`MART_MEDICINE_CATALOG`, `MART_REPEL_CATALOG`, `MART_POKEBALL_CATALOG`, `DEPT_STORE_5F_TM_CATALOG`).
  - **Kenya (`maps__Route35GoldenrodGate.asm:31`)**: original uses `NO_ITEM` + `givepokemail GiftSpearowMail`; ours stores `'flower-mail'` directly as `heldItem` (no separate mail-data struct).

## Warps, connections & map signs dataset-wide parity audit, 2026-12-30
- Added `tests/world/warpsConnectionsSignsParity.test.ts` (3 tests) auditing all 362 `scripts/pokecrystal_raw/maps__*.asm` snapshots and `data__maps__attributes.asm` against `public/assets/data/maps/*.json` (reads strictly from `scripts/pokecrystal_raw/`).
- Fixed:
  - `public/assets/data/maps/cherrygrove_city.json`: warp `(23,3) -> cherrygrove_mart` `targetX` `2 -> 3` (matches `CHERRYGROVE_MART, 2` X coordinate while keeping the 1-tile-north indoor landing `targetY: 6`).
  - Updated 17 mismatched sign (`bg_event`) texts verbatim to `scripts/pokecrystal_raw/maps__*.asm`: `route_35@(11,31)`, `route_36@(29,1)`, `route_36@(21,7)`, `route_38@(5,13)`, `national_park@(27,31)`, `national_park@(12,4)`, `kurts_house@(4,1)`, `ruins_of_alph_aerodactyl_chamber@(4,2)`, `ruins_of_alph_ho_oh_chamber@(4,2)`, `ruins_of_alph_omanyte_chamber@(4,2)`, `azalea_town@(3,9)`, `celadon_city@(19,21)` (restored to international non-`_CRYSTAL_AU` text `"The Playground for Everybody--CELADON GAME CORNER"`), `ruins_of_alph_outside@(12,16)`, `ruins_of_alph_research_center@(3,4)`, `route_34@(10,13)`, `cianwood_city@(19,47)`, and `ecruteak_city@(2,10)`.
  - Rebuilt `public/assets/data/world_maps.json` via `npm run build:maps` (364 maps).
- **Contradicting existing tests (left untouched per policy):**
  - `ruins_of_alph_outside` chamber warps cycled relative to `maps__RuinsOfAlphOutside.asm`: `(2,17) -> omanyte` (orig `ho_oh`), `(2,29) -> aerodactyl` (orig `omanyte`), `(16,33) -> ho_oh` (orig `aerodactyl`), plus reciprocal chamber exits. Asserted by `tests/qa/fiveGameplayBugsAudit.test.ts:113-115` and `tests/bugfixes/dungeonsAndInventoryFixes.test.ts:114-116`.
  - `saffron_city` Route 7/8 gate warps at `(0,18..19)` and `(39,18..19)` (orig `maps__SaffronCity.asm`: `(0,24..25)` and `(39,22..23)` — map JSON gate doorway tiles sit at `y=18..19`). Asserted by `tests/world/celadonAndGymErika.test.ts:110-144`.
  - `goldenrod_city@(9,5)` and `(11,29)` warp directly to `goldenrod_underground` (orig `goldenrod_underground_switch_room_entrances`). Asserted by `tests/world/goldenrodSignsAndUnderground.test.ts`.
- **Extras to confirm / left open:**
  - **Connections**: 138/138 present connections match target map and `origOffset * 2` tiles (0 extra, 0 wrong target, 0 wrong offset). 4 missing connections intentionally separated by gates/Ilex Forest: `azalea_town.WEST->route_34`, `route_34.EAST->azalea_town`, `route_31.WEST->violet_city`, `violet_city.EAST->route_31`.
  - **Warps**: 721 exact matches, 123 missing (22 `pokecenter_2f` link stairs, 31 `ecruteak_gym` invisible pitfalls, 15 `burned_tower_1f/b1f` holes, 12 `olivine_lighthouse` drops, 16 `ruins_of_alph` holes, 4 `ice_path_b2f` holes, 3 `blackthorn_gym_1f` holes, 4 `magnet_train` warps, 4 `saffron_city` gate warps, 2 unused beta maps, 1 `goldenrod_poke_center` mobile admin room, 3 `goldenrod_underground`, 1 `team_rocket_base_b1f`, 1 `union_cave_b1f`, 1 `victory_road`), 22 extra, 14 wrong target (incl. renamed `battle_tower_lobby` / `lavender_radio_tower_1f` and `fast_ship_1f@(25,1) -> vermilion_port` gangplank), 369 intentional 1-tile door-step landing offsets, and 27 landing tiles >1 tile off (Ruins/Saffron/Goldenrod/elevator height).
  - **Signs**: 655 matching coordinates, 32 missing (30 `goldenrod_game_corner` slot/card-flip machines, `players_house_2f@(6,0)` conditional poster, `ruins_of_alph_research_center@(7,1)` Game Boy Printer), 41 extra (starter Poké Balls, Poké Center Bill's PC, N64, fruit trees, plaques, security terminals).

## Trainers dataset-wide parity audit, 2026-12-30
- Added `tests/world/trainersFullParity.test.ts` (3 tests) auditing all 362 `scripts/pokecrystal_raw/maps__*.asm` snapshots (332 `OBJECTTYPE_TRAINER` events, 67 trainer classes in `data__trainers__attributes.asm`, 28 trainer phone contacts in `data__phone__phone_contacts.asm`), plus vendored `data__phone__phone_contacts.asm` and `engine__battle__read_trainer_party.asm` into `scripts/pokecrystal_raw/`.
- Fixed:
  - `src/world/npcs/goldenrodBuildingsAndParkNpcs.ts`: added `trainerClass: 'EXECUTIVEF'` to `executive_ariana_radio_3f`, aligned Arbok (`wrap`, `poisonsting`, `bite`, `glare`) and Vileplume (`absorb`, `sweetscent`, `sleeppowder`, `acid`) moves to `EXECUTIVEF (1)`, and added `heldItem: 'berry'` to `pokefan_m_william` (Raichu) and `pokefan_f_beverly` (Snubbull).
  - `src/world/npcs/kantoSaffronNpcs.ts`: added `heldItem: 'berry'` to `route_6_rex` (Phanpy) and `route_6_allan` (Teddiursa).
  - `src/world/npcs/route26And27Npcs.ts`: reordered `cooltrainer_m_brian` Sandslash moves to `['sandattack', 'poisonsting', 'slash', 'swift']`.
  - `src/world/generatedNpcs.ts`, `src/world/generated-npcs/centralJohtoGeneratedNpcs.ts`, `src/world/generated-npcs/westAndNorthJohtoGeneratedNpcs.ts`, and `scripts/generated-npcs.json`: added `heldItem: 'berry'` to all 18 Pokémon across `COLIN`, `JEREMY` (3× Meowth), `ROBERT`, `JOSHUA` (6× Pikachu), `ALEX` (3), `CARTER` (3), and `TREVOR`.
- Verified with 0 diffs across matched trainers: position, facing direction, sight distance (`visionRange`), moves, held items (verified through `BattleController.buildTrainerTeamInstances`), and all 67 `baseReward` values in `TRAINER_CLASS_ATTRIBUTES`.
- **Extras to confirm / left open:**
  - **Prize money formula**: `src/battle/BattleSessionController.ts:377` uses `BattleStateMachine.calculateTrainerPayout(team)` (flat `40 * maxLevel`, min `200`). Original Crystal (`engine__battle__read_trainer_party.asm:307-325` + `engine__battle__core.asm:2455-2456`) computes `baseReward * 4 * lastMonLevel` (no 200 floor). `tests/battle/battleRoundsAndStatus.test.ts:63-66` pins the flat-40 / 200-min formula, so left untouched.
  - **12 Radio Tower takeover trainers missing** (`radio_tower_1f..4f`, hidden at new game in `tests/world/originalMapEventsSkips.ts`).
  - **3 Fast Ship alternate-voyage trainers missing** because they share tiles with first-trip trainers (`fast_ship_b1f (9,11)` Shirley, `fast_ship_cabins_nnw_nne_ne (1,5)` Ethan, `fast_ship_cabins_se_sse_captains_cabin (5,5)` Georgia).
  - **2 overwritten tiles**: `route_32 (11,82)` Bird Keeper Peter (shadowed by `salesman`), `ruins_of_alph_outside (4,20)` Psychic Nathan (shadowed by `alph_youngster`).
  - **2 Rocket Base B3F password grunts** (`team_rocket_base_b3f (21,7)` `GRUNTF_5`, `(5,14)` `GRUNTM_28`) use custom actions without `trainerTeam`.
  - **3 HGSS/test-pinned overrides**: `slowpoke_well_b1f (5,2)` Executive Proton (missing `trainerClass: 'GRUNTM'`, adds Zubat Lv.9), `radio_tower_4f (14,1)` Executive Proton (`Weezing Lv.33` vs `Golbat Lv.36`), `route_37 (7,12)` Twins Ann & Anne (pinned to `TWINS (2)` by `tests/world/trainerPartiesCanon.test.ts:114`).
  - **15 trainer phone contacts without periodic caller/rematch scripts** (`JACK`, `HUEY`, `GAVEN`, `BETH`, `REENA`, `JOEY`, `LIZ`, `TODD` [registered on defeat only], `IRWIN`, `CHAD`, `BRENT`, `VANCE`, `KENJI`, `PARRY`, `ERIN`) and no progressive rematch battle system (`ENGINE_*_READY_FOR_REMATCH`).

## Overworld item balls & hidden items parity audit, 2026-12-30
- Added `tests/world/itemBallsAndHiddenItemsParity.test.ts` (6 tests) auditing all 362 `scripts/pokecrystal_raw/maps__*.asm` snapshots: 176 `OBJECTTYPE_ITEMBALL` (all qty 1) + 1 scripted `SPRITE_POKE_BALL` (`DragonsDenB1F` Dragon Fang at `(35,16)`) = 177 item balls, and 84 `BGEVENT_ITEM`/`hiddenitem` spots (0 missing, 0 extra, 0 moved, 0 wrong `itemId`, 0 wrong `eventFlag`).
- Fixed two real player-facing bugs caught by walking every item through `FieldObstacleDispatcher.handleFieldAndBgInteraction`:
  - Removed the stale `violet_city.json` `bgEvent` at `(37,14)` that shadowed the real hidden Hyper Potion (rebuilt `world_maps.json` and removed `bg:bg@37,14` from `tests/world/originalMapEventsBaseline.json`).
  - Updated `handleCeruleanGymMachinePart` (`src/world/interactions/CeruleanPowerPlantAndMistyInteractions.ts`) to also mark `EVENT_FOUND_MACHINE_PART_IN_CERULEAN_GYM` collected so Itemfinder stops pinging after pickup.
- **Extras to confirm / left open:**
  - `olivine_lighthouse_5f` `(2,13)` stores `itemId: "TM34"` instead of `"tm_swagger"` (equivalent TM34 Swagger; kept to match `tests/world/glitterLighthouseDungeon.test.ts:260` and `tests/world/olivineComplete.test.ts:374`).
  - The 4 overworld berry items (`berry`, `gold_berry`, `mysteryberry`, `psncureberry`) route into the separate Unbound-style `BERRIES` pocket instead of Crystal's `ITEM` pocket.
  - `FieldCutRockAndWaterDispatcher.ts` calls `checkHiddenItemInteraction(...)` without forwarding `ctx.storyFlags` as the 6th argument (unlike `checkItemBall`), relying on `overworldItemManager` staying synced with `storyFlags` on save load.
  - `NationalParkBugContest.asm` is not copied to `scripts/pokecrystal_raw/` (it has the exact same 2 item balls and 1 hidden item as `NationalPark.asm`).

## Bug-Catching Contest HUD layout & caught-mon evolution parity, 2026-12-30
- Moved `#bug-contest-hud-widget` below the top-right MENU / SPEED / LOG / BUG stack (`BELOW_BUG_REPORT_BUTTON_TOP_CSS`) with responsive wrapping below 500px; excluded newly caught Pokémon UIDs from `runPostBattleEvolutions` so a caught Kakuna/Metapod never triggers an evolution prompt.
- **Left open:**
  - `runPostBattleEvolutions` (`src/battle/state/PostBattleEvolutionHelper.ts`) still checks conscious **pre-existing** party members not in `leveledUids` for `LEVEL_UP` evolutions (e.g., a pre-existing Lv. 14 Cyndaquil evolves after a catch battle without leveling up). Left untouched because `tests/ui/friendshipLocationsAndTriggers.test.ts:310` explicitly requires checking conscious party members for friendship evolution after winning a battle even with no level-up; narrowing the non-`leveledUids` path to friendship-only evolutions can be queued separately.
  - Real browser screenshots at 360/448/768/1280px were not re-captured here (servers disallowed in this environment); verified via bounding-box calculation test against the real widget styles and `BugReportModal` constants.

## Mahogany Town & Mart original parity, 2026-12-30
- Removed non-original `mahogany_town_rocket_1` `(11,8)` and `mahogany_mart_rocket` `(3,3)`, aligned town/mart sprites & dialogue where safe, and added `tests/world/mahoganyTownAndMartParity.test.ts` (7 tests).
- **Left open:**
  - `mahogany_gym_blocker` dialogue (`src/world/interactions/MahoganyTownAndLakeInteractions.ts:118-126`): kept mentioning Pryce because `tests/world/mahoganyTownAndLakeOfRage.test.ts:209` asserts `'Gym Leader Pryce went to the Lake of Rage'`, contradicting original `MahoganyTownFisherText` (`maps__MahoganyTown.asm:202-211`).
  - `handleRageCandyBarSalesman` (`src/world/interactions/MahoganyTownAndLakeInteractions.ts:183-212`): direct ¥300 purchase kept because `tests/world/mahoganyTownAndLakeOfRage.test.ts:213-220` asserts immediate purchase without a yes/no prompt; original `RageCandyBarMerchantScript` uses `yesorno` and a step-left try-a-bar scene.
  - `mahogany_mart_dragonite` at `(3,6)` (`maps__MahoganyMart1F.asm:237`): omitted because no `dragon`/`dragonite` overworld sprite exists in `src/render/OverworldNpcAndItemSprites.ts` (already skipped in `tests/world/originalMapEventsSkips.ts:37`).
  - `mahogany_mart_pharmacist_0` (`maps__MahoganyMart1F.asm:234`): keeps `'teacher'` sprite because no `pharmacist` overworld sprite exists in `NPC_SHEET_PATHS`.
  - `mahogany_town_lass_3` / `mahogany_mart_granny_2` (`EVENT_MAHOGANY_MART_OWNERS`): currently appear after Rocket Hideout clear (matching `src/core/martStock.ts:82` and `tests/world/perTownMarts.test.ts:76`) or `radio_tower_liberated`; original clears `EVENT_MAHOGANY_MART_OWNERS` in `RadioTower5F.asm:108` / `BlackthornGym1F.asm:53`.

## Periodic project health & optimization review, 2026-12-30
- Report written to [`docs/project-health-report-2026-12-30.md`](docs/project-health-report-2026-12-30.md) (`npm run review` exited 0: 486 suites / 8,135 tests passed, 0 layer violations, 855/855 files under 800 lines & 42,000 bytes, `index.js` 392.41 kB < 500 kB).
- Fixed: guarded `stepMovingBoulders(...)` in `src/world/OverworldTickerCoordinator.ts` with `hasMovingBoulder(activeNpcs)` extracted to `src/world/strengthBoulders.ts` so idle frames no longer allocate the context object, 2 `.bind()` calls, or 2 arrow functions (keeps `OverworldTickerCoordinator.ts` at 749 lines, <= 750).
- **Left open:**
  - `OverworldTickerCoordinator.updateOverworldTick` still creates per-frame arrow closures passed to `GridPhysics.updateEntity` (player + one per non-`STILL` NPC).
  - `GridPhysics.updateEntity` allocates `{ x: entity.x, y: entity.y }` on tile-entry transitions (safe to keep unless callers stop retaining `coord`).
  - `src/main.ts` is at **41,705 / 42,000 bytes** (295 B headroom before failing `npm run review`).
  - `ui` bundle chunk is 1,443.77 kB raw (381.46 kB gzip); `world-data` is 495.20 kB raw.
  - Mobile ergonomics / UI collision live browser check was not run (servers disallowed in this environment).

## QA, Hygiene, Saves & Verification MISSING audit, 2026-12-30
- **Re-checked all 16 `MISSING` rows in `docs/open-items-triage.md`:**
  - **Already fixed / matches original (2):**
    - S.S. Aqua arrivals (`VermilionPortLeaveShipScript` / `OlivinePortLeaveShipScript`): already implemented in `src/world/interactions/FastShipAndVermilionInteractions.ts:466` (`runPortLeaveShipScript`) and `OverworldWarpAndMapTransitionController.ts:544` (lands at `(7,17)`/`(7,23)` and walks 1 step UP to `(7,16)`/`(7,22)`).
    - `dark_cave_blackthorn_entrance` reachability from `(3,25)`: verified against `scripts/pokecrystal_raw/maps__DarkCaveBlackthornEntrance.blk` + `data__tilesets__cave_collision.asm` — exactly **26 land tiles** are reachable on foot in the original (does not reach `(23,3)`, `(7,22)`, or `(21,24)`).
  - **Fixed (2 + new parity suite `tests/world/portLeaveShipAndLayoutAudit.test.ts`, 8 tests):**
    - Copied missing `.blk` files from `.pokecrystal-ref/maps/` to `scripts/pokecrystal_raw/maps__GoldenrodUndergroundWarehouse.blk` (90 bytes, 10×9 blocks = 20×18 tiles) and `scripts/pokecrystal_raw/maps__PlayersHouse2F.blk` (12 bytes, 4×3 blocks = 8×6 tiles); verified both JSON dimensions match `constants__map_constants.asm`.
    - Fixed `tests/world/playthroughHarness.ts` `addOverworldItemToInventory` to delegate directly to `OverworldTrainerSightAndTourController.addOverworldItemToInventory` (previously wrote `HM_WATERFALL` instead of `HM07` and skipped canonical pockets/progression flags).
    - Added `tests/world/portLeaveShipAndLayoutAudit.test.ts` covering both ports' `runPortLeaveShipScript`, both newly vendored `.blk` layouts, `dark_cave_blackthorn_entrance` 26-tile reachability, and `playthroughHarness.ts` item filing.
  - **Left open (non-original, pinned by existing tests, or larger/live-browser audits):**
    - Town map wild species (`mareep`, `flaaffy`, `girafarig`, `vulpix`, `mankey`, `pinsir`, `scyther`): verified `.pokecrystal-ref/data/wild/` — the first 5 do **not** exist in any wild table in original Pokémon Crystal; only `scyther`/`pinsir` exist in `bug_contest_mons.asm` (cannot add to `townMapData.ts` without updating `tests/world/townMapWildSpecies.test.ts`).
    - Unlisted static/gift species in `wildSpecies` (`celebi`, `suicune`/`ho-oh`, Odd Egg, Kenya `spearow`): blocked by `tests/world/townMapWildSpecies.test.ts:157,172` and `tests/world/tinTowerWildEncounters.test.ts:190`.
    - `goldenrod_dept_store_elevator` size (`6×6` tiles / 3×3 blocks vs `2×2` in `constants__map_constants.asm`): resizing left out to avoid breaking existing elevator warp coordinates `(1,5)`/`(2,5)`.
    - Remaining rows (umbrella specials/families, mobile/ticker/algorithm audit, `playthroughClairToRed.test.ts` teleports/Trash-can/Saffron/S.S. Aqua schedule, remaining WALL warps, 13 unmatched/alias-only trainer entries, outdoor tile pixel parity, live IndexedDB corrupt-save browser check) remain open.

## Items, Marts, Gifts & Prizes + Battle, Moves & Mechanics MISSING audit, 2026-12-30
- **Re-checked all 7 `MISSING` rows in `Items, Marts, Gifts & Prizes` and all 3 `MISSING` rows in `Battle, Moves & Mechanics`:**
  - **Already fixed / matches original (2):**
    - Day Care pre-gender-rule pending Egg: original `engine/events/daycare.asm` keeps `HAS_EGG_F` on save load and never clears a pending Egg retroactively.
    - `#kyle-trade-confirm-modal` in `tests/ui/modalDialogRolesBatch2.test.ts:59`: already sets `role="dialog"` (`src/ui/OverworldModalRegistry.ts:415-416`) and is actively tested in `tests/ui/modalDialogRolesBatch3.test.ts:404` (only the stale Batch 2 exclusion note remains).
  - **Fixed (1 — wild held items for all 61 Gen 2 species, resolving `big-mushroom`/`pearl`/`big-pearl` source gap + Ho-Oh `sacred-ash`):**
    - Added `src/battle/wildHeldItems.ts` mirroring `LoadEnemyMon.WildItem` (`scripts/pokecrystal_raw/engine__battle__core.asm:6009-6039`: `cp 75 percent + 1` = `192/256`, `cp 8 percent` = `20/256`, and `BATTLETYPE_FORCEITEM`).
    - Copied all 61 non-`NO_ITEM` `data/pokemon/base_stats/*.asm` files from `.pokecrystal-ref/` into `scripts/pokecrystal_raw/data__pokemon__base_stats__*.asm` (including `paras`/`parasect` `tiny-mushroom`/`big-mushroom`, `shellder`/`cloyster` `pearl`/`big-pearl`, `snorlax` `leftovers`, `ho-oh` `sacred-ash`).
    - Wired `applyWildHeldItem` into `src/world/OverworldTickerCoordinator.ts` (grass/water/cave), `src/world/interactions/FishingInteractions.ts`, `src/world/interactions/HeadbuttInteractions.ts`, `src/world/interactions/RockSmashInteractions.ts`, and `hoOh.heldItem = 'sacred-ash'` in `src/world/interactions/TinTowerHoOhInteractions.ts`.
    - Added `tests/battle/wildHeldItemsParity.test.ts` (4 tests, fast).
  - **Left open (contradicting existing tests / design decisions, untouched):**
    - Post-battle evolution check (`src/battle/state/PostBattleEvolutionHelper.ts:66`): blocked by `tests/ui/friendshipLocationsAndTriggers.test.ts:310-323` (original `evolve.asm:37-42` checks `wEvolvableFlags` only).
    - Beat Up reads Gen 2 Dex base stats (`src/battle/state/VariablePowerMoves.ts:135`): matches original Crystal; modern stats elsewhere are an Unbound-style extra.
    - Kurt's Lure Ball given on the spot at Slowpoke Well (`src/world/interactions/AzaleaAndRuinsQuestInteractions.ts:40,50`): blocked by `tests/world/aidePotionAndSingleGifts.test.ts:227,269-277`.
    - Master Ball sellable ($0) and HMs listed/refused when selling (`engine__items__mart.asm:746-768`): blocked by `tests/ui/martSelling.test.ts:71,147-164`.
    - Dead `MISTY_EVENT` in `src/world/interactions/KantoAndLeagueInteractions.ts:154,174`: pinned by `tests/MapDataEndgameAndDoors.test.ts:134` (overridden at runtime by `CeruleanPowerPlantAndMistyInteractions.ts:532`).
    - `tests/world/GiftAndStaticEncountersAudit.test.ts:52-55`: doc-comment-only mismatch.

## World, Maps, NPCs & Puzzles MISSING audit (first half, 13 rows), 2026-12-30
- **Re-checked first 13 `MISSING` rows in `docs/open-items-triage.md`:**
  - **Already fixed (1 full + 1 partial):** `vermilion_port` gangway sailor `(7,17)` (`src/world/interactions/PortBoardingInteractions.ts`, `tests/world/portBoardingScenes.test.ts`); Victory Road rival `(18,13)` (`src/world/npcs/mahoganyToIndigoNpcs.ts:262`).
  - **Fixed (2):**
    - Burned Tower 1F Eusine entry cutscene (`maps__BurnedTower1F.asm:37-47, 152-158, 226-248`): added `src/world/BurnedTowerEusineCutscene.ts`, wired into `OverworldWarpAndMapTransitionController.runMapEntryScripts`, `StoryCutscenes`, `worldContext.d.ts`, and `main.ts` (`DOWN, LEFT, LEFT, LEFT, DOWN` from `(12,12)` to `(9,14)` with `!` emote and canonical intro text).
    - Indigo Plateau PokéCenter 1F Mon/Wed Rival (`maps__IndigoPlateauPokecenter1F.asm:44-137, 172-194, 211-269, 297-315`): added `indigo_plateau` stage (`RIVAL2 (4/5/6)` from `data__trainers__parties.asm:2226-2252`) in `src/battle/RivalTeams.ts` and `src/world/IndigoPlateauRivalCutscene.ts`, wired into `OverworldTickerCoordinator` coord events `(16,4)`/`(17,4)`, `StoryCutscenes`, `worldContext.d.ts`, and `main.ts`.
    - Added `tests/world/burnedTowerEusineAndIndigoRival.test.ts` (12 tests, 18 ms).
  - **Left open:**
    - Cianwood City Eusine 4-step approach & depart (`CianwoodCity.asm:168-179`): blocked by contradicting existing test `tests/world/suicuneAndBeastsCutscenes.test.ts:64` (`expectedScheduledDelays: [600, 400, 500]`).
    - `copycats_house_2f` dolls at `(6,1)` / `(7,1)` (`collisionGrid === 1`): blocked by `tests/NpcPathAndSpriteAudit.test.ts:377` solid-wall check (`(2,1)` is walkable and already placed).
    - `union_cave_b2f (11,31)`: explicitly allowlisted in `tests/world/battleTowerOutsideArt.test.ts:50` for the Friday Lapras.
    - Magikarp length filtering in `LoadEnemyMon` (`engine__battle__core.asm:6161-6217`): original has documented unit-conversion bugs (making Lake of Rage Magikarp shorter instead of longer); Fishing Guru measuring already exists in `src/world/magikarpLength.ts`.
    - Dance Theater stage edge hop tiles, Azalea/Cherrygrove off-screen `big_step` approaches, and the 4 umbrella/test-contradiction rows remain open.

## Battle, Moves & Mechanics MISSING audit & fixes, 2026-12-29
- **Re-checked all 15 MISSING rows in `docs/open-items-triage.md`:** 10 were already fixed/matching original (`trainerClass:` now 331 refs, `ppSpent: true` removed, Heavy Ball weight table, Goldenrod haircut tiers, `LevelUpHappinessMod` called once per EXP award before `.level_loop` per `engine__battle__core.asm:7292`, all 251/251 gender ratios match `.pokecrystal-ref/data/pokemon/base_stats/*.asm`, `npcTradeFlow.ts` checks `DRAGONAIR♀`, `applyBattleItemEffect` clears `toxicCount`/`nightmare`, `restoreBackupsIfBattleFinished()` preserves Transform/Mimic/Conversion across trainer faints, `StorageManager.withdrawPokemon` calls `recalculateMonStats`).
- **Fixed (2):**
  - `src/core/friendship.ts` (`gainXItemFriendship`) + `src/ui/bag/BagPartyTargetRenderer.ts`: Bag X items (including `x-accuracy`) now apply `HAPPINESS_USEDXITEM` (`+1, +1, +0`, `data__events__happiness_changes.asm:5` / `engine__items__item_effects.asm:2155`) instead of flat `+5`. **Updated 2026-12-31:** `x-accuracy`, `dire-hit`, and `guard-spec` no longer call `gainXItemFriendship` in `BagPartyTargetRenderer.useMedicineOnTarget` because their handlers (`XAccuracyEffect`, `DireHitEffect`, `GuardSpecEffect`) in `engine__items__item_effects.asm` do not call `ChangeHappiness`.
  - `src/battle/PokemonFactory.ts`: generic `dexMove.boosts` hydration now uses `const isSelf = dexMove.target === 'self';` instead of `dexMove.target === 'self' || v > 0`.
  - Added `tests/battle/battleMechanicsAuditFixes.test.ts` (21 tests, 64 ms; expanded 2026-12-31 to 28 tests with a 7-item battle-item friendship parity table).
- **Left open (4):**
  - In-battle `applyBattleItemEffect` (`src/battle/state/BattleItemAndResidualExecutor.ts`) does not currently call `gainXItemFriendship` for `x-attack`, `x-defend`, `x-speed`, or `x-special` (only the Bag `BagPartyTargetRenderer.useMedicineOnTarget` path does).
  - Post-battle evolution (`PostBattleEvolutionHelper.ts:66`): still checks conscious non-levelled-up party members. Original `engine__pokemon__evolve.asm:37-42` / `engine__battle__core.asm:7338` checks only `wEvolvableFlags`. **Contradicting existing test (left unchanged):** `tests/ui/friendshipLocationsAndTriggers.test.ts:310-323` asserts `expect(playEvolutionScene).toHaveBeenCalledWith(benchReady, 'crobat')`.
  - Day Care pre-gender-rule pending Egg: kept on load, matching original `HAS_EGG_F` (never cleared on load in `engine/events/daycare.asm`).
  - Beat Up reads Gen 2 Dex base stats (`VariablePowerMoves.ts:135`), while the rest of the game uses modern stats (Unbound-style extra).

## Strength boulders as the original, 2026-12-29
- Done: compared every `SPRITE_BOULDER` object of the 10 original maps (Blackthorn Gym 2F, Burned Tower B1F, Cianwood Gym, Ice Path B1F and B2F, Mt. Mortar 1F inside and B1F, Slowpoke Well B1F, Union Cave B1F, Whirl Island B1F) with ours: positions, counts, StoneTable holes, flags and respawn on map entry already matched. Fixed: Ice Path B2F boulders now say the original "It's immovably imbedded in ice."; the Strength flag is also cleared after a whiteout (original HandleNewMap). `tests/world/strengthBouldersAsOriginal.test.ts` guards all of it.
- [ ] Extras to confirm: the "The boulder fell through" toast and autosave are our additions on top of the original; left unchanged.

## Bug-Catching Contest full flow & original parity check, 2026-12-29
- **Done:** Added `src/world/bugContestWinners.ts` (pure data table mirroring all 10 contestants × 3 entries in `scripts/pokecrystal_raw/data__events__bug_contest_winners.asm`) and `tests/world/bugContestFullFlowAndParity.test.ts` (11 tests covering `data__wild__bug_contest_mons.asm` pool/level parity, `data__events__bug_contest_winners.asm` winner parity, all 7 weekday responses from `park_gate_officer`, grass encounter forwarding in `national_park`, specimen swap via `#btn-replace-catch`, and all 4 judge prize tiers: `sun_stone`, `everstone`, `goldberry`, `berry`).
- **Fixed 2026-12-29 (queue task 394):** contest clock ticks in the game loop, Park Balls are counted in the battle bag (time up / 0 balls send the player to the Route 36 gate for the judging), Route 36 `gate_guard` runs the contest, NPC records (30 entries) and judge score/ranking equal the original.
- **Left open (original differences still in the game):**
  - The original makes you leave your other Pokémon with the helper and use only the first one; the contest here lets you fight with the whole party.
  - Only the contestants present that day take part in the original (`CheckBugContestContestantFlag`); here all 10 always judge. The judge also announces the top three; here only the player's rank is shown.
  - The original timer counts game-clock minutes with the contest-minutes variable; ours counts real seconds (paused in dialogues/menus). The original walk-to-gate/contestants-waiting scene is a plain warp here.
  - Grade labels (GRADE A+..D) are our own, rescaled to the original score range (226–368); NPC rows show a made-up Lv. 12 because the original table has no level.
  - No live browser run was executed in this session (servers are disallowed).

## Old save fixtures, 2026-12-29
- Done: `tests/core/oldSaveFixtures.test.ts` loads three older save shapes (original slice, profile era, 14-box storage era) from `tests/fixtures/saves/`; all load cleanly.
- [ ] Fixtures are rebuilt from the `SaveData` interface in git history, not from real exported player saves; later fields (dayCare, kurtCraftingOrder, bugContestRecords, pokerusDay, digWarp) are simply absent in them.
- [ ] Saves in the IndexedDB store (not localStorage) are not covered: the test environment has no IndexedDB.

> Cleaned up 2026-12-25: removed ticked, verified-stale, and 13 `ALREADY FIXED` entries (full triage in [`docs/open-items-triage.md`](docs/open-items-triage.md)). Blockers are listed first below. All extras awaiting your decision are now in [`docs/extras-to-confirm.md`](docs/extras-to-confirm.md) (146 baseline map events, 6 gameplay/feature extras, and Lavender Radio Tower 1F).

## Accessibility floor follow-ups (contrast & reduced motion), 2026-12-29
- **Done:** Fixed all 150 `font-size < 11px` declarations in `src/ui/` (bumped to `11px`), all 34 explicit text/background WCAG `< 4.5:1` pairs across 17 UI files, and added shared `src/render/reducedMotion.ts` (`prefersReducedMotion()`) wired into `BattleRenderer.ts` (`startIdleBreathing`, `animateDamage`), `BattlePokeballAndSwitchAnimations.ts` (`animateShake`), `OverworldParticleAndVfxPool.ts` (`playFlashEffect`, `showEmotionBubble`, `playDoorwayFade`), `HealMachineEffect.ts`, and `BattleHUD.ts` (`slideInHealthCard`, `updateExp`). Added `tests/ui/accessibilityFloor.test.ts`.
- **Left open:**
  - Dynamically interpolated template-literal color pairs (`background: ${...}`) and inherited foreground-on-ancestor-background contrast pairs (e.g. `#64748b` on `#0f172a` without an explicit `background` on the same rule) were not exhaustively evaluated in the static CSS parser; audit via real computed browser styles across every screen (including `DisplayThemeManager` palette modes: `VIBRANT`, `POCKET`, `DMG`, `NIGHT`).
  - `BattleHUD.ts` HP bar inline transitions (lines ~345, ~551) remain guarded by CSS `@media (prefers-reduced-motion: reduce)` rather than JS `if (prefersReducedMotion())` because `tests/ui/reducedMotionWidthTransitions.test.ts` asserts the 3 dynamic `width ${drainSec}s ease` assignments.
  - Other secondary GSAP animations in `BattleRenderer.ts` (attack lunge, particles, stat arrows) and `BattlePokeballAndSwitchAnimations.ts` (throw arc, switch burst, faint) still run at normal speed under reduced motion; consider snapping them to end states in a follow-up.

## Kanto part 2 + Mt. Silver + Red playthrough (PASS through Red), 2026-12-29
- **Done (playthrough scripts only, no game code):**
  - `scripts/playthrough-kanto-part2.cjs`: fixed `Kanto 2: Viridian Gym (Blue)` to Surf from Cinnabar Island's reachable west shore `(4, 10..11)` facing `LEFT` (instead of the walled-off north shore `(14..17, 6)`), step onto land at Pallet Town `y=13` before turning water walkability off, and save `after-cinnabar.save.json`.
  - `scripts/playthrough-mt-silver.cjs` (new): added `Mt. Silver: Route 28` (`after-route-28.save.json`), `Mt. Silver: caves to summit` (`after-silver-cave.save.json`), and `Mt. Silver: defeat Red` (Lv. 100 checkpoint, `after-red.save.json`).
  - `scripts/playthrough-clair-to-red.cjs` and `scripts/browser-playthrough.cjs`: wired `runMtSilverAndRedStages` and added resume prefixes for `after-cinnabar`, `after-route-28`, `after-silver-cave`, and `after-red`.
- **Live browser run (`node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-kanto-part1.save.json`, 633.0 s, zero page errors, every stage < 120 s):**
  - **PASS** `Kanto 2: ensure Power Plant generator is restored` (0.0 s)
  - **PASS** `Kanto 2: Lavender Radio Tower EXPN Card` (58.1 s)
  - **PASS** `Kanto 2: wake and defeat Snorlax with the Poké Flute channel` (47.0 s)
  - **PASS** `Kanto 2: Pewter Gym (Brock)` (57.7 s)
  - **PASS** `Kanto 2: return to Vermilion City (via Diglett's Cave)` (24.2 s)
  - **PASS** `Kanto 2: reach Fuchsia City (Routes 11-15)` (118.8 s)
  - **PASS** `Kanto 2: Fuchsia Gym (Janine)` (39.0 s)
  - **PASS** `Kanto 2: Route 19/20 Surf to Seafoam Gym (Blaine)` (53.1 s)
  - **PASS** `Kanto 2: Cinnabar Island (meet Blue)` (21.6 s)
  - **PASS** `Kanto 2: Viridian Gym (Blue)` (66.9 s)
  - **PASS** `Kanto 2: Oak permit for Mt. Silver (all 16 badges)` (27.3 s)
  - **PASS** `Mt. Silver: Route 28` (37.8 s)
  - **PASS** `Mt. Silver: caves to summit` (31.4 s)
  - **PASS** `Mt. Silver: defeat Red` (42.6 s)
- **Note:** `Kanto 2: reach Fuchsia City (Routes 11-15)` passed at 118.8 s (close to the 120 s limit). No game bugs were encountered.

## Kanto part 1 playthrough (Saffron pad-graph exit, Vermilion split, Erika PASS), 2026-12-29
- **Done (playthrough scripts only, no game code):**
  - `scripts/playthrough-nav.cjs`: added reusable bidirectional self-warp pad graph helpers (`getSelfPads`, `planPadRoute`, `walkViaPads`) and wired `hop()` to use them whenever the current map has self-warps (verified against `scripts/pokecrystal_raw/maps__SaffronGym.asm` and `public/assets/data/maps/saffron_gym.json`: 30 pads, 16 steps from `(10,8)` to the front door `(8,17)`/`(9,17)`).
  - `scripts/playthrough-kanto-part1.cjs`:
    - Reused `nav.planPadRoute` in the Saffron Gym stage.
    - Split Vermilion Gym into `Vermilion Gym: Cut tree and trash-can switches` and `Vermilion Gym: Lt. Surge` (each `< 120 s`).
    - Hardened `S.S. Aqua 2` captain's cabin `(3,33)` exit with `stepOffWarp()` + retry check and `fast_ship_1f` cabin SE exit loop.
    - Stepped clear of `vermilion_magnet_train_house` (`(13,13)`) after cutting `(13,18)` on the way north to Saffron.
    - Added the original `celadon_city` Cut tree `(28,35)` on entry and exit for Celadon Gym.
    - Split the Cerulean / Power Plant stage into three `< 120 s` stages and added `goToPowerPlant()` / `leavePowerPlantToCerulean()` routing via `cerulean_city -> route_9` (Cut `(5,8)`, Surf `(55,4)`) `-> route_10_north -> power_plant` (avoiding `route_10_south` one-way ledges and `rock_tunnel_1f`).
- **Live browser run (`node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-hall-of-fame.save.json`, zero page errors):**
  - **PASS** `S.S. Aqua 1: reach Olivine Port with the S.S. Ticket` (97.3 s)
  - **PASS** `S.S. Aqua 2: sailor, ship, cabin bed, arrive in Vermilion` (67.3 s)
  - **PASS** `Vermilion Gym: Cut tree and trash-can switches` (84.7 s)
  - **PASS** `Vermilion Gym: Lt. Surge` (25.3 s)
  - **PASS** `Saffron Gym: warp pads and Sabrina` (61.3 s)
  - **PASS** `Celadon Gym: Erika` (67.6 s)
  - **STOP** `Cerulean: Power Plant manager` at `route_9 (55,4)` facing `UP` (`stuck trying to step UP on route_9 from (55,4) toward route_9 -> route_10_north`). `goToPowerPlant()` did not assert that Surf actually started on `(55,4)` facing `RIGHT` into water `(56,4)` before calling `setWaterWalkable(['route_9', 'route_10_north'], true, saved)`.
- **Still open:** Verify `scripts/playthrough-kanto-part1.cjs` line 483 (`startSurfFrom('route_9', 55, 4, 'RIGHT', 'route_9 river')` — `(55,4)` is walkable land `col=0` facing water `(56,4)` `col=3`, so this is a script-only issue, not a game bug) and re-run the three Cerulean stages + `Cerulean Gym: Misty` live (`< 120 s` each). *(Kanto part 2 + Mt. Silver + Red already passed end-to-end in 633.0 s on 2026-12-29.)*

## Vermilion City extra Cut tree `(10,20)` removed, 2026-12-28
- **Done:** Removed `vermilion_city_cut_tree` NPC (`kantoVermilionNpcs.ts`), `VERMILION_CUT_TREE` action (`GridPhysics.ts` and `VermilionGymInteractions.ts` registration), `vermilion_cut_tree_cleared` collision override (`OverworldWarpAndMapTransitionController.ts`), story visibility line (`npcStoryVisibility.ts`), `(10,20)` branch in `FieldCutRockAndWaterDispatcher.ts`, and extra `cutTree('vermilion_city', 10, 20)` in `scripts/playthrough-kanto-part1.cjs`. Updated the 3 allowed tests (`vermilionGymAndSurge.test.ts`, `playthroughHallOfFameToRed.test.ts`, `sevenPillarsAuditFixes.test.ts`) and added `tests/world/vermilionNoExtraCutTree.test.ts`.
- **Left open:** `handleVermilionCutTree` remains as an unregistered `@deprecated` compatibility export in `src/world/interactions/VermilionGymInteractions.ts` solely because `tests/world/vermilionCityGymReachability.test.ts` (outside the written test exception) imports and calls it at lines 7 and 203. Once a written exception allows removing lines 7 and 196–205 of that test, delete the export.

## Vermilion Gym Cut tree path (original parity), 2026-12-28 — browser run NOT executed here
- **Done:** Verified `public/assets/data/maps/vermilion_city.json` (40×36) tile-by-tile against `scripts/pokecrystal_raw/maps__VermilionCity.blk` + `data__tilesets__kanto_collision.asm`: **0 differences** in `groundLayer`. The sole original `CUT_TREE` is `(13,18)` (block `0x35`, sub-tile 1, `kt_2d_2e_3d_3e`), which `isCuttableTree()` already recognizes and `FieldCutRockAndWaterDispatcher` already cuts. No Surf is needed to reach the gym door `(10,19)`: walk to `(13,17)` on foot, cut `(13,18)`, walk through `(13,18)→(13,19)→(13,20)→(10,20)→(10,19)`. Updated `scripts/playthrough-kanto-part1.cjs` stages 3 and 4 to cut `(13,18)` (plus the extra `(10,20)` NPC) and exit on foot instead of Surfing across the harbor. Added `tests/world/vermilionCityGymReachability.test.ts` (8/8 passing).
- **Existing tests that contradict the original (left unchanged per rule):**
  - `tests/world/vermilionGymAndSurge.test.ts:476-502`, `tests/world/playthroughHallOfFameToRed.test.ts:154`, and `tests/qa/sevenPillarsAuditFixes.test.ts:406-419` assert the extra `vermilion_city_cut_tree` NPC at `(10,20)` and `vermilion_cut_tree_cleared`. In `scripts/pokecrystal_raw/maps__VermilionCity.blk`, `(10,20)` is `FLOOR` (`kt_39_39_39_39`) and `maps__VermilionCity.asm` has no object event there.
- **Still open:** Live browser run (`--resume test-results/playthrough/after-hall-of-fame.save.json` through Kanto part 1) was **not** run in this session because starting servers is disallowed here. Also decide whether to remove the extra `vermilion_city_cut_tree` NPC at `(10,20)` and update those 3 tests.

## Olivine & Vermilion Port boarding scenes (original parity), 2026-12-28
- **Done:** Extracted `src/world/interactions/PortBoardingInteractions.ts` and wired Olivine Port (`maps__OlivinePort.asm`) and Vermilion Port (`maps__VermilionPort.asm`) sailor placement, before/after Hall of Fame visibility (`npcStoryVisibility.ts`), gangway hide flags (`EVENT_OLIVINE_PORT_SAILOR_AT_GANGWAY`, `EVENT_VERMILION_PORT_SAILOR_AT_GANGWAY`), `(7,15)` / `(7,11)` `coord_event` boarding scenes in `OverworldTickerCoordinator.ts`, temp flag clearing (`EVENT_TEMPORARY_UNTIL_MAP_RELOAD_2`) in `OverworldWarpAndMapTransitionController.ts`, Hall of Fame sprite-swap flags in `EliteFourAndChampionInteractions.ts`, and `scripts/playthrough-kanto-part1.cjs` stage 2 to walk onto `(7,15)`.
- **Existing tests that contradict the original (left unchanged per rule):**
  - `tests/world/ssAquaAndVermilion.test.ts` test 3 asserts no NPC stands on a warp tile on `olivine_port` / `vermilion_port`, contradicting `maps__OlivinePort.asm:399` (`object_event 7, 23`) and `maps__VermilionPort.asm:313` (`object_event 7, 17`).
  - `tests/world/badgeStageWarpReachability.test.ts` test 2 flags `vermilion_port (7,17)` as unexpectedly NPC-blocked (it already has `olivine_port` in `DOCUMENTED_PERMANENT_OR_INTERACTIVE_MAPS` for the same gangway sailor reason).
- **Still open:** Live browser playthrough (`--resume test-results/playthrough/after-hall-of-fame.save.json` through Vermilion arrival) was **not** run in this session because starting servers is disallowed here.

## S.S. Aqua cabin bed arrival condition (task 2026-12-28) — browser run NOT executed here
- **Done:** `handleFastShipCabinRest` now arrives only if not already arrived AND (`EVENT_FAST_SHIP_FIRST_TIME` or the girl returned / `got_metal_coat`), as in `maps__FastShipCabins_SW_SSW_NW.asm:82-87`; the bed always heals. Table test in `tests/world/fieldRestCallbackWiring.test.ts` (both beds × 4 cases, real dispatcher + HUD). `scripts/playthrough-kanto-part1.cjs` stage 2 now finds the girl on the first trip.
- **Cause of the earlier STOP:** not reproduced. The dispatcher→handler→HUD path already passes (callback forwarded since PR #178); the run on main likely checked the flag before the rest animation/dialogue finished, or predates #178. Unverified without a browser.
- **Existing tests whose setup needed `EVENT_FAST_SHIP_FIRST_TIME` (they rested on the first trip, which the original does not allow to arrive):** `fieldRestCallbackWiring.test.ts` voyageCases `initialFlags`; `ssAquaAndVermilion.test.ts` test 5 (one added line). Assertions unchanged.
- **Still open:** our bed/arrival texts differ from the original ("A comfy bed! Time to sleep…", "Ah, refreshed and restored!", "FAST SHIP S.S.AQUA has arrived in VERMILION CITY."); existing tests pin ours. Live run of `--resume after-hall-of-fame.save.json` through Kanto part 1 not done.

## ~~BLOCKER~~ [FIXED] — S.S. Aqua cabin bed drops `onComplete` callback (Kanto part 1 Stage 2), 2026-12-28
- **Resolved (PR #178 / `src/main.ts:502` + `tests/world/fieldRestCallbackWiring.test.ts`):** `src/main.ts:502` now forwards `(cb) => overworldHUD.playFieldRestAnimation(cb)` (matching `src/main.ts:526`). `Kanto part 1` Stage 2 **PASS**ed live on 2026-12-29 (67.3 s, zero page errors). Original report below kept for history:
- ~~Real game bug (NOT modified here — script-only task):~~
  - **Map / tile:** `fast_ship_cabins_sw_ssw_nw`, player at `(6,1)` facing `RIGHT` into cabin bed bgEvent `(7,1)` (`action: 'FAST_SHIP_CABIN_REST'`).
  - **Root cause:** `src/main.ts:502` defines the field-dispatcher context with:
    `playFieldRestAnimation: () => overworldHUD.playFieldRestAnimation(),`
    dropping the `onComplete` callback argument (and `src/types/worldContext.d.ts:34` types it as `() => void`). By contrast, `getNpcInteractionContext` at `src/main.ts:526` properly forwards `(cb) => overworldHUD.playFieldRestAnimation(cb)`.
  - When `FieldObstacleDispatcher.ts:602` calls `handleFastShipCabinRest(bgEvent, currentMap, ctx)`, `FastShipAndVermilionInteractions.ts:176` invokes `ctx.playFieldRestAnimation(onDone)`, so `onDone` **never runs**: `fast_ship_arrived_vermilion` and `EVENT_FAST_SHIP_ARRIVED_VERMILION` (and `fast_ship_arrived_olivine` on the return trip) are never set, and the arrival announcement dialogue never opens.
  - **Flags at stop:** `hall_of_fame_inducted`, `has_ss_ticket`, `entered_olivine_port_passage`, `entered_olivine_port`, `port_barrier_cleared`, `ship_bound_vermilion`, `entered_fast_ship_1f`, `entered_fast_ship_cabins_sw_ssw_nw` (`fast_ship_arrived_vermilion` and `EVENT_FAST_SHIP_ARRIVED_VERMILION` missing).
  - **Screenshots:** `test-results/playthrough/k1a-olivine-port.png`, `test-results/playthrough/k1b-ship-deck.png`, `test-results/playthrough/fail-2.png`.
- **Fixed (playthrough scripts only):**
  - `scripts/playthrough-kanto-part1.cjs`: `S.S. Aqua 1` now avoids `['route_46', 'route_45']` (taking New Bark → Route 29 → Cherrygrove → Route 30/31 → Violet → Route 36/37 → Ecruteak → Route 38/39 → Olivine).
  - `scripts/playthrough-kanto-part1.cjs` and `scripts/playthrough-kanto-part2.cjs`: `mapPath` skips map connections shadowed by a `*_gate` warp on the same map (14 edges dataset-wide, including `ecruteak_city -> route_38` via `route_38_ecruteak_gate`).
  - `scripts/playthrough-kanto-part1.cjs`: added `crossPortPassage` to approach the internal stairs self-warp in `olivine_port_passage` (`(15,3)` DOWN → `(15,4)` → `(3,2)` → `(3,14)`) and `vermilion_port_passage` (`(3,3)` UP → `(3,2)` → `(15,4)` → `(15,0)`).
- **Live browser run results (`--resume test-results/playthrough/after-hall-of-fame.save.json`):**
  - **PASS** `S.S. Aqua 1: reach Olivine Port with the S.S. Ticket` (**98.4 s**, under 120 s).
  - **STOP** `S.S. Aqua 2: sailor, ship, cabin bed, arrive in Vermilion` (115.3 s total, no page errors) due to the `playFieldRestAnimation` bug above.
  - Kanto part 1 stages 3–7 and Kanto part 2 were not reached because of this blocker.
- **Note on Fly:** `after-hall-of-fame.save.json` has `HM01, HM03, HM04, HM05, HM06, HM07` (no `HM02` / `has_hm02_fly`), so the script walks the real route instead of cheating HM02 into inventory; it still finishes Stage 1 in 98.4 s.

## Hall of Fame save/Continue fix & Kanto part 1 sailing-day harness, 2026-12-28 — browser run NOT executed here
- **Fixed (game code, verified against `scripts/pokecrystal_raw/maps__HallOfFame.asm`, `.pokecrystal-ref/engine/events/halloffame.asm`, `.pokecrystal-ref/engine/menus/intro_menu.asm`):**
  - `src/world/interactions/EliteFourAndChampionInteractions.ts`: `handleHallOfFameEvent` now saves **after** `executeWarpTransition` to `new_bark_town` `(13, 6)` resolves (previously it saved before warping, leaving `player.mapId = 'hall_of_fame'` in `after-hall-of-fame.save.json`). `handleEliteFourStep` also unlocks south exit doors across all 5 Elite Four chambers once `hall_of_fame_inducted` is set.
  - `src/world/OverworldWarpProgressionGuards.ts`: Elite Four retreat guard allows stepping back once `hall_of_fame_inducted` is set.
  - `src/world/OverworldWarpAndMapTransitionController.ts`: `executeWarpTransition` now returns the `playDoorwayFade(...)` promise and saves upon landing in `new_bark_town` from `hall_of_fame`.
  - `src/core/SaveStateReconciler.ts` + `src/main.ts`: added `HALL_OF_FAME_RETURN_MAPS` (`wills_room`, `kogas_room`, `brunos_room`, `karens_room`, `lances_room`, `hall_of_fame`) and optional `storyFlags` parameter on `resolveBootInitialMap`; Continue with `hall_of_fame_inducted` set from any of those 6 maps lands at `new_bark_town` `(13, 6)`.
- **Fixed (playthrough scripts only):**
  - `scripts/playthrough-clair-to-red.cjs`: Stage 71 waits for arrival in `new_bark_town` before writing `after-hall-of-fame.save.json`.
  - `scripts/playthrough-kanto-part1.cjs`: `S.S. Aqua 2` sets `Date.prototype.getDay` to `1` (Monday, an Olivine sailing day per `maps__OlivinePort.asm`) via `page.addInitScript`/`page.evaluate` while boarding and clears it in `finally`.
- **Tests:** added tests 21–24 in `tests/world/indigoPlateauEliteFour.test.ts` (all 6 return maps, all 5 E4 room south exits in both `handleEliteFourStep` and `evaluateWarpProgressionGuards`, save-after-warp ordering, and loading real `test-results/playthrough/after-hall-of-fame.save.json`). Targeted suite results: `indigoPlateauEliteFour.test.ts` 24/24, `MapData.test.ts` 18/18, `warpProgressionGuards.test.ts` 25/25, `TransitionSync.test.ts` 10/10, `BootSequenceIntegrity.test.ts` 8/8, `playthroughBlackthornToHallOfFame.test.ts` 18/18, `playthroughClairToRed.test.ts` 2/2, `playthroughHallOfFameToRed.test.ts` 6/6.
- **Still open:** Step 3 (`node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-hall-of-fame.save.json` through Kanto parts 1 and 2) was **not** run in this session because this implementer run disallows starting servers (`browser-playthrough.cjs` starts `vite preview` and headless Chrome).

## Playthrough Kanto part 2 (Power Plant → Oak's Mt. Silver permit), 2026-12-28 — NOT RUN LIVE
- **Done (script only, no game code):** added `scripts/playthrough-kanto-part2.cjs` and wired `runKantoPart2Stages` into `runKantoToRedStages` in `scripts/playthrough-clair-to-red.cjs`. Covers: Power Plant / Machine Part fallback if not restored, Lavender Radio Tower EXPN Card (`lavender_radio_tower_director`), Vermilion City Snorlax (`vermilion_city_snorlax` at `(34,8)`, verified against `scripts/pokecrystal_raw/maps__VermilionCity.asm:300`, fought via `fightNoFlee` so it is defeated instead of fled), Pewter Gym (Brock / Boulder Badge), Fuchsia Gym (Janine / Soul Badge), Route 19/20 Surf to Seafoam Gym (Blaine / Volcano Badge), Cinnabar Island (meet Blue so he moves to Viridian Gym), Viridian Gym (Blue / Earth Badge), and Prof. Oak's Mt. Silver clearance (`oaks_lab_oak`, `mt_silver_cleared`), writing `after-kanto-part2.save.json` once all 16 badges are held. Each stage has `timeoutMs: 120_000` and checkpoints before gym battles.
- **Still open:** not run live in this session because `test-results/playthrough/after-kanto-part1.save.json` does not exist yet and starting servers is disallowed here. Run `node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-kanto-part1.save.json` once part 1 lands, and record timings or any game bug (map, tile, flags, screenshot). Mt. Silver / Red itself is still not automated.

## Playthrough stage 63 (Route 46 → Route 29) walker fix, 2026-12-28
- **Cause (script, not game data):** `scripts/playthrough-clair-to-red.cjs` called `hop('route_29')` on Route 46, which walks to the south *map-edge connection*. In the original `scripts/pokecrystal_raw/maps__Route46.blk` (rows 16–17, all `$05` tree blocks) and in our `route_46.json` (rows 34–35 all solid) that edge is unwalkable; the real exit is the Route 29/46 gate warps `(7,33)`/`(8,33)` (`maps__Route46.asm` warp_events 1–2). Game data matches the original; the stage's other "blocked" tiles (trainers, fruit trees, item ball) were not the problem. Offline check with the walker's own `findPath` from `(18,6)`: a 34-step path to the gate warp exists, using the east strip and the ledge at row 23.
- **Fix:** stage 63 now hops Route 46 → `route_29_route_46_gate` → `route_29`.
- **Still open (not run here, no servers allowed):** run `node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-clair.save.json` to verify stages 63–end (Route 27/26, League, Victory Road, Elite Four, Lance, Hall of Fame), then once from a new game. No timings or furthest stage reached are available from this run.

## Playthrough stages 66–71 (Victory Road → Hall of Fame), 2026-12-28 — NOT RUN LIVE
- **Changed (script only):** `scripts/playthrough-clair-to-red.cjs` stage 66 now steps off the entrance warp `(9,67)` with one real `UP` step (`ctx.stepDir`), then climbs by the original warps `(1,49)→(1,35)` and `(13,31)→(13,17)` (`maps__VictoryRoad.asm` warps 2–5), beats the Rival, exits `(13,5)` to Route 23 and writes `after-victory-road.save.json`. The Elite Four / Lance / Hall of Fame stages (each `checkpoint` before the battle, 120 s timeout) write `after-hall-of-fame.save.json` (renamed from `after-league`; `--resume` accepts either name). Offline route, `playthroughBlackthornToHallOfFame.test.ts`, already walks the same warps.
- **Still open:** no browser/server was allowed in this session, so no stage timing or furthest stage is known. Run `node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-clair.save.json`; if stage 66 bounces to the gate again, note map/tile/flags/screenshot here (do not patch game code to fit the script).

## Warp reachability follow-up (4 flagged maps in `badgeStageWarpReachability.test.ts`), 2026-12-28
- **Fixed:**
  - `route_41` (`public/assets/data/maps/route_41.json` + rebuilt `world_maps.json`): set `collisionGrid` from `1` to `0` at the 4 Whirl Island cave warps `(12,17)`, `(36,19)`, `(12,37)`, `(36,45)` (matches `scripts/pokecrystal_raw/maps__Route41.blk` block `$73`: `tilecoll FLOOR, FLOOR, CAVE, WALL`, matching the other 21 `jt_46_47_56_57` cave door warps; `groundLayer` was already `0`). Removed `route_41` from `DOCUMENTED_STATIC_UNREACHABLE_WARPS`.
  - `saffron_city` (`public/assets/data/maps/saffron_city.json` + rebuilt `world_maps.json`): removed the 2 bogus warps `(16,0)` and `(17,0) -> route_5_saffron_gate` which do not exist in `scripts/pokecrystal_raw/maps__SaffronCity.asm` (line 276 only has `warp_event 18, 3, ROUTE_5_SAFFRON_GATE, 3`). Removed `saffron_city` from `DOCUMENTED_STATIC_UNREACHABLE_WARPS`.
  - `tests/world/badgeStageWarpReachability.test.ts`: added real `MapManager` + `GridPhysics.updateEntity` input reachability tests for all 4 Route 41 Whirl Island cave warps (blocked before whirlpools cleared, reachable after) and Saffron City north gate `(18,3)`.
- **Confirmed authentic / documented (not bugs in those maps):**
  - `goldenrod_dept_store_b1f` `(9,4),(10,4)`: separated from stair entry `(17,2)` by Card Key boxes (`GoldenRodDeptStoreB1FClearBoxesCallback` clears `(16,4)` only after `EVENT_RECEIVED_CARD_KEY`, already implemented in `src/world/goldenrodDeptStoreB1F.ts`); elevator entry `(9,5)` is scripted via `DeptStoreElevatorUI` / `prepareDeptStoreElevatorWarp`.
- **Still open:**
  - `goldenrod_underground_switch_room_entrances` `(5,25),(4,29),(5,29),(21,25),(20,29),(21,29)`: these 6 warps belong to the two bottom vestibule sub-rooms (rows 22–29, separated from rows 2–13 by solid walls on rows 14–21). Original `maps__GoldenrodCity.asm` lines 567–568 and `maps__GoldenrodUnderground.asm` lines 654–655 route through them; our game currently bypasses them directly (`goldenrod_city <-> goldenrod_underground`).
- **Resolved test contradictions against `scripts/pokecrystal_raw/maps__Route41.blk` (2026-12-28):**
  - `tests/bugfixes/githubIssues65And66.test.ts`: switched `isWhirlpoolTile` from the 4 cave door coordinates `(12,17)`, `(36,19)`, `(12,37)`, `(36,45)` to `isWhirlpoolTileName(tileName)` (matches the 4 canonical metatile `$07` whirlpools `(22,12)`, `(42,24)`, `(6,30)`, `(28,48)`).
  - `tests/world/whirlIslandsCaverns.test.ts`: switched the whirlpool clear test from cave door `(12,17)` to real NW whirlpool `(22,12)`.
  - `tests/world/whirlpoolsMatchOriginal.test.ts`: updated cave door collision assertions for `(12,17)` and `(36,19)` from `1` to `0` (walkable `CAVE` warps, matching all 25 `jt_46_47_56_57` cave doors across the dataset).

## Resolved (not a game bug) — Browser playthrough (Pryce → Clair, Dragon's Den B1F `sideWalls` / whirlpool `(10,20)`), 2026-12-28
- **Done (scripts only, no game code):** added `scripts/playthrough-pryce-to-clair.cjs` and wired it into `scripts/browser-playthrough.cjs` (including `--resume` from `after-pryce.save.json`). Stages 55–61 all pass with zero page errors:
  - Stage 55 (`Goldenrod City: return from Mahogany via Mt. Mortar and Ecruteak`): PASS (90.0 s in resume run from `after-pryce.save.json`).
  - Stage 56 (`Radio Tower infiltration: disguise, bluff 1F guard, beat Rival on 2F and Petrel on 5F`): PASS (51.6 s).
  - Stage 57 (`Goldenrod Underground: defeat Rival, flip switches 3-2-1, rescue real Director for Card Key`): PASS (90.9 s).
  - Stage 58 (`Radio Tower liberation: open 3F shutter, beat Proton/Ariana/Archer and receive Clear Bell`): PASS (41.5 s; Proton on 4F behind the opened 3F shutter added afterwards and not yet re-run from `after-pryce.save.json`).
  - Stage 59 (`Route 44 and Ice Path 1F: return east, cross Route 44 and collect HM07 Waterfall`): PASS (97.1 s).
  - Stage 60 (`Ice Path: descend all floors with boulders and exit to Blackthorn City`): PASS (29.1 s).
  - Stage 61 (`Blackthorn Gym: push 2F boulders to lay lava bridges and defeat Clair`): PASS (80.4 s; pushes boulders `6 -> 3 -> 5 -> 1` in the original order, dropping boulders 3 and 1 into their holes to bridge 1F).
- **Stopped at Stage 62 (`Dragon's Den and Shrine: Surf to the Elder, earn the Rising Badge and TM24`) — NOT A GAME BUG (script missed HM06 Whirlpool):**
  - **Map:** `dragons_den_b1f` (`public/assets/data/maps/dragons_den_b1f.json`).
  - **Where:** `pos=(22,8)` surfing south in `dragons_den_b1f` after entering from `dragons_den_1f` (`(20,3)`).
  - **Tiles:** The `jt_2c_2c_3c_3c` tiles carrying `sideWalls = 1` (UP blocked): `(35,26)`, `(27,30)`–`(33,30)`, `(17,32)`–`(25,32)`, `(8,28)`, `(10,30)`.
  - **Root cause (verified 2026-12-28 against `.pokecrystal-ref/` & `scripts/pokecrystal_raw/`):**
    - `dragons_den_b1f` `sideWalls` and `GridPhysics.isStepWalled` are **authentic** (`maps/DragonsDenB1F.blk` and `data/tilesets/johto_collision.asm` match `scripts/pokecrystal_raw/` byte-for-byte; `home/map.asm:1511-1665` `GetMovementPermissions` blocks `COLL_UP_WALL` from both sides).
    - The real blocker was **tile `(10, 20)`**, which is the whirlpool `jt_32_33_42_43` (`johto_collision.asm`: `tilecoll WHIRLPOOL, BUOY, WATER, BUOY ; 07`). Its static `collisionGrid` value is `1` until cleared with HM06 Whirlpool (`OverworldWarpAndMapTransitionController.ts:133-136`). With `(10,20)` uncleared, `sideWalls` + `(10,20)` seal off the shrine (623 tiles reachable); once `(10,20)` is cleared, **786 tiles are reachable including Dragon Shrine `(19,29)`** with `sideWalls` enforced.
    - `scripts/playthrough-pryce-to-clair.cjs` never interacted with `(10,20)` to clear the whirlpool before calling `hop('dragon_shrine', { at: [19, 29] })`. Fixed in `scripts/playthrough-pryce-to-clair.cjs` (walks to `(10,19)`, faces DOWN and interacts to calm the whirlpool, asserts `whirlpool_cleared_10_20`, then hops to `(19,29)`).
  - **Flags at stop:** `clair_defeated`, `entered_dragons_den_1f`, `entered_dragons_den_b1f`, `has_hm07_waterfall`, `EVENT_GOT_HM07_WATERFALL`, `EVENT_BOULDER_IN_BLACKTHORN_GYM_1`, `EVENT_BOULDER_IN_BLACKTHORN_GYM_3`, `radio_tower_liberated`, `has_clear_bell`, `pryce_defeated`, `has_glacier_badge`.
  - **Screenshots:** `test-results/playthrough/62a-dragons-den.png` and `test-results/playthrough/fail-8.png`.
  - **Left open:** re-run `node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-pryce.save.json` (not run here due to no-servers rule) to verify Stage 62 reaches Dragon Shrine and earns the Rising Badge + TM24 (and verify Proton on 4F in Stage 58), then run the full playthrough from a new game so `after-clair.save.json` is written.
  - **Note on warp reachability test (`tests/world/badgeStageWarpReachability.test.ts`):** updated to model `canWhirlpool` (`7_glacier_takeover`+), assert Dragon's Den B1F `(19,29)` is reachable with `sideWalls` once `(10,20)` is cleared via real `MapManager` + `GridPhysics`, and check all maps for warps unreachable from any entry point (4 documented exceptions, all also unreachable without `sideWalls`: `goldenrod_dept_store_b1f`, `goldenrod_underground_switch_room_entrances`, `route_41`, `saffron_city`).

## Browser playthrough (Morty → Jasmine, HM04 Strength + Cianwood Gym boulders), 2026-12-28
- **Done (scripts only, no game code):** new stage gets HM04 from the Olivine Café sailor (`cafe_sailor`) and teaches Strength by save rewrite (as for Surf); the Cianwood Gym stage is split into the boulder puzzle (A-button YES at boulder (3,7), then real key pushes: (3,7) up, (5,7) up, (4,7) left) and the Chuck fight. The run writes `after-jasmine.save.json`. Resume from the Morty save: all 14 stages pass (450.7 s). Full run from a new game: all 45 stages pass, 1236.2 s, no page errors.
- **Still open:** nothing found; no game bug in this range. Later stages (Glacier Badge onward) are not scripted.

## Browser playthrough (Jasmine → Pryce, Rocket Hideout + Glacier Badge), 2026-12-28
- **Done (scripts only, no game code):** the walker (`scripts/browser-playthrough.cjs`) now routes around uncollected item balls (from `overworld_items.json` minus the save's `collectedItems`) and fruit trees, and remembers any tile a real step bounced off twice, then re-plans. Stage 52 reaches the transmitter door through B3F (27,2) and (27,14) (the south side of B2F has no other way in), stage 50/51 can be resumed from a wip save, and a new Mahogany Gym stage beats Pryce and writes `after-pryce.save.json`. Original checked: `maps__TeamRocketBaseB3F.asm` (item ball (17,2)), `maps__TeamRocketBaseB2F.asm` (warps, door coord event (14,12)).
- **Results:** resume from `after-jasmine.save.json`: all 13 stages pass (348.8 s; one earlier attempt failed at the B1F stairs because two runs shared the machine, and passed on re-run). Full new-game run: all stages pass, 1448.4 s, no page errors.
- **Note:** the Mahogany Gym floor is plain walkable ground in this game (no sliding), so the "ice floor" is only crossed, not slid on.

## Heavy Ball weight table & `HeavyBallMultiplier` parity (`engine__items__item_effects.asm`), 2026-12-28
- **Fixed:**
  - Added `scripts/build-dex-weights.cjs` and generated `src/battle/dexWeights.generated.ts` (`DEX_WEIGHT_TENTHS_LB`, all 251 Gen 1–2 species in tenths of a pound from `scripts/pokecrystal_raw/data__pokemon__dex_entries__*.asm`).
  - Added `CatchCalculator.getHeavyBallModifierFromTenthsLb` implementing the exact 16-bit shift-and-subtract math (`hl = w >> 1; bc = hl >> 4; hl -= bc; bc >>= 1; hl -= bc; c = (hl >> 8) & 0xff`) and byte thresholds (`c < 4 -> -20`, `< 8 -> 0`, `< 12 -> +20`, `< 16 -> +30`, else `+40`).
  - Wired `PokemonFactory.getWeightTenthsLb`, `CatchContext.targetWeightTenthsLb`, and `BattleSessionController` so live Heavy Ball throws use `DEX_WEIGHT_TENTHS_LB` and `getHeavyBallModifierFromTenthsLb` (falling back to legacy `getHeavyBallModifier(weightKg)` only for species not in the 251 table).
  - Updated `tests/battle/ballCatchContext.test.ts` (under written exception) and added `tests/battle/heavyBallWeightsParity.test.ts` (4 tests, 82 ms).
  - Species whose tier changed from legacy `weightkg` thresholds (`100/200/300` without `+40`): `venusaur` (`0 -> -20`), `meganium` (`0 -> -20`), `tyranitar` (`+20 -> 0`), `golem` (`+30 -> +20`), `snorlax` (`+30 -> +40`).
- **Still open:**
  - Legacy `CatchCalculator.getHeavyBallModifier(weightKg)` was left intact because `tests/battle/ballCatchFormulasParity.test.ts:354-377` and `tests/battle/criticalHitStagesParity.test.ts:221-240` pin the old `weightkg` diffs against it without a written test exception. Remove or update those two pins if you want `getHeavyBallModifier` updated or removed too.
  - Live browser check of throwing a Heavy Ball in battle was not run here (no servers/smoke allowed).

## Rare Candy (`RareCandyEffect`, `engine__items__item_effects.asm:1277`), 2026-12-28
- **Fixed:**
  - `src/ui/bag/BagFieldItems.ts` (`useRareCandy`): now raises level strictly by `+1`, sets `exp = level^3` / `nextLevelExp = (level + 1)^3`, recalculates stats via `recalculateMonStats(target)`, adds exact `newMaxHp - oldMaxHp` to `currentHp` (no `Math.max(1, ...)` clamp; fainted Pokémon are allowed and revived when gain > 0, staying at 0 HP if gain is 0, status untouched), shows all 6 recalculated stats in feedback, and uses the exact original refusal texts (`"That can't be used on an EGG."` and `"It won't have any effect."` at level 100).
  - Added `tests/ui/bagRareCandy.test.ts` (9 tests, 166 ms) covering all cases through real `BagAndMartUI` clicks.
- **Still open:**
  - `EvolutionManager.executeEvolution` still uses proportional HP scaling (`Math.floor(currentRatio * newStats.hp)`) instead of Crystal's `newMaxHp - oldMaxHp` delta (`engine__pokemon__evolve.asm:272-289`); left unchanged because `tests/EvolutionManager.test.ts:240-241` explicitly asserts proportional HP.
  - `useRareCandy` shows level-up stats in the feedback banner rather than a blocking stat-box prompt requiring A/B press (so existing non-interactive Bag tests do not hang).
  - Live browser check of Rare Candy in the Bag was not run here (no servers/smoke allowed).

## Cianwood Pharmacy SecretPotion Order (`maps__CianwoodPharmacy.asm`), 2026-12-28
- **Fixed:**
  - `src/world/interactions/JohtoTownServiceInteractions.ts`: `AMPHY_EVENT` now sets `EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS` when talking to `lighthouse_jasmine` (not `lighthouse_amphy`), matching `scripts/pokecrystal_raw/maps__OlivineLighthouse6F.asm:16-20`. `PHARMACY_SECRET_POTION_EVENT` now follows `scripts/pokecrystal_raw/maps__CianwoodPharmacy.asm:13-25`: opens `MART_CIANWOOD` before Jasmine explains and after `EVENT_GOT_SECRETPOTION_FROM_PHARMACY` / `has_secret_potion` / `amphy_cured`, and gives `SecretPotion` (setting both `has_secret_potion` and `EVENT_GOT_SECRETPOTION_FROM_PHARMACY`) only in between.
  - `src/core/martStock.ts`: `cianwood_pharmacist` returns `'MART_CIANWOOD'` when `EVENT_GOT_SECRETPOTION_FROM_PHARMACY`, `has_secret_potion`, `amphy_cured`, or `!EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS`.
  - `src/core/secretPotionBackfill.ts` (called from `SaveStateReconciler`): on save load, backfills `EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS` and `EVENT_GOT_SECRETPOTION_FROM_PHARMACY` for old saves that already have `has_secret_potion`, `EVENT_GOT_SECRETPOTION_FROM_PHARMACY`, `amphy_cured`, `EVENT_JASMINE_RETURNED_TO_GYM`, or `SecretPotion`/`secretpotion` in inventory.
  - Added `tests/world/cianwoodPharmacyOrder.test.ts` (8 tests, fast).
- **Two existing tests contradicted `maps__CianwoodPharmacy.asm` and were corrected to the original:**
  - `tests/world/perTownMarts.test.ts` (story conditions): pharmacist before Jasmine explains now expects `openMart('cianwood_pharmacy','MART_CIANWOOD')`; was `.not.toHaveBeenCalled()`.
  - `tests/world/cianwoodCityAndPharmacy.test.ts` (SecretPotion flow): setup now holds `EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS` (the potion is only given after Jasmine explains); was an empty flag set.
- **Still open:**
  - Live browser verification of Cianwood Pharmacy and Olivine Lighthouse 6F was not run here (no servers/smoke allowed).

## Burned Tower 1F Rival Trigger & NPC Placements (`maps__BurnedTower1F.asm`), 2026-12-28
- **Fixed:**
  - `src/world/npcs/ecruteakToRoute39Npcs.ts`: moved `silver_burned` from `(10,10)` facing `DOWN` to `(8,9)` facing `LEFT` (`SPRITEMOVEDATA_STANDING_LEFT`), and `morty_burned` from `(13,11)` `SPINRANDOM` to `(14,14)` `WANDER` radius 1 (`SPRITEMOVEDATA_WANDER, 1, 1`), matching `scripts/pokecrystal_raw/maps__BurnedTower1F.asm:307-308`.
  - `src/world/OverworldTickerCoordinator.ts`: replaced the Manhattan-2 ambush radius around `(10,10)` with the exact original `coord_event` tile `(11,9)` gated on `!storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER') && !storyFlags.has('EVENT_RIVAL_BURNED_TOWER')` (`maps__BurnedTower1F.asm:298`). Verified by BFS on `burned_tower_1f.json` that `(11,9)` is the sole bottleneck from both entrance tiles `(9,15)` and `(10,15)` to the B1F hole `(10,9)`.
  - `src/world/StoryCutscenes.ts`: `triggerBurnedTowerRivalBattle` now walks the player `LEFT` 1 tile (`(11,9)->(10,9)`) and Silver `RIGHT` 1 tile (`(8,9)->(9,9)`) using `ScriptedWalk.walkPath` with `mapManager.isWalkable` (not `isWalkableInBounds`, which blocks `(10,9)` because the future hole warp sits there even while it is plain floor!). Sets `EVENT_RIVAL_BURNED_TOWER` alongside `EVENT_BEAT_BURNED_TOWER_SILVER` and `EVENT_HOLE_IN_BURNED_TOWER` before warping to `burned_tower_b1f (10,9)`.
  - `scripts/playthrough-whitney-to-morty.cjs`: updated Stage 31 walk target from the old Manhattan-2 zone to `(11,9)`.
  - Added `tests/world/burnedTowerRivalTrigger.test.ts` (11 tests, 244 ms).
- **Existing tests that contradict `maps__BurnedTower1F.asm` (NOT modified):**
  - `tests/NpcPathAndSpriteAudit.test.ts:238-248` — asserts `morty` at `(13,11)`, `silver` at `(10,10)`, and no NPC on rows `y=13..14` (original has Morty at `(14,14)` and Silver at `(8,9)`).
  - `tests/bugfixes/npcMovementAndCutscenes.test.ts:97` — asserts `morty?.movementType === 'SPINRANDOM'` (original has `SPRITEMOVEDATA_WANDER, 1, 1`).
  - `tests/world/burnedTowerEventsAudit.test.ts:245-268` — asserts `Math.abs(coord.x - 10) + Math.abs(coord.y - 10) <= 2` in source and steps into the old radius (original has single `coord_event 11, 9`).
  - `tests/world/scriptedWalkAndCutscenes.test.ts:397-430` — tests the old radius and asserts `[silver.x, silver.y] === [10,10]` (original has Silver at `(8,9)` stepping to `(9,9)`).
- **Still open:**
  - Live browser run of `node scripts/browser-playthrough.cjs --resume test-results/playthrough/after-whitney.save.json` was not executed (servers/smoke are disallowed in this run).
  - `eusine` `movementType` in `ecruteakToRoute39Npcs.ts:333` is still `'WANDER'` (original `maps__BurnedTower1F.asm:306` is `SPRITEMOVEDATA_SPINRANDOM_SLOW`); left unchanged because `tests/bugfixes/npcMovementAndCutscenes.test.ts:95-96` pins it and the task did not request changing Eusine.

## Cherrygrove Rival Softlock & `ScriptedWalk.walkPath` Real-Time `onComplete`, 2026-12-28
- **Fixed:**
  - `src/world/ScriptedWalk.ts`: `walkPath` real-time branch (no `schedule`) now invokes `onComplete?.(false)` on both early returns (`shouldContinue()` false and blocked step `isWalkable` false), matching the scheduler branch.
  - `src/world/OverworldTickerCoordinator.ts`: moved the Cherrygrove rival ambush trigger from `coord.x >= 37, y 5..8` to the original `coord_event` tiles `(33,6)` and `(33,7)` (`scripts/pokecrystal_raw/maps__CherrygroveCity.asm:558-559`). Verified against `cherrygrove_city.json` and `route_30.json` that Route 30 connects west of `x=33` and rows 4–5 at `x=32..39` are completely solid (`1`), so every walkable path to Route 29 passes through `(33,6)` or `(33,7)`.
  - `src/world/StoryCutscenes.ts`: `triggerCherrygroveRivalAmbush` now computes `exitSteps` dynamically (`LEFT` to `x=30`, then `UP, UP, LEFT, LEFT`), matching `CherrygroveCity_RivalExitsStageLeft` from `(34, y)` while also exiting cleanly to `(28,4)`/`(28,5)` if invoked from `x=37`/`38`.
  - Added `tests/world/cherrygroveRivalRealtime.test.ts` (7 tests).
- **Audit of other `walkPath` callers that unlock in `onComplete`:**
  - `triggerAzaleaRivalAmbush` (`src/world/StoryCutscenes.ts:219`): `azalea_town` has solid tiles `1` at `x=0..1, y=10..11`. When triggered at `coord.x <= 4` (`x=2` or `x=3`), the rival's `['LEFT','LEFT','LEFT']` exit stops at `x=1`. Previously softlocked in real-time mode; now unblocks via `onComplete(false)` thanks to the `ScriptedWalk` fix.
  - `triggerOlivineRivalConfrontation` (`src/world/StoryCutscenes.ts:607, 624`): approach/leave tiles along `y=12..13` and `x=18, y=6..12` are walkable (`0`).
  - `EarlyJohtoQuestInteractions.ts:458` (Elm's Lab officer exit) and `VioletAndAzaleaServiceInteractions.ts:430` (Kurt rushing to Slowpoke Well): use `isWalkable` + `onComplete`; now always unlock if blocked.
- **Still open:**
  - `triggerAzaleaRivalAmbush` exit path still stops short at `x=2` if triggered from `x=2` or `x=3` (no longer softlocks because `onComplete(false)` now fires).
  - Live browser re-run of `node scripts/browser-playthrough.cjs` was not performed here (no servers/smoke allowed in this run).

## Wild Battle Run Escape Formula Parity (`TryToRunAwayFromBattle`), 2026-12-28
- **Fixed:** `BattleStateMachine.calculateEscapeSuccess` in `src/battle/BattleStateMachine.ts` now matches `scripts/pokecrystal_raw/engine__battle__core.asm` (`TryToRunAwayFromBattle`, lines 3680–3784) for the speed formula `(playerSpeed * 32) & 0xFFFF` divided by `(enemySpeed >>> 2) & 0xFF`, divisor-0 and quotient-≥256 shortcuts, `+30` attempt bonus only on attempts *after* the first (carry `> 255` escapes), and `Math.floor(rng() * 256) <= chance` (`cp b; jr nc`). Smoke Ball and faster-or-equal shortcuts are kept. Added `tests/battle/runEscapeFormulaParity.test.ts` (23 tests, incl. asm line checks and real `#btn-run` DOM clicks).
- **Existing test changed (it contradicted the original):** `tests/battle/battleRoundsAndStatus.test.ts` "escape formula" asserted the old formula (`+30` on attempt 1, `<`). Now uses the original formula with the same strictness (attempt-1 and attempt-2 boundaries). Old: `f1 = floor(ps*128/es)+30`, roll `f1-1` escapes. New: `f1 = floor((ps*32&0xFFFF)/((es>>2)&0xFF))`, roll `f1` escapes, `f1+1` fails; attempt 2: `f1+30` escapes, `f1+31` fails.

## Party Summary and Move-Forget screens review & fixes, 2026-12-28
- **Fixed:**
  - `src/ui/PartyManagementUI.ts`: moves focus to `#summary-back-btn` when opening Summary, and restores focus to the same `.party-slot-card` (keeping `selectedIndex` unchanged) when returning via `#summary-back-btn`, `Escape`, `X`, or `Backspace` (via new `focusPartyCard` / `returnFromSummary`).
  - `src/ui/styles/partyStylesAndSummary.ts`: made summary top header, badge row, and move rows `flex-wrap: wrap` with `min(200px, 100%)` / `min(260px, 100%)` and `overflow-wrap: anywhere` / `box-sizing: border-box` so nothing clips at 390 px.
  - `src/ui/MoveReplacementModalUI.ts`: wired `trapDialogFocus(card)` and `isMenuBackKey(e)` (`Escape`/`X`/`Backspace`), added `type="button"` and `aria-label="Cancel learning move"` to `#move-replace-close-btn`, synced `focusedIndex` on `focus` so Tab + Enter/Space activates the focused button instead of stale slot 0, used `allFocusables.length` for arrow navigation, and added `min(260px, 100%)` / `flex-wrap: wrap` / `box-sizing: border-box` for 390 px. HM moves stay forgettable as decided.
  - `src/ui/battle/BattleMoveMenuAndForgetModal.ts` (`promptMoveForget`): added `box-sizing: border-box` on `#move-learn-modal` (fixing 399 px > 390 px overflow), switched back-key check to `isMenuBackKey(e)` (adding `Backspace`), synced `cursorIndex` on `focus` so Tab + Enter/Space activates the focused slot, added `type="button"`, and added `flex-wrap: wrap` on move rows. HM moves stay forgettable as decided.
  - `src/ui/styles/globalNeoKantoStyles.ts`: added 44 px touch-target floor (`min-height: 44px !important; min-width: 44px !important; box-sizing: border-box !important; max-width: 100% !important;`) and `max-width: calc(100vw - 16px) !important; overflow-x: hidden !important;` for `#move-replacement-card` and `#move-learn-modal` inside `TOUCH_TARGET_CSS` without modifying `TOUCH_TARGET_MODAL_IDS` (keeps `tests/ui/touchTargetsStartMenuScreens.test.ts` untouched).
  - Added `tests/ui/partySummaryAndMoveForgetScreens.test.ts` (11 tests, ~180 ms).
- **Still open:**
  - Before and after browser screenshots of the Party Summary and move-forget screens at `1280px` and `390px` (and live computed box measurements) could not be captured here because this run is prohibited from starting servers or running `npm run smoke`.

## Cave & dungeon environment classification parity (`data__maps__maps.asm`), 2026-12-28
- **Already matching / verified:** `isCaveMap` & `isDuskBallCave` (`NOT_CAVE_ENVIRONMENT` already excludes `silver_cave_outside`, `silver_cave_poke_center`, `mount_moon_square`, `mount_moon_gift_shop`, `victory_road_gate`) match `CAVE` for all 328 matched maps. `isDigEnvironment` (`src/world/map/mapEnvironment.ts`) matches `CAVE`/`DUNGEON`, and `DARK_MAPS` (`src/world/caveLighting.ts`) matches all 13 `PALETTE_DARK` maps.
- **Fixed:** `isDungeonOrCaveMap` in `src/world/map/MapClassificationAndWarpRules.ts` now delegates to `isCaveMap(mapId) || isDigEnvironment(mapId)`, fixing 26 of 27 mismatches against `data__maps__maps.asm`:
  - Removed false positives (2): `ecruteak_tin_tower_entrance` (`INDOOR`), `tin_tower_roof` (`ROUTE`).
  - Added `DUNGEON` maps (24): `goldenrod_dept_store_b1f`, `goldenrod_underground`, `goldenrod_underground_switch_room_entrances`, `goldenrod_underground_warehouse`, `olivine_lighthouse_1f`–`6f`, `ruins_of_alph_{aerodactyl,ho_oh,omanyte}_{chamber,item_room,word_room}`, `ruins_of_alph_kabuto_{item_room,word_room}`, `team_rocket_base_b1f`–`b3f`. None of these 26 maps have wild encounters in JSON, and Escape Rope (real Bag UI click), Flash darkness, and warp sounds all pass in `tests/world/caveAndDungeonEnvironmentParity.test.ts` (4 tests, 72 ms).
- **Still open:**
  - `ruins_of_alph_kabuto_chamber` has environment `DUNGEON` in `data__maps__maps.asm` (and `isDigEnvironment` is `true`), but `tests/bugfixes/dungeonsAndInventoryFixes.test.ts` (line 137) explicitly pins `isDungeonOrCaveMap('ruins_of_alph_kabuto_chamber')` to `false`. Needs a written test exception to remove the 1-line guard in `MapClassificationAndWarpRules.ts`.
  - Field move **Dig** (overworld `DigFunction`) is not yet implemented; only Escape Rope uses `isDigEnvironment`.
  - 36 map JSON IDs are renamed indoor/gate variants (`*_poke_center`, `mahogany_mart`, etc.) without a direct snake-case match in `data__maps__maps.asm`; all return `false` for `isCaveMap`, `isDungeonOrCaveMap`, and `isDigEnvironment`.

## Mid-to-late Johto cutscene actor visibility & walk-away parity (Mahogany, Lake of Rage, Rocket Base, Routes 42–46, Ice Path, Blackthorn, Dragon's Den, Whirl Islands, Slowpoke Well), 2026-12-28
- Audited all `maps__(Mahogany|LakeOfRage|Route4[2-6]|IcePath|Blackthorn|DragonsDen|WhirlIsland|SlowpokeWell|TeamRocketBase)*.asm` files in `scripts/pokecrystal_raw/`.
- **Fixed:**
  - `slowpoke_well_b1f` Kurt (`src/world/interactions/AzaleaAndRuinsQuestInteractions.ts`, `completeSlowpokeWellProtonVictory`): Kurt was removed from the map *before* opening his victory speech; now a `spawnCutsceneCopy` of `well_kurt` stays visible during dialogue and is removed on close (rockets still disappear immediately as in `maps__SlowpokeWellB1F.asm`).
  - `mahogany_mart` Lance (`src/world/interactions/MahoganyTownAndLakeInteractions.ts`, `handleLanceMartReveal`): added `MAHOGANY_MART_LANCE_LEAVES_STEPS = ['RIGHT']` (`MahoganyMart1FLanceGoDownStairsMovement`, `maps__MahoganyMart1F.asm`) and `walkOffThenRemove` on dialogue close.
  - `team_rocket_base_b2f` Lance (`src/world/interactions/MahoganyRocketHideoutInteractions.ts`, `handleGeneratorElectrode`): keeps a `spawnCutsceneCopy` of Lance visible during his HM06 Whirlpool speech, then walks `LANCE_BASE_B2F_LEAVES_STEPS` (`RocketBaseLanceLeavesBaseMovement`, `DOWN x2, LEFT x6`) before removal.
  - `team_rocket_base_b3f` Executive Petrel (`src/world/interactions/MahoganyRocketHideoutInteractions.ts`, `handleExecutivePetrel`): walks `PETREL_LEAVES_STEPS` (`RocketBaseBossHitsTableMovement` + `RocketBaseBossLeavesMovement`, 26 steps) before removal.
  - `dragon_shrine` Clair (`src/world/interactions/BlackthornGymAndDragonDenInteractions.ts`, `handleDragonMasterElder` & `handleClairInteraction`): ensures Clair (`dragon_shrine_clair_3`) is visible on the map via `spawnCutsceneCopy` during the Elder quiz lines where she speaks, then walks `CLAIR_DRAGON_DEN_LEAVES_STEPS` (`MovementDragonsDen_ClairWalksAway`, `LEFT x4`) before removal.
  - `route_42` Suicune (`src/world/SuicuneAndBeastsCutscenes.ts`, `triggerRoute42Suicune`): fixed leap path to match `Route42SuicuneMovement` (`UP x3`, `RIGHT x3`: `(26,14) -> (26,11) -> (29,11)`) while preserving the `[550, 400, 450]` timing pinned by `tests/world/suicuneAndBeastsCutscenes.test.ts`.
  - Added `tests/world/midJohtoCutsceneWalkOffs.test.ts` (10 tests, 9 ms).
- **Still open:**
  - `mahogany_mart_lance` visibility in `npcStoryVisibility.ts` still stays `true` until `rocket_base_generator_cleared` (pinned by `tests/world/mahoganyTownAndLakeOfRage.test.ts:373`), so Lance can reappear on map reload after the staircase reveal.
  - `lake_of_rage_lance` uses `teleport_from` (0 walk tiles) in `maps__LakeOfRage.asm`; `team_rocket_base_b2f_ariana` uses `FadeOutToBlack` + `disappear` (no walk-off in original).
  - `team_rocket_base_b3f` `hideout_b3f_lance` (`LanceGetPasswordScript`) and `mahogany_town` RageCandyBar merchant step-block / `route_43_gate` Rocket shakedown remain static NPCs (no disappear bug).
  - Live browser screenshot verification with real keypresses (implementer is prohibited from starting servers).

## Mid-Johto cutscene actor visibility & walk-away parity (Ecruteak, Burned/Tin Tower, Olivine, Cianwood, Routes 37–41), 2026-12-28
- Audited all `maps__(Ecruteak|BurnedTower|TinTower|Olivine|Cianwood|Route(37|38|39|40|41))*.asm` files in `scripts/pokecrystal_raw/`.
- **Fixed:**
  - `olivine_lighthouse_6f` Jasmine (`src/world/interactions/JohtoTownServiceInteractions.ts`, `maps__OlivineLighthouse6F.asm` `OlivineLighthouseJasmineLeaves*Movement`): keeps Jasmine visible during the entire curing dialogue (setting `amphy_cured` / `EVENT_JASMINE_RETURNED_TO_GYM` on dialogue close instead of before), then walks her exact `VAR_FACING` exit path (`UP`/`LEFT`: 5 tiles, `RIGHT`: 6 tiles, `DOWN`: 8 tiles) via `walkOffThenRemove` before removing her.
  - Added `tests/world/midJohtoCutsceneWalkOffs.test.ts` (10 tests, ~40 ms) verifying every `VAR_FACING` variant of Jasmine's exit against `maps__OlivineLighthouse6F.asm` and both Top/Bottom variants of Olivine City Rival Silver (`StoryCutscenes.triggerOlivineRivalConfrontation`) against `maps__OlivineCity.asm`.
- **Existing tests contradicting original `.asm` (left unmodified, need written exception):**
  - `cianwood_city` (`SuicuneAndBeastsCutscenes.triggerCianwoodSuicuneAndEusine`, `maps__CianwoodCity.asm`): Eusine currently teleports to `(11, player.y + 1)` instead of walking `UP × 4`, and disappears after battle without walking `DOWN × 4`. Blocked by `tests/world/suicuneAndBeastsCutscenes.test.ts` pinning `expectedScheduledDelays: [600, 400, 500]` and synchronous `isLocked() === false`, `lockHistory === [true, false]`, `getSaveCount() === 1` immediately when post-battle dialogue closes.
  - `burned_tower_b1f` (`SuicuneAndBeastsCutscenes.triggerBeastsAwakeningCutscene`, `maps__BurnedTowerB1F.asm`): `eusine_b1f_cutscene` is removed immediately after dialogue instead of staying to speak and walking `LEFT, LEFT, DOWN, DOWN, LEFT, DOWN` (facing `UP`) or `DOWN, LEFT, LEFT, LEFT, DOWN, DOWN` (else). Blocked by `tests/world/suicuneAndBeastsCutscenes.test.ts` pinning `expectedScheduledDelays` and immediate despawn of `eusine_b1f_cutscene` on dialogue close.
- **Unscripted cutscenes in scoped maps (still static/dialogue-only):**
  - `ecruteak_pokecenter_1f` Bill (`bill_cameo` walk-in/walk-out `EcruteakPokecenter1FBillMovement1/2`), `ecruteak_gym` Gramps walk-out (`EcruteakGymClosed`), `ecruteak_tin_tower_entrance` sage step-block (`EcruteakTinTowerEntranceSageBlocks*`), `tin_tower_1f` Raikou/Entei/Suicune/Eusine/Wise Trio entrance cutscene (`TinTower1FSuicuneBattleScript`), `cianwood_gym` Chuck boulder throw (`CianwoodGymMovement_ChuckChucksBoulder`).
- **Still open:** Live browser screenshot verification with real keypresses (implementer is prohibited from starting servers).

## Title screen start prompt button & restyle, 2026-12-28
- **Fixed:**
  - `src/ui/title/TitleScreenDomSetup.ts`: converted `#title-unlock-gate` from a `<div>` to a real `<button type="button">`, removed emoji (`⚡`), glowing `box-shadow`, border, and pill rounding (`border-radius: 999px` → `4px`, `background: transparent`, `border: none`, `box-shadow: none`), set plain text `"PRESS START"` (fine pointer / keyboard) or `"TAP TO START"` (`pointer: coarse` touch device), `min-height: 44px` / `min-width: 44px`, `padding: 12px 24px`, `width: fit-content`, `display: inline-flex`, centered below the logo with `max-width: calc(100% - 16px)` for 390 px viewports.
  - `src/ui/title/TitleScreenStyles.ts`: added `#title-unlock-gate:focus-visible` with yellow focus ring (`outline: 2px solid #FFD028; outline-offset: 2px`), changed `crystalBlinkPrompt` to a slow blink between `opacity: 1` and `opacity: 0.6` with no scale jitter (`2.2s infinite ease-in-out`, maintaining >= 6.30:1 WCAG contrast on `#1e1b4b`, the lightest gradient stop), stopped under `@media (prefers-reduced-motion: reduce)`.
  - `src/ui/TitleScreenUI.ts`: updated `gateElement` type to `HTMLButtonElement | null`, `syncDOM()` display to `'inline-flex'` when locked, and allowed `Tab` and `Shift` to pass through `handleKeyDown` while locked so keyboard focus reaches `#title-unlock-gate` instead of unlocking early.
  - Added 4 tests in `tests/ui/titleScreenAccessibility.test.ts` (now 18 tests) covering both pointer variants, `Tab` focus reachability + `#FFD028` focus ring CSS, unlock + `onUnlockAudio` across Enter/Space/any key/button click/backdrop click, and WCAG contrast >= 4.5:1 at every gradient stop and blink opacity.
  - Updated 2 contradicting existing assertions (`tests/NeoKantoBattleAndModals.test.ts` old pill styling and `tests/ui/reducedMotionStyles.test.ts` old `"PRESS ANY KEY OR CLICK TO START"` text).
- **Still open:**
  - Before/after browser screenshots at `1280x800` and `390x844` and a live Tab-key walk could not be captured here because this run is prohibited from starting servers or running `npm run smoke`.

## Title screen copy and styling cleanup, 2026-12-28
- **Fixed:**
  - `src/ui/title/TitleScreenDomSetup.ts`: removed `"60FPS PIXI v8 ENGINE"` and `"A HIGH-PERFORMANCE 2D REIMAGINATION"`; kept `"JOHTO GEN II REIMAGINED"` without the `💎` emoji; changed logo `<h1>` from gradient/transparent fill to solid `#ffffff` (`CRYSTAL`) and `#38bdf8` (`OVERDRIVE`) while keeping the sky gradient background.
  - `src/ui/title/TitleScreenStyles.ts`: removed `@keyframes crystalLogoShimmer` (`drop-shadow` glow) and set `#title-logo-header { filter: none; }` (kept `#title-logo-header` in the `@media (prefers-reduced-motion: reduce)` rule so `tests/ui/titleScreenAccessibility.test.ts` stays untouched and passing).
  - `src/ui/title/TitleScreenModalsAndStyles.ts`: removed emojis from all 6 CONTINUE card fields (`📍 👤 🏅 📕 ⏱️ ⚔️`) and all 8 Options rows (`🎵 🔊 💬 ✨ 🎵 🚨 ⚔️ ⚡`); kept `"BATTLE SPEED"`; renamed `"DEFAULT OVERDRIVE SPEED"` to `"GAME SPEED"` (because `playerSpeedDefault` -> `gameClock.playerSpeed` also scales cutscenes/scripted walks, UI speed multipliers for Bag/Party/StartMenu/OverworldModalRegistry, and `BattleController` speed); switched selected `data-default-speed` button highlight from purple (`#7c3aed`/`#a855f7`) to blue (`#2563eb`/`#60a5fa`).
  - Added `tests/ui/titleScreenCopyAndStyle.test.ts` (3 tests, ~10 ms).
- **Still open:**
  - Before/after browser screenshots at `1280x800` and `390x844` of the splash, menu, and Options window could not be captured here because this run is prohibited from starting servers or running `npm run smoke`.

## Title screen keyboard access, reduced motion, and touch targets, 2026-12-28
- **Fixed:**
  - `src/ui/title/TitleScreenModalsAndStyles.ts` & `src/ui/TitleScreenUI.ts`: converted `#title-opt-continue`, `#title-opt-new-game`, `#title-opt-options`, and `#title-opt-save-data` from plain `<div>`s to real `<button type="button" role="button">` elements updated in place (so focus and `isConnected` identity persist across renders and modal open/close cycles), with `aria-label`, `aria-current="true"` on the selected entry, and `aria-disabled="true"` / `tabindex="-1"` on `CONTINUE` when no save exists. Preserved all existing keys (`W`/`S`, arrows, `Enter`, `Space`, `Z`, `X`) and tapping; added `Backspace` via shared `isMenuBackKey()` while avoiding hijacking text typing in Save Data `<textarea>` or `Enter`/`Space` inside Options/Save Data modals, and excluding non-text `<input>`s (like volume sliders) from the typing guard so `X`/`Backspace` still close Options.
  - `src/ui/title/TitleScreenDomSetup.ts` & `src/ui/title/TitleScreenModalsAndStyles.ts`: moved `#title-logo-header` and `#title-unlock-gate` `animation:` declarations out of inline styles into `#crystal-title-screen-styles` and added `@media (prefers-reduced-motion: reduce)` stopping `.crystal-particle`, `#title-logo-header`, and `#title-unlock-gate` animations (plus button transitions) without `!important` (passes `tests/ui/reducedMotionStyles.test.ts`).
  - Added `id="title-footer-bar"` and `@media (pointer: coarse)` rules hiding the keyboard-hint footer on touch devices and enforcing `>= 44px` touch targets (`min-height`/`min-width: 44px`) on `#title-main-menu button` and controls inside `#title-options-modal` (including `input[type="range"]` height `44px`), `#title-overwrite-modal`, and `#title-save-modal`.
  - Added `tests/ui/titleScreenAccessibility.test.ts` (14 tests).
- **Still open:**
  - Before/after browser screenshots at `390x844` and `1280x800` and a live Tab-key walk (implementer is prohibited from starting servers).
  - Out of scope pending user decision: title wording (`"60FPS PIXI v8 ENGINE"`, `"A HIGH-PERFORMANCE 2D REIMAGINATION"`), logo gradient/glow, and emoji prefixes before Options rows.

## Modal focus traps, keyboard activation, and contrast fixes, 2026-12-28
- **Fixed:**
  - Wired existing `trapDialogFocus` (`src/ui/dialogFocus.ts`) into `PartyManagementUI`, `BoxManagementUI` (preserving opener focus across re-renders and keeping focus on the activated slot), `BagAndMartUI`, `StartMenuUI.openPokedex()`, and `StartMenuUI.openSettings()` (with `onClose` release hooks in `PokedexModalRenderer` and `SettingsControlsBinding`).
  - Added `role="button"`, `tabindex="0"`, descriptive `aria-label`, and Enter/Space keyboard handlers to Party cards (`.party-slot-card`), PC box slots (`.box-slot`), and PC party slots (`.party-slot`) without changing visual styling.
  - Raised failing text/background contrast pairs to >= 4.5:1 while keeping the Neo-Kanto palette across PC (`BoxManagementUI`, `BoxStylesAndReleaseModal`), Battle action menu (`battleHudStyles`), Bag (`BagAndMartUI`, `BagHeldItemActions`, `BagPartyTargetRenderer`), and Party (`partyStylesAndSummary`).
  - Added `tests/ui/modalFocusTrapAndContrast.test.ts` (8 tests, ~490 ms).
- **Still open:**
  - PC RELEASE button text stays `#64748B` (about 3.9:1): `tests/MapTileIntegrity.test.ts:527` and `tests/ui/noTransitionAll.test.ts:290` pin that exact colour, so it was not raised. Needs a written test exception to change it to `#94A3B8`.
  - Live browser Tab/Shift+Tab walk and contrast re-measurement (implementer is prohibited from starting servers).
  - Full-repo contrast sweep of secondary/less-visited screens (e.g., `BagTMTabRenderer.ts`, `PokeMartRenderer.ts`, `BattleBagAndPartySubModal.ts`) still uses a few `#0284C7`, `#059669`, `#16A34A`, `#D97706`, `#64748B` accents.
  - `StartMenuUI.handleKeyDown` still treats `Space`/`Enter` anywhere in `settingsModal` as close; revisit in a follow-up so keyboard users can toggle Settings buttons with `Enter`/`Space`.

## Remove purple-to-pink / blue-to-purple HUD gradients, 2026-12-28
- Replaced the 3 approved gradients with flat dark panel colours and `#facc15` yellow border/label accents (matching `#start-menu-btn` and bag tabs); title screen sky gradient (`src/ui/title/TitleScreenDomSetup.ts`) left untouched:
  - `src/ui/BattleHUD.ts` (`updateSpeedDisplay` fallback branch): `linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)` → flat `#141E33` with `color: '#facc15'`, `borderColor: '#facc15'`, `boxShadow: '0 3px 0 0 #070B14'` (resets `color`/`borderColor` to `''` on 1x/2x/3x).
  - `src/ui/OverworldHUD.ts` (`updateSpeedDisplay` fallback branch): same gradient → flat `#0f172a` with `color: '#facc15'`, `borderColor: '#facc15'`, `boxShadow: '0 3px 0 0 #070B14'` (resets `color`/`borderColor` to `''` on 1x/2x/3x).
  - `src/ui/intro/IntroStageRenderersAndStyles.ts` (`#intro-enter-johto-btn`): `linear-gradient(135deg, #0284c7, #7c3aed)` → flat `#0f172a` with `color: #facc15`, `border: 2px solid #facc15`, `box-shadow: 0 3px 0 0 #070B14`.
- **Still open:**
  - Before/after screenshots of the speed button (overworld and battle) and the intro screen could not be captured here because this run is prohibited from starting dev/preview servers and no Playwright/Chromium binary is installed in this environment.
  - Note: `OverworldHUDTemplate.ts` still has no speed button rendered in the DOM (see existing item below).

## Menu copy cleanup (Crystal wording, sci-fi eyebrows removed), 2026-12-28
- Replaced sci-fi eyebrow lines and headers across `src/ui/` and `src/ui/start-menu/` with Crystal's own words (copy-only; layout, IDs, dark panel styling, and behaviour unchanged):
  - Party (`PartyManagementUI.ts`): removed `TACTICAL PARTY OS // BATTLE ROSTER`; header `🟢 DEPLOYABLE SQUAD` → `POKéMON` (keeps `N / 6` count); summary (`partyStylesAndSummary.ts`) `📊 COMBAT STATS (CURRENT / BASE)` → `STATS (CURRENT / BASE)`.
  - Bag (`BagAndMartUI.ts`, `BagTMTabRenderer.ts`): removed `TACTICAL INVENTORY // STASH`; header `🎒 POKéMON BAG` → `BAG`; TM compatibility header `PARTY COMPATIBILITY // SELECT POKÉMON TO TEACH:` → `SELECT POKéMON TO TEACH:`.
  - Pokédex (`PokedexModalRenderer.ts`, `pokedexData.ts`): removed `DEXSPHERE OS // KANTO-JOHTO ARCHIVE`; header `📕 PROF. OAK DIGITAL POKéDEX` → `POKéDEX`; `SPECIMEN ROSTER` → `POKéMON LIST`; removed `HOLOGRAPHIC SPECIMEN BAY` entry header; `BIOMETRIC TELEMETRY` → `STATS`; empty query `NO SPECIMENS MATCH QUERY` → `0 POKéMON found`; `SCAN: 100%` / `🔴 CAUGHT // 100%` / `👁️ OBSERVED` / `🔒 ENCRYPTED` → `CAUGHT` / `SEEN` / `UNSEEN`; `🔒 HABITAT ENCRYPTED` → `AREA UNKNOWN`; updated fallback lore strings.
  - Pokégear / Town Map (`TownMapUI.ts`, `TownMapStylesAndInspectorRenderer.ts`), Box (`BoxManagementUI.ts`, `BoxStylesAndReleaseModal.ts`), Mission Log (`MissionLogUI.ts`), Settings (`SettingsModalRenderer.ts`), Trainer Card & Save (`TrainerCardAndSaveRenderer.ts`), Day-Care (`DayCareModalUI.ts`), Bug Contest (`BugContestSpecimenSwapModal.ts`, `BugContestHUDWidget.ts`), Radio Tower Quiz (`RadioTowerQuizUI.ts`), Dept. Store Elevator (`DeptStoreElevatorUI.ts`), Move Replacement (`MoveReplacementModalUI.ts`), Evolution (`EvolutionDomAndStyles.ts`), Battle move tooltip (`BattleMoveMenuAndForgetModal.ts`).
- **Follow-up PC & Pokégear copy cleanup, 2026-12-28** (copy-only; IDs, structure, Roamer Radar, and Fast Travel behaviour unchanged; task 307 strings untouched):
  - `src/ui/BoxManagementUI.ts`: `SYSTEM LINKED` → `POKéMON STORAGE SYSTEM` (verified against `scripts/pokecrystal_raw/data__text__common_2.asm:1160-1165`); `👥 ACTIVE PARTY` → `PARTY POKéMON`.
  - `src/ui/box/BoxStylesAndReleaseModal.ts`: `[ EMPTY PARTY SLOT ]` → `EMPTY`.
  - `src/ui/TownMapUI.ts`: `ALL NODES` → `ALL`; `SCAN CYCLE ACTIVE` → `POKéGEAR ACTIVE`.
  - `src/ui/town-map/TownMapStylesAndInspectorRenderer.ts`: `GYM LEADER // ...` → `GYM LEADER: ...`; `⚡ ROAMING BEAST DETECTED IN ZONE` → `⚡ ROAMING POKéMON NEARBY`; `WILD HABITAT RADAR` → `WILD POKéMON`; `📡 LEGENDARY BEAST RADAR` / `LIVE TRACKING` → `ROAMING POKéMON` / `TRACKING`; `💤 DORMANT` → `NOT ROAMING`.
  - `src/ui/hud/OverworldCutsceneAndPokegearModals.ts`: `📡 <strong>ROAMER RADAR:</strong> Inactive.<br/>No anomalous electromagnetic signatures detected across Johto.` → `<strong>ROAMER RADAR:</strong> Inactive.<br/>No roaming POKéMON in Johto.`
- **Still open:**
  - Before/after screenshots of Party, Bag, Pokédex, PC, and Pokégear could not be captured here because this run is prohibited from starting dev/preview servers.
  - `#dex-roster-count` intentionally kept as numeric `String(list.length)` because `tests/ui/formFieldMobileErgonomics.test.ts:202`, `tests/ui/focusVisibleStyles.test.ts:331`, and `tests/ui/formFieldAccessibleNames.test.ts:189` assert `.toBe('1')` / `.toBe('251')`. Empty search shows `0 POKéMON found`.

## Start Menu back navigation parity (`start_menu.asm`), 2026-12-28
- Verified against `.pokecrystal-ref/engine/menus/start_menu.asm` and `scripts/pokecrystal_raw/engine__pokegear__pokegear.asm`: `StartMenu_Pokedex`, `StartMenu_Pokemon` (cancel/B), `StartMenu_Pack` (no item used), `StartMenu_Pokegear` (both Map and Radio pages handle `PAD_B`), `StartMenu_Status`, `StartMenu_Save` (cancel), and `StartMenu_Option` all return to `.Reopen`/`.ReturnRedraw` restoring `wMenuCursorPosition` from `wBattleMenuCursorPosition`.
- **Fixed:**
  - Added shared `isMenuBackKey(e)` helper (`src/ui/menuBackKeys.ts`) recognizing `Escape`, `X`, and `Backspace` (B in the original).
  - Added `StartMenuUI.reopenMenu()` preserving `cursorIndex` and updated all sub-modal key checks in `StartMenuUI.handleKeyDown` (`Escape`, `X`, `Backspace`; while preserving `Backspace`/`X` typing inside Pokédex search `<input>`).
  - Added optional `{ onClose }` return route and dynamic button labels (`← BACK TO MENU` when opened from Start Menu, `✕ CLOSE` when opened elsewhere) to `PartyManagementUI`, `BagAndMartUI`, `MissionLogUI`, `TownMapUI`, and `#pokegear-modal` (`OverworldHUD` / `OverworldCutsceneAndPokegearModals`).
  - Updated `OverworldTouchAndKeyController` so `#pokegear-modal` closes on `Escape`, `X`, and `Backspace` (not only `Escape`), and updated `overworldHudBoot.ts` `onMenuToggle` to call `.close()` instead of `.hide()` on `MissionLogUI`, `PartyManagementUI`, and `BagAndMartUI`, and to close `#pokegear-modal` via `overworldHUD.closePokegear()` when the HUD `#start-menu-btn` is clicked.
  - Added `type="button" aria-label="Cancel saving and return to menu"` on `#confirm-save-no-btn` (`src/ui/start-menu/TrainerCardAndSaveRenderer.ts`) so automated crawls and screen readers identify the Save screen's `NO` button as cancel/back, and updated the Town Map footer hint (`src/ui/town-map/TownMapStylesAndInspectorRenderer.ts`) to list `Escape`, `X`, and `Backspace`.
  - Extended `tests/StartMenuBackNavigation.test.ts` (40 → 61 tests, ~170 ms) to wire a live `setRadioContext`, cover all 5 Pokégear card/panel variants (Map Card only, Radio Card only, Map + Radio Map panel, Map + Radio switched to Radio via button click and via `KeyT`) with listener-leak checks, assert HUD `#start-menu-btn` closes `#pokegear-modal` back to Start Menu, and assert Save screen `NO` button attributes and that cancelling never calls `saveCurrentGame`.
- **Still open:** Live browser screenshot/crawl verification with a save that has both the Map Card and Radio Card (implementer is prohibited from starting servers).

## Cutscene actor visibility & walk-away parity (scoped maps), 2026-12-27
- Audited all 47 `scripts/pokecrystal_raw/maps__*.asm` files for New Bark Town, Cherrygrove, Elm's Lab, Violet City, Sprout Tower, Ilex Forest, Kurt's House, Routes 29–36, Goldenrod City/Underground, Radio Tower, and Team Rocket Base.
- **Fixed:**
  - `elms_lab` Police Officer (`EarlyJohtoQuestInteractions.ts`, `maps__ElmsLab.asm` `CopScript`): stays visible during closing dialogue, then walks `DOWN × 5` (`OfficerLeavesMovement`) via `ScriptedWalk.walkPath` before setting `EVENT_RIVAL_NAMED` and removing the entity.
  - `kurts_house` Kurt (`VioletAndAzaleaServiceInteractions.ts`, `maps__KurtsHouse.asm` `Kurt1`): stays visible during dialogue, then walks `DOWN × 5` (`KurtsHouseKurtExitHouseMovement`) or `RIGHT, DOWN × 5` (`KurtsHouseKurtGoAroundPlayerThenExitHouseMovement`) onto the doorway warp tile before setting `EVENT_KURT_LEFT_FOR_WELL`.
  - `cherrygrove_city` Rival (`StoryCutscenes.ts`, `maps__CherrygroveCity.asm`): spawns at `Math.min(39, player.x + 6)` (approaches `LEFT × 5` matching `CherrygroveCity_RivalWalksToYou`) and exits with the 8-step `LEFT×4, UP×2, LEFT×2` path (`CherrygroveCity_RivalExitsStageLeft`).
  - `route_36` Suicune (`SuicuneAndBeastsCutscenes.ts`): clears static `route_36_suicune` when spawning `route36_suicune_cutscene` to eliminate duplicate sprites during the jump animation.
  - Added `tests/world/cutsceneActorSequences.test.ts` (14 tests, reading `scripts/pokecrystal_raw/` directly with real map JSON collision grids and real `OverworldHUD` DOM clicks).
  - Updated `tests/world/playthroughHarness.ts` `makeNpcCtx()` to include `schedule` matching `cutsceneCtx`.
- **Existing tests contradicting original `.asm` (left unmodified, need written exception):**
  - `tests/world/route36SuicuneAndPokemonIvs.test.ts:206-208` asserts Route 36 Suicune hops NORTH (`y=5`, `y=3`), contradicting `maps__Route36.asm` `Route36SuicuneMovement` (`fast_jump_step DOWN×3, RIGHT×3` from `(21,6)` to `(24,9)`). Kept old hop coordinates in `SuicuneAndBeastsCutscenes.ts` until that test exception is granted.
  - `tests/world/route29CatchingTutorial.test.ts:257-258` asserts `r29_dude` teleports synchronously to `(52, y)` immediately on trigger (and back to `(50, 12)` on decline), contradicting `maps__Route29.asm` `DudeMovementData1a/2a` (`UP×4/3, RIGHT×2`) and `DudeMovementData1b/2b` (`LEFT×2, DOWN×4/3`). Left `Route29TutorialInteractions.ts` unchanged until that test exception is granted.
- **Unscripted cutscenes in scoped maps (still dialogue/flag-only, not yet animated with `ScriptedWalk`):**
  - `violet_city` Earl (`VioletCityEarlScript`), `sprout_tower_3f` Rival (`SproutTower3FRivalScene`), `route_34` Day-Care Man (`DayCareManScript_Outside`), `route_36` Floria (`Route36FloriaScript`), `ilex_forest` Celebi shrine Kurt (`IlexForestShrineScript`), `radio_tower_5f` Director walk-in/walk-out (`RadioTower5FRocketBossScript`), `team_rocket_base_b2f/b3f` Lance/Ariana/Petrel/Rival sequences, `goldenrod_city` Move Tutor, `goldenrod_gym` Whitney cry lass (`BridgetWalksUpMovement`/`Away`), `goldenrod_pokecenter_1f` GS Ball receptionist, `goldenrod_underground_switch_room_entrances` Rival.
- **Still open:** Live browser screenshot verification of the 3 fixed cutscenes (implementer is prohibited from starting servers).

## Strength push animation, SFX & dust parity, 2026-12-27
- Verified against vendored `scripts/pokecrystal_raw/` (`engine__overworld__player_movement.asm`, `engine__overworld__map_objects.asm`, `engine__overworld__map_object_action.asm`, `data__sprites__facings.asm`, `audio__sfx.asm` — last three copied from `.pokecrystal-ref/`).
- **Fixed:**
  - Added `'STRENGTH'` overworld SFX cue in `src/audio/battle/OverworldAndEnvironmentalAudio.ts` synthesized from `Sfx_Strength_Ch8` noise channel segments.
  - Added authentic timing & dust offset constants in `src/world/strengthBoulders.ts`: `STRENGTH_BOULDER_STEP_FRAMES = 16` (`2 * BASE_TRAVERSAL_TIME = 0.48s` slow slide vs normal 8-frame walk), `STRENGTH_DUST_FRAMES = 34` (`2 * (16 + 1)`), `STRENGTH_DUST_ANIM_INTERVAL_FRAMES = 2`, `STRENGTH_DUST_OFFSETS` (`DOWN:(0,-4), UP:(0,8), LEFT:(6,2), RIGHT:(-6,2)` GB px).
  - Updated `resolveBoulderPushStep` / `tryStartBoulderPush` to play `'STRENGTH'` (not `'RUSTLE'`) and invoke `onDustSpawn` only when movable; silent with no dust when blocked.
  - Updated `src/world/GridPhysics.ts` (`StepBlockedCallback` now returns `boolean | 'WAIT'`) and removed the early-entry moving-boulder bypass so the player waits silently while the boulder slides and walks into the vacated tile only after the boulder stops.
  - Added animated 2-frame boulder dust puff effect (`spawnBoulderDust`) in `src/render/OverworldParticleAndVfxPool.ts` and exposed it via `src/render/OverworldRenderer.ts`.
  - Added `tests/world/strengthPushAnimation.test.ts` (21 tests, all passing).
- **Still open:**
  - (Resolved) `tests/world/strengthMechanicAuthentic.test.ts` assumed boulder and player move together in 0.24 s. The original (`MovementFunction_Strength` slow step vector, `.CheckStrengthBoulder` `.no_bump`) slides 16 frames while the player holds still, so 3 timing spots were updated to match.
  - **Live browser screenshot sequence:** Not captured in this run (implementer is prohibited from starting servers).

## Live browser playthrough with workarounds (Stage 22 Hive Badge reached; Stage 23 lock FIXED), 2026-12-27
- Added playthrough-only workarounds strictly in `scripts/` (zero shipped game code changes):
  - `scripts/playthrough-workarounds.cjs`: save-write party/level boost via the real Start Menu `SAVE` → `#confirm-save-yes-btn` flow followed by `localStorage` (`crystal-overdrive-save`) mutation + reload + real `CONTINUE` keypresses; per-badge `CHECKPOINT_LEVELS` (`post_starter` Lv.20, `zephyr_badge` Lv.25, `hive_badge` Lv.32, `plain_badge` Lv.38, up to `red` Lv.100); `isWildBattle(dbg)` detection so wild encounters use the real RUN command (`r`). Base stats for Cyndaquil/Quilava/Typhlosion verified against `scripts/pokecrystal_raw/data__pokemon__base_stats__{cyndaquil,quilava,typhlosion}.asm`.
  - Fixed `scripts/playthrough-diagnostics.cjs`: `findPath()` now enforces `map.sideWalls` (`isStepWalled` matching `GridPhysics.isStepWalled`, fixing the `union_cave_1f` `(16,3)→(16,4)` cliff block) and never walks onto occupied NPC tiles in `blockedSet` (fixing the `slowpoke_well_b1f` `(6,3)→(6,2)` Slowpoke block).
  - Fixed `scripts/playthrough-falkner-to-whitney.cjs`: handles the canonical post-Proton auto-warp into `kurts_house` and marks `ilex_forest` `(8,25)` walkable in the cached map copy after cutting the Ilex tree.
  - Added `tests/world/playthroughWorkarounds.test.ts` (8 tests, all passing).
- **Live Chrome playthrough results (5 runs, `vite preview` + headless Chrome, 0 page errors):**
  - **Furthest stage passed:** **Stage 22 (`Hive Badge: enter Azalea Gym and defeat Bugsy`, 33.1 s)** — screenshots `01-title.png` through `22-hive-badge.png` (including `17-zephyr-badge.png`, `21-slowpoke-well-cleared.png`, `22-hive-badge.png`).
  - **Stage 23+ Azalea Rival 2 cutscene lock — FIXED (`src/world/ScriptedWalk.ts:297-318`, `tests/world/cherrygroveRivalRealtime.test.ts`):** Previously on `azalea_town` at `(4,11)` (`fail-23.png`), defeating Rival 2 (Silver) permanently cutscene-locked the player (`isCutsceneLocked=true`) because `ScriptedWalk.walkPath`'s real-time branch did not invoke `onComplete(false)` when `exitSteps: ['LEFT', 'LEFT', 'LEFT']` hit a solid tile at `x=1`. `ScriptedWalk.walkPath` now always invokes `onComplete?.(false)` on early returns and blocked steps, so `cleanupAzaleaRival()` and `ctx.setCutsceneLocked(false)` always run. *(Non-blocking cosmetic note: `exitSteps` still stops short at `x=2` if triggered from `x=2` or `x=3`.)*
  - **Visual note (`fail-23.png`):** Bright pink/red patterned strip appears at the `ilex_forest_azalea_gate` doorway area `(2,10)`–`(2,11)` in `azalea_town`; verify against original gate tiles.
- **Still open:**
  - Fix the `azalea_town` Rival 2 post-battle cutscene lock in `src/world/StoryCutscenes.ts` (deliberately untouched here per script-only mandate).
  - Stages 23–25 (`ilex_forest` → `route_34` → `goldenrod_city` → `whitney`) are already scripted; stages beyond Goldenrod (Ecruteak → Elite Four → Red) are not yet scripted until the Stage 23 lock is fixed.

## Whirlpool parity (Route 41, Dragon's Den B1F, Route 27), 2026-12-27
- Verified against `scripts/pokecrystal_raw/data__tilesets__johto_collision.asm` (`tilecoll WHIRLPOOL, BUOY, WATER, BUOY ; 07`) and all raw `maps__*.blk`:
  - Exactly 3 maps contain `WHIRLPOOL` metatiles (and `cave_collision.asm` has none; `BattleTowerOutside` uses none of its unused `0x34`/`0x35` metatiles):
    - `route_41`: `(22,12)`, `(42,24)`, `(6,30)`, `(28,48)` (blocks `(11,6)`, `(21,12)`, `(3,15)`, `(14,24)`)
    - `dragons_den_b1f`: `(10,20)` (block `(5,10)`)
    - `route_27`: `(66,14)` (block `(33,7)`)
- **Fixed:** Added shared pure helper `src/world/whirlpools.ts` (`isWhirlpoolTileName`, `getWhirlpoolFlag`, `isWhirlpoolCleared`, `LEGACY_ROUTE_41_WHIRLPOOL_FLAG_BY_COORD`), removed all hardcoded Route 41 cave-door coordinates from `OverworldWarpAndMapTransitionController.ts`, `OverworldTileLayerRenderer.ts`, and `FieldCutRockAndWaterDispatcher.ts`, updated `WhirlIslandsInteractions.ts` to use `getWhirlpoolFlag`, set `collisionGrid=1` for all 6 `jt_32_33_42_43` tiles in `route_41.json`, `dragons_den_b1f.json`, `route_27.json`, and rebuilt `world_maps.json`. Added `tests/world/whirlpoolsMatchOriginal.test.ts` (5 tests, all passing).
- **Legacy saves:** Old flags `whirlpool_cleared_{12_17,36_19,12_37,36_45}` map transparently to `route_41` `(22,12)`, `(42,24)`, `(6,30)`, `(28,48)`.
- **Still open:**
  - Live browser swimming check & screenshot on Route 41 (implementer is prohibited from starting servers).
  - Two tests that encoded the wrong behaviour were corrected after the full run failed (Dragon's Den and Route 27 whirlpools are now solid until HM06 is used, as in the original): `whirlIslandsCaverns.test.ts` (real whirlpool `(42,24)` instead of cave door `(36,19)`), `mortyToClairRoutes.test.ts` (generic whirlpool rule in `canStep`; stale `ROUTE_41_WHIRLPOOLS` removed). The two playthrough walkers (`playthroughSteps.ts`, `playthroughBlackthornToHallOfFame.test.ts`) now calm whirlpools with the real A press, and the seeded Togepi knows Whirlpool (the original requires it).
  - Two tests still carry stale hardcoded Route 41 whirlpool coords (pass because they use local arrays): `tests/bugfixes/githubIssues65And66.test.ts:44-48`, `tests/world/crystalSpiritAudit.test.ts:114-135`.

## Authentic Strength boulder mechanic, 2026-12-26
- Replaced the per-map one-tile-per-A handlers (`VictoryRoadInteractions.ts`, `Route44AndIcePathInteractions.ts`, `BlackthornGymAndDragonDenInteractions.ts`) with one shared pure module (`src/world/strengthBoulders.ts`) verified against `scripts/pokecrystal_raw/`:
  - A-button facing a boulder follows `AskStrengthScript` / `TryStrengthOW` (`_BouldersMayMoveText`, `_AskStrengthText` YES/NO -> `_UseStrengthText` + `_MoveBoulderText`, `_BouldersMoveText`).
  - Party menu `STRENGTH` button (`src/ui/partyFlashButton.ts`, `src/ui/PartyManagementUI.ts`, `src/main.ts`) activates `BIKEFLAGS_STRENGTH_ACTIVE` after Plain Badge check (`StrengthFunction`).
  - Walking into a boulder while `BIKEFLAGS_STRENGTH_ACTIVE` is set smoothly pushes it tile-after-tile with zero dialogue per push (`GridPhysics.updateEntity` `onTryStepBlocked` + `OverworldTickerCoordinator` + `stepMovingBoulders`).
  - `BIKEFLAGS_STRENGTH_ACTIVE` resets on every map transition/warp (`OverworldWarpAndMapTransitionController`, matching `HandleNewMap -> ResetBikeFlags`).
  - Ice Path B1F (4 boulders) and Blackthorn Gym 2F (3 boulders) now use the exact `StoneTable` hole coordinates and original drop texts (`The boulder fell through.` / `The boulder fell through!`).
- **Still open:**
  - Live browser visual verification of smooth boulder sliding and boulder dust sprite animation (`EMOTE_BOULDER_DUST` / `OBJECT_ACTION_BOULDER_DUST` is not yet drawn in PixiJS).
  - Whirl Island B1F boulder `(23,26)` remains absent in map data (layout blocks reachability; see entry below).
  - Saving mid-puzzle preserves `BIKEFLAGS_STRENGTH_ACTIVE` and fallen `EVENT_BOULDER_IN_*` flags; unfallen boulders reset to origin on map leave/re-enter (matching Crystal's `wMapObjects`).

## Burned Tower 1F invisible holes / callback parity, 2026-12-26
- Audited `public/assets/data/maps/burned_tower_1f.json` against `scripts/pokecrystal_raw/maps__BurnedTower1F.asm`, `maps__BurnedTower1F.blk`, `data__tilesets__tower_metatiles.bin`, and `data__tilesets__tower_collision.asm`.
- **Root cause:** `burned_tower_1f.json` was baked with post-story `.blk` tiles (`(10,9)` = hole `in_tower_5e_5e_01_01`, `(7,15)` = ladder `in_tower_44_45_54_55`), `BurnedTower1FHoleAndLadderCallback` was not implemented in `applyMapStoryMutations`, `EVENT_HOLE_IN_BURNED_TOWER` was never set by the rival cutscene, and the `(7,15)` warp fired even while `EVENT_RELEASED_THE_BEASTS` was unset (plain floor).
- **Fixed:** Added `src/world/burnedTower.ts` (`applyBurnedTower1FLayout`, `isBurnedTower1FWarpActive`), wired into `OverworldWarpAndMapTransitionController.applyMapStoryMutations` and `OverworldTickerCoordinator`, updated `StoryCutscenes.triggerBurnedTowerRivalBattle` to set `EVENT_HOLE_IN_BURNED_TOWER` and draw the hole tile on collapse, and reset fresh-save tiles `(10,9)` and `(7,15)` in `burned_tower_1f.json` to `in_tower_02_02_02_02`.
- **Verified offline:** `tests/world/burnedTower1FHoleAndLadder.test.ts` (4 tests) walks every walkable 1F tile via held-direction steps in all 3 phases (before rival: 0 drops, both floor; after rival: only `(10,9)` drops and draws hole; after beasts: only `(10,9)` hole and `(7,15)` ladder warp to B1F).
- **Still open:** Live browser visual check of the Burned Tower 1F hole and ladder tiles (Chrome is not runnable in the builder sandbox). Also, `BurnedTowerB1FLadderCallback` (hiding the B1F `(7,15)` ladder tile until beasts are released) is not yet wired into `applyMapStoryMutations`.

## Poké Ball catch formulas vs `engine__items__item_effects.asm`, 2026-12-26
- Audited all 11 original Crystal balls (`poke-ball`, `great-ball`, `ultra-ball`, `level-ball`, `lure-ball`, `fast-ball`, `friend-ball`, `moon-ball`, `love-ball`, `heavy-ball`, `park-ball`) against `scripts/pokecrystal_raw/engine__items__item_effects.asm`, `data__wild__flee_mons.asm`, `data__pokemon__evos_attacks.asm`, `constants__pokemon_data_constants.asm`, and all 251 `data__pokemon__dex_entries__*.asm` (`tests/battle/ballCatchFormulasParity.test.ts`, 7 tests, all driven via real Battle Bag UI clicks).
- **Fixed:**
  - **Level Ball:** switched to original integer-floor shift boundaries (`target < floor(floor(player/2)/2)` → 8x, `target < floor(player/2)` → 4x, `target < player` → 2x) matching `LevelBallMultiplier` (`engine__items__item_effects.asm:1032`).
  - **Friend Ball:** `BattleBagAndItemTurn.ts` now actually applies `catchResult.baseFriendship` (`FRIEND_BALL_HAPPINESS = 200`) to `enemyPokemon.friendship` on capture for both party and PC box captures (`engine__items__item_effects.asm:562-571, 627-631`).
  - **Park Ball:** added `'park-ball'` (1.5x, matching `ParkBallMultiplier` at `:746`) to `PokeballId`, `CatchCalculator`, `EffectivenessHelper.getPokeballPalette`, and `BattleBagAndPartySubModal` using the existing `public/assets/sprites/items/park-ball.png`.
- **Kept as decided:** **Love Ball** keeps boosting the **opposite** gender (`8.0x`).
- **Still open — existing tests contradict the original (require written test exception before changing live logic):**
  - **Heavy Ball:** `engine__items__item_effects.asm:779-877` uses `data__pokemon__dex_entries__*.asm` weights (tenths of a lb) with thresholds `<102.4 kg: -20`, `<204.8 kg: 0`, `<307.2 kg: +20`, `<409.6 kg: +30`, `>=409.6 kg: +40`. Only **5 of 251** species differ from our current `Dex.species.get(id).weightkg` + `<100/<200/<300` tiers: `venusaur` (-20 vs 0), `golem` (+20 vs +30), `snorlax` (+40 vs +30), `meganium` (-20 vs 0), `tyranitar` (0 vs +20). Left unchanged because `tests/battle/ballCatchContext.test.ts:258` pins `targetWeightKg === sp.weightkg` and `:263` pins `['snorlax', 30]`.
  - **Fast Ball:** `FastBallMultiplier` (`:1001`) checks `FleeMons` (`data__wild__flee_mons.asm`, 23 species; original ROM bug only checked the first 3). Our code uses Gen 4+ Base Speed ≥ 100 (or `isRoamer`). Left unchanged because `tests/CatchCalculator.test.ts:16` and `tests/KurtCrafting.test.ts:228-235` pin Base Speed ≥ 100 (`electrode` = 4x, `geodude` with `isRoamer` = 4x).
  - **Moon Ball:** `MoonBallMultiplier` (`:897`) checks `EVOLVE_ITEM, MOON_STONE` (4 species: `clefairy`, `jigglypuff`, `nidorina`, `nidorino`; original ROM bug checked `MOON_STONE_RED`). Our `MOON_STONE_EVOLVERS` also includes `nidoranf` and `nidoranm` (which evolve by level 16). Left unchanged because `tests/battle/moonStoneAndTrainerSpeciesIds.test.ts:186-222` explicitly asserts those 6 IDs.
- **Still open:** Live browser visual check of throwing balls (including Park Ball and Friend Ball friendship display in Summary).

## Poké Mart extras deduplication, 2026-12-26
- Verified via `tests/ui/martNoDuplicates.test.ts` (15 tests): **0 duplicate item ids** across all 33 shop counters × 9 badge counts (0..8), 3 vending machines, fallback `openMart()`, and all story-flag variants (original stock + shared catalog together). `PokeMartRenderer.ts` already filters every shared catalog section with `!listed.has(id)` while rendering original stock first at `data__items__attributes.asm` prices.
- Fixed empty section headers in `PokeMartRenderer.ts` when `listed` already contains every item in a catalog section (specifically `5F TM CORNER` on `MART_GOLDENROD_5F_4`, plus the Repels and Poké Balls headers).
- **Still open:** Live browser visual check of the Poké Mart BUY menu (not runnable in the builder sandbox).

## Browser playthrough (Route 30 → Whitney), 2026-12-26
- **Route 31 wild battle freeze investigation & pending-promise diagnostics (2026-12-26):**
  - *Live stop:* `hard timeout reached during fightBattleToEnd [state=BATTLE map=route_31 pos=(6,10) dir=LEFT modal=false locked=false party=1 battle={active:true,turn:1,error:none,lastMessages:["Cyndaquil used Tackle!"]}]` with `openUi` listing `top-menu-capsule, start-menu-btn, pokegear-modal-title, dialogue-speaker, dialogue-text, dialogue-prompt, dialogue-choice-yes, ...`.
  - *Findings:*
    - `openUi` in `scripts/browser-playthrough.cjs` previously only checked `getComputedStyle(el).display !== 'none'` on the element itself rather than its ancestors, so hidden descendants of `#overworld-hud-root` / `#dialogue-box` / `#pokegear-modal` appeared in the dump even though `overworldHUD.hide()` had hidden the root (`isVisible() === false`, so `OverworldTouchAndKeyController` cannot steal `Enter` during a battle). Extracted `collectVisibleOpenUiIds()` into `scripts/playthrough-diagnostics.cjs` to walk ancestors and report only actually rendered elements.
    - Added `tests/battle/route31WildBattleSimulation.test.ts`: runs 30 seeded wild battles per species/level from `public/assets/data/maps/route_31.json` (verified against `scripts/pokecrystal_raw/data__wild__johto_grass.asm`) plus Rattata Lv. 3–4 through the real `BattleHUD`, `OverworldHUD` (20% with a pending Yes/No choice dialogue before battle), and `BattleSessionController` using real keyboard events (`KeyF`, `Digit1`, `Enter`, `Escape`). **Result:** 0 hangs across all seeded runs; every battle ended and returned to `OVERWORLD` with `BattleSessionDebug.get().active === false`.
    - Because the engine, HUD key handling, and `OverworldHUD` hiding do not hang, the remaining suspect in a live browser is an unsettled promise inside `BattleRenderer` (PixiJS/GSAP animation) or `BattleHUD.showMessage`. Added `awaiting: string | null` and `BattleSessionDebug.awaitStep(label, promise)` in `src/battle/state/BattleSessionDebug.ts`, wrapped all battle awaits in `BattleSessionController.ts`, `ExperienceAward.ts`, `PostBattleEvolutionHelper.ts`, and `BattleSessionLifecycle.ts`, and updated `formatDiagnostics()` in `scripts/playthrough-diagnostics.cjs` to print `awaiting:<label>` inside `battle={...}`.
  - *Still open:* Live Chrome re-run is **not** runnable in the builder sandbox (Chrome is blocked); the orchestrator should re-run to confirm whether it clears or capture the exact `awaiting:<label>` and real rendered `openUi` IDs if it reproduces.
- **Training did 0 battles (fixed, needs a live re-run):** `trainInGrass` aimed at the first grass pair in reading order (the far north-west strip of Route 30) with `walkTo` capped at 40 steps, so the walk threw "exceeded 40 steps", the bare `catch` did `break`, and the grind ended with 0 battles. Now it picks the pair nearest to the arrival tile (`findGrassPair(map, from)`), allows 200 steps and logs `TRAIN stopped: <reason>`. The battle engine is not at fault: `tests/battle/earlyRouteTrainerSimulation.test.ts` shows a Lv.6 Cyndaquil on first-move-with-PP wins each Route 29/30/31 and Sprout Tower 1F/2F trainer ≥95% of seeded runs; the blackout came from chaining Joey→Mikey→Don with no healing (only ~10% at Lv.6, 100% at Lv.8). *Still open:* live Chrome re-run; the script does not heal between trainers on the walk (only inside the grind loop).
- **Youngster Joey moved to Route 30 (fixed 2026-12-26):** Moved `youngster_joey` from `route_29` `(28,6)` `DOWN` to `route_30` `(2,28)` `RIGHT` `visionRange: 3` (`SPRITE_YOUNGSTER` / `'youngster'`, Lv.4 Rattata) to match `scripts/pokecrystal_raw/maps__Route30.asm:425`.
- **Dataset-wide trainer location, class, party, and flag parity audit (2026-12-26):** Added `tests/world/allTrainersLocationAndPartyParity.test.ts` verifying all 333 `OBJECTTYPE_TRAINER` events across all `maps__*.asm` files joined with `constants__trainer_constants.asm`, `data__trainers__party_pointers.asm`, and `data__trainers__parties.asm`.
  - **Fixed:** `youngster_joey` (`route_29@28,6` → `route_30@2,28`), Ecruteak Gym trainers (`sage_jeffrey` → `(2,7)` RIGHT vr=1, `sage_ping` → `(3,13)` RIGHT vr=3, `medium_martha` → `(7,5)` LEFT vr=1, `medium_grace` → `(7,9)` LEFT vr=1), Vermilion Gym trainers (`vermilion_gym_gentleman_gregory` → `(8,8)` LEFT vr=4, `vermilion_gym_guitarist_vincent` → `(4,7)` DOWN vr=3, `vermilion_gym_juggler_horton` → `(0,10)` RIGHT vr=4), Slowpoke Well B1F swapped grunt parties (`rocket_grunt_2` = `GRUNTM_2` [7 Rattata, 9 Zubat, 9 Zubat], `rocket_grunt_3` = `GRUNTF_1` [9 Zubat, 11 Ekans]), Celadon Gym `celadon_gym_twins_jo_zoe_2` (`JOANDZOE2` lead order `[vileplume, victreebel]`), Route 43 `route_43_lass_4` (`TIFFANY3` Lv.31 → Lv.20), Route 45 `route_45_hiker_parry` (`PARRY3` → single Onix Lv.29) and `route_45_blackbelt_kenji` (`KENJI3` → single Machoke Lv.28).
  - **Existing tests contradicting the original (left unmodified, need written exception):**
    - `tests/bugfixes/npcMovementAndCutscenes.test.ts:82-84` asserts `youngster_joey` is on `route_29` (contradicts `maps__Route30.asm:425`).
    - `tests/world/johtoSecondPassEvents.test.ts:57` asserts `medium_grace` is at `(3,13)` in `ecruteak_gym` (contradicts `maps__EcruteakGym.asm:434,436`, where `(3,13)` is `TrainerSagePing` and `TrainerMediumGrace` is at `(7,9)`).
    - `tests/world/trainerPartiesCanon.test.ts:117` pins `twins_ann_anne` at `(7,12)` to `TWINS (2)` / `ANNANDANNE1` instead of `TWINS (3)` / `ANNANDANNE2` (left `[clefairy, jigglypuff]` so that test stays green).
  - **Extras to confirm (kept, not removed):** Duplicate generated NPCs on Route 45 (`route_45_pokefan_m_0`, `route_45_pokefan_m_2`, `route_45_cooltrainer_m_5` in `src/world/generated-npcs/eastJohtoGeneratedNpcs.ts`, 1 tile off from the canonical NPCs in `src/world/npcs/mahoganyToIndigoNpcs.ts`).
  - **Still open:** Radio Tower takeover trainers/scientists (13), Team Rocket Base B3F password grunts (2, implemented via custom actions), `route_32@11,82` Bird Keeper Peter (occupied by SlowpokeTail salesman), `ruins_of_alph_outside@4,20` Psychic Nathan (occupied by lore NPC), `burned_tower_1f@8,9` Silver cutscene, Fast Ship voyage-exclusive shared tiles (3), and live Chrome check (blocked in builder sandbox).
- **Training, best-move selection, healing, and blackout retry (2026-12-26):**
  - *Why the live run stopped in Cherrygrove / Sprout Tower:* The script fought Cherrygrove Rival 1 with a lone Lv. 5 Cyndaquil (picking the first move with PP > 0, never healing or training) and treated the blackout respawn to `new_bark_town` as a fatal warp error (`unexpectedly warped to "new_bark_town" while walking on "cherrygrove_city"`).
  - *Fix:*
    - Exposed read-only `party` summary (`speciesId`, `level`, `hp`, `maxHp`, `isEgg`, `totalPp`, `totalMaxPp`) on `window.__crystalDebug()` in `src/main.ts` (39,054 bytes, under the 42,000-byte limit).
    - Added `scripts/playthrough-trainer.cjs` (582 lines) with: `getTrainerMaxLevel(trainerId)` reading opposing team top levels directly from `src/world/npcs/*.ts` / `src/world/StoryCutscenes.ts`; `scoreMoveButton`/`selectBestMoveIndex` picking the highest expected damaging move (`PWR * effectiveness * ACC`, avoiding 0 PP / `aria-disabled` / immune moves); `healAtPokecenter` (including Mom heal in `players_house_1f` when respawning in `new_bark_town`); `trainInGrass` (grinding to `topLevel + 3` with a 120 s cap, healing when lead HP ≤ 40% or total PP ≤ 2); and `executeStageWithBlackoutRetry`/`runStageWithRetry` (first blackout heals, walks back, and retries the stage once; second blackout stops with `blacked out twice in "<stage>"`).
    - Wired training + blackout retry into Stages 13 (`rival_cherrygrove` on `route_30` → Lv. 8), 16 (`elder_li` on `route_31` → Lv. 13), 17 (`falkner` on `route_31` → Lv. 12), 21 (`executive_proton` on `route_33` → Lv. 17), 22 (`bugsy` on `route_33` → Lv. 19), 23 (`rival_azalea` on `route_33` → Lv. 19), and 25 (`whitney` on `route_34` → Lv. 23). Kept per-stage hard timeouts (180 s default; 240 s for boss/train stages).
    - Verified offline in `tests/world/playthroughTrainer.test.ts` (25 tests). All 3 scripts stay under 800 lines (`browser-playthrough.cjs`: 785, `playthrough-trainer.cjs`: 582, `playthrough-falkner-to-whitney.cjs`: 297).
  - *Stage list (Stages 1–25):*
    1. Boot (`01-title.png`) · 2. Title (`02-intro-start.png`) · 3. Intro (`03-intro-complete.png`) · 4. Bedroom (`04-bedroom.png`) · 5. Stairs → Player's House 1F (`05-players-house.png`) · 6. New Bark Town (`06-new-bark-town.png`) · 7. Elm's Lab (`07-elms-lab.png`) · 8. Choose Cyndaquil (`08-starter-chosen.png`) · 9. Route 29 (`09-route-29.png`) · 10. Cherrygrove City (`10-cherrygrove-city.png`) · 11. Route 30 (`11-route-30.png`) · 12. Mr. Pokémon's House / Mystery Egg (`12-mr-pokemon-egg.png`) · 13. Elm's Lab Egg delivered + Rival 1 [train Route 30, retry ×1] (`13-egg-delivered.png`) · 14. Route 31 (`14-route-31.png`) · 15. Violet City (`15-violet-city.png`) · 16. Sprout Tower / Elder Li [train Route 31, retry ×1] (`16-sprout-tower-3f.png`) · 17. Violet Gym / Falkner [train Route 31, retry ×1] (`17-zephyr-badge.png`) · 18. Togepi Egg & Route 32 attendant (`18-route-32-gate-cleared.png`) · 19. Route 32 → Union Cave 1F (`19-union-cave-1f.png`) · 20. Union Cave 1F → Route 33 → Azalea Town (`20-azalea-town.png`) · 21. Kurt & Slowpoke Well / Proton [train Route 33, retry ×1] (`21-slowpoke-well-cleared.png`) · 22. Azalea Gym / Bugsy [train Route 33, retry ×1] (`22-hive-badge.png`) · 23. Ilex Forest / Rival 2, Farfetch'd, HM01 Cut [train Route 33, retry ×1] (`23-ilex-forest-cut.png`) · 24. Route 34 → Goldenrod City (`24-goldenrod-city.png`) · 25. Goldenrod Gym / Whitney [train Route 34, retry ×1] (`25-plain-badge.png`).
  - *Still open:* Live Chrome run of `npm run build && node scripts/browser-playthrough.cjs` outside the sandbox to verify Stages 13–25 end-to-end with the new training, best-move, healing, and blackout-retry logic.
- **Stage 16 (Sprout Tower) live hang & hard timeouts (2026-12-26):**
  - *Why the script could hang for 25 min with no STOP message:* `scripts/browser-playthrough.cjs` had no hard timeout in `stage()`, `walkTo()`, `clearModalsAndBattles()`, or `fightBattleToEnd()`. Each `walkTo()` iteration called `clearModalsAndBattles(40)` which could call `fightBattleToEnd(500)` repeatedly with no deadline, so an encounter-heavy dungeon like Sprout Tower (7 trainers + wild encounters on every floor tile + two full 1F↔2F↔3F round-trips) or any stalled battle/modal loop ran indefinitely without printing where it stopped.
  - *Fix:* Added `scripts/playthrough-diagnostics.cjs` and wired a 3-minute hard timeout (`STAGE_HARD_TIMEOUT_MS = 180_000`, `WALK_HARD_TIMEOUT_MS = 180_000`) into `stage()`, `walkTo()`, `clearModalsAndBattles()`, `fightBattleToEnd()`, `waitFor()`, `waitIdle()`, `stepDir()`, `press()`, and `faceAndInteract()`. On timeout or failure, the script now prints `state`, `map`, `pos`, `dir`, `modal`, `locked`, `moving`, `party`, `lastKeys` (last 20), `nearestNpcs` (5 nearest by Manhattan distance), and `flags`, saves `fail-<n>.png`, and exits cleanly.
  - *Sprout Tower audit against `scripts/pokecrystal_raw/maps__SproutTower1F/2F/3F.asm`:*
    - **No game trap found.** All warps across 1F, 2F, and 3F match the original `.asm` files, sit on walkable tiles, and trigger from any direction (`tests/world/interiorStairsTriggerFromAnyDirection.test.ts`). Offline BFS confirmed zero dead-end trainer-sight traps for both our current sight ranges and the original sight ranges (including worst-case simultaneous positions on 3F).
    - **Swaying pillar:** Neither `maps__SproutTower1F/2F/3F.asm` nor our `src/` has a swaying-pillar collision/script mechanic; it is dialogue lore only.
    - **Sight ranges fixed (2026-12-26):** `sage_chow` (3→4), `sage_nico` (3→4), and `sage_edmond` (3→5) now match `maps__SproutTower1F/2F.asm` (`tests/world/allTrainersSightAndFacingParity.test.ts`).
  - *Still open:* Re-run `npm run build && node scripts/browser-playthrough.cjs` outside the sandbox to verify the 3-minute diagnostic timeout and see the exact Sprout Tower stop point (if it still stalls inside Stage 16).
  - *Follow-up (2026-12-26):* Fixed `BattleController.runTrainerSightSequence` so `dialogueOpened` is only set after `openDialogue` actually opens a dialogue (and empty pages fall back to `['Let us battle!']`), preventing permanent cutscene locks when `openDialogue` throws or fails to open. Fixed `OverworldWarpAndMapTransitionController.respawnAtLastPokecenter` to `await mapManager.ensureMapLoaded(...)` before `setCurrentMap(...)` for both `lastVisitedPokecenter.mapId` and the `'new_bark_town'` fallback (fixes `Map with id "new_bark_town" not found.` after map eviction). Verified offline across every trainer sight-line tile on every map in `tests/world/trainerSightUnlockAndRespawn.test.ts`. **Still open:** Live browser re-run of Stage 16 has not been done here; if `locked=true, modal=false, dialogue=false` still reproduces live, check whether another `OverworldHUD.openDialogue(...)` call (e.g., a Pokégear call after a warp) overwrote `this.dialogueOnComplete` before the trainer dialogue closed.
- `scripts/browser-playthrough.cjs` updated to detect `gameState === 'BATTLE'` at any time (no 40-tick early bailout), fight battles to completion with real keys (`f` -> first move slot with PP > 0), handle forced switches (`#battle-party-menu`), learn-move prompts (`#move-learn-modal` -> `Escape`), and evolution prompts (`#evolution-scene-modal` -> `Enter`), and continue walking afterward through Route 31, Violet City, Sprout Tower (Elder Li), and Violet Gym (Falkner).
- Added Stages 18–25 in `scripts/playthrough-falkner-to-whitney.cjs` (loaded by `scripts/browser-playthrough.cjs` to keep both files under 800 lines): Violet Poké Center (Togepi Egg) + Route 32 attendant → Route 32 → Union Cave 1F → Route 33 → Azalea Town → Kurt's House + Slowpoke Well B1F (Proton) → Azalea Gym (Bugsy / Hive Badge) → Rival 2 + Ilex Forest (Farfetch'd, HM01 Cut, cut tree `(8,25)`) → Route 34 → Goldenrod City → Goldenrod Gym (Whitney 3-step / Plain Badge).
- **Route 30 Mikey bottleneck (real dead-end fix):** In `scripts/pokecrystal_raw/maps__Route30.asm:426`, `TrainerYoungsterMikey` at `(5,23)` has sight range `1`, not `3`. Our `youngster_mikey` had `visionRange: 3`, so spotting the player at `(5,26)` walked him down into `(5,25)`—the only north-going tile between the downward ledges `(2..4,25)` and walls `(6..11,25)`—leaving the player trapped until leaving and re-entering Route 30 (because `BattleController.runTrainerSightSequence` does not move defeated trainers back). Fixed `youngster_mikey`'s `visionRange` from `3` to `1` in `src/world/npcs/newBarkToSproutTowerNpcs.ts`.
- **Slowpoke Well B1F Mikey-style trap fixes:** Verified with offline BFS against `scripts/pokecrystal_raw/maps__SlowpokeWellB1F.asm`. In `src/world/npcs/azaleaToIlexNpcs.ts`:
  - `rocket_grunt_1` (`GruntM29`, `(15,7)` facing `DOWN`): `visionRange` `4` → `3` (at `4`, spotting the player at the single-tile doorway `(15,11)` walked him onto `(15,10)` and trapped the player; at `3`, he stops at `(15,9)` leaving `(14,9)→(14,8)→(15,8)` open).
  - `rocket_grunt_2` (`GruntM2`, `(5,6)` facing `RIGHT`): `visionRange` `3` → `2` (at `3`, spotting the player at `(8,6)` walked him onto `(7,6)` and sealed the turn north to `(7,5)`; at `2`, he stops at `(6,6)` leaving `(7,6)→(7,5)` open).
  - `executive_proton` (`GruntM1`, `(5,2)` facing `DOWN`): `visionRange` `3` → `1` (matches `maps__SlowpokeWellB1F.asm`).
- **Dataset-wide trainer sight range, facing & trap audit (2026-12-26):** Fixed all remaining sight-range and facing mismatches across Johto and Kanto (`azalea_gym`, `cerulean_gym`, `dance_theater`, `ecruteak_gym`, `fast_ship_cabins_se_sse_captains_cabin`, `goldenrod_gym`, `goldenrod_underground`, `ilex_forest`, `lake_of_rage`, `olivine_lighthouse_3f`, `radio_tower_4f`, `route_2`, `route_8`, `route_9`, `route_25`, `route_26`, `route_27`, `route_31`, `route_32`, `route_33`, `route_35`, `route_37`, `route_38`, `route_39`, `route_44`, `route_45`, `saffron_gym`, `sprout_tower_1f`, `sprout_tower_2f`, `team_rocket_base_b3f`, `union_cave_1f`, `union_cave_b2f`, `vermilion_gym`). Verified via `tests/world/allTrainersSightAndFacingParity.test.ts` (all 362 `maps__*.asm` files + 364-map Mikey-style trap check with ledge hops).
- [ ] **Remaining open trainer-parity decisions (2026-12-26):**
  - **14 missing at original `(x,y)`:** `burned_tower_1f (8,9)` (Silver cutscene at `(10,10)`) and 13 Radio Tower takeover trainers (`radio_tower_1f..5f`). (`youngster_joey` moved to `route_30 (2,28)` on 2026-12-26.)
  - **3 shared/replaced NPC tiles:** `fast_ship_cabins_se_sse_captains_cabin (5,5)` (eastbound Rodney vs westbound Georgia share the tile), `route_32 (11,82)` (SlowpokeTail salesman vs Bird Keeper Peter), `ruins_of_alph_outside (4,20)` (lore NPC vs Psychic Nathan).
  - **`route_13` `route_13_fat_man_2` (`Pokefanm Joshua`, `(32,8)` LEFT sight `3`):** Matches original Crystal; spotting the player at `(30,8)` walks him to `(31,8)`, temporarily blocking the eastbound corridor exit until map reload (player can still exit west).
  - **`slowpoke_well_b1f` `rocket_grunt_3` (`GruntF1`, `(10,4)` RIGHT `vr=4`):** Matches original; approaching from `(12,4)` can place her at `(11,4)`.
  - **`dance_theater` Kimono Girls:** Sight range fixed `2 → 0`; spinning movement (`SPINCOUNTERCLOCKWISE`/`SPINRANDOM`/`SPINCLOCKWISE`) is still not animated.
## Whitney → Morty offline route audit, 2026-12-26
- `tests/world/whitneyToMortyRoutes.test.ts`: BFS over the real map data (Route 34, 35, National Park, Route 36, 37, Ecruteak City/Gym) found **no trap** from any tile where a trainer spots the player; every route is connected forward. Verified against `maps__Route34/35/36/37.asm`, `maps__NationalPark.asm`, `maps__EcruteakCity.asm`, `maps__EcruteakGym.asm`.

## Kanto endgame → Red (Routes 12–15, Fuchsia, Routes 19–21, Seafoam, Cinnabar, Pewter, Routes 3–4, Mt. Moon, Viridian, Routes 22–23, Indigo Plateau, Victory Road from Kanto side, Routes 26–28, Tohjo Falls, Mt. Silver / Red) offline route audit, 2026-12-26
- `tests/world/kantoEndgameToRedRoutes.test.ts` (100 tests): offline trainer parity (position, sight range, facing), Mikey-style trap check, Fuchsia closed Safari Zone check, 21 forward BFS route legs (including Surf water crossings on Routes 19–21 and 27), and multi-room BFS for Mt. Moon (internal warps → Route 4 exit & Mt. Moon Square), Tohjo Falls, Silver Cave (Room 1 → Room 3 / Red), and Victory Road (Kanto side).
  - **Trainers:** 37/37 maps match `scripts/pokecrystal_raw/maps__<Map>.asm` position, sight range, and facing.
  - **Traps:** 36/37 maps have zero traps from any spotting tile. The only exception is already documented above: `route_13` `route_13_fat_man_2` (`Pokefanm Joshua`, `(32,8)` LEFT sight `3`, matching `maps__Route13.asm:208`), which temporarily blocks the `SOUTH` exit if spotted at `(30,8)` until map reload (`WEST` remains open).
  - **Closed Safari Zone:** Verified against `maps__FuchsiaCity.asm:135` (`warp_event 18, 3, SAFARI_ZONE_FUCHSIA_GATE_BETA, 3 ; inaccessible`); our `fuchsia_city.json` omits the inaccessible warp and keeps the closed notice sign at `(17,5)`.
  - **Victory Road Gate:** Post-E4 guards (`victory_road_gate_kanto_guard` and `victory_road_gate_mt_silver_guard`) disappear once `champion_defeated` and `mt_silver_cleared` are set (`npcStoryVisibility.ts:469-474`, matching `maps__VictoryRoadGate.asm:118-119`), opening the full corridor to Victory Road (north), Route 26 (south), and Route 28 (west).
- [ ] **Open:** Live Chrome playthrough is **not** runnable in the builder sandbox (Chrome is blocked); the orchestrator should run the live browser check.

## Victory Road → Kanto (League, Elite Four, New Bark to Kanto) offline route audit, 2026-12-26
- `tests/world/victoryRoadToKantoRoutes.test.ts` (76 tests): trainer parity (position, sight, facing) and trap check on 30 maps (Route 22, Victory Road Gate/Cave, Indigo Plateau Center, Will/Koga/Bruno/Karen/Lance rooms, Hall of Fame, Vermilion + Gym, Route 6, Saffron + Gym, Route 5, Cerulean + Gym, Bill's House, Routes 24/25/9/10, Rock Tunnel 1F/B1F, Lavender, Route 8, Celadon + Gym) found **no trap and no trainer difference**. Forward routes are connected (Vermilion Gym door behind the Cut tree object, Saffron gates, Rock Tunnel through its stairs).
- Method notes: Route 6 trainers have sight 0 in the original (the test reads a missing `visionRange` as 0); Misty's Gym trainers only exist after `EVENT_MET_MISTY_AT_CERULEAN_CAPE` (same as the original's event flag), so the test sets it.
- Not covered by this audit (builder sandbox has no Chrome; orchestrator to check live): Victory Road boulder puzzles (covered elsewhere by `victoryRoadCavern.test.ts` and `playthroughBlackthornToHallOfFame.test.ts`), the S.S. Aqua ship maps and Vermilion Port, and the Elite Four room door locks.
- Still open (already listed above): Saffron gate warps at `(0,18..19)`, `(39,18..19)` and `(16..17,0)` differ from the original `(0,24..25)`, `(39,22..23)`, `(18,3)`; the audit uses the gate warp `(18,3)` for the north exit.
- Decision left open: Vermilion Gym's Cut tree is an NPC object (`vermilion_city_cut_tree`) at `(10,20)`; I did not check how the original builds that tree (it is not an object event in `maps__VermilionCity.asm`, so probably a map block). Not changed; the audit treats the tree as cut.

## Morty → Clair offline route audit, 2026-12-26
- `tests/world/mortyToClairRoutes.test.ts` (109 tests): offline BFS + trainer parity audit across all 36 maps from Ecruteak Gym through Blackthorn Gym and Dragon's Den / Dragon Shrine, verified against `scripts/pokecrystal_raw/maps__<Map>.asm`:
  - **Trainers:** 36/36 maps match original position, sight range, and facing. (`team_rocket_base_b3f` password grunts at `(21,7)` and `(5,14)` are present at original coords with matching sight/facing, implemented via custom actions `ROCKET_BASE_PASSWORD_GRUNT_F`/`M` instead of `trainerId`.)
  - **Mikey-style trap check:** 36/36 maps passed with **0 traps** from any spotting tile (including Surf water maps, Cut trees, Route 41 whirlpools, and Ecruteak Gym maze).
  - **Forward BFS connectivity with era HMs/items:** 37/37 route legs passed (Route 41 reaches Cianwood with Surf only while whirlpools remain solid; Dragon's Den B1F reaches Dragon Shrine with Surf + Whirlpool; Blackthorn Gym 1F `(1,7)` reachable from entrance and Clair reachable from 2F stairs `(7,5)`; Blackthorn Gym door requires `EVENT_CLEARED_RADIO_TOWER`).
- [ ] **Open:** Live browser playthrough for Morty → Clair is **not** runnable in the builder sandbox (Chrome is blocked); run outside the sandbox to verify visually.
- [ ] **Open:** Cianwood Gym multi-step Strength boulder pushing remains open (see "Cianwood & Blackthorn Gym Boulders" below; with boulders cleared, Chuck `(4,1)` is reachable).
- Fixed: `twins_ann_anne` (both objects, Route 37 `(6,12)`/`(7,12)`) sight 2 → 1 (original `maps__Route37.asm`).
- Original layout, not a bug: Route 34 Day Care front door `(13,15)` opens only on the fenced yard (unreachable from the road); the Tin Tower grounds in Ecruteak are reached only through the Wise Trio door `(20,2)`.
- **Fixed (2026-12-26):** `route_35` `bird_keeper_bryan` (3→0), `route_37` `psychic_greg` (3→1), `ecruteak_gym` `medium_martha`/`sage_jeffrey`/`sage_ping` (3→1), and Route 38/39 trainers (`schoolboy_chad`, `bird_keeper_toby`, `beauty_valerie`, `beauty_olivia`, `sailor_eugene`, `pokefan_derek`, `pokefan_ruth`, `psychic_norman`) now match `scripts/pokecrystal_raw/`. `burned_tower_1f` Silver remains at `(10,10)` (cutscene object, original `(8,9)`).
- [ ] Live browser stages for Whitney → Morty are **not** written (not runnable in the builder sandbox); only the offline proof exists.
- [ ] **Live browser playthrough not yet re-run outside sandbox:** running `node scripts/browser-playthrough.cjs` in the builder sandbox is blocked (Chrome cannot reach the local `vite preview` server). Re-run `npm run build && node scripts/browser-playthrough.cjs` outside the sandbox to verify Stages 14–25 (Route 31 → Violet City → Sprout Tower → Falkner → Route 32 → Union Cave → Azalea Town → Slowpoke Well → Bugsy → Ilex Forest → Route 34 → Goldenrod City → Whitney's Plain Badge).
- [ ] **Optional follow-up:** `BattleController.runTrainerSightSequence` still does not move defeated trainers back to their origin tile; other narrow corridors with long-sightline trainers could hit the same temporary trap until leaving and re-entering the map.

## Summary: what still blocks full fidelity

1. **Missing original map events (64 left in baseline, mostly conditional/story):** `tests/world/originalMapEventsBaseline.json` still lists 64 missing entries—most notably Goldenrod Game Corner's 30 machine tiles (served from code instead of the map file), Tin Tower 1F (7), Ilex Forest (4), Elm's Lab starter-ball objects (3), Burned Tower 1F (2), and Whirl Island B1F Strength boulder `(23,26)` (blocked by layout).
2. **Missing single-player original features & specials:** Shuckie return, room decorations (UI/display; Mom's doll purchases set `DECO_*_DOLL` flags), DST toggle, Magnet Train animated ride, rooftop sale, and bargain shop. *(Implemented 2026-12-26: `BankOfMom`, Bill's Grandfather, Poké Seer, overworld poison step damage/faint/`HAPPINESS_POISONFAINT`/whiteout, `DisplayUnownWords`, `Diploma`, `ProfOaksPCBoot`, `PlaySlowCry`; `DaisysGrooming` verified implemented. Buena's password tuning requirement verified implemented 2026-12-29.)*
3. **Radio Tower / Pokégear Radio gaps:** No channel music tracks in `public/assets/audio/`, and talking to Snorlax with the EXPN Card still wakes him without requiring the Poké Flute channel to be tuned first (kept for 4 existing tests). *(Radio Tower quiz invented frequencies verified removed 2026-12-29.)*
4. **World & puzzle blockers / layout differences:** Whirl Island B1F boulder `(23,26)` (non-blocking), S.S. Aqua gangway/arrival scripts, Dance Theater Kimono Girls sight range (2 instead of 0) and spinning, and hop tiles not being standable edge tiles.
5. **Prize counters & marts:** Goldenrod TM counter is not the original menu; prize Pokémon lack nickname prompt / Pokédex entry screen; Cianwood Pharmacy and Mt. Moon gramps conditions are not modelled; Buyable Mail/Poké Doll/SlowpokeTail/TinyMushroom have no special use.
6. **Swarms, trades & Magikarp measuring:** Phone rematches for Anthony/Arnie/Ralph are missing; in-game trades: see the trade items below; Magikarp DV-based length filtering is missing.
7. **Encounters & animations:** Bug Contest long-grass 40% rate (uses 20%), ice-tile no-encounter check, missing field/battle animations, weather/screen effects, Ho-Oh/Lugia idle frame alternation, and Burned Tower earthquake/fall animation.
8. **Sprites, wording & audio:** Stand-in sprites remain (Bayleef, Psyduck, Nidorino, Trainer House opponent, Miltank/Slowpoke/Lapras/Murkrow/Farfetch'd), literal `<PLAYER>` on Blackthorn Gym statues, `copycats_doduo` still says DODUO instead of DODRIO, and several original SFX/BGM tracks use stand-ins.
9. **Story cutscenes & NPC placement:** Burned Tower Silver/Morty/Eusine entry cutscene, Indigo Plateau / Victory Road rival timing, Route 25 Misty step trigger, Saffron Gym post-badge statue text, and `azalea_kurt` hidden at `(9,6)`.
10. **Verification & repo hygiene:** Many finished features still lack a live browser check; `tests/world/zz_tmp_pair.test.ts` is a leftover temporary test; `lavender_radio_tower_1f` and `battle_tower_lobby` are not yet in the automated map-events parity scan; `tests/` carries TypeScript errors.

**Already decided (do not change):** Love Ball boosts the opposite gender; HM moves stay forgettable; deliberate Unbound-style features are kept.

---

## Friendship & haircuts (2026-12-26)
- **Already implemented and verified against `scripts/pokecrystal_raw/`** (`tests/core/happinessTableParity.test.ts` + `tests/ui/friendshipLocationsAndTriggers.test.ts`):
  - Caught-location level-up bonus (`HAPPINESS_GAINLEVELATHOME`: +10/+6/+4 vs +5/+3/+2) via `caughtLocation` landmark stored on capture, battle level-up, and Rare Candy.
  - Gym Leader battle gain (`HAPPINESS_GYMBATTLE`: +3/+2/+1) for conscious non-egg party members when `options.isGymLeader && !options.doubleConfig?.stadiumRules`.
  - Learned-move gain (`HAPPINESS_LEARNMOVE`: +1/+1/+0) for TMs (HMs exempt) and move tutor.
  - Vitamins (+5/+3/+2), Daisy's grooming (+3/+3/+1), fainting (-1/-1/-1) / strong foe (-5/-5/-10), and bitter herbs (-5/-5/-10, -10/-10/-15, -15/-15/-20).
- [ ] **Goldenrod Underground Haircut Brothers still use flat values (+15 older / +10 younger) instead of the original weighted tiers** (`engine__events__haircut.asm`, `data__events__happiness_probabilities.asm`, `data__events__happiness_changes.asm` — vendored in `scripts/pokecrystal_raw/`): Older Brother should roll `76/256` (+1/+1/+1), `128/256` (+3/+3/+1), `52/256` (+5/+5/+2); Younger Brother should roll `154/256` (+1/+1/+1), `76/256` (+3/+3/+1), `26/256` (+10/+10/+4). Left unchanged because two existing tests assert the flat values (and old non-original dialogue / no `openChoiceDialogue` or `openMenuDialogue` mocks) and require a written test exception:
  - `tests/world/goldenrodExpansionAndGateFixes.test.ts:423` (`expect(lead.friendship).toBe(85)` from `70`, no choice/party-picker mock)
  - `tests/world/goldenrodPhaseAFixes.test.ts:317` (old closed text `"I'm off duty today. I only work on Tuesday, Thursday, and Saturday!"`), `:324` (`expect(mockContext.playerParty![0].friendship).toBe(115)` from `100`), `:329` (old done text `'That’s it for today! Come back tomorrow'`), `:344` (old closed text `"I'm taking a break today. I work on Sunday, Wednesday, and Friday!"`), `:351` (`expect(mockContext.playerParty![0].friendship).toBe(110)` from `100`), and `:357` (old done text `'I only do one haircut per day. Check back tomorrow!'`), with no choice/party-picker mock.
- [ ] **Post-battle evolution check still checks every conscious party member instead of only those that levelled up (`wEvolvableFlags`)** (`src/battle/state/PostBattleEvolutionHelper.ts:66`, original `scripts/pokecrystal_raw/engine__pokemon__evolve.asm:34-41`). Left unchanged because an existing test requires a written test exception:
  - `tests/ui/friendshipLocationsAndTriggers.test.ts:310` (`it('checks every conscious party member for friendship evolution after winning a battle even with no level-up', ...)`).
- *(Checked 2026-12-27, evolution/Kimono/award items.)* Post-battle evolution: `runPostBattleEvolutions` already passes `leveledUids` but still evolves every conscious member; the original (`engine__pokemon__evolve.asm:34-42`, `EvolveAfterBattle` skips any mon whose `wEvolvableFlags` bit is clear, set only on level-up) would evolve only those that levelled. The fix is one line (`if (member.isEgg || !leveledUids.has(member.uid)) continue;`) but `tests/ui/friendshipLocationsAndTriggers.test.ts:310` asserts the opposite, so it needs a written test exception (replace that test with one where the bench Golbat levels up). Kimono Girls: parties (Flareon/Espeon/Umbreon/Vaporeon/Jolteon Lv17), sight 0 and the five-defeated Surf gate match the original (`tests/world/kimonoGirlsParity.test.ts`); their lines and the Surf gentleman's FOGBADGE text are text extras, not in `maps__DanceTheater.asm`, left in. Rollout 0-PP lock and double-battle award timing: see the items below, both still need test exceptions or are Stadium-only.
- [ ] **Not yet implemented rows from `data__events__happiness_changes.asm`:** `HAPPINESS_USEDXITEM` (+1/+1/+0). *(Done 2026-12-26: `HAPPINESS_POISONFAINT` -5/-5/-10 in `src/core/friendship.ts` / `src/core/overworldPoison.ts`.)*

## Blockers (re-checked 2026-12-26, task 240)

> Of the 16 lines marked BLOCKER on 2026-12-25, **6 are fixed** (removed) and **10 are open but do not stop a player** (kept below). **Blockers left: 0.** Evidence: "Blocker re-check, task 240" in [`docs/open-items-triage.md`](docs/open-items-triage.md).

- [ ] *(Mission log flags audit, 2026-12-24)* Older saves cannot be backfilled for `dark_cave_cleared` (FLASH resets on leaving the cave) or `kurt_crafted_ball` (a collected order leaves no record): use FLASH in Dark Cave / collect another order. A first place in the contest is only recovered from the flag or the saved top-10 records.
- [x] *(Added 2026-12-28 in `src/world/npcs/seaRoutesNpcs.ts:315-323`)* *(Badge-stage dataset-wide warp reachability audit (366 maps), 2026-12-24)* `whirl_island_b1f` Strength boulder at `(23,26)` (`maps__WhirlIslandB1F.asm:68`) has been added using `STRENGTH_BOULDER`. Follow-up test exceptions remain for `badgeStageWarpReachability.test.ts`, `originalMapEventsBaseline.json`, and `whirlSageCorridor.test.ts` (see "Strength boulders, 2026-12-26").
- [ ] *(Johto map events pass 3, 2026-12-23)* `fast_ship_1f_sailor_0` is kept at `(24, 2)` (original `FastShip1F.asm:310` has `(25, 2)`) because our engine does not yet run `FastShip1FEnterShipScript` to move the sailor aside on boarding; placing him at `(25, 2)` would softlock the player at warp `(25, 1)` (asserted by `tests/world/ssAquaAndVermilion.test.ts`).
- [ ] *(Start menu & BUG button layout, 2026-12-19)* Modals mounted outside `#modal-container` inside `#overworld-hud-container` (`z-index: 10` stacking context, below `#github-report-issue-btn`'s `z-index: 50`) are not covered by the `#modal-container:has(...) ~ #github-report-issue-btn` CSS rule: `#rival-naming-modal` (`NamingModalUI.ts`, `z-index: 1000` trapped in `z-index: 10`), `#pokegear-modal` (`OverworldHUDTemplate.ts`), and `#starter-choice-modal` / `#pokecenter-heal-overlay` / `#field-rest-overlay` / `#pokemon-trade-overlay` (`OverworldCutsceneAndPokegearModals.ts`). (`#kyle-trade-confirm-modal` at `z-index: 95` on `document.body` and `#github-report-modal-card` at `z-index: 99` on `#ui-overlay` already paint above the button.)
- [ ] *(Bag item visibility, 2026-12-23)* A save made inside a cave before task 090 has no remembered entrance, so the rope is refused until a cave or dungeon is entered again.
- [ ] *(Corrupt & old save resilience audit, 2026-12-22)* Unwalkable-spawn fallback (known `mapId` where `(initialPlayerX, initialPlayerY)` is blocked) still falls back to `new_bark_town` `(13, 6)` without a dedicated toast message.
- [ ] *(Kanto-west map events (Pallet, Viridian, Pewter, Cerulean, Saffron, Celadon), 2026-12-23)* Oak's lab bookshelf 1,7 cannot be read: the assistant at 1,8 stands still here, and paces left and right in the original.
- [ ] *(Second Johto map events pass, 2026-12-23)* (2026-12-24, confirmed open: `npcStoryVisibility.ts:71`.) `azalea_kurt` (Azalea Town 9,6) is never shown (`npcStoryVisibility` returns false for it); left as it was.
- [ ] *(Johto map events pass 4, 2026-12-24)* (Not blocking: the walk-to-every-warp audit `tests/world/badgeStageWarpReachability.test.ts` treats Strength boulders as solid and still reaches every warp; Blackthorn and Cianwood Gym boulders are fixed.) **Blocked by our map layout or missing mechanics:** DJ Mary (14,6) and Goldenrod Poke Center woman (7,5) (sealed / wall tile); captain's cabin captain (3,25) (wall); Olivine Port sailor (7,23) (stands on our warp); Prof. Oak (6,5); Strength boulders (Burned Tower B1F, Union Cave B1F, Slowpoke Well B1F, Whirl Island B1F: pushing is not verified); Game Corner card tables; Pokemon-sprite people (Dratini, Rhydon, Jigglypuff, Meowth, Persian, Pidgey); book/ball objects drawn as signs (Elm's Lab balls, Pokedex books); Ilex Forest group (our Farfetch'd route is built on other tiles); Burned Tower 1F Morty and Silver (cutscene positions).
- [ ] *(Johto map events pass 5, 2026-12-24 (task 185))* Cannot be walked up to: the three x=22 Electrodes, Raikou and Entei (walled off in our layout; the original layout was not compared); the second Route 30 Pokémon (hemmed in).

---

## Radio broadcasts, 2026-12-24 (task 226)
The nine original stations, their places and times, Rocket Radio and every show's text are in (`src/world/radio/`, `tests/world/radioBroadcasts.test.ts`). The Pokégear panel had no way in before; it now opens from the town map's RADIO button (or T), or straight from the POKéGEAR menu entry without a Map Card. Live browser check not run.
- [ ] No station music: none of the channel tracks exist in `public/assets/audio/`, so the map music keeps playing.
- [ ] Talking to Snorlax with the EXPN Card still wakes him even without tuning to the Poké Flute channel first (tuning to 20.0 MHz near Snorlax now wakes him directly from the radio, and keeps `'flute'` active after closing the Pokégear). Tightening `handleSleepingSnorlaxAwakening` to require `isPokeFlutePlaying` contradicts 4 existing tests (`ceruleanPowerPlantAndMisty.test.ts:352`, `playthroughHallOfFameToRed.test.ts:243`, `sevenPillarsAuditFixes.test.ts:297`, `GiftAndStaticEncountersAudit.test.ts:367`) and needs a written test exception.
- [ ] `PlayersHouse2F` / `PlayersNeighborsHouse` initial radio message before getting a starter (`EVENT_LISTENED_TO_INITIAL_RADIO`) is not gated; house radios play the live `MAPRADIO_POKEMON_CHANNEL` show whenever interacted with.
- [x] *(Verified fixed 2026-12-29: `src/world/interactions/BuenaInteractions.ts:110-118` checks `hourNow(ctx) < NITE_HOUR` and `!heardBuenaPasswordOn(ctx.storyFlags, today)` matching `scripts/pokecrystal_raw/maps__RadioTower2F.asm:101-117`; verified by `tests/world/buenaVisitOrder.test.ts` and `tests/world/buenaPointExchange.test.ts`.)* Buena answers without the player having listened that day; the original says to tune in first (and is away before 18:00).
- [x] *(Verified fixed 2026-12-29: `src/ui/RadioTowerQuizUI.ts` and `src/world/radio/radioQuizData.ts` contain no invented frequencies and match `scripts/pokecrystal_raw/maps__RadioTower1F.asm`; verified by `tests/ui/radioTowerQuiz.test.ts:138-140`.)* The Radio Tower quiz screen still lists invented frequencies (e.g. `105.7 MHz [PASSWORD]`).
- [x] Decided 2026-12-26 (`tests/world/extrasDecisions20261226.test.ts`): the Goldenrod Director's "POKé FLUTE channel at frequency 20.0" line, its flag and toast are removed; the channel comes only from the Lavender Director's EXPN Card. The Pokégear Roamer Radar is kept under the radio.

## Replay: Hall of Fame to Red, 2026-12-24 (task 223)
`tests/world/playthroughHallOfFameToRed.test.ts` walks it with no teleports. Fixed: the S.S. Aqua B1F stairs `(30,14)` and Victory Road ladder `(1,35)` did nothing on the step (they asked for a press out of a wall); leaving the Seafoam Gym dropped the player behind the building at `(38,6)` with no way on; walking off the S.S. Aqua on a sailing day put the player back aboard. Battles are forced wins; live browser check not run.
- [x] (already gated in `npcStoryVisibility.ts:516`, tested in `ceruleanPowerPlantAndMisty.test.ts:199`; re-checked 2026-12-29) Cerulean Gym's Rocket grunt is there before the Power Plant manager is met; the original unlocks him from `maps/PowerPlant.asm` (`clearevent EVENT_CERULEAN_GYM_ROCKET`).
- [ ] Ice Path's exit to Route 44 lands at `(56,6)`, above its own door `(56,7)`. Not a dead end (checked: the walk to Mahogany works), but probably the wrong side of the door.
- [x] *(Fixed 2026-12-27)* S.S. Aqua arrivals (`VermilionPortLeaveShipScript` / `OlivinePortLeaveShipScript`): disembarking from `fast_ship_1f` now lands on the ship door (`(7,17)` Vermilion / `(7,23)` Olivine, skipping the automatic `isDoorTile` offset in `resolveWarpTransition`) and walks 1 step `UP` onto the pier (`(7,16)` / `(7,22)`) with cutscene lock and canonical arrival flags (`tests/world/aideAndPortLeaveShipWalks.test.ts`). Live browser visual check and gangway sailor reappearing remain open.
- [ ] `tests/world/playthroughClairToRed.test.ts` still teleports through Kanto and pushes `thunder`/`marsh`; the new replay covers that ground for real.

## Dance Theater and map copies, 2026-12-24 (task 218)
- [x] *(Fixed 2026-12-26)* The five Kimono Girls now have `visionRange: 0` matching `maps__DanceTheater.asm` (talk only).
- [ ] The girls face DOWN and stand still; the original makes them spin.
- [ ] Hop tiles cannot be stood on or walked along sideways (engine-wide: the player hops from the cell before). In the original the Dance Theater's stage edge `(0..11,3)` is floor until you step off it.
- [ ] The admirer has no lad/lassie line before the girls are beaten, and his texts differ from `maps/DanceTheater.asm`.
- [ ] `tests/world/zz_tmp_pair.test.ts` is a temporary-looking file committed by an earlier queue task.
- [ ] Live browser check of the Dance Theater stairs has not been performed.

## Strength boulders, trainers and warehouse items, 2026-12-24
- [ ] Cianwood Gym boulders `(5,1)`, `(3,7)`, `(4,7)`, `(5,7)`: they work (Chuck is reachable by pushing), but need a written test exception. `tests/world/cianwoodGymChuck.test.ts:55` pins 6 NPCs (would be 10), its line 72 sprite list has no `boulder`, and `tests/world/playthroughMortyToClair.test.ts:582` (story replay) fails because the replay does not push boulders.
- [x] (2026-12-29, already fixed: `whirl_island_b1f_boulder` is at (23,26) in `seaRoutesNpcs.ts`) Whirl Island B1F boulder `(23,26)`: on our layout it separates warp `(9,31)` from `(23,31)` and `(31,29)`, and Strength pushes do not restore the way from `(9,31)` (also with the added lore sage ignored). The layout must be fixed first.

## Mission log flags audit, 2026-12-24
- [ ] Older saves cannot be backfilled for `dark_cave_cleared` (FLASH resets on leaving the cave) or `kurt_crafted_ball` (a collected order leaves no record): use FLASH in Dark Cave / collect another order. A first place in the contest is only recovered from the flag or the saved top-10 records.
- [ ] Mission texts that do not match the game: `S14` says Surf to an island fisherman (the Mystic Water man stands on land); `S06` mentions Dunsparce but only needs FLASH; `S15` says encounter Lapras and also completes if it is defeated.
- [ ] Mission rewards are only labels: completing a mission grants nothing by itself.

## Noticed during triage, 2026-12-24
- [ ] Live browser visual verification of the new Party menu and Bag GIVE/TAKE buttons and swap confirmation prompts (touch layout at mobile viewport width and keyboard focus order) has not been performed yet.

## Rest-of-Kanto events, 2026-12-24
- [ ] `vermilion_port` gangway sailor `(7,17)`: the tile is a warp; needs the arrival script that moves him aside.
- [ ] Story scenes not built as standing people: rival at Indigo Plateau `(16,9)` (Mon/Wed) and Victory Road `(18,13)` (ours waits at `(13,7)`). (Mt. Moon rival and Clefairy dance built 2026-12-24 as temporary scene people.)
- [ ] Magikarp measuring: `CheckMagikarpLength`, `MagikarpHouseSign`, and wild `LoadEnemyMon.Magikarp` length filtering (`applyWildMagikarpLengthFilter`, wired into fishing and overworld wild encounters) are built and verified against `scripts/pokecrystal_raw/engine__events__magikarp.asm`, `data__events__magikarp_lengths.asm`, and `engine__battle__core.asm:6161-6217`. Still open: bag-full `EVENT_LAKE_OF_RAGE_ELIXIR_ON_STANDBY` retry (bags have no item cap), and fallback to `uid` hash when a Pokémon has no `ivs`.
- [ ] *(NPC trades, 2026-12-26)* All 7 trades of `npc_trades.asm` now exist (Chris at Pewter and Kim on Route 14 added) and have the original fixed DVs, OT name and OT ID, held item, received level and the party picker (`core/npcTrades.ts`, `npcTradeFlow.ts`, `tests/world/npcTrades.test.ts`). Still different because existing tests pin the old behaviour (each needs a written test exception):
  - **Mike (Goldenrod Dept. Store 5F):** asks for DROWZEE instead of ABRA, names the MACHOP `CHRIS` instead of `MUSCLE`, OT ID `25740` instead of `37460`, gives Lv15 with 4 fixed moves instead of the traded Pokémon's level; no party picker (`tests/bugfixes/githubIssues27Through34.test.ts` lines 289-320, `tests/world/goldenrodExpansionAndGateFixes.test.ts` 369-381, `tests/WestJohtoAndAutoHM.test.ts` 259-264).
  - **Kyle (Violet):** no party picker (finds the first BELLSPROUT in party or boxes, with its own confirm text and level `max(5, level)`) (`tests/ui/kyleTradeAndBugContestModalLock.test.ts`, `tests/WestJohtoAndAutoHM.test.ts` 252-257).
  - **Tim (Olivine):** holds `cheri-berry` (no battle effect in this game) instead of `przcureberry` (`tests/world/olivineComplete.test.ts:200`); intro/after wording is not the original HAPPY set (same file, lines 171 and 217).
  - **Emy (Blackthorn):** intro, cancel and after wording are not the original GIRL set (`tests/WestJohtoAndAutoHM.test.ts` 273-277 pins her flow without a party menu).
  - Mike, Kyle, Tim and Emy still use their own dialogue instead of `runNpcTrade`.
- [ ] `route_24` rocket does not spin and Misty's date on Route 25 is started by talking to her, not by the original step trigger.
- [ ] Stand-in sprites remaining (see above): Bayleef, Psyduck, Nidorino, Trainer House opponent.
- [ ] Ho-Oh and Lugia stand still: the original (`SPRITEMOVEDATA_POKEMON`) keeps alternating the two icon frames. The second frame is in the sheet (walk frames), but the renderer has no idle animation for NPCs.
- [ ] *(Kanto dataset pass, 2026-12-31, against `originalMapEventsParity`)* Removed invented lore people the original does not have: Power Plant officer/engineer/technician, Saffron station commuter, Vermilion fishing-house "Fishing Dude" and Diglett's Cave house "Diglett Lover" (the original gentleman and Fishing Guru stay). Still extra or moved, each pinned by an existing test or a working interaction (no test changed): Mr. Pokémon's house Oak at `(5,3)` (original `(6,5)`, event-hidden); Hall of Fame Lance at `(4,2)` (original `(4,12)`); Indigo Plateau Center league guard `(14,4)`; Celadon and Vermilion gym guides at `(3,16)`/`(2,16)` (Crystal has none at Celadon; Vermilion's is at `(7,15)`); Route 6 Jerry and Debby (not in Crystal); Saffron Gym statues as people `(7,16)`/`(10,16)`; Whirl Island sage `(21,27)`; Vermilion Port Suicune `(12,10)`; Celadon cut-tree person `(10,31)`. Map-file extras (Cerulean Gym `(3,8)`/`(4,8)`, Celadon Cafe `(8,1)`) and the Copycat doll at `(7,1)` stay in `tests/world/originalMapEventsBaseline.json`.
- [ ] Live browser check not performed.

## Kanto town events (Pallet, Viridian, Pewter, Cerulean, Saffron, Celadon areas), 2026-12-24
- [ ] `copycats_house_2f` dolls at `(2,1)`, `(6,1)`, `(7,1)` stand on solid tiles; the walkable-NPC tests forbid placing them.
- [ ] Game Corner original facing limits (`BGEVENT_LEFT`/`RIGHT`/`UP`) are not modelled.
- [ ] Card Flip presentation uses original `gfx/card_flip/` card portraits, board icons, and indicator lights (`public/assets/sprites/card_flip/`, extracted via `scripts/extract-card-flip-graphics.cjs`, 2026-12-24). Still open: coin-by-coin count, card flip sounds, and direct tap selection (the original only takes the swapping highlight). Not checked in a real browser.
- [ ] The Goldenrod slot machines are served from code (`scriptedSlotMachine`), not the map file: listing them in the JSON needs their entries removed from `tests/world/originalMapEventsBaseline.json`, and the machines at (6,10) and (18,6), which an original person blocks, fail the reachability check in `tests/world/earlyJohtoOriginalEvents.test.ts`.
- [ ] Slot machine presentation is simple: text symbols, no reel tiles, win flash, Golem/Chansey sprites or slot sound effects. Not checked in a real browser.
- [x] (2026-12-30: `copycats_doduo` and `copycats_doll` updated to exact `CopycatsHouse2FDollText` / speaker `🧸 DOLL` per `maps__CopycatsHouse2F.asm:354-359,376-378`; `copycats_monster_doll` keeps single-space text pinned by `kantoThirdPassEvents.test.ts`; stand-in sprites still open.) Pokémon NPCs use stand-in sprites (`miltank`, `slowpoke`, `lapras`, `murkrow`, `farfetchd`).

## Badge-stage dataset-wide warp reachability audit (366 maps), 2026-12-24
- [ ] `whirl_island_b1f` is missing the original Strength boulder at `(23,26)` (`maps__WhirlIslandB1F.asm:68`); it sits in the same corridor, so adding it needs a reachability check with Strength.
- [ ] (2026-12-24, confirmed: still there.) `tests/world/zz_tmp_pair.test.ts` looks like a temporary script committed by mistake (snapshot after task 176); it is counted in the suite total.
- [ ] Live browser check of the `fast_ship_b1f` corridor has not been performed yet (verified via Vitest only).

## Shared scripted-walk helper & cutscene walk-ups, 2026-12-23
- [ ] `SuicuneAndBeastsCutscenes.ts` beast-leap animations and Eusine rush still use their existing `schedule` delay timings because `tests/world/suicuneAndBeastsCutscenes.test.ts` asserts the exact delay arrays verbatim (`[60, 160, 280, ...]`, `[600, 400, 500]`, `[550, 400, 450]`).
- [ ] In `AzaleaTown.asm` and `CherrygroveCity.asm`, the rival uses `big_step` / longer off-screen approach distances; our paths start on adjacent in-bounds walkable tiles along the same corridor so Silver never spawns out of bounds or on a solid tile.
- [ ] Live browser visual verification of the smooth walk animations and `!` bubbles has not been performed yet (verified via Vitest + `MockDomEnv` + mocked `requestAnimationFrame`).

## Burned Tower matched to the original, 2026-12-23
- [x] (2026-12-29, already fixed by task 337: Silver at (8,9), trigger (11,9), `tests/world/burnedTowerRivalTrigger.test.ts`) Silver stands at `(10,10)` and ambushes within 2 tiles; `maps/BurnedTower1F.asm` has him at `(8,9)` with one trigger at `(11,9)` and a one-step walk-up for both. Existing tests pin the radius.
- [ ] (2026-12-29: Morty is already at `(14,14)`; only the Eusine part is still open, original `BurnedTower1FMeetEusineScript` walks him DOWN, LEFT x3, DOWN after an entry scene.) Morty is at `(13,11)` (original `(14,14)`), and Eusine has no entry cutscene (`BurnedTower1FMeetEusineScript`).
- [ ] The hole is drawn open before the battle (original `changeblock 10, 8` opens it afterwards); the fall has no earthquake shake or falling animation (wiring the shake would push `src/main.ts` past the 42,000-byte limit of `AgentModularArchitectureSlice4`).
- [ ] The live browser check of the fall has not been performed yet.

## Burned Tower 1F holes & all-map WALL-warp audit, 2026-12-23
- [ ] (2026-12-26: re-checked, still pinned by the tests named below, left as is.) (2026-12-24, confirmed open: Goldenrod `(20,1)`, Mahogany `(3,13)` and the Saffron edge warps are still there.) **Remaining walkable warps on original `WALL` tiles (left untouched; existing tests assert them or they are `changeblock` doors):**
  - Elite Four / Champion doors (intentional `changeblock` doors in original `.asm`): `wills_room (4..5,2)`, `kogas_room (4..5,2)`, `brunos_room (4..5,2)`, `karens_room (4..5,2)`, `lances_room (4..5,1)`.
  - `goldenrod_city (20,1)` -> `route_35_goldenrod_gate (5,7)` (original only has `(19,1)`; asserted by `tests/world/goldenrodExpansionAndGateFixes.test.ts:45-48`).
  - `mahogany_town (3,13)` -> `mahogany_poke_center (3,7)` (duplicate of `(15,13)`; asserted by `tests/bugfixes/githubIssues67And68.test.ts:61`).
  - `saffron_city (0,18..19)`, `(39,18..19)`, `(16..17,0)` (asserted by `tests/world/celadonAndGymErika.test.ts:104-138`; original gate warps are at `(0,24..25)`, `(39,22..23)`, and `(18,3)`).
- [ ] **Generator note for `burned_tower_b1f`**: `scripts/generate-authentic-tiles.cjs` does not seal exterior `in_cave_16_16_16_16` void tiles to `1` on B1F, so do not overwrite `burned_tower_b1f.json` wholesale without adding void sealing.
- [ ] Live browser visual verification of Burned Tower 1F walls and `(10,9)` hole drop has not been performed yet (verified via Vitest + `GridPhysics` / `MapManager` / `SaveStateReconciler`).

## Dataset-wide parity audit (wild tables, swarms, marts, evolutions), 2026-12-23
  - Wild water: 62/62 maps match `johto_water.asm` + `kanto_water.asm`.
  - Fishing: 13/13 `FishGroups` and 22/22 `TimeFishGroups` match `data__wild__fish.asm`.
  - Headbutt & Rock Smash: 8/8 sets, 74/74 rows, 34/34 tree maps, 4/4 rock maps match `treemons.asm` / `treemon_maps.asm`.
  - Bug Contest: 10/10 rows + fallback match `bug_contest_mons.asm`.
  - Evolutions: 251/251 Gen 1–2 species in `EvolutionManager` / `@pkmn/dex` match `evos_attacks.asm`.
  - Wild grass: 90/91 maps exact; `ruins_of_alph_inner_chamber` is a compact equivalent (1× Unown Lv. 5 w=100 vs 21× Unown Lv. 5).
- [ ] (2026-12-24, confirmed open: line 1829.) The `union_cave_b2f` fallback grass table in `scripts/generate-authentic-tiles.cjs` still lists a non-original `lapras` slot (and placeholder Quagsire/Golbat levels). The committed map JSON, which the generator keeps, does not.
- [ ] **Needs new mechanics**:
    - [ ] Not built: the three trainers' phone rematches (so the original's "wants to battle" branch, after the Goldenrod flypoint for Anthony and Ralph, never takes a call away from the swarm roll), Arnie's "found a rare POKéMON" and the other small-talk calls, calling them yourself (callee and "hurry up" texts), and the phone-service and doorway checks of `CheckPhoneCall`.
    - `remoraid_swarm` stays unused: no original script sets `FISHSWARM_REMORAID`. `swarm_water.asm` is empty.
    - [ ] No live browser check yet.
    - [ ] **Extras to confirm**: counters that used the shared catalog still sell it below their original list (Potion, Super Potion, Antidote, Parlyz Heal, Awakening, Revive, the three Repels and the badge-gated balls, whichever the list lacks; this covers both Cherrygrove lists, Violet, Azalea, Goldenrod 2F, Olivine, Ecruteak, Blackthorn, Viridian, Pewter, Cerulean, Lavender, Vermilion, Celadon 2F–5F, Fuchsia, Saffron and Indigo Plateau); Cherrygrove therefore sells Poké Balls before the egg delivery while the trainer in the shop says they are out; Goldenrod 5F still sells Headbutt and Rock Smash before the gifts; the Celadon Game Corner coin clerk still opens the shared catalog.
    - [ ] Not rebuilt: rooftop sale (`rooftop_sale.asm`), bargain shop and Buena prize differences; the herb merchant keeps their one-item dialogue (same list); vending machines unchanged.
    - [ ] Cianwood pharmacy order fixed 2026-12-28 (mart before Jasmine explains and after the potion). (Mt. Moon gramps now switch by time of day, 2026-12-26.)
    - [ ] Mail, Poké Doll, SlowpokeTail and TinyMushroom can be bought but have no special use. The 2F/3F/5F screen titles are unchanged. No live browser check yet.
  - **`dance_theater.json` and `world_maps.json` disagree** (older than this task): the map file has `(1,3)` / `(10,3)` as walkable `0`, the bundle the game loads keeps the original one-way hop `4` (`ledgesMatchOriginalCollision.test.ts` asserts it). Running `scripts/build-world-maps.cjs` copies the `0` into the bundle and fails that test; fix the map file, or restore that entry after a rebuild.
  - **Encounter chance, still not as the original**: Bug Contest long grass is 40% (ours uses the 20% normal-grass value everywhere in National Park; the grid does not mark long grass); ice tiles should give no encounters (not checked). `scripts/build-tin-tower*.cjs` rewrite their maps without `encounterRates`: rerun `sync-encounter-rates.cjs` after them (the dataset test catches it).
- [ ] Live browser check of `ruins_of_alph_outside` tall-grass encounters has not been performed yet (verified via Vitest + `MapManager.rollWildEncounter`).

## Johto map events pass 3, 2026-12-23
- [ ] `fast_ship_1f_sailor_0` is kept at `(24, 2)` (original `FastShip1F.asm:310` has `(25, 2)`) because our engine does not yet run `FastShip1FEnterShipScript` to move the sailor aside on boarding; placing him at `(25, 2)` would softlock the player at warp `(25, 1)` (asserted by `tests/world/ssAquaAndVermilion.test.ts`).
- [ ] **Hardware / Link / Mobile Adapter / Mystery Gift (cannot be added as in original):**
  - `goldenrod_poke_center (16,8)`: `SPRITE_LINK_RECEPTIONIST` (Link Cable / Mobile Adapter).
  - `goldenrod_dept_store_5f (9,1)`: `Carrie` (unlocks Game Boy Color IR Mystery Gift).
  - `ruins_of_alph_research_center (7,1)`: `RuinsOfAlphResearchCenterPrinter` (Game Boy Printer).
  - `trainer_house_b1f (6,11)`: `SPRITE_CHRIS` (Mystery Gift trainer opponent).
- [ ] **Left untouched because existing tests contradict the original coordinates/counts:**
  - `tests/MapData.test.ts:251`: pins `players_house_2f.bgEvents.length === 4` (original adds poster at `(6,0)` as a 5th).
  - (Note, not an open item.) Chuck, the Mahogany Gym, the Underground merchants and Raikou were moved in pass 4 (2026-12-24).
- [ ] **Remaining Johto items left open:**
  - `goldenrod_game_corner`: 30 machine `bg_event`s are not in the map file (the 18 slot machines and 12 card tables work from code).
  - [x] (Verified 2026-12-30) All 5 Pokémon NPCs are placed in `src/world/npcs/originalFifthPassJohtoNpcs.ts`: `blackthorn_dragon_speech_house (5,5)` Dratini (`dragon_speech_dratini`), `dance_theater (6,8)` Rhydon (`dance_theater_rhydon`), `radio_tower_2f (12,1)` Jigglypuff (`radio_2f_jigglypuff`), `radio_tower_4f (12,7)` Meowth (`radio_4f_meowth`), `violet_nickname_speech_house (5,2)` Pidgey (`nickname_house_pidgey`).
  - `fast_ship_cabins_se_sse_captains_cabin (4,25)` trash can has no adjacent walkable tile in the current cabin collision grid.
  - `mr_pokemons_house (6,5)` Prof. Oak and `whirl_island_lugia_chamber (9,5)` Lugia target non-walkable tiles (`col=1` and water `col=3`).
  - Story-flagged / conditional Johto NPCs (Radio Tower takeover, Slowpoke well/town flags, Tin Tower Wise Trio, Bug-Catching Contestants, Ruins of Alph tourists, Goldenrod civilians/sale toggle, Strength boulders) remain in the baseline.
  - Live browser visual verification has not been performed yet (verified via Vitest only).

## Map `object_events` and `bg_events` parity audit (362 maps), 2026-12-23
  - `ice_path_b1f`: moved hidden `max_potion` from `(17,27)` to canonical `(17,30)`.
  - `ice_path_b2f_blackthorn_side`: moved hidden `ice_heal` from `(3,7)` to canonical `(2,10)`.
  - `tin_tower_4f`: added hidden `max_potion` at `(11,6)`.
  - `tin_tower_5f`: added hidden `full_restore` at `(16,14)` and `carbos` at `(3,15)`.
  - `pallet_town`: added 4 canonical signs (`(7,9)`, `(3,5)`, `(13,13)`, `(11,5)`).
  - `cinnabar_island`: added 3 canonical signs (`(12,11)`, `(9,11)`, `(7,7)`).
  - `azalea_town`: added 2 canonical signs (`(16,9)` Poké Center, `(22,5)` Mart).
  - `route_1`: added canonical sign at `(7,27)`.
  - `route_2`: added 2 canonical signs (`(7,51)`, `(11,9)` Diglett's Cave).
  - `route_10_north`: added 2 canonical signs (`(5,11)` Power Plant, `(12,1)` Poké Center).
  - `missing_obj:npc`: 358 | `missing_bg:bg`: 296
  - `missing_obj:itemball`: 3 (`goldenrod_underground_warehouse`: `(18,15)` Max Ether, `(13,9)` TM Sleep Talk, `(2,1)` Ultra Ball; `tests/OverworldItems.test.ts` pins 173 item balls, and `(2,1)` is a warp in our warehouse layout).
  - `extra_obj:itemball`: 0.
  - `bg:hidden_item`: **0 missing, 0 extra**. `obj:fruit_tree`: **0 missing, 0 extra**.
- [ ] **2 game maps not in `scripts/pokecrystal_raw/` snapshot**: `battle_tower_lobby` and `lavender_radio_tower_1f` (correspond to `.pokecrystal-ref/maps/BattleTower1F.asm` and `LavRadioTower1F.asm`, which would require aliases in `originalMapCoverage.test.ts`).
- [ ] Live browser visual verification of the 14 added signs and 5 fixed hidden items has not been performed yet (verified via Vitest + `FieldObstacleDispatcher` / `OverworldItemManager`).

## Move Deleter and Move Tutor, 2026-12-24
- [ ] The Move Deleter keeps its earlier stand-in sprite and `SUPER NERD` name tag; the original sprite is `SPRITE_SUPER_NERD`.
- [ ] Not checked in a live browser (tutor walk into the Game Corner, menus with six party members on a small screen). Original sounds `SFX_MOVE_DELETED`, `SFX_WRONG` and `SFX_TRANSACTION` have stand-ins.

## Original feature audit (169 specials / 55 event families), 2026-12-23
- [ ] **Missing single-player gameplay specials/families** (excluding Link/Mobile Adapter/Game Boy Printer/hardware/unused):
  - `ToggleMaptileDecorations` / `ToggleDecorationsVisibility` (bedroom decoration menu/display; Mom's doll purchases already set `DECO_*_DOLL` flags; needs decoration sprite/tile assets and `players_house_2f` PC menu refactor).
  - *(Excluded — hardware clock flag: `InitialSetDSTFlag` / `InitialClearDSTFlag`.)*
  - *(Completed 2026-12-26 / 2026-12-31 / 2027-01-01: `BankOfMom`, `BillsGrandfather`, `PokeSeer`, `ActivateFishingSwarm`, `ReturnShuckie`, `pokepic.asm` [all 3 Elm's Lab starters verified in `tests/world/magikarpFilterAndPokepicParity.test.ts`].)*
  - *(Completed 2026-12-24, verified in `tests/world/cardFlip.test.ts` + `tests/ui/cardFlipScreen.test.ts`: `CardFlip`. Live browser check still open.)*
  - *(Completed 2026-12-26, verified in `tests/world/originalSpecialsParity.test.ts` + `tests/world/daisyForestMagikarp.test.ts`: `DaisysGrooming`, `DisplayUnownWords`, `Diploma`, `ProfOaksPCBoot`, `PlaySlowCry`. Live browser check still open.)*
- [ ] **Partial specials/families needing parity follow-ups**:
  - `BuenasPassword` / `buena.asm` (fixed password `CYNDAQUIL`; points, cap 30, daily try, and 9-prize exchange are done and verified against `data__items__buena_prizes.asm` / `maps__RadioTower2F.asm`), `BattleTowerRoomMenu` / `CheckForBattleTowerRules` / `LoadOpponentTrainerAndPokemonWithOTSprite` (simplified 7-trainer pool), `MapRadio` (no live radio broadcast tuner), `MagnetTrain` (no animated ride), `PhotoStudio` (flag/toast only), `SweetScent` (done 2026-12-26: party-menu button starts a wild battle from the map's table, `src/world/sweetScent.ts`; not done: Repel/Cleanse are ignored as in the original, but the Bug Contest branch and ice-tile check are untested live), `npc_trade.asm` (all 7 trades exist now; known differences listed under "NPC trades, 2026-12-26").

## Move effects audit follow-ups (251 moves / 135 `EFFECT_*`), 2026-12-23
  - `EFFECT_HEAL_BELL` (`healbell`): clears `attackerVolatile.nightmare`, cures user and entire `attackerParty` status, emits `A bell chimed!`.
  - `EFFECT_PSYCH_UP` (`psychup`): fails with `But it failed!` when all 7 defender stat stages are `0`; otherwise copies all 7 stages to attacker and emits `<USER> copied the stat changes of <TARGET>!`.
  - `EFFECT_ALWAYS_HIT` (`swift`, `feintattack`, `vitalthrow`): added `ALWAYS_HIT_MOVE_IDS` in `BattleMoveAndItemExecutor.ts` so all three bypass accuracy/evasion checks (still checked by semi-invulnerability).
  - Copied `engine/battle/move_effects/bide.asm` from `.pokecrystal-ref/` into `scripts/pokecrystal_raw/engine__battle__move_effects__bide.asm`.
  - Implemented `EFFECT_BIDE` (`bide`): 2–3 turn lock (`getLockedMoveId`), `bideDamageTaken` accumulation on direct HP damage (capped at `65535`), `<USER> is storing energy!` / `<USER> unleashed energy!` texts, exact `2×` unleash damage (`resettypematchup` hits Ghosts; no crit/STAB/variation; `checkhit` on release), and `But it failed!` when 0 damage was taken.
  - Fixed `Flail` / `Reversal` (`Reversal:` has no `critical` or `damagevariation`), `Beat Up` (`BeatUp:` has no `stab`), and `Counter` / `Mirror Coat` (`Counter:` / `MirrorCoat:` have no `checkhit`, so they now bypass accuracy/evasion checks). Verified across all 19 task 119/120 moves via `tests/battle/bideAndEffectScriptsParity.test.ts` (31 tests).
  - Copied `rage.asm`, `future_sight.asm`, and `pay_day.asm` from `.pokecrystal-ref/engine/battle/move_effects/` into `scripts/pokecrystal_raw/`.
  - `EFFECT_RAGE` (`rage`): sets `SUBSTATUS_RAGE` (`rageActive`), increments `rageCounter` (capped at `255`) with `<USER>'s RAGE is building!` on being hit (matching `effect_commands.asm:2425-2449`), scales Rage damage by `(rageCounter + 1)` capped at `65535`, and clears when selecting another move (`core.asm:658-664`).
  - `EFFECT_FUTURE_SIGHT` (`futuresight`): queues a side-scoped delayed typeless strike (`futureSightTurns = 4`, strikes when decrementing `2 -> 1`, no crit/STAB/variation, hits Dark-types at 1×), prints `<USER> foresaw an attack!` / `<TARGET> was hit by FUTURE SIGHT!`, and fails while pending.
  - `EFFECT_PAY_DAY` (`payday`): scatters `2 × user.level` coins (`Coins scattered everywhere!`), preserves `payDayMoney` across multi-Pokémon trainer swaps, doubles with Amulet Coin (`core.asm:8333`), and pays out `<PLAYER> picked up $<N>!` on player victory in `BattleSessionController.ts`.
  - Added exact `data__moves__moves.asm` secondary-effect metadata in `PokemonFactory.getMoveData` (`secondaryStatus`, `statChanges.chance`, `allStatsUpChance`, `triAttackChance`, `thawsUser`) for `fireblast`, `icepunch`, `icebeam`, `blizzard`, `powdersnow`, `thunderpunch`, `bodyslam`, `thunderbolt`, `lick`, `zapcannon`, `dragonbreath`, `thunder`, `smog`, `sludge`, `sludgebomb`, `octazooka`, `aurorabeam`, `acid`, `irontail`, `rocksmash`, `bubblebeam`, `constrict`, `bubble`, `icywind`, `psychic`, `crunch`, `shadowball`, `metalclaw`, `steelwing`, `ancientpower`, `sacredfire`, `flamewheel`, and `triattack`.
  - Updated `MovePostDamageEffects.ts` to roll `statChanges.chance ?? 1`, handle `allStatsUpChance` (5 stats +1), `triAttackChance` (random 1/3 `PAR`/`FRZ`/`BRN`), and print `was frozen solid!` for `FRZ`. Updated `BattleMoveAndItemExecutor.ts` to defrost the user on `thawsUser` (`flamewheel`, `sacredfire`).
- [ ] Live browser visual verification of `bide`, `healbell`, `psychup`, `feintattack`/`vitalthrow`, `rage`, `futuresight`, `payday`, and newly hydrated secondary effects has not been performed yet (verified via Vitest + `MockDomEnv` FIGHT menu DOM clicks only).

## Trainer AI layers follow-ups, 2026-12-23
- [x] *(2026-12-27)* Dataset-wide trainer class & AI layer parity (`tests/world/allTrainersClassAndAiParity.test.ts`, 13 tests): verified all `OBJECTTYPE_TRAINER` events across `scripts/pokecrystal_raw/maps__*.asm` against `data__trainers__attributes.asm` (0 AI table mismatches; 50 real class mismatches fixed). Added optional `trainerClass?: string` to `GridEntity` (`src/world/GridPhysics.ts`), `GeneratedNpc` (`src/world/generatedNpcs.ts`), `makeNpc` (`src/world/npcs/npcShared.ts`), and `npcData.ts`; forwarded `trainerClass` and `trainerId` in `BattleController.runTrainerSightSequence`, `NpcInteractionRouter`, and `CeruleanPowerPlantAndMistyInteractions.ts`; fixed `NAME_PATTERNS` in `src/battle/ai/trainerClassAttributes.ts` for accented `Pokéfan`/`Pokémaniac`, `Pokefanm`, and `Cooltrainerf`; and set explicit `trainerClass` on the 29 NPCs whose names do not encode their class/gender (`TWINS`, `POKEFANF`, `COOLTRAINERF`, `SWIMMERF`, `GRUNTF`). Only `slowpoke_well_b1f@5,2:TrainerGruntM1` (`executive_proton`) remains as the documented HGSS rename/upgrade override matching `allTrainersLocationAndPartyParity.test.ts`.
- [ ] Rare `AI_Smart` effect handlers from `engine/battle/ai/scoring.asm` not yet modeled: `AI_Smart_Bide`, `AI_Smart_TrapTarget`, `AI_Smart_SpDefenseUp2`, `AI_Smart_Rage`, `AI_Smart_Mimic`, `AI_Smart_Counter`, `AI_Smart_MirrorCoat`, `AI_Smart_Conversion2`, `AI_Smart_LockOn`, `AI_Smart_DefrostOpponent`, `AI_Smart_Spite`, `AI_Smart_MeanLook`, `AI_Smart_Nightmare`, `AI_Smart_FlameWheel`, `AI_Smart_Curse`, `AI_Smart_Sandstorm`, `AI_Smart_Rollout`, `AI_Smart_FuryCutter`, `AI_Smart_Safeguard`, `AI_Smart_Magnitude`, `AI_Smart_RapidSpin`, `AI_Smart_HiddenPower`, `AI_Smart_PsychUp`, `AI_Smart_Twister`, `AI_Smart_Earthquake`, `AI_Smart_Gust`, `AI_Smart_Stomp`.
- [ ] Live browser visual verification of trainer item use messages, enemy switch animations, and Battle Tower AI override has not been performed yet (verified via Vitest seeded tests only).

## Passive held items follow-ups, 2026-12-23
- [ ] Everstone egg nature inheritance: Pokémon Crystal (Gen 2) has no natures system, and Crystal Overdrive has no nature generation/breeding inheritance (`nature?: string` is only an optional display field defaulting to `'Hardy'` in `BoxManagementUI.ts`). Everstone currently blocks all evolution triggers per `engine/pokemon/evolve.asm:386`.
- [ ] Live browser visual verification of Amulet Coin, Cleanse Tag, Smoke Ball, Lucky Egg, and Everstone has not been performed yet (verified via Vitest only).

## Force switch & Teleport moves follow-ups, 2026-12-23
- [ ] Known Crystal bug note: `engine/battle/move_effects/teleport.asm:66` allows wild Pokémon to always flee on Teleport regardless of level difference (`jr nc, .run_away` falls through to `.run_away`). Our implementation applies the intended failure branch (`r < floor(defender.level / 4)` -> `But it failed!`).
- [ ] Live browser visual verification of Roar, Whirlwind, and Teleport (including enemy trainer drag-out animations in `BattleSessionController`) has not been performed yet (verified via Vitest + `MockDomEnv` only).

## Copy, random-call, type-shift & sleep moves follow-ups, 2026-12-23
- [ ] Doubles/Stadium: Metronome, Mirror Move, Mimic, Sketch, Transform, Conversion, Conversion 2, Sleep Talk, and Snore execute per target. However, `lastMoveUsed` is tracked per combatant rather than as a single field-wide last opposing move, and `Transform` does not yet update `BattleHUD` sprites dynamically mid-battle.
- [ ] Link battle restriction on `Sketch` (`wLinkMode` in `engine/battle/move_effects/sketch.asm`) is not applicable yet because link battles are not implemented.
- [ ] Known Crystal bug note: `sketch.asm` checks only whether the *opponent* has `SUBSTATUS_TRANSFORMED`, allowing a Transformed user to Sketch otherwise unobtainable moves; our implementation matches the original asm check (`defenderVolatile?.transformed`).
- [ ] Live browser visual verification of Metronome, Mirror Move, Mimic, Sketch, Transform, Conversion, Conversion 2, Sleep Talk, and Snore has not been performed yet (verified via Vitest only).

## Special outcome moves follow-ups, 2026-12-23
- [ ] PP, unlike `doturn`: the menu spends the player's PP even if they then sleep, freeze, flinch, are fully paralysed or faint first. `tests/bugfixes/githubIssues53Through57.test.ts` expects the spend at selection, so changing it needs a written exception. A player Encored mid-turn also pays from the move they picked, not the encored one.
- [ ] A locked Rollout that runs out of PP ends the lock (`src/battle/state/BattleMoveAndItemExecutor.ts:210-213` calls `clearMultiTurnOnCantMove`). In the original (`engine__battle__effect_commands.asm:985-988, 1058-1091`), `BattleCommand_DoTurn` jumps to `EndMoveEffect` without clearing `SUBSTATUS_ROLLOUT`, so the user stays locked with no PP. Left unchanged because `tests/battle/battlePpAndStruggle.test.ts:154-164` explicitly asserts `has no PP left for Rollout!` once and `menuOpen() === true` (needs a written test exception), and `BattleSessionController.ts:682-686` recursively auto-plays locked turns in `startNextTurn()`, which would infinite-loop on 0-PP Rollout vs Splash without a guard.
- [ ] `CheckPlayerHasUsableMoves` has a documented bug (a disabled move with PP Ups can stop Struggle); not copied.
- [ ] PP and Struggle not checked in a live browser.
- [ ] `Belly Drum` checks `currentHp > floor(maxHp / 2)` *before* boosting Attack to `+6` (clean fix); original Crystal `engine/battle/move_effects/belly_drum.asm` contains a documented glitch that boosts Attack `+2` before checking HP.
- [ ] When both sides faint at once, doubles follow `HandleEnemyMonFaint` (the player wins only with a Pokémon left); singles still gives the win to the attacker, and can then ask for a replacement against a fainted foe. Seen in the code, not reproduced.
- [ ] Live browser visual verification of Selfdestruct/Explosion, Destiny Bond, Pain Split, Belly Drum, Dream Eater, Jump Kick / High Jump Kick crash, and Struggle has not been performed yet (verified via Vitest only).

## Field & support moves follow-ups, 2026-12-23
- [ ] Reflect and Light Screen halve Physical/Special damage (`defenseStat *= 2`) on both singles and doubles/Stadium (matching Gen 2 Crystal; modern Gen 3+ doubles uses a 2/3 multiplier).
- [ ] (2026-12-24, confirmed open: no `defenderIdentified` in `src/ui/battle`.) `EffectivenessHelper.evaluate` (Unbound effectiveness pills in the move menu) does not yet receive `defenderIdentified`, so Normal/Fighting moves against an identified Ghost still show `0x IMMUNE` on the pill even though `executeMove` deals `1x`/`0.5x` damage.
- [ ] Live browser visual verification of all 9 moves has not been performed yet (verified via Vitest + `MockDomEnv` only).

## Multi-turn moves follow-ups, 2026-12-23
- [ ] Double battle menu limits: a POKéMON turn replaces only the first ally, the other ally does not act on a POKéMON or item turn, and a player's Baton Pass picks the next healthy Pokémon (singles now ask; see the Baton Pass item above).
- [ ] A Stadium partner is a copy sharing the real Pokémon's uid: after the copy faints, the real Pokémon can be sent in again at full strength. The first Stadium ally is the real party member, so level caps and Item Clause do not reach it.
- [ ] Live browser visual verification of Fly/Dig disappearing animations, Skull Bash charge message, Hyper Beam recharge, rampage confusion, and Rollout scaling has not been performed yet.

## Project review, 2026-11-28
- [x] (2026-12-27: DONE. `tsc --strict` is now at 0 errors in `src/` (14 remained in 8 files, fixed with type-only edits) and `"strict": true` is enabled in `tsconfig.json`. Test files are not in the tsconfig `include`; they were not checked separately.) Older notes follow. (2026-12-24, was open: `tsc --strict` gave 7 errors in 5 files: `BattleMoveAndItemExecutor.ts`, `PokedexModalRenderer.ts`, `escapeRope.ts`, `TinTowerHoOhInteractions.ts`, `OverworldTickerCoordinator.ts`.) Enable TypeScript `strict` (33 errors when measured on 2026-11-28 and 2026-12-19; 6 errors in 5 files before this task, **3 errors remain in 2 files**, so `strict` is still off in `tsconfig.json`):
  - Fixed the 3 `p.status = undefined` TS2322 errors (`FastShipAndVermilionInteractions.ts:131`, `MahoganyRocketHideoutInteractions.ts:65`, `Route27AndTohjoFallsInteractions.ts:78`) by widening `PokemonInstance['status']` to `StatusCondition | undefined` in `src/types/pokemon.d.ts:76` (it was required `status: StatusCondition`, neither optional nor `| null`), and guarding `!useTarget.status || ` in `src/ui/battle/BattleBagAndPartySubModal.ts:347` (behavior unchanged; covered by `tests/ui/battleBagCureStatusGuard.test.ts`).
  - The `balls['master_ball']` errors are fixed (now `'master-ball'`, 2026-12-23). Measured the same day, **6 errors in 4 files** remain: `escapeRope.ts` (1), `TinTowerHoOhInteractions.ts` (2), `OverworldTickerCoordinator.ts` (2) and the one below.
  - Among them (pre-existing): `src/ui/start-menu/PokedexModalRenderer.ts:368` (TS2769 on `rosterList?.addEventListener('keydown', (e: KeyboardEvent) => ...)` because `querySelector('#dex-roster-list')` returns `Element | null` instead of `HTMLElement | null`).
  - (2026-12-24, confirmed: the 3 `p.status = undefined` sites remain.) Runtime note (unchanged): `FastShipCabins_SW_SSW_NW.asm:73`, `TeamRocketBaseB2F.asm:170`, and `Route26HealHouse.asm:19` call `special HealParty`, while those 3 interaction handlers still assign `p.status = undefined` (pinned by tests) instead of `'NONE'`. Several battle/UI checks compare strictly against `'NONE'` (`BattleMoveAndItemExecutor.ts:261,436`, `BattleBagAndPartySubModal.ts:114,257,335`, `BagPartyTargetRenderer.ts:116`, `partyStylesAndSummary.ts:153`), so a Pokémon healed there has `status === undefined` rather than `'NONE'` until those handlers and tests are aligned.
  - (2026-12-24, confirmed: the `sfx_alarm` call is at line 484.) Also noticed while aligning `AudioManager['playSfx']`: `src/world/OverworldItemfinderAndNpcStepper.ts:407` calls `ctx.audioManager?.playSfx?.('sfx_alarm')` (hidden by `OverworldTickerContext.audioManager: any`), and no `sfx_alarm` asset exists in `public/assets/audio/sfx/`.
- [ ] (2026-12-24, re-measured: **178 errors in 73 files**, one of them `OfflineManager.ts`; it has grown. The `issue50`, `Slice9`, `OfflineManager` and `NpcPathAndSpriteAudit` errors below are still reported.) Type-check `tests/`: `npm run typecheck:tests` (`tsconfig.tests.json`, not part of `npm test` or the build). 155 errors in 58 files when measured on 2026-12-22; **102 errors in 22 files remain**.
  - 17 files with 3 to 11 errors were not attempted (mostly `tests/world/`).
  - `tests/world/issue50TwoPointWarpLinks.test.ts:68` (1 error): asserts `spriteType` is `'gold'`, which is not an `NpcSpriteType`.
  - `tests/AgentModularArchitectureSlice9.test.ts:211` (1 error): asserts the inspector HTML contains `'electric'`; the real `PokemonType` is `'Electric'`.
  - `src/ui/offline/OfflineManager.ts:60` (1 error, TS2556): appears only when `src` and `tests` are checked together; plain `tsc` is clean.
  - `tests/NpcPathAndSpriteAudit.test.ts:22` (1 error): `VALID_SPRITE_TYPES` holds names that are not in `NpcSpriteType` (e.g. `whirlpool`, `rattata`), so the test does not prove what its name says. Removing them (or adding them to the type) needs a written exception.
- [ ] Dev dependency advisories; fixing needs a major Vitest upgrade.
- [x] Confirm two one-way warps: Goldenrod Underground switch room -> Goldenrod City; Underground warehouse -> Dept Store 1F. (checked 2026-12-29: both match the original; the warehouse goes to Dept Store B1F)
- [ ] Not audited: mobile layout, ticker allocations, algorithm efficiency.
- [ ] (2026-12-24, confirmed open: line 5.) Hygiene: `metadata.json` Gemini capability.

## agent-queue-kit adoption, 2026-11-29
- [ ] Many tests read source text instead of testing behaviour.

## Town map wild species, 2026-12-03
- [x] (2026-12-27, verified in `tests/world/allWildTablesParity.test.ts` against `scripts/pokecrystal_raw/data__wild__*.asm` and `.pokecrystal-ref/`): **`mareep`, `flaaffy`, `girafarig`, `vulpix`, and `mankey` are Pokémon Crystal omissions** — they do not appear in any original grass, water, swarm, contest, fishing, or treemon table (only in Gold/Silver). **`scyther` and `pinsir` ARE already obtainable** via `data__wild__bug_contest_mons.asm` (`5%, 13..14` each) in our `public/assets/data/bugContest.json` and live National Park contest encounters (proven via `ArrowRight` keydown in `allWildTablesParity.test.ts`). Full audit across all 91 grass tables, 62 water tables, 2 grass swarms (empty water swarm), 10 contest rows + fallback, 13 fishing groups (incl. `chance`) + 22 `TimeFishGroups`, 34 `TreeMonMaps` + 4 `RockMonMaps` + 8 `TreeMonSet_*` tables, and `world_maps.json` sync found **0 gameplay diffs** (`ruins_of_alph_inner_chamber` stores 1 `ANY` weight-100 Unown Lv. 5 slot instead of 21 identical slots; functionally equivalent, and gated by `EVENT_MADE_UNOWN_APPEAR_IN_RUINS`).
  - *Mt. Moon gift shop gramps:* Already time-gated (`MORNING` / `DAY`, empty at `NIGHT`) in `src/world/npcs/npcStoryVisibility.ts` (`tests/world/caveClassificationAndMtMoonShopHours.test.ts`).
  - *Cianwood pharmacy:* Fixed 2026-12-28: follows `maps__CianwoodPharmacy.asm` (mart before Jasmine explains and after the potion).
- [ ] Fishing rods (`old_rod`, `good_rod`, `super_rod`) follow-ups: Bag-use mechanics are wired in `src/world/interactions/FishingInteractions.ts` + `BagAndMartUI`/`BagPartyTargetRenderer`/`main.ts`, and all three rod givers — Route 32 Poké Center Old Rod, Olivine Good Rod House, and Route 12 Super Rod House — are implemented with canonical `pokecrystal` texts and YES/NO prompts; still open: registered key-item hotkey system, fishing cast emote/animation, swarm swapping for `qwilfish_swarm` / `remoraid_swarm`, and live browser visual verification. (`whirl_island_cave` map implemented 2026-12-22 with `whirl_islands` fishing group in `fishing.json`, and bundled into `public/assets/data/world_maps.json` — now 345 maps.) Headbutt trees implemented in `src/world/interactions/HeadbuttInteractions.ts`.
- [ ] Bug-Catching Contest live encounters (`rollContestMon` wired into `national_park` grass encounters when `bugContestManager.state.isActive` is true) have not been inspected in a live browser session yet (verified via Vitest seeded tests and ticker forwarding).

## Water encounters parity, 2026-12-19
- [ ] Regenerating `cerulean_city`, `celadon_city`, `route_25` or `route_12` with `generate-authentic-tiles.cjs` alone would change their committed tile art, and several maps have collision edits the generator does not reproduce (e.g. `ecruteak_gym`, `mahogany_gym`, `burned_tower_b1f`, `route_32`, `mr_pokemons_house`). Do not overwrite those JSON files wholesale.
- [ ] `scripts/extract-overworld-items.cjs` no longer reproduces the committed `overworld_items.json`: a full run gives 173 balls / 84 hidden against 170 / 81 committed (the differences were not reviewed). The Dark Cave entries were copied in by hand; review the rest before running it.
- [ ] `tests/ui/levelUpMovesAndEvolvedDex.test.ts` (Rare Candy at every learnset level) can exceed the 5 s test limit when the machine is busy: it timed out once in a full run, takes about 2.1 s alone and passed on the next full run (2026-12-23). The test was not changed.
- [ ] Time-of-day colors follow-ups: NPC/player object palettes are not recolored for morning/night; `NationalParkBugContest` and `SafariZoneBeta` (`PALETTE_AUTO` in `maps.asm`) are not separate maps in `world_maps.json`; live browser visual verification across morning (`4:00–9:59`), day (`10:00–17:59`), and night (`18:00–3:59`) has not been performed yet.
- [ ] Flash follow-ups: Auto-HM does not light caves by itself (a Flash user is still chosen in the party menu). Inside the Aerodactyl chamber the party-menu FLASH says "Can't use that here.", while the original opens the wall from there (our A-button interaction still does). Not copied from the original: the darkness battle transition, the two yellow tiles of the dark cave palette, black Rock Smash rocks in the dark, night colours on people after FLASH, the `SFX_FLASH` sound.
- [ ] Silver Cave Cut trees: the ground drawn after cutting is copied from a neighbouring cell; the original's replacement blocks are not vendored in `scripts/pokecrystal_raw`, so the art was not compared.
- [ ] The rescue runs only on the four rebuilt maps (`REBUILT_LAYOUT_MAPS`). It does not model spin tiles, ice, holes, Strength, Rock Smash, Whirlpool or Waterfall, so it must not be widened to all maps without them. It assumes the player has Surf and Cut; it does not check the badges (Dark Cave is reached before Surf).
- [ ] `dark_cave_blackthorn_entrance`: walking from the `(3,25)` entrance reaches 26 cells and no other warp (items, signs and NPCs of the map are all reachable from one warp or the other). Not compared with the original.
- [ ] Running `generate-authentic-tiles.cjs` again overwrites hand edits on `burned_tower_b1f`, `goldenrod_magnet_train_station`, `lake_of_rage`, `mahogany_town`, `route_32`, `route_41` and `saffron_magnet_train_station` (their wall data was applied to the committed files by hand).
- [ ] Layout audit (2026-12-23, listed only): no vendored `.blk` for `goldenrod_underground_warehouse`, `players_house_2f`. Size differs from `constants__map_constants.asm`: `goldenrod_dept_store_elevator` 3x3 vs 2x2. Every generator entry has its layout file and its byte length equals its declared size. Maps built outside the generator whose name has no `_Blocks` label (shared house/gate layouts, `battle_tower_lobby`, some Ruins of Alph rooms) were not matched to a layout.
- [x] (2026-12-30: `santos_of_saturday` updated to exact `MeetSantosText`/`SantosGivesGiftText`/`SantosGaveGiftText` with `SPELL TAG` / Ghost-type; `tests/world/cosmeticTextParity.test.ts`.) `src/world/npcs/mahoganyToIndigoNpcs.ts` gives `santos_of_saturday` dialogue mentioning `SOFT SAND` (ground-type) while `maps__BlackthornCity.asm:242` and `daySiblingsAndElmDialogue.ts:138` use `SPELL TAG` (ghost-type).
- [ ] `blackthorn_city` visual appearance (Gym/Dragon's Den moat water tiles, animation frames, and Santos at `(22, 20)`) has not been inspected in a live browser yet.
- [ ] Unlisted static/gift species at landmarks with `wildSpecies` (`celebi` in `ilex_forest`, `suicune`/`ho-oh` in `tin_tower`, Odd Egg in `route_34`/`day_care`, Kenya `spearow` in `route_35`) are not in `wildSpecies`.

## Preload asset cleanup, 2026-12-03
- [ ] (2026-12-24, confirmed: the 34 files are still there.) `public/assets/sprites/pokeballs/` (34 PNGs) is unused at runtime (the game loads Poké Ball sprites from `public/assets/sprites/items/`), though `tests/MapData.test.ts` and `scripts/fetch-pokeballs-and-vfx.cjs` still reference it; decide whether to prune the unused folder.

## Pokédex roster typography & contrast, 2026-12-19
- [ ] Live browser visual verification at `1280x800` (actual rendered row count, scrolling, wrapping of long dual-types, and visual dimming of unseen rows without `opacity: 0.6`) and at `375px` (stacked 3-column layout, header pill wrap, filter ribbon scroll, habitat chips, and stage bay pills) has not been performed yet.
- [ ] `scripts/pokecrystal_raw/` contains maps, tilesets, trainers, and wild encounter files only (no Pokédex UI/engine asm files).

## Trainer Card & Save styles, 2026-12-19
- [ ] Visual appearance of the Trainer Card (including the `CONTEST SCORES` button, its 44px rendered height, and `:focus-visible` ring), Contest Leaderboard, and Save Confirm modals has not yet been inspected in a live browser.

## Start menu & BUG button layout, 2026-12-19
- [ ] Modals mounted outside `#modal-container` inside `#overworld-hud-container` (`z-index: 10` stacking context, below `#github-report-issue-btn`'s `z-index: 50`) are not covered by the `#modal-container:has(...) ~ #github-report-issue-btn` CSS rule: `#rival-naming-modal` (`NamingModalUI.ts`, `z-index: 1000` trapped in `z-index: 10`), `#pokegear-modal` (`OverworldHUDTemplate.ts`), and `#starter-choice-modal` / `#pokecenter-heal-overlay` / `#field-rest-overlay` / `#pokemon-trade-overlay` (`OverworldCutsceneAndPokegearModals.ts`). (`#kyle-trade-confirm-modal` at `z-index: 95` on `document.body` and `#github-report-modal-card` at `z-index: 99` on `#ui-overlay` already paint above the button.)
- [ ] Start menu position below the BUG button and 9-row fit at `375x700` were proved by CSS/rect evaluation tests only; not yet visually verified in a live full-app browser session (the `#modal-container` hide rule was verified in headless Chrome against real `index.html` CSS + bundled UI components at `375x700` and `1280x800`, not yet inside the full booted app).

## Keyboard focus-visible styles, 2026-12-19
- [ ] Visual appearance of the `#FFD028` `:focus-visible` outline while tabbing through live buttons, inputs, and selects has not yet been inspected in a real browser.

## Reduced motion styles, 2026-12-19
- [ ] Reduced-motion rendering (including the 13 `transition: width` bars and the `#title-unlock-gate` prompt resting at `opacity: 1`) has not yet been visually inspected in a real browser with `prefers-reduced-motion: reduce` enabled.

## Explicit CSS transitions, 2026-12-19
- [ ] Live browser visual verification of the 14 converted transitions across the 8 screens has not been performed yet.
- [ ] `#box-release-btn` in `src/ui/BoxManagementUI.ts:587-598` sets `background`, `color`, and `border` with `!important` inline, overriding its JS `mouseenter`/`mouseleave` color/border hover changes in a real browser (left untouched since only `transition: all` was in scope).

## Pewter City Silver Wing, 2026-12-19
- [ ] Pewter City Gramps overworld sprite/dialogue and the `SILVER WING` `KEY ITEM` card in `BagAndMartUI` have not yet been visually inspected in a live browser.

## Map species ID normalization, 2026-12-19
- [ ] Live browser visual verification of Nidoran♂/♀/Farfetch’d wild battles, Town Map cards, and Pokédex habitat chips has not been performed.

## Battle Bag all Pokéballs (Kurt Apricorn balls), 2026-12-23
- [ ] (2026-12-24, confirmed open: file absent.) `public/assets/sprites/items/dream-ball.png` (and `public/assets/sprites/pokeballs/dream-ball.png`) is missing on disk; the `<img>` in the Battle Bag falls back to `display:none` via `onerror`. All other 17 `PokeballId` sprites exist on disk.
- [ ] Live browser visual verification of the Battle Bag Balls tab with all 18 balls owned (grid scroll/height and Kurt ball throw colors) has not been run yet (verified via Vitest mock-DOM tests only).

## Pokédex roster keyboard buttons, 2026-12-19
- [ ] Full-app live browser verification of the Pokédex modal (`npm run smoke` / interactive session) was not run in this task; only standalone headless Chrome DOM verification and Vitest suites were run.

## MockDomEnv attribute parser, 2026-12-19
- [ ] (2026-12-24, confirmed: the comments are still there.) 5 UI test files keep local quote-aware `parseHtmlTree` / tag-scanner helpers (also needed for nested DOM tree parsing) whose comments still reference the old `MockElement.innerHTML` truncation: `tests/ui/pokedexRosterTypography.test.ts`, `tests/ui/pokedexRosterKeyboard.test.ts`, `tests/ui/pokedexModalTypography.test.ts`, `tests/ui/trainerCardAndSaveStyles.test.ts`, and `tests/ui/pokedexModalStyles.test.ts`.
- [ ] `MockElement.innerHTML` still parses tags flatly with `/<([a-z0-9]+)([^>]*)>/gi` (it does not build a nested tree or allow literal `>` inside quoted attribute values).

## Battle Tower Theme BGM, 2026-12-23
- [ ] (2026-12-24, confirmed open: `mapBgmTable.ts:69`.) `MUSIC_BATTLE_TOWER_LOBBY` (`battle_tower_lobby` / `BattleTower1F`) is not yet synthesized (still mapped to `bgm_violet_city`); `BattleTowerBattleRoom` and `BattleTowerHallway` (both `MUSIC_BATTLE_TOWER_THEME` in `maps.asm`) do not exist in `public/assets/data/maps/` yet.
- [ ] `bgm_battle_tower_theme` playback has not been listened to in a live browser session yet (verified via `ffprobe` and Vitest).
- [ ] (2026-12-24, confirmed open: 11 files match.) 11 private `MockElement` clones in `tests/` still return `this.attributes[attr] || null` from `getAttribute`: `tests/ui/issue47MenuMissionsKeybind.test.ts`, `tests/ui/issue48SaveExportImportUI.test.ts`, `tests/ui/titleScreenSaveExportImport.test.ts`, `tests/RuinsPuzzleModalUI.test.ts`, `tests/DoubleBattles.test.ts`, `tests/PartyManagementUI.test.ts`, `tests/MapTileIntegrity.test.ts`, `tests/BugContestTournaments.test.ts`, `tests/BoxManager.test.ts`, `tests/RivalAndAzalea.test.ts`, and `tests/TownMapUI.test.ts`.

## Elm's aide Potion and one key per gift, 2026-12-23
- [ ] Saves made before this keep both keys, so those players still count two. Saves may also hold a Lure or Ultra Ball under `items` (the Bag shows it; it cannot be thrown) or a Master Ball under `balls.master_ball` (not recognised in battle). Nothing was migrated or removed.
- [ ] (2026-12-24, confirmed open: `OverworldTrainerSightAndTourController.ts:510`, `GoldenrodExpansionInteractions.ts:56`.) Kate's Soft Sand is stored as `soft_sand` when given on defeat and `soft-sand` when given on talking (only one of the two happens); existing tests pin both spellings.
- [x] *(Fixed 2026-12-27)* The aide walks right (`AideWalksRight1/2`), gives the Potion with the original texts, and walks back left (`AideWalksLeft1/2`) using `ScriptedWalk.walkPath` with speed-scaled timing and cutscene lock (`src/world/interactions/ElmsLabAideInteractions.ts`, `tests/world/aideAndPortLeaveShipWalks.test.ts`). Live browser visual check not performed here.
- [x] Decided 2026-12-26: Giovanni's Master Ball (Celebi memory) removed. Saves that already got one keep it. (The RAINBOW WING hand-out at the Radio Tower was removed on 2026-12-23; see below.)
- [x] *(Fixed 2027-01-01)* Talking to Elm's aide in the lab now follows `ElmsAideScript` (`scripts/pokecrystal_raw/maps__ElmsLab.asm:516-546`) using `resolveElmsAideDialogue` in `ElmsLabAideInteractions.ts` registered for `elm_aide` in `EarlyJohtoQuestInteractions.ts` (`AideText_AlwaysBusy` / `AideText_TheftTestimony` / `AideText_ExplainBalls` / `AideText_AfterTheft`), and fallback text in `newBarkToSproutTowerNpcs.ts` updated to `AideText_AlwaysBusy`. Verified in `tests/world/elmsAideDialogueAndSingleGiftGuards.test.ts`.
- [x] *(Fixed 2027-01-01)* Guarded `OverworldTrainerSightAndTourController.completeSlowpokeWellProtonVictory` with `if (!storyFlags.has('EVENT_KURT_GAVE_YOU_LURE_BALL'))` so it can never grant a duplicate Lure Ball if the flag is already set. Verified in `tests/world/elmsAideDialogueAndSingleGiftGuards.test.ts`.
- [ ] (2026-12-24, confirmed open: `AzaleaAndRuinsQuestInteractions.ts:32`.) The well victory reached through the interaction router still hands out Kurt's LURE BALL on the spot (now once); `maps__KurtsHouse.asm` gives it at Kurt's house. Blocked by `tests/world/aidePotionAndSingleGifts.test.ts:227,269-277` (requires a narrow written test exception).

## Buena's password points and prize exchange, 2026-12-23
- [ ] Not done from `maps__RadioTower2F.asm`: Buena only from 18:00, the "HELP" line and hidden receptionist during the Rocket takeover, forgetting the Blue Card, and her phone number at 30 points. Buena stands at (6, 6); the original is (14, 5).

## Lockfile sync & bun.lock check, 2026-12-19
- [ ] (2026-12-24, confirmed: the file is still there.) `bun.lock` is unused by scripts, README, `package.json`, and `.github/workflows`, and is only read by `tests/PackageDependencies.test.ts:101`. Deleting `bun.lock` requires a written exception to remove the `bun.lock` read/assertion from that test; until then, `playwright-core` (`^1.65.1` / `1.65.1`) was added by hand, while `@vitest/coverage-v8` (`^2.1.9`) and its transitive dependencies remain missing from `bun.lock`.

## Modal dialog ARIA roles (Batch 1), 2026-12-19
- [ ] (2026-12-24, confirmed open, also for the three files and `EvolutionSceneUI` named below.) `src/ui/DayCareModalUI.ts` uses `card.setAttribute?.(...)` solely because `tests/Route34DayCare.test.ts`'s private `MockElement` omits `setAttribute` (left untouched to avoid editing an existing test); remove `?.` if `tests/Route34DayCare.test.ts` is migrated to `tests/helpers/MockDomEnv.ts`.
- [ ] Live browser / screen-reader announcement verification of the 6 updated dialogs has not been performed yet (only Vitest DOM tests were run).

## Bag item visibility, 2026-12-23
- [x] *(Fixed 2026-12-29)* `OverworldItemManager.resolveItemPocket` now uses `KEY_ITEM_IDS` covering all 22 `KEY_ITEM` entries from `scripts/pokecrystal_raw/data__items__attributes.asm` (incl. `gs-ball` / `gs_ball`, `s-s-ticket` / `ss-ticket`, `card-key`, `basement-key`, `bicycle`, `coin-case`, `blue-card`, `mystery-egg`, `egg-ticket`), and `BagPartyTargetRenderer.getUniqueKeyItems` formats labels via `ITEM_DISPLAY_NAMES` (`S.S. Ticket`). Verified by `tests/world/keyItemPocketParity.test.ts` (37 tests).
- [x] (Verified 2026-12-26 against vendored `scripts/pokecrystal_raw/engine__items__mart.asm` & `engine__items__items.asm`; `tests/ui/bargainAndSellRulesParity.test.ts`) Original `SellMenu.TryToSellItem` has **no price-0 check**—it only checks `CheckItemMenu` (allows 0/4/5/6) and `_CheckTossableItem` (`CANT_TOSS_F`). `MOON_STONE` has price 0 and no `CANT_TOSS`, so offering it for $0 **matches the original**.
- [ ] (Verified 2026-12-26 against vendored `engine__items__mart.asm` & `data__items__attributes.asm`) `MASTER_BALL` (and `PARK_BALL`) also have price 0 and no `CANT_TOSS`, so original `SellMenu` allows selling them for $0. Ours hides them (`tests/ui/martSelling.test.ts:74,145` pins `master_ball` not sellable; needs a written exception to change).
- [ ] (2026-12-24: a copy now exists at the top level; the `pending/` copy and the path in `ppItems.ts:7` remain.) Move `scripts/pokecrystal_raw/pending/data__items__attributes.asm` up to `scripts/pokecrystal_raw/` (the move needed an approval) and update the path in the header of `src/core/ppItems.ts`.
- [x] (Fixed 2026-12-28; compared in `tests/world/bargainShopParity.test.ts` and `tests/ui/bargainAndSellRulesParity.test.ts`) Goldenrod bargain merchant (`BARGAIN_SHOP_ITEMS`) matches `data__items__bargain_shop.asm` in item order and all 5 prices (`nugget` 4500, `pearl` 650, `big_pearl` 3500, `stardust` 900, `star_piece` 4600). Direct-buy flow, `resalePrice` metadata, and all-day Monday schedule (vs morning-only) remain to confirm.
- [ ] Net, Nest, Quick, Dusk, Timer, Repeat and Dream Balls and Link Stone are not in the original, so their prices have no source.
- [ ] The Goldenrod Game Corner's TM counter (`game_corner_tm_clerk`, `GoldenrodExpansionInteractions.ts:459-528`) still awards TMs sequentially with a ¥5,500 fallback and one-time 500-coin promo discount instead of the original repeatable coin menu (`TM25`/`TM14`/`TM38` for 5,500 coins each, `maps__GoldenrodGameCorner.asm:59-154`). Left unchanged because existing tests pin the 500-coin promo discount and require a written test exception: `tests/world/tmGiftResell.test.ts:64,183-195,226-232` and `tests/world/goldenrodExpansionAndGateFixes.test.ts:400-403`.
- [ ] (Verified 2026-12-26 against vendored `engine__items__pack.asm:978-986` & `engine__items__mart.asm:759-766`) Original `DepositSellPack.TMHMPocket` shows HMs alongside TMs; all 7 HMs have `CANT_TOSS`, so selecting one prints `MartCantBuyText` ("Sorry, I can't buy that from you.") and refuses. Ours hides HMs (`tests/ui/martSelling.test.ts:151-159` pins `HM01` absent; needs a written exception to change).
- [ ] Mart selling: `dome_fossil`, `helix_fossil`, `old_amber`, `oran-berry` and `pecha-berry` do not exist in Crystal and have no sell price.
- [ ] Mart selling: **Pearl** and **Big Pearl** are already obtainable from the Goldenrod Bargain Merchant (`BARGAIN_SHOP_ITEMS`, verified via NPC interaction + SELL clicks in `tests/ui/bargainAndSellRulesParity.test.ts`). **BigMushroom** still has no in-game source (wild Paras/Parasect held items are not implemented; TinyMushroom is sold in Mahogany since 2026-12-24).
- [x] (Fixed 2026-12-26) Added 24 missing original Crystal sellable items from `data__items__attributes.asm` to `UNSTOCKED_BUY_PRICES` in `src/ui/bag/ItemSellPrices.ts` (`brightpowder`, `lucky-punch`, `metal-powder`, `silver-leaf`, `gold-leaf`, `silverpowder`, `twistedspoon`, `stick`, `thick-club`, `lucky-egg`, `scope-lens`, `dragon-fang`, `light-ball`, `normal-box`, `gorgeous-box`, `polkadot-bow`, `brick-piece`, `eon-mail`, `morph-mail`, `bluesky-mail`, `music-mail`, `mirage-mail`, `miracleberry`, `berry-juice`).
- [ ] Mart selling has no live browser check yet (Vitest mock DOM only).
- [ ] (2026-12-24: `item_effects.asm` is vendored now; value not compared.) MysteryBerry's 5 PP comes from the task and from memory of `engine/items/item_effects.asm` (not vendored; its attribute parameter is -1). No live browser check yet (Vitest mock DOM only).
- [ ] (2026-12-24: `item_effects.asm` is vendored now; not compared.) Written from memory, `engine/items/item_effects.asm` and `engine/overworld/warp_connection.asm` not being vendored: Rare Candy also raising a fainted Pokémon's HP, the PP Up step, and Mount Moon Square / Tin Tower Roof never becoming the Escape Rope destination.
- [ ] Rare Candy ignores the badge level cap of the `CAPPED` Exp. Share mode (the original has no cap).
- [x] (Fixed 2026-12-26) Using Escape Rope from the Bag inside `ruins_of_alph_kabuto_chamber` now sets `EVENT_WALL_OPENED_IN_KABUTO_CHAMBER` and `ruins_kabuto_vault_opened` (`SpecialKabutoChamber`, `src/world/escapeRope.ts`), verified via `tests/world/openItemsAuditABCD.test.ts`. Examining the rear wall with a rope in the Bag (`FieldObstacleDispatcher.ts`) is kept for existing tests.
- [ ] A save made inside a cave before task 090 has no remembered entrance, so the rope is refused until a cave or dungeon is entered again.
- [ ] Rare Candy, PP items and Escape Rope not checked in a live browser.
- [ ] (2026-12-24, confirmed: `FieldObstacleDispatcher.ts:439` still gives them.) `oran-berry` / `pecha-berry` (Ruins of Alph vault) are not Crystal items; they act as Berry / PSNCureBerry. Decide whether the vault should give the original items.
- [ ] Battle Bag healing buttons, herb friendship drops, and held-berry triggers have not been inspected in a live browser session yet (verified via Vitest + `MockDomEnv` only).
- [ ] Healing Bag buttons not checked in a live browser.
- [ ] `scripts/pokecrystal_raw/` in this workspace does not include `data/items/names.asm`; `ITEM_DISPLAY_NAMES` in `src/ui/bag/BagItemCatalogs.ts` uses canonical Gen II Crystal item names matching existing Bag/Battle catalogs.
- [ ] Live browser visual verification of the newly rendered Bag item cards has not been performed yet (verified via Vitest DOM tests only).
- [ ] `scripts/pokecrystal_raw/` contains maps, tilesets, trainers, wild encounters, overworld/bug-contest asm, and palette/gfx files only (no menu/dialog UI asm files).

## Modal dialog ARIA roles (Batch 2), 2026-12-19
  - `#release-confirm-card` in `src/ui/box/BoxStylesAndReleaseModal.ts`
  - `#bug-contest-leaderboard-modal` in `src/ui/start-menu/StartMenuDomSetup.ts` / `TrainerCardAndSaveRenderer.ts`
  - `#save-confirm-modal` in `src/ui/start-menu/StartMenuDomSetup.ts` / `TrainerCardAndSaveRenderer.ts`
  - `#move-learn-modal` in `src/ui/battle/BattleMoveMenuAndForgetModal.ts`
  - `#evolution-scene-modal` in `src/ui/EvolutionSceneUI.ts`
  - `#starter-choice-modal`, `#pokegear-modal`, `#pokecenter-heal-overlay`, `#field-rest-overlay`, and `#pokemon-trade-overlay` in `src/ui/OverworldHUDTemplate.ts` / `src/ui/hud/OverworldCutsceneAndPokegearModals.ts`
  - `#kyle-trade-confirm-modal` in `src/ui/OverworldModalRegistry.ts`
  - `#title-overwrite-modal`, `#title-options-modal`, and `#title-save-modal` in `src/ui/TitleScreenUI.ts` / `src/ui/title/TitleScreenModalsAndStyles.ts`
- [ ] `src/ui/NamingModalUI.ts`, `src/ui/RadioTowerQuizUI.ts`, and `src/ui/DeptStoreElevatorUI.ts` use `card.setAttribute?.(...)` solely because private `MockElement` stubs in `tests/ProgressionNarrative.test.ts` (`NamingModalUI.ts`) and `tests/GoldenrodCity.test.ts` (`RadioTowerQuizUI.ts`, `DeptStoreElevatorUI.ts`) omit `setAttribute` (left untouched to avoid editing existing tests); remove `?.` if those tests are migrated to `tests/helpers/MockDomEnv.ts`.
- [x] (2026-12-30: `DeptStoreElevatorUI` now shows `CELADON DEPT. STORE — ELEVATOR DIRECTORY` in Celadon and `GOLDENROD DEPT. STORE — ELEVATOR DIRECTORY` in Goldenrod; verified across all 13 floors in `tests/world/cosmeticTextParity.test.ts`.) `src/ui/DeptStoreElevatorUI.ts` displays the hardcoded title `GOLDENROD DEPT. STORE // ELEVATOR DIRECTORY` even when opened inside Celadon Dept. Store (`currentMapId.includes('celadon')`); left unchanged since only ARIA attributes/IDs were in scope.
- [ ] Live browser / screen-reader announcement verification of the 10 updated dialogs has not been performed yet (only Vitest DOM tests were run).

## Image alt text audit (task 036), 2026-12-22
- [ ] Item icons shown beside their own name (Kurt's ball, battle bag balls, Radio Card, Day-Care egg icon) keep a descriptive `alt`; switch to `alt=""` if they count as decorative (screen readers currently hear the name twice).
- [ ] Alt text has not been checked with a real screen reader (only source scan and Vitest mock-DOM tests).

## Map script `giveitem` / `verbosegiveitem` parity audit, 2026-12-22
- [ ] Implemented 5 plain-gift NPCs (canonical `scripts/pokecrystal_raw/` text, one-time grant, original event flag): `route_32` (`Route32RoarTMGuyScript`, `TM_ROAR`/`TM05`), `route_28_steel_wing_house` (`Celebrity`, `TM_STEEL_WING`/`TM47`), `viridian_city` (`ViridianCityDreamEaterFisher`, `TM_DREAM_EATER`/`TM42`), `route_2_nugget_house` (`Route2NuggetHouseFisherScript`, `NUGGET`), and `radio_tower_3f` (`RadioTower3FCooltrainerFScript`, `TM_SUNNY_DAY`/`TM11` gated by `radio_tower_liberated`).
- [ ] Remaining unimplemented / divergent scripts (tracked in `ALLOW_LIST` of `tests/world/giveitemMapScriptParity.test.ts`):
  - **Interactive handler added, `item_man.pages` retained:** `ecruteak_itemfinder_house` `item_man` now runs the canonical `maps__EcruteakItemfinderHouse.asm` yes/no gift script (`EVENT_GOT_ITEMFINDER`, `itemfinder` key item) in `JohtoTownServiceInteractions.ts`; static `item_man.pages` in `ecruteakToRoute39Npcs.ts` was left untouched because `tests/EcruteakCityAndMorty.test.ts:252` pins the Dowsing Machine radar text.
  - **Conditional / multi-step scripts:**
    - `bills_house` `BillsGrandpa` (`LEAF_STONE`, `FIRE_STONE`, `THUNDERSTONE`)
    - `goldenrod_poke_center` `GoldenrodPokecenter1FPokefanF` (`EON_MAIL` / `REVIVE` trade)
    - `mahogany_town` `RageCandyBarMerchantScript` (`RAGECANDYBAR`, paid merchant)
    - `vermilion_city` `VermilionGymBadgeGuy` (`HP_UP`, 16-badge reward)
    - `route_25` `TrainerCooltrainermKevin` (`NUGGET`)
    - `route_34` `TrainerCooltrainerfKate` (`SOFT_SAND`)
  - **Vending machines & Game Corner prize counters:**
    - `celadon_dept_store_6f` `CeladonDeptStore6FVendingMachine` (`FRESH_WATER`, `SODA_POP`, `LEMONADE`)
    - `goldenrod_dept_store_6f` `GoldenrodVendingMachine` (`FRESH_WATER`, `SODA_POP`, `LEMONADE`)
    - `celadon_game_corner_prize_room` `CeladonPrizeRoom_tmcounterloop` (`TM_DOUBLE_TEAM`, `TM_HYPER_BEAM`)
  - (2026-12-24, confirmed open: `PokegearCalls.ts` gives no items.) **Phone callback gifts (Pokégear):**
    - `national_park` `TrainerPokefanfBeverly1` (`NUGGET`)
    - `olivine_lighthouse_2f` `TrainerSailorHuey` (`PROTEIN`)
    - `route_27` `TrainerBirdKeeperJose2` (`STAR_PIECE`)
    - `route_30` `TrainerYoungsterJoey` (`HP_UP`)
    - `route_31` `TrainerBugCatcherWade1` (`BERRY`, `PSNCUREBERRY`, `PRZCUREBERRY`, `BITTER_BERRY`)
    - `route_34` `TrainerPicnickerGina1` (`LEAF_STONE`)
    - `route_36` `TrainerSchoolboyAlan1` (`FIRE_STONE`)
    - `route_38` `TrainerLassDana1` (`THUNDERSTONE`)
    - `route_39` `TrainerPokefanmDerek` (`NUGGET`)
    - `route_42` `TrainerFisherTully` (`WATER_STONE`)
    - `route_43` `TrainerPicnickerTiffany` (`PINK_BOW`)
    - `route_44` `TrainerBirdKeeperVance1` (`CARBOS`)
    - `route_44` `TrainerFisherWilton1` (`ULTRA_BALL`, `GREAT_BALL`, `POKE_BALL`)
    - `route_45` `TrainerBlackbeltKenji` (`PP_UP`)
    - `route_45` `TrainerHikerParry` (`IRON`)
    - `route_46` `TrainerPicnickerErin1` (`CALCIUM`)
- [ ] Live browser visual verification of the 5 newly added plain-gift NPCs has not been performed yet (verified via Vitest + map JSON walkability checks).

## Overworld modal Escape audit, 2026-12-22
- [ ] `NamingModalUI` (rival naming prompt) intentionally ignores Escape because it is a forced prompt with no cancel button.
- [ ] `EvolutionSceneUI` intentionally allows B/Escape cancel only during PROMPT/PULSE phases and locks during TRANSFORM/TRIUMPH climax.
- [ ] Escape behavior was verified via Vitest mock-DOM tests (`tests/ui/overworldModalEscape.test.ts`), not yet in a live browser session.

## CREDITS.md asset audit, 2026-12-22
- [ ] (2026-12-24, confirmed open: `CREDITS.md:38`.) `public/assets/sprites/trainers/lance_front.png`: **Source to be confirmed** (80×80 8-bit colormap PNG; no script or doc in the repository references or fetches it).
- [ ] (2026-12-24, confirmed open: `CREDITS.md` still says "Not stated".) Upstream licenses not stated in this repository (to be confirmed and recorded in `CREDITS.md`): `pret/pokecrystal`, `nikouu/Pokemon-gen-2-style-tilemap`, `Sierraffinity/CrystalDust`, `PokeAPI/cries`, and Pokémon Showdown sprite server (`play.pokemonshowdown.com/sprites/`).

## File size ceiling (`tests/FileSizeCeiling.test.ts`), 2026-12-22
- [ ] (2026-12-24, confirmed open: the generator is now 6557 lines.) `scripts/*.cjs` files over 800 lines (not enforced by `tests/FileSizeCeiling.test.ts`, which covers `src/**/*.ts` only):
  - `scripts/generate-authentic-tiles.cjs` (6464 `wc -l` / 6465 newline-split lines)

## Corrupt & old save resilience audit, 2026-12-22
- [ ] Unwalkable-spawn fallback (known `mapId` where `(initialPlayerX, initialPlayerY)` is blocked) still falls back to `new_bark_town` `(13, 6)` without a dedicated toast message.
- [ ] Browser/IndexedDB live verification of corrupt save loading and the boot repair toast has not been run yet (verified via Vitest tests using `localStorage`, real `new_bark_town.json`, and `OverworldHUD` in `MockDomEnv`).

## Headbutt tree interactions, 2026-12-22
- [ ] `GetFacingTileCoord` is not present in `scripts/pokecrystal_raw/` (it lives in `home/map.asm` in full `pokecrystal`); `HeadbuttInteractions.ts` uses this game's direct 0-indexed facing map coordinates `(facingX, facingY)` rather than an unverified `+4` border offset.
- [x] (2026-12-28, resolved as not a bug) `route_45.json` and `route_46.json` have no Headbutt trees, and neither do the original maps: `maps__Route45.blk` / `maps__Route46.blk` contain no metatile with a `HEADBUTT_TREE` quadrant in `data__tilesets__johto_collision.asm` (Route 44 has 9 such blocks, Route 29 has 27). Their `canyon` set is listed in `TreeMonMaps` but unreachable in the original too. Guarded by `tests/world/treemonMapsTrees.test.ts`.
- [ ] `scripts/pokecrystal_raw/` omits `data/text/common_*.asm` (`_AskHeadbuttText`, `_UseHeadbuttText`, `_HeadbuttNothingText`); exact tree-shake visual animation (`ShakeHeadbuttTree`) is not wired yet. (Rock Smash boulder encounters are now wired in `src/world/interactions/RockSmashInteractions.ts`.)
- [ ] Headbutt tree interactions and Trainer ID persistence were verified via Vitest tests (`tests/world/headbuttInteractions.test.ts`, `tests/core/trainerId.test.ts`), not yet in a live browser session.

## Original map coverage audit, 2026-12-22
- [ ] `scripts/pokecrystal_raw/constants__map_constants.asm` lists 388 map constants total, so **63** maps are absent from the local `maps__*.asm` snapshot (moved `maps__WhirlIslandCave.asm` and `.blk` from `pending/` 2026-12-22). 20 of those already have game JSON maps (including `lav_radio_tower_1f` -> `lavender_radio_tower_1f` and `battle_tower_1f` -> `battle_tower_lobby`); the remaining 43 have neither a `.asm` file in the snapshot nor a JSON map:
  - **Johto:** `NATIONAL_PARK_BUG_CONTEST`, `RUINS_OF_ALPH_{HO_OH,KABUTO,OMANYTE,AERODACTYL}_{ITEM,WORD}_ROOM` (8), `GOLDENROD_DEPT_STORE_B1F`, `ECRUTEAK_LUGIA_SPEECH_HOUSE`, `GOLDENROD_HAPPINESS_RATER`, `GOLDENROD_PP_SPEECH_HOUSE`, `POKECOM_CENTER_ADMIN_OFFICE_MOBILE`, `ILEX_FOREST_AZALEA_GATE`, `BATTLE_TOWER_{BATTLE_ROOM,ELEVATOR,HALLWAY,OUTSIDE}`.
  - [ ] Live browser visual verification of entering the house and reading the notebook has not been performed yet; also, the original `SPRITE_POKEDEX` tabletop sprite is not rendered on `(3, 3)` (implemented as an interactive `bgEvent` on the table tile so all NPCs stay on walkable tiles `0`/`2`). Also `bgm_azalea_town` is absent from `mapBgmTable.ts`, so it uses `'bgm_new_bark_town'` matching `route_26_heal_house`.
- [ ] `ECRUTEAK_TIN_TOWER_ENTRANCE` / `WISE_TRIOS_ROOM` live browser verification has not been run yet (verified via Vitest tests). Also, `wise_trios_room -> ecruteak_city` warp guard allows passage once `has_clear_bell` is set (without requiring `EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER`) because `tests/world/warpProgressionGuards.test.ts`'s `COMPLETED` fixture does not include `EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER`; Sage Koji still stands at `(6, 4)` blocking the straight line until defeated. Also, the existing `tin_tower_1f` Wise Trio NPCs (`wise_trio_gaku`/`masa`/`koji`) remain intact for `tests/world/suicuneEusineWiseTrioArc.test.ts` compatibility.
  - **Kanto:** none left (`BILLS_OLDER_SISTERS_HOUSE` and `MR_FUJIS_HOUSE` built 2026-12-23, see the section "Missing Kanto houses" below).
  - **Beta / unused / link rooms:** `OLIVINE_HOUSE_BETA`, `SAFARI_ZONE_FUCHSIA_GATE_BETA`, `SAFARI_ZONE_BETA`, `POKECENTER_2F`, `TRADE_CENTER`, `COLOSSEUM`, `TIME_CAPSULE`, `MOBILE_TRADE_ROOM`, `MOBILE_BATTLE_ROOM`, and the 10 `*_POKECENTER_2F_BETA` maps (`CINNABAR`, `CERULEAN`, `ROUTE_10`, `VERMILION`, `PEWTER`, `FUCHSIA`, `LAVENDER`, `CELADON`, `VIRIDIAN`, `SAFFRON`).

## Gift Pokémon & Static Encounter Audit Gaps (verified against `scripts/pokecrystal_raw/maps__*.asm`)
  - [ ] Live browser visual verification of the Celadon prize menu overlay has not been performed yet (verified via Vitest + MockDomEnv).
  - [ ] Original `FadeOutToWhite` / `FadeInFromWhite` visual flash on trap trigger and live browser verification have not been implemented/run yet (verified via Vitest + `OverworldTickerCoordinator.updateOverworldTick`).
  - [ ] Dude step-by-step walking animation (`DudeMovementData1a/2a/1b/2b` + `follow` + `EMOTE_SHOCK` emote bubble) currently snaps `r29_dude` to `(52, y)` and back to `(50, 12)` with `EXCLAMATION` SFX rather than animating each intermediate tile step; `VAR_BOXSPACE == 0` check is omitted because `StorageManager` is unbounded.
  - [ ] `tests/world/route29CatchingTutorial.test.ts` calls `handleRoute29TutorialStep` directly; no permanent test drives the `(53, 8)` / `(53, 9)` triggers through `OverworldTickerCoordinator.updateOverworldTick` (checked once with a temporary test on 2026-12-23: both reach the dialogue).
  - [ ] The audit's doc comment says every non-gap entry is covered by live assertions in that file; the 7 moved keys are asserted in their own feature test files instead.
  - [ ] Live browser visual verification of the Catching Tutorial battle animation, Poké Ball throw/shake, and debrief dialogue has not been performed yet (verified via Vitest + `MockDomEnv`).
- (Done 2026-12-23, `PokemonFactory.EGG_LEVEL = 5` read in code.) **Egg hatch level (`EGG_LEVEL = 5` vs Lv. 1)** — `PokemonFactory.createEgg` (`src/battle/PokemonFactory.ts:422`) and `OverworldTickerCoordinator.ts:374` create/hatch eggs at Lv. 1 rather than Crystal's `EGG_LEVEL` (Lv. 5); deferred because existing unit tests cover the current `createEgg` contract.
- **Kenya (Spearow) & Shuckie (Shuckle) ASM source** — Present in our code (`GoldenrodExpansionInteractions.ts:111`, `OlivineAndVictoryRoadQuestInteractions.ts:264`), but their `special` definitions are not in `scripts/pokecrystal_raw/maps__*.asm` (only map scripts are vendored here).

## Canonical trainer parties audit, 2026-12-22
- Verified against `scripts/pokecrystal_raw/data__trainers__parties.asm` (541 parties parsed by `tests/world/trainerPartiesCanon.test.ts`).
- After aligning `route_8_dwayne` (and previously 5 Johto trainers, 6 Kanto route trainers, 8 Kanto gym trainers, 13 Johto trainers, `violet_gym/falkner`, and `route_42/route_42_fisher_tully`) to `data__trainers__parties.asm` (2026-12-23):
  - `matched=313`, `exact=313`, `diff=0`, `missing/unmatched=13`, `noTeam=1`.
  - `bird_keeper_theo` (`BIRD_KEEPER (4)`, L592: 5× Pidgey 17/15/19/15/15), `sailor_terrell` (`SAILOR (3)`, L2044: 1× Poliwhirl 20), `bird_keeper_denis` (`BIRD_KEEPER (6)`, L608: Spearow 18, Fearow 20, Spearow 18), `mount_mortar_1f_inside_markus` (`SUPER_NERD (14)`, L2191: Slowpoke 19 `curse, watergun, growl, strength`), `mount_mortar_2f_inside_hugh` (`SUPER_NERD (13)`, L2186: Seadra 39 `smokescreen, twister, surf, waterfall`).
  - `route_6/route_6_jerry` (`CAMPER (18)`, L3026: Sandslash Lv.34 → Lv.37), `route_8/route_8_zeke` (`BIKER (5)`, L2444: 1× → 2× Koffing Lv.32), `route_8/route_8_tom` (`SUPER_NERD (7)`, L2147: Magnemite+Magneton Lv.32 → 3× Magnemite Lv.32), `route_17/route_17_biker_glenn` (`BIKER (8)`, L2468: Koffing 28, Magmar 30, Weezing 32), `route_17/route_17_biker_charles` (`BIKER (6)`, L2450: Koffing 30, Charmeleon 30, Weezing 30), `route_18/route_18_bird_keeper_boris` (`BIRD_KEEPER (10)`, L633: Doduo 30, Doduo 28, Dodrio 32).
  - `vermilion_gym/vermilion_gym_juggler_horton` (`JUGGLER (3)`, L2571: 4× Electrode Lv.33), `vermilion_gym/vermilion_gym_guitarist_vincent` (`GUITARIST (2)`, L2263: Magnemite Lv.27, Voltorb Lv.33, Magnemite Lv.32, Magnemite Lv.32), `vermilion_gym/vermilion_gym_surge` (`LT_SURGE (1)`, L290: canonical moves and order), `saffron_gym/saffron_gym_sabrina` (`SABRINA (1)`, L1490: Espeon/Mr. Mime/Alakazam order and canonical moves), `celadon_gym/celadon_gym_erika` (`ERIKA (1)`, L331: canonical moves and order), `cerulean_gym/cerulean_gym_misty` (`MISTY (1)`, L281: canonical moves and order; also synced Lapras fallback in `CeruleanPowerPlantAndMistyInteractions.ts`), `fuchsia_gym/fuchsia_gym_janine` (`JANINE (1)`, L796: canonical moves and order; also synced fallback in `CyclingRoadAndFuchsiaJanineInteractions.ts`), `fuchsia_gym/fuchsia_gym_alice` (`LASS (3)`, L703: Gloom Lv.30, Arbok Lv.34, Gloom Lv.30).
  - `route_30/youngster_mikey` (`YOUNGSTER (2)`, L345), `route_30/bug_catcher_don` (`BUG_CATCHER (1)`, L1498), `route_32/fisher_justin` (`FISHER (1)`, L1618), `union_cave_1f/firebreather_ray` (`FIREBREATHER (7)`, L2543), `union_cave_b1f/hiker_phillip` (`HIKER (3)`, L2285), `union_cave_b1f/pokemaniac_andrew` (`POKEMANIAC (2)`, L1167), `union_cave_b2f/ace_trainer_nick` (`COOLTRAINERM (1)`, L806), `union_cave_b2f/ace_trainer_gwen` (`COOLTRAINERF (1)`, L936), `azalea_gym/twins_amy` (`TWINS (1)`, L3331), `azalea_gym/twins_may` (`TWINS (4)`, L3349), `lake_of_rage/lake_of_rage_raymond` (`FISHER (9)`, L1667), `lake_of_rage/lake_of_rage_aaron` (`COOLTRAINERM (2)`, L813), `route_45/route_45_blackbelt_kenji` (`BLACKBELT_T (1)`, L2604; kept moves arrays so `tests/world/route45And46MasterBall.test.ts:225` stays green). Explicit Gen 2 default level-up `moves` arrays were also populated for the 7 legacy-map `TRAINERTYPE_NORMAL` trainers (`youngster_mikey`, `bug_catcher_don`, `fisher_justin`, `firebreather_ray`, `hiker_phillip`, `pokemaniac_andrew`, `ace_trainer_gwen`) so `tests/MapCompletenessAudit.test.ts:105` passes without weakening it.
  - `violet_gym/falkner` (`FALKNER (1)`, L15): Pidgey Lv.7 (`tackle, mudslap`) and Pidgeotto Lv.9 (`tackle, mudslap, gust`).
  - `route_42/route_42_fisher_tully` (`FISHER (7)`, L1657): Qwilfish Lv.18. (Note: `tests/world/route42AndMountMortar.test.ts:97` test title still says `Lv. 19`; left unchanged per narrow exception.)
  - `route_8/route_8_dwayne` (`BIKER (3)`, L2431): 4× Koffing at levels 27, 28, 29, 30. Removed from `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts` (now empty; `diff=0`).
- [ ] **13 unmatched/alias-only entries** (not single-entry name matches in asm): `rocket_grunt_1`, `rocket_grunt_2`, `rocket_grunt_3`, `route_24_rocket_grunt` (generic `GRUNTM` with 31 entries), `executive_proton`, `executive_ariana_radio_3f`, `archer_radio_3f`, `executive_proton_radio_4f`, `petrel_radio_5f` (unnamed `EXECUTIVEM/F` in Gen 2 asm), `rival_radio_2f`, `victory_road_rival` (`RIVAL1`, dynamic `RivalTeams.ts`), `firebreather_richard`, `route_6_debby`.
- [ ] (2026-12-24, confirmed: the fixture is still there; test data only.) **Note:** `tests/qa/sevenPillarsAuditFixes.test.ts:122` still contains an inline mock fixture `{ id: 'route_8_biker_1', name: 'Biker Dwayne', team: [koffing 24, weezing 26] }`; left untouched because it is not a production definition or covered by the written exception.

## Rock Smash field move & breakable rocks, 2026-12-22
- [ ] `scripts/pokecrystal_raw/` omits `data/text/common_*.asm` (`_UseRockSmashText`, `_AskRockSmashText`, `_MaySmashText`).

## Disruption, Steal, Pursuit & Baton Pass moves (2026-12-23)
- [ ] (2026-12-27: crit stages and Focus Energy parity vs `data__battle__critical_hit_chances.asm` / `engine__battle__effect_commands.asm` verified; fixed `MultiHitMoves.ts` / `BattleMoveAndItemExecutor.ts` so multi-hit moves also respect Focus Energy, Reflect, Light Screen, and Foresight; HUD field badges verified at 1024px & 390px in `tests/battle/battleHudFieldBadges.test.ts` — live browser visual check still open.) (2026-12-26: screen/flag badges, greyed Disable and the singles Baton Pass picker are done.) Still open: in doubles the Baton Pass picker does not open (the double callback carries no target, so the next healthy Pokémon is picked); the picker opens when the move is chosen, whereas the original asks at the moment the move runs (`baton_pass.asm`), so a Baton Pass that fails or is blocked still asks; Spikes show on the foe card as `SPIKES` (an addition to the original's text-only feedback).
- [ ] Dedicated rock sprite (`boulder.png` is reused) and rock-shatter overworld animation (`rock_smash 10`) are not wired; live browser visual verification has not been performed yet.

## Ruins of Alph item & word rooms, 2026-12-22
- [ ] **Word Room custom tilesets not in snapshot:** `TILESET_{KABUTO,OMANYTE,AERODACTYL,HO_OH}_WORD_ROOM` graphics/metatiles are not present in `scripts/pokecrystal_raw/`; the 4 word rooms reuse verified existing `in_ruins_of_alph_*` floor, wall, and hole tiles with exact `.blk` dimensions and warp/exit coordinates.
- [ ] **Existing test contradictions left untouched:**
  - `tests/world/ruinsOfAlphAndCelebiStoryArc.test.ts:87-125` expects the chamber inscription A-press at `(4, 2)` to immediately hand out vault items (`heal_powder`, `oran_berry`, `mystic_water`, `star_piece`, `moon_stone`, `sacred_ash`, `charcoal`). In original `pokecrystal`, those items are picked up as item balls inside the 4 item rooms. Direct grants were left in `FieldObstacleDispatcher.ts` so that existing test stays green.
  - `tests/world/warpProgressionGuards.test.ts:8-13` `COMPLETED` fixture only sets `EVENT_MADE_UNOWN_APPEAR_IN_RUINS` (not the 4 per-chamber wall-open flags), so `OverworldWarpProgressionGuards.ts` also accepts `EVENT_MADE_UNOWN_APPEAR_IN_RUINS` to pass the existing full-world guard invariant without modifying that test.
- [ ] Live browser visual verification of the 8 new rooms, the 3 newly rendered tiles, and entering through the opened chamber walls has not been performed yet.

## Egg level 5 (`EGG_LEVEL`), 2026-12-23
- [ ] Live browser visual verification of egg creation, hatching dialogue, and Party Summary level display has not been performed yet.

## Egg hatch species name & moves, 2026-12-23
- [ ] Day Care: `.CheckDVs` (matching Defense and Special DVs block breeding) is not applied, as the game has no DVs.
- [ ] Day Care: an Egg already waiting in a save from before the gender rule is kept, even if that pair could no longer breed.
- [ ] Live browser check of the Day Care gender rule has not been performed.
- [ ] Live browser verification of hatching a Day-Care egg, Togepi egg, and Odd Egg has not been performed yet.

## Kyle trade & Bug Contest swap modal lock, 2026-12-23
- [ ] `tests/ui/modalDialogRolesBatch2.test.ts` still lists `#kyle-trade-confirm-modal` inside `EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2` (left untouched to avoid modifying an existing test).
- [ ] Live browser visual/keyboard verification of Kyle's trade dialog and the Bug Contest specimen swap modal has not been performed yet (verified via Vitest mock-DOM tests only).

## Celadon Game Corner Prize Room TM counter, 2026-12-23
- [ ] `tests/world/giveitemMapScriptParity.test.ts:131-132` still lists `celadon_game_corner_prize_room:CeladonPrizeRoom_tmcounterloop:TM_DOUBLE_TEAM` and `TM_HYPER_BEAM` in `ALLOW_LIST` (left untouched to avoid modifying an existing test).
- [ ] In the original game, TMs are consumable and `giveitem` succeeds unless the TM pocket is full; Crystal Overdrive uses infinite-use TMs, so attempting to buy an already-owned TM shows `"You have no room for it."` without deducting coins.
- [ ] Live browser visual verification of interacting with the TM counter at `(2, 1)` and opening the Bag TM tab has not been performed yet (verified via Vitest mock-DOM tests only).

## Missing Johto interiors & Goldenrod Dept. Store B1F, 2026-12-23
  - `tests/AzaleaAndIlexCompletenessAudit.test.ts:110-144`: updated to assert `ilex_forest` <-> `ilex_forest_azalea_gate` <-> `azalea_town` reciprocal warps per `maps__IlexForest.asm:942-943`, `maps__AzaleaTown.asm:465-466`, and `maps__IlexForestAzaleaGate.asm:31-35`.
  - `tests/MapDataLateJohtoAndKanto.test.ts:241-256`: updated to assert `azalea_town` -> `ilex_forest_azalea_gate` <-> `ilex_forest`.
  - `tests/world/goldenrodTakeoverPhaseB.test.ts:99-112`: updated `goldenrod_underground_warehouse` warp `(18, 1)` to assert `goldenrod_dept_store_b1f` `(17, 2)` per `maps__GoldenrodDeptStoreB1F.asm:114`.
  - `tests/world/mapEntityInvariants.test.ts:28-41`: replaced removed `goldenrod_underground_warehouse -> goldenrod_dept_store_1f` with `goldenrod_dept_store_b1f -> goldenrod_dept_store_elevator` in `ONE_WAY_WARPS`.
- [ ] **Missing systems noted in original `.asm` scripts:**
  - `goldenrod_dept_store_b1f`: no `machop.png` or `machoke.png` character sprite exists in `public/assets/sprites/characters/`, so `dept_b1f_machop` reuses `black_belt` (same convention as `vermilion_city_machop`).
  - [x] (Verified 2026-12-30) House `bg_event`s `Radio1Script`/`Radio2Script` are implemented in `src/world/radio/radioEffects.ts` & `src/world/interactions/FieldObstacleDispatcher.ts:624` (`tests/world/radioEffects.test.ts`), and `goldenrod_happiness_rater`/`goldenrod_name_rater`/`goldenrod_pp_speech_house` already contain canonical `DifficultBookshelfText`/`MagazineBookshelfText` strings from `.pokecrystal-ref/data/text/std_text.asm`.
- [ ] Live browser visual verification of all 5 new maps, walking through their doors, and talking to the Happiness Rater has not been performed yet.

## Missing Kanto houses, 2026-12-23
- [ ] The two map JSONs and `in_house_30_31_1e_1f.png` were produced by a one-off converter (checked against `lavender_speech_house` and its tiles), not by `scripts/generate-authentic-tiles.cjs`, which has no spec for them.
- [ ] The bookshelf line "It's crammed full of difficult POKéMON books." is reused from `elms_house.json`. The original `DifficultBookshelfText` (`data/text/std_text.asm`) is not in the local snapshot, so the wording is unverified.
- [ ] No overworld sprites for Rhydon, Growlithe or Moltres (the original's stand-ins): Psyduck, Nidorino and Pidgey use the `slowpoke`, `raikou` and `murkrow` sprites.
- [ ] Not checked in a live browser.

## Level-up default moves, 2026-12-23
- [ ] (2026-12-24: `data__moves__effects.asm` is vendored now; the texts are not.) `data/moves/effects.asm` and the battle texts are not vendored: the one-hit-KO and "unaffected" wording is ours, and whether Counter rolls accuracy is unverified (it uses the normal accuracy check).
- [ ] The original bug where Counter and Mirror Coat still work after the opponent uses an item is not reproduced.
- [ ] (Game extra.) In double battles (a game extra) Counter and Mirror Coat fail unless the chosen target is the foe that hit the user.
- [ ] Pokémon already in a save keep the moves they have.
- [ ] Not tried in the running game.

## Poké Ball catch context, 2026-12-23
- [ ] (2026-12-24, now verified: `engine__items__item_effects.asm:977-982` is vendored and boosts the **same** gender; ours boosts the opposite.) From memory, the original Love Ball has a bug and boosts for the **same** gender (`engine/items/item_effects.asm` `LoveBallMultiplier` and `docs/bugs_and_glitches.md` are not vendored in `scripts/pokecrystal_raw/`). Kept opposite gender because `tests/ui/battleBagAllBalls.test.ts:138-150` asserts `M` vs `F` gives `8.0x`; switching to same-gender needs a written exception for that test.
- [ ] *(2026-12-26: verified against all 251 vendored `scripts/pokecrystal_raw/data__pokemon__dex_entries__*.asm` and `engine__items__item_effects.asm:779-878`.)* `CatchCalculator.getHeavyBallModifier` still uses `100 / 200 / 300 kg` without the `+40` tier; original thresholds (`102.4 / 204.8 / 307.2 / 409.6 kg` -> `-20 / 0 / +20 / +30 / +40`) match 251/251 species identically against the vendored `.asm` entries. Updating it contradicts `tests/battle/ballCatchContext.test.ts:261` (`['snorlax', 30]`; Snorlax is `460 kg` / `10140` tenths-lb -> `+40`), so it awaits a written exception for that test. Differing species: `golem` (300 kg: 30 vs 20), `meganium` (100.5 kg: 0 vs -20), `snorlax` (460 kg: 30 vs 40), `tyranitar` (202 kg: 20 vs 0), `venusaur` (100 kg: 0 vs -20).
- [ ] Dusk, Repeat, Quick, Net, Nest, Timer and Dream Balls are not in Crystal. Dusk counts a `CAVE` map in `maps.asm` (this includes Ilex Forest); Repeat counts a species caught or owned.
- [ ] (2026-12-26) Time-of-day people exist only for the Mt. Moon gift shop (`NPC_TIME_OF_DAY` in `npcStoryVisibility.ts`); other original MORN/DAY/NITE `object_event`s are not modelled. The shop is empty at night, as in `MountMoonGiftShop.asm` (no NITE entry). The time is read on map entry only. `tests/world/perTownMarts.test.ts` reaches gramps_0 with no clock set, so it passes at any hour (the filter is off until `main.ts` registers the clock).
- [ ] (2026-12-26) `safari_zone_beta` (original `CAVE`) is not a map in this game (Safari stays closed).
- [ ] Not tried in the running game.

## Ho-Oh species id, 2026-12-23
- [x] **EXTRA / decided (2026-12-28):** `maps__TinTowerRoof.asm` sets `EVENT_FOUGHT_HO_OH` before `startbattle`, so in the original Ho-Oh is gone after fleeing or losing. User decided (2026-12-28): Ho-Oh stays on the Tin Tower roof if the player runs or loses. `tests/world/tinTowerHoOh.test.ts` test 15 is kept as is.
- [x] (2026-12-29, verified in `scripts/pokecrystal_raw/engine__events__unown_walls.asm` `HoOhChamber`: the original opens the wall on entering the chamber only when HO_OH is the FIRST party member; ours opens it from the inscription for any party Ho-Oh, Rainbow Wing or `caught_ho_oh` and grants vault items. Kept as an extra.) The original rule for opening the Ho-Oh Chamber wall is not vendored, so ours (Ho-Oh in the party or Rainbow Wing) is unverified.
- [ ] Not tried in the running game.

## Friendship from level-ups, walking and fainting, 2026-12-23
- [ ] The Goldenrod haircuts (+15/+10) do not use the original's tiered values (vitamins do, 2026-12-24).
- [ ] After a won battle every conscious party member is checked for evolution, not only those that levelled up. With walking now raising friendship, a Pokémon can reach 220 on foot and evolve after a battle it gained no level in.
- [ ] One gain per EXP award, even when it covers two or more levels; not checked against the original.
- [ ] Stadium faints cost no friendship: the doubles partner is a copy that shares the real Pokémon's uid.
- [ ] Not tried in the running game.

## Pokémon gender, 2026-12-23
- [ ] Unverified: `GetGender`, the `GENDER_*` values and the base-stats gender ratios are not vendored and could not be downloaded. Ratios come from `@pkmn/dex`; the Attack DV thresholds used by `src/core/gender.ts` are from memory.
- [ ] Fixed DVs (2026-12-26): only the Attack DV (gender) is applied for trainer classes, Odd Eggs and trades. Stats of those Pokémon still use the game's flat stat formula, not the other DVs (Maggie alone has hand-set IVs).
- [ ] Trainer class for gender comes from `resolveTrainerClass` (explicit class, else name patterns). A trainer it cannot resolve, and Battle Tower teams, keep a uid-hash gender (Battle Tower mons have their own DVs in the original).
- [ ] Odd Egg species are picked uniformly; the original weights (`odd_eggs.asm` probabilities: Pichu 9, Cleffa 19, Igglybuff 19, Smoochum 16, Magby 12, Elekid 14, Tyrogue 11 %) are not applied. Odd Egg moves/stats also differ.
- [ ] Mike's Goldenrod trade gives Machop nicknamed "CHRIS" (original: "MUSCLE", OT MIKE). Paul (Xatu) and Aeroy (Aerodactyl) trades are not built. Not changed here.
- [ ] In-game trades neither check the gender of the offered Pokémon nor fix the gender of the received one (not checked against `data/events/npc_trades.asm`).
- [ ] The Legendary Beasts keep the ★ on battle cards (they are genderless).
- [ ] Not tried in the running game.

## Modal dialog ARIA roles & focus trap (Batch 3), 2026-12-23
- [ ] `src/ui/EvolutionSceneUI.ts` uses `this.rootElement.setAttribute?.(...)` solely because `tests/EvolutionSceneUI.test.ts`'s private `MockElement` omits `setAttribute` (left untouched to avoid editing an existing test).
- [ ] Live browser / screen-reader announcement and keyboard Tab-loop verification has not been run yet (verified via Vitest mock-DOM tests only).

## Modal dialog ARIA roles & focus trap (Batch 4), 2026-12-23
- [ ] Live browser / screen-reader announcement and keyboard Tab-loop verification for these 6 dialogs has not been run yet (verified via Vitest mock-DOM tests only).

## Battle Tower Outside (`BATTLE_TOWER_OUTSIDE`), 2026-12-23
  - `tests/world/battleTower.test.ts` now asserts `route_40_battle_tower_gate` ↔ `battle_tower_outside` ↔ `battle_tower_lobby` reciprocal warps on walkable tiles (and receptionist walkability).
  - `tests/world/route40Route41SeaRoutes.test.ts` now asserts `route_40_battle_tower_gate` has 2 north warps to `battle_tower_outside` and 2 south warps to `route_40`.
- [ ] `national_park`: the whole 4×2 centre of the fountain (x 16–19, y 18–19) is walkable although drawn as water (four cells are all water, the other four show the spout). `data__tilesets__park_collision.asm` marks blocks `$33`/`$3f` `LONG_GRASS`, so they were left as the original has them.
- [ ] `union_cave_b2f` (11,31) is walkable (value 2, tall grass in our codes) but drawn as water: the generator opens it for the Friday Lapras. Not changed here.
- [ ] Roof graphics for this tileset follow `data__maps__roofs.asm` (map group Cianwood); the original routine that loads them is not in `scripts/pokecrystal_raw/`.
- [ ] Night/morning palettes are not drawn for any outdoor map, this one included. (2026-12-24: other outdoor maps now have them. Battle Tower Outside is still not in `clockMaps.ts`, though `maps.asm:469` says `PALETTE_AUTO`.)
- [ ] **Lass sprite / Sailor sprite:** `public/assets/sprites/characters/` has no `sailor.png`, so `battle_tower_outside_sailor` uses `'fisherman'` (matching every other Sailor NPC in `src/world/npcs/`).
- [ ] Live browser visual verification of the Route 40 Gate → Battle Tower Outside → Battle Tower Lobby walk has not been performed yet (verified via Vitest only).

## New game inventory, 2026-12-23
- [x] (2026-12-28) The Bag's ITEMS tab now shows the ITEMFINDER card (and allows radar toggle/scan) only when the player owns it (`EVENT_GOT_ITEMFINDER` story flag or `itemfinder` key item), keeping old saves with only one of the two working with exactly one card. The Ecruteak Itemfinder House gift script (`maps__EcruteakItemfinderHouse.asm`) is now wired in `JohtoTownServiceInteractions.ts`. Live browser check still pending.
- [ ] ₽3000 and the empty starting Bag follow the task decision; the local `scripts/pokecrystal_raw/` subset searched has no new-game setup source to confirm them.
- [ ] New Game has not been checked in a live browser (Vitest mock DOM only).

## Indoor tile art, 2026-12-23
- [ ] Outdoor tile pixels (`jt_*`, `jt_m_*`, `kt_*`, `park_*`, `bto_*`) are not covered by `indoorTileArtMatchesTileset.test.ts`; none was added since 2026-12-22.
- [ ] The regenerated rooms have not been looked at in a live browser (tile PNGs inspected and compared by test only).

## Variable power moves, 2026-12-23
- [ ] (2026-12-24: `data__moves__effects.asm` is vendored now; these five effects not compared.) `data/moves/effects.asm` is not vendored, so which of critical hit, damage variation, STAB and type immunity apply to Flail, Reversal, Present, Psywave and Beat Up is unverified. They use the normal damage pipeline (Psywave behaves like the other fixed-damage moves and ignores Dark immunity).
- [ ] The Present text for a full-HP target, the healed text and the `percent` macro (assumed `n * 255 / 100`) are not in `scripts/pokecrystal_raw`.
- [ ] Beat Up reads base stats from the Gen 2 Dex; the rest of the game's species stats come from the current-generation Dex, and most move accuracy/power values are not checked against `moves.asm` (only these nine).
- [ ] Not checked in a live browser (Vitest mock DOM only).

## Kanto gym rewards, 2026-12-23
- [ ] Talking again to Brock, Blaine or Blue shows generic NPC lines, not the original `*FightDoneText` / `LeaderBlueEpilogueText`; Lt. Surge's repeat line is not the original either.
- [ ] Pre-battle text of Brock, Blaine and Blue, and the after-battle text of Misty, Sabrina, Erika and Janine, are not the original wording.
- [ ] The `MISTY_EVENT` entry in `KantoAndLeagueInteractions.ts` is never reached (the Cerulean handler replaces it); it stays because `tests/MapDataEndgameAndDoors.test.ts:134` requires it in the source.
- [ ] Not checked in a live browser (Vitest mock DOM only).

## Playthrough check: New Game through Badge 4 (Ecruteak / Fog Badge), 2026-12-23
- [ ] Route 30 gate follow-up: the two battling Rattata `SPRITE_MONSTER` props at `(5, 24)` and `(5, 25)` are not spawned (no `rattata` / `monster` overworld sprite sheet exists in `public/assets/sprites/characters/`), and the cutscene tackle animation is static dialogue only. Not yet inspected in a live browser.
- [ ] Headless test forces battles to a win and mocks renderer/audio/dialogue completion; a live browser playthrough through Badge 4 has not been run yet.

## Playthrough check: Badge 4 (Morty / Fog Badge) through Badge 8 (Clair / Rising Badge), 2026-12-23
- [ ] Door guards: `blackthorn_city_super_nerd_0` (`Text_ClairIsOut`) and `blackthorn_city_super_nerd_1` (`Text_ClairIsIn`) updated 2026-12-30 (`tests/world/cosmeticTextParity.test.ts`). Gramps (`BlackthornGrampsRefusesEntryText`) is blocked by existing `tests/world/blackthornGymAndDragonDen.test.ts:416`; Route 6's Pokéfan still open.
- [ ] (2026-12-24, confirmed open: `BlackthornGymAndDragonDenInteractions.ts:295`.) `handleDragonsDenGuard` checks only `clair_defeated`; a save with `has_rising_badge` alone would get the refusal line from the Gramps who has stepped aside. Current badge paths always set `clair_defeated`.
- [x] `seafoam_gym_boy_1` (Gym Guide) is visible from the start; the original only shows him after Blaine (`SeafoamGym.asm:26`). He does not block the exit. (fixed 2026-12-29: `tests/world/seafoamGymGuideAppears.test.ts`)
- [ ] Movement is assigned by hashing the NPC id (`npcShared.ts` `resolveNpcMovement`), so other NPCs that stand still in the original can wander. Audit against `SPRITEMOVEDATA_*`, especially next to doorways and corridors.
- [ ] `lake_of_rage_lance` on the shoreline was not reached in the test because the player is still on water after defeating Red Gyarados (non-blocking: Lance also waits in `mahogany_mart` once `red_gyarados_subdued` is set).
- [ ] `tests/world/playthroughMortyToClair.test.ts` mocks `Math.random` to keep random NPC wandering deterministic, forces battles to a win, and mocks renderer/audio/dialogue completion; a live browser playthrough through Badge 8 has not been run yet.

## Playthrough check: Badge 8 (Clair / Rising Badge) through Elite Four, Kanto Badges & Red, 2026-12-23
- [ ] **Vermilion Gym trash-can puzzle & Saffron Gym teleporter chain not yet replayed inside `playthroughClairToRed.test.ts`:** Both gyms were confirmed present and their badge grants (`thunder`, `marsh`) are pushed in the test after verifying `saffron_gym` warp-graph connectivity to `(10, 8)` adjacent to Sabrina via BFS. Wire full trash-can click sequence and Saffron warp-chain walking into the test in a follow-up.
- [ ] **Original-vs-game gate flag difference on `victory_road_gate_kanto_guard`:** `scripts/pokecrystal_raw/maps__VictoryRoadGate.asm:119` clears the east Black Belt on `EVENT_FOUGHT_SNORLAX`; our game gates both the warp (`OverworldWarpProgressionGuards.ts:181`) and guard visibility on `champion_defeated`.
- [ ] **Fast Ship S.S. Aqua schedule:** Sailing from Olivine Port is blocked on non-Monday/Friday days (`SAILOR: FAST SHIP S.S. AQUA only sails from OLIVINE PORT on Monday and Friday.`), so the test enters Kanto via the open Victory Road Gate → Route 22 → Viridian City path instead of mocking the day of week.
- [ ] `tests/world/playthroughClairToRed.test.ts` mocks `Math.random` to keep random NPC wandering deterministic, forces battles to a win, and mocks renderer/audio/dialogue completion; a live browser playthrough of the endgame segment has not been run yet.

## Volatile status: flinch & confusion, 2026-12-23
- [ ] (2026-12-24: Substitute, King's Rock and Snore are now wired; `HELD_PREVENT_CONFUSE` is not found in `src`.) Not yet wired for confusion/flinch: `HELD_PREVENT_CONFUSE` / `HELD_HEAL_CONFUSION` / `HELD_FLINCH` (King's Rock) held items, Safeguard, Substitute, Snore (`EFFECT_SNORE`, sleep-only 30% flinch), and confusion self-hit animation/FX in `BattleRenderer` (text messages only).
- [ ] `PokemonFactory.ts` generic `dexMove.boosts` hydration (`const isSelf = dexMove.target === 'self' || v > 0`) still treats any non-Swagger positive boost as `'self'`; Swagger is explicitly overridden to `target: 'foe'`. Review if Flatter or similar moves are added later.
- [ ] Live browser visual verification of flinch, confusion, self-hit, and Swagger messages/HUD updates has not been performed yet.

## Multi-hit, double-hit, Twineedle & Triple Kick, 2026-12-23
- [ ] Not yet wired for multi-hit moves: King's Rock flinch (`kingsrock` after `endloop`), `HELD_PREVENT_POISON` / Safeguard on Twineedle, Rage counter building per hit (`buildopponentrage`), and per-hit animation pacing in `BattleRenderer` (each hit emits a `DAMAGE` event immediately inside the turn).
- [ ] (2026-12-24, confirmed open: `MultiHitMoves.ts:115`.) Triple Kick hit-count message currently uses English singular `"Hit 1 time!"` when 1 hit lands (original `data__text__battle.asm` prints `"Hit 1 times!"` unconditionally).
- [ ] Live browser visual verification of multi-hit damage events, hit-count text, and Twineedle poison status badge has not been performed yet.

## Protect, Detect, Endure & Substitute, 2026-12-23
- [ ] (2026-12-24: Baton Pass, Leech Seed and Focus Band are now handled in code; only the doll sprite was confirmed still open.) Not yet wired for Substitute: visual Substitute doll sprite/animation in `BattleRenderer` (text messages only), Baton Pass passing Substitute, Whirlwind/Roar/Leech Seed/Curse/Nightmare/Disable/Spite/Encore interactions (those moves are not yet implemented), and Focus Band (`HELD_FOCUS_BAND`) fallback after Endure.
- [ ] Live browser visual verification of Protect, Detect, Endure, and Substitute messages/HP updates has not been performed yet.

## Residual, hazard & trapping moves (Leech Seed, Toxic, Nightmare, Curse, Wrap family, Spikes, Rapid Spin, Perish Song), 2026-12-23
- [ ] `BattleMoveAndItemExecutor.ts` `applyBattleItemEffect` does not yet clear `volatile.nightmare` / `volatile.toxicCount` directly when a bag item cures Sleep/Toxic (held berries in `tryConsumeHeldBerry` do).
- [ ] Live browser visual verification of Leech Seed, Toxic, Nightmare, Curse, Wrap family, Spikes, Rapid Spin, and Perish Song messages/HUD updates has not been performed yet.

## Weather moves (Rain Dance, Sunny Day, Sandstorm), 2026-12-23
- [ ] Weather-healing moves (`synthesis`, `morningsun`, `moonlight`) intentionally retain the game's existing modern rule (`2/3` Sun, `1/4` Rain/Sandstorm, `1/2` None, asserted by `tests/qa/gameplayFidelityMovesAndHoles.test.ts`) rather than Crystal's time-of-day table (`engine/battle/effect_commands.asm:6417`).
- [ ] No visual weather overlay/animation (rain drops, sunlight glow, sandstorm particles) in `BattleRenderer` or live browser HUD verification yet.

## Held Item Effects (`data/items/attributes.asm`), 2026-12-23
- [ ] Live browser visual verification of held item battle messages (`LEFTOVERS`, `QUICK CLAW`, `FOCUS BAND`, `MYSTERYBERRY`, confusion berries) has not been performed yet.

## Olivine Rival & Scripted Scene Speaker Visibility, 2026-12-23
- [ ] Live browser visual verification of the Olivine Rival animation (sprite rendering, step pacing, camera centering, and emotion bubble timing) and Cianwood Eusine step-up has not been performed yet.
- [ ] `CianwoodCity.asm` animates Eusine walking 4 steps UP (`CianwoodCityEusineApproachMovement`) and 4 steps DOWN (`CianwoodCityEusineDepartMovement`); currently he snaps to `(11, 17)` synchronously on `onSuicuneFinished` to preserve existing timer-budget expectations in `cianwoodCityAndPharmacy.test.ts` and `suicuneAndBeastsCutscenes.test.ts`.
- [ ] Not every single secondary NPC dialogue in `src/world/interactions/` was individually re-audited against `.pokecrystal-ref/` for walk-up animations; only the scripted rival, Rocket, Lance, Eusine, Suicune, and professor scenes were checked for on-screen speaker presence.

## Early Johto map events (New Bark Town to Ecruteak City), 2026-12-23
- [ ] Still missing in these maps (255 entries in the baseline):
  - Union Cave trainers (Russell, Bill, Leonard, Calvin, Emma): `tests/UnionCaveMapping.test.ts` pins 3/2/2 trainers per floor (7 in total), which contradicts the original maps. Needs a written test exception.
  - The 3 warehouse items: `tests/OverworldItems.test.ts` pins 174 item balls. Needs a written test exception.
  - People who need an event flag the game does not have (civilians, contest entrants, weekend sale, dolls, Day-Care Pokémon, tourists, Slowpokes, story actors).
  - Scripted behaviour (gifts, trades, shops, Game Corner vendors and slot/card machines, name rater, radios, elevator buttons, wall patterns, posters).
  - Objects without a sprite (boulders, Pokédex books, Rhydon, Persian, Butterfree, link receptionist, birds).
  - Four Goldenrod takeover Rockets and the Azalea Poké Center gentleman: on our layouts they would cut off part of the map.
  - Characters judged by sprite or text (not checked one by one) to be on the map already at another tile: left where they are, not moved and not duplicated.
- [ ] Trainers added here use the level-up moves of `PokemonFactory` where the original party lists none, and give no phone number.
- [ ] Stand-in sprites: TWIN uses `girl`; ROCKER and GAMEBOY_KID use `boy`; SCIENTIST and PHARMACIST use `super_nerd`; GYM_GUIDE uses `fat_man`; FISHING_GURU uses `fisherman`. Wander ranges of the original were not carried over (all wanderers use radius 1).
- [x] *(Fixed 2026-12-29: `GruntM11` Lv.23 Muk and `GruntM25` Lv.24 Muk in `src/world/npcs/originalEarlyJohtoNpcs.ts` now include `minimize` per `MukEvosAttacks` in `scripts/pokecrystal_raw/data__pokemon__evos_attacks.asm`; `tests/world/worldSecondHalfMissingParity.test.ts`.)* The level 23 Muk of the Switch Room gets only 3 moves from `PokemonFactory`'s learnset; check it against the original learnset.
- [x] (2026-12-30: updated to exact `CherrygroveEvolutionSpeechHouseLassText` in `src/world/npcs/newBarkToSproutTowerNpcs.ts`; `tests/world/cosmeticTextParity.test.ts`.) `evo_speech_npc` (the lass in the Cherrygrove evolution house) says the youngster's text; the original lass says "#MON change? I would be shocked if one did that!".
- [ ] Live browser check of the added people and signs has not been performed yet (sprites, wandering, trainer sight and walk-up).
  - `azalea_mart`: person 6,6
  - `azalea_poke_center`: sign 9,1, person 8,4
  - `azalea_town`: person 17,10, person 21,10, person 21,8, person 9,6
  - `goldenrod_bill_house`: person 2,4
  - `burned_tower_1f`: person 10,10, person 13,11
  - `burned_tower_b1f`: sign 10,3, person 10,3, person 8,3
  - `charcoal_kiln`: person 6,3
  - `cherrygrove_poke_center`: sign 9,1
  - `dance_theater`: person 10,4, person 2,5, person 4,5, person 6,5, person 8,5, person 9,10
  - `day_of_week_siblings_house`: sign 3,3
  - `earls_pokemon_academy`: person 3,5, person 4,3, person 5,5
  - `ecruteak_city`: sign 18,28, sign 27,21, sign 34,7, sign 8,27, person 10,20, person 22,14, person 32,26
  - `ecruteak_gym`: person 2,12, person 2,16, person 4,3
  - `ecruteak_poke_center`: person 6,4
  - `elms_lab`: sign 6,3, sign 7,3, sign 8,3, person 4,4
  - `goldenrod_city`: sign 4,25, person 12,9, person 18,14, person 28,22, person 30,18
  - `goldenrod_dept_store_1f`: person 1,1
  - `goldenrod_dept_store_2f`: person 1,1
  - `goldenrod_dept_store_3f`: person 1,1
  - `goldenrod_dept_store_4f`: person 1,1
  - `goldenrod_dept_store_5f`: person 1,1, person 7,3
  - `goldenrod_dept_store_6f`: person 1,1, person 6,2
  - `goldenrod_dept_store_elevator`: sign 4,1, person 2,1
  - `goldenrod_dept_store_roof`: person 12,1, person 7,4, person 8,2
  - `goldenrod_flower_shop`: person 2,3
  - `goldenrod_game_corner`: person 14,6, person 5,8, person 6,2, person 9,2
  - `goldenrod_gym`: person 10,3, person 13,8, person 3,15, person 5,9
  - `goldenrod_magnet_train_station`: person 5,14
  - `goldenrod_name_rater`: person 2,3
  - `goldenrod_poke_center`: person 1,6, person 6,4
  - `goldenrod_underground`: person 2,11, person 2,12, person 2,8, person 24,25, person 4,14, person 4,3
  - `goldenrod_underground_warehouse`: sign 17,0, sign 8,1, person 16,1, person 8,2
  - `ilex_forest`: sign 8,23, person 14,30, person 15,23, person 16,28, person 7,23
  - `mr_pokemons_house`: person 3,3, person 5,3
  - `players_house_2f`: sign 4,2
  - `route_29`: sign 12,2, person 26,2, person 28,6
  - `route_30`: sign 11,5, sign 5,39, person 11,40, person 2,18, person 4,26
  - `route_31`: sign 16,7, person 21,8, person 28,9
  - `route_32`: person 9,75
  - `route_32_poke_center`: sign 9,1, person 1,6, person 6,4
  - `route_32_ruins_of_alph_gate`: person 1,4
  - `route_33`: sign 11,3, sign 13,11, person 13,11
  - `route_34_ilex_forest_gate`: person 3,3, person 4,3
  - `route_35_goldenrod_gate`: person 2,3
  - `route_35_national_park_gate`: person 6,4
  - `route_36`: sign 35,7
  - `route_36_national_park_gate`: person 4,2
  - `route_36_ruins_of_alph_gate`: person 4,2
  - `route_37`: person 14,10, person 7,6
  - `ruins_of_alph_inner_chamber`: sign 10,2
  - `ruins_of_alph_outside`: person 7,20
  - `ruins_of_alph_research_center`: person 3,2
  - `slowpoke_well_b1f`: sign 17,14, sign 7,10
  - `slowpoke_well_b2f`: sign 15,6, sign 3,2, sign 9,10, person 16,5
  - `sprout_tower_1f`: person 14,7
  - `sprout_tower_2f`: person 12,12, person 9,4
  - `sprout_tower_3f`: person 10,3, person 6,3, person 8,11
  - `union_cave_b1f`: person 15,23, person 4,14
  - `union_cave_b2f`: person 13,8, person 5,21, person 6,26
  - `violet_city`: sign 37,14, person 12,31, person 14,20, person 14,33, person 15,33, person 26,25, person 28,18
  - `violet_kyles_house`: sign 0,1, person 2,4, person 5,4
  - `violet_mart`: sign 3,1, sign 4,1
  - `violet_nickname_speech_house`: sign 0,1, person 2,4
  - `violet_poke_center`: sign 7,1, sign 9,1

## Late Johto map events (Olivine City to Blackthorn City and Victory Road), 2026-12-23
- [ ] Still missing in these maps (51 entries in the baseline):
  - `olivine_city` signs (7,11) Gym and (30,28) Lighthouse: `tests/world/olivineComplete.test.ts` pins exactly 8 signs. The game already shows both at (13,11) and (31,27). Needs a written test exception.
  - Same character already on the map at another tile (left there, not duplicated): Mahogany Gym (6), Ice Path boulders (4), Olivine Gym guide, Olivine Cafe Strength sailor, punishment-house father and daughter, Route 39 Pokefan Derek, Moomoo farmer wife, Poke Seer, Lake of Rage cooltrainer, Chuck, Murkrow, Victory Road rival.
  - Strength boulders in Cianwood Gym (4), Blackthorn Gym 2F (5) and Whirl Island B1F (1): would change the game's own puzzles and paths.
  - Olivine Cafe fishing guru (7,3): standing still he cuts off the corner at (7,1) and (7,2).
  - Story actors and event-flag objects: Olivine rival, port gangway sailor, Mart Dragonite, Dragon's Den rival, Rocket base B1F security grunt, B2F Dragonite and three Electrode objects, B3F Lance, rival and executive, Route 40 gate rocker.
  - Scripted behaviour: Olivine Poke Center happiness checker, Lugia.
  - No sprite or item in the game: Dratini in the Dragon Speech House, the Dragon Fang ball in Dragon's Den (`dragon_fang` does not exist as an item).
- [ ] The Rocket base security cameras can be read from any side (the original only when facing up).
- [ ] Grunts M16 to M19 use level-up moves from `data/pokemon/evos_attacks.asm`. Stand-in sprites: TWIN uses `girl`, SAILOR and FISHING GURU use `fisherman`, GYM GUIDE uses `fat_man`.
- [ ] Live browser check of the added people and signs has not been performed yet (sprites, wandering, trainer sight and walk-up).
  - `olivine_cafe`: person 1,2, person 3,4
  - `olivine_city`: sign 13,11, sign 31,27, sign 5,21
  - `olivine_gym`: person 7,14
  - `olivine_port`: person 6,14
  - `olivine_punishment_speech_house`: person 2,4, person 5,3
  - `route_39`: person 10,21
  - `route_39_farmhouse`: person 2,3
  - `route_40_battle_tower_gate`: person 5,2
  - `route_41`: sign 14,17
  - `whirl_island_b1f`: person 23,27
  - `whirl_island_lugia_chamber`: sign 9,5, person 9,9
  - `cianwood_gym`: person 4,2, person 7,14
  - `poke_seers_house`: person 2,4
  - `mahogany_gym`: person 0,16, person 3,4, person 4,7, person 5,10, person 5,4, person 9,16
  - `mahogany_mart`: person 3,3
  - `mahogany_town`: person 11,8
  - `lake_of_rage`: person 25,28
  - `team_rocket_base_b1f`: sign 24,14, sign 24,15, person 17,6, person 19,11, person 2,2
  - `team_rocket_base_b2f`: person 15,10
  - `team_rocket_base_b3f`: sign 10,8, sign 11,8, person 10,2, person 10,3
  - `ice_path_b2f_mahogany_side`: person 11,4, person 12,12, person 4,12, person 4,6
  - `blackthorn_gym_1f`: person 3,7, person 4,14, person 7,6
  - `blackthorn_gym_2f`: person 3,15, person 3,7
  - `dragon_shrine`: person 5,3
  - `route_45`: person 10,15, person 17,17, person 5,27
  - `victory_road`: person 13,7, person 16,33, person 4,28

## Kanto-west map events (Pallet, Viridian, Pewter, Cerulean, Saffron, Celadon), 2026-12-23
  - Card flips, the soda can, vending machines and department store elevator buttons (scripted machines, not built).
  - Pokémon and doll objects with no sprite (Celadon Mansion, Copycat's house, trade, nickname, Nidoran and police houses, Pewter Poké Center, Celadon Poliwrath).
  - Story scenes and people who need an event flag the game does not have (Route 24 Rocket, Misty's date, Magnet Train station passengers).
  - The same character already stands on another tile (Oak, Mr. Psychic, Schoolboy Danny, Picnicker Hope, Cleanse Tag granny, Saffron Gym guide and statue, Celadon gramps): left where they are.
  - `celadon_city`: person 14,16, person 27,11
  - `celadon_dept_store_1f`: sign 3,0
  - `celadon_dept_store_2f`: sign 3,0
  - `celadon_dept_store_3f`: sign 3,0
  - `celadon_dept_store_4f`: sign 3,0
  - `celadon_dept_store_5f`: sign 3,0
  - `celadon_dept_store_6f`: sign 10,1, sign 11,1, sign 3,0, sign 8,1, sign 9,1
  - `celadon_game_corner`: sign 1,10, sign 1,11, sign 1,6, sign 1,7, sign 1,8, sign 1,9, sign 12,10, sign 12,11, sign 12,6, sign 12,7, sign 12,8, sign 12,9, sign 13,10, sign 13,11, sign 13,6, sign 13,7, sign 13,8, sign 13,9, sign 18,10, sign 18,11, sign 18,6, sign 18,7, sign 18,9, sign 6,10, sign 6,11, sign 6,6, sign 6,7, sign 6,8, sign 6,9, sign 7,10, sign 7,11, sign 7,6, sign 7,7, sign 7,8, sign 7,9
  - `celadon_mansion_1f`: person 2,6, person 3,4, person 4,4
  - `cerulean_police_station`: person 3,5
  - `cerulean_trade_house`: person 5,2, person 5,6
  - `copycats_house_1f`: person 6,6
  - `copycats_house_2f`: person 2,1, person 6,1, person 6,4, person 7,1
  - `mount_moon`: person 7,3
  - `mount_moon_square`: person 6,6, person 7,6
  - `mr_psychics_house`: person 5,3
  - `oaks_lab`: person 4,2
  - `pewter_nidoran_house`: person 4,5
  - `pewter_poke_center`: person 1,3
  - `route_1`: person 4,12
  - `route_24`: person 8,7
  - `route_25`: person 46,10, person 46,9
  - `route_4`: person 9,8
  - `route_5_cleanse_tag_house`: person 2,5
  - `saffron_gym`: sign 8,15, person 9,14
  - `saffron_magnet_train_station`: person 6,10, person 6,11
  - `trainer_house_b1f`: person 6,11
  - `viridian_nickname_house`: person 5,2, person 6,3
- [ ] Oak's lab bookshelf 1,7 cannot be read: the assistant at 1,8 stands still here, and paces left and right in the original.
- [ ] (2026-12-24, confirmed open: `blackthorn_gym_1f.json:611`, nothing in `src` replaces it.) Blackthorn Gym statues show a literal `<PLAYER>`. `tests/world/bgEventSignPages.test.ts` expects that text, so fixing it needs a written test exception. New signs use `{PLAYER}`.
- [ ] `public/assets/data/world_maps.json` was not rebuilt (the game loads `maps/<id>.json`).
- [ ] Sharon gives no phone number.- [ ] Pewter and Viridian statues use the game's shared statue text: it always names the leader and lists SILVER; the original shows only the gym name before the win, then leader and player.
- [ ] The Celadon prize room now has two Pokémon sellers: the counter tile 4,1 (original) and the gentleman at 0,2 (only talks in the original).
- [ ] Stand-in sprites: Daisy uses `lass`, the Gameboy Kids `boy`, the Fishing Guru `fisherman`.
- [ ] Live browser check of the added people and signs has not been performed.
  - `celadon_cafe`: sign 8,1
  - `celadon_city`: person 10,31, person 13,16
  - `celadon_gym`: person 3,16
  - `cerulean_gym`: sign 3,8, sign 4,8
  - `copycats_house_2f`: person 1,4, person 6,3
  - `mr_psychics_house`: person 2,3
  - `oaks_lab`: person 5,4
  - `route_1`: person 4,11
  - `route_24`: person 11,8
  - `route_25`: person 26,4, person 28,4
  - `route_4`: person 9,7
  - `route_5_cleanse_tag_house`: person 2,3
  - `route_6`: person 15,15, person 4,8
  - `saffron_gym`: person 10,16, person 7,16, person 9,16
  - `saffron_magnet_train_station`: person 11,11

## Rest of Kanto and Silver Cave map events, 2026-12-23
- [ ] Lavender Radio Tower 1F signs 11,0 and 5,0 are not added: in our collision grid the only tile in front of each is a wall, so they could not be read. The parity test does not scan this map (`LavRadioTower1F.asm` is not in `scripts/pokecrystal_raw`). Its receptionist, gentleman and music director already stand on other tiles.
- [ ] Still missing in the baseline:
  - No sprite: Fan Club Clefairy doll (`pokemon_fan_club` 2,4) and Bayleef (7,3), Celebrity's Fearow (`route_28_steel_wing_house` 6,5).
  - Story scenes: Indigo Plateau rival (16,9), Victory Road rival (18,13), Vermilion Port gangway sailor (7,17).
  - Same character already on another tile: Biker Charles (`route_17` 6,80); Bruno, Karen, Koga, Will and Lance in their rooms.
- [ ] Stand-in sprites: Janine impersonator uses `lass` (and does not spin or change look), Power Plant gym guides use `fat_man`.
- [ ] **Forest's trade is not added** (`power_plant` 5,5; DUGTRIO for MAGNETON "MAGGIE", METAL_COAT, OT FOREST 50082; `data/events/npc_trades.asm`, dialog set 1). `tests/ui/imgAltText.test.ts` pins `expect(trades).toHaveLength(4)`, but the original has 7 trades. Adding Forest needs a written exception to change that line to 5.
- [ ] `npm test` output prints `FAIL walkTo warp->blackthorn_gym_1f ... no path` and `FAIL surfWarpTo dragons_den_1f ... no path`: log lines from a test run that otherwise passes. Blackthorn was not touched here; not investigated.
- [ ] Older trainers in these maps keep invented lines and, in places, sprites; not compared in this pass.
- [ ] Live browser check of the added people and signs has not been performed.
  - `power_plant`: person 0,3, person 18,13, person 8,9
  - `pokemon_fan_club`: person 7,4
  - `route_17`: person 6,79
  - `vermilion_city`: person 10,20
  - `vermilion_port`: person 12,10, person 8,11
  - `vermilion_gym`: person 2,16, person 2,8, person 5,12
  - `vermilion_digletts_house`, `vermilion_fishing_house`: person 2,3
  - `indigo_plateau_poke_center`: person 14,4
  - `brunos_room`, `karens_room`, `kogas_room`, `wills_room`: person 5,5; `lances_room`: person 5,6; `hall_of_fame`: person 4,2
  - `lavender_radio_tower_1f`: person 2,3, person 9,2, person 15,3

## Second Johto map events pass, 2026-12-23
- [x] **Not moved or added (2026-12-30 update):** `azalea_poke_center` gentleman `(9,6)`, `olivine_cafe` fishing guru `(7,3)`, `goldenrod_dept_store_6f` lass `(10,2)` are placed in `originalThirdPassJohtoNpcs.ts`; Radio Tower 4F DJ Mary moved to canonical `(14,6)` `SPINRANDOM`; captain's cabin trash can `(4,25)` is in `bgEvents`.
- [ ] (2026-12-24, confirmed open: `npcStoryVisibility.ts:71`.) `azalea_kurt` (Azalea Town 9,6) is never shown (`npcStoryVisibility` returns false for it); left as it was.
- [ ] Ruins of Alph wall patterns show their text only: no Unown-letter window, and Kabuto's right wall does not switch to the hole text after the wall opens.
- [ ] Fast Ship beds use the original tiles; their rest text and heal are the game's own.
- [ ] `public/assets/data/world_maps.json` was not rebuilt (the game loads `maps/<id>.json`).
- [ ] Live browser check of the moved and added people and signs has not been performed.
- [ ] **Extras to confirm**: Poke Center PC signs, fruit-tree signs, Slowpoke Well lore signs, Violet/Kyle bookshelf and mart shelf signs, players' house N64 sign, Elm's Lab starter-ball signs (original: objects), and the other extras left in the baseline.

## Johto map events pass 4, 2026-12-24
- [x] **Rooftop Super Nerd `(14,6)`** *(Done 2026-12-31)*: added `roof_super_nerd` in `src/world/npcs/goldenrodBuildingsAndParkNpcs.ts` (hidden during `EVENT_GOLDENROD_SALE_ON` in `npcStoryVisibility.ts`), removed `goldenrod_dept_store_roof` from `tests/world/originalMapEventsBaseline.json`, and updated `tests/world/earlyJohtoOriginalEvents.test.ts` rooftop sign test under the written test exception (`EVENT_GOLDENROD_SALE_ON`, mirroring `kurts_house`).
- [ ] Radio Tower leftovers (task 186): the invented `(0,7)` "CARD KEY SHUTTER" plate on 3F still shows its "blocks the stairwell" text (and its step trigger in `OverworldItemfinderAndNpcStepper.ts` is dead code, the cell is a wall); the 3F slot with the shutter already open and no card key in the Bag shows only the slot text (as in the original); `scripts/generate-authentic-tiles.cjs` still defines the old Radio Tower warps and would undo these if rerun; DJ Mary stands at (7,4), the original has her at (14,6); the climax still happens on 3F (Ariana, Archer), the original has it on 5F east (boss at (13,5) via the `coord_event` at (16,5), Executive at (17,2)), which is reachable now.
- [ ] **Misplaced or later-appearing, not done:** Tin Tower 1F Wise Trio, sages and Eusine (ours stand on other tiles); Lugia (9,5) (water tile); Route 30 battle Pokemon (5,24)/(5,25) (no sprite battle scene).
- [ ] **Blocked by existing tests that pin counts (no exception given):** Goldenrod Underground Warehouse item balls TM Sleep Talk (13,9), Max Ether (18,15), Ultra Ball (2,1) (`tests/OverworldItems.test.ts:92`); the players' room poster (6,0) (`tests/MapData.test.ts:251`). *(Verified 2026-12-31: all 12 original Union Cave trainers — incl. Russell, Firebreather Bill, Leonard, Calvin, Emma — are already present and match `tests/UnionCaveMapping.test.ts`.)*
- [ ] **Blocked by our map layout or missing mechanics:** DJ Mary (14,6) and Goldenrod Poke Center woman (7,5) (sealed / wall tile); captain's cabin captain (3,25) (wall); Olivine Port sailor (7,23) (stands on our warp); Prof. Oak (6,5); Strength boulders (Blackthorn Gym 2F, Cianwood Gym, Burned Tower B1F, Union Cave B1F, Slowpoke Well B1F, Whirl Island B1F: pushing is not verified, they could seal corridors); Game Corner card tables; Pokemon-sprite people (Dratini, Rhydon, Jigglypuff, Meowth, Persian, Pidgey); book/ball objects drawn as signs (Elm's Lab balls, Pokedex books); Ilex Forest group (our Farfetch'd route is built on other tiles); Burned Tower 1F Morty and Silver (cutscene positions).
- [x] **Route 30 Joey** already at `(2, 28)` (`newBarkToSproutTowerNpcs.ts:90`). **Still blocked by contradicting test:** Ecruteak Gym gramps (`burnedTowerAndEcruteakGym20Bugs.test.ts` EG-01). *(Done 2026-12-29: Fast Ship twins Meg & Peg, Dragon's Den Dragon Fang, Radio Tower 2F Buena & both Black Belts — `radio_tower_2f_black_belt_blocks_stairs` at `(0,1)` and `after_tower_black_belt` at `(1,1)` — Rocket Base B2F Voltorbs & B3F Lance, Tin Tower 1F Raikou & Entei.)*
- [ ] Kanto entries still in the baseline (out of this task): Copycat's dolls, Mt. Moon, Mt. Moon Square, Vermilion Port sailor, and the swimmers on Routes 19, 20 and 21.
- [ ] Simplified: Goldenrod Cooltrainer keeps her pre-takeover line after the tower is freed; the Rocket scout has one line; the Radio Card woman says one line (no quiz here).
- [ ] Underground merchants keep facing RIGHT and Donald UP (original LEFT / RIGHT): `goldenrodSignsAndUnderground.test.ts` pins the facing.
- [ ] `tests/world/zz_tmp_pair.test.ts` is a leftover temporary test committed in task 176; it writes to `/tmp` and can be deleted.

## Kanto map events pass 3, 2026-12-24
  - [ ] No overworld Clefairy sprite (the two dancers use the Miltank stand-in) and no rival encounter/after music (the trainer battle track plays).
  - [x] Jump steps in the dance now hop via `entity.isJumping` arc (`ScriptedWalk.walkPath` `jump` option, `MountMoonCutscenes.ts` `CLEFAIRY_DANCE_MOVES`/`CLEFAIRY_FLEE_MOVES`, `OverworldNpcAndItemSprites.ts`; verified against `scripts/pokecrystal_raw/maps__MountMoonSquare.asm` and `engine__overworld__movement.asm` in `tests/world/worldSecondHalfFixesParity.test.ts`). *(Fixed 2026-12-30.)*
  - [ ] The original's rival loss line is spoken inside the battle; our battle screen has no trainer loss line, so it is not shown.
  - [x] Continuing a save made inside Mt. Moon does not start the rival scene until the next warp into it. *(Fixed 2026-12-28 via `OverworldWarpAndMapTransitionController.runMapEntryScripts` called on both warp-in and `onContinue` in `src/main.ts`; verified by `tests/world/mountMoonScenes.test.ts`.)*
  - [ ] The skip reasons for `mount_moon` and `mount_moon_square` in `tests/world/originalMapEventsSkips.ts` still say "not built" (test file not edited).
- [ ] **11 Kanto people still missing:**
  - 9 swimmer trainers (Routes 19, 20, 21): **done (2026-12-24)** — added in `src/world/npcs/originalKantoSeaNpcs.ts` with `route_19`, `route_20`, `route_21` added to water-NPC allowlists.
  - Copycat's bird doll (`copycats_house_2f` 7,1): a blocked tile; the same test requires people on walkable tiles.
  - Vermilion Port gangway sailor (7,17): our boarding warp is on that tile, so a person there would block the ship.
- [ ] **Extras to confirm, Kanto** (none removed):
  - Same character on another tile: `copycats_house_2f` 1,4 (Clefairy doll; always shown, the original shows it at 6,1 only after it is returned), `victory_road` 13,7 (rival), `vermilion_port` 8,11 (boarding sailor).
  - Other people: `celadon_city` 10,31; `celadon_gym` 3,16; `hall_of_fame` 4,2; `indigo_plateau_poke_center` 14,4; `pokemon_fan_club` 7,4; `power_plant` 0,3, 18,13, 8,9; `route_6` 15,15, 4,8; `saffron_gym` 7,16, 10,16; `saffron_magnet_train_station` 11,11; `vermilion_city` 10,20; `vermilion_digletts_house` 2,3; `vermilion_fishing_house` 2,3; `vermilion_gym` 2,8, 2,16, 5,12; `vermilion_port` 12,10 (Suicune); `victory_road` 16,33, 4,28.
  - Signs: `celadon_cafe` 8,1; `cerulean_gym` 3,8, 4,8.
- [ ] Live browser check of the doll has not been performed.

## Johto map events pass 5, 2026-12-24 (task 185)
- [ ] **Still missing (94), by reason:** 30 Game Corner machine tiles (no games); 9 sea trainers (task 191); Strength boulders (Blackthorn Gym 2F, Cianwood Gym, Burned Tower B1F, Union Cave B1F, Slowpoke Well B1F, Whirl Island B1F; pushing not verified); Union Cave trainers and 3 warehouse item balls (tests pin the counts); players' room poster (`MapData.test.ts`); objects on tiles our maps block (Elm's 3 balls, the Pokédex/notebook objects, National Park Persian, Goldenrod Poke Center woman, Prof. Oak, captain, Copycat's bird doll); gangway sailors on warps (Olivine, Vermilion); rooftop Super Nerd (takes the only tile to read a sign); plus the entries below.
- [ ] **Not added or moved, contradicts an existing test:** Ecruteak Gym gramps (4,14): the original has Morty away and the gramps standing until the beasts are released, but `burnedTowerAndEcruteakGym20Bugs.test.ts` EG-01 expects Morty reachable with no flags (its search failed with a RangeError); Morty on Burned Tower 1F (14,14) breaks the clear-rows-13/14 check in `NpcPathAndSpriteAudit.test.ts`; Ilex lass (3,24) is where Issue #18 moved her from.
- [ ] **Not moved, needs more than a tile change:** Ilex Forest charcoal group. *(Done 2026-12-30: Burned Tower Silver `(8,9)`, Route 30 Joey `(2,28)`, DJ Mary `(14,6)`, Tin Tower 1F Eusine/Tower Sage/Wise Trio + Sage 4/6, Lugia `(9,5)`, Fast Ship 1F sailor.)*
- [ ] Cannot be walked up to: the three x=22 Electrodes, Raikou and Entei (walled off in our layout; the original layout was not compared); the second Route 30 Pokémon (hemmed in).
- [ ] Simplified: no Pokémon cries; Pidgey does not pace; Lance now shows on B2F and B3F at once; the Pokémon use stand-in sprites; the original gives the Route 30 Pokémon, Electrodes, Raikou and Entei no line (ours shows "……"); Lance stands until the base is cleared (original: one cutscene, then gone) and his line has no player name; the second Route 30 Pokémon is hemmed in and cannot be talked to.
- [ ] Live browser check of this pass has not been performed.

## Pokérus, 2026-12-24 (task 198)
- [ ] Day-Care / Cianwood gift parity notes (verified 2026-12-26 against `scripts/pokecrystal_raw/engine__events__shuckle.asm`, `maps__ManiasHouse.asm`, `maps__DayCare.asm`, `maps__CianwoodPharmacy.asm`):
  - Kirk/Shuckie: our `MANIA_SHUCKLE_EVENT` gives Lv. 20, OT `KIRK` (pinned by `tests/world/cianwoodCityAndPharmacy.test.ts`); original gives Lv. 15, OT `MANIA`, OT ID `00518`, sets `DAILYFLAGS1_GOT_SHUCKIE_TODAY_F`, and supports `ReturnShuckie` on later days (keeps if happiness ≥ 150).
  - Day-Care Man: Odd Egg gift matches when `!HAS_ODD_EGG` and party < 6; post-Odd-Egg dialogue does not call `special DayCareMan` (bred egg pickup is handled by Day-Care Lady modal).
  - Cianwood Pharmacy: `SECRETPOTION` is given without requiring `EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS`.
  - Live Chrome check of Shuckle Berry Juice conversion is blocked in the builder sandbox; orchestrator to run live verification.
- [ ] Decision left open: PC withdrawal (`StorageManager.withdrawPokemon` / `swapPartyAndBox`) recalculates stats from `ivs`/`statExp`/`evs` like `engine__pokemon__move_mon.asm:663`, but does **not** auto-heal HP, clear status, or recompute level from `exp` on withdrawal (left as-is to preserve existing HP/fainted-guard behavior).
- [ ] The X items used from the Bag still give a flat +5 friendship out of battle (kept).
- [ ] Live browser check of vitamins has not been performed.
- [ ] Only the Pokémon on the field counts as having fought: the original splits EXP among every Pokémon that faced that foe (`EvenlyDivideExpAmongParticipants`), and they get stat experience even with no Exp. Share.
- [ ] Double battles (Stadium only) still award when the battle ends, though now for both foes.
- [ ] Battle Tower rules fixed 2026-12-26 (verified against `scripts/pokecrystal_raw/engine__battle__core.asm` lines 2371, 2919, 6990): `BattleTowerInteractions` now sets `inBattleTower: true`, and `BattleSessionController` awards 0 EXP, skips trainer prize money (Pay Day still pays out), and skips blackout fine / Poké Center respawn on loss (healing the party and returning to the lobby). Still open against `.pokecrystal-ref/engine/events/battle_tower/rules.asm` and `.pokecrystal-ref/mobile/mobile_46.asm`:
  - (2026-12-26 done) Entry rules now follow `rules.asm`: exactly 3 Pokémon in the party, different species, different held items, no Egg (`src/world/battleTowerRules.ts`, `tests/world/battleTowerRules.test.ts`). There is no 3-of-6 selection screen: with more than 3 in the party the player must deposit the extras in the PC. Also still requires all 3 to be conscious (our addition).
  - The 7-trainer opponent pool is still invented; the original has 10 level groups × 21 mons in `data/battle_tower/parties.asm` (+ `trainer_text.asm`, `classes.asm`) and is not imported yet.
  - Level-bracket selector (Lv. 10–100, `BattleTower_LevelCheck`) and Ubers ban below Lv. 70 (`BattleTower_UbersCheck`) are not implemented; our Tower scales opponents to the average of the player's top 3 Pokémon clamped 10–100 (`tests/world/battleTower.test.ts`).
  - Live browser check blocked in builder sandbox.
- [ ] Live browser check of the per-faint awards has not been performed.
- [ ] Live browser check of Pokérus and unified `CalcMonStats` recalculation has not been performed (builder sandbox blocks Chrome).
- [ ] The PokéCom Center nurse wording (`PokeComNursePokerusText`) is unreachable in the original English game (`engine/events/std_scripts.asm`: `; EVENT_WELCOMED_TO_POKECOM_CENTER is never set`, and line 107 clears it before line 152 checks it). Left unbuilt to match the original.

## Cianwood & Blackthorn Gym Boulders (2026-12-24)
- [x] *(Fixed in task 205/231; verified in `tests/world/playthroughMortyToClair.test.ts` and `docs/open-items-triage.md` Blocker re-check #14.)* `tests/world/playthroughMortyToClair.test.ts` Cianwood Gym boulder replay previously failed at the Chuck battle step because pushing `cianwood_gym_boulder_3` once from `(4,7)` to `(4,6)` still blocked the corridor.
- [ ] `ARCHITECTURE.md` test counts and live browser check of both gyms have not been performed.

## Lucky Number and Trainer House, 2026-12-24
- [ ] Lucky Number place jingles are still one stand-in sound (`SFX_DEX_FANFARE_20_49`, `SFX_1ST_PLACE`, `SFX_2ND_PLACE`, `SFX_3RD_PLACE` are not distinct audio cues).
- [ ] `LuckyNumberInteractions.ts` keeps a synchronous fallback when `ctx.setCutsceneLocked` is omitted (never happens in the real game, only in the pre-existing synchronous mock in `tests/world/luckyNumberAndTrainerHouse.test.ts`, which was left untouched without a written test exception).
- [ ] Gift and trade OT numbers are looked up by OT name for the Lucky Number. *(2026-12-29: `luckyNumber.ts` `OT_IDS` now includes all 7 trades from `data__events__npc_trades.asm`, adding `CHRIS: 15616` and `KIM: 26491`; Shuckie stamps `otId: '518'` and Kenya stamps `otId: '1001'`; Kyle's Onix already calls `applyTradeIdentity('ROCKY')` for `48926`.)* Goldenrod's Machop is stored as `25740` (pinned by `tests/bugfixes/githubIssues27Through34.test.ts`); the original is `37460` (`data/events/npc_trades.asm`).
- [ ] Trainer House: CAL2 (Mystery Gift) cannot happen; CAL (3) now uses the original `TRAINER_CLASS_DVS.CAL` (`dn 13, 12, 13, 13`, HP DV 11).
- [x] Decided 2026-12-26: the Stadium's "Viridian Trainer House Ace" (`stadium_cal`) is removed; the POKé CUP rule set stays but has no challenger.
- [x] Decided 2026-12-26: the two extra Victory Road Strength boulders (4,28) and (16,33) and the Game Corner "pay ¥10 per missing coin" offer are removed (the original Victory Road has no boulders at all; PC delivery of prize Pokémon stays).
- [ ] Open: `LavRadioTower1F` is vendored as `scripts/pokecrystal_raw/radio__LavRadioTower1F.asm` (not `maps__`, because `originalMapCoverage`/`originalMapEventsParity` count every `maps__*.asm` and have no alias for our `lavender_radio_tower_1f`); the Lavender Director's text still differs in places from `LavRadioTower1FGentlemanText*` (only the closing line was aligned).
- [ ] Live browser check of both features has not been performed (Chrome is blocked in the builder sandbox).

## `main.ts` headroom, 2026-12-24
- [ ] *(Cosmetic / hygiene, re-checked 2026-12-29: original Crystal has no overworld HUD buttons for these, and `tests/SettingsAndMartUI.test.ts:227-237` asserts `#mute-toggle-btn` and `#speed-toggle-btn` were deliberately removed from `#top-menu-capsule`.)* The HUD options `onMuteToggle`, `onSpeedCycle` (by button), `onPartyOpen`, `onBagOpen`, `onMartOpen` and `onSaveGame` are passed in, but `OverworldHUDTemplate.ts` has no speed, mute, Party, Bag, Mart or Save button (speed still works with Shift). Moved unchanged.
- [ ] Live browser check of the moved boot wiring has not been performed.

## Playthrough check: Blackthorn to the Hall of Fame, 2026-12-24
- [x] *(Fixed in task 227; `src/world/undergroundSwitchDoors.ts`, `tests/world/goldenrodSignsAndUnderground.test.ts`, `docs/open-items-triage.md` Blocker re-check #15.)* Missing gate: the Underground switches now open and shut doors matching `maps__GoldenrodUndergroundSwitchRoomEntrances.asm`.
- [x] *(Fixed in task 227; `tests/world/route27AndTohjoFalls.test.ts`, `tests/world/playthroughBlackthornToHallOfFame.test.ts`, `docs/open-items-triage.md` Blocker re-check #16.)* Missing gate: Tohjo Falls now requires HM07 Waterfall and the Rising Badge.
- [ ] The test harness files item balls differently from the game (`hm_waterfall` becomes `HM_WATERFALL`); the new replay uses the game's own function, the older replays do not.
- [ ] The new replay seeds the end state of the Morty-to-Clair replay (same beaten trainers; no visit markers, trap flags, items or balls) instead of running it, forces battle wins, and has not been played in a live browser.

## Browser playthrough from New Game, 2026-12-25 (scripts/browser-playthrough.cjs)
- [x] *(Superseded by live browser playthroughs passing Stages 1–71, Kanto part 2, Mt. Silver, and Red.)* Playthrough previously stopped at "New Bark Town: leave the house by the front door" (`fail-6.png`) due to hard-coded key-hold durations in the script; no dead end in the game.
- [ ] Stages not yet scripted: Professor Elm's lab and the starter, Cherrygrove City, Violet City and the first badge, the Elite Four and Red. Nothing has been driven past the house exit yet.
- [ ] The location label check reads the overworld HUD text; the house stage passed with it, the town stage did not reach it.

## Browser playthrough Route 30 investigation & stages through Zephyr Badge, 2026-12-26 (scripts/browser-playthrough.cjs)
- **Root cause of Route 30/31 stop:** Not a dead end in the game. Matches original Pokémon Crystal (`scripts/pokecrystal_raw/maps__Route30.asm:424-430`, `maps__Route30.blk` blocks `0x57`/`0x5a` at `y=24..25`, `maps__ElmsLab.asm:345`): before delivering the Mystery Egg (`EVENT_GAVE_MYSTERY_EGG_TO_ELM` / `EVENT_ROUTE_30_BATTLE`), `r30_battle_youngster` `(5,26)` and his two Pokémon `(5,25)`/`(5,24)` block the only non-ledge northbound tile `(5,25)` on the west fork. The east fork to Mr. Pokémon's House `(17,5)` is open (64 steps from `(7,53)`). After returning the Mystery Egg to Elm, the blockers clear and `(7,53) -> y=0` is open (76 steps).
- **Script fix:** Updated `scripts/browser-playthrough.cjs` to follow the canonical Egg quest order, handle `#rival-naming-modal` (`#rival-confirm-btn`), fix battle key input (`f` -> `1` in `#battle-fight-menu` instead of `f` -> `Enter`), add `talkToNpc()`, and extend stages through Sprout Tower and Violet Gym (Zephyr Badge).
- **Offline stage/path verification (live browser run not executed here; server start forbidden in this task):**
  1. `boot` — scripted (unchanged)
  2. `title: New Game starts the intro` — scripted (unchanged)
  3. `intro: welcome, Pokémon reveal, gender, name, clock, shrink warp` — scripted (unchanged)
  4. `bedroom: the overworld is drawn after the intro` — scripted (unchanged)
  5. `house: walk to the stairs and go down to Player's House` — scripted (unchanged)
  6. `New Bark Town: leave the house by the front door` — scripted (unchanged)
  7. `Professor Elm's lab: enter Elm's lab` — scripted (unchanged)
  8. `starter chosen (Elm's lab): pick Cyndaquil` — scripted (unchanged)
  9. `Route 29: leave Elm's lab and walk west onto Route 29` — scripted (unchanged)
  10. `Cherrygrove City: cross Route 29 west into Cherrygrove City` — scripted (unchanged)
  11. `Route 30: walk north out of Cherrygrove City onto Route 30` — scripted (unchanged)
  12. `Mr. Pokémon's House: take Route 30 east fork and get the Mystery Egg` — offline BFS PASS (64 steps)
  13. `Elm's Lab (Egg delivered): return via Cherrygrove rival battle and deliver the Egg` — offline BFS PASS (Route 30 south: 68 steps)
  14. `Route 31: return north past the cleared Route 30 west fork onto Route 31` — offline BFS PASS (76 steps)
  15. `Violet City: cross Route 31 west through the gate into Violet City` — offline BFS PASS (Route 31 `(25,17)->(4,6..7)`: 52 steps; gate: 9 steps)
  16. `Sprout Tower: climb to 3F, battle Elder Li, and return to Violet City` — offline BFS PASS (all floor legs verified: 39 / 13 / 13 / 23 / 15 / 12 steps)
  17. `Zephyr Badge: enter Violet Gym and defeat Falkner` — offline BFS PASS (Violet City->Gym: 18 steps; Gym->Falkner adj: 19 steps)
- [ ] Run `node scripts/browser-playthrough.cjs` against a fresh `dist/` build to confirm live browser execution of Stages 12–17 (including trainer battles against the Cherrygrove Rival, Elder Li, and Falkner).
- [ ] Minor parity note: `youngster_mikey` in `src/world/npcs/newBarkToSproutTowerNpcs.ts:135` has `visionRange: 3`, while `scripts/pokecrystal_raw/maps__Route30.asm:426` has `1` (left unchanged).

## Shared experience among participants, 2026-12-25
- [ ] Extras to confirm: an Exp. Share bench member (alive, not sent out against the foe) still gets half the full EXP and is not counted in the split, as before. The original's Exp. Share holders are counted in their own pass (divided by the number of holders). Kept as the game's Exp. Share mode, per the orchestrator's note.
- [ ] Behaviour change to confirm: with Exp. Share OFF, party members that took part in the battle now share the EXP (the original does this without Exp. Share); before, only the active battler got EXP.
- [ ] Double battles: the participant set is recorded for doubles, but the enemy-switch reset (`ResetBattleParticipants`) is only applied to single battles, and no double-battle split test exists yet.
- [ ] Roar / Whirlwind-style forced enemy switches reset the participant set in the code path for enemy switches only; not covered by a real-battle test.
- [ ] The EXP amount is the game's own formula (`calculateExpGain`, an extra). The split divides its final value by the participant count; the original divides the species' base EXP before the level multiply, so rounding can differ by about one point.
- [ ] Stat EXP for a participant is divided by the participant count (as the original does); the Exp. Share bench keeps its divisor of 2.

## Shop and gift details check, 2026-12-26
- [ ] Bargain merchant (`GoldenrodUndergroundInteractions.ts`): Stardust costs 950, original 900 (`data__items__bargain_shop.asm`); the original opens only on Monday morning (`maps__GoldenrodUnderground.asm`), ours on any Monday time. `tests/world/goldenrodPhaseAFixes.test.ts` pins both (950; Monday at `DAY` buys), so they are unchanged; they need a written exception. The one-item-per-visit flow and `resalePrice` are extras to confirm.
- [ ] Cianwood pharmacist: the original opens the shop before Jasmine explains (`maps__CianwoodPharmacy.asm` `.Mart`); `martForClerk` returns nothing without `has_secret_potion`. `tests/world/perTownMarts.test.ts` (last `it`) pins this; needs an exception. Our Secret Potion is also given without the `EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS` check.
- [ ] Kurt's Lure Ball: the original gives it when you talk to Kurt at home, with no day delay (`maps__KurtsHouse.asm` `.ClearedSlowpokeWell`). The real path (`OverworldTrainerSightAndTourController`) moves you to his house and gives it in his dialogue (close to the original); the router version (`AzaleaAndRuinsQuestInteractions.ts:30`) still hands it over at the well, pinned by `tests/world/aidePotionAndSingleGifts.test.ts:253`.
- [x] (Checked 2026-12-26: `engine__items__mart.asm` vendored; Moon Stone selling at $0 matches original, no price-0 check in `SellMenu`.) Aide / Route 29 tutorial walking steps remain unverified.

## Battle blank screen, 2026-12-26
- [ ] Root cause of the live Route 30 blank screen (state BATTLE, no battle scene) was not reproduced in tests: every normal ending returns to the overworld. A catch-all now forces the return on any exception (`BattleSessionController.ts` `forceReturnToOverworld`) and the playthrough dump shows `battle={turn,lastMessages,error}` and `openUi=[...]`. The orchestrator should re-run the live Route 30 training; if it still sticks, the dump names what the battle was waiting for.

## Strength boulders, 2026-12-26 (urgent user report: "Strength does not work with boulders as it used to")
- [ ] Not reproduced: through the real `Enter` press (`tests/world/strengthBouldersEveryMap.test.ts`) every boulder on 7 original maps (Union Cave B1F, Burned Tower B1F, Slowpoke Well B1F, Mt. Mortar 1F Inside and B1F, Cianwood Gym ×4, Blackthorn Gym 2F ×6) moves or refuses correctly from all 4 sides. Likely causes still to check in the live game: (a) the original pushes by *walking into* the boulder after using Strength; ours only reacts to the A button (no walk-into push exists in `GridPhysics`/ticker), (b) `ModernHMFieldChecks.checkStrength` requires a party member that *knows* STRENGTH, although `BagTMCatalog` promises "no move slot needed" and Cut/Surf use Auto-HM species rules.
- [x] (Resolved 2026-12-28) Ice Path B1F boulders (4): already fixed in `Route44AndIcePathInteractions.ts` (delegates to `handleStrengthBoulderInteract`) and `strengthBoulders.ts` (`STONE_TABLE.ice_path_b1f`); `ice_path_b1f` removed from `KNOWN_DEVIATION` in `tests/world/strengthBouldersEveryMap.test.ts` and verified by `strengthMechanicAuthentic.test.ts` + `strengthBouldersEveryMap.test.ts` + `route44AndIcePath.test.ts` + `mountMortarBoulders.test.ts`.
- [x] (Added 2026-12-28) Whirl Island B1F boulder `(23,26)` added in `src/world/npcs/seaRoutesNpcs.ts` using `STRENGTH_BOULDER`; `whirl_island_b1f` removed from `KNOWN_DEVIATION` and `MISSING_IN_OUR_DATA` in `tests/world/strengthBouldersEveryMap.test.ts`.
- [ ] Follow-up test exceptions needed after adding Whirl Island B1F boulder `(23,26)`:
  - `tests/world/badgeStageWarpReachability.test.ts`: 36 warp pairs blocked at stages `0_start`/`1_zephyr`/`2_hive` because the boulder at `(23,26)` requires Strength (needs `whirl_island_b1f: '3_plain'` in `EXPECTED_STORY_GATED_MAPS` or adding to `DOCUMENTED_PERMANENT_OR_INTERACTIVE_MAPS`).
  - `tests/world/originalMapEventsBaseline.json`: still lists `"missing": ["obj:npc@23,26"]` under `whirl_island_b1f` (now `"missing": []`).
  - `tests/world/whirlSageCorridor.test.ts`: asserts `(9,31)` can walk to `(23,31)` and `(31,29)` with all NPCs (including the Strength boulder at `(23,26)`) treated as immovable static walls.

## Cutscene actors that vanish (Kanto audit, 2026-12-27)
- [x] Fixed: Route 25 Misty date (boyfriend and Misty now walk off, scene also starts on the original coord events 42,6/42,7) and the Cerulean Gym grunt (RIGHT, DOWN before leaving). Test: `tests/world/kantoCutsceneWalkOffs.test.ts`.
- [ ] Not fixed, the scene is missing altogether: Celadon Pokécenter Eusine leaving (`maps__CeladonPokecenter1F.asm`, 4 steps then `disappear`), Route 27 fisher stepping aside (`maps__Route27.asm`), Power Plant officer approach/return, Vermilion Port, Olivine Port, Saffron Magnet Train station, Indigo Plateau Pokécenter (Rival), Lance's Room, Wise Trio's Room, Silver Cave Red fade. Not compared line by line (time).
- [ ] Route 25 Misty: the A-button path remains for existing tests (`ceruleanPowerPlantAndMisty.test.ts`, playthroughs); there the boyfriend and Misty leave after the text, Misty stops before the player's tile. Misty/boyfriend also show before the gym grunt scene (original hides them until then; `isNpcActiveForStoryFlags` test expects them visible).

- Touch targets (task 306): the 44px floor is a stylesheet rule checked by a CSS-contract test only. The real 390x844 measurement and before/after screenshots (Pokedex, Bag, Settings) still need the smoke check. Dense Pokedex roster rows and Bag item rows now grow to 44px tall and may need a look.
- Narrow screens (task 309): PC header, battle move cards, speed pill, BUG-vs-LOG overlap and Pokégear close button are fixed with CSS rules checked by `tests/ui/narrowScreenLayout.test.ts` (vitest has no layout engine); real 390x844 and 640x400 screenshots still need the smoke check. The floating BUG button is hidden at <= 768px while a battle is on screen (it overlapped LOG); say if it should move instead. The Pokégear "off screen at 200% zoom" was not reproduced by reading (card capped to viewport, header fixed on top); the CSS zoom used probably kept window.innerWidth at 1280. Mobile vs desktop card layout is decided only when the map opens, not on later resize.
- Held cure berries (tryConsumeHeldBerry): Miracleberry does not cure Confusion; the original held-berry table does. Not changed in task 331 (Bag items only).

## Live playthrough Whitney to Morty (task 335), 2026-12-28
- Added `scripts/playthrough-whitney-to-morty.cjs` (stages 26-32: Radio Card quiz, SquirtBottle, Route 35 + National Park, Sudowoodo, Route 36/37 to Ecruteak, Burned Tower rival + beasts, Ecruteak Gym / Fog Badge). All seven passed live with no page errors via `node scripts/browser-playthrough.cjs --resume <save>` (new dev flag; the full run writes `test-results/playthrough/after-whitney.save.json` after Whitney).
- [ ] One full from-scratch pass of all 32 stages is still to do: the only full run reached Whitney and stopped at stage 26 on a script bug (since fixed); the final module was then run in resume mode only.
- [ ] Radio Tower 1F has two receptionists: `radio_rec` (5,6) runs the 5-question quiz and gives the Radio Card, while the original quiz woman `origciv_radio_card_woman` (12,6) only says "Please tune in to our radio shows." (original `RadioTower1FRadioCardWomanScript` gives the Radio Card). Not changed (script-only task).
- [ ] The Fog Badge sets no story flag (only `inventory.badges` 'fog' + `morty_defeated`); the script checks the saved badge list. Other gyms set `*_badge_received`.
- Ecruteak Gym walker copies the invisible-floor safe tiles from `src/world/ecruteakGymMaze.ts` into the script's cached collision grid; update `safe` in the script if the maze path changes.
- [ ] Buena: her phone-number offer (PHONE_BUENA, EVENT_BUENA_OFFERED_HER_PHONE_NUMBER) after the early/played/no-card lines is not implemented; the "heard today" flag is still cleared when the show goes off the air, as before.

## Live playthrough Whitney stage flake (task 342), 2026-12-28
- Full from-scratch run on this branch: stages 1-30 pass (Whitney passed first try, 58.0 s); stopped at stage 31 "Burned Tower": `unexpectedly warped to "ecruteak_city" while walking on "burned_tower_1f"` toward the rival trigger (11,9); the last keys were ArrowUp (into the tower) then ArrowDown, and the player was back at Ecruteak (5,6). Not diagnosed.
- [ ] Find why the walker's first step on Burned Tower 1F (landing (9,15), a warp tile) goes DOWN out of the door; compare with `applyBurnedTower1FLayout` and PR #160's Burned Tower position changes.
- Whitney stage: the earlier failure did not reproduce. Likely cause (not proved): losing to Miltank sends the player to the Goldenrod Pokémon Center and the script only noticed at the flag check. The stage now treats "no `whitney_defeated` and not on the gym map" as a blackout, so it heals and retries once.

## Live playthrough Morty to Jasmine (task 348), 2026-12-28
- Added `scripts/playthrough-morty-to-jasmine.cjs` (stages 33-43). The run now writes `test-results/playthrough/after-morty.save.json`; `--resume` of a save named `after-morty*` skips the Whitney-to-Morty stages. Resumed from that save these pass live, 0 page errors: Dance Theater (five Kimono Girls, HM03) 32-46 s, Route 38/39 19 s, Moomoo Farm house + Olivine rival scene 18 s, Lighthouse climb to 4F 44 s, Lighthouse top / Jasmine explains Amphy 10 s, Surf over Route 40/41 to Cianwood 70-80 s, SecretPotion from the Pharmacy 23 s.
- [ ] **Stopped at "Storm Badge: defeat Chuck":** the Cianwood Gym puzzle needs Strength: boulders at (3,7), (4,7), (5,7) block the only way north (original `maps__CianwoodGym.asm` uses `SPRITEMOVEDATA_STRENGTH_BOULDER`, and `HM_STRENGTH` comes from the Olivine Café sailor, `maps__OlivineCafe.asm:18`). Still to script: fetch HM04 at the Café, teach Strength (`teachFieldMove`), and a boulder-push solver for the gym; then Chuck, back by Surf, the potion for Amphy, Jasmine. Stages 41-43 are written but have never run.
- [ ] A full from-scratch run through the new stages was not done in this task (time); only resume runs from the Morty save.
- Playthrough-only workarounds: `teachFieldMove` (save rewrite, replaces the lead's Earthquake with Surf; the game's own rule "a party Pokémon must know SURF" is real, as in the original). The walker treats water as walkable on Route 40/41 and Cianwood only while surfing, and mirrors `stairLedges.ts` for the Dance Theater stage stairs (walker JSON keeps the HOP value). Lighthouse routes are searched over the maps' own warps, including the holes (4F (8,3)/(9,3) drop to 3F).
- Surfing is not in `window.__crystalDebug()`, so the script proves Surf by stepping onto the water.
- Seen, not changed: the Dance Theater Admirer wanders in our game (the original stands still, `maps__DanceTheater.asm` `STANDING_UP` at (7,10); ours starts at (7,11)); the script retries.

## Live playthrough Jasmine to Pryce (task 352), 2026-12-28
- Added `scripts/playthrough-jasmine-to-pryce.cjs` (stages 43-53) and wired it into `scripts/browser-playthrough.cjs` (`--resume after-jasmine*.save.json` skips the earlier stages; the run writes `after-pryce.save.json` only when every stage passes). Intermediate saves `after-jasmine-wip-*.save.json` are written inside the stages for quick resumes.
- Passing on resume runs (each stage well under 120 s): Ecruteak, Route 42 (Mt. Mortar land crossing: Route 42 (10,5), Mortar outside (11,21), inside (29,47), outside (37,33), Route 42 east), Mahogany Town, Route 43 (grass maze; the Rocket toll gatehouse is walled off in the walker), Lake of Rage (Surf, Red Gyarados, Red Scale, Lance), Mahogany Mart staircase, Hideout B1F (security terminal), B3F password grunts.
- [x] *(Not a game bug; fixed in `scripts/browser-playthrough.cjs` and passed in live Jasmine → Pryce run.)* Previously stopped at "Rocket Hideout B3F: open the office door, beat Petrel" at `(16,2)` stepping RIGHT toward `(17,2)`. Verified against `public/assets/data/maps/team_rocket_base_b3f.json` (`col=0`) and `public/assets/data/overworld_items.json` (`team_rocket_base_b3f_17_2_ice_heal`, Ice Heal item ball at `(17,2)`, matching `maps__TeamRocketBaseB3F.asm`): the walker was blocked by the uncollected item ball and now routes around uncollected item balls.
- [ ] Not reached (written, never run): office keypad, Petrel, Murkrow, B2F transmitter door, Ariana, three Electrodes with HM06, then Pryce and the Glacier Badge (the Pryce stage is not written yet).
- [ ] No from-scratch run (about 25 minutes) was made; only resume runs.
- Playthrough-only workarounds: `teachFieldMove` re-registered at stage 43 so checkpoint boosts keep Surf and Strength after `--resume`; walker-side copy of the lake grid with water walkable while surfing; walker-side walls on the Route 43 gatehouse doors; walker-side opening of the office and transmitter door tiles after the game's own flag is set.
- Seen, not changed: the Mahogany Town JSON has a wall column at x=1 (rows 8-15) and ledge-like side walls on row 16, so the town is entered only through the map's own connection tiles; the live run walked in fine.

## Live playthrough Clair to Red (task 357), 2026-12-28
- Stage 62 (Dragon's Den and Shrine) now passes live on `--resume after-pryce-wip-clair.save.json`: the Rising Badge and TM24 are in the save and `after-clair.save.json` is written. Cause of the earlier stop: in classic mode the game requires a party Pokémon that knows Whirlpool (`ModernHMFieldChecks.checkWhirlpool`, "A POKéMON in your party must know WHIRLPOOL"); the script now teaches it with `teachFieldMove` (replaces Return) before the stage. Not a game bug.
- Added `scripts/playthrough-clair-to-red.cjs` (stages 63-67: Dragon's Den back to Blackthorn, Route 45/46/29, Surf over Route 27, Route 26, Victory Road Gate and Silver, Elite Four, Lance, Hall of Fame; `runKantoToRedStages` is only a stub that stops with the missing Kanto badges) and `scripts/playthrough-nav.cjs` (shared hop/follow/useTile helpers). `browser-playthrough.cjs` resumes from `after-clair*` / `after-league*` saves.
- [x] *(Not a game bug; fixed in `scripts/playthrough-clair-to-red.cjs`.)* Previously stopped at stage 63 on Route 46: `route_46.json` matches `scripts/pokecrystal_raw/maps__Route46.blk` (south edge is solid trees; exit is gate warps `(7,33)`/`(8,33)` to `route_29_route_46_gate`). Stage 63 now hops through `route_29_route_46_gate`.
- [ ] Stages 64-67 (Surf New Bark Town to Route 27, Victory Road, Elite Four, Lance, Hall of Fame) are written but never run; warp coordinates come from the map JSONs, not from a live run.
- [ ] Kanto (eight badges in an allowed order, Oak's permit, Mt. Silver, Red) is not automated; the headless `tests/world/playthroughClairToRed.test.ts` already holds a route to follow.
- [ ] No from-scratch run was made.

## Kanto playthrough part 1 (2026-12-28)
- [x] *(Fixed in `EliteFourAndChampionInteractions.ts`, `OverworldWarpProgressionGuards.ts:203`, `SaveStateReconciler.ts`, and `tests/world/indigoPlateauEliteFour.test.ts`; Kanto part 1 passed live on 2026-12-29.)* `scripts/playthrough-kanto-part1.cjs` previously stopped in Lance's Room after Hall of Fame because the save rested in `lances_room` and the sealed-door guard checked `!hall_of_fame_inducted` improperly; saves now happen after warping to `new_bark_town (13,6)`, south doors unlock when `hall_of_fame_inducted` is set, and Continue from any of the 6 E4/HoF maps lands in New Bark Town.
- [ ] The original has Prof. Elm hand over the S.S. TICKET in his lab after the Hall of Fame (`maps__ElmsLab.asm`, `EVENT_GOT_SS_TICKET_FROM_ELM`); this game gives it at Lance. No Elm ticket scene exists.
- [ ] The S.S. Aqua only sails from Olivine on Mon/Fri (game rule, real clock): the ship stage fails with a clear message on other days.

- Kanto playthrough (part 1/2): the S.S. Aqua 1F stage was fixed in the walker only and has NOT been re-run in a browser (the implementer may not start servers). Re-run `--resume test-results/playthrough/after-hall-of-fame.save.json` and fix part 1 and part 2 stage by stage; per-stage timings are still unknown.

- [ ] Saffron City and Routes 5/6/7/8 have map-edge connections in our data (`route_5` SOUTH, `route_6` NORTH, `route_7` EAST, `route_8` WEST, plus the four on `saffron_city`) that the original does not have: `maps__SaffronCity.asm` and `maps__Route6.asm` contain no `connection` lines, so Saffron is entered only through the gate buildings (Route 6 gate at (6,1)). Removing them is blocked by `tests/MapDataEndgameAndDoors.test.ts` lines 266-273, which assert the connections exist (contradicts the original). Needs a task with a written exception for those 8 lines, then drop the connections in `scripts/phases/phase15.cjs` `patchConnections` and the map JSON. The Kanto part 1 walker now routes around them (`mapPath` in `playthrough-kanto-part1.cjs`) and has NOT been re-run in a browser.

- [x] *(Not a game bug; route matches original Pokémon Crystal `scripts/pokecrystal_raw/maps__Route9.asm:210` and `maps__Route10North.blk`.)* Kanto part 2 playthrough previously stopped at "Lavender Radio Tower EXPN Card" looking for an on-foot path to the Rock Tunnel door `route_9 (48,15)`. In the original game too, `route_9 (48,15)` is reached via `route_9` → Surf `(55,4)` → `route_10_north`, not across Route 9 on foot. Verified by live Kanto part 2 PASS (Lavender Radio Tower EXPN Card passed in 58.1 s, 2026-12-29).

- Violet City south gate: attendants at (14,33),(15,33) block Route 32 until `route32_attendant_cleared`; not in the original VioletCity object list. Documented in `badgeStageWarpReachability.test.ts` as a story gate (opens at stage 1); decide whether to keep.

## Modal keyboard floor (focus in, Escape, focus back), 2026-12-29
- Done: `DialogFocusScope` in `src/ui/dialogFocus.ts`; Mission Log, Pokégear map, Day-Care and Kurt forge now move focus in, trap Tab and return focus to the opener. Extended with `trapDialogFocus` / `DialogFocusScope` on Trainer Card (`TrainerCardAndSaveRenderer` + `StartMenuUI`), Radio Tower Quiz, Dept. Store Elevator, Diploma, Unown Words, Ruins Puzzle, Bug Contest Swap, Naming (confirm returns focus; mandatory rival prompt keeps no Escape cancel), and Bug Report Modal (also added Escape close). `tests/ui/modalEscapeAndFocusReturn.test.ts` now covers 28 modal cases.
- [ ] Still not yet checked for focus-in / Escape / focus-return in this exact style: Slot Machine, Card Flip, Pokégear modal/radio panel, Party Summary sub-view, battle bag/party/move sub-menus, Box Release confirmation, Title Screen modals (overwrite/options/save), overworld cutscene modals (trade/fieldRest/heal/starter/kyleTrade), and dialogue box. Several have role/name/trap tests (`modalDialogRolesBatch1-4`).

## One-run playthrough, new game to Red (NOT yet passing end to end), 2026-12-29
- Script changes only: `browser-playthrough.cjs` now writes `after-red.save.json` at the end and prints every stage's time; `playthrough-falkner-to-whitney.cjs` no longer talks to the Route 32 attendant (removed from the game on purpose, see the Violet City note above; `violetRoute32Attendant.test.ts` guards it).
- Unbroken run 2 (no `--resume`): 28+ stages passed from boot to Route 36, then STOP at "Route 42: cross the west half, then Mt. Mortar to the east half" (player ended on Mt. Mortar 1F outside at (11,21), no path to the Route 42 door; party was 2 Pokémon). Total 1159 s. The same stage passes in 19.1 s when resumed from `after-jasmine.save.json`, so the difference is run state (possibly a trainer fight or position left by the earlier stages), not the map.
- A resume from `after-jasmine.save.json` then stopped at "Rocket Hideout B3F: get the two passwords" (no BFS path on B2F from (3,14) to the B3F warp, many NPCs listed as blocked). Not investigated; may be a game change since the last passing piece run.
- Next: find why the continuous run leaves the Mortar hop stuck; fix B2F routing; rerun the whole story in one go.

## Overworld frame-time baseline (4x CPU throttle, SwiftShader), 2026-12-31
- Done: Added `scripts/playthrough-perf.cjs` (`--perf` flag in `scripts/browser-playthrough.cjs`), recorded baseline in `docs/perf-baseline-2026-12-31.md`, and added `tests/OverworldTickerPerf.test.ts` (10,000 simulated frames under 1 ms/frame on real `goldenrod_city.json` and `route_32.json`).
- [ ] Cianwood Eusine: the approach walk runs while the Suicune text is read (existing test `suicuneAndBeastsCutscenes.test.ts` needs the talk to open without waiting), not a strict wait as in the original. Copycat's House 2F dolls (6,1)/(7,1) stay unplaced (wall tiles; `NpcPathAndSpriteAudit.test.ts:377` forbids it and needs a written test exception).
- [ ] Profile on a real mid-range phone with hardware WebGL (headless SwiftShader run showed `p95 = 33.4 ms` at the 2-vsync 60 Hz boundary with 4x CPU throttle) and investigate occasional single-frame max spikes (Goldenrod City hit `383.3 ms` once in run 2 vs `50.0 ms` in run 1).
- [ ] Shop SELL quantity confirm: Escape/B closes the whole shop, but the original (`engine/items/mart.asm` SellMenu loop) returns to the sell list. `tests/ui/martSelling.test.ts` ("changes nothing on CANCEL or Escape") pins the close, so fixing it needs a written test exception.
- [ ] (2027-01-01, cosmetic batch A) Three battle texts still differ from the original but are pinned by existing tests, so not changed: `Hit 1 times!` (tests/battle/multiHitMoves.test.ts:204), Present on a full-HP target `refused the gift!` (tests/battle/variablePowerMoves.test.ts:104), and `<TARGET>'s unaffected!` (tests/battle/ohkoAndCounterMoves.test.ts:97). Needs a written test exception.
- [ ] (2027-01-01, cosmetic batch B) `cianwood_gym_guide` should use the original SPRITE_GYM_GUIDE (`gym_guide`), but `tests/world/cianwoodGymChuck.test.ts` (fixed sprite-file table: fat_man/boy/teacher/boulder) rejects it, so it stays `boy`. Needs a written exception to add `gym_guide` to that table.
- [ ] (2027-01-01, audio/radio/Pokégear parity) Eight maps keep a BGM track that differs from their original song because older tests pin it: `mr_pokemons_house`, `route_30_berry_house` (original Cherrygrove song; test pins route_29: tests/AudioManager.test.ts:31-32), `day_care`, `day_of_week_siblings_house` (Azalea song; tests/Route34DayCare.test.ts:449, tests/world/dayOfWeekSiblingsHouse.test.ts:83), `saffron_city` (Viridian song; tests/AudioManager.test.ts:56), `route_35_national_park_gate`, `route_36_national_park_gate` (Goldenrod song; tests/Route35NationalParkRoute36.test.ts:525-526), `route_34_ilex_forest_gate` (Route 36 song; tests/AzaleaAndIlexCompletenessAudit.test.ts:300). Listed in tests/audio/originalMapMusicParity.test.ts.
- [ ] (2027-01-01, audio/radio/Pokégear parity) Only 17 BGM tracks exist for ~45 original songs (no separate Pokémon Center, Lake of Rage, Union Cave, Lighthouse, Tin Tower... songs); same original song now always plays the same stand-in. Real per-song tracks need new audio.
- [ ] (2027-01-01, audio/radio/Pokégear parity) Pokégear phone book: only the 10 gift callers plus Mom/Elm/Bill/Buena calls exist; the other original contacts (Jack, Huey, Gaven, Beth, Reena, Joey, Ralph, Liz, Anthony, Todd, Irwin, Arnie, Chad, Brent, Vance, Kenji, Parry, Erin, Bike Shop) have no number/call/rematch feature. That is a feature, not a data fix.
- [ ] (2027-01-01, phone callers) Gift callers now roll like the original caller scripts, but rematches are not built: where the original rings "wants to battle" (`ENGINE_*_READY_FOR_REMATCH`; Jose, Alan, Dana, Tully, Tiffany 1/3, Wilton 1/2) we ring nothing. Also missing: the weekday/time "ready" flags from calling a trainer yourself (Jose Sat night, Alan Wed day, Dana Thu night, Tully Sun night, Tiffany Tue day, Wilton Thu morning, Gina Sun day, Wade Tue night), Bug-Catching-Contest reminder calls (Wade, Derek, Beverly), "found a rare POKéMON" calls, and the other 19 contacts (see the entry above).
- [ ] (2027-01-01, cosmetic batch G) Left COSMETIC on purpose: the Ice Path exit lands at `(56,6)` (pinned by `tests/world/route44AndIcePath.test.ts:158`; the original lands on the door tile `(56,7)`); `victory_road_gate_kanto_guard` disappears on `champion_defeated` (original: `EVENT_FOUGHT_SNORLAX`, `maps__VictoryRoadGate.asm:119`), pinned by `tests/world/playthroughClairToRed.test.ts:333`; NPCs that move in the original but stand still here were not audited (only the STILL/STANDING direction was). The other QA rows are live-browser checks, tooling/dependency hygiene or licence notes that data cannot settle.
- [ ] (2027-01-02, obtainability) Gifts, statics, prizes, starters and roamers are code-side: the new audit only checks that gameplay code names each species; the per-entry proof is in giftsStaticsTradesMartsParity and GiftAndStaticEncountersAudit. Nothing found missing.
- [ ] (2027-01-02, breeding parity) Day Care differences left because existing tests pin them: (a) the egg roll happens on every 256th step; the original counts down `wStepsToEgg` (random ≥150, then a fresh random byte after each roll) per step, pinned by `tests/world/dayCareLifecycle.test.ts` and `dayCareGenderRule.test.ts`; (b) every egg has `eggSteps` 256, the original hatches after the species' "step cycles" × 256 steps (`base_stats`, e.g. Pikachu 10, Odd Eggs 20), pinned by `PokemonFactory.test.ts:13`, `Route34DayCare.test.ts:341`, `eggHatchLevel5.test.ts:228`; (c) a Nidoran♀ egg turns into Nidoran♂ at roll ≥ 0.5, original ≥ 129/256 (pinned by `dayCareGenderRule.test.ts:244`); (d) DVs check (already listed above). Egg-move inheritance, Odd Egg data and the Day-Care Man/Woman texts were not compared in this task.
- [ ] (2027-01-02, phone perf) National Park (40x54) frame rate at 4x throttle was only measured while the machine was loaded (33-52 ms mean). Re-run the perf script (`docs/perf-2027-01-02.md`) when the queue is idle or on a real phone, and profile the renderer if it stays below 50 fps.
