/**
 * @fileoverview Celadon Game Corner Prize Room Pokémon and TM vendor interactions.
 * @module world/interactions/CeladonPrizeRoomInteractions
 * @role Repeatable coin-for-Pokémon and coin-for-TM prize exchanges matching scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm
 * @exports CeladonPrizeMonSpec, CELADON_PRIZE_MONS, CeladonPrizeTmSpec, CELADON_PRIZE_TMS, handleCeladonPrizeMonVendor, handleCeladonPrizeTmVendor, getCeladonPrizeRoomInteractions, runPrizeVendor, hasCoinCaseItem, handleGameCornerMachine
 * @layer world
 * @sections L1-14: Micro-Header & Imports | L16-66: Types & Prize Catalogs | L68-230: Coin Case, machines & shared prize loop | L232-275: Pokémon & TM Vendor Handlers | L277-292: Interaction Registration
 */

import type { GridEntity } from '../GridPhysics';
import type { FieldObstacleContext, NpcInteractionContext, NpcInteractionRegistration } from '../../types/worldContext';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';
import { deduplicateAndSortTms } from '../../core/tmIds';
import { isSlotMachineTile, rollLuckySlot } from '../slotMachine';

export interface CeladonPrizeMonSpec {
  speciesId: 'pikachu' | 'porygon' | 'larvitar';
  label: string;
  level: number;
  cost: number;
}

export interface CeladonPrizeTmSpec {
  tmId: 'TM32' | 'TM29' | 'TM15';
  label: 'TM32' | 'TM29' | 'TM15';
  moveName: string;
  moveId: string;
  cost: number;
}

/**
 * Canonical Celadon Game Corner Prize Room Pokémon vendor catalog
 * (`scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm`).
 */
export const CELADON_PRIZE_MONS: readonly CeladonPrizeMonSpec[] = [
  { speciesId: 'pikachu', label: 'PIKACHU', level: 25, cost: 2222 },
  { speciesId: 'porygon', label: 'PORYGON', level: 15, cost: 5555 },
  { speciesId: 'larvitar', label: 'LARVITAR', level: 40, cost: 8888 },
];

/**
 * Canonical Celadon Game Corner Prize Room TM vendor catalog
 * (`scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm`).
 */
export const CELADON_PRIZE_TMS: readonly CeladonPrizeTmSpec[] = [
  { tmId: 'TM32', label: 'TM32', moveName: 'Double Team', moveId: 'doubleteam', cost: 1500 },
  { tmId: 'TM29', label: 'TM29', moveName: 'Psychic', moveId: 'psychic', cost: 3500 },
  { tmId: 'TM15', label: 'TM15', moveName: 'Hyper Beam', moveId: 'hyperbeam', cost: 7500 },
];

export type CeladonPrizeVendorContext = Pick<
  NpcInteractionContext,
  | 'inventory'
  | 'storyFlags'
  | 'openDialogue'
  | 'openChoiceDialogue'
  | 'openMenuDialogue'
  | 'showToast'
  | 'saveCurrentGame'
>;

export const hasCoinCaseItem = (ctx: Pick<NpcInteractionContext, 'inventory' | 'storyFlags'>): boolean =>
  ctx.storyFlags.has('has_coin_case') ||
  ctx.storyFlags.has('EVENT_GOT_COIN_CASE') ||
  Boolean(ctx.inventory?.keyItems?.includes('coin_case')) ||
  // The Underground item ball stores it as an item
  Boolean(ctx.inventory?.items?.['coin-case']);

/**
 * A Game Corner slot machine or card table: coins first, then the Coin Case, as in
 * CheckCoinsAndCoinCase (engine/events/specials.asm), and then its screen opens. Celadon's
 * soda can is a card table too, whose text is read before the check.
 */
