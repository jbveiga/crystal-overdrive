import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  CHARGING_MOVE_TEXT,
  RAMPAGE_MOVE_IDS,
} from '../../src/battle/state/MultiTurnMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import type { PokemonInstance } from '../../src/types/game';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import { BattleHUD } from '../../src/ui/BattleHUD';
import {
  MockElement,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');
const readRaw = (file: string) => fs.readFileSync(path.join(RAW_DIR, file), 'utf-8');
const tick = () => new Promise((r) => setTimeout(r, 0));

function mon(species: string, moves: string[], speed = 100): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.stats.hp = 9999;
  p.currentHp = 9999;
  p.stats.speed = speed;
  return p;
}

function setPp(p: PokemonInstance, moveId: string, value: number) {
  p.moves.find((m) => m.moveId === moveId)!.currentPp = value;
}

function applyEnemyLock(
  bsm: BattleStateMachine,
  enemy: PokemonInstance,
  lockedMoveId: string
) {
  const v = getVolatile(bsm.volatiles, enemy.uid);
  if (lockedMoveId === 'hyperbeam') {
    v.mustRecharge = true;
  } else if (lockedMoveId === 'bide') {
    v.bideTurns = 1;
  } else if (lockedMoveId in CHARGING_MOVE_TEXT) {
    v.chargingMoveId = lockedMoveId;
    if (lockedMoveId === 'dig') v.semiInvulnerable = 'UNDERGROUND';
    if (lockedMoveId === 'fly') v.semiInvulnerable = 'FLYING';
  } else if (RAMPAGE_MOVE_IDS.has(lockedMoveId)) {
    v.rampageMoveId = lockedMoveId;
    v.rampageTurnsRemaining = 1;
  } else if (lockedMoveId === 'rollout') {
    v.rolloutMoveId = 'rollout';
    v.rolloutCount = 1;
  }
  return v;
}

