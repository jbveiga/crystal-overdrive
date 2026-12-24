/**
 * @fileoverview Per-battle volatile status state (flinch and confusion), pure logic.
 * @module battle/state/VolatileStatus
 * @layer battle
 * @sections L1-69: Header & State Types | L70-108: Confusion Calc & Clear | L109-202: Turn Blockers, Flinch & Confusion
 *
 * Follows pokecrystal: CheckPlayerTurn / CheckEnemyTurn, HitConfusion, HitSelfInConfusion,
 * BattleCommand_FlinchTarget, BattleCommand_Confuse, BattleCommand_ConfuseTarget
 * (engine/battle/effect_commands.asm).
 */

import type { BaseStats, MoveData, PokemonInstance, PokemonType, StatStages } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { DamageCalculator } from '../DamageCalculator';
import { tryConsumeConfusionBerry } from './HeldItemEffects';

/** Snapshot of a Pokémon's pre-Transform state, restored on switch-out or battle end. */
export interface TransformBackup {
  speciesId: string;
  types: [PokemonType] | [PokemonType, PokemonType];
  stats: Pick<BaseStats, 'attack' | 'defense' | 'spAttack' | 'spDefense' | 'speed'>;
  statStages: StatStages;
  moves: Array<{ moveId: string; currentPp: number; maxPp: number }>;
}

/** Volatile conditions that live only for the current battle (never persisted on PokemonInstance). */
export interface VolatileState {
  flinched: boolean;
  /** 0 = not confused; 2..5 on infliction, decremented before acting (snaps out on reaching 0). */
  confusionTurns: number;
  /** Move the Pokémon is currently charging (Fly, Dig, Solar Beam, Skull Bash, Sky Attack, Razor Wind). */
  chargingMoveId: string | null;
  /** Semi-invulnerable state while charging Fly or Dig. */
  semiInvulnerable: 'FLYING' | 'UNDERGROUND' | null;
  /** True when the Pokémon must skip its next turn to recharge (Hyper Beam). */
  mustRecharge: boolean;
  /** Active rampage move (Outrage, Thrash, Petal Dance) and remaining turns after initial hit. */
  rampageMoveId: string | null;
  rampageTurnsRemaining: number;
  /** Active Rollout move ID and consecutive hit count (0..4 while rolling out; reset on miss or 5th hit). */
  rolloutMoveId: string | null;
  rolloutCount: number;
  /** Remaining turns of Bide (SUBSTATUS_BIDE); 0 when inactive, 2..3 on start. */
  bideTurns: number;
  /** Accumulated direct HP damage taken while storing energy for Bide (wPlayerDamageTaken / wEnemyDamageTaken). */
  bideDamageTaken: number;
  /** True while Rage is active (SUBSTATUS_RAGE); cleared when user selects any other move. */
  rageActive: boolean;
  /** Number of hits taken while Rage is active (wPlayerRageCounter / wEnemyRageCounter, 0..255). */
  rageCounter: number;
  /** True after using Defense Curl; doubles Rollout damage (SUBSTATUS_CURLED). */
  curled: boolean;
  /** True while shrouded in Mist (SUBSTATUS_MIST); blocks foe stat-lowering effects until switch-out. */
  mist: boolean;
  /** True while pumped up by Focus Energy (SUBSTATUS_FOCUS_ENERGY); +1 crit stage until switch-out. */
  focusEnergy: boolean;
  /** True while identified by Foresight (SUBSTATUS_IDENTIFIED); removes Ghost Normal/Fighting immunity and foe +eva. */
  identified: boolean;
  /** True while targeted by Lock-On / Mind Reader (SUBSTATUS_LOCK_ON); next move bypasses accuracy check. */
  lockedOn: boolean;
  /** True for the current turn after Protect or Detect succeeds (SUBSTATUS_PROTECT). */
  protecting: boolean;
  /** True for the current turn after Endure succeeds (SUBSTATUS_ENDURE). */
  enduring: boolean;
  /** Consecutive successful Protect/Detect/Endure uses (wPlayerProtectCount / wEnemyProtectCount). */
  protectCount: number;
  /** Remaining HP of active Substitute (wPlayerSubstituteHP / wEnemySubstituteHP); 0 when none. */
  substituteHp: number;
  /** True while afflicted by Leech Seed (SUBSTATUS_LEECH_SEED). */
  leechSeed: boolean;
  /** Escalating Toxic counter (wPlayerToxicCount / wEnemyToxicCount); incremented before each hit. */
  toxicCount: number;
  /** True while afflicted by Nightmare (SUBSTATUS_NIGHTMARE); cleared on wake-up or status cure. */
  nightmare: boolean;
  /** True while afflicted by Ghost-type Curse (SUBSTATUS_CURSE). */
  cursed: boolean;
  /** Remaining turns of Wrap-family trap (wPlayerWrapCount / wEnemyWrapCount); 0 when free. */
  wrapTurns: number;
  /** Name of the active trapping move (e.g. BIND, WRAP, FIRE SPIN, CLAMP, WHIRLPOOL). */
  trappingMoveName: string | null;
  /** Perish Song countdown (wPlayerPerishCount / wEnemyPerishCount); 0 when inactive, 4 on infliction. */
  perishCount: number;
  /** True while Destiny Bond is active (SUBSTATUS_DESTINY_BOND); cleared at start of user's next turn. */
  destinyBond: boolean;
  /** Last move executed by this combatant (BATTLE_VARS_LAST_COUNTER_MOVE_OPP when read from foe). */
  lastMoveUsed: string | null;
  /** True while transformed via Transform (SUBSTATUS_TRANSFORMED). */
  transformed: boolean;
  /** Saved state before Transform, restored on switch-out or battle end. */
  transformBackup: TransformBackup | null;
  /** Saved moves before Mimic (battle-only), restored on switch-out or battle end. */
  originalMoves: Array<{ moveId: string; currentPp: number; maxPp: number }> | null;
  /** Saved types before Conversion / Conversion 2, restored on switch-out or battle end. */
  originalTypes: ([PokemonType] | [PokemonType, PokemonType]) | null;
  /** Currently disabled move ID (wDisabledMove / wEnemyDisabledMove). */
  disabledMoveId: string | null;
  /** Remaining turns for Disable (2..8 on infliction; decremented before acting). */
  disableTurns: number;
  /** Currently encored move ID (SUBSTATUS_ENCORED). */
  encoreMoveId: string | null;
  /** Remaining turns for Encore (3..6 on infliction; decremented end-of-turn). */
  encoreTurns: number;
  /** True while infatuated by Attract (SUBSTATUS_IN_LOVE). */
  infatuated: boolean;
  /** True if frozen on the current turn (prevents same-turn end-of-turn defrost). */
  justGotFrozen: boolean;
}

