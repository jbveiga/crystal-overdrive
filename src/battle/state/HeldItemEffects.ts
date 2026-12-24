/**
 * @fileoverview Canonical Pokémon Crystal held item effects registry and pure battle helpers.
 * @module battle/state/HeldItemEffects
 * @layer battle
 * @sections L1-15: Micro-Header | L16-135: Types & HELD_ITEM_REGISTRY | L136-225: Stat & Damage Modifiers | L226-353: Turn-Order, Residual & Escape Helpers
 *
 * Follows pokecrystal:
 * - constants/item_data_constants.asm (HELD_*)
 * - data/items/attributes.asm (ItemAttributes)
 * - data/types/type_boost_items.asm (TypeBoostItems)
 * - engine/battle/core.asm (Quick Claw, Leftovers, MysteryBerry, Smoke Ball, Amulet Coin, Confusion Berries)
 * - engine/battle/effect_commands.asm (Scope Lens, BrightPowder, Focus Band, King's Rock, Metal Powder, Thick Club, Light Ball, Lucky Punch, Stick)
 */

import type { PokemonInstance, PokemonType } from '../../types/game';
import type { BattleEvent } from './BattleTypes';
import type { VolatileState } from './VolatileStatus';

export type HeldItemEffectId =
  | 'HELD_BERRY'
  | 'HELD_LEFTOVERS'
  | 'HELD_RESTORE_PP'
  | 'HELD_CLEANSE_TAG'
  | 'HELD_HEAL_POISON'
  | 'HELD_HEAL_FREEZE'
  | 'HELD_HEAL_BURN'
  | 'HELD_HEAL_SLEEP'
  | 'HELD_HEAL_PARALYZE'
  | 'HELD_HEAL_STATUS'
  | 'HELD_HEAL_CONFUSION'
  | 'HELD_METAL_POWDER'
  | 'HELD_NORMAL_BOOST'
  | 'HELD_FIGHTING_BOOST'
  | 'HELD_FLYING_BOOST'
  | 'HELD_POISON_BOOST'
  | 'HELD_GROUND_BOOST'
  | 'HELD_ROCK_BOOST'
  | 'HELD_BUG_BOOST'
  | 'HELD_GHOST_BOOST'
  | 'HELD_FIRE_BOOST'
  | 'HELD_WATER_BOOST'
  | 'HELD_GRASS_BOOST'
  | 'HELD_ELECTRIC_BOOST'
  | 'HELD_PSYCHIC_BOOST'
  | 'HELD_ICE_BOOST'
  | 'HELD_DRAGON_BOOST'
  | 'HELD_DARK_BOOST'
  | 'HELD_STEEL_BOOST'
  | 'HELD_ESCAPE'
  | 'HELD_CRITICAL_UP'
  | 'HELD_QUICK_CLAW'
  | 'HELD_FLINCH'
  | 'HELD_AMULET_COIN'
  | 'HELD_BRIGHTPOWDER'
  | 'HELD_FOCUS_BAND';

export interface HeldItemEntry {
  effect: HeldItemEffectId;
  /** Raw byte parameter from data/items/attributes.asm (0..255 or -1). */
  param: number;
}

/**
 * Every item in data/items/attributes.asm with a held effect other than HELD_NONE,
 * keyed by normalized lowercase hyphenated id.
 */
