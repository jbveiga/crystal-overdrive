/**
 * @fileoverview Authentic Pokémon Crystal Strength boulder mechanic.
 * Verified against scripts/pokecrystal_raw/:
 * - engine__events__std_scripts.asm (StrengthBoulderScript)
 * - engine__events__overworld.asm (StrengthFunction, SetStrengthFlag, AskStrengthScript, TryStrengthOW)
 * - data__text__common_2.asm (_AskStrengthText, _BouldersMoveText, _BouldersMayMoveText, _UseStrengthText, _MoveBoulderText)
 * - engine__overworld__player_movement.asm (.CheckStrengthBoulder)
 * - engine__overworld__map_objects.asm (MovementFunction_Strength, StepFunction_StrengthBoulder)
 * - home__flag.asm (ResetBikeFlags) + engine__overworld__warp_connection.asm (HandleNewMap)
 * - home__stone_queue.asm (HandleStoneQueue) + maps__IcePathB1F.asm / maps__BlackthornGym2F.asm (.StoneTable)
 * @module world/strengthBoulders
 * @layer world
 * @sections 1. Constants & StoneTable | 2. Flag helpers | 3. A-button & party activation | 4. Walking push & step
 */

import type { Direction, MapData, PokemonInstance } from '../types/game';
import type { NpcInteractionContext, NpcInteractionHandler } from '../types/gameContext';
import type { BagInventory } from '../ui/BagAndMartUI';
import { BattleAudio } from '../audio/BattleAudio';
import { GridPhysics, type GridEntity, type TileTypeLookup } from './GridPhysics';
import { ModernHMHandler } from './ModernHMHandler';

/** The original's BIKEFLAGS_STRENGTH_ACTIVE_F bit. Kept in storyFlags so it is saved with the game. */
export const STRENGTH_ACTIVE_FLAG = 'BIKEFLAGS_STRENGTH_ACTIVE';

/**
 * Original pokecrystal timing & dust constants:
 * - MovementFunction_Strength calls InitStep with `or 0` (slow step vector: 16 frames @ 1 px/frame,
 *   vs normal walk: 8 frames @ 2 px/frame).
 * - MovementFunction_BoulderDust sets duration = (boulderDuration + 1) * 2 = 34 frames.
 * - SetFacingBoulderDust toggles FACING_BOULDER_DUST_1 / FACING_BOULDER_DUST_2 every 2 frames (`and 2`).
 */
export const STRENGTH_BOULDER_STEP_FRAMES = 16;
export const STRENGTH_DUST_FRAMES = 2 * (STRENGTH_BOULDER_STEP_FRAMES + 1);
export const STRENGTH_DUST_ANIM_INTERVAL_FRAMES = 2;
export const STRENGTH_BOULDER_SLIDE_TIME = GridPhysics.BASE_TRAVERSAL_TIME * 2;
export const STRENGTH_DUST_LIFETIME =
  STRENGTH_BOULDER_SLIDE_TIME * (STRENGTH_DUST_FRAMES / STRENGTH_BOULDER_STEP_FRAMES);

/** Original MovementFunction_BoulderDust .dust_coords in GB pixels (16 px per tile). */
export const STRENGTH_DUST_OFFSETS: Readonly<Record<Direction, { x: number; y: number }>> = {
  DOWN: { x: 0, y: -4 },
  UP: { x: 0, y: 8 },
  LEFT: { x: 6, y: 2 },
  RIGHT: { x: -6, y: 2 },
};

export type BoulderPushResult = 'PUSHED' | 'WAITING' | 'BLOCKED' | 'NOT_BOULDER';
export type BoulderDustSpawnCallback = (boulder: GridEntity, direction: Direction) => void;

export const ASK_STRENGTH_TEXT = [
  'A POKéMON may be able to move this.',
  'Want to use STRENGTH?',
] as const;

export const BOULDERS_MOVE_TEXT = ['Boulders may now be moved!'] as const;

export const BOULDERS_MAY_MOVE_TEXT = ['A POKéMON may be able to move this.'] as const;

export function usedStrengthText(userName: string): string[] {
  return [`${userName} used STRENGTH!`, `${userName} can move boulders.`];
}

