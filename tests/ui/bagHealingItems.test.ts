import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, MART_MEDICINE_CATALOG, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BITTER_HERB_SHOP_ITEMS } from '../../src/world/interactions/GoldenrodUndergroundInteractions';
import type { PokemonInstance, StatusCondition } from '../../src/types/game';

type Bucket = 'items' | 'berries';
type Spec = { hp?: number; cures?: StatusCondition[]; revive?: number };

/** Expected effect of every healing item, by hyphenated id. HP 999 = full. */
const HP_ALL: StatusCondition[] = ['PSN', 'TOX', 'PAR', 'SLP', 'BRN', 'FRZ'];
const EXPECTED: Record<string, Spec> = {
  potion: { hp: 20 }, 'super-potion': { hp: 50 }, 'hyper-potion': { hp: 200 }, 'max-potion': { hp: 999 },
  'full-restore': { hp: 999, cures: HP_ALL }, 'fresh-water': { hp: 50 }, 'soda-pop': { hp: 60 },
  lemonade: { hp: 80 }, 'moomoo-milk': { hp: 100 }, 'rage-candy-bar': { hp: 20 },
  antidote: { cures: ['PSN', 'TOX'] }, 'parlyz-heal': { cures: ['PAR'] }, awakening: { cures: ['SLP'] },
  'burn-heal': { cures: ['BRN'] }, 'ice-heal': { cures: ['FRZ'] }, 'full-heal': { cures: HP_ALL },
  revive: { revive: 0.5 }, 'max-revive': { revive: 1 }, 'sacred-ash': { revive: 1 },
  energypowder: { hp: 50 }, 'energy-root': { hp: 200 }, 'heal-powder': { cures: HP_ALL },
  'revival-herb': { revive: 1 }, berry: { hp: 10 }, 'gold-berry': { hp: 30 },
  psncureberry: { cures: ['PSN', 'TOX'] }, przcureberry: { cures: ['PAR'] }, 'mint-berry': { cures: ['SLP'] },
  'ice-berry': { cures: ['BRN'] }, 'burnt-berry': { cures: ['FRZ'] }, 'oran-berry': { hp: 10 },
  'pecha-berry': { cures: ['PSN', 'TOX'] },
};

/** Items in the game's sources that have no field healing effect of this kind. */
const NOT_HEALING = /ball$|apricorn|^tm|^hm|repel|stone|^x-|dire-hit|guard-spec|^hp-up|protein|iron|carbos|calcium|rare-candy|pp-up|ether|elixer|mysteryberry|bitter-berry|nugget|stardust|star-piece|escape-rope|coin|charcoal|mystic-water|nevermeltice|smoke-ball|focus-band|berserk-gene|dragon-fang|dragon-scale|machine-part/i;

const norm = (id: string) => id.replace(/_/g, '-');

/** Every (bucket, key) the game really puts in the Bag, spelled the way it is stored. */
function healingStacks(): Array<[Bucket, string]> {
  const data = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/data/overworld_items.json'), 'utf8'));
  const found = new Set<string>();
  const walk = (o: any): void => {
    if (!o || typeof o !== 'object') return;
    // Item balls are stored hyphenated; berries keep the raw id.
    if (o.itemId) found.add(o.itemId.includes('berry') ? `berries:${o.itemId}` : `items:${norm(o.itemId)}`);
    if (o.berryId) found.add(`berries:${o.berryId}`);
    Object.values(o).forEach(walk);
  };
  walk(data);
  for (const i of BITTER_HERB_SHOP_ITEMS) found.add(`items:${i.id}`);
  for (const i of MART_MEDICINE_CATALOG) found.add(`items:${i.id}`);
  [
    'items:moomoo-milk', // MooMoo Farm
    'items:rage-candy-bar', // Mahogany salesman
    'items:berry', // Bug Contest prize
    'items:sacred_ash', 'items:revival_herb', 'items:heal_powder', 'items:energy_root', // Ruins of Alph vaults
    'items:energypowder', 'items:oran_berry', 'items:pecha_berry',
  ].forEach((k) => found.add(k));
  const stacks = [...found]
    .map((k) => k.split(':') as [Bucket, string])
    .filter(([, id]) => !NOT_HEALING.test(norm(id)));
  // Ids no data source hands out yet (e.g. Burn Heal) are still proven on the screen.
  for (const id of Object.keys(EXPECTED)) {
    if (!stacks.some(([, k]) => norm(k) === id)) stacks.push(['items', id]);
  }
  return stacks;
}

const STACKS = healingStacks();

function mon(over: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    uid: 'a', speciesId: 'cyndaquil', nickname: 'CYNDAQUIL', level: 50, types: ['Fire'],
    baseStats: { hp: 39, attack: 52, defense: 43, spAttack: 60, spDefense: 50, speed: 65 },
    stats: { hp: 500, attack: 60, defense: 50, spAttack: 70, spDefense: 60, speed: 70 },
    currentHp: 500, status: 'NONE', isTrapped: false, moves: [], catchRate: 45, ...over,
  };
}

function content(): MockElement {
  return mockDoc.querySelector('#bag-content') as MockElement;
}

