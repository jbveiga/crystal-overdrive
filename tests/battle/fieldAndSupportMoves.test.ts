import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { DamageCalculator } from '../../src/battle/DamageCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const FIELD_AND_SUPPORT_TABLE = [
  ['REFLECT', 'EFFECT_REFLECT', 'reflect', "Defense rose!"],
  ['LIGHT_SCREEN', 'EFFECT_LIGHT_SCREEN', 'lightscreen', "Sp. Def rose!"],
  ['SAFEGUARD', 'EFFECT_SAFEGUARD', 'safeguard', "covered by a veil!"],
  ['MIST', 'EFFECT_MIST', 'mist', "shrouded in MIST!"],
  ['HAZE', 'EFFECT_RESET_STATS', 'haze', "All stat changes were eliminated!"],
  ['FOCUS_ENERGY', 'EFFECT_FOCUS_ENERGY', 'focusenergy', "getting pumped!"],
  ['FORESIGHT', 'EFFECT_FORESIGHT', 'foresight', "identified"],
  ['LOCK_ON', 'EFFECT_LOCK_ON', 'lockon', "took aim!"],
  ['MIND_READER', 'EFFECT_LOCK_ON', 'mindreader', "took aim!"],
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

function mon(id: string, level: number, moves: string[], speed?: number): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  if (speed !== undefined) p.stats.speed = speed;
  p.stats.hp = 500;
  p.currentHp = 500;
  return p;
}

function msgTexts(events: Array<{ type: string; text?: string }>): string[] {
  return events.filter((e) => e.type === 'MESSAGE').map((e) => e.text ?? '');
}

/** Starts a real battle session, clicks FIGHT and move index 0, and lets the turn complete. */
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

describe('pokecrystal parity table for Reflect, Light Screen, Safeguard, Mist, Haze, Focus Energy, Foresight, Lock-On/Mind Reader', () => {
  it('matches every move effect entry in data__moves__moves.asm and vendored asm files', () => {
    const movesAsm = fs.readFileSync('scripts/pokecrystal_raw/data__moves__moves.asm', 'utf8');
    const seen = new Set<string>();

    for (const [asmName, expectedEffect, moveId] of FIELD_AND_SUPPORT_TABLE) {
      const re = new RegExp(`move\\s+${asmName},\\s+${expectedEffect},`);
      expect(movesAsm, `${asmName} -> ${expectedEffect} in moves.asm`).toMatch(re);
      const data = PokemonFactory.getMoveData(moveId);
      expect(data.category, `${moveId} should be Status`).toBe('Status');
      seen.add(moveId);
    }

    expect(seen.size).toBe(9);

    // Confirm vendored asm files exist and carry canonical markers
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__focus_energy.asm', 'utf8')).toContain('SUBSTATUS_FOCUS_ENERGY');
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__foresight.asm', 'utf8')).toContain('SUBSTATUS_IDENTIFIED');
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__lock_on.asm', 'utf8')).toContain('SUBSTATUS_LOCK_ON');
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__mist.asm', 'utf8')).toContain('SUBSTATUS_MIST');
    expect(fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__safeguard.asm', 'utf8')).toContain('SCREENS_SAFEGUARD');
    expect(fs.readFileSync('scripts/pokecrystal_raw/data__battle__critical_hit_chances.asm', 'utf8')).toContain('1 out_of 8');
    expect(fs.readFileSync('scripts/pokecrystal_raw/data__types__type_matchups.asm', 'utf8')).toContain('db -2 ; end (with Foresight)');
  });
});

describe('player path through FIGHT menu DOM clicks', () => {
  it.each(FIELD_AND_SUPPORT_TABLE)(
    'executes %s (%s) via FIGHT menu click',
    async (_asm, _eff, moveId, expectedFragment) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const player = mon('alakazam', 50, [moveId], 200);
      const foe = mon('gengar', 50, ['splash'], 10);
      await playTurn(player, foe);
      expect(messages.some((m) => m.includes('used '))).toBe(true);
      expect(messages.some((m) => m.includes(expectedFragment))).toBe(true);
    }
  );
});

