import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { BattleStateMachine, type BattleEvent, type StadiumWeather } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  getThunderWeatherAccuracy,
  getWeatherDamageMultiplier,
  isFreezeBlockedByWeather,
  WEATHER_CONTINUE_TEXT,
  WEATHER_ENDED_TEXT,
  WEATHER_START_TEXT,
} from '../../src/battle/state/WeatherMoves';
import { executeMove } from '../../src/battle/state/BattleMoveAndItemExecutor';
import { applyPostDamageEffects } from '../../src/battle/state/MovePostDamageEffects';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import type { MoveData, PokemonInstance } from '../../src/types/game';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

function readRaw(name: string): string {
  return fs.readFileSync(path.join(RAW_DIR, name), 'utf8');
}

function makeMon(
  speciesId: string,
  level: number,
  moves: string[],
  speed: number,
  hp = 160
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level, moves);
  mon.stats.hp = hp;
  mon.currentHp = hp;
  mon.stats.speed = speed;
  return mon;
}

function messageTexts(events: BattleEvent[]): string[] {
  return events
    .filter((e): e is { type: 'MESSAGE'; text: string } => e.type === 'MESSAGE')
    .map((e) => e.text);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pokecrystal raw source parity checks', () => {
  it('matches weather_modifiers.asm, move_effects, thunder.asm, core.asm, and text', () => {
    const weatherMods = readRaw('data__battle__weather_modifiers.asm');
    expect(weatherMods).toContain('WEATHER_RAIN, WATER, MORE_EFFECTIVE');
    expect(weatherMods).toContain('WEATHER_RAIN, FIRE,  NOT_VERY_EFFECTIVE');
    expect(weatherMods).toContain('WEATHER_SUN,  FIRE,  MORE_EFFECTIVE');
    expect(weatherMods).toContain('WEATHER_SUN,  WATER, NOT_VERY_EFFECTIVE');
    expect(weatherMods).toContain('WEATHER_RAIN, EFFECT_SOLARBEAM, NOT_VERY_EFFECTIVE');

    const rainAsm = readRaw('engine__battle__move_effects__rain_dance.asm');
    expect(rainAsm).toContain('ld a, WEATHER_RAIN');
    expect(rainAsm).toContain('ld a, 5');

    const sunAsm = readRaw('engine__battle__move_effects__sunny_day.asm');
    expect(sunAsm).toContain('ld a, WEATHER_SUN');
    expect(sunAsm).toContain('ld a, 5');

    const sandAsm = readRaw('engine__battle__move_effects__sandstorm.asm');
    expect(sandAsm).toContain('cp WEATHER_SANDSTORM');
    expect(sandAsm).toContain('jr z, .failed');
    expect(sandAsm).toContain('ld a, 5');

    const thunderAsm = readRaw('engine__battle__move_effects__thunder.asm');
    expect(thunderAsm).toContain('cp WEATHER_RAIN');
    expect(thunderAsm).toContain('cp WEATHER_SUN');
    expect(thunderAsm).toContain('50 percent + 1');

    const coreAsm = readRaw('engine__battle__core.asm');
    expect(coreAsm).toContain('bit SUBSTATUS_UNDERGROUND, a');
    expect(coreAsm).toContain('call GetEighthMaxHP');
    expect(coreAsm).toContain('dec [hl]\n\tjr z, .ended');

    const battleText = readRaw('data__text__battle.asm');
    expect(battleText).toContain('A downpour');
    expect(battleText).toContain('The sunlight got');
    expect(battleText).toContain('A SANDSTORM');
    expect(battleText).toContain('Rain continues to');
    expect(battleText).toContain('The sunlight is');
    expect(battleText).toContain('The rain stopped.');
    expect(battleText).toContain('The sunlight');
    expect(battleText).toContain('subsided.');
  });
});

