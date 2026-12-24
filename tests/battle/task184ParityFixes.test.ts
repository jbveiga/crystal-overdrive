import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import type { BattleSessionContext } from '../../src/types/gameContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

let battleHUD: BattleHUD;
let messages: string[];
let hpUpdates: Array<{ isPlayer: boolean; hp: number; maxHp: number }>;

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  messages = [];
  hpUpdates = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    messages.push(text);
  });
  vi.spyOn(battleHUD, 'updateHp').mockImplementation((isPlayer: boolean, hp: number, maxHp: number) => {
    hpUpdates.push({ isPlayer, hp, maxHp });
  });
  vi.spyOn(battleHUD, 'slideInHealthCard').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

function mon(
  id: string,
  level: number,
  moves: string[],
  opts?: { speed?: number; maxHp?: number; heldItem?: string; status?: PokemonInstance['status'] }
): PokemonInstance {
  const p = PokemonFactory.create(id, level, moves);
  if (opts?.speed !== undefined) p.stats.speed = opts.speed;
  if (opts?.maxHp !== undefined) {
    p.stats.hp = opts.maxHp;
    p.currentHp = opts.maxHp;
  }
  if (opts?.heldItem !== undefined) p.heldItem = opts.heldItem;
  if (opts?.status !== undefined) p.status = opts.status;
  return p;
}

function makeCtx(
  playerParty: PokemonInstance[],
  overrides?: Partial<{
    partyMenuHandler: (opts: { forcedSwitch?: boolean; onSelected: (p: PokemonInstance) => void }) => void;
    respawn: () => Promise<void>;
  }>
) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  if (overrides?.partyMenuHandler) {
    vi.spyOn(battleHUD, 'showPartyMenu').mockImplementation(overrides.partyMenuHandler as any);
  }
  const ctx = {
    setGameState: noop,
    overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
    itemfinderHUD: { suspend: noop, resume: noop },
    player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
    audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerParty,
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
      endBattle: noop,
    },
    inventory: { money: 1000, items: {}, balls: {}, badges: [], berries: {} },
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
    respawnAtLastPokecenter: overrides?.respawn ?? anim,
  };
  return ctx as unknown as BattleSessionContext;
}

async function flushTicks(n = 35) {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
}

async function clickMove(index = 0) {
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector(`#move-btn-${index}`).click();
  await flushTicks();
}

describe('Task 184: Freeze blocking & defrost (effect_commands.asm:193-210, core.asm:1524-1580)', () => {
  it('blocks a frozen player from executing a normal move through the FIGHT menu', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const player = mon('pikachu', 30, ['thunderbolt'], { speed: 120, status: 'FRZ', maxHp: 200 });
    const foe = mon('rattata', 10, ['tailwhip'], { speed: 20, maxHp: 200 });

    await BattleSessionController.runBattleSession(makeCtx([player]), foe, {});
    await clickMove(0);

    expect(foe.currentHp).toBe(200);
    expect(player.status).toBe('FRZ');
    expect(messages.some((m) => m.includes("frozen solid!"))).toBe(true);
  });

  it('blocks a frozen enemy from executing a normal move', () => {
    const player = mon('pikachu', 20, ['tailwhip'], { speed: 120, maxHp: 200 });
    const foe = mon('rattata', 20, ['tackle'], { speed: 20, status: 'FRZ', maxHp: 200 });
    const bsm = new BattleStateMachine(player, foe);
    bsm.rng = () => 0.99;

    const result = bsm.executeRound({ type: 'FIGHT', moveId: 'tailwhip' });
    expect(player.currentHp).toBe(200);
    expect(foe.status).toBe('FRZ');
    expect(result.events.some((e) => e.type === 'MESSAGE' && e.text.includes("frozen solid!"))).toBe(true);
  });

  it.each(['flamewheel', 'sacredfire'] as const)(
    'allows %s to bypass freeze and defrost the user through the FIGHT menu',
    async (thawMove) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5); // hits 95%/100% acc; above 25/256 defrost chance
      const player = mon('cyndaquil', 35, [thawMove], { speed: 120, status: 'FRZ', maxHp: 250 });
      const foe = mon('rattata', 15, ['tailwhip'], { speed: 20, maxHp: 250 });

      await BattleSessionController.runBattleSession(makeCtx([player]), foe, {});
      await clickMove(0);

      expect(player.status).toBe('NONE');
      expect(foe.currentHp).toBeLessThan(250);
      expect(messages.some((m) => m.includes('defrosted!'))).toBe(true);
    }
  );

  it('does not defrost on the turn frozen, then defrosts at end of turn when rng < 25/256', () => {
    const player = mon('lapras', 40, ['icebeam'], { speed: 120, maxHp: 300 });
    const foe = mon('snorlax', 40, ['tackle'], { speed: 20, maxHp: 400 });
    const bsm = new BattleStateMachine(player, foe);
    vi.spyOn(Math, 'random').mockReturnValue(0.0); // guarantees secondary freeze on Ice Beam
    bsm.rng = () => 0.0; // would defrost if justGotFrozen were not set

    const turn1 = bsm.executeRound({ type: 'FIGHT', moveId: 'icebeam' });
    expect(foe.status).toBe('FRZ');
    expect(turn1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was defrosted!'))).toBe(false);

    // Next turn: rng < 25/256 triggers HandleDefrost at end of turn
    bsm.rng = () => 0.05;
    const turn2 = bsm.executeRound({ type: 'FIGHT', moveId: 'icebeam' });
    expect(foe.status).toBe('NONE');
    expect(turn2.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was defrosted!'))).toBe(true);
  });
});