/** Opens the Bag, clicks the second party pill, and returns the card button for the stack. */
function openBag(bucket: Bucket, key: string, target: PokemonInstance, count = 2) {
  resetDefaultContainers(mockDoc);
  const inventory: BagInventory = { balls: {}, items: {}, berries: {}, tms: [], money: 0, badges: [] };
  inventory[bucket]![key] = count;
  const lead = mon({ uid: 'b', nickname: 'LEAD' });
  const onChange = vi.fn();
  new BagAndMartUI('modal-container', inventory, [lead, target], onChange).open('ITEMS');
  const pill = content().querySelectorAll('button').find((b) => b.innerHTML.includes(target.nickname) && b.innerHTML.includes('Lv.'))!;
  pill.click();
  const button = () => content().querySelector('.use-heal-btn') ?? content().querySelector('.use-med-btn');
  const banner = mockDoc.querySelector('#bag-feedback-banner') as MockElement;
  return { inventory, lead, onChange, banner, button, left: () => inventory[bucket]![key] };
}

/** A Pokémon the item works on, and what it should look like afterwards. */
function successCase(spec: Spec): [PokemonInstance, number, StatusCondition] {
  if (spec.revive) return [mon({ currentHp: 0 }), 500 * spec.revive, 'NONE'];
  if (spec.hp) return [mon({ currentHp: 1 }), Math.min(500, 1 + spec.hp), 'NONE'];
  return [mon({ currentHp: 300, status: spec.cures![0] }), 300, 'NONE'];
}

/** Healthy conscious Pokémon: nothing may work on it. */
function refusalCases(spec: Spec): PokemonInstance[] {
  const cases = [mon(), mon({ isEgg: true, currentHp: 0 })];
  if (!spec.revive) cases.push(mon({ currentHp: 0, status: spec.cures?.[0] ?? 'NONE' }));
  if (spec.cures && !spec.hp) {
    const other = HP_ALL.find((s) => !spec.cures!.includes(s));
    cases.push(mon({ currentHp: 100 }));
    cases.push(mon({ currentHp: 100, status: undefined }));
    if (other) cases.push(mon({ status: other }));
  }
  return cases;
}

describe('Bag: healing items used from the real screen', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('covers every healing source', () => {
    const missing = STACKS.filter(([, id]) => !EXPECTED[norm(id)]).map(([, id]) => id);
    expect(missing).toEqual([]);
  });

  it.each(STACKS)('%s %s: works on the chosen Pokémon and uses one up', (bucket, key) => {
    const [target, hp, status] = successCase(EXPECTED[norm(key)]);
    const bag = openBag(bucket, key, target);
    bag.button()!.click();
    expect(target.currentHp).toBe(hp);
    expect(target.status).toBe(status);
    expect(bag.left()).toBe(1);
    expect(bag.onChange).toHaveBeenCalled();
    expect(bag.lead.currentHp).toBe(500);
    expect(bag.banner.style.borderColor).toBe('#10B981');
  });

  it.each(STACKS)('%s %s: refuses without effect and keeps the count', (bucket, key) => {
    for (const target of refusalCases(EXPECTED[norm(key)])) {
      const before = { hp: target.currentHp, status: target.status, friendship: target.friendship };
      const bag = openBag(bucket, key, target);
      bag.button()!.click();
      expect({ hp: target.currentHp, status: target.status, friendship: target.friendship }).toEqual(before);
      expect(bag.left()).toBe(2);
      expect(bag.onChange).not.toHaveBeenCalled();
      expect(bag.banner.style.borderColor).toBe('#EE4238');
    }
  });

  it('Full Restore also cures a full-HP Pokémon', () => {
    const target = mon({ status: 'PAR' });
    const bag = openBag('items', 'full-restore', target);
    bag.button()!.click();
    expect(target.status).toBe('NONE');
    expect(bag.left()).toBe(1);
  });

  it('Sacred Ash revives every fainted party member', () => {
    const target = mon({ currentHp: 0 });
    const bag = openBag('items', 'sacred_ash', target);
    bag.lead.currentHp = 0;
    bag.button()!.click();
    expect([bag.lead.currentHp, target.currentHp]).toEqual([500, 500]);
  });

  it.each([
    ['energypowder', 70, 65], ['heal_powder', 150, 145], ['energy_root', 220, 205], ['revival_herb', 70, 55],
  ])('%s lowers friendship from %i to %i', (key, from, to) => {
    const [target] = successCase(EXPECTED[norm(key)]);
    target.friendship = from;
    openBag('items', key, target).button()!.click();
    expect(target.friendship).toBe(to);
  });

  it('the card disappears after the last one is used', () => {
    const bag = openBag('berries', 'gold_berry', mon({ currentHp: 1 }), 1);
    bag.button()!.click();
    expect(bag.button()).toBeNull();
  });

  it.each(['red_apricorn', 'mysteryberry', 'bitter_berry'])('%s gets no Use button', (key) => {
    expect(openBag('berries', key, mon({ currentHp: 1 })).button()).toBeNull();
  });
});
