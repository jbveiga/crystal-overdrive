# Extras to confirm

Every item, person, sign, event, or feature that Crystal Overdrive has and the original Pokémon Crystal (`scripts/pokecrystal_raw/` / `.pokecrystal-ref/`) does not at that spot (or does differently).

- All entries were verified against the current code and data on 2026-12-25.
- **Decided 2026-12-26 (removed from the game):** rows 1, 2, 5, 6, 125 and 127 below (Game Corner pay-for-coins offer, Goldenrod Director's Poké Flute channel, Stadium "Viridian Trainer House Ace", Giovanni's Master Ball, Victory Road boulders (4,28) and (16,33)). Everything else stays; nothing else is removed unless you say so.
- **Decided 2026-12-29 (removed from the game):** rows 23 and 24 below (Violet City south-exit Route 32 blocking attendants at (14,33) and (15,33)), plus rows 21, 63–68, 70, 73, and 77 (all remaining non-original attendants: Violet City side Miracle Seed attendant and Goldenrod Dept. Store / Elevator / Roof / Warehouse elevator attendants). Route 32 is open from the start as in `maps__VioletCity.asm`; the Miracle Seed is now given by `route_32_cooltrainer_m_19_8` as in `maps__Route32.asm`; the Dept. Store elevator runs via the elevator panel `bg_event` as in `maps__GoldenrodDeptStoreElevator.asm`.
- **Decided 2026-12-29 (Silver / Ariana / Archer made as original):** rows 80, 83, 84, 91, 117, and 126 below. Radio Tower 2F Rival Silver removed (original Goldenrod rival battle is in Underground Switch Room); Radio Tower 3F Ariana & Archer moved to Radio Tower 5F `(17,2) LEFT` and `(13,5) LEFT` (`maps__RadioTower5F.asm:441-442`); Burned Tower 1F Silver confirmed at original `(8,9) LEFT`; Team Rocket Base B2F Ariana moved to `(20,16) UP` (`maps__TeamRocketBaseB2F.asm:957`); Victory Road Silver moved to `(18,13) UP` (`maps__VictoryRoad.asm:263`).
- **Decided 2026-12-30 (Mahogany Town & Mart made as original):** rows 110 and 111 below removed (`mahogany_town_rocket_1` at `(11,8)` and `mahogany_mart_rocket` at `(3,3)`). Mahogany Mart door `(11,7)` is open from the start; town NPC sprites/dialogue aligned with `maps__MahoganyTown.asm` and `maps__MahoganyMart1F.asm`.
- Grouped by area. Each row describes **what the player sees** and **where**, in plain language.
- Where a person or object exists in the original but stands on a different tile here, the **Note** column marks it as *(moved)* so you can tell genuine additions apart from position differences.

---

## Gameplay features, shops & rewards (not in the original)

| # | Area / Where | What the player sees | Note |
|---|---|---|---|
| 1 | Goldenrod Game Corner (prize counter) | When you do not have enough coins for a prize Pokémon, the clerk offers to let you pay ¥10 per missing coin (YES/NO prompt, NO by default). | Added convenience (`GoldenrodExpansionInteractions.ts`). |
| 2 | Goldenrod Radio Tower 5F (Director) | The Director says he programmed your Pokégear Radio Card with the **Poké Flute channel at frequency 20.0**. | In the original, that station is unlocked by the EXPN Card from Lavender Radio Tower in Kanto (`GoldenrodTakeoverInteractions.ts`). |
| 3 | Pokégear / Town Map | A **Roamer Radar** panel under the radio/map view showing where roaming beasts are. | Added UI feature (`TownMapStylesAndInspectorRenderer.ts`). |
| 4 | Poké Marts (most towns & Goldenrod 2F–5F) | Below each shop's original stock list, the shared catalog items (Potions, status heals, Revive, Repels, badge-gated Poké Balls) are still offered for sale—including Poké Balls in Cherrygrove before the Egg delivery and Headbutt/Rock Smash on Goldenrod 5F before those gifts. | Added convenience (`PokeMartRenderer.ts`, `MartStockSection.ts`). |
| 5 | Battle Stadium / Settings cups | A **"Viridian Trainer House Ace"** opponent is available in the Stadium arena roster. | Added opponent (`StadiumArenaManager.ts`). |
| 6 | Tohjo Falls (Celebi time-travel scene) | After defeating **Giovanni** in the waterfall memory scene, he hands you a **Master Ball**. | HGSS-style event, not in original Crystal (`FieldObstacleDispatcher.ts`). |