export const HELD_ITEM_REGISTRY: Readonly<Record<string, HeldItemEntry>> = {
  brightpowder: { effect: 'HELD_BRIGHTPOWDER', param: 20 },
  'metal-powder': { effect: 'HELD_METAL_POWDER', param: 10 },
  'quick-claw': { effect: 'HELD_QUICK_CLAW', param: 60 },
  psncureberry: { effect: 'HELD_HEAL_POISON', param: 0 },
  'soft-sand': { effect: 'HELD_GROUND_BOOST', param: 10 },
  'sharp-beak': { effect: 'HELD_FLYING_BOOST', param: 10 },
  przcureberry: { effect: 'HELD_HEAL_PARALYZE', param: 0 },
  'burnt-berry': { effect: 'HELD_HEAL_FREEZE', param: 0 },
  'ice-berry': { effect: 'HELD_HEAL_BURN', param: 0 },
  'poison-barb': { effect: 'HELD_POISON_BOOST', param: 10 },
  'kings-rock': { effect: 'HELD_FLINCH', param: 30 },
  'bitter-berry': { effect: 'HELD_HEAL_CONFUSION', param: 0 },
  'mint-berry': { effect: 'HELD_HEAL_SLEEP', param: 0 },
  silverpowder: { effect: 'HELD_BUG_BOOST', param: 10 },
  'amulet-coin': { effect: 'HELD_AMULET_COIN', param: 10 },
  'cleanse-tag': { effect: 'HELD_CLEANSE_TAG', param: 0 },
  'mystic-water': { effect: 'HELD_WATER_BOOST', param: 10 },
  twistedspoon: { effect: 'HELD_PSYCHIC_BOOST', param: 10 },
  'blackbelt-i': { effect: 'HELD_FIGHTING_BOOST', param: 10 },
  blackbelt: { effect: 'HELD_FIGHTING_BOOST', param: 10 },
  blackglasses: { effect: 'HELD_DARK_BOOST', param: 10 },
  'pink-bow': { effect: 'HELD_NORMAL_BOOST', param: 10 },
  'smoke-ball': { effect: 'HELD_ESCAPE', param: 0 },
  nevermeltice: { effect: 'HELD_ICE_BOOST', param: 10 },
  magnet: { effect: 'HELD_ELECTRIC_BOOST', param: 10 },
  miracleberry: { effect: 'HELD_HEAL_STATUS', param: 0 },
  'spell-tag': { effect: 'HELD_GHOST_BOOST', param: 10 },
  'miracle-seed': { effect: 'HELD_GRASS_BOOST', param: 10 },
  'focus-band': { effect: 'HELD_FOCUS_BAND', param: 30 },
  'hard-stone': { effect: 'HELD_ROCK_BOOST', param: 10 },
  charcoal: { effect: 'HELD_FIRE_BOOST', param: 10 },
  'berry-juice': { effect: 'HELD_BERRY', param: 20 },
  'scope-lens': { effect: 'HELD_CRITICAL_UP', param: 0 },
  'metal-coat': { effect: 'HELD_STEEL_BOOST', param: 10 },
  leftovers: { effect: 'HELD_LEFTOVERS', param: 10 },
  mysteryberry: { effect: 'HELD_RESTORE_PP', param: -1 },
  // Canonical Crystal quirk: Dragon Scale (not Dragon Fang) boosts Dragon moves.
  'dragon-scale': { effect: 'HELD_DRAGON_BOOST', param: 10 },
  'polkadot-bow': { effect: 'HELD_NORMAL_BOOST', param: 10 },
  berry: { effect: 'HELD_BERRY', param: 10 },
  'gold-berry': { effect: 'HELD_BERRY', param: 30 },
  goldberry: { effect: 'HELD_BERRY', param: 30 },
};

/** Maps HELD_*_BOOST effects to the Pokémon move type they boost (data/types/type_boost_items.asm). */
const TYPE_BOOST_MAP: Readonly<Partial<Record<HeldItemEffectId, PokemonType>>> = {
  HELD_NORMAL_BOOST: 'Normal',
  HELD_FIGHTING_BOOST: 'Fighting',
  HELD_FLYING_BOOST: 'Flying',
  HELD_POISON_BOOST: 'Poison',
  HELD_GROUND_BOOST: 'Ground',
  HELD_ROCK_BOOST: 'Rock',
  HELD_BUG_BOOST: 'Bug',
  HELD_GHOST_BOOST: 'Ghost',
  HELD_FIRE_BOOST: 'Fire',
  HELD_WATER_BOOST: 'Water',
  HELD_GRASS_BOOST: 'Grass',
  HELD_ELECTRIC_BOOST: 'Electric',
  HELD_PSYCHIC_BOOST: 'Psychic',
  HELD_ICE_BOOST: 'Ice',
  HELD_DRAGON_BOOST: 'Dragon',
  HELD_DARK_BOOST: 'Dark',
  HELD_STEEL_BOOST: 'Steel',
};

/**
 * Normalizes an item id string (e.g. "KING'S ROCK", "kings_rock", "KINGS_ROCK")
 * to lowercase hyphenated form ("kings-rock").
 */
