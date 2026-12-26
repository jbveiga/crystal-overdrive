/**
 * @fileoverview PokemonFactory domain module implementation.
 * @module battle/PokemonFactory
 * @role PokemonFactory Component
 * @exports PartyExpAward, PokemonFactory
 * @layer battle
 * @sections L1-15: Micro-Header & Imports | L16-310: Implementation | L311-621: Handlers & Exports
 */

import { Dex } from '@pkmn/dex';
import type {
  PokemonInstance,
  MoveData,
  PokemonType,
  MoveCategory,
  StatusCondition,
  StatStages,
  ExpShareMode,
  OddEggCandidate,
} from '../types/game';

import { genderFromSeed } from '../core/gender';
import { oddEggGender } from '../core/fixedDvs';
import { LEVEL_UP_MOVES } from './levelUpMoves.generated';
import {
  type PartyExpAward,
  LEVEL_CAPS_BY_BADGE,
  GYM_ACE_LEVELS_BY_BADGE,
  PokemonExpAndBadgeScaling,
} from './PokemonExpAndBadgeScaling';

export type { PartyExpAward };

/** Monotonic counter guaranteeing unique uids even for Pokémon created within the same millisecond. */
let uidCounter = 0;

export class PokemonFactory {
  private static learnsetCache = new Map<string, Record<string, string[]>>();
  private static moveDataCache = new Map<string, MoveData>();

