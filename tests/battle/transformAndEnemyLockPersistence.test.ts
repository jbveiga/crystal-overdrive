import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { tryEnemySwitchOrItem } from '../../src/battle/ai';
import { createEnemyAiView } from '../../src/battle/ai/enemyAiTurn';
import {
  CHARGING_MOVE_TEXT,
  RAMPAGE_MOVE_IDS,
} from '../../src/battle/state/MultiTurnMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import type { PokemonInstance } from '../../src/types/game';
import type { BattleSessionContext } from '../../src/types/gameContext';
import { BattleHUD } from '../../src/ui/BattleHUD';
import {
  MockElement,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

const tick = () => new Promise((r) => setTimeout(r, 0));

function makeMon(
  speciesId: string,
  level: number,
  moves: string[],
  overrides?: Partial<PokemonInstance> & { uid?: string }
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level, moves);
  if (overrides) Object.assign(mon, overrides);
  return mon;
}

describe('Transform/Mimic/Sketch persistence & locked enemy on item/ball turns', () => {
  let battleHUD: BattleHUD;
  let messages: string[];

  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false,
    };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'slideInHealthCard').mockImplementation(() => {});
    messages = [];
    vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
      (battleHUD as any).actionMenu.style.display = 'none';
      messages.push(text);
    });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function createSessionContext(
    party: PokemonInstance[],
    opts?: { items?: Record<string, number>; balls?: Record<string, number> }
  ) {
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const ctx = {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      playerParty: party,
      playerBox: [],
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop,
        startBattle: anim,
        animateAttack: anim,
        animateDamage: anim,
        animateFaint: anim,
        animateStatChange: anim,
        animateSendOutNextPokemon: anim,
        animateSwitchPlayerPokemon: anim,
        animateThrowBall: vi.fn(async () => ({})),
        animateShake: anim,
        endBattle: noop,
      },
      inventory: {
        money: 0,
        items: opts?.items ?? { potion: 5 },
        balls: opts?.balls ?? { 'poke-ball': 5 },
        badges: [],
        berries: {},
      },
      gameClock: new GameClock(),
      gameOptions: { expShare: 'ALL' as const },
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      respawnAtLastPokecenter: vi.fn(async () => {}),
      playEvolutionScene: vi.fn(async (_p: PokemonInstance, to: string) => ({
        evolved: true,
        targetSpecies: to,
      })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
    return ctx as unknown as BattleSessionContext;
  }

  async function waitForMenuOrDone(done: ReturnType<typeof vi.fn>, maxTicks = 50) {
    const hud = battleHUD as any;
    await tick();
    for (let i = 0; i < maxTicks; i++) {
      if (done.mock.calls.length > 0) return 'DONE';
      if (hud.actionMenu.style.display === 'grid') return 'MENU';
      if (hud.partyMenu.style.display === 'grid') return 'PARTY';
      await tick();
    }
    throw new Error(`Timed out waiting for menu/done. Last messages: ${messages.slice(-5).join(' | ')}`);
  }

  it('verifies CheckEnemyLockedIn in scripts/pokecrystal_raw/engine__battle__ai__items.asm', () => {
    const itemsAsm = fs.readFileSync(
      path.join(RAW_DIR, 'engine__battle__ai__items.asm'),
      'utf8'
    );
    const coreAsm = fs.readFileSync(
      path.join(RAW_DIR, 'engine__battle__core.asm'),
      'utf8'
    );
    expect(itemsAsm).toContain('farcall CheckEnemyLockedIn');
    expect(coreAsm).toContain('CheckEnemyLockedIn:');
    expect(coreAsm).toContain('SUBSTATUS_RECHARGE');
    expect(coreAsm).toContain('SUBSTATUS_CHARGED');
    expect(coreAsm).toContain('SUBSTATUS_RAMPAGE');
    expect(coreAsm).toContain('SUBSTATUS_BIDE');
    expect(coreAsm).toContain('SUBSTATUS_ROLLOUT');
  });

  describe('Step 1: Transform, Mimic, Sketch, and Conversion persist until user leaves the field', () => {
    it('keeps player Transform active after KOing trainer foe 1, and restores on switch-out', async () => {
      const ditto = makeMon('ditto', 50, ['transform'], { uid: 'player_ditto' });
      ditto.stats.hp = 500;
      ditto.currentHp = 500;
      ditto.stats.speed = 300;
      const origSpecies = ditto.speciesId;
      const origAtk = ditto.stats.attack;

      const bench = makeMon('snorlax', 50, ['bodyslam'], { uid: 'player_bench' });
      bench.stats.hp = 500;
      bench.currentHp = 500;

      const foe1 = makeMon('charizard', 50, ['darkpulse'], { uid: 'foe_1' });
      foe1.stats.attack = 190;
      foe1.stats.speed = 50;
      const foe2 = makeMon('magikarp', 50, ['splash'], { uid: 'foe_2' });
      foe2.stats.speed = 10;

      const done = vi.fn();
      const ctx = createSessionContext([ditto, bench]);
      await BattleSessionController.runBattleSession(ctx, foe1, {
        isTrainer: true,
        trainerName: 'JOEY',
        trainerTeam: [foe1, foe2],
        onBattleEnd: done,
      });

      const hud = battleHUD as any;
      // Turn 1: Transform into foe1
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);
      expect(ditto.speciesId).toBe(foe1.speciesId);
      expect(ditto.stats.attack).toBe(190);
      expect(ditto.moves[0].moveId).toBe('darkpulse');

      // Turn 2: KO foe1 using transformed Dark Pulse
      foe1.currentHp = 1;
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);

      // Foe 2 is now on the field -> Ditto MUST still be transformed!
      expect(messages.some((m) => m.includes(`sent out ${foe2.nickname}`)), messages.join(' | ')).toBe(true);
      expect(ditto.speciesId).toBe(foe1.speciesId);
      expect(ditto.stats.attack).toBe(190);
      expect(ditto.moves[0].moveId).toBe('darkpulse');
      // Verify real rendered DOM move button shows Dark Pulse
      hud.rootElement.querySelector('#btn-fight').click();
      expect(hud.rootElement.querySelector('#move-btn-0').innerHTML).toContain('Dark Pulse');

      // Switch out Ditto -> restored immediately!
      hud.rootElement.querySelector('#btn-back')?.click();
      hud.rootElement.querySelector('#btn-pokemon').click();
      const benchBtn = [...hud.partyMenu.children].find((b: any) =>
        b.innerHTML.includes(bench.nickname)
      );
      benchBtn.click();
      await waitForMenuOrDone(done);

      expect(ditto.speciesId).toBe(origSpecies);
      expect(ditto.stats.attack).toBe(origAtk);
      expect(ditto.moves[0].moveId).toBe('transform');
    });

    it('keeps player Mimic active after KOing trainer foe 1, and restores when battle ends', async () => {
      const mrmime = makeMon('mrmime', 50, ['mimic'], { uid: 'player_mimic' });
      mrmime.stats.hp = 500;
      mrmime.currentHp = 500;
      mrmime.stats.speed = 50;

      const foe1 = makeMon('charizard', 50, ['darkpulse'], { uid: 'foe_1' });
      foe1.stats.speed = 200;
      foe1.stats.attack = 1;
      foe1.stats.spAttack = 1;
      const foe2 = makeMon('magikarp', 50, ['splash'], { uid: 'foe_2' });
      foe2.stats.speed = 10;

      const done = vi.fn();
      const ctx = createSessionContext([mrmime]);
      await BattleSessionController.runBattleSession(ctx, foe1, {
        isTrainer: true,
        trainerName: 'JOEY',
        trainerTeam: [foe1, foe2],
        onBattleEnd: done,
      });

      const hud = battleHUD as any;
      // Turn 1: Foe uses Dark Pulse first, then Mimic copies it (5 PP)
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);
      expect(mrmime.moves[0]).toEqual({ moveId: 'darkpulse', currentPp: 5, maxPp: 5 });

      // Turn 2: KO foe1 with mimicked Dark Pulse
      foe1.currentHp = 1;
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);

      // Foe 2 enters -> Mr. Mime MUST still have Dark Pulse!
      expect(mrmime.moves[0].moveId).toBe('darkpulse');
      hud.rootElement.querySelector('#btn-fight').click();
      expect(hud.rootElement.querySelector('#move-btn-0').innerHTML).toContain('Dark Pulse');

      // Turn 3: KO foe2 -> battle ends -> Mimic is restored!
      foe2.currentHp = 1;
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);
      expect(done, messages.join(' | ')).toHaveBeenCalled();
      expect(mrmime.moves[0].moveId).toBe('mimic');
    });

    it('keeps player Sketch active across trainer KOs and permanently after battle ends', async () => {
      const smeargle = makeMon('smeargle', 50, ['sketch'], { uid: 'player_smeargle' });
      smeargle.stats.hp = 500;
      smeargle.currentHp = 500;
      smeargle.stats.speed = 50;

      const foe1 = makeMon('charizard', 50, ['darkpulse'], { uid: 'foe_1' });
      foe1.stats.speed = 200;
      foe1.stats.attack = 1;
      foe1.stats.spAttack = 1;
      const foe2 = makeMon('magikarp', 50, ['splash'], { uid: 'foe_2' });
      foe2.stats.speed = 10;

      const darkPulseData = PokemonFactory.getMoveData('darkpulse');
      const done = vi.fn();
      const ctx = createSessionContext([smeargle]);
      await BattleSessionController.runBattleSession(ctx, foe1, {
        isTrainer: true,
        trainerName: 'JOEY',
        trainerTeam: [foe1, foe2],
        onBattleEnd: done,
      });

      const hud = battleHUD as any;
      // Turn 1: Sketch Dark Pulse
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);
      expect(smeargle.moves[0]).toEqual({
        moveId: 'darkpulse',
        currentPp: darkPulseData.pp,
        maxPp: darkPulseData.pp,
      });

      // Turn 2: KO foe1
      foe1.currentHp = 1;
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);
      expect(smeargle.moves[0].moveId).toBe('darkpulse');

      // Turn 3: KO foe2 -> battle ends -> Sketch stays permanently!
      foe2.currentHp = 1;
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
      await waitForMenuOrDone(done);
      expect(done, messages.join(' | ')).toHaveBeenCalled();
      expect(smeargle.moves[0].moveId).toBe('darkpulse');
    });

    it('restores a fainted player Ditto when replaced by a bench Pokémon', () => {
      const ditto = makeMon('ditto', 50, ['transform'], { uid: 'p_ditto' });
      const origSpecies = ditto.speciesId;
      const bench = makeMon('snorlax', 50, ['tackle'], { uid: 'p_bench' });
      const foe = makeMon('pikachu', 50, ['thundershock'], { uid: 'e_pika' });
      ditto.stats.speed = 200;
      foe.stats.speed = 50;

      const bsm = new BattleStateMachine(ditto, foe);
      bsm.playerParty = [ditto, bench];
      bsm.executeRound({ type: 'FIGHT', moveId: 'transform' });
      expect(ditto.speciesId).toBe('pikachu');

      ditto.currentHp = 0;
      bsm.replaceFaintedPlayer(bench);
      expect(ditto.speciesId).toBe(origSpecies);
      expect(ditto.moves[0].moveId).toBe('transform');
    });
  });

  describe('Step 2: Locked enemy keeps its move on item/ball/run turns, AI never switches/uses items while locked', () => {
    const chargingMoves = Object.keys(CHARGING_MOVE_TEXT);
    const rampageMoves = Array.from(RAMPAGE_MOVE_IDS);

    it.each([...chargingMoves, ...rampageMoves, 'rollout', 'bide', 'hyperbeam'])(
      'enemy locked into %s keeps executing it on BAG (ball) and USE_ITEM turns',
      (lockedMoveId) => {
        vi.spyOn(Math, 'random').mockReturnValue(0.0); // always hit moves
        vi.spyOn(CatchCalculator, 'attemptCatch').mockReturnValue({ caught: false, shakes: 0 });
        const player = makeMon('snorlax', 50, ['splash'], { uid: 'p1', hp: 999, stats: { hp: 999, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 50 } } as any);
        player.stats.hp = 999;
        player.currentHp = 999;
        player.stats.speed = 50;

        const enemy = makeMon('mewtwo', 50, [lockedMoveId, 'splash'], { uid: 'e1' });
        enemy.stats.hp = 999;
        enemy.currentHp = 999;
        enemy.stats.speed = 200;

        // BAG turn
        const bsmBag = new BattleStateMachine(player, enemy);
        const vBag = getVolatile(bsmBag.volatiles, enemy.uid);
        if (lockedMoveId === 'hyperbeam') {
          vBag.mustRecharge = true;
        } else if (lockedMoveId === 'bide') {
          vBag.bideTurns = 1;
        } else if (chargingMoves.includes(lockedMoveId)) {
          vBag.chargingMoveId = lockedMoveId;
          if (lockedMoveId === 'dig') vBag.semiInvulnerable = 'UNDERGROUND';
          if (lockedMoveId === 'fly') vBag.semiInvulnerable = 'FLYING';
        } else if (rampageMoves.includes(lockedMoveId)) {
          vBag.rampageMoveId = lockedMoveId;
          vBag.rampageTurnsRemaining = 1;
        } else if (lockedMoveId === 'rollout') {
          vBag.rolloutMoveId = 'rollout';
          vBag.rolloutCount = 1;
        }

        const bagRes = bsmBag.executeRound({ type: 'BAG', ballId: 'poke-ball' });
        const expectedName = PokemonFactory.getMoveData(lockedMoveId).name;
        if (lockedMoveId === 'hyperbeam') {
          expect(bagRes.events.some((e) => e.type === 'MESSAGE' && e.text.includes('must recharge!'))).toBe(true);
          expect(vBag.mustRecharge).toBe(false);
        } else {
          expect(
            bagRes.events.some((e) => e.type === 'ATTACK' && e.attackerId === enemy.uid && e.moveName === expectedName),
            `BAG turn should execute ${expectedName}`
          ).toBe(true);
          if (lockedMoveId === 'dig' || lockedMoveId === 'fly') {
            expect(vBag.semiInvulnerable).toBeNull();
            expect(vBag.chargingMoveId).toBeNull();
          }
        }

        // USE_ITEM turn
        player.currentHp = 500;
        const bsmItem = new BattleStateMachine(player, enemy);
        const vItem = getVolatile(bsmItem.volatiles, enemy.uid);
        if (lockedMoveId === 'hyperbeam') {
          vItem.mustRecharge = true;
        } else if (lockedMoveId === 'bide') {
          vItem.bideTurns = 1;
        } else if (chargingMoves.includes(lockedMoveId)) {
          vItem.chargingMoveId = lockedMoveId;
          if (lockedMoveId === 'dig') vItem.semiInvulnerable = 'UNDERGROUND';
          if (lockedMoveId === 'fly') vItem.semiInvulnerable = 'FLYING';
        } else if (rampageMoves.includes(lockedMoveId)) {
          vItem.rampageMoveId = lockedMoveId;
          vItem.rampageTurnsRemaining = 1;
        } else if (lockedMoveId === 'rollout') {
          vItem.rolloutMoveId = 'rollout';
          vItem.rolloutCount = 1;
        }

        const itemRes = bsmItem.executeRound({
          type: 'USE_ITEM',
          itemId: 'potion',
          targetPokemon: player,
        });
        if (lockedMoveId === 'hyperbeam') {
          expect(itemRes.events.some((e) => e.type === 'MESSAGE' && e.text.includes('must recharge!'))).toBe(true);
          expect(vItem.mustRecharge).toBe(false);
        } else {
          expect(
            itemRes.events.some((e) => e.type === 'ATTACK' && e.attackerId === enemy.uid && e.moveName === expectedName),
            `USE_ITEM turn should execute ${expectedName}`
          ).toBe(true);
          if (lockedMoveId === 'dig' || lockedMoveId === 'fly') {
            expect(vItem.semiInvulnerable).toBeNull();
            expect(vItem.chargingMoveId).toBeNull();
          }
        }
      }
    );

    it.each(['mustRecharge', 'chargingMoveId', 'rampageMoveId', 'rolloutMoveId', 'bideTurns'] as const)(
      'trainer AI refuses to switch or use an item while %s lock is active',
      (lockField) => {
        const player = makeMon('charizard', 50, ['flamethrower'], { uid: 'p1' });
        const foe = makeMon('vileplume', 50, ['petaldance', 'dig', 'hyperbeam', 'rollout'], {
          uid: 'e1',
        });
        foe.currentHp = 10; // low enough for Full Restore
        const backup = makeMon('blastoise', 50, ['surf'], { uid: 'e2' });

        const bsm = new BattleStateMachine(player, foe);
        bsm.enemyParty = [foe, backup];
        bsm.setTrainerAI({
          trainerClass: 'LANCE',
          trainerName: 'LANCE',
          items: ['full-restore', 'full-restore'],
        });
        bsm.rng = () => 0; // force switch/item roll to succeed if not blocked

        const v = getVolatile(bsm.volatiles, foe.uid);
        if (lockField === 'mustRecharge') v.mustRecharge = true;
        if (lockField === 'chargingMoveId') {
          v.chargingMoveId = 'dig';
          v.semiInvulnerable = 'UNDERGROUND';
        }
        if (lockField === 'rampageMoveId') {
          v.rampageMoveId = 'petaldance';
          v.rampageTurnsRemaining = 1;
        }
        if (lockField === 'rolloutMoveId') {
          v.rolloutMoveId = 'rollout';
          v.rolloutCount = 1;
        }
        if (lockField === 'bideTurns') v.bideTurns = 1;

        const events: any[] = [];
        const pre = tryEnemySwitchOrItem(createEnemyAiView(bsm), events, () => {});
        expect(pre.actionTaken).toBe('NONE');
        expect(events).toHaveLength(0);

        // Also through full BattleStateMachine round when enemy is recharging
        const roundRes = bsm.executeRound({ type: 'FIGHT', moveId: 'splash' });
        expect(roundRes.events.some((e) => e.type === 'SWITCH')).toBe(false);
        expect(roundRes.events.some((e) => e.type === 'MESSAGE' && e.text.includes('used FULL RESTORE'))).toBe(false);
      }
    );
  });
});