export function handleGameCornerMachine(
  ctx: Pick<NpcInteractionContext, 'inventory' | 'storyFlags' | 'openDialogue'> &
    Pick<FieldObstacleContext, 'openSlotMachine' | 'openCardFlip'>,
  machine: { x: number; y: number; pages: string[]; speaker?: string; action?: string },
  mapId: string
): boolean {
  const coins = ctx.inventory?.items?.['coins'] || 0;
  const refusal = coins <= 0 ? 'You have no coins.' : !hasCoinCaseItem(ctx) ? "You don't have a COIN CASE." : null;
  const refuse = (): void => ctx.openDialogue([refusal!], machine.speaker);
  const play = (): void => {
    if (isSlotMachineTile(mapId, machine.x)) ctx.openSlotMachine?.(rollLuckySlot(mapId, machine.x, machine.y));
    else ctx.openCardFlip?.();
  };
  if (machine.action === 'GAME_CORNER_SODA_CAN') {
    ctx.openDialogue(machine.pages, machine.speaker, () => (refusal ? refuse() : ctx.openCardFlip?.()));
  } else if (refusal) refuse();
  else ctx.openDialogue(machine.pages, machine.speaker, play);
  return true;
}

interface PrizeMenuEntry {
  value: string;
  label: string;
  cost: number;
}

const CELADON_TEXTS = {
  intro: ['Welcome!', 'We exchange your coins for fabulous prizes!'],
  noCoinCase: "Oh? You don't have a COIN CASE.",
  quit: 'Oh. Please come back with coins!',
  needCoins: "You don't have enough coins.",
  noRoom: 'You have no room for it.',
  confirm: (label: string): string => `OK, so you wanted a ${label}?`,
};

/** The counter loop shared by the Celadon and Goldenrod prize vendors. */
export function runPrizeVendor<T extends PrizeMenuEntry>(
  speaker: string,
  ctx: CeladonPrizeVendorContext,
  catalog: readonly T[],
  options: {
    hasRoom: (prize: T) => boolean;
    checkRoomBeforeConfirm: boolean;
    grantPrize: (prize: T) => string;
    texts?: typeof CELADON_TEXTS;
    /** Added feature: a money price offered when the coins are short. */
    cashPrice?: (prize: T) => number;
  }
): boolean {
  const texts = options.texts ?? CELADON_TEXTS;
  const hasCoinCase = hasCoinCaseItem(ctx);

  const openPrizeMenuLoop = (): void => {
    if (!ctx.inventory.items) ctx.inventory.items = {};
    const currentCoins = ctx.inventory.items['coins'] || 0;
    const menuOptions = [
      ...catalog.map((p) => ({
        label: `${p.label.padEnd(10, ' ')} ${p.cost}`,
        value: p.value,
      })),
      { label: 'CANCEL', value: 'CANCEL' },
    ];

    if (!ctx.openMenuDialogue) {
      ctx.openDialogue(
        [
          `Which prize would you like?\nCoins: ${currentCoins}`,
          catalog.map((p) => `${p.label}: ${p.cost} coins`).join(' • '),
        ],
        speaker
      );
      return;
    }

    ctx.openMenuDialogue(
      [`Which prize would you like?\nCoins: ${currentCoins}`],
      speaker,
      menuOptions,
      (selected) => {
        if (!selected || selected === 'CANCEL') {
          ctx.openDialogue([texts.quit], speaker);
          return;
        }

        const prize = catalog.find((p) => p.value === selected);
        if (!prize) {
          ctx.openDialogue([texts.quit], speaker);
          return;
        }

        if (!ctx.inventory.items) ctx.inventory.items = {};
        const coins = ctx.inventory.items['coins'] || 0;
        const cash = coins < prize.cost ? options.cashPrice?.(prize) : undefined;
        if (coins < prize.cost && (cash === undefined || ctx.inventory.money < cash || !ctx.openChoiceDialogue)) {
          ctx.openDialogue([texts.needCoins], speaker);
          return;
        }

        if (options.checkRoomBeforeConfirm && !options.hasRoom(prize)) {
          ctx.openDialogue([texts.noRoom], speaker);
          return;
        }

        const completePurchase = (): void => {
          if (!ctx.inventory.items) ctx.inventory.items = {};
          const latestCoins = ctx.inventory.items['coins'] || 0;
          if (cash === undefined ? latestCoins < prize.cost : ctx.inventory.money < cash) {
            ctx.openDialogue([texts.needCoins], speaker);
            return;
          }
          if (!options.hasRoom(prize)) {
            ctx.openDialogue([texts.noRoom], speaker);
            return;
          }

          if (cash === undefined) ctx.inventory.items['coins'] = latestCoins - prize.cost;
          else ctx.inventory.money -= cash;
          const toastMessage = options.grantPrize(prize);
          BattleAudio.playOverworldSound('KEY_ITEM');

          ctx.openDialogue(['Here you go!'], speaker, () => {
            ctx.saveCurrentGame?.();
            ctx.showToast?.(toastMessage);
            openPrizeMenuLoop();
          });
        };

        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue(
            cash === undefined
              ? [texts.confirm(prize.label)]
              : [texts.needCoins, `Pay ¥${cash} for ${prize.label} instead?`],
            speaker,
            (choice) => {
              if (choice !== 'YES') {
                ctx.openDialogue([texts.quit], speaker);
                return;
              }
              completePurchase();
            },
            cash === undefined ? undefined : { defaultChoice: 'NO' }
          );
        } else {
          completePurchase();
        }
      }
    );
  };

  ctx.openDialogue(
    texts.intro,
    speaker,
    () => {
      if (!hasCoinCase) {
        ctx.openDialogue([texts.noCoinCase], speaker);
        return;
      }
      openPrizeMenuLoop();
    }
  );
  return true;
}