---

## Early Johto (New Bark Town, Routes 29–31, Violet City, Sprout/Union area)

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 7 | Player's House 2F (4, 2) | A readable Nintendo 64: *"A Nintendo 64! Stars dot the sky as two boys ride on a train… Better get rolling soon!"* | Extra readable object (original has the N64 as a decoration). |
| 8 | Elm's Lab (6, 3) | A readable spot for **Cyndaquil**: *"It's CYNDAQUIL, a FIRE POKéMON!"* | Sign/action; in the original the Poké Ball is an object event. |
| 9 | Elm's Lab (7, 3) | A readable spot for **Totodile**: *"It's TOTODILE, a WATER POKéMON!"* | Sign/action; in the original the Poké Ball is an object event. |
| 10 | Elm's Lab (8, 3) | A readable spot for **Chikorita**: *"It's CHIKORITA, a GRASS POKéMON!"* | Sign/action; in the original the Poké Ball is an object event. |
| 11 | Cherrygrove Pokémon Center (9, 1) | A readable PC: *"Accessed BILL'S PC! POKéMON Storage System is online and synced."* | Extra PC sign interaction. |
| 12 | Route 29 (12, 2) | A readable fruit-tree sign saying a **PSNCureBerry** is growing on the branches. | Extra sign on top of the fruit tree. |
| 13 | Route 29 (26, 2) | A **Gate Officer** warning that the mountain path north to Route 46 is steep and rugged. | Extra NPC. |
| 14 | Route 29 (28, 6) | **Youngster Joey** standing on Route 29 talking about his Rattata. | Extra NPC (original Joey is on Route 30). |
| 15 | Route 30 (5, 39) | A readable fruit-tree sign saying a **Berry** is growing on the branches. | Extra sign on top of the fruit tree. |
| 16 | Route 30 (11, 5) | A readable fruit-tree sign saying a **PSNCureBerry** is growing on the branches. | Extra sign on top of the fruit tree. |
| 17 | Route 30 (11, 40) | A wandering **Cooltrainer** girl pointing the way to Mr. Pokémon's house and Route 31. | Extra NPC. |
| 18 | Route 31 (16, 7) | A readable fruit-tree sign saying a **Bitter Berry** is growing on the branches. | Extra sign on top of the fruit tree. |
| 19 | Route 31 (28, 9) | A wandering boy (**Kenya Deliverer**) talking about catching a Pokémon in Dark Cave to challenge Falkner. | Extra NPC. |
| 20 | Mr. Pokémon's House (5, 3) | **Prof. Oak** greeting you and talking about your starter. | *(moved)* Original Oak is at (6, 5). |
| 21 | Violet City (12, 31) | ~~A Route 32 **Attendant** standing beside the road who reminds you to get the Zephyr Badge and Mystery Egg and hands out the **Miracle Seed**.~~ | **REMOVED 2026-12-29.** Miracle Seed restored on the original giver `route_32_cooltrainer_m_19_8` (`maps__Route32.asm`, sets both `EVENT_GOT_MIRACLE_SEED_IN_ROUTE_32` and legacy `received_miracle_seed`). |
| 22 | Violet City (14, 20) | A wandering **Violet Lass** talking about ghosts in Sprout Tower at night. | Extra NPC. |
| 23 | Violet City (14, 33) | ~~A Route 32 **Attendant** blocking the south exit before you are ready.~~ | **REMOVED 2026-12-29.** |
| 24 | Violet City (15, 33) | ~~A Route 32 **Attendant** blocking the south exit before you are ready.~~ | **REMOVED 2026-12-29.** |
| 25 | Violet City (26, 25) | A **Bird Fan** comparing Pidgey and Spearow. | Extra NPC. |
| 26 | Violet City (37, 14) | A sign/spot saying *"You found a hidden HYPER POTION!"* | Extra hidden-item sign text. |
| 27 | Earl's Pokémon Academy (5, 5) | A **Student** girl giving a tip that Electric and Rock beat Flying-types. | Extra NPC. |
| 28 | Violet Mart (3, 1) | A readable shelf: *"A clean shelf stacked with Potions, Antidotes, and Poké Balls."* | Extra readable sign. |
| 29 | Violet Mart (4, 1) | A readable shelf: *"A clean shelf stacked with Potions, Antidotes, and Poké Balls."* | Extra readable sign. |
| 30 | Violet Nickname House (0, 1) | A readable bookshelf about famous Pokémon nicknames. | Extra readable sign. |
| 31 | Violet Pokémon Center (7, 1) | A readable bookshelf crammed with medical and anatomy journals. | Extra readable sign. |
| 32 | Violet Pokémon Center (9, 1) | A readable PC: *"Accessed BILL'S PC! POKéMON Storage System is online and synced."* | Extra PC sign interaction. |
| 33 | Kyle's House, Violet (0, 1) | A readable shelf of comic books and trade guides. | Extra readable sign. |
| 34 | Kyle's House, Violet (5, 4) | **Kyle's Mom** talking about her son's love of trading Pokémon. | Extra NPC. |
| 35 | Route 32 Pokémon Center (1, 6) | A **Cooltrainer** warning that Union Cave is labyrinthine. | Extra NPC. |
| 36 | Route 32 Pokémon Center (6, 4) | A **Gentleman** mentioning the Old Rod fisherman. | Extra NPC. |
| 37 | Route 32 Pokémon Center (9, 1) | A readable PC: *"Accessed BILL'S PC! POKéMON Storage System is online and synced."* | Extra PC sign interaction. |
| 38 | Union Cave B2F (6, 26) | A **Lapras Enthusiast** girl explaining that Lapras appears on Fridays. | Extra NPC. |

