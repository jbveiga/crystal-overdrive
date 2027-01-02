/**
 * @fileoverview Binds the party-menu Sweet Scent field move to the live game managers.
 * @module sweetScentBinding
 * @role Field move binding
 * @exports createSweetScentHandler
 * @layer ui
 */
import type { PokemonInstance } from '../types/game';
import type { GridEntity } from '../world/GridPhysics';
import type { MapManager } from '../world/MapManager';
import type { RoamingManager } from '../world/RoamingManager';
import type { BugContestManager } from '../world/BugContestManager';
import type { GameClock } from '../core/GameClock';
import type { OverworldHUD } from './OverworldHUD';
import { useSweetScentFromParty, type UseSweetScentContext } from '../world/sweetScent';
import { PokemonFactory } from '../battle/PokemonFactory';

export interface SweetScentSources {
  mapManager: MapManager;
  roamingManager: RoamingManager;
  bugContestManager: BugContestManager;
  gameClock: GameClock;
  player: GridEntity;
  storyFlags: ReadonlySet<string>;
  getHud: () => OverworldHUD;
  startWildBattle: UseSweetScentContext['startWildBattle'];
  closeMenus: () => void;
}

export function createSweetScentHandler(s: SweetScentSources): (user: PokemonInstance) => null {
  return (user) => useSweetScentFromParty(user, {
    getCurrentMap: () => s.mapManager.getCurrentMap(), getPlayerTileType: () => s.mapManager.getTileType(s.player.x, s.player.y),
    getTimeOfDay: () => s.gameClock.getTimeOfDay(), storyFlags: s.storyFlags,
    getRoamer: () => { const id = s.mapManager.getCurrentMap()?.id; return id ? s.roamingManager.getActiveRoamerOnRoute(id) : undefined; },
    isBugContestActive: () => Boolean(s.bugContestManager.state?.isActive),
    openDialogue: (p, sp, cb) => s.getHud().openDialogue(p, sp, cb), startWildBattle: s.startWildBattle,
    createWild: (id, lv) => PokemonFactory.create(id, lv),
  }, s.closeMenus);
}
