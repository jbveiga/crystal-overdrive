# Open items (noticed, not yet queued)

## Radio broadcasts, 2026-12-24 (task 226)
The nine original stations, their places and times, Rocket Radio and every show's text are in (`src/world/radio/`, `tests/world/radioBroadcasts.test.ts`). The Pokégear panel had no way in before; it now opens from the town map's RADIO button (or T), or straight from the POKéGEAR menu entry without a Map Card. Live browser check not run.
- [ ] No station music: none of the channel tracks exist in `public/assets/audio/`, so the map music keeps playing.
- [ ] Radio effects on the world are missing: Pokémon March doubles and Lullaby halves wild encounters, Ruins of Alph radio doubles them; the Poké Flute channel does not wake Snorlax from the radio itself.
- [ ] The radios in houses (`Radio1Script`, `Radio2Script`, map radios) still do not play a show.
- [ ] Buena answers without the player having listened that day; the original says to tune in first (and is away before 18:00). Adding it contradicts `tests/world/buenaPointExchange.test.ts`, which answers without tuning, so it needs a written exception.
- [ ] The Radio Tower quiz screen still lists invented frequencies (e.g. `105.7 MHz [PASSWORD]`).
- [ ] Extras to confirm: the Director's line about a "POKé FLUTE channel at frequency 20.0" handed over at the Radio Tower (`GoldenrodTakeoverInteractions.ts`); in the original that station only needs the EXPN Card, in Kanto. The Pokégear Roamer Radar is kept under the radio.

## Replay: Hall of Fame to Red, 2026-12-24 (task 223)
`tests/world/playthroughHallOfFameToRed.test.ts` walks it with no teleports. Fixed: the S.S. Aqua B1F stairs `(30,14)` and Victory Road ladder `(1,35)` did nothing on the step (they asked for a press out of a wall); leaving the Seafoam Gym dropped the player behind the building at `(38,6)` with no way on; walking off the S.S. Aqua on a sailing day put the player back aboard. Battles are forced wins; live browser check not run.
- [ ] Cerulean Gym's Rocket grunt is there before the Power Plant manager is met; the original unlocks him from `maps/PowerPlant.asm` (`clearevent EVENT_CERULEAN_GYM_ROCKET`).
- [ ] Ice Path's exit to Route 44 lands at `(56,6)`, above its own door `(56,7)`. Not a dead end (checked: the walk to Mahogany works), but probably the wrong side of the door.
- [ ] S.S. Aqua arrivals: the original stands the player on the pier by a script (`VermilionPortLeaveShipScript`, one step UP, gangway sailor reappears). Ours lands at `(7,18)` / `(7,24)`, below the ship door, which `tests/world/ssAquaAndVermilion.test.ts` pins, so the player walks up two cells. The door now boards only on a DOWN step; before, walking up on a sailing day put the player back aboard.
- [ ] `tests/world/playthroughClairToRed.test.ts` still teleports through Kanto and pushes `thunder`/`marsh`; the new replay covers that ground for real.

## Dance Theater and map copies, 2026-12-24 (task 218)
- [ ] The five Kimono Girls have `visionRange: 2`, so stepping onto `(2,2)` or `(9,2)` starts a battle; the original sight range is 0 (`maps/DanceTheater.asm` object events: talk only).
- [ ] The girls face DOWN and stand still; the original makes them spin.
- [ ] Hop tiles cannot be stood on or walked along sideways (engine-wide: the player hops from the cell before). In the original the Dance Theater's stage edge `(0..11,3)` is floor until you step off it.
- [ ] The admirer has no lad/lassie line before the girls are beaten, and his texts differ from `maps/DanceTheater.asm`.
- [ ] `tests/world/zz_tmp_pair.test.ts` is a temporary-looking file committed by an earlier queue task.
- [ ] Live browser check of the Dance Theater stairs has not been performed.

## Triage summary, 2026-12-24 (task 184)

Checked by reading code, data and tests; no browser. This was a targeted pass, **not a check of every entry**: the gaps listed below were checked unless marked otherwise, entries ticked today say how, and other unticked entries are carried over as written and may be stale.

### 1. Blocks a player (something cannot be reached or finished)
The triage found no story softlock, but task 186 found one (fixed 2026-12-24): the 3F card key only worked at `(0,7)`, a wall no step reaches, so the shutter never opened and Ariana and Archer never appeared. The original slot at `(14,2)`, the shutter and the stairs at `(12,0)`/`(17,0)` are now in. These still stop a player from reaching or completing something:
- [x] Goldenrod Dept. Store B1F changing box layouts 1/2/3 and Card Key passage implemented (2026-12-24, `src/world/goldenrodDeptStoreB1F.ts`, `tests/world/goldenrodDeptB1FLayouts.test.ts` 11/11); all 4 item balls (`ether`, `amulet_coin`, `burn_heal`, `ultra_ball`) and the Underground Warehouse warp `(17,2)` are reachable. Live browser check not run.

### 2. Original mechanic or content still missing
- [x] **Task 184 battle parity fixes (2026-12-24, `tests/battle/task184ParityFixes.test.ts`, 20 tests):**
  - Frozen Pokémon can no longer move (`BattleMoveAndItemExecutor.ts` matches `effect_commands.asm:193-210, 420-437`; `flamewheel`/`sacredfire` bypass and defrost); `HandleDefrost` runs at end-of-turn with 25/256 chance and skips the turn the Pokémon was frozen (`justGotFrozen` in `VolatileStatus.ts`, `MovePostDamageEffects.ts`, `EndOfTurnRound.ts`).
  - Trainer faint replacement (`BattleSessionController.ts` -> `BattleStateMachine.replaceFaintedEnemy` / `DisruptionAndSwitchMoves.ts`) now keeps the existing `BattleStateMachine` so player volatiles, stat stages, screens, weather, Spikes, and Fury Cutter streaks persist (`core.asm:2750-2810`); attraction and wrap tied to the fainted foe are cleared.
  - Both trainer and player faint replacements now invoke `applySpikesOnSwitch` (`core.asm:2780/2801`), update HUD HP, show Spikes messages, and advance/re-prompt (or blackout) if Spikes KOs the replacement.
  - Held confusion berries (`bitter-berry`, `miracleberry`) now cure confusion immediately on infliction inside `tryInflictConfusion` (`effect_commands.asm:5811-5818`), in addition to end-of-turn `HandleHealingItems`.
  - Berserk Gene (`berserk-gene`) now activates at start of turn (`HeldItemEffects.ts:tryTriggerBerserkGene`, `BattleStateMachine.executeRound`, matching `core.asm:175, 348-420` with the 2..5 turn confusion fix from `docs/bugs_and_glitches.md:386`).
  - Live browser visual verification has not been performed yet.
- Catching: Love Ball boosts the opposite gender; the original boosts the same gender (an existing test pins ours).
- Items and party: no way to give or take a held item; the party menu's EVOLVE teaches no moves.
- [x] **Original phone caller gift items implemented (2026-12-24, `src/world/phoneCallerGifts.ts`, `src/world/interactions/PhoneCallerInteractions.ts`, `src/world/PokegearCalls.ts`, `tests/world/phoneCallerGifts.test.ts` 14/14):** All 10 original pokecrystal gift callers (Beverly, Jose, Wade, Gina, Alan, Dana, Derek, Tully, Tiffany, Wilton) register after defeat (with Marill/Pikachu checks for Beverly/Derek), ring via `pickPokegearCall` with original item odds/weights (including Wade's 4 berries, Wilton's 3 balls, and 1/2→1/11 repeat odds for Gina/Alan/Dana/Tully/Tiffany), and hand over their gift items on talk with pack-full protection. Live browser check not performed.
- [x] Breeding: the Day Care follows the original gender rule (2026-12-24).
- [x] Goldenrod Game Corner Pokémon counter: the original repeatable menu (ABRA 100, CUBONE 800, WOBBUFFET 1500), refused with a full party (2026-12-24, `tests/world/goldenrodPrizeMonCounter.test.ts`). Live browser check not performed.
  - [ ] **Extra to confirm**: when coins are short, the player may still pay ¥10 per coin (asked YES/NO, NO by default).
  - [ ] **Extras to confirm (removed for the original behaviour)**: the once-only, in-order prizes with their "already won all our prizes" line, and sending the prize to the PC when the party was full.
  - [ ] Differences left: no nickname prompt (`GivePoke` asks), no new Pokédex entry screen (`GameCornerPrizeMonCheckDex`), a stand-in sound for `SFX_TRANSACTION`, and the Pokémon is handed over as "Here you go!" opens, not after it.
  - [ ] The TM counter is still not the original menu (next missing TM, ¥5,500 and one-time 500-coin paths).
- Systems: per-town marts, slot machines and card flip, radio broadcasts. (Mt. Moon rival and Clefairy dance built 2026-12-24.)
- People and objects: Union Cave trainers, 3 warehouse item balls, some Strength boulders (see "Strength boulders, trainers and warehouse items, 2026-12-24"), the rest of `tests/world/originalMapEventsBaseline.json` (`missing`). (9 sea trainers on Routes 19, 20, 21 added 2026-12-24.)

### 3. Cosmetic (looks or wording)
Stand-in sprites; placeholder or non-original lines (gym leaders, door guards, Santos's item); literal `<PLAYER>` on the Blackthorn Gym statues; missing animations, weather and screen effects; no day/night colours on Battle Tower Outside or on people; Battle HUD badges for screens; elevator title in Celadon; `bgm_battle_tower_lobby` not synthesized.

### 4. Only needs a browser check
Every unticked "live browser / not tried in the running game / screen reader / not listened to" entry below. None can be settled from code.

### Not player-facing
TypeScript `strict`, type errors in `tests/`, test-only contradictions and leftovers (`tests/world/zz_tmp_pair.test.ts`), generator scripts, unvendored source files, and "extras to confirm". `tests/` type errors have grown to 178. The current extras list is the `extra` arrays of `tests/world/originalMapEventsBaseline.json`, plus Lavender Radio Tower 1F (not scanned) and Giovanni's Master Ball.

## Strength boulders, trainers and warehouse items, 2026-12-24
- [x] Added the original Strength boulders at Union Cave B1F `(7,10)`, Burned Tower B1F `(17,8)` and Slowpoke Well B1F `(3,2)` (`tests/world/originalStrengthBoulders.test.ts`). The Burned Tower one now closes TM Endure until pushed. Live browser check not run.
- [ ] Cianwood Gym boulders `(5,1)`, `(3,7)`, `(4,7)`, `(5,7)`: they work (Chuck is reachable by pushing), but need a written test exception. `tests/world/cianwoodGymChuck.test.ts:55` pins 6 NPCs (would be 10), its line 72 sprite list has no `boulder`, and `tests/world/playthroughMortyToClair.test.ts:582` (story replay) fails because the replay does not push boulders.
- [ ] Whirl Island B1F boulder `(23,26)`: on our layout it separates warp `(9,31)` from `(23,31)` and `(31,29)`, and Strength pushes do not restore the way from `(9,31)` (also with the added lore sage ignored). The layout must be fixed first.
- [x] Blackthorn Gym 2F has all 6 original boulders (see "Cianwood & Blackthorn Gym Boulders").
- [x] Union Cave trainers Russell, Firebreather Bill (1F), Leonard, Calvin (B1F), Emma (B2F) added in `src/world/npcs/violetToUnionCaveNpcs.ts` with canonical teams, sight ranges, and dialogue from `.pokecrystal-ref/maps/UnionCave*.asm` (2026-12-24). Updated `tests/UnionCaveMapping.test.ts` expected counts (3→5, 2→4, 2→3, 7→12). Live browser check not run.
- [x] Warehouse item balls TM Sleep Talk `(13,9)`, Max Ether `(18,15)`, Ultra Ball `(2,1)` added to `public/assets/data/overworld_items.json` (2026-12-24); moved `goldenrod_underground_warehouse` warps from `(1,1)`/`(2,1)` to `(2,12)`/`(3,12)` (and reciprocal targets in `goldenrod_underground_switch_room_entrances.json`) to match `.pokecrystal-ref/maps/GoldenrodUndergroundWarehouse.asm` and resolve the `(2,1)` warp clash. Updated `tests/OverworldItems.test.ts` expected counts (173→176, 287→290, 107→108, 140→143, 214→217). Live browser check not run.

## Mission log flags audit, 2026-12-24
- [x] Fixed `power_restored_to_kanto` (`M14` completion / step 3, `S20` unlock, `S21` unlock): `CeruleanPowerPlantAndMistyInteractions.ts` now sets `power_restored_to_kanto` alongside `EVENT_RESTORED_POWER_TO_KANTO` / `power_plant_restored` and calls `ctx.missionManager?.checkStoryFlags?.(ctx.storyFlags)`; `SaveStateReconciler.hydrateGameState` backfills `power_restored_to_kanto` for older saves carrying either legacy flag. Verified with `tests/world/powerRestoredMissionFlag.test.ts` (5 tests, real `KeyZ` input on `power_plant.json`, real `MissionLogUI` tab clicks, and save-backfill matrix). Live browser check not run.
- [x] The other 13 unset flags (the 12 listed here before, plus `reached_silver_cave_summit`, `M15` step 2) are set where their event happens, and older saves are backfilled (`src/core/missionFlagBackfill.ts`, `tests/world/missionFlagTriggers.test.ts`, `tests/world/missionFlagsAreSet.test.ts`, 2026-12-24). `cg_fisher` now gives the MYSTIC WATER (`MysticWaterGuy` in `maps__CherrygroveCity.asm`). Not checked in a live browser.
- [ ] Older saves cannot be backfilled for `dark_cave_cleared` (FLASH resets on leaving the cave) or `kurt_crafted_ball` (a collected order leaves no record): use FLASH in Dark Cave / collect another order. A first place in the contest is only recovered from the flag or the saved top-10 records.
- [ ] Mission texts that do not match the game: `S14` says Surf to an island fisherman (the Mystic Water man stands on land); `S06` mentions Dunsparce but only needs FLASH; `S15` says encounter Lapras and also completes if it is defeated.
- [ ] Mission rewards are only labels: completing a mission grants nothing by itself.
- [x] Moomoo now requires seven BERRIES as in `maps__Route39Barn.asm` (milestones at 3, 5, and 7; saves that already healed her stay healed; `tests/world/route38AndRoute39Completion.test.ts` updated and passing).

## Noticed during triage, 2026-12-24
- [x] Held item GIVE/TAKE implemented (2026-12-24, `src/core/heldItems.ts`, `src/ui/party/PartyItemPicker.ts`, `src/ui/bag/BagHeldItemActions.ts`, `tests/ui/heldItemsGiveTake.test.ts`): players can now give, swap (with YES/NO confirmation), and take held items (including Leftovers, Amulet Coin, Exp. Share, berries, Poké Balls, and Mail) from both the Party menu and the Bag, matching `.pokecrystal-ref/engine/pokemon/mon_menu.asm` and `engine/items/pack.asm`. Eggs cannot hold items, Mail must be removed before swapping, key items and reusable TMs/HMs are excluded, and `Escape` backs out of the Party item picker before closing the modal.
- [ ] Live browser visual verification of the new Party menu and Bag GIVE/TAKE buttons and swap confirmation prompts (touch layout at mobile viewport width and keyboard focus order) has not been performed yet.
- [ ] Extras to confirm with the user (ticked lists below were superseded, not approved): the `extra` arrays of `tests/world/originalMapEventsBaseline.json` (152), the people in `lavender_radio_tower_1f` (not scanned) and Giovanni's Master Ball.

## Rest-of-Kanto events, 2026-12-24
- [x] **Nine sea trainers added** (2026-12-24, `src/world/npcs/originalKantoSeaNpcs.ts`, `tests/world/kantoSeaTrainers.test.ts` 12/12): Route 19 Dawn, Harold, Jerome, Tucker; Route 20 Nicole, Lori, Cameron; Route 21 Nikki, Seth. Fixed `NpcMovementType` import from `../GridPhysics` (was `../../types/game`). `route_19`, `route_20`, `route_21` added to water-NPC allowlists in `tests/MapData.test.ts` and `tests/world/mapEntityInvariants.test.ts`. Live browser check not performed.
- [ ] `vermilion_port` gangway sailor `(7,17)`: the tile is a warp; needs the arrival script that moves him aside.
- [ ] Story scenes not built as standing people: rival at Indigo Plateau `(16,9)` (Mon/Wed) and Victory Road `(18,13)` (ours waits at `(13,7)`). (Mt. Moon rival and Clefairy dance built 2026-12-24 as temporary scene people.)
- [x] Forest's NPC trade (`NPC_TRADE_FOREST`, Dugtrio for Magneton) is built (`DaisyAndForestInteractions.ts`, 2026-12-24).
- [ ] Magikarp measuring: wild Magikarp length filtering in `LoadEnemyMon` is not built. Our Pokémon have no DVs unless set, so the length comes from the Pokémon's `uid`.
- [ ] The other in-game trades still take the first matching Pokémon; only Forest's lets the player choose.
- [x] The Trainer House daily battle is built (2026-12-24, see "Lucky Number and Trainer House").
- [ ] `route_24` rocket does not spin and Misty's date on Route 25 is started by talking to her, not by the original step trigger.
- [x] **Original pokecrystal overworld sprites extracted & wired (2026-12-24, `scripts/extract-original-sprites.cjs`, `tests/world/npcSpriteFiles.test.ts` 3/3):** Extracted `cooltrainer_m.png` (blue), `clair.png` (red), `pryce.png` (brown), `fairy.png` (red), `bird.png` (red), `monster.png` (green), and `gym_guide.png` (blue) from `.pokecrystal-ref/gfx/sprites/` using `.pokecrystal-ref/gfx/overworld/npc_sprites.pal` (day palette) into `public/assets/sprites/characters/`. Replaced stand-ins for `cooltrainer_m`, `clair`, `pryce`, dancing Clefairy (`MountMoonCutscenes.ts`), `pokemon_fan_club_clefairy_doll`, `copycats_doll`, `copycats_monster_doll`, `copycats_doduo`, `route_28_steel_wing_house_fearow`, `mr_fujis_house_pidgey`, and `power_plant_forest`. Still using stand-ins (no dedicated PNG in `gfx/sprites/`): `pokemon_fan_club_bayleef` (`miltank`; original `SPRITE_ODDISH`), `mr_fujis_house_psyduck` (`slowpoke`; original `SPRITE_RHYDON`), `mr_fujis_house_nidorino` (`raikou`; original `SPRITE_GROWLITHE`), and Trainer House opponent (`boy`). Live browser check not run.
- [ ] Stand-in sprites remaining (see above): Bayleef, Psyduck, Nidorino, Trainer House opponent.
- [x] Ho-Oh (`tin_tower_roof`) and Lugia (`whirl_island_lugia_chamber`) use their original overworld art, the two-frame menu icons `gfx/icons/ho_oh.png` and `lugia.png` in the `PAL_NPC_RED`/`PAL_NPC_BLUE` day colours (2026-12-24, `tests/world/legendaryOverworldSprites.test.ts`). Not checked in a real browser.
- [ ] Lugia stands at (9,9) in `whirl_island_lugia_chamber` (`seaRoutesNpcs.ts`); the original `object_event` is at (9,5). Found while testing the sprite; not moved.
- [ ] Ho-Oh and Lugia stand still: the original (`SPRITEMOVEDATA_POKEMON`) keeps alternating the two icon frames. The second frame is in the sheet (walk frames), but the renderer has no idle animation for NPCs.- [x] (Superseded, checked against the parity baseline: it is the current extras list.) Extras kept, to confirm: `fan_club_clefairy_guy` `(7,4)`; `hall_of_fame` `(4,2)`; `indigo_plateau_poke_center` `(14,4)`; `power_plant` `(0,3)`, `(8,9)`, `(18,13)`; `route_6` `(4,8)`, `(15,15)`; `vermilion_city` `(10,20)`; `vermilion_digletts_house` `(2,3)`; `vermilion_fishing_house` `(2,3)`; `vermilion_gym` `(2,8)`, `(2,16)`, `(5,12)`; `vermilion_port` `(8,11)`, `(12,10)`; `victory_road` `(4,28)`, `(16,33)`.
- [ ] Live browser check not performed.

## Kanto town events (Pallet, Viridian, Pewter, Cerulean, Saffron, Celadon areas), 2026-12-24
- [ ] **`world_maps.json` is out of step with `maps/dance_theater.json`.** At `(1,3)` and `(10,3)` the map file (which `MapManager` loads) has `0`, the bundle has `4`. `ledgesMatchOriginalCollision.test.ts` reads the bundle, so it passes while the game differs; running `scripts/build-world-maps.cjs` copies the `0` and makes it fail. The bundle entry was left as it was. Nothing checks that the two files agree.
- [ ] `copycats_house_2f` dolls at `(2,1)`, `(6,1)`, `(7,1)` stand on solid tiles; the walkable-NPC tests forbid placing them.
- [x] Slot machines built (2026-12-24, `src/world/slotMachine.ts`, `src/ui/SlotMachineUI.ts`) at the 23 Celadon and 18 Goldenrod machines, from `engine/games/slot_machine.asm`.
- [x] Card Flip built (2026-12-24, `src/world/cardFlip.ts`, `src/ui/CardFlipUI.ts`) at the 12 Celadon and 12 Goldenrod tiles, from `engine/games/card_flip.asm`.
- [ ] Game Corner original facing limits (`BGEVENT_LEFT`/`RIGHT`/`UP`) are not modelled.
- [ ] Goldenrod's card tables are served from code (`scriptedCardFlipTable`), like its slot machines.
- [ ] The soda can's `GAME_CORNER_SODA_CAN` action is in `maps/celadon_game_corner.json` (the file the game loads) but not yet in `world_maps.json`: add it there by hand (rebuilding the bundle trips the `dance_theater` mismatch above).
- [ ] Card Flip presentation uses original `gfx/card_flip/` card portraits, board icons, and indicator lights (`public/assets/sprites/card_flip/`, extracted via `scripts/extract-card-flip-graphics.cjs`, 2026-12-24). Still open: coin-by-coin count, card flip sounds, and direct tap selection (the original only takes the swapping highlight). Not checked in a real browser.
- [ ] The Goldenrod slot machines are served from code (`scriptedSlotMachine`), not the map file: listing them in the JSON needs their entries removed from `tests/world/originalMapEventsBaseline.json`, and the machines at (6,10) and (18,6), which an original person blocks, fail the reachability check in `tests/world/earlyJohtoOriginalEvents.test.ts`.
- [ ] Slot machine presentation is simple: text symbols, no reel tiles, win flash, Golem/Chansey sprites or slot sound effects. Not checked in a real browser.
- [ ] The Saffron Gym statue sign at `(8,15)` has no "WINNING TRAINERS" variant after the badge.
- [ ] (2026-12-24, confirmed open: `kantoSaffronNpcs.ts:286` still says DODUO.) Pokémon NPCs use stand-in sprites (`miltank`, `slowpoke`, `lapras`, `murkrow`, `farfetchd`). `copycats_doduo` still says DODUO; the original is DODRIO with a second line.
- [x] (Superseded: later passes covered Kanto; the baseline lists what is left.) Not in this pass: Kanto routes and the other areas still in the parity baseline.
- [x] (Superseded, checked against the parity baseline: it is the current extras list.) Extras kept, to confirm: `celadon_cafe` sign `(8,1)`; `celadon_city` Cut tree `(10,31)`; `celadon_gym` guide `(3,16)`; `cerulean_gym` signs `(3,8)`, `(4,8)`; `copycats_house_2f` doll `(1,4)`; `saffron_gym` statue NPCs `(7,16)`, `(10,16)`; Saffron station commuter `(11,11)`.

## Badge-stage dataset-wide warp reachability audit (366 maps), 2026-12-24
- [x] Added `tests/world/badgeStageWarpReachability.test.ts` (3 tests, 1.3s): BFS from every entry warp to every warp on all 366 maps across 11 badge stages (`0_start` → `10_postgame`, including `7_glacier_takeover`) with active NPCs from `getNpcsForMap` treated as solid, honoring `sideWalls` and 2/3-tile one-way ledges.
- [x] **Fixed permanent corridor softlock on `fast_ship_b1f`**: `fast_ship_b1f_sailor_0` `(30,6)` and `fast_ship_b1f_sailor_1` `(31,6)` previously both spawned simultaneously, sealing the 2-tile corridor between `(5,11)` and `(31,13)` at all stages. Added mutual-exclusion visibility rules in `src/world/npcs/npcStoryVisibility.ts` matching `scripts/pokecrystal_raw/maps__FastShipB1F.asm:464-465` (`EVENT_FAST_SHIP_B1F_SAILOR_LEFT` / `EVENT_FAST_SHIP_B1F_SAILOR_RIGHT`; default leaves `(30,6)` open).
- [x] Verified all 11 documented story-gated maps open at their expected badge stages (`azalea_town`, `blackthorn_city`, `ecruteak_tin_tower_entrance`, `mahogany_town`, `radio_tower_1f`, `route_36`, `route_5`, `route_6`, `vermilion_city`, `victory_road_gate`, `wise_trios_room`).
- [x] **`whirl_island_b1f` blocker fixed**: the extra NPC `whirl_islands_lore_sage` moved from `(23,27)` to the dead-end alcove `(21,27)`, so the corridor to `(23,31)->whirl_island_sw` and `(31,29)->whirl_island_se` is open (`tests/world/whirlSageCorridor.test.ts`). Live browser check not run.
- [ ] `whirl_island_b1f` is missing the original Strength boulder at `(23,26)` (`maps__WhirlIslandB1F.asm:68`); it sits in the same corridor, so adding it needs a reachability check with Strength.
- [ ] (2026-12-24, confirmed: still there.) `tests/world/zz_tmp_pair.test.ts` looks like a temporary script committed by mistake (snapshot after task 176); it is counted in the suite total.
- [x] (Done, read `handlePortSailorGuard`: with a ticket on a sailing day, talking moves him to x=6.) **`olivine_port` boarding sailor**: `port_sailor_guard` at `(7,15)` sits on the gangway corridor in front of `(7,23)->fast_ship_1f`; in `maps__OlivinePort.asm`, `OlivinePortSailorAtGangwayScript` temporarily disappears him while boarding.
- [ ] Live browser check of the `fast_ship_b1f` corridor has not been performed yet (verified via Vitest only).

## Shared scripted-walk helper & cutscene walk-ups, 2026-12-23
- [x] Added pure-TypeScript `src/world/ScriptedWalk.ts` (zero PixiJS/DOM imports, 387 lines) supporting tile-by-tile normal walk animation (`requestAnimationFrame` interpolation + deterministic `schedule` mode), game-speed scaling (`1x`/`2x`/`3x`), `!` emotion bubble (`showExclamation`), `faceEachOther`, walkability guard (`isWalkable`), abort guard (`shouldContinue`), lockstep `follower` escort, and `withCutsceneLock` guaranteed unlock.
- [x] Migrated trainer spotting (`BattleController.runTrainerSightSequence`), Slowpoke Well B1F grunt intercept, Azalea Town rival ambush (walk-up + `!` + walk-away exit), Cherrygrove City rival ambush (walk-up + `!` + player shove + walk-away exit), Burned Tower 1F rival battle (`!`; the post-battle step-aside was later replaced by the original fall, see below), Olivine City rival confrontation (top & bottom triggers), Guide Gent 6-leg escort tour (`GuideGentTourController`), and Team Rocket Base B1F security camera grunt (`OverworldItemfinderAndNpcStepper`) onto `ScriptedWalk`.
- [x] Verified against `.pokecrystal-ref/maps/` (`AzaleaTown.asm`, `CherrygroveCity.asm`, `BurnedTower1F.asm`, `OlivineCity.asm`, `CianwoodCity.asm`, `TeamRocketBaseB1F.asm`) and added `tests/world/scriptedWalkAndCutscenes.test.ts` (16 tests, 34ms).
- [ ] `SuicuneAndBeastsCutscenes.ts` beast-leap animations and Eusine rush still use their existing `schedule` delay timings because `tests/world/suicuneAndBeastsCutscenes.test.ts` asserts the exact delay arrays verbatim (`[60, 160, 280, ...]`, `[600, 400, 500]`, `[550, 400, 450]`).
- [ ] In `AzaleaTown.asm` and `CherrygroveCity.asm`, the rival uses `big_step` / longer off-screen approach distances; our paths start on adjacent in-bounds walkable tiles along the same corridor so Silver never spawns out of bounds or on a solid tile.
- [ ] Live browser visual verification of the smooth walk animations and `!` bubbles has not been performed yet (verified via Vitest + `MockDomEnv` + mocked `requestAnimationFrame`).

## Burned Tower matched to the original, 2026-12-23
- [x] Removed `firebreather_ned` / `firebreather_richard` (no map places them: `FIREBREATHER (3) NED` is an unused party left from G/S; our "Richard" carried the level 17 Charmeleon of `FIREBREATHER (2) DICK`, also unused in Crystal) and the B1F `(15,12)` Ultra Ball. Saves holding their ids still load.
- [x] After the rival battle the floor gives way: the player lands on B1F `(10,9)` from any trigger tile, and Silver does not move.
- [ ] Silver stands at `(10,10)` and ambushes within 2 tiles; `maps/BurnedTower1F.asm` has him at `(8,9)` with one trigger at `(11,9)` and a one-step walk-up for both. Existing tests pin the radius.
- [ ] Morty is at `(13,11)` (original `(14,14)`), and Eusine has no entry cutscene (`BurnedTower1FMeetEusineScript`).
- [ ] The hole is drawn open before the battle (original `changeblock 10, 8` opens it afterwards); the fall has no earthquake shake or falling animation (wiring the shake would push `src/main.ts` past the 42,000-byte limit of `AgentModularArchitectureSlice4`).
- [ ] The live browser check of the fall has not been performed yet.

## Burned Tower 1F holes & all-map WALL-warp audit, 2026-12-23
- [x] Fixed `burned_tower_1f.json` (and `scripts/generate-authentic-tiles.cjs`) to match `maps__BurnedTower1F.blk` + `data__tilesets__tower_collision.asm`: restored the 21 left-over G/S `WALL` tiles (`(6..7,4)`, `(12..13,4)`, `(6,5..11)`, `(13,5..9)`, `(7..11,11)`) to solid (`1`) and removed their extra `burned_tower_b1f` warps. Only `(10,9)` (hole) and `(7,15)` (ladder, paired with B1F `(7,15)`) warp to B1F.
- [x] Added `'burned_tower_1f'` to `REBUILT_LAYOUT_MAPS` in `src/core/SaveStateReconciler.ts` so older saves standing on any of the 21 newly-solid tiles rescue to the nearest walkable 1F tile.
- [x] Verified `burned_tower_b1f.json`: every playable tile already matches `cave_collision.asm` + `sideWalls`; the exterior `in_cave_16_16_16_16` void stays sealed (`1`). Updated `scripts/generate-authentic-tiles.cjs` B1F spec warp to `(7,15)` to match the ladder.
- [x] Fixed `ruins_of_alph_kabuto_chamber.json` (and `scripts/generate-authentic-tiles.cjs`): removed extra warp `(5,9)` on original `WALL` tile and restored collision to `1`.
- [ ] (2026-12-24, confirmed open: Goldenrod `(20,1)`, Mahogany `(3,13)` and the Saffron edge warps are still there.) **Remaining walkable warps on original `WALL` tiles (left untouched; existing tests assert them or they are `changeblock` doors):**
  - Elite Four / Champion doors (intentional `changeblock` doors in original `.asm`): `wills_room (4..5,2)`, `kogas_room (4..5,2)`, `brunos_room (4..5,2)`, `karens_room (4..5,2)`, `lances_room (4..5,1)`.
  - `goldenrod_city (20,1)` -> `route_35_goldenrod_gate (5,7)` (original only has `(19,1)`; asserted by `tests/world/goldenrodExpansionAndGateFixes.test.ts:45-48`).
  - `mahogany_town (3,13)` -> `mahogany_poke_center (3,7)` (duplicate of `(15,13)`; asserted by `tests/bugfixes/githubIssues67And68.test.ts:61`).
  - `saffron_city (0,18..19)`, `(39,18..19)`, `(16..17,0)` (asserted by `tests/world/celadonAndGymErika.test.ts:104-138`; original gate warps are at `(0,24..25)`, `(39,22..23)`, and `(18,3)`).
- [ ] **Generator note for `burned_tower_b1f`**: `scripts/generate-authentic-tiles.cjs` does not seal exterior `in_cave_16_16_16_16` void tiles to `1` on B1F, so do not overwrite `burned_tower_b1f.json` wholesale without adding void sealing.
- [ ] Live browser visual verification of Burned Tower 1F walls and `(10,9)` hole drop has not been performed yet (verified via Vitest + `GridPhysics` / `MapManager` / `SaveStateReconciler`).

## Dataset-wide parity audit (wild tables, swarms, marts, evolutions), 2026-12-23
- [x] Added `tests/world/originalDataDatasetsParity.test.ts` comparing all 8 datasets against vendored `scripts/pokecrystal_raw/` snapshots (copied `data__wild__swarm_water.asm`, `data__items__marts.asm`, `data__items__rooftop_sale.asm`, `data__items__bargain_shop.asm`, `data__items__buena_prizes.asm` from `.pokecrystal-ref/`).
- [x] **Fixed data bug**: `ruins_of_alph_outside` had empty `grassEncounters: []` instead of the 21 canonical slots from `data__wild__johto_grass.asm` (Natu 18–24, Smeargle 20–22 morn/day, Wooper 22 & Quagsire 22 night). Removed the mistaken override in `scripts/sync-canonical-wild-encounters.cjs`, updated `public/assets/data/maps/ruins_of_alph_outside.json` and `public/assets/data/world_maps.json`, and verified runtime rolling across MORNING/DAY/NIGHT via `MapManager.rollWildEncounter`.
- [x] **0 data diffs confirmed**:
  - Wild water: 62/62 maps match `johto_water.asm` + `kanto_water.asm`.
  - Fishing: 13/13 `FishGroups` and 22/22 `TimeFishGroups` match `data__wild__fish.asm`.
  - Headbutt & Rock Smash: 8/8 sets, 74/74 rows, 34/34 tree maps, 4/4 rock maps match `treemons.asm` / `treemon_maps.asm`.
  - Bug Contest: 10/10 rows + fallback match `bug_contest_mons.asm`.
  - Evolutions: 251/251 Gen 1–2 species in `EvolutionManager` / `@pkmn/dex` match `evos_attacks.asm`.
  - Wild grass: 90/91 maps exact; `ruins_of_alph_inner_chamber` is a compact equivalent (1× Unown Lv. 5 w=100 vs 21× Unown Lv. 5).
- [x] **Extra wild Pokémon removed (2026-12-23)**: `burned_tower_b1f` Magmar grass slots, `union_cave_b2f` Wooper grass slot, and the grass tables of the water-only `route_40` / `route_41` (their `waterEncounters` are unchanged). Removed from the sync and generator scripts too.
- [ ] (2026-12-24, confirmed open: line 1829.) The `union_cave_b2f` fallback grass table in `scripts/generate-authentic-tiles.cjs` still lists a non-original `lapras` slot (and placeholder Quagsire/Golbat levels). The committed map JSON, which the generator keeps, does not.
- [ ] **Needs new mechanics**:
  - [x] **Swarms** (2026-12-24, `src/world/swarms.ts`, `tests/world/swarms.test.ts`): Anthony (Dunsparce), Arnie (Yanma) and Ralph (Qwilfish) give their numbers after being beaten, ring with a one-day swarm, and have their swarm lines.
    - [ ] Not built: the three trainers' phone rematches (so the original's "wants to battle" branch, after the Goldenrod flypoint for Anthony and Ralph, never takes a call away from the swarm roll), Arnie's "found a rare POKéMON" and the other small-talk calls, calling them yourself (callee and "hurry up" texts), and the phone-service and doorway checks of `CheckPhoneCall`.
    - `remoraid_swarm` stays unused: no original script sets `FISHSWARM_REMORAID`. `swarm_water.asm` is empty.
    - [ ] No live browser check yet.
  - [x] **Per-town marts** (2026-12-24, `src/core/martStock.ts`, `tests/world/perTownMarts.test.ts`): every clerk opens their `data/items/marts.asm` list.
    - [ ] **Extras to confirm**: counters that used the shared catalog still sell it below their original list (Potion, Super Potion, Antidote, Parlyz Heal, Awakening, Revive, the three Repels and the badge-gated balls, whichever the list lacks; this covers both Cherrygrove lists, Violet, Azalea, Goldenrod 2F, Olivine, Ecruteak, Blackthorn, Viridian, Pewter, Cerulean, Lavender, Vermilion, Celadon 2F–5F, Fuchsia, Saffron and Indigo Plateau); Cherrygrove therefore sells Poké Balls before the egg delivery while the trainer in the shop says they are out; Goldenrod 5F still sells Headbutt and Rock Smash before the gifts; the Celadon Game Corner coin clerk still opens the shared catalog.
    - [ ] Not rebuilt: rooftop sale (`rooftop_sale.asm`), bargain shop and Buena prize differences; the herb merchant keeps their one-item dialogue (same list); vending machines unchanged.
    - [ ] Original conditions not modelled: the Cianwood pharmacy sells only after the Secret Potion here (the original also sells before Jasmine explains); the Mt. Moon gramps are not switched by time of day.
    - [ ] Mail, Poké Doll, SlowpokeTail and TinyMushroom can be bought but have no special use. The 2F/3F/5F screen titles are unchanged. No live browser check yet.
  - [x] **Per-map wild encounter rates** (2026-12-24): `MapData.encounterRates` on 114 maps (`scripts/sync-encounter-rates.cjs`), used for grass, cave and water.
  - **`dance_theater.json` and `world_maps.json` disagree** (older than this task): the map file has `(1,3)` / `(10,3)` as walkable `0`, the bundle the game loads keeps the original one-way hop `4` (`ledgesMatchOriginalCollision.test.ts` asserts it). Running `scripts/build-world-maps.cjs` copies the `0` into the bundle and fails that test; fix the map file, or restore that entry after a rebuild.
  - **Encounter chance, still not as the original**: Bug Contest long grass is 40% (ours uses the 20% normal-grass value everywhere in National Park; the grid does not mark long grass); Pokémon March / Ruins of Alph radio should double and Lullaby halve the rate (no radio music effect); ice tiles should give no encounters (not checked). `scripts/build-tin-tower*.cjs` rewrite their maps without `encounterRates`: rerun `sync-encounter-rates.cjs` after them (the dataset test catches it).
