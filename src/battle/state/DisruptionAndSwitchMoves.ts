/**
 * @fileoverview Disruption, stealing, pursuit, and Baton Pass move effects.
 * @module battle/state/DisruptionAndSwitchMoves
 * @layer battle
 * @sections L1-28: Header & Constants | L29-145: Helpers & Baton Pass Transfer | L146-320: Move Executors
 *
 * Follows pokecrystal:
 * - engine/battle/move_effects/disable.asm & effect_commands.asm:225-239, 305-315
 * - engine/battle/move_effects/encore.asm & core.asm:713-756
 * - engine/battle/move_effects/spite.asm
 * - engine/battle/move_effects/attract.asm & effect_commands.asm:276-302
 * - engine/battle/move_effects/thief.asm
 * - engine/battle/move_effects/pursuit.asm & core.asm:4157-4210
 * - engine/battle/move_effects/baton_pass.asm
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleEvent, BattleStateMachine, BattleTurnResult } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { getVolatile, resetVolatile, restoreVolatileBackups, type VolatileState } from './VolatileStatus';
import { applySpikesOnSwitch } from './ResidualAndHazardMoves';
import { hasAmuletCoin } from './HeldItemEffects';
import { pickRandomEnemyMoveId } from './SpecialOutcomeMoves';

/** Status moves handled before standard status/damage resolution. */
export const DISRUPTION_MOVE_IDS: ReadonlySet<string> = new Set([
  'disable',
  'encore',
  'spite',
  'attract',
  'batonpass',
]);

/** Self-targeting status moves in this module that bypass Protect, accuracy, and semi-invulnerability. */
export const DISRUPTION_SELF_STATUS_IDS: ReadonlySet<string> = new Set(['batonpass']);

/** Moves that cannot be encored (encore.asm:12-19). */
const ENCORE_EXCLUDED_MOVE_IDS: ReadonlySet<string> = new Set([
  'struggle',
  'encore',
  'mirrormove',
]);

/** Gen 2 Disable counter: 2..8 (`and 7`, retry if 0, `inc a` -> 2..8; ticks down before acting). */
export function rollDisableTurns(rng: () => number = Math.random): number {
  return 2 + Math.floor(rng() * 7);
}

/** Gen 2 Encore duration: 3..6 (`and $3; inc a; inc a; inc a`). */
export function rollEncoreTurns(rng: () => number = Math.random): number {
  return 3 + Math.floor(rng() * 4);
}

/** Gen 2 Spite PP reduction: 2..5 (`and %11; inc a; inc a`). */
export function rollSpiteReduction(rng: () => number = Math.random): number {
  return 2 + Math.floor(rng() * 4);
}

/** Returns true if an item ID represents a Mail item (thief.asm:20-23, 61-64). */
export function isMailItem(itemId: string | undefined): boolean {
  if (!itemId) return false;
  return itemId.toLowerCase().includes('mail');
}

/**
 * Returns the move ID forced by Encore if active and still has PP > 0.
 */
export function getEncoreForcedMoveId(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined
): string | null {
  if (!volatile || volatile.encoreTurns <= 0 || !volatile.encoreMoveId) return null;
  const slot = pkmn.moves.find((m) => m.moveId === volatile.encoreMoveId);
  if (!slot || slot.currentPp <= 0) return null;
  return volatile.encoreMoveId;
}

/**
 * End-of-turn Encore countdown matching core.asm:713-756.
 * Clears Encore when the counter reaches 0 or the encored move has 0 PP.
 */
export function tickEncoreEndOfTurn(
  combatants: PokemonInstance[],
  volatiles: Map<string, VolatileState>,
  events: BattleEvent[]
): void {
  for (const pkmn of combatants) {
    if (pkmn.currentHp <= 0) continue;
    const v = volatiles.get(pkmn.uid);
    if (!v || v.encoreTurns <= 0 || !v.encoreMoveId) continue;
    v.encoreTurns--;
    const slot = pkmn.moves.find((m) => m.moveId === v.encoreMoveId);
    const outOfPp = !slot || slot.currentPp <= 0;
    if (v.encoreTurns === 0 || outOfPp) {
      v.encoreMoveId = null;
      v.encoreTurns = 0;
      events.push({ type: 'MESSAGE', text: `${pkmn.nickname}'s ENCORE ended!` });
    }
  }
}

