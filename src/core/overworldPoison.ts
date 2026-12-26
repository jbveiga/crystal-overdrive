/**
 * @fileoverview Overworld poison step damage, fainting, and whiteout rules, pure logic.
 * @module core/overworldPoison
 * @exports POISON_STEP_INTERVAL, PoisonStepResult, getPoisonFaintText, getPoisonWhiteoutPages, applyPoisonStep
 * @layer core
 *
 * Follows Pokémon Crystal's engine/events/poisonstep.asm and engine/overworld/events.asm.
 * Every 4 steps outside battle, each conscious non-egg poisoned Pokémon loses 1 HP.
 * When a poisoned Pokémon faints from poison, its status is cleared and HAPPINESS_POISONFAINT applies.
 * If no conscious non-egg Pokémon remain in the party, the player whites out.
 */

import type { PokemonInstance } from '../types/game';
import { applyPoisonFaintFriendship } from './friendship';

/** Original checks wPoisonStepCount >= 4 before calling DoPoisonStep. */
export const POISON_STEP_INTERVAL = 4;

export interface PoisonStepResult {
  damaged: boolean;
  fainted: PokemonInstance[];
  whitedOut: boolean;
}

const NO_POISON_RESULT: PoisonStepResult = { damaged: false, fainted: [], whitedOut: false };

/** Text from data/text/common_2.asm _PoisonFaintText. */
export function getPoisonFaintText(nickname: string): string {
  return `${nickname} fainted!`;
}

/** Text from data/text/common_2.asm _PoisonWhiteoutText / _WhitedOutText. */
export function getPoisonWhiteoutPages(playerName: string): string[] {
  return [
    `${playerName} is out of useable POKéMON!`,
    `${playerName} whited out!`,
  ];
}

/**
 * Applies one step check for overworld poison.
 * Allocates nothing unless stepCount is a positive multiple of POISON_STEP_INTERVAL
 * and at least one poisoned Pokémon faints.
 */
export function applyPoisonStep(party: PokemonInstance[], stepCount: number): PoisonStepResult {
  if (party.length === 0 || stepCount <= 0 || stepCount % POISON_STEP_INTERVAL !== 0) {
    return NO_POISON_RESULT;
  }

  let damaged = false;
  let fainted: PokemonInstance[] | null = null;

  for (let i = 0; i < party.length; i++) {
    const mon = party[i];
    if (mon.isEgg) continue;
    if (mon.status !== 'PSN' && mon.status !== 'TOX') continue;
    if (mon.currentHp <= 0) continue;

    mon.currentHp = Math.max(0, mon.currentHp - 1);
    damaged = true;

    if (mon.currentHp === 0) {
      mon.status = 'NONE';
      applyPoisonFaintFriendship(mon);
      if (!fainted) fainted = [];
      fainted.push(mon);
    }
  }

  if (!damaged) {
    return NO_POISON_RESULT;
  }

  if (!fainted) {
    return { damaged: true, fainted: [], whitedOut: false };
  }

  let hasFitMon = false;
  for (let i = 0; i < party.length; i++) {
    const mon = party[i];
    if (!mon.isEgg && mon.currentHp > 0) {
      hasFitMon = true;
      break;
    }
  }

  return {
    damaged: true,
    fainted,
    whitedOut: !hasFitMon,
  };
}
