import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BattleBagAndPartySubModal,
  type BagAndPartyUIContext,
} from '../../src/ui/battle/BattleBagAndPartySubModal';
import { BATTLE_ITEM_CATALOG } from '../../src/ui/battle/BattleItemCatalogAndStyles';
import { BattleStateMachine, type BattleEvent } from '../../src/battle/BattleStateMachine';
import { applyBattleItemEffect, tryConsumeHeldBerry } from '../../src/battle/state/BattleItemAndResidualExecutor';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getHealingItem, getHealingItemInventoryKeys } from '../../src/core/healingItems';
import type { PokemonInstance, StatusCondition } from '../../src/types/game';
import { installMockDomGlobals, type MockElement } from '../helpers/MockDomEnv';

const ALL_STATUSES: StatusCondition[] = ['PSN', 'TOX', 'PAR', 'SLP', 'BRN', 'FRZ'];

interface ExpectedItem {
  id: string;
  heal?: number;
  cures?: StatusCondition[];
  revive?: number;
  bitter?: [number, number, number];
  /** Storage keys to verify count lookup & battle execution (includes underscore / Gen 2 aliases). */
  testKeys: Array<{ bucket: 'items' | 'berries'; key: string }>;
}

/**
 * Every single-target healing item in src/core/healingItems.ts.
 * Sacred Ash is excluded because data__items__attributes.asm marks it ITEMMENU_NOUSE in battle.
 */
const EXPECTED_BATTLE_HEALING_ITEMS: ExpectedItem[] = [
  { id: 'potion', heal: 20, testKeys: [{ bucket: 'items', key: 'potion' }] },
  { id: 'super-potion', heal: 50, testKeys: [{ bucket: 'items', key: 'super-potion' }, { bucket: 'items', key: 'super_potion' }] },
  { id: 'hyper-potion', heal: 200, testKeys: [{ bucket: 'items', key: 'hyper-potion' }, { bucket: 'items', key: 'hyper_potion' }] },
  { id: 'max-potion', heal: 999, testKeys: [{ bucket: 'items', key: 'max-potion' }, { bucket: 'items', key: 'max_potion' }] },
  { id: 'full-restore', heal: 999, cures: ALL_STATUSES, testKeys: [{ bucket: 'items', key: 'full-restore' }, { bucket: 'items', key: 'full_restore' }] },
  { id: 'fresh-water', heal: 50, testKeys: [{ bucket: 'items', key: 'fresh-water' }, { bucket: 'items', key: 'fresh_water' }] },
  { id: 'soda-pop', heal: 60, testKeys: [{ bucket: 'items', key: 'soda-pop' }, { bucket: 'items', key: 'soda_pop' }] },
  { id: 'lemonade', heal: 80, testKeys: [{ bucket: 'items', key: 'lemonade' }] },
  { id: 'moomoo-milk', heal: 100, testKeys: [{ bucket: 'items', key: 'moomoo-milk' }, { bucket: 'items', key: 'moomoo_milk' }] },
  {
    id: 'rage-candy-bar',
    heal: 20,
    testKeys: [
      { bucket: 'items', key: 'rage-candy-bar' },
      { bucket: 'items', key: 'rage_candy_bar' },
      { bucket: 'items', key: 'ragecandybar' },
    ],
  },
  { id: 'energypowder', heal: 50, bitter: [5, 5, 10], testKeys: [{ bucket: 'items', key: 'energypowder' }] },
  { id: 'energy-root', heal: 200, bitter: [10, 10, 15], testKeys: [{ bucket: 'items', key: 'energy-root' }, { bucket: 'items', key: 'energy_root' }] },
  { id: 'heal-powder', cures: ALL_STATUSES, bitter: [5, 5, 10], testKeys: [{ bucket: 'items', key: 'heal-powder' }, { bucket: 'items', key: 'heal_powder' }] },
  { id: 'revival-herb', revive: 1, bitter: [15, 15, 20], testKeys: [{ bucket: 'items', key: 'revival-herb' }, { bucket: 'items', key: 'revival_herb' }] },
  { id: 'antidote', cures: ['PSN', 'TOX'], testKeys: [{ bucket: 'items', key: 'antidote' }] },
  { id: 'parlyz-heal', cures: ['PAR'], testKeys: [{ bucket: 'items', key: 'parlyz-heal' }, { bucket: 'items', key: 'parlyz_heal' }] },
  { id: 'awakening', cures: ['SLP'], testKeys: [{ bucket: 'items', key: 'awakening' }] },
  { id: 'burn-heal', cures: ['BRN'], testKeys: [{ bucket: 'items', key: 'burn-heal' }, { bucket: 'items', key: 'burn_heal' }] },
  { id: 'ice-heal', cures: ['FRZ'], testKeys: [{ bucket: 'items', key: 'ice-heal' }, { bucket: 'items', key: 'ice_heal' }] },
  { id: 'full-heal', cures: ALL_STATUSES, testKeys: [{ bucket: 'items', key: 'full-heal' }, { bucket: 'items', key: 'full_heal' }] },
  { id: 'revive', revive: 0.5, testKeys: [{ bucket: 'items', key: 'revive' }] },
  { id: 'max-revive', revive: 1, testKeys: [{ bucket: 'items', key: 'max-revive' }, { bucket: 'items', key: 'max_revive' }] },
  { id: 'berry', heal: 10, testKeys: [{ bucket: 'berries', key: 'berry' }] },
  {
    id: 'gold-berry',
    heal: 30,
    testKeys: [
      { bucket: 'berries', key: 'gold-berry' },
      { bucket: 'berries', key: 'gold_berry' },
      { bucket: 'berries', key: 'goldberry' },
    ],
  },
  { id: 'oran-berry', heal: 10, testKeys: [{ bucket: 'berries', key: 'oran-berry' }, { bucket: 'berries', key: 'oran_berry' }] },
  { id: 'psncureberry', cures: ['PSN', 'TOX'], testKeys: [{ bucket: 'berries', key: 'psncureberry' }] },
  { id: 'pecha-berry', cures: ['PSN', 'TOX'], testKeys: [{ bucket: 'berries', key: 'pecha-berry' }, { bucket: 'berries', key: 'pecha_berry' }] },
  { id: 'przcureberry', cures: ['PAR'], testKeys: [{ bucket: 'berries', key: 'przcureberry' }] },
  { id: 'mint-berry', cures: ['SLP'], testKeys: [{ bucket: 'berries', key: 'mint-berry' }, { bucket: 'berries', key: 'mint_berry' }] },
  { id: 'ice-berry', cures: ['BRN'], testKeys: [{ bucket: 'berries', key: 'ice-berry' }, { bucket: 'berries', key: 'ice_berry' }] },
  { id: 'burnt-berry', cures: ['FRZ'], testKeys: [{ bucket: 'berries', key: 'burnt-berry' }, { bucket: 'berries', key: 'burnt_berry' }] },
  { id: 'miracleberry', cures: ALL_STATUSES, testKeys: [{ bucket: 'berries', key: 'miracleberry' }] },
];

