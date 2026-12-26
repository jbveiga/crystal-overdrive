/**
 * @fileoverview Multi-turn move mechanics: charging, semi-invulnerability, recharge, rampage, and Rollout/Defense Curl.
 * @module battle/state/MultiTurnMoves
 * @layer battle
 * @sections L1-66: Header & Move Sets | L67-121: Lock & Recharge | L122-218: Charge & Semi-Invulnerability | L219-306: Rampage, Rollout & Defense Curl
 *
 * Follows pokecrystal:
 * - engine/battle/effect_commands.asm (BattleCommand_CheckCharge, BattleCommand_Charge,
 *   BattleCommand_SkipSunCharge, BattleCommand_RechargeNextTurn, BattleCommand_CheckRampage,
 *   BattleCommand_Rampage, BattleCommand_DoubleFlyingDamage, BattleCommand_DoubleUndergroundDamage,
 *   .FlyDigMoves, CantMove, CheckPlayerTurn/CheckEnemyTurn)
 * - engine/battle/move_effects/rollout.asm (BattleCommand_CheckRollout, BattleCommand_RolloutPower)
 * - engine/battle/core.asm (CheckPlayerLockedIn, CheckEnemyLockedIn)
 * - data/moves/effects.asm (Fly, Dig, Solarbeam, SkullBash, SkyAttack, RazorWind, HyperBeam, Rampage, Rollout, DefenseCurl)
 * - data/text/common_2.asm (_BattleMadeWhirlwindText .. _BattleDugText)
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent, StadiumWeather } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { hasNoUsableMoves } from './SpecialOutcomeMoves';
import { clearMultiTurnVolatile, type VolatileState } from './VolatileStatus';

/** Gen 2 charging move messages from data/text/common_2.asm. */
export const CHARGING_MOVE_TEXT: Record<string, string> = {
  razorwind: 'made a whirlwind!',
  solarbeam: 'took in sunlight!',
  skullbash: 'lowered its head!',
  skyattack: 'is glowing!',
  fly: 'flew up high!',
  dig: 'dug a hole!',
};

/** Gen 2 recharge moves (EFFECT_HYPER_BEAM). */
export const RECHARGE_MOVE_IDS: ReadonlySet<string> = new Set(['hyperbeam']);

/** Gen 2 rampage moves (EFFECT_RAMPAGE). */
export const RAMPAGE_MOVE_IDS: ReadonlySet<string> = new Set([
  'outrage',
  'thrash',
  'petaldance',
]);

/** Moves that can hit a FLYING opponent (.FlyDigMoves in effect_commands.asm). */
export const FLYING_COUNTER_MOVES: ReadonlySet<string> = new Set([
  'gust',
  'whirlwind',
  'thunder',
  'twister',
]);

/** Moves that can hit an UNDERGROUND opponent (.DigMoves in effect_commands.asm). */
export const UNDERGROUND_COUNTER_MOVES: ReadonlySet<string> = new Set([
  'earthquake',
  'fissure',
  'magnitude',
]);

/** Moves that deal double damage to a FLYING opponent (BattleCommand_DoubleFlyingDamage). */
export const DOUBLE_FLYING_DAMAGE_MOVES: ReadonlySet<string> = new Set(['gust', 'twister']);

/** Moves that deal double damage to an UNDERGROUND opponent (BattleCommand_DoubleUndergroundDamage). */
export const DOUBLE_UNDERGROUND_DAMAGE_MOVES: ReadonlySet<string> = new Set([
  'earthquake',
  'magnitude',
]);

const MAX_ROLLOUT_COUNT = 5;

/**
 * Returns the move ID a combatant is locked into (charging, rampage, or rollout),
 * matching CheckPlayerLockedIn / CheckEnemyLockedIn in engine/battle/core.asm.
 */
export function getLockedMoveId(
  volatiles: Map<string, VolatileState>,
  uid: string
): string | null {
  const v = volatiles.get(uid);
  if (!v) return null;
  if (v.bideTurns > 0) return 'bide';
  return v.chargingMoveId ?? v.rampageMoveId ?? v.rolloutMoveId ?? null;
}