describe('Task 184: Trainer faint replacement preserves player volatiles & applies Spikes', () => {
  it('preserves player volatiles, stat stages, screens, weather, and Spikes when trainer sends out next mon', () => {
    const player = mon('charizard', 50, ['flamethrower'], { speed: 120, maxHp: 300 });
    const foe1 = mon('rattata', 10, ['tackle'], { speed: 20, maxHp: 10 });
    const foe2 = mon('sandslash', 30, ['tackle'], { speed: 30, maxHp: 160 });
    const bsm = new BattleStateMachine(player, foe1);
    bsm.enemyParty = [foe1, foe2];

    const pv = getVolatile(bsm.volatiles, player.uid);
    pv.focusEnergy = true;
    pv.confusionTurns = 3;
    pv.substituteHp = 50;
    pv.infatuated = true;
    pv.wrapTurns = 2;
    pv.trappingMoveName = 'WRAP';
    player.statStages!.atk = 2;
    bsm.sides.player.reflectTurns = 4;
    bsm.sides.enemy.spikes = true;
    bsm.weatherState = { weather: 'SUN', turnsRemaining: 4 };
    bsm.furyCutterStreaks.set(player.uid, 2);

    const spikeEvents: any[] = [];
    const koFromSpikes = bsm.replaceFaintedEnemy(foe2, spikeEvents);
    expect(koFromSpikes).toBe(false);

    // Player volatiles & battle field state persist
    const pvAfter = getVolatile(bsm.volatiles, player.uid);
    expect(pvAfter.focusEnergy).toBe(true);
    expect(pvAfter.confusionTurns).toBe(3);
    expect(pvAfter.substituteHp).toBe(50);
    expect(player.statStages!.atk).toBe(2);
    expect(bsm.sides.player.reflectTurns).toBe(4);
    expect(bsm.sides.enemy.spikes).toBe(true);
    expect(bsm.weatherState.weather).toBe('SUN');
    expect(bsm.furyCutterStreaks.get(player.uid)).toBe(2);

    // Attraction & trap tied to the fainted foe are cleared
    expect(pvAfter.infatuated).toBe(false);
    expect(pvAfter.wrapTurns).toBe(0);
    expect(pvAfter.trappingMoveName).toBeNull();

    // Grounded replacement takes 1/8 max HP Spikes damage
    expect(foe2.currentHp).toBe(140);
    expect(spikeEvents.some((e) => e.type === 'MESSAGE' && e.text.includes('SPIKES'))).toBe(true);
  });

  it.each([
    { species: 'sandslash', label: 'grounded', maxHp: 160, expectedHp: 140, spiked: true },
    { species: 'pidgeot', label: 'Flying-type', maxHp: 160, expectedHp: 160, spiked: false },
  ])(
    'applies Spikes correctly on faint replacement for $label ($species)',
    ({ species, maxHp, expectedHp, spiked }) => {
      const p1 = mon('pikachu', 20, ['tackle'], { maxHp: 160 });
      const p2 = mon(species, 20, ['tackle'], { maxHp });
      const foe = mon('forretress', 30, ['tackle'], { maxHp: 200 });
      const bsm = new BattleStateMachine(p1, foe);
      bsm.sides.player.spikes = true;

      const spikeEvents: any[] = [];
      bsm.replaceFaintedPlayer(p2, spikeEvents);
      expect(p2.currentHp).toBe(expectedHp);
      expect(spikeEvents.some((e) => e.type === 'RESIDUAL_DAMAGE' && e.status === 'SPIKES')).toBe(spiked);
    }
  );

  it('trainer faint replacement via BattleSessionController keeps Spikes active and advances past a Spikes KO', async () => {
    const player = mon('cloyster', 60, ['spikes', 'surf'], { speed: 120, maxHp: 300 });
    const foe1 = mon('rattata', 5, ['tailwhip'], { speed: 10, maxHp: 10 });
    const foe2 = mon('diglett', 5, ['tailwhip'], { speed: 10, maxHp: 1 });
    const foe3 = mon('onix', 20, ['tailwhip'], { speed: 10, maxHp: 160 });

    const ctx = makeCtx([player]);
    await BattleSessionController.runBattleSession(ctx, foe1, {
      isTrainer: true,
      trainerName: 'BUGSY',
      trainerTeam: [foe1, foe2, foe3],
    });

    // Turn 1: lay Spikes
    await clickMove(0);
    // Turn 2: KO foe1 with Surf -> foe2 enters, faints to Spikes -> foe3 enters, takes 1/8 Spikes (20)
    await clickMove(1);
    await flushTicks(50);

    expect(foe1.currentHp).toBe(0);
    expect(foe2.currentHp).toBe(0);
    expect(foe3.currentHp).toBe(140);
    expect(messages.filter((m) => m.includes('hurt by SPIKES!')).length).toBeGreaterThanOrEqual(2);
    expect(hpUpdates.some((u) => !u.isPlayer && u.hp === 140 && u.maxHp === 160)).toBe(true);
  });

  it('player faint replacement via BattleSessionController triggers Spikes and re-prompts on Spikes KO', async () => {
    const p1 = mon('rattata', 5, ['tailwhip'], { speed: 10, maxHp: 1 });
    const p2 = mon('diglett', 5, ['tailwhip'], { speed: 10, maxHp: 1 });
    const p3 = mon('onix', 20, ['tailwhip'], { speed: 10, maxHp: 160 });
    const foe = mon('cloyster', 60, ['tackle'], { speed: 120, maxHp: 300 });

    const queue = [p2, p3];
    const ctx = makeCtx([p1, p2, p3], {
      partyMenuHandler: (opts) => {
        const next = queue.shift();
        if (next) opts.onSelected(next);
      },
    });
    const origExec = BattleStateMachine.prototype.executeRound;
    let callCount = 0;
    vi.spyOn(BattleStateMachine.prototype, 'executeRound').mockImplementation(function (
      this: BattleStateMachine,
      action
    ) {
      if (callCount === 0) {
        this.sides.player.spikes = true;
      }
      callCount++;
      return origExec.call(this, action);
    });
    vi.spyOn(Math, 'random').mockReturnValue(0.0); // guarantee Tackle hits

    await BattleSessionController.runBattleSession(ctx, foe, {});
    await clickMove(0); // p1 faints to foe, p2 sent out -> faints to Spikes -> p3 sent out -> takes 20 dmg
    await flushTicks(50);

    expect(p1.currentHp).toBe(0);
    expect(p2.currentHp).toBe(0);
    expect(p3.currentHp).toBe(140);
    expect(messages.some((m) => m.includes('hurt by SPIKES!'))).toBe(true);
  });
});

