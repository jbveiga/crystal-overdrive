import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const MOVE_PARITY_TABLE = [
  ['LEECH_SEED', 'EFFECT_LEECH_SEED', 'leechseed'],
  ['TOXIC', 'EFFECT_TOXIC', 'toxic'],
  ['NIGHTMARE', 'EFFECT_NIGHTMARE', 'nightmare'],
  ['CURSE', 'EFFECT_CURSE', 'curse'],
  ['BIND', 'EFFECT_TRAP_TARGET', 'bind'],
  ['WRAP', 'EFFECT_TRAP_TARGET', 'wrap'],
  ['FIRE_SPIN', 'EFFECT_TRAP_TARGET', 'firespin'],
  ['CLAMP', 'EFFECT_TRAP_TARGET', 'clamp'],
  ['WHIRLPOOL', 'EFFECT_TRAP_TARGET', 'whirlpool'],
  ['SPIKES', 'EFFECT_SPIKES', 'spikes'],
  ['RAPID_SPIN', 'EFFECT_RAPID_SPIN', 'rapidspin'],
  ['PERISH_SONG', 'EFFECT_PERISH_SONG', 'perishsong'],
] as const;

const WRAP_FAMILY = [
  { id: 'bind', expectedText: (a: string, d: string) => `${a} used BIND on ${d}!`, name: 'BIND' },
  { id: 'wrap', expectedText: (a: string, d: string) => `${d} was WRAPPED by ${a}!`, name: 'WRAP' },
  { id: 'firespin', expectedText: (_a: string, d: string) => `${d} was trapped!`, name: 'FIRE SPIN' },
  { id: 'clamp', expectedText: (a: string, d: string) => `${a} CLAMPED ${d}!`, name: 'CLAMP' },
  { id: 'whirlpool', expectedText: (_a: string, d: string) => `${d} was trapped!`, name: 'WHIRLPOOL' },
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

function mon(id: string, level: number, moves: string[], speed = 50, maxHp = 320): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  p.stats.speed = speed;
  p.stats.hp = maxHp;
  p.currentHp = maxHp;
  return p;
}

function msgTexts(events: Array<{ type: string; text?: string }>): string[] {
  return events.filter((e) => e.type === 'MESSAGE').map((e) => e.text ?? '');
}

