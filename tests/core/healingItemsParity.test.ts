import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { applyHealingItem, getHealingItem } from '../../src/core/healingItems';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import type { PokemonInstance, StatusCondition } from '../../src/types/game';

const raw = (file: string) => fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw', file), 'utf8');
/** ITEM_CONSTANT -> our hyphenated id. */
const toId = (c: string) => c.toLowerCase().replace(/_/g, '-');

const ALL: StatusCondition[] = ['PSN', 'TOX', 'PAR', 'SLP', 'BRN', 'FRZ'];
// Original status bit -> our conditions. TOX is the game's modern extra and rides with PSN.
const STATUS_BY_NAME: Record<string, StatusCondition[]> = {
  PSN: ['PSN', 'TOX'],
  BRN: ['BRN'],
  FRZ: ['FRZ'],
  PAR: ['PAR'],
  SLP_MASK: ['SLP'],
};

const HP_ROWS = [...raw('data__items__heal_hp.asm').matchAll(/dbw (\w+),\s+(\w+)/g)]
  .filter((m) => m[1] !== '-1')
  .map((m) => ({ id: toId(m[1]), hp: m[2] === 'MAX_STAT_VALUE' ? 999 : Number(m[2]) }));

const STATUS_ROWS = [...raw('data__items__heal_status.asm').matchAll(/db (\w+),\s+PARTYMENUTEXT_\w+,\s+(.+)$/gm)]
  .filter((m) => m[1] !== '-1')
  .map((m) => {
    const mask = m[2].trim();
    const cures = mask === '%11111111' ? ALL : STATUS_BY_NAME[mask.replace('1 << ', '')];
    return { id: toId(m[1]), cures };
  });

const BITTER_LABELS: Record<string, string> = {
  energypowder: 'Used Heal Powder or Energypowder (bitter)',
  'heal-powder': 'Used Heal Powder or Energypowder (bitter)',
  'energy-root': 'Used Energy Root (bitter)',
  'revival-herb': 'Used Revival Herb (bitter)',
};
const HAPPINESS = [
  ...raw('data__events__happiness_changes.asm').matchAll(/^\s*db\s+([+-]?\d+),\s+([+-]?\d+),\s+([+-]?\d+)\s*;\s*(.+)$/gm),
].map((m) => ({ label: m[4].trim(), loss: [-Number(m[1]), -Number(m[2]), -Number(m[3])] }));

function mon(over: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    uid: 'a', speciesId: 'cyndaquil', nickname: 'CYNDAQUIL', level: 50, types: ['Fire'],
    baseStats: { hp: 39, attack: 52, defense: 43, spAttack: 60, spDefense: 50, speed: 65 },
    stats: { hp: 500, attack: 60, defense: 50, spAttack: 70, spDefense: 60, speed: 70 },
    currentHp: 500, status: 'NONE', isTrapped: false, moves: [], catchRate: 45, ...over,
  } as PokemonInstance;
}

