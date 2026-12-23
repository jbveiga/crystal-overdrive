/**
 * Double battles (a game extra) follow the singles turn rules. Everything is played with clicks on the
 * real BattleHUD through BattleSessionController.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRAINER_CLASS_ATTRIBUTES } from '../../src/battle/ai';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { STADIUM_CHALLENGERS, StadiumArenaManager } from '../../src/battle/StadiumArenaManager';
import { SPREAD_MOVE_IDS } from '../../src/battle/state/BattleMoveAndItemExecutor';
import { FORCE_SWITCH_MOVE_IDS } from '../../src/battle/state/ForceSwitchAndTeleportMoves';
import { JUMP_KICK_MOVE_IDS, SELF_KO_MOVE_IDS } from '../../src/battle/state/SpecialOutcomeMoves';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let root: MockElement;
let messages: string[];
let menus: number;
let ended: string | null;
let fainted: string[];
let random: number;

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  root = (battleHUD as any).rootElement;
  messages = [];
  fainted = [];
  menus = 0;
  ended = null;
  random = 0.5;
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    messages.push(text);
  });
  const show = battleHUD.showActionMenu.bind(battleHUD);
  vi.spyOn(battleHUD, 'showActionMenu').mockImplementation(() => {
    menus++;
    show();
  });
  const round = BattleStateMachine.prototype.executeRound;
  vi.spyOn(BattleStateMachine.prototype, 'executeRound').mockImplementation(function (this: BattleStateMachine, action) {
    const res = round.call(this, action);
    for (const e of res.events) if (e.type === 'FAINT') fainted.push(e.targetId);
    return res;
  });
  vi.spyOn(Math, 'random').mockImplementation(() => random);
});
afterEach(() => vi.restoreAllMocks());

/** A sturdy, uniquely named Pokémon. */
function mon(name: string, moves: string[], speed = 100, species = 'snorlax'): PokemonInstance {
  const p = PokemonFactory.create(species, 50, moves);
  p.nickname = name;
  p.stats.hp = 999;
  p.currentHp = 999;
  p.stats.speed = speed;
  return p;
}
const idle = (name: string, speed = 10) => mon(name, ['splash'], speed);

interface Setup {
  lead: PokemonInstance;
  partner: PokemonInstance;
  bench?: PokemonInstance[];
  foe: PokemonInstance;
  foePartner: PokemonInstance;
  foeBench?: PokemonInstance[];
}

async function run(party: PokemonInstance[], foe: PokemonInstance, options: TriggerBattleOptions) {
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
    playerParty: party,
    playerBox: [],
    battleHUD,
    battleRenderer: {
      setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
      animateFaint: anim, animateStatChange: anim, animateSwitchPlayerPokemon: anim,
      animateSendOutNextPokemon: anim, endBattle: noop,
    },
    inventory: { money: 0, items: { potion: 1 }, balls: {}, badges: [], berries: {} },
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
    healPlayerParty: noop,
    respawnAtLastPokecenter: anim,
    boxManager: { flatten: () => [] },
  };
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
    ...options,
    onBattleEnd: async (result) => {
      ended = result.winner ?? 'NONE';
    },
  });
}

async function start(s: Setup) {
  await run([s.lead, s.partner, ...(s.bench ?? [])], s.foe, {
    isTrainer: true,
    trainerName: 'DUO',
    trainerTeam: [s.foe, s.foePartner, ...(s.foeBench ?? [])],
    doubleConfig: { isDoubleBattle: true, playerPartner: s.partner, enemyPartner: s.foePartner },
  });
}

const el = (selector: string) => root.querySelector(selector) as MockElement | null;
const click = (selector: string) => el(selector)!.click();
const shown = (selector: string) => el(selector)?.style.display ?? 'none';

