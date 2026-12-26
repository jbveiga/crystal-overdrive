import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { checkBattleTowerRules } from '../../src/world/battleTowerRules';
import { createBattleTowerInteractions } from '../../src/world/interactions/BattleTowerInteractions';

const raw = fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw/data__text__common_3.asm'), 'utf8');
const mon = (speciesId: string, heldItem?: string, isEgg = false) => ({ speciesId, heldItem, isEgg, level: 30, currentHp: 10 });

const enter = (party: any[]) => {
  const pages: string[] = [];
  let battles = 0;
  const reg = createBattleTowerInteractions()[0];
  reg.handler({ speaker: 'x' } as any, {} as any, {
    playerParty: party, storyFlags: new Set(), inventory: { items: {} },
    openDialogue: (l: string[], _s: string, cb?: () => void) => { pages.push(...l); cb?.(); },
    showToast: () => {}, saveCurrentGame: () => {},
    triggerBattle: (_p: any, o: any) => { battles++; expect(o.inBattleTower).toBe(true); },
  } as any);
  return { pages, battles };
};

describe('Battle Tower entry rules (rules.asm)', () => {
  it('rule texts match the original common_3.asm', () => {
    for (const t of ['Only three #MON', 'must all be', 'must not hold the', "You can't take an", 'EGG!']) expect(raw).toContain(t);
  });

  const table: [string, any[], number][] = [
    ['three different species, no items', [mon('pikachu'), mon('raticate'), mon('geodude')], 0],
    ['three different items', [mon('pikachu', 'berry'), mon('raticate', 'leftovers'), mon('geodude', 'miracleberry')], 0],
    ['two parties members only', [mon('pikachu'), mon('raticate')], 1],
    ['four members', [mon('pikachu'), mon('raticate'), mon('geodude'), mon('onix')], 1],
    ['six members', ['a', 'b', 'c', 'd', 'e', 'f'].map((s) => mon(s)), 1],
    ['duplicate species', [mon('pikachu'), mon('pikachu'), mon('geodude')], 1],
    ['duplicate held item', [mon('pikachu', 'berry'), mon('raticate', 'berry'), mon('geodude')], 1],
    ['an Egg', [mon('pikachu'), mon('raticate'), mon('togepi', undefined, true)], 1],
    ['duplicate Egg species is skipped by uniqueness but still refused', [mon('pikachu'), mon('togepi', undefined, true), mon('togepi', undefined, true)], 1],
  ];
  for (const [name, party, nFails] of table) {
    it(`${name}: ${nFails ? 'refused at the receptionist' : 'allowed'}`, () => {
      expect(checkBattleTowerRules(party).length >= 1).toBe(nFails > 0);
      const r = enter(party);
      if (nFails) {
        expect(r.battles).toBe(0);
        expect(r.pages.join(' ')).toContain('not ready');
        expect(r.pages.join(' ')).toContain('Please return');
      } else {
        expect(r.battles).toBeGreaterThan(0);
      }
    });
  }

  it('species, item and egg refusals name the right rule', () => {
    expect(checkBattleTowerRules([mon('a'), mon('a'), mon('b')])).toEqual(['The 3 POKéMON must all be different kinds.']);
    expect(checkBattleTowerRules([mon('a', 'x'), mon('b', 'x'), mon('c')])).toEqual(['The 3 POKéMON must not hold the same items.']);
    expect(checkBattleTowerRules([mon('a'), mon('b'), mon('c', undefined, true)])).toEqual(["You can't take an EGG!"]);
  });
});