export interface StoneTableEntry {
  x: number;
  y: number;
  flag: string;
  text: string;
}

/**
 * Exact StoneTable mappings from maps__IcePathB1F.asm and maps__BlackthornGym2F.asm.
 * Each boulder falls only into its own assigned hole warp.
 */
export const STONE_TABLE: Readonly<Record<string, Readonly<Record<string, StoneTableEntry>>>> = {
  ice_path_b1f: {
    ice_path_b1f_boulder_1: { x: 11, y: 2, flag: 'EVENT_BOULDER_IN_ICE_PATH_1', text: 'The boulder fell through.' },
    ice_path_b1f_boulder_2: { x: 4, y: 7, flag: 'EVENT_BOULDER_IN_ICE_PATH_2', text: 'The boulder fell through.' },
    ice_path_b1f_boulder_3: { x: 5, y: 12, flag: 'EVENT_BOULDER_IN_ICE_PATH_3', text: 'The boulder fell through.' },
    ice_path_b1f_boulder_4: { x: 12, y: 13, flag: 'EVENT_BOULDER_IN_ICE_PATH_4', text: 'The boulder fell through.' },
  },
  blackthorn_gym_2f: {
    blackthorn_gym_2f_boulder_1: { x: 8, y: 3, flag: 'EVENT_BOULDER_IN_BLACKTHORN_GYM_1', text: 'The boulder fell through!' },
    blackthorn_gym_2f_boulder_2: { x: 2, y: 5, flag: 'EVENT_BOULDER_IN_BLACKTHORN_GYM_2', text: 'The boulder fell through!' },
    blackthorn_gym_2f_boulder_3: { x: 8, y: 7, flag: 'EVENT_BOULDER_IN_BLACKTHORN_GYM_3', text: 'The boulder fell through!' },
  },
};

export function getStoneTableHole(mapId: string, boulderId: string): StoneTableEntry | undefined {
  return STONE_TABLE[mapId]?.[boulderId];
}

export function isStrengthBoulder(npc: GridEntity): boolean {
  return (
    npc.spriteType === 'boulder' &&
    /_boulder(_\d+)?$/.test(npc.id) &&
    !npc.id.startsWith('ice_path_b2f_boulder_')
  );
}

export function isStrengthActive(storyFlags: ReadonlySet<string>): boolean {
  return storyFlags.has(STRENGTH_ACTIVE_FLAG);
}

export function setStrengthActive(storyFlags: Set<string>): void {
  storyFlags.add(STRENGTH_ACTIVE_FLAG);
}

/** Called on HandleNewMap (map connections, door/cave warps, fly, teleport, whiteout). */
export function resetStrengthActive(storyFlags: Set<string>): void {
  storyFlags.delete(STRENGTH_ACTIVE_FLAG);
}

function getPokemonDisplayName(user: PokemonInstance | null | undefined, fallback: string): string {
  if (!user) return fallback;
  return user.nickname || user.speciesId.toUpperCase();
}

function activateStrengthDialogue(
  user: PokemonInstance | null | undefined,
  userName: string,
  ctx: {
    storyFlags: Set<string>;
    openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => void;
    showToast?: (msg: string) => void;
    saveCurrentGame?: () => unknown;
  }
): void {
  setStrengthActive(ctx.storyFlags);
  if (user?.speciesId) {
    BattleAudio.playCry(user.speciesId);
  }
  BattleAudio.playOverworldSound('KEY_ITEM');
  ctx.openDialogue(usedStrengthText(userName), '🪨 BOULDER', () => {
    ctx.showToast?.('🪨 Boulders may now be moved!');
    void ctx.saveCurrentGame?.();
  });
}

/**
 * Shared A-button handler for all Strength boulders across every map (AskStrengthScript).
 */
