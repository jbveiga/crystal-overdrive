import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleController } from '../../src/battle/BattleController';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { buildRivalTeam } from '../../src/battle/RivalTeams';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import { createNpcsByMap } from '../../src/world/npcData';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { BaseStats, ExpShareMode, PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const CORE = fs.readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__core.asm'), 'utf8');

/** Every trainer on every map who carries two or more Pokémon. */
const MULTI_TRAINERS = Object.values(createNpcsByMap())
  .flat()
  .filter((npc: any) => (npc.trainerTeam?.length ?? 0) > 1);

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let messages: string[];

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  vi.spyOn(battleHUD, 'slideInHealthCard').mockImplementation(() => {});
  messages = [];
  // As the real one, a message hides the menus; only its typing delay is skipped.
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    (battleHUD as any).actionMenu.style.display = 'none';
    messages.push(text);
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

interface Setup {
  mode?: ExpShareMode;
  /** Move slot to click on a given turn (0-based). */
  slot?: (turn: number) => number;
  /** Which party member to click when the forced switch menu opens. */
  replacement?: PokemonInstance;
  onTurn?: (turn: number) => void;
  /** A wild battle against `team[0]` instead of a trainer. */
  wild?: boolean;
}

/** Plays a trainer battle to its end through the FIGHT, move, party and forget-move buttons. */
async function battle(party: PokemonInstance[], team: PokemonInstance[], setup: Setup = {}) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  const done = vi.fn();
  const ctx = {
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
      setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
      animateFaint: anim, animateStatChange: anim, animateSendOutNextPokemon: anim,
      animateSwitchPlayerPokemon: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
    gameClock: new GameClock(),
    gameOptions: { expShare: setup.mode ?? 'ALL' },
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    respawnAtLastPokecenter: vi.fn(async () => {}),
    playEvolutionScene: vi.fn(async (_p: PokemonInstance, to: string) => ({ evolved: true, targetSpecies: to })),
    openMoveReplacementModal: vi.fn(async () => null),
  };
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, team[0], {
    ...(setup.wild ? {} : { isTrainer: true, trainerName: 'RIVAL', trainerTeam: team }),
    onBattleEnd: done,
  });
  const hud = battleHUD as any;
  let turn = 0;
  for (let i = 0; i < 200 && !done.mock.calls.length; i++) {
    const modal = hud.container.querySelector('#move-learn-modal');
    if (modal) modal.querySelector('#forget-slot-btn-0')!.click();
    else if (hud.partyMenu.style.display === 'grid') {
      const button = [...hud.partyMenu.children].find((b: any) => b.innerHTML.includes(setup.replacement!.nickname));
      (button as any).click();
    } else if (hud.actionMenu.style.display === 'grid') {
      setup.onTurn?.(turn);
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector(`#move-btn-${setup.slot?.(turn) ?? 0}`).click();
      turn++;
    }
    await tick();
  }
  expect(done, messages.slice(-6).join(' | ')).toHaveBeenCalled();
  return { ctx, winner: done.mock.calls[0][0].winner as string };
}

/** The original keeps five: one Special covers both special stats. */
const KEYS: Array<keyof BaseStats> = ['hp', 'attack', 'defense', 'spAttack', 'speed'];
const statExpOf = (p: PokemonInstance) => KEYS.map((k) => p.statExp?.[k] ?? 0);
/** Stat experience from the given foes; a benched Exp. Share holder gets half of each. */
const statSum = (foes: PokemonInstance[], divisor = 1) =>
  KEYS.map((k) => foes.reduce((sum, f) => sum + Math.floor(f.baseStats[k] / divisor), 0));
const expSum = (foes: PokemonInstance[], share = 1) =>
  foes.reduce((sum, f) => sum + Math.max(1, Math.floor(PokemonFactory.calculateExpGain(f, true) * share)), 0);

const make = (species: string, level: number, moves: string[]) => PokemonFactory.create(species, level, moves);
/** A foe that one hit knocks out and that does nothing. */
const weak = (species = 'magikarp', level = 10) => {
  const foe = make(species, level, ['splash']);
  foe.currentHp = 1;
  return foe;
};
const nearLevelUp = (p: PokemonInstance) => {
  p.exp = Math.pow(p.level + 1, 3) - 1;
  return p;
};
const at = (text: string | RegExp, from = 0) =>
  messages.findIndex((m, i) => i >= from && (typeof text === 'string' ? m.includes(text) : text.test(m)));

