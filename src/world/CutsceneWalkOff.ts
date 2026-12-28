/**
 * @fileoverview Shared "walk away, then disappear" for cutscene people. The original never
 * removes a speaker on the spot: scripts run `applymovement` and only then `disappear`.
 * The walkers are temporary `*_cutscene` copies of the real people, so the people stay visible
 * even when the story flag that hides the real ones is already set.
 * @module world/CutsceneWalkOff
 * @layer world
 */

import type { Direction } from '../types/game';
import type { GridEntity } from './GridPhysics';
import { ScriptedWalk, type ScriptedWalkScheduler } from './ScriptedWalk';

export interface WalkOffContext {
  npcsByMap: Record<string, GridEntity[]>;
  storyFlags: Set<string>;
  gameClock?: { playerSpeed?: number };
  setCutsceneLocked?: (locked: boolean) => void;
  schedule?: ScriptedWalkScheduler;
}

export interface WalkOff {
  npc: GridEntity;
  steps: readonly Direction[];
}

export const CUTSCENE_SUFFIX = '_cutscene';

function bump(flags: Set<string>): void {
  (flags as { bumpVersion?: () => void }).bumpVersion?.();
}

/** Spawns a talk-less copy of `npc` on the map; the caller walks it and removes it. */
export function spawnCutsceneCopy(ctx: WalkOffContext, mapId: string, npc: GridEntity): GridEntity {
  const copy: GridEntity = {
    ...npc,
    id: npc.id + CUTSCENE_SUFFIX,
    action: undefined,
    pages: [],
    wanders: false,
    movementType: undefined,
    isMoving: false,
    progress: 0,
  };
  ctx.npcsByMap[mapId] = (ctx.npcsByMap[mapId] || []).filter((n) => n.id !== copy.id);
  ctx.npcsByMap[mapId].push(copy);
  bump(ctx.storyFlags);
  return copy;
}

/**
 * Walks every person along its steps at the same time (no walkability check: the original
 * script movements are fixed), then removes them. Resolves with the number of tiles each walked.
 * `blocked` stops a walker cleanly before a tile (e.g. the player's).
 */
export async function walkOffThenRemove(
  ctx: WalkOffContext,
  mapId: string,
  exits: readonly WalkOff[],
  blocked?: (x: number, y: number) => boolean,
): Promise<number[]> {
  const copies = exits.map((e) => spawnCutsceneCopy(ctx, mapId, e.npc));
  // The real people give way to their copies (they would otherwise stand on the spot while the copies walk).
  const realIds = exits.map((e) => e.npc.id);
  ctx.npcsByMap[mapId] = ctx.npcsByMap[mapId].filter((n) => !realIds.includes(n.id));
  const walked: number[] = exits.map(() => 0);
  ctx.setCutsceneLocked?.(true);
  try {
    await Promise.all(
      exits.map((e, i) =>
        ScriptedWalk.walkPath(copies[i], e.steps, {
          speed: ctx.gameClock?.playerSpeed ?? 1,
          schedule: ctx.schedule,
          isWalkable: blocked ? (x, y) => !blocked(x, y) : undefined,
        }),
      ),
    );
    exits.forEach((e, i) => {
      walked[i] = Math.abs(copies[i].x - e.npc.x) + Math.abs(copies[i].y - e.npc.y);
    });
  } finally {
    const ids = copies.map((c) => c.id);
    ctx.npcsByMap[mapId] = (ctx.npcsByMap[mapId] || []).filter((n) => !ids.includes(n.id));
    bump(ctx.storyFlags);
    ctx.setCutsceneLocked?.(false);
  }
  return walked;
}
