import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { ExpShareMode, PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

// Original: engine/battle/core.asm GiveExperiencePoints. Every party member sent out against a foe
// (wBattleParticipantsNotFainted) shares that foe's EXP, its base EXP divided by the participant count
// (.EvenlyDivideExpAmongParticipants, which divides wEnemyMonBaseStats..wEnemyMonEnd: stats, catch rate, base EXP).
// A member that fainted before the KO loses its bit (UpdateFaintedPlayerMon) and gets nothing.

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
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    (battleHUD as any).actionMenu.style.display = 'none';
    messages.push(text);
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

/**
 * One step per action-menu turn: 'attack' uses move 0; 'finish' first sets the foe to 1 HP so the
 * attack knocks it out; a number switches to that party index through POKéMON -> party menu.
 */
type Step = 'attack' | 'finish' | number;

interface Scenario {
  name: string;
  wild: boolean;
  /** Foe's move: 'splash' does no damage; 'tackle' knocks out a 1-HP party member. */
  foeMove: 'splash' | 'tackle';
  /** Party indexes sent out against the foe, the first being the lead. */
  participants: number[];
  /** Party indexes that fault before the KO (given 1 HP at the start). */
  fainted: number[];
  plan: Step[];
}

const SCENARIOS: Scenario[] = [
  { name: 'one participant (trainer)', wild: false, foeMove: 'splash', participants: [0], fainted: [], plan: ['finish'] },
  { name: 'two participants (trainer)', wild: false, foeMove: 'splash', participants: [0, 1], fainted: [], plan: ['attack', 1, 'finish'] },
  {
    name: 'six participants (trainer)',
    wild: false,
    foeMove: 'splash',
    participants: [0, 1, 2, 3, 4, 5],
    fainted: [],
    plan: ['attack', 1, 2, 3, 4, 5, 'finish'],
  },
  { name: 'a participant fainted before the KO (trainer)', wild: false, foeMove: 'tackle', participants: [0, 1], fainted: [0], plan: ['attack', 'finish'] },
  { name: 'two participants (wild)', wild: true, foeMove: 'splash', participants: [0, 1], fainted: [], plan: ['attack', 1, 'finish'] },
  { name: 'a participant fainted before the KO (wild)', wild: true, foeMove: 'tackle', participants: [0, 1], fainted: [0], plan: ['attack', 'finish'] },
];
const MODES: ExpShareMode[] = ['OFF', 'ALL', 'CAPPED'];

async function play(s: Scenario, mode: ExpShareMode) {
  const party = [0, 1, 2, 3, 4, 5].map(() => {
    const p = PokemonFactory.create('rattata', 5, ['tackle']);
    p.exp = 125;
    return p;
  });
  for (const i of s.fainted) party[i].currentHp = 1;
  const foe = PokemonFactory.create('magikarp', 10, [s.foeMove]);
  const team = [foe];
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
    gameOptions: { expShare: mode },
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
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
    ...(s.wild ? {} : { isTrainer: true, trainerName: 'RIVAL', trainerTeam: team }),
    onBattleEnd: done,
  });

  const hud = battleHUD as any;
  const plan = [...s.plan];
  for (let i = 0; i < 300 && !done.mock.calls.length; i++) {
    const modal = hud.container.querySelector('#move-learn-modal');
    if (modal) {
      modal.querySelector('#forget-slot-btn-0')!.click();
    } else if (hud.partyMenu.style.display === 'grid') {
      // Forced replacement: the first member that is still standing
      const next = party.find((p) => p.currentHp > 0)!;
      (hud.partyMenu.children[party.indexOf(next)] as MockElement).click();
    } else if (hud.actionMenu.style.display === 'grid') {
      const step: Step = plan.length > 0 ? plan.shift()! : 'finish';
      if (typeof step === 'number') {
        (hud.rootElement.querySelector('#btn-pokemon') as MockElement).click();
        (hud.partyMenu.children[step] as MockElement).click();
      } else {
        if (step === 'finish') foe.currentHp = 1;
        (hud.rootElement.querySelector('#btn-fight') as MockElement).click();
        (hud.rootElement.querySelector('#move-btn-0') as MockElement).click();
      }
    }
    await tick();
  }
  expect(done, messages.slice(-6).join(' | ')).toHaveBeenCalled();
  expect(done.mock.calls[0][0].winner).toBe('PLAYER');
  return { party, foe };
}

describe('EXP for a fainted foe is split among every participant (engine/battle/core.asm GiveExperiencePoints)', () => {
  for (const s of SCENARIOS) {
    for (const mode of MODES) {
      it(`${s.name}, Exp. Share ${mode}`, async () => {
        const startExp = [0, 1, 2, 3, 4, 5].map(() => 125);
        const { party, foe } = await play(s, mode);
        const total = PokemonFactory.calculateExpGain(foe, !s.wild);
        const alive = s.participants.filter((i) => !s.fainted.includes(i));
        const divisor = Math.max(1, alive.length);

        const gained = party.map((p, i) => (p.exp ?? 0) - startExp[i]);
        const expected = party.map((_, i) => {
          if (s.fainted.includes(i)) return 0;
          if (s.participants.includes(i)) return Math.max(1, Math.floor(total / divisor));
          // Exp. Share (bench, not taking part): half, as before; nothing when Exp. Share is off
          return mode === 'OFF' ? 0 : Math.max(1, Math.floor(total * 0.5));
        });
        expect(gained).toEqual(expected);

        // One "gained" line per participant still standing (bench members get the summary line instead)
        expect(messages.filter((m) => / gained \d+ EXP/.test(m))).toHaveLength(alive.length);
      });
    }
  }
});
