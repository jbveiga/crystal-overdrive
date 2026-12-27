/**
 * @fileoverview Canonical Pokémon Crystal trainer class AI flags, items, base rewards, and switch rules.
 * @module battle/ai/trainerClassAttributes
 * @layer battle
 * @sections L1-12: Micro-Header | L13-110: Flag Bitmasks & Types | L111-240: 67 Trainer Class Attribute Table
 *
 * Verified against:
 * - scripts/pokecrystal_raw/data__trainers__attributes.asm (all 67 classes)
 * - scripts/pokecrystal_raw/constants__trainer_data_constants.asm
 * - scripts/pokecrystal_raw/constants__trainer_constants.asm
 */

// TRNATTR_AI_MOVE_WEIGHTS bit flags
export const AI_BASIC       = 1 << 0;
export const AI_SETUP       = 1 << 1;
export const AI_TYPES       = 1 << 2;
export const AI_OFFENSIVE   = 1 << 3;
export const AI_SMART       = 1 << 4;
export const AI_OPPORTUNIST = 1 << 5;
export const AI_AGGRESSIVE  = 1 << 6;
export const AI_CAUTIOUS    = 1 << 7;
export const AI_STATUS      = 1 << 8;
export const AI_RISKY       = 1 << 9;
export const NO_AI          = 0;

// TRNATTR_AI_ITEM_SWITCH bit flags
export const SWITCH_OFTEN     = 1 << 0;
export const SWITCH_RARELY    = 1 << 1;
export const SWITCH_SOMETIMES = 1 << 2;
export const ALWAYS_USE       = 1 << 4;
export const UNKNOWN_USE      = 1 << 5;
export const CONTEXT_USE      = 1 << 6;

export type TrainerClassId =
  | 'FALKNER' | 'WHITNEY' | 'BUGSY' | 'MORTY' | 'PRYCE' | 'JASMINE' | 'CHUCK' | 'CLAIR'
  | 'RIVAL1' | 'POKEMON_PROF' | 'WILL' | 'CAL' | 'BRUNO' | 'KAREN' | 'KOGA' | 'CHAMPION'
  | 'BROCK' | 'MISTY' | 'LT_SURGE' | 'SCIENTIST' | 'ERIKA' | 'YOUNGSTER' | 'SCHOOLBOY'
  | 'BIRD_KEEPER' | 'LASS' | 'JANINE' | 'COOLTRAINERM' | 'COOLTRAINERF' | 'BEAUTY'
  | 'POKEMANIAC' | 'GRUNTM' | 'GENTLEMAN' | 'SKIER' | 'TEACHER' | 'SABRINA' | 'BUG_CATCHER'
  | 'FISHER' | 'SWIMMERM' | 'SWIMMERF' | 'SAILOR' | 'SUPER_NERD' | 'RIVAL2' | 'GUITARIST'
  | 'HIKER' | 'BIKER' | 'BLAINE' | 'BURGLAR' | 'FIREBREATHER' | 'JUGGLER' | 'BLACKBELT_T'
  | 'EXECUTIVEM' | 'PSYCHIC_T' | 'PICNICKER' | 'CAMPER' | 'EXECUTIVEF' | 'SAGE' | 'MEDIUM'
  | 'BOARDER' | 'POKEFANM' | 'KIMONO_GIRL' | 'TWINS' | 'POKEFANF' | 'RED' | 'BLUE'
  | 'OFFICER' | 'GRUNTF' | 'MYSTICALMAN';

export interface TrainerClassAttribute {
  items: [string | null, string | null];
  baseReward: number;
  aiFlags: number;
  itemSwitchFlags: number;
}

const LEADER_AI = AI_BASIC | AI_SETUP | AI_SMART | AI_AGGRESSIVE | AI_CAUTIOUS | AI_STATUS | AI_RISKY;
const EXEC_AI = AI_BASIC | AI_SETUP | AI_TYPES | AI_SMART | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS | AI_RISKY;
const CTX_SOMETIMES = CONTEXT_USE | SWITCH_SOMETIMES;
const CTX_OFTEN = CONTEXT_USE | SWITCH_OFTEN;

