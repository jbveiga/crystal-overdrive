import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { GameClock } from '../../src/core/GameClock';
import type { PokemonInstance } from '../../src/types/game';
import type { BattleSessionContext } from '../../src/types/gameContext';
import { BattleHUD } from '../../src/ui/BattleHUD';
import {
  MockElement,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const RAW_CORE_ASM = path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__core.asm');
const tick = () => new Promise((r) => setTimeout(r, 0));

function monWithSpeed(species: string, speed: number, moves: string[] = ['splash']): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.stats.hp = 9999;
  p.currentHp = 9999;
  p.stats.speed = speed;
  p.statStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
  p.heldItem = undefined;
  return p;
}

describe('TryToRunAwayFromBattle escape formula parity (pokecrystal)', () => {
  it('verifies the exact TryToRunAwayFromBattle routine lines in scripts/pokecrystal_raw/engine__battle__core.asm', () => {
    const lines = fs.readFileSync(RAW_CORE_ASM, 'utf-8').split(/\r?\n/);
    const startIdx = lines.findIndex((l) => l.trim() === 'TryToRunAwayFromBattle:');
    expect(startIdx).toBeGreaterThan(-1);

    const noFleeIdx = lines.findIndex((l, i) => i > startIdx && l.trim() === '.no_flee_item');
    const cantEscapeIdx = lines.findIndex((l, i) => i > noFleeIdx && l.trim() === '.cant_escape');
    expect(noFleeIdx).toBeGreaterThan(startIdx);
    expect(cantEscapeIdx).toBeGreaterThan(noFleeIdx);

    const routine = lines.slice(noFleeIdx, cantEscapeIdx).map((l) => l.trim());
    const findLine = (needle: string) => routine.findIndex((l) => l.includes(needle));

    // Increment attempt counter before speed comparison
    expect(findLine('ld a, [wNumFleeAttempts]')).toBeGreaterThan(-1);
    expect(findLine('inc a')).toBeGreaterThan(findLine('ld a, [wNumFleeAttempts]'));
    expect(findLine('call CompareBytes')).toBeGreaterThan(-1);
    expect(routine[findLine('call CompareBytes') + 1]).toBe('jr nc, .can_escape');

    // (playerSpeed * 32) truncated to 16 bits (hProduct+2..3)
    expect(findLine('ld a, 32')).toBeGreaterThan(-1);
    expect(findLine('call Multiply')).toBeGreaterThan(findLine('ld a, 32'));
    expect(findLine('ldh a, [hProduct + 2]')).toBeGreaterThan(-1);
    expect(findLine('ldh a, [hProduct + 3]')).toBeGreaterThan(-1);

    // (enemySpeed >> 2) & 0xFF; 0 escapes immediately
    const shiftIdx = findLine('srl b');
    expect(shiftIdx).toBeGreaterThan(-1);
    expect(routine.slice(shiftIdx, shiftIdx + 6)).toEqual([
      'srl b',
      'rr a',
      'srl b',
      'rr a',
      'and a',
      'jr z, .can_escape',
    ]);

    // Quotient >= 256 escapes immediately
    const qHighIdx = findLine('ldh a, [hQuotient + 2]');
    expect(qHighIdx).toBeGreaterThan(-1);
    expect(routine.slice(qHighIdx, qHighIdx + 3)).toEqual([
      'ldh a, [hQuotient + 2]',
      'and a',
      'jr nz, .can_escape',
    ]);

    // +30 only on attempts AFTER the first; carry (> 255) escapes
    const loopIdx = routine.indexOf('.loop');
    expect(loopIdx).toBeGreaterThan(-1);
    expect(routine.slice(loopIdx, loopIdx + 8)).toEqual([
      '.loop',
      'dec c',
      'jr z, .cant_escape_2',
      'ld b, 30',
      'ldh a, [hQuotient + 3]',
      'add b',
      'ldh [hQuotient + 3], a',
      'jr c, .can_escape',
    ]);

    // Random byte <= chance (cp b; jr nc, .can_escape)
    const cant2Idx = routine.indexOf('.cant_escape_2');
    expect(cant2Idx).toBeGreaterThan(-1);
    expect(routine.slice(cant2Idx, cant2Idx + 6)).toEqual([
      '.cant_escape_2',
      'call BattleRandom',
      'ld b, a',
      'ldh a, [hQuotient + 3]',
      'cp b',
      'jr nc, .can_escape',
    ]);
  });

  interface FormulaCase {
    label: string;
    playerSpeed: number;
    enemySpeed: number;
    attempt: number;
    roll: number;
    expected: boolean;
  }

  const cases: FormulaCase[] = [
    // Attempts 1 to 4 for playerSpeed=20, enemySpeed=40: dividend=640, divisor=10, quotient=64
    { label: 'attempt 1, roll == chance (64)', playerSpeed: 20, enemySpeed: 40, attempt: 1, roll: 64, expected: true },
    { label: 'attempt 1, roll == chance + 1 (65)', playerSpeed: 20, enemySpeed: 40, attempt: 1, roll: 65, expected: false },
    { label: 'attempt 2, roll == chance (94)', playerSpeed: 20, enemySpeed: 40, attempt: 2, roll: 94, expected: true },
    { label: 'attempt 2, roll == chance + 1 (95)', playerSpeed: 20, enemySpeed: 40, attempt: 2, roll: 95, expected: false },
    { label: 'attempt 3, roll == chance (124)', playerSpeed: 20, enemySpeed: 40, attempt: 3, roll: 124, expected: true },
    { label: 'attempt 3, roll == chance + 1 (125)', playerSpeed: 20, enemySpeed: 40, attempt: 3, roll: 125, expected: false },
    { label: 'attempt 4, roll == chance (154)', playerSpeed: 20, enemySpeed: 40, attempt: 4, roll: 154, expected: true },
    { label: 'attempt 4, roll == chance + 1 (155)', playerSpeed: 20, enemySpeed: 40, attempt: 4, roll: 155, expected: false },
    // Non-multiple-of-4 enemySpeed: player=20, enemy=43 -> divisor=10, quotient=64 (NOT floor(2560/43)=59)
    { label: 'non-multiple-of-4 enemySpeed (43), attempt 1, roll == 64', playerSpeed: 20, enemySpeed: 43, attempt: 1, roll: 64, expected: true },
    { label: 'non-multiple-of-4 enemySpeed (43), attempt 1, roll == 65', playerSpeed: 20, enemySpeed: 43, attempt: 1, roll: 65, expected: false },
    // Foe speed below 4 (divisor == 0 -> instant escape)
    { label: 'enemySpeed=3 (divisor 0) escapes even at roll=255', playerSpeed: 1, enemySpeed: 3, attempt: 1, roll: 255, expected: true },
    // Foe speed wraps past 1023 (byte truncation of enemySpeed >>> 2)
    { label: 'enemySpeed=1024 wraps divisor to 0 -> instant escape', playerSpeed: 10, enemySpeed: 1024, attempt: 1, roll: 255, expected: true },
    { label: 'enemySpeed=1028 wraps divisor to 1 -> quotient=320 >= 256 -> escape', playerSpeed: 10, enemySpeed: 1028, attempt: 1, roll: 255, expected: true },
    { label: 'enemySpeed=1036 wraps divisor to 3 -> player=1 -> quotient=10', playerSpeed: 1, enemySpeed: 1036, attempt: 1, roll: 10, expected: true },
    { label: 'enemySpeed=1036 wraps divisor to 3 -> player=1 -> roll=11 fails', playerSpeed: 1, enemySpeed: 1036, attempt: 1, roll: 11, expected: false },
    // Player speed * 32 > 65535 (16-bit truncation)
    // playerSpeed=2050 -> 2050*32=65600 -> &0xffff = 64; enemySpeed=2060 -> (2060>>>2)&0xff = 3; quotient = floor(64/3) = 21
    { label: 'playerSpeed=2050 (*32 wraps to 64), enemySpeed=2060 (divisor 3), roll=21 escapes', playerSpeed: 2050, enemySpeed: 2060, attempt: 1, roll: 21, expected: true },
    { label: 'playerSpeed=2050 (*32 wraps to 64), enemySpeed=2060 (divisor 3), roll=22 fails', playerSpeed: 2050, enemySpeed: 2060, attempt: 1, roll: 22, expected: false },
    // Attempt bonus carry past 255 guarantees escape
    // player=30, enemy=40 -> dividend=960, divisor=10, quotient=96; attempt 7 -> 96 + 180 = 276 > 255
    { label: 'carry past 255 on attempt 7 escapes even at roll=255', playerSpeed: 30, enemySpeed: 40, attempt: 7, roll: 255, expected: true },
    // Faster-or-equal shortcut
    { label: 'equal speed escapes even at roll=255', playerSpeed: 50, enemySpeed: 50, attempt: 1, roll: 255, expected: true },
    { label: 'faster speed escapes even at roll=255', playerSpeed: 80, enemySpeed: 50, attempt: 1, roll: 255, expected: true },
  ];

  it.each(cases)('$label', ({ playerSpeed, enemySpeed, attempt, roll, expected }) => {
    const bsm = new BattleStateMachine(
      monWithSpeed('slowpoke', playerSpeed),
      monWithSpeed('pikachu', enemySpeed)
    );
    bsm.escapeAttempts = attempt - 1;
    expect(bsm.calculateEscapeSuccess(() => roll / 256)).toBe(expected);
  });

  describe('real BattleHUD DOM #btn-run path', () => {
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
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function startWildBattle(player: PokemonInstance, foe: PokemonInstance) {
      const noop = vi.fn();
      const anim = vi.fn(async () => {});
      const onBattleEnd = vi.fn();
      const session = {
        setGameState: noop,
        overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
        itemfinderHUD: { suspend: noop, resume: noop },
        player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
        audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
        seenSpecies: new Set<string>(),
        caughtSpecies: new Set<string>(),
        playerParty: [player],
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
        inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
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
      await BattleSessionController.runBattleSession(session, foe, { onBattleEnd });
      return { onBattleEnd };
    }

    async function waitTicks(n = 12) {
      for (let i = 0; i < n; i++) await tick();
    }

    it('escapes when roll === chance on attempt 1 via #btn-run', async () => {
      // player=20, enemy=40 -> dividend=640, divisor=10, quotient=64; attempt 1 chance=64
      vi.spyOn(Math, 'random').mockReturnValue(64 / 256);
      const { onBattleEnd } = await startWildBattle(
        monWithSpeed('slowpoke', 20),
        monWithSpeed('pikachu', 40)
      );
      messages.length = 0;

      (root.querySelector('#btn-run') as MockElement).click();
      await waitTicks();

      expect(messages).toContain('Got away safely!');
      expect(onBattleEnd).toHaveBeenCalledTimes(1);
    });

    it('fails at roll === chance + 1 on attempt 1, then escapes at roll === chance + 30 on attempt 2 via #btn-run', async () => {
      // player=20, enemy=40 -> attempt 1 chance=64 (roll=65 fails), attempt 2 chance=94 (roll=94 escapes)
      const rngSpy = vi.spyOn(Math, 'random').mockReturnValue(65 / 256);
      const { onBattleEnd } = await startWildBattle(
        monWithSpeed('slowpoke', 20),
        monWithSpeed('pikachu', 40)
      );
      messages.length = 0;

      (root.querySelector('#btn-run') as MockElement).click();
      await waitTicks();

      expect(messages).toContain("Can't escape!");
      expect(onBattleEnd).not.toHaveBeenCalled();

      rngSpy.mockReturnValue(94 / 256);
      messages.length = 0;
      (root.querySelector('#btn-run') as MockElement).click();
      await waitTicks();

      expect(messages).toContain('Got away safely!');
      expect(onBattleEnd).toHaveBeenCalledTimes(1);
    });
  });
});