---

## Azalea Town, Slowpoke Well & Ilex Forest

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 39 | Route 33 (13, 11) | A route sign: *"ROUTE 33 / UNION CAVE - AZALEA TOWN"*. | Extra sign. |
| 40 | Azalea Town (9, 6) | **Kurt** talking about Team Rocket at the Slowpoke Well (currently hidden by story visibility rules). | Extra NPC definition (`azalea_kurt`). |
| 41 | Azalea Town (17, 10) | A wandering **Apprentice** talking about charcoal from Ilex Forest. | Extra NPC. |
| 42 | Azalea Pokémon Center (8, 4) | A **Lass** explaining that Kurt crafts Apricorn Balls. | Extra NPC. |
| 43 | Azalea Pokémon Center (9, 1) | A readable PC: *"Accessed BILL'S PC! POKéMON Storage System is online and synced."* | Extra PC sign interaction. |
| 44 | Slowpoke Well B1F (7, 10) | A sign: *"DANGER! Deep underground spring ahead. Lower cavern entrance."* | Extra sign. |
| 45 | Slowpoke Well B1F (17, 14) | A sign: *"SLOWPOKE WELL B1F — Water reservoir for AZALEA TOWN. Watch your step!"* | Extra sign. |
| 46 | Slowpoke Well B2F (3, 2) | A sign: *"SLOWPOKE WELL B2F — Deep subterranean lake. SURF and STRENGTH required..."* | Extra sign. |
| 47 | Slowpoke Well B2F (9, 10) | A sign: *"SUBTERRANEAN LAKE: Pristine waters fed by underground aquifers."* | Extra sign. |
| 48 | Slowpoke Well B2F (15, 6) | A sign: *"DEPTH MARKER: Pristine spring waters flow from Mt. Silver into Azalea."* | Extra sign. |
| 49 | Ilex Forest (7, 23) | A **Lass** talking about the shrine and the mythical forest Pokémon. | Extra NPC. |
| 50 | Ilex Forest (8, 23) | A shrine sign: *"ILEX FOREST SHRINE… It's in honor of the forest's protector: CELEBI!"* | Extra sign. |
| 51 | Ilex Forest (14, 30) | The **Apprentice** asking for help herding Farfetch'd. | *(moved)* Original apprentice is near (14, 31). |
| 52 | Ilex Forest (15, 23) | The escaped **Farfetch'd** you herd back. | Extra/relocated puzzle spot. |
| 53 | Ilex Forest (16, 28) | The **Charcoal Master** who rewards you with HM01 Cut. | *(moved)* Original is in the forest event positions. |

