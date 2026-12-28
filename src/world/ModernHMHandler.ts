/**
 * @fileoverview ModernHMHandler domain module implementation.
 * @module world/ModernHMHandler
 * @role ModernHMHandler Component
 * @exports HMFieldMoveId, HMFieldCheckResult, ModernHMHandler
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-285: Implementation | L286-570: Handlers & Exports
 */

import type { PokemonInstance } from '../types/game';
import type { BagInventory } from '../ui/BagAndMartUI';
import { HM_COMPAT, type CanonicalHMId } from '../core/hmCompat.generated';
import { ModernHMFieldChecks } from './ModernHMFieldChecks';

export type HMFieldMoveId = 'cut' | 'flash' | 'surf' | 'strength' | 'fly' | 'whirlpool' | 'waterfall' | 'rock_smash';

export interface HMFieldCheckResult {
  allowed: boolean;
  canUse: boolean;
  hasBadge: boolean;
  hasHM: boolean;
  compatiblePokemon: PokemonInstance | null;
  compatiblePokemonName?: string;
  userPokemon: PokemonInstance | null;
  reason?: string;
  missingReason?: string;
}

const buildCompatSet = (csv: string): Set<string> =>
  new Set(csv ? csv.split(',') : []);

/**
 * Canonical Gen 2 HM01-HM07 field-move compatibility sets generated from
 * `scripts/pokecrystal_raw/data__pokemon__base_stats__tmhm.asm` (all 251 species).
 */
const HM_COMPAT_SETS: Record<CanonicalHMId, Set<string>> = {
  cut: buildCompatSet(HM_COMPAT.cut),
  fly: buildCompatSet(HM_COMPAT.fly),
  surf: buildCompatSet(HM_COMPAT.surf),
  strength: buildCompatSet(HM_COMPAT.strength),
  flash: buildCompatSet(HM_COMPAT.flash),
  whirlpool: buildCompatSet(HM_COMPAT.whirlpool),
  waterfall: buildCompatSet(HM_COMPAT.waterfall),
};

export class ModernHMHandler {
  /**
   * Checks whether a given species is innately compatible with the specified HM field move.
   */
  public static canSpeciesUseFieldHM(speciesId: string, moveId: HMFieldMoveId): boolean {
    const normalized = (speciesId || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!normalized) return false;
    if (moveId === 'rock_smash') return false;
    return HM_COMPAT_SETS[moveId]?.has(normalized) ?? false;
  }

  private static makeResult(
    allowed: boolean,
    hasBadge: boolean,
    hasHM: boolean,
    compatiblePokemon: PokemonInstance | null,
    reason?: string
  ): HMFieldCheckResult {
    return {
      allowed,
      canUse: allowed,
      hasBadge,
      hasHM,
      compatiblePokemon,
      compatiblePokemonName: compatiblePokemon
        ? compatiblePokemon.nickname || compatiblePokemon.speciesId.toUpperCase()
        : undefined,
      userPokemon: compatiblePokemon,
      reason,
      missingReason: reason,
    };
  }

  /**
   * Evaluates whether the player can use HM01 Cut in the overworld right now.
   * Modern HM System: Does NOT require any party Pokémon to sacrifice one of its 4 battle move slots.
   */
  public static checkCut(
    inventory: BagInventory,
    storyFlags: Set<string>,
    party: PokemonInstance[]
  ): HMFieldCheckResult {
    const badges = inventory?.badges || [];
    const tms = inventory?.tms || [];

    const hasBadge =
      badges.includes('hive') ||
      badges.includes('hive_badge') ||
      storyFlags.has('CAN_USE_CUT') ||
      storyFlags.has('bugsy_defeated');

    const partyKnowsCut = party.find(
      (p) => !p.isEgg && p.moves.some((m) => m.moveId.toLowerCase() === 'cut')
    );

    const hasHM =
      tms.includes('HM01') ||
      tms.includes('HM01_CUT') ||
      storyFlags.has('has_hm01_cut') ||
      storyFlags.has('EVENT_GOT_HM01_CUT') ||
      Boolean(partyKnowsCut);

    const nonEggParty = party.filter((p) => !p.isEgg);
    const compatiblePokemon =
      partyKnowsCut ||
      nonEggParty.find((p) => this.canSpeciesUseFieldHM(p.speciesId, 'cut')) ||
      nonEggParty.find((p) => p.types.includes('Grass') || p.types.includes('Bug') || p.types.includes('Normal')) ||
      nonEggParty[0] ||
      null;

    if (!hasBadge && !hasHM) {
      return this.makeResult(
        false,
        false,
        false,
        compatiblePokemon,
        'This tree looks like it can be CUT down! You need HM01 CUT and the HIVE BADGE from Azalea Gym.'
      );
    }

    if (!hasHM) {
      return this.makeResult(
        false,
        true,
        false,
        compatiblePokemon,
        'This tree looks like it can be CUT down! Help the Charcoal Master in Ilex Forest to obtain HM01 CUT.'
      );
    }

    if (!hasBadge) {
      return this.makeResult(
        false,
        false,
        true,
        compatiblePokemon,
        'This tree looks like it can be CUT down! Defeat Leader Bugsy at Azalea Gym to earn the HIVE BADGE first.'
      );
    }

    if (!partyKnowsCut) {
      return this.makeResult(
        false,
        hasBadge,
        hasHM,
        compatiblePokemon,
        'A POKéMON in your party must know CUT in its battle moves to clear this tree!'
      );
    }

    return this.makeResult(true, true, true, partyKnowsCut);
  }