export const handleStrengthBoulderInteract: NpcInteractionHandler = (
  _targetNpc: GridEntity,
  _currentMap: MapData,
  ctx: NpcInteractionContext
) => {
  const openDialogue = ctx.openDialogue || (ctx as any).overworldHUD?.openDialogue?.bind((ctx as any).overworldHUD);
  const openChoiceDialogue =
    ctx.openChoiceDialogue || (ctx as any).overworldHUD?.openChoiceDialogue?.bind((ctx as any).overworldHUD);
  const showToast = ctx.showToast || (ctx as any).overworldHUD?.showToast?.bind((ctx as any).overworldHUD);

  const strCheck = ModernHMHandler.canUseStrength(ctx.playerParty, ctx.inventory, ctx.storyFlags);
  if (!strCheck.canUse) {
    openDialogue?.([...BOULDERS_MAY_MOVE_TEXT], '🪨 BOULDER');
    return true;
  }

  if (isStrengthActive(ctx.storyFlags)) {
    openDialogue?.([...BOULDERS_MOVE_TEXT], '🪨 BOULDER');
    return true;
  }

  const user = strCheck.userPokemon || strCheck.compatiblePokemon || ctx.playerParty[0];
  const userName = getPokemonDisplayName(user, ctx.playerName);
  const dlgCtx = {
    storyFlags: ctx.storyFlags,
    openDialogue: openDialogue!,
    showToast,
    saveCurrentGame: ctx.saveCurrentGame,
  };

  if (openChoiceDialogue) {
    openChoiceDialogue([...ASK_STRENGTH_TEXT], '🪨 BOULDER', (choice: 'YES' | 'NO') => {
      if (choice === 'YES') {
        activateStrengthDialogue(user, userName, dlgCtx);
      }
    });
  } else {
    openDialogue?.([...ASK_STRENGTH_TEXT], '🪨 BOULDER', () => {
      activateStrengthDialogue(user, userName, dlgCtx);
    });
  }

  return true;
};

export interface UseStrengthContext {
  playerParty: PokemonInstance[];
  inventory: BagInventory;
  storyFlags: Set<string>;
  openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => void;
  showToast?: (msg: string) => void;
  saveCurrentGame?: () => unknown;
}

/**
 * STRENGTH chosen in the party menu (StrengthFunction in engine__events__overworld.asm).
 * Returns why it cannot be used, or null once it has started.
 */
export function useStrengthFromParty(
  user: PokemonInstance,
  ctx: UseStrengthContext,
  closeMenus: () => void
): string | null {
  if (!ModernHMHandler.canUseStrength(ctx.playerParty, ctx.inventory, ctx.storyFlags).hasBadge) {
    return 'Sorry! A new BADGE is required.';
  }
  closeMenus();
  const userName = getPokemonDisplayName(user, user.speciesId.toUpperCase());
  activateStrengthDialogue(user, userName, ctx);
  return null;
}

/**
 * Attempts to start pushing a standing Strength boulder when the player walks into (nextX, nextY).
 * Matches MovementFunction_Strength: plays SFX_STRENGTH and spawns boulder dust only if movable.
 * Zero allocations when Strength is inactive or no boulder is at (nextX, nextY).
 */
export function resolveBoulderPushStep(
  nextX: number,
  nextY: number,
  dx: number,
  dy: number,
  direction: Direction,
  currentMap: MapData,
  activeNpcs: readonly GridEntity[],
  storyFlags: ReadonlySet<string>,
  getTileType: TileTypeLookup,
  isWalkable: (x: number, y: number) => boolean,
  onDustSpawn?: BoulderDustSpawnCallback
): { result: BoulderPushResult; boulder: GridEntity | null } {
  if (!isStrengthActive(storyFlags)) return { result: 'NOT_BOULDER', boulder: null };

  let boulder: GridEntity | null = null;
  for (let i = 0; i < activeNpcs.length; i++) {
    const npc = activeNpcs[i];
    if (npc.x === nextX && npc.y === nextY && isStrengthBoulder(npc)) {
      boulder = npc;
      break;
    }
  }
  if (!boulder) return { result: 'NOT_BOULDER', boulder: null };
  if (boulder.isMoving) return { result: 'WAITING', boulder };

  const destX = boulder.x + dx;
  const destY = boulder.y + dy;
  if (destX < 0 || destY < 0 || destX >= currentMap.width || destY >= currentMap.height) {
    return { result: 'BLOCKED', boulder };
  }
  if (!isWalkable(destX, destY)) return { result: 'BLOCKED', boulder };
  if (GridPhysics.isStepWalled(boulder.x, boulder.y, dx, dy, getTileType)) {
    return { result: 'BLOCKED', boulder };
  }

  for (let i = 0; i < activeNpcs.length; i++) {
    const other = activeNpcs[i];
    if (other === boulder || other.id === boulder.id) continue;
    const ox = other.isMoving ? other.targetX : other.x;
    const oy = other.isMoving ? other.targetY : other.y;
    if ((other.x === destX && other.y === destY) || (ox === destX && oy === destY)) {
      return { result: 'BLOCKED', boulder };
    }
  }

  boulder.direction = direction;
  boulder.isMoving = true;
  boulder.isJumping = false;
  boulder.targetX = destX;
  boulder.targetY = destY;
  boulder.progress = 0;
  BattleAudio.playOverworldSound('STRENGTH');
  onDustSpawn?.(boulder, direction);
  return { result: 'PUSHED', boulder };
}

