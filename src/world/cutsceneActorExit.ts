/**
 * @fileoverview Pure helpers so a cutscene actor leaves the way the original script does: walk the original
 * steps (or spin and teleport away), and only THEN let the caller remove the actor.
 * @module world/cutsceneActorExit
 * @role Shared "walk away, then disappear" helper for scripted NPC exits
 * @exports ActorExitContext, walkActorThen, teleportActorThen
 * @layer world
 */

import type { Direction } from '../types/game';
import type { GridEntity } from './GridPhysics';
import { ScriptedWalk, type ScriptedWalkScheduler } from './ScriptedWalk';
import { BattleAudio } from '../audio/BattleAudio';

/** Subset of the interaction / cutscene contexts the helpers need. */
export interface ActorExitContext {
  mapManager?: { isWalkableInBounds?: (x: number, y: number) => boolean; isWalkable?: (x: number, y: number) => boolean };
  gameClock?: { playerSpeed?: number };
  schedule?: ScriptedWalkScheduler;
}

function hasTile(actor: GridEntity | undefined): actor is GridEntity {
  return !!actor && typeof actor.x === 'number' && typeof actor.y === 'number';
}

/**
 * Walks `actor` along `steps` (original `applymovement` steps) and then calls `onDone` — also when the walk is
 * blocked, so the cutscene can never hang. With no positioned actor or no steps `onDone` runs synchronously.
 * `unguarded` skips the walkability check (stairs/warp tiles the original walks onto).
 */
export function walkActorThen(
  ctx: ActorExitContext,
  actor: GridEntity | undefined,
  steps: readonly Direction[],
  onDone: () => void,
  unguarded = false
): void {
  if (!hasTile(actor) || steps.length === 0) {
    onDone();
    return;
  }
  void ScriptedWalk.walkPath(actor, steps, {
    speed: ctx.gameClock?.playerSpeed,
    isWalkable: unguarded ? undefined : ScriptedWalk.createWalkabilityCheck(ctx.mapManager),
    schedule: ctx.schedule,
    onComplete: () => onDone(),
  });
}

const SPIN: readonly Direction[] = ['DOWN', 'LEFT', 'UP', 'RIGHT', 'DOWN', 'LEFT', 'UP', 'RIGHT'];

/**
 * Original `teleport_from` + `SFX_WARP_TO`: the actor spins on the spot while the warp sound plays, then `onDone`.
 */
export function teleportActorThen(ctx: ActorExitContext, actor: GridEntity | undefined, onDone: () => void): void {
  if (!hasTile(actor)) {
    onDone();
    return;
  }
  BattleAudio.playOverworldSound('CAVE_WARP');
  const wait: ScriptedWalkScheduler = ctx.schedule ?? ((cb, ms) => setTimeout(cb, ms));
  const frameMs = Math.max(20, Math.round(70 / Math.max(1, ctx.gameClock?.playerSpeed || 1)));
  const spin = (i: number): void => {
    if (i >= SPIN.length) {
      onDone();
      return;
    }
    actor.direction = SPIN[i];
    wait(() => spin(i + 1), frameMs);
  };
  spin(0);
}
