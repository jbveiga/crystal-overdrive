import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  calculateConfusionSelfHitDamage,
  getVolatile,
  rollConfusionTurns,
} from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const FLINCH_MOVES = [
  ['stomp', 0.3],
  ['rollingkick', 0.3],
  ['headbutt', 0.3],
  ['bite', 0.3],
  ['lowkick', 0.3],
  ['boneclub', 0.1],
  ['rockslide', 0.3],
  ['hyperfang', 0.1],
  ['twister', 0.2],
] as const;

const PURE_CONFUSE_MOVES = ['supersonic', 'confuseray', 'sweetkiss'] as const;

const CONFUSE_HIT_MOVES = [
  ['psybeam', 0.1],
  ['confusion', 0.1],
  ['dizzypunch', 0.2],
  ['dynamicpunch', 1.0],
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
  vi.spyOn(Math, 'random').mockReturnValue(0.05);
});
afterEach(() => vi.restoreAllMocks());

function mon(id: string, level: number, moves: string[], speed?: number): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  if (speed !== undefined) p.stats.speed = speed;
  return p;
}

/** Starts a real battle, clicks FIGHT and move index 0, and lets the turn play out. */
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

describe('pokecrystal parity table for flinch, confusion, and Swagger', () => {
  it('matches every EFFECT_FLINCH_HIT, EFFECT_STOMP, EFFECT_TWISTER, EFFECT_CONFUSE, EFFECT_CONFUSE_HIT, and EFFECT_SWAGGER in moves.asm', () => {
    const raw = fs.readFileSync('scripts/pokecrystal_raw/data__moves__moves.asm', 'utf8');
    const seen = new Set<string>();
    const moveRe = /move\s+(\w+),\s+(EFFECT_FLINCH_HIT|EFFECT_STOMP|EFFECT_TWISTER|EFFECT_CONFUSE|EFFECT_CONFUSE_HIT|EFFECT_SWAGGER),\s+\d+,\s+\w+,\s+\d+,\s+\d+,\s+(\d+)/g;

    for (const m of raw.matchAll(moveRe)) {
      const id = m[1].toLowerCase().replace(/_/g, '');
      const effect = m[2];
      const chance = Number(m[3]) / 100;
      seen.add(id);

      const moveData = PokemonFactory.getMoveData(id);
      if (effect === 'EFFECT_FLINCH_HIT' || effect === 'EFFECT_STOMP' || effect === 'EFFECT_TWISTER') {
        expect(moveData.flinchChance, `${id} flinchChance`).toBe(chance);
      } else if (effect === 'EFFECT_CONFUSE') {
        expect(moveData.inflictsConfusion, `${id} inflictsConfusion`).toBe(true);
      } else if (effect === 'EFFECT_CONFUSE_HIT') {
        expect(moveData.confusionChance, `${id} confusionChance`).toBe(chance);
      } else if (effect === 'EFFECT_SWAGGER') {
        expect(moveData.statChanges, `${id} statChanges`).toEqual({ target: 'foe', stat: 'atk', stages: 2 });
        expect(moveData.inflictsConfusion, `${id} inflictsConfusion`).toBe(true);
      }
    }

    expect(seen.size).toBe(17);
  });

  it('matches canonical battle messages from data/text/battle.asm', () => {
    const text = fs.readFileSync('scripts/pokecrystal_raw/data__text__battle.asm', 'utf8');
    expect(text).toContain('FlinchedText:');
    expect(text).toContain('IsConfusedText:');
    expect(text).toContain('HurtItselfText:');
    expect(text).toContain('ConfusedNoMoreText:');
    expect(text).toContain('BecameConfusedText:');
    expect(text).toContain('AlreadyConfusedText:');
  });
});

