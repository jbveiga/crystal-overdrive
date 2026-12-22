/**
 * @fileoverview Canonical overworld Headbutt tree interaction module.
 * Handles facing a HEADBUTT_TREE tile, checking for a party Pokémon that knows Headbutt,
 * asking whether to use Headbutt, rolling common/rare TreeMon encounters, or showing "Nope. Nothing…".
 *
 * Source of truth:
 * - scripts/pokecrystal_raw/engine__events__overworld.asm (HeadbuttFunction, HeadbuttScript, TryHeadbuttOW, AskHeadbuttScript)
 * - scripts/pokecrystal_raw/data__tilesets__{johto,johto_modern,forest}_collision.asm + *_metatiles.bin
 * - public/assets/data/headbutt.json via src/world/headbuttData.ts
 *
 * @module world/interactions/HeadbuttInteractions
 * @role Canonical Headbutt Tree Interaction Handler
 * @exports HEADBUTT_TREE_TILES, HEADBUTT_DIALOGUE, HEADBUTT_ENCOUNTER_CHANCE, isHeadbuttTreeTile, findHeadbuttUser, isRareHeadbuttTree, resolveHeadbuttOutcome, handleHeadbuttTreeInteraction
 * @layer world
 */

import type { MapData, PokemonInstance } from '../../types/game';
import type { FieldObstacleContext } from '../../types/gameContext';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';
import {
  getHeadbuttEncounter,
  getHeadbuttSetForMap,
  type HeadbuttEncounterResult,
} from '../headbuttData';

/**
 * Exact 2x2 sub-tile names mapped to pokecrystal's HEADBUTT_TREE collision constant
 * across all three tilesets that define HEADBUTT_TREE:
 * - johto (`data__tilesets__johto_collision.asm` + `johto_metatiles.bin`)
 * - johto_modern (`data__tilesets__johto_modern_collision.asm` + `johto_modern_metatiles.bin`)
 * - forest (`data__tilesets__forest_collision.asm` + `forest_metatiles.bin`)
 */
export const HEADBUTT_TREE_TILES: ReadonlySet<string> = new Set([
  'jt_1e_1f_3e_3f',
  'jt_m_1e_1f_3e_3f',
  'in_forest_26_27_36_37',
]);

/**
 * Encounter probability when headbutting a valid tree on a map with a non-empty TreeMon set.
 * Matches pokecrystal's normal/rare tree encounter rate (50%).
 */
export const HEADBUTT_ENCOUNTER_CHANCE = 0.5;

export const HEADBUTT_DIALOGUE = {
  SPEAKER: '🌳 HEADBUTT TREE',
  NO_MOVE: 'A POKéMON could be in this tree. Maybe a POKéMON could shake it out.',
  ASK: 'A POKéMON could be in this tree. Want to HEADBUTT it?',
  useText: (pokemonName: string): string => `${pokemonName} did a HEADBUTT!`,
  NOTHING: 'Nope. Nothing…',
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
 * Deterministic coordinate + trainer-ID check selecting whether a tree uses the rare or common table.
 * Matches pokecrystal's invariant that a given tree coordinate stays consistently rare or common
 * for a given player.
 */
export function isRareHeadbuttTree(x: number, y: number, trainerId: number = 0): boolean {
  const coordScore = Math.floor((x * y + x + y) / 5) % 10;
  const tidScore = Math.abs(Math.trunc(trainerId)) % 10;
  return coordScore === tidScore;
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
  if (rng() >= HEADBUTT_ENCOUNTER_CHANCE) {
    return null;
  }

  const rare = options?.rare ?? isRareHeadbuttTree(x, y, options?.trainerId ?? 0);
  const tableRoll = rng() * 100;
  return getHeadbuttEncounter(mapId, rare, tableRoll);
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
    const userName = headbuttUser.nickname || headbuttUser.speciesId.toUpperCase();
    BattleAudio.playOverworldSound('RUSTLE');
    const encounter = resolveHeadbuttOutcome(currentMap.id, facingX, facingY, options);
    if (encounter) {
      ctx.openDialogue(
        [HEADBUTT_DIALOGUE.useText(userName)],
        HEADBUTT_DIALOGUE.SPEAKER,
        () => {
          const wildPkmn = PokemonFactory.create(encounter.speciesId, encounter.level);
          void ctx.triggerBattle(wildPkmn, { isRoamer: false });
        }
      );
    } else {
      ctx.openDialogue(
        [HEADBUTT_DIALOGUE.useText(userName), HEADBUTT_DIALOGUE.NOTHING],
        HEADBUTT_DIALOGUE.SPEAKER
      );
    }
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
