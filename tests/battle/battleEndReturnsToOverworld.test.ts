import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleSessionDebug } from '../../src/battle/state/BattleSessionDebug';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

// Live run, Route 30 (2026-12-26): the game stayed in state BATTLE on a blank screen. Whatever way a battle
// ends (win, level-up, move to learn, evolution, catch, run, blackout, faint-switch) the player must be
// back in the overworld with the battle screen gone, and an exception inside the battle flow must never
// strand the game in BATTLE.

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  vi.spyOn(battleHUD, 'slideInHealthCard').mockImplementation(() => {});
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async () => {
    (battleHUD as any).actionMenu.style.display = 'none';
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

type Outcome = 'win' | 'levelUp' | 'learnMove' | 'evolve' | 'catch' | 'run' | 'lose' | 'faintSwitch';
type Action = 'attack' | 'finish' | 'run' | 'ball';

interface Scenario {
  outcome: Outcome;
  wild: boolean;
  /** Fault to inject: makes a renderer animation or the HUD throw mid-battle. */
  fault?: 'animateAttack' | 'startBattle' | 'showMessage';
}

const OUTCOMES: Outcome[] = ['win', 'levelUp', 'learnMove', 'evolve', 'catch', 'run', 'lose', 'faintSwitch'];
const SCENARIOS: Scenario[] = [];
for (const wild of [true, false]) {
  for (const outcome of OUTCOMES) {
    // A trainer cannot be caught, and there is no running from one
    if (!wild && (outcome === 'catch' || outcome === 'run')) continue;
    SCENARIOS.push({ outcome, wild });
  }
}

function buildParty(outcome: Outcome): PokemonInstance[] {
  const lead = PokemonFactory.create('rattata', outcome === 'evolve' ? 19 : 5, ['tackle']);
  lead.exp = (lead.level + 1) ** 3 - 1; // Rattata grows medium fast: one point short of the next level
  if (outcome === 'learnMove') {
    // Four moves already known: whatever it learns asks which move to forget
    lead.moves = ['tackle', 'tail-whip', 'quick-attack', 'hyper-fang'].map((id) => PokemonFactory.create('rattata', 5, [id]).moves[0]);
    lead.level = 5;
  }
  const party = [lead];
  if (outcome === 'faintSwitch') {
    lead.currentHp = 1;
    party.push(PokemonFactory.create('rattata', 20, ['tackle']));
  }
  if (outcome === 'lose') lead.currentHp = 1;
  return party;
}

async function play(s: Scenario) {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const party = buildParty(s.outcome);
  const foeLevel = ['levelUp', 'learnMove', 'evolve'].includes(s.outcome) ? 30 : 10;
  const foeMove = s.outcome === 'lose' || s.outcome === 'faintSwitch' ? 'tackle' : 'splash';
  const foe = PokemonFactory.create('magikarp', foeLevel, [foeMove]);
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  let state = 'OVERWORLD';
  const states: string[] = [];
  const endBattle = vi.fn();
  const respawn = vi.fn(async () => { state = 'OVERWORLD'; });
  const done = vi.fn();
  const evolutions: string[] = [];
  const throwing = vi.fn(async () => { throw new Error('injected battle fault'); });
  const ctx = {
    setGameState: (g: string) => { state = g; states.push(g); },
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
      setSpeedMultiplier: noop, startBattle: s.fault === 'startBattle' ? throwing : anim,
      animateAttack: s.fault === 'animateAttack' ? throwing : anim,
      animateDamage: anim, animateFaint: anim, animateStatChange: anim, animateSendOutNextPokemon: anim,
      animateSwitchPlayerPokemon: anim, animateThrowBall: vi.fn(async () => ({})), animateShake: anim, endBattle,
    },
    inventory: { money: 500, items: {}, balls: { 'poke-ball': 20 }, badges: ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'], berries: {} },
    gameClock: new GameClock(),
    gameOptions: { expShare: 'OFF' },
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => ({ id: 'route_30' }) },
    boxManager: { deposit: vi.fn(), flatten: () => [], getBox: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    healPlayerParty: noop,
    respawnAtLastPokecenter: respawn,
    playEvolutionScene: vi.fn(async (_p: PokemonInstance, to: string) => { evolutions.push(to); return { evolved: true, targetSpecies: to }; }),
    openMoveReplacementModal: vi.fn(async () => null),
  };
  if (s.fault === 'showMessage') {
    let calls = 0;
    vi.spyOn(battleHUD, 'showMessage').mockImplementation(async () => {
      if (++calls === 3) throw new Error('injected battle fault');
    });
  }
  const enemyTeam = [foe];
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
    ...(s.wild ? {} : { isTrainer: true, trainerName: 'RIVAL', trainerTeam: enemyTeam }),
    onBattleEnd: done,
  });

  const hud = battleHUD as any;
  const fightOnce = (finish: boolean) => {
    if (finish) foe.currentHp = 1;
    (hud.rootElement.querySelector('#btn-fight') as MockElement).click();
    (hud.rootElement.querySelector('#move-btn-0') as MockElement).click();
  };
  for (let i = 0; i < 300 && !done.mock.calls.length; i++) {
    const modal = hud.container.querySelector('#move-learn-modal');
    if (modal) {
      modal.querySelector('#forget-slot-btn-0')!.click();
    } else if (hud.partyMenu.style.display === 'grid') {
      const next = party.find((p) => p.currentHp > 0)!;
      (hud.partyMenu.children[party.indexOf(next)] as MockElement).click();
    } else if (hud.actionMenu.style.display === 'grid') {
      if (s.outcome === 'run') {
        (hud.rootElement.querySelector('#btn-run') as MockElement).click();
      } else if (s.outcome === 'catch') {
        foe.currentHp = 1;
        (hud.rootElement.querySelector('#btn-bag') as MockElement).click();
        // Open the BALLS tab, then press the first Poké Ball button
        const find = (cls: string): MockElement | undefined => {
          const stack: MockElement[] = [hud.bagMenu];
          while (stack.length) {
            const el = stack.pop()!;
            if (el.className === cls) return el;
            stack.push(...((el.children ?? []) as MockElement[]));
          }
          return undefined;
        };
        find('battle-bag-tab-balls')?.click();
        find('battle-bag-ball-btn')?.click();
      } else if (s.outcome === 'lose' || s.outcome === 'faintSwitch') {
        fightOnce(false);
        if (s.outcome === 'faintSwitch' && party[0].currentHp <= 0 && party[1].currentHp > 0) foe.currentHp = 1;
      } else {
        fightOnce(true);
      }
    }
    await tick();
  }
  return { state, states, endBattle, done, evolutions, respawn, party, foe };
}

