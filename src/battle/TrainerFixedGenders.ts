/**
 * @fileoverview Gives a trainer's Pokémon the gender its class's fixed DVs produce (data/trainers/dvs.asm).
 * @module battle/TrainerFixedGenders
 * @role Trainer Fixed Genders
 * @exports applyTrainerClassGenders
 * @layer battle
 */

import { trainerClassGender } from '../core/fixedDvs';
import { resolveTrainerClass, type ResolveTrainerClassOptions } from './ai/trainerClassAttributes';
import type { PokemonInstance } from '../types/game';

/**
 * Same class, same species, same gender in every battle. Battle Tower teams and unresolvable
 * trainers keep the gender they were created with. A gym leader fallback is not a real class here.
 */
export function applyTrainerClassGenders(
  team: readonly (PokemonInstance | undefined)[],
  opts: ResolveTrainerClassOptions
): void {
  if (opts.inBattleTower) return;
  const classId = resolveTrainerClass({ ...opts, isGymLeader: false });
  if (!classId) return;
  for (const mon of team) {
    if (!mon || mon.isEgg) continue;
    const gender = trainerClassGender(classId, mon.speciesId);
    if (gender) mon.gender = gender;
  }
}
