/**
 * @fileoverview HUD/modal adapter lambdas shared by the field-obstacle and NPC-interaction contexts.
 * @module overworldContextAdapters
 * @role Context adapter factory
 * @exports createSharedContextAdapters
 * @layer ui
 */
import type { OverworldHUD } from './OverworldHUD';
import type { BagAndMartUI } from './BagAndMartUI';
import type { MapManager } from '../world/MapManager';
import type { PokemonInstance } from '../types/game';
import { PokemonFactory } from '../battle/PokemonFactory';

export interface SharedContextSources {
  getHud: () => OverworldHUD;
  bagUI: BagAndMartUI;
  mapManager: MapManager;
  getTownMapUI: () => { open: (mapId: string, visited: Set<string>, roamers: any) => void };
}

/** Adds the CSS shake class to the game canvas for `ms` milliseconds. */
export function shakeScreen(ms = 400): void {
  const c = document.getElementById('game-canvas');
  if (c) { c.classList.add('screen-shake'); setTimeout(() => c.classList.remove('screen-shake'), ms); }
}

/** Every caught species id plus everything owned in party/boxes and their evolved forms. */
export function collectCaughtSpeciesSet(caught: Set<string>, party: PokemonInstance[], boxed: PokemonInstance[]): Set<string> {
  const allIds = new Set<string>(caught);
  for (const p of [...party, ...boxed]) {
    for (const id of PokemonFactory.getOwnedAndEvolvedSpeciesIds(p)) allIds.add(id);
  }
  return allIds;
}

export function createSharedContextAdapters(s: SharedContextSources) {
  return {
    openDialogue: (p: string[], sp?: string, cb?: () => void) => s.getHud().openDialogue(p, sp, cb),
    showToast: (m: string) => s.getHud().showToast(m),
    playHealingAnimation: (c?: number, cb?: () => void) => s.getHud().playHealingAnimation(c ?? 1, cb),
    openMart: (id?: string, st?: Parameters<BagAndMartUI['openMart']>[1]) => s.bagUI.openMart(id || s.mapManager.getCurrentMap()?.id, st),
    openTownMap: (m: string, v: Set<string>, r: any) => s.getTownMapUI().open(m, v, r),
  };
}