describe('Reflect', () => {
  it('halves Physical damage (not Special), is bypassed by crits, fails if already active, and fades after 5 turns (player & AI)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // no crit, fixed variance

    // Baseline physical damage without Reflect
    const pBase = mon('snorlax', 50, ['tackle'], 100);
    const eBase = mon('chikorita', 50, ['splash'], 10);
    const baseBsm = new BattleStateMachine(pBase, eBase);
    const baseRes = baseBsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    const baseDmg = baseRes.events.find((e) => e.type === 'DAMAGE' && e.targetId === eBase.uid);
    expect(baseDmg && baseDmg.type === 'DAMAGE' ? baseDmg.damage : 0).toBeGreaterThan(0);

    // AI sets Reflect; player attacks with Physical Tackle and Special Confusion
    const player = mon('snorlax', 50, ['tackle', 'confusion'], 10);
    const ai = mon('mr__mime', 50, ['reflect'], 200);
    const bsm = new BattleStateMachine(player, ai);

    const turn1 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(msgTexts(turn1.events)).toContain(`${ai.nickname}'s Defense rose!`);
    expect(bsm.sides.enemy.reflectTurns).toBe(4); // set to 5, ticked at end of turn 1
    const dmgBehindReflect = turn1.events.find((e) => e.type === 'DAMAGE' && e.targetId === ai.uid);
    const rDmg = dmgBehindReflect && dmgBehindReflect.type === 'DAMAGE' ? dmgBehindReflect.damage : 0;
    expect(rDmg).toBeLessThan(
      DamageCalculator.calculate(player, ai, PokemonFactory.getMoveData('tackle'), {
        rng: () => 0.5,
        forceCritical: false,
      }).damage
    );

    // Second Reflect while active fails
    const turn2 = bsm.executeRound({ type: 'FIGHT', moveId: 'confusion' });
    expect(msgTexts(turn2.events)).toContain('But it failed!');
    // Special move Confusion is unaffected by Reflect
    const specDmgEv = turn2.events.find((e) => e.type === 'DAMAGE' && e.targetId === ai.uid);
    const specExpected = DamageCalculator.calculate(player, ai, PokemonFactory.getMoveData('confusion'), {
      rng: () => 0.5,
      forceCritical: false,
    }).damage;
    expect(specDmgEv && specDmgEv.type === 'DAMAGE' ? specDmgEv.damage : 0).toBe(specExpected);

    // Critical hit bypasses Reflect
    const critNoReflect = DamageCalculator.calculate(player, ai, PokemonFactory.getMoveData('tackle'), {
      rng: () => 0.5,
      forceCritical: true,
      reflectActive: false,
    }).damage;
    const critWithReflect = DamageCalculator.calculate(player, ai, PokemonFactory.getMoveData('tackle'), {
      rng: () => 0.5,
      forceCritical: true,
      reflectActive: true,
    }).damage;
    expect(critWithReflect).toBe(critNoReflect);

    // Player sets Reflect; confirm fade after 5 end-of-turn ticks
    const p2 = mon('mr__mime', 50, ['reflect', 'splash'], 200);
    const e2 = mon('snorlax', 50, ['splash'], 10);
    const bsm2 = new BattleStateMachine(p2, e2);
    bsm2.executeRound({ type: 'FIGHT', moveId: 'reflect' }); // 5 -> 4
    expect(bsm2.sides.player.reflectTurns).toBe(4);
    bsm2.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 3
    bsm2.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 2
    bsm2.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 1
    const fadeTurn = bsm2.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 0
    expect(bsm2.sides.player.reflectTurns).toBe(0);
    expect(msgTexts(fadeTurn.events)).toContain("Your Pokémon's Reflect faded!");
  });
});