/**
 * CheckPlayerLockedIn (engine/battle/core.asm): recharge, charge, rampage and Rollout get no
 * battle menu. Bide and Encore are not in it; their menu stays and only the move list is skipped.
 */
export function isBattleMenuSkipped(volatile: VolatileState | undefined): boolean {
  return Boolean(
    volatile &&
      (volatile.mustRecharge ||
        volatile.chargingMoveId ||
        volatile.rampageMoveId ||
        volatile.rolloutMoveId)
  );
}

/**
 * The move FIGHT uses without asking; `lockedId` is BattleStateMachine.getLockedMoveId.
 * As `doturn`: Encore and Rollout hits spend PP; recharge, charge, rampage and Bide do not.
 */
export function getForcedFightMove(
  volatile: VolatileState | undefined,
  lockedId: string | null
): { moveId: string; spendsPp: boolean } | null {
  const moveId = volatile?.mustRecharge ? 'hyperbeam' : lockedId;
  const free =
    volatile?.mustRecharge || volatile?.chargingMoveId || volatile?.rampageMoveId || volatile?.bideTurns;
  return moveId ? { moveId, spendsPp: !free } : null;
}

/** The FIGHT shortcut for one of the player's Pokémon: a locked move, or a forced Struggle. */
export function getBattleForcedMove(
  battle: {
    volatiles: Map<string, VolatileState>;
    getLockedMoveId: (uid: string) => string | null;
    playerPokemon: PokemonInstance;
    playerPartner?: PokemonInstance;
  },
  uid: string
): { moveId: string; spendsPp: boolean } | null {
  const volatile = battle.volatiles.get(uid);
  const forced = getForcedFightMove(volatile, battle.getLockedMoveId(uid));
  if (forced) return forced;
  // No usable move (all 0 PP, or PP left only on the disabled move): FIGHT is Struggle (CheckPlayerHasUsableMoves)
  const pkmn = [battle.playerPokemon, battle.playerPartner].find((p) => p?.uid === uid);
  return pkmn && hasNoUsableMoves(pkmn, volatile)
    ? { moveId: 'struggle', spendsPp: false }
    : null;
}

/** `.continuousmoves` of BattleCommand_DoTurn (Dig shares EFFECT_FLY): they print before "used". */
const CONTINUOUS_MOVE_IDS: ReadonlySet<string> = new Set([
  'razorwind', 'skyattack', 'skullbash', 'solarbeam', 'fly', 'dig', 'rollout', 'bide',
  'outrage', 'thrash', 'petaldance',
]);

/**
 * BattleCommand_DoTurn (effect_commands.asm): one PP per turn that gets to act. Struggle, a charge
 * release, a rampage and Bide are free. False when the slot is empty and the move must end.
 */
export function spendMovePp(
  pkmn: PokemonInstance,
  move: MoveData,
  volatile: VolatileState | undefined,
  events: BattleEvent[]
): boolean {
  const free =
    move.id === 'struggle' ||
    volatile?.chargingMoveId === move.id ||
    volatile?.rampageMoveId === move.id ||
    (move.id === 'bide' && (volatile?.bideTurns ?? 0) > 0);
  const slot = free ? undefined : pkmn.moves.find((m) => m.moveId === move.id);
  if (!slot) return true;
  if (slot.currentPp > 0) {
    slot.currentPp--;
    return true;
  }
  if (CONTINUOUS_MOVE_IDS.has(move.id)) {
    events.push({ type: 'MESSAGE', text: `${pkmn.nickname} has no PP left for ${move.name}!` });
  } else {
    events.push({ type: 'MESSAGE', text: `${pkmn.nickname} used ${move.name}!` });
    events.push({ type: 'MESSAGE', text: 'But no PP is left for the move!' });
  }
  return false;
}

