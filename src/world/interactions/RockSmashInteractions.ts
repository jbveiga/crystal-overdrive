/**
 * @fileoverview Canonical overworld Rock Smash interaction module.
 * Handles pressing A on a smashable rock (`SPRITE_ROCK`, `SPRITEMOVEDATA_SMASHABLE_ROCK`),
 * checking for a non-egg party Pokémon that knows Rock Smash, asking confirmation,
 * breaking the rock until the map is re-entered, locking input during the sequence,
 * and rolling the canonical 40% RockMon encounter.
 *
 * Source of truth:
 * - scripts/pokecrystal_raw/engine__events__overworld.asm (RockSmashFunction, RockSmashScript, AskRockSmashScript, HasRockSmash)
 * - scripts/pokecrystal_raw/engine__events__treemons.asm (RockMonEncounter: 40% chance via RandomRange(10) < 4)
 * - scripts/pokecrystal_raw/data__wild__treemon_maps.asm (RockMonMaps)
 * - scripts/pokecrystal_raw/data__wild__treemons.asm (TreeMonSet_Rock: 90% Krabby Lv.15, 10% Shuckle Lv.15)
 * - public/assets/data/headbutt.json via src/world/headbuttData.ts
 *
 * Note: `_UseRockSmashText`, `_AskRockSmashText`, and `_MaySmashText` are referenced via `text_far`
 * in `engine__events__overworld.asm`; their text table file is not present in `scripts/pokecrystal_raw/`.
 *
 * @module world/interactions/RockSmashInteractions
 * @role Canonical Smashable Rock Interaction Handler
 * @exports ROCK_SMASH_ENCOUNTER_CHANCE, ROCK_SMASH_DIALOGUE, findRockSmashUser, resolveRockSmashOutcome, handleRockSmashInteraction, getRockSmashInteractions
 * @layer world
 */

import type { MapData, PokemonInstance } from '../../types/game';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';
import { ModernHMHandler } from '../ModernHMHandler';
import {
  getRockSmashEncounter,
  getRockSmashSetForMap,
  type HeadbuttEncounterResult,
} from '../headbuttData';
import { markRockBroken } from '../brokenRocks';

/**
 * Canonical Rock Smash encounter probability on maps listed in RockMonMaps.
 * Source of truth: scripts/pokecrystal_raw/engine__events__treemons.asm (RockMonEncounter):
 *   ld a, 10 / call RandomRange / cp 4 / jr nc, .no_battle  -> 40% chance.
 */
export const ROCK_SMASH_ENCOUNTER_CHANCE = 0.4;

export const ROCK_SMASH_DIALOGUE = {
  SPEAKER: '🪨 ROCK',
  NO_MOVE: 'Maybe a POKéMON can break this.',
  ASK: 'This rock looks breakable. Want to use ROCK SMASH?',
  useText: (pokemonName: string): string => `${pokemonName} used ROCK SMASH!`,
} as const;

export interface RockSmashRollOptions {
  /** Optional RNG returning values in [0, 1). Defaults to Math.random. */
  rng?: () => number;
}

/**
 * Finds the first non-egg Pokémon in the party that knows Rock Smash.
 * Canonical pokecrystal (`HasRockSmash`): requires no badge and no HM item.
 */
export function findRockSmashUser(party: readonly PokemonInstance[]): PokemonInstance | null {
  return ModernHMHandler.checkRockSmash(party).userPokemon;
}

/**
 * Rolls a canonical Rock Smash encounter for the given map.
 * Returns null if the map is not in RockMonMaps or if the 40% encounter roll misses.
 */
export function resolveRockSmashOutcome(
  mapId: string,
  options?: RockSmashRollOptions
): HeadbuttEncounterResult | null {
  const setName = getRockSmashSetForMap(mapId);
  if (!setName || setName === 'none') return null;

  const rng = options?.rng ?? Math.random;
  if (rng() >= ROCK_SMASH_ENCOUNTER_CHANCE) {
    return null;
  }

  return getRockSmashEncounter(mapId, rng() * 100);
}

/**
 * Handles interacting with a smashable rock entity.
 * - Without a non-egg party Pokémon knowing Rock Smash: shows refusal dialogue.
 * - With a Rock Smash user: asks confirmation, locks input like fishing during the
 *   confirmation/break sequence, breaks the rock (gone until map re-entry),
 *   and rolls the 40% encounter on maps in RockMonMaps.
 */
export function handleRockSmashInteraction(
  targetNpc: GridEntity,
  currentMap: MapData,
  ctx: NpcInteractionContext,
  options?: RockSmashRollOptions
): boolean {
  const user = findRockSmashUser(ctx.playerParty);
  if (!user) {
    ctx.openDialogue([ROCK_SMASH_DIALOGUE.NO_MOVE], ROCK_SMASH_DIALOGUE.SPEAKER);
    return true;
  }

  const unlock = (): void => {
    ctx.setCutsceneLocked?.(false);
  };

  const executeSmash = (): void => {
    const userName = user.nickname || user.speciesId.toUpperCase();
    try {
      BattleAudio.playOverworldSound('RUSTLE');
      ctx.shakeScreen?.(350);

      // Hide the rock transiently until the player leaves and re-enters the map.
      markRockBroken(targetNpc.id);
      (ctx.storyFlags as { bumpVersion?: () => void }).bumpVersion?.();

      const encounter = resolveRockSmashOutcome(currentMap.id, options);
      ctx.openDialogue([ROCK_SMASH_DIALOGUE.useText(userName)], ROCK_SMASH_DIALOGUE.SPEAKER, () => {
        unlock();
        if (encounter) {
          const wildPkmn = PokemonFactory.create(encounter.speciesId, encounter.level);
          void ctx.triggerBattle(wildPkmn, { isRoamer: false });
        }
      });
    } catch (err) {
      unlock();
      throw err;
    }
  };

  ctx.setCutsceneLocked?.(true);

  if (ctx.openChoiceDialogue) {
    try {
      ctx.openChoiceDialogue(
        [ROCK_SMASH_DIALOGUE.ASK],
        ROCK_SMASH_DIALOGUE.SPEAKER,
        (choice) => {
          if (choice === 'YES') {
            executeSmash();
          } else {
            unlock();
          }
        }
      );
    } catch (err) {
      unlock();
      throw err;
    }
  } else {
    executeSmash();
  }

  return true;
}

/**
 * Registers the `SMASHABLE_ROCK` action with the O(1) NpcInteractionRouter.
 */
export function getRockSmashInteractions(): NpcInteractionRegistration[] {
  return [
    {
      actions: ['SMASHABLE_ROCK'],
      handler: (targetNpc, currentMap, ctx) => handleRockSmashInteraction(targetNpc, currentMap, ctx),
    },
  ];
}
