/**
 * @fileoverview GoldenrodUndergroundInteractions domain module implementation.
 * Handles Goldenrod Underground Haircut Brothers, Bitter Herb Shop, and Monday Bargain Merchant.
 * @module world/interactions/GoldenrodUndergroundInteractions
 * @role GoldenrodUndergroundInteractions Component
 * @exports SpecialtyShopItem, BITTER_HERB_SHOP_ITEMS, BARGAIN_SHOP_ITEMS, getGoldenrodUndergroundInteractions
 * @layer world
 * @sections L1-38: Micro-Header & Shop Catalogs | L39-145: Haircut Brothers | L146-278: Herb & Bargain Merchants
 */

import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { applyHaircutFriendship, type HaircutBrother, type HaircutTier } from '../../core/friendship';
import { BattleAudio } from '../../audio/BattleAudio';
import { monName, pickPartyMon } from './partyPicker';

export interface SpecialtyShopItem {
  id: string;
  name: string;
  price: number;
  category: 'MEDICINE' | 'VALUABLE';
  resalePrice?: number;
}

export const BITTER_HERB_SHOP_ITEMS: SpecialtyShopItem[] = [
  { id: 'energypowder', name: 'ENERGYPOWDER', price: 500, category: 'MEDICINE' },
  { id: 'energy_root', name: 'ENERGY ROOT', price: 800, category: 'MEDICINE' },
  { id: 'heal_powder', name: 'HEAL POWDER', price: 450, category: 'MEDICINE' },
  { id: 'revival_herb', name: 'REVIVAL HERB', price: 2800, category: 'MEDICINE' },
];

export const BARGAIN_SHOP_ITEMS: SpecialtyShopItem[] = [
  { id: 'nugget', name: 'NUGGET', price: 4500, resalePrice: 5000, category: 'VALUABLE' },
  { id: 'pearl', name: 'PEARL', price: 650, resalePrice: 700, category: 'VALUABLE' },
  { id: 'big_pearl', name: 'BIG PEARL', price: 3500, resalePrice: 3750, category: 'VALUABLE' },
  { id: 'stardust', name: 'STARDUST', price: 950, resalePrice: 1000, category: 'VALUABLE' },
  { id: 'star_piece', name: 'STAR PIECE', price: 4600, resalePrice: 4900, category: 'VALUABLE' },
];

interface HaircutBrotherSpec {
  brother: HaircutBrother;
  openDays: readonly number[];
  price: number;
  donePages: string[];
  offerPages: string[];
  refusedText: string;
  notEnoughMoneyText: string;
  askWhichMonText: string;
  workingText: string;
  allDoneText: string;
}

const HAIRCUT_BROTHER_SPECS: Record<HaircutBrother, HaircutBrotherSpec> = {
  older: {
    brother: 'older',
    openDays: [2, 4, 6],
    price: 500,
    donePages: ["I do only one haircut a day. I'm done for today."],
    offerPages: [
      'Welcome!',
      'I run the POKéMON SALON!',
      "I'm the older and better of the two HAIRCUT BROTHERS.",
      'I can make your POKéMON beautiful for just ¥500.',
      'Would you like me to do that?',
    ],
    refusedText: "Is that right? That's a shame!",
    notEnoughMoneyText: "You'll need more money than that.",
    askWhichMonText: 'Which POKéMON should I work on?',
    workingText: 'OK! Watch it become beautiful!',
    allDoneText: 'There! All done!',
  },
  younger: {
    brother: 'younger',
    openDays: [0, 3, 5],
    price: 300,
    donePages: ['I can do only one haircut a day.', "Sorry, but I'm all done for today."],
    offerPages: [
      'Welcome to the POKéMON SALON!',
      "I'm the younger and less expensive of the two HAIRCUT BROTHERS.",
      "I'll spiff up your POKéMON for just ¥300.",
      'So? How about it?',
    ],
    refusedText: 'No? How disappointing!',
    notEnoughMoneyText: "You're a little short on funds.",
    askWhichMonText: 'OK, which POKéMON should I do?',
    workingText: "OK! I'll make it look cool!",
    allDoneText: 'There we go! All done!',
  },
};