/** True when the combatant must skip its next turn to recharge (SUBSTATUS_RECHARGE). */
export function isMustRecharge(
  volatiles: Map<string, VolatileState>,
  uid: string
): boolean {
  return Boolean(volatiles.get(uid)?.mustRecharge);
}

/**
 * Clears multi-turn move state and Fury Cutter count when a turn is prevented
 * (mirrors CantMove in engine/battle/effect_commands.asm).
 */
export function clearMultiTurnOnCantMove(
  volatile: VolatileState | undefined,
  uid: string,
  furyCutterStreaks: Map<string, number>
): void {
  if (volatile) {
    clearMultiTurnVolatile(volatile);
  }
  furyCutterStreaks.set(uid, 0);
}

/**
 * Checks SUBSTATUS_RECHARGE before sleep/flinch/confusion/paralysis (matches CheckPlayerTurn/CheckEnemyTurn).
 * Returns true if the turn is consumed by recharging.
 */
export function handleRechargeBeforeTurn(
  attacker: PokemonInstance,
  volatile: VolatileState | undefined,
  events: BattleEvent[],
  furyCutterStreaks: Map<string, number>
): boolean {
  if (!volatile?.mustRecharge) return false;
  volatile.mustRecharge = false;
  clearMultiTurnOnCantMove(volatile, attacker.uid, furyCutterStreaks);
  events.push({
    type: 'MESSAGE',
    text: `${attacker.nickname} must recharge!`,
  });
  return true;
}

/**
 * Handles charging turn logic (BattleCommand_CheckCharge, BattleCommand_Charge, BattleCommand_SkipSunCharge).
 * Returns true if this turn is spent charging (the attack does not fire yet).
 */
