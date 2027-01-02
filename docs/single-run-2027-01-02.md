# New-Game-to-Red Single Run — 2027-01-02

## Summary

- **Result:** **PASS — Beat Red** (`Mt. Silver: defeat Red`)
- **Exit code:** `0`
- **Stages:** `100` passed, `0` failed (none exceeded 120 s)
- **Page errors:** `0` (`PLAYTHROUGH: no page errors`)
- **Total time:** `2532.0 s` (42 min 12 s)
- **Command:** `node scripts/browser-playthrough.cjs > /tmp/run.log 2>&1` (run unsandboxed so headless Chrome could reach the local `vite preview` server on `127.0.0.1`; the first sandboxed attempt failed immediately at `boot` with `net::ERR_ACCESS_DENIED at http://127.0.0.1:60270/`)
- **Screenshots / artifacts:** `147` files in `test-results/playthrough/` (including milestone PNGs and stage progress saves)
- **Game / script fixes needed:** None (run completed end-to-end without stopping)

## Stages Reached and Time per Stage

| # | Status | Time (s) | Stage |
|---:|:-------|---------:|:------|
| 1 | ok | 4.9 | boot: game reports a completed boot |
| 2 | ok | 2.4 | title: New Game starts the intro |
| 3 | ok | 6.1 | intro: welcome, Pokémon reveal, gender, name, clock, shrink warp |
| 4 | ok | 1.6 | bedroom: the overworld is drawn after the intro |
| 5 | ok | 0.7 | house: walk to the stairs and go down to Player's House |
| 6 | ok | 1.2 | New Bark Town: leave the house by the front door |
| 7 | ok | 1.3 | Professor Elm's lab: enter Elm's lab |
| 8 | ok | 10.3 | starter chosen (Elm's lab): pick Cyndaquil |
| 9 | ok | 2.8 | Route 29: leave Elm's lab and walk west onto Route 29 |
| 10 | ok | 6.2 | Cherrygrove City: cross Route 29 west into Cherrygrove City |
| 11 | ok | 2.4 | Route 30: walk north out of Cherrygrove City onto Route 30 |
| 12 | ok | 6.3 | Mr. Pokémon's House: take Route 30 east fork and get the Mystery Egg |
| 13 | ok | 29.3 | Elm's Lab (Egg delivered): return via Cherrygrove rival battle and deliver the Egg |
| 14 | ok | 28.8 | Route 31: return north past the cleared Route 30 west fork onto Route 31 |
| 15 | ok | 6.1 | Violet City: cross Route 31 west through the gate into Violet City |
| 16 | ok | 53.1 | Sprout Tower: climb to 3F, battle Elder Li, and return to Violet City |
| 17 | ok | 12.6 | Zephyr Badge: enter Violet Gym and defeat Falkner |
| 18 | ok | 6.4 | Violet City: get the Togepi Egg |
| 19 | ok | 20.0 | Route 32: walk south to Union Cave |
| 20 | ok | 16.4 | Azalea Town: cross Union Cave 1F and Route 33 west into Azalea Town |
| 21 | ok | 38.8 | Slowpoke Well: visit Kurt and defeat Executive Proton |
| 22 | ok | 23.4 | Hive Badge: enter Azalea Gym and defeat Bugsy |
| 23 | ok | 32.3 | Ilex Forest: beat Rival, herd Farfetch'd, get HM01 Cut, and cut the tree |
| 24 | ok | 22.6 | Goldenrod City: walk north up Route 34 into Goldenrod City |
| 25 | ok | 32.0 | Plain Badge: enter Goldenrod Gym and defeat Whitney |
| 26 | ok | 11.6 | Radio Card: leave the gym and pass the Goldenrod Radio Tower quiz |
| 27 | ok | 5.4 | SquirtBottle: the Goldenrod Flower Shop florist lends it after the Plain Badge |
| 28 | ok | 23.3 | Route 35 and National Park: walk through the gate, the park and out to Route 36 |
| 29 | ok | 10.5 | Route 36: wake Sudowoodo with the SquirtBottle and win the battle |
| 30 | ok | 2.7 | Ecruteak City: walk north over Route 36 and Route 37 |
| 31 | ok | 28.8 | Burned Tower: beat the rival, fall to B1F, see the beasts released |
| 32 | ok | 31.6 | Fog Badge: cross the invisible floor and defeat Morty |
| 33 | ok | 31.1 | Surf: beat the five Kimono Girls in the Ecruteak Dance Theater and receive HM03 |
| 34 | ok | 13.2 | Route 38 and 39: walk west past the Ecruteak gate and Moomoo Farm |
| 35 | ok | 16.0 | Olivine City: visit the Moomoo Farm house and barn, walk south and meet the rival |
| 36 | ok | 33.1 | Olivine Lighthouse: climb from the ground floor to the 4th floor |
| 37 | ok | 7.4 | Lighthouse top: reach Jasmine and learn Amphy is sick |
| 38 | ok | 35.5 | Strength: get HM04 from the sailor in the Olivine Café |
| 39 | ok | 18.4 | Cianwood City: leave the Lighthouse and Surf across Route 40 and 41 |
| 40 | ok | 14.3 | SecretPotion: land in Cianwood and get it from the Pharmacy |
| 41 | ok | 15.7 | Storm Badge: push the Cianwood Gym boulders aside with Strength |
| 42 | ok | 10.5 | Storm Badge: defeat Chuck in the Cianwood Gym |
| 43 | ok | 19.5 | Olivine City: Surf back across Route 41 and 40 |
| 44 | ok | 17.2 | Mineral Badge: cure Amphy at the top of the Lighthouse, then defeat Jasmine |
| 45 | ok | 32.9 | Mineral Badge: defeat Jasmine in the Olivine Gym |
| 46 | ok | 27.7 | Ecruteak City: walk back from Olivine over Route 39 and 38 |
| 47 | ok | 15.4 | Route 42: cross the west half, then Mt. Mortar to the east half |
| 48 | ok | 5.0 | Mahogany Town: walk east along Route 42 |
| 49 | ok | 23.5 | Lake of Rage: through the Mahogany gate and up Route 43 |
| 50 | ok | 7.0 | Lake of Rage: Surf out, calm the Red Gyarados and take the Red Scale |
| 51 | ok | 1.8 | Lake of Rage: hear Lance and agree to help |
| 52 | ok | 14.3 | Mahogany Mart: Lance uncovers the staircase |
| 53 | ok | 35.7 | Rocket Hideout B1F: down the stairs, switch off the cameras, reach the B2F stairs |
| 54 | ok | 21.1 | Rocket Hideout B3F: get the two passwords from the grunts |
| 55 | ok | 16.8 | Rocket Hideout B3F: open the office door, beat Petrel, hear the Murkrow |
| 56 | ok | 21.0 | Rocket Hideout B2F: open the transmitter door and beat Ariana |
| 57 | ok | 11.4 | Rocket Hideout B2F: free the three Electrodes and receive HM06 |
| 58 | ok | 30.7 | Mahogany Gym: cross the ice floor and beat Pryce for the Glacier Badge |
| 59 | ok | 49.3 | Goldenrod City: return from Mahogany via Mt. Mortar and Ecruteak |
| 60 | ok | 31.3 | Radio Tower infiltration: disguise, bluff 1F guard, beat Rival on 2F and Petrel on 5F |
| 61 | ok | 67.3 | Goldenrod Underground: defeat Rival, flip switches 3-2-1, rescue real Director for Card Key |
| 62 | ok | 36.9 | Radio Tower liberation: open 3F shutter, beat Proton/Ariana/Archer and receive Clear Bell |
| 63 | ok | 73.3 | Route 44 and Ice Path 1F: return east, cross Route 44 and collect HM07 Waterfall |
| 64 | ok | 15.8 | Ice Path: descend all floors with boulders and exit to Blackthorn City |
| 65 | ok | 59.1 | Blackthorn Gym: push 2F boulders to lay lava bridges and defeat Clair |
| 66 | ok | 24.2 | Dragon's Den and Shrine: Surf to the Elder, earn the Rising Badge and TM24 |
| 67 | ok | 48.7 | Leave Dragon's Den: Blackthorn, Route 45, Route 46, Route 29 to New Bark Town |
| 68 | ok | 16.8 | Route 27 west and Tohjo Falls: surf from New Bark Town through Tohjo Falls |
| 69 | ok | 27.9 | Route 27 east: surf east channel and cross into Route 26 |
| 70 | ok | 35.4 | Route 26: walk north to the Victory Road Gate |
| 71 | ok | 42.5 | Victory Road: pass the 8-badge gate, beat Silver, reach the Indigo Plateau |
| 72 | ok | 21.2 | Elite Four: Will |
| 73 | ok | 19.7 | Elite Four: Koga |
| 74 | ok | 18.9 | Elite Four: Bruno |
| 75 | ok | 19.8 | Elite Four: Karen |
| 76 | ok | 30.4 | Champion Lance and the Hall of Fame |
| 77 | ok | 54.4 | S.S. Aqua 1: reach Olivine Port with the S.S. Ticket |
| 78 | ok | 45.1 | S.S. Aqua 2: sailor, ship, cabin bed, arrive in Vermilion |
| 79 | ok | 93.4 | Vermilion Gym: Cut tree and trash-can switches |
| 80 | ok | 18.2 | Vermilion Gym: Lt. Surge |
| 81 | ok | 42.2 | Saffron Gym: warp pads and Sabrina |
| 82 | ok | 47.1 | Celadon Gym: Erika |
| 83 | ok | 58.4 | Cerulean: Power Plant manager |
| 84 | ok | 47.3 | Cerulean: Route 24 grunt and Machine Part |
| 85 | ok | 76.4 | Cerulean: restore Power Plant and meet Misty on Route 25 |
| 86 | ok | 31.3 | Cerulean Gym: Misty |
| 87 | ok | 0.0 | Kanto 2: ensure Power Plant generator is restored |
| 88 | ok | 34.9 | Kanto 2: Lavender Radio Tower EXPN Card |
| 89 | ok | 25.3 | Kanto 2: wake and defeat Snorlax with the Poké Flute channel |
| 90 | ok | 42.9 | Kanto 2: Pewter Gym (Brock) |
| 91 | ok | 13.5 | Kanto 2: return to Vermilion City (via Diglett's Cave) |
| 92 | ok | 85.3 | Kanto 2: reach Fuchsia City (Routes 11-15) |
| 93 | ok | 24.7 | Kanto 2: Fuchsia Gym (Janine) |
| 94 | ok | 26.2 | Kanto 2: Route 19/20 Surf to Seafoam Gym (Blaine) |
| 95 | ok | 10.7 | Kanto 2: Cinnabar Island (meet Blue) |
| 96 | ok | 42.8 | Kanto 2: Viridian Gym (Blue) |
| 97 | ok | 16.8 | Kanto 2: Oak permit for Mt. Silver (all 16 badges) |
| 98 | ok | 20.8 | Mt. Silver: Route 28 |
| 99 | ok | 15.2 | Mt. Silver: caves to summit |
| 100 | ok | 41.3 | Mt. Silver: defeat Red |

## Non-Fatal Log Lines & Playthrough Workarounds

### Non-fatal warnings / diagnostic lines
- `PLAYTHROUGH: [burned_tower_1f] arrival=(9,15) dir=UP blocked=[15,4 9,14 14,14 8,9] planLen=38 firstSteps=[LEFT,UP,LEFT,LEFT,LEFT,UP,UP,LEFT]`
- `Victory Road 1F warp (1,49): no BFS path on victory_road from (1,35) to Victory Road 1F warp (1,49) (blocked NPCs: 18,13 3,28 12,48 18,29 15,48 7,38)`
- `Victory Road 2F warp (13,31): no BFS path on victory_road from (13,17) to Victory Road 2F warp (13,31) (blocked NPCs: 18,13 3,28 12,48 18,29 15,48 7,38)`
  - Note: both Victory Road warnings were recovered by the script, and `Victory Road: pass the 8-badge gate, beat Silver, reach the Indigo Plateau` passed in `42.5 s`.

### Playthrough workarounds executed (save reloads via `scripts/playthrough-workarounds.cjs`)
- Party level/heal checkpoints:
  - `post_starter`: Lv.5 -> 20 (`elms_lab`)
  - `zephyr_badge`: Lv.20 -> 25 (`violet_city`)
  - `hive_badge`: Lv.25 -> 32 (`azalea_town`)
  - `plain_badge`: Lv.32 -> 38 (`goldenrod_city`)
  - `fog_badge`: Lv.38 -> 44 (`ecruteak_city`)
  - `storm_badge`: Lv.45 -> 50 (`cianwood_city`)
  - `mineral_badge`: Lv.50 -> 56 (`olivine_lighthouse_6f`)
  - `glacier_badge`: Lv.56 -> 62 (`mahogany_town`)
  - `rising_badge`: Lv.62 -> 70 (`goldenrod_city`)
  - `elite_four`: Lv.70 -> 80 (`blackthorn_gym_1f`, plus heal/reloads at `victory_road`, `indigo_plateau_poke_center`, `wills_room`, `kogas_room`, `brunos_room`, `karens_room`)
  - `kanto_badges`: Lv.80 -> 88 (`new_bark_town`, plus heal/reloads at `fast_ship_1f`, `vermilion_gym`, `saffron_gym`, `celadon_gym`, `power_plant`, `cerulean_gym`, `lavender_radio_tower_1f`, `pewter_gym`, `fuchsia_gym`, `seafoam_gym`, `viridian_gym`)
  - `red`: Lv.88 -> 100 (`silver_cave_room_3`)
- HM teach / surf state reloads:
  - `teach:hm03-surf` (`dance_theater`)
  - `teach:hm04-strength` (`olivine_cafe`)
  - `teach:resume-surf` & `teach:resume-strength` (`olivine_gym`, `mahogany_gym`)
  - `teach:resume-whirlpool` (`blackthorn_city`)
  - `dismount-surf-cerulean-gym` (`cerulean_gym`)

## Slowest Stages (Top 5)

1. `Vermilion Gym: Cut tree and trash-can switches` — `93.4 s`
2. `Kanto 2: reach Fuchsia City (Routes 11-15)` — `85.3 s`
3. `Cerulean: restore Power Plant and meet Misty on Route 25` — `76.4 s`
4. `Route 44 and Ice Path 1F: return east, cross Route 44 and collect HM07 Waterfall` — `73.3 s`
5. `Goldenrod Underground: defeat Rival, flip switches 3-2-1, rescue real Director for Card Key` — `67.3 s`
