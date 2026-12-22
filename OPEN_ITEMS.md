# Open items (noticed, not yet queued)

## Project review, 2026-11-28
- [ ] Enable TypeScript `strict` (33 errors when measured on 2026-11-28 and 2026-12-19; 6 errors in 5 files before this task, **3 errors remain in 2 files**, so `strict` is still off in `tsconfig.json`):
  - Fixed the 3 `p.status = undefined` TS2322 errors (`FastShipAndVermilionInteractions.ts:131`, `MahoganyRocketHideoutInteractions.ts:65`, `Route27AndTohjoFallsInteractions.ts:78`) by widening `PokemonInstance['status']` to `StatusCondition | undefined` in `src/types/pokemon.d.ts:76` (it was required `status: StatusCondition`, neither optional nor `| null`), and guarding `!useTarget.status || ` in `src/ui/battle/BattleBagAndPartySubModal.ts:347` (behavior unchanged; covered by `tests/ui/battleBagCureStatusGuard.test.ts`).
  - Remaining **2 errors**: `src/world/interactions/FieldObstacleDispatcher.ts:222` (`ctx.inventory.balls['master_ball']`, TS2551; `tests/world/ruinsOfAlphAndCelebiStoryArc.test.ts:188` expects `balls['master_ball']` to be `1`). Did **not** add `'master_ball'` to `PokeballId` because `FieldObstacleDispatcher.ts:220,222` (and its test) are the only places in the repo using `'master_ball'`; every other place uses `'master-ball'`. Fixing requires updating `FieldObstacleDispatcher.ts` and a written exception for `tests/world/ruinsOfAlphAndCelebiStoryArc.test.ts:187-188`.
  - Remaining **1 error** (pre-existing, not in the original 5): `src/ui/start-menu/PokedexModalRenderer.ts:368` (TS2769 on `rosterList?.addEventListener('keydown', (e: KeyboardEvent) => ...)` because `querySelector('#dex-roster-list')` returns `Element | null` instead of `HTMLElement | null`).
  - Runtime note (unchanged): `FastShipCabins_SW_SSW_NW.asm:73`, `TeamRocketBaseB2F.asm:170`, and `Route26HealHouse.asm:19` call `special HealParty`, while those 3 interaction handlers still assign `p.status = undefined` (pinned by tests) instead of `'NONE'`. Several battle/UI checks compare strictly against `'NONE'` (`BattleMoveAndItemExecutor.ts:261,436`, `BattleBagAndPartySubModal.ts:114,257,335`, `BagPartyTargetRenderer.ts:116`, `partyStylesAndSummary.ts:153`), so a Pokémon healed there has `status === undefined` rather than `'NONE'` until those handlers and tests are aligned.
  - Also noticed while aligning `AudioManager['playSfx']`: `src/world/OverworldItemfinderAndNpcStepper.ts:407` calls `ctx.audioManager?.playSfx?.('sfx_alarm')` (hidden by `OverworldTickerContext.audioManager: any`), and no `sfx_alarm` asset exists in `public/assets/audio/sfx/`.
- [ ] Type-check `tests/`: `npm run typecheck:tests` (`tsconfig.tests.json`, not part of `npm test` or the build). 155 errors in 58 files when measured on 2026-12-22; **102 errors in 22 files remain**.
  - 17 files with 3 to 11 errors were not attempted (mostly `tests/world/`).
  - `tests/world/issue50TwoPointWarpLinks.test.ts:68` (1 error): asserts `spriteType` is `'gold'`, which is not an `NpcSpriteType`.
  - `tests/AgentModularArchitectureSlice9.test.ts:211` (1 error): asserts the inspector HTML contains `'electric'`; the real `PokemonType` is `'Electric'`.
  - `src/ui/offline/OfflineManager.ts:60` (1 error, TS2556): appears only when `src` and `tests` are checked together; plain `tsc` is clean.
  - `tests/NpcPathAndSpriteAudit.test.ts:22` (1 error): `VALID_SPRITE_TYPES` holds names that are not in `NpcSpriteType` (e.g. `whirlpool`, `rattata`), so the test does not prove what its name says. Removing them (or adding them to the type) needs a written exception.
- [ ] Signs that cannot be read (found by type-checking, read from code, not tried in the running game): 9 `bgEvents` in `mahogany_town.json` (4), `route_43.json` (3) and `lake_of_rage.json` (2) have `text` but no `pages`, and `FieldObstacleDispatcher.ts:92` skips events without `pages`. `tests/bugfixes/githubIssues67And68.test.ts` checks the `text` field, so it passes anyway.
- [ ] Dev dependency advisories; fixing needs a major Vitest upgrade.
- [ ] Confirm two one-way warps: Goldenrod Underground switch room -> Goldenrod City; Underground warehouse -> Dept Store 1F.
- [ ] Not audited: mobile layout, ticker allocations, algorithm efficiency.
- [ ] Hygiene: `metadata.json` Gemini capability.

## agent-queue-kit adoption, 2026-11-29
- [ ] Many tests read source text instead of testing behaviour.