---

## Goldenrod City, Dept. Store, Underground & Radio Tower

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 54 | Goldenrod City (4, 25) | A sign: *"BILL'S HOUSE"*. | Extra sign. |
| 55 | Goldenrod City (12, 9) | A **Fisher** mentioning the Underground tunnel, herb shop, and grooming. | Extra NPC. |
| 56 | Goldenrod City (18, 14) | A **Gentleman** praising Goldenrod City's Dept. Store, Game Corner, and Radio Tower. | Extra NPC. |
| 57 | Goldenrod City (28, 22) | A **Cooltrainer** talking about the Magnet Train to Kanto. | Extra NPC. |
| 58 | Goldenrod City (30, 18) | A wandering **Lass** warning about Whitney's Miltank using Rollout. | Extra NPC. |
| 59 | Goldenrod Pokémon Center (1, 6) | A **Network Clerk** describing global mobile communications. | Extra NPC. |
| 60 | Bill's House, Goldenrod (2, 4) | **Bill** offering the gift Eevee. | *(moved)* Original Bill is on a different tile. |
| 61 | Goldenrod Game Corner (5, 8) | A **Slot Player** boy cheering for 7-7-7 at the machines. | Extra NPC. |
| 62 | Goldenrod Game Corner (14, 6) | A **Prize Clerk** fat man talking about trading coins for TMs and Pokémon. | Extra NPC. |
| 63 | Goldenrod Dept. Store 1F (1, 1) | ~~An **Elevator Attendant** clerk letting you pick a floor.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 64 | Goldenrod Dept. Store 2F (1, 1) | ~~An **Elevator Attendant** clerk letting you pick a floor.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 65 | Goldenrod Dept. Store 3F (1, 1) | ~~An **Elevator Attendant** clerk letting you pick a floor.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 66 | Goldenrod Dept. Store 4F (1, 1) | ~~An **Elevator Attendant** clerk letting you pick a floor.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 67 | Goldenrod Dept. Store 5F (1, 1) | ~~An **Elevator Attendant** clerk letting you pick a floor.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 68 | Goldenrod Dept. Store 6F (1, 1) | ~~An **Elevator Attendant** clerk letting you pick a floor.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 69 | Goldenrod Dept. Store 6F (6, 2) | ~~A **Vending Machine Fan** girl praising Fresh Water, Soda Pop, and Lemonade.~~ | **REMOVED 2026-12-29.** Not an original object; the 6F vending machines are bg_events. |
| 70 | Goldenrod Dept. Store Elevator (2, 1) | ~~An **Elevator Attendant** receptionist inside the elevator.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (3, 0). |
| 71 | Goldenrod Dept. Store Roof (7, 4) | ~~A **Rooftop Camper** admiring the Goldenrod skyline.~~ | **REMOVED 2026-12-29.** Not an original object of the roof. |
| 72 | Goldenrod Dept. Store Roof (8, 2) | ~~A **Vending Machine** (placed using a `fat_man` NPC sprite).~~ | **REMOVED 2026-12-29.** The original roof has no drink machine (only the Poké Doll bg_event at (3, 0)). |
| 73 | Goldenrod Dept. Store Roof (12, 1) | ~~An **Elevator Attendant** clerk on the roof.~~ | **REMOVED 2026-12-29.** Stairs at (13, 1) lead back to 6F. |
| 74 | Goldenrod Underground (4, 3) | A **Photo Studio Operative** offering a Team Rocket uniform. | Extra NPC. |
| 75 | Goldenrod Underground (24, 25) | The **Real Director** kidnapped underground. | *(moved)* Original is in the Warehouse. |
| 76 | Goldenrod Underground Warehouse (8, 1) | A sign on cardboard boxes filled with radio broadcast schematics. | Extra readable sign. |
| 77 | Goldenrod Underground Warehouse (16, 1) | ~~A **Service Elevator Attendant** clerk.~~ | **REMOVED 2026-12-29.** Use elevator panel `bg_event` at (17, 0). |
| 78 | Goldenrod Underground Warehouse (17, 0) | An elevator panel: *"Goldenrod Dept. Store B1F Service Elevator."* | Extra readable sign. |
| 79 | Radio Tower 1F (15, 1) | A **Rocket Guard** blocking the stairs during the takeover. | Extra NPC. |
| 80 | Radio Tower 2F (15, 2) | ~~**Rival Silver** inside the Radio Tower.~~ | **REMOVED 2026-12-29.** Original `maps__RadioTower2F.asm` has no Rival Silver; Goldenrod rival battle runs in `goldenrod_underground_switch_room_entrances`. |
| 81 | Radio Tower 3F (0, 7) | A leftover security shutter sign: *"A heavy security shutter blocks the stairwell..."* | Stale extra sign (real Card Key slot is at 14, 2). |
| 82 | Radio Tower 3F (6, 5) | A **Sound Engineer** talking about Pokémon March and Pokémon Lullaby. | Extra NPC. |
| 83 | Radio Tower 3F (9, 3) | ~~**Executive Ariana** guarding the 3F door.~~ | **MOVED 2026-12-29** to Radio Tower 5F `(17, 2) LEFT` (`maps__RadioTower5F.asm:442`). |
| 84 | Radio Tower 3F (10, 3) | ~~**Executive Archer** guarding the 3F door.~~ | **MOVED 2026-12-29** to Radio Tower 5F `(13, 5) LEFT` (`maps__RadioTower5F.asm:441`). |
| 85 | Radio Tower 4F (7, 4) | **DJ Mary** talking about Pokémon Talk and swarms. | *(moved)* Original is at a different tile. |
| 86 | Radio Tower 5F (5, 4) | **Petrel** disguised as the Radio Director. | *(moved)* Original is at a different tile. |

