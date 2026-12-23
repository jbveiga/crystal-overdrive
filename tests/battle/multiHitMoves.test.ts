import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { BattleStateMachine, SPREAD_MOVE_IDS } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { rollMultiHitCount } from '../../src/battle/state/MultiHitMoves';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

interface RawMultiHitRow {
  constName: string;
  id: string;
  effect: 'EFFECT_MULTI_HIT' | 'EFFECT_DOUBLE_HIT' | 'EFFECT_POISON_MULTI_HIT' | 'EFFECT_TRIPLE_KICK';
  chance: number;
}

const EFFECT_TO_KIND: Record<RawMultiHitRow['effect'], '2-5' | '2' | 'triplekick'> = {
  EFFECT_MULTI_HIT: '2-5',
  EFFECT_DOUBLE_HIT: '2',
  EFFECT_POISON_MULTI_HIT: '2',
  EFFECT_TRIPLE_KICK: 'triplekick',
};

function readRawMultiHitMoves(): RawMultiHitRow[] {
  const src = fs.readFileSync('scripts/pokecrystal_raw/data__moves__moves.asm', 'utf8');
  const rows: RawMultiHitRow[] = [];
  const re = /^\s*move\s+([A-Z0-9_]+),\s+(EFFECT_MULTI_HIT|EFFECT_DOUBLE_HIT|EFFECT_POISON_MULTI_HIT|EFFECT_TRIPLE_KICK),\s+\d+,\s+[A-Z]+,\s+\d+,\s+\d+,\s+(\d+)/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    rows.push({
      constName: m[1],
      id: m[1].toLowerCase().replace(/_/g, ''),
      effect: m[2] as RawMultiHitRow['effect'],
      chance: Number(m[3]),
    });
  }
  return rows;
}

const RAW_MULTI_HIT_MOVES = readRawMultiHitMoves();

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
  return p;
}

/** Starts a real battle, clicks FIGHT and move index 0 on the DOM, and lets the turn play out. */
async function playTurnViaDom(player: PokemonInstance, foe: PokemonInstance) {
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
  return { animateDamage: anim };
}

