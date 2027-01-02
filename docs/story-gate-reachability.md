# Story gate reachability (2027-01-02)

Test: `tests/world/storyGateReachability.test.ts`. From a new game (Player's Room) it walks the real map graph (every warp and border connection in `world_maps.json`), opens a gate only when its facts are held, and fires each event when its map is reached and its needs hold. Result: all 364 maps, all 7 HMs, all 16 badges and every key item below are reached in one fixed order with no cycle. Each row is pinned to source text, so the test fails if a gate is renamed or removed.

| Gate (from -> to) | Needs | Earned at |
|---|---|---|
| Azalea Town -> Azalea Gym | Slowpoke Well cleared | Slowpoke Well B2F (Proton) |
| Azalea Town -> Slowpoke Well | Kurt left for the well | Kurt's House |
| Ecruteak City -> Ecruteak Gym | Beasts awakened | Burned Tower B1F |
| Burned Tower 1F -> B1F | Rival beaten in Burned Tower | Burned Tower 1F |
| Ilex Forest -> Route 34 gate | Cut (HM01 + Hive) | Charcoal Kiln after the well; Azalea Gym |
| Route 40 -> Route 41 | Surf (HM03 + Fog) | Dance Theater after Ecruteak Gym |
| Route 36 -> Route 37 | Sudowoodo cleared | Squirtbottle after the Plain badge |
| Ice Path B1F -> B2F (Blackthorn side) | Strength (HM04 + Plain) | Olivine Cafe |
| Mahogany Mart -> Rocket Base | Lance talked at the lake | Lake of Rage |
| Mahogany Town -> Mahogany Gym | Rocket Base generator cleared | Rocket Base B3F (also HM06) |
| any -> Goldenrod Warehouse | Basement Key | Radio Tower 5F (needs Pryce beaten) |
| Tin Tower entrance <-> Wise Trio room, any -> Tin Tower 1F | Clear Bell | Radio Tower (Card Key from the Warehouse opens 3F) |
| Vermilion City -> Vermilion Gym | Cut | see above |
| any -> Victory Road | 8 Johto badges | 8 Johto gyms |
| Victory Road -> Route 23 | Rival beaten | Victory Road |
| any -> Will / Koga / Bruno / Karen / Lance rooms, Hall of Fame | previous member / Champion | in order |
| any -> Route 22 | Champion | Lance's room |
| any -> Fast Ship | S.S. Ticket | Hall of Fame |
| Goldenrod <-> Saffron Magnet Train | Pass | Copycat, with the Lost Item from Vermilion Gym |
| any -> Route 28 (Mt. Silver) | Champion + Oak's clearance | Oak's Lab, with all 8 Kanto badges |

Not modelled (see OPEN_ITEMS.md): obstacles inside a single map. Radio Tower 3F's shutter is checked tile by tile: the stairs to 4F, where the Basement Key is earned, stay reachable with the shutter closed.
