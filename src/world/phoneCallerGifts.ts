/**
 * @fileoverview phoneCallerGifts: pure data table and selection logic for the 10 original pokecrystal phone gift callers.
 * @module world/phoneCallerGifts
 * @role Defines all 10 phone callers that give items, their flags, weights, and original dialogue
 * @exports PhoneCallerGiftItem, PhoneCallerGiftDef, PHONE_CALLER_GIFTS, getPhoneCallerGiftByNpcId, rollCallerGiftItem, resolvePendingCallerGiftItem
 * @layer world
 * @sections L1-48: Types | L49-290: Caller gift table | L291-330: Lookup & roll helpers
 */

export interface PhoneCallerGiftItem {
  itemId: string;
  label: string;
  pocket: 'items' | 'balls';
  /** Relative selection weight matching original pokecrystal random branches. */
  weight: number;
  /** Original EVENT_*_HAS_* flag set when this specific variant is rolled (Wade & Wilton). */
  eventFlag?: string;
}

export interface PhoneCallerGiftDef {
  id: string;
  npcId: string;
  trainerId: string;
  mapId: string;
  landmark: string;
  speaker: string;
  phoneSpeaker: string;
  phoneFlag: string;
  hasItemFlag: string;
  /** Original EVENT_*_GAVE_* flag: after the first gift, repeat probability lowers from 1/2 to 1/11. */
  gaveOnceFlag?: string;
  /** Original checkpoke gate before the trainer offers their phone number (Beverly: Marill, Derek: Pikachu). */
  requiresSpecies?: string;
  /** Exact dialogue shown when the player talks to Beverly/Derek without the required Pokémon. */
  missingSpeciesPages?: string[];
  /** Probability numerator / denominator of rolling a gift on a caller ring (before gaveOnceFlag). */
  firstGiftChance: number;
  /** Repeat gift chance after gaveOnceFlag is set (when present). */
  repeatGiftChance?: number;
  /**
   * Original quirk (gina/alan/dana/tully/tiffany scripts): before the first gift a missed 1/2 roll falls
   * through to the 1/11 roll, so the first-gift chance is 1/2 + 1/2 * 1/11.
   */
  retryRepeatRollOnMiss?: boolean;
  /**
   * Original "wants to battle" roll made before the gift roll (ENGINE_*_READY_FOR_REMATCH). On a hit the call is
   * a rematch call and no gift is found. Rematch battles are not built (OPEN_ITEMS.md), so a hit rings nothing.
   */
  wantsBattleChance?: number;
  /** Original roll made first (Tiffany's 1/4 "family member / poor Clefairy" call): no gift on a hit. */
  familyCallChance?: number;
  items: PhoneCallerGiftItem[];
  foundItemPages: string[];
  registerPages: string[];
  pickupIntro: string;
}

const RING = '📻 *BEEP! BEEP! Your POKéGEAR is ringing!*';

/**
 * All 10 original Pokémon Crystal phone callers that gift items
 * (verified against .pokecrystal-ref/engine/phone/scripts/*.asm and maps/*.asm).
 */