describe('multi-hit, double-hit, Twineedle and Triple Kick (pokecrystal parity)', () => {
  it('reads all 12 multi-hit moves from scripts/pokecrystal_raw/data__moves__moves.asm and classifies every one', () => {
    expect(RAW_MULTI_HIT_MOVES.length).toBe(12);
    for (const row of RAW_MULTI_HIT_MOVES) {
      const data = PokemonFactory.getMoveData(row.id);
      expect(data.multiHit, row.constName).toBe(EFFECT_TO_KIND[row.effect]);
      if (row.effect === 'EFFECT_POISON_MULTI_HIT') {
        expect(data.secondaryStatus).toEqual({ status: 'PSN', chance: row.chance / 100 });
      }
      expect(SPREAD_MOVE_IDS.has(row.id), `${row.id} should be single-target in doubles`).toBe(false);
    }

    const tripleKickAsm = fs.readFileSync(
      'scripts/pokecrystal_raw/engine__battle__move_effects__triple_kick.asm',
      'utf8'
    );
    expect(tripleKickAsm).toContain('BattleCommand_TripleKick:');
    expect(tripleKickAsm).toContain('BattleCommand_KickCounter:');

    const effectCmdsAsm = fs.readFileSync(
      'scripts/pokecrystal_raw/engine__battle__effect_commands.asm',
      'utf8'
    );
    expect(effectCmdsAsm).toContain('.reject_triple_kick_sample');
    expect(effectCmdsAsm).toContain('BattleCommand_SuperEffectiveLoopText:');
  });

  it('matches exact pokecrystal hit-count distributions for 2, 2-5, and triplekick', () => {
    expect(rollMultiHitCount('2', () => 0)).toBe(2);
    expect(rollMultiHitCount('2', () => 0.99)).toBe(2);

    // Exhaustive 4x4 grid for EFFECT_MULTI_HIT (BattleCommand_EndLoop .not_triple_kick)
    const dist25 = new Map<number, number>();
    for (let r1 = 0; r1 < 4; r1++) {
      for (let r2 = 0; r2 < 4; r2++) {
        const seq = [r1 / 4, r2 / 4];
        let i = 0;
        const hits = rollMultiHitCount('2-5', () => seq[i++]);
        dist25.set(hits, (dist25.get(hits) ?? 0) + 1);
      }
    }
    expect(dist25.get(2)).toBe(6); // 6/16 = 37.5%
    expect(dist25.get(3)).toBe(6); // 6/16 = 37.5%
    expect(dist25.get(4)).toBe(2); // 2/16 = 12.5%
    expect(dist25.get(5)).toBe(2); // 2/16 = 12.5%

    // Triple Kick uniform 1..3
    expect(rollMultiHitCount('triplekick', () => 0)).toBe(1);
    expect(rollMultiHitCount('triplekick', () => 0.4)).toBe(2);
    expect(rollMultiHitCount('triplekick', () => 0.9)).toBe(3);
  });

  describe('every one of the 12 multi-hit moves executes through a real DOM battle turn', () => {
    for (const row of RAW_MULTI_HIT_MOVES) {
      it(`${row.constName} (${row.effect}) hits multiple times via FIGHT -> move-0 click`, async () => {
        // RNG 0.50: accuracy passes (all >=80%), 2-5 rolls r1=2, r2=2 -> 4 hits, triplekick rolls 2 hits,
        // Twineedle poison (20%) does not roll here (tested separately).
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        const player = mon('mew', 50, [row.id], 200);
        const foe = mon('blissey', 50, ['splash'], 10);
        const startHp = foe.currentHp;

        await playTurnViaDom(player, foe);

        const expectedHits =
          row.effect === 'EFFECT_MULTI_HIT' ? 4 : 2; // '2' -> 2, 'triplekick' with 0.5 -> 2
        expect(messages.some((m) => m.includes(`Hit ${expectedHits} times!`)), JSON.stringify(messages)).toBe(true);
        expect(foe.currentHp).toBeLessThan(startHp);
      });
    }
  });

  it('player and AI sides: EFFECT_MULTI_HIT respects 2-5 hits, stops on KO, and prints effectiveness once', () => {
    // Player uses pinmissile (Bug vs Grass = super effective), r1=3, r2=3 -> 5 hits
    vi.spyOn(Math, 'random').mockReturnValue(0.76);
    const p = mon('beedrill', 30, ['pinmissile'], 100);
    const f = mon('meganium', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(p, f);
    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'pinmissile' });
    const dmgEvents = r.events.filter((e) => e.type === 'DAMAGE' && e.targetId === f.uid);
    expect(dmgEvents.length).toBe(5);
    const seMsgs = r.events.filter((e) => e.type === 'MESSAGE' && e.text === "It's super effective!");
    expect(seMsgs.length).toBe(1);
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === 'Hit 5 times!')).toBe(true);

    // AI side uses furyattack and KOs player mid-move (stops before 5 hits)
    const weakPlayer = mon('caterpie', 5, ['splash'], 1);
    weakPlayer.currentHp = 1;
    const strongFoe = mon('fearow', 50, ['furyattack'], 200);
    const bsmAi = new BattleStateMachine(weakPlayer, strongFoe);
    const rAi = bsmAi.executeRound({ type: 'FIGHT', moveId: 'splash' });
    const aiDmgEvents = rAi.events.filter((e) => e.type === 'DAMAGE' && e.targetId === weakPlayer.uid);
    expect(aiDmgEvents.length).toBe(1);
    expect(rAi.events.some((e) => e.type === 'MESSAGE' && e.text === 'Hit 1 time!')).toBe(true);
    expect(rAi.winner).toBe('ENEMY');
  });

  it('player and AI sides: EFFECT_DOUBLE_HIT always hits twice and stops on KO after hit 1', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const p = mon('hitmonlee', 40, ['doublekick'], 150);
    const f = mon('snorlax', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(p, f);
    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'doublekick' });
    expect(r.events.filter((e) => e.type === 'DAMAGE' && e.targetId === f.uid).length).toBe(2);
    expect(r.events.filter((e) => e.type === 'MESSAGE' && e.text === "It's super effective!").length).toBe(1);
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === 'Hit 2 times!')).toBe(true);

    // AI side Bonemerang on 1 HP target stops after 1 hit
    const weakPlayer = mon('pikachu', 5, ['splash'], 1);
    weakPlayer.currentHp = 1;
    const foe = mon('marowak', 50, ['bonemerang'], 200);
    const bsmAi = new BattleStateMachine(weakPlayer, foe);
    const rAi = bsmAi.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(rAi.events.filter((e) => e.type === 'DAMAGE' && e.targetId === weakPlayer.uid).length).toBe(1);
    expect(rAi.winner).toBe('ENEMY');
  });

  it('Twineedle hits twice, poisons non-Poison targets, and respects Poison-type immunity and KO', () => {
    // Low RNG -> triggers 20% poison
    vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const p = mon('beedrill', 30, ['twineedle'], 150);
    const f = mon('snorlax', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(p, f);
    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'twineedle' });
    expect(r.events.filter((e) => e.type === 'DAMAGE' && e.targetId === f.uid).length).toBe(2);
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === 'Hit 2 times!')).toBe(true);
    expect(f.status).toBe('PSN');
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === `${f.nickname} was poisoned!`)).toBe(true);

    // Poison-type target is immune to Twineedle poison
    const poisonFoe = mon('muk', 50, ['splash'], 10);
    const bsmImmune = new BattleStateMachine(mon('beedrill', 30, ['twineedle'], 150), poisonFoe);
    const rImmune = bsmImmune.executeRound({ type: 'FIGHT', moveId: 'twineedle' });
    expect(rImmune.events.filter((e) => e.type === 'DAMAGE' && e.targetId === poisonFoe.uid).length).toBe(2);
    expect(poisonFoe.status).toBe('NONE');

    // AI side Twineedle poisons player
    const player = mon('snorlax', 50, ['splash'], 10);
    const aiBeedrill = mon('beedrill', 30, ['twineedle'], 150);
    const bsmAi = new BattleStateMachine(player, aiBeedrill);
    const rAi = bsmAi.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(rAi.events.filter((e) => e.type === 'DAMAGE' && e.targetId === player.uid).length).toBe(2);
    expect(player.status).toBe('PSN');

    // Already-statused target is not overwritten
    const burned = mon('snorlax', 50, ['splash'], 10);
    burned.status = 'BRN';
    const bsmStatus = new BattleStateMachine(mon('beedrill', 30, ['twineedle'], 150), burned);
    bsmStatus.executeRound({ type: 'FIGHT', moveId: 'twineedle' });
    expect(burned.status).toBe('BRN');

    // KO'd target is not poisoned
    const fragile = mon('caterpie', 5, ['splash'], 1);
    fragile.currentHp = 1;
    const bsmKo = new BattleStateMachine(mon('beedrill', 50, ['twineedle'], 150), fragile);
    const rKo = bsmKo.executeRound({ type: 'FIGHT', moveId: 'twineedle' });
    expect(rKo.events.filter((e) => e.type === 'DAMAGE' && e.targetId === fragile.uid).length).toBe(1);
    expect(fragile.status).toBe('NONE');
  });

  it('Triple Kick escalates power across hits (10 -> 20 -> 30) on both player and AI sides', () => {
    // RNG 0.8 -> triplekick rolls 3 hits, accuracy 90% passes, damage variance fixed
    vi.spyOn(Math, 'random').mockReturnValue(0.8);
    const p = mon('hitmontop', 40, ['triplekick'], 150);
    const f = mon('blissey', 50, ['splash'], 10);
    const bsm = new BattleStateMachine(p, f);
    const r = bsm.executeRound({ type: 'FIGHT', moveId: 'triplekick' });
    const dmgs = r.events
      .filter((e): e is Extract<typeof e, { type: 'DAMAGE' }> => e.type === 'DAMAGE' && e.targetId === f.uid)
      .map((e) => e.damage);
    expect(dmgs.length).toBe(3);
    expect(dmgs[1]).toBeGreaterThan(dmgs[0]);
    expect(dmgs[2]).toBeGreaterThan(dmgs[1]);
    expect(r.events.some((e) => e.type === 'MESSAGE' && e.text === 'Hit 3 times!')).toBe(true);

    // AI side Triple Kick also escalates 1 -> 2 -> 3
    const player = mon('blissey', 50, ['splash'], 10);
    const ai = mon('hitmontop', 40, ['triplekick'], 150);
    const bsmAi = new BattleStateMachine(player, ai);
    const rAi = bsmAi.executeRound({ type: 'FIGHT', moveId: 'splash' });
    const aiDmgs = rAi.events
      .filter((e): e is Extract<typeof e, { type: 'DAMAGE' }> => e.type === 'DAMAGE' && e.targetId === player.uid)
      .map((e) => e.damage);
    expect(aiDmgs.length).toBe(3);
    expect(aiDmgs[1]).toBeGreaterThan(aiDmgs[0]);
    expect(aiDmgs[2]).toBeGreaterThan(aiDmgs[1]);
  });

  it('doubles/Stadium: multi-hit moves are single-target and stop if the targeted foe faints', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const p1 = mon('beedrill', 40, ['pinmissile'], 200);
    const p2 = mon('pikachu', 40, ['splash'], 100);
    const e1 = mon('blissey', 50, ['splash'], 10);
    const e2 = mon('snorlax', 50, ['splash'], 10);
    const e2StartHp = e2.currentHp;

    const bsm = new BattleStateMachine(p1, e1, false, {
      isDoubleBattle: true,
      playerPartner: p2,
      enemyPartner: e2,
      stadiumRules: { isDoubleBattle: true, weather: 'RAIN' },
    });
    const r = bsm.executeDoubleRound(
      { type: 'FIGHT', moveId: 'pinmissile', targetSlot: 0 },
      { type: 'FIGHT', moveId: 'splash', targetSlot: 1 }
    );
    expect(r.events.filter((e) => e.type === 'DAMAGE' && e.targetId === e1.uid).length).toBe(4);
    expect(e2.currentHp).toBe(e2StartHp);
  });
});
