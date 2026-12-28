import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { BARGAIN_SHOP_ITEMS } from '../../src/world/interactions/GoldenrodUndergroundInteractions';

// Original: scripts/pokecrystal_raw/data__items__bargain_shop.asm
const asm = fs.readFileSync(
  path.resolve(__dirname, '../../scripts/pokecrystal_raw/data__items__bargain_shop.asm'),
  'utf8'
);
const original = [...asm.matchAll(/dbw\s+(\w+),\s*(\d+)/g)].map((m) => ({
  id: m[1].toLowerCase(),
  price: Number(m[2]),
}));

describe('Goldenrod bargain merchant stock matches data/items/bargain_shop.asm', () => {
  it('sells the same items in the same order', () => {
    expect(original.length).toBe(5);
    expect(BARGAIN_SHOP_ITEMS.map((i) => i.id)).toEqual(original.map((i) => i.id));
  });

  it.each(original)('$id price equals the original', ({ id, price }) => {
    const ours = BARGAIN_SHOP_ITEMS.find((i) => i.id === id)!;
    expect(ours.price).toBe(price);
  });
});
