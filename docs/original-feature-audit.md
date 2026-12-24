# Original Feature Audit (Pokémon Crystal vs Crystal Overdrive)

Source of truth: `scripts/pokecrystal_raw/data__events__special_pointers.asm` (169 specials, copied verbatim from `.pokecrystal-ref/data/events/special_pointers.asm`) and `.pokecrystal-ref/engine/events/` (inspected 2026-12-23).

Legend:
- **present**: Core player-facing behavior is implemented in the referenced module(s).
- **partial**: Handler, UI, or related logic exists, but differs from or omits parts of the original special (details noted).
- **missing**: Not implemented in Crystal Overdrive.

Summary: **169 specials** (`40 present`, `33 partial`, `96 missing` — includes Link/Mobile/Printer/unused/hardware specials) and **55 event script families** (`31 present`, `15 partial`, `9 missing`).

Note: Unbound-style additions (Gen 4+ physical/special split, modern move data, Exp. Share modes/level caps, 1x/2x/3x speed, reusable TMs, extra Poké Balls, Link Stone, Mission Log, Unbound battle HUD, 14-box PC storage, effectiveness pills) are deliberately preserved and not listed as defects.

## 1. Specials Audit (`data/events/special_pointers.asm` — 169 Specials)

Every special name below appears exactly once in this file, checked by `tests/docs/originalFeatureAudit.test.ts`.

