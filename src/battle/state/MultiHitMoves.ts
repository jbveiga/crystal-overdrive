/**
 * @fileoverview Multi-hit, double-hit, Twineedle (poison multi-hit), and Triple Kick execution, pure logic.
 * @module battle/state/MultiHitMoves
 * @layer battle
 *
 * Follows pokecrystal:
 * - BattleCommand_EndLoop (engine/battle/effect_commands.asm)
 * - BattleCommand_SuperEffectiveLoopText (engine/battle/effect_commands.asm)
 * - BattleCommand_TripleKick / BattleCommand_KickCounter (engine/battle/move_effects/triple_kick.asm)
 * - MultiHit / PoisonMultiHit / TripleKick scripts (data/moves/effects.asm)
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { DamageCalculator, type DamageResult } from '../DamageCalculator';
import type { VolatileState } from './VolatileStatus';
import { applyDamageWithSubstituteAndEndure } from './ProtectAndSubstituteMoves';

export type MultiHitKind = NonNullable<MoveData['multiHit']>;

/**
 * Rolls the planned hit count matching pokecrystal BattleCommand_EndLoop:
 * - `'2'` (Double Kick, Bonemerang, Twineedle): always 2 hits.
 * - `'2-5'` (EFFECT_MULTI_HIT): 2 (37.5%), 3 (37.5%), 4 (12.5%), 5 (12.5%).
 * - `'triplekick'` (EFFECT_TRIPLE_KICK): uniform 1, 2, or 3 hits (1/3 each).
 */
export function rollMultiHitCount(kind: MultiHitKind, rng: () => number = Math.random): number {
  if (kind === '2') return 2;
  if (kind === 'triplekick') {
    return 1 + Math.floor(rng() * 3);
  }
  const first = Math.floor(rng() * 4);
  if (first < 2) {
    return first + 2;
  }
  return Math.floor(rng() * 4) + 2;
}

export interface MultiHitDamageOptions {
  reflectActive?: boolean;
  lightScreenActive?: boolean;
  focusEnergyActive?: boolean;
  defenderIdentified?: boolean;
}

/**
 * Executes a multi-hit move loop, emitting per-hit DAMAGE events, critical messages,
 * a single effectiveness message on the first hit (matching BattleCommand_SuperEffectiveLoopText),
 * and the final hit-count message. Stops early if the defender faints or is immune.
 */
export function executeMultiHitMove(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  effectiveMove: MoveData,
  kind: MultiHitKind,
  events: BattleEvent[],
  defenderVolatile?: VolatileState,
  damageOptions?: MultiHitDamageOptions
): DamageResult {
  const plannedHits = rollMultiHitCount(kind);
  let hitsLanded = 0;
  let lastResult: DamageResult = {
    damage: 0,
    effectiveness: 1,
    isCritical: false,
    isStab: false,
  };

  for (let hitIndex = 0; hitIndex < plannedHits; hitIndex++) {
    if (defender.currentHp <= 0) break;

    const hitMove =
      kind === 'triplekick'
        ? { ...effectiveMove, power: effectiveMove.power * (hitIndex + 1) }
        : effectiveMove;

    const result = DamageCalculator.calculate(attacker, defender, hitMove, damageOptions);
    const dmgOutcome = applyDamageWithSubstituteAndEndure(
      defender,
      defenderVolatile,
      result.damage,
      events
    );
    lastResult = dmgOutcome.hitSubstitute
      ? { ...result, damage: 0 }
      : { ...result, damage: dmgOutcome.appliedDamage };

    events.push({
      type: 'DAMAGE',
      targetId: defender.uid,
      damage: dmgOutcome.appliedDamage,
      remainingHp: defender.currentHp,
      effectiveness: result.effectiveness,
      isCritical: result.isCritical,
    });

    if (dmgOutcome.endured) {
      events.push({ type: 'MESSAGE', text: `${defender.nickname} ENDURED the hit!` });
    }

    if (result.isCritical) {
      events.push({ type: 'MESSAGE', text: 'A critical hit!' });
    }

    if (hitIndex === 0) {
      if (result.effectiveness >= 2) {
        events.push({ type: 'MESSAGE', text: "It's super effective!" });
      } else if (result.effectiveness > 0 && result.effectiveness < 1) {
        events.push({ type: 'MESSAGE', text: "It's not very effective..." });
      } else if (result.effectiveness === 0) {
        events.push({ type: 'MESSAGE', text: `It doesn't affect ${defender.nickname}...` });
      }
    }

    if (result.effectiveness === 0) break;

    // BuildOpponentRage (effect_commands.asm:2422-2450; inside loop for MultiHit/PoisonMultiHit/TripleKick)
    if (defenderVolatile?.rageActive && defender.currentHp > 0 && defenderVolatile.rageCounter < 255) {
      defenderVolatile.rageCounter++;
      events.push({ type: 'MESSAGE', text: `${defender.nickname}'s RAGE is building!` });
    }

    hitsLanded++;
  }

  if (hitsLanded > 0) {
    events.push({
      type: 'MESSAGE',
      text: `Hit ${hitsLanded} time${hitsLanded === 1 ? '' : 's'}!`,
    });
  }

  return lastResult;
}
