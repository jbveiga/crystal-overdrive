/**
 * @fileoverview BankOfMom: pure money-saving, deposit/withdraw, and Mom shopping logic.
 * Canonical source:
 * - scripts/pokecrystal_raw/engine__events__mom.asm
 * - scripts/pokecrystal_raw/engine__events__mom_phone.asm
 * - scripts/pokecrystal_raw/engine__phone__scripts__mom.asm
 * - scripts/pokecrystal_raw/data__items__mom_phone.asm
 * - scripts/pokecrystal_raw/data__text__common_1.asm
 * - scripts/pokecrystal_raw/data__phone__text__mom.asm
 * - scripts/pokecrystal_raw/engine__battle__core.asm
 * @sections Flags & Constants, Shop Tables, Dialogue Texts, Bank/Purchase Logic
 * @module core/bankOfMom
 * @layer core
 */

export const MAX_MONEY = 999999;
export const MOM_MONEY_INTERVAL = 2300;

export const MOM_FLAGS = {
  bankActive: 'mom_bank_active',
  savingMoney: 'mom_saving_money',
  firstTimeBanking: 'EVENT_FIRST_TIME_BANKING_WITH_MOM',
  talkedAfterEgg: 'EVENT_TALKED_TO_MOM_AFTER_MYSTERY_EGG_QUEST',
} as const;

const MOM_MONEY_PREFIX = 'mom_money:';
const MOM_ITEM_INDEX_PREFIX = 'mom_item_index:';
const MOM_TRIGGER_BALANCE_PREFIX = 'mom_trigger_balance:';

export interface MomShopEntry {
  trigger: number;
  cost: number;
  kind: 'item' | 'doll';
  itemId: string;
  label: string;
  pocket?: 'items' | 'balls';
  dollFlag?: string;
}

/** MomItems_1 from data__items__mom_phone.asm (random repeat pool every MOM_MONEY_INTERVAL). */
export const MOM_ITEMS_1: readonly MomShopEntry[] = [
  { trigger: 0, cost: 600, kind: 'item', itemId: 'super-potion', label: 'SUPER POTION', pocket: 'items' },
  { trigger: 0, cost: 90, kind: 'item', itemId: 'antidote', label: 'ANTIDOTE', pocket: 'items' },
  { trigger: 0, cost: 180, kind: 'item', itemId: 'poke-ball', label: 'POKé BALL', pocket: 'balls' },
  { trigger: 0, cost: 450, kind: 'item', itemId: 'escape-rope', label: 'ESCAPE ROPE', pocket: 'items' },
  { trigger: 0, cost: 500, kind: 'item', itemId: 'great-ball', label: 'GREAT BALL', pocket: 'balls' },
];

/** MomItems_2 from data__items__mom_phone.asm (sequential milestone purchases). */
export const MOM_ITEMS_2: readonly MomShopEntry[] = [
  { trigger: 900, cost: 600, kind: 'item', itemId: 'super-potion', label: 'SUPER POTION', pocket: 'items' },
  { trigger: 4000, cost: 270, kind: 'item', itemId: 'repel', label: 'REPEL', pocket: 'items' },
  { trigger: 7000, cost: 600, kind: 'item', itemId: 'super-potion', label: 'SUPER POTION', pocket: 'items' },
  { trigger: 10000, cost: 1800, kind: 'doll', itemId: 'charmander-doll', label: 'CHARMANDER DOLL', dollFlag: 'DECO_CHARMANDER_DOLL' },
  { trigger: 15000, cost: 3000, kind: 'item', itemId: 'moon-stone', label: 'MOON STONE', pocket: 'items' },
  { trigger: 19000, cost: 600, kind: 'item', itemId: 'super-potion', label: 'SUPER POTION', pocket: 'items' },
  { trigger: 30000, cost: 4800, kind: 'doll', itemId: 'clefairy-doll', label: 'CLEFAIRY DOLL', dollFlag: 'DECO_CLEFAIRY_DOLL' },
  { trigger: 40000, cost: 900, kind: 'item', itemId: 'hyper-potion', label: 'HYPER POTION', pocket: 'items' },
  { trigger: 50000, cost: 8000, kind: 'doll', itemId: 'pikachu-doll', label: 'PIKACHU DOLL', dollFlag: 'DECO_PIKACHU_DOLL' },
  { trigger: 100000, cost: 22800, kind: 'doll', itemId: 'big-snorlax-doll', label: 'BIG SNORLAX DOLL', dollFlag: 'DECO_BIG_SNORLAX_DOLL' },
];

