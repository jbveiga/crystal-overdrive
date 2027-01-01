import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { Dex } from '@pkmn/dex';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { MART_MEDICINE_CATALOG } from '../../src/ui/bag/BagItemCatalogs';
import { BagPartyTargetRenderer } from '../../src/ui/bag/BagPartyTargetRenderer';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const raw = (name: string) =>
  readFileSync(resolve(__dirname, '../../scripts/pokecrystal_raw', name), 'utf8');

function parseXItemDeltas(): readonly [number, number, number] {
  const txt = raw('data__events__happiness_changes.asm');
  const m = txt.match(/db\s+([+-]?\d+),\s+([+-]?\d+),\s+([+-]?\d+)\s*;\s*X Item/);
  if (!m) throw new Error('Could not find X Item row in data__events__happiness_changes.asm');
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Parses `engine__items__item_effects.asm` to determine whether a given item's
 * effect handler calls `ChangeHappiness` with `HAPPINESS_USEDXITEM`.
 */
function parseItemGivesXItemFriendship(itemConst: string): boolean {
  const asm = raw('engine__items__item_effects.asm');
  const tableMatch = asm.match(new RegExp(`dw\\s+(\\w+)\\s+;\\s*${itemConst}\\b`));
  if (!tableMatch) {
    throw new Error(`Could not find effect handler for ${itemConst} in engine__items__item_effects.asm`);
  }
  const handler = tableMatch[1];
  const bodyMatch = asm.match(new RegExp(`^${handler}:[\\s\\S]*?(?=^\\w+:)`, 'm'));
  if (!bodyMatch) {
    throw new Error(`Could not find body of ${handler} in engine__items__item_effects.asm`);
  }
  return bodyMatch[0].includes('ld c, HAPPINESS_USEDXITEM');
}

const ALL_BATTLE_ITEM_CONSTS: Record<string, string> = {
  'x-attack': 'X_ATTACK',
  'x-defend': 'X_DEFEND',
  'x-speed': 'X_SPEED',
  'x-special': 'X_SPECIAL',
  'x-accuracy': 'X_ACCURACY',
  'dire-hit': 'DIRE_HIT',
  'guard-spec': 'GUARD_SPEC',
};

const X_ITEM_IDS = [
  'x-attack',
  'x-defend',
  'x-speed',
  'x-special',
  'dire-hit',
  'guard-spec',
] as const;

describe('Battle, Moves & Mechanics audit fixes (2026-12-29)', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  it('matches pokecrystal_raw for X Item happiness, core.asm LevelUpHappinessMod placement', () => {
    expect(parseXItemDeltas()).toEqual([1, 1, 0]);
    expect(raw('engine__items__item_effects.asm')).toContain('ld c, HAPPINESS_USEDXITEM');

    // Only X_ATTACK, X_DEFEND, X_SPEED, X_SPECIAL use XItemEffect (which calls ChangeHappiness).
    // X_ACCURACY, DIRE_HIT, and GUARD_SPEC have their own handlers with no happiness change.
    expect(parseItemGivesXItemFriendship('X_ATTACK')).toBe(true);
    expect(parseItemGivesXItemFriendship('X_DEFEND')).toBe(true);
    expect(parseItemGivesXItemFriendship('X_SPEED')).toBe(true);
    expect(parseItemGivesXItemFriendship('X_SPECIAL')).toBe(true);
    expect(parseItemGivesXItemFriendship('X_ACCURACY')).toBe(false);
    expect(parseItemGivesXItemFriendship('DIRE_HIT')).toBe(false);
    expect(parseItemGivesXItemFriendship('GUARD_SPEC')).toBe(false);

    const coreAsm = raw('engine__battle__core.asm');
    const modIdx = coreAsm.indexOf('farcall LevelUpHappinessMod');
    const loopIdx = coreAsm.indexOf('.level_loop', modIdx);
    expect(modIdx).toBeGreaterThan(0);
    expect(loopIdx).toBeGreaterThan(modIdx);
  });

  const TIER_CASES: Array<[label: string, start: number, tierIdx: 0 | 1 | 2]> = [
    ['below 100', 70, 0],
    ['100..199', 150, 1],
    ['200+', 220, 2],
  ];

  const X_ITEM_MATRIX = X_ITEM_IDS.flatMap((id) =>
    TIER_CASES.map(([label, start, tierIdx]) => [id, label, start, tierIdx] as const)
  );

  it.each(X_ITEM_MATRIX)(
    'Bag X item %s (%s) matches engine__items__item_effects.asm happiness behavior',
    (itemId, _label, start, tierIdx) => {
      const deltas = parseXItemDeltas();
      const givesFriendship = parseItemGivesXItemFriendship(ALL_BATTLE_ITEM_CONSTS[itemId]);
      const target = PokemonFactory.create('pikachu', 15);
      target.nickname = 'SPARKY';
      target.friendship = start;

      const inventory: BagInventory = {
        balls: {},
        items: { [itemId]: 1 },
        berries: {},
        tms: [],
        money: 0,
        badges: [],
      };
      const bag = new BagAndMartUI('modal-container', inventory, [target], vi.fn());
      bag.open('ITEMS');

      const content = mockDoc.querySelector('#bag-content') as MockElement;
      const partyPill = content
        .querySelectorAll('button')
        .find((b) => b.innerHTML.includes('SPARKY') && b.innerHTML.includes('Lv.'));
      expect(partyPill).toBeTruthy();
      partyPill!.click();

      const useBtn = (mockDoc.querySelector('#bag-content') as MockElement).querySelector(
        '.use-med-btn'
      ) as MockElement;
      expect(useBtn).toBeTruthy();
      useBtn.click();

      const expected = givesFriendship ? Math.min(255, start + deltas[tierIdx]) : start;
      expect(target.friendship).toBe(expected);
      expect(inventory.items![itemId]).toBe(0);
    }
  );

  it('x-accuracy does not raise friendship via BagPartyTargetRenderer.useMedicineOnTarget (matches XAccuracyEffect)', () => {
    expect(parseItemGivesXItemFriendship('X_ACCURACY')).toBe(false);
    for (const [, start] of TIER_CASES) {
      const target = PokemonFactory.create('eevee', 10);
      target.friendship = start;
      const inventory: BagInventory = {
        balls: {},
        items: { 'x-accuracy': 1 },
        berries: {},
        tms: [],
        money: 0,
        badges: [],
      };
      const med = {
        id: 'x-accuracy',
        name: 'X Accuracy',
        price: 950,
        badgeLabel: '+ACC BOOST',
        desc: 'Raises accuracy.',
        icon: '🎯',
      };
      const ok = BagPartyTargetRenderer.useMedicineOnTarget({
        med,
        inventory,
        target,
        showFeedback: vi.fn(),
        reRender: vi.fn(),
      });
      expect(ok).toBe(true);
      expect(target.friendship).toBe(start);
      expect(inventory.items!['x-accuracy']).toBe(0);
    }
    // Sanity check that every X item in the catalog is covered by X_ITEM_IDS
    const catalogXIds = MART_MEDICINE_CATALOG.filter(
      (m) => m.id.startsWith('x-') || m.id === 'dire-hit' || m.id === 'guard-spec'
    ).map((m) => m.id);
    expect(catalogXIds).toEqual([...X_ITEM_IDS]);
  });

  const ALL_BATTLE_ITEM_TABLE = Object.entries(ALL_BATTLE_ITEM_CONSTS).map(([id, itemConst]) => ({
    id,
    itemConst,
    givesFriendship: parseItemGivesXItemFriendship(itemConst),
  }));

  it.each(ALL_BATTLE_ITEM_TABLE)(
    'battle item table: $id ($itemConst) friendship parity across all tiers (givesFriendship=$givesFriendship)',
    ({ id, givesFriendship }) => {
      const deltas = parseXItemDeltas();
      const catalogDef = MART_MEDICINE_CATALOG.find((m) => m.id === id);
      const med = catalogDef ?? {
        id,
        name: 'X Accuracy',
        price: 950,
        badgeLabel: '+ACC BOOST',
        desc: 'Raises accuracy.',
        icon: '🎯',
      };

      for (const [, start, tierIdx] of TIER_CASES) {
        resetDefaultContainers(mockDoc);
        const target = PokemonFactory.create('pikachu', 15);
        target.nickname = 'PIKA';
        target.friendship = start;
        const inventory: BagInventory = {
          balls: {},
          items: { [id]: 1 },
          berries: {},
          tms: [],
          money: 0,
          badges: [],
        };
        const feedback = vi.fn();
        if (catalogDef) {
          const bag = new BagAndMartUI('modal-container', inventory, [target], vi.fn());
          bag.open('ITEMS');
          const content = mockDoc.querySelector('#bag-content') as MockElement;
          const partyPill = content
            .querySelectorAll('button')
            .find((b) => b.innerHTML.includes('PIKA') && b.innerHTML.includes('Lv.'));
          expect(partyPill).toBeTruthy();
          partyPill!.click();
          const useBtn = (mockDoc.querySelector('#bag-content') as MockElement).querySelector(
            '.use-med-btn'
          ) as MockElement;
          expect(useBtn).toBeTruthy();
          useBtn.click();
        } else {
          const ok = BagPartyTargetRenderer.useMedicineOnTarget({
            med,
            inventory,
            target,
            showFeedback: feedback,
            reRender: vi.fn(),
          });
          expect(ok).toBe(true);
          expect(feedback.mock.calls[0][0]).not.toContain('friendship');
        }

        const expected = givesFriendship ? Math.min(255, start + deltas[tierIdx]) : start;
        expect(target.friendship).toBe(expected);
        expect(inventory.items![id]).toBe(0);
      }
    }
  );

  it('PokemonFactory.getMoveData maps positive non-self boosts (e.g. Swagger, Flatter) to target: foe', () => {
    const swagger = PokemonFactory.getMoveData('swagger');
    expect(swagger.statChanges).toMatchObject({ target: 'foe', stat: 'atk', stages: 2 });

    const flatter = PokemonFactory.getMoveData('flatter');
    expect(flatter.statChanges).toMatchObject({ target: 'foe', stat: 'spa', stages: 1 });

    // Every Gen 1-2 move with dexMove.boosts (except curse) must match dexMove.target === 'self'
    const movesWithBoosts = Dex.moves
      .all()
      .filter((m) => m.num >= 1 && m.num <= 251 && m.boosts && m.id !== 'curse');
    expect(movesWithBoosts.length).toBeGreaterThan(20);
    for (const dexMove of movesWithBoosts) {
      const move = PokemonFactory.getMoveData(dexMove.id);
      if (!move.statChanges) continue;
      const expectedTarget = dexMove.target === 'self' ? 'self' : 'foe';
      expect(move.statChanges.target, `move ${dexMove.id}`).toBe(expectedTarget);
    }
  });
});
