/**
 * @fileoverview DayCareManager domain module implementation.
 * @module world/DayCareManager
 * @role DayCareManager Component
 * @exports DayCareSlot, DayCareState, CompatibilityTier
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-150: Implementation | L151-351: Handlers & Exports
 */

import { Dex } from '@pkmn/dex';
import type { PokemonGender, PokemonInstance } from '../types/game';
import { ensureGender } from '../core/gender';
import { PokemonFactory } from '../battle/PokemonFactory';
import { PokemonExpAndBadgeScaling } from '../battle/PokemonExpAndBadgeScaling';
import { LEVEL_UP_MOVES } from '../battle/levelUpMoves.generated';
import { BREEDING_MOVES } from '../battle/eggMoves.generated';

export interface DayCareSlot {
  pokemon: PokemonInstance;
  depositLevel: number;
  initialExp: number;
  stepsWalked: number;
}

export interface DayCareState {
  slot1: DayCareSlot | null;
  slot2: DayCareSlot | null;
  hasEgg: boolean;
  eggSpeciesId?: string;
  eggMoves?: string[];
  stepCounter: number;
}

export type CompatibilityTier = 0 | 1 | 2 | 3;

export interface CompatibilityInfo {
  tier: CompatibilityTier;
  /** wBreedingCompatibility of engine/pokemon/breeding.asm: 0, 51, 128, 177 or 254. */
  score: number;
  message: string;
  color: string;
}

export class DayCareManager {
  private slot1: DayCareSlot | null = null;
  private slot2: DayCareSlot | null = null;
  private hasEgg: boolean = false;
  private eggSpeciesId?: string;
  private eggMoves?: string[];
  private stepCounter: number = 0;

  constructor(initialState?: DayCareState | null) {
    if (initialState) {
      this.loadState(initialState);
    }
  }

  public getSlot(index: 0 | 1): DayCareSlot | null {
    return index === 0 ? this.slot1 : this.slot2;
  }

  public getOccupiedCount(): number {
    return (this.slot1 ? 1 : 0) + (this.slot2 ? 1 : 0);
  }

  public isEggReady(): boolean {
    return this.hasEgg;
  }

  public getEggSpeciesId(): string | undefined {
    return this.eggSpeciesId;
  }

  public setEggReady(ready: boolean, speciesId?: string, eggMoves?: string[]): void {
    this.hasEgg = ready;
    this.eggSpeciesId = speciesId;
    if (!ready) {
      this.eggMoves = undefined;
    } else if (eggMoves) {
      this.eggMoves = [...eggMoves];
    } else if (speciesId && this.slot1 && this.slot2) {
      this.eggMoves = DayCareManager.resolveEggMoveIds(
        speciesId,
        this.slot1.pokemon,
        this.slot2.pokemon
      );
    } else {
      this.eggMoves = undefined;
    }
  }

  /**
   * Deposits a Pokémon into the first available slot.
   * Returns slot index (0 or 1), or -1 if full or invalid (e.g. Eggs cannot be deposited).
   */
  public deposit(pokemon: PokemonInstance, playerTrainerId?: number): number {
    if (pokemon.isEgg) return -1;
    ensureGender(pokemon);
    // A Pokémon with no recorded OT ID was made by the player (caught, hatched, starter).
    if (!pokemon.otId && playerTrainerId !== undefined) pokemon.otId = String(playerTrainerId);
    const slot: DayCareSlot = {
      pokemon,
      depositLevel: pokemon.level,
      initialExp: pokemon.exp ?? pokemon.level * pokemon.level * pokemon.level,
      stepsWalked: 0,
    };

    if (!this.slot1) {
      this.slot1 = slot;
      return 0;
    }
    if (!this.slot2) {
      this.slot2 = slot;
      return 1;
    }
    return -1;
  }

  /**
   * Withdraws a Pokémon from a slot, filling in any level-up moves learned between
   * depositLevel and its current level (skipping already-known moves and pushing out
   * the oldest when all 4 slots are full), then clearing the slot.
   * Mirrors RetrieveBreedmon + FillMoves (wSkipMovesBeforeLevelUp = TRUE) in
   * engine/pokemon/move_mon.asm and engine/pokemon/evolve.asm.
   */
  public withdraw(slotIndex: 0 | 1): PokemonInstance | null {
    const slot = slotIndex === 0 ? this.slot1 : this.slot2;
    if (slotIndex === 0) {
      this.slot1 = null;
    } else {
      this.slot2 = null;
    }
    if (!slot) return null;
    DayCareManager.applyLevelUpMoves(slot);
    return slot.pokemon;
  }