async function clickFirstMoveThroughHud(player: PokemonInstance, foe: PokemonInstance) {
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

describe('pokecrystal parity table for residual, hazard, and trapping moves', () => {
  it('matches data__moves__moves.asm and vendored move_effects asm files', () => {
    const movesAsm = fs.readFileSync('scripts/pokecrystal_raw/data__moves__moves.asm', 'utf8');
    for (const [moveConst, effectConst, moveId] of MOVE_PARITY_TABLE) {
      expect(movesAsm).toMatch(new RegExp(`move\\s+${moveConst},\\s+${effectConst}\\b`));
      const data = PokemonFactory.getMoveData(moveId);
      expect(data.id).toBe(moveId);
    }

    const leechAsm = fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__leech_seed.asm', 'utf8');
    const nmAsm = fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__nightmare.asm', 'utf8');
    const curseAsm = fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__curse.asm', 'utf8');
    const spikesAsm = fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__spikes.asm', 'utf8');
    const spinAsm = fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__rapid_spin.asm', 'utf8');
    const perishAsm = fs.readFileSync('scripts/pokecrystal_raw/engine__battle__move_effects__perish_song.asm', 'utf8');
    expect(leechAsm).toContain('SUBSTATUS_LEECH_SEED');
    expect(nmAsm).toContain('SUBSTATUS_NIGHTMARE');
    expect(curseAsm).toContain('SUBSTATUS_CURSE');
    expect(spikesAsm).toContain('SCREENS_SPIKES');
    expect(spinAsm).toContain('BattleCommand_ClearHazards');
    expect(perishAsm).toContain('wPlayerPerishCount');
  });
});

describe('Leech Seed', () => {
  it('seeds target, drains 1/8 max HP, heals opponent (player and AI sides)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('bulbasaur', 50, ['leechseed'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    player.currentHp = 200;
    const sm = new BattleStateMachine(player, foe);

    const r1 = sm.executeRound({ type: 'FIGHT', moveId: 'leechseed' });
    expect(getVolatile(sm.volatiles, foe.uid).leechSeed).toBe(true);
    expect(msgTexts(r1.events)).toContain(`${foe.nickname} was seeded!`);
    expect(foe.currentHp).toBe(280); // 320 - 40
    expect(player.currentHp).toBe(240); // 200 + 40

    // Re-seeding fails
    const r2 = sm.executeRound({ type: 'FIGHT', moveId: 'leechseed' });
    expect(msgTexts(r2.events)).toContain(`${foe.nickname} evaded the attack!`);
  });

  it('AI Leech Seed drains player and Grass-type is immune', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const normalPlayer = mon('snorlax', 50, ['splash'], 10, 320);
    const aiGrass = mon('bulbasaur', 50, ['leechseed'], 100, 320);
    aiGrass.currentHp = 200;
    const sm = new BattleStateMachine(normalPlayer, aiGrass);
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(normalPlayer.currentHp).toBe(280);
    expect(aiGrass.currentHp).toBe(240);

    const grassPlayer = mon('chikorita', 50, ['splash'], 10, 320);
    const sm2 = new BattleStateMachine(grassPlayer, mon('bulbasaur', 50, ['leechseed'], 100, 320));
    const r = sm2.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(getVolatile(sm2.volatiles, grassPlayer.uid).leechSeed).toBe(false);
    expect(msgTexts(r.events)).toContain(`It doesn't affect ${grassPlayer.nickname}...`);
  });

  it('works through the real BattleHUD click path', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('bulbasaur', 50, ['leechseed'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    await clickFirstMoveThroughHud(player, foe);
    expect(messages.some((m) => m.includes('was seeded!'))).toBe(true);
    expect(foe.currentHp).toBe(280);
  });
});

describe('Badly-poisoned (Toxic) escalating counter', () => {
  it('inflicts TOX and escalates 1/16, 2/16, 3/16, 4/16 per turn', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('crobat', 50, ['toxic'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    const sm = new BattleStateMachine(player, foe);

    const r1 = sm.executeRound({ type: 'FIGHT', moveId: 'toxic' });
    expect(foe.status).toBe('TOX');
    expect(msgTexts(r1.events)).toContain(`${foe.nickname}'s badly poisoned!`);
    expect(foe.currentHp).toBe(300); // -20 (1/16)

    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(foe.currentHp).toBe(260); // -40 (2/16)

    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(foe.currentHp).toBe(200); // -60 (3/16)

    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(foe.currentHp).toBe(120); // -80 (4/16)
  });

  it('AI Toxic escalates on player and resets on switch-out', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const p1 = mon('snorlax', 50, ['splash'], 10, 320);
    const p2 = mon('chikorita', 50, ['splash'], 10, 320);
    const ai = mon('crobat', 50, ['toxic'], 100, 320);
    const sm = new BattleStateMachine(p1, ai);

    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(p1.status).toBe('TOX');
    expect(p1.currentHp).toBe(300); // -20
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(p1.currentHp).toBe(260); // -40

    // Switch out resets toxicCount
    sm.executeRound({ type: 'SWITCH', switchPokemon: p2 });
    expect(getVolatile(sm.volatiles, p1.uid).toxicCount).toBe(0);
  });
});

