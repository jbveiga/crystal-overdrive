/**
 * @fileoverview Residual, hazard, and trapping move effects: Leech Seed, Toxic counter,
 * Nightmare, Curse, Wrap family (Bind, Wrap, Fire Spin, Clamp, Whirlpool), Spikes,
 * Rapid Spin, and Perish Song.
 * @module battle/state/ResidualAndHazardMoves
 * @layer battle
 * @sections L1-48: Constants & Types | L49-185: Move Executors | L186-315: Post-Damage, Switch & Residuals
 *
 * Follows pokecrystal:
 * - engine/battle/move_effects/{leech_seed,nightmare,curse,spikes,rapid_spin,perish_song}.asm
 * - engine/battle/effect_commands.asm (BattleCommand_TrapTarget, .toxic)
 * - engine/battle/core.asm (ResidualDamage, HandleWrap, HandlePerishSong, SpikesDamage)
 * - data/text/battle.asm
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import type { SideScreensState } from './FieldAndSupportMoves';
import { getVolatile, type VolatileState } from './VolatileStatus';

/** Status moves handled directly by executeResidualOrHazardMove. */
export const RESIDUAL_AND_HAZARD_MOVE_IDS: ReadonlySet<string> = new Set([
  'leechseed',
  'nightmare',
  'curse',
  'spikes',
  'perishsong',
]);

/** Moves that target the user/field/side and therefore never check Protect, semi-invulnerability, or accuracy. */
export const SELF_OR_FIELD_HAZARD_MOVE_IDS: ReadonlySet<string> = new Set([
  'curse',
  'spikes',
  'perishsong',
]);

/** Partial-trapping moves in the Wrap family (EFFECT_TRAP_TARGET in data/moves/moves.asm). */
export const WRAP_MOVE_IDS: ReadonlySet<string> = new Set([
  'bind',
  'wrap',
  'firespin',
  'clamp',
  'whirlpool',
]);

/** Matches BattleCommand_TrapTarget.Traps text table in engine/battle/effect_commands.asm. */
function getTrapMessage(moveId: string, attackerName: string, defenderName: string): string {
  switch (moveId) {
    case 'bind':
      return `${attackerName} used BIND on ${defenderName}!`;
    case 'wrap':
      return `${defenderName} was WRAPPED by ${attackerName}!`;
    case 'firespin':
      return `${defenderName} was trapped!`;
    case 'clamp':
      return `${attackerName} CLAMPED ${defenderName}!`;
    case 'whirlpool':
      return `${defenderName} was trapped!`;
    default:
      return `${defenderName} was trapped!`;
  }
}

export interface ExecuteResidualOrHazardMoveParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  defenderScreens?: SideScreensState;
  allCombatants?: PokemonInstance[];
  volatiles?: Map<string, VolatileState>;
}

/**
 * Executes Leech Seed, Nightmare, Curse (Ghost and non-Ghost), Spikes, or Perish Song.
 * Returns true if the move was handled.
 */
