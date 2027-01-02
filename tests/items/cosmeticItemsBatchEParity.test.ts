/**
 * @fileoverview Dataset parity for Items, Marts, Gifts & Prizes cosmetic rows (batch e).
 * Originals read strictly from scripts/pokecrystal_raw/.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { ITEM_DISPLAY_NAMES } from '../../src/ui/bag/BagItemCatalogs';
import { getPpItem } from '../../src/core/ppItems';

const RAW = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');
const raw = (f: string) => fs.readFileSync(path.join(RAW, f), 'utf8');
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

describe('Items, Marts, Gifts & Prizes cosmetic batch e', () => {
  it('every Bag display name that exists in data/items/names.asm matches its spelling', () => {
    const original = new Map<string, string>();
    for (const m of raw('data__items__names.asm').matchAll(/li "([^"]+)"/g)) original.set(key(m[1]), m[1]);
    const mismatches: string[] = [];
    let matched = 0;
    for (const [id, display] of Object.entries(ITEM_DISPLAY_NAMES)) {
      const o = original.get(key(id)) ?? original.get(key(display));
      if (!o) continue; // not a Crystal item name: extra or alias
      matched++;
      if (key(o) !== key(display)) mismatches.push(`${id}: ${display} vs ${o}`);
    }
    expect(matched).toBeGreaterThan(50);
    expect(mismatches).toEqual([]);
  });

  it('fossils and Oran/Pecha berries are not Crystal item names', () => {
    const names = raw('data__items__names.asm');
    for (const n of ['DOME FOSSIL', 'HELIX FOSSIL', 'OLD AMBER', 'ORAN BERRY', 'PECHA BERRY']) {
      expect(names).not.toContain(`"${n}"`);
    }
  });

  it('MysteryBerry restores 5 PP and the other PP items 10 (RestorePPEffect)', () => {
    const asm = raw('engine__items__item_effects.asm');
    expect(asm).toMatch(/ld c, 5\s+cp MYSTERYBERRY/);
    expect(asm).toMatch(/ld c, 10\s+\.restore_some/);
    expect(getPpItem('mysteryberry')).toMatchObject({ restore: 5 });
    expect(getPpItem('ether')).toMatchObject({ restore: 10 });
  });

  it('Union Cave B2F wild table has the original species in the map and the generator fallback', () => {
    const json = JSON.parse(fs.readFileSync('public/assets/data/maps/union_cave_b2f.json', 'utf8'));
    const origBlock = raw('data__wild__johto_grass.asm').split('def_grass_wildmons UNION_CAVE_B2F')[1].split('end_grass_wildmons')[0];
    const orig = new Set([...origBlock.matchAll(/db \d+, ([A-Z_]+)/g)].map((m) => m[1].toLowerCase()));
    const shipped = new Set<string>(json.grassEncounters.map((e: { speciesId: string }) => e.speciesId));
    expect([...shipped].sort()).toEqual([...orig].sort());
    const gen = fs.readFileSync('scripts/generate-authentic-tiles.cjs', 'utf8');
    const block = gen.split("id: 'union_cave_b2f'")[1].split('buildMapFromBlk')[0];
    const genSpecies = new Set([...block.matchAll(/speciesId: '([a-z]+)'/g)].map((m) => m[1]));
    expect([...genSpecies].sort()).toEqual([...orig].sort());
  });
});
