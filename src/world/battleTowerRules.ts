/**
 * @fileoverview Battle Tower entry rules, ported from `_CheckForBattleTowerRules` (engine/events/battle_tower/rules.asm).
 * @module world/battleTowerRules
 * @role Pure rule check: exactly 3 Pokémon, different species, different held items, no Egg
 * @exports BATTLE_TOWER_PARTY_LENGTH, checkBattleTowerRules
 * @layer world
 */

import type { PokemonInstance } from '../types/game';

/** `BATTLETOWER_PARTY_LENGTH` */
export const BATTLE_TOWER_PARTY_LENGTH = 3;

type RuleMon = Pick<PokemonInstance, 'speciesId' | 'heldItem' | 'isEgg'>;

/** Original check order: count, species, items, egg. Returns [] when the party may enter. */
export function checkBattleTowerRules(party: readonly RuleMon[]): string[] {
  const fails: string[] = [];
  const unique = (key: (m: RuleMon) => string | undefined): boolean => {
    // CheckPartyValueIsUnique: eggs and empty values are skipped
    const seen = new Set<string>();
    for (const m of party) {
      const v = key(m);
      if (m.isEgg || !v) continue;
      if (seen.has(v)) return false;
      seen.add(v);
    }
    return true;
  };
  if (party.length !== BATTLE_TOWER_PARTY_LENGTH) fails.push('Only three POKéMON may be entered.');
  if (!unique((m) => m.speciesId)) fails.push('The 3 POKéMON must all be different kinds.');
  if (!unique((m) => m.heldItem)) fails.push('The 3 POKéMON must not hold the same items.');
  if (party.some((m) => m.isEgg)) fails.push("You can't take an EGG!");
  return fails;
}
