/**
 * @fileoverview Power Plant staff lines that change with the generator quest.
 * Text from .pokecrystal-ref/maps/PowerPlant.asm.
 * @module world/interactions/KantoRestInteractions
 * @layer world
 */

import type { NpcInteractionRegistration } from '../../types/gameContext';

export function getKantoRestInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['power_plant_officer_4_14'],
      handler: (npc, _map, ctx) => {
        let pages = [...npc.pages!];
        if (ctx.storyFlags.has('power_plant_restored')) pages = ["We'll have to beef up our security presence."];
        else if (ctx.storyFlags.has('EVENT_LEARNED_ABOUT_MACHINE_PART')) pages = ['Could I ask for your cooperation?'];
        ctx.openDialogue(pages, npc.speaker);
        return true;
      },
    },
    {
      npcIds: ['power_plant_officer_9_3'],
      handler: (npc, _map, ctx) => {
        const restored = ["Since the generator's been fixed,", 'the MANAGER has been cheerful.'];
        ctx.openDialogue(ctx.storyFlags.has('power_plant_restored') ? restored : [...npc.pages!], npc.speaker);
        return true;
      },
    },
    {
      npcIds: ['power_plant_gym_guide_6_11'],
      handler: (npc, _map, ctx) => {
        ctx.openDialogue(ctx.storyFlags.has('power_plant_restored') ? ["The generator's running again!"] : [...npc.pages!], npc.speaker);
        return true;
      },
    },
    {
      npcIds: ['power_plant_gym_guide_7_2'],
      handler: (npc, _map, ctx) => {
        const restored = ['All right! We can finally get the', 'MAGNET TRAIN running again.'];
        ctx.openDialogue(ctx.storyFlags.has('power_plant_restored') ? restored : [...npc.pages!], npc.speaker);
        return true;
      },
    },
  ];
}
