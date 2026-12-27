/**
 * @fileoverview Escape Rope (engine/events/overworld.asm, EscapeRopeOrDig) and the entrance it returns to.
 * @module world/escapeRope
 * @exports recordDigWarp, prepareEscapeRope
 * @layer world
 */

import type { MapData, WarpEvent } from '../types/game';
import type { OverworldTransitionContext } from '../types/gameContext';
import { getDigWarp, setDigWarp } from '../core/digWarp';
import { isDigEnvironment, isTownOrRoute } from './map/mapEnvironment';
import { resolveWarpTransition } from './map/MapClassificationAndWarpRules';
import { OverworldWarpAndMapTransitionController } from './OverworldWarpAndMapTransitionController';

/**
 * Called for every door or cave warp. Going from a town or route into anything else remembers
 * the spot where walking back out of that entrance puts the player.
 */
export function recordDigWarp(from: MapData, to: MapData, warp: WarpEvent): void {
  // Mount Moon Square and Tin Tower Roof are "routes" inside dungeons and never count.
  if (from.id === 'mount_moon_square' || from.id === 'tin_tower_roof') return;
  if (!isTownOrRoute(from.id) || isTownOrRoute(to.id)) return;

  const exits = to.warps.filter((w) => w.targetMapId === from.id);
  const exit = exits.find((w) => w.targetX === warp.x && w.targetY === warp.y) ?? exits[0];
  if (!exit) return;
  const out = resolveWarpTransition(exit, to, from);
  setDigWarp({ mapId: from.id, x: out.landingX, y: out.landingY, direction: out.landingFacing });
}

/** Returns the escape to run, or null when the rope cannot be used here. */
export function prepareEscapeRope(ctx: OverworldTransitionContext): (() => void) | null {
  const map = ctx.mapManager.getCurrentMap();
  const dig = getDigWarp();
  if (!map || !dig || !isDigEnvironment(map.id) || ctx.isCutsceneLocked()) return null;

  return () => {
    // Original engine/events/overworld.asm (.escaperope) calls SpecialKabutoChamber
    if (map.id === 'ruins_of_alph_kabuto_chamber') {
      ctx.storyFlags.add('EVENT_WALL_OPENED_IN_KABUTO_CHAMBER');
      ctx.storyFlags.add('ruins_kabuto_vault_opened');
    }
    ctx.overworldHUD.showToast?.(`${ctx.playerName} used an ESCAPE ROPE!`);
    void OverworldWarpAndMapTransitionController.executeWarpTransition(
      ctx,
      {
        x: ctx.player.x,
        y: ctx.player.y,
        targetMapId: dig.mapId,
        targetX: dig.x,
        targetY: dig.y,
        direction: dig.direction,
      },
      { scripted: true, onArrive: ctx.saveCurrentGame }
    );
  };
}