describe('Weather move duration, messages, refresh, and failure (singles, player and AI)', () => {
  const weatherCases: Array<{
    moveId: 'raindance' | 'sunnyday' | 'sandstorm';
    weather: Exclude<StadiumWeather, 'NONE'>;
    failsIfSame: boolean;
  }> = [
    { moveId: 'raindance', weather: 'RAIN', failsIfSame: false },
    { moveId: 'sunnyday', weather: 'SUN', failsIfSame: false },
    { moveId: 'sandstorm', weather: 'SANDSTORM', failsIfSame: true },
  ];

  for (const side of ['player', 'ai'] as const) {
    for (const tc of weatherCases) {
      it(`${side}: ${tc.moveId} lasts 5 turns and ends on turn 5 with exact messages`, () => {
        const setter = makeMon('geodude', 50, [tc.moveId], 120, 200);
        const other = makeMon('onix', 50, ['splash'], 50, 200);
        const sm = side === 'player'
          ? new BattleStateMachine(setter, other)
          : new BattleStateMachine(other, setter);

        // Turn 1: set weather -> turnsRemaining goes 5 -> 4
        const t1 = sm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? tc.moveId : 'splash',
        });
        expect(sm.weatherState.weather).toBe(tc.weather);
        expect(sm.weatherState.turnsRemaining).toBe(4);
        const t1Msgs = messageTexts(t1.events);
        expect(t1Msgs).toContain(WEATHER_START_TEXT[tc.weather]);
        expect(t1Msgs).toContain(WEATHER_CONTINUE_TEXT[tc.weather]);

        // Keep AI from re-casting during countdown check
        if (side === 'ai') {
          setter.moves = [{ moveId: 'splash', currentPp: 40, maxPp: 40 }];
        }

        // Turns 2-4: continue
        for (const expectedRemaining of [3, 2, 1]) {
          const tn = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
          expect(sm.weatherState.weather).toBe(tc.weather);
          expect(sm.weatherState.turnsRemaining).toBe(expectedRemaining);
          expect(messageTexts(tn.events)).toContain(WEATHER_CONTINUE_TEXT[tc.weather]);
        }

        // Turn 5: weather ends, no sandstorm damage dealt on ending turn
        const t5 = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
        expect(sm.weatherState.weather).toBe('NONE');
        expect(sm.weatherState.turnsRemaining).toBe(0);
        expect(messageTexts(t5.events)).toContain(WEATHER_ENDED_TEXT[tc.weather]);
        expect(t5.events.some((e) => e.type === 'RESIDUAL_DAMAGE' && e.status === 'SANDSTORM')).toBe(false);
      });
    }
  }

  it('Wait: Rain Dance and Sunny Day refresh the 5-turn counter, while Sandstorm fails in Sandstorm', () => {
    const p = makeMon('geodude', 50, ['raindance', 'sunnyday', 'sandstorm'], 120, 200);
    const e = makeMon('onix', 50, ['splash'], 50, 200);
    const sm = new BattleStateMachine(p, e);

    sm.executeRound({ type: 'FIGHT', moveId: 'raindance' });
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(sm.weatherState.turnsRemaining).toBe(3);

    const refreshRain = sm.executeRound({ type: 'FIGHT', moveId: 'raindance' });
    expect(sm.weatherState.weather).toBe('RAIN');
    expect(sm.weatherState.turnsRemaining).toBe(4);
    expect(messageTexts(refreshRain.events)).toContain(WEATHER_START_TEXT.RAIN);
    expect(messageTexts(refreshRain.events)).not.toContain('But it failed!');

    sm.executeRound({ type: 'FIGHT', moveId: 'sunnyday' });
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(sm.weatherState.turnsRemaining).toBe(3);

    const refreshSun = sm.executeRound({ type: 'FIGHT', moveId: 'sunnyday' });
    expect(sm.weatherState.weather).toBe('SUN');
    expect(sm.weatherState.turnsRemaining).toBe(4);
    expect(messageTexts(refreshSun.events)).toContain(WEATHER_START_TEXT.SUN);

    sm.executeRound({ type: 'FIGHT', moveId: 'sandstorm' });
    sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(sm.weatherState.weather).toBe('SANDSTORM');
    expect(sm.weatherState.turnsRemaining).toBe(3);

    const failSand = sm.executeRound({ type: 'FIGHT', moveId: 'sandstorm' });
    expect(messageTexts(failSand.events)).toContain('But it failed!');
    expect(sm.weatherState.weather).toBe('SANDSTORM');
    expect(sm.weatherState.turnsRemaining).toBe(2); // decremented normally, NOT refreshed
  });

  it('weather moves bypass Protect and -6 accuracy stages', () => {
    const p = makeMon('blastoise', 50, ['raindance'], 120, 200);
    const e = makeMon('snorlax', 50, ['protect'], 50, 200);
    const sm = new BattleStateMachine(p, e);
    p.statStages!.acc = -6;
    e.statStages!.eva = 6;
    vi.spyOn(Math, 'random').mockReturnValue(0.9999);

    const res = sm.executeRound({ type: 'FIGHT', moveId: 'raindance' });
    expect(sm.weatherState.weather).toBe('RAIN');
    expect(messageTexts(res.events)).toContain(WEATHER_START_TEXT.RAIN);
  });
});

