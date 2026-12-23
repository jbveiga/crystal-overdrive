import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  AI_AGGRESSIVE,
  AI_BASIC,
  AI_CAUTIOUS,
  AI_OFFENSIVE,
  AI_OPPORTUNIST,
  AI_RISKY,
  AI_SETUP,
  AI_SMART,
  AI_STATUS,
  AI_TYPES,
  ALL_TRAINER_CLASS_IDS,
  ALWAYS_USE,
  CONTEXT_USE,
  NO_AI,
  SWITCH_OFTEN,
  SWITCH_RARELY,
  SWITCH_SOMETIMES,
  TRAINER_CLASS_ATTRIBUTES,
  UNKNOWN_USE,
  resolveTrainerClass,
  type TrainerClassId,
} from '../../src/battle/ai/trainerClassAttributes';
import {
  ENCORE_MOVES,
  RAIN_DANCE_MOVES,
  RESIDUAL_MOVES,
  STALL_MOVES,
  SUNNY_DAY_MOVES,
  USEFUL_MOVES,
} from '../../src/battle/ai/aiDataTables';
import { scoreAndChooseEnemyMove } from '../../src/battle/ai/aiMoveScoring';
import { tryEnemyItem } from '../../src/battle/ai/aiItems';
import { evaluateEnemySwitch } from '../../src/battle/ai/aiSwitching';
import { createBattleSidesState } from '../../src/battle/state/FieldAndSupportMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

const FLAG_VALUES: Record<string, number> = {
  NO_AI,
  AI_BASIC,
  AI_SETUP,
  AI_TYPES,
  AI_OFFENSIVE,
  AI_SMART,
  AI_OPPORTUNIST,
  AI_AGGRESSIVE,
  AI_CAUTIOUS,
  AI_STATUS,
  AI_RISKY,
  SWITCH_OFTEN,
  SWITCH_RARELY,
  SWITCH_SOMETIMES,
  ALWAYS_USE,
  UNKNOWN_USE,
  CONTEXT_USE,
};

function parseBitExpr(expr: string): number {
  return expr
    .split('|')
    .map((tok) => tok.trim())
    .reduce((acc, tok) => {
      if (!(tok in FLAG_VALUES)) throw new Error(`Unknown flag constant: ${tok}`);
      return acc | FLAG_VALUES[tok];
    }, 0);
}

function normalizeAsmItem(raw: string): string | null {
  const s = raw.trim();
  if (s === 'NO_ITEM') return null;
  return s.toLowerCase().replace(/_/g, '-');
}

function parseAsmMoveList(filename: string): string[] {
  const content = fs.readFileSync(path.join(RAW_DIR, filename), 'utf8');
  const out: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const clean = line.split(';')[0].trim();
    const m = clean.match(/^db\s+([A-Z0-9_]+)$/);
    if (!m) continue;
    const raw = m[1];
    if (raw === 'PSYCHIC_M') out.push('psychic');
    else out.push(raw.toLowerCase().replace(/_/g, ''));
  }
  return out;
}

function makeSeededRng(values: number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx++;
    return v;
  };
}

function parseTrainerClassOrderFromConstants(): TrainerClassId[] {
  const content = fs.readFileSync(path.join(RAW_DIR, 'constants__trainer_constants.asm'), 'utf8');
  const classes: TrainerClassId[] = [];
  for (const line of content.split(/\r?\n/)) {
    const clean = line.split(';')[0].trim();
    const m = clean.match(/^trainerclass\s+([A-Z0-9_]+)$/);
    if (m && m[1] !== 'TRAINER_NONE') {
      classes.push(m[1] as TrainerClassId);
    }
  }
  return classes;
}

