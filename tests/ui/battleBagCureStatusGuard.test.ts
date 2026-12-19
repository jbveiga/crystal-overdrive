import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BattleBagAndPartySubModal,
  type BagAndPartyUIContext,
} from '../../src/ui/battle/BattleBagAndPartySubModal';
import { BATTLE_ITEM_CATALOG } from '../../src/ui/battle/BattleItemCatalogAndStyles';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { StatusCondition } from '../../src/types/pokemon';
import { installMockDomGlobals, type MockElement } from '../helpers/MockDomEnv';

const ALL_STATUS_VARIANTS: Array<StatusCondition | undefined> = [
  undefined,
  'NONE',
  'PAR',
  'SLP',
  'FRZ',
  'BRN',
  'PSN',
  'TOX',
];

const CURE_STATUS_ITEMS = BATTLE_ITEM_CATALOG.filter((item) => item.kind === 'CURE_STATUS');

function buildContext(
  status: StatusCondition | undefined,
  itemId: string,
  doc: ReturnType<typeof installMockDomGlobals>['doc']
): {
  ctx: BagAndPartyUIContext;
  bagMenu: MockElement;
  onItemUsed: ReturnType<typeof vi.fn>;
  showMessage: ReturnType<typeof vi.fn>;
} {
  const target = PokemonFactory.create('cyndaquil', 15);
  target.status = status;
  target.currentHp = target.stats.hp;

  const messageBox = doc.createElement('div');
  const actionMenu = doc.createElement('div');
  const fightMenu = doc.createElement('div');
  const bagMenu = doc.createElement('div');
  const partyMenu = doc.createElement('div');
  const onItemUsed = vi.fn();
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
    itemsInventory: { [itemId]: 1 },
    berriesInventory: {},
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

  return { ctx, bagMenu, onItemUsed, showMessage };
}

describe('BattleBagAndPartySubModal CURE_STATUS guard (StatusCondition | undefined)', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
  });

  const matrix = CURE_STATUS_ITEMS.flatMap((item) =>
    ALL_STATUS_VARIANTS.map((status) => ({
      itemId: item.id,
      curesStatus: item.curesStatus ?? [],
      status,
      shouldCure: status !== undefined && (item.curesStatus ?? []).includes(status),
    }))
  );

  it('covers every CURE_STATUS item in BATTLE_ITEM_CATALOG', () => {
    expect(CURE_STATUS_ITEMS.length).toBeGreaterThan(0);
    expect(matrix.length).toBe(CURE_STATUS_ITEMS.length * ALL_STATUS_VARIANTS.length);
  });

  it.each(matrix)(
    '$itemId clicked on target with status=$status -> cures=$shouldCure',
    async ({ itemId, status, shouldCure }) => {
      const { ctx, bagMenu, onItemUsed, showMessage } = buildContext(status, itemId, doc);

      BattleBagAndPartySubModal.showBagMenu(ctx, 'MEDICINE');

      const itemBtn = bagMenu.children.find(
        (child) => child.getAttribute('data-item-id') === itemId
      );
      expect(itemBtn).toBeDefined();

      const clickHandlers = itemBtn!.listeners['click'] ?? [];
      expect(clickHandlers.length).toBe(1);
      await clickHandlers[0]();

      if (shouldCure) {
        expect(onItemUsed).toHaveBeenCalledTimes(1);
        expect(onItemUsed).toHaveBeenCalledWith(itemId, ctx.playerPokemon);
        expect(showMessage).not.toHaveBeenCalled();
      } else {
        expect(onItemUsed).not.toHaveBeenCalled();
        expect(showMessage).toHaveBeenCalledWith(
          `It won't have any effect on ${ctx.playerPokemon.nickname}!`
        );
      }
    }
  );
});