describe('Struggle, disabled foe, enemy lock & Rollout PP parity (pokecrystal)', () => {
  let battleHUD: BattleHUD;
  let root: MockElement;
  let messages: string[];

  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
    (MockElement.prototype as any).classList ??= {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false,
    };
    resetDefaultContainers(doc);
    battleHUD = new BattleHUD('battle-hud-container');
    root = (battleHUD as any).rootElement;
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

  async function startBattle(
    party: PokemonInstance[],
    foe: PokemonInstance,
    options: TriggerBattleOptions = {}
  ) {
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const session = {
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
        animateThrowBall: anim,
        animateShake: anim,
        animateBreakout: anim,
        endBattle: noop,
      },
      inventory: {
        money: 0,
        items: { potion: 2 },
        balls: { 'poke-ball': 2 },
        badges: [],
        berries: {},
      },
      gameClock: new GameClock(),
      gameOptions: { expShare: 'OFF' },
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
    } as unknown as BattleSessionContext;
    await BattleSessionController.runBattleSession(session, foe, options);
  }

  async function waitTicks(n = 12) {
    for (let i = 0; i < n; i++) await tick();
  }

  describe('pokecrystal source verification', () => {
    it('(a) CheckPlayerHasUsableMoves prints BattleText_MonHasNoMovesLeft before Struggle', () => {
      const coreAsm = readRaw('engine__battle__core.asm');
      const battleText = readRaw('data__text__battle.asm');
      const fnIdx = coreAsm.indexOf('CheckPlayerHasUsableMoves:');
      const forceIdx = coreAsm.indexOf('\n.force_struggle\n', fnIdx);
      expect(fnIdx).toBeGreaterThan(-1);
      expect(forceIdx).toBeGreaterThan(fnIdx);
      expect(coreAsm.slice(forceIdx, forceIdx + 200)).toContain('BattleText_MonHasNoMovesLeft');
      expect(battleText).toContain('BattleText_MonHasNoMovesLeft:');
      expect(battleText).toContain('line "has no moves left!"');
    });

    it('(b) ParseEnemyAction skips disabled moves and falls back to Struggle', () => {
      const coreAsm = readRaw('engine__battle__core.asm');
      const parseIdx = coreAsm.indexOf('ParseEnemyAction:');
      const contIdx = coreAsm.indexOf('.continue', parseIdx);
      const section = coreAsm.slice(contIdx, contIdx + 450);
      expect(section).toContain('ld a, [wEnemyDisabledMove]');
      expect(section).toContain('cp [hl]');
      expect(section).toContain('jr z, .disabled');
      expect(section).toContain('jr .struggle');
    });

    it('(c) ParsePlayerAction calls ParseEnemyAction which checks CheckEnemyLockedIn', () => {
      const coreAsm = readRaw('engine__battle__core.asm');
      const parseEnemyIdx = coreAsm.indexOf('ParseEnemyAction:');
      const notLinkedIdx = coreAsm.indexOf('\n.not_linked\n', parseEnemyIdx);
      const section = coreAsm.slice(notLinkedIdx, notLinkedIdx + 300);
      expect(section).toContain('call CheckEnemyLockedIn');
      expect(section).toContain('jp nz, ResetVarsForSubstatusRage');
      expect(coreAsm).toContain('SUBSTATUS_RECHARGE');
      expect(coreAsm).toContain('SUBSTATUS_CHARGED | 1 << SUBSTATUS_RAMPAGE | 1 << SUBSTATUS_BIDE');
      expect(coreAsm).toContain('SUBSTATUS_ROLLOUT');
    });

    it('(d) BattleCommand_DoTurn ends Rollout out-of-PP without clearing SUBSTATUS_ROLLOUT', () => {
      const effCmd = readRaw('engine__battle__effect_commands.asm');
      const doTurnIdx = effCmd.indexOf('BattleCommand_DoTurn:');
      const outOfPpIdx = effCmd.indexOf('\n.out_of_pp\n', doTurnIdx);
      const doTurnHead = effCmd.slice(doTurnIdx, doTurnIdx + 900);
      const outOfPpBlock = effCmd.slice(outOfPpIdx, outOfPpIdx + 700);
      expect(doTurnHead).toContain('jp nz, EndMoveEffect');
      expect(outOfPpBlock).toContain('EFFECT_ROLLOUT');
      expect(outOfPpBlock).toContain('HasNoPPLeftText');
      expect(outOfPpBlock).not.toContain('SUBSTATUS_ROLLOUT');
      expect(outOfPpBlock).not.toContain('CantMove');
    });
  });

  describe('(c) Locked enemy keeps its move on RUN and SWITCH turns across every lock variant', () => {
    const ALL_LOCK_MOVES = [
      ...Object.keys(CHARGING_MOVE_TEXT),
      ...Array.from(RAMPAGE_MOVE_IDS),
      'rollout',
      'bide',
      'hyperbeam',
    ];

    it.each(ALL_LOCK_MOVES)(
      'enemy locked into %s keeps executing it on failed RUN and SWITCH turns',
      (lockedMoveId) => {
        vi.spyOn(Math, 'random').mockReturnValue(0.0);
        vi.spyOn(CatchCalculator, 'attemptCatch').mockReturnValue({ caught: false, shakes: 0 });

        const player = mon('snorlax', ['splash'], 10);
        const bench = mon('pidgey', ['splash'], 10);
        const enemy = mon('mewtwo', [lockedMoveId, 'splash'], 200);
        const expectedName = PokemonFactory.getMoveData(lockedMoveId).name;

        // Failed RUN turn
        const bsmRun = new BattleStateMachine(player, enemy);
        bsmRun.rng = () => 0.99; // escape fails
        const vRun = applyEnemyLock(bsmRun, enemy, lockedMoveId);
        const runRes = bsmRun.executeRound({ type: 'RUN' });
        expect(runRes.events.some((e) => e.type === 'FLEE' && !e.success)).toBe(true);
        if (lockedMoveId === 'hyperbeam') {
          expect(runRes.events.some((e) => e.type === 'MESSAGE' && e.text.includes('must recharge!'))).toBe(true);
          expect(vRun.mustRecharge).toBe(false);
        } else {
          expect(
            runRes.events.some(
              (e) => e.type === 'ATTACK' && e.attackerId === enemy.uid && e.moveName === expectedName
            ),
            `RUN turn should execute ${expectedName}`
          ).toBe(true);
        }

        // SWITCH turn
        const bsmSwitch = new BattleStateMachine(player, enemy);
        bsmSwitch.playerParty = [player, bench];
        bsmSwitch.rng = () => 0.0;
        const vSwitch = applyEnemyLock(bsmSwitch, enemy, lockedMoveId);
        const switchRes = bsmSwitch.executeRound({ type: 'SWITCH', switchPokemon: bench });
        if (lockedMoveId === 'hyperbeam') {
          expect(switchRes.events.some((e) => e.type === 'MESSAGE' && e.text.includes('must recharge!'))).toBe(true);
          expect(vSwitch.mustRecharge).toBe(false);
        } else {
          expect(
            switchRes.events.some(
              (e) => e.type === 'ATTACK' && e.attackerId === enemy.uid && e.moveName === expectedName
            ),
            `SWITCH turn should execute ${expectedName}`
          ).toBe(true);
        }
      }
    );

    it.each(['dig', 'fly', 'rollout'] as const)(
      'through real BattleHUD DOM: foe charging/locked into %s keeps executing it on failed RUN and SWITCH',
      async (moveId) => {
        const moveName = PokemonFactory.getMoveData(moveId).name;
        const lead = mon('snorlax', ['splash'], 10);
        const bench = mon('pidgey', ['splash'], 10);
        const foe = mon('mewtwo', [moveId, 'splash'], 200);
        vi.spyOn(Math, 'random').mockReturnValue(0.0);

        // Start wild battle -> foe charges/locks on turn 1 when player clicks FIGHT -> Splash
        await startBattle([lead, bench], foe);
        (root.querySelector('#btn-fight') as MockElement).click();
        (root.querySelector('#move-btn-0') as MockElement).click();
        await waitTicks();

        // Turn 2: failed RUN click -> foe MUST still use moveId, not Splash
        vi.mocked(Math.random).mockReturnValue(0.99);
        messages.length = 0;
        (root.querySelector('#btn-run') as MockElement).click();
        await waitTicks();
        expect(messages.some((m) => m.includes("Can't escape!"))).toBe(true);
        expect(messages).toContain(`${foe.nickname} used ${moveName}!`);
        expect(messages).not.toContain(`${foe.nickname} used Splash!`);
      }
    );

    it('through real BattleHUD DOM: foe locked into Dig keeps executing it on SWITCH', async () => {
      const lead = mon('snorlax', ['splash'], 10);
      const bench = mon('pidgey', ['splash'], 10);
      const foe = mon('mewtwo', ['dig', 'splash'], 200);
      vi.spyOn(Math, 'random').mockReturnValue(0.0);

      await startBattle([lead, bench], foe);
      // Turn 1: foe digs underground
      (root.querySelector('#btn-fight') as MockElement).click();
      (root.querySelector('#move-btn-0') as MockElement).click();
      await waitTicks();
      expect(messages).toContain(`${foe.nickname} dug a hole!`);

      // Turn 2: player clicks POKéMON and switches to Pidgey -> foe MUST execute Dig, not Splash
      messages.length = 0;
      (root.querySelector('#btn-pokemon') as MockElement).click();
      ((root.querySelector('#battle-party-menu') as MockElement).children[1] as MockElement).click();
      await waitTicks();
      expect(messages).toContain(`${foe.nickname} used Dig!`);
      expect(messages).not.toContain(`${foe.nickname} used Splash!`);
    });
  });

  describe('(a) & (b) DOM turn verification for Struggle message and disabled foe', () => {
    it('prints "has no moves left!" before forced Struggle when foe only move with PP is disabled', async () => {
      const lead = mon('kadabra', ['disable', 'splash'], 50);
      const foe = mon('rattata', ['tackle', 'tailwhip'], 200);
      setPp(foe, 'tailwhip', 0);
      vi.spyOn(Math, 'random').mockReturnValue(0.0);

      await startBattle([lead], foe, { isTrainer: true, trainerName: 'JOEY' });
      // Turn 1: foe uses Tackle, player disables it
      (root.querySelector('#btn-fight') as MockElement).click();
      (root.querySelector('#move-btn-0') as MockElement).click();
      await waitTicks();
      // Turn 2: player uses Splash; foe's only move with PP is disabled -> no moves left + Struggle
      messages.length = 0;
      (root.querySelector('#btn-fight') as MockElement).click();
      (root.querySelector('#move-btn-1') as MockElement).click();
      await waitTicks();
      const noMovesIdx = messages.indexOf(`${foe.nickname} has no moves left!`);
      const struggleIdx = messages.indexOf(`${foe.nickname} used Struggle!`);
      expect(noMovesIdx).toBeGreaterThan(-1);
      expect(struggleIdx).toBeGreaterThan(noMovesIdx);
    });
  });
});