  /**
   * Evaluates whether the player can use HM05 Flash in the overworld right now.
   * Modern HM System: Does NOT require any party Pokémon to sacrifice one of its 4 battle move slots.
   */
  public static checkFlash(
    inventory: BagInventory,
    storyFlags: Set<string>,
    party: PokemonInstance[]
  ): HMFieldCheckResult {
    const badges = inventory?.badges || [];
    const tms = inventory?.tms || [];

    const hasBadge =
      badges.includes('zephyr') ||
      badges.includes('zephyr_badge') ||
      storyFlags.has('CAN_USE_FLASH') ||
      storyFlags.has('falkner_defeated');

    const partyKnowsFlash = party.find(
      (p) => !p.isEgg && p.moves.some((m) => m.moveId.toLowerCase() === 'flash')
    );

    const hasHM =
      tms.includes('HM05') ||
      tms.includes('HM05_FLASH') ||
      storyFlags.has('EVENT_GOT_HM05_FLASH') ||
      storyFlags.has('sprout_tower_cleared') ||
      Boolean(partyKnowsFlash);

    const nonEggParty = party.filter((p) => !p.isEgg);
    const compatiblePokemon =
      partyKnowsFlash ||
      nonEggParty.find((p) => this.canSpeciesUseFieldHM(p.speciesId, 'flash')) ||
      nonEggParty.find(
        (p) =>
          p.types.includes('Electric') ||
          p.types.includes('Psychic') ||
          p.types.includes('Grass') ||
          p.types.includes('Normal')
      ) ||
      nonEggParty[0] ||
      null;

    if (!hasBadge && !hasHM) {
      return this.makeResult(
        false,
        false,
        false,
        compatiblePokemon,
        'It is pitch-black inside! Obtain HM05 FLASH from Sprout Tower and the ZEPHYR BADGE from Violet Gym to light the way.'
      );
    }

    if (!hasHM) {
      return this.makeResult(
        false,
        true,
        false,
        compatiblePokemon,
        'It is pitch-black inside! Defeat Elder Li atop Sprout Tower to receive HM05 FLASH.'
      );
    }

    if (!hasBadge) {
      return this.makeResult(
        false,
        false,
        true,
        compatiblePokemon,
        'It is pitch-black inside! Defeat Leader Falkner at Violet Gym to earn the ZEPHYR BADGE and use FLASH in the field.'
      );
    }

    if (!partyKnowsFlash) {
      return this.makeResult(
        false,
        hasBadge,
        hasHM,
        compatiblePokemon,
        'A POKéMON in your party must know FLASH in its battle moves to light up the dark!'
      );
    }

    return this.makeResult(true, true, true, partyKnowsFlash);
  }

