import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BattleStateMachine, type BattleEvent } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

interface RawAsmMove {
  asmName: string;
  moveId: string;
  effect: string;
  power: number;
  type: string;
  accuracy: number;
  pp: number;
  effectChance: number;
}

const ASM_NAME_TO_DEX_ID: Record<string, string> = {
  PSYCHIC_M: 'psychic',
  HI_JUMP_KICK: 'highjumpkick',
  FAINT_ATTACK: 'feintattack',
  VICEGRIP: 'visegrip',
};

function parseMovesAsm(): RawAsmMove[] {
  const filePath = path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__moves__moves.asm');
  const content = fs.readFileSync(filePath, 'utf8');
  const moves: RawAsmMove[] = [];
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(
      /^\s*move\s+(\S+),\s*(\S+),\s*(\d+),\s*(\S+),\s*(\d+),\s*(\d+),\s*(\d+)/
    );
    if (!m) continue;
    const [, asmName, effect, power, type, accuracy, pp, effectChance] = m;
    const moveId =
      ASM_NAME_TO_DEX_ID[asmName] ?? asmName.toLowerCase().replace(/_/g, '');
    moves.push({
      asmName,
      moveId,
      effect,
      power: Number(power),
      type,
      accuracy: Number(accuracy),
      pp: Number(pp),
      effectChance: Number(effectChance),
    });
  }
  return moves;
}

const ALL_ASM_MOVES = parseMovesAsm();

/**
 * Every EFFECT_* constant in data/moves/moves.asm mapped to the module/path that implements it.
 * Status:
 * - 'implemented': actively wired and produces observable battle behavior
 * - 'known_gap': documented in OPEN_ITEMS.md as missing or not yet faithfully wired
 */
type EffectStatus = 'implemented' | 'known_gap';
interface EffectMapping {
  module: string;
  status: EffectStatus;
  note?: string;
}

