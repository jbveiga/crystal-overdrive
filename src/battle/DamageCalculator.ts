/**
 * @fileoverview Pure battle damage, stat-stage, and Gen 2 critical-hit stage calculator.
 * @sections Critical Hit Tables, Stat Multipliers, Critical Hit Stage, Damage Calculation
 */
import type { MoveData, PokemonInstance } from '../types/game';
import { EffectivenessHelper } from './EffectivenessHelper';
import {
  getCriticalStageBonus,
  getMetalPowderMultiplier,
  getSpeciesAttackMultiplier,
  getTypeBoostMultiplier,
  normalizeHeldItemId,
} from './state/HeldItemEffects';

/**
 * Canonical Gen 2 critical hit byte thresholds (out of 256) from data/battle/critical_hit_chances.asm
 * (`out_of` = `* $100 /`): 1/15 -> 17, 1/8 -> 32, 1/4 -> 64, 1/3 -> 85, 1/2 -> 128 (stages 4-6).
 */
export const CRITICAL_HIT_THRESHOLDS: readonly number[] = [17, 32, 64, 85, 128, 128, 128];

/** Critical hit probability by stage (0..6) matching data/battle/critical_hit_chances.asm. */
export const CRITICAL_HIT_CHANCES: readonly number[] = CRITICAL_HIT_THRESHOLDS.map((t) => t / 256);

/** High-critical-hit moves (+2 stages) from data/moves/critical_hit_moves.asm. */
export const CRITICAL_HIT_MOVES: ReadonlySet<string> = new Set([
  'karatechop',
  'razorwind',
  'razorleaf',
  'crabhammer',
  'slash',
  'aeroblast',
  'crosschop',
]);

export interface DamageResult {
  damage: number;
  effectiveness: number;
  isCritical: boolean;
  isStab: boolean;
}

export class DamageCalculator {
  /**
   * Standard stat stage multiplier for Attack, Defense, Sp.Atk, Sp.Def, Speed (-6 to +6)
   */
  public static getStatStageMultiplier(stage: number = 0): number {
    const clamped = Math.max(-6, Math.min(6, stage));
    return clamped >= 0 ? (2 + clamped) / 2 : 2 / (2 - clamped);
  }

  /**
   * Accuracy / Evasion stage multiplier (-6 to +6)
   */
  public static getAccEvaStageMultiplier(stage: number = 0): number {
    const clamped = Math.max(-6, Math.min(6, stage));
    return clamped >= 0 ? (3 + clamped) / 3 : 3 / (3 - clamped);
  }

