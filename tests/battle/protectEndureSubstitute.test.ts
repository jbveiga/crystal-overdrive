import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { getProtectThreshold, rollProtectChance } from '../../src/battle/state/ProtectAndSubstituteMoves';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const PROTECT_SUB_TABLE = [
  ['PROTECT', 'EFFECT_PROTECT', 'protect', 'PROTECTED itself!'],
  ['DETECT', 'EFFECT_PROTECT', 'detect', 'PROTECTED itself!'],
  ['ENDURE', 'EFFECT_ENDURE', 'endure', 'braced itself!'],
  ['SUBSTITUTE', 'EFFECT_SUBSTITUTE', 'substitute', 'made a SUBSTITUTE!'],
] as const;

let battleHUD: BattleHUD;
let messages: string[];

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  messages = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    messages.push(text);
  });
});

afterEach(() => vi.restoreAllMocks());

function mon(id: string, level: number, moves: string[], speed?: number, maxHp = 400): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  if (speed !== undefined) p.stats.speed = speed;
  p.stats.hp = maxHp;
  p.currentHp = maxHp;
  return p;
}

function msgTexts(events: Array<{ type: string; text?: string }>): string[] {
  return events.filter((e) => e.type === 'MESSAGE').map((e) => e.text ?? '');
}

async function playTurn(player: PokemonInstance, foe: PokemonInstance) {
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
    playerParty: [player],
    playerBox: [],
    battleHUD,
    battleRenderer: {
      setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
      animateFaint: anim, animateStatChange: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
    gameClock: new GameClock(),
    gameOptions: {},
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    respawnAtLastPokecenter: anim,
  };
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {});
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector('#move-btn-0').click();
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
}

describe('pokecrystal parity table for Protect, Detect, Endure, and Substitute', () => {
  it('matches data__moves__moves.asm, effects_priorities.asm, and vendored move_effects asm files', () => {
    const movesAsm = fs.readFileSync('scripts/pokecrystal_raw/data__moves__moves.asm', 'utf8');
    const prioAsm = fs.readFileSync('scripts/pokecrystal_raw/data__moves__effects_priorities.asm', 'utf8');

    for (const [asmName, expectedEffect, moveId] of PROTECT_SUB_TABLE) {
      const re = new RegExp(`move\\s+${asmName},\\s+${expectedEffect},`);
      expect(movesAsm, `${asmName} -> ${expectedEffect} in moves.asm`).toMatch(re);
      const data = PokemonFactory.getMoveData(moveId);
      expect(data.category, `${moveId} should be Status`).toBe('Status');
    }

    expect(prioAsm).toContain('db EFFECT_PROTECT,      3');
    expect(prioAsm).toContain('db EFFECT_ENDURE,       3');

    // Modern Dex keeps priority 4 for Protect/Detect/Endure (strictly above Quick Attack +1)
    for (const id of ['protect', 'detect', 'endure']) {
      expect(PokemonFactory.getMoveData(id).priority).toBeGreaterThan(
        PokemonFactory.getMoveData('quickattack').priority
      );
    }

    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__protect.asm', 'utf8')).toContain('SUBSTATUS_PROTECT');
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__endure.asm', 'utf8')).toContain('SUBSTATUS_ENDURE');
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__substitute.asm', 'utf8')).toContain('SUBSTATUS_SUBSTITUTE');
  });
});

describe('player path through FIGHT menu DOM clicks', () => {
  it.each(PROTECT_SUB_TABLE)(
    'executes %s (%s) via FIGHT menu click',
    async (_asmName, _effect, moveId, expectedText) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.1);
      const player = mon('squirtle', 50, [moveId], 40, 400);
      const foe = mon('rattata', 50, ['tackle'], 200, 400);
      await playTurn(player, foe);
      expect(messages.some((m) => m.includes(expectedText))).toBe(true);
    }
  );
});

