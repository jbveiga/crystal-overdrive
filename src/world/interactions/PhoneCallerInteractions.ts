/**
 * @fileoverview PhoneCallerInteractions: NPC interaction handler for the 10 original phone gift callers.
 * @module world/interactions/PhoneCallerInteractions
 * @role Registers phone numbers after defeat and delivers waiting phone caller gift items
 * @exports handlePhoneCallerGiftNpc, getPhoneCallerInteractions
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import type {
  NpcInteractionHandler,
  NpcInteractionRegistration,
} from '../../types/gameContext';
import {
  PHONE_CALLER_GIFTS,
  getCallerItemClearFlags,
  getPhoneCallerGiftByNpcId,
  resolvePendingCallerGiftItem,
} from '../phoneCallerGifts';

const MAX_BAG_STACK = 99;

/**
 * Handles interaction with any of the 10 original phone-gift trainer NPCs.
 * - If not yet defeated: returns false so normal TRAINER_BATTLE triggers untouched.
 * - If defeated and caller has a waiting gift (`ENGINE_*_HAS_*`): grants the item (unless bag stack is full),
 *   clears the waiting/variant flags, sets `gaveOnceFlag` when applicable, plays fanfare, and saves.
 * - If defeated and phone number not registered: checks optional species gate (Marill for Beverly,
 *   Pikachu for Derek), then registers the caller's `PHONE_*` flag and saves.
 * - Otherwise returns false so standard post-battle dialogue plays.
 */
export const handlePhoneCallerGiftNpc: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  const caller = getPhoneCallerGiftByNpcId(targetNpc.id);
  if (!caller) return false;

  const trainerId = targetNpc.trainerId || caller.trainerId;
  if (!ctx.defeatedTrainers.has(trainerId)) {
    return false;
  }

  // 1. Deliver pending gift item
  if (ctx.storyFlags.has(caller.hasItemFlag)) {
    const gift = resolvePendingCallerGiftItem(caller, ctx.storyFlags);
    const pocket: Record<string, number | undefined> =
      gift.pocket === 'balls'
        ? (ctx.inventory.balls ??= {})
        : (ctx.inventory.items ??= {});
    const currentCount = pocket[gift.itemId] || 0;

    if (currentCount >= MAX_BAG_STACK) {
      ctx.openDialogue(
        ['Oh! Your Pack is full! Make some room and come back for your gift!'],
        caller.speaker
      );
      return true;
    }

    pocket[gift.itemId] = currentCount + 1;
    ctx.storyFlags.delete(caller.hasItemFlag);
    for (const f of getCallerItemClearFlags(caller)) {
      ctx.storyFlags.delete(f);
    }
    if (caller.gaveOnceFlag) {
      ctx.storyFlags.add(caller.gaveOnceFlag);
    }

    BattleAudio.playOverworldSound('FANFARE');
    ctx.openDialogue(
      [
        caller.pickupIntro,
        `Received ${gift.label} from ${caller.speaker.replace(/^[^A-Za-z0-9]+\s*/, '')}!`,
      ],
      caller.speaker,
      () => {
        ctx.saveCurrentGame();
      }
    );
    return true;
  }

  // 2. Offer & register phone number if not yet registered
  if (!ctx.storyFlags.has(caller.phoneFlag)) {
    if (caller.requiresSpecies) {
      const hasSpecies = ctx.playerParty.some(
        (p) => p.speciesId?.toLowerCase() === caller.requiresSpecies && !p.isEgg
      );
      if (!hasSpecies) {
        ctx.openDialogue(
          caller.missingSpeciesPages || [
            `${caller.speaker}: Show me a ${caller.requiresSpecies.toUpperCase()} sometime!`,
          ],
          caller.speaker
        );
        return true;
      }
    }

    ctx.storyFlags.add(caller.phoneFlag);
    BattleAudio.playOverworldSound('FANFARE');
    ctx.openDialogue(caller.registerPages, caller.speaker, () => {
      ctx.saveCurrentGame();
    });
    return true;
  }

  // 3. Already registered and no waiting gift — let normal post-battle dialogue play
  return false;
};

export function getPhoneCallerInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: PHONE_CALLER_GIFTS.map((c) => c.npcId),
      handler: handlePhoneCallerGiftNpc,
    },
  ];
}
