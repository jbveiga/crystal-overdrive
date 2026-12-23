import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');
const EFFECTS_ASM = fs.readFileSync(path.join(RAW_DIR, 'data__moves__effects.asm'), 'utf8');
const BIDE_ASM = fs.readFileSync(path.join(RAW_DIR, 'engine__battle__move_effects__bide.asm'), 'utf8');

function extractEffectCommands(label: string): string[] {
  const lines = EFFECTS_ASM.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `${label}:`);
  if (start < 0) throw new Error(`Missing label ${label}: in data__moves__effects.asm`);
  const cmds: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.endsWith(':')) continue;
    cmds.push(trimmed);
    if (trimmed === 'endmove') break;
  }
  return cmds;
}

function makeMon(id: string, level: number, moves: string[], opts?: { speed?: number; hp?: number }): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  if (opts?.speed !== undefined) p.stats.speed = opts.speed;
  if (opts?.hp !== undefined) {
    p.stats.hp = opts.hp;
    p.currentHp = opts.hp;
  }
  return p;
}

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

async function clickMove(root: any, moveIndex = 0) {
  root.querySelector('#btn-fight').click();
  root.querySelector(`#move-btn-${moveIndex}`).click();
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
}

/** While Bide is stored, FIGHT alone plays the turn: no move list (core.asm ParsePlayerAction .locked_in). */
async function clickFightDuringBide(root: any) {
  root.querySelector('#btn-fight').click();
  expect(root.querySelector('#battle-fight-menu').style.display).toBe('none');
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
}

async function startDomBattle(player: PokemonInstance, foe: PokemonInstance) {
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
  return (battleHUD as any).rootElement;
}

describe('Bide (engine/battle/move_effects/bide.asm)', () => {
  it('references the vendored original bide.asm', () => {
    expect(BIDE_ASM).toContain('BattleCommand_StoreEnergy:');
    expect(BIDE_ASM).toContain('BattleCommand_UnleashEnergy:');
    expect(BIDE_ASM).toContain('SUBSTATUS_BIDE');
    expect(BIDE_ASM).toContain('StoringEnergyText');
    expect(BIDE_ASM).toContain('UnleashedEnergyText');
  });

  it('stores energy for 2 turns (r=0) and unleashes exactly 2x damage taken through FIGHT menu DOM clicks', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const user = makeMon('snorlax', 50, ['bide'], { speed: 200, hp: 500 });
    const foe = makeMon('machop', 30, ['seismictoss'], { speed: 50, hp: 500 });

    const root = await startDomBattle(user, foe);

    // Turn 1: user starts Bide (bideTurns = 2), foe deals 30 -> stored = 30
    await clickMove(root, 0);
    expect(user.currentHp).toBe(470);
    expect(foe.currentHp).toBe(500);
    expect(messages).toContain(`${user.nickname} used Bide!`);

    // Turn 2: user stores energy (bideTurns = 1), foe deals 30 -> stored = 60
    messages.length = 0;
    await clickFightDuringBide(root);
    expect(user.currentHp).toBe(440);
    expect(foe.currentHp).toBe(500);
    expect(messages).toContain(`${user.nickname} is storing energy!`);

    // Turn 3: user unleashes 2 * 60 = 120 damage (exact, no crit/STAB/variation)
    messages.length = 0;
    await clickFightDuringBide(root);
    expect(messages).toContain(`${user.nickname} unleashed energy!`);
    expect(foe.stats.hp - foe.currentHp).toBe(120);
  });

  it('stores energy for 3 turns (r=0.9) and unleashes exactly 2x total damage taken', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const user = makeMon('shuckle', 50, ['bide', 'tackle'], { speed: 200, hp: 500 });
    const foe = makeMon('machop', 25, ['seismictoss'], { speed: 50, hp: 500 });
    const bsm = new BattleStateMachine(user, foe);

    // Turn 1: start Bide (bideTurns = 3), foe hits 25
    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    expect(bsm.getLockedMoveId(user.uid)).toBe('bide');
    expect(user.currentHp).toBe(475);

    // Turn 2: still storing (bideTurns = 2), locked even if another move is passed; foe hits 25 -> 50
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname} is storing energy!`)).toBe(true);
    expect(user.currentHp).toBe(450);

    // Turn 3: still storing (bideTurns = 1), foe hits 25 -> 75
    const t3 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t3.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname} is storing energy!`)).toBe(true);
    expect(user.currentHp).toBe(425);

    // Turn 4: unleash 2 * 75 = 150
    const t4 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t4.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname} unleashed energy!`)).toBe(true);
    expect(foe.stats.hp - foe.currentHp).toBe(150);
    expect(bsm.getLockedMoveId(user.uid)).toBeNull();
  });

  it('fails with "But it failed!" when no damage was taken while storing', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const user = makeMon('snorlax', 50, ['bide'], { speed: 200, hp: 500 });
    const foe = makeMon('magikarp', 50, ['splash'], { speed: 50, hp: 500 });
    const bsm = new BattleStateMachine(user, foe);

    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    const t3 = bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    expect(t3.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname} unleashed energy!`)).toBe(true);
    expect(t3.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    expect(foe.currentHp).toBe(500);
  });

  it('ignores Ghost immunity on unleash (resettypematchup)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const user = makeMon('snorlax', 50, ['bide'], { speed: 200, hp: 500 });
    const foe = makeMon('gastly', 35, ['nightshade'], { speed: 50, hp: 500 });
    const bsm = new BattleStateMachine(user, foe);

    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    // Night Shade dealt 35 on turn 1 + 35 on turn 2 = 70 -> Bide deals 140 to Ghost!
    expect(foe.stats.hp - foe.currentHp).toBe(140);
  });

  it('works when used by the opponent', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const player = makeMon('machop', 20, ['seismictoss'], { speed: 50, hp: 500 });
    const foe = makeMon('snorlax', 50, ['bide'], { speed: 200, hp: 500 });
    const bsm = new BattleStateMachine(player, foe);

    bsm.executeRound({ type: 'FIGHT', moveId: 'seismictoss' });
    bsm.executeRound({ type: 'FIGHT', moveId: 'seismictoss' });
    bsm.executeRound({ type: 'FIGHT', moveId: 'seismictoss' });
    // Seismic Toss dealt 20 on turn 1 + 20 on turn 2 = 40 -> Bide deals 80 to player!
    expect(player.stats.hp - player.currentHp).toBe(80);
  });

  it('caps unleashed damage at 65535 ($ffff)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const user = makeMon('snorlax', 50, ['bide'], { speed: 200, hp: 100000 });
    const foe = makeMon('chansey', 50, ['splash'], { speed: 50, hp: 100000 });
    const bsm = new BattleStateMachine(user, foe);

    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    const vol = getVolatile(bsm.volatiles, user.uid);
    vol.bideDamageTaken = 50000;
    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    bsm.executeRound({ type: 'FIGHT', moveId: 'bide' });
    expect(foe.stats.hp - foe.currentHp).toBe(65535);
  });
});