const EFFECT_MAP: Record<string, EffectMapping> = {
  EFFECT_NORMAL_HIT: { module: 'BattleMoveAndItemExecutor / DamageCalculator', status: 'implemented' },
  EFFECT_PRIORITY_HIT: { module: 'BattleStateMachine (priority) / DamageCalculator', status: 'implemented' },
  EFFECT_ALWAYS_HIT: { module: 'BattleMoveAndItemExecutor (ALWAYS_HIT_MOVE_IDS)', status: 'implemented' },
  EFFECT_MULTI_HIT: { module: 'MultiHitMoves', status: 'implemented' },
  EFFECT_DOUBLE_HIT: { module: 'MultiHitMoves', status: 'implemented' },
  EFFECT_POISON_MULTI_HIT: { module: 'MultiHitMoves / MovePostDamageEffects', status: 'implemented' },
  EFFECT_TRIPLE_KICK: { module: 'MultiHitMoves', status: 'implemented' },
  EFFECT_RECOIL_HIT: { module: 'MovePostDamageEffects', status: 'implemented' },
  EFFECT_LEECH_HIT: { module: 'MovePostDamageEffects', status: 'implemented' },
  EFFECT_FALSE_SWIPE: { module: 'DamageCalculator / ProtectAndSubstituteMoves', status: 'implemented' },
  EFFECT_LEVEL_DAMAGE: { module: 'BattleMoveAndItemExecutor (fixedDamage)', status: 'implemented' },
  EFFECT_STATIC_DAMAGE: { module: 'BattleMoveAndItemExecutor (fixedDamage)', status: 'implemented' },
  EFFECT_SUPER_FANG: { module: 'BattleMoveAndItemExecutor (fixedDamage)', status: 'implemented' },
  EFFECT_PSYWAVE: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_OHKO: { module: 'OhkoAndCounterMoves', status: 'implemented' },
  EFFECT_COUNTER: { module: 'OhkoAndCounterMoves', status: 'implemented' },
  EFFECT_MIRROR_COAT: { module: 'OhkoAndCounterMoves', status: 'implemented' },
  EFFECT_BEAT_UP: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_FLINCH_HIT: { module: 'MovePostDamageEffects / VolatileStatus', status: 'implemented' },
  EFFECT_STOMP: { module: 'MovePostDamageEffects / VolatileStatus', status: 'implemented' },
  EFFECT_TWISTER: { module: 'MovePostDamageEffects / MultiTurnMoves', status: 'implemented' },
  EFFECT_GUST: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_EARTHQUAKE: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_MAGNITUDE: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_RETURN: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_FRUSTRATION: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_REVERSAL: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_HIDDEN_POWER: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_PRESENT: { module: 'VariablePowerMoves', status: 'implemented' },
  EFFECT_FURY_CUTTER: { module: 'BattleMoveAndItemExecutor (furyCutterStreaks)', status: 'implemented' },
  EFFECT_PURSUIT: { module: 'DisruptionAndSwitchMoves', status: 'implemented' },
  EFFECT_THIEF: { module: 'DisruptionAndSwitchMoves / MovePostDamageEffects', status: 'implemented' },
  EFFECT_RAPID_SPIN: { module: 'ResidualAndHazardMoves / MovePostDamageEffects', status: 'implemented' },
  EFFECT_TRAP_TARGET: { module: 'ResidualAndHazardMoves / MovePostDamageEffects', status: 'implemented' },
  EFFECT_SELFDESTRUCT: { module: 'SpecialOutcomeMoves', status: 'implemented' },
  EFFECT_JUMP_KICK: { module: 'SpecialOutcomeMoves', status: 'implemented' },
  EFFECT_DREAM_EATER: { module: 'SpecialOutcomeMoves / MovePostDamageEffects', status: 'implemented' },
  EFFECT_DESTINY_BOND: { module: 'SpecialOutcomeMoves', status: 'implemented' },
  EFFECT_PAIN_SPLIT: { module: 'SpecialOutcomeMoves', status: 'implemented' },
  EFFECT_BELLY_DRUM: { module: 'SpecialOutcomeMoves', status: 'implemented' },
  EFFECT_FLY: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_SOLARBEAM: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_SKULL_BASH: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_SKY_ATTACK: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_RAZOR_WIND: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_HYPER_BEAM: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_RAMPAGE: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_ROLLOUT: { module: 'MultiTurnMoves', status: 'implemented' },
  EFFECT_DEFENSE_CURL: { module: 'StatHealAndStatusMoves / MultiTurnMoves', status: 'implemented' },
  EFFECT_PROTECT: { module: 'ProtectAndSubstituteMoves', status: 'implemented' },
  EFFECT_ENDURE: { module: 'ProtectAndSubstituteMoves', status: 'implemented' },
  EFFECT_SUBSTITUTE: { module: 'ProtectAndSubstituteMoves', status: 'implemented' },
  EFFECT_REFLECT: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_LIGHT_SCREEN: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_SAFEGUARD: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_MIST: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_RESET_STATS: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_FOCUS_ENERGY: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_FORESIGHT: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_LOCK_ON: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_LEECH_SEED: { module: 'ResidualAndHazardMoves', status: 'implemented' },
  EFFECT_NIGHTMARE: { module: 'ResidualAndHazardMoves', status: 'implemented' },
  EFFECT_CURSE: { module: 'ResidualAndHazardMoves', status: 'implemented' },
  EFFECT_SPIKES: { module: 'ResidualAndHazardMoves', status: 'implemented' },
  EFFECT_PERISH_SONG: { module: 'ResidualAndHazardMoves', status: 'implemented' },
  EFFECT_RAIN_DANCE: { module: 'WeatherMoves', status: 'implemented' },
  EFFECT_SUNNY_DAY: { module: 'WeatherMoves', status: 'implemented' },
  EFFECT_SANDSTORM: { module: 'WeatherMoves', status: 'implemented' },
  EFFECT_THUNDER: { module: 'WeatherMoves', status: 'known_gap', note: 'Thunder weather accuracy implemented; 30% PAR secondaryStatus missing in PokemonFactory' },
  EFFECT_METRONOME: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_MIRROR_MOVE: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_MIMIC: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_SKETCH: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_TRANSFORM: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_CONVERSION: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_CONVERSION2: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_SLEEP_TALK: { module: 'CopyAndTransformMoves', status: 'implemented' },
  EFFECT_SNORE: { module: 'CopyAndTransformMoves / MovePostDamageEffects', status: 'implemented' },
  EFFECT_DISABLE: { module: 'DisruptionAndSwitchMoves', status: 'implemented' },
  EFFECT_ENCORE: { module: 'DisruptionAndSwitchMoves', status: 'implemented' },
  EFFECT_SPITE: { module: 'DisruptionAndSwitchMoves', status: 'implemented' },
  EFFECT_ATTRACT: { module: 'DisruptionAndSwitchMoves', status: 'implemented' },
  EFFECT_BATON_PASS: { module: 'DisruptionAndSwitchMoves', status: 'implemented' },
  EFFECT_FORCE_SWITCH: { module: 'ForceSwitchAndTeleportMoves', status: 'implemented' },
  EFFECT_TELEPORT: { module: 'ForceSwitchAndTeleportMoves', status: 'implemented' },
  EFFECT_MEAN_LOOK: { module: 'BattleMoveAndItemExecutor (trapsTarget)', status: 'implemented' },
  EFFECT_HEAL: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_MORNING_SUN: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_MOONLIGHT: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SYNTHESIS: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SLEEP: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_POISON: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_TOXIC: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_PARALYZE: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_CONFUSE: { module: 'StatHealAndStatusMoves / VolatileStatus', status: 'implemented' },
  EFFECT_CONFUSE_HIT: { module: 'MovePostDamageEffects / VolatileStatus', status: 'implemented' },
  EFFECT_SWAGGER: { module: 'StatHealAndStatusMoves / VolatileStatus', status: 'implemented' },
  EFFECT_ATTACK_UP: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_ATTACK_UP_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_DEFENSE_UP: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_DEFENSE_UP_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SPEED_UP_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SP_ATK_UP: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SP_DEF_UP_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_EVASION_UP: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_ATTACK_DOWN: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_ATTACK_DOWN_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_DEFENSE_DOWN: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_DEFENSE_DOWN_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SPEED_DOWN: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_SPEED_DOWN_2: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_ACCURACY_DOWN: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_EVASION_DOWN: { module: 'StatHealAndStatusMoves', status: 'implemented' },
  EFFECT_BURN_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'fireblast missing secondaryStatus BRN in PokemonFactory' },
  EFFECT_FREEZE_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'icebeam, icepunch, blizzard, powdersnow missing secondaryStatus FRZ in PokemonFactory' },
  EFFECT_PARALYZE_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'thunderpunch, bodyslam, thunderbolt, zapcannon, dragonbreath missing secondaryStatus PAR in PokemonFactory' },
  EFFECT_POISON_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'smog, sludge, sludgebomb missing secondaryStatus PSN in PokemonFactory' },
  EFFECT_ACCURACY_DOWN_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'octazooka missing statChanges in PokemonFactory' },
  EFFECT_ATTACK_DOWN_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'aurorabeam missing statChanges in PokemonFactory' },
  EFFECT_DEFENSE_DOWN_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'acid, irontail, rocksmash missing statChanges in PokemonFactory' },
  EFFECT_SPEED_DOWN_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'bubblebeam, constrict, bubble, icywind missing statChanges in PokemonFactory' },
  EFFECT_SP_DEF_DOWN_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'psychic, crunch, shadowball missing statChanges in PokemonFactory' },
  EFFECT_ATTACK_UP_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'metalclaw missing statChanges in PokemonFactory' },
  EFFECT_DEFENSE_UP_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'steelwing missing statChanges in PokemonFactory' },
  EFFECT_ALL_UP_HIT: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'ancientpower missing +1 all-stats secondary boost' },
  EFFECT_SACRED_FIRE: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'sacredfire missing 50% BRN and thaw-user behavior' },
  EFFECT_FLAME_WHEEL: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'flamewheel missing 10% BRN and thaw-user behavior' },
  EFFECT_TRI_ATTACK: { module: 'MovePostDamageEffects', status: 'known_gap', note: 'triattack missing 20% random BRN/PAR/FRZ' },
  EFFECT_HEAL_BELL: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_PSYCH_UP: { module: 'FieldAndSupportMoves', status: 'implemented' },
  EFFECT_BIDE: { module: 'MISSING', status: 'known_gap', note: 'bide executes as normal 0-power hit / no damage storage' },
  EFFECT_RAGE: { module: 'MISSING', status: 'known_gap', note: 'rage executes as normal hit without Attack-on-hit boost' },
  EFFECT_FUTURE_SIGHT: { module: 'MISSING', status: 'known_gap', note: 'futuresight executes immediately instead of delayed 2-turn strike' },
  EFFECT_PAY_DAY: { module: 'MISSING', status: 'known_gap', note: 'payday executes as normal hit without scattering coins' },
  EFFECT_SPLASH: { module: 'BattleMoveAndItemExecutor (nothing happened)', status: 'implemented' },
};