describe('Protect and Detect mechanics (player and AI sides)', () => {
  it.each(['protect', 'detect'] as const)(
    '%s blocks damaging, OHKO, status, stat-lowering, trapping, Swift, and Lock-On moves even when slower',
    (moveId) => {
      const blockedMoves = ['tackle', 'horndrill', 'thunderwave', 'growl', 'meanlook', 'swift', 'lockon'];
      for (const foeMove of blockedMoves) {
        vi.spyOn(Math, 'random').mockReturnValue(0.0);
        const player = mon('squirtle', 50, [moveId], 10, 400);
        const foe = mon('machop', 50, [foeMove], 200, 400);
        const bsm = new BattleStateMachine(player, foe);
        // Even with Lock-On active, Protect still blocks the move
        if (foeMove === 'tackle') {
          getVolatile(bsm.volatiles, player.uid).lockedOn = true;
        }
        const startHp = player.currentHp;
        const res = bsm.executeRound({ type: 'FIGHT', moveId });
        const texts = msgTexts(res.events);
        expect(texts, `${moveId} vs ${foeMove}`).toContain(`${player.nickname} PROTECTED itself!`);
        expect(texts, `${moveId} vs ${foeMove}`).toContain(`${player.nickname}'s PROTECTING itself!`);
        expect(player.currentHp, `${moveId} vs ${foeMove} HP`).toBe(startHp);
        expect(player.status, `${moveId} vs ${foeMove} status`).toBe('NONE');
        expect(player.isTrapped, `${moveId} vs ${foeMove} trapped`).toBeFalsy();
        // Protect clears at end of turn
        expect(getVolatile(bsm.volatiles, player.uid).protecting).toBe(false);
        vi.restoreAllMocks();
      }
    }
  );

  it('blocks player moves when AI uses Protect or Detect', () => {
    for (const aiMove of ['protect', 'detect'] as const) {
      vi.spyOn(Math, 'random').mockReturnValue(0.0);
      const player = mon('cyndaquil', 50, ['tackle'], 250, 400);
      const foe = mon('pineco', 50, [aiMove], 10, 400);
      const bsm = new BattleStateMachine(player, foe);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
      const texts = msgTexts(res.events);
      expect(texts).toContain(`${foe.nickname} PROTECTED itself!`);
      expect(texts).toContain(`${foe.nickname}'s PROTECTING itself!`);
      expect(foe.currentHp).toBe(400);
      expect(getVolatile(bsm.volatiles, foe.uid).protecting).toBe(false);
      vi.restoreAllMocks();
    }
  });

  it('halves threshold on consecutive uses and resets on failure or other moves', () => {
    const thresholds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(getProtectThreshold);
    expect(thresholds).toEqual([255, 127, 63, 31, 15, 7, 3, 1, 0, 0]);

    const player = mon('squirtle', 50, ['protect', 'tackle'], 100, 400);
    const foe = mon('rattata', 50, ['tackle'], 100, 400);
    const bsm = new BattleStateMachine(player, foe);
    const pv = getVolatile(bsm.volatiles, player.uid);

    // Fails when opponent went first
    expect(rollProtectChance(pv, false, () => 0)).toBe(false);
    expect(pv.protectCount).toBe(0);

    // First use succeeds even on highest roll (254 < 255)
    expect(rollProtectChance(pv, true, () => 0.999)).toBe(true);
    expect(pv.protectCount).toBe(1);

    // Second consecutive use fails on high roll (threshold 127)
    expect(rollProtectChance(pv, true, () => 0.6)).toBe(false);
    expect(pv.protectCount).toBe(0);

    // Fails when Substitute is active
    pv.substituteHp = 100;
    expect(rollProtectChance(pv, true, () => 0)).toBe(false);
    pv.substituteHp = 0;

    // Using another move resets protectCount
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    bsm.executeRound({ type: 'FIGHT', moveId: 'protect' });
    expect(pv.protectCount).toBe(1);
    bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(pv.protectCount).toBe(0);
  });
});

