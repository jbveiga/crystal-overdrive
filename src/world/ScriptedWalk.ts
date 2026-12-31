/**
 * @fileoverview ScriptedWalk — Pure-TypeScript shared helper for tile-by-tile cutscene walks, escorts, emotes, facing, and input-lock safety.
 * @module world/ScriptedWalk
 * @role Shared Cutscene Movement & Emote Helper
 * @exports ScriptedWalk, ScriptedWalkOptions, ScriptedWalkScheduler
 * @layer world
 * @sections L1-35: Types & Constants | L36-130: Facing, Emote & Walkability Helpers | L131-265: Animated Step & Path Execution
 */

import type { Direction } from '../types/game';
import { GridPhysics, type GridEntity } from './GridPhysics';
import { BattleAudio } from '../audio/BattleAudio';

/** Optional timer scheduler injected by tests to replace default animation timers. */
export type ScriptedWalkScheduler = (callback: () => void, delayMs: number) => unknown;

export interface ScriptedWalkOptions {
  /** Game speed multiplier (e.g. 1, 2, 3 from `gameClock.playerSpeed`). Defaults to 1. */
  speed?: number;
  /** Optional follower entity that walks to the leader's previous tile in lockstep (e.g. Guide Gent tour). */
  follower?: GridEntity;
  /** Optional walkability check; if it returns false for the next tile, the walk stops cleanly before entering it. */
  isWalkable?: (x: number, y: number) => boolean;
  /** Optional guard checked before each step; returning false aborts the walk cleanly (e.g. map change/reload). */
  shouldContinue?: () => boolean;
  /** Optional injected scheduler for deterministic tests. When omitted, animates smoothly via requestAnimationFrame (or setTimeout fallback). */
  schedule?: ScriptedWalkScheduler;
  /** Optional direction to face once all steps finish. */
  endDirection?: Direction;
  /** Optional jump/hop flag for `jump_step` / `slow_jump_step` cutscene leaps (renders vertical arc via `entity.isJumping`). */
  jump?: boolean;
  /** Optional double-speed stride for `big_step` cutscene movements (half step duration, matching pokecrystal). */
  fast?: boolean;
  /** Optional synchronous completion callback (invoked before resolving the returned Promise in scheduler mode). */
  onComplete?: (completed: boolean) => void;
}

export interface ExclamationContext {
  overworldRenderer?: {
    showExclamationBubble?: (entity: GridEntity, durationMs?: number) => Promise<void> | void;
    showEmotionBubble?: (entity: GridEntity, emotion?: '!' | '?' | '♥' | '...', durationMs?: number) => Promise<void> | void;
  };
  gameClock?: { playerSpeed?: number };
}

export interface WalkableMapLike {
  isWalkableInBounds?: (x: number, y: number) => boolean;
  isWalkable?: (x: number, y: number) => boolean;
}

const DEFAULT_EXCLAMATION_MS = 520;

export class ScriptedWalk {
  /**
   * Returns the opposite facing direction.
   */
  public static getOppositeDirection(dir: Direction): Direction {
    switch (dir) {
      case 'UP':
        return 'DOWN';
      case 'DOWN':
        return 'UP';
      case 'LEFT':
        return 'RIGHT';
      case 'RIGHT':
        return 'LEFT';
    }
  }