- [ ] Live browser check of `ruins_of_alph_outside` tall-grass encounters has not been performed yet (verified via Vitest + `MapManager.rollWildEncounter`).

## Johto map events pass 3, 2026-12-23
- [x] Shrank `tests/world/originalMapEventsBaseline.json` from **147 maps (370 missing, 207 extra)** to **136 maps (312 missing, 181 extra)** (−11 maps cleared, −58 missing, −26 extra) without weakening any existing test.
- [x] Moved **23 misplaced Johto NPCs** to their canonical `scripts/pokecrystal_raw/maps__*.asm` tiles (with original `STANDING_*` facings where specified): `dance_theater` (5 Kimono Girls + `surf_gentleman`), `lake_of_rage` (`lake_of_rage_cooltrainer_f_1`, also synced in `scripts/generated-npcs.json`), `olivine_punishment_speech_house` (`punishment_dad`, `punishment_daughter`), `goldenrod_dept_store_5f` (`dept_5f_mike`), `route_35_national_park_gate` (`gate_civilian`), `ice_path_b2f_mahogany_side` (4 boulders), `team_rocket_base_b3f` (`petrel`, `murkrow`), `mr_pokemons_house` (`mr_pokemon_npc`), `elms_lab` (`lab_police_officer`), `charcoal_kiln` (`kiln_farfetchd`), `slowpoke_well_b2f` (`well_guide`), and `route_34_ilex_forest_gate` (`gate_teacher`, `gate_butterfree`).
- [x] Made `dance_theater.json` stair tiles `(1, 3)` and `(10, 3)` walkable (`0`) so the Kimono Girls on the stage are reachable (original `DanceTheater.blk` row 1 uses `2c` `HOP_DOWN` across the stage edge).
- [ ] `fast_ship_1f_sailor_0` is kept at `(24, 2)` (original `FastShip1F.asm:310` has `(25, 2)`) because our engine does not yet run `FastShip1FEnterShipScript` to move the sailor aside on boarding; placing him at `(25, 2)` would softlock the player at warp `(25, 1)` (asserted by `tests/world/ssAquaAndVermilion.test.ts`).
- [x] Added **15 unconditional Johto NPCs** in `src/world/npcs/originalThirdPassJohtoNpcs.ts` (`azalea_poke_center`, `goldenrod_bill_house`, `ecruteak_city` ×2, `goldenrod_dept_store_2f`, `goldenrod_dept_store_6f`, `olivine_cafe`, `olivine_poke_center`, `radio_tower_2f`, `radio_tower_3f`, `route_29`, `route_30`, `route_32`, `ruins_of_alph_kabuto_chamber`, `violet_kyles_house`).
- [x] Moved **3** and added **17** Johto `bgEvents` (rebuilt `public/assets/data/world_maps.json`): moved `olivine_city` Gym `(7,11)` & Lighthouse `(30,28)` signs and `goldenrod_dept_store_elevator` panel `(3,0)`; added elevator buttons `(3,0)` on Goldenrod Dept. Store 1F–6F, vending machine `(11,1)` on 6F, 8 Lucky Channel radios (`goldenrod_bill_house`, `charcoal_kiln`, `ecruteak_itemfinder_house`, `ecruteak_lugia_speech_house`, `goldenrod_happiness_rater`, `goldenrod_name_rater`, `goldenrod_pp_speech_house`, `kurts_house`), `fast_ship_cabins_se_sse_captains_cabin` trash can `(4,25)`, and `goldenrod_underground` basement door `(18,6)`.
- [x] Verified with `tests/world/johtoThirdPassEvents.test.ts` (3 tests, real `KeyZ` presses through `OverworldTouchAndKeyController`, NPC router, and `FieldObstacleDispatcher`).
- [ ] **Hardware / Link / Mobile Adapter / Mystery Gift (cannot be added as in original):**
  - `goldenrod_poke_center (16,8)`: `SPRITE_LINK_RECEPTIONIST` (Link Cable / Mobile Adapter).
  - `goldenrod_dept_store_5f (9,1)`: `Carrie` (unlocks Game Boy Color IR Mystery Gift).
  - `ruins_of_alph_research_center (7,1)`: `RuinsOfAlphResearchCenterPrinter` (Game Boy Printer).
  - `trainer_house_b1f (6,11)`: `SPRITE_CHRIS` (Mystery Gift trainer opponent).
- [ ] **Left untouched because existing tests contradict the original coordinates/counts:**
  - `tests/MapData.test.ts:251`: pins `players_house_2f.bgEvents.length === 4` (original adds poster at `(6,0)` as a 5th).
  - (Note, not an open item.) Chuck, the Mahogany Gym, the Underground merchants and Raikou were moved in pass 4 (2026-12-24).
- [ ] **Remaining Johto items left open:**
  - `goldenrod_game_corner`: 30 machine `bg_event`s are not in the map file (the 18 slot machines work from code; the 12 card tables are not built).
  - 5 Pokémon NPCs whose `NpcSpriteType` is not yet in `GridPhysics.ts`: `blackthorn_dragon_speech_house (5,5)` Dratini, `dance_theater (6,8)` Rhydon, `radio_tower_2f (12,1)` Jigglypuff, `radio_tower_4f (12,7)` Meowth, `violet_nickname_speech_house (5,2)` Pidgey (`STRAWBERRY`).
  - `fast_ship_cabins_se_sse_captains_cabin (4,25)` trash can has no adjacent walkable tile in the current cabin collision grid.
  - `mr_pokemons_house (6,5)` Prof. Oak and `whirl_island_lugia_chamber (9,5)` Lugia target non-walkable tiles (`col=1` and water `col=3`).
  - Story-flagged / conditional Johto NPCs (Radio Tower takeover, Slowpoke well/town flags, Tin Tower Wise Trio, Bug-Catching Contestants, Ruins of Alph tourists, Goldenrod civilians/sale toggle, Strength boulders) remain in the baseline.
  - Live browser visual verification has not been performed yet (verified via Vitest only).

## Map `object_events` and `bg_events` parity audit (362 maps), 2026-12-23
- [x] Added `tests/world/originalMapEventsParity.test.ts` and explicit per-map baseline `tests/world/originalMapEventsBaseline.json` comparing every `object_event` (item ball, fruit tree, NPC) and `bg_event` (hidden item, sign/readable bg) by position and type across all 362 `scripts/pokecrystal_raw/maps__*.asm` snapshots (copied 16 previously missing real map `.asm` files from `.pokecrystal-ref/maps/`). Lossless parse: 1,425/1,425 `object_event` lines and 771/771 `bg_event` lines.
- [x] Pure-data fixes applied on **10 maps** (rebuilt `public/assets/data/world_maps.json` and updated `overworld_items.json` summary to `174` balls / `84` hidden / `30` fruit trees):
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
- [x] (Superseded: the counts are old; the baseline file is current and its parity test passes.) **Remaining differences** (`tests/world/originalMapEventsBaseline.json`, grouped by `mapId`): **209 maps** (down from 221), **657 missing** (down from 737) and **268 extra** (down from 271):
  - `missing_obj:npc`: 358 | `missing_bg:bg`: 296
  - `missing_obj:itemball`: 3 (`goldenrod_underground_warehouse`: `(18,15)` Max Ether, `(13,9)` TM Sleep Talk, `(2,1)` Ultra Ball; `tests/OverworldItems.test.ts` pins 173 item balls, and `(2,1)` is a warp in our warehouse layout).
  - `extra_obj:itemball`: 0.
  - `bg:hidden_item`: **0 missing, 0 extra**. `obj:fruit_tree`: **0 missing, 0 extra**.
- [ ] **2 game maps not in `scripts/pokecrystal_raw/` snapshot**: `battle_tower_lobby` and `lavender_radio_tower_1f` (correspond to `.pokecrystal-ref/maps/BattleTower1F.asm` and `LavRadioTower1F.asm`, which would require aliases in `originalMapCoverage.test.ts`).
- [ ] Live browser visual verification of the 14 added signs and 5 fixed hidden items has not been performed yet (verified via Vitest + `FieldObstacleDispatcher` / `OverworldItemManager`).

## Move Deleter and Move Tutor, 2026-12-24
- [x] Blackthorn Move Deleter and Goldenrod Move Tutor built from `move_deleter.asm` / `move_tutor.asm` (`tests/world/moveDeleterAndTutor.test.ts`).
- [ ] The Move Tutor refuses to overwrite HM moves, as the original does. The Bag TM and level-up move screens (`MoveReplacementModalUI`) still let an HM be forgotten; `HM_MOVES` there is unused. Needs a decision.
- [x] A Coin Case picked up in the Underground is stored as `items['coin-case']`, which the coin vendor, prize counters and machines did not check; `hasCoinCaseItem` now does.
- [ ] The tutor reads the weekday from the system clock, not `GameClock`'s simulated day.
- [ ] The Move Deleter keeps its earlier stand-in sprite and `SUPER NERD` name tag; the original sprite is `SPRITE_SUPER_NERD`.
- [ ] Not checked in a live browser (tutor walk into the Game Corner, menus with six party members on a small screen). Original sounds `SFX_MOVE_DELETED`, `SFX_WRONG` and `SFX_TRANSACTION` have stand-ins.

## Original feature audit (169 specials / 55 event families), 2026-12-23
- [x] Full audit written to `docs/original-feature-audit.md` from vendored `scripts/pokecrystal_raw/data__events__special_pointers.asm` (169 specials: `33 present`, `33 partial`, `103 missing`) and `.pokecrystal-ref/engine/events/` (55 event script families: `28 present`, `15 partial`, `12 missing`), checked by `tests/docs/originalFeatureAudit.test.ts`.
- [ ] **Missing single-player gameplay specials/families** (excluding Link/Mobile Adapter/Game Boy Printer/hardware/unused):
  - `BankOfMom` (`mom.asm` / `mom_phone.asm`), `DaisysGrooming`, `BillsGrandfather`, `PokeSeer` (`poke_seer.asm`), `ProfOaksPCBoot` (`prof_oaks_pc.asm`), `Diploma` (`diploma.asm`), `DisplayUnownWords` (`unown_walls.asm`), `CardFlip`, `ActivateFishingSwarm`, `ReturnShuckie` (`shuckle.asm`), `ToggleMaptileDecorations` / `ToggleDecorationsVisibility`, `InitialSetDSTFlag` / `InitialClearDSTFlag`, `PlaySlowCry` (`play_slow_cry.asm`), `poisonstep.asm` / `poisonstep_pals.asm`, `pokepic.asm`.
- [ ] **Partial specials/families needing parity follow-ups**:
  - `CheckMagikarpLength` / `magikarp.asm` (static dialogue only; no DV length formula or `MagikarpHouseSign` record), `BuenasPassword` / `buena.asm` (fixed password `CYNDAQUIL`; points, cap 30, daily try, and 9-prize exchange are done and verified against `data__items__buena_prizes.asm` / `maps__RadioTower2F.asm`), `BattleTowerRoomMenu` / `CheckForBattleTowerRules` / `LoadOpponentTrainerAndPokemonWithOTSprite` (simplified 7-trainer pool), `MapRadio` (no live radio broadcast tuner), `MagnetTrain` (no animated ride), `PhotoStudio` (flag/toast only), `SweetScent` (`sweet_scent.asm` TM giver exists; field encounter trigger unverified), `npc_trade.asm` (3 ad-hoc trades vs `data/events/npc_trades.asm`).

## Move effects audit follow-ups (251 moves / 135 `EFFECT_*`), 2026-12-23
- [x] Fixed 3 effects verified against vendored original asm (`scripts/pokecrystal_raw/engine__battle__move_effects__heal_bell.asm`, `engine__battle__move_effects__psych_up.asm`, `data__moves__moves.asm`):
  - `EFFECT_HEAL_BELL` (`healbell`): clears `attackerVolatile.nightmare`, cures user and entire `attackerParty` status, emits `A bell chimed!`.
  - `EFFECT_PSYCH_UP` (`psychup`): fails with `But it failed!` when all 7 defender stat stages are `0`; otherwise copies all 7 stages to attacker and emits `<USER> copied the stat changes of <TARGET>!`.
  - `EFFECT_ALWAYS_HIT` (`swift`, `feintattack`, `vitalthrow`): added `ALWAYS_HIT_MOVE_IDS` in `BattleMoveAndItemExecutor.ts` so all three bypass accuracy/evasion checks (still checked by semi-invulnerability).
- [x] **Bide & task 119/120 `data__moves__effects.asm` parity fixes (2026-12-23)**:
  - Copied `engine/battle/move_effects/bide.asm` from `.pokecrystal-ref/` into `scripts/pokecrystal_raw/engine__battle__move_effects__bide.asm`.
  - Implemented `EFFECT_BIDE` (`bide`): 2–3 turn lock (`getLockedMoveId`), `bideDamageTaken` accumulation on direct HP damage (capped at `65535`), `<USER> is storing energy!` / `<USER> unleashed energy!` texts, exact `2×` unleash damage (`resettypematchup` hits Ghosts; no crit/STAB/variation; `checkhit` on release), and `But it failed!` when 0 damage was taken.
  - Fixed `Flail` / `Reversal` (`Reversal:` has no `critical` or `damagevariation`), `Beat Up` (`BeatUp:` has no `stab`), and `Counter` / `Mirror Coat` (`Counter:` / `MirrorCoat:` have no `checkhit`, so they now bypass accuracy/evasion checks). Verified across all 19 task 119/120 moves via `tests/battle/bideAndEffectScriptsParity.test.ts` (31 tests).
- [x] **3 previously unimplemented move effects implemented (2026-12-23, `tests/battle/rageFutureSightPayDayAndSecondaries.test.ts`)**:
  - Copied `rage.asm`, `future_sight.asm`, and `pay_day.asm` from `.pokecrystal-ref/engine/battle/move_effects/` into `scripts/pokecrystal_raw/`.
  - `EFFECT_RAGE` (`rage`): sets `SUBSTATUS_RAGE` (`rageActive`), increments `rageCounter` (capped at `255`) with `<USER>'s RAGE is building!` on being hit (matching `effect_commands.asm:2425-2449`), scales Rage damage by `(rageCounter + 1)` capped at `65535`, and clears when selecting another move (`core.asm:658-664`).
  - `EFFECT_FUTURE_SIGHT` (`futuresight`): queues a side-scoped delayed typeless strike (`futureSightTurns = 4`, strikes when decrementing `2 -> 1`, no crit/STAB/variation, hits Dark-types at 1×), prints `<USER> foresaw an attack!` / `<TARGET> was hit by FUTURE SIGHT!`, and fails while pending.
  - `EFFECT_PAY_DAY` (`payday`): scatters `2 × user.level` coins (`Coins scattered everywhere!`), preserves `payDayMoney` across multi-Pokémon trainer swaps, doubles with Amulet Coin (`core.asm:8333`), and pays out `<PLAYER> picked up $<N>!` on player victory in `BattleSessionController.ts`.
- [x] **33 secondary-effect hydration gaps resolved (2026-12-23, `tests/battle/rageFutureSightPayDayAndSecondaries.test.ts`)**:
  - Added exact `data__moves__moves.asm` secondary-effect metadata in `PokemonFactory.getMoveData` (`secondaryStatus`, `statChanges.chance`, `allStatsUpChance`, `triAttackChance`, `thawsUser`) for `fireblast`, `icepunch`, `icebeam`, `blizzard`, `powdersnow`, `thunderpunch`, `bodyslam`, `thunderbolt`, `lick`, `zapcannon`, `dragonbreath`, `thunder`, `smog`, `sludge`, `sludgebomb`, `octazooka`, `aurorabeam`, `acid`, `irontail`, `rocksmash`, `bubblebeam`, `constrict`, `bubble`, `icywind`, `psychic`, `crunch`, `shadowball`, `metalclaw`, `steelwing`, `ancientpower`, `sacredfire`, `flamewheel`, and `triattack`.
  - Updated `MovePostDamageEffects.ts` to roll `statChanges.chance ?? 1`, handle `allStatsUpChance` (5 stats +1), `triAttackChance` (random 1/3 `PAR`/`FRZ`/`BRN`), and print `was frozen solid!` for `FRZ`. Updated `BattleMoveAndItemExecutor.ts` to defrost the user on `thawsUser` (`flamewheel`, `sacredfire`).
- [ ] Live browser visual verification of `bide`, `healbell`, `psychup`, `feintattack`/`vitalthrow`, `rage`, `futuresight`, `payday`, and newly hydrated secondary effects has not been performed yet (verified via Vitest + `MockDomEnv` FIGHT menu DOM clicks only).

## Trainer AI layers follow-ups, 2026-12-23
- [ ] (2026-12-24, confirmed open: no `trainerClass:` in `src/world`.) NPC definitions and interaction handlers do not yet set an explicit `trainerClass` property; `resolveTrainerClass` infers the canonical class from `trainerName`, `trainerId`, `isGymLeader`, and `inBattleTower`. Explicit `trainerClass` can be added incrementally on trainers whose names do not contain their class label.
- [x] Double battles use the trainer AI for both foes: move choice, items and switching to an unfielded Pokémon (2026-12-23, `tests/battle/doubleBattleTurnRules.test.ts`; AI switching has no click test, as no double battle in the game has a third foe). The AI scores moves against one target (the ally facing that slot), not both.
- [ ] Rare `AI_Smart` effect handlers from `engine/battle/ai/scoring.asm` not yet modeled: `AI_Smart_Bide`, `AI_Smart_TrapTarget`, `AI_Smart_SpDefenseUp2`, `AI_Smart_Rage`, `AI_Smart_Mimic`, `AI_Smart_Counter`, `AI_Smart_MirrorCoat`, `AI_Smart_Conversion2`, `AI_Smart_LockOn`, `AI_Smart_DefrostOpponent`, `AI_Smart_Spite`, `AI_Smart_MeanLook`, `AI_Smart_Nightmare`, `AI_Smart_FlameWheel`, `AI_Smart_Curse`, `AI_Smart_Sandstorm`, `AI_Smart_Rollout`, `AI_Smart_FuryCutter`, `AI_Smart_Safeguard`, `AI_Smart_Magnitude`, `AI_Smart_RapidSpin`, `AI_Smart_HiddenPower`, `AI_Smart_PsychUp`, `AI_Smart_Twister`, `AI_Smart_Earthquake`, `AI_Smart_Gust`, `AI_Smart_Stomp`.
- [ ] Live browser visual verification of trainer item use messages, enemy switch animations, and Battle Tower AI override has not been performed yet (verified via Vitest seeded tests only).

## Passive held items follow-ups, 2026-12-23
- [ ] Everstone egg nature inheritance: Pokémon Crystal (Gen 2) has no natures system, and Crystal Overdrive has no nature generation/breeding inheritance (`nature?: string` is only an optional display field defaulting to `'Hardy'` in `BoxManagementUI.ts`). Everstone currently blocks all evolution triggers per `engine/pokemon/evolve.asm:386`.
- [x] Amulet Coin & Pay Day (2026-12-23, `tests/battle/rageFutureSightPayDayAndSecondaries.test.ts`): `BattleSessionController.ts` now doubles `payDayMoney` when `battleSM.amuletCoinActive` is set and pays it out on player victory (`core.asm:8326-8353`).
- [x] Wild Run escape roll (2026-12-23, `tests/battle/specialBattleTypesAndRunEscape.test.ts`): `BattleStateMachine.executeRound({ type: 'RUN' })` now enforces `isSpecialBattleBlockingEscape(this.battleType)`, trainer battle block, Mean Look (`isTrapped`) / Wrap (`wrapTurns`) trap blocks, Smoke Ball guaranteed flee (`"<USER> fled using a SMOKE BALL!"`), and `calculateEscapeSuccess(this.rng)` (granting the enemy a counter-attack turn when a wild escape roll fails); `BattleSessionController.onRunSelected` plays the turn events when flee fails instead of closing the battle.
- [ ] (2026-12-24, confirmed open: `BattleStateMachine.ts:178`.) Minor `calculateEscapeSuccess` formula difference vs `engine/battle/core.asm:3755-3790`: `calculateEscapeSuccess` currently computes `floor((ps * 128) / es) + 30 * escapeAttempts >= 255` with `roll < f`, whereas `core.asm` uses `floor((ps * 32) / floor(es / 4)) + 30 * (escapeAttempts - 1) >= 256` with `roll <= f`. Kept as-is because `tests/battle/battleRoundsAndStatus.test.ts:39-46` explicitly asserts the existing formula.
- [ ] Live browser visual verification of Amulet Coin, Cleanse Tag, Smoke Ball, Lucky Egg, and Everstone has not been performed yet (verified via Vitest only).