export function executeResidualOrHazardMove({
  attacker,
  defender,
  move,
  events,
  defenderVolatile,
  defenderScreens,
  allCombatants,
  volatiles,
}: ExecuteResidualOrHazardMoveParams): boolean {
  switch (move.id) {
    case 'leechseed': {
      // BattleCommand_LeechSeed: blocked by Substitute, Grass immunity, or already seeded
      if (!defenderVolatile || defenderVolatile.substituteHp > 0 || defenderVolatile.leechSeed) {
        events.push({ type: 'MESSAGE', text: `${defender.nickname} evaded the attack!` });
        return true;
      }
      if (defender.types.includes('Grass')) {
        events.push({ type: 'MESSAGE', text: `It doesn't affect ${defender.nickname}...` });
        return true;
      }
      defenderVolatile.leechSeed = true;
      events.push({ type: 'MESSAGE', text: `${defender.nickname} was seeded!` });
      return true;
    }

    case 'nightmare': {
      // BattleCommand_Nightmare: fails vs hidden/semi-invulnerable, Substitute, awake target, or already active
      if (
        !defenderVolatile ||
        defenderVolatile.semiInvulnerable !== null ||
        defenderVolatile.substituteHp > 0 ||
        defender.status !== 'SLP' ||
        defenderVolatile.nightmare
      ) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      defenderVolatile.nightmare = true;
      events.push({ type: 'MESSAGE', text: `${defender.nickname} started to have a NIGHTMARE!` });
      return true;
    }

    case 'curse': {
      // BattleCommand_Curse: different behavior for Ghost-type vs non-Ghost-type
      if (attacker.types.includes('Ghost')) {
        if (
          !defenderVolatile ||
          defenderVolatile.semiInvulnerable !== null ||
          defenderVolatile.substituteHp > 0 ||
          defenderVolatile.cursed
        ) {
          events.push({ type: 'MESSAGE', text: 'But it failed!' });
          return true;
        }
        defenderVolatile.cursed = true;
        const hpCost = Math.max(1, Math.floor(attacker.stats.hp / 2));
        attacker.currentHp = Math.max(0, attacker.currentHp - hpCost);
        events.push({
          type: 'DAMAGE',
          targetId: attacker.uid,
          damage: hpCost,
          remainingHp: attacker.currentHp,
          effectiveness: 1,
          isCritical: false,
        });
        events.push({
          type: 'MESSAGE',
          text: `${attacker.nickname} cut its own HP and put a CURSE on ${defender.nickname}!`,
        });
        return true;
      }

      // Non-Ghost Curse: fails if both Attack and Defense are already maxed (+6)
      if (!attacker.statStages) {
        attacker.statStages = PokemonFactory.createDefaultStatStages();
      }
      if (attacker.statStages.atk >= 6 && attacker.statStages.def >= 6) {
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s stats won't go any higher!` });
        return true;
      }

      // Exact pokecrystal order: lower Speed, raise Attack, raise Defense
      const prevSpe = attacker.statStages.spe;
      attacker.statStages.spe = Math.max(-6, prevSpe - 1);
      if (attacker.statStages.spe !== prevSpe) {
        events.push({ type: 'STAT_CHANGE', targetId: attacker.uid, stat: 'spe', stages: -1 });
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Speed fell!` });
      } else {
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Speed won't go any lower!` });
      }

      const prevAtk = attacker.statStages.atk;
      attacker.statStages.atk = Math.min(6, prevAtk + 1);
      if (attacker.statStages.atk !== prevAtk) {
        events.push({ type: 'STAT_CHANGE', targetId: attacker.uid, stat: 'atk', stages: 1 });
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Attack rose!` });
      } else {
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Attack won't go any higher!` });
      }

      const prevDef = attacker.statStages.def;
      attacker.statStages.def = Math.min(6, prevDef + 1);
      if (attacker.statStages.def !== prevDef) {
        events.push({ type: 'STAT_CHANGE', targetId: attacker.uid, stat: 'def', stages: 1 });
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Defense rose!` });
      } else {
        events.push({ type: 'MESSAGE', text: `${attacker.nickname}'s Defense won't go any higher!` });
      }
      return true;
    }

    case 'spikes': {
      // BattleCommand_Spikes: fails if Spikes are already down on defender's side
      if (!defenderScreens || defenderScreens.spikes) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      defenderScreens.spikes = true;
      events.push({ type: 'MESSAGE', text: `SPIKES scattered all around ${defender.nickname}!` });
      return true;
    }

    case 'perishsong': {
      // BattleCommand_PerishSong: sets perishCount = 4 on every active combatant not yet counting down
      const targets =
        allCombatants && allCombatants.length > 0
          ? allCombatants.filter((p) => p.currentHp > 0)
          : [attacker, defender];
      if (!volatiles) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      let anySet = false;
      for (const pkmn of targets) {
        const v = getVolatile(volatiles, pkmn.uid);
        if (v.perishCount === 0) {
          v.perishCount = 4;
          anySet = true;
        }
      }
      if (!anySet) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      events.push({ type: 'MESSAGE', text: 'Both Pokémon will faint in 3 turns!' });
      return true;
    }

    default:
      return false;
  }
}

/**
 * Applies partial-trapping status after a Wrap-family move hits (BattleCommand_TrapTarget).
 * Duration roll is `(rand & 3) + 3` = 3..6 (2..5 turns of damage before release on reaching 0).
 */
export function tryApplyWrapTrap(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  events: BattleEvent[],
  defenderVolatile: VolatileState | undefined,
  effectiveness: number,
  hitSubstitute: boolean,
  rng: () => number = Math.random
): boolean {
  if (!WRAP_MOVE_IDS.has(move.id)) return false;
  if (!defenderVolatile || hitSubstitute || effectiveness <= 0 || defender.currentHp <= 0) {
    return false;
  }
  if (defenderVolatile.wrapTurns > 0) return false;
  defenderVolatile.wrapTurns = 3 + Math.floor(rng() * 4);
  defenderVolatile.trappingMoveName = move.name.toUpperCase();
  events.push({
    type: 'MESSAGE',
    text: getTrapMessage(move.id, attacker.nickname, defender.nickname),
  });
  return true;
}

/**
 * Clears Leech Seed, Spikes, and Wrap trap from the user/user's side after Rapid Spin hits
 * (BattleCommand_ClearHazards in engine/battle/move_effects/rapid_spin.asm).
 */
export function applyRapidSpinClear(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: MoveData,
  events: BattleEvent[],
  attackerVolatile: VolatileState | undefined,
  attackerScreens: SideScreensState | undefined,
  effectiveness: number
): void {
  if (move.id !== 'rapidspin' || effectiveness <= 0) return;

  if (attackerVolatile?.leechSeed) {
    attackerVolatile.leechSeed = false;
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} shed LEECH SEED!` });
  }
  if (attackerScreens?.spikes) {
    attackerScreens.spikes = false;
    events.push({ type: 'MESSAGE', text: `${attacker.nickname} blew away SPIKES!` });
  }
  if (attackerVolatile && attackerVolatile.wrapTurns > 0) {
    attackerVolatile.wrapTurns = 0;
    attackerVolatile.trappingMoveName = null;
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} was released by ${defender.nickname}!`,
    });
  }
}

/**
 * Applies Spikes damage when a grounded Pokémon switches in (SpikesDamage in engine/battle/core.asm).
 * Flying-types are immune; grounded Pokémon take 1/8 max HP.
 */
export function applySpikesOnSwitch(
  incoming: PokemonInstance,
  sideScreens: SideScreensState | undefined,
  events: BattleEvent[]
): boolean {
  if (!sideScreens?.spikes || incoming.currentHp <= 0) return false;
  if (incoming.types.includes('Flying')) return false;

  const dmg = Math.max(1, Math.floor(incoming.stats.hp / 8));
  incoming.currentHp = Math.max(0, incoming.currentHp - dmg);
  events.push({ type: 'MESSAGE', text: `${incoming.nickname}'s hurt by SPIKES!` });
  events.push({
    type: 'RESIDUAL_DAMAGE',
    targetId: incoming.uid,
    damage: dmg,
    remainingHp: incoming.currentHp,
    status: 'SPIKES',
  });
  return true;
}