export const PHONE_CALLER_GIFTS: readonly PhoneCallerGiftDef[] = [
  {
    id: 'beverly',
    npcId: 'pokefan_f_beverly',
    trainerId: 'pokefan_f_beverly',
    mapId: 'national_park',
    landmark: 'NATIONAL PARK',
    speaker: '🎀 POKéFAN BEVERLY',
    phoneSpeaker: '📻 BEVERLY (POKéGEAR)',
    phoneFlag: 'PHONE_POKEFAN_BEVERLY',
    hasItemFlag: 'ENGINE_BEVERLY_HAS_NUGGET',
    requiresSpecies: 'marill',
    missingSpeciesPages: [
      'BEVERLY: My husband got some NUGGETS. Oh, if only you had a cute MARILL like mine, I would give you my phone number!',
    ],
    firstGiftChance: 1 / 4,
    items: [{ itemId: 'nugget', label: 'NUGGET', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      'BEVERLY: My husband got some NUGGETS.',
      "If you'd like, you could have one as thanks for helping me out. I'll be at NATIONAL PARK.",
    ],
    registerPages: [
      'BEVERLY: Your MARILL is adorable! I registered my phone number in your POKéGEAR!',
      "I'll call you if I get something nice.",
    ],
    pickupIntro: 'BEVERLY: Hi! Thanks for coming. Here, take this NUGGET!',
  },
  {
    id: 'jose',
    npcId: 'bird_keeper_jose',
    trainerId: 'bird_keeper_jose',
    mapId: 'route_27',
    landmark: 'ROUTE 27',
    speaker: '🦅 BIRD KEEPER JOSE',
    phoneSpeaker: '📻 JOSE (POKéGEAR)',
    phoneFlag: 'PHONE_BIRDKEEPER_JOSE',
    hasItemFlag: 'ENGINE_JOSE_HAS_STAR_PIECE',
    firstGiftChance: 1 / 3,
    wantsBattleChance: 1 / 3,
    items: [{ itemId: 'star-piece', label: 'STAR PIECE', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      "JOSE: My FARFETCH'D had something pretty in its beak.",
      'Like I promised, you can have it. Catch up to me on ROUTE 27!',
    ],
    registerPages: [
      "JOSE: If my FARFETCH'D finds anything pretty, I'll let you know!",
      'Registered JOSE in your POKéGEAR!',
    ],
    pickupIntro: "JOSE: You made it! Here's what my FARFETCH'D found!",
  },
  {
    id: 'wade',
    npcId: 'bug_catcher_wade',
    trainerId: 'bug_catcher_wade',
    mapId: 'route_31',
    landmark: 'ROUTE 31',
    speaker: '🐞 BUG CATCHER WADE',
    phoneSpeaker: '📻 WADE (POKéGEAR)',
    phoneFlag: 'PHONE_BUG_CATCHER_WADE',
    hasItemFlag: 'ENGINE_WADE_HAS_ITEM',
    firstGiftChance: 1 / 2,
    items: [
      { itemId: 'berry', label: 'BERRY', pocket: 'items', weight: 1, eventFlag: 'EVENT_WADE_HAS_BERRY' },
      { itemId: 'psncureberry', label: 'PSNCUREBERRY', pocket: 'items', weight: 1, eventFlag: 'EVENT_WADE_HAS_PSNCUREBERRY' },
      { itemId: 'przcureberry', label: 'PRZCUREBERRY', pocket: 'items', weight: 1, eventFlag: 'EVENT_WADE_HAS_PRZCUREBERRY' },
      { itemId: 'bitter-berry', label: 'BITTER BERRY', pocket: 'items', weight: 1, eventFlag: 'EVENT_WADE_HAS_BITTER_BERRY' },
    ],
    foundItemPages: [
      RING,
      "WADE: I found all kinds of BERRIES. If you want, I'll share some with you.",
      "I'll be waiting on ROUTE 31.",
    ],
    registerPages: [
      "WADE: I'll call you whenever I find a stash of BERRIES!",
      'Registered WADE in your POKéGEAR!',
    ],
    pickupIntro: 'WADE: Oh, hi! I picked up this for you!',
  },
  {
    id: 'gina',
    npcId: 'picnicker_gina',
    trainerId: 'picnicker_gina',
    mapId: 'route_34',
    landmark: 'ROUTE 34',
    speaker: '👧 PICNICKER GINA',
    phoneSpeaker: '📻 GINA (POKéGEAR)',
    phoneFlag: 'PHONE_PICNICKER_GINA',
    hasItemFlag: 'ENGINE_GINA_HAS_LEAF_STONE',
    gaveOnceFlag: 'EVENT_GINA_GAVE_LEAF_STONE',
    retryRepeatRollOnMiss: true,
    firstGiftChance: 1 / 2,
    repeatGiftChance: 1 / 11,
    items: [{ itemId: 'leaf-stone', label: 'LEAF STONE', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      'GINA: I picked up something nice today. I want you to have it, so I called!',
      "You will come for it, won't you? I'm on ROUTE 34!",
    ],
    registerPages: [
      "GINA: I'll call you if I find anything neat on ROUTE 34!",
      'Registered GINA in your POKéGEAR!',
    ],
    pickupIntro: 'GINA: Oh, you came! Here, I saved this for you!',
  },
  {
    id: 'alan',
    npcId: 'schoolboy_alan',
    trainerId: 'schoolboy_alan',
    mapId: 'route_36',
    landmark: 'ROUTE 36',
    speaker: '👦 SCHOOLBOY ALAN',
    phoneSpeaker: '📻 ALAN (POKéGEAR)',
    phoneFlag: 'PHONE_SCHOOLBOY_ALAN',
    hasItemFlag: 'ENGINE_ALAN_HAS_FIRE_STONE',
    gaveOnceFlag: 'EVENT_ALAN_GAVE_FIRE_STONE',
    retryRepeatRollOnMiss: true,
    wantsBattleChance: 1 / 3,
    firstGiftChance: 1 / 2,
    repeatGiftChance: 1 / 11,
    items: [{ itemId: 'fire-stone', label: 'FIRE STONE', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      'ALAN: Hehehe, I picked up something nice! You can have it!',
      "Why don't you come to ROUTE 36 and pick it up?",
    ],
    registerPages: [
      "ALAN: I'll give you a ring if I find anything cool!",
      'Registered ALAN in your POKéGEAR!',
    ],
    pickupIntro: 'ALAN: Wait, wait! Take this with you!',
  },
  {
    id: 'dana',
    npcId: 'lass_dana',
    trainerId: 'lass_dana',
    mapId: 'route_38',
    landmark: 'ROUTE 38',
    speaker: '🎀 LASS DANA',
    phoneSpeaker: '📻 DANA (POKéGEAR)',
    phoneFlag: 'PHONE_LASS_DANA',
    hasItemFlag: 'ENGINE_DANA_HAS_THUNDERSTONE',
    gaveOnceFlag: 'EVENT_DANA_GAVE_THUNDERSTONE',
    retryRepeatRollOnMiss: true,
    wantsBattleChance: 1 / 3,
    firstGiftChance: 1 / 2,
    repeatGiftChance: 1 / 11,
    items: [{ itemId: 'thunder-stone', label: 'THUNDERSTONE', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      "DANA: You know what? I got a good gift! As I promised, it's yours!",
      "I'm sure you'd like it. Come get it! I'm waiting on ROUTE 38.",
    ],
    registerPages: [
      "DANA: I'll call you when I find a great gift!",
      'Registered DANA in your POKéGEAR!',
    ],
    pickupIntro: 'DANA: Hi! I saved a special gift for you!',
  },
  {
    id: 'derek',
    npcId: 'pokefan_derek',
    trainerId: 'pokefan_derek',
    mapId: 'route_39',
    landmark: 'ROUTE 39',
    speaker: '🧢 POKéFAN DEREK',
    phoneSpeaker: '📻 DEREK (POKéGEAR)',
    phoneFlag: 'PHONE_POKEFANM_DEREK',
    hasItemFlag: 'ENGINE_DEREK_HAS_NUGGET',
    requiresSpecies: 'pikachu',
    missingSpeciesPages: [
      'DEREK: Oh, you should get yourself a PIKACHU! If you show me one, we can swap phone numbers.',
    ],
    firstGiftChance: 1 / 4,
    items: [{ itemId: 'nugget', label: 'NUGGET', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      "DEREK: I'd like you to have a NUGGET. My PIKACHU just loves it.",
      "I'm certain your PIKACHU will love it too! Come see me on ROUTE 39.",
    ],
    registerPages: [
      'DEREK: A fellow PIKACHU fan! Let me give you my phone number!',
      'Registered DEREK in your POKéGEAR!',
    ],
    pickupIntro: "DEREK: Ah, there you are! Here's a NUGGET for you and your PIKACHU!",
  },
  {
    id: 'tully',
    npcId: 'route_42_fisher_tully',
    trainerId: 'fisher_tully',
    mapId: 'route_42',
    landmark: 'ROUTE 42',
    speaker: '🎣 FISHER TULLY',
    phoneSpeaker: '📻 TULLY (POKéGEAR)',
    phoneFlag: 'PHONE_FISHER_TULLY',
    hasItemFlag: 'ENGINE_TULLY_HAS_WATER_STONE',
    gaveOnceFlag: 'EVENT_TULLY_GAVE_WATER_STONE',
    retryRepeatRollOnMiss: true,
    wantsBattleChance: 1 / 3,
    firstGiftChance: 1 / 2,
    repeatGiftChance: 1 / 11,
    items: [{ itemId: 'water-stone', label: 'WATER STONE', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      "TULLY: I picked up a good little thing at the water's edge.",
      "Like I promised, it's yours. I'll be waiting on ROUTE 42!",
    ],
    registerPages: [
      "TULLY: I'll call if I reel in anything interesting on ROUTE 42!",
      'Registered TULLY in your POKéGEAR!',
    ],
    pickupIntro: "TULLY: Oh! Good timing! Here's what I found by the water!",
  },
  {
    id: 'tiffany',
    npcId: 'route_43_lass_4',
    trainerId: 'route_43_tiffany',
    mapId: 'route_43',
    landmark: 'ROUTE 43',
    speaker: '⚔️ TIFFANY',
    phoneSpeaker: '📻 TIFFANY (POKéGEAR)',
    phoneFlag: 'PHONE_PICNICKER_TIFFANY',
    hasItemFlag: 'ENGINE_TIFFANY_HAS_PINK_BOW',
    gaveOnceFlag: 'EVENT_TIFFANY_GAVE_PINK_BOW',
    retryRepeatRollOnMiss: true,
    wantsBattleChance: 1 / 3,
    familyCallChance: 1 / 4,
    firstGiftChance: 1 / 2,
    repeatGiftChance: 1 / 11,
    items: [{ itemId: 'pink-bow', label: 'PINK BOW', pocket: 'items', weight: 1 }],
    foundItemPages: [
      RING,
      'TIFFANY: I bought some PINK BOWS at GOLDENROD DEPT.STORE for my CLEFAIRY.',
      "I got too many, so I'll give you one! Come collect it on ROUTE 43.",
    ],
    registerPages: [
      "TIFFANY: Let's exchange numbers! I'll call if I get extra gifts!",
      'Registered TIFFANY in your POKéGEAR!',
    ],
    pickupIntro: "TIFFANY: Hi! Here's the PINK BOW I promised!",
  },
  {
    id: 'wilton',
    npcId: 'route_44_fisher_0',
    trainerId: 'route_44_wilton',
    mapId: 'route_44',
    landmark: 'ROUTE 44',
    speaker: '⚔️ WILTON',
    phoneSpeaker: '📻 WILTON (POKéGEAR)',
    phoneFlag: 'PHONE_FISHER_WILTON',
    hasItemFlag: 'ENGINE_WILTON_HAS_ITEM',
    wantsBattleChance: 1 / 2,
    firstGiftChance: 1 / 2,
    // Matches engine/phone/scripts/wilton.asm: 1/5 Ultra Ball, 4/5 * 1/3 = 4/15 Great Ball, 8/15 Poke Ball
    items: [
      { itemId: 'ultra-ball', label: 'ULTRA BALL', pocket: 'balls', weight: 3, eventFlag: 'EVENT_WILTON_HAS_ULTRA_BALL' },
      { itemId: 'great-ball', label: 'GREAT BALL', pocket: 'balls', weight: 4, eventFlag: 'EVENT_WILTON_HAS_GREAT_BALL' },
      { itemId: 'poke-ball', label: 'POKé BALL', pocket: 'balls', weight: 8, eventFlag: 'EVENT_WILTON_HAS_POKE_BALL' },
    ],
    foundItemPages: [
      RING,
      'WILTON: I snagged an item while fishing.',
      'Come pick it up on ROUTE 44.',
    ],
    registerPages: [
      "WILTON: I'll ring you if I snag anything good while fishing!",
      'Registered WILTON in your POKéGEAR!',
    ],
    pickupIntro: 'WILTON: Hey there! I fished this up for you!',
  },
];

const CALLER_BY_NPC_ID = new Map<string, PhoneCallerGiftDef>(
  PHONE_CALLER_GIFTS.map((c) => [c.npcId, c])
);

export function getPhoneCallerGiftByNpcId(npcId: string): PhoneCallerGiftDef | undefined {
  return CALLER_BY_NPC_ID.get(npcId);
}

export function getCallerItemClearFlags(caller: PhoneCallerGiftDef): string[] {
  return caller.items.map((item) => item.eventFlag).filter((f): f is string => Boolean(f));
}

export function rollCallerGiftItem(
  caller: PhoneCallerGiftDef,
  rng: () => number = Math.random
): PhoneCallerGiftItem {
  if (caller.items.length === 1) return caller.items[0];
  const totalWeight = caller.items.reduce((sum, item) => sum + item.weight, 0);
  let target = Math.floor(Math.max(0, Math.min(0.999999, rng())) * totalWeight);
  for (const item of caller.items) {
    if (target < item.weight) return item;
    target -= item.weight;
  }
  return caller.items[caller.items.length - 1];
}

export function resolvePendingCallerGiftItem(
  caller: PhoneCallerGiftDef,
  storyFlags: ReadonlySet<string>
): PhoneCallerGiftItem {
  if (caller.items.length === 1) return caller.items[0];
  for (const item of caller.items) {
    if (item.eventFlag && storyFlags.has(item.eventFlag)) {
      return item;
    }
  }
  return caller.items[0];
}