describe('Weather damage multipliers, Solar Beam, Thunder accuracy, and Freeze prevention', () => {
  const multiplierTable: Array<{
    weather: StadiumWeather;
    moveType: 'Water' | 'Fire' | 'Grass' | 'Normal';
    moveId: string;
    expected: number;
  }> = [
    { weather: 'NONE', moveType: 'Water', moveId: 'surf', expected: 1.0 },
    { weather: 'NONE', moveType: 'Fire', moveId: 'flamethrower', expected: 1.0 },
    { weather: 'NONE', moveType: 'Grass', moveId: 'solarbeam', expected: 1.0 },
    { weather: 'RAIN', moveType: 'Water', moveId: 'surf', expected: 1.5 },
    { weather: 'RAIN', moveType: 'Fire', moveId: 'flamethrower', expected: 0.5 },
    { weather: 'RAIN', moveType: 'Grass', moveId: 'solarbeam', expected: 0.5 },
    { weather: 'RAIN', moveType: 'Grass', moveId: 'razorleaf', expected: 1.0 },
    { weather: 'RAIN', moveType: 'Normal', moveId: 'tackle', expected: 1.0 },
    { weather: 'SUN', moveType: 'Fire', moveId: 'flamethrower', expected: 1.5 },
    { weather: 'SUN', moveType: 'Water', moveId: 'surf', expected: 0.5 },
    { weather: 'SUN', moveType: 'Grass', moveId: 'solarbeam', expected: 1.0 },
    { weather: 'SANDSTORM', moveType: 'Water', moveId: 'surf', expected: 1.0 },
    { weather: 'SANDSTORM', moveType: 'Fire', moveId: 'flamethrower', expected: 1.0 },
    { weather: 'SANDSTORM', moveType: 'Grass', moveId: 'solarbeam', expected: 1.0 },
  ];

  it.each(multiplierTable)(
    'multiplier in $weather for $moveType ($moveId) = $expected',
    ({ weather, moveType, moveId, expected }) => {
      expect(getWeatherDamageMultiplier(moveType, weather, moveId)).toBe(expected);
    }
  );

  it('Thunder always hits in Rain (ignoring -6 acc / +6 eva) and has 50% accuracy in Sun', () => {
    expect(getThunderWeatherAccuracy('thunder', 70, 'NONE')).toBe(70);
    expect(getThunderWeatherAccuracy('thunder', 70, 'SANDSTORM')).toBe(70);
    expect(getThunderWeatherAccuracy('thunder', 70, 'RAIN')).toBe('ALWAYS_HIT');
    expect(getThunderWeatherAccuracy('thunder', 70, 'SUN')).toBe(50);
    expect(getThunderWeatherAccuracy('surf', 100, 'RAIN')).toBe(100);

    // Real battle turn: Rain Thunder hits even with worst accuracy/evasion and rng=0.999
    const p = makeMon('zapdos', 50, ['thunder'], 120, 200);
    const e = makeMon('snorlax', 50, ['splash'], 50, 400);
    const rainSm = new BattleStateMachine(p, e, false, { stadiumRules: { weather: 'RAIN' } });
    p.statStages!.acc = -6;
    e.statStages!.eva = 6;
    vi.spyOn(Math, 'random').mockReturnValue(0.999);

    const rainRes = rainSm.executeRound({ type: 'FIGHT', moveId: 'thunder' });
    expect(rainRes.events.some((ev) => ev.type === 'MISS')).toBe(false);
    expect(rainRes.events.some((ev) => ev.type === 'DAMAGE')).toBe(true);

    // Real battle turn: Sun Thunder misses at 0.51 and hits at 0.49
    const sunSm = new BattleStateMachine(
      makeMon('zapdos', 50, ['thunder'], 120, 200),
      makeMon('snorlax', 50, ['splash'], 50, 400),
      false,
      { stadiumRules: { weather: 'SUN' } }
    );
    vi.spyOn(Math, 'random').mockReturnValue(0.51);
    const missRes = sunSm.executeRound({ type: 'FIGHT', moveId: 'thunder' });
    expect(missRes.events.some((ev) => ev.type === 'MISS')).toBe(true);

    vi.spyOn(Math, 'random').mockReturnValue(0.49);
    const hitRes = sunSm.executeRound({ type: 'FIGHT', moveId: 'thunder' });
    expect(hitRes.events.some((ev) => ev.type === 'DAMAGE')).toBe(true);
  });

  it('Solar Beam charges in Rain and deals 0.5x damage compared to clear weather', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const runSolarBeam = (weather: StadiumWeather): number => {
      const p = makeMon('venusaur', 50, ['solarbeam'], 120, 300);
      const e = makeMon('snorlax', 50, ['splash'], 50, 500);
      const sm = new BattleStateMachine(p, e, false, { stadiumRules: { weather } });
      const t1 = sm.executeRound({ type: 'FIGHT', moveId: 'solarbeam' });
      expect(messageTexts(t1.events).some((m) => m.includes('took in sunlight'))).toBe(true);
      const t2 = sm.executeRound({ type: 'FIGHT', moveId: 'solarbeam' });
      const dmgEvent = t2.events.find((ev) => ev.type === 'DAMAGE') as { damage: number } | undefined;
      return dmgEvent?.damage ?? 0;
    };

    const clearDmg = runSolarBeam('NONE');
    const rainDmg = runSolarBeam('RAIN');
    expect(clearDmg).toBeGreaterThan(0);
    expect(rainDmg).toBeGreaterThan(0);
    expect(rainDmg).toBeLessThan(clearDmg);
    expect(rainDmg / clearDmg).toBeCloseTo(0.5, 1);
  });

  it('prevents freezing in Sun for both primary and secondary FRZ effects', () => {
    expect(isFreezeBlockedByWeather('SUN')).toBe(true);
    expect(isFreezeBlockedByWeather('NONE')).toBe(false);
    expect(isFreezeBlockedByWeather('RAIN')).toBe(false);
    expect(isFreezeBlockedByWeather('SANDSTORM')).toBe(false);

    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    const attacker = makeMon('articuno', 50, ['icebeam'], 100, 200);
    const defender = makeMon('snorlax', 50, ['splash'], 50, 200);
    const secMove: MoveData = {
      ...PokemonFactory.getMoveData('icebeam'),
      secondaryStatus: { status: 'FRZ', chance: 1.0 },
    };
    const sunEvents: BattleEvent[] = [];
    applyPostDamageEffects({
      attacker,
      defender,
      move: secMove,
      events: sunEvents,
      damage: 10,
      effectiveness: 1,
      hitSubstitute: false,
      wentFirst: true,
      statLabels: { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', acc: 'Accuracy', eva: 'Evasion' },
      weather: 'SUN',
    });
    expect(defender.status).toBe('NONE');

    const priEvents: BattleEvent[] = [];
    const primaryFrzMove: MoveData = {
      id: 'testfreeze',
      name: 'Test Freeze',
      type: 'Ice',
      category: 'Status',
      power: 0,
      accuracy: 100,
      pp: 10,
      priority: 0,
      inflictsStatus: 'FRZ',
    };
    executeMove({
      attacker,
      defender,
      move: primaryFrzMove,
      events: priEvents,
      furyCutterStreaks: new Map(),
      weather: 'SUN',
    });
    expect(defender.status).toBe('NONE');
    expect(messageTexts(priEvents)).toContain('But it failed!');
  });
});