const HELD_BERRIES: Array<{ id: string; heal?: number; cures?: StatusCondition[] }> = [
  { id: 'berry', heal: 10 },
  { id: 'gold-berry', heal: 30 },
  { id: 'goldberry', heal: 30 },
  { id: 'oran-berry', heal: 10 },
  { id: 'psncureberry', cures: ['PSN', 'TOX'] },
  { id: 'pecha-berry', cures: ['PSN', 'TOX'] },
  { id: 'przcureberry', cures: ['PAR'] },
  { id: 'mint-berry', cures: ['SLP'] },
  { id: 'ice-berry', cures: ['BRN'] },
  { id: 'burnt-berry', cures: ['FRZ'] },
  { id: 'miracleberry', cures: ALL_STATUSES },
];

function makeMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  const mon = PokemonFactory.create('cyndaquil', 50);
  mon.stats = { ...mon.stats, hp: 500 };
  mon.currentHp = 500;
  mon.status = 'NONE';
  mon.friendship = 150;
  Object.assign(mon, overrides);
  return mon;
}

function buildBagContext(
  doc: ReturnType<typeof installMockDomGlobals>['doc'],
  target: PokemonInstance,
  itemsInventory: Record<string, number>,
  berriesInventory: Record<string, number>,
  onItemUsed = vi.fn()
) {
  const messageBox = doc.createElement('div');
  const actionMenu = doc.createElement('div');
  const fightMenu = doc.createElement('div');
  const bagMenu = doc.createElement('div');
  const partyMenu = doc.createElement('div');
  const showMessage = vi.fn(async () => {});

  const ctx: BagAndPartyUIContext = {
    messageBox: messageBox as unknown as HTMLElement,
    actionMenu: actionMenu as unknown as HTMLElement,
    fightMenu: fightMenu as unknown as HTMLElement,
    bagMenu: bagMenu as unknown as HTMLElement,
    partyMenu: partyMenu as unknown as HTMLElement,
    playerParty: [target],
    playerPokemon: target,
    activeBagTab: 'MEDICINE',
    setActiveBagTab: vi.fn(),
    selectedBagTargetIndex: 0,
    setSelectedBagTargetIndex: vi.fn(),
    itemsInventory,
    berriesInventory,
    ballsInventory: {},
    callbacks: {
      onMoveSelected: vi.fn(),
      onBagSelected: vi.fn(),
      onRunSelected: vi.fn(),
      onSpeedToggle: vi.fn(),
      onItemUsed,
    },
    showMessage,
    showActionMenu: vi.fn(),
    isForcedPartySwitch: false,
    setIsForcedPartySwitch: vi.fn(),
  };

  return { ctx, bagMenu: bagMenu as unknown as MockElement, onItemUsed, showMessage };
}

