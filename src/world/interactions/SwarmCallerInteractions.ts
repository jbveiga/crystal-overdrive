/**
 * @fileoverview SwarmCallerInteractions: after-battle talk with the three trainers who phone about swarms.
 * @module world/interactions/SwarmCallerInteractions
 * @role Registers Anthony, Arnie and Ralph's numbers and shows their map text while their swarm is on
 * @exports handleSwarmCallerNpc, getSwarmCallerInteractions
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import type { NpcInteractionHandler, NpcInteractionRegistration } from '../../types/gameContext';
import { SWARM_CALLERS, isSwarmActive } from '../swarms';

/** Before the battle, or once registered with no swarm on, the normal trainer handling runs. */
export const handleSwarmCallerNpc: NpcInteractionHandler = (targetNpc, _map, ctx) => {
  const caller = SWARM_CALLERS.find((c) => c.npcId === targetNpc.id);
  if (!caller || !ctx.defeatedTrainers.has(targetNpc.trainerId || caller.trainerId)) {
    return false;
  }

  // Same order as maps/Route32/33/35.asm: swarm text first, then the number.
  if (isSwarmActive(ctx.storyFlags, caller.swarm)) {
    ctx.openDialogue(caller.swarmTalkPages, caller.speaker);
    return true;
  }

  if (!ctx.storyFlags.has(caller.phoneFlag)) {
    ctx.storyFlags.add(caller.phoneFlag);
    BattleAudio.playOverworldSound('FANFARE');
    ctx.openDialogue(caller.registerPages, caller.speaker, () => {
      ctx.saveCurrentGame();
    });
    return true;
  }

  return false;
};

export function getSwarmCallerInteractions(): NpcInteractionRegistration[] {
  return [{ npcIds: SWARM_CALLERS.map((c) => c.npcId), handler: handleSwarmCallerNpc }];
}