describe('Nightmare', () => {
  it('fails when awake, drains 1/4 max HP while asleep, and clears on wake-up', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('gengar', 50, ['nightmare', 'splash'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    const sm = new BattleStateMachine(player, foe);

    const rFail = sm.executeRound({ type: 'FIGHT', moveId: 'nightmare' });
    expect(msgTexts(rFail.events)).toContain('But it failed!');
    expect(getVolatile(sm.volatiles, foe.uid).nightmare).toBe(false);

    foe.status = 'SLP';
    foe.sleepTurns = 2;
    const rOk = sm.executeRound({ type: 'FIGHT', moveId: 'nightmare' });
    expect(getVolatile(sm.volatiles, foe.uid).nightmare).toBe(true);
    expect(msgTexts(rOk.events)).toContain(`${foe.nickname} started to have a NIGHTMARE!`);
    expect(foe.currentHp).toBe(240); // -80 (1/4)

    // Still asleep next turn
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(foe.currentHp).toBe(160); // -80

    // Wakes up on 3rd turn -> nightmare clears, no damage
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(foe.status).toBe('NONE');
    expect(getVolatile(sm.volatiles, foe.uid).nightmare).toBe(false);
    expect(foe.currentHp).toBe(160);
  });

  it('clears Nightmare when cured by held Mint Berry', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('snorlax', 50, ['splash'], 10, 320);
    player.status = 'SLP';
    player.sleepTurns = 3;
    player.heldItem = 'mint-berry';
    const ai = mon('gengar', 50, ['nightmare'], 100, 320);
    const sm = new BattleStateMachine(player, ai);
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(player.status).toBe('NONE');
    expect(getVolatile(sm.volatiles, player.uid).nightmare).toBe(false);
  });
});

describe('Curse (Ghost vs non-Ghost)', () => {
  it('Ghost-type cuts 1/2 max HP and curses foe for 1/4 max HP/turn (both sides)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const gengar = mon('gengar', 50, ['curse'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    const sm = new BattleStateMachine(gengar, foe);

    const r = sm.executeRound({ type: 'FIGHT', moveId: 'curse' });
    expect(gengar.currentHp).toBe(160); // 320 - 160
    expect(getVolatile(sm.volatiles, foe.uid).cursed).toBe(true);
    expect(foe.currentHp).toBe(240); // 320 - 80
    expect(msgTexts(r.events)).toContain(`${gengar.nickname} cut its own HP and put a CURSE on ${foe.nickname}!`);

    // AI Ghost Curse against player
    const player = mon('snorlax', 50, ['splash'], 10, 320);
    const aiGengar = mon('gengar', 50, ['curse'], 100, 320);
    const sm2 = new BattleStateMachine(player, aiGengar);
    sm2.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(aiGengar.currentHp).toBe(160);
    expect(player.currentHp).toBe(240);
  });

  it('non-Ghost-type lowers Speed, raises Attack and Defense, fails at +6/+6', () => {
    const snorlax = mon('snorlax', 50, ['curse'], 10, 320);
    const foe = mon('snorlax', 50, ['splash'], 100, 320);
    const sm = new BattleStateMachine(snorlax, foe);

    const r = sm.executeRound({ type: 'FIGHT', moveId: 'curse' });
    expect(snorlax.statStages?.spe).toBe(-1);
    expect(snorlax.statStages?.atk).toBe(1);
    expect(snorlax.statStages?.def).toBe(1);
    const msgs = msgTexts(r.events);
    expect(msgs.indexOf(`${snorlax.nickname}'s Speed fell!`)).toBeLessThan(
      msgs.indexOf(`${snorlax.nickname}'s Attack rose!`)
    );
    expect(msgs.indexOf(`${snorlax.nickname}'s Attack rose!`)).toBeLessThan(
      msgs.indexOf(`${snorlax.nickname}'s Defense rose!`)
    );

    snorlax.statStages!.atk = 6;
    snorlax.statStages!.def = 6;
    const rFail = sm.executeRound({ type: 'FIGHT', moveId: 'curse' });
    expect(msgTexts(rFail.events)).toContain(`${snorlax.nickname}'s stats won't go any higher!`);
  });
});