  public static createDefaultStatStages(): StatStages {
    return { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
  }

  /**
   * Formats a species ID into its canonical Gen 2 display name (e.g. NIDORAN♂ and NIDORAN♀)
   */
  /**
   * Resolves the full evolutionary lineage of a species (current species and all ancestral pre-evolutions)
   * using Showdown Dex data. Guarantees that evolving never loses Pokédex caught status for prior stages.
   */
  /**
   * Returns all species IDs that this specific instance has ever belonged to (its current species
   * and any previous stages recorded in previousSpeciesIds during actual evolution events).
   * Does NOT grant pre-evolutions for Pokémon caught directly in their evolved forms (e.g. wild Golem).
   */
  public static getOwnedAndEvolvedSpeciesIds(pokemon: PokemonInstance): string[] {
    const ids = new Set<string>();
    if (pokemon.speciesId) {
      ids.add(pokemon.speciesId.toLowerCase().trim());
    }
    if (pokemon.previousSpeciesIds) {
      for (const prevId of pokemon.previousSpeciesIds) {
        if (prevId) {
          ids.add(prevId.toLowerCase().trim());
        }
      }
    }
    return Array.from(ids);
  }

  public static getSpeciesLineageIds(speciesId: string): string[] {
    const lineage = new Set<string>();
    let currentId: string | undefined = speciesId.toLowerCase().trim();
    while (currentId) {
      lineage.add(currentId);
      try {
        const spec = Dex.species.get(currentId);
        if (spec && spec.prevo) {
          currentId = spec.prevo.toLowerCase().trim();
        } else {
          currentId = undefined;
        }
      } catch {
        currentId = undefined;
      }
    }
    return Array.from(lineage);
  }

  /** Species weight in kg from Showdown Dex data; undefined for an unknown species. */
  public static getWeightKg(speciesId: string): number | undefined {
    return Dex.species.get(speciesId).weightkg || undefined;
  }

  public static formatSpeciesName(speciesId: string, fallbackName?: string): string {
    const id = speciesId.toLowerCase().trim();
    if (id === 'nidoran-m' || id === 'nidoranm') return 'NIDORAN♂';
    if (id === 'nidoran-f' || id === 'nidoranf') return 'NIDORAN♀';
    if (id === 'mr__mime' || id === 'mr_mime' || id === 'mrmime') return 'MR. MIME';
    if (id === 'ho_oh' || id === 'ho-oh') return 'HO-OH';
    if (fallbackName) return fallbackName;
    try {
      const sp = Dex.species.get(speciesId);
      return sp.exists ? sp.name.toUpperCase() : speciesId.toUpperCase();
    } catch {
      return speciesId.toUpperCase();
    }
  }

  /**
   * Looks up MoveData from Showdown Dex
   */
  public static getMoveData(moveId: string): MoveData {
    const cached = PokemonFactory.moveDataCache.get(moveId);
    if (cached) return cached;

    const dexMove = Dex.moves.get(moveId);
    if (!dexMove.exists) {
      throw new Error(`Move "${moveId}" does not exist in Dex.`);
    }

    const type = dexMove.type as PokemonType;
    const category = dexMove.category as MoveCategory;

    let leavesOneHp = false;
    let trapsTarget = false;
    let inflictsStatus: StatusCondition | undefined = undefined;
    let secondaryStatus: MoveData['secondaryStatus'] = undefined;
    let flinchChance: number | undefined = undefined;
    let confusionChance: number | undefined = undefined;
    let inflictsConfusion = false;
    let statChanges: MoveData['statChanges'] = undefined;
    let allStatsUpChance: number | undefined = undefined;
    let triAttackChance: number | undefined = undefined;
    let thawsUser = false;

    if (dexMove.id === 'falseswipe') {
      leavesOneHp = true;
    }
    if (dexMove.id === 'meanlook' || dexMove.id === 'block' || dexMove.id === 'spiderweb') {
      trapsTarget = true;
    }
    if (dexMove.id === 'thunderwave') {
      inflictsStatus = 'PAR';
    } else if (dexMove.id === 'spore' || dexMove.id === 'hypnosis' || dexMove.id === 'sleeppowder') {
      inflictsStatus = 'SLP';
    } else if (dexMove.id === 'poisonpowder') {
      inflictsStatus = 'PSN';
    }

    // Gen 2 secondary status chances (scripts/pokecrystal_raw/data__moves__moves.asm)
    if (
      dexMove.id === 'ember' ||
      dexMove.id === 'flamethrower' ||
      dexMove.id === 'firepunch' ||
      dexMove.id === 'fireblast'
    ) {
      secondaryStatus = { status: 'BRN', chance: 0.1 };
    } else if (dexMove.id === 'flamewheel') {
      secondaryStatus = { status: 'BRN', chance: 0.1 };
      thawsUser = true;
    } else if (dexMove.id === 'sacredfire') {
      secondaryStatus = { status: 'BRN', chance: 0.5 };
      thawsUser = true;
    } else if (
      dexMove.id === 'icepunch' ||
      dexMove.id === 'icebeam' ||
      dexMove.id === 'blizzard' ||
      dexMove.id === 'powdersnow'
    ) {
      secondaryStatus = { status: 'FRZ', chance: 0.1 };
    } else if (
      dexMove.id === 'thundershock' ||
      dexMove.id === 'thunderpunch' ||
      dexMove.id === 'thunderbolt'
    ) {
      secondaryStatus = { status: 'PAR', chance: 0.1 };
    } else if (
      dexMove.id === 'spark' ||
      dexMove.id === 'lick' ||
      dexMove.id === 'bodyslam' ||
      dexMove.id === 'thunder' ||
      dexMove.id === 'dragonbreath'
    ) {
      secondaryStatus = { status: 'PAR', chance: 0.3 };
    } else if (dexMove.id === 'zapcannon') {
      secondaryStatus = { status: 'PAR', chance: 1.0 };
    } else if (
      dexMove.id === 'poisonsting' ||
      dexMove.id === 'sludge' ||
      dexMove.id === 'sludgebomb'
    ) {
      secondaryStatus = { status: 'PSN', chance: 0.3 };
    } else if (dexMove.id === 'smog') {
      secondaryStatus = { status: 'PSN', chance: 0.4 };
    } else if (dexMove.id === 'twineedle') {
      secondaryStatus = { status: 'PSN', chance: 0.2 };
    } else if (dexMove.id === 'triattack') {
      triAttackChance = 0.2;
    }

    // Gen 2 secondary stat-change chances on damaging moves (data__moves__moves.asm)
    if (dexMove.id === 'octazooka') {
      statChanges = { target: 'foe', stat: 'acc', stages: -1, chance: 0.5 };
    } else if (dexMove.id === 'aurorabeam') {
      statChanges = { target: 'foe', stat: 'atk', stages: -1, chance: 0.1 };
    } else if (dexMove.id === 'acid') {
      statChanges = { target: 'foe', stat: 'def', stages: -1, chance: 0.1 };
    } else if (dexMove.id === 'irontail') {
      statChanges = { target: 'foe', stat: 'def', stages: -1, chance: 0.3 };
    } else if (dexMove.id === 'rocksmash') {
      statChanges = { target: 'foe', stat: 'def', stages: -1, chance: 0.5 };
    } else if (
      dexMove.id === 'bubblebeam' ||
      dexMove.id === 'constrict' ||
      dexMove.id === 'bubble'
    ) {
      statChanges = { target: 'foe', stat: 'spe', stages: -1, chance: 0.1 };
    } else if (dexMove.id === 'icywind') {
      statChanges = { target: 'foe', stat: 'spe', stages: -1, chance: 1.0 };
    } else if (dexMove.id === 'psychic') {
      statChanges = { target: 'foe', stat: 'spd', stages: -1, chance: 0.1 };
    } else if (dexMove.id === 'crunch' || dexMove.id === 'shadowball') {
      statChanges = { target: 'foe', stat: 'spd', stages: -1, chance: 0.2 };
    } else if (dexMove.id === 'metalclaw') {
      statChanges = { target: 'self', stat: 'atk', stages: 1, chance: 0.1 };
    } else if (dexMove.id === 'steelwing') {
      statChanges = { target: 'self', stat: 'def', stages: 1, chance: 0.1 };
    } else if (dexMove.id === 'ancientpower') {
      allStatsUpChance = 0.1;
    }

    // Gen 2 flinch chances (data/moves/moves.asm: EFFECT_FLINCH_HIT, EFFECT_STOMP, EFFECT_TWISTER)
    if (
      dexMove.id === 'stomp' ||
      dexMove.id === 'rollingkick' ||
      dexMove.id === 'headbutt' ||
      dexMove.id === 'bite' ||
      dexMove.id === 'lowkick' ||
      dexMove.id === 'rockslide' ||
      dexMove.id === 'snore'
    ) {
      flinchChance = 0.3;
    } else if (dexMove.id === 'twister') {
      flinchChance = 0.2;
    } else if (dexMove.id === 'boneclub' || dexMove.id === 'hyperfang') {
      flinchChance = 0.1;
    }

    // Gen 2 confusion moves (data/moves/moves.asm: EFFECT_CONFUSE, EFFECT_CONFUSE_HIT, EFFECT_SWAGGER)
    if (
      dexMove.id === 'supersonic' ||
      dexMove.id === 'confuseray' ||
      dexMove.id === 'sweetkiss'
    ) {
      inflictsConfusion = true;
    } else if (dexMove.id === 'psybeam' || dexMove.id === 'confusion') {
      confusionChance = 0.1;
    } else if (dexMove.id === 'dizzypunch') {
      confusionChance = 0.2;
    } else if (dexMove.id === 'dynamicpunch') {
      confusionChance = 1.0;
    } else if (dexMove.id === 'swagger') {
      statChanges = { target: 'foe', stat: 'atk', stages: 2 };
      inflictsConfusion = true;
    }

    if (dexMove.id === 'leer' || dexMove.id === 'tailwhip') {
      statChanges = { target: 'foe', stat: 'def', stages: -1 };
    } else if (dexMove.id === 'growl') {
      statChanges = { target: 'foe', stat: 'atk', stages: -1 };
    } else if (dexMove.id === 'stringshot') {
      statChanges = { target: 'foe', stat: 'spe', stages: -1 };
    } else if (
      dexMove.id === 'sandattack' ||
      dexMove.id === 'smokescreen' ||
      dexMove.id === 'flash' ||
      dexMove.id === 'mudslap'
    ) {
      statChanges = { target: 'foe', stat: 'acc', stages: -1 };
    } else if (dexMove.id === 'defensecurl' || dexMove.id === 'harden') {
      statChanges = { target: 'self', stat: 'def', stages: 1 };
    } else if (dexMove.id === 'growth') {
      statChanges = { target: 'self', stat: 'spa', stages: 1 };
    } else if (dexMove.id === 'swordsdance') {
      statChanges = { target: 'self', stat: 'atk', stages: 2 };
    } else if (dexMove.id === 'agility') {
      statChanges = { target: 'self', stat: 'spe', stages: 2 };
    } else if (dexMove.id === 'screech') {
      statChanges = { target: 'foe', stat: 'def', stages: -2 };
    } else if (dexMove.id === 'scaryface') {
      statChanges = { target: 'foe', stat: 'spe', stages: -2 };
    }

    // Dynamically hydrate stat boosts & status conditions from @pkmn/dex for all remaining moves
    if (!statChanges && dexMove.boosts && dexMove.id !== 'curse') {
      const statMap: Record<string, 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'acc' | 'eva'> = {
        atk: 'atk', def: 'def', spa: 'spa', spd: 'spd', spe: 'spe', accuracy: 'acc', evasion: 'eva',
      };
      for (const [k, v] of Object.entries(dexMove.boosts)) {
        if (typeof v === 'number' && v !== 0 && statMap[k]) {
          const isSelf = dexMove.target === 'self' || v > 0;
          statChanges = { target: isSelf ? 'self' : 'foe', stat: statMap[k], stages: v };
          break;
        }
      }
    }
    if (!inflictsStatus && dexMove.status) {
      const statusMap: Record<string, StatusCondition> = {
        par: 'PAR', slp: 'SLP', psn: 'PSN', tox: 'TOX', brn: 'BRN', frz: 'FRZ',
      };
      if (statusMap[dexMove.status]) {
        inflictsStatus = statusMap[dexMove.status];
      }
    }

    // Canonical healing, drain, recoil, and fixed damage
    let healFraction: number | undefined = undefined;
    let isWeatherHeal = false;
    let isRest = false;
    let drainFraction: number | undefined = undefined;
    let recoilFraction: number | undefined = undefined;
    let fixedDamage: MoveData['fixedDamage'] = undefined;

    if (dexMove.id === 'synthesis' || dexMove.id === 'morningsun' || dexMove.id === 'moonlight') {
      healFraction = 0.5;
      isWeatherHeal = true;
    } else if (dexMove.id === 'recover' || dexMove.id === 'softboiled' || dexMove.id === 'milkdrink') {
      healFraction = 0.5;
    } else if (dexMove.id === 'rest') {
      healFraction = 1.0;
      isRest = true;
    }

    if (dexMove.id === 'gigadrain' || dexMove.id === 'megadrain' || dexMove.id === 'absorb' || dexMove.id === 'leechlife' || dexMove.id === 'dreameater') {
      drainFraction = 0.5;
    }

    if (dexMove.id === 'doubleedge' || dexMove.id === 'takedown' || dexMove.id === 'submission') {
      recoilFraction = 0.25;
    } else if (dexMove.id === 'struggle') {
      recoilFraction = 0.25;
    }

    if (dexMove.id === 'nightshade' || dexMove.id === 'seismictoss') {
      fixedDamage = 'level';
    } else if (dexMove.id === 'dragonrage') {
      fixedDamage = 40;
    } else if (dexMove.id === 'sonicboom') {
      fixedDamage = 20;
    } else if (dexMove.id === 'superfang') {
      fixedDamage = 'half_current_hp';
    } else if (dexMove.id === 'psywave') {
      fixedDamage = 'psywave';
    }

    // Gen 2 multi-hit move effects (data/moves/moves.asm: EFFECT_MULTI_HIT, EFFECT_DOUBLE_HIT, EFFECT_POISON_MULTI_HIT, EFFECT_TRIPLE_KICK)
    let multiHit: MoveData['multiHit'] = undefined;
    if (
      dexMove.id === 'doubleslap' ||
      dexMove.id === 'cometpunch' ||
      dexMove.id === 'furyattack' ||
      dexMove.id === 'pinmissile' ||
      dexMove.id === 'spikecannon' ||
      dexMove.id === 'barrage' ||
      dexMove.id === 'furyswipes' ||
      dexMove.id === 'bonerush'
    ) {
      multiHit = '2-5';
    } else if (dexMove.id === 'doublekick' || dexMove.id === 'bonemerang' || dexMove.id === 'twineedle') {
      multiHit = '2';
    } else if (dexMove.id === 'triplekick') {
      multiHit = 'triplekick';
    }

    // Gen 2 values where the current Dex differs (data/moves/moves.asm)
    let power = dexMove.basePower;
    let accuracy = typeof dexMove.accuracy === 'number' ? dexMove.accuracy : 100;
    if (dexMove.id === 'lowkick') {
      power = 50;
      accuracy = 90;
    } else if (dexMove.id === 'psywave') {
      accuracy = 80;
    } else if (dexMove.id === 'beatup') {
      power = 10;
    }

    const moveObj: MoveData = {
      id: dexMove.id,
      name: dexMove.name,
      type,
      category,
      power,
      accuracy,
      pp: dexMove.pp,
      priority: dexMove.priority,
      leavesOneHp,
      trapsTarget,
      inflictsStatus,
      secondaryStatus,
      flinchChance,
      confusionChance,
      inflictsConfusion: inflictsConfusion || undefined,
      statChanges,
      allStatsUpChance,
      triAttackChance,
      thawsUser: thawsUser || undefined,
      healFraction,
      isWeatherHeal,
      isRest,
      drainFraction,
      recoilFraction,
      fixedDamage,
      multiHit,
    };
    PokemonFactory.moveDataCache.set(moveId, moveObj);
    return moveObj;
  }

  /**
   * Checks whether a Pokémon species can learn a specific move in Gen 2.
   * Traverses current species and pre-evolution chain using Showdown Gen 2 Dex.
   */
  public static async canLearnMove(speciesId: string, moveId: string): Promise<boolean> {
    const dexMove = Dex.moves.get(moveId);
    if (!dexMove.exists) return false;
    const normalizedMoveId = dexMove.id;

    const gen2 = Dex.forGen(2);
    let currentSpecies = gen2.species.get(speciesId);
    if (!currentSpecies.exists) {
      currentSpecies = Dex.species.get(speciesId);
      if (!currentSpecies.exists) return false;
    }

    let curr: any = currentSpecies;
    while (curr && curr.exists) {
      let lsMap = PokemonFactory.learnsetCache.get(curr.id);
      if (!lsMap) {
        try {
          const ls = await gen2.learnsets.get(curr.id);
          if (ls && ls.learnset) {
            lsMap = ls.learnset as Record<string, string[]>;
            PokemonFactory.learnsetCache.set(curr.id, lsMap);
          }
        } catch {
          // Fallback if learnset cannot be loaded
        }
      }

      if (lsMap && lsMap[normalizedMoveId]) {
        const sources = lsMap[normalizedMoveId];
        // In Gen 2, moves learned in Gen 2 ('2M', '2L', '2T', '2E', etc.) or Gen 1 transfer ('1M', '1L', etc.)
        if (Array.isArray(sources) && sources.some((s) => s.startsWith('2') || s.startsWith('1'))) {
          return true;
        }
      }

      if (!curr.prevo) break;
      curr = gen2.species.get(curr.prevo);
    }

    return false;
  }

  /**
   * The moves a new Pokémon knows at a level, as the original's FillMoves picks them
   * (engine/pokemon/evolve.asm): walk the learnset up to the level, skip moves already
   * known, and push out the oldest once all four slots are full.
   */
  private static getDefaultMoveIds(speciesId: string, level: number): string[] {
    const known: string[] = [];
    for (const entry of LEVEL_UP_MOVES[speciesId]?.split(',') ?? []) {
      const [learnedAt, moveId] = entry.split(' ');
      if (Number(learnedAt) > level) break;
      if (known.includes(moveId)) continue;
      known.push(moveId);
      if (known.length > 4) known.shift();
    }
    // Species outside the Gen 2 Pokédex have no learnset.
    return known.length ? known : ['tackle'];
  }

  /**
   * Instantiates a fully hydrated PokemonInstance based on species and level
   */
  public static create(speciesId: string, level: number, customMoves?: string[]): PokemonInstance {
    const species = Dex.species.get(speciesId);
    if (!species.exists) {
      throw new Error(`Species "${speciesId}" not found in Dex.`);
    }

    const iv = 15; // Balanced average IV
    const baseStats = {
      hp: species.baseStats.hp,
      attack: species.baseStats.atk,
      defense: species.baseStats.def,
      spAttack: species.baseStats.spa,
      spDefense: species.baseStats.spd,
      speed: species.baseStats.spe,
    };

    // Stat formula
    const maxHp = Math.floor(((2 * baseStats.hp + iv) * level) / 100) + level + 10;
    const stats = {
      hp: maxHp,
      attack: Math.floor(((2 * baseStats.attack + iv) * level) / 100) + 5,
      defense: Math.floor(((2 * baseStats.defense + iv) * level) / 100) + 5,
      spAttack: Math.floor(((2 * baseStats.spAttack + iv) * level) / 100) + 5,
      spDefense: Math.floor(((2 * baseStats.spDefense + iv) * level) / 100) + 5,
      speed: Math.floor(((2 * baseStats.speed + iv) * level) / 100) + 5,
    };

    const moveIds = customMoves || this.getDefaultMoveIds(species.id, level);
    const moves = moveIds.map((mId) => {
      const moveData = this.getMoveData(mId);
      return {
        moveId: moveData.id,
        currentPp: moveData.pp,
        maxPp: moveData.pp,
      };
    });

    const types = species.types as [PokemonType] | [PokemonType, PokemonType];

    // Catch rate from Gen 2 data (beasts = 3, starters = 45, route 29 common = 255)
    let catchRate = 255;
    if (['raikou', 'entei', 'suicune', 'lugia', 'hooh', 'ho-oh'].includes(species.id)) {
      catchRate = 3;
    } else if (['cyndaquil', 'totodile', 'chikorita'].includes(species.id)) {
      catchRate = 45;
    }

    let nickname: string = species.name;
    if (species.id === 'nidoranm' || speciesId === 'nidoran-m' || speciesId === 'nidoranm') {
      nickname = 'NIDORAN♂';
    } else if (species.id === 'nidoranf' || speciesId === 'nidoran-f' || speciesId === 'nidoranf') {
      nickname = 'NIDORAN♀';
    }

    const uid = `${species.id}-${Date.now()}-${Math.floor(Math.random() * 1000)}-${++uidCounter}`;
    return {
      uid,
      gender: genderFromSeed(species.id, uid),
      speciesId: species.id,
      nickname,
      level,
      types,
      baseStats,
      stats,
      currentHp: maxHp,
      status: 'NONE',
      statStages: this.createDefaultStatStages(),
      exp: level * level * level,
      nextLevelExp: (level + 1) * (level + 1) * (level + 1),
      isTrapped: false,
      moves,
      catchRate,
    };
  }

  /**
   * Instantiates the canonical Shiny Red Gyarados at Lake of Rage (Level 30).
   * Fixed shiny, Gen 2 moveset: Dragon Rage, Twister, Leer, Bite.
   */
  public static createShinyRedGyarados(level: number = 30): PokemonInstance {
    const gyarados = this.create('gyarados', level, ['dragonrage', 'twister', 'leer', 'bite']);
    return {
      ...gyarados,
      nickname: 'GYARADOS',
      isShiny: true,
      // Shiny DVs give Attack 14, which is male at Gyarados' ratio.
      gender: 'M',
      heldItem: 'red-scale',
      catchRate: 45,
    };
  }

  /**
   * Canonical Pokémon Crystal EGG_LEVEL (see scripts/pokecrystal_raw/maps__VioletPokecenter1F.asm:27).
   */
  public static readonly EGG_LEVEL = 5;

  /**
   * Instantiates an unhatched Pokémon Egg (Ticket 5.4)
   */
  public static createEgg(speciesId: string, hatchSteps: number = 256): PokemonInstance {
    const base = this.create(speciesId, PokemonFactory.EGG_LEVEL, []);
    return {
      ...base,
      nickname: 'EGG',
      level: PokemonFactory.EGG_LEVEL,
      currentHp: 10,
      status: 'NONE',
      moves: [],
      isEgg: true,
      eggSteps: hatchSteps,
    };
  }

  public static readonly ODD_EGG_CANDIDATES: readonly OddEggCandidate[] = [
    'pichu',
    'cleffa',
    'igglybuff',
    'tyrogue',
    'smoochum',
    'elekid',
    'magby',
  ];

  /**
   * Instantiates the Crystal-exclusive Odd Egg (Ticket TICKET-WORLD-ROUTE34-DAYCARE-01).
   * Generates one of the 7 baby Pokémon candidates with 14% shiny chance.
   */
  public static createOddEgg(
    candidateSpeciesId?: OddEggCandidate,
    isShinyChance: number = 0.14,
    hatchSteps: number = 256
  ): PokemonInstance {
    const speciesId =
      candidateSpeciesId ??
      this.ODD_EGG_CANDIDATES[Math.floor(Math.random() * this.ODD_EGG_CANDIDATES.length)];
    const egg = this.createEgg(speciesId, hatchSteps);
    const isShiny = Math.random() < isShinyChance;
    return {
      ...egg,
      isOddEgg: true,
      isShiny,
      // data/events/odd_eggs.asm: plain eggs have 0/0/0/0 DVs, shiny ones 2/10/10/10.
      gender: oddEggGender(speciesId, isShiny) ?? egg.gender,
    };
  }

  public static calculateExpGain(defeated: PokemonInstance, isTrainer: boolean = false): number {
    return PokemonExpAndBadgeScaling.calculateExpGain(defeated, isTrainer);
  }

  public static readonly LEVEL_CAPS_BY_BADGE: Record<number, number> = LEVEL_CAPS_BY_BADGE;

  public static readonly GYM_ACE_LEVELS_BY_BADGE: Record<number, number> = GYM_ACE_LEVELS_BY_BADGE;

  public static getLevelCapForBadges(badgeCount: number): number {
    return PokemonExpAndBadgeScaling.getLevelCapForBadges(badgeCount);
  }

  public static getGymAceLevelForBadges(badgeCount: number): number {
    return PokemonExpAndBadgeScaling.getGymAceLevelForBadges(badgeCount);
  }

  public static getObedienceCapForBadges(badgesOrCount: string[] | number): number {
    return PokemonExpAndBadgeScaling.getObedienceCapForBadges(badgesOrCount);
  }

  public static createMoveInstance(moveId: string): {
    moveId: string;
    currentPp: number;
    maxPp: number;
  } {
    const moveData = this.getMoveData(moveId);
    return {
      moveId: moveData.id,
      currentPp: moveData.pp,
      maxPp: moveData.pp,
    };
  }

  public static getBadgeStatMultipliers(badges: string[] = []) {
    return PokemonExpAndBadgeScaling.getBadgeStatMultipliers(badges);
  }

  public static distributePartyExp(
    party: PokemonInstance[],
    activeBattler: PokemonInstance,
    baseExpGained: number,
    mode: ExpShareMode = 'CAPPED',
    badgeCount: number = 0,
    explicitLevelCap?: number,
    defeatedBaseStats?: PokemonInstance['baseStats'],
    participantUids?: ReadonlySet<string>
  ): PartyExpAward[] {
    return PokemonExpAndBadgeScaling.distributePartyExp(
      party,
      activeBattler,
      baseExpGained,
      mode,
      badgeCount,
      explicitLevelCap,
      defeatedBaseStats,
      participantUids
    );
  }

  public static formatBenchExpShareSummary(awards: PartyExpAward[]): string | null {
    return PokemonExpAndBadgeScaling.formatBenchExpShareSummary(awards);
  }

  public static gainExp(pokemon: PokemonInstance, amount: number): { leveledUp: boolean; newLevel: number } {
    return PokemonExpAndBadgeScaling.gainExp(pokemon, amount);
  }

  public static async getLearnableMovesAtLevel(speciesId: string, level: number): Promise<string[]> {
    return PokemonExpAndBadgeScaling.getLearnableMovesAtLevel(speciesId, level);
  }
}
