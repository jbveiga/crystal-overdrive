/**
 * @fileoverview Canonical overworld fishing rod interaction module.
 * Handles using Old Rod, Good Rod, or Super Rod from the Bag while facing water,
 * performing a short cast wait, checking the map's fishing group, rolling encounters
 * via `rollFishing`, showing original pokecrystal texts, and starting wild battles.
 *
 * Source of truth:
 * - scripts/pokecrystal_raw/engine__events__fish.asm (Fish, .Fish, .TimeEncounter, GetFishGroupIndex)
 * - scripts/pokecrystal_raw/data__text__common_2.asm (_RodBiteText, _RodNothingText, _UnusedNothingHereText)
 * - public/assets/data/fishing.json via src/world/fishingData.ts
 *
 * @module world/interactions/FishingInteractions
 * @role Canonical Fishing Rod Interaction Handler
 * @exports FISHING_DIALOGUE, FISHING_ROD_KEY_ITEMS, FISHING_WAIT_MS, parseFishingRodKeyItem, getFacingTileCoord, isFacingWaterTile, handleFishingRodUse
 * @layer world
 */

import type { Direction, MapData, PokemonInstance } from '../../types/game';
import type { TriggerBattleOptions } from '../../types/battleContext';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { applyWildHeldItem } from '../../battle/wildHeldItems';
import { applyWildMagikarpLengthFilter } from '../magikarpLength';
import {
  getFishingGroupForMap,
  rollFishing,
  type FishingRod,
  type FishingTimeOfDay,
} from '../fishingData';
import { isSwarmActive } from '../swarms';

export const FISHING_DIALOGUE = {
  SPEAKER: '🎣 FISHING',
  NOTHING_HERE: "Looks like there's nothing here.",
  NO_BITE: 'Not even a nibble!',
  BITE: 'Oh! A bite!',
} as const;

export const FISHING_WAIT_MS = 450;

export const FISHING_ROD_KEY_ITEMS: Readonly<Record<string, FishingRod>> = {
  'old-rod': 'old',
  'good-rod': 'good',
  'super-rod': 'super',
};

export interface FishingUseContext {
  player: { x: number; y: number; direction: Direction };
  playerTrainerId?: number;
  currentMap: MapData | null;
  isSurfEnabled?: () => boolean;
  getTimeOfDay: () => FishingTimeOfDay;
  /** Read for the Qwilfish swarm. */
  storyFlags?: ReadonlySet<string>;
  openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => void;
  triggerBattle: (pokemon: PokemonInstance, options?: TriggerBattleOptions) => Promise<void>;
  getSpeedMultiplier?: () => number;
  isCutsceneLocked?: () => boolean;
  setCutsceneLocked?: (locked: boolean) => void;
}

export interface FishingRollOptions {
  /** Optional RNG returning values in [0, 1). Defaults to Math.random. */
  rng?: () => number;
  /** Optional wait duration in ms before resolving the cast. Defaults to FISHING_WAIT_MS. */
  waitMs?: number;
  /** Optional timer scheduler (defaults to setTimeout when waitMs > 0). */
  schedule?: (fn: () => void, ms: number) => void;
}

/**
 * Normalizes a Bag key item id (e.g. 'old_rod', 'OLD ROD', 'old-rod') to a `FishingRod`,
 * or returns null if the item is not a fishing rod.
 */
export function parseFishingRodKeyItem(rawId: string): FishingRod | null {
  const normId = rawId.trim().toLowerCase().replace(/[\s_-]+/g, '-');
  return FISHING_ROD_KEY_ITEMS[normId] ?? null;
}

/**
 * Returns the tile coordinate directly in front of the player.
 */
export function getFacingTileCoord(player: {
  x: number;
  y: number;
  direction: Direction;
}): { x: number; y: number } {
  let x = player.x;
  let y = player.y;
  if (player.direction === 'UP') y -= 1;
  else if (player.direction === 'DOWN') y += 1;
  else if (player.direction === 'LEFT') x -= 1;
  else if (player.direction === 'RIGHT') x += 1;
  return { x, y };
}

/**
 * Returns true if the tile directly in front of the player is a water tile (`collisionGrid === 3`).
 */
export function isFacingWaterTile(
  map: MapData,
  player: { x: number; y: number; direction: Direction }
): boolean {
  const { x, y } = getFacingTileCoord(player);
  if (x < 0 || x >= map.width || y < 0 || y >= map.height) return false;
  return map.collisionGrid[y * map.width + x] === 3;
}

/**
 * Handles using an Old, Good, or Super Rod from the Bag.
 * - Not facing water (or currently surfing): shows "Looks like there's nothing here."
 * - Facing water on a map with no fishing group (`none` or unlisted): after a short wait, shows "Not even a nibble!"
 * - Facing water on a map with a fishing group: after a short wait, rolls `rollFishing` and either shows
 *   "Not even a nibble!" or "Oh! A bite!" followed by a wild battle.
 */
export function handleFishingRodUse(
  rod: FishingRod,
  ctx: FishingUseContext,
  options?: FishingRollOptions
): void {
  if (ctx.isCutsceneLocked?.()) {
    return;
  }

  const map = ctx.currentMap;
  if (!map || ctx.isSurfEnabled?.() || !isFacingWaterTile(map, ctx.player)) {
    ctx.openDialogue([FISHING_DIALOGUE.NOTHING_HERE], FISHING_DIALOGUE.SPEAKER);
    return;
  }

  const baseWait = options?.waitMs ?? FISHING_WAIT_MS;
  const speed = Math.max(1, ctx.getSpeedMultiplier?.() ?? 1);
  const waitMs = Math.max(0, Math.round(baseWait / speed));

  const unlock = (): void => {
    ctx.setCutsceneLocked?.(false);
  };

  ctx.setCutsceneLocked?.(true);

  const resolveCast = (): void => {
    try {
      const groupName = getFishingGroupForMap(map.id);
      if (!groupName || groupName === 'none') {
        ctx.openDialogue([FISHING_DIALOGUE.NO_BITE], FISHING_DIALOGUE.SPEAKER);
        return;
      }

      const rng = options?.rng ?? Math.random;
      const biteRoll = Math.floor(rng() * 256);
      const tableRoll = Math.floor(rng() * 256);
      const swarm = Boolean(ctx.storyFlags && isSwarmActive(ctx.storyFlags, 'QWILFISH'));
      const encounter = rollFishing(map.id, rod, tableRoll, ctx.getTimeOfDay(), biteRoll, swarm);

      if (!encounter) {
        ctx.openDialogue([FISHING_DIALOGUE.NO_BITE], FISHING_DIALOGUE.SPEAKER);
        return;
      }

      ctx.openDialogue([FISHING_DIALOGUE.BITE], FISHING_DIALOGUE.SPEAKER, () => {
        const wildPkmn = applyWildMagikarpLengthFilter(
          applyWildHeldItem(PokemonFactory.create(encounter.speciesId, encounter.level)),
          map.id,
          ctx.playerTrainerId ?? 0,
          rng
        );
        void ctx.triggerBattle(wildPkmn, { isRoamer: false, isFishing: true });
      });
    } finally {
      unlock();
    }
  };

  try {
    if (options?.schedule) {
      options.schedule(resolveCast, waitMs);
    } else if (waitMs <= 0) {
      resolveCast();
    } else {
      setTimeout(resolveCast, waitMs);
    }
  } catch (err) {
    unlock();
    throw err;
  }
}