describe('Light Screen', () => {
  it('halves Special damage (not Physical), is bypassed by crits, fails if already active, and fades after 5 turns (player & AI)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const player = mon('alakazam', 50, ['lightscreen', 'splash'], 200);
    const ai = mon('alakazam', 50, ['confusion'], 10);
    const bsm = new BattleStateMachine(player, ai);

    const turn1 = bsm.executeRound({ type: 'FIGHT', moveId: 'lightscreen' });
    expect(msgTexts(turn1.events)).toContain(`${player.nickname}'s Sp. Def rose!`);
    expect(bsm.sides.player.lightScreenTurns).toBe(4);

    const expectedNoScreen = DamageCalculator.calculate(ai, player, PokemonFactory.getMoveData('confusion'), {
      rng: () => 0.5,
      forceCritical: false,
      lightScreenActive: false,
    }).damage;
    const dmgEv = turn1.events.find((e) => e.type === 'DAMAGE' && e.targetId === player.uid);
    expect(dmgEv && dmgEv.type === 'DAMAGE' ? dmgEv.damage : 0).toBeLessThan(expectedNoScreen);

    // Physical Tackle ignores Light Screen
    const physNoScreen = DamageCalculator.calculate(ai, player, PokemonFactory.getMoveData('tackle'), {
      rng: () => 0.5,
      forceCritical: false,
      lightScreenActive: false,
    }).damage;
    const physWithScreen = DamageCalculator.calculate(ai, player, PokemonFactory.getMoveData('tackle'), {
      rng: () => 0.5,
      forceCritical: false,
      lightScreenActive: true,
    }).damage;
    expect(physWithScreen).toBe(physNoScreen);

    // Critical hit bypasses Light Screen
    const critNoScreen = DamageCalculator.calculate(ai, player, PokemonFactory.getMoveData('confusion'), {
      rng: () => 0.5,
      forceCritical: true,
      lightScreenActive: false,
    }).damage;
    const critWithScreen = DamageCalculator.calculate(ai, player, PokemonFactory.getMoveData('confusion'), {
      rng: () => 0.5,
      forceCritical: true,
      lightScreenActive: true,
    }).damage;
    expect(critWithScreen).toBe(critNoScreen);

    // Duplicate Light Screen fails
    const turn2 = bsm.executeRound({ type: 'FIGHT', moveId: 'lightscreen' });
    expect(msgTexts(turn2.events)).toContain('But it failed!');

    // Ticks down to 0
    bsm.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 2
    bsm.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 1
    const fadeTurn = bsm.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 0
    expect(bsm.sides.player.lightScreenTurns).toBe(0);
    expect(msgTexts(fadeTurn.events)).toContain("Your Pokémon's Light Screen fell!");
  });
});

