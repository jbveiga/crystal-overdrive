import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { getHealingItem } from '../../src/core/healingItems';
import type { StatusCondition } from '../../src/types/game';

/**
 * Original: engine/items/item_effects.asm HealStatus clears SUBSTATUS_TOXIC and SUBSTATUS_NIGHTMARE for any
 * status-heal item used on the battle mon; Confusion only for the %11111111 items (data/items/heal_status.asm).
 * The item list and the full-cure set are read from the original table; cure lists from our item data.
 */
const ASM = readFileSync('scripts/pokecrystal_raw/data__items__heal_status.asm', 'utf8');
const rows = [...ASM.matchAll(/db (\w+),\s+\w+,\s+([^;\n]+)/g)].map((m) => ({
  id: m[1].toLowerCase().replace(/_/g, '-'),
  full: m[2].trim() === '%11111111',
}));

const setup = () => {
  const lead = PokemonFactory.create('cyndaquil', 30, ['tackle']);
  const b = new BattleStateMachine(lead, PokemonFactory.create('magikarp', 5, ['splash']));
  return { lead, b, v: getVolatile(b.volatiles, lead.uid) };
};

describe('status-cure items in a real battle Bag turn clear Toxic, Nightmare and Confusion like the original', () => {
  it('reads the original table', () => {
    expect(rows.length).toBe(14);
    expect(rows.filter((r) => r.full).map((r) => r.id).sort()).toEqual([
      'full-heal',
      'full-restore',
      'heal-powder',
      'miracleberry',
    ]);
  });

  for (const row of rows) {
    const def = getHealingItem(row.id);
    it(`${row.id}: exists in item data`, () => expect(def).toBeDefined());
    if (!def?.cures) continue;
    for (const status of def.cures) {
      it(`${row.id} curing ${status} resets toxicCount/nightmare${row.full ? ' and confusion' : ', not confusion'}`, () => {
        const { lead, b, v } = setup();
        lead.status = status as StatusCondition;
        lead.currentHp = Math.floor(lead.stats.hp / 2);
        v.toxicCount = status === 'TOX' ? 3 : 0;
        v.nightmare = status === 'SLP';
        v.confusionTurns = 3;
        b.executeRound({ type: 'USE_ITEM', itemId: row.id });
        expect(lead.status).toBe('NONE');
        expect(v.toxicCount).toBe(0);
        expect(v.nightmare).toBe(false);
        if (row.full) expect(v.confusionTurns).toBe(0);
        else expect(v.confusionTurns).toBeGreaterThan(0);
      });
    }
    it(`${row.id} on a confused Pokémon with no status ${row.full ? 'cures Confusion' : 'does nothing'}`, () => {
      const { b, v } = setup();
      v.confusionTurns = 3;
      b.executeRound({ type: 'USE_ITEM', itemId: row.id });
      if (row.full) expect(v.confusionTurns).toBe(0);
      else expect(v.confusionTurns).toBeGreaterThan(0);
    });
  }
});
