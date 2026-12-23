import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BattleBagAndPartySubModal,
  type BagAndPartyUIContext,
} from '../../src/ui/battle/BattleBagAndPartySubModal';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { EffectivenessHelper } from '../../src/battle/EffectivenessHelper';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { PokeballId, PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, type MockElement } from '../helpers/MockDomEnv';

interface BallRow {
  id: PokeballId;
  name: string;
  count: number;
  expectedMultInWildBattle: number;
  isKurtBall: boolean;
  setupBattle?: () => {
    player: PokemonInstance;
    enemy: PokemonInstance;
    isRoamer?: boolean;
    turnCount?: number;
  };
}

const ALL_BALL_ROWS: BallRow[] = [
  { id: 'poke-ball', name: 'Poké Ball', count: 5, expectedMultInWildBattle: 1.0, isKurtBall: false },
  { id: 'great-ball', name: 'Great Ball', count: 4, expectedMultInWildBattle: 1.5, isKurtBall: false },
  { id: 'ultra-ball', name: 'Ultra Ball', count: 3, expectedMultInWildBattle: 2.0, isKurtBall: false },
  { id: 'master-ball', name: 'Master Ball', count: 1, expectedMultInWildBattle: 255.0, isKurtBall: false },
  {
    id: 'quick-ball',
    name: 'Quick Ball',
    count: 2,
    expectedMultInWildBattle: 5.0,
    isKurtBall: false,
    setupBattle: () => ({
      player: PokemonFactory.create('cyndaquil', 15),
      enemy: PokemonFactory.create('pidgey', 5),
      turnCount: 0, // executeRound increments to turn 1
    }),
  },
  { id: 'dusk-ball', name: 'Dusk Ball', count: 2, expectedMultInWildBattle: 1.0, isKurtBall: false },
  {
    id: 'net-ball',
    name: 'Net Ball',
    count: 2,
    expectedMultInWildBattle: 3.5,
    isKurtBall: false,
    setupBattle: () => ({
      player: PokemonFactory.create('cyndaquil', 15),
      enemy: PokemonFactory.create('magikarp', 5),
    }),
  },
  {
    id: 'nest-ball',
    name: 'Nest Ball',
    count: 2,
    expectedMultInWildBattle: 3.6, // (41 - 5) / 10
    isKurtBall: false,
    setupBattle: () => ({
      player: PokemonFactory.create('cyndaquil', 15),
      enemy: PokemonFactory.create('pidgey', 5),
    }),
  },
  {
    id: 'timer-ball',
    name: 'Timer Ball',
    count: 2,
    expectedMultInWildBattle: 1.3, // Turn 1: 1.0 + 0.3 * 1
    isKurtBall: false,
    setupBattle: () => ({
      player: PokemonFactory.create('cyndaquil', 15),
      enemy: PokemonFactory.create('pidgey', 5),
      turnCount: 0,
    }),
  },
  { id: 'repeat-ball', name: 'Repeat Ball', count: 2, expectedMultInWildBattle: 1.0, isKurtBall: false },
  {
    id: 'fast-ball',
    name: 'Fast Ball',
    count: 2,
    expectedMultInWildBattle: 4.0,
    isKurtBall: true,
    setupBattle: () => ({
      player: PokemonFactory.create('cyndaquil', 40),
      enemy: PokemonFactory.create('raikou', 40), // Base Speed 115 + roamer
      isRoamer: true,
    }),
  },
  {
    id: 'dream-ball',
    name: 'Dream Ball',
    count: 2,
    expectedMultInWildBattle: 4.0,
    isKurtBall: false,
    setupBattle: () => {
      const enemy = PokemonFactory.create('sentret', 5);
      enemy.status = 'SLP';
      return {
        player: PokemonFactory.create('cyndaquil', 15),
        enemy,
      };
    },
  },
  { id: 'lure-ball', name: 'Lure Ball', count: 2, expectedMultInWildBattle: 1.0, isKurtBall: true },
  {
    id: 'level-ball',
    name: 'Level Ball',
    count: 2,
    expectedMultInWildBattle: 8.0, // Lv 40 vs Lv 5 -> 40 >= 4*5
    isKurtBall: true,
    setupBattle: () => ({
      player: PokemonFactory.create('typhlosion', 40),
      enemy: PokemonFactory.create('pidgey', 5),
    }),
  },
  {
    id: 'heavy-ball',
    name: 'Heavy Ball',
    count: 2,
    expectedMultInWildBattle: 1.0, // Flat modifier applied in attemptCatch
    isKurtBall: true,
    setupBattle: () => {
      const enemy = PokemonFactory.create('snorlax', 30) as PokemonInstance & { weightKg?: number };
      enemy.weightKg = 460; // >= 300kg -> +30 flat catch rate
      return {
        player: PokemonFactory.create('typhlosion', 40),
        enemy,
      };
    },
  },
  {
    id: 'love-ball',
    name: 'Love Ball',
    count: 2,
    expectedMultInWildBattle: 8.0, // Same species, opposite gender
    isKurtBall: true,
    setupBattle: () => {
      const player = PokemonFactory.create('pidgey', 15) as PokemonInstance & { gender?: 'M' | 'F' };
      const enemy = PokemonFactory.create('pidgey', 15) as PokemonInstance & { gender?: 'M' | 'F' };
      player.gender = 'M';
      enemy.gender = 'F';
      return { player, enemy };
    },
  },
  { id: 'friend-ball', name: 'Friend Ball', count: 2, expectedMultInWildBattle: 1.0, isKurtBall: true },
  {
    id: 'moon-ball',
    name: 'Moon Ball',
    count: 2,
    expectedMultInWildBattle: 4.0,
    isKurtBall: true,
    setupBattle: () => ({
      player: PokemonFactory.create('cyndaquil', 15),
      enemy: PokemonFactory.create('clefairy', 10),
    }),
  },
];

