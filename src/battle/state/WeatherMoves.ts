/**
 * @fileoverview Weather moves and active battle weather mechanics: Rain Dance, Sunny Day, and Sandstorm.
 * @module battle/state/WeatherMoves
 * @layer battle
 * @sections L1-48: Types & Constants | L49-128: Modifiers & Helpers | L129-195: Move Executor & End-of-Turn Tick
 *
 * Follows pokecrystal:
 * - engine/battle/move_effects/rain_dance.asm (BattleCommand_StartRain)
 * - engine/battle/move_effects/sunny_day.asm (BattleCommand_StartSun)
 * - engine/battle/move_effects/sandstorm.asm (BattleCommand_StartSandstorm)
 * - engine/battle/move_effects/thunder.asm (BattleCommand_ThunderAccuracy)
 * - engine/battle/misc.asm (DoWeatherModifiers)
 * - data/battle/weather_modifiers.asm (WeatherTypeModifiers, WeatherMoveModifiers)
 * - engine/battle/core.asm (HandleWeather)
 * - engine/battle/effect_commands.asm (.ThunderRain, BattleCommand_FreezeTarget, BattleCommand_SkipSunCharge)
 * - data/text/battle.asm (DownpourText, SunGotBrightText, SandstormBrewedText, WeatherMessages, WeatherEndedMessages)
 */

import type { MoveData, PokemonType } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';

/** Active battle weather state matching wBattleWeather and wWeatherCount in pokecrystal. */
export interface WeatherState {
  weather: StadiumWeather;
  /** Turns remaining (5 when set by a move; 0 for persistent Stadium/arena weather or NONE). */
  turnsRemaining: number;
}

export const WEATHER_MOVE_IDS: ReadonlySet<string> = new Set([
  'raindance',
  'sunnyday',
  'sandstorm',
]);

export const WEATHER_START_TEXT: Record<Exclude<StadiumWeather, 'NONE'>, string> = {
  RAIN: 'A downpour started!',
  SUN: 'The sunlight got bright!',
  SANDSTORM: 'A sandstorm brewed!',
};

export const WEATHER_CONTINUE_TEXT: Record<Exclude<StadiumWeather, 'NONE'>, string> = {
  RAIN: 'Rain continues to fall.',
  SUN: 'The sunlight is strong.',
  SANDSTORM: 'The sandstorm rages.',
};

export const WEATHER_ENDED_TEXT: Record<Exclude<StadiumWeather, 'NONE'>, string> = {
  RAIN: 'The rain stopped.',
  SUN: 'The sunlight faded.',
  SANDSTORM: 'The sandstorm subsided.',
};

export function createWeatherState(initialWeather: StadiumWeather = 'NONE'): WeatherState {
  return {
    weather: initialWeather,
    turnsRemaining: 0,
  };
}

/**
 * Calculates the weather damage multiplier matching DoWeatherModifiers in engine/battle/misc.asm
 * and WeatherTypeModifiers / WeatherMoveModifiers in data/battle/weather_modifiers.asm:
 * - Sun: Fire 1.5x, Water 0.5x
 * - Rain: Water 1.5x, Fire 0.5x, Solar Beam 0.5x
 * - Sandstorm: no damage modifier in Crystal
 */
export function getWeatherDamageMultiplier(
  moveType: PokemonType,
  weather: StadiumWeather = 'NONE',
  moveId?: string
): number {
  let mult = 1.0;
  if (weather === 'SUN') {
    if (moveType === 'Fire') mult = 1.5;
    else if (moveType === 'Water') mult = 0.5;
  } else if (weather === 'RAIN') {
    if (moveType === 'Water') mult = 1.5;
    else if (moveType === 'Fire') mult = 0.5;
    if (moveId === 'solarbeam') {
      mult *= 0.5;
    }
  }
  return mult;
}

/**
 * Resolves Thunder's accuracy under active weather:
 * - Rain: 'ALWAYS_HIT' (bypasses accuracy & evasion stages, matching .ThunderRain in effect_commands.asm)
 * - Sun: 50% (matching engine/battle/move_effects/thunder.asm: 50 percent + 1)
 * - Otherwise: baseAccuracy
 */
export function getThunderWeatherAccuracy(
  moveId: string,
  baseAccuracy: number,
  weather: StadiumWeather = 'NONE'
): number | 'ALWAYS_HIT' {
  if (moveId !== 'thunder') return baseAccuracy;
  if (weather === 'RAIN') return 'ALWAYS_HIT';
  if (weather === 'SUN') return 50;
  return baseAccuracy;
}

/**
 * Returns true if freezing a target is blocked by strong sunlight
 * (BattleCommand_FreezeTarget in engine/battle/effect_commands.asm).
 */
export function isFreezeBlockedByWeather(weather: StadiumWeather = 'NONE'): boolean {
  return weather === 'SUN';
}

/**
 * Executes Rain Dance, Sunny Day, or Sandstorm.
 * - Rain Dance and Sunny Day always succeed and reset the counter to 5 turns.
 * - Sandstorm fails if weather is already SANDSTORM (matches sandstorm.asm).
 * Returns true if the move was handled.
 */
export function executeWeatherMove(
  move: MoveData,
  weatherState: WeatherState,
  events: BattleEvent[]
): boolean {
  switch (move.id) {
    case 'raindance': {
      weatherState.weather = 'RAIN';
      weatherState.turnsRemaining = 5;
      events.push({ type: 'MESSAGE', text: WEATHER_START_TEXT.RAIN });
      return true;
    }

    case 'sunnyday': {
      weatherState.weather = 'SUN';
      weatherState.turnsRemaining = 5;
      events.push({ type: 'MESSAGE', text: WEATHER_START_TEXT.SUN });
      return true;
    }

    case 'sandstorm': {
      if (weatherState.weather === 'SANDSTORM') {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      weatherState.weather = 'SANDSTORM';
      weatherState.turnsRemaining = 5;
      events.push({ type: 'MESSAGE', text: WEATHER_START_TEXT.SANDSTORM });
      return true;
    }

    default:
      return false;
  }
}

/**
 * Advances active weather at end of turn (matches HandleWeather in engine/battle/core.asm).
 * Returns true if Sandstorm residual damage should be applied this turn.
 * Note: In Crystal, when wWeatherCount decrements to 0, the weather ends immediately
 * and Sandstorm does NOT deal damage on that final turn.
 */
export function tickWeatherEndOfTurn(
  weatherState: WeatherState,
  events: BattleEvent[]
): boolean {
  const active = weatherState.weather;
  if (active === 'NONE') return false;

  if (weatherState.turnsRemaining > 0) {
    weatherState.turnsRemaining--;
    if (weatherState.turnsRemaining === 0) {
      events.push({ type: 'MESSAGE', text: WEATHER_ENDED_TEXT[active] });
      weatherState.weather = 'NONE';
      return false;
    }
  }

  events.push({ type: 'MESSAGE', text: WEATHER_CONTINUE_TEXT[active] });
  return active === 'SANDSTORM';
}