describe('Wrap family (Bind, Wrap, Fire Spin, Clamp, Whirlpool)', () => {
  it.each(WRAP_FAMILY)('$id traps with canon message, deals 1/16 dmg/turn, and releases', (entry) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0); // roll = 3 (2 damage turns + release on turn 3)
    const player = mon('cloyster', 50, [entry.id, 'splash'], 100, 400);
    const foe = mon('snorlax', 50, ['splash'], 10, 400);
    const sm = new BattleStateMachine(player, foe);

    const r1 = sm.executeRound({ type: 'FIGHT', moveId: entry.id });
    expect(msgTexts(r1.events)).toContain(entry.expectedText(player.nickname, foe.nickname));
    expect(getVolatile(sm.volatiles, foe.uid).wrapTurns).toBe(2); // 3 decremented to 2 at end of turn 1
    expect(r1.events.some((e) => e.type === 'RESIDUAL_DAMAGE' && e.status === 'WRAP' && e.damage === 25)).toBe(true);

    const r2 = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(getVolatile(sm.volatiles, foe.uid).wrapTurns).toBe(1);
    expect(r2.events.some((e) => e.type === 'RESIDUAL_DAMAGE' && e.status === 'WRAP' && e.damage === 25)).toBe(true);

    const r3 = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(getVolatile(sm.volatiles, foe.uid).wrapTurns).toBe(0);
    expect(msgTexts(r3.events)).toContain(`${foe.nickname} was released from ${entry.name}!`);
  });

  it('AI Wrap damages player and skips damage while behind Substitute', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = mon('snorlax', 50, ['splash'], 10, 400);
    const ai = mon('arbok', 50, ['wrap'], 100, 400);
    const sm = new BattleStateMachine(player, ai);
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(getVolatile(sm.volatiles, player.uid).wrapTurns).toBe(2);

    const hpBeforeSub = player.currentHp;
    getVolatile(sm.volatiles, player.uid).substituteHp = 50;
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(player.currentHp).toBe(hpBeforeSub);
  });
});

describe('Spikes and Rapid Spin', () => {
  it('Spikes hurts grounded switch-in for 1/8 max HP and spares Flying-types', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('snorlax', 50, ['splash'], 10, 320);
    const groundedSub = mon('chikorita', 50, ['splash'], 10, 320);
    const flyingSub = mon('pidgeot', 50, ['splash'], 10, 320);
    const ai = mon('forretress', 50, ['spikes'], 100, 320);
    const sm = new BattleStateMachine(player, ai);

    const r1 = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(sm.sides.player.spikes).toBe(true);
    expect(msgTexts(r1.events)).toContain(`SPIKES scattered all around ${player.nickname}!`);

    // Second Spikes fails
    const rFail = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(msgTexts(rFail.events)).toContain('But it failed!');

    // Grounded switch-in takes 1/8 (40)
    const rGrounded = sm.executeRound({ type: 'SWITCH', switchPokemon: groundedSub });
    expect(groundedSub.currentHp).toBe(280);
    expect(msgTexts(rGrounded.events)).toContain(`${groundedSub.nickname}'s hurt by SPIKES!`);

    // Flying switch-in takes 0
    sm.executeRound({ type: 'SWITCH', switchPokemon: flyingSub });
    expect(flyingSub.currentHp).toBe(320);
  });

  it('Rapid Spin clears Leech Seed, Spikes, and Wrap trap from the user', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const player = mon('forretress', 50, ['rapidspin'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    const sm = new BattleStateMachine(player, foe);

    sm.sides.player.spikes = true;
    const pv = getVolatile(sm.volatiles, player.uid);
    pv.leechSeed = true;
    pv.wrapTurns = 3;
    pv.trappingMoveName = 'WRAP';

    const r = sm.executeRound({ type: 'FIGHT', moveId: 'rapidspin' });
    expect(sm.sides.player.spikes).toBe(false);
    expect(pv.leechSeed).toBe(false);
    expect(pv.wrapTurns).toBe(0);
    const msgs = msgTexts(r.events);
    expect(msgs).toContain(`${player.nickname} shed LEECH SEED!`);
    expect(msgs).toContain(`${player.nickname} blew away SPIKES!`);
    expect(msgs).toContain(`${player.nickname} was released by ${foe.nickname}!`);
  });
});