export function createVolatileState(): VolatileState {
  return {
    flinched: false,
    confusionTurns: 0,
    chargingMoveId: null,
    semiInvulnerable: null,
    mustRecharge: false,
    rampageMoveId: null,
    rampageTurnsRemaining: 0,
    rolloutMoveId: null,
    rolloutCount: 0,
    bideTurns: 0,
    bideDamageTaken: 0,
    rageActive: false,
    rageCounter: 0,
    curled: false,
    mist: false,
    focusEnergy: false,
    identified: false,
    lockedOn: false,
    protecting: false,
    enduring: false,
    protectCount: 0,
    substituteHp: 0,
    leechSeed: false,
    toxicCount: 0,
    nightmare: false,
    cursed: false,
    wrapTurns: 0,
    trappingMoveName: null,
    perishCount: 0,
    destinyBond: false,
    lastMoveUsed: null,
    transformed: false,
    transformBackup: null,
    originalMoves: null,
    originalTypes: null,
    disabledMoveId: null,
    disableTurns: 0,
    encoreMoveId: null,
    encoreTurns: 0,
    infatuated: false,
    justGotFrozen: false,
  };
}

export function getVolatile(map: Map<string, VolatileState>, uid: string): VolatileState {
  let state = map.get(uid);
  if (!state) {
    state = createVolatileState();
    map.set(uid, state);
  }
  return state;
}