/** FIGHT, then one move click for every ally the menu asks about. */
function fight(slot1 = 0, slot2 = 0, target1 = 0, target2 = 0) {
  return () => {
    click('#btn-fight');
    const pick = (move: number, target: number) => {
      if (shown('#battle-fight-menu') !== 'grid') return;
      if (target === 1) click('#target-foe-1-btn');
      click(`#move-btn-${move}`);
    };
    pick(slot1, target1);
    pick(slot2, target2);
  };
}
const switchTo = (index: number) => () => {
  click('#btn-pokemon');
  (el('#battle-party-menu')!.children[index] as MockElement).click();
};

/**
 * Plays one input. The battle must then wait on the action menu or on a forced switch, or end:
 * anything else is a hang.
 */
async function turn(input: () => void): Promise<string[]> {
  const opened = menus;
  const from = messages.length;
  // Per turn: a Stadium partner is a copy, so its real Pokémon may be sent in later and faint too
  const faintsFrom = fainted.length;
  input();
  const forcedSwitch = () =>
    messages.slice(from).some((m) => m.includes('Choose another')) && shown('#battle-party-menu') !== 'none';
  const waiting = () => menus > opened || ended !== null || forcedSwitch();
  for (let i = 0; i < 200 && !waiting(); i++) await tick();
  for (let i = 0; i < 5; i++) await tick();
  expect(waiting(), messages.slice(from).join(' | ')).toBe(true);
  const now = fainted.slice(faintsFrom);
  expect(new Set(now).size, `fainted twice: ${messages.slice(from).join(' | ')}`).toBe(now.length);
  return messages.slice(from);
}
const times = (log: string[], text: string) => log.filter((m) => m === text).length;

const SLOTS = [0, 1] as const;

describe('doubles: forced switches', () => {
  const rows = [...FORCE_SWITCH_MOVE_IDS].flatMap((id) => SLOTS.map((slot): [string, number] => [id, slot]));

  it.each(rows)('%s on foe slot %i drags in the bench, never the partner', async (moveId, slot) => {
    const foes = [idle('FOEA'), idle('FOEB')];
    await start({
      lead: mon('LEAD', [moveId], 1),
      partner: idle('ALLY'),
      foe: foes[0],
      foePartner: foes[1],
      foeBench: [idle('THIRD')],
    });
    const log = await turn(fight(0, 0, slot));
    expect(log).toContain('THIRD was dragged out!');
    // The HUD now targets the Pokémon that is really there
    click('#btn-fight');
    const bar = el('#double-battle-target-bar')!.innerHTML;
    expect(bar).toContain(`FOE ${slot + 1}: THIRD`);
    expect(bar).toContain(`FOE ${2 - slot}: ${foes[1 - slot].nickname}`);
  });

  it.each([...FORCE_SWITCH_MOVE_IDS])('%s fails when the only foes are both on the field', async (moveId) => {
    await start({ lead: mon('LEAD', [moveId], 1), partner: idle('ALLY'), foe: idle('FOEA'), foePartner: idle('FOEB') });
    expect(await turn(fight())).toContain('But it failed!');
  });

  it.each([...FORCE_SWITCH_MOVE_IDS])('a Pokémon dragged in by %s does not act that round', async (moveId) => {
    await start({
      lead: idle('LEAD', 200), partner: idle('ALLY'), bench: [idle('BENCH')],
      foe: mon('ROARER', [moveId], 300), foePartner: idle('FOEB'),
    });
    const log = await turn(fight());
    expect(log).toContain('BENCH was dragged out!');
    expect(times(log, 'BENCH used Splash!')).toBe(0);
  });

  it.each([...FORCE_SWITCH_MOVE_IDS])('%s on a Stadium partner copy works with one Pokémon benched', async (moveId) => {
    const lead = idle('LEAD');
    const partner = idle('ALLY');
    const foe = idle('FOEA');
    const foePartner = mon('ROARER', [moveId]);
    await run([lead, partner, idle('BENCH')], foe, {
      isTrainer: true,
      trainerName: 'DUO',
      trainerTeam: [foe, foePartner],
      // As createStadiumBattle builds it: same uid as the party member, different object
      doubleConfig: { isDoubleBattle: true, playerPartner: { ...partner }, enemyPartner: foePartner },
    });
    // The roarer aims at the ally facing it, the partner slot
    expect(await turn(fight())).toContain('BENCH was dragged out!');
  });

  it('Teleport fails for both sides in a trainer double battle', async () => {
    await start({
      lead: mon('LEAD', ['teleport']), partner: idle('ALLY'),
      foe: mon('FOEA', ['teleport']), foePartner: idle('FOEB'),
    });
    expect(times(await turn(fight()), 'But it failed!')).toBe(2);
    expect(ended).toBeNull();
  });

  it('Sleep Talk calling Roar still drags out a trainer’s Pokémon', async () => {
    const lead = mon('LEAD', ['sleeptalk', 'roar'], 1);
    await start({ lead, partner: idle('ALLY'), foe: idle('FOEA'), foePartner: idle('FOEB'), foeBench: [idle('THIRD')] });
    lead.status = 'SLP';
    lead.sleepTurns = 3;
    expect(await turn(fight())).toContain('THIRD was dragged out!');
  });
});