describe('Weather healing moves table (preserved modern 2/3, 1/4, 1/2 rule)', () => {
  const healMoves = ['synthesis', 'morningsun', 'moonlight'] as const;
  const cases: Array<{ weather: StadiumWeather; expectedHeal: number }> = [
    { weather: 'NONE', expectedHeal: 60 },
    { weather: 'SUN', expectedHeal: 80 },
    { weather: 'RAIN', expectedHeal: 30 },
    { weather: 'SANDSTORM', expectedHeal: 30 },
  ];

  for (const moveId of healMoves) {
    for (const { weather, expectedHeal } of cases) {
      it(`${moveId} in ${weather} heals ${expectedHeal}/120 HP`, () => {
        const p = makeMon('venusaur', 50, [moveId], 120, 120);
        p.currentHp = 20;
        const e = makeMon('snorlax', 50, ['splash'], 50, 200);
        const sm = new BattleStateMachine(p, e, false, { stadiumRules: { weather } });
        const res = sm.executeRound({ type: 'FIGHT', moveId });
        const healEvent = res.events.find((ev) => ev.type === 'HEAL') as { healedAmount: number } | undefined;
        expect(healEvent?.healedAmount).toBe(expectedHeal);
        const expectedSandDmg = weather === 'SANDSTORM' ? 15 : 0; // 120 / 8 = 15 for Grass/Poison Venusaur
        expect(p.currentHp).toBe(20 + expectedHeal - expectedSandDmg);
      });
    }
  }
});