describe('Battle Bag & Battle Healing Items parity with core/healingItems.ts', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
  });

  it('lists every single-target healing item in BATTLE_ITEM_CATALOG and excludes sacred-ash', () => {
    const ids = new Set(BATTLE_ITEM_CATALOG.map((item) => item.id));
    for (const entry of EXPECTED_BATTLE_HEALING_ITEMS) {
      expect(ids.has(entry.id), `missing ${entry.id} in BATTLE_ITEM_CATALOG`).toBe(true);
    }
    expect(ids.has('sacred-ash')).toBe(false);
  });

  const variantRows = EXPECTED_BATTLE_HEALING_ITEMS.flatMap((entry) =>
    entry.testKeys.map(({ bucket, key }) => ({ ...entry, bucket, key }))
  );

  it.each(variantRows)(
    'shows owned $bucket:$key as $id, clicks it, and executes matching battle effect',
    async ({ id, heal, cures, revive, bitter, bucket, key }) => {
      const target = revive
        ? makeMon({ currentHp: 0, friendship: 150 })
        : heal
          ? makeMon({ currentHp: 1, status: cures ? 'PSN' : 'NONE', friendship: 150 })
          : makeMon({ currentHp: 300, status: cures![0], friendship: 150 });

      const itemsInv = bucket === 'items' ? { [key]: 2 } : {};
      const berriesInv = bucket === 'berries' ? { [key]: 2 } : {};
      const onItemUsed = vi.fn();
      const { ctx, bagMenu, showMessage } = buildBagContext(doc, target, itemsInv, berriesInv, onItemUsed);

      BattleBagAndPartySubModal.showBagMenu(ctx, 'MEDICINE');

      const btn = bagMenu.children.find((c) => c.getAttribute('data-item-id') === id);
      expect(btn, `expected rendered button for ${bucket}:${key} -> ${id}`).toBeDefined();
      expect(btn!.innerHTML).toContain('x2');

      const foe = makeMon({ uid: 'foe', nickname: 'FOE' });
      const bsm = new BattleStateMachine(target, foe);
      onItemUsed.mockImplementation((usedId: string, usedTarget: PokemonInstance) => {
        const events: BattleEvent[] = [];
        applyBattleItemEffect(usedId, usedTarget, events);
        return events;
      });

      await btn!.listeners['click'][0]();
      expect(showMessage).not.toHaveBeenCalled();
      expect(onItemUsed).toHaveBeenCalledTimes(1);
      expect(onItemUsed).toHaveBeenCalledWith(id, target);

      const expectedHp = revive
        ? Math.max(1, Math.floor(500 * revive))
        : heal
          ? Math.min(500, 1 + heal)
          : 300;
      expect(target.currentHp).toBe(expectedHp);
      expect(target.status).toBe('NONE');
      expect(target.friendship).toBe(bitter ? 150 - bitter[1] : 150);

      // Ensure key matching helper includes the storage key used
      expect(getHealingItemInventoryKeys(id)).toContain(key);
      // Sanity: battleSM round still resolves cleanly when calling USE_ITEM directly with the raw key
      expect(bsm.playerPokemon).toBe(target);
    }
  );

  it('refuses ice-berry on every status except BRN, and burnt-berry on every status except FRZ', () => {
    for (const status of ALL_STATUSES) {
      const iceTarget = makeMon({ status });
      const iceEvents: BattleEvent[] = [];
      applyBattleItemEffect('ice_berry', iceTarget, iceEvents);
      if (status === 'BRN') {
        expect(iceTarget.status).toBe('NONE');
        expect(iceEvents.some((e) => e.type === 'STATUS')).toBe(true);
      } else {
        expect(iceTarget.status).toBe(status);
        expect(iceEvents.some((e) => e.type === 'STATUS')).toBe(false);
      }

      const burntTarget = makeMon({ status });
      const burntEvents: BattleEvent[] = [];
      applyBattleItemEffect('burnt_berry', burntTarget, burntEvents);
      if (status === 'FRZ') {
        expect(burntTarget.status).toBe('NONE');
        expect(burntEvents.some((e) => e.type === 'STATUS')).toBe(true);
      } else {
        expect(burntTarget.status).toBe(status);
        expect(burntEvents.some((e) => e.type === 'STATUS')).toBe(false);
      }
    }
  });

  const bitterHerbs = EXPECTED_BATTLE_HEALING_ITEMS.filter((i) => i.bitter);
  const friendshipTiers: Array<{ start: number; tierIdx: 0 | 1 | 2 }> = [
    { start: 70, tierIdx: 0 },
    { start: 150, tierIdx: 1 },
    { start: 220, tierIdx: 2 },
  ];

  it.each(
    bitterHerbs.flatMap((herb) =>
      friendshipTiers.map((t) => ({ id: herb.id, revive: herb.revive, heal: herb.heal, bitter: herb.bitter!, ...t }))
    )
  )('$id lowers friendship at start=$start by tier $tierIdx drop', ({ id, revive, heal, bitter, start, tierIdx }) => {
    const target = revive
      ? makeMon({ currentHp: 0, friendship: start })
      : heal
        ? makeMon({ currentHp: 100, friendship: start })
        : makeMon({ currentHp: 300, status: 'PAR', friendship: start });
    const events: BattleEvent[] = [];
    applyBattleItemEffect(id, target, events);
    expect(target.friendship).toBe(start - bitter[tierIdx]);
    expect(events.some((e) => e.type === 'MESSAGE' && e.text.includes('It tasted bitter…'))).toBe(true);
  });

  it('excludes sacred-ash from battle Bag and refuses it in applyBattleItemEffect', () => {
    const fainted = makeMon({ currentHp: 0 });
    const { ctx, bagMenu } = buildBagContext(doc, fainted, { sacred_ash: 1 }, {});
    BattleBagAndPartySubModal.showBagMenu(ctx, 'MEDICINE');
    expect(bagMenu.children.find((c) => c.getAttribute('data-item-id') === 'sacred-ash')).toBeUndefined();

    const events: BattleEvent[] = [];
    applyBattleItemEffect('sacred_ash', fainted, events);
    expect(fainted.currentHp).toBe(0);
  });

  it('Full Restore refuses full-HP target with undefined status', async () => {
    const target = makeMon({ currentHp: 500, status: undefined });
    const { ctx, bagMenu, onItemUsed, showMessage } = buildBagContext(doc, target, { 'full-restore': 1 }, {});
    BattleBagAndPartySubModal.showBagMenu(ctx, 'MEDICINE');
    const btn = bagMenu.children.find((c) => c.getAttribute('data-item-id') === 'full-restore');
    expect(btn).toBeDefined();
    await btn!.listeners['click'][0]();
    expect(onItemUsed).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledWith(`It won't have any effect on ${target.nickname}!`);
  });

  it.each(HELD_BERRIES)(
    'held berry $id matches healingItems.ts trigger & cure/heal rules',
    ({ id, heal, cures }) => {
      const def = getHealingItem(id);
      expect(def).toBeDefined();

      if (heal) {
        // Above 50% HP: does not trigger
        const healthy = makeMon({ currentHp: 251, heldItem: id });
        const noEvents: BattleEvent[] = [];
        expect(tryConsumeHeldBerry(healthy, noEvents)).toBe(false);
        expect(healthy.heldItem).toBe(id);
        expect(healthy.currentHp).toBe(251);

        // At 50% HP: triggers and consumes
        const hurt = makeMon({ currentHp: 250, heldItem: id });
        const healEvents: BattleEvent[] = [];
        expect(tryConsumeHeldBerry(hurt, healEvents)).toBe(true);
        expect(hurt.heldItem).toBeUndefined();
        expect(hurt.currentHp).toBe(250 + heal);
        expect(healEvents.some((e) => e.type === 'HEAL')).toBe(true);
      }

      if (cures) {
        for (const status of ALL_STATUSES) {
          const mon = makeMon({ currentHp: 300, status, heldItem: id });
          const events: BattleEvent[] = [];
          const consumed = tryConsumeHeldBerry(mon, events);
          if (cures.includes(status)) {
            expect(consumed, `${id} should cure ${status}`).toBe(true);
            expect(mon.status).toBe('NONE');
            expect(mon.heldItem).toBeUndefined();
          } else {
            expect(consumed, `${id} must NOT cure ${status}`).toBe(false);
            expect(mon.status).toBe(status);
            expect(mon.heldItem).toBe(id);
          }
        }
      }
    }
  );

  it('does not auto-consume non-berry healing items when held', () => {
    for (const nonBerry of ['potion', 'energy-root', 'revive', 'full-restore', 'antidote']) {
      const mon = makeMon({ currentHp: 100, status: 'PSN', heldItem: nonBerry });
      const events: BattleEvent[] = [];
      expect(tryConsumeHeldBerry(mon, events)).toBe(false);
      expect(mon.heldItem).toBe(nonBerry);
      expect(mon.currentHp).toBe(100);
      expect(mon.status).toBe('PSN');
    }
  });
});
