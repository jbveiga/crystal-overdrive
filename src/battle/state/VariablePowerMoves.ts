/**
 * @fileoverview Moves whose power or damage is worked out during the turn, pure logic.
 * @module battle/state/VariablePowerMoves
 * @layer battle
 *
 * Follows pokecrystal: engine/battle/move_effects/{return,frustration,magnitude,present,beat_up}.asm,
 * BattleCommand_ConstantDamage (Flail, Reversal, Psywave) and data/moves/{flail_reversal,magnitude,present}_power.asm.
 */

import { Dex } from '@pkmn/dex';
import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';
import { EffectivenessHelper } from '../EffectivenessHelper';

/** `n percent` in the original is n * $ff / 100, rounded down. */
const pct = (n: number): number => Math.floor((n * 255) / 100);

/** [highest HP bar pixels out of 48, power] */
const FLAIL_REVERSAL_POWER: ReadonlyArray<readonly [number, number]> = [
  [1, 200], [4, 150], [9, 100], [16, 80], [32, 40], [48, 20],
];
/** [highest random byte, power, magnitude] */
const MAGNITUDE_POWER: ReadonlyArray<readonly [number, number, number]> = [
  [pct(5) + 1, 10, 4], [pct(15), 30, 5], [pct(35), 50, 6], [pct(65) + 1, 70, 7],
  [pct(85) + 1, 90, 8], [pct(95), 110, 9], [pct(100), 150, 10],
];
/** [highest random byte, power]; any higher byte heals the target instead. */
const PRESENT_POWER: ReadonlyArray<readonly [number, number]> = [
  [pct(40), 40], [pct(70) + 1, 80], [pct(80), 120],
];

const randomByte = (): number => Math.floor(Math.random() * 256);

export function flailReversalPower(currentHp: number, maxHp: number): number {
  let numerator = currentHp * 48;
  let divisor = maxHp;
  // The original divides both by 4 when max HP does not fit in one byte.
  if (maxHp > 255) {
    numerator = Math.floor(numerator / 4);
    divisor = Math.floor(maxHp / 4);
  }
  const pixels = Math.floor(numerator / divisor);
  return (FLAIL_REVERSAL_POWER.find(([max]) => pixels <= max) ?? FLAIL_REVERSAL_POWER[5])[1];
}

/** Happiness 0-2 gives Return power 0 (no damage), as in the original. */
export function returnPower(friendship: number): number {
  return Math.floor((friendship * 10) / 25);
}

export function frustrationPower(friendship: number): number {
  return Math.floor(((255 - friendship) * 10) / 25);
}

export function magnitudeRoll(byte: number): { power: number; magnitude: number } {
  const [, power, magnitude] = MAGNITUDE_POWER.find(([max]) => byte <= max)!;
  return { power, magnitude };
}

/** null means the gift heals. */
export function presentPower(byte: number): number | null {
  return PRESENT_POWER.find(([max]) => byte <= max)?.[1] ?? null;
}

/** Uniform from 1 to floor(level * 1.5) - 1. */
export function psywaveDamage(level: number): number {
  const limit = level + Math.floor(level / 2);
  // A level 1 user would loop for ever in the original; give it 1 damage.
  return limit <= 1 ? 1 : 1 + Math.floor(Math.random() * (limit - 1));
}

/**
 * Works out the move to use this turn. Returns null when the move has already
 * finished without dealing damage (Present's healing gift).
 */
export function resolveVariablePower(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  events: BattleEvent[]
): MoveData | null {
  switch (move.id) {
    case 'flail':
    case 'reversal':
      return { ...move, power: flailReversalPower(attacker.currentHp, attacker.stats.hp) };
    case 'return':
      return { ...move, power: returnPower(attacker.friendship ?? 70) };
    case 'frustration':
      return { ...move, power: frustrationPower(attacker.friendship ?? 70) };
    case 'magnitude': {
      const { power, magnitude } = magnitudeRoll(randomByte());
      events.push({ type: 'MESSAGE', text: `Magnitude ${magnitude}!` });
      return { ...move, power };
    }
    case 'present': {
      // An immune target makes the whole move fail before the gift is rolled.
      if (EffectivenessHelper.calculateMultiplier(move.type, defender.types) === 0) {
        return { ...move, power: 1 };
      }
      const power = presentPower(randomByte());
      if (power !== null) return { ...move, power };
      healWithPresent(defender, events);
      return null;
    }
    default:
      return move;
  }
}

function healWithPresent(target: PokemonInstance, events: BattleEvent[]): void {
  if (target.currentHp >= target.stats.hp) {
    events.push({ type: 'MESSAGE', text: `${target.nickname} couldn't receive the gift!` });
    return;
  }
  const before = target.currentHp;
  target.currentHp = Math.min(target.stats.hp, before + Math.max(1, Math.floor(target.stats.hp / 4)));
  events.push({ type: 'HEAL', targetId: target.uid, healedAmount: target.currentHp - before, remainingHp: target.currentHp });
  events.push({ type: 'MESSAGE', text: `${target.nickname} regained health!` });
}

/**
 * Beat Up: one hit per party member that is neither fainted nor statused, using that
 * member's level and species base Attack against the target's species base Defense.
 * No party means a wild Pokémon, which makes a single ordinary hit.
 */
export function executeBeatUp(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  party: PokemonInstance[] | undefined,
  events: BattleEvent[]
): void {
  const gen2 = Dex.forGen(2);
  const members = party
    ? party
        .map((m) => (m.uid === attacker.uid ? attacker : m))
        .filter((m) => !m.isEgg && m.currentHp > 0 && m.status === 'NONE')
    : [attacker];

  if (members.length === 0) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return;
  }

  for (const member of members) {
    if (defender.currentHp <= 0) break;
    events.push({ type: 'MESSAGE', text: `${member.nickname}'s attack!` });

    const hitter = party
      ? {
          ...attacker,
          level: member.level,
          status: 'NONE' as const,
          statStages: undefined,
          stats: { ...attacker.stats, attack: gen2.species.get(member.speciesId).baseStats.atk },
        }
      : attacker;
    const target = party
      ? {
          ...defender,
          statStages: undefined,
          stats: { ...defender.stats, defense: gen2.species.get(defender.speciesId).baseStats.def },
        }
      : defender;

    // Beat Up has no STAB in data/moves/effects.asm (BeatUp skips `stab`).
    const result = DamageCalculator.calculate(hitter, target, move, { noStab: true });
    defender.currentHp = Math.max(0, defender.currentHp - result.damage);
    events.push({
      type: 'DAMAGE',
      targetId: defender.uid,
      damage: result.damage,
      remainingHp: defender.currentHp,
      effectiveness: result.effectiveness,
      isCritical: result.isCritical,
    });
    if (result.isCritical) events.push({ type: 'MESSAGE', text: 'A critical hit!' });
    if (result.effectiveness === 0) {
      events.push({ type: 'MESSAGE', text: `It doesn't affect ${defender.nickname}...` });
      break;
    }
    if (result.effectiveness >= 2) events.push({ type: 'MESSAGE', text: "It's super effective!" });
    else if (result.effectiveness < 1) events.push({ type: 'MESSAGE', text: "It's not very effective..." });
  }
}
