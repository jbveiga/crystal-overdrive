/**
 * Day Care breeding parity with engine/pokemon/breeding.asm and engine/events/happiness_egg.asm
 * (original files read from scripts/pokecrystal_raw/).
 * Egg groups of all 251 species, compatibility of every pair, and the egg chance per score.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Dex } from '@pkmn/dex';
import { DayCareManager } from '../../src/world/DayCareManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { PokemonInstance } from '../../src/types/game';

const RAW = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const GROUP: Record<string, string> = {
  EGG_MONSTER: 'Monster', EGG_WATER_1: 'Water 1', EGG_BUG: 'Bug', EGG_FLYING: 'Flying',
  EGG_GROUND: 'Field', EGG_FAIRY: 'Fairy', EGG_PLANT: 'Grass', EGG_HUMANSHAPE: 'Human-Like',
  EGG_WATER_3: 'Water 3', EGG_MINERAL: 'Mineral', EGG_INDETERMINATE: 'Amorphous',
  EGG_WATER_2: 'Water 2', EGG_DITTO: 'Ditto', EGG_DRAGON: 'Dragon', EGG_NONE: 'Undiscovered',
};

const original = fs
  .readdirSync(RAW)
  .filter((f) => f.startsWith('data__pokemon__base_stats__') && !f.includes('__tmhm'))
  .map((f) => {
    const text = fs.readFileSync(path.join(RAW, f), 'utf8');
    const m = text.match(/dn (EGG_\w+), (EGG_\w+) ; egg groups/);
    const id = f.replace('data__pokemon__base_stats__', '').replace('.asm', '').replace(/[^a-z0-9]/g, '');
    return { id, groups: m ? [GROUP[m[1]], GROUP[m[2]]] : [] };
  });

function mon(speciesId: string, gender: 'M' | 'F', otId: string): PokemonInstance {
  return { ...PokemonFactory.create(speciesId, 10), gender, otId };
}

/** CheckBreedmonCompatibility, group and gender part, without DVs (the game has none). */
function originalBreeds(a: { id: string; groups: string[] }, b: { id: string; groups: string[] }, ga: string, gb: string): boolean {
  if (a.groups[0] === 'Undiscovered' || b.groups[0] === 'Undiscovered') return false;
  const ditto = a.id === 'ditto' || b.id === 'ditto';
  if (a.id === 'ditto' && b.id === 'ditto') return false;
  if (!ditto && !a.groups.some((g) => b.groups.includes(g))) return false;
  return ditto || ga !== gb;
}

describe('Day Care breeding parity', () => {
  it('reads all 251 original base stat files', () => {
    expect(original).toHaveLength(251);
    expect(original.every((o) => o.groups.length === 2 && !o.groups.includes(undefined as never))).toBe(true);
  });

  it('every species has the original egg groups', () => {
    const wrong = original.filter((o) => {
      const dex = [...Dex.species.get(o.id).eggGroups].sort().join('|');
      return dex !== [...new Set(o.groups)].sort().join('|');
    });
    expect(wrong.map((o) => `${o.id}: ${Dex.species.get(o.id).eggGroups} vs ${o.groups}`)).toEqual([]);
  });

  it('every pair of species (both genders) breeds exactly as the original', () => {
    const wrong: string[] = [];
    for (const a of original) {
      for (const b of original) {
        for (const [ga, gb] of [['F', 'M'], ['M', 'M']] as const) {
          const info = DayCareManager.evaluateCompatibility(mon(a.id, ga, '1'), mon(b.id, gb, '2'));
          if ((info.tier > 0) !== originalBreeds(a, b, ga, gb)) wrong.push(`${a.id} ${ga} + ${b.id} ${gb}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);

  it('scores are 254 / 177 / 128 / 51 by species and Original Trainer', () => {
    const score = (a: string, b: string, sameOt: boolean) =>
      DayCareManager.evaluateCompatibility(mon(a, 'F', '1'), mon(b, 'M', sameOt ? '1' : '2')).score;
    expect(score('pikachu', 'pikachu', false)).toBe(254);
    expect(score('pikachu', 'pikachu', true)).toBe(177);
    expect(score('pikachu', 'clefairy', false)).toBe(128);
    expect(score('pikachu', 'clefairy', true)).toBe(51);
  });

  it('an egg comes with a random byte below 80 / 40 / 30 / 10 for those scores (31% / 16% / 12% / 4%)', () => {
    const rows: Array<[string, string, boolean, number]> = [
      ['pikachu', 'pikachu', false, 80],
      ['pikachu', 'pikachu', true, 40],
      ['pikachu', 'clefairy', false, 30],
      ['pikachu', 'clefairy', true, 10],
    ];
    for (const [a, b, sameOt, limit] of rows) {
      for (const [byte, egg] of [[limit - 1, true], [limit, false]] as const) {
        const dc = new DayCareManager();
        dc.deposit(mon(a, 'F', '1'));
        dc.deposit(mon(b, 'M', sameOt ? '1' : '2'));
        dc.loadState({ ...dc.getState(), stepCounter: 255 });
        const rnd = vi.spyOn(Math, 'random').mockReturnValue((byte + 0.5) / 256);
        dc.onStepTaken();
        rnd.mockRestore();
        expect(dc.isEggReady(), `${a}+${b} sameOt=${sameOt} byte=${byte}`).toBe(egg);
      }
    }
  });
});