describe('doubles: Baton Pass', () => {
  it.each(SLOTS)('ally slot %i passes to the bench, not to the other ally', async (slot) => {
    const moves = (mine: boolean) => (mine ? ['batonpass'] : ['splash']);
    await start({
      lead: mon('LEAD', moves(slot === 0)),
      partner: mon('ALLY', moves(slot === 1)),
      bench: [idle('BENCH')],
      foe: idle('FOEA'),
      foePartner: idle('FOEB'),
    });
    expect(await turn(fight())).toContain('Go! BENCH!');
    click('#btn-fight');
    if (slot === 1) click('#move-btn-0');
    expect(el('#double-battle-target-bar')!.innerHTML).toContain('BENCH');
  });

  it('fails with no bench', async () => {
    await start({ lead: mon('LEAD', ['batonpass']), partner: idle('ALLY'), foe: idle('FOEA'), foePartner: idle('FOEB') });
    expect(await turn(fight())).toContain('But it failed!');
  });
});

describe('doubles: faints are announced once and the battle goes on', () => {
  it.each([...SELF_KO_MOVE_IDS])('%s: the user faints, its partner still moves', async (moveId) => {
    await start({ lead: mon('LEAD', [moveId], 200), partner: idle('ALLY'), foe: idle('FOEA'), foePartner: idle('FOEB') });
    const log = await turn(fight());
    expect(times(log, 'LEAD fainted!')).toBe(1);
    expect(log).toContain('ALLY used Splash!');
    // Next round the fainted lead is not announced again and FIGHT asks the partner only
    expect(times(await turn(fight()), 'LEAD fainted!')).toBe(0);
  });

  it.each([...JUMP_KICK_MOVE_IDS])('%s crash damage faints the user once', async (moveId) => {
    const lead = mon('LEAD', [moveId], 200);
    await start({ lead, partner: idle('ALLY'), foe: idle('FOEA'), foePartner: idle('FOEB') });
    lead.currentHp = 1;
    random = 0.999;
    expect(times(await turn(fight()), 'LEAD fainted!')).toBe(1);
  });

  it('Destiny Bond takes the attacker with it, once each', async () => {
    const lead = mon('LEAD', ['destinybond'], 200);
    await start({ lead, partner: idle('ALLY'), foe: mon('FOEA', ['tackle']), foePartner: idle('FOEB') });
    lead.currentHp = 1;
    const log = await turn(fight());
    expect(times(log, 'LEAD fainted!')).toBe(1);
    expect(times(log, 'FOEA fainted!')).toBe(1);
  });

  it.each([true, false])('Explosion wipes both sides: player has a backup = %s', async (hasBench) => {
    const lead = mon('LEAD', ['explosion'], 200);
    const partner = idle('ALLY');
    const foe = idle('FOEA');
    const foePartner = idle('FOEB');
    await start({ lead, partner, bench: hasBench ? [idle('BENCH')] : [], foe, foePartner });
    foe.currentHp = 1;
    foePartner.currentHp = 0;
    partner.currentHp = 0;
    await turn(fight());
    expect(ended).toBe(hasBench ? 'PLAYER' : 'ENEMY');
  });
});