---

## Ecruteak, Route 36, Burned Tower & Tin Tower

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 87 | Route 36 (35, 7) | A sign for the wiggling Sudowoodo tree: *"A weird tree is wiggling slightly in place…"* | Extra readable sign. |
| 88 | Ecruteak City (10, 20) | A **Town Girl** talking about the Kimono Girls and their Eevee evolutions. | Extra NPC. |
| 89 | Ecruteak City (22, 14) | An **Ecruteak Sage** telling the legend of Lugia and Ho-Oh. | Extra NPC. |
| 90 | Ecruteak City (32, 26) | An **Elder Citizen** talking about Morty's Ghost-type powers. | Extra NPC. |
| 91 | Burned Tower 1F (8, 9) | **Rival Silver** waiting near the hole. | **Already matches original (8, 9) LEFT** (`maps__BurnedTower1F.asm:307`). |
| 92 | Burned Tower 1F (13, 11) | **Morty** telling the legend of the Burned Tower. | *(moved)* Original Morty is at (14, 14). |
| 93 | Burned Tower B1F (10, 3) | A readable spot describing the three legendary beasts standing frozen like statues. | Extra readable sign. |
| 94 | Tin Tower 1F (7, 6) | **Sage Gaku** of the Wise Trio. | *(moved)* Original Wise Trio positions differ. |
| 95 | Tin Tower 1F (8, 9) | **Eusine** praising your bond with Suicune. | *(moved)* Original Eusine position differs. |
| 96 | Tin Tower 1F (9, 3) | A **Tower Sage** explaining the Clear Bell and Rainbow Wing requirement. | *(moved)* |
| 97 | Tin Tower 1F (11, 5) | **Sage Masa** of the Wise Trio. | *(moved)* |
| 98 | Tin Tower 1F (12, 6) | **Sage Koji** of the Wise Trio. | *(moved)* |