## Force switch & Teleport moves follow-ups, 2026-12-23
- [x] Doubles/Stadium: Roar, Whirlwind and Teleport follow the trainer-battle rules; the Pokémon dragged in is never one already on the field, and the one dragged in does not act that round (2026-12-23, `tests/battle/doubleBattleTurnRules.test.ts`).
- [ ] Known Crystal bug note: `engine/battle/move_effects/teleport.asm:66` allows wild Pokémon to always flee on Teleport regardless of level difference (`jr nc, .run_away` falls through to `.run_away`). Our implementation applies the intended failure branch (`r < floor(defender.level / 4)` -> `But it failed!`).
- [x] (Not a gap: modern move data is a deliberate game feature.) `roar`, `whirlwind`, and `teleport` keep their modern `@pkmn/dex` priority (`-6`) per the project's modern move data baseline (original Crystal `data/moves/effects_priorities.asm` gives `EFFECT_FORCE_SWITCH` priority `0`).
- [x] Live battle encounters (Tin Tower Suicune, Lake of Rage Red Gyarados, Ilex Celebi, Team Rocket Base B1F exploding traps) now pass `battleType` (`'SUICUNE'`, `'FORCESHINY'`, `'CELEBI'`, `'TRAP'`) into `BattleSessionController` and `battleSM.battleType` (2026-12-23, `tests/battle/specialBattleTypesAndRunEscape.test.ts`; copied `engine/events/celebi.asm` into `scripts/pokecrystal_raw/engine__events__celebi.asm`). Live browser visual verification has not been performed yet.
- [ ] Live browser visual verification of Roar, Whirlwind, and Teleport (including enemy trainer drag-out animations in `BattleSessionController`) has not been performed yet (verified via Vitest + `MockDomEnv` only).

## Copy, random-call, type-shift & sleep moves follow-ups, 2026-12-23
- [ ] Doubles/Stadium: Metronome, Mirror Move, Mimic, Sketch, Transform, Conversion, Conversion 2, Sleep Talk, and Snore execute per target. However, `lastMoveUsed` is tracked per combatant rather than as a single field-wide last opposing move, and `Transform` does not yet update `BattleHUD` sprites dynamically mid-battle.
- [ ] Link battle restriction on `Sketch` (`wLinkMode` in `engine/battle/move_effects/sketch.asm`) is not applicable yet because link battles are not implemented.
- [ ] Known Crystal bug note: `sketch.asm` checks only whether the *opponent* has `SUBSTATUS_TRANSFORMED`, allowing a Transformed user to Sketch otherwise unobtainable moves; our implementation matches the original asm check (`defenderVolatile?.transformed`).
- [x] (Not a gap: modern move data is a deliberate game feature.) `Snore` keeps its modern `@pkmn/dex` base power (50) while restoring Crystal's 30% flinch chance from `data__moves__moves.asm` (original Crystal base power was 40).
- [ ] Live browser visual verification of Metronome, Mirror Move, Mimic, Sketch, Transform, Conversion, Conversion 2, Sleep Talk, and Snore has not been performed yet (verified via Vitest only).

## Special outcome moves follow-ups, 2026-12-23
- [x] Both sides spend PP in battle and fall back to Struggle (2026-12-24, `tests/battle/battlePpAndStruggle.test.ts`). The player's PP is spent by the move menu; the foe's and locked moves by the engine (`spendMovePp`).
- [ ] PP, unlike `doturn`: the menu spends the player's PP even if they then sleep, freeze, flinch, are fully paralysed or faint first. `tests/bugfixes/githubIssues53Through57.test.ts` expects the spend at selection, so changing it needs a written exception. A player Encored mid-turn also pays from the move they picked, not the encored one.
- [ ] A foe whose only move with PP is disabled Struggles in the original (`ParseEnemyAction`). Ours does so on item, ball, run and switch turns, and when the AI picks an empty slot, but on a FIGHT turn it still picks the disabled move if the AI chose it; `tests/battle/disruptionAndSwitchMoves.test.ts` ("player disables enemy last move") expects a one-move foe to be blocked.
- [ ] The original prints "has no moves left!" before a forced Struggle; ours does not.
- [ ] A locked Rollout that runs out of PP ends the lock. In the original the substatus stays set, so the user stays locked with no PP (not reproduced there); decide whether to copy that.
- [ ] `CheckPlayerHasUsableMoves` has a documented bug (a disabled move with PP Ups can stop Struggle); not copied.
- [ ] PP and Struggle not checked in a live browser.
- [ ] `Belly Drum` checks `currentHp > floor(maxHp / 2)` *before* boosting Attack to `+6` (clean fix); original Crystal `engine/battle/move_effects/belly_drum.asm` contains a documented glitch that boosts Attack `+2` before checking HP.
- [x] Doubles/Stadium: Struggle at 0 PP on all four slots, one faint message for Selfdestruct/Explosion, Destiny Bond and crash damage, and the partner still moves after the user faints (2026-12-23, `tests/battle/doubleBattleTurnRules.test.ts`). Selfdestruct/Explosion still hit one target (not made a spread move).
- [ ] When both sides faint at once, doubles follow `HandleEnemyMonFaint` (the player wins only with a Pokémon left); singles still gives the win to the attacker, and can then ask for a replacement against a fainted foe. Seen in the code, not reproduced.
- [ ] Live browser visual verification of Selfdestruct/Explosion, Destiny Bond, Pain Split, Belly Drum, Dream Eater, Jump Kick / High Jump Kick crash, and Struggle has not been performed yet (verified via Vitest only).

## Field & support moves follow-ups, 2026-12-23
- [ ] Reflect and Light Screen halve Physical/Special damage (`defenseStat *= 2`) on both singles and doubles/Stadium (matching Gen 2 Crystal; modern Gen 3+ doubles uses a 2/3 multiplier).
- [ ] `Focus Energy` raises critical hit probability from the game's existing `1/16` (0.0625) to `1/8` (0.125); base stage 0 in `data/battle/critical_hit_chances.asm` is `1 out_of 15` (`17/256`), and Scope Lens / high-crit moves / Lucky Punch / Stick are not yet modeled in `DamageCalculator.calculate`.
- [ ] (2026-12-24, confirmed open: nothing in `src/ui/battle` reads the screens.) `BattleHUD` does not yet display side screen badges (Reflect / Light Screen / Safeguard turn counters) or Mist / Focus Energy / Foresight / Lock-On icons.
- [ ] (2026-12-24, confirmed open: no `defenderIdentified` in `src/ui/battle`.) `EffectivenessHelper.evaluate` (Unbound effectiveness pills in the move menu) does not yet receive `defenderIdentified`, so Normal/Fighting moves against an identified Ghost still show `0x IMMUNE` on the pill even though `executeMove` deals `1x`/`0.5x` damage.
- [ ] Live browser visual verification of all 9 moves has not been performed yet (verified via Vitest + `MockDomEnv` only).

## Multi-turn moves follow-ups, 2026-12-23
- [x] No battle menu while locked in (charge, recharge, rampage, Rollout); Bide and Encore keep the menu and FIGHT skips the move list, as in the original; double battles use the locked move for all four Pokémon (2026-12-23, `tests/battle/lockedInMenu.test.ts`). `BattleStateMachine.executeRound` still accepts SWITCH/BAG/RUN while locked. In singles no menu offers them; in doubles with only one of the two player Pokémon locked the action menu opens, so BAG, POKéMON and RUN are reachable even when the locked one is in the first slot.
- [x] (Fixed 2026-12-24 in `tests/battle/task184ParityFixes.test.ts`.) A trainer's next Pokémon gets a new `BattleStateMachine`, which wipes the player's volatiles: after a knock-out with Hyper Beam there is no recharge, and a rampage or Rollout ends. `HandleEnemyMonFaint` in `engine/battle/core.asm` clears none of these.
- [ ] In singles, item and ball turns pick a random enemy move and ignore the enemy's lock (`BattleBagAndItemTurn.ts`), so a foe that is underground stays there, and the trainer AI can switch or use an item while it must recharge (`CheckEnemyLockedIn` forbids it). Double battles handle both (2026-12-23).
- [ ] Double battle menu limits: a POKéMON turn replaces only the first ally, the other ally does not act on a POKéMON or item turn, and a player's Baton Pass picks the next healthy Pokémon.
- [ ] A Stadium partner is a copy sharing the real Pokémon's uid: after the copy faints, the real Pokémon can be sent in again at full strength. The first Stadium ally is the real party member, so level caps and Item Clause do not reach it.
- [x] The last PP of the last move is used as that move, not Struggle (2026-12-24, `tests/battle/battlePpAndStruggle.test.ts`).
- [x] A Rollout hit with 0 PP ends without attacking (2026-12-24).
- [ ] (2026-12-24, confirmed: the executor only checks `FRZ` to thaw on `thawsUser`.) A frozen (`FRZ`) Pokémon is not stopped from moving (`BattleMoveAndItemExecutor.ts` has no freeze check, unlike `CheckPlayerTurn`); seen in the code, not reproduced. When added, it must clear the multi-turn state, or a frozen locked-in Pokémon would have no menu until it thaws.
- [ ] Live browser visual verification of Fly/Dig disappearing animations, Skull Bash charge message, Hyper Beam recharge, rampage confusion, and Rollout scaling has not been performed yet.

## Project review, 2026-11-28
- [ ] (2026-12-24, confirmed open: `tsc --strict` gives 7 errors in 5 files: `BattleMoveAndItemExecutor.ts`, `PokedexModalRenderer.ts`, `escapeRope.ts`, `TinTowerHoOhInteractions.ts`, `OverworldTickerCoordinator.ts`.) Enable TypeScript `strict` (33 errors when measured on 2026-11-28 and 2026-12-19; 6 errors in 5 files before this task, **3 errors remain in 2 files**, so `strict` is still off in `tsconfig.json`):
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
- [x] (Done, searched the three map files: each sign with `text` now also has `pages`.) Signs that cannot be read (found by type-checking, read from code, not tried in the running game): 9 `bgEvents` in `mahogany_town.json` (4), `route_43.json` (3) and `lake_of_rage.json` (2) have `text` but no `pages`, and `FieldObstacleDispatcher.ts:92` skips events without `pages`. `tests/bugfixes/githubIssues67And68.test.ts` checks the `text` field, so it passes anyway.
- [ ] Dev dependency advisories; fixing needs a major Vitest upgrade.
- [ ] Confirm two one-way warps: Goldenrod Underground switch room -> Goldenrod City; Underground warehouse -> Dept Store 1F.
- [ ] Not audited: mobile layout, ticker allocations, algorithm efficiency.
- [ ] (2026-12-24, confirmed open: line 5.) Hygiene: `metadata.json` Gemini capability.

## agent-queue-kit adoption, 2026-11-29
- [ ] Many tests read source text instead of testing behaviour.

## Town map wild species, 2026-12-03
- [ ] (2026-12-24, confirmed: none of them appears in any map file.) No wild table anywhere contains mareep, flaaffy, girafarig, vulpix, mankey, pinsir or scyther, so they were removed from the town map; decide whether to add them to map encounters.
- [ ] Fishing rods (`old_rod`, `good_rod`, `super_rod`) follow-ups: Bag-use mechanics are wired in `src/world/interactions/FishingInteractions.ts` + `BagAndMartUI`/`BagPartyTargetRenderer`/`main.ts`, and all three rod givers — Route 32 Poké Center Old Rod, Olivine Good Rod House, and Route 12 Super Rod House — are implemented with canonical `pokecrystal` texts and YES/NO prompts; still open: registered key-item hotkey system, fishing cast emote/animation, swarm swapping for `qwilfish_swarm` / `remoraid_swarm`, and live browser visual verification. (`whirl_island_cave` map implemented 2026-12-22 with `whirl_islands` fishing group in `fishing.json`, and bundled into `public/assets/data/world_maps.json` — now 345 maps.) Headbutt trees implemented in `src/world/interactions/HeadbuttInteractions.ts`.
- [x] Existing tests contradicting canonical `WHIRL_ISLAND_CAVE` updated to match `scripts/pokecrystal_raw/` (2026-12-22): `tests/qa/fiveGameplayBugsAudit.test.ts` updated so `whirl_island_nw (7, 15)` asserts `whirl_island_cave (3, 13)` and `(3, 15)` asserts `whirl_island_sw (3, 15)` per `maps__WhirlIslandNW.asm:12-13` and `maps__WhirlIslandCave.asm:11`; `tests/regression/fullGameMasterRegression.test.ts` and `tests/world/ceruleanPowerPlantAndMisty.test.ts` updated from `344` to `345` maps.
- [ ] Bug-Catching Contest live encounters (`rollContestMon` wired into `national_park` grass encounters when `bugContestManager.state.isActive` is true) have not been inspected in a live browser session yet (verified via Vitest seeded tests and ticker forwarding).

