import { describe, it, expect, vi, afterEach } from 'vitest';
import { BattleStateMachine, type BattleEvent } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { CatchCalculator } from '../../src/battle/CatchCalculator';
import { executeMove } from '../../src/battle/state/BattleMoveAndItemExecutor';

const mon = (species: string, level: number, moves: string[]) => PokemonFactory.create(species, level, moves);
const texts = (events: BattleEvent[]) => events.filter((e) => e.type === 'MESSAGE').map((e: any) => e.text as string);
const types = (events: BattleEvent[]) => events.map((e) => e.type);
const use = (attacker: any, defender: any, moveId: string) => {
  const events: BattleEvent[] = [];
  executeMove({ attacker, defender, move: PokemonFactory.getMoveData(moveId), events, furyCutterStreaks: new Map() } as any);
  return events;
};

afterEach(() => vi.restoreAllMocks());

describe('BattleStateMachine rounds: run, switch, ball, item', () => {
  it('RUN ends the battle with no winner, and a finished battle ignores further input', () => {
    const b = new BattleStateMachine(mon('cyndaquil', 5, ['tackle']), mon('pidgey', 3, ['tackle']));
    const r = b.executeRound({ type: 'RUN' });
    expect(r.isBattleOver).toBe(true);
    expect(r.winner).toBe('NONE');
    expect(types(r.events)).toContain('FLEE');
    const again = b.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(again.events).toEqual([]);
    expect(again.isBattleOver).toBe(true);
    expect(again.turnNumber).toBe(r.turnNumber);
  });

  it('escape formula: faster always escapes, slower depends on the roll and improves with each attempt', () => {
    const fast = new BattleStateMachine(mon('pikachu', 30, ['tackle']), mon('slowpoke', 5, ['tackle']));
    expect(fast.calculateEscapeSuccess(() => 0.999)).toBe(true);

    const slow = new BattleStateMachine(mon('slowpoke', 5, ['tackle']), mon('pikachu', 30, ['tackle']));
    const ps = slow.getEffectiveSpeed(slow.playerPokemon);
    const es = slow.getEffectiveSpeed(slow.enemyPokemon);
    expect(ps).toBeLessThan(es);
    // TryToRunAwayFromBattle: (ps*32 & 0xFFFF) / ((es>>2) & 0xFF); +30 only after the first attempt; escape when roll <= chance
    const f1 = Math.floor(((ps * 32) & 0xffff) / ((es >>> 2) & 0xff));
    expect(f1).toBeLessThan(225);
    expect(slow.calculateEscapeSuccess(() => (f1 + 1) / 256)).toBe(false);
    slow.escapeAttempts = 0;
    expect(slow.calculateEscapeSuccess(() => f1 / 256)).toBe(true);
    // second attempt gains +30
    slow.escapeAttempts = 1;
    expect(slow.calculateEscapeSuccess(() => (f1 + 31) / 256)).toBe(false);
    slow.escapeAttempts = 1;
    expect(slow.calculateEscapeSuccess(() => (f1 + 30) / 256)).toBe(true);
    // enough attempts guarantee the escape whatever the roll
    slow.escapeAttempts = 9;
    expect(slow.calculateEscapeSuccess(() => 0.999)).toBe(true);
  });

  it('paralysis halves effective speed', () => {
    const b = new BattleStateMachine(mon('pikachu', 30, ['tackle']), mon('pidgey', 3, ['tackle']));
    const base = b.getEffectiveSpeed(b.playerPokemon);
    b.playerPokemon.status = 'PAR';
    expect(b.getEffectiveSpeed(b.playerPokemon)).toBe(Math.floor(base * 0.5));
  });

  it('trainer payout uses the highest level and never drops below 200', () => {
    expect(BattleStateMachine.calculateTrainerPayout([])).toBe(200);
    expect(BattleStateMachine.calculateTrainerPayout([mon('pidgey', 3, ['tackle'])])).toBe(200);
    expect(BattleStateMachine.calculateTrainerPayout([mon('pidgey', 10, ['tackle']), mon('pidgey', 30, ['tackle'])])).toBe(1200);
    expect(BattleStateMachine.calculateTrainerPayout([mon('pidgey', 50, ['tackle'])], 100)).toBe(5000);
  });

  it('SWITCH brings in the new Pokemon, resets stat stages, and the enemy still attacks', () => {
    const lead = mon('cyndaquil', 20, ['tackle']);
    const bench = mon('totodile', 20, ['scratch']);
    const b = new BattleStateMachine(lead, mon('pidgey', 5, ['tackle']));
    lead.statStages!.atk = -3;
    lead.isTrapped = true;
    const r = b.executeRound({ type: 'SWITCH', switchPokemon: bench });
    expect(b.playerPokemon).toBe(bench);
    expect(lead.statStages!.atk).toBe(0);
    expect(lead.isTrapped).toBe(false);
    expect(types(r.events)).toContain('SWITCH');
    expect(r.events.some((e) => e.type === 'ATTACK' && e.defenderId === bench.uid)).toBe(true);
    expect(r.isBattleOver).toBe(false);
  });

  it('SWITCH into an EGG is refused and costs nothing', () => {
    const lead = mon('cyndaquil', 20, ['tackle']);
    const egg = { ...mon('togepi', 5, ['growl']), isEgg: true };
    const b = new BattleStateMachine(lead, mon('pidgey', 5, ['tackle']));
    const r = b.executeRound({ type: 'SWITCH', switchPokemon: egg });
    expect(b.playerPokemon).toBe(lead);
    expect(texts(r.events)).toEqual(["An EGG can't battle!"]);
    expect(lead.currentHp).toBe(lead.stats.hp);
  });

  it('switching into a Pokemon that gets knocked out ends the battle for the enemy', () => {
    const bench = mon('caterpie', 2, ['tackle']);
    bench.currentHp = 1;
    const b = new BattleStateMachine(mon('cyndaquil', 20, ['tackle']), mon('gyarados', 60, ['tackle']));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const r = b.executeRound({ type: 'SWITCH', switchPokemon: bench });
    expect(r.isBattleOver).toBe(true);
    expect(r.winner).toBe('ENEMY');
    expect(bench.currentHp).toBe(0);
  });

  it('a Master Ball always catches and ends the battle as a player win', () => {
    const wild = mon('pidgey', 5, ['tackle']);
    const b = new BattleStateMachine(mon('cyndaquil', 20, ['tackle']), wild);
    const r = b.executeRound({ type: 'BAG', ballId: 'master-ball' });
    expect(r.caught).toBe(true);
    expect(r.winner).toBe('PLAYER');
    expect(r.isBattleOver).toBe(true);
    expect(types(r.events)).toEqual(expect.arrayContaining(['THROW_BALL', 'SHAKE', 'CAUGHT']));
    expect(texts(r.events).at(-1)).toContain('was caught');
  });

  it('a failed throw reports the shake count and gives the enemy a free attack', () => {
    const lead = mon('cyndaquil', 20, ['tackle']);
    const b = new BattleStateMachine(lead, mon('pidgey', 5, ['tackle']));
    const lines = ['Oh no! The Pokémon broke free!', 'Aww! It appeared to be caught!', 'Aargh! Almost had it!', 'Shoot! It was so close, too!'];
    for (const shakes of [0, 1, 2, 3] as const) {
      vi.spyOn(CatchCalculator, 'attemptCatch').mockReturnValue({ caught: false, shakes } as any);
      const r = b.executeRound({ type: 'BAG', ballId: 'poke-ball' });
      expect(r.caught).toBeUndefined();
      expect(r.isBattleOver).toBe(false);
      expect(texts(r.events)).toContain(lines[shakes]);
      expect(r.events.some((e) => e.type === 'ATTACK' && e.attackerId === b.enemyPokemon.uid)).toBe(true);
      vi.restoreAllMocks();
    }
  });

  it('the Stadium item clause refuses bag items without spending the turn', () => {
    const lead = mon('cyndaquil', 20, ['tackle']);
    lead.currentHp = 5;
    const b = new BattleStateMachine(lead, mon('pidgey', 5, ['tackle']), false, { stadiumRules: { itemClause: true } } as any);
    const r = b.executeRound({ type: 'USE_ITEM', itemId: 'potion' });
    expect(texts(r.events)).toHaveLength(1);
    expect(texts(r.events)[0]).toContain('Item Clause');
    expect(lead.currentHp).toBe(5);
  });

  it('a Potion heals, then the enemy attacks', () => {
    const lead = mon('cyndaquil', 30, ['tackle']);
    lead.currentHp = 5;
    const b = new BattleStateMachine(lead, mon('pidgey', 3, ['tackle']));
    const r = b.executeRound({ type: 'USE_ITEM', itemId: 'potion' });
    expect(types(r.events)).toContain('HEAL');
    expect(lead.currentHp).toBeGreaterThan(5);
    expect(r.events.findIndex((e) => e.type === 'HEAL')).toBeLessThan(r.events.findIndex((e) => e.type === 'ATTACK'));
  });

  it('roaming beasts flee from turn 3 unless asleep, frozen or trapped', () => {
    const fresh = () => new BattleStateMachine(mon('snorlax', 50, ['splash']), mon('raikou', 40, ['splash']), true);
    const b = fresh();
    expect(b.executeRound({ type: 'FIGHT', moveId: 'splash' }).isBattleOver).toBe(false);
    expect(b.executeRound({ type: 'FIGHT', moveId: 'splash' }).isBattleOver).toBe(false);
    const r3 = b.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(r3.isBattleOver).toBe(true);
    expect(r3.winner).toBe('NONE');
    expect(texts(r3.events)[0]).toContain('fled');

    for (const pin of [(m: any) => (m.status = 'SLP'), (m: any) => (m.status = 'FRZ'), (m: any) => (m.isTrapped = true)]) {
      const held = fresh();
      held.turnCount = 5;
      pin(held.enemyPokemon);
      expect(held.executeRound({ type: 'FIGHT', moveId: 'splash' }).isBattleOver).toBe(false);
    }
  });

  it('priority beats speed, speed beats nothing, and a first-strike KO stops the second attack', () => {
    const slow = mon('snorlax', 50, ['quickattack', 'tackle']);
    const quick = mon('pikachu', 5, ['tackle']);
    const b = new BattleStateMachine(slow, quick);
    expect(b.getEffectiveSpeed(slow)).toBeGreaterThan(0);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const r = b.executeRound({ type: 'FIGHT', moveId: 'quickattack' });
    const attacks = r.events.filter((e) => e.type === 'ATTACK') as any[];
    expect(attacks).toHaveLength(1);
    expect(attacks[0].attackerId).toBe(slow.uid);
    expect(r.winner).toBe('PLAYER');
    expect(quick.currentHp).toBe(0);

    const b2 = new BattleStateMachine(mon('slowpoke', 20, ['tackle']), mon('pikachu', 20, ['tackle']));
    const r2 = b2.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    const order = (r2.events.filter((e) => e.type === 'ATTACK') as any[]).map((e) => e.attackerId);
    expect(order[0]).toBe(b2.enemyPokemon.uid);
  });
});

