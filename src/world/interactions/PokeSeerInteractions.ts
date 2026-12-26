/**
 * @fileoverview PokeSeerInteractions: Cianwood City's Poké Seer NPC interaction.
 * Canonical source:
 * - scripts/pokecrystal_raw/engine__events__poke_seer.asm
 * - scripts/pokecrystal_raw/maps__PokeSeersHouse.asm
 * @module world/interactions/PokeSeerInteractions
 * @layer world
 */

import { SEER_TEXTS, evaluatePokeSeer } from '../../core/pokeSeer';
import type { NpcInteractionHandler, NpcInteractionRegistration } from '../../types/worldContext';
import { pickPartyMon } from './partyPicker';

export const POKE_SEER_SPEAKER = '🔮 POKé SEER';

export const handlePokeSeerNpc: NpcInteractionHandler = (_targetNpc, _map, ctx) => {
  const speaker = POKE_SEER_SPEAKER;

  ctx.openDialogue([...SEER_TEXTS.intro], speaker, () => {
    pickPartyMon(ctx, 'Which POKéMON shall I read?', speaker, (index) => {
      if (index === null) {
        ctx.openDialogue([...SEER_TEXTS.cancel], speaker);
        return;
      }
      const mon = ctx.playerParty[index];
      if (!mon) {
        ctx.openDialogue([...SEER_TEXTS.cancel], speaker);
        return;
      }
      const result = evaluatePokeSeer(mon, ctx.playerName, ctx.playerTrainerId);
      ctx.openDialogue(result.pages, speaker);
    });
  });

  return true;
};

export function getPokeSeerInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['poke_seer'],
      handler: handlePokeSeerNpc,
    },
  ];
}