describe('Task 184: Immediate confusion berry cure & Berserk Gene', () => {
  const CONFUSION_BERRIES = ['bitter-berry', 'miracleberry'] as const;
  const CONFUSION_MOVES = ['confuseray', 'supersonic', 'sweetkiss', 'swagger'] as const;

  it.each(
    CONFUSION_BERRIES.flatMap((berry) =>
      CONFUSION_MOVES.map((move) => ({ berry, move }))
    )
  )(
    'immediately consumes $berry when hit by $move',
    ({ berry, move }) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.0); // ensure Supersonic/Sweet Kiss hit
      const player = mon('gengar', 40, [move], { speed: 120, maxHp: 250 });
      const foe = mon('snorlax', 40, ['tailwhip'], { speed: 20, maxHp: 250, heldItem: berry });
      const bsm = new BattleStateMachine(player, foe);

      const res = bsm.executeRound({ type: 'FIGHT', moveId: move });
      expect(getVolatile(bsm.volatiles, foe.uid).confusionTurns).toBe(0);
      expect(foe.heldItem).toBeUndefined();
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('rid') && e.text.includes('confusion'))).toBe(true);
    }
  );

  it('activates Berserk Gene on turn start: consumes item, raises Atk +2, confuses for 2..5 turns', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const player = mon('mewtwo', 70, ['tailwhip'], { speed: 120, maxHp: 300, heldItem: 'berserk-gene' });
    const foe = mon('snorlax', 40, ['tailwhip'], { speed: 20, maxHp: 300 });
    const bsm = new BattleStateMachine(player, foe);
    bsm.rng = () => 0.5; // 2 + floor(0.5 * 4) = 4 turns

    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'tailwhip' });
    expect(player.heldItem).toBeUndefined();
    expect(player.statStages!.atk).toBe(2);
    // Decremented by 1 during player's move turn check -> 3 remaining (never 256!)
    const conf = getVolatile(bsm.volatiles, player.uid).confusionTurns;
    expect(conf).toBeGreaterThanOrEqual(1);
    expect(conf).toBeLessThanOrEqual(4);
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('BERSERK GENE activated!'))).toBe(true);
    expect(res.events.some((e) => e.type === 'STAT_CHANGE' && e.stat === 'atk' && e.stages === 2)).toBe(true);
  });

  it('triggers Berserk Gene through BattleSessionController FIGHT menu on the first turn', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const player = mon('mewtwo', 70, ['tailwhip'], { speed: 120, maxHp: 300, heldItem: 'berserk-gene' });
    const foe = mon('snorlax', 40, ['tailwhip'], { speed: 20, maxHp: 300 });

    await BattleSessionController.runBattleSession(makeCtx([player]), foe, {});
    await clickMove(0);

    expect(player.heldItem).toBeUndefined();
    expect(player.statStages!.atk).toBe(2);
    expect(messages.some((m) => m.includes('BERSERK GENE activated!'))).toBe(true);
  });
});