function parseTrainerClassAttributesFromAsm(): Array<{
  items: [string | null, string | null];
  baseReward: number;
  aiFlags: number;
  itemSwitchFlags: number;
}> {
  const content = fs.readFileSync(path.join(RAW_DIR, 'data__trainers__attributes.asm'), 'utf8');
  const entries: Array<{
    items: [string | null, string | null];
    baseReward: number;
    aiFlags: number;
    itemSwitchFlags: number;
  }> = [];

  let curItems: [string | null, string | null] | null = null;
  let curReward: number | null = null;
  let curAi: number | null = null;

  for (const line of content.split(/\r?\n/)) {
    const clean = line.split(';')[0].trim();
    if (!clean) continue;
    if (clean.startsWith('db ')) {
      const rest = clean.slice(3).trim();
      if (rest.includes(',')) {
        const [i1, i2] = rest.split(',');
        curItems = [normalizeAsmItem(i1), normalizeAsmItem(i2)];
      } else {
        curReward = Number(rest);
      }
    } else if (clean.startsWith('dw ')) {
      const expr = clean.slice(3).trim();
      if (curAi === null) {
        curAi = parseBitExpr(expr);
      } else {
        const itemSwitchFlags = parseBitExpr(expr);
        entries.push({
          items: curItems!,
          baseReward: curReward!,
          aiFlags: curAi,
          itemSwitchFlags,
        });
        curItems = null;
        curReward = null;
        curAi = null;
      }
    }
  }
  return entries;
}