describe('Effect scripts parity for tasks 119 & 120 (data/moves/effects.asm)', () => {
  const EXPECTED_FLAGS: Array<{
    moveId: string;
    label: string;
    critical: boolean;
    stab: boolean;
    variation: boolean;
    checkhit: boolean;
    resetTypeMatchup: boolean;
  }> = [
    { moveId: 'bide', label: 'Bide', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'flail', label: 'Reversal', critical: false, stab: true, variation: false, checkhit: true, resetTypeMatchup: false },
    { moveId: 'reversal', label: 'Reversal', critical: false, stab: true, variation: false, checkhit: true, resetTypeMatchup: false },
    { moveId: 'return', label: 'Return', critical: true, stab: true, variation: true, checkhit: true, resetTypeMatchup: false },
    { moveId: 'frustration', label: 'Frustration', critical: true, stab: true, variation: true, checkhit: true, resetTypeMatchup: false },
    { moveId: 'magnitude', label: 'Magnitude', critical: true, stab: true, variation: true, checkhit: true, resetTypeMatchup: false },
    { moveId: 'present', label: 'Present', critical: true, stab: true, variation: true, checkhit: true, resetTypeMatchup: false },
    { moveId: 'beatup', label: 'BeatUp', critical: true, stab: false, variation: true, checkhit: true, resetTypeMatchup: false },
    { moveId: 'superfang', label: 'SuperFang', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'psywave', label: 'Psywave', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'seismictoss', label: 'StaticDamage', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'nightshade', label: 'StaticDamage', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'dragonrage', label: 'StaticDamage', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'sonicboom', label: 'StaticDamage', critical: false, stab: false, variation: false, checkhit: true, resetTypeMatchup: true },
    { moveId: 'counter', label: 'Counter', critical: false, stab: false, variation: false, checkhit: false, resetTypeMatchup: false },
    { moveId: 'mirrorcoat', label: 'MirrorCoat', critical: false, stab: false, variation: false, checkhit: false, resetTypeMatchup: false },
    { moveId: 'horndrill', label: 'OHKOHit', critical: false, stab: true, variation: false, checkhit: false, resetTypeMatchup: false },
    { moveId: 'fissure', label: 'OHKOHit', critical: false, stab: true, variation: false, checkhit: false, resetTypeMatchup: false },
    { moveId: 'guillotine', label: 'OHKOHit', critical: false, stab: true, variation: false, checkhit: false, resetTypeMatchup: false },
  ];

  it.each(EXPECTED_FLAGS)(
    '$moveId matches $label command flags in data/moves/effects.asm',
    ({ label, critical, stab, variation, checkhit, resetTypeMatchup }) => {
      const cmds = extractEffectCommands(label);
      expect(cmds.includes('critical')).toBe(critical);
      expect(cmds.includes('stab')).toBe(stab);
      expect(cmds.includes('damagevariation')).toBe(variation);
      expect(cmds.includes('checkhit')).toBe(checkhit);
      expect(cmds.includes('resettypematchup')).toBe(resetTypeMatchup);
    }
  );

  it.each(['flail', 'reversal'] as const)(
    '%s has no critical hit and no random damage variation',
    (moveId) => {
      const runWithRandom = (r: number) => {
        vi.spyOn(Math, 'random').mockReturnValue(r);
        const user = makeMon('machamp', 50, [moveId], { speed: 200 });
        user.currentHp = 20;
        const foe = makeMon('snorlax', 50, ['splash'], { speed: 50, hp: 500 });
        const bsm = new BattleStateMachine(user, foe);
        const res = bsm.executeRound({ type: 'FIGHT', moveId });
        const dmg = res.events.find((e) => e.type === 'DAMAGE' && e.targetId === foe.uid);
        expect(dmg).toBeDefined();
        if (dmg && dmg.type === 'DAMAGE') {
          expect(dmg.isCritical).toBe(false);
          return dmg.damage;
        }
        return -1;
      };

      const dLow = runWithRandom(0.0);
      const dHigh = runWithRandom(0.99);
      expect(dLow).toBeGreaterThan(0);
      expect(dLow).toBe(dHigh);
    }
  );

  it('Beat Up does NOT apply STAB even for a Dark-type attacker', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const sneasel = makeMon('sneasel', 50, ['beatup'], { speed: 200 });
    const target = makeMon('snorlax', 50, ['splash'], { speed: 50, hp: 500 });

    const bsm = new BattleStateMachine(sneasel, target);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'beatup' });
    const dmg = res.events.find((e) => e.type === 'DAMAGE' && e.targetId === target.uid);
    expect(dmg && dmg.type === 'DAMAGE' ? dmg.damage : 0).toBeGreaterThan(0);

    // Compare against an identical non-Dark Pokémon with the same base Atk/level
    const pidgey = makeMon('pidgey', 50, ['beatup'], { speed: 200 });
    // Compute expected base power 10 damage without STAB for Sneasel's base Atk (95) vs Snorlax's base Def (65)
    const levelFactor = Math.floor((2 * 50) / 5) + 2;
    const baseDamage = Math.floor((levelFactor * 10 * (95 / 65)) / 50) + 2;
    const expectedNoStab = Math.floor(baseDamage * (0.85 + 0.5 * 0.15));
    const expectedWithStab = Math.floor(baseDamage * 1.5 * (0.85 + 0.5 * 0.15));
    expect(dmg && dmg.type === 'DAMAGE' ? dmg.damage : 0).toBe(expectedNoStab);
    expect(dmg && dmg.type === 'DAMAGE' ? dmg.damage : 0).toBeLessThan(expectedWithStab);
    expect(pidgey.types).not.toContain('Dark');
  });

  it.each([
    ['counter', 'seismictoss'],
    ['mirrorcoat', 'swift'],
  ] as const)(
    '%s bypasses accuracy/evasion checks (no checkhit in effects.asm)',
    (moveId, incoming) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.999);
      const user = makeMon('snorlax', 50, [moveId], { speed: 1, hp: 500 });
      const foe = makeMon('raticate', 50, [incoming], { speed: 200, hp: 500 });
      const bsm = new BattleStateMachine(user, foe);
      user.statStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: -6, eva: 0 };
      foe.statStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 6 };

      const res = bsm.executeRound({ type: 'FIGHT', moveId });
      expect(res.events.some((e) => e.type === 'MISS' && e.attackerId === user.uid)).toBe(false);
      expect(foe.currentHp).toBeLessThan(foe.stats.hp);
    }
  );
});