describe('experience as each trainer Pokémon faints', () => {
  it('has the original award inside the enemy faint routine, before the trainer sends out', () => {
    const faint = CORE.slice(CORE.indexOf('\nHandleEnemyMonFaint:'), CORE.indexOf('\nDoubleSwitch:'));
    expect(faint.indexOf('call UpdateBattleStateAndExperienceAfterEnemyFaint')).toBeGreaterThan(0);
    expect(faint.indexOf('call HandleEnemySwitch')).toBeGreaterThan(faint.indexOf('AfterEnemyFaint'));
  });

  it('pays every multi-Pokémon trainer on the maps foe by foe', async () => {
    expect(MULTI_TRAINERS.length).toBeGreaterThan(40);
    const rivals = (['burned_tower', 'goldenrod_underground', 'victory_road', 'mt_moon'] as const).flatMap((stage) =>
      (['chikorita', 'cyndaquil', 'totodile'] as const).map(
        (starter) => [`rival ${stage} ${starter}`, () => buildRivalTeam(stage, starter)] as const
      )
    );
    const trainers = MULTI_TRAINERS.map(
      (npc: any) => [npc.id as string, () => BattleController.buildTrainerTeamInstances(npc)] as const
    );
    for (const [id, build] of [...trainers, ...rivals]) {
      messages = [];
      const team = build();
      const npc = { id };
      for (const foe of team) {
        foe.currentHp = 1;
        foe.heldItem = undefined;
        foe.moves = [{ moveId: 'splash', currentPp: 40, maxPp: 40 }];
      }
      const lead = make('mew', 100, ['darkpulse']);
      const bench = make('mew', 100, ['darkpulse']);
      const startExp = [lead.exp!, bench.exp!];
      const { winner } = await battle([lead, bench], team);

      expect(winner, npc.id).toBe('PLAYER');
      expect(statExpOf(lead), npc.id).toEqual(statSum(team));
      expect(statExpOf(bench), npc.id).toEqual(statSum(team, 2));
      expect([lead.exp! - startExp[0], bench.exp! - startExp[1]], npc.id).toEqual([expSum(team), expSum(team, 0.5)]);
      // Each foe: faint, the lead's award, the bench summary, and only then the next send-out.
      let cursor = 0;
      for (const [i, foe] of team.entries()) {
        const faint = at(`${foe.nickname} fainted!`, cursor);
        const award = at(`gained ${expSum([foe])} EXP`, faint);
        const benched = at('rest of your party', award);
        const next = at(i < team.length - 1 ? 'sent out' : 'You defeated', benched);
        expect([faint >= cursor, award > faint, benched > award, next > benched], `${npc.id} #${i}`).toEqual([
          true, true, true, true,
        ]);
        expect(messages.slice(faint, next).filter((m) => m.includes(' gained ')), npc.id).toHaveLength(1);
        cursor = next;
      }
    }
  }, 60_000);

  it.each(['OFF', 'ALL', 'CAPPED'] as ExpShareMode[])('keeps Exp. Share %s for every foe', async (mode) => {
    const team = [weak('magikarp'), weak('geodude'), weak('oddish')];
    const lead = make('mew', 20, ['darkpulse']); // above the 0-badge cap of 15
    const bench = make('pidgey', 5, ['tackle']);
    const start = [lead.exp!, bench.exp!];
    await battle([lead, bench], team, { mode });
    expect(lead.exp! - start[0]).toBe(mode === 'CAPPED' ? 3 : expSum(team));
    expect(bench.exp! - start[1]).toBe(mode === 'OFF' ? 0 : expSum(team, 0.5));
    expect(statExpOf(lead)).toEqual(statSum(team));
    expect(statExpOf(bench)).toEqual(mode === 'OFF' ? KEYS.map(() => 0) : statSum(team, 2));
  });

  it('levels up and teaches the move before the next foe, ready to use on the next turn', async () => {
    const lead = nearLevelUp(make('cyndaquil', 5, ['darkpulse']));
    const seen: Array<[number, string[]]> = [];
    await battle([lead], [weak(), weak()], { onTurn: () => seen.push([lead.level, lead.moves.map((m) => m.moveId)]) });
    expect(seen[0]).toEqual([5, ['darkpulse']]);
    expect(seen[1][0]).toBeGreaterThanOrEqual(6);
    expect(seen[1][1]).toContain('smokescreen');
    expect(at(/learned smokescreen/i)).toBeGreaterThan(-1);
    expect(at(/learned smokescreen/i)).toBeLessThan(at('sent out', at('grew to Lv.')));
  });

  it('asks which move to forget in the middle of the battle', async () => {
    const lead = nearLevelUp(make('cyndaquil', 5, ['darkpulse', 'tackle', 'leer', 'cut']));
    await battle([lead], [weak(), weak()], { slot: (turn) => (turn ? 1 : 0), onTurn: (turn) => {
      if (turn === 1) expect(lead.moves[0].moveId).toBe('smokescreen');
    } });
    expect(at('forgot Dark Pulse')).toBeLessThan(at('sent out', at('grew to Lv.')));
  });

  it('keeps what was earned when the battle is then lost, without evolving', async () => {
    const lead = nearLevelUp(make('caterpie', 6, ['darkpulse']));
    lead.currentHp = 1;
    const first = weak();
    const { ctx, winner } = await battle([lead], [first, make('snorlax', 90, ['swift'])]);
    expect(winner).toBe('ENEMY');
    expect(lead.level).toBeGreaterThanOrEqual(7);
    expect(statExpOf(lead)).toEqual(statSum([first]));
    expect(ctx.playEvolutionScene).not.toHaveBeenCalled();
  });

  it('evolves after the battle a Pokémon that levelled up and fainted afterwards', async () => {
    const lead = nearLevelUp(make('caterpie', 6, ['darkpulse']));
    const bench = make('mew', 100, ['darkpulse']);
    const foe = make('snorlax', 90, ['swift']);
    const { ctx, winner } = await battle([lead, bench], [weak(), foe], {
      replacement: bench,
      onTurn: (turn) => {
        if (turn === 1) lead.currentHp = 1;
        if (turn === 2) foe.currentHp = 1;
      },
    });
    expect(winner).toBe('PLAYER');
    expect(lead.currentHp).toBe(0);
    expect(ctx.playEvolutionScene).toHaveBeenCalledWith(lead, 'metapod');
    expect(lead.speciesId).toBe('metapod');
  });

  it('pays for a foe knocked out by Spikes as it comes in', async () => {
    const team = [weak('geodude'), weak('sandshrew'), weak('cubone')];
    team[0].currentHp = team[0].stats.hp;
    const lead = make('mew', 100, ['spikes', 'darkpulse']);
    const { winner } = await battle([lead], team, { slot: (turn) => (turn ? 1 : 0) });
    expect(winner).toBe('PLAYER');
    expect(statExpOf(lead)).toEqual(statSum(team));
    expect(messages.filter((m) => m.includes(' gained '))).toHaveLength(3);
  });

  describe('when both sides go down at once (HandlePlayerMonFaint)', () => {
    it('lets the player choose first, then sends the next foe', async () => {
      const lead = make('electrode', 100, ['explosion']);
      const bench = make('mew', 100, ['darkpulse']);
      const team = [weak(), weak('geodude')];
      const { winner } = await battle([lead, bench], team, { replacement: bench });
      expect(winner).toBe('PLAYER');
      expect(at('Go! Mew!')).toBeLessThan(at('sent out Geodude'));
      // The fainted lead earns nothing; the bench is paid for both foes.
      expect(statExpOf(lead)).toEqual(KEYS.map(() => 0));
      expect(statExpOf(bench)).toEqual(KEYS.map((_, i) => statSum([team[0]], 2)[i] + statSum([team[1]])[i]));
    });

    it('is a win when it was the last foe and a Pokémon is left', async () => {
      const lead = make('electrode', 100, ['explosion']);
      const bench = make('mew', 50, ['darkpulse']);
      const team = [weak()];
      const { winner, ctx } = await battle([lead, bench], team);
      expect(winner).toBe('PLAYER');
      expect(statExpOf(bench)).toEqual(statSum(team, 2));
      expect(at('You defeated')).toBeGreaterThan(-1);
      expect(ctx.respawnAtLastPokecenter).not.toHaveBeenCalled();
    });

    it('ends a wild battle as a win, with the award', async () => {
      const bench = make('mew', 50, ['darkpulse']);
      const wild = weak();
      const { winner } = await battle([make('electrode', 100, ['explosion']), bench], [wild], { wild: true });
      expect(winner).toBe('PLAYER');
      expect(statExpOf(bench)).toEqual(statSum([wild], 2));
    });

    it('is a loss with no Pokémon left', async () => {
      const { winner, ctx } = await battle([make('electrode', 100, ['explosion'])], [weak()]);
      expect(winner).toBe('ENEMY');
      expect(at(' gained ')).toBe(-1);
      expect(ctx.respawnAtLastPokecenter).toHaveBeenCalled();
    });
  });
});