/**
 * Applies Leech Seed, Nightmare, and Curse residual damage for one combatant
 * in exact pokecrystal ResidualDamage order. Returns true if the Pokémon fainted.
 */
export function applyLeechSeedNightmareCurse(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined,
  opponent: PokemonInstance | undefined,
  events: BattleEvent[]
): boolean {
  if (!volatile || pkmn.currentHp <= 0) return false;

  // 1. Leech Seed (1/8 max HP sapped to opponent)
  if (volatile.leechSeed) {
    const drainDmg = Math.max(1, Math.floor(pkmn.stats.hp / 8));
    pkmn.currentHp = Math.max(0, pkmn.currentHp - drainDmg);
    events.push({
      type: 'RESIDUAL_DAMAGE',
      targetId: pkmn.uid,
      damage: drainDmg,
      remainingHp: pkmn.currentHp,
      status: 'LEECH_SEED',
    });
    if (opponent && opponent.currentHp > 0 && opponent.currentHp < opponent.stats.hp) {
      const prevOppHp = opponent.currentHp;
      opponent.currentHp = Math.min(opponent.stats.hp, opponent.currentHp + drainDmg);
      events.push({
        type: 'HEAL',
        targetId: opponent.uid,
        healedAmount: opponent.currentHp - prevOppHp,
        remainingHp: opponent.currentHp,
      });
    }
    events.push({ type: 'MESSAGE', text: `LEECH SEED saps ${pkmn.nickname}!` });
    if (pkmn.currentHp <= 0) return true;
  }

  // 2. Nightmare (1/4 max HP while asleep)
  if (volatile.nightmare && pkmn.status === 'SLP') {
    const nmDmg = Math.max(1, Math.floor(pkmn.stats.hp / 4));
    pkmn.currentHp = Math.max(0, pkmn.currentHp - nmDmg);
    events.push({
      type: 'RESIDUAL_DAMAGE',
      targetId: pkmn.uid,
      damage: nmDmg,
      remainingHp: pkmn.currentHp,
      status: 'NIGHTMARE',
    });
    events.push({ type: 'MESSAGE', text: `${pkmn.nickname} has a NIGHTMARE!` });
    if (pkmn.currentHp <= 0) return true;
  }

  // 3. Curse (1/4 max HP)
  if (volatile.cursed) {
    const curseDmg = Math.max(1, Math.floor(pkmn.stats.hp / 4));
    pkmn.currentHp = Math.max(0, pkmn.currentHp - curseDmg);
    events.push({
      type: 'RESIDUAL_DAMAGE',
      targetId: pkmn.uid,
      damage: curseDmg,
      remainingHp: pkmn.currentHp,
      status: 'CURSE',
    });
    events.push({ type: 'MESSAGE', text: `${pkmn.nickname}'s hurt by the CURSE!` });
    if (pkmn.currentHp <= 0) return true;
  }

  return false;
}