/**
 * Handles the repeatable Celadon Game Corner Prize Room Pokémon vendor menu.
 * Matches `CeladonGameCornerPrizeRoomPokemonVendor` in `maps__CeladonGameCornerPrizeRoom.asm`.
 */
export function handleCeladonPrizeMonVendor(
  targetNpc: GridEntity,
  ctx: NpcInteractionContext
): boolean {
  const speaker = targetNpc.speaker || '🎩 PRIZE CLERK';
  const catalog = CELADON_PRIZE_MONS.map((p) => ({ ...p, value: p.speciesId }));

  return runPrizeVendor(speaker, ctx, catalog, {
    hasRoom: () => ctx.playerParty.length < 6,
    checkRoomBeforeConfirm: true,
    grantPrize: (prize) => {
      const mon = PokemonFactory.create(prize.speciesId, prize.level);
      ctx.playerParty.push(mon);
      ctx.seenSpecies?.add(prize.speciesId);
      ctx.caughtSpecies?.add(prize.speciesId);
      return `🎁 Exchanged ${prize.cost} coins for ${prize.label} (Lv. ${prize.level})!`;
    },
  });
}

/**
 * Handles the repeatable Celadon Game Corner Prize Room TM vendor menu.
 * Matches `CeladonGameCornerPrizeRoomTMVendor` in `maps__CeladonGameCornerPrizeRoom.asm`.
 */
export function handleCeladonPrizeTmVendor(
  speaker: string,
  ctx: CeladonPrizeVendorContext
): boolean {
  const catalog = CELADON_PRIZE_TMS.map((tm) => ({ ...tm, value: tm.tmId }));

  return runPrizeVendor(speaker || '🎩 PRIZE CLERK', ctx, catalog, {
    hasRoom: (prize) => {
      const tms = ctx.inventory.tms || [];
      return !tms.includes(prize.tmId);
    },
    checkRoomBeforeConfirm: false,
    grantPrize: (prize) => {
      if (!ctx.inventory.tms) ctx.inventory.tms = [];
      ctx.inventory.tms.push(prize.tmId);
      ctx.inventory.tms = deduplicateAndSortTms(ctx.inventory.tms);
      return `📀 Exchanged ${prize.cost} coins for ${prize.tmId} (${prize.moveName})!`;
    },
  });
}

/**
 * Returns interaction routes for the Celadon Game Corner Prize Room.
 */
export function getCeladonPrizeRoomInteractions(): NpcInteractionRegistration[] {
  return [
    {
      actions: ['CELADON_PRIZE_MON_VENDOR'],
      npcIds: ['celadon_prize_room_gentleman'],
      handler: (targetNpc, _map, ctx) => handleCeladonPrizeMonVendor(targetNpc, ctx),
    },
    {
      actions: ['CELADON_PRIZE_TM_VENDOR'],
      npcIds: ['celadon_prize_tm_counter'],
      handler: (targetNpc, _map, ctx) =>
        handleCeladonPrizeTmVendor(targetNpc.speaker || '🎩 PRIZE CLERK', ctx),
    },
  ];
}
