/**
 * @fileoverview Canonical Pokémon Crystal AI data tables and move-to-effect classifier.
 * @module battle/ai/aiDataTables
 * @layer battle
 *
 * Verified against scripts/pokecrystal_raw/data__battle__ai__*.asm
 */

// data/battle/ai/status_only_effects.asm
export const STATUS_ONLY_EFFECTS = new Set([
  'EFFECT_SLEEP',
  'EFFECT_TOXIC',
  'EFFECT_POISON',
  'EFFECT_PARALYZE',
]);

// data/battle/ai/stall_moves.asm
export const STALL_MOVES = new Set([
  'swordsdance', 'tailwhip', 'leer', 'growl', 'disable', 'mist', 'counter',
  'leechseed', 'growth', 'stringshot', 'meditate', 'agility', 'rage', 'mimic',
  'screech', 'harden', 'withdraw', 'defensecurl', 'barrier', 'lightscreen',
  'haze', 'reflect', 'focusenergy', 'bide', 'amnesia', 'transform', 'splash',
  'acidarmor', 'sharpen', 'conversion', 'substitute', 'flamewheel',
]);

// data/battle/ai/reckless_moves.asm
export const RECKLESS_EFFECTS = new Set([
  'EFFECT_SELFDESTRUCT',
  'EFFECT_RAMPAGE',
  'EFFECT_MULTI_HIT',
  'EFFECT_DOUBLE_HIT',
]);

// data/battle/ai/constant_damage_effects.asm
export const CONSTANT_DAMAGE_EFFECTS = new Set([
  'EFFECT_SUPER_FANG',
  'EFFECT_STATIC_DAMAGE',
  'EFFECT_LEVEL_DAMAGE',
  'EFFECT_PSYWAVE',
]);

// data/battle/ai/residual_moves.asm
export const RESIDUAL_MOVES = new Set([
  'mist', 'leechseed', 'poisonpowder', 'stunspore', 'thunderwave',
  'focusenergy', 'bide', 'poisongas', 'transform', 'conversion',
  'substitute', 'spikes',
]);

// data/battle/ai/risky_effects.asm
export const RISKY_EFFECTS = new Set([
  'EFFECT_SELFDESTRUCT',
  'EFFECT_OHKO',
]);

// data/battle/ai/encore_moves.asm
export const ENCORE_MOVES = new Set([
  'swordsdance', 'whirlwind', 'leer', 'roar', 'disable', 'mist', 'leechseed',
  'growth', 'poisonpowder', 'stringshot', 'meditate', 'agility', 'teleport',
  'screech', 'haze', 'focusenergy', 'dreameater', 'poisongas', 'splash',
  'sharpen', 'conversion', 'superfang', 'substitute', 'triplekick', 'spiderweb',
  'mindreader', 'flamewheel', 'aeroblast', 'cottonspore', 'powdersnow',
]);

// data/battle/ai/rain_dance_moves.asm
export const RAIN_DANCE_MOVES = new Set([
  'watergun', 'hydropump', 'surf', 'bubblebeam', 'thunder', 'waterfall',
  'clamp', 'bubble', 'crabhammer', 'octazooka', 'whirlpool',
]);

// data/battle/ai/sunny_day_moves.asm
// Note: matches pokecrystal's table verbatim (excludes solarbeam/flamewheel/moonlight).
export const SUNNY_DAY_MOVES = new Set([
  'firepunch', 'ember', 'flamethrower', 'firespin', 'fireblast',
  'sacredfire', 'morningsun', 'synthesis',
]);

// data/battle/ai/useful_moves.asm
export const USEFUL_MOVES = new Set([
  'doubleedge', 'sing', 'flamethrower', 'hydropump', 'surf', 'icebeam',
  'blizzard', 'hyperbeam', 'sleeppowder', 'thunderbolt', 'thunder',
  'earthquake', 'toxic', 'psychic', 'hypnosis', 'recover', 'fireblast',
  'softboiled', 'superfang',
]);

export const STAT_UP_EFFECTS = new Set([
  'EFFECT_ATTACK_UP', 'EFFECT_DEFENSE_UP', 'EFFECT_SPEED_UP',
  'EFFECT_SP_ATK_UP', 'EFFECT_SP_DEF_UP', 'EFFECT_ACCURACY_UP', 'EFFECT_EVASION_UP',
  'EFFECT_ATTACK_UP_2', 'EFFECT_DEFENSE_UP_2', 'EFFECT_SPEED_UP_2',
  'EFFECT_SP_ATK_UP_2', 'EFFECT_SP_DEF_UP_2', 'EFFECT_ACCURACY_UP_2', 'EFFECT_EVASION_UP_2',
]);