describe('doubles: a spread move checks its user’s turn only once', () => {
  const spread = [...SPREAD_MOVE_IDS];
  const setup = (moveId: string, foeMove = 'splash') => {
    const lead = mon('LEAD', [moveId]);
    return {
      lead,
      s: { lead, partner: idle('ALLY'), foe: mon('FOEA', [foeMove], 300), foePartner: idle('FOEB') },
    };
  };
  const used = (log: string[], moveId: string) => times(log, `LEAD used ${PokemonFactory.getMoveData(moveId).name}!`);

  it.each(spread)('%s hits both foes', async (moveId) => {
    const { s } = setup(moveId);
    await start(s);
    expect(used(await turn(fight()), moveId)).toBe(2);
  });

  it.each(spread)('%s asleep: one sleep turn passes and neither foe is hit', async (moveId) => {
    const { lead, s } = setup(moveId);
    await start(s);
    lead.status = 'SLP';
    lead.sleepTurns = 3;
    const log = await turn(fight());
    expect(lead.sleepTurns).toBe(2);
    expect(used(log, moveId)).toBe(0);
  });

  it.each(spread)('%s fully paralysed: neither foe is hit', async (moveId) => {
    const { lead, s } = setup(moveId);
    await start(s);
    lead.status = 'PAR';
    random = 0.1;
    const log = await turn(fight());
    expect(times(log, "LEAD is paralyzed! It can't move!")).toBe(1);
    expect(used(log, moveId)).toBe(0);
  });

  it.each(spread)('%s confused: at most one self-hit and never half a move', async (moveId) => {
    const { s } = setup(moveId, 'confuseray');
    await start(s);
    random = 0.3;
    const log = await turn(fight());
    const selfHits = log.filter((m) => m.includes('hurt itself')).length;
    expect(selfHits).toBeLessThanOrEqual(1);
    expect(used(log, moveId)).toBe(selfHits === 1 ? 0 : 2);
  });
});

describe('doubles: Struggle, switching and items', () => {
  it('all four use Struggle with no PP left', async () => {
    const four = ['LEAD', 'ALLY', 'FOEA', 'FOEB'].map((n) => mon(n, ['tackle']));
    const [lead, partner, foe, foePartner] = four;
    await start({ lead, partner, foe, foePartner });
    for (const p of four) p.moves[0].currentPp = 0;
    const log = await turn(fight());
    for (const p of four) expect(log).toContain(`${p.nickname} used Struggle!`);
  });

  const foes = () => ({ foe: mon('FOEA', ['tackle']), foePartner: mon('FOEB', ['tackle']) });

  it('a switch costs the turn and both foes attack', async () => {
    await start({ lead: idle('LEAD'), partner: idle('ALLY'), bench: [idle('BENCH')], ...foes() });
    const log = await turn(switchTo(2));
    expect(log).toContain('Go! BENCH!');
    expect(log).toContain('FOEA used Tackle!');
    expect(log).toContain('FOEB used Tackle!');
  });

  it('the partner cannot be sent in a second time', async () => {
    await start({ lead: idle('LEAD'), partner: idle('ALLY'), ...foes() });
    const log = await turn(switchTo(1));
    expect(log).toContain('ALLY is already in battle!');
    expect(times(log, 'FOEA used Tackle!')).toBe(0);
  });

  it.each(['switch', 'item'])('a fainted foe does not attack on a %s turn', async (kind) => {
    const lead = idle('LEAD');
    const { foe, foePartner } = foes();
    await start({ lead, partner: idle('ALLY'), bench: [idle('BENCH')], foe, foePartner });
    foe.currentHp = 0;
    lead.currentHp = 500;
    const log = await turn(
      kind === 'switch'
        ? switchTo(2)
        : () => {
            click('#btn-bag');
            click('.battle-bag-item-btn');
          }
    );
    expect(times(log, 'FOEA used Tackle!')).toBe(0);
    expect(log).toContain('FOEB used Tackle!');
  });
});