/** Restores battle-only Transform, Mimic, and Conversion/Conversion 2 mutations on switch-out or battle end. */
export function restoreVolatileBackups(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined
): void {
  if (!volatile) return;
  if (volatile.transformBackup) {
    const b = volatile.transformBackup;
    pkmn.speciesId = b.speciesId;
    pkmn.types = [...b.types] as [PokemonType] | [PokemonType, PokemonType];
    pkmn.stats.attack = b.stats.attack;
    pkmn.stats.defense = b.stats.defense;
    pkmn.stats.spAttack = b.stats.spAttack;
    pkmn.stats.spDefense = b.stats.spDefense;
    pkmn.stats.speed = b.stats.speed;
    pkmn.statStages = { ...b.statStages };
    pkmn.moves = b.moves.map((m) => ({ ...m }));
    volatile.transformBackup = null;
    volatile.transformed = false;
    volatile.originalMoves = null;
    volatile.originalTypes = null;
    return;
  }
  if (volatile.originalMoves) {
    pkmn.moves = volatile.originalMoves.map((m) => ({ ...m }));
    volatile.originalMoves = null;
  }
  if (volatile.originalTypes) {
    pkmn.types = [...volatile.originalTypes] as [PokemonType] | [PokemonType, PokemonType];
    volatile.originalTypes = null;
  }
}

export function resetVolatile(map: Map<string, VolatileState>, uid: string): void {
  map.delete(uid);
}

/** Clears flinch from every combatant (mirrors CheckPlayerLockedIn clearing SUBSTATUS_FLINCHED). */
export function clearAllFlinch(map: Map<string, VolatileState>): void {
  for (const state of map.values()) {
    state.flinched = false;
  }
}

/**
 * Gen 2 confusion duration counter: 2..5 (`and %11; inc a; inc a`).
 * Decremented before each turn; the Pokémon snaps out when it reaches 0 (1..4 confused turns).
 */
export function rollConfusionTurns(rng: () => number = Math.random): number {
  return 2 + Math.floor(rng() * 4);
}

/**
 * Confusion self-hit damage: 40 base power, typeless Physical attack using the attacker's own
 * Attack/Defense (with stat stages and burn penalty), no STAB, no critical hit, [0.85, 1.00] variance.
 * Matches HitSelfInConfusion + BattleCommand_DamageCalc (typeless, no crit) with the game's damage formula.
 */
export function calculateConfusionSelfHitDamage(
  attacker: PokemonInstance,
  rng: () => number = Math.random
): number {
  const atkMult = DamageCalculator.getStatStageMultiplier(attacker.statStages?.atk ?? 0);
  const defMult = DamageCalculator.getStatStageMultiplier(attacker.statStages?.def ?? 0);
  const attackStat = attacker.stats.attack * atkMult;
  const defenseStat = Math.max(1, attacker.stats.defense * defMult);
  const burnMult = attacker.status === 'BRN' ? 0.5 : 1.0;

  const levelFactor = Math.floor((2 * attacker.level) / 5) + 2;
  const baseDamage = Math.floor((levelFactor * 40 * (attackStat / defenseStat)) / 50) + 2;
  const randomFactor = 0.85 + rng() * 0.15;
  return Math.max(1, Math.floor(baseDamage * burnMult * randomFactor));
}

export function clearMultiTurnVolatile(volatile: VolatileState): void {
  volatile.chargingMoveId = null;
  volatile.semiInvulnerable = null;
  volatile.rampageMoveId = null;
  volatile.rampageTurnsRemaining = 0;
  volatile.rolloutMoveId = null;
  volatile.rolloutCount = 0;
}

/**
 * Checks flinch, disable countdown, confusion, infatuation, and disabled move before a Pokémon executes its move.
 * Returns true if the Pokémon cannot execute its move this turn.
 * Order matches pokecrystal CheckPlayerTurn / CheckEnemyTurn:
 * Flinch -> Disable countdown -> Confusion -> Infatuation -> Move disabled -> (Paralysis).
 */
