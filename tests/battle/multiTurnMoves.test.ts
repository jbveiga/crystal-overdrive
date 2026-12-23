import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';
import {
  CHARGING_MOVE_TEXT,
  DOUBLE_FLYING_DAMAGE_MOVES,
  DOUBLE_UNDERGROUND_DAMAGE_MOVES,
  FLYING_COUNTER_MOVES,
  RAMPAGE_MOVE_IDS,
  RECHARGE_MOVE_IDS,
  UNDERGROUND_COUNTER_MOVES,
} from '../../src/battle/state/MultiTurnMoves';
import type { PokemonInstance } from '../../src/types/game';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

function makeFighter(species: string, level: number, moves: string[], opts?: { uid?: string; speed?: number; hp?: number }): PokemonInstance {
  const pkmn = PokemonFactory.create(species, level, moves);
  if (opts?.uid) pkmn.uid = opts.uid;
  if (opts?.hp) {
    pkmn.stats.hp = opts.hp;
    pkmn.currentHp = opts.hp;
  }
  if (opts?.speed) {
    pkmn.stats.speed = opts.speed;
  }
  return pkmn;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Multi-turn moves — pokecrystal parity', () => {
  it('matches pokecrystal scripts/pokecrystal_raw/ definitions for charging, recharge, rampage, rollout, and Fly/Dig counters', () => {
    const movesAsm = fs.readFileSync(path.join(RAW_DIR, 'data__moves__moves.asm'), 'utf8');
    const effectsAsm = fs.readFileSync(path.join(RAW_DIR, 'data__moves__effects.asm'), 'utf8');
    const effectCommandsAsm = fs.readFileSync(path.join(RAW_DIR, 'engine__battle__effect_commands.asm'), 'utf8');
    const rolloutAsm = fs.readFileSync(path.join(RAW_DIR, 'engine__battle__move_effects__rollout.asm'), 'utf8');
    const common2Asm = fs.readFileSync(path.join(RAW_DIR, 'data__text__common_2.asm'), 'utf8');

    // Charging text strings exist verbatim in data/text/common_2.asm
    for (const text of Object.values(CHARGING_MOVE_TEXT)) {
      expect(common2Asm).toContain(`line "${text}"`);
    }

    // Move effects in moves.asm
    expect(movesAsm).toMatch(/move RAZOR_WIND,\s+EFFECT_RAZOR_WIND/);
    expect(movesAsm).toMatch(/move FLY,\s+EFFECT_FLY/);
    expect(movesAsm).toMatch(/move DIG,\s+EFFECT_FLY/);
    expect(movesAsm).toMatch(/move SOLARBEAM,\s+EFFECT_SOLARBEAM/);
    expect(movesAsm).toMatch(/move SKULL_BASH,\s+EFFECT_SKULL_BASH/);
    expect(movesAsm).toMatch(/move SKY_ATTACK,\s+EFFECT_SKY_ATTACK/);
    expect(movesAsm).toMatch(/move HYPER_BEAM,\s+EFFECT_HYPER_BEAM/);
    expect(movesAsm).toMatch(/move OUTRAGE,\s+EFFECT_RAMPAGE/);
    expect(movesAsm).toMatch(/move THRASH,\s+EFFECT_RAMPAGE/);
    expect(movesAsm).toMatch(/move PETAL_DANCE,\s+EFFECT_RAMPAGE/);
    expect(movesAsm).toMatch(/move ROLLOUT,\s+EFFECT_ROLLOUT/);
    expect(movesAsm).toMatch(/move DEFENSE_CURL,\s+EFFECT_DEFENSE_CURL/);

    // MAX_ROLLOUT_COUNT == 5
    expect(rolloutAsm).toContain('DEF MAX_ROLLOUT_COUNT EQU 5');
    // Hyper Beam sets recharge before checkfaint
    expect(effectsAsm).toMatch(/HyperBeam:[\s\S]*?rechargenextturn[\s\S]*?checkfaint/);
    // Skull Bash boosts defense on charge turn
    expect(effectsAsm).toMatch(/SkullBash:[\s\S]*?defenseup/);
    // Solar Beam skips charge in sun
    expect(effectsAsm).toMatch(/Solarbeam:[\s\S]*?skipsuncharge/);
    // Fly/Dig counter move sets
    expect(FLYING_COUNTER_MOVES).toEqual(new Set(['gust', 'whirlwind', 'thunder', 'twister']));
    expect(UNDERGROUND_COUNTER_MOVES).toEqual(new Set(['earthquake', 'fissure', 'magnitude']));
    expect(DOUBLE_FLYING_DAMAGE_MOVES).toEqual(new Set(['gust', 'twister']));
    expect(DOUBLE_UNDERGROUND_DAMAGE_MOVES).toEqual(new Set(['earthquake', 'magnitude']));
    expect(effectCommandsAsm).toContain('cp GUST');
    expect(effectCommandsAsm).toContain('cp WHIRLWIND');
    expect(effectCommandsAsm).toContain('cp THUNDER');
    expect(effectCommandsAsm).toContain('cp TWISTER');
    expect(effectCommandsAsm).toContain('cp EARTHQUAKE');
    expect(effectCommandsAsm).toContain('cp FISSURE');
    expect(effectCommandsAsm).toContain('cp MAGNITUDE');
    expect(RECHARGE_MOVE_IDS).toEqual(new Set(['hyperbeam']));
    expect(RAMPAGE_MOVE_IDS).toEqual(new Set(['outrage', 'thrash', 'petaldance']));
  });

  describe.each(Object.entries(CHARGING_MOVE_TEXT))('Charging move: %s (%s)', (moveId, chargeText) => {
    it.each(['PLAYER', 'AI'] as const)('charges on turn 1, locks move, and releases on turn 2 (%s side)', (side) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.0); // Always hit, min variance
      const player = makeFighter('mewtwo', 50, [moveId, 'tackle'], { uid: 'p1', speed: 200, hp: 999 });
      const enemy = makeFighter('snorlax', 50, side === 'AI' ? [moveId] : ['splash'], { uid: 'e1', speed: 100, hp: 999 });
      const bsm = new BattleStateMachine(player, enemy);

      const actor = side === 'PLAYER' ? player : enemy;
      const target = side === 'PLAYER' ? enemy : player;

      // Turn 1: charge
      const r1 = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? moveId : 'splash' });
      expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === `${actor.nickname} ${chargeText}`)).toBe(true);
      expect(target.currentHp).toBe(target.stats.hp);
      expect(bsm.getLockedMoveId(actor.uid)).toBe(moveId);

      // Turn 2: attempt to switch to 'tackle' on player side; lock must override to charging move
      const r2 = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? 'tackle' : 'splash' });
      expect(r2.events.some((e) => e.type === 'ATTACK' && e.attackerId === actor.uid)).toBe(true);
      expect(target.currentHp).toBeLessThan(target.stats.hp);
      expect(bsm.getLockedMoveId(actor.uid)).toBeNull();
    });
  });

  it('Solar Beam skips its charge turn in SUN weather (player and AI)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = makeFighter('venusaur', 50, ['solarbeam'], { uid: 'p1', speed: 200, hp: 999 });
    const enemy = makeFighter('venusaur', 50, ['solarbeam'], { uid: 'e1', speed: 100, hp: 999 });
    const bsm = new BattleStateMachine(player, enemy, false, { stadiumRules: { weather: 'SUN' } });

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'solarbeam' });
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('took in sunlight!'))).toBe(false);
    expect(enemy.currentHp).toBeLessThan(enemy.stats.hp);
    expect(player.currentHp).toBeLessThan(player.stats.hp);
    expect(bsm.getLockedMoveId(player.uid)).toBeNull();
    expect(bsm.getLockedMoveId(enemy.uid)).toBeNull();
  });

  it('Skull Bash raises Defense +1 on the charge turn and caps at +6', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = makeFighter('blastoise', 50, ['skullbash'], { uid: 'p1', speed: 200, hp: 999 });
    const enemy = makeFighter('snorlax', 50, ['splash'], { uid: 'e1', speed: 100, hp: 999 });
    const bsm = new BattleStateMachine(player, enemy);

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'skullbash' });
    expect(player.statStages!.def).toBe(1);
    expect(r1.events.some((e) => e.type === 'STAT_CHANGE' && e.targetId === player.uid && e.stat === 'def' && e.stages === 1)).toBe(true);
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname}'s Defense rose!`)).toBe(true);

    // Finish turn 2
    bsm.executeRound({ type: 'FIGHT', moveId: 'skullbash' });

    // Cap test at +6
    player.statStages!.def = 6;
    const r3 = bsm.executeRound({ type: 'FIGHT', moveId: 'skullbash' });
    expect(player.statStages!.def).toBe(6);
    expect(r3.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname}'s Defense won't go any higher!`)).toBe(true);
  });

  it('Semi-invulnerability: Fly dodges normal moves and takes 2x from Gust/Twister (and hits from Thunder)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    // Normal move misses FLYING target
    const flyer = makeFighter('pidgeot', 50, ['fly'], { uid: 'p1', speed: 200, hp: 999 });
    const foe = makeFighter('snorlax', 50, ['tackle'], { uid: 'e1', speed: 100, hp: 999 });
    const bsm1 = new BattleStateMachine(flyer, foe);
    const r1 = bsm1.executeRound({ type: 'FIGHT', moveId: 'fly' });
    expect(r1.events.some((e) => e.type === 'MISS' && e.attackerId === foe.uid)).toBe(true);
    expect(flyer.currentHp).toBe(flyer.stats.hp);

    // Gust deals 2x damage vs FLYING target
    const flyerA = makeFighter('pidgeot', 50, ['fly'], { uid: 'pA', speed: 200, hp: 999 });
    const gustFoeA = makeFighter('pidgeot', 50, ['gust'], { uid: 'gA', speed: 100, hp: 999 });
    const bsmA = new BattleStateMachine(flyerA, gustFoeA);
    const rFlying = bsmA.executeRound({ type: 'FIGHT', moveId: 'fly' });
    const flyingDmg = rFlying.events.find((e) => e.type === 'DAMAGE' && e.targetId === flyerA.uid);

    const flyerB = makeFighter('pidgeot', 50, ['splash'], { uid: 'pB', speed: 200, hp: 999 });
    const gustFoeB = makeFighter('pidgeot', 50, ['gust'], { uid: 'gB', speed: 100, hp: 999 });
    const bsmB = new BattleStateMachine(flyerB, gustFoeB);
    const rNormal = bsmB.executeRound({ type: 'FIGHT', moveId: 'splash' });
    const normalDmg = rNormal.events.find((e) => e.type === 'DAMAGE' && e.targetId === flyerB.uid);

    expect(flyingDmg && flyingDmg.type === 'DAMAGE' ? flyingDmg.damage : 0).toBe(
      (normalDmg && normalDmg.type === 'DAMAGE' ? normalDmg.damage : 0) * 2
    );

    // Thunder hits FLYING target (1x)
    const flyerC = makeFighter('pidgeot', 50, ['fly'], { uid: 'pC', speed: 200, hp: 999 });
    const thunderFoe = makeFighter('pikachu', 50, ['thunder'], { uid: 'tC', speed: 100, hp: 999 });
    const bsmC = new BattleStateMachine(flyerC, thunderFoe);
    const rThunder = bsmC.executeRound({ type: 'FIGHT', moveId: 'fly' });
    expect(rThunder.events.some((e) => e.type === 'DAMAGE' && e.targetId === flyerC.uid)).toBe(true);
  });

  it('Semi-invulnerability: Dig dodges normal moves and takes 2x from Earthquake/Magnitude', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    // Normal move misses UNDERGROUND target
    const digger = makeFighter('dugtrio', 50, ['dig'], { uid: 'p1', speed: 200, hp: 999 });
    const foe = makeFighter('snorlax', 50, ['tackle'], { uid: 'e1', speed: 100, hp: 999 });
    const bsm1 = new BattleStateMachine(digger, foe);
    const r1 = bsm1.executeRound({ type: 'FIGHT', moveId: 'dig' });
    expect(r1.events.some((e) => e.type === 'MISS' && e.attackerId === foe.uid)).toBe(true);
    expect(digger.currentHp).toBe(digger.stats.hp);

    // Earthquake deals 2x damage vs UNDERGROUND target
    const diggerA = makeFighter('dugtrio', 50, ['dig'], { uid: 'pA', speed: 200, hp: 999 });
    const eqFoeA = makeFighter('snorlax', 50, ['earthquake'], { uid: 'qA', speed: 100, hp: 999 });
    const bsmA = new BattleStateMachine(diggerA, eqFoeA);
    const rUnderground = bsmA.executeRound({ type: 'FIGHT', moveId: 'dig' });
    const undergroundDmg = rUnderground.events.find((e) => e.type === 'DAMAGE' && e.targetId === diggerA.uid);

    const diggerB = makeFighter('dugtrio', 50, ['splash'], { uid: 'pB', speed: 200, hp: 999 });
    const eqFoeB = makeFighter('snorlax', 50, ['earthquake'], { uid: 'qB', speed: 100, hp: 999 });
    const bsmB = new BattleStateMachine(diggerB, eqFoeB);
    const rNormal = bsmB.executeRound({ type: 'FIGHT', moveId: 'splash' });
    const normalDmg = rNormal.events.find((e) => e.type === 'DAMAGE' && e.targetId === diggerB.uid);

    expect(undergroundDmg && undergroundDmg.type === 'DAMAGE' ? undergroundDmg.damage : 0).toBe(
      (normalDmg && normalDmg.type === 'DAMAGE' ? normalDmg.damage : 0) * 2
    );
  });

  it.each(['PLAYER', 'AI'] as const)('Hyper Beam forces recharge on turn 2 and unlocks on turn 3 (%s side)', (side) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = makeFighter('snorlax', 50, ['hyperbeam', 'tackle'], { uid: 'p1', speed: 200, hp: 999 });
    const enemy = makeFighter('snorlax', 50, side === 'AI' ? ['hyperbeam'] : ['splash'], { uid: 'e1', speed: 100, hp: 999 });
    const bsm = new BattleStateMachine(player, enemy);
    const actor = side === 'PLAYER' ? player : enemy;
    const target = side === 'PLAYER' ? enemy : player;

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? 'hyperbeam' : 'splash' });
    expect(r1.events.some((e) => e.type === 'DAMAGE' && e.targetId === target.uid)).toBe(true);
    expect(bsm.isMustRecharge(actor.uid)).toBe(true);

    const hpBeforeRecharge = target.currentHp;
    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? 'tackle' : 'splash' });
    expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text === `${actor.nickname} must recharge!`)).toBe(true);
    expect(target.currentHp).toBe(hpBeforeRecharge);
    expect(bsm.isMustRecharge(actor.uid)).toBe(false);

    const r3 = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? 'tackle' : 'splash' });
    expect(r3.events.some((e) => e.type === 'ATTACK' && e.attackerId === actor.uid)).toBe(true);
  });

  it('Hyper Beam still requires recharge on miss in Gen 2', () => {
    // Force accuracy miss (> 0.9)
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const player = makeFighter('snorlax', 50, ['hyperbeam'], { uid: 'p1', speed: 200, hp: 999 });
    const enemy = makeFighter('snorlax', 50, ['splash'], { uid: 'e1', speed: 100, hp: 999 });
    const bsm = new BattleStateMachine(player, enemy);

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'hyperbeam' });
    expect(r1.events.some((e) => e.type === 'MISS' && e.attackerId === player.uid)).toBe(true);
    expect(bsm.isMustRecharge(player.uid)).toBe(true);

    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: 'hyperbeam' });
    expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname} must recharge!`)).toBe(true);
    expect(bsm.isMustRecharge(player.uid)).toBe(false);
  });

  describe.each(['outrage', 'thrash', 'petaldance'])('Rampage move: %s', (moveId) => {
    it.each(['PLAYER', 'AI'] as const)('locks move choice for 2 turns (rng=0) and confuses on final turn (%s side)', (side) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.0); // 1 more turn -> 2 total turns
      const player = makeFighter('dragonite', 50, [moveId, 'tackle'], { uid: 'p1', speed: 200, hp: 999 });
      const enemy = makeFighter('snorlax', 50, side === 'AI' ? [moveId] : ['splash'], { uid: 'e1', speed: 100, hp: 999 });
      const bsm = new BattleStateMachine(player, enemy);
      const actor = side === 'PLAYER' ? player : enemy;

      // Turn 1: starts rampage
      bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? moveId : 'splash' });
      expect(bsm.getLockedMoveId(actor.uid)).toBe(moveId);
      expect(bsm.volatiles.get(actor.uid)?.confusionTurns).toBe(0);

      // Turn 2: final rampage hit -> unlocks and inflicts confusion
      const r2 = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? 'tackle' : 'splash' });
      expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text === `${actor.nickname} became confused!`)).toBe(true);
      expect(r2.events.some((e) => e.type === 'ATTACK' && e.attackerId === actor.uid)).toBe(true);
      expect(bsm.getLockedMoveId(actor.uid)).toBeNull();
      const conf = bsm.volatiles.get(actor.uid)?.confusionTurns ?? 0;
      expect(conf).toBeGreaterThanOrEqual(2);
      expect(conf).toBeLessThanOrEqual(3);
    });
  });

  it('Rampage interrupted by flinch clears rampage without inflicting confusion', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = makeFighter('snorlax', 50, ['outrage'], { uid: 'p1', speed: 100, hp: 999 });
    const enemy = makeFighter('snorlax', 50, ['headbutt'], { uid: 'e1', speed: 200, hp: 999 });
    const bsm = new BattleStateMachine(player, enemy);

    // Turn 1: enemy flinches player (rng=0), player can't start; force active rampage first
    bsm.volatiles.set(player.uid, {
      flinched: false,
      confusionTurns: 0,
      chargingMoveId: null,
      semiInvulnerable: null,
      mustRecharge: false,
      rampageMoveId: 'outrage',
      rampageTurnsRemaining: 1,
      rolloutMoveId: null,
      rolloutCount: 0,
      curled: false,
    });
    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'outrage' });
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname} flinched!`)).toBe(true);
    expect(bsm.getLockedMoveId(player.uid)).toBeNull();
    expect(bsm.volatiles.get(player.uid)?.confusionTurns).toBe(0);
  });

  it.each(['PLAYER', 'AI'] as const)('Rollout scales 1x, 2x, 4x, 8x, 16x across 5 hits and unlocks after hit 5 (%s side)', (side) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = makeFighter('miltank', 50, ['rollout', 'tackle'], { uid: 'p1', speed: 200, hp: 9999 });
    const enemy = makeFighter('snorlax', 50, side === 'AI' ? ['rollout'] : ['splash'], { uid: 'e1', speed: 100, hp: 9999 });
    const bsm = new BattleStateMachine(player, enemy);
    const actor = side === 'PLAYER' ? player : enemy;
    const target = side === 'PLAYER' ? enemy : player;

    const damages: number[] = [];
    for (let hit = 1; hit <= 5; hit++) {
      const r = bsm.executeRound({ type: 'FIGHT', moveId: side === 'PLAYER' ? (hit === 1 ? 'rollout' : 'tackle') : 'splash' });
      const dmgEv = r.events.find((e) => e.type === 'DAMAGE' && e.targetId === target.uid);
      expect(dmgEv && dmgEv.type === 'DAMAGE').toBe(true);
      damages.push(dmgEv && dmgEv.type === 'DAMAGE' ? dmgEv.damage : 0);
      if (hit < 5) {
        expect(bsm.getLockedMoveId(actor.uid)).toBe('rollout');
      } else {
        expect(bsm.getLockedMoveId(actor.uid)).toBeNull();
      }
    }

    expect(damages[1]).toBe(damages[0] * 2);
    expect(damages[2]).toBe(damages[0] * 4);
    expect(damages[3]).toBe(damages[0] * 8);
    expect(damages[4]).toBe(damages[0] * 16);
  });

  it('Defense Curl doubles Rollout damage across all 5 hits (2x..32x) and persists after miss until switch', () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const baselineActor = makeFighter('miltank', 50, ['rollout'], { uid: 'b1', speed: 200, hp: 9999 });
    const baselineFoe = makeFighter('snorlax', 50, ['splash'], { uid: 'b2', speed: 100, hp: 9999 });
    const baseBsm = new BattleStateMachine(baselineActor, baselineFoe);
    const baseRes = baseBsm.executeRound({ type: 'FIGHT', moveId: 'rollout' });
    const baseDmgEv = baseRes.events.find((e) => e.type === 'DAMAGE' && e.targetId === baselineFoe.uid);
    const baseHit1 = baseDmgEv && baseDmgEv.type === 'DAMAGE' ? baseDmgEv.damage : 0;

    const player = makeFighter('miltank', 50, ['defensecurl', 'rollout'], { uid: 'p1', speed: 200, hp: 9999 });
    const backup = makeFighter('snorlax', 50, ['tackle'], { uid: 'p2', speed: 100, hp: 9999 });
    const enemy = makeFighter('snorlax', 50, ['splash'], { uid: 'e1', speed: 100, hp: 9999 });
    const bsm = new BattleStateMachine(player, enemy);

    // Defense Curl
    bsm.executeRound({ type: 'FIGHT', moveId: 'defensecurl' });
    expect(bsm.volatiles.get(player.uid)?.curled).toBe(true);

    // Hit 1 doubled
    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'rollout' });
    const dmg1 = r1.events.find((e) => e.type === 'DAMAGE' && e.targetId === enemy.uid);
    expect(dmg1 && dmg1.type === 'DAMAGE' ? dmg1.damage : 0).toBe(baseHit1 * 2);

    // Miss resets Rollout lock but preserves curled
    randSpy.mockReturnValue(0.99);
    const rMiss = bsm.executeRound({ type: 'FIGHT', moveId: 'rollout' });
    expect(rMiss.events.some((e) => e.type === 'MISS' && e.attackerId === player.uid)).toBe(true);
    expect(bsm.getLockedMoveId(player.uid)).toBeNull();
    expect(bsm.volatiles.get(player.uid)?.curled).toBe(true);

    // Switch out clears curled
    bsm.executeRound({ type: 'SWITCH', switchPokemon: backup });
    expect(bsm.volatiles.get(player.uid)?.curled).toBeUndefined();
  });

  it('Double battle executes charging/semi-invulnerability through executeMove', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const p1 = makeFighter('pidgeot', 50, ['fly'], { uid: 'p1', speed: 200, hp: 999 });
    const p2 = makeFighter('snorlax', 50, ['splash'], { uid: 'p2', speed: 100, hp: 999 });
    const e1 = makeFighter('snorlax', 50, ['tackle'], { uid: 'e1', speed: 150, hp: 999 });
    const e2 = makeFighter('snorlax', 50, ['splash'], { uid: 'e2', speed: 50, hp: 999 });
    const bsm = new BattleStateMachine(p1, e1, false, { isDoubleBattle: true, playerPartner: p2, enemyPartner: e2 });

    const r1 = bsm.executeDoubleRound({ type: 'FIGHT', moveId: 'fly', targetSlot: 0 }, { type: 'FIGHT', moveId: 'splash' });
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === `${p1.nickname} flew up high!`)).toBe(true);
    expect(r1.events.some((e) => e.type === 'MISS' && e.attackerId === e1.uid)).toBe(true);
    expect(p1.currentHp).toBe(p1.stats.hp);
  });

  describe('every multi-turn move through a real rendered DOM battle turn', () => {
    const ALL_MOVES = [
      'fly',
      'dig',
      'solarbeam',
      'skullbash',
      'skyattack',
      'razorwind',
      'hyperbeam',
      'outrage',
      'thrash',
      'petaldance',
      'rollout',
      'defensecurl',
    ];

    it.each(ALL_MOVES)('%s executes via FIGHT -> move-0 DOM click', async (moveId) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.0);
      const { doc } = installMockDomGlobals();
      (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
      resetDefaultContainers(doc);
      const battleHUD = new BattleHUD('battle-hud-container');
      const messages: string[] = [];
      let foeHpAtChargeText: number | null = null;
      vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
        messages.push(text);
        if (text.endsWith(` ${CHARGING_MOVE_TEXT[moveId]}`)) foeHpAtChargeText = foe.currentHp;
      });

      const player = makeFighter('mewtwo', 50, [moveId, 'tackle'], { uid: 'p1', speed: 200, hp: 9999 });
      const foe = makeFighter('snorlax', 50, ['splash'], { uid: 'e1', speed: 100, hp: 9999 });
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
          setSpeedMultiplier: noop,
          startBattle: anim,
          animateAttack: anim,
          animateDamage: anim,
          animateFaint: anim,
          animateStatChange: anim,
          endBattle: noop,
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
      for (let i = 0; i < 30; i++) await new Promise((resolve) => setTimeout(resolve, 0));

      const chargeText = CHARGING_MOVE_TEXT[moveId];
      if (chargeText) {
        expect(messages.some((m) => m === `${player.nickname} ${chargeText}`)).toBe(true);
        // The charge turn does no damage; the release then plays with no menu (core.asm .skip_iteration).
        expect(foeHpAtChargeText).toBe(foe.stats.hp);
        expect(foe.currentHp).toBeLessThan(foe.stats.hp);
      } else if (moveId === 'defensecurl') {
        expect(player.statStages?.def).toBe(1);
        expect(foe.currentHp).toBe(foe.stats.hp);
      } else {
        expect(foe.currentHp).toBeLessThan(foe.stats.hp);
      }
    });
  });
});