## Town map wild species, 2026-12-03
- [ ] No wild table anywhere contains mareep, flaaffy, girafarig, vulpix, mankey, pinsir or scyther, so they were removed from the town map; decide whether to add them to map encounters.
- [ ] Fishing rods (`old_rod`, `good_rod`, `super_rod`) follow-ups: Bag-use mechanics are wired in `src/world/interactions/FishingInteractions.ts` + `BagAndMartUI`/`BagPartyTargetRenderer`/`main.ts`, and all three rod givers — Route 32 Poké Center Old Rod, Olivine Good Rod House, and Route 12 Super Rod House — are implemented with canonical `pokecrystal` texts and YES/NO prompts; still open: registered key-item hotkey system, fishing cast emote/animation, swarm swapping for `qwilfish_swarm` / `remoraid_swarm`, unimplemented `whirl_island_cave` map, and live browser visual verification. Headbutt trees implemented in `src/world/interactions/HeadbuttInteractions.ts`.
- [ ] Bug-Catching Contest live encounters (`rollContestMon` wired into `national_park` grass encounters when `bugContestManager.state.isActive` is true) have not been inspected in a live browser session yet (verified via Vitest seeded tests and ticker forwarding).

## Water encounters parity, 2026-12-19
- [ ] `scripts/pokecrystal_raw/data__wild__kanto_water.asm` is not present in the local snapshot (only `data__wild__johto_water.asm`, `data__wild__johto_grass.asm`, and `data__wild__kanto_grass.asm` exist). `tohjo_falls.json` and `route_27.json` (plus other Kanto water maps such as `route_19`–`route_26`, `pallet_town`, `vermilion_city`, `cerulean_city`, `fuchsia_city`, `cinnabar_island`) have no `waterEncounters` because they are not in `data__wild__johto_water.asm`; `TOHJO_FALLS` and `ROUTE_27` appear in `data__wild__kanto_grass.asm`, so their water tables belong to the missing `kanto_water.asm` rather than `johto_water.asm`.
- [x] `blackthorn_city.json` water tiles fixed (2026-12-19): `scripts/generate-authentic-tiles.cjs` used `maps__unused__BetaBlackthornCity.blk` (0 water tiles) instead of canonical `maps__BlackthornCity.blk` (80 moat water tiles, all reachable from Poké Center, Gym, Dragon's Den, and Ice Path). Regenerated via `node scripts/generate-authentic-tiles.cjs blackthorn_city` and `node scripts/build-world-maps.cjs`, and moved `santos_of_saturday` from `(16, 16)` (wall on canonical map) to canonical `(22, 20)` (`maps__BlackthornCity.asm:345`).
- [ ] `dark_cave_violet_entrance.json` and `dark_cave_blackthorn_entrance.json` have canonical `waterEncounters` from `data__wild__johto_water.asm` (`MAGIKARP` 15/10/5), but currently contain `0` water tiles (`collisionGrid === 3`) because both are 20x18 placeholder maps not built by `scripts/generate-authentic-tiles.cjs` and `maps__DarkCaveVioletEntrance.{asm,blk}` / `maps__DarkCaveBlackthornEntrance.{asm,blk}` are absent from `scripts/pokecrystal_raw/`. Tracked in `MISSING_CANONICAL_BLK_ALLOWLIST` in `tests/world/waterTileReachability.test.ts`.
- [ ] `silver_cave_outside.json` has canonical `waterEncounters` from `data__wild__johto_water.asm` (`POLIWHIRL` 35/40, `POLIWAG` 35) and 4 water tiles at `(25..26, 4..5)`, but `0` are reachable from incoming warps or connections: `scripts/pokecrystal_raw/` lacks canonical `maps__SilverCaveOutside.blk`, so `scripts/generate-authentic-tiles.cjs` uses `maps__unused__BetaSilverCaveOutside.blk` whose 4 water tiles are sealed off by walls/ledges even under raw `kanto_collision.asm`. Tracked in `MISSING_CANONICAL_BLK_ALLOWLIST` in `tests/world/waterTileReachability.test.ts`.
- [ ] `scripts/generate-authentic-tiles.cjs` `isSouthLedgeRim` checks Johto 8x8 tile IDs (`0x4b`/`0x4c`/`0x4d`) for all `ts.isOutdoor` maps including `kanto`, turning Kanto floor tiles into `HOP_DOWN` (`4`) — e.g. `silver_cave_outside.json` has 784 `4` tiles instead of the 2 in raw `kanto_collision.asm`.
- [ ] `src/world/npcs/mahoganyToIndigoNpcs.ts` gives `santos_of_saturday` dialogue mentioning `SOFT SAND` (ground-type) while `maps__BlackthornCity.asm:242` and `daySiblingsAndElmDialogue.ts:138` use `SPELL TAG` (ghost-type).
- [ ] `blackthorn_city` visual appearance (Gym/Dragon's Den moat water tiles, animation frames, and Santos at `(22, 20)`) has not been inspected in a live browser yet.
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
- [ ] Visual appearance of the Trainer Card (including the `CONTEST SCORES` button, its 44px rendered height, and `:focus-visible` ring), Contest Leaderboard, and Save Confirm modals has not yet been inspected in a live browser.

## Start menu & BUG button layout, 2026-12-19
- [ ] Modals mounted outside `#modal-container` inside `#overworld-hud-container` (`z-index: 10` stacking context, below `#github-report-issue-btn`'s `z-index: 50`) are not covered by the `#modal-container:has(...) ~ #github-report-issue-btn` CSS rule: `#rival-naming-modal` (`NamingModalUI.ts`, `z-index: 1000` trapped in `z-index: 10`), `#pokegear-modal` (`OverworldHUDTemplate.ts`), and `#starter-choice-modal` / `#pokecenter-heal-overlay` / `#field-rest-overlay` / `#pokemon-trade-overlay` (`OverworldCutsceneAndPokegearModals.ts`). (`#kyle-trade-confirm-modal` at `z-index: 95` on `document.body` and `#github-report-modal-card` at `z-index: 99` on `#ui-overlay` already paint above the button.)
- [ ] Start menu position below the BUG button and 9-row fit at `375x700` were proved by CSS/rect evaluation tests only; not yet visually verified in a live full-app browser session (the `#modal-container` hide rule was verified in headless Chrome against real `index.html` CSS + bundled UI components at `375x700` and `1280x800`, not yet inside the full booted app).

## Keyboard focus-visible styles, 2026-12-19
- [ ] Visual appearance of the `#FFD028` `:focus-visible` outline while tabbing through live buttons, inputs, and selects has not yet been inspected in a real browser.

## Reduced motion styles, 2026-12-19
- [ ] Non-reduced-motion CSS still contains 13 `transition: width` bar animations across `src/ui` (`PartyManagementUI.ts`, `battleHudStyles.ts`, `PokedexModalRenderer.ts`) and `index.html` (`#loader-progress-fill`) — out of scope for removing `transition: all`.
- [ ] Reduced-motion rendering (and the `#title-unlock-gate` prompt resting at `opacity: 1`) has not yet been visually inspected in a real browser with `prefers-reduced-motion: reduce` enabled.

## Explicit CSS transitions, 2026-12-19
- [ ] Live browser visual verification of the 14 converted transitions across the 8 screens has not been performed yet.
- [ ] `#box-release-btn` in `src/ui/BoxManagementUI.ts:587-598` sets `background`, `color`, and `border` with `!important` inline, overriding its JS `mouseenter`/`mouseleave` color/border hover changes in a real browser (left untouched since only `transition: all` was in scope).

## Pewter City Silver Wing, 2026-12-19
- [ ] `tests/world/townMapWildSpecies.test.ts:89` still mentions "no in-game Silver Wing giver yet — see OPEN_ITEMS.md" inside its `mechanism` text (left untouched to avoid editing existing tests).
- [ ] Pewter City Gramps overworld sprite/dialogue and the `SILVER WING` `KEY ITEM` card in `BagAndMartUI` have not yet been visually inspected in a live browser.

## Map species ID normalization, 2026-12-19
- [ ] Live browser visual verification of Nidoran♂/♀/Farfetch’d wild battles, Town Map cards, and Pokédex habitat chips has not been performed.
- [ ] Running `scripts/sync-canonical-wild-encounters.cjs` without map ID arguments would also overwrite two unrelated maps: `burned_tower_b1f.json` (removing the documented `magmar` extra asserted by `tests/world/burnedTowerAndEcruteakGym20Bugs.test.ts`) and `ruins_of_alph_outside.json` (replacing its 0 grass encounters with the script's hardcoded `unown` override, whereas `scripts/pokecrystal_raw/data__wild__johto_grass.asm:369-395` lists Natu/Smeargle/Wooper/Quagsire).

## Moon Stone evolvers & trainer species IDs, 2026-12-19
- [ ] `src/world/npcs/newBarkToSproutTowerNpcs.ts` lines 522 (`sage_troy`, Lv. 7) and 546 (`elder_li`, Lv. 10) still use `'hoot-hoot'` instead of canonical `'hoothoot'`. `tests/MapData.test.ts:607` asserts `speciesId: 'hoot-hoot', level: 10`, so changing `elder_li` requires a written exception to update that test.
- [ ] `src/world/npcs/goldenrodCityNpcs.ts:147` (`cooltrainer_kate` on `route_34`) has an invalid move `'spikedepp'` on her Cloyster, which throws `Move "spikedepp" does not exist in Dex.` inside `BattleController.buildTrainerTeamInstances`.
- [ ] `src/ui/start-menu/pokedexData.ts:19` uses `id: 'hoot-hoot'` instead of `'hoothoot'`.
- [ ] `src/ui/battle/BattleBagAndPartySubModal.ts:367-380` (`allBallMeta`) omits Kurt's custom Apricorn balls (`moon-ball`, `lure-ball`, `level-ball`, `heavy-ball`, `love-ball`, `friend-ball`), so players cannot select a Moon Ball from the Battle Bag UI even though `CatchCalculator` supports it and `KurtCraftingManager` crafts it.
- [ ] `scripts/pokecrystal_raw/` does not include `data__pokemon__evos_attacks.asm` or item-effect asm files to compare Gen 2 Moon Ball / Moon Stone rules directly against the disassembly (checked via `@pkmn/dex` Gen 2 evolution data instead).

## Pokédex roster keyboard buttons, 2026-12-19
- [ ] Full-app live browser verification of the Pokédex modal (`npm run smoke` / interactive session) was not run in this task; only standalone headless Chrome DOM verification and Vitest suites were run.

## MockDomEnv attribute parser, 2026-12-19
- [ ] 5 UI test files keep local quote-aware `parseHtmlTree` / tag-scanner helpers (also needed for nested DOM tree parsing) whose comments still reference the old `MockElement.innerHTML` truncation: `tests/ui/pokedexRosterTypography.test.ts`, `tests/ui/pokedexRosterKeyboard.test.ts`, `tests/ui/pokedexModalTypography.test.ts`, `tests/ui/trainerCardAndSaveStyles.test.ts`, and `tests/ui/pokedexModalStyles.test.ts`.
- [ ] `MockElement.innerHTML` still parses tags flatly with `/<([a-z0-9]+)([^>]*)>/gi` (it does not build a nested tree or allow literal `>` inside quoted attribute values).
- [ ] 11 private `MockElement` clones in `tests/` still return `this.attributes[attr] || null` from `getAttribute`: `tests/ui/issue47MenuMissionsKeybind.test.ts`, `tests/ui/issue48SaveExportImportUI.test.ts`, `tests/ui/titleScreenSaveExportImport.test.ts`, `tests/RuinsPuzzleModalUI.test.ts`, `tests/DoubleBattles.test.ts`, `tests/PartyManagementUI.test.ts`, `tests/MapTileIntegrity.test.ts`, `tests/BugContestTournaments.test.ts`, `tests/BoxManager.test.ts`, `tests/RivalAndAzalea.test.ts`, and `tests/TownMapUI.test.ts`.

## Lockfile sync & bun.lock check, 2026-12-19
- [ ] `bun.lock` is unused by scripts, README, `package.json`, and `.github/workflows`, and is only read by `tests/PackageDependencies.test.ts:101`. Deleting `bun.lock` requires a written exception to remove the `bun.lock` read/assertion from that test; until then, `playwright-core` (`^1.65.1` / `1.65.1`) was added by hand, while `@vitest/coverage-v8` (`^2.1.9`) and its transitive dependencies remain missing from `bun.lock`.

## Modal dialog ARIA roles (Batch 1), 2026-12-19
- [ ] Nested release confirmation dialog `#release-confirm-card` in `src/ui/box/BoxStylesAndReleaseModal.ts` (outside the 6 files in Batch 1) still lacks `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`/`aria-label`; include in Batch 2 along with the remaining modals.
- [ ] `src/ui/DayCareModalUI.ts` uses `card.setAttribute?.(...)` solely because `tests/Route34DayCare.test.ts`'s private `MockElement` omits `setAttribute` (left untouched to avoid editing an existing test); remove `?.` if `tests/Route34DayCare.test.ts` is migrated to `tests/helpers/MockDomEnv.ts`.
- [ ] Live browser / screen-reader announcement verification of the 6 updated dialogs has not been performed yet (only Vitest DOM tests were run).
- [ ] `scripts/pokecrystal_raw/` contains maps, tilesets, trainers, wild encounters, overworld/bug-contest asm, and palette/gfx files only (no menu/dialog UI asm files).

## Modal dialog ARIA roles (Batch 2), 2026-12-19
- [ ] Modals still left out (not in Batch 2 scope; still lack `role="dialog"`, `aria-modal="true"`, and accessible names):
  - `#release-confirm-card` in `src/ui/box/BoxStylesAndReleaseModal.ts`
  - `#bug-contest-leaderboard-modal` in `src/ui/start-menu/StartMenuDomSetup.ts` / `TrainerCardAndSaveRenderer.ts`
  - `#save-confirm-modal` in `src/ui/start-menu/StartMenuDomSetup.ts` / `TrainerCardAndSaveRenderer.ts`
  - `#move-learn-modal` in `src/ui/battle/BattleMoveMenuAndForgetModal.ts`
  - `#evolution-scene-modal` in `src/ui/EvolutionSceneUI.ts`
  - `#starter-choice-modal`, `#pokegear-modal`, `#pokecenter-heal-overlay`, `#field-rest-overlay`, and `#pokemon-trade-overlay` in `src/ui/OverworldHUDTemplate.ts` / `src/ui/hud/OverworldCutsceneAndPokegearModals.ts`
  - `#kyle-trade-confirm-modal` in `src/ui/OverworldModalRegistry.ts`
  - `#title-overwrite-modal`, `#title-options-modal`, and `#title-save-modal` in `src/ui/TitleScreenUI.ts` / `src/ui/title/TitleScreenModalsAndStyles.ts`
- [ ] `src/ui/NamingModalUI.ts`, `src/ui/RadioTowerQuizUI.ts`, and `src/ui/DeptStoreElevatorUI.ts` use `card.setAttribute?.(...)` solely because private `MockElement` stubs in `tests/ProgressionNarrative.test.ts` (`NamingModalUI.ts`) and `tests/GoldenrodCity.test.ts` (`RadioTowerQuizUI.ts`, `DeptStoreElevatorUI.ts`) omit `setAttribute` (left untouched to avoid editing existing tests); remove `?.` if those tests are migrated to `tests/helpers/MockDomEnv.ts`.
- [ ] `src/ui/DeptStoreElevatorUI.ts` displays the hardcoded title `GOLDENROD DEPT. STORE // ELEVATOR DIRECTORY` even when opened inside Celadon Dept. Store (`currentMapId.includes('celadon')`); left unchanged since only ARIA attributes/IDs were in scope.
- [ ] Live browser / screen-reader announcement verification of the 10 updated dialogs has not been performed yet (only Vitest DOM tests were run).

## Image alt text audit (task 036), 2026-12-22
- [ ] Item icons shown beside their own name (Kurt's ball, battle bag balls, Radio Card, Day-Care egg icon) keep a descriptive `alt`; switch to `alt=""` if they count as decorative (screen readers currently hear the name twice).
- [ ] Alt text has not been checked with a real screen reader (only source scan and Vitest mock-DOM tests).

## Map script `giveitem` / `verbosegiveitem` parity audit, 2026-12-22
- [ ] Implemented 5 plain-gift NPCs (canonical `scripts/pokecrystal_raw/` text, one-time grant, original event flag): `route_32` (`Route32RoarTMGuyScript`, `TM_ROAR`/`TM05`), `route_28_steel_wing_house` (`Celebrity`, `TM_STEEL_WING`/`TM47`), `viridian_city` (`ViridianCityDreamEaterFisher`, `TM_DREAM_EATER`/`TM42`), `route_2_nugget_house` (`Route2NuggetHouseFisherScript`, `NUGGET`), and `radio_tower_3f` (`RadioTower3FCooltrainerFScript`, `TM_SUNNY_DAY`/`TM11` gated by `radio_tower_liberated`).
- [ ] Remaining unimplemented / divergent scripts (tracked in `ALLOW_LIST` of `tests/world/giveitemMapScriptParity.test.ts`):
  - **Existing test contradiction:** `ecruteak_itemfinder_house` `EcruteakItemfinderGuy` (`ITEMFINDER`) — `tests/EcruteakCityAndMorty.test.ts:252` pins `item_man`'s upgraded Dowsing Machine dialogue rather than the original `verbosegiveitem ITEMFINDER` yes/no prompt.
  - **Conditional / multi-step scripts:**
    - `bills_house` `BillsGrandpa` (`LEAF_STONE`, `FIRE_STONE`, `THUNDERSTONE`)
    - `dragons_den_b1f` `DragonsDenB1FDragonFangScript` (`DRAGON_FANG`, GS leftover scripted item ball)
    - `goldenrod_poke_center` `GoldenrodPokecenter1FPokefanF` (`EON_MAIL` / `REVIVE` trade)
    - `lake_of_rage_magikarp_house` `MagikarpLengthRaterScript` (`ELIXER`, Magikarp length record reward)
    - `mahogany_town` `RageCandyBarMerchantScript` (`RAGECANDYBAR`, paid merchant)
    - `radio_tower_1f` `RadioTower1FLuckyNumberManScript` (`PP_UP`, Lucky Number lottery reward)
    - `vermilion_city` `VermilionGymBadgeGuy` (`HP_UP`, 16-badge reward)
    - `route_25` `TrainerCooltrainermKevin` (`NUGGET`)
    - `route_34` `TrainerCooltrainerfKate` (`SOFT_SAND`)
  - **Vending machines & Game Corner prize counters:**
    - `celadon_dept_store_6f` `CeladonDeptStore6FVendingMachine` (`FRESH_WATER`, `SODA_POP`, `LEMONADE`)
    - `goldenrod_dept_store_6f` `GoldenrodVendingMachine` (`FRESH_WATER`, `SODA_POP`, `LEMONADE`)
    - `celadon_game_corner_prize_room` `CeladonPrizeRoom_tmcounterloop` (`TM_DOUBLE_TEAM`, `TM_HYPER_BEAM`)
  - **Phone callback gifts (Pokégear):**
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
- [ ] `BugContestSpecimenSwapModal` is not tracked in `OverworldModalRegistry.isAnyModalOpen()` (its own Escape handler already safely defaults to `'keep'` and destroys the overlay).
- [ ] `kyle-trade-confirm-modal` (built inline in `OverworldModalRegistry.openKyleTradeModal`) has no Escape handler and is not tracked in `isAnyModalOpen()`.
- [ ] `NamingModalUI` (rival naming prompt) intentionally ignores Escape because it is a forced prompt with no cancel button.
- [ ] `EvolutionSceneUI` intentionally allows B/Escape cancel only during PROMPT/PULSE phases and locks during TRANSFORM/TRIUMPH climax.
- [ ] Escape behavior was verified via Vitest mock-DOM tests (`tests/ui/overworldModalEscape.test.ts`), not yet in a live browser session.

## CREDITS.md asset audit, 2026-12-22
- [ ] `public/assets/sprites/trainers/lance_front.png`: **Source to be confirmed** (80×80 8-bit colormap PNG; no script or doc in the repository references or fetches it).
- [ ] Upstream licenses not stated in this repository (to be confirmed and recorded in `CREDITS.md`): `pret/pokecrystal`, `nikouu/Pokemon-gen-2-style-tilemap`, `Sierraffinity/CrystalDust`, `PokeAPI/cries`, and Pokémon Showdown sprite server (`play.pokemonshowdown.com/sprites/`).
- [ ] `public/assets/audio/` (`bgm/`, `sfx/`) scripts invoke `ffmpeg` via `execSync`, which is an external CLI tool not listed in `package.json`.

## File size ceiling (`tests/FileSizeCeiling.test.ts`), 2026-12-22
- [ ] `scripts/*.cjs` files over 800 lines (not enforced by `tests/FileSizeCeiling.test.ts`, which covers `src/**/*.ts` only):
  - `scripts/generate-authentic-tiles.cjs` (6464 `wc -l` / 6465 newline-split lines)

## Corrupt & old save resilience audit, 2026-12-22
- [ ] User-facing toast notification on corrupt save discard / unknown `mapId` boot fallback (`overworldHUD.showToast(...)` is constructed after `initialMap` resolution in `src/main.ts`, so discarded/repaired saves currently fall back silently to a new game or `new_bark_town` without a toast).
- [ ] Browser/IndexedDB live verification of corrupt save loading has not been run yet (verified via Vitest tests using `localStorage` and direct `SaveManager.hydrateGameState` calls).

## Headbutt tree interactions, 2026-12-22
- [x] Implemented canonical `GetTreeScore` / `GetTreeMon` three-tier odds (`BAD` 10% common, `GOOD` 50% common, `RARE` 80% rare) from `scripts/pokecrystal_raw/engine__events__treemons.asm` and player Trainer ID (`0–65535`, created at new game, persisted in save, and backfilled + persisted on load for older saves).
- [ ] `GetFacingTileCoord` is not present in `scripts/pokecrystal_raw/` (it lives in `home/map.asm` in full `pokecrystal`); `HeadbuttInteractions.ts` uses this game's direct 0-indexed facing map coordinates `(facingX, facingY)` rather than an unverified `+4` border offset.
- [ ] `route_45.json` and `route_46.json` are mapped to `set: "canyon"` in `public/assets/data/headbutt.json`, but currently contain `0` placed `HEADBUTT_TREE` tiles (`jt_1e_1f_3e_3f`, `jt_m_1e_1f_3e_3f`, or `in_forest_26_27_36_37`).
- [ ] `scripts/pokecrystal_raw/` omits `data/text/common_*.asm` (`_AskHeadbuttText`, `_UseHeadbuttText`, `_HeadbuttNothingText`); exact tree-shake visual animation (`ShakeHeadbuttTree`) and Rock Smash boulder encounters (`getRockSmashEncounter`) are not wired yet.
- [ ] Headbutt tree interactions and Trainer ID persistence were verified via Vitest tests (`tests/world/headbuttInteractions.test.ts`, `tests/core/trainerId.test.ts`), not yet in a live browser session.

## Original map coverage audit, 2026-12-22
- [x] All 324 `scripts/pokecrystal_raw/maps__*.asm` files map 1:1 (0 missing, 0 collisions) to `public/assets/data/maps/*.json` (312 mechanical CamelCase → snake_case + 12 documented aliases verified by `.asm` warp targets) in `tests/world/originalMapCoverage.test.ts`.
- [ ] `scripts/pokecrystal_raw/constants__map_constants.asm` lists 388 map constants total, so **64** maps are absent from the local `maps__*.asm` snapshot. 20 of those already have game JSON maps (including `lav_radio_tower_1f` -> `lavender_radio_tower_1f` and `battle_tower_1f` -> `battle_tower_lobby`); the remaining 44 have neither a `.asm` file in the snapshot nor a JSON map:
  - **Johto:** `NATIONAL_PARK_BUG_CONTEST`, `RUINS_OF_ALPH_{HO_OH,KABUTO,OMANYTE,AERODACTYL}_{ITEM,WORD}_ROOM` (8), `GOLDENROD_DEPT_STORE_B1F`, `WHIRL_ISLAND_CAVE`, `ECRUTEAK_TIN_TOWER_ENTRANCE`, `WISE_TRIOS_ROOM`, `ECRUTEAK_LUGIA_SPEECH_HOUSE`, `GOLDENROD_HAPPINESS_RATER`, `GOLDENROD_PP_SPEECH_HOUSE`, `POKECOM_CENTER_ADMIN_OFFICE_MOBILE`, `ILEX_FOREST_AZALEA_GATE`, `BATTLE_TOWER_{BATTLE_ROOM,ELEVATOR,HALLWAY,OUTSIDE}`, `DAY_OF_WEEK_SIBLINGS_HOUSE`.
  - **Kanto:** `BILLS_OLDER_SISTERS_HOUSE`, `MR_FUJIS_HOUSE`.
  - **Beta / unused / link rooms:** `OLIVINE_HOUSE_BETA`, `SAFARI_ZONE_FUCHSIA_GATE_BETA`, `SAFARI_ZONE_BETA`, `POKECENTER_2F`, `TRADE_CENTER`, `COLOSSEUM`, `TIME_CAPSULE`, `MOBILE_TRADE_ROOM`, `MOBILE_BATTLE_ROOM`, and the 10 `*_POKECENTER_2F_BETA` maps (`CINNABAR`, `CERULEAN`, `ROUTE_10`, `VERMILION`, `PEWTER`, `FUCHSIA`, `LAVENDER`, `CELADON`, `VIRIDIAN`, `SAFFRON`).

## Gift Pokémon & Static Encounter Audit Gaps (verified against `scripts/pokecrystal_raw/maps__*.asm`)

- **Celadon Game Corner Prize Room (`maps__CeladonGameCornerPrizeRoom.asm:156,174,192`)** — Missing prize exchange handler and UI for Pikachu (Lv. 25), Porygon (Lv. 15), and Larvitar (Lv. 40). NPCs exist in `src/world/npcs/kantoCeladonNpcs.ts` with flavor dialogue only.
- **Team Rocket Base B1F Exploding Traps (`maps__TeamRocketBaseB1F.asm:454,464,474`)** — Missing floor-trap static battles (`BATTLETYPE_TRAP`): Voltorb (Lv. 23), Geodude (Lv. 21), and Koffing (Lv. 21).
- **Route 29 Catching Tutorial (`maps__Route29.asm:53,78,118`)** — Missing Rattata (Lv. 5) catching tutorial scripted encounter (`BATTLETYPE_TUTORIAL`).
- **Goldenrod Game Corner Prize Exchange (`maps__GoldenrodGameCorner.asm:192,210,228`)** — Species, levels, and coin costs match (Abra Lv. 5 / 100, Cubone Lv. 15 / 800, Wobbuffet Lv. 15 / 1500), but `GoldenrodExpansionInteractions.ts` awards each once sequentially with a money fallback (`cost * 10`) instead of a repeatable coin selection menu.
- **Egg hatch level (`EGG_LEVEL = 5` vs Lv. 1)** — `PokemonFactory.createEgg` (`src/battle/PokemonFactory.ts:422`) and `OverworldTickerCoordinator.ts:374` create/hatch eggs at Lv. 1 rather than Crystal's `EGG_LEVEL` (Lv. 5); deferred because existing unit tests cover the current `createEgg` contract.
- **Duplicate `dragon_elder` handler** — `BlackthornGymAndDragonDenInteractions.ts` is registered after `MidToLateJohtoQuestInteractions.ts` in `src/world/interactions/index.ts`, so it overwrites `dragon_elder` in `NpcInteractionRouter`'s `Map.set`, leaving `MidToLateJohtoQuestInteractions.ts:323` unused for that NPC (with a different Dratini moveset). Both now grant `EVENT_GOT_DRATINI` and `gift_dratini_extremespeed`.
- **Kenya (Spearow) & Shuckie (Shuckle) ASM source** — Present in our code (`GoldenrodExpansionInteractions.ts:111`, `OlivineAndVictoryRoadQuestInteractions.ts:264`), but their `special` definitions are not in `scripts/pokecrystal_raw/maps__*.asm` (only map scripts are vendored here).

## Canonical trainer parties audit, 2026-12-22
- Verified against `scripts/pokecrystal_raw/data__trainers__parties.asm` (541 parties parsed by `tests/world/trainerPartiesCanon.test.ts`).
- After aligning 30 data-only trainers across `azaleaToIlexNpcs.ts`, `goldenrodCityNpcs.ts`, `goldenrodBuildingsAndParkNpcs.ts`, `ecruteakToRoute39Npcs.ts`, `mahoganyToIndigoNpcs.ts`, and `route26And27Npcs.ts`:
  - `matched=310`, `exact=275`, `diff=35`, `missing/unmatched=13`, `noTeam=1`.
- [ ] **2 trainers pinned by existing tests that contradict `data__trainers__parties.asm`** (left untouched; require written exception to update the tests):
  - `violet_gym/falkner` (`FALKNER (1)`, L15): asm has Pidgey Lv.7 (`tackle, mudslap`) and Pidgeotto Lv.9 (`tackle, mudslap, gust`); ours has Pidgey Lv.9 and Pidgeotto Lv.13 (`gust, tackle, mudslap, roost`). Pinned by `tests/MapData.test.ts:629`.
  - `route_42/route_42_fisher_tully` (`FISHER (7)`, L1657): asm has Qwilfish Lv.18; ours has Lv.19. Pinned by `tests/world/route42AndMountMortar.test.ts:106`.
- [ ] **33 remaining data mismatches** tracked in `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts`:
  - Early/Mid Johto: `youngster_mikey` (len 1 vs 2), `bug_catcher_don` (len 1 vs 2), `fisher_justin` (len 2 vs 4), `firebreather_ray` (len 2 vs 1), `hiker_phillip` (len 1 vs 3), `pokemaniac_andrew` (len 1 vs 2), `ace_trainer_nick` (len 2 vs 3), `ace_trainer_gwen` (len 2 vs 4), `twins_amy` / `twins_may` (split from `TWINS (1)` len 1 vs 2), `bird_keeper_theo` (len 1 vs 5), `sailor_terrell` (len 2 vs 1), `bird_keeper_denis` (len 2 vs 3), `mount_mortar_1f_inside_markus` (moves), `mount_mortar_2f_inside_hugh` (moves), `lake_of_rage_raymond` (len 3 vs 4), `lake_of_rage_aaron` (len 1 vs 3), `route_45_blackbelt_kenji` (len 3 vs 4).
  - Kanto: `vermilion_gym_juggler_horton` (len 3 vs 4), `vermilion_gym_guitarist_vincent` (lv/species), `vermilion_gym_surge` (moves), `route_6_jerry` (lv 34 vs 37), `saffron_gym_sabrina` (order/levels/moves), `route_8_dwayne` (len 2 vs 4), `route_8_zeke` (len 1 vs 2), `route_8_tom` (len 2 vs 3), `celadon_gym_erika` (moves), `cerulean_gym_misty` (moves), `fuchsia_gym_janine` (moves), `fuchsia_gym_alice` (species), `route_17_biker_glenn` (lv 32 vs 30), `route_17_biker_charles` (species), `route_18_bird_keeper_boris` (lv).
- [ ] **13 unmatched/alias-only entries** (not single-entry name matches in asm): `rocket_grunt_1`, `rocket_grunt_2`, `rocket_grunt_3`, `route_24_rocket_grunt` (generic `GRUNTM` with 31 entries), `executive_proton`, `executive_ariana_radio_3f`, `archer_radio_3f`, `executive_proton_radio_4f`, `petrel_radio_5f` (unnamed `EXECUTIVEM/F` in Gen 2 asm), `rival_radio_2f`, `victory_road_rival` (`RIVAL1`, dynamic `RivalTeams.ts`), `firebreather_richard`, `route_6_debby`.

## Bag item visibility, 2026-12-22
- [x] `BagAndMartUI.renderItemsTab()` now renders every remaining owned key in `inventory.items` (not already drawn as medicine, repel, or evolution stone) with canonical Gen 2 item names via `getBagItemDisplayName()` in `src/ui/bag/BagItemCatalogs.ts` and count `x<n>`; berries also use `getBagItemDisplayName()`. Covered by `tests/ui/bagEveryItemVisible.test.ts` (caught 76 invisible/mismatched entries before the fix, including `nugget`, `elixer`, `max_elixer`, `rare_candy`, `nevermeltice`, Day sibling items, Underground herb/bargain items, fossils, `everstone`, `exp-share`, `leftovers`, etc.).
- [ ] **Poké Mart sell list does not exist:** `src/ui/bag/PokeMartRenderer.ts` only implements buying; there is no sell tab or sell list for valuables like `NUGGET`, `PEARL`, `BIG PEARL`, `STARDUST`, or `STAR PIECE`.
- [ ] **Legacy pocket / key-format mismatches** in `src/world/` (not changed in this task): several interactions write items directly to `inventory.items` instead of `addOverworldItemToInventory` — including balls (`ultra-ball`, `ultra_ball`, `lure-ball`, `lure_ball`, `master_ball`), `TM07`, `berry`, key items (`expn-card`, `machine-part`), and non-hyphenated `thunderstone` (which `getOwnedStoneCount` does not merge with `thunder-stone` / `thunder_stone`). They are now visible in the ITEMS tab, but remain unmerged with their canonical pockets/buttons.
- [ ] **`scripts/pokecrystal_raw/` omits `data/items/names.asm`:** canonical item names in `CANONICAL_ITEM_DISPLAY_NAMES` were checked against Gen 2 Crystal canon and `maps__*.asm` references (where present), not directly against `data/items/names.asm`.
- [ ] Non-catalog items in `renderItemsTab` are currently display-only (`ITEM` badge, name, count) with no Bag use/toss/hold action yet (e.g. `rare-candy`, `pp-up`, `escape-rope`, `ether`, `max-ether`, `elixer`, `max-elixer`, `hyper-potion`, `max-potion`, `full-restore`, `full-heal`, `ice-heal`, `max-revive`, `x-accuracy`).
- [ ] Live browser visual verification of the updated Bag modal has not been performed yet.

## Snapshot drift resolved, 2026-12-22
- [x] `tests/world/canonicalWaterEncounters.test.ts` & `tests/world/waterTileReachability.test.ts`: updated `scripts/sync-canonical-wild-encounters.cjs` to also parse `scripts/pokecrystal_raw/data__wild__kanto_water.asm`, synced all 24 Kanto water maps into `public/assets/data/maps/*.json` and `world_maps.json`, updated the expected count `38` → `62` (38 Johto + 24 Kanto), and fixed the connection offset unit bug in `tests/world/waterTileReachability.test.ts:90` (`(conn.offset ?? 0) * 2` → `conn.offset ?? 0`, matching `MapManager.ts` tile-unit offsets).
- [x] `tests/world/originalMapCoverage.test.ts`: added the 11 missing map JSONs (`ecruteak_tin_tower_entrance`, `wise_trios_room`, `whirl_island_cave`, and the 8 `ruins_of_alph_*_{item,word}_room` maps) to `public/assets/data/maps/` and rebuilt `world_maps.json` (`355` maps), updating `tests/MapTileIntegrity.test.ts:220` (`344` → `355`).
- [ ] **Placeholder interior layouts on the 11 newly added maps:** they use authentic `constants__map_constants.asm` dimensions, real `maps__*.asm` warp coordinates (with walkable target coordinates inside Ruins of Alph chambers), and existing tile keys (`in_tower_*`, `in_cave_*`, `in_ruins_of_alph_*`), but have not yet been decoded from their `.blk` files or populated with itemballs/NPCs.
