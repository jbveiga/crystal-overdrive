/**
 * @fileoverview Copy, random-call, type-shift, transform, and sleep-only move effects.
 * @module battle/state/CopyAndTransformMoves
 * @layer battle
 * @sections L1-28: Header & Constants | L29-80: Metronome Pool & Helpers | L81-280: Move Executors
 *
 * Follows pokecrystal:
 * - engine/battle/move_effects/metronome.asm & data/moves/metronome_exception_moves.asm
 * - engine/battle/move_effects/mirror_move.asm
 * - engine/battle/move_effects/mimic.asm
 * - engine/battle/move_effects/sketch.asm
 * - engine/battle/move_effects/transform.asm
 * - engine/battle/move_effects/conversion.asm
 * - engine/battle/move_effects/conversion2.asm
 * - engine/battle/move_effects/sleep_talk.asm
 * - engine/battle/move_effects/snore.asm
 */

import { Dex } from '@pkmn/dex';
import type { MoveData, PokemonInstance, PokemonType } from '../../types/game';
import type { BattleEvent } from '../BattleStateMachine';
import { EffectivenessHelper } from '../EffectivenessHelper';
import { PokemonFactory } from '../PokemonFactory';
import { hasActiveSubstitute } from './ProtectAndSubstituteMoves';
import type { VolatileState } from './VolatileStatus';

/** All 9 moves handled by this module. */
export const COPY_AND_TRANSFORM_MOVE_IDS: ReadonlySet<string> = new Set([
  'metronome',
  'mirrormove',
  'mimic',
  'sketch',
  'transform',
  'conversion',
  'conversion2',
  'sleeptalk',
  'snore',
]);

/** Moves that bypass Protect, Lock-On, semi-invulnerability, and accuracy checks. */
export const COPY_AND_TRANSFORM_SELF_STATUS_IDS: ReadonlySet<string> = new Set([
  'metronome',
  'mirrormove',
  'sketch',
  'transform',
  'conversion',
  'sleeptalk',
]);

/** Moves usable while asleep (sleep_talk.asm, snore.asm). */
export const SLEEP_USABLE_MOVE_IDS: ReadonlySet<string> = new Set([
  'sleeptalk',
  'snore',
]);

/**
 * Exact exclusion list from data/moves/metronome_exception_moves.asm
 * (NO_MOVE is not a selectable move ID).
 */
export const METRONOME_EXCEPT_IDS: ReadonlySet<string> = new Set([
  'metronome',
  'struggle',
  'sketch',
  'mimic',
  'counter',
  'mirrorcoat',
  'protect',
  'detect',
  'endure',
  'destinybond',
  'sleeptalk',
  'thief',
]);

/**
 * Two-turn moves excluded by Sleep Talk (engine/battle/move_effects/sleep_talk.asm:129-141).
 */
export const SLEEP_TALK_EXCLUDED_MOVE_IDS: ReadonlySet<string> = new Set([
  'skullbash',
  'razorwind',
  'skyattack',
  'solarbeam',
  'fly',
  'bide',
]);

/** Canonical 17 Gen 2 types (data/types/type_matchups.asm). */
export const ALL_GEN2_TYPES: readonly PokemonType[] = [
  'Normal', 'Fire', 'Water', 'Grass', 'Electric', 'Ice',
  'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic',
  'Bug', 'Rock', 'Ghost', 'Dragon', 'Steel', 'Dark',
];

let cachedMetronomePool: string[] | null = null;

/** Cached list of all Gen 1–2 moves eligible to be called by Metronome. */
export function getMetronomePool(): readonly string[] {
  if (cachedMetronomePool) return cachedMetronomePool;
  const pool: string[] = [];
  for (const m of Dex.moves.all()) {
    if (!m.exists) continue;
    if (m.gen < 1 || m.gen > 2) continue;
    if (METRONOME_EXCEPT_IDS.has(m.id)) continue;
    if (m.id === 'nomove' || m.id === '') continue;
    pool.push(m.id);
  }
  cachedMetronomePool = pool;
  return pool;
}

