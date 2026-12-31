/**
 * @fileoverview Each shop counter's original stock (data/items/marts.asm) and which clerk sells it.
 * @module core/martStock
 * @exports MART_STOCK, MartId, martForClerk
 * @layer core
 */

const PUNCHES = ['TM41', 'TM48', 'TM33'];

/** Item ids per MART_* constant, in the order of marts.asm. `TMnn` entries are TMs. */
export const MART_STOCK = {
  MART_CHERRYGROVE: ['potion', 'antidote', 'parlyz-heal', 'awakening'],
  MART_CHERRYGROVE_DEX: ['poke-ball', 'potion', 'antidote', 'parlyz-heal', 'awakening'],
  MART_VIOLET: ['poke-ball', 'potion', 'escape-rope', 'antidote', 'parlyz-heal', 'awakening', 'x-defend', 'x-attack', 'x-speed', 'flower-mail'],
  MART_AZALEA: ['charcoal', 'poke-ball', 'potion', 'super-potion', 'escape-rope', 'repel', 'antidote', 'parlyz-heal', 'flower-mail'],
  MART_CIANWOOD: ['potion', 'super-potion', 'hyper-potion', 'full-heal', 'revive'],
  MART_GOLDENROD_2F_1: ['potion', 'super-potion', 'antidote', 'parlyz-heal', 'awakening', 'burn-heal', 'ice-heal'],
  MART_GOLDENROD_2F_2: ['poke-ball', 'great-ball', 'escape-rope', 'repel', 'revive', 'full-heal', 'poke-doll', 'flower-mail'],
  MART_GOLDENROD_3F: ['x-speed', 'x-special', 'x-defend', 'x-attack', 'dire-hit', 'guard-spec', 'x-accuracy'],
  MART_GOLDENROD_4F: ['protein', 'iron', 'carbos', 'calcium', 'hp-up'],
  MART_GOLDENROD_5F_1: [...PUNCHES],
  MART_GOLDENROD_5F_2: [...PUNCHES, 'TM02'],
  MART_GOLDENROD_5F_3: [...PUNCHES, 'TM08'],
  MART_GOLDENROD_5F_4: [...PUNCHES, 'TM02', 'TM08'],
  MART_OLIVINE: ['great-ball', 'super-potion', 'hyper-potion', 'antidote', 'parlyz-heal', 'awakening', 'ice-heal', 'super-repel', 'surf-mail'],
  MART_ECRUTEAK: ['poke-ball', 'great-ball', 'potion', 'super-potion', 'antidote', 'parlyz-heal', 'awakening', 'burn-heal', 'ice-heal', 'revive'],
  MART_MAHOGANY_1: ['tiny-mushroom', 'slowpoketail', 'poke-ball', 'potion'],
  MART_MAHOGANY_2: ['rage-candy-bar', 'great-ball', 'super-potion', 'hyper-potion', 'antidote', 'parlyz-heal', 'super-repel', 'revive', 'flower-mail'],
  MART_BLACKTHORN: ['great-ball', 'ultra-ball', 'hyper-potion', 'max-potion', 'full-heal', 'revive', 'max-repel', 'x-defend', 'x-attack'],
  MART_VIRIDIAN: ['ultra-ball', 'hyper-potion', 'full-heal', 'revive', 'antidote', 'parlyz-heal', 'awakening', 'burn-heal', 'flower-mail'],
  MART_PEWTER: ['great-ball', 'super-potion', 'super-repel', 'antidote', 'parlyz-heal', 'awakening', 'burn-heal'],
  MART_CERULEAN: ['great-ball', 'ultra-ball', 'super-potion', 'super-repel', 'full-heal', 'x-defend', 'x-attack', 'dire-hit', 'surf-mail'],
  MART_LAVENDER: ['great-ball', 'potion', 'super-potion', 'max-repel', 'antidote', 'parlyz-heal', 'awakening', 'burn-heal'],
  MART_VERMILION: ['ultra-ball', 'super-potion', 'hyper-potion', 'revive', 'parlyz-heal', 'awakening', 'burn-heal', 'litebluemail'],
  MART_CELADON_2F_1: ['potion', 'super-potion', 'hyper-potion', 'max-potion', 'revive', 'super-repel', 'max-repel'],
  MART_CELADON_2F_2: ['poke-ball', 'great-ball', 'ultra-ball', 'escape-rope', 'full-heal', 'antidote', 'burn-heal', 'ice-heal', 'awakening', 'parlyz-heal'],
  MART_CELADON_3F: ['TM10', 'TM11', 'TM17', 'TM18', 'TM37'],
  MART_CELADON_4F: ['poke-doll', 'lovely-mail', 'surf-mail'],
  MART_CELADON_5F_1: ['hp-up', 'protein', 'iron', 'carbos', 'calcium'],
  MART_CELADON_5F_2: ['x-accuracy', 'guard-spec', 'dire-hit', 'x-attack', 'x-defend', 'x-speed', 'x-special'],
  MART_FUCHSIA: ['great-ball', 'ultra-ball', 'super-potion', 'hyper-potion', 'full-heal', 'max-repel', 'flower-mail'],
  MART_SAFFRON: ['great-ball', 'ultra-ball', 'hyper-potion', 'max-potion', 'full-heal', 'x-attack', 'x-defend', 'flower-mail'],
  MART_MT_MOON: ['poke-doll', 'fresh-water', 'soda-pop', 'lemonade', 'repel', 'portraitmail'],
  MART_INDIGO_PLATEAU: ['ultra-ball', 'max-repel', 'hyper-potion', 'max-potion', 'full-restore', 'revive', 'full-heal'],
  // Sold by the Goldenrod Underground herb merchant's own dialogue, not by the shop screen.
  MART_UNDERGROUND: ['energypowder', 'energy-root', 'heal-powder', 'revival-herb'],
} satisfies Record<string, string[]>;

