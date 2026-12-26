/**
 * @fileoverview The original's seven NPC trades (data/events/npc_trades.asm) and their dialog sets.
 * @module core/npcTrades
 * @role NPC Trade Table
 * @exports NPC_TRADES, NpcTrade, tradeIvs, tradeTexts
 * @layer core
 *
 * Verified against scripts/pokecrystal_raw/data__events__npc_trades.asm (NPCTrades, 7 rows)
 * and data__text__common_1.asm (_NPCTrade*Text). Item ids are this game's ids for the original items.
 */
import type { BaseStats } from '../types/game';

export type TradeGender = 'EITHER' | 'MALE' | 'FEMALE';
export type TradeDialogSet = 'COLLECTOR' | 'HAPPY' | 'NEWBIE' | 'GIRL';

export interface NpcTrade {
  /** Nickname of the Pokémon the player receives; also the table key. */
  nickname: string;
  /** Species the NPC asks for / hands over (this game's species ids). */
  requested: string;
  given: string;
  /** [atk, def, spd, spc] DVs of the received Pokémon. */
  dvs: readonly [number, number, number, number];
  item: string;
  otId: number;
  otName: string;
  dialogSet: TradeDialogSet;
  /** Gender the offered Pokémon must have. */
  gender: TradeGender;
}

const row = (
  nickname: string, requested: string, given: string, dvs: NpcTrade['dvs'], item: string,
  otId: number, otName: string, dialogSet: TradeDialogSet, gender: TradeGender = 'EITHER'
): NpcTrade => ({ nickname, requested, given, dvs, item, otId, otName, dialogSet, gender });

export const NPC_TRADES: Readonly<Record<string, NpcTrade>> = {
  MUSCLE: row('MUSCLE', 'abra', 'machop', [3, 7, 6, 6], 'gold-berry', 37460, 'MIKE', 'COLLECTOR'),
  ROCKY: row('ROCKY', 'bellsprout', 'onix', [9, 6, 6, 6], 'bitter-berry', 48926, 'KYLE', 'COLLECTOR'),
  VOLTY: row('VOLTY', 'krabby', 'voltorb', [9, 8, 8, 8], 'przcureberry', 29189, 'TIM', 'HAPPY'),
  DORIS: row('DORIS', 'dragonair', 'dodrio', [7, 7, 6, 6], 'smoke-ball', 283, 'EMY', 'GIRL', 'FEMALE'),
  PAUL: row('PAUL', 'haunter', 'xatu', [9, 6, 8, 6], 'mysteryberry', 15616, 'CHRIS', 'NEWBIE'),
  AEROY: row('AEROY', 'chansey', 'aerodactyl', [9, 6, 6, 6], 'gold-berry', 26491, 'KIM', 'GIRL'),
  MAGGIE: row('MAGGIE', 'dugtrio', 'magneton', [9, 6, 6, 6], 'metal-coat', 50082, 'FOREST', 'COLLECTOR'),
};

/** The doubled-DV `ivs` (as `calcMonStats` takes them); the HP DV comes from the low bits of the other four. */
export function tradeIvs(dvs: NpcTrade['dvs']): BaseStats {
  const [atk, def, spd, spc] = dvs;
  const hp = ((atk & 1) << 3) | ((def & 1) << 2) | ((spd & 1) << 1) | (spc & 1);
  return { hp: hp * 2, attack: atk * 2, defense: def * 2, speed: spd * 2, spAttack: spc * 2, spDefense: spc * 2 };
}

export type TradeDialog = 'INTRO' | 'CANCEL' | 'WRONG' | 'COMPLETE' | 'AFTER';

/**
 * The pages of one dialog. `wanted` is the requested species (with ♀ when a gender is required),
 * `plain` the same without it, `offered` the species the NPC gives.
 */
export function tradeTexts(
  set: TradeDialogSet,
  kind: TradeDialog,
  wanted: string,
  plain: string,
  offered: string
): string[] {
  if (set === 'NEWBIE' && kind === 'COMPLETE') return ['Uh? What happened?'];
  if (set === 'NEWBIE' && kind === 'AFTER') {
    return ['Trading is so odd…', 'I still have a lot to learn about it.'];
  }
  if (set === 'COLLECTOR') {
    return {
      INTRO: ['I collect POKéMON. Do you have ' + wanted + '?', 'Want to trade it for my ' + offered + '?'],
      CANCEL: ["You don't want to trade? Aww…"],
      WRONG: ["Huh? That's not " + wanted + '. What a letdown…'],
      COMPLETE: ['Yay! I got myself ' + wanted + '! Thanks!'],
      AFTER: ["Hi, how's my old " + offered + ' doing?'],
    }[kind];
  }
  if (set === 'GIRL') {
    return {
      INTRO: [
        plain + "'s cute, but I don't have it. Do you have " + wanted + '?',
        'Want to trade it for my ' + offered + '?',
      ],
      CANCEL: ["You don't want to trade? Oh, darn…"],
      WRONG: ["That's not " + wanted + '.', 'Please trade with me if you get one.'],
      COMPLETE: ['Wow! Thank you! I always wanted ' + plain + '!'],
      AFTER: ['How is that ' + offered + " I traded you doing? Your " + plain + "'s so cute!"],
    }[kind];
  }
  return {
    INTRO: ["Hi, I'm looking for this POKéMON. If you have " + wanted + ', would you trade it for my ' + offered + '?'],
    CANCEL: ["You don't have one either?", "Gee, that's really disappointing…"],
    WRONG: ["You don't have " + wanted + "? That's too bad, then."],
    COMPLETE: ['Great! Thank you!', 'I finally got ' + wanted + '.'],
    AFTER: ['Hi! The ' + plain + ' you traded me is doing great!'],
  }[kind];
}