/** Moves that delegate execution to another move rather than becoming lastMoveUsed themselves. */
export const DELEGATING_MOVE_IDS: ReadonlySet<string> = new Set([
  'metronome',
  'mirrormove',
  'sleeptalk',
]);

export interface ExecuteCopyOrTransformParams {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  move: MoveData;
  events: BattleEvent[];
  attackerVolatile?: VolatileState;
  defenderVolatile?: VolatileState;
  subMoveDepth: number;
  executeSubMove: (subMove: MoveData) => void;
}

/**
 * Executes Metronome, Mirror Move, Mimic, Sketch, Transform, Conversion, Conversion 2,
 * Sleep Talk, or the awake-failure check for Snore.
 * Returns true if the move finished here (do not continue to damage resolution).
 */
export function executeCopyOrTransformMove({
  attacker,
  defender,
  move,
  events,
  attackerVolatile,
  defenderVolatile,
  subMoveDepth,
  executeSubMove,
}: ExecuteCopyOrTransformParams): boolean {
  // Snore: allowed to proceed to damage only while asleep (snore.asm)
  if (move.id === 'snore') {
    if (attacker.status !== 'SLP') {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    return false;
  }

  // Metronome (metronome.asm)
  if (move.id === 'metronome') {
    if (subMoveDepth >= 2) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const known = new Set(attacker.moves.map((m) => m.moveId));
    const candidates = getMetronomePool().filter((id) => !known.has(id));
    if (candidates.length === 0) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const pickedId = candidates[Math.floor(Math.random() * candidates.length)];
    executeSubMove(PokemonFactory.getMoveData(pickedId));
    return true;
  }

  // Mirror Move (mirror_move.asm)
  if (move.id === 'mirrormove') {
    const lastId = defenderVolatile?.lastMoveUsed;
    if (!lastId || subMoveDepth >= 2 || attacker.moves.some((m) => m.moveId === lastId)) {
      events.push({ type: 'MESSAGE', text: 'The MIRROR MOVE failed!' });
      return true;
    }
    executeSubMove(PokemonFactory.getMoveData(lastId));
    return true;
  }

  // Sleep Talk (sleep_talk.asm)
  if (move.id === 'sleeptalk') {
    if (attacker.status !== 'SLP' || subMoveDepth >= 2) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const usable = attacker.moves.filter(
      (m) =>
        m.moveId &&
        m.moveId !== 'sleeptalk' &&
        !SLEEP_TALK_EXCLUDED_MOVE_IDS.has(m.moveId)
    );
    if (usable.length === 0) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const picked = usable[Math.floor(Math.random() * usable.length)];
    executeSubMove(PokemonFactory.getMoveData(picked.moveId));
    return true;
  }

  // Mimic (mimic.asm): battle-only copy with 5 PP
  if (move.id === 'mimic') {
    const lastId = defenderVolatile?.lastMoveUsed;
    if (
      defenderVolatile?.semiInvulnerable ||
      !lastId ||
      lastId === 'struggle' ||
      attacker.moves.some((m) => m.moveId === lastId)
    ) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const mimicIndex = attacker.moves.findIndex((m) => m.moveId === 'mimic');
    if (mimicIndex === -1) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    if (attackerVolatile && !attackerVolatile.originalMoves && !attackerVolatile.transformBackup) {
      attackerVolatile.originalMoves = attacker.moves.map((m) => ({ ...m }));
    }
    const copiedMove = PokemonFactory.getMoveData(lastId);
    attacker.moves[mimicIndex] = { moveId: lastId, currentPp: 5, maxPp: 5 };
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} learned ${copiedMove.name}!`,
    });
    return true;
  }

  // Sketch (sketch.asm): permanent copy with base PP
  if (move.id === 'sketch') {
    const lastId = defenderVolatile?.lastMoveUsed;
    if (
      hasActiveSubstitute(defenderVolatile) ||
      defenderVolatile?.transformed ||
      !lastId ||
      lastId === 'struggle' ||
      attacker.moves.some((m) => m.moveId === lastId)
    ) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const sketchIndex = attacker.moves.findIndex((m) => m.moveId === 'sketch');
    if (sketchIndex === -1) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const copiedMove = PokemonFactory.getMoveData(lastId);
    attacker.moves[sketchIndex] = {
      moveId: lastId,
      currentPp: copiedMove.pp,
      maxPp: copiedMove.pp,
    };
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} sketched ${copiedMove.name}!`,
    });
    return true;
  }

  // Transform (transform.asm)
  if (move.id === 'transform') {
    if (defenderVolatile?.transformed || defenderVolatile?.semiInvulnerable) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    if (attackerVolatile && !attackerVolatile.transformBackup) {
      attackerVolatile.transformBackup = {
        speciesId: attacker.speciesId,
        types: [...attacker.types] as [PokemonType] | [PokemonType, PokemonType],
        stats: {
          attack: attacker.stats.attack,
          defense: attacker.stats.defense,
          spAttack: attacker.stats.spAttack,
          spDefense: attacker.stats.spDefense,
          speed: attacker.stats.speed,
        },
        statStages: attacker.statStages
          ? { ...attacker.statStages }
          : PokemonFactory.createDefaultStatStages(),
        moves: attacker.moves.map((m) => ({ ...m })),
      };
    }
    if (attackerVolatile) {
      attackerVolatile.transformed = true;
    }
    attacker.speciesId = defender.speciesId;
    attacker.types = [...defender.types] as [PokemonType] | [PokemonType, PokemonType];
    attacker.stats.attack = defender.stats.attack;
    attacker.stats.defense = defender.stats.defense;
    attacker.stats.spAttack = defender.stats.spAttack;
    attacker.stats.spDefense = defender.stats.spDefense;
    attacker.stats.speed = defender.stats.speed;
    attacker.statStages = defender.statStages
      ? { ...defender.statStages }
      : PokemonFactory.createDefaultStatStages();
    attacker.moves = defender.moves.map((m) => {
      const pp = m.moveId === 'sketch' ? 1 : 5;
      return { moveId: m.moveId, currentPp: pp, maxPp: pp };
    });
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} transformed into ${defender.nickname}!`,
    });
    return true;
  }

  // Conversion (conversion.asm)
  if (move.id === 'conversion') {
    const candidates: PokemonType[] = [];
    for (const m of attacker.moves) {
      if (!m.moveId || m.moveId === 'curse') continue; // CURSE_TYPE skipped in Crystal
      const moveType = PokemonFactory.getMoveData(m.moveId).type;
      if (!attacker.types.includes(moveType)) {
        candidates.push(moveType);
      }
    }
    if (candidates.length === 0) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    if (attackerVolatile && !attackerVolatile.originalTypes && !attackerVolatile.transformBackup) {
      attackerVolatile.originalTypes = [...attacker.types] as [PokemonType] | [PokemonType, PokemonType];
    }
    const chosenType = candidates[Math.floor(Math.random() * candidates.length)];
    attacker.types = [chosenType];
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} transformed into the ${chosenType.toUpperCase()} type!`,
    });
    return true;
  }

  // Conversion 2 (conversion2.asm)
  if (move.id === 'conversion2') {
    const lastId = defenderVolatile?.lastMoveUsed;
    if (!lastId || lastId === 'curse') {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    const lastType = PokemonFactory.getMoveData(lastId).type;
    const resistantTypes = ALL_GEN2_TYPES.filter(
      (t) => EffectivenessHelper.calculateMultiplier(lastType, [t]) < 1
    );
    if (resistantTypes.length === 0) {
      events.push({ type: 'MESSAGE', text: 'But it failed!' });
      return true;
    }
    if (attackerVolatile && !attackerVolatile.originalTypes && !attackerVolatile.transformBackup) {
      attackerVolatile.originalTypes = [...attacker.types] as [PokemonType] | [PokemonType, PokemonType];
    }
    const chosenType = resistantTypes[Math.floor(Math.random() * resistantTypes.length)];
    attacker.types = [chosenType];
    events.push({
      type: 'MESSAGE',
      text: `${attacker.nickname} transformed into the ${chosenType.toUpperCase()} type!`,
    });
    return true;
  }

  return false;
}