export type MartId = keyof typeof MART_STOCK;

type ClerkStock = (flags: ReadonlySet<string>) => MartId | undefined;
const always = (mart: MartId): ClerkStock => () => mart;

/** NPC id of every clerk who opens the shop screen, with the original script's conditions. */
const CLERKS: Record<string, ClerkStock> = {
  // maps/CherrygroveMart.asm
  mart_clerk: (f) => (f.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM') ? 'MART_CHERRYGROVE_DEX' : 'MART_CHERRYGROVE'),
  mart_clerk_violet: always('MART_VIOLET'),
  azalea_mart_clerk: always('MART_AZALEA'),
  // maps/CianwoodPharmacy.asm
  cianwood_pharmacist: (f) =>
    f.has('EVENT_GOT_SECRETPOTION_FROM_PHARMACY') ||
    f.has('has_secret_potion') ||
    f.has('amphy_cured') ||
    !f.has('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS')
      ? 'MART_CIANWOOD'
      : undefined,
  dept_clerk_2f: always('MART_GOLDENROD_2F_1'),
  goldenrod_dept_store_2f_clerk_13_6: always('MART_GOLDENROD_2F_2'),
  dept_clerk_3f: always('MART_GOLDENROD_3F'),
  dept_clerk_4f: always('MART_GOLDENROD_4F'),
  // maps/GoldenrodDeptStore5F.asm: the list grows with the TM02 and TM08 gifts.
  dept_clerk_5f: (f) => {
    const headbutt = f.has('has_tm02_headbutt');
    if (f.has('EVENT_GOT_TM08_ROCK_SMASH')) return headbutt ? 'MART_GOLDENROD_5F_4' : 'MART_GOLDENROD_5F_3';
    return headbutt ? 'MART_GOLDENROD_5F_2' : 'MART_GOLDENROD_5F_1';
  },
  olivine_clerk: always('MART_OLIVINE'),
  ecruteak_clerk: always('MART_ECRUTEAK'),
  // maps/MahoganyMart1F.asm: the pharmacist stops selling once Lance arrives; the granny is the owner afterwards.
  mahogany_mart_pharmacist_0: (f) => (f.has('EVENT_DECIDED_TO_HELP_LANCE') ? undefined : 'MART_MAHOGANY_1'),
  mahogany_mart_granny_2: (f) =>
    f.has('EVENT_CLEARED_ROCKET_HIDEOUT') || f.has('rocket_base_generator_cleared') ? 'MART_MAHOGANY_2' : undefined,
  blackthorn_mart_clerk_0: always('MART_BLACKTHORN'),
  viridian_mart_clerk_0: always('MART_VIRIDIAN'),
  pewter_mart_clerk_0: always('MART_PEWTER'),
  cerulean_mart_clerk_1_3: always('MART_CERULEAN'),
  lavender_mart_clerk_0: always('MART_LAVENDER'),
  vermilion_mart_clerk_0: always('MART_VERMILION'),
  celadon_dept_store_2f_clerk_left: always('MART_CELADON_2F_1'),
  celadon_dept_store_2f_clerk_right: always('MART_CELADON_2F_2'),
  celadon_dept_store_3f_clerk: always('MART_CELADON_3F'),
  celadon_dept_store_4f_clerk: always('MART_CELADON_4F'),
  celadon_dept_store_5f_clerk_left: always('MART_CELADON_5F_1'),
  celadon_dept_store_5f_clerk_right: always('MART_CELADON_5F_2'),
  fuchsia_mart_clerk: always('MART_FUCHSIA'),
  saffron_mart_boy_0: always('MART_SAFFRON'),
  mount_moon_gift_shop_gramps_0: always('MART_MT_MOON'),
  mount_moon_gift_shop_gramps_1: always('MART_MT_MOON'),
  indigo_plateau_clerk: always('MART_INDIGO_PLATEAU'),
  indigo_plateau_poke_center_clerk_1: always('MART_INDIGO_PLATEAU'),
};

export function martForClerk(npcId: string | undefined, flags: ReadonlySet<string>): MartId | undefined {
  return npcId && Object.prototype.hasOwnProperty.call(CLERKS, npcId) ? CLERKS[npcId](flags) : undefined;
}

export interface RooftopSaleEntry {
  itemId: string;
  price: number;
}

/**
 * Goldenrod Dept. Store Rooftop Sale stock and discounted prices from
 * scripts/pokecrystal_raw/data__items__rooftop_sale.asm.
 * Kept separate from MART_STOCK so MART_STOCK stays 1:1 with data__items__marts.asm.
 */
export const ROOFTOP_SALE_STOCK: Readonly<{
  RooftopSaleMart1: ReadonlyArray<RooftopSaleEntry>;
  RooftopSaleMart2: ReadonlyArray<RooftopSaleEntry>;
}> = {
  RooftopSaleMart1: [
    { itemId: 'poke-ball', price: 150 },
    { itemId: 'great-ball', price: 500 },
    { itemId: 'super-potion', price: 500 },
    { itemId: 'full-heal', price: 500 },
    { itemId: 'revive', price: 1200 },
  ],
  RooftopSaleMart2: [
    { itemId: 'hyper-potion', price: 1000 },
    { itemId: 'full-restore', price: 2000 },
    { itemId: 'full-heal', price: 500 },
    { itemId: 'ultra-ball', price: 1000 },
    { itemId: 'protein', price: 7800 },
  ],
};

/**
 * Matches engine__items__mart.asm RooftopSale (lines 78-86):
 * uses RooftopSaleMart2 once STATUSFLAGS_HALL_OF_FAME_F is set, else RooftopSaleMart1.
 */
export function rooftopSaleForFlags(flags: ReadonlySet<string>): ReadonlyArray<RooftopSaleEntry> {
  const isHallOfFame =
    flags.has('hall_of_fame_entered') ||
    flags.has('league_champion') ||
    flags.has('STATUSFLAGS_HALL_OF_FAME') ||
    flags.has('EVENT_BEAT_ELITE_FOUR');
  return isHallOfFame ? ROOFTOP_SALE_STOCK.RooftopSaleMart2 : ROOFTOP_SALE_STOCK.RooftopSaleMart1;
}
