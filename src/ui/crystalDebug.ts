/**
 * @fileoverview Debug snapshot hook (`window.__crystalDebug`) used by smoke scripts, plus the
 * loader-related global Window typings.
 * @module crystalDebug
 * @role Dev/Smoke Debug Hook
 * @exports installCrystalDebug
 * @layer ui
 */
import type { Direction, PokemonInstance } from '../types/game';
import type { GridEntity } from '../world/GridPhysics';
import type { syncGitHubIssues } from '../sync/githubSync';
import type { BattleDebugSnapshot } from '../battle/state/BattleSessionDebug';
import { BattleSessionDebug } from '../battle/state/BattleSessionDebug';
import { isNpcActiveForStoryFlags } from '../world/npcData';

declare global {
  interface Window {
    updateLoaderProgress?: (pct: number, label: string) => void;
    dismissLoader?: () => void;
    syncGitHubIssues?: typeof syncGitHubIssues;
    __crystalDebug?: () => {
      gameState: 'TITLE' | 'OVERWORLD' | 'BATTLE';
      mapId: string | null;
      x: number;
      y: number;
      direction: Direction;
      isMoving: boolean;
      isCutsceneLocked: boolean;
      isAnyModalOpen: boolean;
      partyCount: number;
      party?: Array<{
        speciesId: string;
        level: number;
        hp: number;
        maxHp: number;
        isEgg: boolean;
        totalPp: number;
        totalMaxPp: number;
      }>;
      storyFlags: string[];
      battle?: BattleDebugSnapshot;
      npcs: Array<{ id: string; x: number; y: number }>;
    };
  }
}

export interface CrystalDebugSources {
  getGameState: () => 'TITLE' | 'OVERWORLD' | 'BATTLE';
  getMapId: () => string | null;
  isCutsceneLocked: () => boolean;
  isAnyModalOpen: () => boolean;
  player: GridEntity;
  playerParty: PokemonInstance[];
  storyFlags: Set<string>;
  getMapNpcs: (mapId: string) => GridEntity[];
}

export function installCrystalDebug(s: CrystalDebugSources): void {
  window.__crystalDebug = () => {
    const mapId = s.getMapId();
    return {
      gameState: s.getGameState(),
      mapId,
      x: s.player.x,
      y: s.player.y,
      direction: s.player.direction,
      isMoving: s.player.isMoving,
      isCutsceneLocked: s.isCutsceneLocked(),
      isAnyModalOpen: s.isAnyModalOpen(),
      partyCount: s.playerParty.length,
      party: s.playerParty.map((p) => ({
        speciesId: p.speciesId,
        level: p.level,
        hp: p.currentHp,
        maxHp: p.stats.hp,
        isEgg: !!p.isEgg,
        totalPp: (p.moves || []).reduce((sum, m) => sum + (m.currentPp || 0), 0),
        totalMaxPp: (p.moves || []).reduce((sum, m) => sum + (m.maxPp || 0), 0),
      })),
      storyFlags: Array.from(s.storyFlags),
      battle: BattleSessionDebug.get(),
      npcs: mapId
        ? s.getMapNpcs(mapId)
            .filter((n) => isNpcActiveForStoryFlags(n.id, s.storyFlags))
            .map((n) => ({ id: n.id, x: n.x, y: n.y }))
        : [],
    };
  };
}