describe('Endure mechanics (player and AI sides)', () => {
  it('lets player survive lethal single-hit and OHKO damage at 1 HP, then clears at end of turn', () => {
    for (const foeMove of ['earthquake', 'horndrill'] as const) {
      vi.spyOn(Math, 'random').mockReturnValue(0.0);
      const player = mon('phanpy', 50, ['endure'], 10, 50);
      const foe = mon('rhydon', 100, [foeMove], 200, 400);
      const bsm = new BattleStateMachine(player, foe);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'endure' });
      const texts = msgTexts(res.events);
      expect(texts).toContain(`${player.nickname} braced itself!`);
      expect(texts).toContain(`${player.nickname} ENDURED the hit!`);
      expect(player.currentHp).toBe(1);
      expect(res.isBattleOver).toBe(false);
      expect(getVolatile(bsm.volatiles, player.uid).enduring).toBe(false);
      vi.restoreAllMocks();
    }
  });

  it('lets AI survive a lethal player attack at 1 HP', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = mon('typhlosion', 100, ['earthquake'], 250, 400);
    const foe = mon('phanpy', 50, ['endure'], 10, 50);
    const bsm = new BattleStateMachine(player, foe);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'earthquake' });
    const texts = msgTexts(res.events);
    expect(texts).toContain(`${foe.nickname} braced itself!`);
    expect(texts).toContain(`${foe.nickname} ENDURED the hit!`);
    expect(foe.currentHp).toBe(1);
    expect(res.isBattleOver).toBe(false);
  });

  it('shares consecutive-use counter with Protect/Detect and survives multi-hit moves', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = mon('heracross', 50, ['protect', 'endure'], 100, 40);
    const foe = mon('mankey', 100, ['doublekick'], 200, 400);
    const bsm = new BattleStateMachine(player, foe);
    const pv = getVolatile(bsm.volatiles, player.uid);

    bsm.executeRound({ type: 'FIGHT', moveId: 'protect' });
    expect(pv.protectCount).toBe(1);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'endure' });
    expect(pv.protectCount).toBe(2);
    expect(player.currentHp).toBe(1);
    expect(msgTexts(res.events)).toContain(`${player.nickname} ENDURED the hit!`);
  });
});