function haircutResultText(name: string, tier: HaircutTier): string {
  if (tier === 1) return `${name} looks a little happier.`;
  if (tier === 2) return `${name} looks happy.`;
  return `${name} looks delighted!`;
}

function handleHaircutBrother(
  targetNpc: GridEntity,
  ctx: NpcInteractionContext,
  spec: HaircutBrotherSpec
): boolean {
  const speaker = targetNpc.speaker;
  const say = (pages: string[], done?: () => void) => ctx.openDialogue(pages, speaker, done);
  const day = ctx.gameClock?.getDayOfWeek
    ? ctx.gameClock.getDayOfWeek()
    : ctx.gameClock
      ? -1
      : new Date().getDay();

  if (day !== -1 && !spec.openDays.includes(day)) {
    say(["We're not open today."]);
    return true;
  }

  if (
    ctx.storyFlags.has('ENGINE_GOLDENROD_UNDERGROUND_GOT_HAIRCUT') ||
    ctx.storyFlags.has('HAIRCUT_TODAY')
  ) {
    say(spec.donePages);
    return true;
  }

  const refused = () => say([spec.refusedText]);

  const performHaircut = (index: number) => {
    const mon = ctx.playerParty[index];
    if (!mon || mon.isEgg) {
      refused();
      return;
    }

    const entry = applyHaircutFriendship(mon, spec.brother);
    if (!entry) {
      refused();
      return;
    }

    ctx.storyFlags.add('ENGINE_GOLDENROD_UNDERGROUND_GOT_HAIRCUT');
    ctx.storyFlags.add('HAIRCUT_TODAY');
    ctx.inventory.money -= spec.price;
    const name = monName(mon);
    const resultText = haircutResultText(name, entry.tier);
    ctx.saveCurrentGame();

    say([spec.workingText], () => {
      BattleAudio.playMenuSound('HEAL');
      BattleAudio.playCry(mon.speciesId);
      say([spec.allDoneText, resultText]);
    });
  };

  const askOffer = (onYes: () => void) => {
    if (!ctx.openChoiceDialogue) {
      refused();
      return;
    }
    ctx.openChoiceDialogue(spec.offerPages, speaker, (choice) => {
      if (choice !== 'YES') {
        refused();
        return;
      }
      onYes();
    });
  };

  askOffer(() => {
    if ((ctx.inventory?.money ?? 0) < spec.price) {
      say([spec.notEnoughMoneyText]);
      return;
    }
    pickPartyMon(ctx, spec.askWhichMonText, speaker, (index) => {
      if (index === null) {
        refused();
        return;
      }
      performHaircut(index);
    });
  });

  return true;
}

