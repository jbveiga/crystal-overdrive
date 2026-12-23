/**
 * @fileoverview Pokémon gender from the species ratio and a 0-15 Attack DV (Gen 2).
 * @module core/gender
 * @role Gender Rules
 * @exports genderFor, genderFromSeed, ensureGender
 * @layer core
 */

import { Dex } from '@pkmn/dex';
import type { PokemonGender, PokemonInstance } from '../types/game';

/** Female when the Attack DV falls in the species' female share of 0-15; 'N' for genderless species. */
export function genderFor(speciesId: string, atkDv: number): PokemonGender | undefined {
  const species = Dex.species.get(speciesId);
  if (!species.exists) return undefined;
  if (species.gender === 'N') return 'N';
  return atkDv < species.genderRatio.F * 16 ? 'F' : 'M';
}

/** Same seed, same gender: the DV is a hash of the seed (normally the Pokémon's uid). */
export function genderFromSeed(speciesId: string, seed: string): PokemonGender | undefined {
  // FNV-1a, then a final mix so that uids differing in one character spread evenly.
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return genderFor(speciesId, (h ^ (h >>> 16)) & 15);
}

/** Gives a Pokémon from an older save its gender; one that already has a gender keeps it. */
export function ensureGender(p: PokemonInstance): void {
  if (p.gender) return;
  const gender = genderFromSeed(p.speciesId, p.uid || p.id || `${p.speciesId}|${p.nickname}|${p.level}|${p.exp}`);
  if (gender) p.gender = gender;
}