/**
 * Applies Wrap-family residual damage or release (HandleWrap in engine/battle/core.asm).
 * Skipped while behind a Substitute.
 */
export function applyWrapResidual(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined,
  events: BattleEvent[]
): void {
  if (!volatile || pkmn.currentHp <= 0 || volatile.wrapTurns <= 0) return;
  if (volatile.substituteHp > 0) return;

  const moveName = volatile.trappingMoveName ?? 'WRAP';
  volatile.wrapTurns--;
  if (volatile.wrapTurns === 0) {
    volatile.trappingMoveName = null;
    events.push({ type: 'MESSAGE', text: `${pkmn.nickname} was released from ${moveName}!` });
    return;
  }

  const dmg = Math.max(1, Math.floor(pkmn.stats.hp / 16));
  pkmn.currentHp = Math.max(0, pkmn.currentHp - dmg);
  events.push({
    type: 'RESIDUAL_DAMAGE',
    targetId: pkmn.uid,
    damage: dmg,
    remainingHp: pkmn.currentHp,
    status: 'WRAP',
  });
  events.push({ type: 'MESSAGE', text: `${pkmn.nickname}'s hurt by ${moveName}!` });
}

/**
 * Ticks Perish Song counter and faints on reaching 0 (HandlePerishSong in engine/battle/core.asm).
 */
export function applyPerishSongResidual(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined,
  events: BattleEvent[]
): void {
  if (!volatile || pkmn.currentHp <= 0 || volatile.perishCount <= 0) return;

  volatile.perishCount--;
  events.push({
    type: 'MESSAGE',
    text: `${pkmn.nickname}'s PERISH count is ${volatile.perishCount}!`,
  });
  if (volatile.perishCount === 0) {
    const lost = pkmn.currentHp;
    pkmn.currentHp = 0;
    events.push({
      type: 'RESIDUAL_DAMAGE',
      targetId: pkmn.uid,
      damage: lost,
      remainingHp: 0,
      status: 'PERISH_SONG',
    });
  }
}
