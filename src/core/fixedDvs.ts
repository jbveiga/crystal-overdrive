/**
 * @fileoverview The original's fixed DVs: one set per trainer class, per Odd Egg and per NPC trade.
 * The game has no stored DVs, so only the Attack DV is used: it alone decides gender (see gender.ts).
 * @module core/fixedDvs
 * @role Fixed DV Tables
 * @exports TRAINER_CLASS_DVS, ODD_EGG_ATK_DV, NPC_TRADE_DVS, trainerClassGender, trainerClassIvs, oddEggGender, npcTradeGender
 * @layer core
 *
 * Verified against scripts/pokecrystal_raw/data__trainers__dvs.asm (TrainerClassDVs),
 * data__events__odd_eggs.asm (OddEggs) and data__events__npc_trades.asm (NPCTrades).
 */

import { genderFor } from './gender';
import type { BaseStats, PokemonGender } from '../types/game';

/** [atk, def, spd, spc] per trainer class id, in the original's order. */
export const TRAINER_CLASS_DVS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  FALKNER: [9, 10, 7, 7],
  WHITNEY: [8, 8, 8, 8],
  BUGSY: [9, 8, 8, 8],
  MORTY: [9, 8, 8, 8],
  PRYCE: [9, 8, 8, 8],
  JASMINE: [9, 8, 8, 8],
  CHUCK: [9, 8, 8, 8],
  CLAIR: [7, 12, 13, 13],
  RIVAL1: [13, 13, 13, 13],
  POKEMON_PROF: [9, 8, 8, 8],
  WILL: [13, 12, 13, 13],
  CAL: [13, 12, 13, 13],
  BRUNO: [13, 12, 13, 13],
  KAREN: [7, 15, 13, 15],
  KOGA: [13, 12, 13, 13],
  CHAMPION: [13, 12, 13, 13],
  BROCK: [9, 8, 8, 8],
  MISTY: [7, 8, 8, 8],
  LT_SURGE: [9, 8, 8, 8],
  SCIENTIST: [9, 8, 8, 8],
  ERIKA: [7, 8, 8, 8],
  YOUNGSTER: [9, 8, 8, 8],
  SCHOOLBOY: [9, 8, 8, 8],
  BIRD_KEEPER: [9, 8, 8, 8],
  LASS: [5, 8, 8, 8],
  JANINE: [9, 8, 8, 8],
  COOLTRAINERM: [13, 8, 12, 8],
  COOLTRAINERF: [7, 12, 12, 8],
  BEAUTY: [6, 9, 12, 8],
  POKEMANIAC: [9, 8, 8, 8],
  GRUNTM: [13, 8, 10, 8],
  GENTLEMAN: [9, 8, 8, 8],
  SKIER: [9, 8, 8, 8],
  TEACHER: [6, 8, 8, 8],
  SABRINA: [7, 13, 8, 7],
  BUG_CATCHER: [9, 8, 8, 8],
  FISHER: [9, 8, 8, 8],
  SWIMMERM: [9, 8, 8, 8],
  SWIMMERF: [7, 8, 8, 8],
  SAILOR: [9, 8, 8, 8],
  SUPER_NERD: [9, 8, 8, 8],
  RIVAL2: [9, 8, 8, 8], // original bug: lower than RIVAL1 (docs/bugs_and_glitches.md); kept as is
  GUITARIST: [9, 8, 8, 8],
  HIKER: [10, 8, 8, 8],
  BIKER: [9, 8, 8, 8],
  BLAINE: [9, 8, 8, 8],
  BURGLAR: [9, 8, 8, 8],
  FIREBREATHER: [9, 8, 8, 8],
  JUGGLER: [9, 8, 8, 8],
  BLACKBELT_T: [9, 8, 8, 8],
  EXECUTIVEM: [13, 8, 10, 8],
  PSYCHIC_T: [9, 8, 8, 8],
  PICNICKER: [6, 10, 10, 8],
  CAMPER: [9, 8, 8, 8],
  EXECUTIVEF: [7, 14, 10, 8],
  SAGE: [9, 8, 8, 8],
  MEDIUM: [7, 8, 8, 8],
  BOARDER: [9, 8, 8, 8],
  POKEFANM: [9, 8, 8, 8],
  KIMONO_GIRL: [6, 8, 8, 10],
  TWINS: [6, 8, 10, 8],
  POKEFANF: [6, 13, 8, 8],
  RED: [15, 13, 13, 14],
  BLUE: [9, 13, 13, 13],
  OFFICER: [9, 8, 8, 8],
  GRUNTF: [7, 14, 10, 8],
  MYSTICALMAN: [9, 8, 8, 8],
};

/** Odd Egg DVs: the plain eggs are 0/0/0/0 and the shiny ones 2/10/10/10 (Attack DV shown). */
export const ODD_EGG_ATK_DV = { plain: 0, shiny: 2 } as const;

/** Received NPC trades, keyed by the nickname the original gives (DV byte 1 high nibble = Attack DV). */
export const NPC_TRADE_DVS = {
  MUSCLE: { speciesId: 'machop', atk: 0x3 },
  ROCKY: { speciesId: 'onix', atk: 0x9 },
  VOLTY: { speciesId: 'voltorb', atk: 0x9 },
  DORIS: { speciesId: 'dodrio', atk: 0x7 },
  PAUL: { speciesId: 'xatu', atk: 0x9 },
  AEROY: { speciesId: 'aerodactyl', atk: 0x9 },
  MAGGIE: { speciesId: 'magneton', atk: 0x9 },
} as const;

/**
 * Returns the doubled-DV `ivs` object (matching `calcMonStats`) for a trainer class,
 * deriving the HP DV from the low bits of Atk, Def, Spd, Spc per Gen 2 rules.
 */
export function trainerClassIvs(classId: string | null | undefined): BaseStats | undefined {
  const dvs = classId ? TRAINER_CLASS_DVS[classId] : undefined;
  if (!dvs) return undefined;
  const [atk, def, spd, spc] = dvs;
  const hp = ((atk & 1) << 3) | ((def & 1) << 2) | ((spd & 1) << 1) | (spc & 1);
  return {
    hp: hp * 2,
    attack: atk * 2,
    defense: def * 2,
    speed: spd * 2,
    spAttack: spc * 2,
    spDefense: spc * 2,
  };
}

/** Gender of a Pokémon of this species owned by the trainer class; undefined for an unknown class. */
export function trainerClassGender(
  classId: string | null | undefined,
  speciesId: string
): PokemonGender | undefined {
  const dvs = classId ? TRAINER_CLASS_DVS[classId] : undefined;
  return dvs ? genderFor(speciesId, dvs[0]) : undefined;
}

export function oddEggGender(speciesId: string, shiny: boolean): PokemonGender | undefined {
  return genderFor(speciesId, shiny ? ODD_EGG_ATK_DV.shiny : ODD_EGG_ATK_DV.plain);
}

/** Gender the original gives the Pokémon received from the trade named `nickname`. */
export function npcTradeGender(nickname: keyof typeof NPC_TRADE_DVS): PokemonGender | undefined {
  const t = NPC_TRADE_DVS[nickname];
  return genderFor(t.speciesId, t.atk);
}
