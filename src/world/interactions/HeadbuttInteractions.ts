/**
 * @fileoverview Canonical overworld Headbutt tree interaction module.
 * Handles facing a HEADBUTT_TREE tile, checking for a party Pokémon that knows Headbutt,
 * asking whether to use Headbutt, rolling common/rare TreeMon encounters, or showing "Nope. Nothing…".
 *
 * Source of truth:
 * - scripts/pokecrystal_raw/engine__events__overworld.asm (HeadbuttFunction, HeadbuttScript, TryHeadbuttOW, AskHeadbuttScript)
 * - scripts/pokecrystal_raw/engine__events__treemons.asm (TreeMonEncounter, GetTreeMon, GetTreeScore)
 * - scripts/pokecrystal_raw/data__tilesets__{johto,johto_modern,forest,battle_tower_outside}_collision.asm + *_metatiles.bin
 * - public/assets/data/headbutt.json via src/world/headbuttData.ts
 *
 * @module world/interactions/HeadbuttInteractions
 * @role Canonical Headbutt Tree Interaction Handler
 * @sections L1-16: Header | L18-75: Constants & Types | L77-159: Tree Score & Encounter Roll | L161-219: Interaction Handler
 * @exports HEADBUTT_TREE_TILES, HEADBUTT_DIALOGUE, HEADBUTT_ENCOUNTER_CHANCE, TreeMonScore, isHeadbuttTreeTile, findHeadbuttUser, getTreeScore, isRareHeadbuttTree, resolveHeadbuttOutcome, handleHeadbuttTreeInteraction
 * @layer world
 */

import type { MapData, PokemonInstance } from '../../types/game';
import type { FieldObstacleContext } from '../../types/gameContext';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { applyWildHeldItem } from '../../battle/wildHeldItems';
import { BattleAudio } from '../../audio/BattleAudio';
import { GridPhysics } from '../GridPhysics';
import {
  getHeadbuttEncounter,
  getHeadbuttSetForMap,
  type HeadbuttEncounterResult,
} from '../headbuttData';

/**
 * Exact 2x2 sub-tile names mapped to pokecrystal's HEADBUTT_TREE collision constant
 * across all four tilesets that define HEADBUTT_TREE:
 * - johto (`data__tilesets__johto_collision.asm` + `johto_metatiles.bin`)
 * - johto_modern (`data__tilesets__johto_modern_collision.asm` + `johto_modern_metatiles.bin`)
 * - forest (`data__tilesets__forest_collision.asm` + `forest_metatiles.bin`)
 * - battle_tower_outside (`data__tilesets__battle_tower_outside_collision.asm` + `battle_tower_outside_metatiles.bin`)
 */
export const HEADBUTT_TREE_TILES: ReadonlySet<string> = new Set([
  'jt_1e_1f_3e_3f',
  'jt_m_1e_1f_3e_3f',
  'in_forest_26_27_36_37',
  'bto_1e_1f_3e_3f',
]);

export type TreeMonScore = 'BAD' | 'GOOD' | 'RARE';

/**
 * Encounter probability per TreeMon score tier when headbutting a valid tree on a map
 * with a non-empty TreeMon set.
 * Source of truth: scripts/pokecrystal_raw/engine__events__treemons.asm (GetTreeMon):
 * - BAD:  10% (common table; RandomRange(10) === 0)
 * - GOOD: 50% (common table; RandomRange(10) < 5)
 * - RARE: 80% (rare table;   RandomRange(10) < 8)
 */
export const HEADBUTT_ENCOUNTER_CHANCE: Readonly<Record<TreeMonScore, number>> = {
  BAD: 0.1,
  GOOD: 0.5,
  RARE: 0.8,
};