describe('flinch moves through the FIGHT menu', () => {
  it.each(FLINCH_MOVES)('%s (%p) flinches the AI when player moves first', async (moveId) => {
    const player = mon('snorlax', 50, [moveId], 999);
    const foe = mon('snorlax', 50, ['tackle'], 10);
    await playTurn(player, foe);
    expect(messages).toContain(`${foe.nickname} flinched!`);
    expect(player.currentHp).toBe(player.stats.hp);
  });

  it.each(FLINCH_MOVES)('%s (%p) flinches the player when AI moves first', async (moveId) => {
    const player = mon('snorlax', 50, ['tackle'], 10);
    const foe = mon('snorlax', 50, [moveId], 999);
    await playTurn(player, foe);
    expect(messages).toContain(`${player.nickname} flinched!`);
    expect(foe.currentHp).toBe(foe.stats.hp);
  });

  it('does not flinch a target that already acted, and clears flinch between rounds', () => {
    const player = mon('machamp', 50, ['headbutt'], 10);
    const foe = mon('snorlax', 50, ['tackle'], 999);
    const bsm = new BattleStateMachine(player, foe);

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'headbutt' });
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('flinched!'))).toBe(false);
    expect(getVolatile(bsm.volatiles, foe.uid).flinched).toBe(false);

    // Next round clears any lingering flinch flag before acting
    getVolatile(bsm.volatiles, player.uid).flinched = true;
    player.stats.speed = 999;
    foe.stats.speed = 10;
    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: 'headbutt' });
    expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname} flinched!`)).toBe(false);
  });

  it('does not apply flinch to an asleep or frozen target', () => {
    for (const status of ['SLP', 'FRZ'] as const) {
      const player = mon('snorlax', 50, ['headbutt'], 999);
      const foe = mon('snorlax', 50, ['tackle'], 10);
      foe.status = status;
      const bsm = new BattleStateMachine(player, foe);
      bsm.executeRound({ type: 'FIGHT', moveId: 'headbutt' });
      expect(getVolatile(bsm.volatiles, foe.uid).flinched).toBe(false);
    }
  });
});

describe('confusion moves through the FIGHT menu', () => {
  it.each(PURE_CONFUSE_MOVES)('%s confuses the AI from the player side', async (moveId) => {
    const player = mon('snorlax', 50, [moveId], 999);
    const foe = mon('snorlax', 50, ['tackle'], 10);
    await playTurn(player, foe);
    expect(messages).toContain(`${foe.nickname} became confused!`);
  });

  it.each(PURE_CONFUSE_MOVES)('%s confuses the player from the AI side', async (moveId) => {
    const player = mon('snorlax', 50, ['tackle'], 10);
    const foe = mon('snorlax', 50, [moveId], 999);
    await playTurn(player, foe);
    expect(messages).toContain(`${player.nickname} became confused!`);
  });

  it.each(CONFUSE_HIT_MOVES)('%s (%p) damages and confuses the AI', async (moveId) => {
    const player = mon('snorlax', 50, [moveId], 999);
    const foe = mon('snorlax', 50, ['tackle'], 10);
    await playTurn(player, foe);
    expect(foe.currentHp).toBeLessThan(foe.stats.hp);
    expect(messages).toContain(`${foe.nickname} became confused!`);
  });

  it.each(CONFUSE_HIT_MOVES)('%s (%p) damages and confuses the player from AI side', async (moveId) => {
    const player = mon('snorlax', 50, ['tackle'], 10);
    const foe = mon('snorlax', 50, [moveId], 999);
    await playTurn(player, foe);
    expect(player.currentHp).toBeLessThan(player.stats.hp);
    expect(messages).toContain(`${player.nickname} became confused!`);
  });

  it('prints "already confused!" only for pure confusion moves', () => {
    const player = mon('snorlax', 50, ['confuseray', 'psybeam'], 999);
    const foe = mon('snorlax', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(player, foe);
    getVolatile(bsm.volatiles, foe.uid).confusionTurns = 3;

    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'confuseray' });
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === `${foe.nickname}'s already confused!`)).toBe(true);

    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: 'psybeam' });
    expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text.includes('already confused'))).toBe(false);
  });
});

describe('Swagger', () => {
  it('raises the target Attack +2 (not user) and confuses the target (player side)', async () => {
    const player = mon('snorlax', 50, ['swagger'], 999);
    const foe = mon('snorlax', 50, ['splash'], 10);
    await playTurn(player, foe);
    expect(player.statStages?.atk).toBe(0);
    expect(foe.statStages?.atk).toBe(2);
    expect(messages).toContain(`${foe.nickname}'s Attack sharply rose!`);
    expect(messages).toContain(`${foe.nickname} became confused!`);
  });

  it('raises the player Attack +2 and confuses the player (AI side)', async () => {
    const player = mon('snorlax', 50, ['splash'], 10);
    const foe = mon('snorlax', 50, ['swagger'], 999);
    await playTurn(player, foe);
    expect(foe.statStages?.atk).toBe(0);
    expect(player.statStages?.atk).toBe(2);
    expect(messages).toContain(`${player.nickname} became confused!`);
  });

  it('still confuses the target even when target Attack is already +6 (matches pokecrystal)', () => {
    const player = mon('snorlax', 50, ['swagger'], 999);
    const foe = mon('snorlax', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(player, foe);
    foe.statStages!.atk = 6;

    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'swagger' });
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === `${foe.nickname}'s Attack won't go any higher!`)).toBe(true);
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === `${foe.nickname} became confused!`)).toBe(true);
    // Foe moved second this same turn, so confusion counter (rolled 2) decremented to 1.
    expect(getVolatile(bsm.volatiles, foe.uid).confusionTurns).toBe(1);
  });
});