---

## Olivine, Cianwood, Whirl Islands & Battle Tower

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 99 | Olivine City (5, 21) | A sign: *"OLIVINE CAFÉ / Stretch your sea legs with our hearty sailor stew!"* | Extra sign. |
| 100 | Olivine Café (1, 2) | A **Chef** welcoming you to the Olivine Café. | Extra NPC. |
| 101 | Olivine Port (6, 14) | A **Sailor** standing near the pier. | Extra NPC. |
| 102 | Route 40 Battle Tower Gate (5, 2) | A **Gate Officer** explaining the 7-battle Battle Tower challenge. | Extra NPC. |
| 103 | Route 41 (14, 17) | A sign: *"WHIRL ISLANDS / Dangerous whirlpools swirl around these mysterious caverns."* | Extra sign. |
| 104 | Whirl Island B1F (21, 27) | A **Cave Explorer** talking about the labyrinth beneath Route 41 (moved to dead-end alcove so corridor is open). | Extra NPC (`whirl_islands_lore_sage`). |
| 105 | Whirl Island Lugia Chamber (9, 5) | A waterfall shrine interaction for Lugia. | Extra readable spot (Lugia itself stands at 9, 9 here). |
| 106 | Cianwood Gym (7, 14) | A **Gym Guide** giving tips against Chuck's Fighting-types. | Extra NPC. |
| 107 | S.S. Aqua 1F (24, 2) | A **Sailor** announcing the voyage to Vermilion City. | *(moved)* Kept at (24, 2) instead of (25, 2) to avoid blocking the warp. |
| 108 | S.S. Aqua Captain's Cabin (2, 5) | The **Reunited Gentleman** thanking you for finding his granddaughter. | Extra post-event NPC. |
| 109 | S.S. Aqua Captain's Cabin (3, 5) | The **Reunited Girl** thanking you. | Extra post-event NPC. |

---

## Mahogany Town, Rocket Base, Blackthorn, Route 45 & League

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 110 | Mahogany Town (11, 8) | ~~A **Rocket Grunt** standing in town.~~ | **REMOVED 2026-12-30.** Not in original `maps__MahoganyTown.asm`; Mart door `(11, 7)` is now free to enter. |
| 111 | Mahogany Mart (3, 3) | ~~A **Souvenir Clerk** Rocket grunt behind the counter.~~ | **REMOVED 2026-12-30.** Not in original `maps__MahoganyMart1F.asm`. |
| 112 | Team Rocket Base B1F (2, 2) | A **Rocket Grunt** standing near the upper-left. | Extra NPC. |
| 113 | Team Rocket Base B1F (17, 6) | A **Rocket Grunt** talking about the Persian statue cameras. | Extra NPC. |
| 114 | Team Rocket Base B1F (19, 11) | A **Security Terminal** (using a `super_nerd` sprite) that toggles the cameras. | Extra NPC-as-terminal. |
| 115 | Team Rocket Base B1F (24, 14) | A readable security camera control terminal. | Extra readable spot. |
| 116 | Team Rocket Base B1F (24, 15) | A readable security camera control terminal. | Extra readable spot. |
| 117 | Team Rocket Base B2F (20, 16) | **Executive Ariana** waiting in B2F. | **MOVED 2026-12-29** from `(15, 10) DOWN` to `(20, 16) UP` (`maps__TeamRocketBaseB2F.asm:957`). |
| 118 | Team Rocket Base B3F (10, 8) | A sealed office door sign asking for two passwords. | Extra readable spot. |
| 119 | Team Rocket Base B3F (11, 8) | A sealed office door sign asking for two passwords. | Extra readable spot. |
| 120 | Route 45 (5, 27) | **Hiker Parry** trainer. | *(moved)* Original position differs. |
| 121 | Route 45 (10, 15) | **Hiker Erik** trainer. | *(moved)* Original position differs. |
| 122 | Route 45 (17, 17) | **Cooltrainer Ryan** trainer. | *(moved)* Original position differs. |
| 123 | Blackthorn / Day-of-Week House (3, 3) | A readable notebook listing the seven siblings and where they appear. | Extra readable object (original has it as a book/object event). |
| 124 | Dragon's Shrine (5, 3) | The **Dragon Master Elder** welcoming you for Clair's test. | *(moved)* |
| 125 | Victory Road (4, 28) | ~~A **Strength Boulder** (not in original Victory Road).~~ | **REMOVED 2026-12-26.** |
| 126 | Victory Road (18, 13) | **Rival Silver** waiting at Victory Road. | **MOVED 2026-12-29** from `(13, 7) DOWN` to `(18, 13) UP` (`maps__VictoryRoad.asm:263`). |
| 127 | Victory Road (16, 33) | ~~A **Strength Boulder** (not in original Victory Road).~~ | **REMOVED 2026-12-26.** |
| 128 | Indigo Plateau Pokémon Center (14, 4) | A **League Guard** officer beside the Elite Four door. | Extra NPC. |
| 129 | Hall of Fame (4, 2) | **Champion Lance** greeting you at the induction machine. | Extra NPC. |

