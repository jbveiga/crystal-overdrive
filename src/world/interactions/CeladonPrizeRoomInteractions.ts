/**
 * @fileoverview Celadon Game Corner Prize Room Pokémon vendor interactions.
 * @module world/interactions/CeladonPrizeRoomInteractions
 * @role Repeatable coin-for-Pokémon prize exchange matching scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm
 * @exports CeladonPrizeMonSpec, CELADON_PRIZE_MONS, handleCeladonPrizeMonVendor, getCeladonPrizeRoomInteractions
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/worldContext';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';

export interface CeladonPrizeMonSpec {
  speciesId: 'pikachu' | 'porygon' | 'larvitar';
  label: string;
  level: number;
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
 * Handles the repeatable Celadon Game Corner Prize Room Pokémon vendor menu.
 * Matches `CeladonGameCornerPrizeRoomPokemonVendor` in `maps__CeladonGameCornerPrizeRoom.asm`.
 */
export function handleCeladonPrizeMonVendor(
  targetNpc: GridEntity,
  ctx: NpcInteractionContext
): boolean {
  const speaker = targetNpc.speaker || '🎩 PRIZE CLERK';
  const hasCoinCase =
    ctx.storyFlags.has('has_coin_case') ||
    ctx.storyFlags.has('EVENT_GOT_COIN_CASE') ||
    Boolean(ctx.inventory?.keyItems?.includes('coin_case'));

  const openPrizeMenuLoop = (): void => {
    if (!ctx.inventory.items) ctx.inventory.items = {};
    const currentCoins = ctx.inventory.items['coins'] || 0;
    const menuOptions = [
      ...CELADON_PRIZE_MONS.map((p) => ({
        label: `${p.label.padEnd(10, ' ')} ${p.cost}`,
        value: p.speciesId,
      })),
      { label: 'CANCEL', value: 'CANCEL' },
    ];

    if (!ctx.openMenuDialogue) {
      ctx.openDialogue(
        [
          `Which prize would you like?\nCoins: ${currentCoins}`,
          CELADON_PRIZE_MONS.map((p) => `${p.label}: ${p.cost} coins`).join(' • '),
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
          ctx.openDialogue(['Oh. Please come back with coins!'], speaker);
          return;
        }

        const prize = CELADON_PRIZE_MONS.find((p) => p.speciesId === selected);
        if (!prize) {
          ctx.openDialogue(['Oh. Please come back with coins!'], speaker);
          return;
        }

        if (!ctx.inventory.items) ctx.inventory.items = {};
        const coins = ctx.inventory.items['coins'] || 0;
        if (coins < prize.cost) {
          ctx.openDialogue(["You don't have enough coins."], speaker);
          return;
        }

        if (ctx.playerParty.length >= 6) {
          ctx.openDialogue(['You have no room for it.'], speaker);
          return;
        }

        const completePurchase = (): void => {
          if (!ctx.inventory.items) ctx.inventory.items = {};
          const latestCoins = ctx.inventory.items['coins'] || 0;
          if (latestCoins < prize.cost) {
            ctx.openDialogue(["You don't have enough coins."], speaker);
            return;
          }
          if (ctx.playerParty.length >= 6) {
            ctx.openDialogue(['You have no room for it.'], speaker);
            return;
          }

          ctx.inventory.items['coins'] = latestCoins - prize.cost;
          const mon = PokemonFactory.create(prize.speciesId, prize.level);
          ctx.playerParty.push(mon);
          ctx.seenSpecies?.add(prize.speciesId);
          ctx.caughtSpecies?.add(prize.speciesId);
          BattleAudio.playOverworldSound('KEY_ITEM');

          ctx.openDialogue(['Here you go!'], speaker, () => {
            ctx.saveCurrentGame?.();
            ctx.showToast?.(`🎁 Exchanged ${prize.cost} coins for ${prize.label} (Lv. ${prize.level})!`);
            openPrizeMenuLoop();
          });
        };

        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue(
            [`OK, so you wanted a ${prize.label}?`],
            speaker,
            (choice) => {
              if (choice !== 'YES') {
                ctx.openDialogue(['Oh. Please come back with coins!'], speaker);
                return;
              }
              completePurchase();
            }
          );
        } else {
          completePurchase();
        }
      }
    );
  };

  ctx.openDialogue(
    ['Welcome!', 'We exchange your coins for fabulous prizes!'],
    speaker,
    () => {
      if (!hasCoinCase) {
        ctx.openDialogue(["Oh? You don't have a COIN CASE."], speaker);
        return;
      }
      openPrizeMenuLoop();
    }
  );
  return true;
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
  ];
}
