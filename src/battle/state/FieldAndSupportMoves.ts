/**
 * @fileoverview Field, screen, and support moves: Reflect, Light Screen, Safeguard, Mist, Haze,
 * Focus Energy, Foresight, and Lock-On / Mind Reader.
 * @module battle/state/FieldAndSupportMoves
 * @layer battle
 * @sections L1-55: Types & Constants | L56-108: Screen & Lock-On Helpers | L109-230: Move Executor & End-of-Turn Tick
 *
 * Follows pokecrystal:
 * - engine/battle/effect_commands.asm (BattleCommand_Screen, BattleCommand_ResetStats,
 *   BattleCommand_Critical, .LockOn, CheckMist, SafeCheckSafeguard, BattleCommand_CheckSafeguard,
 *   SUBSTATUS_IDENTIFIED accuracy/type checks, Reflect/Light Screen damage stat doubling)
 * - engine/battle/core.asm (HandleSafeguard, HandleScreens)
 * - engine/battle/move_effects/{focus_energy,foresight,lock_on,mist,safeguard}.asm
 * - data/battle/critical_hit_chances.asm
 * - data/types/type_matchups.asm (db -2 Foresight marker removing Ghost's Normal/Fighting immunities)
 * - data/text/battle.asm
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { DamageCalculator } from '../DamageCalculator';
import type { VolatileState } from './VolatileStatus';

export type BattleSide = 'player' | 'enemy';

/** Side-level screen timers matching wPlayerScreens / wEnemyScreens counts in pokecrystal. */
export interface SideScreensState {
  reflectTurns: number;
  lightScreenTurns: number;
  safeguardTurns: number;
  spikes: boolean;
  /** Pending Future Sight countdown (wPlayerFutureSightCount / wEnemyFutureSightCount); 0 when idle, 4 on cast, strikes when decrementing to 1. */
  futureSightTurns: number;
  /** Pre-computed typeless Future Sight damage (wPlayerFutureSightDamage / wEnemyFutureSightDamage). */
  futureSightDamage: number;
}

export interface BattleSidesState {
  player: SideScreensState;
  enemy: SideScreensState;
}

export function createSideScreensState(): SideScreensState {
  return {
    reflectTurns: 0,
    lightScreenTurns: 0,
    safeguardTurns: 0,
    spikes: false,
    futureSightTurns: 0,
    futureSightDamage: 0,
  };
}

export function createBattleSidesState(): BattleSidesState {
  return {
    player: createSideScreensState(),
    enemy: createSideScreensState(),
  };
}

/** Moves handled by executeFieldOrSupportMove. */
export const FIELD_AND_SUPPORT_MOVE_IDS: ReadonlySet<string> = new Set([
  'reflect',
  'lightscreen',
  'safeguard',
  'mist',
  'haze',
  'focusenergy',
  'foresight',
  'lockon',
  'mindreader',
  'healbell',
  'psychup',
]);

/** Moves that target the user's side or the whole field and therefore never miss or check semi-invulnerability. */
export const SELF_OR_FIELD_SUPPORT_MOVE_IDS: ReadonlySet<string> = new Set([
  'reflect',
  'lightscreen',
  'safeguard',
  'mist',
  'haze',
  'focusenergy',
  'healbell',
  'psychup',
]);

/** Moves that still cannot hit a FLYING target even with Lock-On/Mind Reader (.LockOn in effect_commands.asm). */
const LOCK_ON_FLYING_IMMUNE_MOVES: ReadonlySet<string> = new Set([
  'earthquake',
  'fissure',
  'magnitude',
]);

/** Gen 2 critical hit probability by stage, keeping base stage 0 at the game's existing 1/16. */
export const CRITICAL_HIT_CHANCES: readonly number[] = [
  1 / 16, // +0 (base)
  1 / 8,  // +1 (Focus Energy)
  1 / 4,  // +2
  1 / 3,  // +3
  1 / 2,  // +4+
];

export function isSafeguardActive(screens: SideScreensState | undefined): boolean {
  return Boolean(screens && screens.safeguardTurns > 0);
}

export function isMistActive(volatile: VolatileState | undefined): boolean {
  return Boolean(volatile?.mist);
}