---

## Kanto (Vermilion, Saffron, Celadon, Cerulean, Power Plant, Route 6, Lavender)

| # | Map (tile) | What the player sees | Note |
|---|---|---|---|
| 130 | Celadon City (10, 31) | A **Cuttable Tree** (placed using a `fruit_tree` NPC sprite). | Extra NPC-as-tree. |
| 131 | Celadon Café (8, 1) | A trash can that gives you **Leftovers**. | Extra readable spot (`CELADON_CAFE_TRASH`). |
| 132 | Celadon Gym (3, 16) | A **Gym Guide** giving tips against Erika's Grass-types. | Extra NPC. |
| 133 | Cerulean Gym (3, 8) | A readable Machine Part spot inside the pool area. | Extra readable spot (`CERULEAN_GYM_MACHINE_PART`). |
| 134 | Cerulean Gym (4, 8) | A readable Machine Part spot inside the pool area. | Extra readable spot (`CERULEAN_GYM_MACHINE_PART`). |
| 135 | Copycat's House 2F, Saffron (1, 4) | A **Clefairy Doll** sitting on the floor. | *(moved)* Original doll is on another tile. |
| 136 | Saffron Gym (7, 16) | Left **Gym Statue** (using a `boulder` NPC sprite) listing RED as winning trainer. | Extra NPC-as-statue. |
| 137 | Saffron Gym (10, 16) | Right **Gym Statue** (using a `boulder` NPC sprite) listing RED as winning trainer. | Extra NPC-as-statue. |
| 138 | Saffron Magnet Train Station (11, 11) | A **Commuter** talking about riding the Magnet Train between Johto and Kanto. | Extra NPC. |
| 139 | Route 6 (4, 8) | **Camper Jerry** trainer. | Extra trainer. |
| 140 | Route 6 (15, 15) | **Picnicker Debby** trainer. | Extra trainer. |
| 141 | Power Plant (0, 3) | An **Officer** watching the generator systems. | Extra NPC. |
| 142 | Power Plant (8, 9) | An **Engineer** talking about electricity for Kanto. | Extra NPC. |
| 143 | Power Plant (18, 13) | A **Technician** mentioning the Magnet Train needs power. | Extra NPC. |
| 144 | Pokémon Fan Club, Vermilion (7, 4) | A **Clefairy Guy** praising Clefairy. | Extra NPC. |
| 145 | Vermilion City (10, 20) | A **Cuttable Tree** (placed using a `fruit_tree` NPC sprite). | Extra NPC-as-tree. |
| 146 | Vermilion Diglett's House (2, 3) | A **Diglett Lover** talking about Diglett's Cave. | Extra NPC. |
| 147 | Vermilion Fishing House (2, 3) | The **Fishing Dude** talking about the Fishing Brothers. | Extra NPC. |
| 148 | Vermilion Gym (2, 8) | **Gentleman Gregory** trainer. | Extra/relocated trainer. |
| 149 | Vermilion Gym (2, 16) | A **Gym Guide** giving tips against Lt. Surge. | Extra NPC. |
| 150 | Vermilion Gym (5, 12) | **Guitarist Vincent** trainer. | Extra/relocated trainer. |
| 151 | Vermilion Port (8, 11) | A **Sailor** welcoming you to Vermilion Port. | Extra NPC. |
| 152 | Vermilion Port (12, 10) | **Suicune** looking out across the ocean from the port. | Extra NPC / event spot. |
| 154 | Celadon Game Corner Prize Room (0, 2) | The **Gentleman** is a second Pokémon prize vendor (`CELADON_PRIZE_MON_VENDOR`); in the original he only talks and the Pokémon counter is the bg_event at (4,1) (`maps__CeladonGameCornerPrizeRoom.asm:287-291`). Kept, not removed. | Extra vendor, awaiting decision. |
| 153 | Lavender Radio Tower 1F (2, 3; 9, 2; 15, 3) | Not yet in the automated baseline scan (`LavRadioTower1F.asm` is not copied into `scripts/pokecrystal_raw/`). The game has a **Receptionist** (2, 3), **Director** (9, 2), and **Super Nerd** (15, 3) on different tiles from the original (`(6,6)`, `(9,1)`, `(14,6)`), alongside the **Officer** (15, 1) and **Super Nerd** (1, 3). | Manual comparison against `.pokecrystal-ref/maps/LavRadioTower1F.asm`. |
| 155 | Route 16 Fuchsia Speech House (`route_16_recluse`) | The **Recluse** grants **TM02 HEADBUTT** (`CyclingRoadAndFuchsiaJanineInteractions.ts`). In the original (`maps__Route16FuchsiaSpeechHouse.asm`), the Super Nerd only says Cycling Road leads to Fuchsia City (TM02 comes from Ilex Forest and Goldenrod Dept. Store 5F). Kept, not removed. | Extra TM gift, awaiting decision. |
| 156 | Goldenrod Game Corner TM Prize Clerk (`game_corner_tm_clerk`) | Accepts **¥5,500** directly when short on coins and offers a one-time **500-coin** promotional TM discount (`EVENT_GOT_GAME_CORNER_PROMO_TM`, `GoldenrodExpansionInteractions.ts`). In the original (`maps__GoldenrodGameCorner.asm`), TM14/TM25/TM38 cost 5,500 coins only. Kept, not removed. | Extra purchase shortcut, awaiting decision. |

---

## Already decided / deliberately kept (not waiting for confirmation)

These are intentionally kept per project policy and do **not** need approval:
- Pokémon Unbound-style features: modern physical/special split, modern move data/stats/damage formulas, Exp. Share modes & level caps, 1x/2x/3x speed, reusable TMs, extra Poké Balls & Link Stone, Mission Log, Unbound-style battle HUD, 14-box storage, and effectiveness pills.
- **Love Ball** boosts the opposite gender (decided, do not change).
- **HM moves** remain forgettable (decided, do not change).
- **Items, Marts batch e (2027-01-01):** DOME FOSSIL, HELIX FOSSIL, OLD AMBER (sellable) and ORAN BERRY / PECHA BERRY (Ruins of Alph vault) are not in Crystal `data/items/names.asm`. Kept; owner decides.
- **Weather-healing moves** (`synthesis`, `morningsun`, `moonlight`) use the modern weather scaling (`2/3` Sun, `1/4` Rain/Sandstorm, `1/2` None) instead of Crystal's time-of-day table (deliberate modern move rule).