export const MOM_TEXTS = {
  leaving1: [
    "Wow, that's a cute POKéMON. Where did you get it?",
    "…\nSo, you're leaving on an adventure…",
    "OK! I'll help too. But what can I do for you?",
    "I know! I'll save money for you. On a long journey, money's important.",
    'Do you want me to save your money?',
  ],
  leaving2: ["OK, I'll take care of your money.\n………"],
  leaving3: [
    'Be careful. POKéMON are your friends. You need to work as a team.',
    'Now, go on!',
  ],
  isThisAboutYourMoney: [
    "Hi! Welcome home! You're trying very hard, I see.",
    "I've kept your room tidy.\nOr is this about your money?",
  ],
  whatDoYouWantToDo: ['What do you want to do?'],
  storeMoney: ['How much do you want to save?'],
  takeMoney: ['How much do you want to take?'],
  saveMoney: ['Do you want to save some money?'],
  haventSavedThatMuch: ["You haven't saved that much."],
  notEnoughRoomInWallet: ["You can't take that much."],
  insufficientFundsInWallet: ["You don't have that much."],
  notEnoughRoomInBank: ["You can't save that much."],
  startSavingMoney: (playerName: string) => [
    "OK, I'll save your money. Trust me!",
    `${playerName}, stick with it!`,
  ],
  storedMoney: ["Your money's safe here! Get going!"],
  takenMoney: (playerName: string) => [`${playerName}, don't give up!`],
  justDoWhatYouCan: ['Just do what you can.'],
  sentToMom: 'Sent some to MOM!',
  phonePurchaseItem: (playerName: string) => [
    `Hi, ${playerName}! How are you?`,
    'I found a useful item shopping, so',
    'I bought it with your money. Sorry!',
    "It's in your PC. You'll like it!",
  ],
  phonePurchaseDoll: (playerName: string) => [
    `Hi, ${playerName}! How are you?`,
    'While shopping today, I saw this adorable doll, so',
    'I bought it with your money. Sorry!',
    "It's in your room. You'll love it!",
  ],
} as const;