describe('Trainer AI parity with pokecrystal', () => {
  it('matches all 67 trainer classes in data__trainers__attributes.asm verbatim', () => {
    const classOrder = parseTrainerClassOrderFromConstants();
    const asmEntries = parseTrainerClassAttributesFromAsm();
    expect(classOrder.length).toBe(67);
    expect(asmEntries.length).toBe(67);
    expect(ALL_TRAINER_CLASS_IDS.length).toBe(67);

    const mismatches: string[] = [];
    for (let i = 0; i < classOrder.length; i++) {
      const id = classOrder[i];
      const expected = asmEntries[i];
      const actual = TRAINER_CLASS_ATTRIBUTES[id];
      if (
        !actual ||
        actual.items[0] !== expected.items[0] ||
        actual.items[1] !== expected.items[1] ||
        actual.baseReward !== expected.baseReward ||
        actual.aiFlags !== expected.aiFlags ||
        actual.itemSwitchFlags !== expected.itemSwitchFlags
      ) {
        mismatches.push(`${id}: got ${JSON.stringify(actual)} expected ${JSON.stringify(expected)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('matches pokecrystal data/battle/ai/*.asm move lists', () => {
    expect([...STALL_MOVES].sort()).toEqual(parseAsmMoveList('data__battle__ai__stall_moves.asm').sort());
    expect([...RESIDUAL_MOVES].sort()).toEqual(parseAsmMoveList('data__battle__ai__residual_moves.asm').sort());
    expect([...ENCORE_MOVES].sort()).toEqual(parseAsmMoveList('data__battle__ai__encore_moves.asm').sort());
    expect([...RAIN_DANCE_MOVES].sort()).toEqual(parseAsmMoveList('data__battle__ai__rain_dance_moves.asm').sort());
    expect([...SUNNY_DAY_MOVES].sort()).toEqual(parseAsmMoveList('data__battle__ai__sunny_day_moves.asm').sort());
    expect([...USEFUL_MOVES].sort()).toEqual(parseAsmMoveList('data__battle__ai__useful_moves.asm').sort());
  });

  it('resolves every trainer class id and Battle Tower override to FALKNER', () => {
    for (const id of ALL_TRAINER_CLASS_IDS) {
      expect(resolveTrainerClass({ trainerClass: id })).toBe(id);
    }
    expect(resolveTrainerClass({ trainerClass: 'YOUNGSTER', inBattleTower: true })).toBe('FALKNER');
    expect(resolveTrainerClass({ trainerName: 'Leader Misty', isGymLeader: true })).toBe('MISTY');
    expect(resolveTrainerClass({ trainerName: 'Bird Keeper Abe' })).toBe('BIRD_KEEPER');
    expect(resolveTrainerClass({ trainerName: 'Executive Ariana' })).toBe('EXECUTIVEF');
    expect(resolveTrainerClass({ trainerName: 'Executive Proton' })).toBe('EXECUTIVEM');
  });

  describe('Move scoring layers with seeded battles', () => {
    function scoreForMoves(
      enemySpecies: string,
      playerSpecies: string,
      enemyMoves: string[],
      aiFlags: number,
      opts: {
        rng?: () => number;
        enemyTurnsTaken?: number;
        playerTurnsTaken?: number;
        playerStatus?: 'NONE' | 'SLP' | 'PSN' | 'PAR' | 'BRN' | 'FRZ' | 'TOX';
        enemyStatus?: 'NONE' | 'SLP' | 'PSN' | 'PAR' | 'BRN' | 'FRZ' | 'TOX';
        enemyHpRatio?: number;
        playerHpRatio?: number;
        disabledMoveId?: string;
        zeroPpMoveId?: string;
        lastPlayerMoveId?: string | null;
        enemyReflect?: number;
      } = {}
    ) {
      const enemy = PokemonFactory.create(enemySpecies, 30, enemyMoves);
      const player = PokemonFactory.create(playerSpecies, 30, ['tackle']);
      if (opts.enemyHpRatio !== undefined) enemy.currentHp = Math.max(1, Math.floor(enemy.stats.hp * opts.enemyHpRatio));
      if (opts.playerHpRatio !== undefined) player.currentHp = Math.max(1, Math.floor(player.stats.hp * opts.playerHpRatio));
      if (opts.playerStatus) player.status = opts.playerStatus;
      if (opts.enemyStatus) enemy.status = opts.enemyStatus;
      if (opts.zeroPpMoveId) {
        const slot = enemy.moves.find((m) => m.moveId === opts.zeroPpMoveId);
        if (slot) slot.currentPp = 0;
      }
      const sides = createBattleSidesState();
      if (opts.enemyReflect) sides.enemy.reflectTurns = opts.enemyReflect;
      const volatiles = new Map();
      if (opts.disabledMoveId) {
        const v = getVolatile(volatiles, enemy.uid);
        v.disabledMoveId = opts.disabledMoveId;
        v.disableTurns = 2;
      }
      return scoreAndChooseEnemyMove(
        {
          enemy,
          player,
          enemyMoves: enemy.moves.map((m) => PokemonFactory.getMoveData(m.moveId)),
          enemyVolatiles: volatiles.get(enemy.uid),
          playerVolatiles: volatiles.get(player.uid),
          sides,
          weather: 'NONE',
          enemyTurnsTaken: opts.enemyTurnsTaken ?? 0,
          playerTurnsTaken: opts.playerTurnsTaken ?? 0,
          lastPlayerMoveId: opts.lastPlayerMoveId ?? null,
          playerUsedMoves: new Set(),
          getEffectiveSpeed: (p) => p.stats.speed,
          estimateDamage: (m) => (m.power > 0 ? m.power : 0),
          rng: opts.rng ?? makeSeededRng([0.1]),
        },
        aiFlags
      );
    }

    it('AI_BASIC discourages redundant Reflect, status on statused foe, and Dream Eater on awake foe', () => {
      const r1 = scoreForMoves('alakazam', 'snorlax', ['reflect', 'psychic'], AI_BASIC, { enemyReflect: 4 });
      expect(r1.scores[0]).toBe(30);
      expect(r1.chosenMoveId).toBe('psychic');

      const r2 = scoreForMoves('gengar', 'snorlax', ['hypnosis', 'dreameater', 'shadowball'], AI_BASIC, {
        playerStatus: 'PSN',
      });
      expect(r2.scores[0]).toBe(30);
      expect(r2.scores[1]).toBe(30);
      expect(r2.chosenMoveId).toBe('shadowball');
    });

    it('AI_TYPES discourages immune moves and favors super-effective moves', () => {
      const r = scoreForMoves('squirtle', 'charmander', ['tackle', 'watergun', 'scratch'], AI_TYPES);
      expect(r.scores[1]).toBe(19);
      expect(r.chosenMoveId).toBe('watergun');

      const rGhost = scoreForMoves('rattata', 'gastly', ['tackle', 'bite'], AI_TYPES);
      expect(rGhost.scores[0]).toBe(30);
      expect(rGhost.chosenMoveId).toBe('bite');
    });

    it('AI_OFFENSIVE discourages 0-power status moves', () => {
      const r = scoreForMoves('pidgeotto', 'rattata', ['sandattack', 'gust'], AI_OFFENSIVE);
      expect(r.scores[0]).toBe(22);
      expect(r.scores[1]).toBe(20);
      expect(r.chosenMoveId).toBe('gust');
    });

    it('AI_AGGRESSIVE picks highest damage move', () => {
      const r = scoreForMoves('charizard', 'rattata', ['ember', 'flamethrower', 'scratch'], AI_AGGRESSIVE);
      expect(r.chosenMoveId).toBe('flamethrower');
    });

    it('AI_CAUTIOUS discourages residual moves after turn 1', () => {
      const r = scoreForMoves('pikachu', 'rattata', ['thunderwave', 'thunderbolt'], AI_CAUTIOUS, {
        enemyTurnsTaken: 1,
        rng: makeSeededRng([0.1]),
      });
      expect(r.scores[0]).toBe(21);
      expect(r.chosenMoveId).toBe('thunderbolt');
    });

    it('AI_STATUS discourages Poison moves against Poison-type targets', () => {
      const r = scoreForMoves('arbok', 'muk', ['poisonpowder', 'toxic', 'bite'], AI_STATUS);
      expect(r.scores[0]).toBe(30);
      expect(r.scores[1]).toBe(30);
      expect(r.chosenMoveId).toBe('bite');
    });

    it('AI_RISKY greatly encourages KO moves and excludes Selfdestruct at full HP', () => {
      const rKo = scoreForMoves('machamp', 'rattata', ['tackle', 'crosschop'], AI_RISKY, {
        playerHpRatio: 0.7,
      });
      expect(rKo.scores[0]).toBe(20);
      expect(rKo.scores[1]).toBe(15);
      expect(rKo.chosenMoveId).toBe('crosschop');

      const rSelf = scoreForMoves('electrode', 'rattata', ['selfdestruct', 'tackle'], AI_RISKY, {
        enemyHpRatio: 1.0,
        playerHpRatio: 0.1,
      });
      expect(rSelf.scores[0]).toBe(20);
      expect(rSelf.scores[1]).toBe(15);
      expect(rSelf.chosenMoveId).toBe('tackle');
    });

    it('AI_SETUP encourages stat-up on turn 0 and discourages afterwards', () => {
      const r0 = scoreForMoves('scizor', 'rattata', ['swordsdance', 'scratch'], AI_SETUP, {
        enemyTurnsTaken: 0,
        rng: makeSeededRng([0.1]),
      });
      expect(r0.scores[0]).toBe(18);
      expect(r0.chosenMoveId).toBe('swordsdance');

      const r1 = scoreForMoves('scizor', 'rattata', ['swordsdance', 'scratch'], AI_SETUP, {
        enemyTurnsTaken: 1,
        rng: makeSeededRng([0.5]),
      });
      expect(r1.scores[0]).toBe(22);
      expect(r1.chosenMoveId).toBe('scratch');
    });

    it('AI_OPPORTUNIST discourages stall moves at low HP', () => {
      const r = scoreForMoves('bulbasaur', 'rattata', ['growl', 'tackle'], AI_OPPORTUNIST, {
        enemyHpRatio: 0.2,
      });
      expect(r.scores[0]).toBe(21);
      expect(r.chosenMoveId).toBe('tackle');
    });

    it('AI_SMART encourages Sleep when knowing Dream Eater, and Snore while asleep', () => {
      const rSleep = scoreForMoves('gengar', 'rattata', ['hypnosis', 'dreameater'], AI_SMART, {
        rng: makeSeededRng([0.1]),
      });
      expect(rSleep.scores[0]).toBe(18);

      const rSnore = scoreForMoves('snorlax', 'rattata', ['snore', 'tackle'], AI_SMART, {
        enemyStatus: 'SLP',
      });
      expect(rSnore.scores[0]).toBe(19);
      expect(rSnore.chosenMoveId).toBe('snore');
    });

    it('gives disabled and 0-PP moves score 80 and never picks them when usable moves exist', () => {
      const r = scoreForMoves('rattata', 'pidgey', ['tackle', 'quickattack', 'bite'], AI_BASIC, {
        disabledMoveId: 'tackle',
        zeroPpMoveId: 'quickattack',
      });
      expect(r.scores[0]).toBe(80);
      expect(r.scores[1]).toBe(80);
      expect(r.chosenMoveId).toBe('bite');
    });

    it('NO_AI (TWINS) ignores scoring and picks via RNG', () => {
      const r = scoreForMoves('sentret', 'gastly', ['tackle', 'scratch', 'defensecurl'], NO_AI, {
        rng: makeSeededRng([0.0]),
      });
      expect(r.chosenMoveId).toBe('tackle');
      expect(r.scores).toEqual([20, 20, 20]);
    });
  });

  describe('Trainer item usage (items.asm)', () => {
    it('enforces IsHighestLevel, consumes item slot, and disables items in Battle Tower', () => {
      const ace = PokemonFactory.create('dragonite', 50, ['hyperbeam']);
      const lower = PokemonFactory.create('gyarados', 47, ['surf']);
      lower.currentHp = 1;
      ace.currentHp = Math.floor(ace.stats.hp * 0.2);

      // Lower-level Pokémon does NOT receive item
      const lowRes = tryEnemyItem({
        enemy: lower,
        enemyParty: [lower, ace],
        trainerItems: ['full-restore', null],
        itemSwitchFlags: CONTEXT_USE | SWITCH_SOMETIMES,
        inBattleTower: false,
        enemyTurnsTaken: 1,
        getOrCreateEnemyVolatiles: () => ({} as any),
        trainerName: 'Lance',
        events: [],
        rng: makeSeededRng([0.0]),
      });
      expect(lowRes.used).toBe(false);

      // Battle Tower forbids item use even for highest-level ace
      const towerRes = tryEnemyItem({
        enemy: ace,
        enemyParty: [lower, ace],
        trainerItems: ['full-restore', null],
        itemSwitchFlags: CONTEXT_USE | SWITCH_SOMETIMES,
        inBattleTower: true,
        enemyTurnsTaken: 1,
        getOrCreateEnemyVolatiles: () => ({} as any),
        trainerName: 'Tower Ace',
        events: [],
        rng: makeSeededRng([0.0]),
      });
      expect(towerRes.used).toBe(false);

      // Outside Battle Tower, highest-level ace uses Full Restore below 25% HP and consumes slot
      const items: [string | null, string | null] = ['full-restore', null];
      const events: any[] = [];
      ace.status = 'BRN';
      const okRes = tryEnemyItem({
        enemy: ace,
        enemyParty: [lower, ace],
        trainerItems: items,
        itemSwitchFlags: CONTEXT_USE | SWITCH_SOMETIMES,
        inBattleTower: false,
        enemyTurnsTaken: 1,
        getOrCreateEnemyVolatiles: () => ({} as any),
        trainerName: 'Lance',
        events,
        rng: makeSeededRng([0.0]),
      });
      expect(okRes.used).toBe(true);
      expect(okRes.itemId).toBe('full-restore');
      expect(items[0]).toBeNull();
      expect(ace.currentHp).toBe(ace.stats.hp);
      expect(ace.status).toBe('NONE');
      expect(events.some((e) => e.type === 'HEAL')).toBe(true);
    });

    it('FULL_HEAL cures FRZ/SLP under CONTEXT_USE and executes through BattleStateMachine.executeRound', () => {
      const player = PokemonFactory.create('pikachu', 30, ['growl']);
      const enemy = PokemonFactory.create('poliwrath', 30, ['karatechop']);
      enemy.status = 'SLP';

      const sm = new BattleStateMachine(player, enemy);
      sm.enemyParty = [enemy];
      sm.setTrainerAI({ trainerClass: 'CHUCK', trainerName: 'Chuck' });
      sm.rng = makeSeededRng([0.0]);

      const turn = sm.executeRound({ type: 'FIGHT', moveId: 'growl' });
      expect(turn.events.some((e) => e.type === 'MESSAGE' && e.text.includes('FULL HEAL'))).toBe(true);
      expect(enemy.status).toBe('NONE');
      expect(sm.trainerItems[0]).toBeNull();
    });
  });

  describe('Trainer switching (items.asm & switch.asm)', () => {
    it('never switches when trapped, and switches on Perish Count 1 according to class flag', () => {
      const player = PokemonFactory.create('gengar', 30, ['thunderbolt']);
      const lead = PokemonFactory.create('gyarados', 30, ['surf']);
      const bench = PokemonFactory.create('golem', 30, ['earthquake']);

      lead.isTrapped = true;
      const trapped = evaluateEnemySwitch({
        enemy: lead,
        player,
        enemyParty: [lead, bench],
        itemSwitchFlags: SWITCH_OFTEN,
        enemyVolatiles: { flinch: false, confused: false, confusionTurns: 0, perishCount: 1 },
        playerUsedMoves: new Set(['thunderbolt']),
        lastPlayerMoveId: 'thunderbolt',
        rng: makeSeededRng([0.5]),
      });
      expect(trapped.shouldSwitch).toBe(false);

      lead.isTrapped = false;
      const often = evaluateEnemySwitch({
        enemy: lead,
        player,
        enemyParty: [lead, bench],
        itemSwitchFlags: SWITCH_OFTEN,
        enemyVolatiles: { flinch: false, confused: false, confusionTurns: 0, perishCount: 1 },
        playerUsedMoves: new Set(['thunderbolt']),
        lastPlayerMoveId: 'thunderbolt',
        rng: makeSeededRng([0.5]),
      });
      expect(often.shouldSwitch).toBe(true);
      expect(often.target).toBe(bench);
      expect(often.tier).toBe(0x30);

      const sometimesHighRoll = evaluateEnemySwitch({
        enemy: lead,
        player,
        enemyParty: [lead, bench],
        itemSwitchFlags: SWITCH_SOMETIMES,
        enemyVolatiles: { flinch: false, confused: false, confusionTurns: 0, perishCount: 1 },
        playerUsedMoves: new Set(['thunderbolt']),
        lastPlayerMoveId: 'thunderbolt',
        rng: makeSeededRng([0.5]),
      });
      expect(sometimesHighRoll.shouldSwitch).toBe(false);
    });

    it('switches to immune bench Pokémon during BattleStateMachine.executeRound', () => {
      const player = PokemonFactory.create('jolteon', 30, ['thunderbolt']);
      const lead = PokemonFactory.create('gyarados', 30, ['splash']);
      const immuneBench = PokemonFactory.create('golem', 30, ['earthquake']);

      const sm = new BattleStateMachine(player, lead);
      sm.enemyParty = [lead, immuneBench];
      sm.setTrainerAI({ trainerClass: 'SCHOOLBOY', trainerName: 'Schoolboy Jack' });
      sm.playerUsedMoves.add('thunderbolt');
      sm.lastPlayerMoveId = 'thunderbolt';
      sm.rng = makeSeededRng([0.0]);

      const turn = sm.executeRound({ type: 'FIGHT', moveId: 'thunderbolt' });
      expect(turn.events.some((e) => e.type === 'SWITCH' && e.newPokemon === immuneBench)).toBe(true);
      expect(sm.enemyPokemon).toBe(immuneBench);
      expect(turn.events.some((e) => e.type === 'MESSAGE' && e.text.includes('withdrew'))).toBe(true);
    });
  });
});