export const HEADBUTT_DIALOGUE = {
  SPEAKER: '🌳 HEADBUTT TREE',
  NO_MOVE: 'A POKéMON could be in this tree. Maybe a POKéMON could shake it out.',
  ASK: 'A POKéMON could be in this tree. Want to HEADBUTT it?',
  useText: (pokemonName: string): string => `${pokemonName} did a HEADBUTT!`,
  NOTHING: 'Nope. Nothing…',
  CANT_USE: "Can't use that here.",
} as const;

export interface HeadbuttRollOptions {
  /** Optional RNG returning values in [0, 1). Defaults to Math.random. */
  rng?: () => number;
  /** Optional Trainer ID used by the deterministic tree rarity check. Defaults to 0. */
  trainerId?: number;
  /** Optional override forcing common (false) or rare (true) table selection. */
  rare?: boolean;
}

/**
 * Returns true if the tile at (x, y) on `map` is a solid HEADBUTT_TREE tile.
 */
export function isHeadbuttTreeTile(map: MapData, x: number, y: number): boolean {
  if (!map.tileMap) return false;
  if (x < 0 || x >= map.width || y < 0 || y >= map.height) return false;
  const idx = y * map.width + x;
  if (map.collisionGrid[idx] !== 1) return false;
  return HEADBUTT_TREE_TILES.has(map.tileMap[idx] || '');
}

/**
 * Finds the first non-egg Pokémon in the party that knows Headbutt.
 */
export function findHeadbuttUser(party: readonly PokemonInstance[]): PokemonInstance | null {
  for (const mon of party) {
    if (mon.isEgg) continue;
    if (mon.moves.some((m) => m.moveId.toLowerCase() === 'headbutt')) {
      return mon;
    }
  }
  return null;
}

/**
 * Computes the canonical TreeMon score tier for (x, y) and player Trainer ID.
 * Source of truth: scripts/pokecrystal_raw/engine__events__treemons.asm (GetTreeScore):
 *   coordScore = floor((x * y + x + y) / 5) % 10
 *   otidScore  = trainerId % 10
 *   diff       = (coordScore - otidScore + 10) % 10
 *   0   -> RARE (80% encounter, rare table)
 *   1-4 -> GOOD (50% encounter, common table)
 *   5-9 -> BAD  (10% encounter, common table)
 *
 * Coordinate note: `GetFacingTileCoord` is not present in `scripts/pokecrystal_raw/`.
 * We use this game's direct 0-indexed facing map coordinates `(facingX, facingY)`.
 */
export function getTreeScore(x: number, y: number, trainerId: number = 0): TreeMonScore {
  const coordScore = Math.floor((x * y + x + y) / 5) % 10;
  const tidScore = Math.abs(Math.trunc(trainerId)) % 10;
  const diff = (coordScore - tidScore + 10) % 10;
  if (diff === 0) return 'RARE';
  if (diff < 5) return 'GOOD';
  return 'BAD';
}

/**
 * Deterministic coordinate + trainer-ID check selecting whether a tree uses the rare or common table.
 */
export function isRareHeadbuttTree(x: number, y: number, trainerId: number = 0): boolean {
  return getTreeScore(x, y, trainerId) === 'RARE';
}

/**
 * Rolls a canonical Headbutt tree encounter for (mapId, x, y).
 * Returns null if the map has no TreeMon set (`none` or unlisted) or if the encounter roll misses.
 */
export function resolveHeadbuttOutcome(
  mapId: string,
  x: number,
  y: number,
  options?: HeadbuttRollOptions
): HeadbuttEncounterResult | null {
  const setName = getHeadbuttSetForMap(mapId);
  if (!setName || setName === 'none') return null;

  const rng = options?.rng ?? Math.random;
  const score = getTreeScore(x, y, options?.trainerId ?? 0);
  const chance =
    options?.rare === true
      ? HEADBUTT_ENCOUNTER_CHANCE.RARE
      : options?.rare === false
        ? HEADBUTT_ENCOUNTER_CHANCE.GOOD
        : HEADBUTT_ENCOUNTER_CHANCE[score];

  if (rng() >= chance) {
    return null;
  }

  const rare = options?.rare ?? score === 'RARE';
  const tableRoll = rng() * 100;
  return getHeadbuttEncounter(mapId, rare, tableRoll);
}