/**
 * Checks and consumes SUBSTATUS_LOCK_ON on the defender (.LockOn in engine/battle/effect_commands.asm).
 * Returns true if the attack is guaranteed to hit (bypassing accuracy and semi-invulnerability
 * except Earthquake/Fissure/Magnitude vs FLYING).
 */
export function consumeLockOnGuaranteedHit(
  defenderVolatile: VolatileState | undefined,
  move: MoveData
): boolean {
  if (!defenderVolatile?.lockedOn) return false;
  defenderVolatile.lockedOn = false;
  if (
    defenderVolatile.semiInvulnerable === 'FLYING' &&
    LOCK_ON_FLYING_IMMUNE_MOVES.has(move.id)
  ) {
    return false;
  }
  return true;
}

export interface ExecuteFieldOrSupportMoveParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  attackerScreens?: SideScreensState;
  allCombatants?: PokemonInstance[];
  attackerParty?: PokemonInstance[];
}

/**
 * Executes Reflect, Light Screen, Safeguard, Mist, Haze, Focus Energy, Foresight,
 * Lock-On/Mind Reader, Heal Bell, or Psych Up. Returns true if the move was handled.
 */
export function executeFieldOrSupportMove({
  attacker,
  defender,
  move,
  events,
  attackerVolatile,
  defenderVolatile,
  attackerScreens,
  allCombatants,
  attackerParty,
}: ExecuteFieldOrSupportMoveParams): boolean {
  switch (move.id) {
    case 'reflect': {
      if (!attackerScreens || attackerScreens.reflectTurns > 0) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerScreens.reflectTurns = 5;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Defense rose!` });
      return true;
    }

    case 'lightscreen': {
      if (!attackerScreens || attackerScreens.lightScreenTurns > 0) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerScreens.lightScreenTurns = 5;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Sp. Def rose!` });
      return true;
    }

    case 'safeguard': {
      if (!attackerScreens || attackerScreens.safeguardTurns > 0) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerScreens.safeguardTurns = 5;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s covered by a veil!` });
      return true;
    }

    case 'mist': {
      if (!attackerVolatile || attackerVolatile.mist) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerVolatile.mist = true;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s shrouded in MIST!` });
      return true;
    }

    case 'haze': {
      const targets = allCombatants && allCombatants.length > 0
        ? allCombatants
        : [attacker, defender];
      for (const pkmn of targets) {
        pkmn.statStages = PokemonFactory.createDefaultStatStages();
      }
      events.push({ type: 'MESSAGE', text: 'All stat changes were eliminated!' });
      return true;
    }

    case 'focusenergy': {
      if (!attackerVolatile || attackerVolatile.focusEnergy) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attackerVolatile.focusEnergy = true;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s getting pumped!` });
      return true;
    }

    case 'foresight': {
      if (!defenderVolatile || defenderVolatile.identified) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      defenderVolatile.identified = true;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} identified ${defender.nickname}!` });
      return true;
    }

    case 'lockon':
    case 'mindreader': {
      if (!defenderVolatile) {
        events.push({ type: 'MESSAGE', text: `It didn't affect ${defender.nickname}!` });
        return true;
      }
      defenderVolatile.lockedOn = true;
      events.push({ type: 'MESSAGE', text: `${attacker.nickname} took aim!` });
      return true;
    }

    case 'healbell': {
      // engine/battle/move_effects/heal_bell.asm: clear Nightmare on user, cure user and entire party status
      if (attackerVolatile) {
        attackerVolatile.nightmare = false;
      }
      const curedIds = new Set<string>();
      const party = attackerParty && attackerParty.length > 0 ? attackerParty : [attacker];
      const targets = party.includes(attacker) ? party : [attacker, ...party];
      for (const pkmn of targets) {
        if (pkmn.status !== 'NONE') {
          pkmn.status = 'NONE';
          pkmn.sleepTurns = undefined;
          curedIds.add(pkmn.uid);
          events.push({ type: 'STATUS', targetId: pkmn.uid, status: 'NONE' });
        }
      }
      if (!curedIds.has(attacker.uid)) {
        attacker.status = 'NONE';
        attacker.sleepTurns = undefined;
      }
      events.push({ type: 'MESSAGE', text: 'A bell chimed!' });
      return true;
    }

    case 'psychup': {
      // engine/battle/move_effects/psych_up.asm: fail if all target stat stages are at base level (0)
      const defStages = defender.statStages ?? PokemonFactory.createDefaultStatStages();
      const stageKeys = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'] as const;
      const hasAnyMod = stageKeys.some((k) => defStages[k] !== 0);
      if (!hasAnyMod) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      attacker.statStages = { ...defStages };
      events.push({
        type: 'MESSAGE',
        text: `${attacker.nickname} copied the stat changes of ${defender.nickname}!`,
      });
      return true;
    }

    default:
      return false;
  }
}

