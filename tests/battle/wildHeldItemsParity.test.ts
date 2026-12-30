import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  WILD_HELD_ITEMS,
  WILD_ITEM_NO_ITEM_THRESHOLD,
  WILD_ITEM_RARE_THRESHOLD,
  applyWildHeldItem,
  rollWildHeldItem,
} from '../../src/battle/wildHeldItems';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

const ITEM_CONST_TO_ID: Record<string, string | null> = {
  NO_ITEM: null,
  BERRY: 'berry',
  GOLD_BERRY: 'gold-berry',
  ICE_BERRY: 'ice-berry',
  BURNT_BERRY: 'burnt-berry',
  MYSTERYBERRY: 'mysteryberry',
  MIRACLEBERRY: 'miracleberry',
  MOOMOO_MILK: 'moomoo-milk',
  TINYMUSHROOM: 'tiny-mushroom',
  BIG_MUSHROOM: 'big-mushroom',
  PEARL: 'pearl',
  BIG_PEARL: 'big-pearl',
  STARDUST: 'stardust',
  STAR_PIECE: 'star-piece',
  NUGGET: 'nugget',
  EVERSTONE: 'everstone',
  MOON_STONE: 'moon-stone',
  LUCKY_EGG: 'lucky-egg',
  QUICK_CLAW: 'quick-claw',
  KINGS_ROCK: 'kings-rock',
  METAL_COAT: 'metal-coat',
  DRAGON_SCALE: 'dragon-scale',
  BERSERK_GENE: 'berserk-gene',
  THICK_CLUB: 'thick-club',
  STICK: 'stick',
  SILVERPOWDER: 'silverpowder',
  POISON_BARB: 'poison-barb',
  SHARP_BEAK: 'sharp-beak',
  SPELL_TAG: 'spell-tag',
  LEFTOVERS: 'leftovers',
  SACRED_ASH: 'sacred-ash',
};

const FILE_SPECIES_ALIASES: Record<string, string> = {
  mr__mime: 'mrmime',
  farfetch_d: 'farfetchd',
  ho_oh: 'hooh',
};

function loadExpectedWildHeldItems(): Record<string, [string | null, string | null]> {
  const expected: Record<string, [string | null, string | null]> = {};
  for (const file of fs.readdirSync(RAW_DIR).sort()) {
    if (!file.startsWith('data__pokemon__base_stats__') || !file.endsWith('.asm')) continue;
    const rawName = file.replace('data__pokemon__base_stats__', '').replace('.asm', '');
    if (rawName === 'tmhm') continue;
    const text = fs.readFileSync(path.join(RAW_DIR, file), 'utf8');
    const match = text.match(/^\s*db\s+([A-Z0-9_]+),\s*([A-Z0-9_]+)\s*;\s*items/m);
    if (!match) continue;
    if (match[1] === 'NO_ITEM' && match[2] === 'NO_ITEM') continue;
    const species = FILE_SPECIES_ALIASES[rawName] ?? rawName;
    expected[species] = [ITEM_CONST_TO_ID[match[1]], ITEM_CONST_TO_ID[match[2]]];
  }
  return expected;
}

describe('wildHeldItems parity (engine__battle__core.asm:6009-6039)', () => {
  it('matches every non-NO_ITEM base_stats/*.asm entry in scripts/pokecrystal_raw/', () => {
    const coreAsm = fs.readFileSync(path.join(RAW_DIR, 'engine__battle__core.asm'), 'utf8');
    expect(coreAsm).toContain('cp 75 percent + 1');
    expect(coreAsm).toContain('cp 8 percent');

    const expected = loadExpectedWildHeldItems();
    const expectedKeys = Object.keys(expected).sort();
    expect(expectedKeys).toHaveLength(61);
    expect(Object.keys(WILD_HELD_ITEMS).sort()).toEqual(expectedKeys);

    for (const species of expectedKeys) {
      expect(WILD_HELD_ITEMS[species], species).toEqual(expected[species]);
    }
  });

  it('rolls Item1/Item2 at the exact 192/256 and 20/256 thresholds for every species', () => {
    const seq = (bytes: number[]) => {
      let i = 0;
      return () => (bytes[i++] ?? 0) / 256;
    };

    for (const [species, [item1, item2]] of Object.entries(WILD_HELD_ITEMS)) {
      // 191 -> no item
      expect(rollWildHeldItem(species, seq([WILD_ITEM_NO_ITEM_THRESHOLD - 1])), `${species}:none`).toBeUndefined();
      // 192, 20 -> Item1
      expect(rollWildHeldItem(species, seq([WILD_ITEM_NO_ITEM_THRESHOLD, WILD_ITEM_RARE_THRESHOLD])), `${species}:item1`).toBe(
        item1 ?? undefined
      );
      // 192, 19 -> Item2
      expect(rollWildHeldItem(species, seq([WILD_ITEM_NO_ITEM_THRESHOLD, WILD_ITEM_RARE_THRESHOLD - 1])), `${species}:item2`).toBe(
        item2 ?? undefined
      );
      // forceItem1 (BATTLETYPE_FORCEITEM) -> always Item1
      expect(rollWildHeldItem(species, seq([0]), true), `${species}:force`).toBe(item1 ?? undefined);
    }
  });

  it('does not overwrite an explicitly set heldItem and handles Paras/Shellder/Ho-Oh sources', () => {
    const paras = PokemonFactory.create('paras', 6);
    applyWildHeldItem(paras, (() => {
      const vals = [192 / 256, 19 / 256];
      let i = 0;
      return () => vals[i++] ?? 0;
    })());
    expect(paras.heldItem).toBe('big-mushroom');

    const shellder = PokemonFactory.create('shellder', 20);
    applyWildHeldItem(shellder, (() => {
      const vals = [192 / 256, 20 / 256];
      let i = 0;
      return () => vals[i++] ?? 0;
    })());
    expect(shellder.heldItem).toBe('pearl');

    const custom = PokemonFactory.create('shellder', 20);
    custom.heldItem = 'leftovers';
    applyWildHeldItem(custom, () => 0.99);
    expect(custom.heldItem).toBe('leftovers');

    expect(rollWildHeldItem('ho-oh', () => 0, true)).toBe('sacred-ash');
    expect(rollWildHeldItem('snorlax', () => 0, true)).toBe('leftovers');
  });

  it('wires applyWildHeldItem into grass, fishing, headbutt, rock smash, and Ho-Oh encounters', () => {
    const files = [
      'src/world/OverworldTickerCoordinator.ts',
      'src/world/interactions/FishingInteractions.ts',
      'src/world/interactions/HeadbuttInteractions.ts',
      'src/world/interactions/RockSmashInteractions.ts',
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, rel).toContain('applyWildHeldItem(');
    }
    const hoOhSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/world/interactions/TinTowerHoOhInteractions.ts'),
      'utf8'
    );
    expect(hoOhSrc).toContain("hoOh.heldItem = 'sacred-ash'");
  });
});
