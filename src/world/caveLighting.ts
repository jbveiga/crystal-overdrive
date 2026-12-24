/**
 * @fileoverview Dark caves and FLASH, from the original data/maps/maps.asm (PALETTE_DARK),
 * engine/events/overworld.asm (FlashFunction) and home/flag.asm (ResetFlashIfOutOfCave).
 * @module world/caveLighting
 * @exports FLASH_FLAG, CaveLighting, getCaveLighting, useFlashFromParty
 * @layer world
 */

import type { PokemonInstance } from '../types/game';
import type { BagInventory } from '../ui/BagAndMartUI';
import { ModernHMHandler } from './ModernHMHandler';
import { isTownOrRoute } from './map/mapEnvironment';

/** The original's STATUSFLAGS_FLASH bit. Kept in storyFlags so it is saved with the game. */
export const FLASH_FLAG = 'STATUSFLAGS_FLASH';

const DARK_MAPS: ReadonlySet<string> = new Set([
  'whirl_island_nw',
  'whirl_island_ne',
  'whirl_island_sw',
  'whirl_island_cave',
  'whirl_island_se',
  'whirl_island_b1f',
  'whirl_island_b2f',
  'whirl_island_lugia_chamber',
  'silver_cave_room_1',
  'dark_cave_violet_entrance',
  'dark_cave_blackthorn_entrance',
  'rock_tunnel_1f',
  'rock_tunnel_b1f',
]);

/** 'dark' needs FLASH, 'lit' is a dark map after FLASH (drawn with night colours). */
export type CaveLighting = 'normal' | 'dark' | 'lit';

let lastMapId = '';
let lastIsOutside = false;

/** Called every frame: also puts the light out on reaching a town or route. No allocations on a repeat map. */
export function getCaveLighting(mapId: string, storyFlags: Set<string>): CaveLighting {
  if (mapId !== lastMapId) {
    lastMapId = mapId;
    lastIsOutside = isTownOrRoute(mapId);
  }
  if (lastIsOutside) storyFlags.delete(FLASH_FLAG);
  if (!DARK_MAPS.has(mapId)) return 'normal';
  return storyFlags.has(FLASH_FLAG) ? 'lit' : 'dark';
}

/** The part of the game's field context FLASH needs. */
export interface UseFlashContext {
  mapManager: { getCurrentMap: () => { id: string } | null | undefined };
  playerParty: PokemonInstance[];
  inventory: BagInventory;
  storyFlags: Set<string>;
  openDialogue: (pages: string[], speaker: string, onComplete: () => void) => void;
  playFlashEffect: () => unknown;
  saveCurrentGame: () => unknown;
  missionManager?: { checkStoryFlags(flags: Set<string>): unknown };
}

/** FLASH chosen in the party menu. Returns why it cannot be used, or null once it has started. */
export function useFlashFromParty(user: PokemonInstance, ctx: UseFlashContext, closeMenus: () => void): string | null {
  if (!ModernHMHandler.checkFlash(ctx.inventory, ctx.storyFlags, ctx.playerParty).hasBadge) {
    return 'Sorry! A new BADGE is required.';
  }
  const mapId = ctx.mapManager.getCurrentMap()?.id ?? '';
  if (getCaveLighting(mapId, ctx.storyFlags) !== 'dark') return "Can't use that here.";
  closeMenus();
  ctx.openDialogue(['A blinding FLASH lights the area!'], user.nickname.toUpperCase(), () => {
    ctx.storyFlags.add(FLASH_FLAG);
    if (mapId.startsWith('dark_cave_')) {
      ctx.storyFlags.add('dark_cave_cleared');
      ctx.missionManager?.checkStoryFlags(ctx.storyFlags);
    }
    ctx.playFlashEffect();
    void ctx.saveCurrentGame();
  });
  return null;
}