export function handleChargeTurn(
  attacker: PokemonInstance,
  volatile: VolatileState,
  move: MoveData,
  weather: StadiumWeather,
  events: BattleEvent[]
): boolean {
  const chargeText = CHARGING_MOVE_TEXT[move.id];
  if (!chargeText) return false;

  // Second turn: release the charged move and clear charging/semi-invulnerable flags
  if (volatile.chargingMoveId === move.id) {
    volatile.chargingMoveId = null;
    volatile.semiInvulnerable = null;
    return false;
  }

  // Solar Beam skips its charge turn in sunlight (BattleCommand_SkipSunCharge)
  if (move.id === 'solarbeam' && weather === 'SUN') {
    return false;
  }

  volatile.chargingMoveId = move.id;
  if (move.id === 'fly') {
    volatile.semiInvulnerable = 'FLYING';
  } else if (move.id === 'dig') {
    volatile.semiInvulnerable = 'UNDERGROUND';
  }

  events.push({
    type: 'MESSAGE',
    text: `${attacker.nickname} ${chargeText}`,
  });

  // Skull Bash raises Defense by 1 stage on the charge turn (effects.asm: SkullBash -> defenseup; statupmessage)
  if (move.id === 'skullbash') {
    if (!attacker.statStages) {
      attacker.statStages = PokemonFactory.createDefaultStatStages();
    }
    const currentStage = attacker.statStages.def;
    if (currentStage < 6) {
      attacker.statStages.def = currentStage + 1;
      events.push({
        type: 'STAT_CHANGE',
        targetId: attacker.uid,
        stat: 'def',
        stages: 1,
      });
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname}'s Defense rose!`,
      });
    } else {
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname}'s Defense won't go any higher!`,
      });
    }
  }

  return true;
}

/**
 * Returns true if the move automatically misses due to the target being semi-invulnerable
 * (Fly / Dig), matching .FlyDigMoves in engine/battle/effect_commands.asm.
 */
export function checkSemiInvulnerableMiss(
  defenderVolatile: VolatileState | undefined,
  move: MoveData
): boolean {
  const semi = defenderVolatile?.semiInvulnerable;
  if (!semi) return false;
  if (semi === 'FLYING') {
    return !FLYING_COUNTER_MOVES.has(move.id);
  }
  return !UNDERGROUND_COUNTER_MOVES.has(move.id);
}

/**
 * Returns the damage multiplier (2x or 1x) when hitting a semi-invulnerable target
 * (BattleCommand_DoubleFlyingDamage / BattleCommand_DoubleUndergroundDamage).
 */
export function getSemiInvulnerableDamageMultiplier(
  defenderVolatile: VolatileState | undefined,
  move: MoveData
): number {
  const semi = defenderVolatile?.semiInvulnerable;
  if (semi === 'FLYING' && DOUBLE_FLYING_DAMAGE_MOVES.has(move.id)) return 2;
  if (semi === 'UNDERGROUND' && DOUBLE_UNDERGROUND_DAMAGE_MOVES.has(move.id)) return 2;
  return 1;
}

/**
 * Tracks rampage turns and applies Gen 2 confusion when the rampage ends
 * (BattleCommand_CheckRampage & BattleCommand_Rampage).
 */
export function handleRampageBeforeAttack(
  attacker: PokemonInstance,
  volatile: VolatileState,
  move: MoveData,
  events: BattleEvent[],
  rng: () => number = Math.random,
  safeguardActive: boolean = false
): void {
  if (!RAMPAGE_MOVE_IDS.has(move.id)) return;

  if (volatile.rampageMoveId === move.id) {
    volatile.rampageTurnsRemaining--;
    if (volatile.rampageTurnsRemaining <= 0) {
      volatile.rampageMoveId = null;
      volatile.rampageTurnsRemaining = 0;
      // Gen 2: SafeCheckSafeguard blocks rampage-end confusion (effect_commands.asm:4906)
      if (!safeguardActive && volatile.confusionTurns === 0) {
        volatile.confusionTurns = 2 + Math.floor(rng() * 2);
        events.push({ type: 'MESSAGE', text: `${attacker.nickname} became confused!` });
      }
    }
    return;
  }

  // Initial rampage turn: rampage for 1 or 2 more turns (2 or 3 total turns)
  volatile.rampageMoveId = move.id;
  volatile.rampageTurnsRemaining = 1 + Math.floor(rng() * 2);
}

/** Clears Rollout streak on miss (engine/battle/move_effects/rollout.asm). */
export function clearRolloutOnMiss(
  volatile: VolatileState | undefined,
  move: MoveData
): void {
  if (move.id !== 'rollout' || !volatile) return;
  volatile.rolloutMoveId = null;
  volatile.rolloutCount = 0;
}

/**
 * Applies Rollout consecutive hit doubling (and Defense Curl 2x bonus), capped at 65535.
 * Locks Rollout for hits 1..4; unlocks after hit 5 (engine/battle/move_effects/rollout.asm).
 */
export function applyRolloutOnHit(
  volatile: VolatileState,
  move: MoveData,
  baseDamage: number
): number {
  if (move.id !== 'rollout') return baseDamage;

  volatile.rolloutCount++;
  const shifts = volatile.rolloutCount - 1 + (volatile.curled ? 1 : 0);

  if (volatile.rolloutCount >= MAX_ROLLOUT_COUNT) {
    volatile.rolloutMoveId = null;
    volatile.rolloutCount = 0;
  } else {
    volatile.rolloutMoveId = 'rollout';
  }

  return Math.min(65535, baseDamage * Math.pow(2, shifts));
}

/** Sets SUBSTATUS_CURLED when Defense Curl is used (BattleCommand_Curl). */
export function handleDefenseCurlUsed(
  volatile: VolatileState | undefined,
  move: MoveData
): void {
  if (move.id === 'defensecurl' && volatile) {
    volatile.curled = true;
  }
}

/** Sets SUBSTATUS_RECHARGE after a recharge move executes (BattleCommand_RechargeNextTurn). */
export function handleRechargeAfterMove(
  volatile: VolatileState | undefined,
  move: MoveData
): void {
  if (RECHARGE_MOVE_IDS.has(move.id) && volatile) {
    volatile.mustRecharge = true;
  }
}