/** Pursuit doubles damage against a switching target (pursuit.asm). */
export function getPursuitDamageMultiplier(defenderIsSwitching: boolean): number {
  return defenderIsSwitching ? 2 : 1;
}

/**
 * Post-damage Thief item steal (thief.asm).
 * Transfers heldItem from defender to attacker if attacker has no item, defender has a non-Mail item,
 * and the hit did not strike a Substitute or miss immunity.
 */
export function tryThiefSteal(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  events: BattleEvent[],
  hitSubstitute: boolean,
  effectiveness: number
): boolean {
  if (hitSubstitute || effectiveness <= 0) return false;
  if (attacker.heldItem) return false;
  if (!defender.heldItem) return false;
  if (isMailItem(defender.heldItem)) return false;

  const stolen = defender.heldItem;
  defender.heldItem = undefined;
  attacker.heldItem = stolen;
  const displayName = stolen.replace(/[-_]+/g, ' ').toUpperCase();
  events.push({
    type: 'MESSAGE',
    text: `${attacker.nickname} stole ${displayName} from its foe!`,
  });
  return true;
}

/** Picks a valid Baton Pass switch target from party, or null if none exist. */
export function pickBatonPassTarget(
  attacker: PokemonInstance,
  party: PokemonInstance[] | undefined,
  preferred?: PokemonInstance
): PokemonInstance | null {
  if (!party || party.length === 0) return null;
  if (
    preferred &&
    preferred !== attacker &&
    !preferred.isEgg &&
    preferred.currentHp > 0 &&
    party.includes(preferred)
  ) {
    return preferred;
  }
  return party.find((p) => p !== attacker && !p.isEgg && p.currentHp > 0) ?? null;
}

/**
 * Transfers Baton Pass-eligible state from outgoing to incoming Pokémon and clears
 * non-passable state (baton_pass.asm: ResetBatonPassStatus).
 */
export function applyBatonPassStateTransfer(
  outgoing: PokemonInstance,
  incoming: PokemonInstance,
  outVol: VolatileState | undefined,
  inVol: VolatileState,
  foeVol: VolatileState | undefined
): void {
  // Pass stat stages (outgoing's Transform backup is restored after reading stages)
  incoming.statStages = outgoing.statStages
    ? { ...outgoing.statStages }
    : PokemonFactory.createDefaultStatStages();
  // Pass trapping state (SUBSTATUS_CANT_RUN)
  incoming.isTrapped = outgoing.isTrapped;

  // Restore outgoing's Transform/Mimic/Conversion backups before resetting
  restoreVolatileBackups(outgoing, outVol);
  outgoing.statStages = PokemonFactory.createDefaultStatStages();
  outgoing.isTrapped = false;

  // Pass eligible volatile conditions
  if (outVol) {
    inVol.confusionTurns = outVol.confusionTurns;
    inVol.focusEnergy = outVol.focusEnergy;
    inVol.mist = outVol.mist;
    inVol.substituteHp = outVol.substituteHp;
    inVol.leechSeed = outVol.leechSeed;
    inVol.cursed = outVol.cursed;
    inVol.perishCount = outVol.perishCount;
    inVol.lockedOn = outVol.lockedOn;
    // Nightmare is only passed if incoming Pokémon is asleep (baton_pass.asm:142-151)
    inVol.nightmare = incoming.status === 'SLP' ? outVol.nightmare : false;
  }

  // Non-passable volatile states are explicitly cleared (ResetBatonPassStatus)
  inVol.disabledMoveId = null;
  inVol.disableTurns = 0;
  inVol.encoreMoveId = null;
  inVol.encoreTurns = 0;
  inVol.infatuated = false;
  inVol.transformed = false;
  inVol.transformBackup = null;
  inVol.originalMoves = null;
  inVol.originalTypes = null;
  inVol.lastMoveUsed = null;
  inVol.wrapTurns = 0;
  inVol.trappingMoveName = null;
  inVol.chargingMoveId = null;
  inVol.semiInvulnerable = null;
  inVol.rampageMoveId = null;
  inVol.rampageTurnsRemaining = 0;
  inVol.rolloutMoveId = null;
  inVol.rolloutCount = 0;
  inVol.flinched = false;
  inVol.protecting = false;
  inVol.enduring = false;
  inVol.destinyBond = false;
  inVol.toxicCount = 0;
  inVol.identified = false;

  // baton_pass.asm:157-160 clears SUBSTATUS_IN_LOVE on BOTH sides
  if (foeVol) {
    foeVol.infatuated = false;
  }
}

export interface ExecuteDisruptionMoveParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  attackerParty?: PokemonInstance[];
  preferredBatonPassTarget?: PokemonInstance;
  onBatonPass?: (incoming: PokemonInstance) => void;
  rng?: () => number;
}

/**
 * Executes Disable, Encore, Spite, Attract, or Baton Pass.
 * Returns true if the move was handled by this module.
 */
export function executeDisruptionMove({
  attacker,
  defender,
  move,
  events,
  defenderVolatile,
  attackerParty,
  preferredBatonPassTarget,
  onBatonPass,
  rng = Math.random,
}: ExecuteDisruptionMoveParams): boolean {
  switch (move.id) {
    case 'disable': {
      if (!defenderVolatile || defenderVolatile.disabledMoveId) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      const lastId = defenderVolatile.lastMoveUsed;
      if (!lastId || lastId === 'struggle') {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      const slot = defender.moves.find((m) => m.moveId === lastId);
      if (!slot || slot.currentPp <= 0) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      defenderVolatile.disabledMoveId = lastId;
      defenderVolatile.disableTurns = rollDisableTurns(rng);
      const disabledMoveName = PokemonFactory.getMoveData(lastId).name;
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname}'s ${disabledMoveName} was DISABLED!`,
      });
      return true;
    }

    case 'encore': {
      if (!defenderVolatile || defenderVolatile.encoreTurns > 0) {
        events.push({ type: 'MESSAGE', text: `But it didn't affect ${defender.nickname}!` });
        return true;
      }
      const lastId = defenderVolatile.lastMoveUsed;
      if (!lastId || ENCORE_EXCLUDED_MOVE_IDS.has(lastId)) {
        events.push({ type: 'MESSAGE', text: `But it didn't affect ${defender.nickname}!` });
        return true;
      }
      const slot = defender.moves.find((m) => m.moveId === lastId);
      if (!slot || slot.currentPp <= 0) {
        events.push({ type: 'MESSAGE', text: `But it didn't affect ${defender.nickname}!` });
        return true;
      }
      defenderVolatile.encoreMoveId = lastId;
      defenderVolatile.encoreTurns = rollEncoreTurns(rng);
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname} got an ENCORE!`,
      });
      return true;
    }

    case 'spite': {
      const lastId = defenderVolatile?.lastMoveUsed;
      if (!lastId || lastId === 'struggle') {
        events.push({ type: 'MESSAGE', text: `But it didn't affect ${defender.nickname}!` });
        return true;
      }
      const slot = defender.moves.find((m) => m.moveId === lastId);
      if (!slot || slot.currentPp <= 0) {
        events.push({ type: 'MESSAGE', text: `But it didn't affect ${defender.nickname}!` });
        return true;
      }
      const amount = Math.min(slot.currentPp, rollSpiteReduction(rng));
      slot.currentPp -= amount;
      const moveName = PokemonFactory.getMoveData(lastId).name;
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname}'s ${moveName} was reduced by ${amount}!`,
      });
      return true;
    }

    case 'attract': {
      const aGender = attacker.gender;
      const dGender = defender.gender;
      const isOpposite =
        (aGender === 'M' && dGender === 'F') || (aGender === 'F' && dGender === 'M');
      if (!isOpposite || !defenderVolatile || defenderVolatile.infatuated) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      defenderVolatile.infatuated = true;
      events.push({
        type: 'MESSAGE',
        text: `${defender.nickname} fell in love!`,
      });
      return true;
    }

    case 'batonpass': {
      const incoming = pickBatonPassTarget(attacker, attackerParty, preferredBatonPassTarget);
      if (!incoming || !onBatonPass) {
        events.push({ type: 'MESSAGE', text: 'But it failed!' });
        return true;
      }
      onBatonPass(incoming);
      return true;
    }

    default:
      return false;
  }
}

export interface BatonPassSwapParams {
  state: BattleStateMachine;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  incoming: PokemonInstance;
  isAttackerPlayerSide: boolean;
  events: BattleEvent[];
}

/**
 * Performs the Baton Pass state transfer, slot swap, switch events, and Spikes entry hazard.
 */