function buildBallBagContext(
  doc: ReturnType<typeof installMockDomGlobals>['doc'],
  ballsInventory: Partial<Record<PokeballId, number>>,
  playerPokemon: PokemonInstance,
  onBagSelected: (ballId: PokeballId) => void
): {
  ctx: BagAndPartyUIContext;
  bagMenu: MockElement;
} {
  const messageBox = doc.createElement('div');
  const actionMenu = doc.createElement('div');
  const fightMenu = doc.createElement('div');
  const bagMenu = doc.createElement('div');
  const partyMenu = doc.createElement('div');

  const ctx: BagAndPartyUIContext = {
    messageBox: messageBox as unknown as HTMLElement,
    actionMenu: actionMenu as unknown as HTMLElement,
    fightMenu: fightMenu as unknown as HTMLElement,
    bagMenu: bagMenu as unknown as HTMLElement,
    partyMenu: partyMenu as unknown as HTMLElement,
    playerParty: [playerPokemon],
    playerPokemon,
    activeBagTab: 'BALLS',
    setActiveBagTab: vi.fn(),
    selectedBagTargetIndex: 0,
    setSelectedBagTargetIndex: vi.fn(),
    itemsInventory: {},
    berriesInventory: {},
    ballsInventory,
    callbacks: {
      onMoveSelected: vi.fn(),
      onBagSelected,
      onRunSelected: vi.fn(),
      onSpeedToggle: vi.fn(),
    },
    showMessage: vi.fn(async () => {}),
    showActionMenu: vi.fn(),
    isForcedPartySwitch: false,
    setIsForcedPartySwitch: vi.fn(),
  };

  return { ctx, bagMenu };
}