export const STAT_DOWN_EFFECTS = new Set([
  'EFFECT_ATTACK_DOWN', 'EFFECT_DEFENSE_DOWN', 'EFFECT_SPEED_DOWN',
  'EFFECT_SP_ATK_DOWN', 'EFFECT_SP_DEF_DOWN', 'EFFECT_ACCURACY_DOWN', 'EFFECT_EVASION_DOWN',
  'EFFECT_ATTACK_DOWN_2', 'EFFECT_DEFENSE_DOWN_2', 'EFFECT_SPEED_DOWN_2',
  'EFFECT_SP_ATK_DOWN_2', 'EFFECT_SP_DEF_DOWN_2', 'EFFECT_ACCURACY_DOWN_2', 'EFFECT_EVASION_DOWN_2',
]);

const MOVE_TO_AI_EFFECT: Readonly<Record<string, string>> = {
  // Sleep / Poison / Toxic / Paralyze / Confuse
  sing: 'EFFECT_SLEEP', sleeppowder: 'EFFECT_SLEEP', hypnosis: 'EFFECT_SLEEP',
  lovelykiss: 'EFFECT_SLEEP', spore: 'EFFECT_SLEEP',
  toxic: 'EFFECT_TOXIC',
  poisonpowder: 'EFFECT_POISON', poisongas: 'EFFECT_POISON',
  stunspore: 'EFFECT_PARALYZE', thunderwave: 'EFFECT_PARALYZE', glare: 'EFFECT_PARALYZE',
  supersonic: 'EFFECT_CONFUSE', confuseray: 'EFFECT_CONFUSE', sweetkiss: 'EFFECT_CONFUSE',
  swagger: 'EFFECT_SWAGGER',

  // Stat-up / Stat-down
  meditate: 'EFFECT_ATTACK_UP', sharpen: 'EFFECT_ATTACK_UP',
  harden: 'EFFECT_DEFENSE_UP', withdraw: 'EFFECT_DEFENSE_UP', defensecurl: 'EFFECT_DEFENSE_UP',
  growth: 'EFFECT_SP_ATK_UP',
  doubleteam: 'EFFECT_EVASION_UP', minimize: 'EFFECT_EVASION_UP',
  swordsdance: 'EFFECT_ATTACK_UP_2',
  barrier: 'EFFECT_DEFENSE_UP_2', acidarmor: 'EFFECT_DEFENSE_UP_2',
  agility: 'EFFECT_SPEED_UP_2',
  amnesia: 'EFFECT_SP_DEF_UP_2',

  growl: 'EFFECT_ATTACK_DOWN', charm: 'EFFECT_ATTACK_DOWN_2',
  tailwhip: 'EFFECT_DEFENSE_DOWN', leer: 'EFFECT_DEFENSE_DOWN', screech: 'EFFECT_DEFENSE_DOWN_2',
  stringshot: 'EFFECT_SPEED_DOWN', cottonspore: 'EFFECT_SPEED_DOWN_2',
  sandattack: 'EFFECT_ACCURACY_DOWN', smokescreen: 'EFFECT_ACCURACY_DOWN',
  kinesis: 'EFFECT_ACCURACY_DOWN', flash: 'EFFECT_ACCURACY_DOWN',
  sweetscent: 'EFFECT_EVASION_DOWN',

  // Redundant / Field / Support
  dreameater: 'EFFECT_DREAM_EATER',
  recover: 'EFFECT_HEAL', softboiled: 'EFFECT_HEAL', milkdrink: 'EFFECT_HEAL', rest: 'EFFECT_HEAL',
  morningsun: 'EFFECT_MORNING_SUN', synthesis: 'EFFECT_SYNTHESIS', moonlight: 'EFFECT_MOONLIGHT',
  lightscreen: 'EFFECT_LIGHT_SCREEN', reflect: 'EFFECT_REFLECT',
  safeguard: 'EFFECT_SAFEGUARD', mist: 'EFFECT_MIST', focusenergy: 'EFFECT_FOCUS_ENERGY',
  transform: 'EFFECT_TRANSFORM', substitute: 'EFFECT_SUBSTITUTE', leechseed: 'EFFECT_LEECH_SEED',
  disable: 'EFFECT_DISABLE', encore: 'EFFECT_ENCORE',
  snore: 'EFFECT_SNORE', sleeptalk: 'EFFECT_SLEEP_TALK',
  meanlook: 'EFFECT_MEAN_LOOK', spiderweb: 'EFFECT_MEAN_LOOK',
  nightmare: 'EFFECT_NIGHTMARE', spikes: 'EFFECT_SPIKES',
  foresight: 'EFFECT_FORESIGHT', perishsong: 'EFFECT_PERISH_SONG',
  sandstorm: 'EFFECT_SANDSTORM', raindance: 'EFFECT_RAIN_DANCE', sunnyday: 'EFFECT_SUNNY_DAY',
  attract: 'EFFECT_ATTRACT', teleport: 'EFFECT_TELEPORT', futuresight: 'EFFECT_FUTURE_SIGHT',
  haze: 'EFFECT_RESET_STATS', healbell: 'EFFECT_HEAL_BELL',
  protect: 'EFFECT_PROTECT', detect: 'EFFECT_PROTECT', endure: 'EFFECT_ENDURE',
  batonpass: 'EFFECT_BATON_PASS', rapidspin: 'EFFECT_RAPID_SPIN',
  painsplit: 'EFFECT_PAIN_SPLIT', curse: 'EFFECT_CURSE', destinybond: 'EFFECT_DESTINY_BOND',
  bellydrum: 'EFFECT_BELLY_DRUM', psychup: 'EFFECT_PSYCH_UP',
  lockon: 'EFFECT_LOCK_ON', mindreader: 'EFFECT_LOCK_ON',
  mirrormove: 'EFFECT_MIRROR_MOVE', mimic: 'EFFECT_MIMIC',
  conversion2: 'EFFECT_CONVERSION2', spite: 'EFFECT_SPITE',

  // Damaging special effects
  absorb: 'EFFECT_LEECH_HIT', megadrain: 'EFFECT_LEECH_HIT',
  gigadrain: 'EFFECT_LEECH_HIT', leechlife: 'EFFECT_LEECH_HIT',
  selfdestruct: 'EFFECT_SELFDESTRUCT', explosion: 'EFFECT_SELFDESTRUCT',
  swift: 'EFFECT_ALWAYS_HIT', feintattack: 'EFFECT_ALWAYS_HIT', vitalthrow: 'EFFECT_ALWAYS_HIT',
  bide: 'EFFECT_BIDE',
  roar: 'EFFECT_FORCE_SWITCH', whirlwind: 'EFFECT_FORCE_SWITCH',
  guillotine: 'EFFECT_OHKO', horndrill: 'EFFECT_OHKO', fissure: 'EFFECT_OHKO',
  superfang: 'EFFECT_SUPER_FANG',
  dragonrage: 'EFFECT_STATIC_DAMAGE', sonicboom: 'EFFECT_STATIC_DAMAGE',
  seismictoss: 'EFFECT_LEVEL_DAMAGE', nightshade: 'EFFECT_LEVEL_DAMAGE',
  psywave: 'EFFECT_PSYWAVE',
  bind: 'EFFECT_TRAP_TARGET', wrap: 'EFFECT_TRAP_TARGET',
  firespin: 'EFFECT_TRAP_TARGET', clamp: 'EFFECT_TRAP_TARGET', whirlpool: 'EFFECT_TRAP_TARGET',
  icywind: 'EFFECT_SPEED_DOWN_HIT', bubble: 'EFFECT_SPEED_DOWN_HIT',
  hyperbeam: 'EFFECT_HYPER_BEAM', rage: 'EFFECT_RAGE',
  counter: 'EFFECT_COUNTER', mirrorcoat: 'EFFECT_MIRROR_COAT',
  reversal: 'EFFECT_REVERSAL', flail: 'EFFECT_REVERSAL',
  quickattack: 'EFFECT_PRIORITY_HIT', machpunch: 'EFFECT_PRIORITY_HIT', extremespeed: 'EFFECT_PRIORITY_HIT',
  thief: 'EFFECT_THIEF',
  flamewheel: 'EFFECT_FLAME_WHEEL', sacredfire: 'EFFECT_FLAME_WHEEL',
  rollout: 'EFFECT_ROLLOUT', furycutter: 'EFFECT_FURY_CUTTER',
  magnitude: 'EFFECT_MAGNITUDE', pursuit: 'EFFECT_PURSUIT',
  hiddenpower: 'EFFECT_HIDDEN_POWER',
  skullbash: 'EFFECT_SKULL_BASH', solarbeam: 'EFFECT_SOLARBEAM',
  razorwind: 'EFFECT_RAZOR_WIND', fly: 'EFFECT_FLY', dig: 'EFFECT_FLY',
  thunder: 'EFFECT_THUNDER', twister: 'EFFECT_TWISTER',
  earthquake: 'EFFECT_EARTHQUAKE', gust: 'EFFECT_GUST', stomp: 'EFFECT_STOMP',
  outrage: 'EFFECT_RAMPAGE', petaldance: 'EFFECT_RAMPAGE', thrash: 'EFFECT_RAMPAGE',
  doublekick: 'EFFECT_DOUBLE_HIT', bonemerang: 'EFFECT_DOUBLE_HIT', twineedle: 'EFFECT_DOUBLE_HIT',
  doubleslap: 'EFFECT_MULTI_HIT', cometpunch: 'EFFECT_MULTI_HIT', furyattack: 'EFFECT_MULTI_HIT',
  pinmissile: 'EFFECT_MULTI_HIT', spikecannon: 'EFFECT_MULTI_HIT',
  barrage: 'EFFECT_MULTI_HIT', furyswipes: 'EFFECT_MULTI_HIT', bonerush: 'EFFECT_MULTI_HIT',
};

export function getMoveAiEffect(moveId: string): string {
  return MOVE_TO_AI_EFFECT[moveId] ?? 'EFFECT_NORMAL_HIT';
}