  /**
   * Evaluates whether the player can use HM03 Surf in the overworld right now.
   */
  public static checkSurf(
    inventory: BagInventory,
    storyFlags: Set<string>,
    party: PokemonInstance[]
  ): HMFieldCheckResult {
    const badges = inventory?.badges || [];
    const tms = inventory?.tms || [];

    const hasBadge =
      badges.includes('fog') ||
      badges.includes('fog_badge') ||
      storyFlags.has('morty_defeated') ||
      storyFlags.has('CAN_USE_SURF');

    const partyKnowsSurf = party.find(
      (p) => !p.isEgg && p.moves.some((m) => m.moveId.toLowerCase() === 'surf')
    );

    const hasHM =
      tms.includes('HM03') ||
      tms.includes('HM03_SURF') ||
      storyFlags.has('has_hm03_surf') ||
      storyFlags.has('EVENT_GOT_HM03_SURF') ||
      Boolean(partyKnowsSurf);

    const nonEggParty = party.filter((p) => !p.isEgg);
    const compatiblePokemon =
      partyKnowsSurf ||
      nonEggParty.find((p) => this.canSpeciesUseFieldHM(p.speciesId, 'surf')) ||
      nonEggParty.find((p) => p.types.includes('Water')) ||
      nonEggParty[0] ||
      null;

    if (!hasBadge && !hasHM) {
      return this.makeResult(
        false,
        false,
        false,
        compatiblePokemon,
        'The water is dyed a deep blue... You need HM03 SURF and the FOG BADGE from Ecruteak Gym to surf!'
      );
    }

    if (!hasHM) {
      return this.makeResult(
        false,
        true,
        false,
        compatiblePokemon,
        'The water is dyed a deep blue... Defeat the Kimono Girls at Ecruteak Dance Theater to receive HM03 SURF!'
      );
    }

    if (!hasBadge) {
      return this.makeResult(
        false,
        false,
        true,
        compatiblePokemon,
        'The water is dyed a deep blue... Defeat Leader Morty at Ecruteak Gym to earn the FOG BADGE and surf across water!'
      );
    }

    if (!partyKnowsSurf) {
      return this.makeResult(
        false,
        hasBadge,
        hasHM,
        compatiblePokemon,
        'A POKéMON in your party must know SURF in its battle moves to surf on water!'
      );
    }

    return this.makeResult(true, true, true, partyKnowsSurf);
  }

  public static checkStrength(
    inventory: BagInventory,
    storyFlags: Set<string>,
    party: PokemonInstance[]
  ): HMFieldCheckResult {
    return ModernHMFieldChecks.checkStrength(inventory, storyFlags, party);
  }

  public static canUseStrength(
    party: PokemonInstance[],
    inventory: BagInventory,
    storyFlags: Set<string> = new Set()
  ): HMFieldCheckResult {
    return this.checkStrength(inventory, storyFlags, party);
  }

  public static checkFly(
    inventory: BagInventory,
    storyFlags: Set<string>,
    party: PokemonInstance[],
    autoHm: boolean = false
  ): HMFieldCheckResult {
    return ModernHMFieldChecks.checkFly(inventory, storyFlags, party, autoHm);
  }

  public static canUseWhirlpool(
    party: PokemonInstance[],
    inventory: BagInventory,
    storyFlags: Set<string>,
    autoHm: boolean = true
  ): HMFieldCheckResult {
    return this.checkWhirlpool(inventory, storyFlags, party, autoHm);
  }

  public static checkWhirlpool(
    inventory: BagInventory,
    storyFlags: Set<string>,
    party: PokemonInstance[],
    autoHm: boolean = true
  ): HMFieldCheckResult {
    return ModernHMFieldChecks.checkWhirlpool(inventory, storyFlags, party, autoHm);
  }

  public static canUseWaterfall(
    party: PokemonInstance[],
    inventory: BagInventory | Partial<BagInventory>,
    storyFlags: Set<string> = new Set()
  ): HMFieldCheckResult {
    return ModernHMFieldChecks.canUseWaterfall(party, inventory, storyFlags);
  }

  /**
   * Evaluates whether the player can use Rock Smash in the overworld.
   * Canonical pokecrystal (`engine__events__overworld.asm` `HasRockSmash`):
   * requires no badge and no HM, only a non-egg party Pokémon that knows Rock Smash.
   */
  public static checkRockSmash(party: readonly PokemonInstance[]): HMFieldCheckResult {
    const user = party.find(
      (p) =>
        !p.isEgg &&
        p.moves.some((m) => m.moveId.toLowerCase().replace(/[\s_-]+/g, '') === 'rocksmash')
    ) ?? null;

    if (!user) {
      return this.makeResult(false, true, false, null, 'Maybe a POKéMON can break this.');
    }

    return this.makeResult(true, true, true, user);
  }
}
