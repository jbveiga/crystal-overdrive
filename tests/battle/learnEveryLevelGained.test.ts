import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const EVOS_ATTACKS = fs
  .readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__pokemon__evos_attacks.asm'), 'utf8')
  .split(/^(?=\w+EvosAttacks:)/m)
  .slice(1);
const speciesOf = (block: string) =>
  Dex.species.get(block.slice(0, block.indexOf('EvosAttacks:')).replace(/_/g, '')).id;

/** Every EVOLVE_LEVEL and EVOLVE_STAT entry: [species, evolution, level]. */
const LEVEL_EVOLUTIONS = EVOS_ATTACKS.flatMap((block) =>
  [...block.matchAll(/^\s*db EVOLVE_(?:LEVEL|STAT), (\d+), (?:ATK_\w+, )?(\w+)/gm)].map(
    ([, level, to]) => [speciesOf(block), Dex.species.get(to.replace(/_/g, '')).id, Number(level)] as const
  )
);

/** The original's learnsets, read straight from the asm. */
const ORIGINAL = new Map<string, Array<[number, string]>>(
  EVOS_ATTACKS.map((block) => {
    const moveLines = block.split(/^\s*db 0\b.*$/m)[1];
    const learnset = [...moveLines.matchAll(/^\s*db (\d+), (\w+)/gm)].map(([, level, name]): [number, string] => [
      Number(level),
      Dex.moves.get(name === 'PSYCHIC_M' ? 'psychic' : name === 'VICEGRIP' ? 'visegrip' : name.replace(/_/g, '')).id,
    ]);
    return [speciesOf(block), learnset];
  })
);

/** The moves of levels from+1..from+3, level by level, in the asm's order. */
const gained = (id: string, from: number) =>
  [1, 2, 3].flatMap((step) => ORIGINAL.get(id)!.filter(([at]) => at === from + step).map(([, move]) => move));

/** The starting level whose three gained levels teach the most (latest such window on a tie). */
function bestWindow(id: string): number {
  let best = 1;
  for (let from = 2; from <= 97; from++) {
    if (gained(id, from).length >= gained(id, best).length && gained(id, from).length > 0) best = from;
  }
  return best;
}

const FILLER = 'shadowball';
const moveIds = (p: PokemonInstance) => p.moves.map((m) => m.moveId);
const moveName = (id: string) => PokemonFactory.getMoveData(id).name;
const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let messages: string[];

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  messages = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => void messages.push(text));
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

/**
 * Wins a real battle from the FIGHT menu with `lead` one EXP short of three levels above its own.
 * `onPrompt` answers each "forget a move?" dialog by clicking it.
 */
async function winThreeLevels(lead: PokemonInstance, onPrompt?: (modal: MockElement) => void, party = [lead], evolveTo?: string) {
  const from = lead.level;
  lead.exp = Math.pow(from + 3, 3) - 1;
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
      animateFaint: anim, animateStatChange: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
    gameClock: new GameClock(),
    gameOptions: { expShare: 'ALL' },
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    playEvolutionScene: vi.fn(async () => ({ evolved: Boolean(evolveTo), targetSpecies: evolveTo })),
    openMoveReplacementModal: vi.fn(async () => null),
  };
  const foe = PokemonFactory.create('magikarp', 2, ['splash']);
  foe.currentHp = 1;
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, { onBattleEnd: done });
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector('#move-btn-0').click();
  for (let i = 0; i < 80 && !done.mock.calls.length; i++) {
    await tick();
    // The dialog is attached to the HUD's container, beside the battle root.
    const modal = (battleHUD as any).container.querySelector('#move-learn-modal');
    if (modal) onPrompt?.(modal);
  }
  expect(done, lead.speciesId).toHaveBeenCalled();
  expect(lead.level, lead.speciesId).toBe(from + 3);
}

const learnedMessages = () => messages.filter((m) => m.startsWith('✨') && m.includes(' learned '));

describe('a battle award that gains three levels', () => {
  it('teaches the moves of all three levels, in order, to all 251 species', async () => {
    expect(ORIGINAL.size).toBe(251);
    let severalLevels = 0;
    for (const id of ORIGINAL.keys()) {
      const from = bestWindow(id);
      const lead = PokemonFactory.create(id, from, [FILLER]);
      const want = [...new Set(gained(id, from))];
      expect(want.length, id).toBeLessThanOrEqual(3);
      messages = [];
      await winThreeLevels(lead);
      expect(moveIds(lead), `${id} from Lv${from}`).toEqual([FILLER, ...want]);
      expect(learnedMessages(), id).toEqual(want.map((m) => `✨ ${lead.nickname} learned ${moveName(m)}!`));
      const levels = new Set(ORIGINAL.get(id)!.map(([at]) => at).filter((at) => at > from && at <= from + 3));
      if (levels.size > 1) severalLevels++;
    }
    // Species whose window has two or more learn levels are the ones that prove the order.
    expect(severalLevels).toBe(16);
  }, 30_000);

  it('asks which move to forget for each level in turn, on the real dialog', async () => {
    const id = [...ORIGINAL.keys()].find((s) => gained(s, bestWindow(s)).length === 3)!;
    const from = bestWindow(id);
    const lead = PokemonFactory.create(id, from, ['shadowball', 'surf', 'earthquake', 'icebeam']);
    const asked: string[] = [];
    let slot = 0;
    await winThreeLevels(lead, (modal) => {
      asked.push((modal as any).innerHTML.match(/wants to learn <strong>([^<]+)</)![1]);
      modal.querySelector(`#forget-slot-btn-${slot++}`)!.click();
    });
    const want = gained(id, from);
    expect(asked).toEqual(want.map(moveName));
    expect(moveIds(lead)).toEqual([...want, 'icebeam']);
  });

  it('evolves every level evolution when the award jumps past its level', async () => {
    // evolve.asm takes any level at or above the one listed in evos_attacks.asm.
    expect(LEVEL_EVOLUTIONS).toHaveLength(86);
    for (const [from, to, level] of LEVEL_EVOLUTIONS) {
      const lead = PokemonFactory.create(from, level - 2, [FILLER]);
      if (from === 'tyrogue') {
        lead.baseStats.attack = to === 'hitmonlee' ? 200 : to === 'hitmonchan' ? 10 : 35;
        lead.baseStats.defense = to === 'hitmonlee' ? 10 : to === 'hitmonchan' ? 200 : 35;
      }
      await winThreeLevels(lead, undefined, [lead], to);
      expect(lead.speciesId, `${from} Lv${level - 2} -> ${level + 1}`).toBe(to);
    }
  });

  it('teaches a benched party member every level gained too', async () => {
    const id = [...ORIGINAL.keys()].find((s) => gained(s, bestWindow(s)).length === 3)!;
    const from = bestWindow(id);
    const active = PokemonFactory.create('cyndaquil', 50, [FILLER]);
    const bench = PokemonFactory.create(id, from, [FILLER]);
    bench.exp = Math.pow(from + 3, 3) - 1;
    const activeLevel = active.level;
    active.exp = Math.pow(activeLevel + 3, 3) - 1;
    await winThreeLevels(active, undefined, [active, bench]);
    expect(bench.level).toBe(from + 3);
    expect(moveIds(bench)).toEqual([FILLER, ...gained(id, from)]);
  });
});