  /**
   * Computes the Gen 2 critical hit stage (0..6) per BattleCommand_Critical
   * (engine/battle/effect_commands.asm:1120-1205).
   * Lucky Punch on Chansey and Stick on Farfetch'd set stage 2 directly and do NOT stack
   * with Focus Energy (+1), high-crit moves (+2), or Scope Lens (+1).
   */
  public static getCriticalHitStage(
    attacker: PokemonInstance,
    moveId: string,
    focusEnergyActive: boolean = false
  ): number {
    const species = attacker.speciesId.toLowerCase().replace(/[\s_'-]+/g, '');
    const item = normalizeHeldItemId(attacker.heldItem);
    if (
      (species === 'chansey' && item === 'lucky-punch') ||
      (species === 'farfetchd' && item === 'stick')
    ) {
      return 2;
    }
    let stage = 0;
    if (focusEnergyActive) stage += 1;
    if (CRITICAL_HIT_MOVES.has(moveId)) stage += 2;
    if (getCriticalStageBonus(attacker) === 1) stage += 1;
    return Math.min(CRITICAL_HIT_THRESHOLDS.length - 1, stage);
  }

  /**
   * Calculates Gen 4+ damage with Physical/Special split, Stat Stages, Burn penalty,
   * STAB, type effectiveness, random variance, and False Swipe clamp.
   */
  public static calculate(
    attacker: PokemonInstance,
    defender: PokemonInstance,
    move: MoveData,
    options?: {
      rng?: () => number;
      forceCritical?: boolean;
      reflectActive?: boolean;
      lightScreenActive?: boolean;
      focusEnergyActive?: boolean;
      defenderIdentified?: boolean;
      noCritical?: boolean;
      noStab?: boolean;
      noVariation?: boolean;
    }
  ): DamageResult {
    // 1. Status moves deal 0 direct damage
    if (move.category === 'Status' || move.power === 0) {
      return {
        damage: 0,
        effectiveness: 1,
        isCritical: false,
        isStab: false,
      };
    }

    const rng = options?.rng || Math.random;

    // 2. Type effectiveness (Foresight removes Ghost's immunity to Normal/Fighting; Struggle & Future Sight are typeless 1x in Gen 2)
    const isStruggle = move.id === 'struggle';
    const isTypeless = isStruggle || move.id === 'futuresight';
    const effectiveness = isTypeless
      ? 1
      : EffectivenessHelper.calculateMultiplier(move.type, defender.types, {
          defenderIdentified: options?.defenderIdentified,
        });
    if (effectiveness === 0) {
      return {
        damage: 0,
        effectiveness: 0,
        isCritical: false,
        isStab: false,
      };
    }

    // 3. Critical hit check (engine/battle/effect_commands.asm:1120-1205)
    const critLevel = DamageCalculator.getCriticalHitStage(
      attacker,
      move.id,
      Boolean(options?.focusEnergyActive)
    );
    const critThreshold = CRITICAL_HIT_THRESHOLDS[critLevel];
    const isCritical = options?.noCritical
      ? false
      : (options?.forceCritical ?? Math.floor(rng() * 256) < critThreshold);
    const criticalMult = isCritical ? 1.5 : 1.0;

    // 4. Attack and Defense based on Gen 4+ Split + Stat Stages
    // Authentic rule: Critical hits ignore attacker's negative stages, defender's positive stages,
    // and Reflect / Light Screen (effect_commands.asm:2554,2578).
    let attackStat: number;
    let defenseStat: number;

    if (move.category === 'Physical') {
      const rawAtkStage = attacker.statStages?.atk ?? 0;
      const rawDefStage = defender.statStages?.def ?? 0;
      const atkStage = isCritical ? Math.max(0, rawAtkStage) : rawAtkStage;
      const defStage = isCritical ? Math.min(0, rawDefStage) : rawDefStage;
      attackStat =
        attacker.stats.attack *
        this.getStatStageMultiplier(atkStage) *
        getSpeciesAttackMultiplier(attacker, 'Physical');
      defenseStat =
        defender.stats.defense *
        this.getStatStageMultiplier(defStage) *
        getMetalPowderMultiplier(defender);
      if (move.id === 'selfdestruct' || move.id === 'explosion') {
        defenseStat = Math.max(1, Math.floor(defenseStat / 2));
      }
      if (options?.reflectActive && !isCritical) {
        defenseStat *= 2;
      }
    } else {
      const rawSpaStage = attacker.statStages?.spa ?? 0;
      const rawSpdStage = defender.statStages?.spd ?? 0;
      const spaStage = isCritical ? Math.max(0, rawSpaStage) : rawSpaStage;
      const spdStage = isCritical ? Math.min(0, rawSpdStage) : rawSpdStage;
      attackStat =
        attacker.stats.spAttack *
        this.getStatStageMultiplier(spaStage) *
        getSpeciesAttackMultiplier(attacker, 'Special');
      defenseStat =
        defender.stats.spDefense *
        this.getStatStageMultiplier(spdStage) *
        getMetalPowderMultiplier(defender);
      if (options?.lightScreenActive && !isCritical) {
        defenseStat *= 2;
      }
    }

    // Safeguard against divide by zero
    defenseStat = Math.max(1, defenseStat);

    // 5. STAB (Same-Type Attack Bonus; Struggle never gets STAB per effect_commands.asm:1218) & Burn Physical Penalty
    const isStab = !isStruggle && !options?.noStab && attacker.types.includes(move.type);
    const stabMult = isStab ? 1.5 : 1.0;
    const burnMult = move.category === 'Physical' && attacker.status === 'BRN' && !move.leavesOneHp ? 0.5 : 1.0;

    // 6. Base damage formula
    const levelFactor = Math.floor((2 * attacker.level) / 5) + 2;
    const baseDamage = Math.floor((levelFactor * move.power * (attackStat / defenseStat)) / 50) + 2;

    // 7. Modifiers (Critical, STAB, Burn, Type Boost Item, Type Effectiveness, Random [0.85, 1.00])
    const typeBoostMult = getTypeBoostMultiplier(attacker.heldItem, move.type);
    const randomFactor = options?.noVariation ? 1.0 : 0.85 + rng() * 0.15;
    let totalDamage = Math.floor(
      baseDamage * criticalMult * stabMult * burnMult * typeBoostMult * effectiveness * randomFactor
    );

    // Guaranteed at least 1 damage if not immune
    totalDamage = Math.max(1, totalDamage);

    // 8. False Swipe clamp (leaves target with at least 1 HP)
    if (move.leavesOneHp) {
      const maxAllowedDamage = Math.max(0, defender.currentHp - 1);
      totalDamage = Math.min(totalDamage, maxAllowedDamage);
    }

    return {
      damage: totalDamage,
      effectiveness,
      isCritical,
      isStab,
    };
  }
}