describe('Move execution: status conditions', () => {
  it('a sleeping Pokemon skips its turns, then wakes up and attacks', () => {
    const a = mon('cyndaquil', 20, ['tackle']);
    const d = mon('pidgey', 20, ['tackle']);
    a.status = 'SLP';
    a.sleepTurns = 2;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(texts(use(a, d, 'tackle'))).toEqual([`${a.nickname} is fast asleep.`]);
    expect(texts(use(a, d, 'tackle'))).toEqual([`${a.nickname} is fast asleep.`]);
    const wake = use(a, d, 'tackle');
    expect(a.status).toBe('NONE');
    expect(texts(wake)[0]).toContain('woke up');
    expect(types(wake)).toContain('ATTACK');
  });

  it('sleep with no counter defaults to two turns', () => {
    const a = mon('cyndaquil', 20, ['tackle']);
    a.status = 'SLP';
    a.sleepTurns = undefined;
    use(a, mon('pidgey', 20, ['tackle']), 'tackle');
    expect(a.sleepTurns).toBe(1);
  });

  it('paralysis fully blocks the move on a low roll and lets it through otherwise', () => {
    const a = mon('cyndaquil', 20, ['tackle']);
    const d = mon('pidgey', 20, ['tackle']);
    a.status = 'PAR';
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const blocked = use(a, d, 'tackle');
    expect(texts(blocked)).toEqual([`${a.nickname} is paralyzed! It can't move!`]);
    expect(d.currentHp).toBe(d.stats.hp);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(types(use(a, d, 'tackle'))).toContain('ATTACK');
  });

  it.each([
    ['thunderwave', 'PAR', 'paralyzed'],
    ['hypnosis', 'SLP', 'fell asleep'],
    ['poisonpowder', 'PSN', 'poisoned'],
    ['willowisp', 'BRN', 'burned'],
  ])('%s inflicts %s', (moveId, status, word) => {
    const a = mon('gengar', 30, ['tackle']);
    const d = mon('snorlax', 30, ['tackle']);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const ev = use(a, d, moveId);
    expect(d.status).toBe(status);
    expect(ev.some((e) => e.type === 'STATUS' && (e as any).status === status)).toBe(true);
    expect(texts(ev).join(' ')).toContain(word);
    expect(d.currentHp).toBe(d.stats.hp);
    if (status === 'SLP') expect([1, 2]).toContain(d.sleepTurns);
  });

  it('a status move fails on an already-afflicted target and does nothing to an immune type', () => {
    const a = mon('pikachu', 30, ['thunderwave']);
    const burned = mon('snorlax', 30, ['tackle']);
    burned.status = 'BRN';
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(texts(use(a, burned, 'thunderwave'))).toContain('But it failed!');
    expect(burned.status).toBe('BRN');

    const ground = mon('sandshrew', 30, ['tackle']);
    expect(texts(use(a, ground, 'thunderwave')).join(' ')).toContain("doesn't affect");
    expect(ground.status).toBe('NONE');
  });

  it('secondary effects: Ember burns on a low roll, never burns Fire types; Spark never paralyzes Electric types', () => {
    const a = mon('typhlosion', 30, ['ember']);
    const grass = mon('snorlax', 60, ['tackle']);
    const rnd = vi.spyOn(Math, 'random');
    rnd.mockReturnValue(0.05);
    use(a, grass, 'ember');
    expect(grass.status).toBe('BRN');

    const fire = mon('arcanine', 60, ['tackle']);
    use(a, fire, 'ember');
    expect(fire.status).toBe('NONE');

    const elec = mon('ampharos', 60, ['tackle']);
    use(mon('pikachu', 30, ['spark']), elec, 'spark');
    expect(elec.status).toBe('NONE');

    rnd.mockReturnValue(0.9);
    const lucky = mon('snorlax', 60, ['tackle']);
    use(a, lucky, 'ember');
    expect(lucky.status).toBe('NONE');
    expect(lucky.currentHp).toBeLessThan(lucky.stats.hp);
  });

  it('stat moves clamp at +/-6 and say so; a move with no effect says nothing happened', () => {
    const a = mon('pidgey', 20, ['growl']);
    const d = mon('snorlax', 20, ['tackle']);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const first = use(a, d, 'growl');
    expect(d.statStages!.atk).toBe(-1);
    expect(types(first)).toContain('STAT_CHANGE');
    d.statStages!.atk = -6;
    const capped = use(a, d, 'growl');
    expect(d.statStages!.atk).toBe(-6);
    expect(texts(capped).join(' ')).toContain("won't go any lower");
    expect(texts(use(a, d, 'splash'))).toContain('But nothing happened!');
    expect(d.currentHp).toBe(d.stats.hp);
  });
});