export function normalizeHeldItemId(itemId?: string | null): string {
  if (!itemId) return '';
  return itemId
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[\s_]+/g, '-');
}

export function getHeldEffect(itemId?: string | null): HeldItemEntry | null {
  const key = normalizeHeldItemId(itemId);
  if (!key) return null;
  return HELD_ITEM_REGISTRY[key] ?? null;
}

/**
 * Returns the damage multiplier from a held type-boost item (e.g. Charcoal -> 1.1x Fire).
 * Matches TypeBoostItems in engine/battle/effect_commands.asm:2990.
 */
export function getTypeBoostMultiplier(itemId: string | undefined, moveType: PokemonType): number {
  const entry = getHeldEffect(itemId);
  if (!entry) return 1.0;
  const boostedType = TYPE_BOOST_MAP[entry.effect];
  if (boostedType !== moveType) return 1.0;
  return (100 + entry.param) / 100;
}

/**
 * Returns the extra critical-hit stage bonus granted by a held item:
 * - Scope Lens (HELD_CRITICAL_UP): +1 stage
 * - Lucky Punch on Chansey: +2 stages
 * - Stick on Farfetch'd: +2 stages
 * Matches engine/battle/effect_commands.asm:1145-1195.
 */
export function getCriticalStageBonus(attacker: PokemonInstance): number {
  const key = normalizeHeldItemId(attacker.heldItem);
  if (!key) return 0;
  const species = attacker.speciesId.toLowerCase().replace(/[\s_'-]+/g, '');
  if (species === 'chansey' && key === 'lucky-punch') return 2;
  if (species === 'farfetchd' && key === 'stick') return 2;
  const entry = HELD_ITEM_REGISTRY[key];
  if (entry?.effect === 'HELD_CRITICAL_UP') return 1;
  return 0;
}

/**
 * Returns the accuracy subtraction from BrightPowder (HELD_BRIGHTPOWDER, 20/256 ≈ 7.8%).
 * Matches engine/battle/effect_commands.asm:1588.
 */
export function getBrightPowderPenalty(defender: PokemonInstance): number {
  const entry = getHeldEffect(defender.heldItem);
  if (entry?.effect !== 'HELD_BRIGHTPOWDER') return 0;
  return entry.param / 256;
}

/**
 * Returns Ditto's Defense/Sp. Def multiplier when holding Metal Powder (1.5x).
 * Matches engine/battle/effect_commands.asm:2504.
 */
export function getMetalPowderMultiplier(defender: PokemonInstance): number {
  const species = defender.speciesId.toLowerCase().replace(/[\s_'-]+/g, '');
  const key = normalizeHeldItemId(defender.heldItem);
  if (species === 'ditto' && key === 'metal-powder') return 1.5;
  return 1.0;
}

/**
 * Returns species-specific held attack multipliers:
 * - Thick Club doubles Attack (Physical) for Cubone or Marowak.
 * - Light Ball doubles Sp. Attack (Special) for Pikachu.
 * Matches ThickClubBoost / LightBallBoost in engine/battle/effect_commands.asm:2715-2735.
 */
export function getSpeciesAttackMultiplier(
  attacker: PokemonInstance,
  category: 'Physical' | 'Special'
): number {
  const species = attacker.speciesId.toLowerCase().replace(/[\s_'-]+/g, '');
  const key = normalizeHeldItemId(attacker.heldItem);
  if (category === 'Physical' && key === 'thick-club' && (species === 'cubone' || species === 'marowak')) {
    return 2.0;
  }
  if (category === 'Special' && key === 'light-ball' && species === 'pikachu') {
    return 2.0;
  }
  return 1.0;
}

/**
 * Rolls Quick Claw activation (HELD_QUICK_CLAW, 60/256 ≈ 23.4%).
 * Matches engine/battle/core.asm:493.
 */
export function rollQuickClaw(pkmn: PokemonInstance, rng: () => number = Math.random): boolean {
  const entry = getHeldEffect(pkmn.heldItem);
  if (entry?.effect !== 'HELD_QUICK_CLAW') return false;
  return Math.floor(rng() * 256) < entry.param;
}

/**
 * Checks whether attacker's King's Rock (HELD_FLINCH, 30/256 ≈ 11.7%) flinches the defender.
 * Matches BattleCommand_HeldFlinch in engine/battle/effect_commands.asm:5401.
 */
export function tryApplyKingsRockFlinch(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  defenderVolatile: VolatileState | undefined,
  wentFirst: boolean,
  rng: () => number = Math.random
): boolean {
  if (!wentFirst || !defenderVolatile || defender.currentHp <= 0) return false;
  if (defenderVolatile.substituteHp > 0) return false;
  const entry = getHeldEffect(attacker.heldItem);
  if (entry?.effect !== 'HELD_FLINCH') return false;
  if (Math.floor(rng() * 256) < entry.param) {
    defenderVolatile.flinched = true;
    return true;
  }
  return false;
}

/**
 * Checks whether defender's Focus Band (HELD_FOCUS_BAND, 30/256 ≈ 11.7%) prevents a KO.
 * Matches .focus_band in engine/battle/effect_commands.asm:2122.
 */
export function rollFocusBand(
  defender: PokemonInstance,
  incomingDamage: number,
  rng: () => number = Math.random
): boolean {
  if (defender.currentHp <= 0 || incomingDamage < defender.currentHp) return false;
  const entry = getHeldEffect(defender.heldItem);
  if (entry?.effect !== 'HELD_FOCUS_BAND') return false;
  return Math.floor(rng() * 256) < entry.param;
}

/**
 * Applies Leftovers end-of-turn recovery: floor(maxHP / 16), minimum 1, not consumed.
 * Matches HandleLeftovers in engine/battle/core.asm:1299.
 */
export function tryApplyLeftovers(pkmn: PokemonInstance, events: BattleEvent[]): boolean {
  if (pkmn.currentHp <= 0 || pkmn.currentHp >= pkmn.stats.hp) return false;
  const entry = getHeldEffect(pkmn.heldItem);
  if (entry?.effect !== 'HELD_LEFTOVERS') return false;

  const healAmount = Math.max(1, Math.floor(pkmn.stats.hp / 16));
  const prevHp = pkmn.currentHp;
  pkmn.currentHp = Math.min(pkmn.stats.hp, pkmn.currentHp + healAmount);
  const actualHealed = pkmn.currentHp - prevHp;
  if (actualHealed <= 0) return false;

  events.push({
    type: 'HEAL',
    targetId: pkmn.uid,
    healedAmount: actualHealed,
    remainingHp: pkmn.currentHp,
  });
  events.push({
    type: 'MESSAGE',
    text: `${pkmn.nickname} recovered with LEFTOVERS.`,
  });
  return true;
}

/**
 * Applies MysteryBerry end-of-turn PP recovery: restores 5 PP (1 for Sketch) to the first
 * move with 0 PP and consumes the berry. Matches HandleMysteryberry in engine/battle/core.asm:1345.
 */
export function tryApplyMysteryBerry(pkmn: PokemonInstance, events: BattleEvent[]): boolean {
  if (pkmn.currentHp <= 0) return false;
  const entry = getHeldEffect(pkmn.heldItem);
  if (entry?.effect !== 'HELD_RESTORE_PP') return false;

  const emptyMove = pkmn.moves.find((m) => m.currentPp === 0);
  if (!emptyMove) return false;

  const restoreAmount = emptyMove.moveId.toLowerCase() === 'sketch' ? 1 : 5;
  emptyMove.currentPp = Math.min(emptyMove.maxPp, emptyMove.currentPp + restoreAmount);
  pkmn.heldItem = undefined;
  events.push({
    type: 'MESSAGE',
    text: `${pkmn.nickname} recovered PP using MYSTERYBERRY.`,
  });
  return true;
}

/**
 * Consumes Bitter Berry (HELD_HEAL_CONFUSION) or MiracleBerry (HELD_HEAL_STATUS)
 * to cure confusion. Matches UseConfusionHealingItem in engine/battle/core.asm:4446.
 */
export function tryConsumeConfusionBerry(
  pkmn: PokemonInstance,
  volatile: VolatileState | undefined,
  events: BattleEvent[]
): boolean {
  if (pkmn.currentHp <= 0 || !volatile || volatile.confusionTurns <= 0) return false;
  const entry = getHeldEffect(pkmn.heldItem);
  if (!entry || (entry.effect !== 'HELD_HEAL_CONFUSION' && entry.effect !== 'HELD_HEAL_STATUS')) {
    return false;
  }

  const displayItem = normalizeHeldItemId(pkmn.heldItem).replace(/-/g, ' ').toUpperCase();
  volatile.confusionTurns = 0;
  pkmn.heldItem = undefined;
  events.push({
    type: 'MESSAGE',
    text: `A ${displayItem} rid ${pkmn.nickname} of its confusion.`,
  });
  return true;
}

/** Returns true if the Pokémon holds Smoke Ball (HELD_ESCAPE). */
export function hasSmokeBall(pkmn: PokemonInstance): boolean {
  return getHeldEffect(pkmn.heldItem)?.effect === 'HELD_ESCAPE';
}

/** Returns true if the Pokémon holds Amulet Coin (HELD_AMULET_COIN). */
export function hasAmuletCoin(pkmn: PokemonInstance): boolean {
  return getHeldEffect(pkmn.heldItem)?.effect === 'HELD_AMULET_COIN';
}

/** Returns true if the Pokémon holds Cleanse Tag (HELD_CLEANSE_TAG). */
export function hasCleanseTag(pkmn: PokemonInstance): boolean {
  return getHeldEffect(pkmn.heldItem)?.effect === 'HELD_CLEANSE_TAG';
}

/**
 * Returns true if any Pokémon in the party holds Cleanse Tag.
 * Matches ApplyCleanseTagEffectOnEncounterRate (engine/overworld/wildmons.asm:233):
 * checks every party slot (does not stack).
 */
export function partyHasCleanseTag(party: ReadonlyArray<PokemonInstance>): boolean {
  return party.some((p) => hasCleanseTag(p));
}

/**
 * Returns true if the Pokémon holds Lucky Egg.
 * Matches engine/battle/core.asm:7112 (checked by item id, since attributes.asm sets HELD_NONE).
 */
export function hasLuckyEgg(pkmn: PokemonInstance): boolean {
  return normalizeHeldItemId(pkmn.heldItem) === 'lucky-egg';
}

/**
 * Returns true if the Pokémon holds Everstone.
 * Matches IsMonHoldingEverstone (engine/pokemon/evolve.asm:386).
 */
export function hasEverstone(pkmn: PokemonInstance): boolean {
  return normalizeHeldItemId(pkmn.heldItem) === 'everstone';
}

/**
 * Triggers and consumes Berserk Gene at the start of a battle turn:
 * boosts Attack by +2 stages (capped at +6) and confuses the holder (2..5 turns).
 * Matches HandleBerserkGene in engine/battle/core.asm:348-420, fixing the
 * documented 256-turn confusion count bug (docs/bugs_and_glitches.md).
 */
export function tryTriggerBerserkGene(
  pkmn: PokemonInstance,
  volatile: VolatileState,
  events: BattleEvent[],
  rng: () => number = Math.random
): boolean {
  if (pkmn.currentHp <= 0) return false;
  if (normalizeHeldItemId(pkmn.heldItem) !== 'berserk-gene') return false;

  pkmn.heldItem = undefined;
  const stages = pkmn.statStages ?? { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
  pkmn.statStages = stages;
  const prevAtk = stages.atk;
  const nextAtk = Math.min(6, prevAtk + 2);
  const delta = nextAtk - prevAtk;
  stages.atk = nextAtk;

  events.push({
    type: 'MESSAGE',
    text: `${pkmn.nickname}'s BERSERK GENE activated!`,
  });
  if (delta > 0) {
    events.push({
      type: 'STAT_CHANGE',
      targetId: pkmn.uid,
      stat: 'atk',
      stages: delta,
    });
    events.push({
      type: 'MESSAGE',
      text: `${pkmn.nickname}'s ATTACK ${delta >= 2 ? 'rose sharply' : 'rose'}!`,
    });
  } else {
    events.push({
      type: 'MESSAGE',
      text: `${pkmn.nickname}'s ATTACK won't go any higher!`,
    });
  }

  if (volatile.confusionTurns <= 0) {
    volatile.confusionTurns = 2 + Math.floor(rng() * 4);
    events.push({
      type: 'MESSAGE',
      text: `${pkmn.nickname} became confused!`,
    });
  }
  return true;
}