describe('Safeguard', () => {
  it('blocks status moves, pure confusion, secondary status, and secondary confusion; allows self Rest; fades after 5 turns', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01); // secondary chances trigger when not blocked

    // Player uses Safeguard; AI tries Thunder Wave
    const player = mon('chikorita', 50, ['safeguard', 'rest', 'splash'], 200);
    const ai = mon('pikachu', 50, ['thunderwave'], 10);
    const bsm = new BattleStateMachine(player, ai);

    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'safeguard' });
    expect(msgTexts(t1.events)).toContain(`${player.nickname}'s covered by a veil!`);
    expect(player.status).toBe('NONE');
    expect(msgTexts(t1.events)).toContain(`${player.nickname} is protected by Safeguard!`);

    // Duplicate Safeguard fails
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'safeguard' });
    expect(msgTexts(t2.events)).toContain('But it failed!');

    // AI sets Safeguard; player tries Confuse Ray, Ember (secondary burn), and Psybeam (secondary confusion)
    const p2 = mon('alakazam', 50, ['confuseray', 'ember', 'psybeam'], 10);
    const e2 = mon('chikorita', 50, ['safeguard'], 200);
    const bsm2 = new BattleStateMachine(p2, e2);

    const crTurn = bsm2.executeRound({ type: 'FIGHT', moveId: 'confuseray' });
    expect(getVolatile(bsm2.volatiles, e2.uid).confusionTurns).toBe(0);
    expect(msgTexts(crTurn.events)).toContain(`${e2.nickname} is protected by Safeguard!`);

    const emberTurn = bsm2.executeRound({ type: 'FIGHT', moveId: 'ember' });
    expect(e2.status).toBe('NONE');
    expect(emberTurn.events.some((e) => e.type === 'DAMAGE' && e.targetId === e2.uid)).toBe(true);

    const psyTurn = bsm2.executeRound({ type: 'FIGHT', moveId: 'psybeam' });
    expect(getVolatile(bsm2.volatiles, e2.uid).confusionTurns).toBe(0);
    expect(psyTurn.events.some((e) => e.type === 'DAMAGE' && e.targetId === e2.uid)).toBe(true);

    // Self-inflicted Rest still works under Safeguard
    player.currentHp = 200;
    bsm.executeRound({ type: 'FIGHT', moveId: 'rest' });
    expect(player.status).toBe('SLP');
    expect(player.currentHp).toBe(player.stats.hp);

    // Safeguard fades after 5 ticks
    const p3 = mon('chikorita', 50, ['safeguard', 'splash'], 200);
    const e3 = mon('chikorita', 50, ['splash'], 10);
    const bsm3 = new BattleStateMachine(p3, e3);
    bsm3.executeRound({ type: 'FIGHT', moveId: 'safeguard' }); // 4
    bsm3.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 3
    bsm3.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 2
    bsm3.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 1
    const fadeTurn = bsm3.executeRound({ type: 'FIGHT', moveId: 'splash' }); // 0
    expect(bsm3.sides.player.safeguardTurns).toBe(0);
    expect(msgTexts(fadeTurn.events)).toContain("Your team's Safeguard faded!");
  });
});

describe('Mist', () => {
  it('blocks opponent stat-lowering moves and secondary drops, fails if already active, and clears on switch-out', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const player = mon('vaporeon', 50, ['mist', 'splash'], 200);
    const bench = mon('eevee', 50, ['splash'], 200);
    const ai = mon('bulbasaur', 50, ['growl'], 10);
    const bsm = new BattleStateMachine(player, ai);

    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'mist' });
    expect(msgTexts(t1.events)).toContain(`${player.nickname}'s shrouded in MIST!`);
    expect(player.statStages?.atk).toBe(0);
    expect(msgTexts(t1.events)).toContain(`${player.nickname}'s protected by Mist.`);

    // Duplicate Mist fails
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'mist' });
    expect(msgTexts(t2.events)).toContain('But it failed!');

    // Secondary stat drop (Mud-Slap) is silently blocked while damage lands
    const ai2 = mon('diglett', 50, ['mudslap'], 10);
    const bsm2 = new BattleStateMachine(mon('vaporeon', 50, ['mist'], 200), ai2);
    const tMud = bsm2.executeRound({ type: 'FIGHT', moveId: 'mist' });
    expect(tMud.events.some((e) => e.type === 'DAMAGE' && e.targetId === bsm2.playerPokemon.uid)).toBe(true);
    expect(bsm2.playerPokemon.statStages?.acc).toBe(0);

    // Switch-out clears Mist
    bsm.executeRound({ type: 'SWITCH', switchPokemon: bench });
    expect(getVolatile(bsm.volatiles, player.uid).mist).toBe(false);
  });
});