describe('every way a battle ends returns the player to the overworld', () => {
  for (const s of SCENARIOS) {
    it(`${s.wild ? 'wild' : 'trainer'} battle: ${s.outcome}`, async () => {
      const r = await play(s);
      const trace = `${r.states.join('>')} lastMessages=${BattleSessionDebug.get().lastMessages.join(' | ')}`;
      expect(r.done, trace).toHaveBeenCalled();
      expect(r.state, trace).toBe('OVERWORLD');
      expect(r.states[0]).toBe('BATTLE');
      expect(r.endBattle).toHaveBeenCalled();
      // The battle DOM is gone: no battle UI element is left on screen
      expect((battleHUD as any).rootElement.style.display).toBe('none');
      expect(BattleSessionDebug.get().active).toBe(false);
      if (['levelUp', 'learnMove', 'evolve'].includes(s.outcome)) expect(r.party[0].level, trace).toBeGreaterThan(s.outcome === 'evolve' ? 19 : 5);
      if (s.outcome === 'evolve') {
        expect(r.party[0].level, trace).toBeGreaterThanOrEqual(20);
        expect(r.evolutions, `${r.party[0].speciesId} L${r.party[0].level}`).toEqual(['raticate']);
      }
      if (s.outcome === 'lose') expect(r.respawn).toHaveBeenCalled();
      if (s.outcome === 'catch') expect(r.done.mock.calls[0][0].caught).toBe(true);
    });
  }
});

describe('an exception inside a battle never strands the game in BATTLE', () => {
  for (const fault of ['animateAttack', 'startBattle', 'showMessage'] as const) {
    for (const wild of [true, false]) {
      it(`${wild ? 'wild' : 'trainer'} battle, ${fault} throws`, async () => {
        const r = await play({ outcome: 'win', wild, fault });
        expect(r.state).toBe('OVERWORLD');
        expect(r.endBattle).toHaveBeenCalled();
        expect(r.done).toHaveBeenCalled();
        expect((battleHUD as any).rootElement.style.display).toBe('none');
        expect(BattleSessionDebug.get().active).toBe(false);
        expect(BattleSessionDebug.get().lastError).toContain('injected battle fault');
      });
    }
  }
});