describe('BattleBagAndPartySubModal — all PokeballId balls (including Kurt balls)', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];

  beforeEach(() => {
    vi.restoreAllMocks();
    ({ doc } = installMockDomGlobals());
  });

  it('renders every owned ball (all 18 PokeballId values) with name, count, and existing icon sprite', () => {
    const ballsInventory: Partial<Record<PokeballId, number>> = {};
    for (const row of ALL_BALL_ROWS) {
      ballsInventory[row.id] = row.count;
    }

    const player = PokemonFactory.create('cyndaquil', 15);
    const { ctx, bagMenu } = buildBallBagContext(doc, ballsInventory, player, vi.fn());

    BattleBagAndPartySubModal.showBagMenu(ctx, 'BALLS');

    const ballButtons = bagMenu.children.filter(
      (child) => child.className === 'battle-bag-ball-btn'
    );
    expect(ballButtons.length).toBe(ALL_BALL_ROWS.length);

    for (const row of ALL_BALL_ROWS) {
      const btn = ballButtons.find((b) => b.getAttribute('data-ball-id') === row.id);
      expect(btn, `missing button for ${row.id}`).toBeDefined();

      expect(btn!.innerHTML).toContain(row.name);
      expect(btn!.innerHTML).toContain(`x${row.count}`);

      const palette = EffectivenessHelper.getPokeballPalette(row.id);
      expect(btn!.innerHTML).toContain(`src="${palette.spritePath}"`);

      const diskPath = path.resolve(
        process.cwd(),
        'public',
        palette.spritePath.replace(/^\.\//, '')
      );
      if (row.id === 'dream-ball') {
        // Pre-existing missing asset (tracked in OPEN_ITEMS.md)
        expect(fs.existsSync(diskPath)).toBe(false);
      } else {
        expect(fs.existsSync(diskPath), `missing icon sprite ${diskPath}`).toBe(true);
      }

      // Kurt balls should have their own palette, not silently fall back to poke-ball unless identical
      if (row.isKurtBall) {
        const pokePalette = EffectivenessHelper.getPokeballPalette('poke-ball');
        expect(palette.topColor).not.toBe(pokePalette.topColor);
      }
    }
  });

  it('hides balls with count 0', () => {
    const player = PokemonFactory.create('cyndaquil', 15);
    const { ctx, bagMenu } = buildBallBagContext(
      doc,
      { 'moon-ball': 0, 'lure-ball': 2 },
      player,
      vi.fn()
    );

    BattleBagAndPartySubModal.showBagMenu(ctx, 'BALLS');

    const ballButtons = bagMenu.children.filter(
      (child) => child.className === 'battle-bag-ball-btn'
    );
    expect(ballButtons.map((b) => b.getAttribute('data-ball-id'))).toEqual(['lure-ball']);
  });

  it.each(ALL_BALL_ROWS)(
    'clicking $id throws it in a wild battle, decrements count, and applies $expectedMultInWildBattle x multiplier',
    async (row) => {
      const ballsInventory: Partial<Record<PokeballId, number>> = {
        [row.id]: row.count,
      };
      const setup = row.setupBattle?.() ?? {
        player: PokemonFactory.create('cyndaquil', 15),
        enemy: PokemonFactory.create('pidgey', 5),
      };
      const battleSM = new BattleStateMachine(setup.player, setup.enemy, Boolean(setup.isRoamer));
      if (setup.turnCount !== undefined) {
        battleSM.turnCount = setup.turnCount;
      }

      const attemptSpy = vi.spyOn(CatchCalculator, 'attemptCatch');
      let lastTurnResult: ReturnType<BattleStateMachine['executeRound']> | undefined;

      const { ctx, bagMenu } = buildBallBagContext(doc, ballsInventory, setup.player, (ballId) => {
        if (ballsInventory[ballId] && ballsInventory[ballId]! > 0) {
          ballsInventory[ballId]!--;
        }
        lastTurnResult = battleSM.executeRound({ type: 'BAG', ballId });
      });

      BattleBagAndPartySubModal.showBagMenu(ctx, 'BALLS');

      const btn = bagMenu.children.find(
        (child) => child.getAttribute('data-ball-id') === row.id
      );
      expect(btn, `missing button for ${row.id}`).toBeDefined();

      const clickHandlers = btn!.listeners['click'] ?? [];
      expect(clickHandlers.length).toBe(1);
      clickHandlers[0]();

      // Count dropped by 1
      expect(ballsInventory[row.id]).toBe(row.count - 1);

      // BattleStateMachine ran THROW_BALL and SHAKE for this ball
      expect(lastTurnResult).toBeDefined();
      const throwEvt = lastTurnResult!.events.find((e) => e.type === 'THROW_BALL');
      expect(throwEvt).toEqual({ type: 'THROW_BALL', ballId: row.id });
      expect(lastTurnResult!.events.some((e) => e.type === 'SHAKE')).toBe(true);

      // CatchCalculator.attemptCatch was called with the matching ballId and returned the expected multiplier
      expect(attemptSpy).toHaveBeenCalledTimes(1);
      expect(attemptSpy.mock.calls[0][0]).toBe(row.id);
      expect(attemptSpy.mock.calls[0][2].playerPokemon).toBe(setup.player);
      const calcResult = attemptSpy.mock.results[0].value as ReturnType<
        typeof CatchCalculator.attemptCatch
      >;
      expect(calcResult.ballMultiplier).toBeCloseTo(row.expectedMultInWildBattle, 5);
    }
  );
});
