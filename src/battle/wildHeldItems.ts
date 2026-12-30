/**
 * @fileoverview Canonical Pokémon Crystal wild held item table and roll logic.
 * Source of truth:
 * - scripts/pokecrystal_raw/engine__battle__core.asm:6009-6039 (LoadEnemyMon.WildItem)
 * - scripts/pokecrystal_raw/data__pokemon__base_stats__*.asm (`; items` line)
 * @module battle/wildHeldItems
 * @layer battle
 */

import type { PokemonInstance } from '../types/game';

export type WildHeldItemPair = readonly [string | null, string | null];

/**
 * Thresholds matching pokecrystal's LoadEnemyMon.WildItem:
 * - `cp 75 percent + 1` -> 192 / 256 (0..191 = no item, 192..255 = item roll)
 * - `cp 8 percent`      -> 20 / 256  (0..19 = Item2 [~2% overall], 20..255 = Item1 [~23% overall])
 */
export const WILD_ITEM_NO_ITEM_THRESHOLD = 192;
export const WILD_ITEM_RARE_THRESHOLD = 20;

/**
 * All 61 Gen 1–2 species whose `base_stats/*.asm` declare at least one held item.
 * Keyed by normalized lowercase species ID without hyphens/underscores.
 */
export const WILD_HELD_ITEMS: Readonly<Record<string, WildHeldItemPair>> = {
  arcanine: ['burnt-berry', 'burnt-berry'],
  beedrill: [null, 'poison-barb'],
  blissey: [null, 'lucky-egg'],
  butterfree: [null, 'silverpowder'],
  celebi: [null, 'miracleberry'],
  chansey: [null, 'lucky-egg'],
  clefable: ['mysteryberry', 'moon-stone'],
  clefairy: ['mysteryberry', 'moon-stone'],
  cleffa: ['mysteryberry', 'moon-stone'],
  cloyster: ['pearl', 'big-pearl'],
  cubone: [null, 'thick-club'],
  dodrio: [null, 'sharp-beak'],
  dragonair: [null, 'dragon-scale'],
  dragonite: [null, 'dragon-scale'],
  dratini: [null, 'dragon-scale'],
  farfetchd: [null, 'stick'],
  fearow: [null, 'sharp-beak'],
  furret: ['berry', 'gold-berry'],
  geodude: [null, 'everstone'],
  golem: [null, 'everstone'],
  graveler: [null, 'everstone'],
  grimer: [null, 'nugget'],
  growlithe: ['burnt-berry', 'burnt-berry'],
  hooh: ['sacred-ash', 'sacred-ash'],
  horsea: [null, 'dragon-scale'],
  jynx: ['ice-berry', 'ice-berry'],
  kingdra: [null, 'dragon-scale'],
  magby: ['burnt-berry', 'burnt-berry'],
  magmar: ['burnt-berry', 'burnt-berry'],
  magnemite: [null, 'metal-coat'],
  magneton: [null, 'metal-coat'],
  marowak: [null, 'thick-club'],
  mew: [null, 'miracleberry'],
  mewtwo: [null, 'berserk-gene'],
  miltank: ['moomoo-milk', 'moomoo-milk'],
  misdreavus: [null, 'spell-tag'],
  mrmime: [null, 'mysteryberry'],
  muk: [null, 'nugget'],
  ninetales: ['burnt-berry', 'burnt-berry'],
  paras: ['tiny-mushroom', 'big-mushroom'],
  parasect: ['tiny-mushroom', 'big-mushroom'],
  pichu: [null, 'berry'],
  pikachu: [null, 'berry'],
  politoed: [null, 'kings-rock'],
  poliwhirl: [null, 'kings-rock'],
  poliwrath: [null, 'kings-rock'],
  raichu: [null, 'berry'],
  seadra: [null, 'dragon-scale'],
  sentret: [null, 'berry'],
  shellder: ['pearl', 'big-pearl'],
  shuckle: ['berry', 'berry'],
  slowbro: [null, 'kings-rock'],
  slowking: [null, 'kings-rock'],
  slowpoke: [null, 'kings-rock'],
  smoochum: ['ice-berry', 'ice-berry'],
  sneasel: [null, 'quick-claw'],
  snorlax: ['leftovers', 'leftovers'],
  starmie: ['stardust', 'star-piece'],
  staryu: ['stardust', 'star-piece'],
  steelix: [null, 'metal-coat'],
  vulpix: ['burnt-berry', 'burnt-berry'],
};

function normalizeSpeciesKey(speciesId: string): string {
  return speciesId.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Rolls a wild Pokémon's held item using the exact Crystal `LoadEnemyMon.WildItem` routine.
 */
export function rollWildHeldItem(
  speciesId: string,
  rng: () => number = Math.random,
  forceItem1 = false
): string | undefined {
  const pair = WILD_HELD_ITEMS[normalizeSpeciesKey(speciesId)];
  if (!pair) return undefined;
  const [item1, item2] = pair;
  if (forceItem1) return item1 ?? undefined;

  const roll1 = Math.floor(rng() * 256);
  if (roll1 < WILD_ITEM_NO_ITEM_THRESHOLD) return undefined;

  const roll2 = Math.floor(rng() * 256);
  const picked = roll2 < WILD_ITEM_RARE_THRESHOLD ? item2 : item1;
  return picked ?? undefined;
}

/**
 * Assigns a rolled wild held item onto a freshly created wild `PokemonInstance`
 * without overwriting an item that was already set explicitly.
 */
export function applyWildHeldItem(
  pokemon: PokemonInstance,
  rng: () => number = Math.random,
  forceItem1 = false
): PokemonInstance {
  if (pokemon.heldItem) return pokemon;
  const rolled = rollWildHeldItem(pokemon.speciesId, rng, forceItem1);
  if (rolled) {
    pokemon.heldItem = rolled;
  }
  return pokemon;
}
