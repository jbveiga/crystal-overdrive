/**
 * @fileoverview Out-of-battle PP items (Ether, Max Ether, Elixer, Max Elixer, MysteryBerry, PP Up), pure logic.
 * @module core/ppItems
 * @exports PpItemDef, getPpItem, applyPpItem
 * @layer core
 *
 * Restore amounts are the parameters in scripts/pokecrystal_raw/data__items__attributes.asm
 * (10, or -1 for full), except MysteryBerry: its parameter there is -1, but it restores 5. That
 * 5 follows RestorePPEffect (c=5) in scripts/pokecrystal_raw/engine__items__item_effects.asm;
 * PP Up's step (a fifth of base PP, at most 7, three times) is from the same file.
 */

import type { PokemonInstance } from '../types/game';
import type { HealingResult } from './healingItems';

export interface PpItemDef {
  /** PP restored per move; Infinity fills it. */
  restore?: number;
  /** Raises the move's maximum PP. */
  ppUp?: boolean;
  /** Applies to every move, so no move has to be picked. */
  allMoves?: boolean;
}

const PP_ITEMS: Record<string, PpItemDef> = {
  ether: { restore: 10 },
  'max-ether': { restore: Infinity },
  elixer: { restore: 10, allMoves: true },
  'max-elixer': { restore: Infinity, allMoves: true },
  mysteryberry: { restore: 5 },
  'pp-up': { ppUp: true },
};

export function getPpItem(itemId: string): PpItemDef | undefined {
  return PP_ITEMS[itemId.toLowerCase().replace(/[\s_]+/g, '-')];
}

/**
 * The target is only changed when the result is ok. `moveIndex` is ignored for items that
 * work on every move; `basePp` is only read by PP Up.
 */
export function applyPpItem(
  target: PokemonInstance,
  def: PpItemDef,
  moveIndex = 0,
  basePp = 0
): HealingResult {
  const noEffect = { ok: false, message: `It won't have any effect on ${target.nickname}!` };
  if (target.isEgg) return { ok: false, message: "It won't have any effect on an EGG!" };
  const moves = def.allMoves ? target.moves : target.moves.slice(moveIndex, moveIndex + 1);

  if (def.ppUp) {
    const move = moves[0];
    const step = Math.min(7, Math.floor(basePp / 5));
    if (!move || step <= 0 || move.maxPp >= basePp + 3 * step) return noEffect;
    move.maxPp += step;
    move.currentPp += step;
    return { ok: true, message: `✨ ${target.nickname}'s PP increased!` };
  }

  const low = moves.filter((m) => m.currentPp < m.maxPp);
  if (low.length === 0) return noEffect;
  for (const m of low) m.currentPp = Math.min(m.maxPp, m.currentPp + (def.restore ?? 0));
  return { ok: true, message: `✨ ${target.nickname}'s PP was restored!` };
}