## Water encounters parity, 2026-12-19
- [x] `scripts/pokecrystal_raw/data__wild__kanto_water.asm` moved from `pending/` and synced (2026-12-22): `scripts/sync-canonical-wild-encounters.cjs` now loads `data__wild__kanto_water.asm` alongside `data__wild__johto_water.asm` and populated `waterEncounters` for all 24 Kanto water maps (0 missing maps locally; total 62 maps with `waterEncounters`). Verified by `tests/world/kantoWaterEncounters.test.ts` (25 tests) and `tests/world/canonicalWaterEncounters.test.ts` (64 tests).
- [x] `tests/world/waterTileReachability.test.ts:90` fixed (2026-12-22): removed the erroneous `* 2` multiplier on `conn.offset` (`const off = conn.offset ?? 0;`), matching the tile-unit connection offsets used throughout `MapManager.ts`, `OverworldRenderer.ts`, `OverworldNpcAndItemSprites.ts`, `OverworldWarpAndMapTransitionController.ts`, and `MapEncounterAndSpatialLookup.ts`. All 66 tests in `waterTileReachability.test.ts` now pass, including `route_4` (connected to `cerulean_city` via EAST offset `-10`) and `route_9` (connected to `route_10_north` via SOUTH offset `40`).
- [x] `blackthorn_city.json` water tiles fixed (2026-12-19): `scripts/generate-authentic-tiles.cjs` used `maps__unused__BetaBlackthornCity.blk` (0 water tiles) instead of canonical `maps__BlackthornCity.blk` (80 moat water tiles, all reachable from Poké Center, Gym, Dragon's Den, and Ice Path). Regenerated via `node scripts/generate-authentic-tiles.cjs blackthorn_city` and `node scripts/build-world-maps.cjs`, and moved `santos_of_saturday` from `(16, 16)` (wall on canonical map) to canonical `(22, 20)` (`maps__BlackthornCity.asm:345`).
- [x] `dark_cave_violet_entrance` and `dark_cave_blackthorn_entrance` have reachable water for their `MAGIKARP` tables (2026-12-23); `MISSING_CANONICAL_BLK_ALLOWLIST` is empty.
- [x] Silver Cave outside and Route 23 were built from the unused beta layouts (player could stand on rooftops). Both are now generated from the original `maps__SilverCaveOutside.blk` / `maps__Route23.blk`, the three original signs were added, and the pond is reachable (2026-12-23). Not looked at in a live browser; the Continue-after-import path of the save rescue has only a source-text check.
- [x] The generator turned Kanto bridge and pier planks (block `$05`) into one-way ledges: 340 cells on `cerulean_city`, `route_24`, `route_25`, `celadon_city`, `route_12`, `route_13`, `route_20`, `route_21`. The tile-id rule is removed; ledges now come only from the collision files (2026-12-23). Not looked at in a live browser.
- [ ] Regenerating `cerulean_city`, `celadon_city`, `route_25` or `route_12` with `generate-authentic-tiles.cjs` alone would change their committed tile art, and several maps have collision edits the generator does not reproduce (e.g. `ecruteak_gym`, `mahogany_gym`, `burned_tower_b1f`, `route_32`, `mr_pokemons_house`). Do not overwrite those JSON files wholesale.
- [x] Both Dark Cave maps are built from the original layouts, with their warps, the 4 Rock Smash rocks and the BlackGlasses Pharmacist (2026-12-23). Not looked at in a live browser.
- [x] Dark Cave: the 6 item balls (Potion, Full Heal, Hyper Potion, Dire Hit, Revive, TM Snore) and the hidden Elixer at `(26,3)` are placed from the `.asm` files, and both entrances are walked through as in the original (2026-12-23). Not looked at in a live browser.
- [ ] `scripts/extract-overworld-items.cjs` no longer reproduces the committed `overworld_items.json`: a full run gives 173 balls / 84 hidden against 170 / 81 committed (the differences were not reviewed). The Dark Cave entries were copied in by hand; review the rest before running it.
- [x] Dark Cave: the `UP_WALL` side walls now block one edge only, as in the original (2026-12-23, `tests/world/sideWalls.test.ts`).
- [ ] `tests/ui/levelUpMovesAndEvolvedDex.test.ts` (Rare Candy at every learnset level) can exceed the 5 s test limit when the machine is busy: it timed out once in a full run, takes about 2.1 s alone and passed on the next full run (2026-12-23). The test was not changed.
- [x] Dark maps (the 13 `PALETTE_DARK` ones) are dark until FLASH is used from the party menu (2026-12-23, `tests/world/darkCaveLighting.test.ts`). Not looked at in a live browser.
- [x] Time-of-day map colors (`PALETTE_AUTO`) implemented from `scripts/pokecrystal_raw/gfx__tilesets__bg_tiles.pal` and `gfx__tilesets__roofs.pal` (2026-12-23, `scripts/build-time-of-day-tiles.cjs` generated 1,777 PNGs in `public/assets/tiles_tod/{morn,day,nite}/`; `src/render/timeOfDayPalette.ts` swaps textures in place once per period change on the 76 `PALETTE_AUTO` maps in `src/world/map/clockMaps.ts`, indoor/cave maps unchanged, legacy `ambientOverlay` disabled; covered by `tests/world/timeOfDayColors.test.ts`). Not looked at in a live browser.
- [x] Night glow overlay restricted to real Poké Mart sign tiles (`jt_18_19_17_17`, `jt_m_18_19_17_17`) in `src/render/OverworldTileLayerRenderer.ts` (2026-12-23, `tests/render/nightWindowGlow.test.ts`): removed the broad `10_11`/`11_12`/`18_19` substring match that drew pale yellow squares on Johto/Kanto/Battle Tower Outside roofs, National Park red gate tiles, and Olivine/Vermilion Port water tiles at night (verified against `scripts/pokecrystal_raw/gfx__tilesets__*_palette_map.asm` and night PNGs). Live browser check of Route 39 at night has not been performed yet.
- [ ] Time-of-day colors follow-ups: NPC/player object palettes are not recolored for morning/night; `NationalParkBugContest` and `SafariZoneBeta` (`PALETTE_AUTO` in `maps.asm`) are not separate maps in `world_maps.json`; live browser visual verification across morning (`4:00–9:59`), day (`10:00–17:59`), and night (`18:00–3:59`) has not been performed yet.
- [ ] Flash follow-ups: Auto-HM does not light caves by itself (a Flash user is still chosen in the party menu). Inside the Aerodactyl chamber the party-menu FLASH says "Can't use that here.", while the original opens the wall from there (our A-button interaction still does). Not copied from the original: the darkness battle transition, the two yellow tiles of the dark cave palette, black Rock Smash rocks in the dark, night colours on people after FLASH, the `SFX_FLASH` sound.
- [ ] (2026-12-24, partly stale: BlackGlasses now boosts Dark moves, `HeldItemEffects.ts:88`.) Dark Cave: It is drawn with the `cave` tileset files (no separate Dark Cave tileset is vendored; not checked against `gfx/tilesets.asm`). The Pharmacist does not spin in place. BlackGlasses has no held-item effect in battle.
- [x] Silver Cave outside: the two original Cut trees at `(34,23)` and `(31,24)` already work (2026-12-23, `tests/world/silverCaveCutTrees.test.ts`). They are solid `kt_2d_2e_3d_3e` cells, which the generic Cut rule handles; the earlier "no Cut handler" note was wrong. Not looked at in a live browser.
- [x] A save made inside the area behind the Silver Cave Cut trees now loads where it was made: the area can be left over its ledges, and the rescue now follows ledges from the saved cell (2026-12-23). The rescue also counts a Cut tree as a way out, but no cell of the four rebuilt maps depends on that today.
- [ ] Silver Cave Cut trees: the ground drawn after cutting is copied from a neighbouring cell; the original's replacement blocks are not vendored in `scripts/pokecrystal_raw`, so the art was not compared.
- [x] One-sided walls (`UP_WALL`, `LEFT_WALL`, `RIGHT_WALL`) are floor with a blocked edge on 81 maps (`MapData.sideWalls`, 2026-12-23). Not looked at in a live browser.
- [x] One-sided walls: the rule (the wall is on the named edge and stops the step from both sides) was checked by the orchestrator against `GetMovementPermissions` in pret `home/map.asm` (2026-12-23). The routine is not vendored in `scripts/pokecrystal_raw`.
- [x] `rescueFromRebuiltTerrain` follows the walking rules (side walls, ledge hops, Surf, Cut): a save in a walled-off pocket (south of the `route_23` building) is moved out (2026-12-23, `tests/world/rescueFollowsWalking.test.ts`).
- [x] `tests/world/originalOutdoorLayouts.test.ts` `reachable()` now skips walled steps and, for saves that stay put, goes through Cut trees (2026-12-23). It had required saves in closed pockets to stay, which contradicts `GetMovementPermissions`. No written exception named this test, so please confirm the edit. Land cells that differ from the old flood: 74 on `route_23` (x 1..19, y 12..17) and 76 on `silver_cave_outside` (x 0..18, y 32..35) are now moved; 17 behind the Silver Cave Cut trees (x 31..34, y 24..30) now stay.
- [ ] The rescue runs only on the four rebuilt maps (`REBUILT_LAYOUT_MAPS`). It does not model spin tiles, ice, holes, Strength, Rock Smash, Whirlpool or Waterfall, so it must not be widened to all maps without them. It assumes the player has Surf and Cut; it does not check the badges (Dark Cave is reached before Surf).
- [ ] `dark_cave_blackthorn_entrance`: walking from the `(3,25)` entrance reaches 26 cells and no other warp (items, signs and NPCs of the map are all reachable from one warp or the other). Not compared with the original.
- [ ] Running `generate-authentic-tiles.cjs` again overwrites hand edits on `burned_tower_b1f`, `goldenrod_magnet_train_station`, `lake_of_rage`, `mahogany_town`, `route_32`, `route_41` and `saffron_magnet_train_station` (their wall data was applied to the committed files by hand).
- [x] The Mount Mortar boulders (`mount_mortar_1f_inside_boulder` at `(21,43)`, `mount_mortar_b1f_boulder` at `(9,10)`) now behave as ordinary Strength boulders (`jumpstd StrengthBoulderScript` in `maps__MountMortar1FInside.asm` and `maps__MountMortarB1F.asm`): registered by `npcIds` in `src/world/interactions/EastJohtoQuestInteractions.ts` to `handleVictoryRoadBoulder` so they push 1 tile into open space and stop at walls/`sideWalls` instead of falling through to the Ice Path B1F handler (2026-12-23, `tests/world/mountMortarBoulders.test.ts`). Not looked at in a live browser.
- [ ] Layout audit (2026-12-23, listed only): no vendored `.blk` for `goldenrod_underground_warehouse`, `players_house_2f`. Size differs from `constants__map_constants.asm`: `goldenrod_dept_store_elevator` 3x3 vs 2x2. Every generator entry has its layout file and its byte length equals its declared size. Maps built outside the generator whose name has no `_Blocks` label (shared house/gate layouts, `battle_tower_lobby`, some Ruins of Alph rooms) were not matched to a layout.
- [ ] (2026-12-24, confirmed open: line 240.) `src/world/npcs/mahoganyToIndigoNpcs.ts` gives `santos_of_saturday` dialogue mentioning `SOFT SAND` (ground-type) while `maps__BlackthornCity.asm:242` and `daySiblingsAndElmDialogue.ts:138` use `SPELL TAG` (ghost-type).
- [ ] `blackthorn_city` visual appearance (Gym/Dragon's Den moat water tiles, animation frames, and Santos at `(22, 20)`) has not been inspected in a live browser yet.
- [ ] Unlisted static/gift species at landmarks with `wildSpecies` (`celebi` in `ilex_forest`, `suicune`/`ho-oh` in `tin_tower`, Odd Egg in `route_34`/`day_care`, Kenya `spearow` in `route_35`) are not in `wildSpecies`.

## Preload asset cleanup, 2026-12-03
- [ ] (2026-12-24, confirmed: the 34 files are still there.) `public/assets/sprites/pokeballs/` (34 PNGs) is unused at runtime (the game loads Poké Ball sprites from `public/assets/sprites/items/`), though `tests/MapData.test.ts` and `scripts/fetch-pokeballs-and-vfx.cjs` still reference it; decide whether to prune the unused folder.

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
- [x] Non-reduced-motion CSS still contains 13 `transition: width` bar animations across `src/ui` (`PartyManagementUI.ts`, `battleHudStyles.ts`, `PokedexModalRenderer.ts`) and `index.html` (`#loader-progress-fill`) — turned off under `prefers-reduced-motion: reduce` (2026-12-23) via `transition-property: none !important; transition-delay: 0ms !important;` in `src/ui/styles/globalNeoKantoStyles.ts` and `transition-property: none;` on `#loader-progress-fill` in `index.html`, keeping battle HP drain and turn timing intact (covered by `tests/ui/reducedMotionWidthTransitions.test.ts`).
- [ ] Reduced-motion rendering (including the 13 `transition: width` bars and the `#title-unlock-gate` prompt resting at `opacity: 1`) has not yet been visually inspected in a real browser with `prefers-reduced-motion: reduce` enabled.

## Explicit CSS transitions, 2026-12-19
- [ ] Live browser visual verification of the 14 converted transitions across the 8 screens has not been performed yet.
- [ ] `#box-release-btn` in `src/ui/BoxManagementUI.ts:587-598` sets `background`, `color`, and `border` with `!important` inline, overriding its JS `mouseenter`/`mouseleave` color/border hover changes in a real browser (left untouched since only `transition: all` was in scope).

## Pewter City Silver Wing, 2026-12-19
- [x] (Done, searched that test: the text "SILVER WING giver" is gone.) `tests/world/townMapWildSpecies.test.ts:89` still mentions "no in-game Silver Wing giver yet — see OPEN_ITEMS.md" inside its `mechanism` text (left untouched to avoid editing existing tests).
- [ ] Pewter City Gramps overworld sprite/dialogue and the `SILVER WING` `KEY ITEM` card in `BagAndMartUI` have not yet been visually inspected in a live browser.

## Map species ID normalization, 2026-12-19
- [ ] Live browser visual verification of Nidoran♂/♀/Farfetch’d wild battles, Town Map cards, and Pokédex habitat chips has not been performed.
- [x] (Done: the script no longer mentions `ruins_of_alph_outside`.) Running `scripts/sync-canonical-wild-encounters.cjs` without map ID arguments would also overwrite an unrelated map: `ruins_of_alph_outside.json` (replacing its 0 grass encounters with the script's hardcoded `unown` override, whereas `scripts/pokecrystal_raw/data__wild__johto_grass.asm:369-395` lists Natu/Smeargle/Wooper/Quagsire).

## Moon Stone evolvers & trainer species IDs, 2026-12-19
- [x] `src/world/npcs/newBarkToSproutTowerNpcs.ts` lines 532 (`sage_troy`, Lv. 7) and 556 (`elder_li`, Lv. 10) renamed from `'hoot-hoot'` to canonical `'hoothoot'` matching `scripts/pokecrystal_raw/data__trainers__parties.asm` (`TROY`, `LI`). Updated `tests/MapData.test.ts:607` per written exception and emptied pinned allowlists in `tests/battle/moonStoneAndTrainerSpeciesIds.test.ts` and `tests/world/allTrainersDexValidation.test.ts`. Verified via `tests/core/hoothootIdMigration.test.ts` (4 tests) plus legacy save migration in `SaveManager.loadGame()` and `SaveStateReconciler.hydrateGameState()`. Live browser battle inspection has not been run yet.
- [x] `src/world/npcs/goldenrodCityNpcs.ts:144-148` (`cooltrainer_kate` on `route_34`) fixed to match `scripts/pokecrystal_raw/data__trainers__parties.asm` (`KATE`, `TRAINERTYPE_NORMAL`: Shellder Lv. 26 and Cloyster Lv. 28) with Gen 2 default level-up moves (`['withdraw', 'supersonic', 'aurorabeam', 'protect']`), removing the invalid `'spikedepp'` move typo and emptying `KNOWN_INVALID_TRAINER_MOVES` in `tests/battle/moonStoneAndTrainerSpeciesIds.test.ts`. Verified dataset-wide across all NPC modules, interaction modules, and Battle Tower templates by `tests/world/allTrainersDexValidation.test.ts` (3 tests); no other invalid moves or species were found (only the pinned `hoot-hoot` IDs above remain). Live browser battle inspection has not been run yet.
- [x] `src/ui/start-menu/pokedexData.ts:19` renamed from `id: 'hoot-hoot'` to canonical `id: 'hoothoot'`. Pre-existing non-canonical `id: 'ho-oh'` (should be `'hooh'`) remains in `JOHTO_DEX_SPECIES` and was left untouched as out of scope.
- [x] `src/ui/battle/BattleBagAndPartySubModal.ts:367-380` (`allBallMeta`) now includes all 6 previously omitted Kurt Apricorn balls (`lure-ball`, `level-ball`, `heavy-ball`, `love-ball`, `friend-ball`, `moon-ball`), along with `fast-ball` and all standard balls (18 total `PokeballId` values). Palettes added in `EffectivenessHelper.getPokeballPalette`, and `BattleStateMachine.ts:243` now passes `isRoamer` and `playerPokemon` to `CatchCalculator.attemptCatch`. Verified via `tests/ui/battleBagAllBalls.test.ts` (20 tests).
- [x] (Stale: both `data__pokemon__evos_attacks.asm` and `engine__items__item_effects.asm` are vendored now.) `scripts/pokecrystal_raw/` does not include `data__pokemon__evos_attacks.asm` or item-effect asm files to compare Gen 2 Moon Ball / Moon Stone rules directly against the disassembly (checked via `@pkmn/dex` Gen 2 evolution data instead).

## Battle Bag all Pokéballs (Kurt Apricorn balls), 2026-12-23
- [ ] (2026-12-24, confirmed open: file absent.) `public/assets/sprites/items/dream-ball.png` (and `public/assets/sprites/pokeballs/dream-ball.png`) is missing on disk; the `<img>` in the Battle Bag falls back to `display:none` via `onerror`. All other 17 `PokeballId` sprites exist on disk.
- [x] (Done, read `BattleSessionController.ts:232-238`: night, cave, registered, fishing and weight are all passed.) `BattleStateMachine.ts:243` now forwards `isRoamer` and `playerPokemon` to `CatchCalculator.attemptCatch`, but still does not pass `isNight`, `isCave`, `isSpeciesRegistered`, `isFishing`, or `targetWeightKg` (so Dusk Ball, Repeat Ball, Lure Ball, and Heavy Ball weight lookup use `CatchCalculator`'s defaults in live wild battles until wired).
- [x] (Stale: `engine__items__item_effects.asm` is vendored; comparing formulas is tracked under "Poké Ball catch context".) `scripts/pokecrystal_raw/` does not include item-effect disassembly files; `CatchCalculator`'s existing formulas were used unchanged (all 18 `PokeballId` variants have cases in `CatchCalculator`).
- [ ] Live browser visual verification of the Battle Bag Balls tab with all 18 balls owned (grid scroll/height and Kurt ball throw colors) has not been run yet (verified via Vitest mock-DOM tests only).

## Pokédex roster keyboard buttons, 2026-12-19
- [ ] Full-app live browser verification of the Pokédex modal (`npm run smoke` / interactive session) was not run in this task; only standalone headless Chrome DOM verification and Vitest suites were run.

## MockDomEnv attribute parser, 2026-12-19
- [ ] (2026-12-24, confirmed: the comments are still there.) 5 UI test files keep local quote-aware `parseHtmlTree` / tag-scanner helpers (also needed for nested DOM tree parsing) whose comments still reference the old `MockElement.innerHTML` truncation: `tests/ui/pokedexRosterTypography.test.ts`, `tests/ui/pokedexRosterKeyboard.test.ts`, `tests/ui/pokedexModalTypography.test.ts`, `tests/ui/trainerCardAndSaveStyles.test.ts`, and `tests/ui/pokedexModalStyles.test.ts`.
- [ ] `MockElement.innerHTML` still parses tags flatly with `/<([a-z0-9]+)([^>]*)>/gi` (it does not build a nested tree or allow literal `>` inside quoted attribute values).

## Battle Tower Theme BGM, 2026-12-23
- [x] `bgm_battle_tower_theme` synthesized from `scripts/pokecrystal_raw/audio__music__battletowertheme.asm` (exact 4-channel 3,456-tick loop at `tempo 141` / 135.55 BPM) via `scripts/generate-all-bgm.cjs bgm_battle_tower_theme` into `public/assets/audio/bgm/bgm_battle_tower_theme.{mp3,webm}` (31.87s), added to `src/audio/mapBgmTable.ts` for `battle_tower_outside` only (matching `maps.asm`: `Route40BattleTowerGate` is `MUSIC_ROUTE_36`, `BattleTower1F` is `MUSIC_BATTLE_TOWER_LOBBY`), and added to `src/audio/ChiptunePatternsCatalog.ts`. Covered by `tests/audio/battleTowerThemeBgm.test.ts` (10 tests) and updated `tests/world/battleTowerOutside.test.ts:72`.
- [ ] (2026-12-24, confirmed open: `mapBgmTable.ts:69`.) `MUSIC_BATTLE_TOWER_LOBBY` (`battle_tower_lobby` / `BattleTower1F`) is not yet synthesized (still mapped to `bgm_violet_city`); `BattleTowerBattleRoom` and `BattleTowerHallway` (both `MUSIC_BATTLE_TOWER_THEME` in `maps.asm`) do not exist in `public/assets/data/maps/` yet.
- [ ] `bgm_battle_tower_theme` playback has not been listened to in a live browser session yet (verified via `ffprobe` and Vitest).
- [x] (Done: 342 test files; README and ARCHITECTURE both say 342.) `README.md` suite badge (290) and `ARCHITECTURE.md` baseline (289 Suites) are off by 1 from pre-existing drift (both were bumped by +1 for the new test file).
- [ ] (2026-12-24, confirmed open: 11 files match.) 11 private `MockElement` clones in `tests/` still return `this.attributes[attr] || null` from `getAttribute`: `tests/ui/issue47MenuMissionsKeybind.test.ts`, `tests/ui/issue48SaveExportImportUI.test.ts`, `tests/ui/titleScreenSaveExportImport.test.ts`, `tests/RuinsPuzzleModalUI.test.ts`, `tests/DoubleBattles.test.ts`, `tests/PartyManagementUI.test.ts`, `tests/MapTileIntegrity.test.ts`, `tests/BugContestTournaments.test.ts`, `tests/BoxManager.test.ts`, `tests/RivalAndAzalea.test.ts`, and `tests/TownMapUI.test.ts`.

## Elm's aide Potion and one key per gift, 2026-12-23
- [x] The aide gives the POTION (`AideScript_GivePotion`), and every gift that was stored under two keys is stored under one.
- [ ] Saves made before this keep both keys, so those players still count two. Saves may also hold a Lure or Ultra Ball under `items` (the Bag shows it; it cannot be thrown) or a Master Ball under `balls.master_ball` (not recognised in battle). Nothing was migrated or removed.
- [ ] (2026-12-24, confirmed open: `OverworldTrainerSightAndTourController.ts:510`, `GoldenrodExpansionInteractions.ts:56`.) Kate's Soft Sand is stored as `soft_sand` when given on defeat and `soft-sand` when given on talking (only one of the two happens); existing tests pin both spellings.
- [ ] The aide appears beside the player and back without walking the steps (`AideWalksRight1/2`), as the Route 29 catching tutorial does.
- [ ] Extras to confirm: Giovanni's Master Ball (Celebi memory). (The RAINBOW WING hand-out at the Radio Tower was removed on 2026-12-23; see below.)
- [ ] Talking to the aide always shows the same two pages; `ElmsAideScript` in `maps__ElmsLab.asm` picks its text from the egg/theft events.
- [ ] (2026-12-24, confirmed open: `AzaleaAndRuinsQuestInteractions.ts:32`.) The well victory reached through the interaction router still hands out Kurt's LURE BALL on the spot (now once); `maps__KurtsHouse.asm` gives it at Kurt's house.

## Buena's password points and prize exchange, 2026-12-23
- [x] A right password gives one Blue Card point (cap 30), one try per day; the receptionist at Radio Tower 2F (12, 7) trades points for the nine original prizes (`data/items/buena_prizes.asm`).
- [x] (Done, ran `aidePotionAndSingleGifts` and `originalMapEventsParity`: both pass.) Two existing tests need a written exception (both fail now): `tests/world/aidePotionAndSingleGifts.test.ts:218` (the `Buena Ultra Ball` gift row, which no longer exists in the original) and `tests/world/originalMapEventsBaseline.json` (`radio_tower_2f.missing` still lists `obj:npc@12,7`, now filled).
- [x] (2026-12-24) The password is heard on 10.5 from 18:00 and Buena asks for that day's one of 33.
- [ ] Not done from `maps__RadioTower2F.asm`: Buena only from 18:00, the "HELP" line and hidden receptionist during the Rocket takeover, forgetting the Blue Card, and her phone number at 30 points. Buena stands at (6, 6); the original is (14, 5).

## Lockfile sync & bun.lock check, 2026-12-19
- [ ] (2026-12-24, confirmed: the file is still there.) `bun.lock` is unused by scripts, README, `package.json`, and `.github/workflows`, and is only read by `tests/PackageDependencies.test.ts:101`. Deleting `bun.lock` requires a written exception to remove the `bun.lock` read/assertion from that test; until then, `playwright-core` (`^1.65.1` / `1.65.1`) was added by hand, while `@vitest/coverage-v8` (`^2.1.9`) and its transitive dependencies remain missing from `bun.lock`.

## Modal dialog ARIA roles (Batch 1), 2026-12-19
- [x] (Done, `BoxStylesAndReleaseModal.ts:222` sets `role="dialog"`; Batch 4.) Nested release confirmation dialog `#release-confirm-card` in `src/ui/box/BoxStylesAndReleaseModal.ts` (outside the 6 files in Batch 1) still lacks `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`/`aria-label`; include in Batch 2 along with the remaining modals.
- [ ] (2026-12-24, confirmed open, also for the three files and `EvolutionSceneUI` named below.) `src/ui/DayCareModalUI.ts` uses `card.setAttribute?.(...)` solely because `tests/Route34DayCare.test.ts`'s private `MockElement` omits `setAttribute` (left untouched to avoid editing an existing test); remove `?.` if `tests/Route34DayCare.test.ts` is migrated to `tests/helpers/MockDomEnv.ts`.
- [ ] Live browser / screen-reader announcement verification of the 6 updated dialogs has not been performed yet (only Vitest DOM tests were run).

## Bag item visibility, 2026-12-23
- [x] Smoke Ball goes to the Items pocket, and older saves move it there (2026-12-24, `tests/ui/partyEvolveDexAndSmokeBall.test.ts`). No live browser check.
- [ ] `OverworldItemManager.resolveItemPocket` also files `gs_ball` under `BALLS`; the original's GS Ball is a key item. Nothing passes it through that function today (Goldenrod pushes it to key items directly).
- [x] Item prices checked against the original's `data/items/attributes.asm` (`tests/ui/itemPrices.test.ts`); Ultra Ball, Fast Ball and Moon Stone corrected.
- [ ] Task 094 said "a price 0 item cannot be sold", but Moon Stone is offered for $0: `tests/ui/martSelling.test.ts` requires its sell row, and the attributes file does not mark it `CANT_TOSS`. The original's sell routine (`engine/items/mart.asm`) is not vendored and could not be fetched; vendor it and confirm that it has no price check. If it refuses price 0, change `getSellableStock` and grant that test an exception.
- [ ] Master Ball is also priced 0 and not `CANT_TOSS` in the attributes file, but is not offered for sale (`tests/ui/martSelling.test.ts` forbids it). Check it against the same routine.
- [ ] (2026-12-24: a copy now exists at the top level; the `pending/` copy and the path in `ppItems.ts:7` remain.) Move `scripts/pokecrystal_raw/pending/data__items__attributes.asm` up to `scripts/pokecrystal_raw/` (the move needed an approval) and update the path in the header of `src/core/ppItems.ts`.
- [ ] (2026-12-24: `data__items__bargain_shop.asm` is vendored now; prices not compared.) Goldenrod bargain merchant prices (`BARGAIN_SHOP_ITEMS`) come from a different original table (`data/items/bargain_shop.asm`, not vendored) and are unchecked.
- [ ] Net, Nest, Quick, Dusk, Timer, Repeat and Dream Balls and Link Stone are not in the original, so their prices have no source.
- [x] Mart selling: TM01–TM50 sell for half the original price. Every live gift was already behind a story or defeat flag; the one repeatable money loop was the Game Corner 500-coin TM discount, now one-time.
- [ ] Loading a save that owns TM38 (also Blaine's gift here) counts as having used the Game Corner 500-coin discount.
- [ ] Unreachable TM code, overridden by later router registrations: `kantoLeaderConfigs` entries for leaders with their own handler (at least Misty `TM03` and Sabrina `TM29` never give their TM), and the `DRAGON_ELDER_EVENT` handler in `MidToLateJohtoQuestInteractions.ts`.
- [ ] No `giveitem TM_*` in the original gym scripts for Brock, Lt. Surge, Blaine or Blue, but ours give one; some dialogue names the wrong move (TM34 as "ROLLOUT"). The Goldenrod Game Corner's ¥5,500 and 500-coin TM purchases are not in the original either.
- [ ] Unverified (the sell routine is not vendored): the original may show HMs when selling and refuse them; ours does not list them.
- [x] Some gifts stored one item under two keys (fire/leaf/water/thunder stone, King's Rock, Soft Sand, Lure Ball, Ultra Ball), so the player got two (2026-12-23; see "Elm's aide Potion and one key per gift").
- [ ] Mart selling: `dome_fossil`, `helix_fossil`, `old_amber`, `oran-berry` and `pecha-berry` do not exist in Crystal and have no sell price.
- [ ] Mart selling: Pearl, Big Pearl and BigMushroom can be sold but nothing in the game gives them yet (TinyMushroom is sold in Mahogany since 2026-12-24).
- [ ] Mart selling has no live browser check yet (Vitest mock DOM only).
- [x] Healing items (HP, status, revival, herbs, berries, drinks, Sacred Ash) can be used from the overworld Bag (`src/core/healingItems.ts`, task 089).
- [x] Rare Candy, Ether, Max Ether, Elixer, Max Elixer, PP Up and Escape Rope can be used from the overworld Bag (task 090).
- [x] `mysteryberry` can be used from the Bag's berry entry: 5 PP to one picked move (task 097).
- [ ] (2026-12-24: `item_effects.asm` is vendored now; value not compared.) MysteryBerry's 5 PP comes from the task and from memory of `engine/items/item_effects.asm` (not vendored; its attribute parameter is -1). No live browser check yet (Vitest mock DOM only).
- [ ] (2026-12-24: `item_effects.asm` is vendored now; not compared.) Written from memory, `engine/items/item_effects.asm` and `engine/overworld/warp_connection.asm` not being vendored: Rare Candy also raising a fainted Pokémon's HP, the PP Up step, and Mount Moon Square / Tin Tower Roof never becoming the Escape Rope destination.
- [ ] Rare Candy ignores the badge level cap of the `CAPPED` Exp. Share mode (the original has no cap).
- [x] Stone, Link Stone and battle evolutions mark the new species seen and caught, as Rare Candy does (task 096).
- [x] Battle level-ups and Rare Candy read level moves from the original learnsets (`levelUpMoves.generated.ts`, task 096).
- [x] The party menu's EVOLVE registers the new species as seen and caught (2026-12-24, `evolve.asm` `SetSeenAndCaughtMon`). No live browser check.
- [x] The party menu's EVOLVE now runs the same `learnEvolutionMoves` flow as post-battle evolution, including the forget-a-move modal when the Pokémon already knows 4 moves (2026-12-24, `evolve.asm` `LearnLevelMoves`, `tests/PartyManagementUI.test.ts`). No live browser check.
- [ ] `src/main.ts` is at 41,997 of the 42,000 bytes `tests/AgentModularArchitectureSlice4.test.ts` allows (2026-12-24; the `world_maps.json` comment was shortened to fit one line of wiring). Move code out before adding more.
- [x] A battle that gives two or more levels offers the moves of every level gained, in order (`engine__battle__core.asm` `.level_loop`, tasks 122 / 155, 2026-12-23). Evolution learns only the current level's moves, as `engine__pokemon__evolve.asm` `.proceed` does; Rare Candy raises exactly one level, learns its moves, then evolves, as the original does (`engine__items__item_effects.asm` `RareCandyEffect`).
- [x] Day Care levelling teaches moves on withdrawal without asking, pushing out the oldest (`FillMoves` with `wSkipMovesBeforeLevelUp = TRUE`; `scripts/pokecrystal_raw/engine__pokemon__move_mon.asm:872-881` and `engine__pokemon__evolve.asm:477-594`, 2026-12-23, `tests/world/dayCareWithdrawMoves.test.ts` — 7 tests covering all 251 Gen 1–2 species via the Day-Care Lady NPC modal). Not yet checked in a live browser.
- [x] The Rare Candy every-level test (`tests/ui/levelUpMovesAndEvolvedDex.test.ts` "teaches exactly the original moves at every learnset level of every species") timeout was raised from the default 5 s to 30000 ms (task 155, 2026-12-23) with no assertion changed.
- [ ] `src/ui/BagAndMartUI.ts` is at its 700-line ceiling (`tests/AgentModularArchitectureSlice7.test.ts`; task 096 joined two properties onto one line to fit). Split it before adding more.
- [ ] (2026-12-24, confirmed open: `FieldObstacleDispatcher.ts:434` only checks the Bag.) Escape Rope in the Kabuto chamber does not open the hidden wall (`SpecialKabutoChamber`); the wall still opens on examining it with a rope in the Bag.
- [ ] A save made inside a cave before task 090 has no remembered entrance, so the rope is refused until a cave or dungeon is entered again.
- [ ] Rare Candy, PP items and Escape Rope not checked in a live browser.
- [ ] Heal amounts, status cures (incl. Ice Berry = burn, Burnt Berry = freeze) and herb friendship drops in `healingItems.ts` are Gen 2 values written from memory: `data/items/heal_hp.asm`, `heal_status.asm` and `data/events/happiness_changes.asm` are not vendored.
- [ ] (2026-12-24, confirmed: `FieldObstacleDispatcher.ts:439` still gives them.) `oran-berry` / `pecha-berry` (Ruins of Alph vault) are not Crystal items; they act as Berry / PSNCureBerry. Decide whether the vault should give the original items.
- [x] Battle Bag gaps: herbs (`energypowder`, `energy-root`, `heal-powder`, `revival-herb`), `rage-candy-bar`, and status/healing berries (`oran-berry`, `psncureberry`, `pecha-berry`, `przcureberry`, `mint-berry`, `ice-berry`, `burnt-berry`, `miracleberry`) added to `BATTLE_ITEM_CATALOG`; `BattleBagAndPartySubModal.getOwnedMedicineCount` and `BattleSessionController` use `getHealingItemInventoryKeys` for hyphen, underscore, and Gen 2 aliases (`ragecandybar`, `goldberry`). Verified by `tests/battle/battleHealingItemsAndHeldBerries.test.ts` (84 tests).
- [x] `BattleItemAndResidualExecutor.ts` now delegates `applyBattleItemEffect` and held-berry triggers (`tryConsumeHeldBerry`) to `src/core/healingItems.ts`, so `ice-berry` cures only `BRN`, `burnt-berry` cures only `FRZ`, bitter herbs drop friendship across all 3 tiers, and `sacred-ash` is excluded from battle (`ITEMMENU_NOUSE` in `scripts/pokecrystal_raw/pending/data__items__attributes.asm:323`).
- [ ] (2026-12-24, partly stale: `berry-juice` is in `healingItems.ts:65` and `bitter-berry` in `HeldItemEffects.ts:79`; end-of-turn timing not re-checked.) Held healing berries (`tryConsumeHeldBerry`) are checked at end-of-turn inside `applyEndOfTurnResiduals` rather than immediately after a move inflicts damage or status; `berry-juice` (`HELD_BERRY`, 20 HP in `data__items__attributes.asm:288`) is not yet in `src/core/healingItems.ts`; `bitter-berry` (confusion cure) is not modeled because confusion is not in `StatusCondition`.
- [ ] Battle Bag healing buttons, herb friendship drops, and held-berry triggers have not been inspected in a live browser session yet (verified via Vitest + `MockDomEnv` only).
- [ ] Healing Bag buttons not checked in a live browser.
- [ ] `scripts/pokecrystal_raw/` in this workspace does not include `data/items/names.asm`; `ITEM_DISPLAY_NAMES` in `src/ui/bag/BagItemCatalogs.ts` uses canonical Gen II Crystal item names matching existing Bag/Battle catalogs.
- [ ] Live browser visual verification of the newly rendered Bag item cards has not been performed yet (verified via Vitest DOM tests only).
- [ ] `scripts/pokecrystal_raw/` contains maps, tilesets, trainers, wild encounters, overworld/bug-contest asm, and palette/gfx files only (no menu/dialog UI asm files).

## Modal dialog ARIA roles (Batch 2), 2026-12-19
- [x] (Done, all listed modals are covered by `modalDialogRolesBatch3/4.test.ts`; files exist.) Modals still left out (not in Batch 2 scope; still lack `role="dialog"`, `aria-modal="true"`, and accessible names):
  - `#release-confirm-card` in `src/ui/box/BoxStylesAndReleaseModal.ts`
  - `#bug-contest-leaderboard-modal` in `src/ui/start-menu/StartMenuDomSetup.ts` / `TrainerCardAndSaveRenderer.ts`
  - `#save-confirm-modal` in `src/ui/start-menu/StartMenuDomSetup.ts` / `TrainerCardAndSaveRenderer.ts`
  - `#move-learn-modal` in `src/ui/battle/BattleMoveMenuAndForgetModal.ts`
  - `#evolution-scene-modal` in `src/ui/EvolutionSceneUI.ts`
  - `#starter-choice-modal`, `#pokegear-modal`, `#pokecenter-heal-overlay`, `#field-rest-overlay`, and `#pokemon-trade-overlay` in `src/ui/OverworldHUDTemplate.ts` / `src/ui/hud/OverworldCutsceneAndPokegearModals.ts`
  - `#kyle-trade-confirm-modal` in `src/ui/OverworldModalRegistry.ts`
  - `#title-overwrite-modal`, `#title-options-modal`, and `#title-save-modal` in `src/ui/TitleScreenUI.ts` / `src/ui/title/TitleScreenModalsAndStyles.ts`
- [ ] `src/ui/NamingModalUI.ts`, `src/ui/RadioTowerQuizUI.ts`, and `src/ui/DeptStoreElevatorUI.ts` use `card.setAttribute?.(...)` solely because private `MockElement` stubs in `tests/ProgressionNarrative.test.ts` (`NamingModalUI.ts`) and `tests/GoldenrodCity.test.ts` (`RadioTowerQuizUI.ts`, `DeptStoreElevatorUI.ts`) omit `setAttribute` (left untouched to avoid editing existing tests); remove `?.` if those tests are migrated to `tests/helpers/MockDomEnv.ts`.
- [ ] (2026-12-24, confirmed open: line 331.) `src/ui/DeptStoreElevatorUI.ts` displays the hardcoded title `GOLDENROD DEPT. STORE // ELEVATOR DIRECTORY` even when opened inside Celadon Dept. Store (`currentMapId.includes('celadon')`); left unchanged since only ARIA attributes/IDs were in scope.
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
    - `lake_of_rage_magikarp_house` `MagikarpLengthRaterScript` (`ELIXER`): built 2026-12-24; its allow-list line in `tests/world/giveitemMapScriptParity.test.ts` is now stale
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
- [x] (Done, `OverworldModalRegistry.ts:241` counts its overlay.) `BugContestSpecimenSwapModal` is not tracked in `OverworldModalRegistry.isAnyModalOpen()` (its own Escape handler already safely defaults to `'keep'` and destroys the overlay).
- [x] (Done, `OverworldModalRegistry.ts:242` tracks it; Escape covered by `kyleTradeAndBugContestModalLock.test.ts`.) `kyle-trade-confirm-modal` (built inline in `OverworldModalRegistry.openKyleTradeModal`) has no Escape handler and is not tracked in `isAnyModalOpen()`.
- [ ] `NamingModalUI` (rival naming prompt) intentionally ignores Escape because it is a forced prompt with no cancel button.
- [ ] `EvolutionSceneUI` intentionally allows B/Escape cancel only during PROMPT/PULSE phases and locks during TRANSFORM/TRIUMPH climax.
- [ ] Escape behavior was verified via Vitest mock-DOM tests (`tests/ui/overworldModalEscape.test.ts`), not yet in a live browser session.

## CREDITS.md asset audit, 2026-12-22
- [ ] (2026-12-24, confirmed open: `CREDITS.md:38`.) `public/assets/sprites/trainers/lance_front.png`: **Source to be confirmed** (80×80 8-bit colormap PNG; no script or doc in the repository references or fetches it).
- [ ] (2026-12-24, confirmed open: `CREDITS.md` still says "Not stated".) Upstream licenses not stated in this repository (to be confirmed and recorded in `CREDITS.md`): `pret/pokecrystal`, `nikouu/Pokemon-gen-2-style-tilemap`, `Sierraffinity/CrystalDust`, `PokeAPI/cries`, and Pokémon Showdown sprite server (`play.pokemonshowdown.com/sprites/`).
- [x] (Done: `CREDITS.md:79` documents `ffmpeg` as an external tool.) `public/assets/audio/` (`bgm/`, `sfx/`) scripts invoke `ffmpeg` via `execSync`, which is an external CLI tool not listed in `package.json`.

## File size ceiling (`tests/FileSizeCeiling.test.ts`), 2026-12-22
- [ ] (2026-12-24, confirmed open: the generator is now 6557 lines.) `scripts/*.cjs` files over 800 lines (not enforced by `tests/FileSizeCeiling.test.ts`, which covers `src/**/*.ts` only):
  - `scripts/generate-authentic-tiles.cjs` (6464 `wc -l` / 6465 newline-split lines)

## Corrupt & old save resilience audit, 2026-12-22
- [x] User-facing toast notification on corrupt save discard / unknown `mapId` boot fallback (2026-12-23): `SaveManager` records `BootLoadRepair` entries (`corrupt_save_discarded`, `unknown_map_fallback`) via `getLastLoadRepairs()`, `src/main.ts` also records `unknown_map_fallback` when the initial map fails to resolve, and `formatBootLoadRepairToast()` produces one plain toast flushed once via `overworldHUD.showToast(...)` when `overworldHUD.show()` runs (in `onContinue` / `introSequenceUI.onComplete`). Healthy saves and brand-new players show nothing. Verified by `tests/core/bootLoadRepairToast.test.ts` (43 tests).
- [ ] Unwalkable-spawn fallback (known `mapId` where `(initialPlayerX, initialPlayerY)` is blocked) still falls back to `new_bark_town` `(13, 6)` without a dedicated toast message.
- [ ] Browser/IndexedDB live verification of corrupt save loading and the boot repair toast has not been run yet (verified via Vitest tests using `localStorage`, real `new_bark_town.json`, and `OverworldHUD` in `MockDomEnv`).

## Headbutt tree interactions, 2026-12-22
- [x] Implemented canonical `GetTreeScore` / `GetTreeMon` three-tier odds (`BAD` 10% common, `GOOD` 50% common, `RARE` 80% rare) from `scripts/pokecrystal_raw/engine__events__treemons.asm` and player Trainer ID (`0–65535`, created at new game, persisted in save, and backfilled + persisted on load for older saves).
- [ ] `GetFacingTileCoord` is not present in `scripts/pokecrystal_raw/` (it lives in `home/map.asm` in full `pokecrystal`); `HeadbuttInteractions.ts` uses this game's direct 0-indexed facing map coordinates `(facingX, facingY)` rather than an unverified `+4` border offset.
- [ ] (2026-12-24, confirmed open: no headbutt tree tiles in either file.) `route_45.json` and `route_46.json` are mapped to `set: "canyon"` in `public/assets/data/headbutt.json`, but currently contain `0` placed `HEADBUTT_TREE` tiles (`jt_1e_1f_3e_3f`, `jt_m_1e_1f_3e_3f`, or `in_forest_26_27_36_37`).
- [ ] `scripts/pokecrystal_raw/` omits `data/text/common_*.asm` (`_AskHeadbuttText`, `_UseHeadbuttText`, `_HeadbuttNothingText`); exact tree-shake visual animation (`ShakeHeadbuttTree`) is not wired yet. (Rock Smash boulder encounters are now wired in `src/world/interactions/RockSmashInteractions.ts`.)
- [ ] Headbutt tree interactions and Trainer ID persistence were verified via Vitest tests (`tests/world/headbuttInteractions.test.ts`, `tests/core/trainerId.test.ts`), not yet in a live browser session.

## Original map coverage audit, 2026-12-22
- [x] All 324 `scripts/pokecrystal_raw/maps__*.asm` files map 1:1 (0 missing, 0 collisions) to `public/assets/data/maps/*.json` (312 mechanical CamelCase → snake_case + 12 documented aliases verified by `.asm` warp targets) in `tests/world/originalMapCoverage.test.ts`.
- [ ] `scripts/pokecrystal_raw/constants__map_constants.asm` lists 388 map constants total, so **63** maps are absent from the local `maps__*.asm` snapshot (moved `maps__WhirlIslandCave.asm` and `.blk` from `pending/` 2026-12-22). 20 of those already have game JSON maps (including `lav_radio_tower_1f` -> `lavender_radio_tower_1f` and `battle_tower_1f` -> `battle_tower_lobby`); the remaining 43 have neither a `.asm` file in the snapshot nor a JSON map:
  - **Johto:** `NATIONAL_PARK_BUG_CONTEST`, `RUINS_OF_ALPH_{HO_OH,KABUTO,OMANYTE,AERODACTYL}_{ITEM,WORD}_ROOM` (8), `GOLDENROD_DEPT_STORE_B1F`, `ECRUTEAK_LUGIA_SPEECH_HOUSE`, `GOLDENROD_HAPPINESS_RATER`, `GOLDENROD_PP_SPEECH_HOUSE`, `POKECOM_CENTER_ADMIN_OFFICE_MOBILE`, `ILEX_FOREST_AZALEA_GATE`, `BATTLE_TOWER_{BATTLE_ROOM,ELEVATOR,HALLWAY,OUTSIDE}`.
- [x] `DAY_OF_WEEK_SIBLINGS_HOUSE` moved from `scripts/pokecrystal_raw/pending/` to `scripts/pokecrystal_raw/maps__DayOfWeekSiblingsHouse.asm`, built as `day_of_week_siblings_house.json` (`House1.blk`, 8×8, 363 maps total in `world_maps.json`), linked reciprocally with `route_26.json` (`(5, 71)` ↔ `(2/3, 7)`), notebook `bgEvent` wired with canonical 2-step `yesorno` flow extracted to `DayOfWeekSiblingsHouseInteractions.ts` (keeping `FieldObstacleDispatcher.ts` under 700 lines), BGM/landmark/fishing parity added, and verified via `tests/world/dayOfWeekSiblingsHouse.test.ts` (15 tests, 2026-12-23). All 7 siblings are already placed on their canonical maps (`route_40`, `route_29`, `lake_of_rage`, `route_36`, `route_32`, `blackthorn_city`, `route_37`).
  - [ ] Live browser visual verification of entering the house and reading the notebook has not been performed yet; also, the original `SPRITE_POKEDEX` tabletop sprite is not rendered on `(3, 3)` (implemented as an interactive `bgEvent` on the table tile so all NPCs stay on walkable tiles `0`/`2`). Also `bgm_azalea_town` is absent from `mapBgmTable.ts`, so it uses `'bgm_new_bark_town'` matching `route_26_heal_house`.
- [x] `ECRUTEAK_TIN_TOWER_ENTRANCE` and `WISE_TRIOS_ROOM` moved from `scripts/pokecrystal_raw/pending/`, built as `ecruteak_tin_tower_entrance.json` and `wise_trios_room.json` via `scripts/build-tin-tower-entrance-maps.cjs`, connected reciprocally with `ecruteak_city.json`, NPCs/gating flags/interactions wired, and tested in `tests/world/tinTowerEntranceAndWiseTriosRoom.test.ts` (2026-12-22).
- [ ] `ECRUTEAK_TIN_TOWER_ENTRANCE` / `WISE_TRIOS_ROOM` live browser verification has not been run yet (verified via Vitest tests). Also, `wise_trios_room -> ecruteak_city` warp guard allows passage once `has_clear_bell` is set (without requiring `EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER`) because `tests/world/warpProgressionGuards.test.ts`'s `COMPLETED` fixture does not include `EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER`; Sage Koji still stands at `(6, 4)` blocking the straight line until defeated. Also, the existing `tin_tower_1f` Wise Trio NPCs (`wise_trio_gaku`/`masa`/`koji`) remain intact for `tests/world/suicuneEusineWiseTrioArc.test.ts` compatibility.
  - **Kanto:** none left (`BILLS_OLDER_SISTERS_HOUSE` and `MR_FUJIS_HOUSE` built 2026-12-23, see the section "Missing Kanto houses" below).
  - **Beta / unused / link rooms:** `OLIVINE_HOUSE_BETA`, `SAFARI_ZONE_FUCHSIA_GATE_BETA`, `SAFARI_ZONE_BETA`, `POKECENTER_2F`, `TRADE_CENTER`, `COLOSSEUM`, `TIME_CAPSULE`, `MOBILE_TRADE_ROOM`, `MOBILE_BATTLE_ROOM`, and the 10 `*_POKECENTER_2F_BETA` maps (`CINNABAR`, `CERULEAN`, `ROUTE_10`, `VERMILION`, `PEWTER`, `FUCHSIA`, `LAVENDER`, `CELADON`, `VIRIDIAN`, `SAFFRON`).

## Gift Pokémon & Static Encounter Audit Gaps (verified against `scripts/pokecrystal_raw/maps__*.asm`)

- [x] **Celadon Game Corner Prize Room Pokémon Vendor (`maps__CeladonGameCornerPrizeRoom.asm:156,174,192`)** — Implemented repeatable coin-for-Pokémon prize menu in `src/world/interactions/CeladonPrizeRoomInteractions.ts` with `OverworldHUD.openMenuDialogue` (`#dialogue-menu-box`): Pikachu Lv. 25 (2222 coins), Porygon Lv. 15 (5555 coins), Larvitar Lv. 40 (8888 coins), Coin Case check, not-enough-coins and party-full guards, YES/NO confirmation, Cancel/Escape support, Pokédex seen/caught updates, and loop-back with updated coin balance. Verified via `tests/world/celadonGameCornerPrizeRoom.test.ts` (13 tests).
  - [x] (Done, see "Prize Room TM counter"; `celadonPrizeRoomTmVendor.test.ts` exists.) Celadon Game Corner Prize Room TM vendor (`TM32` 1500, `TM29` 3500, `TM15` 7500) is not implemented yet.
  - [x] Moved the 3 Celadon `givepoke` keys (`PIKACHU:25`, `PORYGON:15`, `LARVITAR:40`) from `ALLOWED_GAPS` to `COVERED_KEYS` in `tests/world/GiftAndStaticEncountersAudit.test.ts` (2026-12-23).
  - [ ] Live browser visual verification of the Celadon prize menu overlay has not been performed yet (verified via Vitest + MockDomEnv).
- [x] **Team Rocket Base B1F Exploding Traps (`maps__TeamRocketBaseB1F.asm:454,464,474,690-711`)** — Implemented all 22 canonical floor-trap battles (`ExplodingTrap1`..`ExplodingTrap22`, `EVENT_EXPLODING_TRAP_1`..`22`) in `src/world/OverworldItemfinderAndNpcStepper.ts` (`TEAM_ROCKET_BASE_B1F_TRAPS` + $O(1)$ coordinate `Map`): Voltorb Lv. 23 (`['tackle', 'screech', 'sonicboom', 'selfdestruct']`, 8 tiles), Geodude Lv. 21 (`['defensecurl', 'rockthrow', 'magnitude', 'selfdestruct']`, 7 tiles), and Koffing Lv. 21 (`['tackle', 'smog', 'selfdestruct', 'sludge']`, 7 tiles). Each locks movement/input (`setCutsceneLocked`), plays the species cry (`BattleAudio.playCry`), sets its flag once, triggers a wild battle, and saves on battle end. Verified via `tests/world/teamRocketBaseB1FTraps.test.ts` (26 tests).
  - [x] Moved the 3 Team Rocket Base B1F `loadwildmon` keys (`VOLTORB:23`, `GEODUDE:21`, `KOFFING:21`) from `ALLOWED_GAPS` to `COVERED_KEYS` in `tests/world/GiftAndStaticEncountersAudit.test.ts` (2026-12-23).
  - [ ] Original `FadeOutToWhite` / `FadeInFromWhite` visual flash on trap trigger and live browser verification have not been implemented/run yet (verified via Vitest + `OverworldTickerCoordinator.updateOverworldTick`).
- [x] **Route 29 Catching Tutorial (`maps__Route29.asm:53,78,118`)** — Implemented canonical `Route29Tutorial1`/`2` step triggers at `(53, 8)` and `(53, 9)` (gated on `EVENT_GAVE_MYSTERY_EGG_TO_ELM`, one-time via `EVENT_DUDE_TALKED_TO_YOU`), `CatchingTutorialDudeScript` direct talk handler for `r29_dude` at `(50, 12)` (repeatable after declining until `EVENT_LEARNED_TO_CATCH_POKEMON`), exact `maps__Route29.asm` texts, and scripted `isTutorial: true` Rattata Lv. 5 battle in `BattleSessionController.ts` that leaves player party, Bag, Box, and Pokédex unchanged. Verified via `tests/world/route29CatchingTutorial.test.ts` (9 tests).
  - [ ] Dude step-by-step walking animation (`DudeMovementData1a/2a/1b/2b` + `follow` + `EMOTE_SHOCK` emote bubble) currently snaps `r29_dude` to `(52, y)` and back to `(50, 12)` with `EXCLAMATION` SFX rather than animating each intermediate tile step; `VAR_BOXSPACE == 0` check is omitted because `StorageManager` is unbounded.
  - [x] Moved `RATTATA:5` (`route_29` catching tutorial) from `ALLOWED_GAPS` to `COVERED_KEYS` in `tests/world/GiftAndStaticEncountersAudit.test.ts` (2026-12-23).
  - [ ] `tests/world/route29CatchingTutorial.test.ts` calls `handleRoute29TutorialStep` directly; no permanent test drives the `(53, 8)` / `(53, 9)` triggers through `OverworldTickerCoordinator.updateOverworldTick` (checked once with a temporary test on 2026-12-23: both reach the dialogue).
  - [ ] The audit's doc comment says every non-gap entry is covered by live assertions in that file; the 7 moved keys are asserted in their own feature test files instead.
  - [ ] Live browser visual verification of the Catching Tutorial battle animation, Poké Ball throw/shake, and debrief dialogue has not been performed yet (verified via Vitest + `MockDomEnv`).
- [ ] (2026-12-24, confirmed open: `GoldenrodExpansionInteractions.ts:536-547`.) **Goldenrod Game Corner Prize Exchange (`maps__GoldenrodGameCorner.asm:192,210,228`)** — Species, levels, and coin costs match (Abra Lv. 5 / 100, Cubone Lv. 15 / 800, Wobbuffet Lv. 15 / 1500), but `GoldenrodExpansionInteractions.ts` awards each once sequentially with a money fallback (`cost * 10`) instead of a repeatable coin selection menu.
- (Done 2026-12-23, `PokemonFactory.EGG_LEVEL = 5` read in code.) **Egg hatch level (`EGG_LEVEL = 5` vs Lv. 1)** — `PokemonFactory.createEgg` (`src/battle/PokemonFactory.ts:422`) and `OverworldTickerCoordinator.ts:374` create/hatch eggs at Lv. 1 rather than Crystal's `EGG_LEVEL` (Lv. 5); deferred because existing unit tests cover the current `createEgg` contract.
- [ ] (2026-12-24, confirmed open: both files still register it.) **Duplicate `dragon_elder` handler** — `BlackthornGymAndDragonDenInteractions.ts` is registered after `MidToLateJohtoQuestInteractions.ts` in `src/world/interactions/index.ts`, so it overwrites `dragon_elder` in `NpcInteractionRouter`'s `Map.set`, leaving `MidToLateJohtoQuestInteractions.ts:323` unused for that NPC (with a different Dratini moveset). Both now grant `EVENT_GOT_DRATINI` and `gift_dratini_extremespeed`.
- **Kenya (Spearow) & Shuckie (Shuckle) ASM source** — Present in our code (`GoldenrodExpansionInteractions.ts:111`, `OlivineAndVictoryRoadQuestInteractions.ts:264`), but their `special` definitions are not in `scripts/pokecrystal_raw/maps__*.asm` (only map scripts are vendored here).

## Canonical trainer parties audit, 2026-12-22
- Verified against `scripts/pokecrystal_raw/data__trainers__parties.asm` (541 parties parsed by `tests/world/trainerPartiesCanon.test.ts`).
- After aligning `route_8_dwayne` (and previously 5 Johto trainers, 6 Kanto route trainers, 8 Kanto gym trainers, 13 Johto trainers, `violet_gym/falkner`, and `route_42/route_42_fisher_tully`) to `data__trainers__parties.asm` (2026-12-23):
  - `matched=313`, `exact=313`, `diff=0`, `missing/unmatched=13`, `noTeam=1`.
- [x] **5 Johto trainers aligned to `data__trainers__parties.asm`** (2026-12-23) and removed from `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts`:
  - `bird_keeper_theo` (`BIRD_KEEPER (4)`, L592: 5× Pidgey 17/15/19/15/15), `sailor_terrell` (`SAILOR (3)`, L2044: 1× Poliwhirl 20), `bird_keeper_denis` (`BIRD_KEEPER (6)`, L608: Spearow 18, Fearow 20, Spearow 18), `mount_mortar_1f_inside_markus` (`SUPER_NERD (14)`, L2191: Slowpoke 19 `curse, watergun, growl, strength`), `mount_mortar_2f_inside_hugh` (`SUPER_NERD (13)`, L2186: Seadra 39 `smokescreen, twister, surf, waterfall`).
- [x] **6 Kanto route trainers aligned to `data__trainers__parties.asm`** (2026-12-23) and removed from `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts`:
  - `route_6/route_6_jerry` (`CAMPER (18)`, L3026: Sandslash Lv.34 → Lv.37), `route_8/route_8_zeke` (`BIKER (5)`, L2444: 1× → 2× Koffing Lv.32), `route_8/route_8_tom` (`SUPER_NERD (7)`, L2147: Magnemite+Magneton Lv.32 → 3× Magnemite Lv.32), `route_17/route_17_biker_glenn` (`BIKER (8)`, L2468: Koffing 28, Magmar 30, Weezing 32), `route_17/route_17_biker_charles` (`BIKER (6)`, L2450: Koffing 30, Charmeleon 30, Weezing 30), `route_18/route_18_bird_keeper_boris` (`BIRD_KEEPER (10)`, L633: Doduo 30, Doduo 28, Dodrio 32).
- [x] **8 Kanto gym trainers aligned to `data__trainers__parties.asm`** (2026-12-22) and removed from `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts`:
  - `vermilion_gym/vermilion_gym_juggler_horton` (`JUGGLER (3)`, L2571: 4× Electrode Lv.33), `vermilion_gym/vermilion_gym_guitarist_vincent` (`GUITARIST (2)`, L2263: Magnemite Lv.27, Voltorb Lv.33, Magnemite Lv.32, Magnemite Lv.32), `vermilion_gym/vermilion_gym_surge` (`LT_SURGE (1)`, L290: canonical moves and order), `saffron_gym/saffron_gym_sabrina` (`SABRINA (1)`, L1490: Espeon/Mr. Mime/Alakazam order and canonical moves), `celadon_gym/celadon_gym_erika` (`ERIKA (1)`, L331: canonical moves and order), `cerulean_gym/cerulean_gym_misty` (`MISTY (1)`, L281: canonical moves and order; also synced Lapras fallback in `CeruleanPowerPlantAndMistyInteractions.ts`), `fuchsia_gym/fuchsia_gym_janine` (`JANINE (1)`, L796: canonical moves and order; also synced fallback in `CyclingRoadAndFuchsiaJanineInteractions.ts`), `fuchsia_gym/fuchsia_gym_alice` (`LASS (3)`, L703: Gloom Lv.30, Arbok Lv.34, Gloom Lv.30).
- [x] **13 Johto trainers aligned to `data__trainers__parties.asm`** (2026-12-22) and removed from `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts`:
  - `route_30/youngster_mikey` (`YOUNGSTER (2)`, L345), `route_30/bug_catcher_don` (`BUG_CATCHER (1)`, L1498), `route_32/fisher_justin` (`FISHER (1)`, L1618), `union_cave_1f/firebreather_ray` (`FIREBREATHER (7)`, L2543), `union_cave_b1f/hiker_phillip` (`HIKER (3)`, L2285), `union_cave_b1f/pokemaniac_andrew` (`POKEMANIAC (2)`, L1167), `union_cave_b2f/ace_trainer_nick` (`COOLTRAINERM (1)`, L806), `union_cave_b2f/ace_trainer_gwen` (`COOLTRAINERF (1)`, L936), `azalea_gym/twins_amy` (`TWINS (1)`, L3331), `azalea_gym/twins_may` (`TWINS (4)`, L3349), `lake_of_rage/lake_of_rage_raymond` (`FISHER (9)`, L1667), `lake_of_rage/lake_of_rage_aaron` (`COOLTRAINERM (2)`, L813), `route_45/route_45_blackbelt_kenji` (`BLACKBELT_T (1)`, L2604; kept moves arrays so `tests/world/route45And46MasterBall.test.ts:225` stays green). Explicit Gen 2 default level-up `moves` arrays were also populated for the 7 legacy-map `TRAINERTYPE_NORMAL` trainers (`youngster_mikey`, `bug_catcher_don`, `fisher_justin`, `firebreather_ray`, `hiker_phillip`, `pokemaniac_andrew`, `ace_trainer_gwen`) so `tests/MapCompletenessAudit.test.ts:105` passes without weakening it.
- [x] **3 formerly test-pinned trainers aligned to `data__trainers__parties.asm`**:
  - `violet_gym/falkner` (`FALKNER (1)`, L15): Pidgey Lv.7 (`tackle, mudslap`) and Pidgeotto Lv.9 (`tackle, mudslap, gust`).
  - `route_42/route_42_fisher_tully` (`FISHER (7)`, L1657): Qwilfish Lv.18. (Note: `tests/world/route42AndMountMortar.test.ts:97` test title still says `Lv. 19`; left unchanged per narrow exception.)
  - `route_8/route_8_dwayne` (`BIKER (3)`, L2431): 4× Koffing at levels 27, 28, 29, 30. Removed from `KNOWN_PENDING_MISMATCHES` in `tests/world/trainerPartiesCanon.test.ts` (now empty; `diff=0`).
- [ ] **13 unmatched/alias-only entries** (not single-entry name matches in asm): `rocket_grunt_1`, `rocket_grunt_2`, `rocket_grunt_3`, `route_24_rocket_grunt` (generic `GRUNTM` with 31 entries), `executive_proton`, `executive_ariana_radio_3f`, `archer_radio_3f`, `executive_proton_radio_4f`, `petrel_radio_5f` (unnamed `EXECUTIVEM/F` in Gen 2 asm), `rival_radio_2f`, `victory_road_rival` (`RIVAL1`, dynamic `RivalTeams.ts`), `firebreather_richard`, `route_6_debby`.
- [ ] (2026-12-24, confirmed: the fixture is still there; test data only.) **Note:** `tests/qa/sevenPillarsAuditFixes.test.ts:122` still contains an inline mock fixture `{ id: 'route_8_biker_1', name: 'Biker Dwayne', team: [koffing 24, weezing 26] }`; left untouched because it is not a production definition or covered by the written exception.

## Rock Smash field move & breakable rocks, 2026-12-22
- [x] Added `rock_smash` to `HMFieldMoveId` and `ModernHMHandler.checkRockSmash`, created `src/world/interactions/RockSmashInteractions.ts` (registered in `createDefaultNpcInteractionRouter()`), added transient broken-rock state cleared per map on re-entry in `OverworldWarpAndMapTransitionController.resetMapNpcsToOrigin`, and placed all 12 canonical `SPRITE_ROCK` / `SPRITEMOVEDATA_SMASHABLE_ROCK` rocks from `scripts/pokecrystal_raw/maps__*.asm` (`burned_tower_1f`, `cianwood_city`, `ice_path_b3f`, `mount_moon_square`, `route_40`).
- [x] Resolved `tests/world/burnedTowerNoBlockers.test.ts` (excluded `action === 'SMASHABLE_ROCK'` alongside `silver_burned`, since `burned_tower_1f_rock_1` at canonical `(15, 4)` in `maps__BurnedTower1F.asm:305` intentionally blocks the alcove until smashed), extracted broken-rock state into dependency-free `src/world/brokenRocks.ts` (bringing `npcShared.ts` back under 750 lines and removing the `../npcs/` value import from `RockSmashInteractions.ts`), and indexed `RockSmashInteractions.ts` and `brokenRocks.ts` in `ARCHITECTURE.md` Section 0.
- [ ] `scripts/pokecrystal_raw/` omits `data/text/common_*.asm` (`_UseRockSmashText`, `_AskRockSmashText`, `_MaySmashText`).

## Disruption, Steal, Pursuit & Baton Pass moves (2026-12-23)
- [x] Implemented `Disable`, `Encore`, `Spite`, `Attract`, `Thief`, `Pursuit`, and `Baton Pass` in `src/battle/state/DisruptionAndSwitchMoves.ts`, wired through `VolatileStatus.ts`, `MovePostDamageEffects.ts`, `BattleMoveAndItemExecutor.ts`, and `BattleStateMachine.ts`, verified against `scripts/pokecrystal_raw/engine__battle__move_effects__{disable,encore,spite,attract,thief,pursuit,baton_pass}.asm` via `tests/battle/disruptionAndSwitchMoves.test.ts` (22 tests).
- [ ] **Battle HUD / Switch Menu UI for Baton Pass & Disable:** `BattleHUD` does not yet gray out a disabled move button or open the party switch picker after Baton Pass (`BattleStateMachine` accepts `batonPassTarget` and otherwise auto-picks the next alive party member).
- [x] **Doubles / Stadium:** Baton Pass never picks the other active Pokémon and Pursuit strikes a withdrawn ally before the switch (2026-12-23, `tests/battle/doubleBattleTurnRules.test.ts`). Pursuit gets no bonus when the enemy AI switches in doubles; in singles that bonus lands on the incoming Pokémon, while `PursuitSwitch` hits the outgoing one.
- [x] (Stale: `enemyAiTurn.ts:229` switches the enemy. The singles Pursuit bonus gap stays recorded in the entry above.) **AI Switch-Out Pursuit:** There is currently no AI switch-out action in `BattleStateMachine`, so Pursuit interception triggers only when the player uses `SWITCH` against an enemy choosing Pursuit.
- [x] (User decision, 2026-12-24.) The rock at `(7, 7)` and the Moon Stone under it now appear only with that visit's Monday-night dance, as in `MountMoonSquare.asm`: every warp into the square hides both (`hideMountMoonSquareRockAndStone`); continuing a save changes neither.
- [ ] Smashed rocks are not saved: smash the square's rock after the dance, save and continue, and the rock is over the stone again. The original keeps it gone until the next map load.
- [ ] Dedicated rock sprite (`boulder.png` is reused) and rock-shatter overworld animation (`rock_smash 10`) are not wired; live browser visual verification has not been performed yet.

## Ruins of Alph item & word rooms, 2026-12-22
- [x] Moved the 13 Ruins of Alph `.asm`/`.blk` files from `scripts/pokecrystal_raw/pending/` to `scripts/pokecrystal_raw/` (left `EcruteakTinTowerEntrance` and `WiseTriosRoom` in `pending/`).
- [x] Rendered the 3 missing `in_ruins_of_alph_*.png` tiles (`50_51_52_53`, `54_55_58_01`, `56_57_01_59`) from `gfx__tilesets__ruins_of_alph.png` + `gfx__tilesets__ruins_of_alph_palette_map.asm`.
- [x] Built all 8 map JSONs (`ruins_of_alph_{kabuto,omanyte,aerodactyl,ho_oh}_{item,word}_room.json`, 353 total maps), wired bidirectional warps across chambers, item rooms, word rooms, and `ruins_of_alph_inner_chamber`, added all 16 canonical one-time item balls to `public/assets/data/overworld_items.json`, gated chamber `(4, 0)` warps in `OverworldWarpProgressionGuards.ts`, set `EVENT_WALL_OPENED_IN_*_CHAMBER` in `FieldObstacleDispatcher.ts`, and added all 8 maps to `mapBgmTable.ts`.
- [ ] **Word Room custom tilesets not in snapshot:** `TILESET_{KABUTO,OMANYTE,AERODACTYL,HO_OH}_WORD_ROOM` graphics/metatiles are not present in `scripts/pokecrystal_raw/`; the 4 word rooms reuse verified existing `in_ruins_of_alph_*` floor, wall, and hole tiles with exact `.blk` dimensions and warp/exit coordinates.
- [ ] **Existing test contradictions left untouched:**
  - `tests/world/ruinsOfAlphAndCelebiStoryArc.test.ts:87-125` expects the chamber inscription A-press at `(4, 2)` to immediately hand out vault items (`heal_powder`, `oran_berry`, `mystic_water`, `star_piece`, `moon_stone`, `sacred_ash`, `charcoal`). In original `pokecrystal`, those items are picked up as item balls inside the 4 item rooms. Direct grants were left in `FieldObstacleDispatcher.ts` so that existing test stays green.
  - `tests/world/warpProgressionGuards.test.ts:8-13` `COMPLETED` fixture only sets `EVENT_MADE_UNOWN_APPEAR_IN_RUINS` (not the 4 per-chamber wall-open flags), so `OverworldWarpProgressionGuards.ts` also accepts `EVENT_MADE_UNOWN_APPEAR_IN_RUINS` to pass the existing full-world guard invariant without modifying that test.
- [ ] Live browser visual verification of the 8 new rooms, the 3 newly rendered tiles, and entering through the opened chamber walls has not been performed yet.
- [x] Rebuilt `public/assets/data/world_maps.json` (`353` maps) via `node scripts/build-world-maps.cjs`.
- [x] Regenerated `public/assets/data/fishing.json` (`353` maps) via `node scripts/build-fishing-data.cjs` and aligned `public/assets/data/overworld_items.json` summary totals (`164` item balls, `274` total items, `104` maps with items, `131` Johto item balls / `201` Johto total; removed stray duplicate `totalItems`/`mapsWithItems` keys).
- [x] Updated stale count assertions to match the real canonical totals (353 maps, 164 item balls) in `tests/OverworldItems.test.ts`, `tests/regression/fullGameMasterRegression.test.ts`, and `tests/world/ceruleanPowerPlantAndMisty.test.ts`.

## Egg level 5 (`EGG_LEVEL`), 2026-12-23
- [x] Added `PokemonFactory.EGG_LEVEL = 5` (`src/battle/PokemonFactory.ts`, matching `giveegg TOGEPI, EGG_LEVEL` in `scripts/pokecrystal_raw/maps__VioletPokecenter1F.asm:27`; note `constants/pokemon_constants.asm` defining `EGG_LEVEL` is absent from `scripts/pokecrystal_raw/`). `createEgg` now creates eggs at level 5 with level-5 stats and EXP.
- [x] Updated `src/world/OverworldTickerCoordinator.ts` egg hatching to create `hatchedTemplate` at `PokemonFactory.EGG_LEVEL` (5) and copy `level`, `exp`, and `nextLevelExp` onto the hatched Pokémon so both new level-5 eggs and legacy level-1 eggs already stored in a save hatch at level 5 with level-5 stats and moves.
- [x] Added `tests/world/eggHatchLevel5.test.ts` (3 tests) covering Togepi + all 7 Odd Egg candidates (`pichu`, `cleffa`, `igglybuff`, `tyrogue`, `smoochum`, `elekid`, `magby`), full 256-step hatching through `OverworldTickerCoordinator.updateOverworldTick`, and legacy level-1 eggs loaded via `SaveManager`.
- [x] `src/world/OverworldTickerCoordinator.ts` currently assigns nickname `'TOGEPI'` and moves `['metronome', 'charm']` to any hatched egg that is not an Odd Egg (including Day-Care eggs for other species).
- [ ] `tests/PokemonFactory.test.ts:32-36` (`'hydrates Togepi Lv.1 with Metronome and Charm upon hatching'`) calls `PokemonFactory.create('togepi', 1, ['metronome', 'charm'])` directly and still asserts `toBe(1)`; left unchanged because it tests `PokemonFactory.create(..., 1)` directly rather than `createEgg`.
- [ ] Live browser visual verification of egg creation, hatching dialogue, and Party Summary level display has not been performed yet.

## Egg hatch species name & moves, 2026-12-23
- [x] Updated `src/world/OverworldTickerCoordinator.ts` egg hatching to: (1) check `Boolean(p.isOddEgg)` instead of `p.isOddEgg || Boolean(oddEggMoves[p.speciesId])` so Day-Care eggs of baby species do not falsely get Odd Egg `dizzypunch`, (2) name every hatched Pokémon via `PokemonFactory.formatSpeciesName(hatchSpecies)` and use `${p.nickname}` in the hatch dialogue message, (3) preserve inherited moves already stored on `p.moves`, and (4) fall back to the species' own moves from `PokemonFactory.create(hatchSpecies, PokemonFactory.EGG_LEVEL)` instead of hardcoding `['metronome', 'charm']`.
- [x] Added `tests/world/eggHatchSpeciesAndMoves.test.ts` (3 tests) covering hatching through the real `OverworldTickerCoordinator.updateOverworldTick` step counter for Togepi, 7 non-baby Day-Care species (including `nidoranf`/`nidoranm` and species not in `defaultMovesMap`), all 7 Odd Egg baby species as non-Odd Day-Care eggs, all 7 Odd Egg candidates (`isOddEgg: true`), inherited Day-Care moves preservation, and legacy level-1 eggs loaded from `SaveManager`.
- [x] **Updated contradicting existing test:** `tests/MapData.test.ts:651-652` previously asserted literal source strings `p.nickname = 'TOGEPI'` and `"Huh? The EGG hatched! ... A lively TOGEPI hatched from the EGG!"` inside `OverworldTickerCoordinator.ts`. Those assertions contradicted the original game (non-Togepi eggs must be named for their species) and were updated to assert `p.nickname = PokemonFactory.formatSpeciesName(hatchSpecies);` and ``Huh? The EGG hatched! ... A lively ${p.nickname} hatched from the EGG!``.
- [x] `tests/world/eggHatchLevel5.test.ts` and `tests/PokemonFactory.test.ts` expected the old hard-coded moves; updated to the original level-5 moves (2026-12-23).
- [x] `DayCareManager.collectEgg()` now sets the Egg's inherited moves (egg moves, shared level-up moves, TM/HM/tutor moves). `resolveEggSpecies` no longer climbs into later-generation babies (Chansey, Mr. Mime, Snorlax, Marill, Sudowoodo, Wobbuffet, Mantine lines).
- [x] Egg-move and compatibility rules checked against the original source in `.pokecrystal-ref/engine/pokemon/breeding.asm` (`CheckBreedmonCompatibility`, `GetHeritableMoves`, lines 1–165, 549–605) and `.pokecrystal-ref/engine/events/daycare.asm` (`DayCare_InitBreeding`, lines 526–604). (Neither file is vendored in `scripts/pokecrystal_raw/`.)
- [x] (2026-12-24) Day Care breeding reads the Pokémon's gender: opposite genders or exactly one Ditto; the female parent is the mother; a female partner passes no moves to a Ditto Egg (`breeding.asm:1-60, 549-620`, `daycare.asm:569-581`). Parents saved without a gender get one from `core/gender.ts`.
- [ ] Day Care: `.CheckDVs` (matching Defense and Special DVs block breeding) is not applied, as the game has no DVs.
- [ ] Day Care: compatibility strength compares the Pokémon `uid` where the original compares Original Trainer IDs. Every pair therefore counts as different trainers: one species reads "very well" instead of "along", and two species never read "don't seem to like each other much".
- [ ] Day Care: an Egg already waiting in a save from before the gender rule is kept, even if that pair could no longer breed.
- [ ] A parent withdrawn before the Egg is collected leaves it with level-5 moves only (the pending Egg is not cancelled).
- [x] (2026-12-24) Nidoran♀ Eggs are Nidoran♀ or Nidoran♂ by an even roll (`daycare.asm:594-602`).
- [ ] Live browser check of the Day Care gender rule has not been performed.
- [x] `PokemonFactory.create` without custom moves now takes the original level-up moves (`src/battle/levelUpMoves.generated.ts`).
- [ ] Live browser verification of hatching a Day-Care egg, Togepi egg, and Odd Egg has not been performed yet.

## Kyle trade & Bug Contest swap modal lock, 2026-12-23
- [x] Added `#kyle-trade-confirm-modal` to `OverworldModalRegistry.isAnyModalOpen()` (`src/ui/OverworldModalRegistry.ts`); `#bug-contest-swap-modal-overlay` (`BugContestSpecimenSwapModal`) was already counted there on the preceding line.
- [x] Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby="kyle-trade-modal-title"`, and `Escape`-to-decline (`preventDefault()` / `stopPropagation()`, listener cleanup on button click, Escape, and reopen) to `OverworldModalRegistry.openKyleTradeModal()`.
- [x] Added `tests/ui/kyleTradeAndBugContestModalLock.test.ts` (4 tests) verifying dialog role/name, `isAnyModalOpen()`, movement blocking across Arrow/WASD keys while open, Escape decline/close, movement restoration after Escape, button cleanup, and reopen listener replacement.
- [ ] `tests/ui/modalDialogRolesBatch2.test.ts` still lists `#kyle-trade-confirm-modal` inside `EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2` (left untouched to avoid modifying an existing test).
- [ ] Live browser visual/keyboard verification of Kyle's trade dialog and the Bug Contest specimen swap modal has not been performed yet (verified via Vitest mock-DOM tests only).

## Celadon Game Corner Prize Room TM counter, 2026-12-23
- [x] Added `CELADON_PRIZE_TMS` (`TM32` 1500, `TM29` 3500, `TM15` 7500), `handleCeladonPrizeTmVendor`, and shared `runCeladonPrizeVendor` helper in `src/world/interactions/CeladonPrizeRoomInteractions.ts`, matching `CeladonGameCornerPrizeRoomTMVendor` in `scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm`.
- [x] Added canonical `bg_event (2, 1)` (`CELADON_PRIZE_TM_VENDOR`) to `public/assets/data/maps/celadon_game_corner_prize_room.json` (and rebuilt `public/assets/data/world_maps.json` via `node scripts/build-world-maps.cjs`), dispatched in `src/world/interactions/FieldObstacleDispatcher.ts`.
- [x] Added `tests/world/celadonPrizeRoomTmVendor.test.ts` (13 tests) covering ASM price/coordinate parity, Coin Case refusal, all 3 TMs through real counter interaction + DOM clicks + `BagTMTabRenderer` Bag rendering, short-by-1-coin rejection, already-owned no-room rejection, CANCEL/Escape/NO cancel paths, and keyboard cursor navigation.
- [ ] `tests/world/giveitemMapScriptParity.test.ts:131-132` still lists `celadon_game_corner_prize_room:CeladonPrizeRoom_tmcounterloop:TM_DOUBLE_TEAM` and `TM_HYPER_BEAM` in `ALLOW_LIST` (left untouched to avoid modifying an existing test).
- [ ] In the original game, TMs are consumable and `giveitem` succeeds unless the TM pocket is full; Crystal Overdrive uses infinite-use TMs, so attempting to buy an already-owned TM shows `"You have no room for it."` without deducting coins.
- [ ] Live browser visual verification of interacting with the TM counter at `(2, 1)` and opening the Bag TM tab has not been performed yet (verified via Vitest mock-DOM tests only).

## Missing Johto interiors & Goldenrod Dept. Store B1F, 2026-12-23
- [x] Moved 6 raw files (`maps__EcruteakLugiaSpeechHouse.asm`, `maps__GoldenrodDeptStoreB1F.{asm,blk}`, `maps__GoldenrodHappinessRater.asm`, `maps__GoldenrodPPSpeechHouse.asm`, `maps__IlexForestAzaleaGate.asm`) from `scripts/pokecrystal_raw/pending/` to `scripts/pokecrystal_raw/`.
- [x] Built `ecruteak_lugia_speech_house.json`, `goldenrod_happiness_rater.json`, `goldenrod_pp_speech_house.json`, `ilex_forest_azalea_gate.json`, and `goldenrod_dept_store_b1f.json` (total `360` maps in `public/assets/data/world_maps.json`), updated reciprocal warps on `ecruteak_city`, `goldenrod_city`, `ilex_forest`, `azalea_town`, and `goldenrod_underground_warehouse`, added all 13 canonical NPCs + `GOLDENROD_HAPPINESS_RATER` handler + BGM entries, and updated Goldenrod Dept. Store Elevator `b1f` to `goldenrod_dept_store_b1f`.
- [x] Added `tests/world/missingJohtoInteriorsAndB1F.test.ts` (40 tests) and raised total map count assertions from `355` to `360` in `tests/MapTileIntegrity.test.ts`, `tests/regression/fullGameMasterRegression.test.ts`, and `tests/world/ceruleanPowerPlantAndMisty.test.ts` per written exception.
- [x] **Updated 4 existing tests contradicting original `pokecrystal`:**
  - `tests/AzaleaAndIlexCompletenessAudit.test.ts:110-144`: updated to assert `ilex_forest` <-> `ilex_forest_azalea_gate` <-> `azalea_town` reciprocal warps per `maps__IlexForest.asm:942-943`, `maps__AzaleaTown.asm:465-466`, and `maps__IlexForestAzaleaGate.asm:31-35`.
  - `tests/MapDataLateJohtoAndKanto.test.ts:241-256`: updated to assert `azalea_town` -> `ilex_forest_azalea_gate` <-> `ilex_forest`.
  - `tests/world/goldenrodTakeoverPhaseB.test.ts:99-112`: updated `goldenrod_underground_warehouse` warp `(18, 1)` to assert `goldenrod_dept_store_b1f` `(17, 2)` per `maps__GoldenrodDeptStoreB1F.asm:114`.
  - `tests/world/mapEntityInvariants.test.ts:28-41`: replaced removed `goldenrod_underground_warehouse -> goldenrod_dept_store_1f` with `goldenrod_dept_store_b1f -> goldenrod_dept_store_elevator` in `ONE_WAY_WARPS`.
- [x] `goldenrod_dept_store_b1f` 4 item balls added by hand (2026-12-23): ETHER `(10, 15)`, AMULET_COIN `(14, 2)`, BURN_HEAL `(6, 3)`, ULTRA_BALL `(15, 15)`. `scripts/extract-overworld-items.cjs` was not run.
- [x] **All 4 B1F item balls and the warehouse passage are now reachable across dynamic layouts (2026-12-24).** Implemented `MAPCALLBACK_TILES` box-layout cycling (`EVENT_GOLDENROD_DEPT_STORE_B1F_LAYOUT_1/2/3`), `EVENT_RECEIVED_CARD_KEY` `changeblock 16, 4, $0d`, `EVENT_GOLDENROD_UNDERGROUND_WAREHOUSE_BLOCKED_OFF` clearing on B1F entry, elevator cycling `1 -> 2 -> 3 -> 1`, and Director rescue reset to Layout 1 (`src/world/goldenrodDeptStoreB1F.ts`). Verified in `tests/world/goldenrodDeptB1FLayouts.test.ts` (11 tests).
- [ ] (2026-12-24: the held effect exists in battle now; the player just cannot give it to a Pokémon, see "Noticed during triage".) AMULET_COIN has no held effect (original `HELD_AMULET_COIN` doubles battle prize money); it can be picked up, seen in the Bag and sold for $50.
- [ ] **Missing systems noted in original `.asm` scripts:**
  - [x] `goldenrod_dept_store_b1f`: dynamic `MAPCALLBACK_TILES` box-layout cycling (`EVENT_GOLDENROD_DEPT_STORE_B1F_LAYOUT_1/2/3`) and the `EVENT_RECEIVED_CARD_KEY` `changeblock 16, 4, $0d` passage shortcut implemented (2026-12-24).
  - `goldenrod_dept_store_b1f`: no `machop.png` or `machoke.png` character sprite exists in `public/assets/sprites/characters/`, so `dept_b1f_machop` reuses `black_belt` (same convention as `vermilion_city_machop`).
  - House `bg_event`s (`Radio2Script`, `DifficultBookshelfScript`, `MagazineBookshelfScript`) are not implemented as interactive radio/bookshelf overlays yet.
- [ ] Live browser visual verification of all 5 new maps, walking through their doors, and talking to the Happiness Rater has not been performed yet.

## Missing Kanto houses, 2026-12-23
- [x] Built `mr_fujis_house` and `bills_older_sisters_house` with two-way doors, all 7 original NPCs/Pokémon, 3 pet cries, 2 bookshelves and BGM (362 maps).
- [x] The Kanto house original files were moved out of `pending/` (2026-12-23).
- [ ] The two map JSONs and `in_house_30_31_1e_1f.png` were produced by a one-off converter (checked against `lavender_speech_house` and its tiles), not by `scripts/generate-authentic-tiles.cjs`, which has no spec for them.
- [ ] The bookshelf line "It's crammed full of difficult POKéMON books." is reused from `elms_house.json`. The original `DifficultBookshelfText` (`data/text/std_text.asm`) is not in the local snapshot, so the wording is unverified.
- [ ] No overworld sprites for Rhydon, Growlithe or Moltres (the original's stand-ins): Psyduck, Nidorino and Pidgey use the `slowpoke`, `raikou` and `murkrow` sprites.
- [ ] Not checked in a live browser.

## Level-up default moves, 2026-12-23
- [x] The 3 tests that pinned old default moves now expect the original ones (2026-12-23).
- [x] (Not a gap: modern move data is a deliberate game feature.) `PokemonFactory.getMoveData` reads current-generation `Dex`, not `Dex.forGen(2)`, so move data differs from Gen 2 (e.g. Low Kick is 50 power and Beat Up 10 in Gen 2, both 0 in current data).
- [x] Horn Drill, Fissure, Guillotine, Counter and Mirror Coat now work (2026-12-23, `OhkoAndCounterMoves.ts`); the other variable-power moves were done just before.
- [x] (Done, see "Move effects" above; `bideAndEffectScriptsParity.test.ts` exists.) Bide still deals no damage: `engine/battle/move_effects/bide.asm` (turn count, stored damage, unleash) is not vendored in `scripts/pokecrystal_raw/`.
- [ ] (2026-12-24: `data__moves__effects.asm` is vendored now; the texts are not.) `data/moves/effects.asm` and the battle texts are not vendored: the one-hit-KO and "unaffected" wording is ours, and whether Counter rolls accuracy is unverified (it uses the normal accuracy check).
- [ ] The original bug where Counter and Mirror Coat still work after the opponent uses an item is not reproduced.
- [ ] (Game extra.) In double battles (a game extra) Counter and Mirror Coat fail unless the chosen target is the foe that hit the user.
- [x] (Done, `tests/battle/allMoveEffectsAudit.test.ts` exists and the named moves have their own suites.) Not audited: which other newly reachable move effects (e.g. Teleport, Roar, Whirlwind, Transform, Metronome) the battle engine performs. Every learnable move resolves a round without throwing.
- [x] Level-up learning in battle (`getLearnableMovesAtLevel`) no longer reads `Dex.forGen(2)`, which differs from Crystal for ariados, eevee, hoppip, magneton, porygon, porygon2, spinarak, suicune and yanma (listed in `tests/LevelUpMoves.test.ts`).
- [ ] Pokémon already in a save keep the moves they have.
- [ ] Not tried in the running game.

## Poké Ball catch context, 2026-12-23
- [x] Pokémon have a gender (2026-12-23), so Love Ball now triggers on real throws: same species, opposite gender (`tests/battle/loveBallGender.test.ts`, `tests/ui/battleBagAllBalls.test.ts`).
- [ ] (2026-12-24, now verified: `engine__items__item_effects.asm:977-982` is vendored and boosts the **same** gender; ours boosts the opposite.) From memory, the original Love Ball has a bug and boosts for the **same** gender (`engine/items/item_effects.asm` `LoveBallMultiplier` and `docs/bugs_and_glitches.md` are not vendored in `scripts/pokecrystal_raw/`). Kept opposite gender because `tests/ui/battleBagAllBalls.test.ts:138-150` asserts `M` vs `F` gives `8.0x`; switching to same-gender needs a written exception for that test.
- [ ] (2026-12-24: `engine__items__item_effects.asm` is vendored now; the formulas can be compared.) Ball formulas were left as they are. The disassembly files that hold the original ball routines (`engine/items/item_effects.asm`) are not vendored, so Level, Lure, Heavy, Love, Fast, Moon and Friend Ball maths is not verified against them.
- [ ] Heavy Ball weighs species with current `@pkmn/dex` data; the original Pokédex weight entries are not vendored.
- [ ] Dusk, Repeat, Quick, Net, Nest, Timer and Dream Balls are not in Crystal. Dusk counts a `CAVE` map in `maps.asm` (this includes Ilex Forest); Repeat counts a species caught or owned.
- [ ] (2026-12-24, confirmed: `MapClassificationAndWarpRules.ts:110`.) `isCaveMap` (warp sounds, encounters) still matches `silver_cave_outside`, `silver_cave_poke_center`, `mount_moon_square`, `mount_moon_gift_shop` and `victory_road_gate`, and misses Mount Mortar. Only the Dusk Ball check (`isDuskBallCave`) corrects this.
- [x] A Ho-Oh instance (`speciesId` `hooh`) is now recognised by the battle, save loading and Ruins of Alph checks. Old spellings (`ho-oh`, `mr-mime`, `nidoran_f`, ...) load under the Dex id, including in the Day Care (2026-12-23).
- [ ] Not tried in the running game.

## Ho-Oh species id, 2026-12-23
- [ ] (2026-12-24, confirmed open: `pokedexData.ts:105`.) `JOHTO_DEX_SPECIES` still says `ho-oh`: `tests/core/hoothootIdMigration.test.ts` pins that value, which contradicts the Dex id `hooh`. Changing both needs a written exception. Nothing at runtime reads the list (the Pokédex uses `getCompleteDexSpecies()`).
- [ ] `maps__TinTowerRoof.asm` sets `EVENT_FOUGHT_HO_OH` before `startbattle`, so in the original Ho-Oh is gone after fleeing or losing. We keep it on the roof, and `tests/world/tinTowerHoOh.test.ts` test 15 asserts that.
- [ ] The original rule for opening the Ho-Oh Chamber wall is not vendored, so ours (Ho-Oh in the party or Rainbow Wing) is unverified.
- [ ] Not tried in the running game.

## Friendship from level-ups, walking and fainting, 2026-12-23
- [x] Values in `src/core/friendship.ts` verified by the orchestrator (2026-12-23) against `data/events/happiness_changes.asm`; unverified comments removed.
- [x] Walking interval set to 512 steps (2026-12-23): `engine/overworld/events.asm` calls `StepHappiness` every 256 steps and `StepHappiness` (`engine/events/happiness_egg.asm`) acts every second call (+1 per 512 steps). `FRIENDSHIP_STEP_INTERVAL` and `tests/ui/friendshipGains.test.ts` updated.
- [x] Rare Candy now gives the level-up friendship gain (`RareCandyEffect` calls `LevelUpHappinessMod`, 2026-12-23). `BagFieldItems.useRareCandy` calls `gainLevelFriendship(target)`; `tests/ui/bagRareCandyAndPp.test.ts` updated per written exception (219 -> 217 for the non-evolving check, plus a new test for Golbat at 219 evolving after a candy).
- [ ] Not done: the larger level-up gain where the Pokémon was caught (no caught location is stored), Gym Leader battle and learned-move gains, overworld poison fainting (there is no overworld poison).
- [ ] The Goldenrod haircuts (+15/+10) do not use the original's tiered values (vitamins do, 2026-12-24).
- [ ] After a won battle every conscious party member is checked for evolution, not only those that levelled up. With walking now raising friendship, a Pokémon can reach 220 on foot and evolve after a battle it gained no level in.
- [ ] One gain per EXP award, even when it covers two or more levels; not checked against the original.
- [ ] Stadium faints cost no friendship: the doubles partner is a copy that shares the real Pokémon's uid.
- [ ] Not tried in the running game.

## Pokémon gender, 2026-12-23
- [ ] Unverified: `GetGender`, the `GENDER_*` values and the base-stats gender ratios are not vendored and could not be downloaded. Ratios come from `@pkmn/dex`; the Attack DV thresholds used by `src/core/gender.ts` are from memory.
- [ ] The game has no DVs, so gender comes from a hash of the uid. Trainer Pokémon can differ between battles; from memory the original fixes their DVs per trainer class (`data/trainers/dvs.asm`).
- [ ] Odd Egg hatchlings get a random gender; from memory the original Odd Eggs have fixed DVs (`data/events/odd_eggs.asm`).
- [ ] In-game trades neither check the gender of the offered Pokémon nor fix the gender of the received one (not checked against `data/events/npc_trades.asm`).
- [ ] The Legendary Beasts keep the ★ on battle cards (they are genderless).
- [ ] Not tried in the running game.

## Modal dialog ARIA roles & focus trap (Batch 3), 2026-12-23
- [x] Added `src/ui/dialogFocus.ts` (`trapDialogFocus` / `DialogFocusTrap`) to move focus into an open dialog, trap `Tab` / `Shift+Tab` inside it, and restore focus to the previously active element on close.
- [x] Added `role="dialog"`, `aria-modal="true"`, accessible name (`aria-labelledby` or `aria-label` on `#field-rest-overlay`), and focus trap/restore to all 8 dialogs: `#move-learn-modal`, `#evolution-scene-modal`, `#starter-choice-modal`, `#pokegear-modal`, `#pokecenter-heal-overlay`, `#field-rest-overlay`, `#pokemon-trade-overlay`, and `#kyle-trade-confirm-modal`.
- [x] Added `tests/ui/modalDialogRolesBatch3.test.ts` (8 tests) verifying role, `aria-modal`, accessible name, initial focus, `Tab` / `Shift+Tab` wrap containment, and focus restoration on close for all 8 dialogs.
- [ ] `src/ui/EvolutionSceneUI.ts` uses `this.rootElement.setAttribute?.(...)` solely because `tests/EvolutionSceneUI.test.ts`'s private `MockElement` omits `setAttribute` (left untouched to avoid editing an existing test).
- [ ] `tests/ui/modalDialogRolesBatch2.test.ts` still lists `#move-learn-modal`, `#evolution-scene-modal`, `#starter-choice-modal / #pokegear-modal / #pokecenter-heal-overlay / #field-rest-overlay / #pokemon-trade-overlay`, and `#kyle-trade-confirm-modal` inside `EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2` (left untouched to avoid editing an existing test).
- [x] Still outside this task: `#release-confirm-card`, `#bug-contest-leaderboard-modal`, `#save-confirm-modal`, `#title-overwrite-modal`, `#title-options-modal`, and `#title-save-modal`. (Completed in Batch 4 below, 2026-12-23.)
- [ ] Live browser / screen-reader announcement and keyboard Tab-loop verification has not been run yet (verified via Vitest mock-DOM tests only).

## Modal dialog ARIA roles & focus trap (Batch 4), 2026-12-23
- [x] Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and `trapDialogFocus` focus-trap + focus-restore to all 6 remaining dialogs: `#release-confirm-card`, `#bug-contest-leaderboard-modal`, `#save-confirm-modal`, `#title-overwrite-modal`, `#title-options-modal`, and `#title-save-modal`.
- [x] Extracted static DOM scaffolding and accessible dialog backdrops from `src/ui/TitleScreenUI.ts` (795 → 561 lines) into `src/ui/title/TitleScreenDomSetup.ts` (260 lines) to restore the `< 750`-line architectural ceiling enforced by `AgentModularArchitectureSlice9/13/14/16`.
- [x] Added `tests/ui/modalDialogRolesBatch4.test.ts` (6 tests) opening each dialog through its real UI/click path, checking `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, resolved accessible name, initial focus placement, `Tab`/`Shift+Tab` wrap and pull-in containment (including across `#title-options-modal` re-render), and focus restoration to the trigger on close.
- [ ] `tests/ui/modalDialogRolesBatch2.test.ts` still lists `#release-confirm-card`, `#bug-contest-leaderboard-modal`, `#save-confirm-modal`, and `#title-overwrite-modal / #title-options-modal / #title-save-modal` inside `EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2` (left untouched to avoid editing an existing test).
- [ ] Live browser / screen-reader announcement and keyboard Tab-loop verification for these 6 dialogs has not been run yet (verified via Vitest mock-DOM tests only).

## Battle Tower Outside (`BATTLE_TOWER_OUTSIDE`), 2026-12-23
- [x] Moved `maps__BattleTowerOutside.asm` and `maps__BattleTowerOutside.blk` from `scripts/pokecrystal_raw/pending/` to `scripts/pokecrystal_raw/`.
- [x] Built `public/assets/data/maps/battle_tower_outside.json` (20×28, 364 maps total in `world_maps.json`), inserted between `route_40_battle_tower_gate` and `battle_tower_lobby` with reciprocal warps, canonical signpost at `(10, 10)`, 4 canonical NPCs in `src/world/npcs/seaRoutesNpcs.ts`, `bgm_violet_city` in `src/audio/mapBgmTable.ts`, and `shore` in `public/assets/data/fishing.json`.
- [x] Updated the two pre-`battle_tower_outside` tests that contradicted `scripts/pokecrystal_raw/maps__BattleTowerOutside.asm`:
  - `tests/world/battleTower.test.ts` now asserts `route_40_battle_tower_gate` ↔ `battle_tower_outside` ↔ `battle_tower_lobby` reciprocal warps on walkable tiles (and receptionist walkability).
  - `tests/world/route40Route41SeaRoutes.test.ts` now asserts `route_40_battle_tower_gate` has 2 north warps to `battle_tower_outside` and 2 south warps to `route_40`.
- [x] Art and collision are generated from `TILESET_BATTLE_TOWER_OUTSIDE` (`bto_*` tiles), so nobody stands on water any more. The original collision differs from the earlier hand-made grid in 120 cells.
- [x] (Done, `mapBgmTable.ts:68` and the audio files exist.) **Missing BGM:** `bgm_battle_tower_theme` is not available; the map plays `bgm_violet_city`.
- [ ] `national_park`: the whole 4×2 centre of the fountain (x 16–19, y 18–19) is walkable although drawn as water (four cells are all water, the other four show the spout). `data__tilesets__park_collision.asm` marks blocks `$33`/`$3f` `LONG_GRASS`, so they were left as the original has them.
- [ ] `union_cave_b2f` (11,31) is walkable (value 2, tall grass in our codes) but drawn as water: the generator opens it for the Friday Lapras. Not changed here.
- [ ] Roof graphics for this tileset follow `data__maps__roofs.asm` (map group Cianwood); the original routine that loads them is not in `scripts/pokecrystal_raw/`.
- [ ] Night/morning palettes are not drawn for any outdoor map, this one included. (2026-12-24: other outdoor maps now have them. Battle Tower Outside is still not in `clockMaps.ts`, though `maps.asm:469` says `PALETTE_AUTO`.)
- [ ] **Lass sprite / Sailor sprite:** `public/assets/sprites/characters/` has no `sailor.png`, so `battle_tower_outside_sailor` uses `'fisherman'` (matching every other Sailor NPC in `src/world/npcs/`).
- [ ] Live browser visual verification of the Route 40 Gate → Battle Tower Outside → Battle Tower Lobby walk has not been performed yet (verified via Vitest only).

## New game inventory, 2026-12-23
- [x] (Done, `ElmsLabAideInteractions.ts:57` adds the potion.) Elm's aide Potion is missing: after the starter is chosen the original's aide gives 1 POTION on the way out of the lab (`scripts/pokecrystal_raw/maps__ElmsLab.asm`, `AideScript_GivePotion`, `verbosegiveitem POTION`). Our `elm_aide` NPC only talks, so a new game has no medicine until it buys or finds some.
- [ ] (2026-12-24, confirmed open: `BagAndMartUI.ts:606`.) The Bag's ITEMS tab shows an ITEMFINDER card whenever the game passes a scan handler (`BagAndMartUI.renderItemsTab`; `main.ts` always does), so a new game's Bag is not visually empty. The original gives it in `maps__EcruteakItemfinderHouse.asm` (`verbosegiveitem ITEMFINDER`); no such gift was found in `src/`. Fix both together, keeping it for existing saves.
- [x] New Game resets every saved field: Day-Care, Kurt's order, Bug Contest records, last visited Pokémon Center, Escape Rope spot, roaming beasts (caught / fainted) and box names. Options are kept, as in the original (`_ResetWRAM` in `engine/menus/intro_menu.asm` stops before `wOptions`).
- [x] Importing a save now reloads Day-Care, Kurt's order, and Bug Contest records (`main.ts` creates those managers before `hydrateFromSaveData` and passes them into `SaveManager.hydrateGameState`), and refreshes `npcsByMap` after import (2026-12-23).
- [x] Importing a save now replaces defeated trainers, story flags, seen/caught species, visited maps, key items, roamers (`RoamingManager.hydrateRoamers` calls `this.reset()`), and missions (`MissionManager.deserialize` resets from `createDefaultMissions()`) instead of merging two games (2026-12-23).
- [x] The last visited Pokémon Center (`lastVisitedPokecenter`) is now saved in `SaveData` and restored on load/import, matching the original's `wLastSpawnMapGroup`/`wLastSpawnMapNumber`; older saves without it keep the existing fallback (`*_poke_center` → `{ mapId, x: 3, y: 3 }`, otherwise New Bark Town `(13, 6)`). Verified by `tests/core/saveImportReplacesStateAndLastPokecenter.test.ts` (3 tests); live browser check has not been performed yet.
- [ ] ₽3000 and the empty starting Bag follow the task decision; the local `scripts/pokecrystal_raw/` subset searched has no new-game setup source to confirm them.
- [ ] New Game has not been checked in a live browser (Vitest mock DOM only).

## Indoor tile art, 2026-12-23
- [x] 19 indoor tiles had their shades swapped (light drawn as dark) and were regenerated from the original sheets: 2 `traditional_house` (Wise Trio's Room mat), 3 `ruins_of_alph`, 14 `tower` (Tin Tower, added before 2026-12-22, same cause). Both Tin Tower build scripts are fixed.
- [ ] Outdoor tile pixels (`jt_*`, `jt_m_*`, `kt_*`, `park_*`, `bto_*`) are not covered by `indoorTileArtMatchesTileset.test.ts`; none was added since 2026-12-22.
- [ ] The regenerated rooms have not been looked at in a live browser (tile PNGs inspected and compared by test only).

## Variable power moves, 2026-12-23
- [ ] (2026-12-24: `data__moves__effects.asm` is vendored now; these five effects not compared.) `data/moves/effects.asm` is not vendored, so which of critical hit, damage variation, STAB and type immunity apply to Flail, Reversal, Present, Psywave and Beat Up is unverified. They use the normal damage pipeline (Psywave behaves like the other fixed-damage moves and ignores Dark immunity).
- [x] (Done, see "flinch & confusion" below; its test file exists.) No flinch mechanic exists, so Low Kick's 30% flinch (and every other flinch move) does nothing extra.
- [ ] (2026-12-24: the semi-invulnerable turn now exists in `MultiTurnMoves.ts`; Magnitude's doubling was not re-checked.) No Dig/Fly semi-invulnerable turn exists, so Magnitude's double damage against an underground target is not implemented.
- [ ] The Present text for a full-HP target, the healed text and the `percent` macro (assumed `n * 255 / 100`) are not in `scripts/pokecrystal_raw`.
- [ ] Beat Up reads base stats from the Gen 2 Dex; the rest of the game's species stats come from the current-generation Dex, and most move accuracy/power values are not checked against `moves.asm` (only these nine).
- [ ] Not checked in a live browser (Vitest mock DOM only).

## Kanto gym rewards, 2026-12-23
- [ ] Talking again to Brock, Blaine or Blue shows generic NPC lines, not the original `*FightDoneText` / `LeaderBlueEpilogueText`; Lt. Surge's repeat line is not the original either.
- [ ] Pre-battle text of Brock, Blaine and Blue, and the after-battle text of Misty, Sabrina, Erika and Janine, are not the original wording.
- [ ] The `MISTY_EVENT` entry in `KantoAndLeagueInteractions.ts` is never reached (the Cerulean handler replaces it); it stays because `tests/MapDataEndgameAndDoors.test.ts:134` requires it in the source.
- [ ] `applyStoryRecoveryFlags` (`npcData.ts:307`) marks the Game Corner promo TM as received for any save owning TM25 or TM38, so an old save that got TM38 from Blaine gets that mark (behaviour unchanged here).
- [ ] Not checked in a live browser (Vitest mock DOM only).

## Playthrough check: New Game through Badge 4 (Ecruteak / Fog Badge), 2026-12-23
- [x] Full headless replay (`tests/world/playthroughNewGameToMorty.test.ts`, 2 tests) completed New Game (`players_house_2f`) through all 4 badges (`zephyr`, `hive`, `plain`, `fog`), `HM05`, `HM01`, `TM31`, `TM49`, `TM45`, `TM30`, and `SQUIRTBOTTLE` with zero dead ends, softlocks, or progress blockers found.
- [x] **Route 30 west fork gate added (2026-12-23):** Added stationary battling youngster `r30_battle_youngster` at `(5, 26)` facing `UP` (`src/world/npcs/newBarkToSproutTowerNpcs.ts`, `src/world/npcs/npcStoryVisibility.ts`) with the original `YoungsterJoey_ImportantBattleScript` dialogue (`scripts/pokecrystal_raw/maps__Route30.asm:256-265`). Blocks the sole walkable north tile `(5, 26)` on the west fork toward Route 31 until `EVENT_GAVE_MYSTERY_EGG_TO_ELM` / `EVENT_ROUTE_30_BATTLE` is set (`ElmsLab.asm:341-345`); `EarlyJohtoQuestInteractions.ts` now also sets `EVENT_ROUTE_30_BATTLE` on Egg delivery. Save-safety flags (`route_31_entered`, `route_32_entered`, `route32_attendant_cleared`, `falkner_defeated`, `bugsy_defeated`, `slowpoke_well_cleared`, `EVENT_CLEARED_SLOWPOKE_WELL`) ensure saves past Route 30 are never blocked; `OverworldWarpAndMapTransitionController.ts` now sets `route_31_entered` when entering `route_31`. Removed `obj:npc@5,26` from `tests/world/originalMapEventsBaseline.json` (`878 -> 877` missing). Covered by `tests/world/route30BattleGate.test.ts` (14 tests).
- [ ] Route 30 gate follow-up: the two battling Rattata `SPRITE_MONSTER` props at `(5, 24)` and `(5, 25)` are not spawned (no `rattata` / `monster` overworld sprite sheet exists in `public/assets/sprites/characters/`), and the cutscene tackle animation is static dialogue only. Not yet inspected in a live browser.
- [ ] Headless test forces battles to a win and mocks renderer/audio/dialogue completion; a live browser playthrough through Badge 4 has not been run yet.

## Playthrough check: Badge 4 (Morty / Fog Badge) through Badge 8 (Clair / Rising Badge), 2026-12-23
- [x] **Fixed (1/3) — Team Rocket Base B2F corridor softlock:** `team_rocket_base_b2f_rocket_0` stood permanently at `(20, 16)` in the only 1-tile-wide corridor connecting B2F `(3, 14)` to `(27, 14)` (B3F stairs), making the Hideout impossible to complete. Hidden from game start in `src/world/npcs/npcStoryVisibility.ts`, matching `InitializeEvents` (`engine/events/std_scripts.asm:489`) and `scripts/pokecrystal_raw/maps__TeamRocketBaseB2F.asm:102,956` (`EVENT_TEAM_ROCKET_BASE_B2F_GRUNT_WITH_EXECUTIVE`).
- [x] **Fixed (2/3) — Ice Path impassable (`ICE` tiles compiled as walls):** `scripts/generate-authentic-tiles.cjs` omitted `token === 'ICE'`, so all 673 canonical `ICE` tiles across `ice_path_1f` (238), `ice_path_b1f` (44), `ice_path_b2f_mahogany_side` (300), and `ice_path_b2f_blackthorn_side` (91) were written as solid wall `1` instead of walkable `0` (per `scripts/pokecrystal_raw/data__tilesets__ice_path_collision.asm`). Added `token === 'ICE'`, flipped those 673 cells from `1` to `0`, and rebuilt `public/assets/data/world_maps.json`.
- [x] **Fixed (3/3) — Mahogany Mart secret stairs chokepoint:** `mahogany_mart_lance` spawned at `(4, 4)` instead of canonical `(4, 6)` (`maps__MahoganyMart1F.asm:236`), so whenever `mahogany_mart_pharmacist_0` wandered from `(4, 3)` to `(5, 3)` the two NPCs completely sealed the narrow gap to the secret stairs `(7, 3)`. Moved `mahogany_mart_lance` to `(4, 6)` facing `'LEFT'` in `src/world/npcs/mahoganyToIndigoNpcs.ts`.
- [x] Headless replay (`tests/world/playthroughMortyToClair.test.ts`, 1 test) drives through real player paths from New Game -> Morty -> Dance Theater (`HM03` Surf) -> Olivine Cafe (`HM04` Strength) -> Olivine Lighthouse 6F -> Surf Route 40/41 -> Cianwood (`SecretPotion`, Chuck/`storm`, `HM02` Fly) -> Jasmine (`amphy_cured`, `mineral`) -> Lake of Rage (`red_gyarados_subdued`) -> Mahogany Mart -> Team Rocket Base B1F/B2F/B3F (passwords, office door, Petrel, Murkrow, transmitter door, Ariana, 3 Electrodes, `HM06` Whirlpool) -> Mahogany Gym (Pryce/`glacier`) -> Route 44 -> full 5-floor Ice Path -> `blackthorn_city`.
- [x] **Fixed (2026-12-23): Blackthorn Gym & Dragon's Den doors blocked by NPCs.** Both pairs from `maps__BlackthornCity.asm:338-341` are now gated in `npcStoryVisibility.ts` (Radio Tower cleared / Clair beaten) and stand still. The same fix covers the Route 5 and Route 6 Pokéfans at the Underground Path (power restored, `PowerPlant.asm:165`).
- [x] (Stale: that test no longer contains "permanently blocking".) The comment and assertions at the end of `playthroughMortyToClair.test.ts` still call these guards "permanently blocking". They pass because that replay never clears the Radio Tower; extend the replay through the Radio Tower, gym and den and update them.
- [ ] Door guards still use placeholder lines: the Super Nerds (`Text_ClairIsOut` / `Text_ClairIsIn` / after Clair), Gramps (`BlackthornGrampsRefusesEntryText`; after Clair he has our own pass message) and Route 6's Pokéfan do not say the original text.
- [ ] (2026-12-24, confirmed by search: nothing in `src` adds it.) The missions wait for the story flag `power_restored_to_kanto` (`midToLateJohtoMissions.ts`, `lateJohtoAndLeagueMissions.ts`), but no code in `src` adds it; returning the Machine Part adds `EVENT_RESTORED_POWER_TO_KANTO` and `power_plant_restored`.
- [ ] (2026-12-24, confirmed open: `BlackthornGymAndDragonDenInteractions.ts:295`.) `handleDragonsDenGuard` checks only `clair_defeated`; a save with `has_rising_badge` alone would get the refusal line from the Gramps who has stepped aside. Current badge paths always set `clair_defeated`.
- [ ] `seafoam_gym_boy_1` (Gym Guide) is visible from the start; the original only shows him after Blaine (`SeafoamGym.asm:26`). He does not block the exit.
- [ ] Movement is assigned by hashing the NPC id (`npcShared.ts` `resolveNpcMovement`), so other NPCs that stand still in the original can wander. Audit against `SPRITEMOVEDATA_*`, especially next to doorways and corridors.
- [x] Goldenrod Radio Tower takeover replayed end to end (2026-12-24, `tests/world/playthroughBlackthornToHallOfFame.test.ts`); `playthroughMortyToClair.test.ts` itself still stops at Blackthorn.
- [ ] `lake_of_rage_lance` on the shoreline was not reached in the test because the player is still on water after defeating Red Gyarados (non-blocking: Lance also waits in `mahogany_mart` once `red_gyarados_subdued` is set).
- [ ] In `playthroughHarness.ts`, `triggerBattle` now also passes `winner: 'PLAYER'` to `options.onBattleEnd` to match the real `BattleSessionController` payload.
- [ ] `tests/world/playthroughMortyToClair.test.ts` mocks `Math.random` to keep random NPC wandering deterministic, forces battles to a win, and mocks renderer/audio/dialogue completion; a live browser playthrough through Badge 8 has not been run yet.

## Playthrough check: Badge 8 (Clair / Rising Badge) through Elite Four, Kanto Badges & Red, 2026-12-23
- [x] **Fixed (1/3) — Hall of Fame softlock after Champion Lance:** `handleHallOfFameEvent` (`src/world/interactions/EliteFourAndChampionInteractions.ts`) granted `ss-ticket` and set `hall_of_fame_inducted` without leaving `hall_of_fame`, while `OverworldWarpProgressionGuards.ts` seals the return door in `lances_room`, permanently trapping the player after beating the Champion. Now heals the party and warps back to `new_bark_town` `(13, 6)` facing `'DOWN'` per `scripts/pokecrystal_raw/maps__HallOfFame.asm` (`halloffame`).
- [x] **Fixed (2/3) — Revisiting a map permanently deleted NPCs whose unlock flag was not yet set (broke Cerulean Gym / Misty):** `OverworldWarpAndMapTransitionController.resetMapNpcsToOrigin` (`src/world/OverworldWarpAndMapTransitionController.ts`) overwrote `ctx.npcsByMap[mapId]` with the filtered array returned by `applyMapNpcStoryMutations(...)`. Visiting `cerulean_gym` before meeting Misty at Route 25 permanently deleted `cerulean_gym_misty` and the 3 swimmers for the rest of the session (affecting any NPC that starts hidden and spawns later on a flag). Now calls `applyMapNpcStoryMutations(...)` for its coordinate-reset side effects without overwriting `ctx.npcsByMap[mapId]`; active filtering remains handled dynamically by `activeNpcCache.getActiveNpcs(..., isNpcActiveForStoryFlags)`.
- [x] **Fixed (3/3) — Victory Road Gate guards permanently blocked Route 22 & Route 28:** `victory_road_gate` row `y = 5` is a 1-tile-wide corridor, so `victory_road_gate_mt_silver_guard` at `(7, 5)` and `victory_road_gate_kanto_guard` at `(12, 5)` physically blocked passage to Route 28 (Mt. Silver / Red) and Route 22 (Viridian City) even after clearing their gates. Added visibility gates in `src/world/npcs/npcStoryVisibility.ts` per `scripts/pokecrystal_raw/maps__VictoryRoadGate.asm:118-119`, aligned with our existing warp guards (`victory_road_gate_kanto_guard` clears on `champion_defeated`; `victory_road_gate_mt_silver_guard` clears on `champion_defeated && mt_silver_cleared`).
- [x] Headless replay (`tests/world/playthroughClairToRed.test.ts`, 2 tests) drives through real player paths from Blackthorn City (post-Clair, 8 Johto badges) through Route 45/46/29, New Bark Town, Surf Route 27/Tohjo Falls/Route 26, Victory Road (1F–3F & Rival Silver), Route 23, Indigo Plateau, Elite Four (Will, Koga, Bruno, Karen), Champion Lance, Hall of Fame return to `new_bark_town`, Route 22/Viridian, Celadon (`rainbow`), Fuchsia (`soul`), Cerulean Gym revisit after Grunt → Route 24 → Route 25 Misty (`cascade`), Pewter (`boulder`), Cinnabar Blue → Seafoam (`volcano`) → Viridian (`earth`), Prof. Oak 16-badge check (`mt_silver_cleared`), Victory Road Gate → Route 28 → Silver Cave 1–3 → Red (`red_defeated`).
- [ ] **Vermilion Gym trash-can puzzle & Saffron Gym teleporter chain not yet replayed inside `playthroughClairToRed.test.ts`:** Both gyms were confirmed present and their badge grants (`thunder`, `marsh`) are pushed in the test after verifying `saffron_gym` warp-graph connectivity to `(10, 8)` adjacent to Sabrina via BFS. Wire full trash-can click sequence and Saffron warp-chain walking into the test in a follow-up.
- [ ] **Original-vs-game gate flag difference on `victory_road_gate_kanto_guard`:** `scripts/pokecrystal_raw/maps__VictoryRoadGate.asm:119` clears the east Black Belt on `EVENT_FOUGHT_SNORLAX`; our game gates both the warp (`OverworldWarpProgressionGuards.ts:181`) and guard visibility on `champion_defeated`.
- [ ] **Fast Ship S.S. Aqua schedule:** Sailing from Olivine Port is blocked on non-Monday/Friday days (`SAILOR: FAST SHIP S.S. AQUA only sails from OLIVINE PORT on Monday and Friday.`), so the test enters Kanto via the open Victory Road Gate → Route 22 → Viridian City path instead of mocking the day of week.
- [ ] `tests/world/playthroughClairToRed.test.ts` mocks `Math.random` to keep random NPC wandering deterministic, forces battles to a win, and mocks renderer/audio/dialogue completion; a live browser playthrough of the endgame segment has not been run yet.

## Volatile status: flinch & confusion, 2026-12-23
- [x] Implemented per-battle volatile state in `src/battle/state/VolatileStatus.ts` (keyed by `uid` on `BattleStateMachine.volatiles`, never persisted on `PokemonInstance`) for all 17 Gen 2 flinch/confusion/Swagger moves (`data/moves/moves.asm`: `EFFECT_FLINCH_HIT`, `EFFECT_STOMP`, `EFFECT_TWISTER`, `EFFECT_CONFUSE`, `EFFECT_CONFUSE_HIT`, `EFFECT_SWAGGER`), including self-hit damage, 2..5 turn confusion countdown & recovery, Swagger raising target Atk +2 and confusing even at +6, switch reset, and doubles `actedUids` ordering. Covered by `tests/battle/volatileStatusFlinchAndConfusion.test.ts` (45 tests).
- [ ] (2026-12-24: Substitute, King's Rock and Snore are now wired; `HELD_PREVENT_CONFUSE` is not found in `src`.) Not yet wired for confusion/flinch: `HELD_PREVENT_CONFUSE` / `HELD_HEAL_CONFUSION` / `HELD_FLINCH` (King's Rock) held items, Safeguard, Substitute, Snore (`EFFECT_SNORE`, sleep-only 30% flinch), and confusion self-hit animation/FX in `BattleRenderer` (text messages only).
- [ ] `PokemonFactory.ts` generic `dexMove.boosts` hydration (`const isSelf = dexMove.target === 'self' || v > 0`) still treats any non-Swagger positive boost as `'self'`; Swagger is explicitly overridden to `target: 'foe'`. Review if Flatter or similar moves are added later.
- [ ] Live browser visual verification of flinch, confusion, self-hit, and Swagger messages/HUD updates has not been performed yet.

## Multi-hit, double-hit, Twineedle & Triple Kick, 2026-12-23
- [x] Implemented `src/battle/state/MultiHitMoves.ts` and wired `MoveData.multiHit` in `src/types/pokemon.d.ts`, `src/battle/PokemonFactory.ts`, and `src/battle/state/BattleMoveAndItemExecutor.ts` for all 12 Gen 2 multi-hit moves (`EFFECT_MULTI_HIT` ×8, `EFFECT_DOUBLE_HIT` ×2, `EFFECT_POISON_MULTI_HIT` Twineedle, `EFFECT_TRIPLE_KICK` Triple Kick). Also fixed missing `PSN` immunity and `"was poisoned!"` message in `BattleMoveAndItemExecutor.ts` secondary status handling (previously fell through to the paralysis message branch for `PSN`). Covered by `tests/battle/multiHitMoves.test.ts` (19 tests).
- [ ] Not yet wired for multi-hit moves: King's Rock flinch (`kingsrock` after `endloop`), `HELD_PREVENT_POISON` / Safeguard on Twineedle, Rage counter building per hit (`buildopponentrage`), and per-hit animation pacing in `BattleRenderer` (each hit emits a `DAMAGE` event immediately inside the turn).
- [ ] (2026-12-24, confirmed open: `MultiHitMoves.ts:115`.) Triple Kick hit-count message currently uses English singular `"Hit 1 time!"` when 1 hit lands (original `data__text__battle.asm` prints `"Hit 1 times!"` unconditionally).
- [x] (Not a gap: modern move data is a deliberate game feature.) Modern `@pkmn/dex` move data (e.g. Pin Missile 25 BP / 95% acc, Bone Rush 90% acc) is kept intentionally per the game's Unbound-style modern move data rule; confirm if Gen 2 values are wanted instead.
- [ ] Live browser visual verification of multi-hit damage events, hit-count text, and Twineedle poison status badge has not been performed yet.

## Protect, Detect, Endure & Substitute, 2026-12-23
- [x] Implemented `src/battle/state/ProtectAndSubstituteMoves.ts` with `VolatileState` fields (`protecting`, `enduring`, `protectCount`, `substituteHp`), wired into `BattleMoveAndItemExecutor.ts`, `BattleStateMachine.ts`, `MultiHitMoves.ts`, and `OhkoAndCounterMoves.ts`. Vendored `engine__battle__move_effects__{protect,endure,substitute}.asm` and `data__moves__effects_priorities.asm` into `scripts/pokecrystal_raw/`. Covered by `tests/battle/protectEndureSubstitute.test.ts` (16 tests, including real `BattleHUD` `FIGHT` → `#move-btn-0` click tests, player & AI singles turns, and 2v2 doubles).
- [ ] (2026-12-24: Baton Pass, Leech Seed and Focus Band are now handled in code; only the doll sprite was confirmed still open.) Not yet wired for Substitute: visual Substitute doll sprite/animation in `BattleRenderer` (text messages only), Baton Pass passing Substitute, Whirlwind/Roar/Leech Seed/Curse/Nightmare/Disable/Spite/Encore interactions (those moves are not yet implemented), and Focus Band (`HELD_FOCUS_BAND`) fallback after Endure.
- [x] (Not a gap: modern move data is a deliberate game feature.) Modern `@pkmn/dex` keeps `priority: 4` for Protect/Detect/Endure (vs Gen 2 `EFFECT_PROTECT = 3` / `EFFECT_ENDURE = 3` in `effects_priorities.asm`, where Quick Attack is `2`); both strictly outspeed Quick Attack and normal moves.
- [ ] Live browser visual verification of Protect, Detect, Endure, and Substitute messages/HP updates has not been performed yet.

## Residual, hazard & trapping moves (Leech Seed, Toxic, Nightmare, Curse, Wrap family, Spikes, Rapid Spin, Perish Song), 2026-12-23
- [x] Implemented `src/battle/state/ResidualAndHazardMoves.ts` with `VolatileState` fields (`leechSeed`, `toxicCount`, `nightmare`, `cursed`, `wrapTurns`, `trappingMoveName`, `perishCount`) and `SideScreensState.spikes`, wired into `BattleMoveAndItemExecutor.ts`, `MovePostDamageEffects.ts`, `BattleItemAndResidualExecutor.ts`, `BattleStateMachine.ts`, and `PokemonFactory.ts` (fixed `tox` -> `'TOX'` mapping and skipped generic `boosts` hydration for `curse`). Vendored `engine__battle__move_effects__{leech_seed,nightmare,curse,spikes,rapid_spin,perish_song}.asm` into `scripts/pokecrystal_raw/`. Covered by `tests/battle/residualAndHazardMoves.test.ts` (22 tests, including parity table, player & AI singles turns, exact pokecrystal end-of-turn order, real `BattleHUD` click path, and doubles Perish Song).
- [x] (Fixed 2026-12-24 in `tests/battle/task184ParityFixes.test.ts`.) Forced switches after faint in `BattleSessionController.ts` (`battleSM.playerPokemon = nextPokemon`) do not yet invoke `applySpikesOnSwitch`; voluntary `SWITCH` actions in `BattleStateMachine.executeRound` do.
- [ ] `BattleMoveAndItemExecutor.ts` `applyBattleItemEffect` does not yet clear `volatile.nightmare` / `volatile.toxicCount` directly when a bag item cures Sleep/Toxic (held berries in `tryConsumeHeldBerry` do).
- [ ] Live browser visual verification of Leech Seed, Toxic, Nightmare, Curse, Wrap family, Spikes, Rapid Spin, and Perish Song messages/HUD updates has not been performed yet.

## Weather moves (Rain Dance, Sunny Day, Sandstorm), 2026-12-23
- [x] Implemented `src/battle/state/WeatherMoves.ts` with mutable `WeatherState` (`weather`, `turnsRemaining`) on `BattleStateMachine`, wired into `BattleMoveAndItemExecutor.ts`, `BattleItemAndResidualExecutor.ts`, `MovePostDamageEffects.ts`, and `BattleStateMachine.ts`. Vendored `data__battle__weather_modifiers.asm`, `engine__battle__move_effects__{rain_dance,sunny_day,sandstorm,thunder}.asm`, and `engine__battle__misc.asm` into `scripts/pokecrystal_raw/`. Covered by `tests/battle/weatherMoves.test.ts` (45 tests, player & AI singles, persistent Stadium weather, and 2v2 Doubles).
- [ ] Weather-healing moves (`synthesis`, `morningsun`, `moonlight`) intentionally retain the game's existing modern rule (`2/3` Sun, `1/4` Rain/Sandstorm, `1/2` None, asserted by `tests/qa/gameplayFidelityMovesAndHoles.test.ts`) rather than Crystal's time-of-day table (`engine/battle/effect_commands.asm:6417`).
- [ ] No visual weather overlay/animation (rain drops, sunlight glow, sandstorm particles) in `BattleRenderer` or live browser HUD verification yet.
- [x] (Done, `PokemonFactory.ts:171` sets the freeze chance; see "33 secondary-effect hydration gaps".) Secondary `FRZ` status chance hydration for Ice Beam / Blizzard / Ice Punch / Powder Snow is not yet populated in `PokemonFactory.getMoveData` (the Sun freeze-block guard is already wired in both `BattleMoveAndItemExecutor.ts` and `MovePostDamageEffects.ts`).

## Held Item Effects (`data/items/attributes.asm`), 2026-12-23
- [x] Implemented `src/battle/state/HeldItemEffects.ts` with `HELD_ITEM_REGISTRY` and pure helpers, wired into `DamageCalculator.ts`, `BattleStateMachine.ts`, `BattleSessionController.ts`, `BattleItemAndResidualExecutor.ts`, `BattleMoveAndItemExecutor.ts`, `MovePostDamageEffects.ts`, `ProtectAndSubstituteMoves.ts`, and `src/core/healingItems.ts`. Vendored `constants__item_data_constants.asm`, `data__items__attributes.asm`, `data__types__type_boost_items.asm`, `data__battle__held_heal_status.asm`, and `data__moves__critical_hit_moves.asm` into `scripts/pokecrystal_raw/`. Covered by `tests/battle/heldItemEffects.test.ts` (13 tests, dataset-wide check of every non-`HELD_NONE` item in `data__items__attributes.asm`).
- [x] `HELD_CLEANSE_TAG` (Cleanse Tag) is now wired into overworld encounter rolling (`OverworldTickerCoordinator.ts` + `MapManager.ts` / `MapEncounterAndSpatialLookup.ts`).
- [ ] (2026-12-24, confirmed open: `berserk-gene` appears only in item catalogs.) Non-`HELD_*` Crystal special held items not covered by `data/items/attributes.asm`'s held effect byte: `BERSERK_GENE` (switch-in +2 Atk and confuse, consumed) is not yet wired into switch-in (`LUCKY_EGG` 1.5× EXP gain is now wired in `PokemonExpAndBadgeScaling.ts`).
- [ ] Live browser visual verification of held item battle messages (`LEFTOVERS`, `QUICK CLAW`, `FOCUS BAND`, `MYSTERYBERRY`, confusion berries) has not been performed yet.

## Radio Tower Rainbow Wing removal, 2026-12-23
- [x] Removed `rainbow-wing` hand-out (item, dialogue, toast) from `src/world/interactions/MidToLateJohtoQuestInteractions.ts` (`ARCHER_EVENT` / `archer_radio_3f`, which is registered before `GoldenrodTakeoverInteractions.ts` in `src/world/interactions/index.ts`) and removed `rainbow-wing` from Mission `M09` rewards in `src/world/missions/earlyJohtoMissions.ts`. Matches `scripts/pokecrystal_raw/maps__RadioTower5F.asm:123` (Director gives only `CLEAR_BELL`); the Rainbow Wing comes from the Tin Tower sages (`maps__TinTower1F.asm:196`, `TinTowerHoOhInteractions.ts`). Saves that already hold `rainbow-wing` keep it without duplication. Covered by `tests/world/radioTowerNoRainbowWing.test.ts` (7 tests).
- [x] (Done, `rainbow-wing` no longer appears in that file.) `src/world/missions/midToLateJohtoMissions.ts:57` (Mission `M11`, "The Crystal Beast") still lists `{ type: 'ITEM', value: 'rainbow-wing', label: '🌈 HO-OH CLEARANCE' }` as display metadata on a mission completed at `suicune_caught_or_defeated`, though the Tin Tower sages actually bestow the Rainbow Wing only after all three legendary beasts (Suicune, Raikou, Entei) are mastered.

## Olivine Rival & Scripted Scene Speaker Visibility, 2026-12-23
- [x] Implemented full `OlivineCity.asm` parity in `StoryCutscenes.triggerOlivineRivalConfrontation`: Silver (`olivine_rival_cutscene`, sprite `silver`) spawns at `(10, 11)` facing `DOWN`, walks the exact Top (`(13, 12)`) or Bottom (`(13, 13)`) approach path, speaks, player steps aside (`DOWN` for Top, `UP` for Bottom), Silver walks off-screen (`RIGHT×6`, `UP×6` / `UP×5`) and disappears. Input stays locked throughout and always unlocks (including on error or mid-scene map change/reload).
- [x] `OverworldWarpAndMapTransitionController.resetMapNpcsToOrigin` strips all temporary `*_cutscene` NPCs on map change/reload so cutscene sprites never linger.
- [x] `SuicuneAndBeastsCutscenes.triggerCianwoodSuicuneAndEusine` now moves `cianwood_eusine` up from `(11, 21)` to `(11, 17)` facing `UP` when he begins speaking.
- [x] `StoryCutscenes.triggerCherrygroveRivalAmbush` now calls `storyFlags.bumpVersion?.()` when adding/removing `cherrygrove_rival_cutscene`.
- [x] Covered by `tests/world/olivineRivalCutscene.test.ts` (4 tests, 21ms).
- [ ] Live browser visual verification of the Olivine Rival animation (sprite rendering, step pacing, camera centering, and emotion bubble timing) and Cianwood Eusine step-up has not been performed yet.
- [ ] `CianwoodCity.asm` animates Eusine walking 4 steps UP (`CianwoodCityEusineApproachMovement`) and 4 steps DOWN (`CianwoodCityEusineDepartMovement`); currently he snaps to `(11, 17)` synchronously on `onSuicuneFinished` to preserve existing timer-budget expectations in `cianwoodCityAndPharmacy.test.ts` and `suicuneAndBeastsCutscenes.test.ts`.
- [ ] Not every single secondary NPC dialogue in `src/world/interactions/` was individually re-audited against `.pokecrystal-ref/` for walk-up animations; only the scripted rival, Rocket, Lance, Eusine, Suicune, and professor scenes were checked for on-screen speaker presence.

## Early Johto map events (New Bark Town to Ecruteak City), 2026-12-23
- [x] Added 74 people (11 of them trainers) and 66 signs from the original maps.
- [ ] Still missing in these maps (255 entries in the baseline):
  - Union Cave trainers (Russell, Bill, Leonard, Calvin, Emma): `tests/UnionCaveMapping.test.ts` pins 3/2/2 trainers per floor (7 in total), which contradicts the original maps. Needs a written test exception.
  - The 3 warehouse items: `tests/OverworldItems.test.ts` pins 174 item balls. Needs a written test exception.
  - People who need an event flag the game does not have (civilians, contest entrants, weekend sale, dolls, Day-Care Pokémon, tourists, Slowpokes, story actors).
  - Scripted behaviour (gifts, trades, shops, Game Corner vendors and slot/card machines, name rater, radios, elevator buttons, wall patterns, posters).
  - Objects without a sprite (boulders, Pokédex books, Rhydon, Persian, Butterfree, link receptionist, birds).
  - Four Goldenrod takeover Rockets and the Azalea Poké Center gentleman: on our layouts they would cut off part of the map.
  - Characters judged by sprite or text (not checked one by one) to be on the map already at another tile: left where they are, not moved and not duplicated.
- [x] (Superseded: both are in the parity baseline now.) Not looked at: `radio_tower_*` and `tin_tower_1f`.
- [ ] Trainers added here use the level-up moves of `PokemonFactory` where the original party lists none, and give no phone number.
- [ ] Stand-in sprites: TWIN uses `girl`; ROCKER and GAMEBOY_KID use `boy`; SCIENTIST and PHARMACIST use `super_nerd`; GYM_GUIDE uses `fat_man`; FISHING_GURU uses `fisherman`. Wander ranges of the original were not carried over (all wanderers use radius 1).
- [ ] The level 23 Muk of the Switch Room gets only 3 moves from `PokemonFactory`'s learnset; check it against the original learnset.
- [ ] `evo_speech_npc` (the lass in the Cherrygrove evolution house) says the youngster's text; the original lass says "#MON change? I would be shocked if one did that!".
- [ ] Live browser check of the added people and signs has not been performed yet (sprites, wandering, trainer sight and walk-up).
- [x] (Superseded: many of these are no longer in the parity baseline, which is the current list.) **Extras to confirm** (in the game but not at that tile in the original; many are the same character standing elsewhere; none removed):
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
- [x] Added 17 people (6 of them trainers) and 63 signs from the original maps.
- [ ] Still missing in these maps (51 entries in the baseline):
  - `olivine_city` signs (7,11) Gym and (30,28) Lighthouse: `tests/world/olivineComplete.test.ts` pins exactly 8 signs. The game already shows both at (13,11) and (31,27). Needs a written test exception.
  - Same character already on the map at another tile (left there, not duplicated): Mahogany Gym (6), Ice Path boulders (4), Olivine Gym guide, Olivine Cafe Strength sailor, punishment-house father and daughter, Route 39 Pokefan Derek, Moomoo farmer wife, Poke Seer, Lake of Rage cooltrainer, Chuck, Murkrow, Victory Road rival.
  - Strength boulders in Cianwood Gym (4), Blackthorn Gym 2F (5) and Whirl Island B1F (1): would change the game's own puzzles and paths.
  - Olivine Cafe fishing guru (7,3): standing still he cuts off the corner at (7,1) and (7,2).
  - Story actors and event-flag objects: Olivine rival, port gangway sailor, Mart Dragonite, Dragon's Den rival, Rocket base B1F security grunt, B2F Dragonite and three Electrode objects, B3F Lance, rival and executive, Route 40 gate rocker.
  - Scripted behaviour: Olivine Poke Center happiness checker, Lugia.
  - No sprite or item in the game: Dratini in the Dragon Speech House, the Dragon Fang ball in Dragon's Den (`dragon_fang` does not exist as an item).
- [x] (Superseded: covered by the parity baseline and pass 4.) Not in this pass: `radio_tower_*`, `tin_tower_1f`, the Goldenrod warehouse items, and post-Victory Road maps.
- [ ] The Rocket base security cameras can be read from any side (the original only when facing up).
- [ ] Grunts M16 to M19 use level-up moves from `data/pokemon/evos_attacks.asm`. Stand-in sprites: TWIN uses `girl`, SAILOR and FISHING GURU use `fisherman`, GYM GUIDE uses `fat_man`.
- [ ] Live browser check of the added people and signs has not been performed yet (sprites, wandering, trainer sight and walk-up).
- [x] (Superseded by the parity baseline.) **Extras to confirm** (in the game but not at that tile in the original; none removed):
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
- [x] Added 15 people (1 of them a trainer) and 112 signs, statues and counter tiles from the original maps.
- [x] (Superseded: the baseline and the "pass 3/4" sections hold what is still missing.) Still missing in these maps (78 entries in the baseline). Reasons:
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
- [x] Daisy's 3 p.m. grooming (`DaisysGrooming`) is built (`DaisyAndForestInteractions.ts`, 2026-12-24).
- [ ] Oak's lab bookshelf 1,7 cannot be read: the assistant at 1,8 stands still here, and paces left and right in the original.
- [ ] (2026-12-24, confirmed open: `blackthorn_gym_1f.json:611`, nothing in `src` replaces it.) Blackthorn Gym statues show a literal `<PLAYER>`. `tests/world/bgEventSignPages.test.ts` expects that text, so fixing it needs a written test exception. New signs use `{PLAYER}`.
- [ ] `public/assets/data/world_maps.json` was not rebuilt (the game loads `maps/<id>.json`).
- [ ] Sharon gives no phone number.- [ ] Pewter and Viridian statues use the game's shared statue text: it always names the leader and lists SILVER; the original shows only the gym name before the win, then leader and player.
- [ ] The Celadon prize room now has two Pokémon sellers: the counter tile 4,1 (original) and the gentleman at 0,2 (only talks in the original).
- [x] Field interactions now get the menu function, so the Celadon TM counter tile (2,1) also sells in the real game; before, it only listed prices.
- [ ] Stand-in sprites: Daisy uses `lass`, the Gameboy Kids `boy`, the Fishing Guru `fisherman`.
- [ ] Live browser check of the added people and signs has not been performed.
- [x] (Superseded by the parity baseline.) **Extras to confirm** (in the game but not at that tile in the original; many are the same character standing elsewhere; none removed):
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
- [x] Added 12 people (4 of them trainers) and 48 signs from the original maps. Silver Cave already had no difference in the baseline.
- [x] **9 swimmer trainers added** (Route 19: Jerome, Harold, Tucker, Dawn; Route 20: Cameron, Lori, Nicole; Route 21: Seth, Nikki) in `src/world/npcs/originalKantoSeaNpcs.ts`, with `route_19`, `route_20`, `route_21` added to water-NPC allowlists in `tests/MapData.test.ts` and `tests/world/mapEntityInvariants.test.ts`. Tested in `tests/world/kantoSeaTrainers.test.ts` (2026-12-24). Live browser check not performed.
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
- [x] (Superseded by the parity baseline; `lavender_radio_tower_1f` is not scanned and stays to confirm.) **Extras to confirm** (in the game but not at that tile in the original; none removed):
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
- [x] Moved 53 people and 8 signs/beds to their original tiles, added 11 people and 30 signs. Baseline: 472 missing / 268 extra on 171 maps before, 370 / 207 on 147 maps now.
- [ ] **Entries in the older "Extras to confirm" lists** that are no longer in `tests/world/originalMapEventsBaseline.json` were moved in this pass; the baseline is the current list.
- [x] (Done in passes 3/4: the baseline now lists only the Fast Ship sailor and Ilex story people from this list.) **Not moved: an existing test pins the old tile** (each needs a written test exception): Kimono Girls and Surf Guy (also breaks the HM03 playthrough), Mahogany Gym trainers and Pryce (and `scripts/generated-npcs.json`), Lake of Rage cooltrainer (same file), Chuck, punishment-house father and daughter, Route 40 gate officer, Fast Ship 1F sailor, Ilex Forest story people, Charcoal Kiln Farfetch'd, Slowpoke Well gym guide, Route 34 gate teacher and Butterfree, Dept. Store 5F Mike, Route 35/36 park gate people, Underground haircut brothers and bargain merchant, warehouse director, Olivine Gym and Lighthouse signs.
- [ ] **Not moved or added: would leave something unreachable on our layouts**: Radio Tower 4F DJ Mary, Olivine Cafe fishing-guru tile, Dept. Store 6F lass, the captain's-cabin trash can (4,25; no walkable tile in front), Azalea Poke Center gentleman.
- [ ] (2026-12-24, confirmed open: `npcStoryVisibility.ts:71`.) `azalea_kurt` (Azalea Town 9,6) is never shown (`npcStoryVisibility` returns false for it); left as it was.
- [ ] **Still missing**: radios (no radio broadcast), Game Corner card tables, elevator buttons, the Goldenrod 6F vending tile, Pokédex books and Pokémon objects without a sprite, Strength and ice boulders (the game's own puzzles), story actors and event-flag people, Radio Tower takeover people, the three warehouse item balls (test pins the count), link/mobile adapter/Game Boy items (Goldenrod link receptionist, Carrie's Mystery Gift, the Eon Mail woman).
- [ ] Ruins of Alph wall patterns show their text only: no Unown-letter window, and Kabuto's right wall does not switch to the hole text after the wall opens.
- [ ] Fast Ship beds use the original tiles; their rest text and heal are the game's own.
- [ ] `public/assets/data/world_maps.json` was not rebuilt (the game loads `maps/<id>.json`).
- [ ] Live browser check of the moved and added people and signs has not been performed.
- [ ] **Extras to confirm**: Poke Center PC signs, fruit-tree signs, Slowpoke Well lore signs, Violet/Kyle bookshelf and mart shelf signs, players' house N64 sign, Elm's Lab starter-ball signs (original: objects), and the other extras left in the baseline.

## Johto map events pass 4, 2026-12-24
- [x] Parity baseline: **118 missing** (84 people, 31 signs, 3 item balls) and **152 extra** on 96 maps (was 235 / 169 on 112). `tests/world/originalMapEventsSkips.ts` skips 68 event/time-only and hardware entries with a reason each; the baseline is the list of what is left.
- [x] Moved to original tiles: Chuck, Pryce and 5 Mahogany Gym trainers, 4 Underground merchants, Pokemaniac Donald, Psychic Greg, Raikou, Suicune, Route 36 gate officer, Earl, one Azalea Slowpoke, the warehouse Director. Added 31 people and the twins' second object on Route 37.
- [ ] **Blocked by an existing test:** the rooftop Super Nerd (14,6) takes the only tile from which the sign at (15,6) is read (`tests/world/earlyJohtoOriginalEvents.test.ts`, "every added sign opens").
- [x] (2026-12-24) Radio Tower 4F/5F east halves opened: original stairs, 3F card key shutter at (14,2); Proton, Meowth and Ben can be walked up to.
- [x] (2026-12-24) `tests/world/johtoFifthPassEvents.test.ts` no longer lists `after_tower_ben` and `radio_4f_meowth` as unreachable: the original has stairs to both (`RadioTower{4,5}F.asm`), so the pinned list got stricter.
- [ ] The committed `public/assets/data/world_maps.json` is behind `maps/dance_theater.json`; rebuilding the whole bundle makes `ledgesMatchOriginalCollision.test.ts` fail (`dance_theater 1,3 DOWN`), so task 186 updated only the three Radio Tower maps in it.
- [ ] Radio Tower leftovers (task 186): the invented `(0,7)` "CARD KEY SHUTTER" plate on 3F still shows its "blocks the stairwell" text (and its step trigger in `OverworldItemfinderAndNpcStepper.ts` is dead code, the cell is a wall); the 3F slot with the shutter already open and no card key in the Bag shows only the slot text (as in the original); `scripts/generate-authentic-tiles.cjs` still defines the old Radio Tower warps and would undo these if rerun; DJ Mary stands at (7,4), the original has her at (14,6); the climax still happens on 3F (Ariana, Archer), the original has it on 5F east (boss at (13,5) via the `coord_event` at (16,5), Executive at (17,2)), which is reachable now.
- [ ] **Misplaced or later-appearing, not done:** Tin Tower 1F Wise Trio, sages and Eusine (ours stand on other tiles); Lugia (9,5) (water tile); Route 30 battle Pokemon (5,24)/(5,25) (no sprite battle scene).
- [ ] **Blocked by existing tests that pin counts (no exception given):** Union Cave trainers Russell, Firebreather Bill (1F), Leonard, Calvin (B1F), Emma (B2F) (`tests/UnionCaveMapping.test.ts:222,234`); Goldenrod Underground Warehouse item balls TM Sleep Talk (13,9), Max Ether (18,15), Ultra Ball (2,1) (`tests/OverworldItems.test.ts:92`); the players' room poster (6,0) (`tests/MapData.test.ts:251`).
- [ ] **Blocked by our map layout or missing mechanics:** DJ Mary (14,6) and Goldenrod Poke Center woman (7,5) (sealed / wall tile); captain's cabin captain (3,25) (wall); Olivine Port sailor (7,23) (stands on our warp); Prof. Oak (6,5); Strength boulders (Blackthorn Gym 2F, Cianwood Gym, Burned Tower B1F, Union Cave B1F, Slowpoke Well B1F, Whirl Island B1F: pushing is not verified, they could seal corridors); Game Corner card tables; Pokemon-sprite people (Dratini, Rhydon, Jigglypuff, Meowth, Persian, Pidgey); book/ball objects drawn as signs (Elm's Lab balls, Pokedex books); Ilex Forest group (our Farfetch'd route is built on other tiles); Burned Tower 1F Morty and Silver (cutscene positions).
- [ ] **Still to do (no blocker checked):** Route 30 Joey (ours stands on Route 29), Fast Ship twins Meg & Peg, Dragon's Den Dragon Fang, Ecruteak Gym gramps, Radio Tower 2F Black Belt and Buena, Rocket Base B2F Voltorbs and B3F Lance, Tin Tower 1F Raikou and Entei.
- [ ] Kanto entries still in the baseline (out of this task): Copycat's dolls, Mt. Moon, Mt. Moon Square, Vermilion Port sailor, and the swimmers on Routes 19, 20 and 21.
- [ ] Simplified: Goldenrod Cooltrainer keeps her pre-takeover line after the tower is freed; the Rocket scout has one line; the Radio Card woman says one line (no quiz here).
- [ ] Underground merchants keep facing RIGHT and Donald UP (original LEFT / RIGHT): `goldenrodSignsAndUnderground.test.ts` pins the facing.
- [ ] `tests/world/zz_tmp_pair.test.ts` is a leftover temporary test committed in task 176; it writes to `/tmp` and can be deleted.

## Kanto map events pass 3, 2026-12-24
- [x] Added Copycat's monster doll (`copycats_house_2f` 2,1, original text; `slowpoke` stand-in sprite). Skipped 5 entries with a reason (Copycat's Clefairy doll, Mt. Moon rival, the two Mt. Moon Square Clefairies, Victory Road rival). Parity baseline: **112 missing** (78 people, 31 signs, 3 item balls) and **152 extra** on 94 maps (was 118 / 152 on 96).
- [x] Mt. Moon rival battle and Monday-night Clefairy dance built 2026-12-24 (`src/world/MountMoonCutscenes.ts`). Left open:
  - [ ] No overworld Clefairy sprite (the two dancers use the Miltank stand-in) and no rival encounter/after music (the trainer battle track plays).
  - [ ] Jump steps in the dance are walked (as two tiles, not checked against `engine/overworld/movement.asm`) without a hop.
  - [ ] The original's rival loss line is spoken inside the battle; our battle screen has no trainer loss line, so it is not shown.
  - [ ] Continuing a save made inside Mt. Moon does not start the rival scene until the next warp into it.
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
- [x] Added 17 original objects (Dratini, Rhydon, Pidgey, Jigglypuff, Meowth, two Route 30 Pokémon, three Electrodes, Lance in Rocket Base B3F, Raikou and Entei on Tin Tower 1F, Ben, the Radio Tower 2F Super Nerd, the Fast Ship twins Meg & Peg) and moved Buena to (14,5). Skipped the never-shown stair Black Belt (`radio_tower_2f` 0,1). Parity baseline: **94 missing** and **152 extra** on 92 maps (was 112 / 152 on 94).
- [ ] **Still missing (94), by reason:** 30 Game Corner machine tiles (no games); 9 sea trainers (task 191); Strength boulders (Blackthorn Gym 2F, Cianwood Gym, Burned Tower B1F, Union Cave B1F, Slowpoke Well B1F, Whirl Island B1F; pushing not verified); Union Cave trainers and 3 warehouse item balls (tests pin the counts); players' room poster (`MapData.test.ts`); objects on tiles our maps block (Elm's 3 balls, the Pokédex/notebook objects, National Park Persian, Goldenrod Poke Center woman, Prof. Oak, captain, Copycat's bird doll); gangway sailors on warps (Olivine, Vermilion); rooftop Super Nerd (takes the only tile to read a sign); plus the entries below.
- [ ] **Not added or moved, contradicts an existing test:** Ecruteak Gym gramps (4,14): the original has Morty away and the gramps standing until the beasts are released, but `burnedTowerAndEcruteakGym20Bugs.test.ts` EG-01 expects Morty reachable with no flags (its search failed with a RangeError); Morty on Burned Tower 1F (14,14) breaks the clear-rows-13/14 check in `NpcPathAndSpriteAudit.test.ts`; Dragon Fang ball (`giveitemMapScriptParity.test.ts` lists it as not built); Ilex lass (3,24) is where Issue #18 moved her from.
- [ ] **Not moved, needs more than a tile change:** Burned Tower Silver (8,9; cutscene), Route 30 Joey (ours is a Route 29 trainer), Ilex Forest charcoal group, DJ Mary (14,6; after the Radio Tower stairs task), Tin Tower 1F sages and Eusine, Lugia (9,5 is water), Fast Ship 1F sailor (arrival movement).
- [ ] Cannot be walked up to: the three x=22 Electrodes, Raikou and Entei (walled off in our layout; the original layout was not compared); the second Route 30 Pokémon (hemmed in).
- [ ] Simplified: no Pokémon cries; Pidgey does not pace; Lance now shows on B2F and B3F at once; the Pokémon use stand-in sprites; the original gives the Route 30 Pokémon, Electrodes, Raikou and Entei no line (ours shows "……"); Lance stands until the base is cleared (original: one cutscene, then gone) and his line has no player name; the second Route 30 Pokémon is hemmed in and cannot be talked to.
- [ ] Live browser check of this pass has not been performed.

## Pokérus, 2026-12-24 (task 198)
- [ ] Shuckle turning a held Berry into Berry Juice (same routine, `ConvertBerriesToBerryJuice`) is not done.
- [x] Vitamins add stat experience as `VitaminEffect` does (2026-12-24).
- [ ] A Pokémon that took the old vitamins keeps the raised base stats, but loses the flat +3/+4 the old effect also added to its stats at the next recalculation (vitamin or level-up), so a stat can go down at low levels.
- [ ] Evolution replaces `baseStats` with the new species', dropping what the old vitamins had raised (unchanged).
- [ ] Level-up (`levelStats`) ignores a Pokémon's own `ivs` (e.g. MAGGIE); vitamins and evolution use them, so MAGGIE's stats can differ between the two (unchanged).
- [ ] The X items used from the Bag still give a flat +5 friendship out of battle (kept).
- [ ] Live browser check of vitamins has not been performed.
- [x] Trainer battles give EXP and stat experience as each opponent faints (2026-12-25).
- [ ] Only the Pokémon on the field counts as having fought: the original splits EXP among every Pokémon that faced that foe (`EvenlyDivideExpAmongParticipants`), and they get stat experience even with no Exp. Share.
- [ ] Double battles (Stadium only) still award when the battle ends, though now for both foes.
- [ ] A player's Transform, Mimic or Sketch is undone when each trainer Pokémon faints; the original keeps it until the user leaves the field (unchanged).
- [ ] No EXP rule for Battle Tower battles (the original gives none); nothing sets `inBattleTower` today.
- [ ] Live browser check of the per-faint awards has not been performed.
- [ ] Stat experience is not recalculated when a Pokémon leaves the PC box; it counts from the next level-up or evolution.
- [x] Elm's phone calls (`PokegearCalls.ts`: egg aide, Radio Tower, Pokérus; `OverworldWarpAndMapTransitionController.ts`: lab theft, Master Ball) now use `playerName` (falling back to `'GOLD'` when empty/omitted), and `SWARM_CALLERS` share the same fallback (2026-12-25, `tests/world/pokegearCalls.test.ts` 12/12).
- [ ] Live browser check of Pokérus has not been performed.
- [ ] The PokéCom Center nurse wording (`PokeComNursePokerusText`) is unreachable in the original English game (`engine/events/std_scripts.asm`: `; EVENT_WELCOMED_TO_POKECOM_CENTER is never set`, and line 107 clears it before line 152 checks it). Left unbuilt to match the original.
- [x] Intermittent failure in `tests/world/playthroughNewGameToMorty.test.ts` (fixed 2026-12-24): seeded `Math.random` with a deterministic PRNG (`createSeededRandom(0x20261224)`) and stubbed `Date.now` in `beforeEach` / restored in `afterEach` inside `tests/world/playthroughNewGameToMorty.test.ts` so wandering NPCs in `OverworldTickerCoordinator` no longer cause nondeterministic path interference; verified 20/20 consecutive runs passing. (Note: `walkTo` in `tests/world/playthroughNavigator.ts` itself was left unchanged.)

## Cianwood & Blackthorn Gym Boulders (2026-12-24)
- [x] Added all 4 original Cianwood Gym boulders at `(5,1)`, `(3,7)`, `(4,7)`, `(5,7)` in `src/world/npcs/olivineToIndigoNpcs.ts` matching `.pokecrystal-ref/maps/CianwoodGym.asm`, and registered them with `handleVictoryRoadBoulder` in `src/world/interactions/VictoryRoadInteractions.ts`.
- [x] Updated Blackthorn Gym 2F to all 6 original boulders at `(8,2)`, `(2,3)`, `(6,16)`, `(3,3)`, `(6,1)`, `(8,14)` in `src/world/npcs/mahoganyToIndigoNpcs.ts` matching `.pokecrystal-ref/maps/BlackthornGym2F.asm`.
- [ ] `tests/world/playthroughMortyToClair.test.ts` still fails at the Chuck battle step because pushing `cianwood_gym_boulder_3` once from `(4,7)` to `(4,6)` still blocks the 1-tile corridor; full multi-step boulder pushing and save-load unstuck check inside Cianwood Gym remain to be completed and verified. (Blackthorn Gym 2F boulder push & StoneTable puzzle fixed and verified 2026-12-25.)
- [ ] `ARCHITECTURE.md` test counts and live browser check of both gyms have not been performed.

## Lucky Number and Trainer House, 2026-12-24
- [ ] The Lucky Number man does not walk to the PC and back (`RadioTower1FLuckyNumberManGoToPCMovement`); the place jingles are one stand-in sound.
- [x] The Lucky Channel radio broadcast (`LuckyNumberShow1`, `engine/pokegear/radio.asm`) is built (`src/world/radio/radioShows.ts:luckyShow`), matching `LC_Text1`–`LC_Text11` and the 1/256 `LC_DragText1`/`LC_DragText2` lines in `scripts/pokecrystal_raw/data__text__common_1.asm` (verified through the Pokégear in `tests/world/radioBroadcasts.test.ts` 49/49, 2026-12-25).
- [ ] Gift and trade OT numbers are looked up by OT name for the Lucky Number. Kyle's Onix has no OT name here, so it counts with the player's ID (original 48926). Goldenrod's Machop is stored as `25740` (pinned by `tests/bugfixes/githubIssues27Through34.test.ts`); the original is `37460` (`data/events/npc_trades.asm`).
- [ ] Trainer House: CAL2 (Mystery Gift) cannot happen. CAL's team uses this game's level-up moves and default stats, not the original trainer DVs.
- [ ] The `radio_tower_1f` `PP_UP` allow-list line in `tests/world/giveitemMapScriptParity.test.ts` is now stale.
- [ ] Extra to confirm: the Stadium's "Viridian Trainer House Ace" (`StadiumArenaManager.ts`) is kept.
- [ ] Live browser check of both features has not been performed.

## `main.ts` headroom, 2026-12-24
- [ ] The HUD options `onMuteToggle`, `onSpeedCycle` (by button), `onPartyOpen`, `onBagOpen`, `onMartOpen` and `onSaveGame` are passed in, but `OverworldHUDTemplate.ts` has no speed, mute, Party, Bag, Mart or Save button (speed still works with Shift). Moved unchanged.
- [ ] Live browser check of the moved boot wiring has not been performed.

## Playthrough check: Blackthorn to the Hall of Fame, 2026-12-24
- [x] **Fixed: Clair could not be reached.** Blackthorn Gym 1F never got the original bridges when boulders fell (`BlackthornGym1FBouldersCallback`). Added `src/world/blackthornGymBridges.ts` and the tile `in_elite_four_room_44_45_46_47.png`.
- [x] **Fixed: the only path over the bridges was a trapdoor.** The 1F warps at (2,6), (7,7), (7,6) are where you land from a 2F hole; in the original they are plain floor and never fire. Removed from `blackthorn_gym_1f.json` and the generator.
- [x] **Fixed: warps preloaded tiles before story tile changes**, which would leave the new bridge tile unloaded.
- [ ] Missing gate: the Underground switches open nothing; the walk to the warehouse never needs one. The original opens and shuts doors with them (`changeblock`s in `maps__GoldenrodUndergroundSwitchRoomEntrances.asm`).
- [ ] Missing gate: Tohjo Falls is crossed with SURF alone; the original needs WATERFALL (HM07 and the RISINGBADGE). HM07 can be obtained but the route never asks for it.
- [x] **Fixed (2026-12-25):** Blackthorn Gym 2F boulders now push 1 tile at a time (`handleBlackthornGymBoulderDrop`), only boulders 1–3 fall into their `StoneTable` holes (`(8,3)`, `(2,5)`, `(8,7)`), and boulders 4–6 never vanish and reset on leaving 2F (`tests/world/playthroughBlackthornToHallOfFame.test.ts`, `tests/world/blackthornGymAndDragonDen.test.ts`). Live browser check not run.
- [x] **Fixed (2026-12-25):** Removed the 3 non-original solid boulder objects from 1F (`mahoganyToIndigoNpcs.ts`, `npcStoryVisibility.ts`, `tests/world/originalMapEventsBaseline.json`).
- [x] **Fixed (2026-12-25):** Blackthorn Gym stairs at `(1,7)` on both floors and 2F holes at `(8,3)` and `(8,7)` now trigger from every reachable adjacent side (`MapClassificationAndWarpRules.ts`).
- [x] **Fixed (2026-12-25):** Route 36 Suicune moved from `(35,9)` to original `maps__Route36.asm` `(21,6)` with trigger tiles `(20,7)` and `(22,7)` (`goldenrodBuildingsAndParkNpcs.ts`, `OverworldTickerCoordinator.ts`, `SuicuneAndBeastsCutscenes.ts`, `tests/world/route36SuicuneAndPokemonIvs.test.ts`), leaving Sudowoodo alone at `(35,9)`. Live browser check not run.
- [x] **Fixed (2026-12-25):** Per-Pokémon `ivs` are now used in `PokemonExpAndBadgeScaling.levelStats` (defaulting missing IVs to `15`) and in `DayCareManager.onStepTaken` (when `statExp` or `ivs` is set), matching `EvolutionManager.calculateStats` and `useVitamin` (`tests/world/route36SuicuneAndPokemonIvs.test.ts`). Live browser check not run.
- [ ] The test harness files item balls differently from the game (`hm_waterfall` becomes `HM_WATERFALL`); the new replay uses the game's own function, the older replays do not.
- [ ] The new replay seeds the end state of the Morty-to-Clair replay (same beaten trainers; no visit markers, trap flags, items or balls) instead of running it, forces battle wins, and has not been played in a live browser.