describe('Substitute mechanics (player and AI sides)', () => {
  it('costs floor(MaxHP/4), fails when too weak or already active, and frees trapped Pokémon', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const player = mon('mrmime', 50, ['substitute'], 200, 400);
    const foe = mon('magikarp', 5, ['splash'], 10, 400);
    const bsm = new BattleStateMachine(player, foe);
    player.isTrapped = true;

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'substitute' });
    expect(player.currentHp).toBe(300);
    expect(getVolatile(bsm.volatiles, player.uid).substituteHp).toBe(100);
    expect(player.isTrapped).toBe(false);
    expect(msgTexts(r1.events)).toContain(`${player.nickname} made a SUBSTITUTE!`);

    // Already active
    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: 'substitute' });
    expect(msgTexts(r2.events)).toContain(`${player.nickname} has a SUBSTITUTE!`);
    expect(player.currentHp).toBe(300);

    // Fails when HP == floor(MaxHP/4) (leaving 0 HP is disallowed in Gen 2)
    getVolatile(bsm.volatiles, player.uid).substituteHp = 0;
    player.currentHp = 100;
    const r3 = bsm.executeRound({ type: 'FIGHT', moveId: 'substitute' });
    expect(msgTexts(r3.events)).toContain('Too weak to make a SUBSTITUTE!');
    expect(player.currentHp).toBe(100);
  });

  it('absorbs damage until broken, continues multi-hit on the Pokémon, and works for AI side', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = mon('mrmime', 50, ['substitute'], 200, 400);
    const foe = mon('rattata', 10, ['tackle'], 10, 400);
    const bsm = new BattleStateMachine(player, foe);

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'substitute' });
    const texts1 = msgTexts(r1.events);
    expect(texts1).toContain(`The SUBSTITUTE took damage for ${player.nickname}!`);
    expect(player.currentHp).toBe(300);
    expect(getVolatile(bsm.volatiles, player.uid).substituteHp).toBeGreaterThan(0);

    // AI side Substitute broken by strong player attack
    const p2 = mon('machamp', 100, ['doublekick'], 250, 400);
    const f2 = mon('mrmime', 50, ['substitute'], 10, 200);
    const bsm2 = new BattleStateMachine(p2, f2);
    // Give AI an active substitute before hit
    getVolatile(bsm2.volatiles, f2.uid).substituteHp = 50;
    const r2 = bsm2.executeRound({ type: 'FIGHT', moveId: 'doublekick' });
    const texts2 = msgTexts(r2.events);
    expect(texts2).toContain(`The SUBSTITUTE took damage for ${f2.nickname}!`);
    expect(texts2).toContain(`${f2.nickname}'s SUBSTITUTE faded!`);
    // Second hit of Double Kick hits Mr. Mime directly after Substitute breaks
    expect(f2.currentHp).toBeLessThan(200);
  });

  it('blocks status, stat-lowering, trapping, confusion, and drain healing', () => {
    const blocked = ['thunderwave', 'growl', 'meanlook', 'confuseray'];
    for (const foeMove of blocked) {
      vi.spyOn(Math, 'random').mockReturnValue(0.0);
      const player = mon('mrmime', 50, ['substitute'], 200, 400);
      const foe = mon('zubat', 50, [foeMove], 10, 400);
      const bsm = new BattleStateMachine(player, foe);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'substitute' });
      expect(msgTexts(res.events), foeMove).toContain('But it failed!');
      expect(player.status, foeMove).toBe('NONE');
      expect(player.statStages?.atk ?? 0, foeMove).toBe(0);
      expect(player.isTrapped, foeMove).toBeFalsy();
      expect(getVolatile(bsm.volatiles, player.uid).confusionTurns, foeMove).toBe(0);
      vi.restoreAllMocks();
    }

    // Drain blocked when hitting Substitute
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = mon('mrmime', 50, ['substitute'], 200, 400);
    const foe = mon('oddish', 50, ['gigadrain'], 10, 400);
    foe.currentHp = 100;
    const bsm = new BattleStateMachine(player, foe);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'substitute' });
    expect(msgTexts(res.events)).toContain(`The SUBSTITUTE took damage for ${player.nickname}!`);
    expect(foe.currentHp).toBe(100);
    expect(res.events.some((e) => e.type === 'HEAL')).toBe(false);
  });
});

describe('Doubles / Stadium interaction', () => {
  it('Protect blocks both single-target and spread moves in 2v2 double battles and clears after the round', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const p1 = mon('squirtle', 50, ['protect'], 10, 400);
    const p2 = mon('bulbasaur', 50, ['tackle'], 10, 400);
    const e1 = mon('starmie', 50, ['surf'], 200, 400);
    const e2 = mon('geodude', 50, ['tackle'], 200, 400);

    const bsm = new BattleStateMachine(p1, e1, false, {
      isDoubleBattle: true,
      playerPartner: p2,
      enemyPartner: e2,
    });

    const res = bsm.executeDoubleRound(
      { type: 'FIGHT', moveId: 'protect' },
      { type: 'FIGHT', moveId: 'tackle', targetSlot: 0 }
    );
    const texts = msgTexts(res.events);
    expect(texts).toContain(`${p1.nickname} PROTECTED itself!`);
    expect(texts).toContain(`${p1.nickname}'s PROTECTING itself!`);
    expect(p1.currentHp).toBe(400);
    expect(p2.currentHp).toBeLessThan(400);
    expect(getVolatile(bsm.volatiles, p1.uid).protecting).toBe(false);
  });
});