  /**
   * Applies level-up moves gained in the Day-Care (depositLevel < learnedAt <= level)
   * using pokecrystal's FillMoves / ShiftMoves rules with wSkipMovesBeforeLevelUp = TRUE.
   */
  private static applyLevelUpMoves(slot: DayCareSlot): void {
    const { pokemon, depositLevel } = slot;
    if (pokemon.level <= depositLevel) return;

    const learnsetKey = pokemon.speciesId.toLowerCase().replace(/[^a-z0-9]/g, '');
    const learnset = LEVEL_UP_MOVES[learnsetKey];
    if (!learnset) return;

    const moves = [...pokemon.moves];
    for (const entry of learnset.split(',')) {
      const [learnedAtStr, moveId] = entry.split(' ');
      const learnedAt = Number(learnedAtStr);
      if (!moveId || Number.isNaN(learnedAt)) continue;
      if (learnedAt > pokemon.level) break;
      if (learnedAt <= depositLevel) continue;
      if (moves.some((m) => m.moveId === moveId)) continue;

      const moveData = PokemonFactory.getMoveData(moveId);
      if (moves.length >= 4) {
        moves.shift();
      }
      moves.push({
        moveId: moveData.id,
        currentPp: moveData.pp,
        maxPp: moveData.pp,
      });
    }
    pokemon.moves = moves;
  }

  /**
   * Calculates retrieval fee: $100 base + $100 per level gained.
   */
  public static calculateFee(slot: DayCareSlot): number {
    const levelDelta = Math.max(0, slot.pokemon.level - slot.depositLevel);
    return 100 + 100 * levelDelta;
  }

  /**
   * Evaluates breeding compatibility between two deposited Pokémon.
   * Conforms to canonical Gen 2 compatibility messages and odds.
   */
  public getCompatibility(): CompatibilityInfo | null {
    if (!this.slot1 || !this.slot2) return null;
    return DayCareManager.evaluateCompatibility(this.slot1.pokemon, this.slot2.pokemon);
  }

  public static evaluateCompatibility(
    p1: PokemonInstance,
    p2: PokemonInstance
  ): CompatibilityInfo {
    const s1 = Dex.species.get(p1.speciesId);
    const s2 = Dex.species.get(p2.speciesId);

    const g1 = s1.eggGroups || [];
    const g2 = s2.eggGroups || [];

    // Undiscovered egg group (Baby Pokémon, Legendaries, Nidorina, Nidoqueen, Unown) cannot breed
    if (g1.includes('Undiscovered') || g2.includes('Undiscovered')) {
      return {
        tier: 0,
        score: 0,
        message: 'The two prefer to play with other Pokémon.',
        color: '#8A9DBF',
      };
    }

    const isDitto1 = g1.includes('Ditto');
    const isDitto2 = g2.includes('Ditto');

    // Two Dittos cannot breed
    if (isDitto1 && isDitto2) {
      return {
        tier: 0,
        score: 0,
        message: 'The two prefer to play with other Pokémon.',
        color: '#8A9DBF',
      };
    }

    const shareGroup =
      isDitto1 ||
      isDitto2 ||
      g1.some((group) => g2.includes(group));

    // CheckBreedmonCompatibility: opposite genders, or else exactly one Ditto
    const oppositeGenders =
      (p1.gender === 'F' && p2.gender === 'M') || (p1.gender === 'M' && p2.gender === 'F');

    if (!shareGroup || (!oppositeGenders && !isDitto1 && !isDitto2)) {
      return {
        tier: 0,
        score: 0,
        message: 'The two prefer to play with other Pokémon.',
        color: '#8A9DBF',
      };
    }

    // Same species check
    const isSameSpecies = s1.id === s2.id;
    // The original compares the two Original Trainer IDs (CheckBreedmonCompatibility). A
    // Pokémon with no recorded OT ID (not yet stamped by deposit) falls back to its uid.
    const isDifferentTrainer = p1.otId && p2.otId ? p1.otId !== p2.otId : p1.uid !== p2.uid;

    if (isSameSpecies && isDifferentTrainer) {
      return {
        tier: 3,
        score: 254,
        message: 'The two seem to get along very well!',
        color: '#48C774',
      };
    }

    if (isSameSpecies || isDifferentTrainer) {
      return {
        tier: 2,
        score: isSameSpecies ? 177 : 128,
        message: 'The two seem to get along.',
        color: '#2A75D3',
      };
    }

    return {
      tier: 1,
      score: 51,
      message: "The two don't seem to like each other much.",
      color: '#FFD028',
    };
  }