export function executeBatonPassSwap({
  state,
  attacker,
  defender,
  incoming,
  isAttackerPlayerSide,
  events,
}: BatonPassSwapParams): void {
  const outVol = state.volatiles.get(attacker.uid);
  const inVol = getVolatile(state.volatiles, incoming.uid);
  const foeVol = state.volatiles.get(defender.uid);
  applyBatonPassStateTransfer(attacker, incoming, outVol, inVol, foeVol);
  resetVolatile(state.volatiles, attacker.uid);
  if (isAttackerPlayerSide) {
    if (attacker === state.playerPokemon) {
      state.playerPokemon = incoming;
    } else {
      state.playerPartner = incoming;
    }
  } else {
    if (attacker === state.enemyPokemon) {
      state.enemyPokemon = incoming;
    } else {
      state.enemyPartner = incoming;
    }
  }
  events.push({ type: 'SWITCH', newPokemon: incoming });
  events.push({ type: 'MESSAGE', text: `Go! ${incoming.nickname}!` });
  applySpikesOnSwitch(
    incoming,
    isAttackerPlayerSide ? state.sides.player : state.sides.enemy,
    events
  );
}

/** Withdraws the lead player Pokémon and sends out `switchPokemon` (Spikes included). */
export function swapPlayerLead(
  state: BattleStateMachine,
  switchPokemon: PokemonInstance,
  events: BattleEvent[]
): void {
  const oldName = state.playerPokemon.nickname;
  state.playerPokemon.statStages = PokemonFactory.createDefaultStatStages();
  state.playerPokemon.isTrapped = false;
  restoreVolatileBackups(state.playerPokemon, state.volatiles.get(state.playerPokemon.uid));
  resetVolatile(state.volatiles, state.playerPokemon.uid);

  state.playerPokemon = switchPokemon;
  state.playerPokemon.statStages = PokemonFactory.createDefaultStatStages();
  resetVolatile(state.volatiles, state.playerPokemon.uid);

  events.push({ type: 'MESSAGE', text: `${oldName}, switch out! Come back!` });
  events.push({ type: 'SWITCH', newPokemon: state.playerPokemon });
  events.push({ type: 'MESSAGE', text: `Go! ${state.playerPokemon.nickname}!` });

  applySpikesOnSwitch(state.playerPokemon, state.sides.player, events);
}

export interface PlayerSwitchRoundParams {
  state: BattleStateMachine;
  switchPokemon: PokemonInstance;
  events: BattleEvent[];
  executeMove: (
    attacker: PokemonInstance,
    defender: PokemonInstance,
    move: MoveData,
    events: BattleEvent[],
    spreadMultiplier?: number,
    wentFirst?: boolean,
    extra?: { defenderIsSwitching?: boolean; preferredBatonPassTarget?: PokemonInstance }
  ) => void;
  checkFaints: (events: BattleEvent[]) => BattleTurnResult | null;
  applyEndOfTurnResiduals: (events: BattleEvent[]) => void;
}

/**
 * Executes a player SWITCH action including Pursuit interception on the outgoing Pokémon,
 * volatile/backup cleanup, Spikes entry damage, enemy follow-up attack, and residuals.
 */
export function executePlayerSwitchRound({
  state,
  switchPokemon,
  events,
  executeMove,
  checkFaints,
  applyEndOfTurnResiduals,
}: PlayerSwitchRoundParams): BattleTurnResult {
  if (switchPokemon.isEgg) {
    events.push({ type: 'MESSAGE', text: "An EGG can't battle!" });
    return {
      turnNumber: state.turnCount,
      events,
      isBattleOver: false,
    };
  }
  // Pick enemy's move before switching so Pursuit can intercept the outgoing Pokémon (core.asm:4157)
  const enemyLocked = state.isMustRecharge(state.enemyPokemon.uid)
    ? 'hyperbeam'
    : state.getLockedMoveId(state.enemyPokemon.uid);
  const enemyMoveId =
    enemyLocked ??
    pickRandomEnemyMoveId(state.enemyPokemon, state.volatiles.get(state.enemyPokemon.uid), Math.random);
  const enemyMove = PokemonFactory.getMoveData(enemyMoveId);

  if (enemyMove.id === 'pursuit') {
    executeMove(state.enemyPokemon, state.playerPokemon, enemyMove, events, 1.0, false, {
      defenderIsSwitching: true,
    });
    const faintAfterPursuit = checkFaints(events);
    if (faintAfterPursuit) return faintAfterPursuit;
  }

  swapPlayerLead(state, switchPokemon, events);
  const faintAfterSpikes = checkFaints(events);
  if (faintAfterSpikes) return faintAfterSpikes;

  // Enemy acts after player switches (unless it already used Pursuit on the outgoing mon)
  if (enemyMove.id !== 'pursuit') {
    executeMove(state.enemyPokemon, state.playerPokemon, enemyMove, events);
  }

  const faintCheckAfterSwitch = checkFaints(events);
  if (faintCheckAfterSwitch) return faintCheckAfterSwitch;

  applyEndOfTurnResiduals(events);
  const faintCheckAfterResiduals = checkFaints(events);
  if (faintCheckAfterResiduals) return faintCheckAfterResiduals;

  return {
    turnNumber: state.turnCount,
    events,
    isBattleOver: false,
  };
}