describe('Haze', () => {
  it('resets stat stages on both sides without clearing Reflect, Light Screen, Safeguard, or Mist', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const player = mon('vaporeon', 50, ['haze'], 200);
    const ai = mon('snorlax', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(player, ai);

    player.statStages!.atk = 4;
    player.statStages!.def = -2;
    ai.statStages!.spa = 3;
    ai.statStages!.spe = -4;
    bsm.sides.player.reflectTurns = 3;
    bsm.sides.enemy.lightScreenTurns = 2;
    bsm.sides.player.safeguardTurns = 4;
    getVolatile(bsm.volatiles, player.uid).mist = true;

    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'haze' });
    expect(msgTexts(res.events)).toContain('All stat changes were eliminated!');
    expect(player.statStages).toEqual(PokemonFactory.createDefaultStatStages());
    expect(ai.statStages).toEqual(PokemonFactory.createDefaultStatStages());
    // Gen 2: Haze does NOT clear screens or Mist
    expect(bsm.sides.player.reflectTurns).toBe(2); // ticked once at end of turn
    expect(bsm.sides.enemy.lightScreenTurns).toBe(1);
    expect(bsm.sides.player.safeguardTurns).toBe(3);
    expect(getVolatile(bsm.volatiles, player.uid).mist).toBe(true);
  });
});

describe('Focus Energy', () => {
  it('doubles critical hit probability from 1/16 to 1/8 and fails if already active', () => {
    const attacker = mon('machop', 50, ['focusenergy', 'tackle'], 200);
    const defender = mon('chikorita', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(attacker, defender);

    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'focusenergy' });
    expect(msgTexts(t1.events)).toContain(`${attacker.nickname}'s getting pumped!`);
    expect(getVolatile(bsm.volatiles, attacker.uid).focusEnergy).toBe(true);

    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'focusenergy' });
    expect(msgTexts(t2.events)).toContain('But it failed!');

    // RNG 0.10: NOT a crit at base 1/16 (0.0625), IS a crit with Focus Energy 1/8 (0.125)
    const noFocus = DamageCalculator.calculate(attacker, defender, PokemonFactory.getMoveData('tackle'), {
      rng: () => 0.10,
      focusEnergyActive: false,
    });
    const withFocus = DamageCalculator.calculate(attacker, defender, PokemonFactory.getMoveData('tackle'), {
      rng: () => 0.10,
      focusEnergyActive: true,
    });
    expect(noFocus.isCritical).toBe(false);
    expect(withFocus.isCritical).toBe(true);
  });
});

describe('Foresight', () => {
  it('removes Ghost immunity to Normal and Fighting and bypasses target positive evasion', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const player = mon('noctowl', 50, ['foresight', 'tackle', 'karatechop'], 200);
    const ghost = mon('gastly', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(player, ghost);

    // Before Foresight: Normal Tackle is 0x immune
    const before = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    const beforeDmg = before.events.find((e) => e.type === 'DAMAGE' && e.targetId === ghost.uid);
    expect(beforeDmg && beforeDmg.type === 'DAMAGE' ? beforeDmg.effectiveness : -1).toBe(0);

    // Apply Foresight
    const fsTurn = bsm.executeRound({ type: 'FIGHT', moveId: 'foresight' });
    expect(msgTexts(fsTurn.events)).toContain(`${player.nickname} identified ${ghost.nickname}!`);
    expect(getVolatile(bsm.volatiles, ghost.uid).identified).toBe(true);

    // Duplicate Foresight fails
    const fsDup = bsm.executeRound({ type: 'FIGHT', moveId: 'foresight' });
    expect(msgTexts(fsDup.events)).toContain('But it failed!');

    // After Foresight: Normal & Fighting hit Ghost for 1x, even with +6 evasion
    ghost.statStages!.eva = 6;
    const afterNormal = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    const afterNormalDmg = afterNormal.events.find((e) => e.type === 'DAMAGE' && e.targetId === ghost.uid);
    expect(afterNormalDmg && afterNormalDmg.type === 'DAMAGE' ? afterNormalDmg.effectiveness : 0).toBe(1);
    expect(afterNormalDmg && afterNormalDmg.type === 'DAMAGE' ? afterNormalDmg.damage : 0).toBeGreaterThan(0);

    // Gastly is Ghost/Poison, so Fighting hits for 0.5x once Ghost immunity is removed
    const afterFighting = bsm.executeRound({ type: 'FIGHT', moveId: 'karatechop' });
    const afterFightingDmg = afterFighting.events.find((e) => e.type === 'DAMAGE' && e.targetId === ghost.uid);
    expect(afterFightingDmg && afterFightingDmg.type === 'DAMAGE' ? afterFightingDmg.effectiveness : 0).toBe(0.5);
  });
});