  /**
   * Called each step taken by the player.
   * Advances EXP and levels for deposited Pokémon, and rolls for Egg discovery.
   * Returns the saved step count, which also paces walking friendship.
   */
  public onStepTaken(): number {
    this.stepCounter++;

    for (const slot of [this.slot1, this.slot2]) {
      if (!slot) continue;
      slot.stepsWalked++;
      if (slot.pokemon.level < 100) {
        slot.pokemon.exp = (slot.pokemon.exp ?? slot.pokemon.level ** 3) + 1;
        while (
          slot.pokemon.level < 100 &&
          slot.pokemon.exp >= (slot.pokemon.nextLevelExp ?? (slot.pokemon.level + 1) ** 3)
        ) {
          slot.pokemon.level++;
          slot.pokemon.nextLevelExp = (slot.pokemon.level + 1) ** 3;
          slot.pokemon.stats = PokemonExpAndBadgeScaling.levelStats(slot.pokemon);
          slot.pokemon.currentHp = Math.min(slot.pokemon.currentHp + 2, slot.pokemon.stats.hp);
        }
      }
    }

    // Every 256 steps, roll egg discovery chance if both slots occupied and compatible
    if (this.stepCounter % 256 === 0 && this.slot1 && this.slot2 && !this.hasEgg) {
      const compat = this.getCompatibility();
      if (compat && compat.tier > 0) {
        // engine/events/happiness_egg.asm: a random byte below 80 / 40 / 30 / 10 for a score
        // of 230+ / 170+ / 110+ / lower, i.e. 31% / 16% / 12% / 4%.
        const limit = compat.score >= 230 ? 80 : compat.score >= 170 ? 40 : compat.score >= 110 ? 30 : 10;
        if (Math.random() < limit / 256) {
          this.hasEgg = true;
          this.eggSpeciesId = DayCareManager.rollEggSpecies(this.slot1.pokemon, this.slot2.pokemon);
          this.eggMoves = DayCareManager.resolveEggMoveIds(
            this.eggSpeciesId,
            this.slot1.pokemon,
            this.slot2.pokemon
          );
        }
      }
    }
    return this.stepCounter;
  }

  /**
   * Whether the second parent is the mother: slot 1 is when it is female, else slot 2
   * (DayCare_InitBreeding; callers handle Ditto). Without a gender the species'
   * fixed gender, if any, is used.
   */
  private static isSecondTheMother(
    parent1Id: string,
    parent2Id: string,
    gender1?: PokemonGender,
    gender2?: PokemonGender
  ): boolean {
    const g1 = gender1 ?? Dex.species.get(parent1Id).gender;
    const g2 = gender2 ?? Dex.species.get(parent2Id).gender;
    return (g1 === 'M' && g2 !== 'M') || (g2 === 'F' && g1 !== 'F');
  }

  /** The species of a new Egg. A Nidoran♀ Egg is Nidoran♂ half the time. */
  private static rollEggSpecies(parent1: PokemonInstance, parent2: PokemonInstance): string {
    const baby = DayCareManager.resolveEggSpecies(
      parent1.speciesId,
      parent2.speciesId,
      parent1.gender,
      parent2.gender
    );
    return baby === 'nidoranf' && Math.random() >= 0.5 ? 'nidoranm' : baby;
  }

  /**
   * Determines the hatched baby species (base evolutionary stage of mother or non-Ditto).
   */
  public static resolveEggSpecies(
    parent1Id: string,
    parent2Id: string,
    gender1?: PokemonGender,
    gender2?: PokemonGender
  ): string {
    const s1 = Dex.species.get(parent1Id);
    const s2 = Dex.species.get(parent2Id);

    const useSecond =
      s1.eggGroups?.includes('Ditto') ||
      (!s2.eggGroups?.includes('Ditto') &&
        DayCareManager.isSecondTheMother(parent1Id, parent2Id, gender1, gender2));
    const targetParent = useSecond ? s2 : s1;

    let curr = targetParent;
    // Later generations added babies below some species (Snorlax <- Munchlax); Gen 2 has none of those.
    while (curr && curr.prevo && Dex.species.get(curr.prevo).num <= 251) {
      curr = Dex.species.get(curr.prevo);
    }
    return curr?.id || targetParent.id;
  }

