# Single unbroken run: New Game to Red (2027-01-01)

Command (after `npm run build`, no `--resume`): `node scripts/browser-playthrough.cjs --out test-results/playthrough-single`

**Result: PASS.** One run from the title screen (New Game) to defeating Red on Mt. Silver. 100 stages passed, 0 failed, no page errors. Total time **2492.4 s (41.5 min)**. Real key events in headless Chrome; the script's documented save-boost checkpoints (scripts/playthrough-workarounds.cjs) were used between badges. No game code was changed.

Fixes needed in this task: none. The run passed as-is (the Rocket Hideout exit-direction fix from task 441 held, and the Vermilion Gym stage that timed out in 441's resumed run passed in 41.7 s and 17.6 s).

## Stage times

| # | Stage | Time (s) |
|---|-------|----------|
| 1 | boot: game reports a completed boot | 5.2 |
| 2 | title: New Game starts the intro | 2.4 |
| 3 | intro: welcome, Pokémon reveal, gender, name, clock, shrink warp | 6.2 |
| 4 | bedroom: the overworld is drawn after the intro | 1.6 |
| 5 | house: walk to the stairs and go down to Player's House | 0.7 |
| 6 | New Bark Town: leave the house by the front door | 1.3 |
| 7 | Professor Elm's lab: enter Elm's lab | 1.4 |
| 8 | starter chosen (Elm's lab): pick Cyndaquil | 10.4 |
| 9 | Route 29: leave Elm's lab and walk west onto Route 29 | 2.9 |
| 10 | Cherrygrove City: cross Route 29 west into Cherrygrove City | 6.4 |
| 11 | Route 30: walk north out of Cherrygrove City onto Route 30 | 2.1 |
| 12 | Mr. Pokémon's House: take Route 30 east fork and get the Mystery Egg | 6.4 |
| 13 | Elm's Lab (Egg delivered): return via Cherrygrove rival battle and deliver the Egg | 29.6 |
| 14 | Route 31: return north past the cleared Route 30 west fork onto Route 31 | 30.8 |
| 15 | Violet City: cross Route 31 west through the gate into Violet City | 6.6 |
| 16 | Sprout Tower: climb to 3F, battle Elder Li, and return to Violet City | 52.0 |
| 17 | Zephyr Badge: enter Violet Gym and defeat Falkner | 12.2 |
| 18 | Violet City: get the Togepi Egg | 6.4 |
| 19 | Route 32: walk south to Union Cave | 18.6 |
| 20 | Azalea Town: cross Union Cave 1F and Route 33 west into Azalea Town | 15.2 |
| 21 | Slowpoke Well: visit Kurt and defeat Executive Proton | 39.9 |
| 22 | Hive Badge: enter Azalea Gym and defeat Bugsy | 22.4 |
| 23 | Ilex Forest: beat Rival, herd Farfetch'd, get HM01 Cut, and cut the tree | 39.8 |
| 24 | Goldenrod City: walk north up Route 34 into Goldenrod City | 22.8 |
| 25 | Plain Badge: enter Goldenrod Gym and defeat Whitney | 35.0 |
| 26 | Radio Card: leave the gym and pass the Goldenrod Radio Tower quiz | 11.8 |
| 27 | SquirtBottle: the Goldenrod Flower Shop florist lends it after the Plain Badge | 5.4 |
| 28 | Route 35 and National Park: walk through the gate, the park and out to Route 36 | 24.7 |
| 29 | Route 36: wake Sudowoodo with the SquirtBottle and win the battle | 10.2 |
| 30 | Ecruteak City: walk north over Route 36 and Route 37 | 2.8 |
| 31 | Burned Tower: beat the rival, fall to B1F, see the beasts released | 35.7 |
| 32 | Fog Badge: cross the invisible floor and defeat Morty | 34.5 |
| 33 | Surf: beat the five Kimono Girls in the Ecruteak Dance Theater and receive HM03 | 32.0 |
| 34 | Route 38 and 39: walk west past the Ecruteak gate and Moomoo Farm | 12.9 |
| 35 | Olivine City: visit the Moomoo Farm house and barn, walk south and meet the rival | 16.2 |
| 36 | Olivine Lighthouse: climb from the ground floor to the 4th floor | 34.3 |
| 37 | Lighthouse top: reach Jasmine and learn Amphy is sick | 7.0 |
| 38 | Strength: get HM04 from the sailor in the Olivine Café | 35.5 |
| 39 | Cianwood City: leave the Lighthouse and Surf across Route 40 and 41 | 20.9 |
| 40 | SecretPotion: land in Cianwood and get it from the Pharmacy | 17.5 |
| 41 | Storm Badge: push the Cianwood Gym boulders aside with Strength | 16.9 |
| 42 | Storm Badge: defeat Chuck in the Cianwood Gym | 11.3 |
| 43 | Olivine City: Surf back across Route 41 and 40 | 25.2 |
| 44 | Mineral Badge: cure Amphy at the top of the Lighthouse, then defeat Jasmine | 17.7 |
| 45 | Mineral Badge: defeat Jasmine in the Olivine Gym | 33.6 |
| 46 | Ecruteak City: walk back from Olivine over Route 39 and 38 | 27.8 |
| 47 | Route 42: cross the west half, then Mt. Mortar to the east half | 15.7 |
| 48 | Mahogany Town: walk east along Route 42 | 5.3 |
| 49 | Lake of Rage: through the Mahogany gate and up Route 43 | 26.2 |
| 50 | Lake of Rage: Surf out, calm the Red Gyarados and take the Red Scale | 7.0 |
| 51 | Lake of Rage: hear Lance and agree to help | 1.9 |
| 52 | Mahogany Mart: Lance uncovers the staircase | 15.0 |
| 53 | Rocket Hideout B1F: down the stairs, switch off the cameras, reach the B2F stairs | 37.4 |
| 54 | Rocket Hideout B3F: get the two passwords from the grunts | 27.2 |
| 55 | Rocket Hideout B3F: open the office door, beat Petrel, hear the Murkrow | 17.3 |
| 56 | Rocket Hideout B2F: open the transmitter door and beat Ariana | 21.3 |
| 57 | Rocket Hideout B2F: free the three Electrodes and receive HM06 | 13.3 |
| 58 | Mahogany Gym: cross the ice floor and beat Pryce for the Glacier Badge | 29.1 |
| 59 | Goldenrod City: return from Mahogany via Mt. Mortar and Ecruteak | 50.1 |
| 60 | Radio Tower infiltration: disguise, bluff 1F guard, beat Rival on 2F and Petrel on 5F | 31.6 |
| 61 | Goldenrod Underground: defeat Rival, flip switches 3-2-1, rescue real Director for Card Key | 67.8 |
| 62 | Radio Tower liberation: open 3F shutter, beat Proton/Ariana/Archer and receive Clear Bell | 37.0 |
| 63 | Route 44 and Ice Path 1F: return east, cross Route 44 and collect HM07 Waterfall | 70.6 |
| 64 | Ice Path: descend all floors with boulders and exit to Blackthorn City | 17.5 |
| 65 | Blackthorn Gym: push 2F boulders to lay lava bridges and defeat Clair | 58.5 |
| 66 | Dragon's Den and Shrine: Surf to the Elder, earn the Rising Badge and TM24 | 23.3 |
| 67 | Leave Dragon's Den: Blackthorn, Route 45, Route 46, Route 29 to New Bark Town | 46.3 |
| 68 | Route 27 west and Tohjo Falls: surf from New Bark Town through Tohjo Falls | 12.5 |
| 69 | Route 27 east: surf east channel and cross into Route 26 | 27.6 |
| 70 | Route 26: walk north to the Victory Road Gate | 31.6 |
| 71 | Victory Road: pass the 8-badge gate, beat Silver, reach the Indigo Plateau | 41.7 |
| 72 | Elite Four: Will | 20.2 |
| 73 | Elite Four: Koga | 18.6 |
| 74 | Elite Four: Bruno | 18.2 |
| 75 | Elite Four: Karen | 18.6 |
| 76 | Champion Lance and the Hall of Fame | 31.5 |
| 77 | S.S. Aqua 1: reach Olivine Port with the S.S. Ticket | 54.5 |
| 78 | S.S. Aqua 2: sailor, ship, cabin bed, arrive in Vermilion | 41.4 |
| 79 | Vermilion Gym: Cut tree and trash-can switches | 41.7 |
| 80 | Vermilion Gym: Lt. Surge | 17.6 |
| 81 | Saffron Gym: warp pads and Sabrina | 41.1 |
| 82 | Celadon Gym: Erika | 47.1 |
| 83 | Cerulean: Power Plant manager | 53.1 |
| 84 | Cerulean: Route 24 grunt and Machine Part | 48.0 |
| 85 | Cerulean: restore Power Plant and meet Misty on Route 25 | 74.2 |
| 86 | Cerulean Gym: Misty | 33.3 |
| 87 | Kanto 2: ensure Power Plant generator is restored | 0.0 |
| 88 | Kanto 2: Lavender Radio Tower EXPN Card | 31.8 |
| 89 | Kanto 2: wake and defeat Snorlax with the Poké Flute channel | 25.8 |
| 90 | Kanto 2: Pewter Gym (Brock) | 44.5 |
| 91 | Kanto 2: return to Vermilion City (via Diglett's Cave) | 13.3 |
| 92 | Kanto 2: reach Fuchsia City (Routes 11-15) | 82.3 |
| 93 | Kanto 2: Fuchsia Gym (Janine) | 25.1 |
| 94 | Kanto 2: Route 19/20 Surf to Seafoam Gym (Blaine) | 25.0 |
| 95 | Kanto 2: Cinnabar Island (meet Blue) | 11.8 |
| 96 | Kanto 2: Viridian Gym (Blue) | 44.1 |
| 97 | Kanto 2: Oak permit for Mt. Silver (all 16 badges) | 17.1 |
| 98 | Mt. Silver: Route 28 | 21.1 |
| 99 | Mt. Silver: caves to summit | 15.8 |
| 100 | Mt. Silver: defeat Red | 29.6 |