describe('confusion self-hit, KO, recovery, switch reset, and isolation', () => {
  it('rolls confusion duration in 2..5 (matching and %11; inc a; inc a)', () => {
    expect(rollConfusionTurns(() => 0)).toBe(2);
    expect(rollConfusionTurns(() => 0.25)).toBe(3);
    expect(rollConfusionTurns(() => 0.5)).toBe(4);
    expect(rollConfusionTurns(() => 0.99)).toBe(5);
  });

  it('deals typeless 40-BP self-hit damage (even to Ghost types) and respects Attack stages and Burn', () => {
    const gengar = mon('gengar', 50, ['tackle'], 100);
    const base = calculateConfusionSelfHitDamage(gengar, () => 0.5);
    expect(base).toBeGreaterThan(0);

    gengar.statStages = { ...PokemonFactory.createDefaultStatStages(), atk: 2 };
    const boosted = calculateConfusionSelfHitDamage(gengar, () => 0.5);
    expect(boosted).toBeGreaterThan(base);

    gengar.statStages = PokemonFactory.createDefaultStatStages();
    gengar.status = 'BRN';
    const burned = calculateConfusionSelfHitDamage(gengar, () => 0.5);
    expect(burned).toBeLessThan(base);
  });

  it('hits itself on confusion, snaps out when counter hits 0, and clears on switch', () => {
    const player = mon('snorlax', 50, ['tackle'], 999);
    const bench = mon('pikachu', 50, ['tackle'], 999);
    const foe = mon('snorlax', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(player, foe);
    getVolatile(bsm.volatiles, player.uid).confusionTurns = 2;

    // Turn 1: dec 2->1 -> confused -> self-hit (random=0.05 < 0.5)
    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname} is confused!`)).toBe(true);
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === 'It hurt itself in its confusion!')).toBe(true);
    expect(player.currentHp).toBeLessThan(player.stats.hp);
    expect(foe.currentHp).toBe(foe.stats.hp);

    // Turn 2: dec 1->0 -> snaps out and attacks!
    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text === `${player.nickname}'s confused no more!`)).toBe(true);
    expect(foe.currentHp).toBeLessThan(foe.stats.hp);

    // Switch clears confusion
    getVolatile(bsm.volatiles, player.uid).confusionTurns = 4;
    bsm.executeRound({ type: 'SWITCH', switchPokemon: bench });
    expect(getVolatile(bsm.volatiles, player.uid).confusionTurns).toBe(0);
    expect('confusionTurns' in player).toBe(false);
    expect('flinched' in player).toBe(false);
  });

  it('ends the battle cleanly with a single FAINT event when confusion self-hit KOs the attacker', () => {
    const player = mon('snorlax', 50, ['tackle'], 999);
    const foe = mon('snorlax', 50, ['splash'], 10);
    player.currentHp = 1;
    const bsm = new BattleStateMachine(player, foe);
    getVolatile(bsm.volatiles, player.uid).confusionTurns = 3;

    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(r.isBattleOver).toBe(true);
    expect(r.winner).toBe('ENEMY');
    expect(player.currentHp).toBe(0);
    expect(r.events.filter((e) => e.type === 'FAINT' && e.targetId === player.uid)).toHaveLength(1);
  });
});

describe('doubles flinch ordering', () => {
  it('only flinches targets that have not yet acted in the double round', () => {
    const p1 = mon('snorlax', 50, ['rockslide'], 999);
    const p2 = mon('snorlax', 50, ['splash'], 10);
    const e1 = mon('snorlax', 50, ['tackle'], 500);
    const e2 = mon('snorlax', 50, ['tackle'], 200);
    const bsm = new BattleStateMachine(p1, e1, false, {
      isDoubleBattle: true,
      playerPartner: p2,
      enemyPartner: e2,
    });

    const r = bsm.executeDoubleRound(
      { type: 'FIGHT', moveId: 'rockslide' },
      { type: 'FIGHT', moveId: 'splash' }
    );
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === `${e1.nickname} flinched!`)).toBe(true);
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === `${e2.nickname} flinched!`)).toBe(true);
  });
});