  /**
   * The moves an Egg holds: the level-5 moves, then each of the passing parent's moves, in
   * slot order, that is an egg move of the baby, a level-up move of the baby both parents
   * know, or a TM/HM/tutor move the baby can learn. A move added to a full set pushes out
   * the oldest.
   *
   * The father passes moves on. With Ditto, the other parent passes them unless it is
   * female; Ditto is then both the passer and the parent checked for shared moves
   * (GetHeritableMoves, GetBreedmonMovePointer).
   */
  private static resolveEggMoveIds(babyId: string, parent1?: PokemonInstance, parent2?: PokemonInstance): string[] {
    const known = PokemonFactory.create(babyId, PokemonFactory.EGG_LEVEL).moves.map((m) => m.moveId);
    // With a parent already withdrawn there is nothing to pass on.
    if (!parent1 || !parent2) return known;

    let [mother, father] = [parent1, parent2];
    if (mother.speciesId === 'ditto' || father.speciesId === 'ditto') {
      const [ditto, partner] = mother.speciesId === 'ditto' ? [mother, father] : [father, mother];
      [mother, father] = [ditto, partner.gender === 'F' ? ditto : partner];
    } else if (DayCareManager.isSecondTheMother(mother.speciesId, father.speciesId, mother.gender, father.gender)) {
      [mother, father] = [father, mother];
    }

    const [eggMoves, machineMoves] = (BREEDING_MOVES[babyId] ?? ['', '']).map((list) => list.split(','));
    const levelUpMoves = (LEVEL_UP_MOVES[babyId]?.split(',') ?? []).map((entry) => entry.split(' ')[1]);
    const motherMoves = mother.moves.map((m) => m.moveId);

    for (const { moveId } of father.moves) {
      if (known.includes(moveId)) continue;
      const inherited =
        eggMoves.includes(moveId) ||
        (motherMoves.includes(moveId) && levelUpMoves.includes(moveId)) ||
        machineMoves.includes(moveId);
      if (!inherited) continue;
      known.push(moveId);
      if (known.length > 4) known.shift();
    }
    return known;
  }

  /**
   * Collects the ready egg and resets egg state.
   */
  public collectEgg(): PokemonInstance | null {
    if (!this.hasEgg) return null;
    const species = this.eggSpeciesId || 'pichu';
    const savedMoves = this.eggMoves;
    this.hasEgg = false;
    this.eggSpeciesId = undefined;
    this.eggMoves = undefined;
    const moveIds =
      savedMoves ??
      DayCareManager.resolveEggMoveIds(species, this.slot1?.pokemon, this.slot2?.pokemon);
    return {
      ...PokemonFactory.createEgg(species, 256),
      moves: PokemonFactory.create(species, PokemonFactory.EGG_LEVEL, moveIds).moves,
    };
  }

  public getState(): DayCareState {
    return {
      slot1: this.slot1 ? { ...this.slot1, pokemon: { ...this.slot1.pokemon } } : null,
      slot2: this.slot2 ? { ...this.slot2, pokemon: { ...this.slot2.pokemon } } : null,
      hasEgg: this.hasEgg,
      eggSpeciesId: this.eggSpeciesId,
      ...(this.eggMoves ? { eggMoves: [...this.eggMoves] } : {}),
      stepCounter: this.stepCounter,
    };
  }

  public loadState(state?: DayCareState | null): void {
    if (!state) return;
    this.slot1 = state.slot1 ? { ...state.slot1, pokemon: { ...state.slot1.pokemon } } : null;
    this.slot2 = state.slot2 ? { ...state.slot2, pokemon: { ...state.slot2.pokemon } } : null;
    this.hasEgg = Boolean(state.hasEgg);
    this.eggSpeciesId = state.eggSpeciesId;
    this.eggMoves = Array.isArray(state.eggMoves) ? [...state.eggMoves] : undefined;
    this.stepCounter = state.stepCounter || 0;
    for (const slot of [this.slot1, this.slot2]) if (slot) ensureGender(slot.pokemon);
  }
}