  /**
   * Computes the direction from one tile coordinate to another.
   * Horizontal axis wins on ties.
   */
  public static getDirectionBetween(fromX: number, fromY: number, toX: number, toY: number): Direction {
    const dx = toX - fromX;
    const dy = toY - fromY;
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx >= 0 ? 'RIGHT' : 'LEFT';
    }
    return dy >= 0 ? 'DOWN' : 'UP';
  }

  /**
   * Turns two entities to face each other before speaking.
   */
  public static faceEachOther(actor: GridEntity, target: GridEntity): void {
    const actorDir = this.getDirectionBetween(actor.x, actor.y, target.x, target.y);
    actor.direction = actorDir;
    target.direction = this.getOppositeDirection(actorDir);
  }

  /**
   * Computes the per-tile step duration in milliseconds, matching GridPhysics and respecting game speed (1x/2x/3x).
   */
  public static getStepDurationMs(speed: number = 1): number {
    const safeSpeed = Math.max(0.25, speed || 1);
    return Math.max(1, Math.round((GridPhysics.BASE_TRAVERSAL_TIME * 1000) / safeSpeed));
  }

  /**
   * Builds a walkability predicate from a MapManager-like object, or returns undefined if unavailable.
   */
  public static createWalkabilityCheck(
    mapManager?: WalkableMapLike
  ): ((x: number, y: number) => boolean) | undefined {
    if (!mapManager) return undefined;
    if (typeof mapManager.isWalkableInBounds === 'function') {
      return (x: number, y: number) => mapManager.isWalkableInBounds!(x, y);
    }
    if (typeof mapManager.isWalkable === 'function') {
      return (x: number, y: number) => mapManager.isWalkable!(x, y);
    }
    return undefined;
  }

  /**
   * Builds a Manhattan sequence of single-tile Direction steps from (startX, startY) to (targetX, targetY).
   * Moves horizontally first, then vertically.
   */
  public static buildManhattanSteps(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number
  ): Direction[] {
    const steps: Direction[] = [];
    let x = startX;
    let y = startY;
    while (x !== targetX) {
      const dir: Direction = targetX < x ? 'LEFT' : 'RIGHT';
      steps.push(dir);
      x += dir === 'LEFT' ? -1 : 1;
    }
    while (y !== targetY) {
      const dir: Direction = targetY < y ? 'UP' : 'DOWN';
      steps.push(dir);
      y += dir === 'UP' ? -1 : 1;
    }
    return steps;
  }

  /**
   * Plays the exclamation SFX and displays the "!" emotion bubble scaled by game speed.
   */
  public static async showExclamation(
    entity: GridEntity,
    ctx: ExclamationContext,
    durationBaseMs: number = DEFAULT_EXCLAMATION_MS
  ): Promise<void> {
    const speed = Math.max(0.25, ctx.gameClock?.playerSpeed || 1);
    const durationMs = Math.max(1, Math.round(durationBaseMs / speed));
    BattleAudio.playOverworldSound('EXCLAMATION');
    if (typeof ctx.overworldRenderer?.showExclamationBubble === 'function') {
      await ctx.overworldRenderer.showExclamationBubble(entity, durationMs);
    } else if (typeof ctx.overworldRenderer?.showEmotionBubble === 'function') {
      await ctx.overworldRenderer.showEmotionBubble(entity, '!', durationMs);
    }
  }

  /**
   * Locks player input, halts any active player step, runs `fn`, and ALWAYS unlocks input in `finally`.
   */
  public static async withCutsceneLock<T>(
    setCutsceneLocked: (locked: boolean) => void,
    player: GridEntity | undefined,
    fn: () => Promise<T>
  ): Promise<T> {
    setCutsceneLocked(true);
    if (player) {
      player.isMoving = false;
      player.progress = 0;
    }
    try {
      return await fn();
    } finally {
      setCutsceneLocked(false);
    }
  }

  /**
   * Snaps an entity cleanly onto integer tile coordinates and clears movement state.
   */
  public static snapToTile(entity: GridEntity, x: number, y: number, direction?: Direction): void {
    entity.x = x;
    entity.y = y;
    entity.gridX = x;
    entity.gridY = y;
    entity.targetX = x;
    entity.targetY = y;
    entity.renderX = x;
    entity.renderY = y;
    entity.isMoving = false;
    entity.progress = 0;
    if (direction) {
      entity.direction = direction;
    }
  }

  /**
   * Walks an entity tile-by-tile along `steps` with normal walk animation and speed.
   * Supports an optional lockstep `follower`, `isWalkable` collision guard, and `shouldContinue` abort guard.
   * Returns `true` if all steps completed, or `false` if blocked or aborted.
   */
  public static walkPath(
    entity: GridEntity,
    steps: readonly Direction[],
    options: ScriptedWalkOptions = {}
  ): Promise<boolean> {
    const baseStepMs = this.getStepDurationMs(options.speed);
    const stepMs = options.fast ? Math.max(1, Math.round(baseStepMs / 2)) : baseStepMs;
    const { follower, isWalkable, shouldContinue, schedule, endDirection, jump, onComplete } = options;

    // Deterministic scheduler mode (one callback per tile step for fake-timer & manual-scheduler tests)
    if (schedule) {
      return new Promise<boolean>((resolve) => {
        const finish = (completed: boolean): void => {
          entity.isMoving = false;
          entity.isJumping = false;
          entity.progress = 0;
          if (completed && endDirection) entity.direction = endDirection;
          if (follower) {
            follower.isMoving = false;
            follower.progress = 0;
          }
          onComplete?.(completed);
          resolve(completed);
        };

        const runIndex = (index: number): void => {
          if (shouldContinue && !shouldContinue()) {
            finish(false);
            return;
          }
          if (index >= steps.length) {
            finish(true);
            return;
          }

          const dir = steps[index];
          const delta = GridPhysics.getDirectionDelta(dir);
          const prevX = entity.x;
          const prevY = entity.y;
          const prevDir = entity.direction;
          const nextX = prevX + delta.dx;
          const nextY = prevY + delta.dy;

          if (isWalkable && !isWalkable(nextX, nextY)) {
            entity.direction = dir;
            finish(false);
            return;
          }

          entity.direction = dir;
          entity.x = nextX;
          entity.y = nextY;
          entity.gridX = nextX;
          entity.gridY = nextY;
          entity.targetX = nextX;
          entity.targetY = nextY;
          entity.renderX = nextX;
          entity.renderY = nextY;
          entity.isMoving = true;
          entity.isJumping = Boolean(jump);
          entity.progress = 0.5;

          if (follower) {
            follower.direction = prevDir;
            follower.x = prevX;
            follower.y = prevY;
            follower.gridX = prevX;
            follower.gridY = prevY;
            follower.targetX = prevX;
            follower.targetY = prevY;
            follower.renderX = prevX;
            follower.renderY = prevY;
            follower.isMoving = true;
            follower.progress = 0.5;
          }

          schedule(() => {
            try {
              entity.isMoving = false;
              entity.isJumping = false;
              entity.progress = 0;
              if (follower) {
                follower.isMoving = false;
                follower.progress = 0;
              }
              runIndex(index + 1);
            } catch {
              finish(false);
            }
          }, stepMs);
        };

        runIndex(0);
      });
    }

    // Smooth real-time frame-by-frame walk animation (requestAnimationFrame, with setTimeout fallback)
    return (async (): Promise<boolean> => {
      for (let i = 0; i < steps.length; i++) {
        if (shouldContinue && !shouldContinue()) {
          entity.isMoving = false;
          entity.progress = 0;
          if (follower) {
            follower.isMoving = false;
            follower.progress = 0;
          }
          onComplete?.(false);
          return false;
        }

        const dir = steps[i];
        const delta = GridPhysics.getDirectionDelta(dir);
        const startX = entity.x;
        const startY = entity.y;
        const prevDir = entity.direction;
        const nextX = startX + delta.dx;
        const nextY = startY + delta.dy;

        if (isWalkable && !isWalkable(nextX, nextY)) {
          entity.direction = dir;
          entity.isMoving = false;
          entity.progress = 0;
          if (follower) {
            follower.isMoving = false;
            follower.progress = 0;
          }
          onComplete?.(false);
          return false;
        }

        entity.direction = dir;
        entity.targetX = nextX;
        entity.targetY = nextY;
        entity.isMoving = true;
        entity.isJumping = Boolean(jump);
        entity.progress = 0;

        const followerStartX = follower ? follower.x : 0;
        const followerStartY = follower ? follower.y : 0;
        if (follower) {
          follower.direction = prevDir;
          follower.targetX = startX;
          follower.targetY = startY;
          follower.isMoving = true;
          follower.progress = 0;
        }

        if (typeof requestAnimationFrame === 'function') {
          await new Promise<void>((resolve) => {
            const t0 = performance.now();
            const animate = (now: number): void => {
              const p = Math.min(1, (now - t0) / stepMs);
              entity.progress = p;
              entity.renderX = startX + (nextX - startX) * p;
              entity.renderY = startY + (nextY - startY) * p;

              if (follower) {
                follower.progress = p;
                follower.renderX = followerStartX + (startX - followerStartX) * p;
                follower.renderY = followerStartY + (startY - followerStartY) * p;
              }

              if (p < 1) {
                requestAnimationFrame(animate);
              } else {
                entity.isJumping = false;
                this.snapToTile(entity, nextX, nextY, dir);
                if (follower) {
                  this.snapToTile(follower, startX, startY, prevDir);
                }
                resolve();
              }
            };
            requestAnimationFrame(animate);
          });
        } else {
          await new Promise<void>((resolve) => {
            setTimeout(() => {
              entity.isJumping = false;
              this.snapToTile(entity, nextX, nextY, dir);
              if (follower) {
                this.snapToTile(follower, startX, startY, prevDir);
              }
              resolve();
            }, stepMs);
          });
        }
      }

      if (endDirection) {
        entity.direction = endDirection;
      }
      onComplete?.(true);
      return true;
    })();
  }
}