function executeHeadbuttForUser(
  headbuttUser: PokemonInstance,
  ctx: FieldObstacleContext,
  currentMap: MapData,
  facingX: number,
  facingY: number,
  options?: HeadbuttRollOptions
): void {
  const userName = headbuttUser.nickname || headbuttUser.speciesId.toUpperCase();
  BattleAudio.playOverworldSound('RUSTLE');
  const effectiveOptions: HeadbuttRollOptions = {
    ...options,
    trainerId: options?.trainerId ?? ctx.playerTrainerId ?? 0,
  };
  const encounter = resolveHeadbuttOutcome(currentMap.id, facingX, facingY, effectiveOptions);
  if (encounter) {
    ctx.openDialogue(
      [HEADBUTT_DIALOGUE.useText(userName)],
      HEADBUTT_DIALOGUE.SPEAKER,
      () => {
        const wildPkmn = applyWildHeldItem(PokemonFactory.create(encounter.speciesId, encounter.level));
        void ctx.triggerBattle(wildPkmn, { isRoamer: false });
      }
    );
  } else {
    ctx.openDialogue(
      [HEADBUTT_DIALOGUE.useText(userName), HEADBUTT_DIALOGUE.NOTHING],
      HEADBUTT_DIALOGUE.SPEAKER
    );
  }
}

/**
 * HEADBUTT chosen in the party menu (HeadbuttFunction / TryHeadbuttFromMenu in
 * scripts/pokecrystal_raw/engine__events__overworld.asm).
 * Returns "Can't use that here." if not facing a HEADBUTT_TREE tile, or null once started.
 */
export function useHeadbuttFromParty(
  user: PokemonInstance,
  ctx: FieldObstacleContext,
  closeMenus: () => void,
  options?: HeadbuttRollOptions
): string | null {
  const currentMap = ctx.mapManager.getCurrentMap();
  if (!currentMap) return HEADBUTT_DIALOGUE.CANT_USE;
  const { dx, dy } = GridPhysics.getDirectionDelta(ctx.player.direction);
  const facingX = ctx.player.x + dx;
  const facingY = ctx.player.y + dy;
  if (!isHeadbuttTreeTile(currentMap, facingX, facingY)) {
    return HEADBUTT_DIALOGUE.CANT_USE;
  }
  closeMenus();
  executeHeadbuttForUser(user, ctx, currentMap, facingX, facingY, options);
  return null;
}

/**
 * Handles interacting with a HEADBUTT_TREE tile the player is facing.
 * Returns true if the facing tile was a Headbutt tree and the interaction was handled.
 */
export function handleHeadbuttTreeInteraction(
  ctx: FieldObstacleContext,
  currentMap: MapData,
  facingX: number,
  facingY: number,
  options?: HeadbuttRollOptions
): boolean {
  if (!isHeadbuttTreeTile(currentMap, facingX, facingY)) {
    return false;
  }

  const headbuttUser = findHeadbuttUser(ctx.playerParty);
  if (!headbuttUser) {
    ctx.openDialogue([HEADBUTT_DIALOGUE.NO_MOVE], HEADBUTT_DIALOGUE.SPEAKER);
    return true;
  }

  const executeHeadbutt = (): void => {
    executeHeadbuttForUser(headbuttUser, ctx, currentMap, facingX, facingY, options);
  };

  if (ctx.openChoiceDialogue) {
    ctx.openChoiceDialogue(
      [HEADBUTT_DIALOGUE.ASK],
      HEADBUTT_DIALOGUE.SPEAKER,
      (choice) => {
        if (choice === 'YES') {
          executeHeadbutt();
        }
      }
    );
  } else {
    executeHeadbutt();
  }

  return true;
}