export function getGoldenrodUndergroundInteractions(): NpcInteractionRegistration[] {
  return [
    // 8. Underground Haircut Brothers
    {
      actions: ['OLDER_HAIRCUT_BROTHER'],
      npcIds: ['older_haircut_brother'],
      handler: (targetNpc, _map, ctx) =>
        handleHaircutBrother(targetNpc, ctx, HAIRCUT_BROTHER_SPECS.older),
    },
    {
      actions: ['YOUNGER_HAIRCUT_BROTHER'],
      npcIds: ['younger_haircut_brother'],
      handler: (targetNpc, _map, ctx) =>
        handleHaircutBrother(targetNpc, ctx, HAIRCUT_BROTHER_SPECS.younger),
    },

    // 9. Underground Specialty Merchants (Bitter Herb Shop & Bargain Merchant)
    {
      actions: ['BITTER_MERCHANT'],
      npcIds: ['bitter_merchant'],
      handler: (targetNpc, _map, ctx) => {
        const day = ctx.gameClock?.getDayOfWeek
          ? ctx.gameClock.getDayOfWeek()
          : ctx.gameClock
            ? -1
            : new Date().getDay();

        if (day !== -1 && day !== 0 && day !== 6) {
          ctx.openDialogue(
            ["We're not open today. We only sell our herbs on weekends!"],
            targetNpc.speaker
          );
          return true;
        }

        let selected = BITTER_HERB_SHOP_ITEMS[0];
        for (const item of BITTER_HERB_SHOP_ITEMS) {
          if (!ctx.inventory?.items?.[item.id] && (ctx.inventory?.money ?? 0) >= item.price) {
            selected = item;
            break;
          }
        }
        if ((ctx.inventory?.money ?? 0) < selected.price) {
          const affordable = BITTER_HERB_SHOP_ITEMS.filter((i) => (ctx.inventory?.money ?? 0) >= i.price);
          if (affordable.length > 0) {
            selected = affordable[0];
          } else {
            ctx.openDialogue(
              [
                "HERB MERCHANT: Welcome to the HERB SHOP! Our bitter herbs heal thoroughly, but they taste dreadful!",
                "You don't have enough money right now!",
              ],
              targetNpc.speaker
            );
            return true;
          }
        }

        ctx.inventory.money -= selected.price;
        if (!ctx.inventory.items) ctx.inventory.items = {};
        ctx.inventory.items[selected.id] = (ctx.inventory.items[selected.id] || 0) + 1;
        BattleAudio.playMenuSound('CONFIRM');
        ctx.openDialogue(
          [
            `HERB MERCHANT: Here is your ${selected.name}! It may taste bitter, but it heals thoroughly!`,
            `(Purchased 1x ${selected.name} for ¥${selected.price})`,
          ],
          targetNpc.speaker,
          () => {
            ctx.saveCurrentGame();
            ctx.showToast(`🌿 Purchased ${selected.name} for ¥${selected.price}!`);
          }
        );
        return true;
      },
    },
    {
      actions: ['BARGAIN_MERCHANT'],
      npcIds: ['bargain_merchant'],
      handler: (targetNpc, _map, ctx) => {
        const day = ctx.gameClock?.getDayOfWeek
          ? ctx.gameClock.getDayOfWeek()
          : ctx.gameClock
            ? -1
            : new Date().getDay();

        if (day !== -1 && day !== 1) {
          ctx.openDialogue(
            ['Come back next Monday morning for more bargain goods!'],
            targetNpc.speaker
          );
          return true;
        }

        if (ctx.storyFlags.has('BARGAIN_SHOP_BOUGHT_OUT')) {
          ctx.openDialogue(
            ['Come back next Monday morning for more bargain goods!'],
            targetNpc.speaker
          );
          return true;
        }

        const nextItem = BARGAIN_SHOP_ITEMS.find(
          (item) => !ctx.storyFlags.has(`BARGAIN_BOUGHT_${item.id.toUpperCase()}`)
        );

        if (!nextItem) {
          ctx.storyFlags.add('BARGAIN_SHOP_BOUGHT_OUT');
          ctx.openDialogue(
            ['Come back next Monday morning for more bargain goods!'],
            targetNpc.speaker
          );
          return true;
        }

        if ((ctx.inventory?.money ?? 0) < nextItem.price) {
          ctx.openDialogue(
            [
              `BARGAIN MERCHANT: Today's special is a ${nextItem.name} for just ¥${nextItem.price}!`,
              "You don't have enough money right now!",
            ],
            targetNpc.speaker
          );
          return true;
        }

        ctx.inventory.money -= nextItem.price;
        if (!ctx.inventory.items) ctx.inventory.items = {};
        ctx.inventory.items[nextItem.id] = (ctx.inventory.items[nextItem.id] || 0) + 1;
        ctx.storyFlags.add(`BARGAIN_BOUGHT_${nextItem.id.toUpperCase()}`);

        const remaining = BARGAIN_SHOP_ITEMS.filter(
          (item) => !ctx.storyFlags.has(`BARGAIN_BOUGHT_${item.id.toUpperCase()}`)
        );
        if (remaining.length === 0) {
          ctx.storyFlags.add('BARGAIN_SHOP_BOUGHT_OUT');
        }

        BattleAudio.playOverworldSound('KEY_ITEM');
        ctx.openDialogue(
          [
            `BARGAIN MERCHANT: Step right up! Here's your bargain ${nextItem.name} for ¥${nextItem.price}!`,
            `Thank you for your purchase!`,
          ],
          targetNpc.speaker,
          () => {
            ctx.saveCurrentGame();
            ctx.showToast(`💎 Purchased ${nextItem.name} for ¥${nextItem.price}!`);
          }
        );
        return true;
      },
    },
  ];
}
