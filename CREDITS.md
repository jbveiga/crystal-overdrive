# Crystal Overdrive — Acknowledgements & Credits

**Crystal Overdrive** is a non-commercial, open-source educational fan project built out of profound appreciation for classic 90s handheld monster RPGs, specifically the 2000/2001 Crystal Version (Game Boy Color).

This project is made possible thanks to the tireless preservation work, reverse-engineering efforts, and open-source tooling created by the fan community.

---

## 1. Upstream Reverse-Engineering & ROM Disassembly

### [pret/pokecrystal](https://github.com/pret/pokecrystal)
* **Authors:** The **pret reverse-engineering team** and open-source contributors.
* **Repository:** [https://github.com/pret/pokecrystal](https://github.com/pret/pokecrystal)
* **License:** Not stated in this repository (to be confirmed; see [OPEN_ITEMS.md](OPEN_ITEMS.md)).
* **Assets & Data Utilized:**
  - Authentic binary overworld and interior map block files (`.blk`), metatile definitions (`data/tilesets/*_metatiles.bin`), collision maps (`data/tilesets/*_collision.asm`), palette maps (`gfx/tilesets/*_palette_map.asm`), tileset graphics (`gfx/tilesets/*.png`, including `battle_tower_outside`), and wild encounter/map scripts compiled into `public/assets/data/` (`overworld_items.json`, `world_maps.json`) and `public/assets/data/maps/` (344 JSON maps) via `scripts/generate-authentic-tiles.cjs`, `scripts/build-tin-tower-maps.cjs`, `scripts/build-phase.cjs`, `scripts/extract-overworld-items.cjs`, `scripts/sync-canonical-wild-encounters.cjs`, and `scripts/build-world-maps.cjs`.
  - Rendered 64×64 metatile PNGs and animated water frames in `public/assets/tiles/` (via `scripts/generate-authentic-tiles.cjs`, `scripts/build-tin-tower-maps.cjs`, and `scripts/generate-kanto-port-water-frames.cjs`), plus morning, day, and night `PALETTE_AUTO` variants in `public/assets/tiles_tod/` (`public/assets/tiles_tod/morn/`, `public/assets/tiles_tod/day/`, and `public/assets/tiles_tod/nite/`, generated from `gfx/tilesets/bg_tiles.pal` and `gfx/tilesets/roofs.pal` by `scripts/build-time-of-day-tiles.cjs`).
  - Authentic Gen 2 creature front and back battle sprites (`gfx/pokemon/marill/front.png`, `back.png`, and classic region roster sprites).
  - In-battle move attack animation VFX sprites (`gfx/battle_anims/*.png`: `hit`, `cut`, `fire`, `water`, `bubble`, `lightning`, `ice`, `plant`, `rocks`, `smoke`, `shine`, `poison`, `wind`, `speed`) written to both `public/assets/sprites/battle_fx/` and `public/assets/sprites/fx/` by `scripts/fetch-pokeballs-and-vfx.cjs`.
  - Authentic overworld object event sprites (`gfx/sprites/fruit_tree.png`, `sudowoodo.png`, `raikou.png`, `entei.png`, `suicune.png`) in `public/assets/sprites/` and walk sheets (`morty.png`, `kimono_girl.png`, `raikou.png`, `entei.png`, `suicune.png`, `fruit_tree.png`) in `public/assets/sprites/characters/` via `scripts/fetch-fruit-tree-sprite.cjs`, `scripts/fetch-sudowoodo-sprite.cjs`, and `scripts/fetch-ecruteak-assets.cjs`.
  - Ho-Oh and Lugia overworld sprites (`gfx/icons/ho_oh.png`, `lugia.png`, coloured with `gfx/overworld/npc_sprites.pal`) in `public/assets/sprites/characters/` via `scripts/extract-original-sprites.cjs`.
  - Authentic Game Corner slot machine reel symbols (`gfx/slots/slots_2.png` with palettes from `gfx/slots/slots.pal`) extracted to `public/assets/sprites/slots/` (`seven.png`, `pokeball.png`, `cherry.png`, `pikachu.png`, `squirtle.png`, `staryu.png`) via `scripts/extract-slot-symbols.cjs`.
  - Authentic Game Corner card flip graphics (`gfx/card_flip/card_flip_2.png`, `gfx/card_flip/off.png`, `gfx/card_flip/on.png` with palettes from `gfx/card_flip/card_flip.pal`) extracted to `public/assets/sprites/card_flip/` (`pika_icon.png`, `jigg_icon.png`, `poli_icon.png`, `odd_icon.png`, `pika_card.png`, `jigg_card.png`, `odd_card.png`, `poli_card.png`, `light_off.png`, `light_on.png`) via `scripts/extract-card-flip-graphics.cjs`.
  - Supplemental tile references in `public/assets/tiles/` via [nikouu/Pokemon-gen-2-style-tilemap](https://github.com/nikouu/Pokemon-gen-2-style-tilemap) (`Original/`, fetched by `scripts/fetch-assets.ts`; license not stated in this repository, to be confirmed).

---

## 2. Battle Mechanics, Dex Data & Sprites

### [Showdown Battle Engine](https://pokemonshowdown.com/) & [@pkmn/dex](https://github.com/pkmn/ps)
* **Authors:** Guangcong Luo (Zarel) and the Showdown / Smogon development community.
* **Repositories:**
  - Dex Package: [https://github.com/pkmn/ps](https://github.com/pkmn/ps)
  - Battle Engine: [https://github.com/smogon/pokemon-showdown](https://github.com/smogon/pokemon-showdown)
  - Sprite Server: [https://play.pokemonshowdown.com/sprites/](https://play.pokemonshowdown.com/sprites/)
* **License:** Not stated in this repository (to be confirmed; see [OPEN_ITEMS.md](OPEN_ITEMS.md)).
* **Assets & Data Utilized:**
  - Modern battle database providing pre-validated base stats, types, EXP growth formulas, and catch rates.
  - Gen 4+ Physical/Special move classification and live type effectiveness multipliers.
  - 2D front and back battle sprite renders and trainer battle poses in `public/assets/sprites/trainers/` (`falkner_front.png`, `bird_keeper_front.png`, `sage_front.png`, `elder_front.png`, `elder_li_front.png`, `morty_front.png`, `kimono_girl_front.png`, `eusine_front.png`, fetched by `scripts/fetch-phase4-assets.cjs` and `scripts/fetch-ecruteak-assets.cjs`).
  - `public/assets/sprites/trainers/lance_front.png`: **Source to be confirmed** (no script in this repository references or fetches it; see [OPEN_ITEMS.md](OPEN_ITEMS.md)).

### [Sierraffinity/CrystalDust](https://github.com/Sierraffinity/CrystalDust)
* **Authors:** Sierraffinity and the CrystalDust decompilation community.
* **Repository:** [https://github.com/Sierraffinity/CrystalDust](https://github.com/Sierraffinity/CrystalDust)
* **License:** Not stated in this repository (to be confirmed; see [OPEN_ITEMS.md](OPEN_ITEMS.md)).
* **Assets Utilized:**
  - 9-frame overworld walk sheets (144×32px RGBA) in `public/assets/sprites/characters/` for Silver, Prof. Elm, Prof. Oak, Sudowoodo, Slowpoke, Farfetch'd, Mom, Teacher, Fisherman, Bug Catcher, Falkner, Sage, Earl, Bird Keeper, Elder Li, and classic region civilian NPCs (via `scripts/fetch-assets.ts`, `scripts/fetch-daycare-sprites.cjs`, `scripts/fetch-goldenrod-assets.cjs`, `scripts/fetch-national-park-assets.cjs`, `scripts/fetch-oak-sprite.cjs`, `scripts/fetch-phase4-assets.cjs`, `scripts/fetch-pokemon-overworld-sprites.cjs`, and `scripts/fetch-sudowoodo-sprite.cjs`).
  - Johto gym badge sheet (`graphics/trainer_card/badges_johto.png`) and 8 sliced 16×16 badge icons in `public/assets/sprites/badges/` (via `scripts/fetch-goldenrod-assets.cjs`).

### [PokeAPI / sprites](https://github.com/PokeAPI/sprites)
* **Authors:** Paul Hallett and the PokeAPI community.
* **License:** BSD 3-Clause / CC-BY-SA 4.0
* **Assets Utilized:**
  - Complete Generation 1 & 2 creature battle front and back renders across all 251 species (Bulbasaur to Celebi, `public/assets/sprites/pokemon/*_{front,back}.png`, via `scripts/fetch-all-pokemon-sprites.cjs`, `scripts/fetch-phase4-assets.cjs`, and `scripts/fetch-assets.ts`).
  - Generation 1 & 2 Party and PC Box menu mini-sprites across all 251 species (`public/assets/sprites/pokemon/icons/*.png`, fetched from `versions/generation-vii/icons` by `scripts/fetch-all-pokemon-sprites.cjs`).
  - Capture ball, key item, TM, held item, and evolution stone sprites in `public/assets/sprites/items/` (via `scripts/fetch-pokeballs-and-vfx.cjs`, `scripts/fetch-goldenrod-assets.cjs`, `scripts/fetch-national-park-assets.cjs`, and `scripts/fetch-evolution-assets.cjs`).
  - Capture ball sprites mirrored to `public/assets/sprites/pokeballs/` (34 PNGs via `scripts/fetch-pokeballs-and-vfx.cjs`; currently unused at runtime — see [OPEN_ITEMS.md](OPEN_ITEMS.md)).

### [PokeAPI / cries](https://github.com/PokeAPI/cries)
* **Repository:** [https://github.com/PokeAPI/cries](https://github.com/PokeAPI/cries)
* **License:** Not stated in this repository (to be confirmed; see [OPEN_ITEMS.md](OPEN_ITEMS.md)).
* **Assets Utilized:**
  - Sudowoodo cry audio (`cries/pokemon/legacy/185.ogg`) in `public/assets/audio/cries/` (`185.ogg`, `185.mp3`, `sudowoodo.ogg`, `sudowoodo.mp3`), fetched by `scripts/fetch-national-park-assets.cjs` and converted to MP3 via `ffmpeg`.

### Locally Synthesized Assets (Repository Scripts)
* **Background Music (`public/assets/audio/bgm/`):** 32 `.mp3`/`.webm` tracks synthesized locally by `scripts/generate-all-bgm.cjs`, `scripts/fetch-phase4-assets.cjs`, `scripts/fetch-goldenrod-assets.cjs`, `scripts/fetch-ecruteak-assets.cjs`, `scripts/fetch-national-park-assets.cjs`, and `scripts/fetch-evolution-assets.cjs`, encoded with `ffmpeg` (`libmp3lame` / `libopus`). Original melodies by Junichi Masuda & Go Ichinose (see Section 3).
* **Sound Effects & Fanfares (`public/assets/audio/sfx/`):** 6 `.mp3`/`.webm` files (`sfx_badge_get`, `sfx_evolution_complete`, `sfx_evolution_pulse`) synthesized locally by `scripts/fetch-phase4-assets.cjs` and `scripts/fetch-evolution-assets.cjs`, encoded with `ffmpeg`.
* **Boulder Overworld Sprite (`public/assets/sprites/characters/boulder.png`):** Procedurally drawn 144×32 PNG generated by `scripts/generate-boulder-sprite.cjs` using `pngjs`.

### Modern Ergonomic Battle UI Inspiration
* **Authors:** Skeli and the community development team.
* **Design Inspiration Utilized:**
  - Real-time 2x2 Fight move matrix with live type effectiveness pills (`4x ULTRA`, `2x SUPER`, `1x NORMAL`, `0.5x NOT VERY`, `0.25x RESIST`, `0x IMMUNE`), Physical/Special/Status category icons, and modern asymmetric battle HUD ergonomics.

---

## Development Tooling
* **[playwright-core](https://github.com/microsoft/playwright)** (Apache-2.0): drives the installed Chrome for the smoke check.
* **pngjs** (`package.json` devDependency `^7.0.0`): reads and writes PNG files in `scripts/fetch-pokemon-overworld-sprites.cjs` and `scripts/generate-boulder-sprite.cjs`.
* **@pkmn/dex** (`package.json` dependency `^0.8.0`): supplies the Gen 2 species list used by `scripts/fetch-all-pokemon-sprites.cjs`.
* **ffmpeg** (external CLI invoked by audio scripts, not declared in `package.json`): converts synthesized WAV and fetched OGG audio into MP3 (`libmp3lame`) and WebM Opus (`libopus`).
* **Repository Asset Scripts (`scripts/`):** `fetch-pokecrystal-raw.cjs`, `fetch-world-assets.cjs`, `fetch-assets.ts`, `fetch-all-pokemon-sprites.cjs`, `fetch-daycare-sprites.cjs`, `fetch-ecruteak-assets.cjs`, `fetch-evolution-assets.cjs`, `fetch-fruit-tree-sprite.cjs`, `fetch-goldenrod-assets.cjs`, `fetch-national-park-assets.cjs`, `fetch-oak-sprite.cjs`, `fetch-phase4-assets.cjs`, `fetch-pokeballs-and-vfx.cjs`, `fetch-pokemon-overworld-sprites.cjs`, `fetch-sudowoodo-sprite.cjs`, `extract-overworld-items.cjs`, `extract-original-sprites.cjs`, `generate-all-bgm.cjs`, `generate-authentic-tiles.cjs`, `generate-boulder-sprite.cjs`, `generate-kanto-port-water-frames.cjs`, `build-phase.cjs`, `build-time-of-day-tiles.cjs`, `build-tin-tower-maps.cjs`, and `build-world-maps.cjs`.
* **agent-queue-kit**: the changed-test warning is a TypeScript port of its Rust checker; the build tag, smoke check and ticket rules follow its playbook.

---

## 3. Original Game Design, Art & Music Composition

The artistic heritage and musical composition of the classic handheld region belong to the original creators at **GAME FREAK inc.**:
* **Satoshi Tajiri:** Series Creator & Executive Direction.
* **Ken Sugimori:** Original Creature Designs, Character Concept Art, and Visual Direction.
* **Junichi Masuda & Go Ichinose:** Original Classic Region Soundtrack & Sound Effects Composition (including New Bark Town, Route 29/30/31, Cherrygrove City, Elm's Lab, Wild Battle, Trainer Battle, Violet City, Sprout Tower, Gym Leader Battles, and Fanfares transcribed via `pret/pokecrystal`).

---

## 4. Legal & Non-Commercial Fan Project Disclaimer

* All original character names, creature designs, mechanics, and Game Boy Color are trademarks and registered copyrights of their respective owners (**Nintendo Co., Ltd.**, **Creatures Inc.**, and **GAME FREAK inc.**).
* **Crystal Overdrive** is an unofficial, non-commercial, non-profit fan tribute created solely for educational, technical, and game-preservation purposes.
* This project is not affiliated with, endorsed by, sponsored by, or associated with Nintendo, GAME FREAK, or any related entity in any way.
* No monetization, subscriptions, advertisements, or paid distribution are associated with this project. See [LICENSE](LICENSE) for full licensing terms.