describe('Perish Song', () => {
  it('counts down 3 -> 2 -> 1 -> 0 and faints both combatants', () => {
    const player = mon('lapras', 50, ['perishsong', 'splash'], 100, 320);
    const foe = mon('snorlax', 50, ['splash'], 10, 320);
    const sm = new BattleStateMachine(player, foe);

    const r1 = sm.executeRound({ type: 'FIGHT', moveId: 'perishsong' });
    expect(msgTexts(r1.events)).toContain('Both Pokémon will faint in 3 turns!');
    expect(getVolatile(sm.volatiles, player.uid).perishCount).toBe(3);
    expect(getVolatile(sm.volatiles, foe.uid).perishCount).toBe(3);

    // Repeating Perish Song while both active fails
    const rFail = sm.executeRound({ type: 'FIGHT', moveId: 'perishsong' });
    expect(msgTexts(rFail.events)).toContain('But it failed!');
    expect(getVolatile(sm.volatiles, player.uid).perishCount).toBe(2);

    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(getVolatile(sm.volatiles, player.uid).perishCount).toBe(1);

    const r4 = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(player.currentHp).toBe(0);
    expect(foe.currentHp).toBe(0);
    expect(r4.isBattleOver).toBe(true);
  });

  it('sets perishCount on all 4 active combatants in doubles', () => {
    const p1 = mon('lapras', 50, ['perishsong'], 100, 320);
    const p2 = mon('chikorita', 50, ['splash'], 50, 320);
    const e1 = mon('snorlax', 50, ['splash'], 10, 320);
    const e2 = mon('bulbasaur', 50, ['splash'], 20, 320);
    const sm = new BattleStateMachine(p1, e1, false, {
      isDoubleBattle: true,
      playerPartner: p2,
      enemyPartner: e2,
    });
    sm.executeRound({ type: 'FIGHT', moveId: 'perishsong' });
    expect(getVolatile(sm.volatiles, p1.uid).perishCount).toBe(3);
    expect(getVolatile(sm.volatiles, p2.uid).perishCount).toBe(3);
    expect(getVolatile(sm.volatiles, e1.uid).perishCount).toBe(3);
    expect(getVolatile(sm.volatiles, e2.uid).perishCount).toBe(3);
  });
});

describe('Exact pokecrystal end-of-turn residual order', () => {
  it('runs TOX -> LEECH_SEED -> CURSE -> SANDSTORM -> WRAP -> PERISH_SONG', () => {
    const player = mon('snorlax', 50, ['splash'], 100, 1600);
    const foe = mon('snorlax', 50, ['splash'], 10, 1600);
    const sm = new BattleStateMachine(player, foe, false, {
      stadiumRules: { weather: 'SANDSTORM' },
    });

    player.status = 'TOX';
    const pv = getVolatile(sm.volatiles, player.uid);
    pv.toxicCount = 0;
    pv.leechSeed = true;
    pv.cursed = true;
    pv.wrapTurns = 3;
    pv.trappingMoveName = 'WRAP';
    pv.perishCount = 1; // faints at the very end

    const r = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    const playerResiduals = r.events
      .filter((e) => e.type === 'RESIDUAL_DAMAGE' && e.targetId === player.uid)
      .map((e) => (e as { status: string }).status);
    expect(playerResiduals).toEqual([
      'TOX',
      'LEECH_SEED',
      'CURSE',
      'SANDSTORM',
      'WRAP',
      'PERISH_SONG',
    ]);
  });

  it('runs LEECH_SEED -> NIGHTMARE -> CURSE -> SANDSTORM -> WRAP -> PERISH_SONG while asleep', () => {
    const player = mon('snorlax', 50, ['splash'], 100, 1600);
    const foe = mon('snorlax', 50, ['splash'], 10, 1600);
    const sm = new BattleStateMachine(player, foe, false, {
      stadiumRules: { weather: 'SANDSTORM' },
    });

    player.status = 'SLP';
    player.sleepTurns = 2;
    const pv = getVolatile(sm.volatiles, player.uid);
    pv.leechSeed = true;
    pv.nightmare = true;
    pv.cursed = true;
    pv.wrapTurns = 3;
    pv.trappingMoveName = 'WRAP';
    pv.perishCount = 1;

    const r = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    const playerResiduals = r.events
      .filter((e) => e.type === 'RESIDUAL_DAMAGE' && e.targetId === player.uid)
      .map((e) => (e as { status: string }).status);
    expect(playerResiduals).toEqual([
      'LEECH_SEED',
      'NIGHTMARE',
      'CURSE',
      'SANDSTORM',
      'WRAP',
      'PERISH_SONG',
    ]);
  });
});