export function checkVolatileTurnBlockers(
  attacker: PokemonInstance,
  volatile: VolatileState,
  events: BattleEvent[],
  defender?: PokemonInstance,
  move?: MoveData
): boolean {
  if (volatile.flinched) {
    volatile.flinched = false;
    clearMultiTurnVolatile(volatile);
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} flinched!` });
    return true;
  }

  // Disable countdown (effect_commands.asm:225-239, 451-466)
  if (volatile.disableTurns > 0) {
    volatile.disableTurns--;
    if (volatile.disableTurns === 0) {
      volatile.disabledMoveId = null;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s disabled no more!` });
    }
  }

  if (volatile.confusionTurns > 0) {
    volatile.confusionTurns--;
    if (volatile.confusionTurns === 0) {
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s confused no more!` });
      // Fall through to infatuation / disabled check
    } else {
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} is confused!` });

      // 50% chance to hit itself (pokecrystal: BattleRandom; cp 50 percent + 1; jr nc, .not_confused)
      if (Math.random() < 0.5) {
        clearMultiTurnVolatile(volatile);
        events.push({ type: 'MESSAGE', text: 'It hurt itself in its confusion!' });
        const dmg = calculateConfusionSelfHitDamage(attacker);
        attacker.currentHp = Math.max(0, attacker.currentHp - dmg);
        events.push({
          type: 'DAMAGE',
          targetId: attacker.uid,
          damage: dmg,
          remainingHp: attacker.currentHp,
          effectiveness: 1,
          isCritical: false,
        });
        if (attacker.currentHp === 0) {
          events.push({ type: 'FAINT', targetId: attacker.uid });
          events.push({ type: 'MESSAGE', text: `${attacker.nickname} fainted!` });
        }
        return true;
      }
    }
  }

  // Infatuation check (effect_commands.asm:276-302): 50% chance to be immobilized
  if (volatile.infatuated) {
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname}'s in love with ${defender?.nickname ?? 'foe'}!`,
    });
    if (Math.random() < 0.5) {
      clearMultiTurnVolatile(volatile);
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} is immobilized by love!` });
      return true;
    }
  }

  // Disabled move block (effect_commands.asm:305-315)
  if (move && volatile.disabledMoveId && volatile.disabledMoveId === move.id) {
    clearMultiTurnVolatile(volatile);
    events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s ${move.name} is DISABLED!` });
    return true;
  }

  return false;
}

/**
 * Applies flinch to the defender if the attacker moved before it and the move's chance succeeds.
 * Matches BattleCommand_FlinchTarget: fails if target already moved, is fainted, asleep, or frozen.
 */
export function tryApplyFlinch(
  defender: PokemonInstance,
  move: MoveData,
  defenderVolatile: VolatileState,
  wentFirst: boolean
): boolean {
  if (!move.flinchChance || move.flinchChance <= 0) return false;
  if (!wentFirst) return false;
  if (defender.currentHp <= 0) return false;
  if (defender.status === 'SLP' || defender.status === 'FRZ') return false;
  if (Math.random() < move.flinchChance) {
    defenderVolatile.flinched = true;
    return true;
  }
  return false;
}

/**
 * Inflicts confusion on the defender.
 * Pure confusion moves print "already confused!" if already confused;
 * secondary effects and Swagger silently do nothing when already confused.
 */
export function tryInflictConfusion(
  defender: PokemonInstance,
  defenderVolatile: VolatileState,
  events: BattleEvent[],
  opts?: { isSecondary?: boolean; safeguardActive?: boolean }
): boolean {
  if (opts?.safeguardActive) {
    if (!opts?.isSecondary) {
      events.push({ type: 'MESSAGE', text: `${defender.nickname} is protected by Safeguard!` });
    }
    return false;
  }
  if (defenderVolatile.confusionTurns > 0) {
    if (!opts?.isSecondary) {
      events.push({ type: 'MESSAGE', text: `${defender.nickname}'s already confused!` });
    }
    return false;
  }
  defenderVolatile.confusionTurns = rollConfusionTurns();
  events.push({ type: 'MESSAGE', text: `${defender.nickname} became confused!` });
  // Matches BattleCommand_ConfuseTarget (effect_commands.asm:5811-5818): cure immediately with Bitter Berry / MiracleBerry.
  tryConsumeConfusionBerry(defender, defenderVolatile, events);
  return true;
}