/**
 * Ticks down Safeguard, Light Screen, and Reflect counters at end of turn
 * (matches HandleSafeguard and HandleScreens in engine/battle/core.asm).
 */
export function tickSideScreens(sides: BattleSidesState, events: BattleEvent[]): void {
  const entries: Array<{ label: string; screens: SideScreensState }> = [
    { label: 'Your', screens: sides.player },
    { label: 'Enemy', screens: sides.enemy },
  ];

  for (const { label, screens } of entries) {
    if (screens.safeguardTurns > 0) {
      screens.safeguardTurns--;
      if (screens.safeguardTurns === 0) {
        events.push({ type: 'MESSAGE', text: `${label} team's Safeguard faded!` });
      }
    }
    if (screens.lightScreenTurns > 0) {
      screens.lightScreenTurns--;
      if (screens.lightScreenTurns === 0) {
        events.push({ type: 'MESSAGE', text: `${label} Pokémon's Light Screen fell!` });
      }
    }
    if (screens.reflectTurns > 0) {
      screens.reflectTurns--;
      if (screens.reflectTurns === 0) {
        events.push({ type: 'MESSAGE', text: `${label} Pokémon's Reflect faded!` });
      }
    }
  }
}

/**
 * Future Sight (engine/battle/move_effects/future_sight.asm): queues a delayed typeless strike.
 */
export function queueFutureSight(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  attackerScreens: SideScreensState | undefined,
  defenderScreens: SideScreensState | undefined,
  defenderVolatile: VolatileState | undefined,
  events: BattleEvent[]
): void {
  if (attackerScreens && attackerScreens.futureSightTurns > 0) {
    events.push({ type: 'MESSAGE', text: 'But it failed!' });
    return;
  }
  const fsCalc = DamageCalculator.calculate(attacker, defender, move, {
    noCritical: true,
    noVariation: true,
    noStab: true,
    reflectActive: Boolean(defenderScreens && defenderScreens.reflectTurns > 0),
    lightScreenActive: Boolean(defenderScreens && defenderScreens.lightScreenTurns > 0),
    defenderIdentified: Boolean(defenderVolatile?.identified),
  });
  if (attackerScreens) {
    attackerScreens.futureSightTurns = 4;
    attackerScreens.futureSightDamage = fsCalc.damage;
  }
  events.push({ type: 'MESSAGE', text: `${attacker.nickname} foresaw an attack!` });
}

/**
 * HandleFutureSight (engine/battle/core.asm:1466-1515):
 * decrements the side counter from 4 -> 3 -> 2 -> 1, dealing the stored typeless strike on reaching 1.
 */
export function tickFutureSightSide(
  screens: SideScreensState,
  target: PokemonInstance,
  volatiles: Map<string, VolatileState>,
  events: BattleEvent[]
): void {
  if (screens.futureSightTurns <= 0) return;
  screens.futureSightTurns--;
  if (screens.futureSightTurns !== 1) return;
  screens.futureSightTurns = 0;
  const damage = screens.futureSightDamage;
  screens.futureSightDamage = 0;
  if (target.currentHp <= 0) return;
  events.push({ type: 'MESSAGE', text: `${target.nickname} was hit by FUTURE SIGHT!` });
  const targetVolatile = volatiles.get(target.uid);
  const dmg = Math.max(1, damage);
  target.currentHp = Math.max(0, target.currentHp - dmg);
  events.push({
    type: 'DAMAGE',
    targetId: target.uid,
    damage: dmg,
    remainingHp: target.currentHp,
    effectiveness: 1,
    isCritical: false,
  });
  if (targetVolatile?.rageActive && target.currentHp > 0 && targetVolatile.rageCounter < 255) {
    targetVolatile.rageCounter++;
    events.push({ type: 'MESSAGE', text: `${target.nickname}'s RAGE is building!` });
  }
}
