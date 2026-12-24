/**
 * @fileoverview The original's SelectMonFromParty as a dialogue menu.
 * @module world/interactions/partyPicker
 * @layer world
 */
import type { NpcInteractionContext } from '../../types/worldContext';
import type { PokemonInstance } from '../../types/pokemon';

export const monName = (mon: PokemonInstance): string =>
  mon.isEgg ? 'EGG' : (mon.nickname || mon.speciesId).toUpperCase();

/** Asks for one party member. `null` means the player backed out. */
export function pickPartyMon(
  ctx: NpcInteractionContext,
  prompt: string,
  speaker: string | undefined,
  onPick: (index: number | null) => void
): void {
  if (!ctx.openMenuDialogue) return onPick(null);
  ctx.openMenuDialogue(
    [prompt],
    speaker,
    [
      ...ctx.playerParty.map((mon, i) => ({
        label: mon.isEgg ? 'EGG' : `${monName(mon)} Lv${mon.level}`,
        value: String(i),
      })),
      { label: 'CANCEL', value: 'CANCEL' },
    ],
    (value) => onPick(value === null || value === 'CANCEL' ? null : Number(value))
  );
}