/**
 * Attempts to start pushing a standing Strength boulder when the player walks into (nextX, nextY).
 * Zero allocations when Strength is inactive or no boulder is at (nextX, nextY).
 */
export function tryStartBoulderPush(
  nextX: number,
  nextY: number,
  dx: number,
  dy: number,
  direction: Direction,
  currentMap: MapData,
  activeNpcs: readonly GridEntity[],
  storyFlags: ReadonlySet<string>,
  getTileType: TileTypeLookup,
  isWalkable: (x: number, y: number) => boolean,
  onDustSpawn?: BoulderDustSpawnCallback
): GridEntity | null {
  const { result, boulder } = resolveBoulderPushStep(
    nextX,
    nextY,
    dx,
    dy,
    direction,
    currentMap,
    activeNpcs,
    storyFlags,
    getTileType,
    isWalkable,
    onDustSpawn
  );
  return result === 'PUSHED' ? boulder : null;
}

export interface BoulderStepContext {
  storyFlags: Set<string>;
  openDialogue?: (pages: string[], speaker?: string, onComplete?: () => void) => void;
  showToast?: (msg: string) => void;
  renderMap?: (map: MapData) => void;
  saveCurrentGame?: () => unknown;
  invalidateNpcCache?: (mapId: string) => void;
}

/** Zero-allocation check for whether any Strength boulder is currently sliding. */
export function hasMovingBoulder(activeNpcs: readonly GridEntity[]): boolean {
  for (let i = 0; i < activeNpcs.length; i++) {
    if (activeNpcs[i].isMoving && isStrengthBoulder(activeNpcs[i])) return true;
  }
  return false;
}

/**
 * Advances any smoothly-moving Strength boulders on the current map and handles StoneTable holes.
 * Zero allocations when no boulder is moving.
 */
export function stepMovingBoulders(
  activeNpcs: readonly GridEntity[],
  dt: number,
  currentMap: MapData | null | undefined,
  ctx: BoulderStepContext
): void {
  if (!currentMap || dt <= 0) return;

  for (let i = 0; i < activeNpcs.length; i++) {
    const npc = activeNpcs[i];
    if (!npc.isMoving || !isStrengthBoulder(npc)) continue;

    npc.progress += dt / STRENGTH_BOULDER_SLIDE_TIME;
    if (npc.progress >= 1.0) {
      npc.x = npc.targetX;
      npc.y = npc.targetY;
      npc.gridX = npc.x;
      npc.gridY = npc.y;
      npc.renderX = npc.x;
      npc.renderY = npc.y;
      npc.isMoving = false;
      npc.progress = 0;

      const hole = getStoneTableHole(currentMap.id, npc.id);
      if (hole && npc.x === hole.x && npc.y === hole.y && !ctx.storyFlags.has(hole.flag)) {
        ctx.storyFlags.add(hole.flag);
        ctx.invalidateNpcCache?.(currentMap.id);
        ctx.renderMap?.(currentMap);
        ctx.openDialogue?.([hole.text], '🪨 BOULDER', () => {
          BattleAudio.playOverworldSound('KEY_ITEM');
          ctx.showToast?.(`🪨 ${hole.text}`);
          void ctx.saveCurrentGame?.();
        });
      }
    } else {
      npc.renderX = npc.x + (npc.targetX - npc.x) * npc.progress;
      npc.renderY = npc.y + (npc.targetY - npc.y) * npc.progress;
    }
  }
}