describe('Sandstorm residual damage, immunities, underground, Stadium, and Doubles', () => {
  const immunityTable: Array<{ species: string; expectedDmg: number }> = [
    { species: 'geodude', expectedDmg: 0 },   // Rock/Ground
    { species: 'sandshrew', expectedDmg: 0 }, // Ground
    { species: 'skarmory', expectedDmg: 0 },  // Steel/Flying
    { species: 'snorlax', expectedDmg: 20 },  // Normal: 160 / 8 = 20
    { species: 'blastoise', expectedDmg: 20 }, // Water: 160 / 8 = 20
  ];

  it.each(immunityTable)(
    'Sandstorm deals $expectedDmg damage to $species (maxHp=160)',
    ({ species, expectedDmg }) => {
      const p = makeMon(species, 50, ['splash'], 120, 160);
      const e = makeMon('onix', 50, ['splash'], 50, 160);
      const sm = new BattleStateMachine(p, e, false, { stadiumRules: { weather: 'SANDSTORM' } });
      const res = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
      const sandEvt = res.events.find(
        (ev) => ev.type === 'RESIDUAL_DAMAGE' && ev.targetId === p.uid && ev.status === 'SANDSTORM'
      ) as { damage: number } | undefined;
      expect(sandEvt?.damage ?? 0).toBe(expectedDmg);
      expect(p.currentHp).toBe(160 - expectedDmg);
    }
  );

  it('Underground (Dig) combatant is immune to Sandstorm damage', () => {
    const p = makeMon('snorlax', 50, ['dig'], 120, 160);
    const e = makeMon('onix', 50, ['splash'], 50, 160);
    const sm = new BattleStateMachine(p, e, false, { stadiumRules: { weather: 'SANDSTORM' } });

    const t1 = sm.executeRound({ type: 'FIGHT', moveId: 'dig' });
    expect(getVolatile(sm.volatiles, p.uid).semiInvulnerable).toBe('UNDERGROUND');
    expect(t1.events.some((ev) => ev.type === 'RESIDUAL_DAMAGE' && ev.targetId === p.uid)).toBe(false);
    expect(p.currentHp).toBe(160);
  });

  it('Persistent Stadium weather never expires, and Doubles applies Sandstorm to all non-immune slots', () => {
    const p1 = makeMon('snorlax', 50, ['splash'], 120, 160);
    const p2 = makeMon('geodude', 50, ['splash'], 110, 160);
    const e1 = makeMon('blastoise', 50, ['splash'], 60, 160);
    const e2 = makeMon('skarmory', 50, ['splash'], 50, 160);
    const sm = new BattleStateMachine(p1, e1, false, {
      isDoubleBattle: true,
      playerPartner: p2,
      enemyPartner: e2,
      stadiumRules: { isDoubleBattle: true, weather: 'SANDSTORM' },
    });

    for (let i = 0; i < 6; i++) {
      sm.executeDoubleRound({ type: 'FIGHT', moveId: 'splash' }, { type: 'FIGHT', moveId: 'splash' });
    }
    expect(sm.weatherState.weather).toBe('SANDSTORM');
    expect(sm.weatherState.turnsRemaining).toBe(0);
    expect(p1.currentHp).toBe(40); // 160 - 6 * 20
    expect(e1.currentHp).toBe(40); // 160 - 6 * 20
    expect(p2.currentHp).toBe(160); // Rock/Ground immune
    expect(e2.currentHp).toBe(160); // Steel immune
  });
});