export const TRAINER_CLASS_ATTRIBUTES: Readonly<Record<TrainerClassId, TrainerClassAttribute>> = {
  FALKNER:      { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  WHITNEY:      { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BUGSY:        { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  MORTY:        { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  PRYCE:        { items: ['hyper-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  JASMINE:      { items: ['hyper-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  CHUCK:        { items: ['full-heal', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  CLAIR:        { items: ['full-heal', 'hyper-potion'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  RIVAL1:       { items: [null, null], baseReward: 15, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  POKEMON_PROF: { items: [null, null], baseReward: 25, aiFlags: AI_BASIC | AI_AGGRESSIVE | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  WILL:         { items: ['max-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  CAL:          { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BRUNO:        { items: ['max-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  KAREN:        { items: ['full-heal', 'max-potion'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  KOGA:         { items: ['full-heal', 'full-restore'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  CHAMPION:     { items: ['full-heal', 'full-restore'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BROCK:        { items: ['hyper-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  MISTY:        { items: ['full-heal', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  LT_SURGE:     { items: ['hyper-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  SCIENTIST:    { items: [null, null], baseReward: 25, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  ERIKA:        { items: ['hyper-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  YOUNGSTER:    { items: [null, null], baseReward: 4, aiFlags: AI_BASIC | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  SCHOOLBOY:    { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_OFTEN },
  BIRD_KEEPER:  { items: [null, null], baseReward: 6, aiFlags: AI_BASIC | AI_TYPES | AI_OFFENSIVE | AI_OPPORTUNIST | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  LASS:         { items: [null, null], baseReward: 6, aiFlags: AI_BASIC | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_OFTEN },
  JANINE:       { items: ['dire-hit', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  COOLTRAINERM: { items: [null, null], baseReward: 12, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  COOLTRAINERF: { items: [null, null], baseReward: 12, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BEAUTY:       { items: [null, null], baseReward: 22, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  POKEMANIAC:   { items: [null, null], baseReward: 15, aiFlags: AI_BASIC | AI_SETUP | AI_OFFENSIVE | AI_AGGRESSIVE | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  GRUNTM:       { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  GENTLEMAN:    { items: [null, null], baseReward: 18, aiFlags: AI_BASIC | AI_SETUP | AI_AGGRESSIVE | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  SKIER:        { items: [null, null], baseReward: 18, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  TEACHER:      { items: [null, null], baseReward: 18, aiFlags: AI_BASIC | AI_OPPORTUNIST | AI_AGGRESSIVE | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  SABRINA:      { items: ['hyper-potion', null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BUG_CATCHER:  { items: [null, null], baseReward: 4, aiFlags: AI_BASIC | AI_SETUP | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  FISHER:       { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_OFTEN },
  SWIMMERM:     { items: [null, null], baseReward: 2, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_OFFENSIVE | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  SWIMMERF:     { items: [null, null], baseReward: 5, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  SAILOR:       { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_OFFENSIVE | AI_OPPORTUNIST | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  SUPER_NERD:   { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_TYPES | AI_SMART | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  RIVAL2:       { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  GUITARIST:    { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  HIKER:        { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_OFFENSIVE | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  BIKER:        { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_TYPES | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  BLAINE:       { items: ['max-potion', 'full-heal'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BURGLAR:      { items: [null, null], baseReward: 22, aiFlags: AI_BASIC | AI_OFFENSIVE | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  FIREBREATHER: { items: [null, null], baseReward: 12, aiFlags: AI_BASIC | AI_SETUP | AI_OFFENSIVE | AI_OPPORTUNIST | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  JUGGLER:      { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_TYPES | AI_SMART | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  BLACKBELT_T:  { items: [null, null], baseReward: 6, aiFlags: AI_BASIC | AI_OFFENSIVE | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  EXECUTIVEM:   { items: [null, null], baseReward: 18, aiFlags: EXEC_AI, itemSwitchFlags: CTX_SOMETIMES },
  PSYCHIC_T:    { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  PICNICKER:    { items: [null, null], baseReward: 5, aiFlags: AI_BASIC | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  CAMPER:       { items: [null, null], baseReward: 5, aiFlags: AI_BASIC | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  EXECUTIVEF:   { items: [null, null], baseReward: 18, aiFlags: EXEC_AI, itemSwitchFlags: CTX_SOMETIMES },
  SAGE:         { items: [null, null], baseReward: 8, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_CAUTIOUS | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  MEDIUM:       { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_SETUP | AI_TYPES | AI_CAUTIOUS | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  BOARDER:      { items: [null, null], baseReward: 18, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  POKEFANM:     { items: [null, null], baseReward: 20, aiFlags: AI_BASIC | AI_TYPES | AI_SMART | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  KIMONO_GIRL:  { items: [null, null], baseReward: 18, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  TWINS:        { items: [null, null], baseReward: 5, aiFlags: NO_AI, itemSwitchFlags: CTX_OFTEN },
  POKEFANF:     { items: [null, null], baseReward: 20, aiFlags: AI_BASIC | AI_TYPES | AI_SMART | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  RED:          { items: ['full-restore', 'full-restore'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  BLUE:         { items: ['full-restore', 'full-restore'], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
  OFFICER:      { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_STATUS, itemSwitchFlags: CTX_SOMETIMES },
  GRUNTF:       { items: [null, null], baseReward: 10, aiFlags: AI_BASIC | AI_TYPES | AI_OPPORTUNIST | AI_CAUTIOUS | AI_STATUS | AI_RISKY, itemSwitchFlags: CTX_SOMETIMES },
  MYSTICALMAN:  { items: [null, null], baseReward: 25, aiFlags: LEADER_AI, itemSwitchFlags: CTX_SOMETIMES },
};

export const ALL_TRAINER_CLASS_IDS = Object.keys(TRAINER_CLASS_ATTRIBUTES) as TrainerClassId[];

export interface ResolveTrainerClassOptions {
  trainerClass?: string;
  trainerName?: string;
  trainerId?: string;
  isGymLeader?: boolean;
  inBattleTower?: boolean;
}

const NAME_PATTERNS: Array<[RegExp, TrainerClassId]> = [
  [/\bfalkner\b/i, 'FALKNER'],
  [/\bwhitney\b/i, 'WHITNEY'],
  [/\bbugsy\b/i, 'BUGSY'],
  [/\bmorty\b/i, 'MORTY'],
  [/\bpryce\b/i, 'PRYCE'],
  [/\bjasmine\b/i, 'JASMINE'],
  [/\bchuck\b/i, 'CHUCK'],
  [/\bclair\b/i, 'CLAIR'],
  [/\bwill\b/i, 'WILL'],
  [/\bbruno\b/i, 'BRUNO'],
  [/\bkaren\b/i, 'KAREN'],
  [/\bkoga\b/i, 'KOGA'],
  [/\blance\b|champion/i, 'CHAMPION'],
  [/\bbrock\b/i, 'BROCK'],
  [/\bmisty\b/i, 'MISTY'],
  [/lt\.?\s*surge|\bsurge\b/i, 'LT_SURGE'],
  [/\berika\b/i, 'ERIKA'],
  [/\bjanine\b/i, 'JANINE'],
  [/\bsabrina\b/i, 'SABRINA'],
  [/\bblaine\b/i, 'BLAINE'],
  [/\bred\b/i, 'RED'],
  [/\bblue\b/i, 'BLUE'],
  [/\beusine\b|mysticalman/i, 'MYSTICALMAN'],
  [/\bexecutive\s*ariana\b|executivef/i, 'EXECUTIVEF'],
  [/\bexecutive\b|executivem|archer|proton|petrel|giovanni/i, 'EXECUTIVEM'],
  [/\brival2\b/i, 'RIVAL2'],
  [/\brival\b/i, 'RIVAL1'],
  [/\bcal\b/i, 'CAL'],
  [/\bpokemon[\s_]*prof\b|\boak\b|\belm\b/i, 'POKEMON_PROF'],
  [/\bcooltrainer\s*f\b|\bcooltrainerf\b/i, 'COOLTRAINERF'],
  [/\bace[\s_]*trainer\b|\bcooltrainer/i, 'COOLTRAINERM'],
  [/\bbird[\s_]*keeper\b/i, 'BIRD_KEEPER'],
  [/\bbug[\s_]*catcher\b/i, 'BUG_CATCHER'],
  [/\bsuper[\s_]*nerd\b/i, 'SUPER_NERD'],
  [/\bblackbelt\b|black\s*belt/i, 'BLACKBELT_T'],
  [/\bkimono[\s_]*girl\b/i, 'KIMONO_GIRL'],
  [/\bpok[eé]fan\s*f\b|\bpok[eé]fanf\b/i, 'POKEFANF'],
  [/\bpok[eé]fan\s*m\b|\bpok[eé]fanm\b|\bpok[eé]fan\b/i, 'POKEFANM'],
  [/\bswimmer\s*f\b|\bswimmerf\b/i, 'SWIMMERF'],
  [/\bswimmer\b/i, 'SWIMMERM'],
  [/\bgrunt\s*f\b|\bgruntf\b/i, 'GRUNTF'],
  [/\bgrunt\b|rocket/i, 'GRUNTM'],
  [/\bscientist\b/i, 'SCIENTIST'],
  [/\byoungster\b/i, 'YOUNGSTER'],
  [/\bschoolboy\b/i, 'SCHOOLBOY'],
  [/\blass\b/i, 'LASS'],
  [/\bbeauty\b/i, 'BEAUTY'],
  [/\bpok[eé]maniac\b/i, 'POKEMANIAC'],
  [/\bgentleman\b/i, 'GENTLEMAN'],
  [/\bskier\b/i, 'SKIER'],
  [/\bteacher\b/i, 'TEACHER'],
  [/\bfisher\b/i, 'FISHER'],
  [/\bsailor\b/i, 'SAILOR'],
  [/\bguitarist\b/i, 'GUITARIST'],
  [/\bhiker\b/i, 'HIKER'],
  [/\bbiker\b/i, 'BIKER'],
  [/\bburglar\b/i, 'BURGLAR'],
  [/\bfirebreather\b/i, 'FIREBREATHER'],
  [/\bjuggler\b/i, 'JUGGLER'],
  [/\bpsychic\b/i, 'PSYCHIC_T'],
  [/\bpicnicker\b/i, 'PICNICKER'],
  [/\bcamper\b/i, 'CAMPER'],
  [/\bsage\b|\belder\b/i, 'SAGE'],
  [/\bmedium\b/i, 'MEDIUM'],
  [/\bboarder\b/i, 'BOARDER'],
  [/\btwins\b/i, 'TWINS'],
  [/\bofficer\b/i, 'OFFICER'],
];

/**
 * Resolves the canonical Pokémon Crystal trainer class from battle options.
 * Battle Tower battles always use FALKNER's AI attributes (move.asm:69, items.asm:25).
 */
export function resolveTrainerClass(opts: ResolveTrainerClassOptions): TrainerClassId | null {
  if (opts.inBattleTower) {
    return 'FALKNER';
  }
  if (opts.trainerClass) {
    const normalized = opts.trainerClass.toUpperCase().replace(/[\s-]+/g, '_') as TrainerClassId;
    if (normalized in TRAINER_CLASS_ATTRIBUTES) {
      return normalized;
    }
  }
  const sources = [opts.trainerName, opts.trainerId].filter(Boolean) as string[];
  for (const src of sources) {
    for (const [pattern, classId] of NAME_PATTERNS) {
      if (pattern.test(src)) {
        return classId;
      }
    }
  }
  if (opts.isGymLeader) {
    return 'FALKNER';
  }
  return null;
}

export function getTrainerClassAttributes(classId: TrainerClassId): TrainerClassAttribute {
  return TRAINER_CLASS_ATTRIBUTES[classId];
}