function readNumericFlag(flags: ReadonlySet<string>, prefix: string): number {
  for (const flag of flags) {
    if (flag.startsWith(prefix)) {
      const parsed = Number.parseInt(flag.slice(prefix.length), 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }
  }
  return 0;
}

function writeNumericFlag(flags: Set<string>, prefix: string, value: number): void {
  for (const flag of Array.from(flags)) {
    if (flag.startsWith(prefix)) {
      flags.delete(flag);
    }
  }
  const clamped = Math.max(0, Math.floor(value));
  if (clamped > 0) {
    flags.add(`${prefix}${clamped}`);
  }
}

export function getMomMoney(flags: ReadonlySet<string>): number {
  return Math.min(MAX_MONEY, readNumericFlag(flags, MOM_MONEY_PREFIX));
}

export function setMomMoney(flags: Set<string>, amount: number): void {
  writeNumericFlag(flags, MOM_MONEY_PREFIX, Math.min(MAX_MONEY, Math.max(0, amount)));
}

export function getMomItemIndex(flags: ReadonlySet<string>): number {
  return readNumericFlag(flags, MOM_ITEM_INDEX_PREFIX);
}

export function setMomItemIndex(flags: Set<string>, idx: number): void {
  writeNumericFlag(flags, MOM_ITEM_INDEX_PREFIX, Math.max(0, idx));
}

export function getMomTriggerBalance(flags: ReadonlySet<string>): number {
  return readNumericFlag(flags, MOM_TRIGGER_BALANCE_PREFIX);
}

export function setMomTriggerBalance(flags: Set<string>, amount: number): void {
  writeNumericFlag(flags, MOM_TRIGGER_BALANCE_PREFIX, Math.max(0, amount));
}

export function isMomBankActive(flags: ReadonlySet<string>): boolean {
  return flags.has(MOM_FLAGS.bankActive);
}

export function isMomSavingMoney(flags: ReadonlySet<string>): boolean {
  return flags.has(MOM_FLAGS.savingMoney);
}

export interface MomTransferResult {
  ok: boolean;
  reason?: 'cancel' | 'insufficient_wallet' | 'bank_full' | 'insufficient_bank' | 'wallet_full';
  newMomMoney: number;
  newWalletMoney: number;
}

export function depositToMom(
  flags: Set<string>,
  walletMoney: number,
  amount: number
): MomTransferResult {
  const momMoney = getMomMoney(flags);
  const amt = Math.floor(amount);
  if (amt <= 0) {
    return { ok: false, reason: 'cancel', newMomMoney: momMoney, newWalletMoney: walletMoney };
  }
  if (amt > walletMoney) {
    return { ok: false, reason: 'insufficient_wallet', newMomMoney: momMoney, newWalletMoney: walletMoney };
  }
  if (momMoney + amt > MAX_MONEY) {
    return { ok: false, reason: 'bank_full', newMomMoney: momMoney, newWalletMoney: walletMoney };
  }
  const newMomMoney = momMoney + amt;
  const newWalletMoney = walletMoney - amt;
  setMomMoney(flags, newMomMoney);
  return { ok: true, newMomMoney, newWalletMoney };
}

export function withdrawFromMom(
  flags: Set<string>,
  walletMoney: number,
  amount: number
): MomTransferResult {
  const momMoney = getMomMoney(flags);
  const amt = Math.floor(amount);
  if (amt <= 0) {
    return { ok: false, reason: 'cancel', newMomMoney: momMoney, newWalletMoney: walletMoney };
  }
  if (amt > momMoney) {
    return { ok: false, reason: 'insufficient_bank', newMomMoney: momMoney, newWalletMoney: walletMoney };
  }
  if (walletMoney + amt > MAX_MONEY) {
    return { ok: false, reason: 'wallet_full', newMomMoney: momMoney, newWalletMoney: walletMoney };
  }
  const newMomMoney = momMoney - amt;
  const newWalletMoney = walletMoney + amt;
  setMomMoney(flags, newMomMoney);
  return { ok: true, newMomMoney, newWalletMoney };
}

/**
 * Matches engine/battle/core.asm:2420-2485 when MOM_SAVING_SOME_MONEY_F is set:
 * 1/4 of battle prize money goes to Mom (if her bank isn't maxed), 3/4 to the wallet.
 */
export function splitBattleRewardForMom(
  reward: number,
  flags: ReadonlySet<string>
): { toMom: number; toWallet: number; sentToMom: boolean } {
  const total = Math.max(0, Math.floor(reward));
  if (!isMomSavingMoney(flags)) {
    return { toMom: 0, toWallet: total, sentToMom: false };
  }
  const currentMom = getMomMoney(flags);
  if (currentMom >= MAX_MONEY) {
    return { toMom: 0, toWallet: total, sentToMom: false };
  }
  const quarter = Math.floor(total / 4);
  if (quarter <= 0) {
    return { toMom: 0, toWallet: total, sentToMom: false };
  }
  const toMom = Math.min(quarter, MAX_MONEY - currentMom);
  const toWallet = total - toMom;
  return { toMom, toWallet, sentToMom: toMom > 0 };
}

export interface MomPurchaseResult {
  entry: MomShopEntry;
  pages: string[];
}

/**
 * Matches engine/events/mom_phone.asm MomTriesToBuySomething.
 * Checks sequential MomItems_2 first; if not eligible, checks MOM_MONEY_INTERVAL multiples for MomItems_1.
 */
export function tryMomBuyItem(
  flags: Set<string>,
  inventory: { items?: Record<string, number | undefined>; balls?: Record<string, number | undefined> },
  playerName: string,
  rng: () => number = Math.random
): MomPurchaseResult | null {
  if (!isMomBankActive(flags)) return null;
  const momMoney = getMomMoney(flags);
  const itemIdx = getMomItemIndex(flags);

  let chosen: MomShopEntry | null = null;
  let fromList1 = false;

  // Check MomItems_2 sequential trigger
  if (itemIdx < MOM_ITEMS_2.length) {
    const candidate = MOM_ITEMS_2[itemIdx];
    if (momMoney >= candidate.trigger) {
      chosen = candidate;
    }
  }

  // Otherwise check MomItems_1 exact interval trigger (CheckBalance_MomItem2 .check_have_2300)
  if (!chosen) {
    let triggerBalance = getMomTriggerBalance(flags);
    let matched = false;
    while (triggerBalance <= momMoney) {
      if (triggerBalance === momMoney) {
        triggerBalance += MOM_MONEY_INTERVAL;
        matched = true;
        break;
      }
      triggerBalance += MOM_MONEY_INTERVAL;
    }
    if (matched) {
      setMomTriggerBalance(flags, triggerBalance);
      const roll = Math.min(MOM_ITEMS_1.length - 1, Math.floor(Math.max(0, rng()) * MOM_ITEMS_1.length));
      chosen = MOM_ITEMS_1[roll];
      fromList1 = true;
    }
  }

  if (!chosen) return null;
  if (momMoney < chosen.cost) return null;

  // Give item or doll (Mom_GiveItemOrDoll)
  if (chosen.kind === 'doll' && chosen.dollFlag) {
    flags.add(chosen.dollFlag);
  } else {
    const pocket =
      chosen.pocket === 'balls'
        ? (inventory.balls ??= {})
        : (inventory.items ??= {});
    const cur = pocket[chosen.itemId] ?? 0;
    if (cur >= 99) return null;
    pocket[chosen.itemId] = cur + 1;
  }

  // Deduct cost and advance sequential index if from MomItems_2
  setMomMoney(flags, momMoney - chosen.cost);
  if (!fromList1) {
    setMomItemIndex(flags, itemIdx + 1);
  }

  const pages =
    chosen.kind === 'doll'
      ? [...MOM_TEXTS.phonePurchaseDoll(playerName)]
      : [...MOM_TEXTS.phonePurchaseItem(playerName)];

  return { entry: chosen, pages };
}