describe('Lock-On and Mind Reader', () => {
  it.each(['lockon', 'mindreader'] as const)(
    '%s guarantees next hit through low accuracy and Fly, then consumes the lock',
    (lockMove) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99); // would normally miss low-accuracy move

      const player = mon('poliwrath', 50, [lockMove, 'dynamicpunch'], 200);
      const ai = mon('pidgeot', 50, ['splash'], 10);
      const bsm = new BattleStateMachine(player, ai);

      const lockTurn = bsm.executeRound({ type: 'FIGHT', moveId: lockMove });
      expect(msgTexts(lockTurn.events)).toContain(`${player.nickname} took aim!`);
      expect(getVolatile(bsm.volatiles, ai.uid).lockedOn).toBe(true);

      // Put target in FLYING state too — Lock-On still lets Dynamic Punch connect
      getVolatile(bsm.volatiles, ai.uid).semiInvulnerable = 'FLYING';
      const hitTurn = bsm.executeRound({ type: 'FIGHT', moveId: 'dynamicpunch' });
      expect(hitTurn.events.some((e) => e.type === 'DAMAGE' && e.targetId === ai.uid)).toBe(true);
      expect(getVolatile(bsm.volatiles, ai.uid).lockedOn).toBe(false);

      // Without Lock-On, 0.99 roll misses Dynamic Punch (50% acc)
      getVolatile(bsm.volatiles, ai.uid).semiInvulnerable = null;
      const missTurn = bsm.executeRound({ type: 'FIGHT', moveId: 'dynamicpunch' });
      expect(missTurn.events.some((e) => e.type === 'MISS' && e.attackerId === player.uid)).toBe(true);
    }
  );
});

describe('doubles / Stadium behavior', () => {
  it('shares side screens across both allies and resets all 4 combatants on Haze', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const p1 = mon('alakazam', 50, ['reflect', 'haze'], 200);
    const p2 = mon('chikorita', 50, ['splash'], 190);
    const e1 = mon('snorlax', 50, ['tackle'], 10);
    const e2 = mon('pikachu', 50, ['splash'], 5);
    const bsm = new BattleStateMachine(p1, e1, false, {
      isDoubleBattle: true,
      playerPartner: p2,
      enemyPartner: e2,
    });

    const t1 = bsm.executeDoubleRound(
      { type: 'FIGHT', moveId: 'reflect' },
      { type: 'FIGHT', moveId: 'splash' }
    );
    expect(msgTexts(t1.events)).toContain(`${p1.nickname}'s Defense rose!`);
    expect(bsm.sides.player.reflectTurns).toBe(4);

    p1.statStages!.atk = 2;
    p2.statStages!.def = 2;
    e1.statStages!.spa = 2;
    e2.statStages!.spe = -2;
    bsm.executeDoubleRound(
      { type: 'FIGHT', moveId: 'haze' },
      { type: 'FIGHT', moveId: 'splash' }
    );
    expect(p1.statStages).toEqual(PokemonFactory.createDefaultStatStages());
    expect(p2.statStages).toEqual(PokemonFactory.createDefaultStatStages());
    expect(e1.statStages).toEqual(PokemonFactory.createDefaultStatStages());
    expect(e2.statStages).toEqual(PokemonFactory.createDefaultStatStages());
  });
});