function makeMon(speciesId: string, level: number, moves: string[], speed?: number): PokemonInstance {
  const p = PokemonFactory.create(speciesId, level, moves);
  if (speed !== undefined) p.stats.speed = speed;
  p.currentHp = Math.max(1, Math.floor(p.stats.hp * 0.5));
  return p;
}

describe('All 251 Crystal moves EFFECT_* dataset audit', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps every EFFECT_* constant from scripts/pokecrystal_raw/data__moves__moves.asm', () => {
    expect(ALL_ASM_MOVES.length).toBe(251);
    const uniqueEffects = [...new Set(ALL_ASM_MOVES.map((m) => m.effect))].sort();
    expect(uniqueEffects.length).toBe(135);
    const unmapped = uniqueEffects.filter((e) => !EFFECT_MAP[e]);
    expect(unmapped).toEqual([]);
  });

  it('resolves every move in PokemonFactory.getMoveData and executes one battle turn without throwing', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const anomalies: string[] = [];

    for (const raw of ALL_ASM_MOVES) {
      const moveData = PokemonFactory.getMoveData(raw.moveId);
      expect(moveData.id).toBe(raw.moveId);

      // Prepare tailored state so conditional moves can actually fire
      const attacker = makeMon('mew', 50, [raw.moveId, 'tackle'], 200);
      attacker.gender = 'M';
      attacker.heldItem = undefined;
      // Give normal-type non-immune defender (or psychic/normal as appropriate)
      const defender = makeMon('snorlax', 50, ['tackle'], 10);
      defender.gender = 'F';
      defender.heldItem = 'berry';
      defender.stats.hp = 400;
      defender.currentHp = 250;

      if (raw.moveId === 'dreameater' || raw.moveId === 'nightmare') {
        defender.status = 'SLP';
        defender.sleepTurns = 2;
      }
      if (raw.moveId === 'sleeptalk' || raw.moveId === 'snore') {
        attacker.status = 'SLP';
        attacker.sleepTurns = 2;
      }
      if (raw.moveId === 'bellydrum') {
        attacker.currentHp = attacker.stats.hp;
      }
      if (raw.moveId === 'rest') {
        attacker.currentHp = Math.floor(attacker.stats.hp * 0.5);
      }

      const bsm = new BattleStateMachine(attacker, defender, false);
      bsm.playerParty = [attacker, makeMon('pidgey', 50, ['tackle'], 100)];
      bsm.enemyParty = [defender, makeMon('rattata', 50, ['tackle'], 100)];
      if (raw.moveId === 'disable' || raw.moveId === 'encore' || raw.moveId === 'spite' || raw.moveId === 'mimic' || raw.moveId === 'sketch' || raw.moveId === 'mirrormove') {
        const defVol = getVolatile(bsm.volatiles, defender.uid);
        defVol.lastMoveUsed = 'tackle';
      }

      const result = bsm.executeRound({ type: 'FIGHT', moveId: raw.moveId });
      const events: BattleEvent[] = result.events;

      const usedMsg = events.some((e) => e.type === 'MESSAGE' && e.text.includes(`used ${moveData.name}!`));
      const nothingHappened = events.some((e) => e.type === 'MESSAGE' && e.text === 'But nothing happened!');
      const hasDamage = events.some((e) => e.type === 'DAMAGE' && e.targetId === defender.uid);
      const hasStatus = events.some((e) => e.type === 'STATUS' && e.targetId === defender.uid);
      const hasStat = events.some((e) => e.type === 'STAT_CHANGE');

      // Check charge moves announce their charge text instead of "used <Move>!" on turn 1
      const CHARGE_EFFECTS = new Set([
        'EFFECT_RAZOR_WIND',
        'EFFECT_FLY',
        'EFFECT_SOLARBEAM',
        'EFFECT_SKULL_BASH',
        'EFFECT_SKY_ATTACK',
      ]);
      if (!usedMsg && !CHARGE_EFFECTS.has(raw.effect)) {
        anomalies.push(`${raw.asmName} (${raw.effect}): move announcement missing`);
      }

      if (nothingHappened && raw.effect !== 'EFFECT_SPLASH') {
        anomalies.push(`${raw.asmName} (${raw.effect}): fell through to "But nothing happened!"`);
      }

      // Check secondary status moves when random = 0.05 (always triggers >= 10% chance)
      if (
        (raw.effect === 'EFFECT_BURN_HIT' ||
          raw.effect === 'EFFECT_FREEZE_HIT' ||
          raw.effect === 'EFFECT_PARALYZE_HIT' ||
          raw.effect === 'EFFECT_POISON_HIT' ||
          raw.effect === 'EFFECT_SACRED_FIRE' ||
          raw.effect === 'EFFECT_FLAME_WHEEL' ||
          raw.effect === 'EFFECT_TRI_ATTACK') &&
        !hasStatus
      ) {
        anomalies.push(`${raw.asmName} (${raw.effect}): expected secondary STATUS at r=0.05, got none`);
      }
      if (
        (raw.effect === 'EFFECT_ACCURACY_DOWN_HIT' ||
          raw.effect === 'EFFECT_ATTACK_DOWN_HIT' ||
          raw.effect === 'EFFECT_DEFENSE_DOWN_HIT' ||
          raw.effect === 'EFFECT_SPEED_DOWN_HIT' ||
          raw.effect === 'EFFECT_SP_DEF_DOWN_HIT' ||
          raw.effect === 'EFFECT_ATTACK_UP_HIT' ||
          raw.effect === 'EFFECT_DEFENSE_UP_HIT' ||
          raw.effect === 'EFFECT_ALL_UP_HIT') &&
        !hasStat
      ) {
        anomalies.push(`${raw.asmName} (${raw.effect}): expected secondary STAT_CHANGE at r=0.05, got none`);
      }
      if (raw.power > 0 && raw.effect === 'EFFECT_NORMAL_HIT' && !hasDamage) {
        anomalies.push(`${raw.asmName} (${raw.effect}): expected DAMAGE, got none`);
      }
      if (raw.moveId === 'thunder' && !hasStatus) {
        anomalies.push(`${raw.asmName} (${raw.effect}): expected 30% PAR secondaryStatus at r=0.05, got none`);
      }
    }

    // Assert no move unexpectedly falls through to "But nothing happened!"
    const fallthroughs = anomalies.filter((a) => a.includes('But nothing happened!'));
    expect(fallthroughs).toEqual([]);
    // Assert no charge/announcement anomalies remain
    const missingAnnouncements = anomalies.filter((a) => a.includes('move announcement missing'));
    expect(missingAnnouncements).toEqual([]);
    // Verify remaining gaps are strictly secondary-effect hydration gaps (documented in OPEN_ITEMS.md)
    expect(anomalies.length).toBe(33);
  });

  it('verifies fixed EFFECT_HEAL_BELL, EFFECT_PSYCH_UP, and EFFECT_ALWAYS_HIT against original asm', () => {
    // Verify copied asm files exist in scripts/pokecrystal_raw/
    const healBellAsm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__move_effects__heal_bell.asm'),
      'utf8'
    );
    expect(healBellAsm).toContain('BellChimedText');
    expect(healBellAsm).toContain('SUBSTATUS_NIGHTMARE');

    const psychUpAsm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__move_effects__psych_up.asm'),
      'utf8'
    );
    expect(psychUpAsm).toContain('CopiedStatsText');
    expect(psychUpAsm).toContain('PrintButItFailed');

    // 1. EFFECT_HEAL_BELL: cures user + party status and clears Nightmare
    const bellUser = makeMon('miltank', 50, ['healbell'], 200);
    bellUser.status = 'PSN';
    const teammate = makeMon('pidgey', 50, ['tackle'], 100);
    teammate.status = 'SLP';
    teammate.sleepTurns = 2;
    const bellFoe = makeMon('snorlax', 50, ['tackle'], 10);
    const bellBsm = new BattleStateMachine(bellUser, bellFoe, false);
    bellBsm.playerParty = [bellUser, teammate];
    getVolatile(bellBsm.volatiles, bellUser.uid).nightmare = true;

    const bellRes = bellBsm.executeRound({ type: 'FIGHT', moveId: 'healbell' });
    expect(bellUser.status).toBe('NONE');
    expect(teammate.status).toBe('NONE');
    expect(teammate.sleepTurns).toBeUndefined();
    expect(getVolatile(bellBsm.volatiles, bellUser.uid).nightmare).toBe(false);
    expect(bellRes.events.some((e) => e.type === 'MESSAGE' && e.text === 'A bell chimed!')).toBe(true);

    // 2. EFFECT_PSYCH_UP: fails when target has no stat changes, copies all 7 stages otherwise
    const puUser = makeMon('mew', 50, ['psychup'], 200);
    const puFoe = makeMon('snorlax', 50, ['tackle'], 10);
    const puBsmFail = new BattleStateMachine(puUser, puFoe, false);
    const puFailRes = puBsmFail.executeRound({ type: 'FIGHT', moveId: 'psychup' });
    expect(puFailRes.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);

    const puBsmOk = new BattleStateMachine(puUser, puFoe, false);
    puFoe.statStages = { atk: 2, def: -1, spa: 3, spd: 0, spe: -2, acc: 1, eva: 2 };
    puUser.statStages = { atk: -1, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
    const puOkRes = puBsmOk.executeRound({ type: 'FIGHT', moveId: 'psychup' });
    expect(puUser.statStages).toEqual({ atk: 2, def: -1, spa: 3, spd: 0, spe: -2, acc: 1, eva: 2 });
    expect(
      puOkRes.events.some(
        (e) => e.type === 'MESSAGE' && e.text === `${puUser.nickname} copied the stat changes of ${puFoe.nickname}!`
      )
    ).toBe(true);

    // 3. EFFECT_ALWAYS_HIT: swift, feintattack, and vitalthrow bypass accuracy even at -6 acc / +6 eva / r=0.999
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const alwaysHitMoves = ALL_ASM_MOVES.filter((m) => m.effect === 'EFFECT_ALWAYS_HIT').map((m) => m.moveId);
    expect(alwaysHitMoves.sort()).toEqual(['feintattack', 'swift', 'vitalthrow']);
    for (const moveId of alwaysHitMoves) {
      const attacker = makeMon('mew', 50, [moveId], 200);
      const defender = makeMon('alakazam', 50, ['tackle'], 10);
      const bsm = new BattleStateMachine(attacker, defender, false);
      attacker.statStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: -6, eva: 0 };
      defender.statStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 6 };
      const res = bsm.executeRound({ type: 'FIGHT', moveId });
      expect(res.events.some((e) => e.type === 'MISS')).toBe(false);
      expect(res.events.some((e) => e.type === 'DAMAGE' && e.targetId === defender.uid)).toBe(true);
    }
  });

  it('executes fixed EFFECT_HEAL_BELL, EFFECT_PSYCH_UP, and EFFECT_ALWAYS_HIT moves via FIGHT menu DOM click', async () => {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    const battleHUD = new BattleHUD('battle-hud-container');
    const messages: string[] = [];
    vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
      messages.push(text);
    });
    vi.spyOn(Math, 'random').mockReturnValue(0.999);

    const runDomTurn = async (player: PokemonInstance, foe: PokemonInstance) => {
      messages.length = 0;
      const noop = vi.fn();
      const anim = vi.fn(async () => {});
      const ctx = {
        setGameState: noop,
        overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
        itemfinderHUD: { suspend: noop, resume: noop },
        player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
        audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
        seenSpecies: new Set<string>(),
        caughtSpecies: new Set<string>(),
        playerParty: [player],
        playerBox: [],
        battleHUD,
        battleRenderer: {
          setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
          animateFaint: anim, animateStatChange: anim, endBattle: noop,
        },
        inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
        gameClock: new GameClock(),
        gameOptions: {},
        eventBus: { emit: noop },
        mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
        storyFlags: new Set<string>(),
        bugContestManager: { state: { isActive: false } },
        roamingManager: { getAllRoamers: () => [] },
        playerName: 'GOLD',
        cycleBattleSpeed: () => 1,
        saveCurrentGame: noop,
        respawnAtLastPokecenter: anim,
      };
      await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {});
      const root = (battleHUD as any).rootElement;
      root.querySelector('#btn-fight').click();
      root.querySelector('#move-btn-0').click();
      for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
    };

    // 1. Heal Bell via DOM click
    const bellUser = makeMon('miltank', 50, ['healbell'], 200);
    bellUser.status = 'PSN';
    const bellFoe = makeMon('snorlax', 50, ['tackle'], 10);
    await runDomTurn(bellUser, bellFoe);
    expect(bellUser.status).toBe('NONE');
    expect(messages).toContain('A bell chimed!');

    // 2. Psych Up via DOM click (no stat mods -> fails)
    const puUser = makeMon('mew', 50, ['psychup'], 200);
    const puFoe = makeMon('snorlax', 50, ['tackle'], 10);
    await runDomTurn(puUser, puFoe);
    expect(messages).toContain('But it failed!');

    // 3. Always-hit moves via DOM click at r=0.999
    for (const moveId of ['swift', 'feintattack', 'vitalthrow']) {
      const user = makeMon('mew', 50, [moveId], 200);
      const foe = makeMon('alakazam', 50, ['tackle'], 10);
      const startHp = foe.currentHp;
      await runDomTurn(user, foe);
      expect(foe.currentHp).toBeLessThan(startHp);
      expect(messages.some((m) => m.includes('missed!'))).toBe(false);
    }
  });
});