describe('doubles: trainer AI and Pursuit', () => {
  const withItems = Object.entries(TRAINER_CLASS_ATTRIBUTES)
    .filter(([, attrs]) => attrs.items.some(Boolean))
    .map(([id]) => id);

  async function startAs(trainerClass: string, s: Setup) {
    await run([s.lead, s.partner], s.foe, {
      isTrainer: true,
      trainerName: 'DUO',
      trainerClass,
      trainerTeam: [s.foe, s.foePartner],
      doubleConfig: { isDoubleBattle: true, playerPartner: s.partner, enemyPartner: s.foePartner },
    });
  }

  it.each(withItems)('%s uses an item on a hurt foe; the other foe still moves', async (trainerClass) => {
    const foe = idle('FOEA');
    await startAs(trainerClass, { lead: idle('LEAD'), partner: idle('ALLY'), foe, foePartner: idle('FOEB') });
    foe.currentHp = 50;
    foe.status = 'SLP';
    foe.sleepTurns = 3;
    random = 0.6;
    const log = await turn(fight());
    expect(times(log, 'FOEA used Splash!'), log.join(' | ')).toBe(0);
    expect(log.some((m) => m.startsWith('DUO used '))).toBe(true);
    expect(log).toContain('FOEB used Splash!');
  });

  it('both foes score their moves instead of picking at random', async () => {
    const foes = [mon('FOEA', ['tackle', 'thunderwave']), mon('FOEB', ['tackle', 'thunderwave'])];
    const lead = idle('LEAD');
    const partner = idle('ALLY');
    await startAs('YOUNGSTER', { lead, partner, foe: foes[0], foePartner: foes[1] });
    lead.status = 'PAR';
    partner.status = 'PAR';
    const log = await turn(fight());
    expect(log).toContain('FOEA used Tackle!');
    expect(log).toContain('FOEB used Tackle!');
  });

  it('Pursuit strikes the Pokémon being withdrawn, before the switch', async () => {
    await start({
      lead: idle('LEAD'), partner: idle('ALLY'), bench: [idle('BENCH')],
      foe: mon('FOEA', ['pursuit']), foePartner: idle('FOEB'),
    });
    const log = await turn(switchTo(2));
    expect(log.indexOf('FOEA used Pursuit!')).toBeGreaterThanOrEqual(0);
    expect(log.indexOf('FOEA used Pursuit!')).toBeLessThan(log.indexOf('Go! BENCH!'));
    expect(times(log, 'FOEA used Pursuit!')).toBe(1);
  });
});

describe('every Stadium double battle runs to an end', () => {
  const arena = new StadiumArenaManager();
  const doubles = STADIUM_CHALLENGERS.filter((c) => c.rules.isDoubleBattle).map((c) => c.id);

  it('covers all the double challengers', () => {
    expect(doubles).toHaveLength(3);
  });

  it.each(doubles)('%s', async (id) => {
    const party = ['typhlosion', 'feraligatr', 'meganium', 'ampharos'].map((species) =>
      PokemonFactory.create(species, 50)
    );
    const setup = arena.createStadiumBattle(party, id)!;
    await run(party, setup.enemyLead, {
      isTrainer: true,
      isGymLeader: true,
      trainerName: setup.challenger.name,
      trainerTeam: [setup.enemyLead, setup.doubleConfig.enemyPartner!],
      doubleConfig: setup.doubleConfig,
    });
    let next = 1;
    for (let i = 0; i < 150 && ended === null; i++) {
      if (shown('#battle-party-menu') === 'none' || next >= party.length) {
        await turn(fight(i % 4 === 3 ? 0 : i % 4, 0));
      } else {
        const index = next++;
        await turn(() => (el('#battle-party-menu')!.children[index] as MockElement).click());
      }
    }
    expect(ended, messages.slice(-10).join(' | ')).not.toBeNull();
    // Every double cup has Item Clause, which binds the challenger too
    expect(messages.filter((m) => m.startsWith(`${setup.challenger.name} used `) && m.includes(' on '))).toEqual([]);
  });
});