describe('healing items match the original data files', () => {
  it('parses the original tables', () => {
    expect(HP_ROWS.length).toBe(15);
    expect(STATUS_ROWS.length).toBe(14);
    expect(STATUS_ROWS.every((r) => r.cures?.length)).toBe(true);
  });

  it.each(HP_ROWS.map((r) => [r.id, r.hp] as const))('%s restores %i HP', (id, hp) => {
    const def = getHealingItem(id);
    expect(def, `${id} missing`).toBeDefined();
    expect(def!.heal).toBe(hp);
    const target = mon({ currentHp: 1, status: 'NONE' });
    const res = applyHealingItem(target, def!);
    expect(res.ok).toBe(true);
    expect(target.currentHp).toBe(Math.min(500, 1 + hp));
  });

  it.each(STATUS_ROWS.map((r) => [r.id, r.cures!] as const))('%s cures exactly its statuses', (id, cures) => {
    const def = getHealingItem(id);
    expect(def, `${id} missing`).toBeDefined();
    expect([...(def!.cures ?? [])].sort()).toEqual([...cures].sort());
    for (const s of ALL) {
      const target = mon({ currentHp: 300, status: s });
      const res = applyHealingItem(target, def!);
      // The first-found conscious Pokémon at partial HP: a heal item would work, so only test cure-only items.
      if (def!.heal) continue;
      expect(res.ok).toBe(cures.includes(s));
      expect(target.status).toBe(cures.includes(s) ? 'NONE' : s);
    }
  });

  it('Revive restores half, Max Revive and Revival Herb full HP, only to a fainted Pokémon', () => {
    for (const [id, frac] of [['revive', 0.5], ['max-revive', 1], ['revival-herb', 1]] as const) {
      const def = getHealingItem(id)!;
      const fainted = mon({ currentHp: 0, status: 'PAR' });
      expect(applyHealingItem(fainted, def).ok).toBe(true);
      expect(fainted.currentHp).toBe(500 * frac);
      expect(fainted.status).toBe('NONE');
      const alive = mon({ currentHp: 100 });
      expect(applyHealingItem(alive, def).ok).toBe(false);
      expect(alive.currentHp).toBe(100);
    }
  });

  it.each(Object.entries(BITTER_LABELS))('%s friendship loss matches the happiness table in every tier', (id, label) => {
    const loss = HAPPINESS.find((r) => r.label === label)!.loss;
    const starts: Array<[number, number]> = [[70, 0], [99, 0], [100, 1], [199, 1], [200, 2], [255, 2]];
    for (const [start, tier] of starts) {
      const target = mon({ currentHp: id === 'revival-herb' ? 0 : 1, status: id === 'heal-powder' ? 'PAR' : 'NONE', friendship: start });
      expect(applyHealingItem(target, getHealingItem(id)!).ok).toBe(true);
      expect(target.friendship).toBe(Math.max(0, start - loss[tier]));
    }
  });

  it('herbs and powders cost no friendship when they have no effect', () => {
    for (const id of Object.keys(BITTER_LABELS)) {
      const target = mon({ friendship: 150 });
      expect(applyHealingItem(target, getHealingItem(id)!).ok).toBe(false);
      expect(target.friendship).toBe(150);
    }
  });
});

describe('Sacred Ash from the Bag (original HealParty on the whole party)', () => {
  function useAsh(party: PokemonInstance[]) {
    resetDefaultContainers(mockDoc);
    const inventory: BagInventory = { balls: {}, items: { sacred_ash: 1 }, berries: {}, tms: [], money: 0, badges: [] };
    new BagAndMartUI('modal-container', inventory, party, vi.fn()).open('ITEMS');
    const content = mockDoc.querySelector('#bag-content') as MockElement;
    const pill = content.querySelectorAll('button').find((b) => b.innerHTML.includes('LEAD') && b.innerHTML.includes('Lv.'))!;
    pill.click();
    (content.querySelector('.use-heal-btn') as MockElement).click();
    return inventory;
  }

  it('fully heals HP, status and PP of every non-egg member and skips eggs', () => {
    const lead = mon({ uid: 'l', nickname: 'LEAD', currentHp: 0 });
    const hurt = mon({ uid: 'h', currentHp: 40, status: 'BRN', moves: [{ moveId: 'tackle', currentPp: 1, maxPp: 35 }] });
    const egg = mon({ uid: 'e', isEgg: true, currentHp: 0 });
    const inv = useAsh([lead, hurt, egg]);
    expect(inv.items!.sacred_ash).toBe(0);
    expect(lead.currentHp).toBe(500);
    expect(hurt).toMatchObject({ currentHp: 500, status: 'NONE' });
    expect(hurt.moves[0].currentPp).toBe(35);
    expect(egg.currentHp).toBe(0);
  });

  it('is refused and kept when nobody has fainted', () => {
    const hurt = mon({ nickname: 'LEAD', currentHp: 40 });
    const inv = useAsh([hurt]);
    expect(inv.items!.sacred_ash).toBe(1);
    expect(hurt.currentHp).toBe(40);
  });
});