| Special | Category | Status | Owning File(s) | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `WarpToSpawnPoint` | Core | partial | `src/battle/BattleSessionController.ts`, `src/world/OverworldWarpAndMapTransitionController.ts` | Blackout/whiteout and Hall of Fame warps exist; not a generic spawn-point table special. |
| `SetBitsForLinkTradeRequest` | Communications | missing | — | Link cable trading is not implemented (Link Stone covers trade evolutions). |
| `WaitForLinkedFriend` | Communications | missing | — | Link cable communications not implemented. |
| `CheckLinkTimeout_Receptionist` | Communications | missing | — | Link cable communications not implemented. |
| `TryQuickSave` | Communications | missing | — | No link-room quick save; regular Save uses `src/core/SaveManager.ts`. |
| `CheckBothSelectedSameRoom` | Communications | missing | — | Link cable communications not implemented. |
| `FailedLinkToPast` | Communications | missing | — | Time Capsule not implemented. |
| `CloseLink` | Communications | missing | — | Link cable communications not implemented. |
| `WaitForOtherPlayerToExit` | Communications | missing | — | Link cable communications not implemented. |
| `SetBitsForBattleRequest` | Communications | missing | — | Link battles not implemented. |
| `SetBitsForTimeCapsuleRequest` | Communications | missing | — | Time Capsule not implemented. |
| `CheckTimeCapsuleCompatibility` | Communications | missing | — | Time Capsule not implemented. |
| `EnterTimeCapsule` | Communications | missing | — | Time Capsule not implemented. |
| `TradeCenter` | Communications | missing | — | Link Trade Center not implemented. |
| `Colosseum` | Communications | missing | — | Link Colosseum not implemented. |
| `TimeCapsule` | Communications | missing | — | Time Capsule not implemented. |
| `CableClubCheckWhichChris` | Communications | missing | — | Link cable communications not implemented. |
| `CheckMysteryGift` | Communications | missing | — | Infrared Mystery Gift not implemented. |
| `GetMysteryGiftItem` | Communications | missing | — | Infrared Mystery Gift not implemented. |
| `UnlockMysteryGift` | Communications | missing | — | Infrared Mystery Gift not implemented. |
| `BugContestJudging` | Map events | present | `src/world/BugContestManager.ts` | `endContest()` judges caught specimen score and ranks against NPC contestants. |
| `CheckPartyFullAfterContest` | Map events | partial | `src/world/BugContestManager.ts`, `src/ui/BugContestSpecimenSwapModal.ts` | Contest swap modal handles keeping/swapping; no separate party-full overflow special verified. |
| `ContestDropOffMons` | Map events | partial | `src/world/BugContestManager.ts` | Contest tracks active state and caught specimen; does not drop off party mons into temporary storage. |
| `ContestReturnMons` | Map events | partial | `src/world/BugContestManager.ts` | Contest ends cleanly; no temporary party restoration needed since party is not dropped off. |
| `GiveParkBalls` | Map events | present | `src/world/BugContestManager.ts` | `INITIAL_BALLS = 20` granted on `startContest()`. |
| `CheckMagikarpLength` | Map events | partial | `src/world/interactions/MahoganyTownAndLakeInteractions.ts` | `handleMagikarpLengthGuru` checks if party has Magikarp and shows static dialogue; no DV-based length formula or record tracking. |
| `MagikarpHouseSign` | Map events | missing | — | No Magikarp record sign readout verified. |
| `HealParty` | Map events | present | `src/ui/hud/OverworldCutsceneAndPokegearModals.ts`, `src/world/interactions/Route27AndTohjoFallsInteractions.ts` | Pokémon Center healing tray and Heal House restore party HP/status/PP (3 handlers still set `status = undefined`, noted in `OPEN_ITEMS.md`). |
| `PokemonCenterPC` | Map events | present | `src/world/interactions/FieldObstacleDispatcher.ts`, `src/ui/BoxManagementUI.ts`, `src/world/StorageManager.ts` | Opens Unbound-style 14-box PC storage system from PC terminals. |
| `PlayersHousePC` | Map events | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Opens PC storage modal; does not include room decorations menu or item PC withdrawal. |
| `DayCareMan` | Map events | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/world/DayCareManager.ts` | Gives Odd Egg and integrates with Day-Care breeding state. |
| `DayCareLady` | Map events | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/ui/DayCareModalUI.ts` | Opens Day-Care management modal for deposit/withdraw/fee/egg status. |
| `DayCareManOutside` | Map events | partial | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/world/DayCareManager.ts` | Egg collection is handled through `DayCareModalUI.ts` / `DayCareManager.collectEgg()`. |
| `MoveDeletion` | Map events | present | `src/world/interactions/MoveDeleterAndTutorInteractions.ts` | Blackthorn Move Deleter. |
| `BankOfMom` | Map events | missing | — | Mom's savings bank / phone auto-deposit / item purchases not implemented. |
| `MagnetTrain` | Map events | partial | `src/world/interactions/SaffronAndRoute6Interactions.ts` | `handleMagnetTrainConductor` transfers player between Saffron and Goldenrod with Pass; no animated train cutscene. |
| `NameRival` | Map events | present | `src/world/interactions/EarlyJohtoQuestInteractions.ts`, `src/ui/NamingModalUI.ts` | `POLICE_RIVAL_NAMING` opens naming modal and stores `EVENT_RIVAL_NAMED`. |
| `SetDayOfWeek` | Map events | partial | `src/core/GameClock.ts` | `GameClock.getDayOfWeek()` reads clock/RTC; no initial new-game day-of-week prompt special verified. |
| `OverworldTownMap` | Map events | present | `src/ui/TownMapUI.ts`, `src/world/interactions/FieldObstacleDispatcher.ts` | Interactive Johto/Kanto Town Map with Fly landmarks and roamer radar. |
| `UnownPrinter` | Map events | missing | — | Game Boy Printer Unown printing not applicable / not implemented. |
| `MapRadio` | Map events | partial | `src/ui/RadioTowerQuizUI.ts`, `src/world/interactions/LavenderAndSnorlaxInteractions.ts` | Radio Card and EXPN Card key items exist; no live Pokégear radio tuner broadcast engine. |
| `UnownPuzzle` | Map events | present | `src/ui/RuinsPuzzleModalUI.ts`, `src/world/interactions/FieldObstacleDispatcher.ts` | All 4 Ruins of Alph 4x4 sliding tile puzzles (`kabuto`, `omanyte`, `aerodactyl`, `ho_oh`). |
| `SlotMachine` | Map events | missing | — | Game Corner slot machine minigame not implemented. |
| `CardFlip` | Map events | missing | — | Game Corner card flip minigame not implemented. |
| `UnusedMemoryGame` | Map events | missing | — | Unused in original `pokecrystal`. |
| `ClearBGPalettesBufferScreen` | Map events | missing | — | Unused in original `pokecrystal`; GBC hardware routine. |
| `FadeOutToWhite` | Map events | partial | `src/render/OverworldParticleAndVfxPool.ts`, `src/render/OverworldRenderer.ts` | Screen fade veil exists in PixiJS renderer (not a standalone script special). |
| `BattleTowerFade` | Map events | missing | — | Battle Tower uses regular battle transitions (`src/world/interactions/BattleTowerInteractions.ts`). |
| `FadeOutToBlack` | Map events | present | `src/render/OverworldParticleAndVfxPool.ts`, `src/world/OverworldWarpAndMapTransitionController.ts` | Doorway/warp black veil fade transition. |
| `FadeInFromWhite` | Map events | partial | `src/render/OverworldParticleAndVfxPool.ts` | Screen fade veil exists; no dedicated white fade-in script command. |
| `FadeInFromBlack` | Map events | present | `src/render/OverworldParticleAndVfxPool.ts`, `src/world/OverworldWarpAndMapTransitionController.ts` | Warp fade-in from black veil. |
| `ReloadSpritesNoPalettes` | Map events | partial | `src/render/OverworldNpcAndItemSprites.ts` | Sprite textures reload automatically on map load/transition. |
| `ClearBGPalettes` | Map events | missing | — | GBC hardware register routine; not applicable to WebGL/PixiJS. |
| `UpdateTimePals` | Map events | present | `src/render/timeOfDayPalette.ts`, `src/world/map/clockMaps.ts` | Morning/day/night tile palette swap on the 76 `PALETTE_AUTO` maps. |
| `ClearTilemap` | Map events | missing | — | Unused as special in original `pokecrystal`. |
| `UpdateSprites` | Map events | present | `src/render/OverworldNpcAndItemSprites.ts` | Updates NPC and player sprites in overworld ticker. |
| `UpdatePlayerSprite` | Map events | present | `src/render/OverworldNpcAndItemSprites.ts`, `src/render/OverworldRenderer.ts` | Updates player directional/walking/surfing sprite frame. |
| `GameCornerPrizeMonCheckDex` | Map events | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts`, `src/world/interactions/CeladonPrizeRoomInteractions.ts` | Prize vendors update `seenSpecies`/`caughtSpecies` after purchase. |
| `UnusedSetSeenMon` | Map events | missing | — | Unused in original `pokecrystal`. |
| `WaitSFX` | Map events | missing | — | Audio SFX play asynchronously via Web Audio API without script blocking. |
| `PlayMapMusic` | Map events | present | `src/audio/AudioManager.ts`, `src/audio/mapBgmTable.ts` | Plays map-appropriate BGM on transition. |
| `RestartMapMusic` | Map events | present | `src/audio/AudioManager.ts` | Restarts map BGM after battle/cutscene. |
| `HealMachineAnim` | Map events | present | `src/ui/hud/OverworldCutsceneAndPokegearModals.ts` | `#pokecenter-heal-overlay` healing tray animation. |
| `SurfStartStep` | Map events | partial | `src/world/ModernHMHandler.ts`, `src/world/GridPhysics.ts` | Surf mounts player onto water tile; step animation details not compared 1:1 with asm. |
| `FindPartyMonAboveLevel` | Map events | missing | — | Unused in original `pokecrystal`. |
| `FindPartyMonAtLeastThatHappy` | Map events | missing | — | Unused in original `pokecrystal`. |
| `FindPartyMonThatSpecies` | Map events | partial | `src/world/interactions/MahoganyTownAndLakeInteractions.ts` | Ad-hoc `playerParty.some(...)` checks exist in individual handlers; no shared special. |
| `FindPartyMonThatSpeciesYourTrainerID` | Map events | missing | — | Not implemented (used for Lucky Number / Shuckie OT check in original). |
| `UnusedCheckUnusedTwoDayTimer` | Map events | missing | — | Unused in original `pokecrystal`. |
| `DayCareMon1` | Map events | present | `src/world/DayCareManager.ts`, `src/ui/DayCareModalUI.ts` | `getSlot(0)` displays first Day-Care slot. |
| `DayCareMon2` | Map events | present | `src/world/DayCareManager.ts`, `src/ui/DayCareModalUI.ts` | `getSlot(1)` displays second Day-Care slot. |
| `SelectRandomBugContestContestants` | Map events | partial | `src/world/BugContestManager.ts` | NPC contestant scores are computed at judging time rather than pre-selecting contestants. |
| `ActivateFishingSwarm` | Map events | missing | — | Qwilfish / Remoraid fishing swarms not yet implemented (noted in `OPEN_ITEMS.md`). |
| `ToggleMaptileDecorations` | Map events | missing | — | Bedroom decorations system not implemented. |
| `ToggleDecorationsVisibility` | Map events | missing | — | Bedroom decorations system not implemented. |
| `GiveShuckle` | Map events | present | `src/world/interactions/OlivineAndVictoryRoadQuestInteractions.ts` | `MANIA_SHUCKLE_EVENT` gives `SHUCKIE` (Lv. 20, OT `KIRK`, held Berry). |
| `ReturnShuckie` | Map events | missing | — | Kirk only tells the player to keep Shuckie; no return-or-keep friendship check branch. |
| `BillsGrandfather` | Map events | missing | — | Route 25 Bill's Grandfather stone-showing quest not implemented. |
| `CheckPokerus` | Map events | missing | — | Pokérus infection/spread/status check not implemented. |
| `DisplayCoinCaseBalance` | Map events | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts` | Coin balance is printed inline in dialogue text; no dedicated balance HUD box. |
| `DisplayMoneyAndCoinBalance` | Map events | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts` | Money/coin checks happen in clerks; no dual balance popup window. |
| `PlaceMoneyTopRight` | Map events | partial | `src/ui/bag/PokeMartRenderer.ts` | Money is displayed in Mart/HUD UI rather than a script-triggered GBC box. |
| `CheckForLuckyNumberWinners` | Map events | present | `src/world/luckyNumber.ts`, `src/world/interactions/LuckyNumberInteractions.ts` | Radio Tower Lucky Number Show. |
| `CheckLuckyNumberShowFlag` | Map events | present | `src/world/luckyNumber.ts` | Weekly expiry on Friday. |
| `ResetLuckyNumberShowFlag` | Map events | present | `src/world/luckyNumber.ts` | New weekly number. |
| `PrintTodaysLuckyNumber` | Map events | present | `src/world/interactions/LuckyNumberInteractions.ts` | Five digits, zero padded. |
| `SelectApricornForKurt` | Map events | present | `src/ui/KurtCraftingModalUI.ts`, `src/world/KurtCraftingManager.ts` | Kurt Apricorn crafting modal selects Apricorn and batches ball forging. |
| `NameRater` | Map events | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/ui/NamingModalUI.ts` | Goldenrod Name Rater evaluates OT and opens nickname modal. |
| `DisplayLinkRecord` | Map events | missing | — | Link battle record display not implemented. |
| `GetFirstPokemonHappiness` | Map events | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts` | Lead Pokémon `friendship` is checked inline in Goldenrod handlers (e.g. TM27/TM21). |
| `CheckFirstMonIsEgg` | Map events | partial | `src/world/interactions/GoldenrodAndRoute34Interactions.ts` | `leadPkmn.isEgg` checked inline (e.g. Name Rater). |
| `RandomUnseenWildMon` | Map events | missing | — | Phone call unseen wild mon hint not implemented. |
| `RandomPhoneWildMon` | Map events | missing | — | Phone call wild mon outbreak hint not implemented. |
| `RandomPhoneMon` | Map events | missing | — | Random trainer phone call mon hint not implemented. |
| `LoadUsedSpritesGFX` | Map events | partial | `src/render/OverworldNpcAndItemSprites.ts` | Sprites are loaded on demand by the PixiJS renderer. |
| `PlaySlowCry` | Map events | missing | — | Slow-cry pitch variant not implemented (`BattleAudio.playCry` plays standard cries). |
| `SnorlaxAwake` | Map events | present | `src/world/interactions/LavenderAndSnorlaxInteractions.ts` | `handleSleepingSnorlaxAwakening` wakes Vermilion/Route 11 Snorlax with Poké Flute / EXPN Card. |
| `OlderHaircutBrother` | Map events | present | `src/world/interactions/GoldenrodUndergroundInteractions.ts` | Tue/Thu/Sat, ¥500, +15 friendship, once per day flag. |
| `YoungerHaircutBrother` | Map events | present | `src/world/interactions/GoldenrodUndergroundInteractions.ts` | Sun/Wed/Fri, ¥300, +10 friendship, once per day flag. |
| `DaisysGrooming` | Map events | missing | — | Pallet Town Daisy's 3-4 PM grooming not implemented. |
| `PlayCurMonCry` | Map events | present | `src/audio/BattleAudio.ts`, `src/world/interactions/FieldObstacleDispatcher.ts` | `BattleAudio.playCry(speciesId)` plays species cry. |
| `ProfOaksPCBoot` | Map events | missing | — | Oak's Pokédex rating PC evaluation (`data/events/pokedex_ratings.asm`) not implemented. |
| `GameboyCheck` | Map events | missing | — | GBC hardware check; not applicable in browser. |
| `TrainerHouse` | Map events | present | `src/world/interactions/TrainerHouseInteractions.ts` | Daily CAL battle; no Mystery Gift, so always CAL3. |
| `PhotoStudio` | Map events | partial | `src/world/interactions/OlivineAndVictoryRoadQuestInteractions.ts` | `PHOTO_STUDIO_EVENT` sets `photo_taken` flag and shows toast; no photo preview or printer. |
| `InitRoamMons` | Map events | present | `src/world/RoamingManager.ts` | Initializes Raikou/Entei/Suicune roaming state and route graph. |
| `FadeOutMusic` | Map events | present | `src/audio/AudioManager.ts` | Crossfade/fade-out BGM transitions. |
| `Diploma` | Map events | missing | — | Celadon Mansion Game Freak Diploma screen not implemented. |
| `PrintDiploma` | Map events | missing | — | Game Boy Printer Diploma not applicable / not implemented. |
| `Function11ac3e` | Crystal only | missing | — | Mobile Adapter / Japanese Crystal PCC routine. |
| `TradeCornerHoldMon` | Crystal only | missing | — | Mobile Trade Corner not implemented. |
| `Function11b5e8` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function11b7e5` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function11b879` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function11b920` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function11b93b` | Crystal only | missing | — | Mobile Adapter routine. |
| `BattleTowerRoomMenu` | Crystal only | partial | `src/world/interactions/BattleTowerInteractions.ts` | Simplified receptionist flow runs 7-trainer streak directly; no room level-tier selector menu. |
| `Function1700ba` | Crystal only | missing | — | Mobile Battle Tower routine. |
| `Function170114` | Crystal only | missing | — | Mobile Battle Tower routine. |
| `BattleTowerBattle` | Crystal only | present | `src/world/interactions/BattleTowerInteractions.ts` | 7-trainer streak battles at party-scaled levels with 5-vitamin reward. |
| `Function1704e1` | Crystal only | missing | — | Mobile Battle Tower routine. |
| `UnusedBattleTowerDummySpecial1` | Crystal only | missing | — | Unused dummy special in original `pokecrystal`. |
| `LoadOpponentTrainerAndPokemonWithOTSprite` | Crystal only | partial | `src/world/interactions/BattleTowerInteractions.ts` | Uses `BATTLE_TOWER_POOL` templates rather than original `data/battle_tower/` pools. |
| `Function11ba38` | Crystal only | missing | — | Mobile Adapter routine. |
| `CheckForBattleTowerRules` | Crystal only | partial | `src/world/interactions/BattleTowerInteractions.ts` | Checks minimum 3 healthy Pokémon; does not enforce full Crystal banlist/level-cap rules. |
| `GiveOddEgg` | Crystal only | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/battle/PokemonFactory.ts` | `PokemonFactory.createOddEgg()` granted by Day-Care Man. |
| `Reset` | Crystal only | missing | — | Hardware soft-reset routine; browser reload substitutes. |
| `Function1011f1` | Crystal only | missing | — | Mobile Adapter / Stadium routine. |
| `Function101220` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function101225` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function101231` | Crystal only | missing | — | Mobile Adapter routine. |
| `MoveTutor` | Crystal only | present | `src/world/interactions/MoveDeleterAndTutorInteractions.ts` | Goldenrod post-E4 Move Tutor (Flamethrower/Thunderbolt/Ice Beam). |
| `OmanyteChamber` | Crystal only | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Omanyte chamber puzzle and vault exist; vault condition not verified 1:1 against asm. |
| `Function11c1ab` | Crystal only | missing | — | Mobile Adapter routine. |
| `BattleTowerAction` | Crystal only | missing | — | Mobile Battle Tower save/action state machine not implemented. |
| `DisplayUnownWords` | Crystal only | missing | — | Ruins of Alph back-wall Unown glyph viewer (`unown_walls.asm`) not implemented. |
| `Menu_ChallengeExplanationCancel` | Crystal only | missing | — | Battle Tower 3-option prompt menu not implemented. |
| `Function17d2b6` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function17d2ce` | Crystal only | missing | — | Mobile Adapter routine. |
| `BattleTowerMobileError` | Crystal only | missing | — | Mobile Adapter error screen not applicable. |
| `AskMobileOrCable` | Crystal only | missing | — | Mobile Adapter / Cable prompt not applicable. |
| `HoOhChamber` | Crystal only | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Ho-Oh chamber puzzle and vault check exist (accepts Ho-Oh in party or Rainbow Wing). |
| `Function102142` | Crystal only | missing | — | Mobile Adapter routine. |
| `CelebiShrineEvent` | Crystal only | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Ilex Shrine triggers Celebi Lv. 30 battle with GS Ball (plus extra Giovanni memory event); no shrine drop-in sprite animation. |
| `CheckCaughtCelebi` | Crystal only | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Checks `EVENT_CAUGHT_CELEBI` / `EVENT_FOUGHT_CELEBI` story flags. |
| `PokeSeer` | Crystal only | missing | — | Cianwood Poké Seer (where/when caught fortune teller) not implemented. |
| `BuenasPassword` | Crystal only | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts` | Fixed YES/NO password prompt (`CYNDAQUIL` vs `POTION`); does not cycle daily passwords or listen to live radio show. |
| `BuenaPrize` | Crystal only | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts` | Awards an Ultra Ball directly (flagged in `OPEN_ITEMS.md` as extra to confirm) instead of the Blue Card point exchange menu. |
| `GiveDratini` | Crystal only | present | `src/world/interactions/BlackthornGymAndDragonDenInteractions.ts` | Dragon Shrine Elder awards Dratini with ExtremeSpeed (`gift_dratini_extremespeed`). |
| `SampleKenjiBreakCountdown` | Crystal only | missing | — | Blackbelt Kenji phone break countdown not implemented. |
| `BeastsCheck` | Crystal only | missing | — | Tin Tower Trio beast-capture check special not verified as standalone routine. |
| `MonCheck` | Crystal only | missing | — | Generic party species check special (used for Eusine/etc.); only ad-hoc checks exist. |
| `SetPlayerPalette` | Crystal only | missing | — | Boy/girl palette switch handled by sprite assets. |
| `UnusedBattleTowerDummySpecial2` | Crystal only | missing | — | Unused dummy special in original `pokecrystal`. |
| `Mobile_SelectThreeMons` | Crystal only | missing | — | Mobile Battle Tower 3-mon picker not implemented. |
| `Function1037eb` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function10383c` | Crystal only | missing | — | Mobile Adapter routine. |
| `StubbedTrainerRankings_Healings` | Crystal only | missing | — | Stubbed Mobile ranking counter in original `pokecrystal`. |
| `RefreshSprites` | Crystal only | present | `src/render/OverworldNpcAndItemSprites.ts` | Refreshes active NPC sprites on map/flag updates. |
| `Function1037c2` | Crystal only | missing | — | Mobile Adapter routine. |
| `CheckMobileAdapterStatusSpecial` | Crystal only | missing | — | Mobile Adapter check not applicable. |
| `Function103780` | Crystal only | missing | — | Mobile Adapter routine. |
| `Function10387b` | Crystal only | missing | — | Mobile Adapter routine. |
| `AskRememberPassword` | Crystal only | missing | — | Buena's password prompt flag not implemented. |
| `LoadMapPalettes` | Crystal only | present | `src/render/timeOfDayPalette.ts`, `src/render/OverworldRenderer.ts` | Loads tileset and time-of-day map palettes. |
| `UnusedFindItemInPCOrBag` | Crystal only | missing | — | Unused in original `pokecrystal`. |
| `InitialSetDSTFlag` | Misc | missing | — | DST toggle not implemented (`GameClock` uses local clock). |
| `InitialClearDSTFlag` | Misc | missing | — | DST toggle not implemented. |
| `UnusedDummySpecial` | Misc | missing | — | Unused dummy special in original `pokecrystal`. |

## 2. Event Script Families Audit (`engine/events/`)

| Event Family (`engine/events/`) | Status | Owning File(s) | Notes |
| :--- | :--- | :--- | :--- |
| `basement_key.asm` | present | `src/world/interactions/GoldenrodTakeoverInteractions.ts` | Goldenrod Underground basement door unlock. |
| `battle_tower/` (5 files) | partial | `src/world/interactions/BattleTowerInteractions.ts` | 7-trainer streak + 5-vitamin reward; missing room menu, full banlist, and original trainer data pools. |
| `buena.asm` / `buena_menu.asm` | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts` | Blue Card gift + fixed password prompt; missing rotating passwords & Blue Card point shop. |
| `bug_contest/` (5 files) | present | `src/world/BugContestManager.ts`, `src/world/bugContestPool.ts`, `src/ui/BugContestHUDWidget.ts`, `src/ui/BugContestSpecimenSwapModal.ts` | Contest timer, 20 Park Balls, canonical `ContestMons` pool, swap modal, judging & leaderboard. |
| `card_key.asm` | present | `src/world/interactions/GoldenrodTakeoverInteractions.ts` | Radio Tower 3F shutter unlock (`EVENT_USED_CARD_KEY`). |
| `catch_tutorial.asm` / `catch_tutorial_input.asm` | present | `src/world/interactions/Route29TutorialInteractions.ts` | Route 29 step triggers + scripted Rattata Lv. 5 tutorial battle. |
| `celebi.asm` | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Ilex Shrine Celebi encounter with GS Ball (plus extra Giovanni memory event); no shrine sprite animation. |
| `checkforhiddenitems.asm` / `hidden_item.asm` / `itemfinder.asm` | present | `src/world/ItemfinderRadar.ts`, `src/world/OverworldItemManager.ts`, `src/ui/ItemfinderHUD.ts` | Hidden items, BFS Itemfinder sonar radar, and A-button pickup. |
| `checksave.asm` | present | `src/core/SaveManager.ts`, `src/core/SaveStateReconciler.ts` | Save existence, integrity check, and migration/reconciliation. |
| `checktime.asm` | present | `src/core/GameClock.ts` | Morning/day/night periods and day-of-week helper. |
| `daycare.asm` / `happiness_egg.asm` | present | `src/world/DayCareManager.ts`, `src/ui/DayCareModalUI.ts`, `src/core/friendship.ts` | 2-slot breeding, Egg moves, step counter, friendship gains/faint drops. |
| `diploma.asm` | missing | — | Game Freak Diploma screen not implemented. |
| `dratini.asm` | present | `src/world/interactions/BlackthornGymAndDragonDenInteractions.ts` | Dragon Shrine quiz and ExtremeSpeed Dratini gift. |
| `elevator.asm` | present | `src/ui/DeptStoreElevatorUI.ts` | Goldenrod/Celadon 6-floor elevator selector modal. |
| `engine_flags.asm` | partial | `src/world/npcs/npcStoryVisibility.ts` | Story flags exist in `Set<string>`; not a bit-packed `wEngineFlags` table. |
| `field_moves.asm` | present | `src/world/ModernHMHandler.ts`, `src/world/interactions/FieldCutRockAndWaterDispatcher.ts`, `src/world/interactions/RockSmashInteractions.ts`, `src/world/interactions/HeadbuttInteractions.ts` | Cut, Fly, Surf, Strength, Flash, Whirlpool, Waterfall, Rock Smash, Headbutt. |
| `fish.asm` / `fishing_gfx.asm` | partial | `src/world/fishingData.ts`, `src/world/interactions/FishingInteractions.ts` | Canonical `FishGroups` / `TimeFishGroups` encounters & 3 rods; missing cast animation and fishing swarms. |
| `forced_movement.asm` | present | `src/world/GridPhysics.ts`, `src/world/OverworldTickerCoordinator.ts` | Ledges, ice sliding, spinner/warps. |
| `fruit_trees.asm` | partial | `src/world/OverworldItemManager.ts`, `src/world/interactions/FieldCutRockAndWaterDispatcher.ts` | Fruit/Apricorn tree interaction exists; daily reset parity unverified. |
| `haircut.asm` | present | `src/world/interactions/GoldenrodUndergroundInteractions.ts` | Older & Younger Haircut Brothers day-of-week schedule, fees, and friendship boosts. |
| `halloffame.asm` | present | `src/world/interactions/EliteFourAndChampionInteractions.ts` | Champion Lance climax, Hall of Fame completion, warp home & S.S. Ticket. |
| `heal_machine_anim.asm` | present | `src/ui/hud/OverworldCutsceneAndPokegearModals.ts` | Pokémon Center healing overlay animation. |
| `kurt.asm` / `kurt_selectquantity_interpretjoypad.asm` | present | `src/world/KurtCraftingManager.ts`, `src/ui/KurtCraftingModalUI.ts` | Apricorn ball forging modal and order queue. |
| `lucky_number.asm` | present | `src/world/luckyNumber.ts` | Radio Tower Lucky Number Show. |
| `magikarp.asm` | partial | `src/world/interactions/MahoganyTownAndLakeInteractions.ts` | Static Magikarp Guru dialogue only; no DV length calculation or prize. |
| `magnet_train.asm` | partial | `src/world/interactions/SaffronAndRoute6Interactions.ts` | Functional Saffron↔Goldenrod transfer with Pass; no animated train ride. |
| `map_name_sign.asm` | present | `src/ui/OverworldSignpostBanner.ts` | Dynamic route/city landmark banner on map transition. |
| `misc_scripts.asm` | partial | `src/world/interactions/` | Individual interactions implemented ad-hoc rather than shared script helpers. |
| `mom.asm` / `mom_phone.asm` | missing | — | Mom's savings bank, withdrawals, and phone gift purchases not implemented. |
| `money.asm` | present | `src/ui/bag/PokeMartRenderer.ts`, `src/ui/bag/PokeMartSellRenderer.ts` | Money tracking, Mart buy/sell transactions. |
| `move_deleter.asm` | present | `src/world/interactions/MoveDeleterAndTutorInteractions.ts` | Blackthorn Move Deleter. |
| `move_tutor.asm` | present | `src/world/interactions/MoveDeleterAndTutorInteractions.ts` | Goldenrod post-E4 Move Tutor. |
| `name_rater.asm` | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/ui/NamingModalUI.ts` | Official Name Rater with OT check. |
| `npc_trade.asm` | partial | `src/world/interactions/GoldenrodExpansionInteractions.ts`, `src/world/interactions/VioletAndAzaleaServiceInteractions.ts`, `src/world/interactions/OlivineAndVictoryRoadQuestInteractions.ts` | Individual NPC trades (Kyle, Mike, Tim) exist; not driven by `data/events/npc_trades.asm`. |
| `odd_egg.asm` | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts`, `src/battle/PokemonFactory.ts` | `PokemonFactory.createOddEgg()`. |
| `overworld.asm` | present | `src/world/GridPhysics.ts`, `src/world/OverworldTickerCoordinator.ts` | Grid movement, collisions, side walls, trainer sight. |
| `play_slow_cry.asm` | missing | — | Slow cry pitch variation not implemented. |
| `poisonstep.asm` / `poisonstep_pals.asm` | missing | — | Overworld poison step damage & screen flash not verified/implemented. |
| `poke_seer.asm` | missing | — | Cianwood Poké Seer not implemented. |
| `pokecenter_pc.asm` | present | `src/ui/BoxManagementUI.ts`, `src/world/StorageManager.ts`, `src/world/BoxManager.ts` | 14-box PC storage system. |
| `pokerus/` (3 files) | missing | — | Pokérus infection, tick countdown, and EV doubling not implemented. |
| `pokepic.asm` | missing | — | Scripted in-dialogue Pokémon portrait popup not verified. |
| `print_photo.asm` / `print_unown.asm` / `print_unown_2.asm` | missing | — | Game Boy Printer routines not applicable / not implemented. |
| `prof_oaks_pc.asm` | missing | — | Oak's Pokédex rating messages (`data/events/pokedex_ratings.asm`) not implemented. |
| `repel.asm` | present | `src/world/MapManager.ts`, `src/world/map/MapEncounterAndSpatialLookup.ts`, `src/world/OverworldTickerCoordinator.ts` | Repel step counter and wild encounter suppression. |
| `sacred_ash.asm` | present | `src/core/healingItems.ts` | Out-of-battle Sacred Ash full-party revive/heal. |
| `shuckle.asm` | partial | `src/world/interactions/OlivineAndVictoryRoadQuestInteractions.ts` | Shuckie gift implemented; return/keep friendship branch missing. |
| `specials.asm` | partial | See Section 1 above | Subset of the 169 specials implemented. |
| `squirtbottle.asm` | present | `src/world/interactions/GoldenrodAndRoute34Interactions.ts` | SquirtBottle gift & Sudowoodo awakening. |
| `std_collision.asm` / `std_scripts.asm` | partial | `src/world/interactions/FieldObstacleDispatcher.ts` | Signposts, statues, PCs, Town Map posters, healing handled via dispatchers. |
| `sweet_scent.asm` | partial | `src/world/interactions/IlexForestInteractions.ts` | Sweet Scent TM12 giver exists; out-of-battle Sweet Scent encounter trigger not verified. |
| `trainer_scripts.asm` | present | `src/world/OverworldTrainerSightAndTourController.ts` | Line-of-sight exclamation trigger, trainer battles, post-defeat flags. |
| `treemons.asm` | present | `src/world/headbuttData.ts`, `src/world/interactions/HeadbuttInteractions.ts`, `src/world/interactions/RockSmashInteractions.ts` | Canonical `TreeMon`/`RockMon` Headbutt and Rock Smash tables. |
| `unown_walls.asm` | partial | `src/ui/RuinsPuzzleModalUI.ts`, `src/world/interactions/FieldObstacleDispatcher.ts` | 4 sliding puzzles and chamber vaults present; Unown word wall viewer missing. |
| `whiteout.asm` | present | `src/battle/BattleSessionController.ts` | Blackout/whiteout handling on party faint. |