/**
 * Replaces a fainted enemy/trainer Pokémon while preserving the player's volatiles,
 * stat stages, side screens, weather, Spikes, and Fury Cutter streaks.
 * Applies Spikes damage to the incoming Pokémon (core.asm:2780/2801).
 * Returns true if Spikes KO'd the incoming Pokémon.
 */
export function replaceFaintedEnemyOnBattle(
  state: BattleStateMachine,
  incoming: PokemonInstance,
  events: BattleEvent[] = []
): boolean {
  const prevEnemyUid = state.enemyPokemon.uid;
  restoreVolatileBackups(state.enemyPokemon, state.volatiles.get(prevEnemyUid));
  resetVolatile(state.volatiles, prevEnemyUid);
  resetVolatile(state.volatiles, incoming.uid);
  state.furyCutterStreaks.delete(prevEnemyUid);
  state.furyCutterStreaks.delete(incoming.uid);

  const playerVolatile = state.volatiles.get(state.playerPokemon.uid);
  if (playerVolatile) {
    playerVolatile.infatuated = false;
    playerVolatile.wrapTurns = 0;
    playerVolatile.trappingMoveName = null;
  }

  state.enemyPokemon = incoming;
  state.enemyPokemon.isTrapped = false;
  state.enemyPokemon.statStages = PokemonFactory.createDefaultStatStages();
  state.isBattleOver = false;

  const spiked = applySpikesOnSwitch(incoming, state.sides.enemy, events);
  if (spiked && incoming.currentHp <= 0) {
    incoming.currentHp = 0;
    events.push({ type: 'FAINT', targetId: incoming.uid });
    events.push({ type: 'MESSAGE', text: `${incoming.nickname} fainted!` });
  }
  return incoming.currentHp <= 0;
}

/**
 * Replaces a fainted player Pokémon, clearing only the outgoing/incoming player volatiles
 * and foe trap/attraction tied to the fainted mon.
 * Applies Spikes damage to the incoming player Pokémon (core.asm:2780/2801).
 * Returns true if Spikes KO'd the incoming Pokémon.
 */
export function replaceFaintedPlayerOnBattle(
  state: BattleStateMachine,
  incoming: PokemonInstance,
  events: BattleEvent[] = []
): boolean {
  const prevPlayerUid = state.playerPokemon.uid;
  restoreVolatileBackups(state.playerPokemon, state.volatiles.get(prevPlayerUid));
  resetVolatile(state.volatiles, prevPlayerUid);
  resetVolatile(state.volatiles, incoming.uid);
  state.furyCutterStreaks.delete(prevPlayerUid);
  state.furyCutterStreaks.delete(incoming.uid);

  const enemyVolatile = state.volatiles.get(state.enemyPokemon.uid);
  if (enemyVolatile) {
    enemyVolatile.infatuated = false;
    enemyVolatile.wrapTurns = 0;
    enemyVolatile.trappingMoveName = null;
  }

  state.playerPokemon = incoming;
  // A fainted Stadium partner is a copy of a party member who may now be sent in
  if (state.playerPartner?.uid === incoming.uid) state.playerPartner = undefined;
  if (hasAmuletCoin(incoming)) {
    state.amuletCoinActive = true;
  }
  state.playerPokemon.statStages = PokemonFactory.createDefaultStatStages();
  state.isBattleOver = false;

  const spiked = applySpikesOnSwitch(incoming, state.sides.player, events);
  if (spiked && incoming.currentHp <= 0) {
    incoming.currentHp = 0;
    events.push({ type: 'FAINT', targetId: incoming.uid });
    events.push({ type: 'MESSAGE', text: `${incoming.nickname} fainted!` });
  }
  return incoming.currentHp <= 0;
}
